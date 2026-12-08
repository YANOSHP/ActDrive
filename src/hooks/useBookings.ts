import { useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  fetchSupabaseOpenBookings,
  fetchSupabaseOwnerBookings,
  fetchSupabaseDriverBookings,
  fetchSupabaseBookingById,
  fetchSupabaseAllBookings,
  subscribeToSupabaseBookings,
  createSupabaseBooking,
  acceptSupabaseBooking,
  updateSupabaseBookingStatus,
  driverCancelSupabaseBooking,
  rateSupabaseDriver,
  getSupabaseBookingPrivate,
  extendSupabaseBooking,
  shortenSupabaseBooking,
  acknowledgeSupabaseExtension,
  saveSupabaseUserCar,
  checkSupabaseDriverAvailability,
  updateBookingDetailsByOwner,
  OwnerBookingEditInput,
  escalateSupabaseBookingPriority,
  rescheduleBookingRpc,
  extendBookingWindowRpc,
  boostBookingPriceRpc,
  cancelExpiredBookingRpc,
  cancelBookingByOwnerRpc,
  adminAssignDriverRpc,
  requestSupabaseStartRideOtp,
  verifySupabaseStartRideOtp,
  requestSupabaseCompleteRideOtp,
  verifySupabaseCompleteRideOtp,
  confirmDriverArrival,
  requestStartOtpGps,
  verifyStartOtpGps,
  requestCompleteOtpGps,
  verifyCompleteOtpGps,
} from '@/services/supabaseService'
import { Booking, BookingPrivate, SavedCar } from '@/types'
import { computeBookingPriority } from '@/lib/bookingPriority'
import { isRidePickupExpired, checkDriverRideConflict, CONFLICT_ERROR_MESSAGE } from '@/lib/rideScheduling'
import { cancelDriverBookingDirect, reassignDelayedNextTrip as cancelServiceReassignDelayedNextTrip } from '@/services/cancellationService'
import toast from 'react-hot-toast'
import { T } from '@/constants/text'

// In-memory demo bookings store when Supabase is not configured yet
let mockBookings: Booking[] = []
let mockPrivate: Record<string, BookingPrivate> = {}

// ─── Owner hooks ────────────────────────────────────────────────────────────

export function useOwnerBookings(ownerId: string | undefined) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!ownerId) {
      setBookings([])
      setLoading(false)
      return
    }

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseOwnerBookings(ownerId)
          .then((res) => {
            if (active) {
              const nowMs = Date.now()
              const mapped = res.map((b) => {
                if (b.status === 'open' && isRidePickupExpired(b.date, b.time, b.startDatetime, nowMs)) {
                  return { ...b, status: 'expired' as const }
                }
                return b
              })
              setBookings(mapped)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useOwnerBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load, { key: 'owner_id', value: ownerId })
      const handleCustom = () => load()
      window.addEventListener('actdrive:bookings-changed', handleCustom)
      return () => {
        active = false
        unsub()
        window.removeEventListener('actdrive:bookings-changed', handleCustom)
      }
    }

    // Mock fallback
    const nowMs = Date.now()
    const list = mockBookings
      .filter((b) => b.ownerId === ownerId)
      .map((b) => {
        if (b.status === 'open' && isRidePickupExpired(b.date, b.time, b.startDatetime, nowMs)) {
          return { ...b, status: 'expired' as const }
        }
        return b
      })
    setBookings(list)
    setLoading(false)
  }, [ownerId])

  // Live priority escalation and auto-expiry check: automatically marks expired rides and escalates <= 5h
  useEffect(() => {
    if (bookings.length === 0) return

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      const nowMs = Date.now()
      setBookings((prev) => {
        let hasChanges = false
        const next: Booking[] = prev.map((b) => {
          // 1. Auto-expire unaccepted open rides whose pickup time has passed
          if (b.status === 'open' && isRidePickupExpired(b.date, b.time, b.startDatetime, nowMs)) {
            hasChanges = true
            return { ...b, status: 'expired' as const }
          }

          // 2. Priority escalation
          if (b.status === 'open' && b.priority === 'normal' && !b.isUrgent) {
            const evaluated = computeBookingPriority(b)
            if (evaluated === 'high') {
              hasChanges = true
              escalateSupabaseBookingPriority(b.id).catch(() => {})
              return { ...b, priority: 'high' as const }
            }
          }
          return b
        })
        return hasChanges ? next : prev
      })
    }, 5000)

    return () => clearInterval(timer)
  }, [bookings.length])

  return { bookings, loading }
}

