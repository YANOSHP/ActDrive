import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  computeBookingPriority,
  isBookingHighPriority,
  isBookingUrgent,
  isBookingNormal,
} from '../src/lib/bookingPriority.ts'
import type { Booking } from '../src/types/index.ts'

function createMockBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'mock-trip-1',
    ownerId: 'owner-123',
    ownerName: 'Test Owner',
    driverId: null,
    driverName: null,
    driverPhone: null,
    city: 'Coimbatore',
    tripType: 'local',
    durationDays: 1,
    durationHours: 4,
    pickup: { lat: 11.0168, lng: 76.9558, address: 'Gandhipuram, Coimbatore' },
    drop: { lat: 10.9984, lng: 76.9665, address: 'Singanallur, Coimbatore' },
    pickupArea: 'Gandhipuram',
    dropoffArea: 'Singanallur',
    carType: 'sedan',
    transmission: 'manual',
    price: 1200,
    driverPay: 960,
    status: 'open',
    priority: 'normal',
    isUrgent: false,
    notes: 'Test booking',
    date: '2026-10-30',
    time: '12:00:00',
    startDatetime: '2026-10-30T12:00:00.000Z',
    endDatetime: '2026-10-30T16:00:00.000Z',
    createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    updatedAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    ...overrides,
  }
}

