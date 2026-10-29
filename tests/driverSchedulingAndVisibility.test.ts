import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  isRidePickupExpired,
  getBookingTimeInterval,
  doBookingIntervalsOverlap,
  checkDriverRideConflict,
  CONFLICT_ERROR_MESSAGE,
} from '../src/lib/rideScheduling.ts'
import type { Booking } from '../src/types/index.ts'

function createMockBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-test-1',
    ownerId: 'owner-1',
    ownerName: 'Alex Owner',
    driverId: null,
    driverName: null,
    driverPhone: null,
    city: 'Coimbatore',
    tripType: 'local',
    durationDays: 1,
    durationHours: 4,
    pickup: { lat: 11.0, lng: 76.9, address: 'Gandhipuram' },
    drop: { lat: 11.1, lng: 76.95, address: 'Singanallur' },
    pickupArea: 'Gandhipuram',
    dropoffArea: 'Singanallur',
    carType: 'sedan',
    transmission: 'manual',
    price: 1500,
    driverPay: 1200,
    status: 'open',
    priority: 'normal',
    isUrgent: false,
    notes: '',
    date: '2026-10-30',
    time: '10:00:00',
    startDatetime: '2026-10-30T10:00:00.000Z',
    endDatetime: '2026-10-30T14:00:00.000Z',
    createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    updatedAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    ...overrides,
  }
}

describe('Driver Expired Ride Visibility', () => {
  const referenceNowMs = new Date('2026-10-28T12:00:00.000Z').getTime() // 28 Oct 12:00

  test('correctly identifies expired open ride when pickup has passed', () => {
    // Scheduled for 28 Oct 10:00 (2 hours in past)
    const pastRide = createMockBooking({
      date: '2026-10-28',
      time: '10:00',
      startDatetime: '2026-10-28T10:00:00.000Z',
    })

    assert.equal(isRidePickupExpired(pastRide.date, pastRide.time, pastRide.startDatetime, referenceNowMs), true)
  })

  test('correctly keeps future open ride visible to drivers', () => {
    // Scheduled for 28 Oct 16:00 (4 hours in future)
    const futureRide = createMockBooking({
      date: '2026-10-28',
      time: '16:00',
      startDatetime: '2026-10-28T16:00:00.000Z',
    })

    assert.equal(isRidePickupExpired(futureRide.date, futureRide.time, futureRide.startDatetime, referenceNowMs), false)
  })

  test('exact boundary: ride at current second is marked expired', () => {
    assert.equal(isRidePickupExpired('2026-10-28', '12:00', '2026-10-28T12:00:00.000Z', referenceNowMs), true)
  })
})

