import type { Booking } from '../types/index.ts'

/**
 * Returns numeric priority rank for sorting:
 * 1 = Urgent (is_urgent or priority === 'urgent')
 * 2 = High (priority === 'high' or reopened trip)
 * 3 = Normal (standard priority)
 */
export function getBookingPriorityRank(booking: Booking): number {
  if (booking.isUrgent || booking.priority === 'urgent') {
    return 1
  }
  if (booking.priority === 'high' || Boolean(booking.reopenedAt)) {
    return 2
  }
  return 3
}

/**
 * Parses timestamp from booking date and time for comparison.
 */
export function getBookingPickupTimestamp(booking: Booking): number {
  if (booking.date && booking.time) {
    const parsed = new Date(`${booking.date}T${booking.time}`).getTime()
    if (!isNaN(parsed)) return parsed
  }
  if (booking.startDatetime) {
    const t = new Date(booking.startDatetime).getTime()
    if (!isNaN(t)) return t
  }
  const isoStr = `${booking.date || '1970-01-01'}T${booking.time || '00:00'}`
  const parsed = new Date(isoStr).getTime()
  return isNaN(parsed) ? 0 : parsed
}

/**
 * Driver feed sort order:
 * Primary: Urgent, then High (re-opened), then Normal.
 * Secondary: Earliest pickup first inside each group (or selected sort criteria).
 */
export function sortDriverBookings(
  bookings: Booking[],
  sortBy: 'soonest' | 'highest_pay' | 'duration' = 'soonest'
): Booking[] {
  return [...bookings].sort((a, b) => {
    // 1. Primary sort: Urgent -> High (reopened) -> Normal
    const rankA = getBookingPriorityRank(a)
    const rankB = getBookingPriorityRank(b)

    if (rankA !== rankB) {
      return rankA - rankB
    }

    // 2. Secondary sort inside each priority group
    if (sortBy === 'highest_pay') {
      const payA = a.driverPay || a.totalPay || 0
      const payB = b.driverPay || b.totalPay || 0
      if (payA !== payB) return payB - payA
    }

    if (sortBy === 'duration') {
      const durA = a.durationDays || (a.durationHours ? a.durationHours / 12 : 1)
      const durB = b.durationDays || (b.durationHours ? b.durationHours / 12 : 1)
      if (durA !== durB) return durB - durA
    }

    // Default: earliest pickup first
    const timeA = getBookingPickupTimestamp(a)
    const timeB = getBookingPickupTimestamp(b)
    return timeA - timeB
  })
}

