import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { getBookingPriorityRank, sortDriverBookings } from '../src/lib/bookingSort.ts'
import type { Booking } from '../src/types/index.ts'

function createMockBooking(overrides: Partial<Booking>): Booking {
  return {
    id: 'mock-1',
    ownerId: 'owner-1',
    ownerName: 'Owner',
    driverId: null,
    driverName: null,
    driverPhone: null,
    city: 'Coimbatore',
    tripType: 'local',
    durationDays: 1,
    durationHours: 3,
    pickup: { lat: 11.0, lng: 76.9, address: 'RS Puram' },
    drop: null,
    startDatetime: '2026-10-28T10:00:00',
    endDatetime: '2026-10-28T13:00:00',
    date: '2026-10-28',
    time: '10:00',
    car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
    pickupArea: 'RS Puram',
    dropoffArea: 'Gandhipuram',
    carType: 'sedan',
    transmission: 'manual',
    price: 1500,
    driverPay: 1200,
    status: 'open',
    notes: '',
    createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    updatedAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    ...overrides,
  }
}

describe('Driver Feed Sorting Logic', () => {
  test('getBookingPriorityRank correctly ranks urgent, high, and normal bookings', () => {
    const urgentBooking1 = createMockBooking({ isUrgent: true })
    const urgentBooking2 = createMockBooking({ priority: 'urgent' })
    const highBooking1 = createMockBooking({ priority: 'high' })
    const highBooking2 = createMockBooking({ reopenedAt: '2026-10-28T09:00:00' })
    const normalBooking = createMockBooking({ priority: 'normal', isUrgent: false })

    assert.equal(getBookingPriorityRank(urgentBooking1), 1)
    assert.equal(getBookingPriorityRank(urgentBooking2), 1)
    assert.equal(getBookingPriorityRank(highBooking1), 2)
    assert.equal(getBookingPriorityRank(highBooking2), 2)
    assert.equal(getBookingPriorityRank(normalBooking), 3)
  })

  test('sortDriverBookings places urgent trips first, high (re-opened) second, normal last', () => {
    const normalTrip = createMockBooking({ id: 'normal-1', date: '2026-10-28', time: '08:00', priority: 'normal' })
    const urgentTrip = createMockBooking({ id: 'urgent-1', date: '2026-10-28', time: '12:00', isUrgent: true, priority: 'urgent' })
    const reopenedTrip = createMockBooking({ id: 'reopened-1', date: '2026-10-28', time: '07:00', priority: 'high', reopenedAt: '2026-10-28T06:00:00' })

    const list = [normalTrip, urgentTrip, reopenedTrip]
    const sorted = sortDriverBookings(list, 'soonest')

    assert.equal(sorted[0].id, 'urgent-1')
    assert.equal(sorted[1].id, 'reopened-1')
    assert.equal(sorted[2].id, 'normal-1')
  })

  test('sortDriverBookings sorts by earliest pickup inside each priority group', () => {
    const urgentLate = createMockBooking({ id: 'urgent-late', date: '2026-10-28', time: '18:00', priority: 'urgent' })
    const urgentEarly = createMockBooking({ id: 'urgent-early', date: '2026-10-28', time: '09:00', priority: 'urgent' })
    const normalLate = createMockBooking({ id: 'normal-late', date: '2026-10-28', time: '16:00' })
    const normalEarly = createMockBooking({ id: 'normal-early', date: '2026-10-28', time: '08:00' })

    const list = [normalLate, urgentLate, normalEarly, urgentEarly]
    const sorted = sortDriverBookings(list, 'soonest')

    assert.deepEqual(
      sorted.map((b) => b.id),
      ['urgent-early', 'urgent-late', 'normal-early', 'normal-late']
    )
  })

  test('secondary sort by highest_pay maintains priority tiers', () => {
    const normalHighPay = createMockBooking({ id: 'normal-high', driverPay: 3000, priority: 'normal' })
    const urgentLowerPay = createMockBooking({ id: 'urgent-low', driverPay: 1000, priority: 'urgent' })

    const sorted = sortDriverBookings([normalHighPay, urgentLowerPay], 'highest_pay')

    assert.equal(sorted[0].id, 'urgent-low')
    assert.equal(sorted[1].id, 'normal-high')
  })
})

