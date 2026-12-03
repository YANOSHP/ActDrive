import { supabase, isSupabaseConfigured } from '@/config/supabase'
import { createResilientRealtimeSubscription } from '@/lib/realtime'
import { CancelRequest, Booking } from '@/types'
import { mapDbRowToBooking } from '@/services/supabaseService'
import { getRemainingHours } from '@/lib/timeUtils'

const LOCAL_STORAGE_CANCEL_KEY = 'actdrive_cancel_requests'

function getLocalCancelRequests(): CancelRequest[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_CANCEL_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveLocalCancelRequests(list: CancelRequest[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_CANCEL_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

/**
 * Maps a database row from `public.cancel_requests` to TypeScript `CancelRequest`.
 */
export function mapDbRowToCancelRequest(row: any): CancelRequest {
  return {
    id: String(row.id),
    bookingId: String(row.booking_id),
    driverId: row.driver_id,
    ownerId: row.owner_id,
    reason: row.reason,
    status: row.status,
    requestedAt: row.requested_at,
    respondBy: row.respond_by,
    decidedAt: row.decided_at || null,
    decidedBy: row.decided_by || null,
    createdAt: row.created_at || row.requested_at,
    driverName: row.driver_name || row.driver?.name,
    driverPhone: row.driver_phone || row.driver?.phone,
    ownerName: row.owner_name || row.owner?.name,
    booking: row.booking ? mapDbRowToBooking(row.booking) : undefined,
  }
}

/**
 * Direct cancellation by driver when more than 5 hours remain before pickup.
 * Unassigns driver and immediately reopens booking for normal reassignment.
 * The server enforces the 5-hour rule and that the caller is the assigned driver.
 */
export async function cancelDriverBookingDirect(
  bookingId: string,
  reason: string = 'Driver direct cancellation (>5h notice)',
  _actorId?: string
): Promise<{ success: boolean; status: string; cancelledBy: string }> {
  if (isSupabaseConfigured) {
    const { error } = await supabase.rpc('driver_direct_cancel', {
      p_booking_id: bookingId,
      p_reason: reason,
    })
    if (error) {
      throw new Error(error.message || 'Could not cancel this ride.')
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
    return { success: true, status: 'open', cancelledBy: 'driver' }
  }

  return { success: true, status: 'open', cancelledBy: 'driver' }
}

/**
 * Reassigns an upcoming next trip when the driver's current trip is running late / delayed.
 * Unassigns driver and immediately reopens next booking for other nearby drivers with High Priority.
 * Does NOT require owner approval since delay must be resolved urgently to prevent passenger wait time.
 * The server only allows this while the driver has another ride in progress.
 */
export async function reassignDelayedNextTrip(
  nextBookingId: string,
  currentBookingId?: string,
  delayReason: string = 'Current trip running late',
  _actorId?: string
): Promise<{ success: boolean; status: string; cancelledBy: string }> {
  if (isSupabaseConfigured) {
    const { error } = await supabase.rpc('driver_reassign_delayed_trip', {
      p_booking_id: nextBookingId,
      p_current_booking_id: currentBookingId || null,
      p_reason: delayReason,
    })
    if (error) {
      throw new Error(error.message || 'Could not hand this ride back.')
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true, status: 'open', cancelledBy: 'driver' }
}

/**
 * Driver requests cancellation via Postgres security definer RPC.
 */
export async function requestDriverCancellation(
  bookingId: string,
  reason: string,
  actorId?: string
): Promise<{ success: boolean; requestId?: string; respondBy?: string }> {
  if (isSupabaseConfigured) {
    let rpcRes = await supabase.rpc('request_driver_cancellation', {
      p_booking_id: bookingId,
      p_reason: reason,
      p_actor_id: actorId || null,
    })

    // If signature mismatch, try 2-argument variant without p_actor_id
    if (rpcRes.error && rpcRes.error.message.includes('schema cache')) {
      rpcRes = await supabase.rpc('request_driver_cancellation', {
        p_booking_id: bookingId,
        p_reason: reason,
      })
    }

    if (rpcRes.data && !rpcRes.error) {
      return {
        success: true,
        requestId: rpcRes.data?.request_id,
        respondBy: rpcRes.data?.respond_by,
      }
    }

    // If RPC does not exist in Supabase schema yet (migration pending)
    if (
      rpcRes.error &&
      (rpcRes.error.message.includes('schema cache') ||
        rpcRes.error.code === 'PGRST202' ||
        rpcRes.error.code === '42883')
    ) {
      console.warn(
        'request_driver_cancellation RPC not found in Supabase schema cache. Running local fallback state until migration is executed in Supabase SQL editor.'
      )
      const newReq: CancelRequest = {
        id: `req-${Date.now()}`,
        bookingId,
        driverId: actorId || 'demo-driver-uid',
        ownerId: 'demo-owner-uid',
        reason,
        status: 'pending',
        requestedAt: new Date().toISOString(),
        respondBy: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        createdAt: new Date().toISOString(),
      }
      saveLocalCancelRequests([newReq, ...getLocalCancelRequests()])

      // Attempt to update booking status so UI immediately shows cancel_requested
      try {
        await supabase
          .from('bookings')
          .update({
            status: 'cancel_requested',
            updated_at: new Date().toISOString(),
          })
          .eq('id', bookingId)
      } catch {
        // ignore
      }

      return {
        success: true,
        requestId: newReq.id,
        respondBy: newReq.respondBy,
      }
    }

    if (rpcRes.error) {
      console.error('RPC request_driver_cancellation error:', rpcRes.error)
      throw new Error(rpcRes.error.message || 'Failed to submit cancellation request')
    }
  }

  // Local/Offline mock fallback
  const newReq: CancelRequest = {
    id: `req-${Date.now()}`,
    bookingId,
    driverId: actorId || 'driver',
    ownerId: 'owner',
    reason,
    status: 'pending',
    requestedAt: new Date().toISOString(),
    respondBy: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    createdAt: new Date().toISOString(),
  }
  saveLocalCancelRequests([newReq, ...getLocalCancelRequests()])
  return { success: true, requestId: newReq.id, respondBy: newReq.respondBy }
}

/**
 * Owner or Admin decides cancellation via Postgres security definer RPC.
 */
export async function decideCancellation(
  requestId: string,
  approve: boolean,
  actorId?: string
): Promise<{ success: boolean; status: string; priority?: string }> {
  if (isSupabaseConfigured) {
    let rpcRes = await supabase.rpc('decide_cancellation', {
      p_request_id: requestId,
      p_approve: approve,
      p_actor_id: actorId || null,
    })

    if (rpcRes.error && rpcRes.error.message.includes('schema cache')) {
      rpcRes = await supabase.rpc('decide_cancellation', {
        p_request_id: requestId,
        p_approve: approve,
      })
    }

    if (rpcRes.data && !rpcRes.error) {
      return {
        success: true,
        status: rpcRes.data?.status || (approve ? 'approved' : 'rejected'),
        priority: rpcRes.data?.priority,
      }
    }

    if (
      rpcRes.error &&
      (rpcRes.error.message.includes('schema cache') ||
        rpcRes.error.code === 'PGRST202' ||
        rpcRes.error.code === '42883')
    ) {
      console.warn('decide_cancellation RPC not found in Supabase. Running fallback state.')
      const list = getLocalCancelRequests()
      const idx = list.findIndex((r) => r.id === requestId)
      let bookingId = ''
      if (idx !== -1) {
        list[idx].status = approve ? 'approved' : 'rejected'
        list[idx].decidedAt = new Date().toISOString()
        list[idx].decidedBy = actorId || 'owner'
        bookingId = list[idx].bookingId
        saveLocalCancelRequests(list)
      }

      if (bookingId) {
        try {
          if (approve) {
            let bRow: any = null
            const { data: bData } = await supabase
              .from('bookings')
              .select('date, time, start_datetime, driver_id')
              .eq('id', bookingId)
              .maybeSingle()
            if (bData) bRow = bData

            const remHours = getRemainingHours(bRow?.date, bRow?.time, bRow?.start_datetime)
            const isUrgent = remHours !== null && remHours <= 5
            const newPriority = isUrgent ? 'urgent' : 'high'

            const currentExcluded = Array.isArray(bRow?.excluded_driver_ids) ? bRow.excluded_driver_ids : []
            const driverToExclude = bRow?.driver_id || actorId || 'driver'
            const newExcluded = Array.from(new Set([...currentExcluded, driverToExclude]))

            await supabase
              .from('bookings')
              .update({
                status: 'open',
                driver_id: null,
                driver_name: null,
                driver_phone: null,
                priority: newPriority,
                is_urgent: isUrgent,
                cancelled_by: 'driver',
                reopened_at: new Date().toISOString(),
                reopened_from_driver: driverToExclude,
                excluded_driver_ids: newExcluded,
                updated_at: new Date().toISOString(),
              })
              .eq('id', bookingId)

            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
            }

            // Notify driver: "Cancellation Request Approved"
            if (bRow?.driver_id) {
              await supabase.from('notifications').insert({
                id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                user_id: bRow.driver_id,
                title: 'Cancellation Request Approved',
                message: `Your cancellation request for booking #${bookingId} was approved. You have been unassigned.`,
                type: 'cancel_approved',
                booking_id: bookingId,
                read: false,
                data: { bookingId, status: 'approved' },
                created_at: new Date().toISOString(),
              })
            }
          } else {
            let bRow: any = null
            const { data: bData } = await supabase
              .from('bookings')
              .select('driver_id')
              .eq('id', bookingId)
              .maybeSingle()
            if (bData) bRow = bData

            await supabase
              .from('bookings')
              .update({
                status: 'booked',
                updated_at: new Date().toISOString(),
              })
              .eq('id', bookingId)

            // Notify driver: "Cancellation Request Rejected"
            if (bRow?.driver_id) {
              await supabase.from('notifications').insert({
                id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                user_id: bRow.driver_id,
                title: 'Cancellation Request Rejected',
                message: `Your cancellation request for booking #${bookingId} was rejected by the owner. Please proceed with the scheduled pickup.`,
                type: 'cancel_rejected',
                booking_id: bookingId,
                read: false,
                data: { bookingId, status: 'rejected' },
                created_at: new Date().toISOString(),
              })
            }
          }
        } catch {
          // ignore
        }
      }

      return { success: true, status: approve ? 'approved' : 'rejected' }
    }

    if (rpcRes.error) {
      console.error('RPC decide_cancellation error:', rpcRes.error)
      throw new Error(rpcRes.error.message || 'Failed to process cancellation decision')
    }
  }

  // Local/Offline mock fallback
  const list = getLocalCancelRequests()
  const idx = list.findIndex((r) => r.id === requestId)
  if (idx !== -1) {
    list[idx].status = approve ? 'approved' : 'rejected'
    list[idx].decidedAt = new Date().toISOString()
    list[idx].decidedBy = actorId || 'owner'
    saveLocalCancelRequests(list)
  }
  return { success: true, status: approve ? 'approved' : 'rejected' }
}

/**
 * Fetches the active pending cancellation request for a specific booking.
 */
export async function fetchActiveCancelRequestForBooking(
  bookingId: string
): Promise<CancelRequest | null> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('cancel_requests')
      .select('*')
      .eq('booking_id', bookingId)
      .in('status', ['pending', 'escalated'])
      .order('requested_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) {
      // Table doesn't exist yet on remote, return local fallback
      const list = getLocalCancelRequests()
      const match = list.find(
        (r) => r.bookingId === bookingId && (r.status === 'pending' || r.status === 'escalated')
      )
      return match || null
    }

    if (data) {
      return mapDbRowToCancelRequest(data)
    }
  }

  const list = getLocalCancelRequests()
  const match = list.find(
    (r) => r.bookingId === bookingId && (r.status === 'pending' || r.status === 'escalated')
  )
  return match || null
}

/**
 * Fetches all pending cancel requests for a car owner.
 */
export async function fetchPendingCancelRequestsForOwner(
  ownerId: string
): Promise<CancelRequest[]> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('cancel_requests')
      .select('*, booking:bookings(*)')
      .eq('owner_id', ownerId)
      .eq('status', 'pending')
      .order('requested_at', { ascending: false })

    if (error) {
      return getLocalCancelRequests().filter((r) => r.status === 'pending')
    }

    return (data || []).map((row) => {
      const cr = mapDbRowToCancelRequest(row)
      if (row.booking) {
        cr.booking = mapDbRowToBooking(row.booking)
        cr.driverName = row.booking.driver_name
        cr.driverPhone = row.booking.driver_phone
      }
      return cr
    })
  }

  return getLocalCancelRequests().filter((r) => r.ownerId === ownerId && r.status === 'pending')
}

