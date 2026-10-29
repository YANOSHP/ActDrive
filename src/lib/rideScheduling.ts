import type { Booking } from '../types/index.ts'
import { parsePickupDateTime } from './timeUtils.ts'

export interface BookingInterval {
  startMs: number
  endMs: number
  startDate: Date
  endDate: Date
}

/**
 * Checks whether a ride's scheduled pickup time has already passed.
 * Returns true if pickup time <= referenceTimeMs.
 */
export function isRidePickupExpired(
  dateStr?: string | null,
  timeStr?: string | null,
  startDatetime?: string | null,
  referenceTimeMs: number = Date.now()
): boolean {
  const pickupDate = parsePickupDateTime(dateStr, timeStr, startDatetime)
  if (!pickupDate) return false
  return pickupDate.getTime() <= referenceTimeMs
}

/**
 * Extracts and calculates the full start and end time interval for a booking.
 * Accounts for startDatetime/date/time and endDatetime/durationDays/durationHours/days.
 */
export function getBookingTimeInterval(
  booking: Partial<Booking> | null | undefined
): BookingInterval | null {
  if (!booking) return null

  const startDate = parsePickupDateTime(booking.date, booking.time, booking.startDatetime)
  if (!startDate || isNaN(startDate.getTime())) return null

  const startMs = startDate.getTime()
  let endMs: number

  if (booking.endDatetime) {
    const parsedEnd = new Date(booking.endDatetime)
    if (!isNaN(parsedEnd.getTime()) && parsedEnd.getTime() > startMs) {
      endMs = parsedEnd.getTime()
    } else {
      endMs = deriveEndFromDuration(startMs, booking)
    }
  } else {
    endMs = deriveEndFromDuration(startMs, booking)
  }

  return {
    startMs,
    endMs,
    startDate,
    endDate: new Date(endMs),
  }
}

function deriveEndFromDuration(startMs: number, booking: Partial<Booking>): number {
  const days = booking.durationDays ?? booking.days
  if (days && days > 0) {
    return startMs + days * 24 * 60 * 60 * 1000
  }

  const hours = booking.durationHours
  if (hours && hours > 0) {
    return startMs + hours * 60 * 60 * 1000
  }

  // Default local trip duration minimum 4 hours if unspecified
  return startMs + 4 * 60 * 60 * 1000
}

/**
 * Determines whether two booking schedules overlap.
 * Standard interval overlap: StartA < EndB AND StartB < EndA
 */
export function doBookingIntervalsOverlap(
  bookingA: Partial<Booking> | null | undefined,
  bookingB: Partial<Booking> | null | undefined
): boolean {
  if (!bookingA || !bookingB) return false
  if (bookingA.id && bookingB.id && bookingA.id === bookingB.id) return false

  const intervalA = getBookingTimeInterval(bookingA)
  const intervalB = getBookingTimeInterval(bookingB)

  if (!intervalA || !intervalB) return false

  return intervalA.startMs < intervalB.endMs && intervalB.startMs < intervalA.endMs
}

export interface ConflictCheckResult {
  hasConflict: boolean
  conflictingBooking: Booking | null
  message?: string
}

export const CONFLICT_ERROR_MESSAGE =
  'You already have a ride scheduled during this time. Please choose another ride.'

/**
 * Checks whether a target booking conflicts with any of the driver's active accepted rides.
 * Active accepted rides are those with status 'booked', 'started', or 'confirmed'.
 */
export function checkDriverRideConflict(
  targetBooking: Partial<Booking> | null | undefined,
  driverBookings: Booking[]
): ConflictCheckResult {
  if (!targetBooking) {
    return { hasConflict: false, conflictingBooking: null }
  }

  const activeDriverRides = driverBookings.filter((b) => {
    if (!b || b.id === targetBooking.id) return false
    return b.status === 'booked' || b.status === 'started' || (b.status as string) === 'confirmed'
  })

  for (const existing of activeDriverRides) {
    if (doBookingIntervalsOverlap(targetBooking, existing)) {
      return {
        hasConflict: true,
        conflictingBooking: existing,
        message: CONFLICT_ERROR_MESSAGE,
      }
    }
  }

  return {
    hasConflict: false,
    conflictingBooking: null,
  }
}

