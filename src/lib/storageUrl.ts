import { useEffect, useState } from 'react'
import { supabase, isSupabaseConfigured } from '@/config/supabase'

/**
 * Driver documents and profile photos live in a private storage bucket. The database keeps
 * the file's public-style URL (or its path) as a stable reference; to show the file we ask
 * Supabase for a short-lived signed URL, which only works if the viewer is allowed to see it.
 */

const SIGNED_URL_SECONDS = 60 * 60
const cache = new Map<string, { url: string; expiresAt: number }>()

/** Bucket and path for a stored file reference, or null for anything else (blob:, other sites). */
export function parseStorageRef(value: string | null | undefined): { bucket: string; path: string } | null {
  if (!value) return null
  const match = value.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?#]+)/)
  if (match) return { bucket: match[1], path: decodeURIComponent(match[2]) }
  if (/^(driver-docs|profile-photos|avatars|payment-proofs)\//.test(value)) return { bucket: 'documents', path: value }
  return null
}

/** A URL the browser can load now, or '' when the viewer may not see this file. */
export async function resolveStorageUrl(value: string | null | undefined): Promise<string> {
  if (!value) return ''
  const ref = parseStorageRef(value)
  if (!ref || !isSupabaseConfigured) return value

  const key = `${ref.bucket}/${ref.path}`
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now() + 60_000) return hit.url

  const { data, error } = await supabase.storage.from(ref.bucket).createSignedUrl(ref.path, SIGNED_URL_SECONDS)
  if (error || !data?.signedUrl) return ''
  cache.set(key, { url: data.signedUrl, expiresAt: Date.now() + SIGNED_URL_SECONDS * 1000 })
  return data.signedUrl
}

/** React hook form of resolveStorageUrl: undefined while loading or when not viewable. */
export function useStorageUrl(value: string | null | undefined): string | undefined {
  const [url, setUrl] = useState<string | undefined>(() => (parseStorageRef(value) ? undefined : value || undefined))

  useEffect(() => {
    let active = true
    if (!parseStorageRef(value)) {
      setUrl(value || undefined)
      return
    }
    setUrl(undefined)
    resolveStorageUrl(value).then((u) => {
      if (active) setUrl(u || undefined)
    })
    return () => {
      active = false
    }
  }, [value])

  return url
}

/** Opens a stored document in a new tab using a fresh signed URL. */
export async function openStoredFile(value: string | null | undefined): Promise<boolean> {
  // Open the tab synchronously so popup blockers allow it, then point it at the signed URL.
  // ('noopener' would make window.open return null, so detach the opener by hand.)
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  const url = await resolveStorageUrl(value)
  if (!url) {
    tab?.close()
    return false
  }
  if (tab) tab.location.href = url
  else window.open(url, '_blank', 'noopener,noreferrer')
  return true
}
