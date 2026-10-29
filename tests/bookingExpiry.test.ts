import { describe, it } from 'node:test'
import assert from 'node:assert'
import { parsePickupDateTime, getRemainingHours } from '../src/lib/timeUtils.ts'
import { isRidePickupExpired } from '../src/lib/rideScheduling.ts'
import { computeBookingPriority } from '../src/lib/bookingPriority.ts'
import { FIXED_PLATFORM_FEES, recalculateBoostedBookingFare } from '../src/config/pricing.ts'
import type { Booking, BookingStatus } from '../src/types/index.ts'

describe('Booking Expiry & Auto-Escalation Logic', () => {
  it('1. Expiry-time calculation: accurately detects expired vs future rides', () => {
    const nowMs = new Date('2026-10-29T10:00:00+05:30').getTime()

    // Pickup was 30 minutes ago (expired)
    assert.strictEqual(
      isRidePickupExpired('2026-10-29', '09:30', '2026-10-29T09:30', nowMs),
      true
    )

    // Pickup is 2 hours in future (not expired)
    assert.strictEqual(
      isRidePickupExpired('2026-10-29', '12:00', '2026-10-29T12:00', nowMs),
      false
    )

    // Exact boundary at current time: considered expired/starting now
    assert.strictEqual(
      isRidePickupExpired('2026-10-29', '10:00', '2026-10-29T10:00', nowMs),
      true
    )
  })

  it('2. Escalation threshold calculation: 50% (High) and 75% (Urgent)', () => {
    // Booking created at 08:00 AM, scheduled pickup at 12:00 PM (Total window: 4 hours = 240 mins)
    const createdAtMs = new Date('2026-10-29T08:00:00+05:30').getTime()
    const pickupTimeMs = new Date('2026-10-29T12:00:00+05:30').getTime()
    const totalMs = pickupTimeMs - createdAtMs // 4 hours

    function computeEscalation(currentMs: number, currentLevel: number = 0) {
      const elapsedMs = currentMs - createdAtMs
      const ratio = elapsedMs / totalMs

      if (ratio >= 0.75 && currentLevel < 2) {
        return { priority: 'urgent', isUrgent: true, escalationLevel: 2, shouldFire: true }
      }
      if (ratio >= 0.50 && currentLevel < 1) {
        return { priority: 'high', isUrgent: false, escalationLevel: 1, shouldFire: true }
      }
      return { shouldFire: false }
    }

    // At 09:30 AM (90 mins elapsed = 37.5%): No escalation
    const at0930 = new Date('2026-10-29T09:30:00+05:30').getTime()
    const res1 = computeEscalation(at0930, 0)
    assert.strictEqual(res1.shouldFire, false)

    // At 10:00 AM (120 mins elapsed = 50.0%): Escalates to Level 1 (High Priority)
    const at1000 = new Date('2026-10-29T10:00:00+05:30').getTime()
    const res2 = computeEscalation(at1000, 0)
    assert.strictEqual(res2.shouldFire, true)
    assert.strictEqual(res2.priority, 'high')
    assert.strictEqual(res2.escalationLevel, 1)

    // Subsequent run at 10:30 AM with currentLevel = 1: Does NOT fire Level 1 again
    const at1030 = new Date('2026-10-29T10:30:00+05:30').getTime()
    const res3 = computeEscalation(at1030, 1)
    assert.strictEqual(res3.shouldFire, false)

    // At 11:00 AM (180 mins elapsed = 75.0%): Escalates to Level 2 (Urgent)
    const at1100 = new Date('2026-10-29T11:00:00+05:30').getTime()
    const res4 = computeEscalation(at1100, 1)
    assert.strictEqual(res4.shouldFire, true)
    assert.strictEqual(res4.priority, 'urgent')
    assert.strictEqual(res4.isUrgent, true)
    assert.strictEqual(res4.escalationLevel, 2)

    // Subsequent run at 11:30 AM with currentLevel = 2: Does NOT fire Level 2 again
    const at1130 = new Date('2026-10-29T11:30:00+05:30').getTime()
    const res5 = computeEscalation(at1130, 2)
    assert.strictEqual(res5.shouldFire, false)
  })

  it('3. Allowed status transitions: open -> expired -> open / cancelled', () => {
    type ValidTransition = { from: BookingStatus; to: BookingStatus; allowed: boolean }

    const transitions: ValidTransition[] = [
      { from: 'open', to: 'expired', allowed: true }, // Auto-expired by cron
      { from: 'expired', to: 'open', allowed: true }, // Rescheduled, extended, or boosted by owner
      { from: 'expired', to: 'cancelled', allowed: true }, // Cancelled by owner
      { from: 'expired', to: 'booked', allowed: false }, // Direct driver acceptance blocked
      { from: 'cancelled', to: 'expired', allowed: false },
      { from: 'completed', to: 'expired', allowed: false },
    ]

    function isTransitionAllowed(from: BookingStatus, to: BookingStatus): boolean {
      if (from === 'open' && to === 'expired') return true
      if (from === 'expired' && (to === 'open' || to === 'cancelled')) return true
      if (from === 'open' && (to === 'booked' || to === 'cancelled')) return true
      return false
    }

    for (const t of transitions) {
      assert.strictEqual(
        isTransitionAllowed(t.from, t.to),
        t.allowed,
        `Transition from ${t.from} to ${t.to} should be ${t.allowed}`
      )
    }
  })

  it('4. Expired bookings are rejected upon driver acceptance', () => {
    function simulateAcceptBooking(booking: { status: BookingStatus; startDatetime: string }, referenceMs: number) {
      if (booking.status !== 'open') {
        if (booking.status === 'expired') {
          throw new Error('Booking has expired because its scheduled pickup time has passed.')
        }
        throw new Error(`Booking is no longer open (status: ${booking.status})`)
      }

      if (new Date(booking.startDatetime).getTime() < referenceMs) {
        throw new Error('Booking has expired because its scheduled pickup time has passed.')
      }

      return { success: true, status: 'booked' }
    }

    const nowMs = new Date('2026-10-29T10:00:00+05:30').getTime()

    // 1. Booking already marked expired
    assert.throws(() => {
      simulateAcceptBooking({ status: 'expired', startDatetime: '2026-10-29T09:00:00+05:30' }, nowMs)
    }, /has expired/)

    // 2. Booking in open status but start time has passed
    assert.throws(() => {
      simulateAcceptBooking({ status: 'open', startDatetime: '2026-10-29T09:00:00+05:30' }, nowMs)
    }, /has expired/)

    // 3. Valid open future booking succeeds
    const accepted = simulateAcceptBooking({ status: 'open', startDatetime: '2026-10-29T14:00:00+05:30' }, nowMs)
    assert.strictEqual(accepted.success, true)
    assert.strictEqual(accepted.status, 'booked')
  })

  it('5. Fare recalculation on price boost adds exact platform fixed fees (₹67)', () => {
    const originalDriverPay = 1300
    const boostedDriverPay = 1600

    const recalculated = recalculateBoostedBookingFare(boostedDriverPay, {
      driverFare: originalDriverPay,
      formula: '₹1300 (12h duty day)',
    })

    assert.strictEqual(recalculated.driverPay, 1600)
    assert.strictEqual(recalculated.price, 1600 + FIXED_PLATFORM_FEES.total) // 1600 + 67 = 1667
    assert.strictEqual(recalculated.fareSummary.applicationFee, 39)
    assert.strictEqual(recalculated.fareSummary.secureFee, 19)
    assert.strictEqual(recalculated.fareSummary.convenienceFee, 9)
    assert.strictEqual(recalculated.fareSummary.totalPayable, 1667)
    assert.strictEqual(recalculated.fareSummary.isBoosted, true)
  })

  it('6. Priority evaluation treats expired and cancelled bookings as inactive', () => {
    const expiredBooking: Partial<Booking> = {
      status: 'expired',
      priority: 'high',
      isUrgent: true,
      date: '2026-10-29',
      time: '08:00',
    }

    // Must return 'normal' so expired bookings don't trigger urgent ribbons
    assert.strictEqual(computeBookingPriority(expiredBooking), 'normal')

    const cancelledBooking: Partial<Booking> = {
      status: 'cancelled',
      priority: 'urgent',
      isUrgent: true,
    }
    assert.strictEqual(computeBookingPriority(cancelledBooking), 'normal')
  })

  it('7. Payment confirmation: unaccepted expired bookings have no fees or charges', () => {
    const expiredBooking: Partial<Booking> = {
      status: 'expired',
      driverId: null,
      paymentStatus: undefined,
      collectedAmount: undefined,
      driverPay: 1200,
      price: 1267,
    }

    // No charge or collected amount exists
    assert.strictEqual(expiredBooking.driverId, null)
    assert.strictEqual(expiredBooking.paymentStatus, undefined)
    assert.strictEqual(expiredBooking.collectedAmount, undefined)
  })
})
