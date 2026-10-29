import { useState, useEffect, useCallback } from 'react'
import { CancelRequest } from '@/types'
import {
  fetchPendingCancelRequestsForOwner,
  fetchActiveCancelRequestForBooking,
  fetchEscalatedCancelRequests,
  subscribeToCancelRequests,
} from '@/services/cancellationService'

/**
 * Hook for car owners to track pending cancellation requests.
 */
export function useOwnerPendingCancelRequests(ownerId?: string) {
  const [requests, setRequests] = useState<CancelRequest[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    if (!ownerId) {
      setRequests([])
      setLoading(false)
      return
    }

    fetchPendingCancelRequestsForOwner(ownerId)
      .then((data) => {
        setRequests(data)
        setLoading(false)
      })
      .catch((err) => {
        console.error('Failed to load owner pending cancel requests:', err)
        setLoading(false)
      })
  }, [ownerId])

  useEffect(() => {
    load()
  }, [load])

  // Realtime subscription
  useEffect(() => {
    if (!ownerId) return

    const unsub = subscribeToCancelRequests(() => {
      load()
    })

    return () => {
      unsub()
    }
  }, [ownerId, load])

  return {
    requests,
    pendingCount: requests.length,
    loading,
    refresh: load,
  }
}

/**
 * Hook to get the active cancel request for a specific booking.
 */
export function useBookingCancelRequest(bookingId?: string) {
  const [request, setRequest] = useState<CancelRequest | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    if (!bookingId) {
      setRequest(null)
      setLoading(false)
      return
    }

    fetchActiveCancelRequestForBooking(bookingId)
      .then((data) => {
        setRequest(data)
        setLoading(false)
      })
      .catch((err) => {
        console.error('Failed to load booking cancel request:', err)
        setLoading(false)
      })
  }, [bookingId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!bookingId) return

    const unsub = subscribeToCancelRequests((payload) => {
      if (
        payload.new?.booking_id === bookingId ||
        payload.old?.booking_id === bookingId
      ) {
        load()
      }
    })

    return () => {
      unsub()
    }
  }, [bookingId, load])

  return {
    request,
    loading,
    refresh: load,
  }
}

/**
 * Hook for Admins to monitor escalated cancellation requests.
 */
export function useEscalatedCancelRequests() {
  const [requests, setRequests] = useState<CancelRequest[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    fetchEscalatedCancelRequests()
      .then((data) => {
        setRequests(data)
        setLoading(false)
      })
      .catch((err) => {
        console.error('Failed to load escalated cancel requests:', err)
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const unsub = subscribeToCancelRequests(() => {
      load()
    })

    return () => {
      unsub()
    }
  }, [load])

  return {
    requests,
    escalatedCount: requests.length,
    loading,
    refresh: load,
  }
}

