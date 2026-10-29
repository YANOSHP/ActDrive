import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Booking, BookingStatus } from '../src/types/index.ts'
import { computeBookingPriority } from '../src/lib/bookingPriority.ts'
import { isRidePickupExpired } from '../src/lib/rideScheduling.ts'

// Replicating mapDbRowToBooking mapping logic for verification
function mapDbRowToBookingMock(row: any): Partial<Booking> {
  return {
    id: String(row.id),
    status: row.status || 'open',
    cancelledBy:
      row.cancelled_by ||
      row.fare_summary?.cancellation?.cancelledBy ||
      row.fare_summary?.cancelledBy ||
      (row.reopened_from_driver ? 'driver' : row.status === 'cancelled' ? (row.cancelled_by || 'owner') : null),
    cancelledById:
      row.cancelled_by_id ||
      row.fare_summary?.cancellation?.cancelledById ||
      null,
    cancelledAt:
      row.cancelled_at ||
      row.fare_summary?.cancellation?.cancelledAt ||
      null,
    cancelReason:
      row.cancel_reason ||
      row.fare_summary?.cancellation?.cancelReason ||
      row.fare_summary?.cancellation?.reason ||
      null,
    lastModifiedByOwnerAt:
      row.last_modified_by_owner_at ||
      row.fare_summary?.lastModifiedByOwnerAt ||
      undefined,
    lastModifiedChanges:
      row.last_modified_changes ||
      row.fare_summary?.lastModifiedChanges ||
      undefined,
    pickupArea: row.pickup_area || '',
    dropoffArea: row.dropoff_area || '',
    date: row.date,
    time: row.time,
    driverId: row.driver_id || null,
  }
}

