import { useCallback, useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  fetchSupabaseDriver,
  subscribeToSupabaseDriver,
  subscribeToAllSupabaseDrivers,
  saveSupabaseDriver,
  fetchAllSupabaseDrivers,
  saveSupabaseDriverDocument,
  fetchSupabaseDriverDocuments,
  subscribeToSupabaseDriverDocuments,
  notifyAdminsOfDriverSubmission,
} from '@/services/supabaseService'
import { useAuthStore } from '@/store/authStore'
import { DriverDoc, UserDoc, DriverDocumentItem, DocumentStatus, DriverStatus } from '@/types'
import { logAdminAction } from '@/lib/audit'

// In-memory driver store for offline/demo mode when Supabase is not configured
let mockDrivers: Record<string, DriverDoc> = {}
let mockDriverDocs: Record<string, Record<string, DriverDocumentItem>> = {}

/**
 * Hook to listen to a specific driver's profile document.
 */
export function useDriverProfile(uid?: string | null) {
  const [driver, setDriver] = useState<DriverDoc | null>(null)
  const [loading, setLoading] = useState(true)

  const refetch = useCallback(async () => {
    if (!uid) {
      setDriver(null)
      setLoading(false)
      return
    }
    if (isSupabaseConfigured) {
      try {
        const d = await fetchSupabaseDriver(uid)
        setDriver(d)
      } catch (err) {
        console.warn('Supabase fetch driver error:', err)
      } finally {
        setLoading(false)
      }
      return
    }
    setDriver(mockDrivers[uid] || null)
    setLoading(false)
  }, [uid])

  useEffect(() => {
    if (!uid) {
      setDriver(null)
      setLoading(false)
      return
    }

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseDriver(uid)
          .then((d) => {
            if (active) {
              setDriver(d)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.warn('Supabase fetch driver error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseDriver(uid, load)
      return () => {
        active = false
        unsub()
      }
    }

    setDriver(mockDrivers[uid] || null)
    setLoading(false)
  }, [uid])

  return { driver, loading, setDriver, refetch }
}

/**
 * Hook to listen to a driver's documents.
 */
export function useDriverDocuments(uid?: string | null) {
  const docsCacheKey = uid ? `actdrive_driver_docs_${uid}` : null
  const [documents, setDocuments] = useState<Record<string, DriverDocumentItem>>(() => {
    if (!docsCacheKey || typeof window === 'undefined') return {}
    try {
      const raw = localStorage.getItem(docsCacheKey)
      return raw ? JSON.parse(raw) : {}
    } catch {
      return {}
    }
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!uid) {
      setDocuments({})
      setLoading(false)
      return
    }

    const persistDocsCache = (docs: Record<string, DriverDocumentItem>) => {
      if (!docsCacheKey || typeof window === 'undefined') return
      try {
        localStorage.setItem(docsCacheKey, JSON.stringify(docs))
      } catch {
        // ignore
      }
    }

    const onLocalDocUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ uid: string; item: DriverDocumentItem }>).detail
      if (detail?.uid === uid && detail.item) {
        setDocuments((prev) => {
          const next = { ...prev, [detail.item.docType]: detail.item }
          persistDocsCache(next)
          return next
        })
      }
    }
    window.addEventListener('actdrive:driver-doc-updated', onLocalDocUpdated)

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseDriverDocuments(uid)
          .then((docs) => {
            if (active) {
              setDocuments((prev) => {
                const merged = { ...prev, ...docs }
                persistDocsCache(merged)
                return merged
              })
              setLoading(false)
            }
          })
          .catch((err) => {
            console.warn('Supabase fetch driver documents error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseDriverDocuments(uid, (docs) => {
        if (active) {
          setDocuments((prev) => {
            const merged = { ...prev, ...docs }
            persistDocsCache(merged)
            return merged
          })
        }
      })
      return () => {
        active = false
        window.removeEventListener('actdrive:driver-doc-updated', onLocalDocUpdated)
        unsub()
      }
    }

    setDocuments(mockDriverDocs[uid] || {})
    setLoading(false)
    return () => {
      window.removeEventListener('actdrive:driver-doc-updated', onLocalDocUpdated)
    }
  }, [uid, docsCacheKey])

  return { documents, loading }
}