describe('High-Priority Ride Logic (5-Hour Threshold)', () => {
  const referenceTime = new Date('2026-10-30T06:00:00.000Z').getTime() // 06:00 UTC

  test('1. Normal Priority by Default: pickup > 5 hours away is marked Normal', () => {
    // 6 hours away from 06:00 is 12:00
    const ride6Hours = createMockBooking({
      status: 'open',
      startDatetime: '2026-10-30T12:00:00.000Z',
      date: '2026-10-30',
      time: '12:00',
    })

    // 24 hours away is next day 06:00
    const ride24Hours = createMockBooking({
      status: 'open',
      startDatetime: '2026-10-31T06:00:00.000Z',
      date: '2026-10-31',
      time: '06:00',
    })

    assert.equal(computeBookingPriority(ride6Hours, referenceTime), 'normal')
    assert.equal(isBookingNormal(ride6Hours, referenceTime), true)
    assert.equal(isBookingHighPriority(ride6Hours, referenceTime), false)

    assert.equal(computeBookingPriority(ride24Hours, referenceTime), 'normal')
    assert.equal(isBookingNormal(ride24Hours, referenceTime), true)
  })

  test('2. Booking Within 5 Hours: pickup <= 5 hours away is automatically marked High Priority upon creation', () => {
    // Exactly 5 hours away (11:00 UTC vs 06:00 UTC)
    const ride5Hours = createMockBooking({
      status: 'open',
      startDatetime: '2026-10-30T11:00:00.000Z',
      date: '2026-10-30',
      time: '11:00',
    })

    // 3 hours away (09:00 UTC vs 06:00 UTC)
    const ride3Hours = createMockBooking({
      status: 'open',
      startDatetime: '2026-10-30T09:00:00.000Z',
      date: '2026-10-30',
      time: '09:00',
    })

    // 30 minutes away (06:30 UTC vs 06:00 UTC)
    const ride30Mins = createMockBooking({
      status: 'open',
      startDatetime: '2026-10-30T06:30:00.000Z',
      date: '2026-10-30',
      time: '06:30',
    })

    assert.equal(computeBookingPriority(ride5Hours, referenceTime), 'high')
    assert.equal(isBookingHighPriority(ride5Hours, referenceTime), true)
    assert.equal(isBookingNormal(ride5Hours, referenceTime), false)

    assert.equal(computeBookingPriority(ride3Hours, referenceTime), 'high')
    assert.equal(isBookingHighPriority(ride3Hours, referenceTime), true)

    assert.equal(computeBookingPriority(ride30Mins, referenceTime), 'high')
    assert.equal(isBookingHighPriority(ride30Mins, referenceTime), true)
  })

  test('3. Unaccepted Ride Escalation: open ride escalates from Normal to High Priority when time reaches <= 5 hours', () => {
    // Scheduled for 12:00 UTC
    const booking = createMockBooking({
      status: 'open',
      priority: 'normal',
      startDatetime: '2026-10-30T12:00:00.000Z',
      date: '2026-10-30',
      time: '12:00',
    })

    // At 06:00 UTC (6 hours left) -> Normal
    const timeAt6h = new Date('2026-10-30T06:00:00.000Z').getTime()
    assert.equal(computeBookingPriority(booking, timeAt6h), 'normal')

    // At 06:50 UTC (5 hours 10 mins left) -> Normal
    const timeAt5h10m = new Date('2026-10-30T06:50:00.000Z').getTime()
    assert.equal(computeBookingPriority(booking, timeAt5h10m), 'normal')

    // At 07:00 UTC (exactly 5 hours left) -> Automatically escalates to High Priority
    const timeAt5h = new Date('2026-10-30T07:00:00.000Z').getTime()
    assert.equal(computeBookingPriority(booking, timeAt5h), 'high')

    // At 08:30 UTC (3.5 hours left) -> Remains High Priority
    const timeAt3h30m = new Date('2026-10-30T08:30:00.000Z').getTime()
    assert.equal(computeBookingPriority(booking, timeAt3h30m), 'high')
  })

  test('4. Accepted Rides: accepted bookings do NOT automatically escalate', () => {
    // Booked 3 hours before pickup (driver accepted)
    const bookedTrip = createMockBooking({
      status: 'booked',
      driverId: 'driver-999',
      driverName: 'Assigned Driver',
      priority: 'normal',
      startDatetime: '2026-10-30T09:00:00.000Z',
      date: '2026-10-30',
      time: '09:00',
    })

    // Started trip 30 minutes before pickup
    const startedTrip = createMockBooking({
      status: 'started',
      driverId: 'driver-999',
      driverName: 'Assigned Driver',
      priority: 'normal',
      startDatetime: '2026-10-30T06:30:00.000Z',
      date: '2026-10-30',
      time: '06:30',
    })

    // Completed trip
    const completedTrip = createMockBooking({
      status: 'completed',
      driverId: 'driver-999',
      driverName: 'Assigned Driver',
      priority: 'normal',
      startDatetime: '2026-10-30T05:00:00.000Z',
      date: '2026-10-30',
      time: '05:00',
    })

    // None of these accepted/non-open trips should escalate to 'high'
    assert.equal(computeBookingPriority(bookedTrip, referenceTime), 'normal')
    assert.equal(computeBookingPriority(startedTrip, referenceTime), 'normal')
    assert.equal(computeBookingPriority(completedTrip, referenceTime), 'normal')
    assert.equal(isBookingHighPriority(bookedTrip, referenceTime), false)
  })

  test('5. Urgent Trips: explicitly urgent bookings remain Urgent regardless of time', () => {
    const urgentTripFuture = createMockBooking({
      status: 'open',
      isUrgent: true,
      priority: 'urgent',
      startDatetime: '2026-10-31T12:00:00.000Z', // 30 hours away
      date: '2026-10-31',
      time: '12:00',
    })

    const urgentTripSoon = createMockBooking({
      status: 'open',
      isUrgent: true,
      priority: 'urgent',
      startDatetime: '2026-10-30T07:00:00.000Z', // 1 hour away
      date: '2026-10-30',
      time: '07:00',
    })

    assert.equal(computeBookingPriority(urgentTripFuture, referenceTime), 'urgent')
    assert.equal(isBookingUrgent(urgentTripFuture), true)
    assert.equal(computeBookingPriority(urgentTripSoon, referenceTime), 'urgent')
    assert.equal(isBookingUrgent(urgentTripSoon), true)
  })

  test('6. Reopened Trips: retains high priority even if scheduled far in advance', () => {
    const reopenedTrip = createMockBooking({
      status: 'open',
      priority: 'high',
      reopenedAt: '2026-10-30T05:30:00.000Z',
      startDatetime: '2026-11-05T12:00:00.000Z', // 6 days away
      date: '2026-11-05',
      time: '12:00',
    })

    assert.equal(computeBookingPriority(reopenedTrip, referenceTime), 'high')
    assert.equal(isBookingHighPriority(reopenedTrip, referenceTime), true)
  })

  test('7. Boundary Precision: 5.0001 hours is Normal, 5.0000 and 4.9999 hours is High Priority', () => {
    const pickupMs = new Date('2026-10-30T11:00:00.000Z').getTime() // target pickup

    const openBooking = createMockBooking({
      status: 'open',
      priority: 'normal',
      startDatetime: '2026-10-30T11:00:00.000Z',
      date: '2026-10-30',
      time: '11:00',
    })

    // 5 hours + 1 second remaining: Normal
    const timeAt5h1s = pickupMs - (5 * 3600 * 1000 + 1000)
    assert.equal(computeBookingPriority(openBooking, timeAt5h1s), 'normal')

    // Exactly 5 hours remaining: High Priority
    const timeAt5h = pickupMs - (5 * 3600 * 1000)
    assert.equal(computeBookingPriority(openBooking, timeAt5h), 'high')

    // 5 hours minus 1 second remaining: High Priority
    const timeAt4h59m = pickupMs - (5 * 3600 * 1000 - 1000)
    assert.equal(computeBookingPriority(openBooking, timeAt4h59m), 'high')
  })
})