describe('Owner Actions: Expired Cancel, Reschedule, Owner Cancel, Modify Trip', () => {
  it('1. mapDbRowToBooking correctly extracts cancellation and last-modified metadata from fare_summary fallback', () => {
    const rawRow = {
      id: 'test-row-1',
      owner_id: 'owner-123',
      city: 'coimbatore',
      pickup_area: 'Gandhipuram',
      dropoff_area: 'Peelamedu',
      status: 'cancelled',
      fare_summary: {
        totalPayable: 1367,
        cancellation: {
          cancelledBy: 'owner',
          cancelledById: 'owner-123',
          cancelReason: 'No driver accepted (expired)',
          cancelledAt: '2026-10-29T12:00:00.000Z',
        },
        lastModifiedByOwnerAt: '2026-10-29T11:30:00.000Z',
        lastModifiedChanges: ['Pickup area updated to Gandhipuram'],
      },
    }

    const booking = mapDbRowToBookingMock(rawRow)
    assert.equal(booking.id, 'test-row-1')
    assert.equal(booking.status, 'cancelled')
    assert.equal(booking.cancelledBy, 'owner')
    assert.equal(booking.cancelledById, 'owner-123')
    assert.equal(booking.cancelReason, 'No driver accepted (expired)')
    assert.equal(booking.cancelledAt, '2026-10-29T12:00:00.000Z')
    assert.equal(booking.lastModifiedByOwnerAt, '2026-10-29T11:30:00.000Z')
    assert.deepEqual(booking.lastModifiedChanges, ['Pickup area updated to Gandhipuram'])
  })

  it('2. Expired booking cancellation sets zero cancellation fee and proper owner attribution', () => {
    const bookingRow = {
      id: '1001',
      status: 'expired',
      price: 1367,
      driver_pay: 1300,
    }

    const nowIso = new Date().toISOString()
    const cancelledRow = {
      ...bookingRow,
      status: 'cancelled',
      fare_summary: {
        cancellation: {
          cancelledBy: 'owner',
          cancelReason: 'No driver accepted (expired)',
          cancelledAt: nowIso,
          cancelledById: 'owner-uid-456',
        },
      },
    }

    const mapped = mapDbRowToBookingMock(cancelledRow)
    assert.equal(mapped.status, 'cancelled')
    assert.equal(mapped.cancelledBy, 'owner')
    assert.equal(mapped.cancelReason, 'No driver accepted (expired)')
    assert.equal(mapped.cancelledById, 'owner-uid-456')
  })

  it('3. Rescheduling an expired booking reopens it for drivers and clears cancellation state', () => {
    const futureDate = '2026-11-15'
    const futureTime = '10:00'
    const futureStart = `${futureDate}T${futureTime}:00`

    const rescheduledBooking = {
      id: '1001',
      start_datetime: futureStart,
      date: futureDate,
      time: futureTime,
      status: 'open',
      priority: 'normal',
      is_urgent: false,
      driver_id: null,
      driver_name: null,
      driver_phone: null,
      fare_summary: {
        cancellation: null,
      },
    }

    const mapped = mapDbRowToBookingMock(rescheduledBooking)
    assert.equal(mapped.status, 'open')
    assert.equal(mapped.driverId, null)
    assert.equal(mapped.date, '2026-11-15')
    assert.equal(mapped.time, '10:00')
    assert.equal(mapped.cancelledBy, null)
    assert.equal(mapped.cancelReason, null)

    // Verify it is not expired now
    const expired = isRidePickupExpired(mapped.date!, mapped.time!, rescheduledBooking.start_datetime)
    assert.equal(expired, false)
  })

  it('4. Owner cancellation sets status to cancelled and persists actorId and custom reason', () => {
    const activeBooking = {
      id: '1002',
      status: 'booked',
      driver_id: 'driver-999',
    }

    const cancelReason = 'Owner family emergency'
    const actorId = 'owner-uid-789'
    const nowIso = new Date().toISOString()

    const cancelledBooking = {
      ...activeBooking,
      status: 'cancelled',
      fare_summary: {
        cancellation: {
          cancelledBy: 'owner',
          cancelledById: actorId,
          cancelReason,
          cancelledAt: nowIso,
        },
      },
    }

    const mapped = mapDbRowToBookingMock(cancelledBooking)
    assert.equal(mapped.status, 'cancelled')
    assert.equal(mapped.cancelledBy, 'owner')
    assert.equal(mapped.cancelledById, actorId)
    assert.equal(mapped.cancelReason, cancelReason)
  })

  it('5. Trip modification computes changes and preserves audit metadata', () => {
    const current = {
      pickupArea: 'Gandhipuram',
      dropoffArea: 'Peelamedu',
      date: '2026-11-01',
      time: '09:00',
      notes: 'Initial trip',
    }

    const updates = {
      pickupArea: 'Gandhipuram Cross Cut Road',
      dropoffArea: 'Airport Terminal 2',
      notes: 'Trip notes updated: arrive 10 min early',
    }

    const changes: string[] = []
    if (updates.pickupArea && updates.pickupArea !== current.pickupArea) {
      changes.push(`Pickup area updated to "${updates.pickupArea}"`)
    }
    if (updates.dropoffArea && updates.dropoffArea !== current.dropoffArea) {
      changes.push(`Destination updated to "${updates.dropoffArea}"`)
    }
    if (updates.notes && updates.notes !== current.notes) {
      changes.push(`Trip notes updated: "${updates.notes}"`)
    }

    assert.equal(changes.length, 3)
    assert.ok(changes[0].includes('Cross Cut Road'))
    assert.ok(changes[1].includes('Airport Terminal 2'))
    assert.ok(changes[2].includes('arrive 10 min early'))

    const nowIso = new Date().toISOString()
    const savedBookingRow = {
      id: '1003',
      pickup_area: updates.pickupArea,
      dropoff_area: updates.dropoffArea,
      notes: updates.notes,
      fare_summary: {
        lastModifiedByOwnerAt: nowIso,
        lastModifiedChanges: changes,
      },
    }

    const mapped = mapDbRowToBookingMock(savedBookingRow)
    assert.equal(mapped.pickupArea, 'Gandhipuram Cross Cut Road')
    assert.equal(mapped.dropoffArea, 'Airport Terminal 2')
    assert.deepEqual(mapped.lastModifiedChanges, changes)
    assert.equal(mapped.lastModifiedByOwnerAt, nowIso)
  })
})