/**
 * Autosaves driver onboarding progress.
 */
export async function saveDriverDraft(uid: string, data: Partial<DriverDoc>) {
  if (isSupabaseConfigured) {
    await saveSupabaseDriver(uid, {
      ...data,
      status: data.status || 'draft',
      approved: false,
      online: false,
    }).catch((e) => console.warn('Supabase saveDriverDraft warning:', e))
    return
  }

  mockDrivers[uid] = {
    ...(mockDrivers[uid] || {}),
    ...data,
    uid,
    status: data.status || 'draft',
    approved: false,
    online: false,
  } as DriverDoc
}

/**
 * Saves a document record to driver documents.
 */
export async function saveDriverDocument(uid: string, item: DriverDocumentItem) {
  let savedItem = item
  if (isSupabaseConfigured) {
    savedItem = await saveSupabaseDriverDocument(uid, item)
  } else {
    if (!mockDriverDocs[uid]) mockDriverDocs[uid] = {}
    mockDriverDocs[uid][item.docType] = item
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('actdrive:driver-doc-updated', {
        detail: { uid, item: savedItem },
      })
    )
  }
}

/**
 * Submits the driver application for review.
 */
export async function submitDriverApplication(uid: string, overallData?: Partial<DriverDoc>) {
  if (isSupabaseConfigured) {
    await saveSupabaseDriver(uid, {
      ...(overallData || {}),
      status: 'submitted',
      approved: false,
      online: false,
      rejectionReason: null,
    })

    const current = useAuthStore.getState().driverDoc
    const updatedDriverDoc = {
      ...(current || {}),
      ...(overallData || {}),
      uid,
      status: 'submitted',
      approved: false,
      online: false,
      rejectionReason: null,
    } as DriverDoc
    useAuthStore.getState().setDriverDoc(updatedDriverDoc)

    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('actdrive_mock_session')
        if (raw) {
          const parsed = JSON.parse(raw)
          parsed.driverDoc = updatedDriverDoc
          localStorage.setItem('actdrive_mock_session', JSON.stringify(parsed))
        }
      } catch {
        // ignore
      }
    }

    await notifyAdminsOfDriverSubmission(uid, overallData?.personal?.fullName || 'New Driver')
    return
  }

  if (mockDrivers[uid]) {
    mockDrivers[uid].status = 'submitted'
    mockDrivers[uid].approved = false
    mockDrivers[uid].online = false
    mockDrivers[uid].rejectionReason = null
  }
}

/**
 * Re-uploads a rejected document and updates the driver status to under_review.
 */
export async function reuploadDriverDocument(
  uid: string,
  docType: string,
  docItem: Partial<DriverDocumentItem>
) {
  const item: DriverDocumentItem = {
    docType: docType as any,
    storagePath: docItem.storagePath || '',
    fileName: docItem.fileName || '',
    status: 'pending',
    reviewerComment: undefined,
    uploadedAt: new Date().toISOString(),
    ...docItem,
  }

  if (isSupabaseConfigured) {
    await saveSupabaseDriverDocument(uid, item)
    await saveSupabaseDriver(uid, { status: 'under_review' })
    return
  }

  if (!mockDriverDocs[uid]) mockDriverDocs[uid] = {}
  mockDriverDocs[uid][docType] = item
  if (mockDrivers[uid]) mockDrivers[uid].status = 'under_review'
}

/**
 * Hook for Admin: List all drivers filtered by status and search term.
 */