/**
 * Admin view: Fetches all escalated cancellation requests with booking details.
 */
export async function fetchEscalatedCancelRequests(): Promise<CancelRequest[]> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('cancel_requests')
      .select('*, booking:bookings(*)')
      .eq('status', 'escalated')
      .order('requested_at', { ascending: false })

    if (error) {
      return getLocalCancelRequests().filter((r) => r.status === 'escalated')
    }

    return (data || []).map((row) => {
      const cr = mapDbRowToCancelRequest(row)
      if (row.booking) {
        cr.booking = mapDbRowToBooking(row.booking)
        cr.driverName = row.booking.driver_name
        cr.driverPhone = row.booking.driver_phone
      }
      return cr
    })
  }

  return getLocalCancelRequests().filter((r) => r.status === 'escalated')
}

/**
 * Escalate stale requests via RPC.
 */
export async function triggerEscalateStaleRequests(): Promise<number> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.rpc('escalate_stale_cancel_requests')
    if (error) {
      console.warn('RPC escalate_stale_cancel_requests error:', error)
      return 0
    }
    return Number(data || 0)
  }
  return 0
}

/**
 * Subscribes to real-time `cancel_requests` table changes.
 */
export function subscribeToCancelRequests(
  onChange: (payload: any) => void
): () => void {
  return createResilientRealtimeSubscription({
    channelPrefix: 'cancel-requests-channel',
    tables: [{ table: 'cancel_requests', event: '*' }],
    debounceMs: 0,
    onEvent: (payload) => onChange(payload),
    onReconnect: () => onChange({ eventType: 'RECONNECT' }),
  })
}