// ─── Driver hooks ────────────────────────────────────────────────────────────

export function useOpenBookings(city?: string | undefined, driverId?: string | undefined) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseOpenBookings(city, driverId)
          .then((res) => {
            if (active) {
              setBookings(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useOpenBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load)
      const handleCustom = () => load()
      window.addEventListener('actdrive:bookings-changed', handleCustom)
      return () => {
        active = false
        unsub()
        window.removeEventListener('actdrive:bookings-changed', handleCustom)
      }
    }

    // Mock fallback
    let list = mockBookings.filter((b) => b.status === 'open' && !isRidePickupExpired(b.date, b.time, b.startDatetime))
    if (city && city !== 'all' && city.trim()) {
      const target = city.toLowerCase().trim()
      list = list.filter((b) => (b.city || '').toLowerCase().trim() === target)
    }
    setBookings(list)
    setLoading(false)
  }, [city, driverId])

  // Live priority escalation & expired ride cleanup check: automatically removes expired open rides and escalates <= 5h
  useEffect(() => {
    if (bookings.length === 0) return

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      const nowMs = Date.now()
      setBookings((prev) => {
        let hasChanges = false

        // Automatically hide unaccepted expired rides from driver feed
        const nonExpired = prev.filter((b) => {
          if (b.status === 'open' && isRidePickupExpired(b.date, b.time, b.startDatetime, nowMs)) {
            hasChanges = true
            return false
          }
          return true
        })

        const next: Booking[] = nonExpired.map((b) => {
          if (b.status === 'open' && b.priority === 'normal' && !b.isUrgent) {
            const evaluated = computeBookingPriority(b)
            if (evaluated === 'high') {
              hasChanges = true
              escalateSupabaseBookingPriority(b.id).catch(() => {})
              return { ...b, priority: 'high' as const }
            }
          }
          return b
        })
        return hasChanges ? next : prev
      })
    }, 5000)

    return () => clearInterval(timer)
  }, [bookings.length])

  return { bookings, loading }
}

export function useDriverBookings(driverId: string | undefined) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!driverId) {
      setBookings([])
      setLoading(false)
      return
    }

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseDriverBookings(driverId)
          .then((res) => {
            if (active) {
              const nowMs = Date.now()
              const normalized = res.map((b) => {
                if (
                  b.status === 'open' &&
                  isRidePickupExpired(b.date, b.time, b.startDatetime, nowMs)
                ) {
                  return { ...b, status: 'expired' as const }
                }
                return b
              })
              setBookings(normalized)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useDriverBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load, undefined, (payload) => {
        const newDriverId = (payload.new as any)?.driver_id
        const oldDriverId = (payload.old as any)?.driver_id
        return newDriverId === driverId || oldDriverId === driverId
      })
      const handleCustom = () => load()
      window.addEventListener('actdrive:bookings-changed', handleCustom)
      return () => {
        active = false
        unsub()
        window.removeEventListener('actdrive:bookings-changed', handleCustom)
      }
    }

    // Mock fallback
    const list = mockBookings.filter((b) => b.driverId === driverId)
    setBookings(list)
    setLoading(false)
  }, [driverId])

  return { bookings, loading }
}

// ─── Single booking ───────────────────────────────────────────────────────────