describe('Driver Ride Scheduling & Overlap Conflict Prevention', () => {
  test('scenario 1: prevents driver from accepting a ride overlapping a 2-day trip', () => {
    // Driver accepted ride: 28 Oct 2026 10:00 to 30 Oct 2026 10:00 (2 days)
    const acceptedRide = createMockBooking({
      id: 'accepted-long-trip',
      status: 'booked',
      driverId: 'demo-driver-uid',
      date: '2026-10-28',
      time: '10:00',
      durationDays: 2,
      startDatetime: '2026-10-28T10:00:00.000Z',
      endDatetime: '2026-10-30T10:00:00.000Z',
    })

    const driverExistingRides = [acceptedRide]

    // Target Ride A: 29 Oct 2026 (falls entirely inside the 2-day trip)
    const targetInside29Oct = createMockBooking({
      id: 'target-29-oct',
      status: 'open',
      date: '2026-10-29',
      time: '12:00',
      durationHours: 3,
      startDatetime: '2026-10-29T12:00:00.000Z',
      endDatetime: '2026-10-29T15:00:00.000Z',
    })

    // Target Ride B: 30 Oct 2026 08:00 (overlaps with last morning hours of 2-day trip ending at 10:00)
    const targetOverlapMorning30Oct = createMockBooking({
      id: 'target-30-oct-morning',
      status: 'open',
      date: '2026-10-30',
      time: '08:00',
      durationHours: 4,
      startDatetime: '2026-10-30T08:00:00.000Z',
      endDatetime: '2026-10-30T12:00:00.000Z',
    })

    // Check conflict for 29 Oct ride
    const resA = checkDriverRideConflict(targetInside29Oct, driverExistingRides)
    assert.equal(resA.hasConflict, true)
    assert.equal(resA.message, CONFLICT_ERROR_MESSAGE)

    // Check conflict for morning 30 Oct ride
    const resB = checkDriverRideConflict(targetOverlapMorning30Oct, driverExistingRides)
    assert.equal(resB.hasConflict, true)
    assert.equal(resB.message, CONFLICT_ERROR_MESSAGE)
  })

  test('scenario 2: allows driver to accept non-overlapping ride scheduled on 1 Nov 2026', () => {
    // Driver accepted ride: 28 Oct to 30 Oct 10:00
    const acceptedRide = createMockBooking({
      id: 'accepted-trip-1',
      status: 'booked',
      driverId: 'demo-driver-uid',
      startDatetime: '2026-10-28T10:00:00.000Z',
      endDatetime: '2026-10-30T10:00:00.000Z',
    })

    // Target Ride on 1 Nov 2026 (completely clear of previous trip)
    const targetNov1 = createMockBooking({
      id: 'target-nov-1',
      status: 'open',
      date: '2026-11-01',
      time: '09:00',
      startDatetime: '2026-11-01T09:00:00.000Z',
      endDatetime: '2026-11-01T13:00:00.000Z',
    })

    const res = checkDriverRideConflict(targetNov1, [acceptedRide])
    assert.equal(res.hasConflict, false)
    assert.equal(res.conflictingBooking, null)
  })

  test('scenario 3: same date non-overlapping trips are allowed', () => {
    // Driver accepted morning ride: 28 Oct 08:00 to 12:00
    const morningRide = createMockBooking({
      id: 'morning-ride',
      status: 'booked',
      driverId: 'demo-driver-uid',
      startDatetime: '2026-10-28T08:00:00.000Z',
      endDatetime: '2026-10-28T12:00:00.000Z',
    })

    // Target afternoon ride: 28 Oct 14:00 to 18:00 (2h gap after morning ride)
    const afternoonRide = createMockBooking({
      id: 'afternoon-ride',
      status: 'open',
      startDatetime: '2026-10-28T14:00:00.000Z',
      endDatetime: '2026-10-28T18:00:00.000Z',
    })

    // Target overlapping ride: 28 Oct 11:00 to 15:00 (overlaps from 11:00 to 12:00)
    const overlappingRide = createMockBooking({
      id: 'overlapping-ride',
      status: 'open',
      startDatetime: '2026-10-28T11:00:00.000Z',
      endDatetime: '2026-10-28T15:00:00.000Z',
    })

    const resNonOverlap = checkDriverRideConflict(afternoonRide, [morningRide])
    assert.equal(resNonOverlap.hasConflict, false)

    const resOverlap = checkDriverRideConflict(overlappingRide, [morningRide])
    assert.equal(resOverlap.hasConflict, true)
    assert.equal(resOverlap.message, CONFLICT_ERROR_MESSAGE)
  })

  test('scenario 4: cancelled or completed rides do not cause scheduling conflicts', () => {
    const cancelledRide = createMockBooking({
      id: 'cancelled-trip',
      status: 'cancelled',
      driverId: 'demo-driver-uid',
      startDatetime: '2026-10-29T10:00:00.000Z',
      endDatetime: '2026-10-29T16:00:00.000Z',
    })

    const completedRide = createMockBooking({
      id: 'completed-trip',
      status: 'completed',
      driverId: 'demo-driver-uid',
      startDatetime: '2026-10-29T10:00:00.000Z',
      endDatetime: '2026-10-29T16:00:00.000Z',
    })

    const targetRide = createMockBooking({
      id: 'target-ride',
      status: 'open',
      startDatetime: '2026-10-29T11:00:00.000Z',
      endDatetime: '2026-10-29T14:00:00.000Z',
    })

    const res = checkDriverRideConflict(targetRide, [cancelledRide, completedRide])
    assert.equal(res.hasConflict, false)
  })
})

