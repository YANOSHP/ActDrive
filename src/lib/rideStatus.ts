import type { Booking, BookingStatus } from '../types/index.ts'
import { isRidePickupExpired } from './rideScheduling.ts'

export type RideCategory =
  | 'requested'
  | 'assigned'
  | 'ongoing'
  | 'completed'
  | 'cancelled'
  | 'expired'

/**
 * Evaluates the effective status of a booking, ensuring any open booking
 * past its scheduled pickup window is treated consistently as `expired`
 * across Owner, Driver, and Admin views.
 */
export function getEffectiveBookingStatus(
  booking: Pick<Booking, 'status' | 'date' | 'time' | 'startDatetime'>,
  nowMs = Date.now()
): BookingStatus {
  if (booking.status === 'expired') return 'expired'
  if (
    (booking.status === 'open' || booking.status === 'awaiting_payment') &&
    isRidePickupExpired(booking.date, booking.time, booking.startDatetime, nowMs)
  ) {
    return 'expired'
  }
  return booking.status
}

/**
 * Maps a booking to one of the 6 separated lifecycle categories.
 * Cancelled and expired rides are strictly separated from active/upcoming categories.
 */
export function categorizeBooking(
  booking: Pick<Booking, 'status' | 'date' | 'time' | 'startDatetime'>,
  nowMs = Date.now()
): RideCategory {
  const effective = getEffectiveBookingStatus(booking, nowMs)

  switch (effective) {
    case 'awaiting_payment':
    case 'open':
      return 'requested'
    case 'booked':
    case 'driver_arrived':
    case 'start_pending':
    case 'cancel_requested':
      return 'assigned'
    case 'started':
    case 'complete_pending':
      return 'ongoing'
    case 'completed':
      return 'completed'
    case 'cancelled':
      return 'cancelled'
    case 'expired':
      return 'expired'
    default:
      return 'requested'
  }
}

export function isBookingActiveOrUpcoming(
  booking: Pick<Booking, 'status' | 'date' | 'time' | 'startDatetime'>,
  nowMs = Date.now()
): boolean {
  const cat = categorizeBooking(booking, nowMs)
  return cat === 'requested' || cat === 'assigned' || cat === 'ongoing'
}