export function useBooking(bookingId: string | undefined) {
  const [booking, setBooking] = useState<Booking | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!bookingId) {
      setBooking(null)
      setLoading(false)
      return
    }

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseBookingById(bookingId)
          .then((res) => {
            if (active) {
              const nowMs = Date.now()
              if (res && res.status === 'open' && isRidePickupExpired(res.date, res.time, res.startDatetime, nowMs)) {
                res = { ...res, status: 'expired' }
              }
              setBooking(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useBooking error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load, { key: 'id', value: bookingId })
      const handleCustom = () => load()
      window.addEventListener('actdrive:bookings-changed', handleCustom)
      return () => {
        active = false
        unsub()
        window.removeEventListener('actdrive:bookings-changed', handleCustom)
      }
    }

    const found = mockBookings.find((b) => b.id === bookingId) || null
    const nowMs = Date.now()
    if (found && found.status === 'open' && isRidePickupExpired(found.date, found.time, found.startDatetime, nowMs)) {
      setBooking({ ...found, status: 'expired' })
    } else {
      setBooking(found)
    }
    setLoading(false)
  }, [bookingId])

  // Live priority escalation and auto-expiry check for single booking
  useEffect(() => {
    if (!booking || booking.status !== 'open') {
      return
    }

    const checkStatus = () => {
      const nowMs = Date.now()
      // 1. Check if unaccepted open ride has passed pickup time (expired)
      if (isRidePickupExpired(booking.date, booking.time, booking.startDatetime, nowMs)) {
        setBooking((prev) => (prev ? { ...prev, status: 'expired' } : prev))
        return
      }

      // 2. Priority escalation
      if (booking.priority === 'normal' && !booking.isUrgent) {
        const evaluated = computeBookingPriority(booking)
        if (evaluated === 'high') {
          setBooking((prev) => (prev ? { ...prev, priority: 'high' } : prev))
          escalateSupabaseBookingPriority(booking.id).catch(() => {})
        }
      }
    }

    checkStatus()
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      checkStatus()
    }, 5000)
    return () => clearInterval(timer)
  }, [booking?.id, booking?.status, booking?.priority, booking?.date, booking?.time, booking?.startDatetime])

  const refresh = () => {
    if (!bookingId) return
    if (isSupabaseConfigured) {
      fetchSupabaseBookingById(bookingId).then((res) => setBooking(res))
    } else {
      const found = mockBookings.find((b) => b.id === bookingId) || null
      setBooking(found ? { ...found } : null)
    }
  }

  return { booking, loading, refresh }
}

// ─── Actions ─────────────────────────────────────────────────────────────────

export async function acceptBooking(
  bookingId: string,
  driver: { uid: string; name: string; phone: string }
): Promise<boolean> {
  if (isSupabaseConfigured) {
    try {
      const ok = await acceptSupabaseBooking(bookingId, driver)
      if (!ok) {
        toast.error(T.rideTaken)
        return false
      }

      // Owner and driver confirmations are sent by the database trigger.
      return true
    } catch (err: any) {
      const msg = err?.message || ''
      if (msg.includes('You already have a ride scheduled during this time')) {
        toast.error(CONFLICT_ERROR_MESSAGE)
        return false
      }
      if (msg.includes('expired')) {
        toast.error('This ride has already expired as the scheduled pickup time has passed.')
        return false
      }
      if (msg.includes('cannot accept this trip because you previously cancelled it')) {
        toast.error('You cannot accept this trip because you previously cancelled it.')
        return false
      }
      toast.error(msg || T.rideTaken)
      return false
    }
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b || b.status !== 'open') {
    toast.error(T.rideTaken)
    return false
  }

  if (isRidePickupExpired(b.date, b.time, b.startDatetime)) {
    toast.error('This ride has already expired as the scheduled pickup time has passed.')
    return false
  }

  const driverActiveRides = mockBookings.filter(
    (item) =>
      item.driverId === driver.uid &&
      ['booked', 'started', 'confirmed'].includes(item.status) &&
      item.id !== bookingId
  )
  const conflict = checkDriverRideConflict(b, driverActiveRides)
  if (conflict.hasConflict) {
    toast.error(CONFLICT_ERROR_MESSAGE)
    return false
  }

  b.status = 'booked'
  b.driverId = driver.uid
  b.driverName = driver.name
  b.driverPhone = driver.phone

  return true
}