export function useAllDrivers(statusFilter = 'all', searchTerm = '') {
  const [drivers, setDrivers] = useState<(DriverDoc & { user?: UserDoc })[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchAllSupabaseDrivers(statusFilter, searchTerm)
          .then((res) => {
            if (active) {
              setDrivers(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.warn('Supabase fetchAllDrivers error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToAllSupabaseDrivers(load)
      return () => {
        active = false
        unsub()
      }
    }

    setDrivers([])
    setLoading(false)
  }, [statusFilter, searchTerm])

  return { drivers, loading }
}

/**
 * Admin action: Review a specific document (Approve or Reject with comment).
 */
export async function adminReviewDocument(
  driverUid: string,
  docType: string,
  status: DocumentStatus,
  comment = '',
  adminInfo: { uid: string; nameOrEmail: string }
) {
  if (isSupabaseConfigured) {
    const existing = await fetchSupabaseDriverDocuments(driverUid)
    const current = existing[docType]
    if (current) {
      await saveSupabaseDriverDocument(driverUid, {
        ...current,
        status,
        reviewerComment: comment.trim() || undefined,
      })
    }
  }

  await logAdminAction(
    adminInfo.uid,
    adminInfo.nameOrEmail,
    `DOCUMENT_${status.toUpperCase()}`,
    driverUid,
    { docType, comment }
  )
}

/**
 * Admin action: Set overall driver status (Approve or Reject with reason).
 */
export async function adminSetDriverStatus(
  driverUid: string,
  status: DriverStatus,
  reason = '',
  adminInfo: { uid: string; nameOrEmail: string }
) {
  const isApproved = status === 'approved'

  if (isSupabaseConfigured) {
    await saveSupabaseDriver(driverUid, {
      status,
      approved: isApproved,
      rejectionReason: isApproved ? null : reason.trim(),
    })

    // If approving, also mark all pending documents approved
    if (isApproved) {
      const docs = await fetchSupabaseDriverDocuments(driverUid)
      for (const [, item] of Object.entries(docs)) {
        if (item.status === 'pending') {
          await saveSupabaseDriverDocument(driverUid, { ...item, status: 'approved' })
        }
      }
    }
  } else if (mockDrivers[driverUid]) {
    mockDrivers[driverUid] = {
      ...mockDrivers[driverUid],
      status,
      approved: isApproved,
      rejectionReason: isApproved ? null : reason.trim(),
    }
  }

  await logAdminAction(
    adminInfo.uid,
    adminInfo.nameOrEmail,
    `DRIVER_${status.toUpperCase()}`,
    driverUid,
    { reason }
  )
}

/**
 * Toggle driver availability online/offline.
 */
export async function toggleDriverOnline(uid: string, online: boolean) {
  if (isSupabaseConfigured) {
    await saveSupabaseDriver(uid, { online }).catch((e) =>
      console.warn('Supabase toggleDriverOnline warning:', e)
    )
  }
  if (mockDrivers[uid]) {
    mockDrivers[uid].online = online
  }
}

/**
 * Backward compatibility helper for legacy pending drivers page.
 */
export function usePendingDrivers() {
  return useAllDrivers('submitted')
}

export async function approveDriver(uid: string) {
  await adminSetDriverStatus(uid, 'approved', '', { uid: 'admin', nameOrEmail: 'Admin' })
}

export async function rejectDriver(uid: string) {
  await adminSetDriverStatus(uid, 'rejected', 'Verification failed', {
    uid: 'admin',
    nameOrEmail: 'Admin',
  })
}

export async function createDriverDoc(
  uid: string,
  data: Partial<DriverDoc>
) {
  if (isSupabaseConfigured) {
    await saveSupabaseDriver(uid, {
      ...data,
      status: 'draft',
      approved: false,
      online: false,
      rating: 5.0,
      totalRides: 0,
    })
    return
  }

  mockDrivers[uid] = {
    ...data,
    uid,
    status: 'draft',
    approved: false,
    online: false,
    rating: 5.0,
    totalRides: 0,
  } as DriverDoc
}
