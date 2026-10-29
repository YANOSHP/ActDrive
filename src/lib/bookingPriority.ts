import type { Booking, BookingPriority } from '../types/index.ts'
import { getRemainingHours } from './timeUtils.ts'

export interface BookingPriorityEvaluationInput {
  status?: string | null
  date?: string | null
  time?: string | null
  startDatetime?: string | null
  priority?: BookingPriority | null
  isUrgent?: boolean | null
  reopenedAt?: string | null
}

/**
 * Standardized High-Priority Ride Evaluation Rules:
 *
 * 1. Normal Priority by Default:
 *    Every newly created ride should display as Normal if scheduled pickup is > 5 hours away.
 *
 * 2. Booking Within 5 Hours:
 *    If booked with pickup <= 5 hours away, automatically marked High Priority upon creation.
 *
 * 3. Unaccepted Ride Escalation:
 *    If a ride remains unaccepted (status === 'open'), automatically changes from Normal to High Priority
 *    when remaining time until pickup reaches 5 hours or less.
 *
 * 4. Live Priority Updates:
 *    Uses actual scheduled pickup date and time to calculate remaining time without requiring page reload.
 *
 * 5. Accepted Rides:
 *    Do NOT automatically escalate a ride that has already been accepted (status !== 'open').
 *    Automatic escalation applies ONLY to rides that are open and unaccepted.
 */
export function computeBookingPriority(
  booking: BookingPriorityEvaluationInput | Partial<Booking> | null | undefined,
  referenceTime: number | Date = Date.now()
): BookingPriority {
  if (!booking) return 'normal'

  // 0. Expired or cancelled bookings are inactive
  if (booking.status === 'expired' || booking.status === 'cancelled') {
    return 'normal'
  }

  // 1. Explicit urgent rides always stay urgent
  if (booking.isUrgent || booking.priority === 'urgent') {
    return 'urgent'
  }

  // 2. Accepted / non-open rides do NOT automatically escalate to high priority.
  // Preserve their assigned priority (or default to normal).
  if (booking.status && booking.status !== 'open') {
    return booking.priority === 'high' ? 'high' : 'normal'
  }

  // 3. Trip reopened from driver cancellation approval is already high/urgent
  if (booking.reopenedAt || booking.priority === 'high') {
    return 'high'
  }

  // 4. For open / unaccepted rides: calculate remaining time until pickup
  const remHours = getRemainingHours(
    booking.date,
    booking.time,
    booking.startDatetime,
    referenceTime
  )

  // 5. 5-Hour Threshold: <= 5 hours escalates to 'high', > 5 hours remains 'normal'
  if (remHours !== null && remHours <= 5) {
    return 'high'
  }

  return 'normal'
}

/**
 * Checks if a booking is currently high priority.
 */
export function isBookingHighPriority(
  booking: BookingPriorityEvaluationInput | Partial<Booking> | null | undefined,
  referenceTime: number | Date = Date.now()
): boolean {
  return computeBookingPriority(booking, referenceTime) === 'high'
}

/**
 * Checks if a booking is currently urgent.
 */
export function isBookingUrgent(
  booking: BookingPriorityEvaluationInput | Partial<Booking> | null | undefined
): boolean {
  if (!booking) return false
  return Boolean(booking.isUrgent || booking.priority === 'urgent')
}

/**
 * Checks if a booking is normal priority.
 */
export function isBookingNormal(
  booking: BookingPriorityEvaluationInput | Partial<Booking> | null | undefined,
  referenceTime: number | Date = Date.now()
): boolean {
  return computeBookingPriority(booking, referenceTime) === 'normal'
}