export async function updateBookingStatus(
  bookingId: string,
  status: 'open' | 'booked' | 'started' | 'completed' | 'cancelled' | 'cancel_requested',
  extraFields?: Record<string, unknown>
) {
  if (isSupabaseConfigured) {
    await updateSupabaseBookingStatus(bookingId, status, extraFields)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.status = status
    if (status === 'cancelled') {
      b.cancelledBy = (extraFields?.cancelledBy as any) || 'owner'
      b.cancelledAt = (extraFields?.cancelledAt as string) || new Date().toISOString()
      b.cancelReason = (extraFields?.cancelReason as string) || 'Cancelled'
    }
    Object.assign(b, extraFields || {})
  }
}

/**
 * Driver requests Start Ride OTP, revealing it to the car owner on demand.
 */
export async function requestStartRideOtp(bookingId: string): Promise<boolean> {
  if (isSupabaseConfigured) {
    return await requestSupabaseStartRideOtp(bookingId)
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.startOtpRequested = true
    b.startOtpRequestedAt = new Date().toISOString()
    if (!b.startOtp) b.startOtp = '4821'
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
    return true
  }
  return false
}

/**
 * Driver submits Start Ride OTP obtained from car owner.
 */
export async function verifyStartRideOtp(
  bookingId: string,
  enteredOtp: string
): Promise<{ success: boolean; message?: string }> {
  if (isSupabaseConfigured) {
    return await verifySupabaseStartRideOtp(bookingId, enteredOtp)
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false, message: 'Booking not found.' }
  if (b.startOtp && b.startOtp.trim() !== enteredOtp.trim()) {
    return { success: false, message: 'Invalid Start OTP. Please ask the car owner.' }
  }
  b.status = 'started'
  b.startOtpVerified = true
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

/**
 * Driver requests Complete Ride OTP, revealing it to the car owner on demand.
 */
export async function requestCompleteRideOtp(bookingId: string): Promise<boolean> {
  if (isSupabaseConfigured) {
    return await requestSupabaseCompleteRideOtp(bookingId)
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.completeOtpRequested = true
    b.completeOtpRequestedAt = new Date().toISOString()
    if (!b.endOtp) b.endOtp = '7390'
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
    return true
  }
  return false
}

/**
 * Driver submits End Ride OTP obtained from car owner after vehicle handover.
 */

/**
 * Driver confirms arrival at pickup location (GPS verified within 150m).
 */
export async function confirmArrival(
  bookingId: string,
  lat: number,
  lng: number,
  accuracy?: number | null
): Promise<{ success: boolean; message?: string; distanceM?: number }> {
  if (isSupabaseConfigured) {
    return await confirmDriverArrival(bookingId, lat, lng, accuracy)
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.status = 'driver_arrived'
    b.driverArrivedAt = new Date().toISOString()
    b.driverArrivedLat = lat
    b.driverArrivedLng = lng
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
    return { success: true }
  }
  return { success: false, message: 'Booking not found' }
}

/**
 * Driver slides to start trip, generating start OTP (GPS verified within 150m).
 */
export async function requestStartOtp(
  bookingId: string,
  lat?: number,
  lng?: number,
  accuracy?: number | null
): Promise<{ success: boolean; message?: string }> {
  if (isSupabaseConfigured && lat !== undefined && lng !== undefined) {
    return await requestStartOtpGps(bookingId, lat, lng, accuracy)
  }
  if (isSupabaseConfigured) {
    const ok = await requestSupabaseStartRideOtp(bookingId)
    return { success: ok }
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.status = 'start_pending'
    b.startOtpRequested = true
    b.startOtpRequestedAt = new Date().toISOString()
    if (!b.startOtp) b.startOtp = '4821'
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
    return { success: true }
  }
  return { success: false, message: 'Booking not found' }
}

/**
 * Driver submits Start Ride OTP obtained from car owner.
 */
export async function verifyStartOtp(
  bookingId: string,
  enteredOtp: string,
  lat?: number,
  lng?: number
): Promise<{ success: boolean; message?: string }> {
  if (isSupabaseConfigured && lat !== undefined && lng !== undefined) {
    return await verifyStartOtpGps(bookingId, enteredOtp, lat, lng)
  }
  if (isSupabaseConfigured) {
    return await verifySupabaseStartRideOtp(bookingId, enteredOtp)
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false, message: 'Booking not found.' }
  if (b.startOtp && b.startOtp.trim() !== enteredOtp.trim()) {
    return { success: false, message: 'Invalid Start OTP. Please ask the car owner.' }
  }
  b.status = 'started'
  b.startOtpVerified = true
  b.tripStartedAt = new Date().toISOString()
  if (lat) b.tripStartedLat = lat
  if (lng) b.tripStartedLng = lng
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

/**
 * Driver requests Complete Ride OTP, revealing it to the car owner on demand.
 */
export async function requestCompleteOtp(
  bookingId: string,
  lat?: number,
  lng?: number,
  accuracy?: number | null
): Promise<{ success: boolean; message?: string }> {
  if (isSupabaseConfigured && lat !== undefined && lng !== undefined) {
    return await requestCompleteOtpGps(bookingId, lat, lng, accuracy)
  }
  if (isSupabaseConfigured) {
    const ok = await requestSupabaseCompleteRideOtp(bookingId)
    return { success: ok }
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.status = 'complete_pending'
    b.completeOtpRequested = true
    b.completeOtpRequestedAt = new Date().toISOString()
    if (!b.endOtp) b.endOtp = '7390'
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
    return { success: true }
  }
  return { success: false, message: 'Booking not found' }
}

/**
 * Driver submits End Ride OTP obtained from car owner after vehicle handover.
 */
export async function verifyCompleteOtp(
  bookingId: string,
  enteredOtp: string,
  lat?: number,
  lng?: number,
  settlement?: {
    method: 'cash' | 'upi'
    amount: number
    notes?: string
    driverUpiId?: string
  }
): Promise<{ success: boolean; message?: string; platformFee?: number }> {
  if (isSupabaseConfigured && lat !== undefined && lng !== undefined) {
    return await verifyCompleteOtpGps(bookingId, enteredOtp, lat, lng, settlement)
  }
  if (isSupabaseConfigured) {
    return await verifySupabaseCompleteRideOtp(bookingId, enteredOtp, settlement || { method: 'cash', amount: 0 })
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false, message: 'Booking not found.' }
  if (b.endOtp && b.endOtp.trim() !== enteredOtp.trim()) {
    return { success: false, message: 'Invalid End OTP. Please check with the car owner after vehicle handover.' }
  }
  b.status = 'completed'
  b.completeOtpVerified = true
  b.tripCompletedAt = new Date().toISOString()
  if (lat) b.tripCompletedLat = lat
  if (lng) b.tripCompletedLng = lng
  if (settlement) {
    b.paymentMethod = settlement.method
    b.collectedAmount = settlement.amount
    b.collectedAt = new Date().toISOString()
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

export async function verifyCompleteRideOtp(
  bookingId: string,
  enteredOtp: string,
  settlement: {
    method: 'cash' | 'upi'
    amount: number
    notes?: string
    driverUpiId?: string
  }
): Promise<{ success: boolean; message?: string; platformFee?: number; commissionPaymentId?: string }> {
  if (isSupabaseConfigured) {
    return await verifySupabaseCompleteRideOtp(bookingId, enteredOtp, settlement)
  }
  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false, message: 'Booking not found.' }
  if (b.endOtp && b.endOtp.trim() !== enteredOtp.trim()) {
    return { success: false, message: 'Invalid End OTP. Please check with the car owner after vehicle handover.' }
  }
  b.status = 'completed'
  b.completeOtpVerified = true
  b.paymentMethod = settlement.method
  b.collectedAmount = settlement.amount
  b.collectedAt = new Date().toISOString()
  b.paymentSettlement = {
    ...settlement,
    collectedAt: new Date().toISOString(),
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

export async function driverCancelBooking(
  bookingId: string,
  reason: string = 'Driver requested cancellation',
  actorId?: string
) {
  if (isSupabaseConfigured) {
    await driverCancelSupabaseBooking(bookingId, reason, actorId)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.status = 'cancelled'
    b.cancelledBy = 'driver'
    b.cancelReason = reason
    b.cancelledAt = new Date().toISOString()
  }
}

/**
 * Driver directly cancels booking without owner approval when > 5 hours remain before pickup.
 */
export async function driverDirectCancelBooking(
  bookingId: string,
  reason: string = 'Driver direct cancellation (>5h notice)',
  actorId?: string
) {
  return await cancelDriverBookingDirect(bookingId, reason, actorId)
}

/**
 * Reassigns an upcoming next trip when current trip is running late / delayed.
 */
export async function reassignDelayedNextTrip(
  nextBookingId: string,
  currentBookingId?: string,
  delayReason: string = 'Current trip running late',
  actorId?: string
) {
  const found = mockBookings.find((b) => b.id === nextBookingId)
  if (found) {
    found.status = 'open'
    found.reopenedFromDriver = actorId || found.driverId || undefined
    found.driverId = null
    found.driverName = null
    found.driverPhone = null
    found.priority = 'high'
    found.reopenedAt = new Date().toISOString()
    found.excludedDriverIds = Array.from(new Set([...(found.excludedDriverIds || []), actorId || '']))
  }
  return await cancelServiceReassignDelayedNextTrip(nextBookingId, currentBookingId, delayReason, actorId)
}

export async function rateDriver(bookingId: string, driverId: string, rating: number) {
  if (isSupabaseConfigured) {
    await rateSupabaseDriver(bookingId, driverId, rating)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.rating = rating
  }
}

// ─── Private details ─────────────────────────────────────────────────────────

export async function saveBookingPrivate(bookingId: string, details: BookingPrivate) {
  mockPrivate[bookingId] = details
}

export async function getBookingPrivate(bookingId: string): Promise<BookingPrivate | null> {
  if (isSupabaseConfigured) {
    const data = await getSupabaseBookingPrivate(bookingId)
    if (data) return data
  }
  return mockPrivate[bookingId] || null
}

// ─── Create booking ───────────────────────────────────────────────────────────

/** Next booking number for the offline demo store (the database assigns real ones). */
function getNextMockBookingId(): string {
  const numericIds = (mockBookings || [])
    .map((b) => parseInt(b.id, 10))
    .filter((n) => !isNaN(n) && n >= 1000)
  const max = numericIds.length > 0 ? Math.max(...numericIds) : 1000
  return String(max + 1)
}

export async function createBooking(
  data: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>,
  privateDetails: BookingPrivate
): Promise<string> {
  const evaluatedPriority = computeBookingPriority(data)
  const preparedData = {
    ...data,
    priority: data.priority === 'urgent' || data.isUrgent ? 'urgent' : (data.priority || evaluatedPriority),
  }

  if (isSupabaseConfigured) {
    // Eligible drivers are alerted by the database trigger (trg_booking_lifecycle_notify).
    return await createSupabaseBooking(preparedData, privateDetails)
  }

  const bookingId = getNextMockBookingId()
  const newBooking: Booking = {
    ...preparedData,
    id: bookingId,
    createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 } as any,
    updatedAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 } as any,
  }
  mockBookings.unshift(newBooking)
  mockPrivate[bookingId] = privateDetails

  return bookingId
}

// ─── Trip Extension & Shortening Logic ────────────────────────────────────────

export async function checkDriverAvailability(
  driverId: string,
  startIso: string,
  endIso: string,
  excludeBookingId?: string
): Promise<boolean> {
  if (isSupabaseConfigured) {
    return await checkSupabaseDriverAvailability(driverId, startIso, endIso, excludeBookingId)
  }
  return true
}

export async function extendBooking(
  bookingId: string,
  params: {
    newEndDatetime: string
    additionalFare: number
    additionalDriverPay: number
    reason?: string
    forceReassign?: boolean
  }
): Promise<{ success: boolean; conflict?: boolean; message?: string }> {
  if (isSupabaseConfigured) {
    return await extendSupabaseBooking(bookingId, params)
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false, message: 'Booking not found' }
  b.endDatetime = params.newEndDatetime
  b.price = (b.price || 0) + params.additionalFare
  b.driverPay = (b.driverPay || 0) + params.additionalDriverPay
  b.isExtended = true
  return { success: true }
}

export async function shortenBooking(
  bookingId: string,
  params: {
    newEndDatetime: string
    fareAdjustment: number
    driverPayAdjustment: number
  }
): Promise<{ success: boolean }> {
  if (isSupabaseConfigured) {
    return await shortenSupabaseBooking(bookingId, params)
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false }
  b.endDatetime = params.newEndDatetime
  b.price = Math.max(150, (b.price || 0) - params.fareAdjustment)
  b.driverPay = Math.max(100, (b.driverPay || 0) - params.driverPayAdjustment)
  return { success: true }
}

export async function acknowledgeExtension(bookingId: string, extensionId: string) {
  if (isSupabaseConfigured) {
    await acknowledgeSupabaseExtension(bookingId, extensionId)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b && b.extensions) {
    b.extensions = b.extensions.map((e) =>
      e.id === extensionId ? { ...e, acknowledgedByDriver: true } : e
    )
  }
}

/**
 * Edit booking details by owner (pickup, dropoff, schedule, duration/days, vehicle, notes)
 * and automatically notify the assigned driver.
 */
export async function editBookingDetails(
  bookingId: string,
  updates: OwnerBookingEditInput
): Promise<{ success: boolean; changes: string[]; error?: string }> {
  return await updateBookingDetailsByOwner(bookingId, updates)
}

// ─── Saved Cars Helpers ──────────────────────────────────────────────────────

export async function saveUserCar(uid: string, car: Omit<SavedCar, 'id'>): Promise<SavedCar> {
  const newCar: SavedCar = {
    ...car,
    id: 'car-' + Date.now().toString(36),
  }

  if (isSupabaseConfigured) {
    await saveSupabaseUserCar(uid, newCar).catch((e) =>
      console.warn('Could not save car to Supabase:', e)
    )
  }

  try {
    const local = JSON.parse(localStorage.getItem(`saved_cars_${uid}`) || '[]')
    localStorage.setItem(`saved_cars_${uid}`, JSON.stringify([...local, newCar]))
  } catch {}

  return newCar
}

export function getUserSavedCars(uid: string | undefined): SavedCar[] {
  if (!uid) return []
  try {
    return JSON.parse(localStorage.getItem(`saved_cars_${uid}`) || '[]')
  } catch {
    return []
  }
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export function useAllBookings() {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseAllBookings()
          .then((res) => {
            if (active) {
              setBookings(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useAllBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load)
      const handleCustom = () => load()
      window.addEventListener('actdrive:bookings-changed', handleCustom)
      return () => {
        active = false
        unsub()
        window.removeEventListener('actdrive:bookings-changed', handleCustom)
      }
    }

    setBookings(mockBookings)
    setLoading(false)
  }, [])

  return { bookings, loading }
}

// ─── Expired Booking Owner Recovery Operations ────────────────────────────────

export async function rescheduleBooking(
  bookingId: string,
  newStartDatetime: string,
  newEndDatetime?: string,
  actorId?: string
) {
  return await rescheduleBookingRpc(bookingId, newStartDatetime, newEndDatetime, actorId)
}

export async function extendBookingWindow(
  bookingId: string,
  extraHours: number,
  actorId?: string
) {
  return await extendBookingWindowRpc(bookingId, extraHours, actorId)
}

export async function boostBookingPrice(
  bookingId: string,
  newDriverPay: number,
  actorId?: string
) {
  return await boostBookingPriceRpc(bookingId, newDriverPay, actorId)
}

export async function cancelExpiredBooking(
  bookingId: string,
  actorId?: string
) {
  return await cancelExpiredBookingRpc(bookingId, actorId)
}

export async function cancelBookingByOwner(
  bookingId: string,
  reason: string = 'Cancelled by owner',
  actorId?: string
) {
  return await cancelBookingByOwnerRpc(bookingId, reason, actorId)
}

export async function adminAssignDriver(
  bookingId: string,
  driverId: string,
  actorId?: string
) {
  return await adminAssignDriverRpc(bookingId, driverId, actorId)
}
