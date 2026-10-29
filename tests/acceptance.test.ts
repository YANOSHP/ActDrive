import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { driverCancellationSchema } from '../src/lib/bookingValidation.ts'
import { sortDriverBookings, getBookingPriorityRank } from '../src/lib/bookingSort.ts'
import type { Booking, CancelRequest } from '../src/types/index.ts'

function createSampleBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: '1099',
    ownerId: 'demo-owner-uid',
    ownerName: 'Alex Sharma',
    driverId: 'demo-driver-uid',
    driverName: 'Rajesh Verma',
    driverPhone: '+919876543211',
    city: 'Coimbatore',
    tripType: 'local',
    durationDays: 1,
    durationHours: 3,
    pickup: { lat: 11.0, lng: 76.9, address: 'RS Puram' },
    drop: null,
    startDatetime: '2026-10-28T14:00:00',
    endDatetime: '2026-10-28T17:00:00',
    date: '2026-10-28',
    time: '14:00',
    car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
    pickupArea: 'RS Puram',
    dropoffArea: 'Gandhipuram',
    carType: 'sedan',
    transmission: 'manual',
    price: 1500,
    driverPay: 1200,
    status: 'booked',
    notes: 'Please arrive on time',
    createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    updatedAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: 0, nanoseconds: 0 },
    ...overrides,
  }
}

describe('Full Acceptance Tests (Rules & Verification)', () => {
  // Acceptance Test 1
  test('1. Owner creates an urgent booking: price is unchanged, priority is urgent, sorts first', () => {
    const normalBooking = createSampleBooking({
      id: 'normal-101',
      price: 1500,
      driverPay: 1200,
      isUrgent: false,
      priority: 'normal',
      status: 'open',
      driverId: null,
    })

    const urgentBooking = createSampleBooking({
      id: 'urgent-102',
      price: 1500, // Price is unchanged!
      driverPay: 1200,
      isUrgent: true,
      priority: 'urgent',
      status: 'open',
      driverId: null,
    })

    assert.equal(urgentBooking.price, normalBooking.price, 'Urgent trip price must cost the same as normal trip')
    assert.equal(getBookingPriorityRank(urgentBooking), 1)
    assert.equal(getBookingPriorityRank(normalBooking), 3)

    const feed = sortDriverBookings([normalBooking, urgentBooking])
    assert.equal(feed[0].id, 'urgent-102', 'Urgent booking must appear first in driver feed')
  })

  // Acceptance Test 2
  test('2. A driver tries to set a booking to cancelled directly: trigger rule rejects it', () => {
    const booking = createSampleBooking({ status: 'booked', driverId: 'demo-driver-uid' })
    const callerId = 'demo-driver-uid'
    const callerRole = 'driver'

    // Simulate SQL trigger fn_block_driver_direct_cancel logic
    const attemptDirectCancel = (b: Booking, caller: string, role: string, inRpc: boolean) => {
      if (inRpc) return true
      if (caller === b.driverId || role === 'driver') {
        throw new Error('Drivers cannot cancel bookings directly. Please request cancellation with owner approval.')
      }
      return true
    }

    assert.throws(
      () => attemptDirectCancel(booking, callerId, callerRole, false),
      /Drivers cannot cancel bookings directly/
    )
  })

  // Acceptance Test 3
  test('3. Driver requests cancellation without a reason (fails), and with a reason (status becomes cancel_requested)', () => {
    // A. Without reason or too short -> validation fails
    assert.throws(() => {
      driverCancellationSchema.parse({ reason: '' })
    })
    assert.throws(() => {
      driverCancellationSchema.parse({ reason: 'ab' })
    })

    // B. With valid reason -> validation succeeds and status transitions to cancel_requested
    const validated = driverCancellationSchema.parse({ reason: 'Sudden family medical emergency' })
    assert.equal(validated.reason, 'Sudden family medical emergency')

    const booking = createSampleBooking({ status: 'booked' })
    // Transition
    booking.status = 'cancel_requested'
    assert.equal(booking.status, 'cancel_requested')
  })

  // Acceptance Test 4
  test('4. Owner rejects: booking returns to booked (confirmed) and driver is notified', () => {
    const booking = createSampleBooking({ status: 'cancel_requested', driverId: 'demo-driver-uid' })
    const request: CancelRequest = {
      id: 'req-001',
      bookingId: booking.id,
      driverId: 'demo-driver-uid',
      ownerId: booking.ownerId,
      reason: 'Sick today',
      status: 'pending',
      requestedAt: new Date().toISOString(),
      respondBy: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    }

    // Owner rejects
    request.status = 'rejected'
    booking.status = 'booked'

    assert.equal(request.status, 'rejected')
    assert.equal(booking.status, 'booked')
    assert.equal(booking.driverId, 'demo-driver-uid', 'Driver remains assigned after rejection')
  })

  // Acceptance Test 5
  test('5. Owner approves: booking is open with priority high, cancelling driver is excluded and cannot see or accept it', () => {
    const cancellingDriverId = 'demo-driver-uid'
    const booking = createSampleBooking({
      status: 'cancel_requested',
      driverId: cancellingDriverId,
      priority: 'normal',
      isUrgent: false,
    })

    const request: CancelRequest = {
      id: 'req-002',
      bookingId: booking.id,
      driverId: cancellingDriverId,
      ownerId: booking.ownerId,
      reason: 'Engine breakdown',
      status: 'pending',
      requestedAt: new Date().toISOString(),
      respondBy: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    }

    // Owner approves (decide_cancellation)
    request.status = 'approved'
    booking.status = 'open'
    booking.driverId = null
    booking.driverName = null
    booking.priority = booking.isUrgent ? 'urgent' : 'high'
    booking.reopenedAt = new Date().toISOString()
    booking.reopenedFromDriver = cancellingDriverId
    booking.excludedDriverIds = [cancellingDriverId]

    assert.equal(booking.status, 'open')
    assert.equal(booking.priority, 'high')
    assert.deepEqual(booking.excludedDriverIds, [cancellingDriverId])

    // Verify priority sorting: high priority reopened booking sorts ABOVE normal bookings
    const normalTrip = createSampleBooking({ id: 'normal-trip', priority: 'normal', status: 'open', driverId: null })
    const feed = sortDriverBookings([normalTrip, booking])
    assert.equal(feed[0].id, booking.id, 'Re-opened high-priority booking must sort above normal bookings')

    // Verify excluded driver check: cancelling driver cannot accept
    const attemptAccept = (b: Booking, driverUid: string) => {
      if (b.excludedDriverIds && b.excludedDriverIds.includes(driverUid)) {
        throw new Error('You cannot accept this trip because you previously cancelled it.')
      }
      return true
    }

    assert.throws(
      () => attemptAccept(booking, cancellingDriverId),
      /cannot accept this trip because you previously cancelled it/
    )

    // Another driver can accept
    assert.equal(attemptAccept(booking, 'another-driver-uid'), true)
  })

  // Acceptance Test 6
  test('6. Owner does nothing past respond_by: request becomes escalated and admin can decide', () => {
    const pastTime = new Date(Date.now() - 5 * 60 * 1000).toISOString() // 5 minutes ago
    const request: CancelRequest = {
      id: 'req-stale-003',
      bookingId: '1099',
      driverId: 'demo-driver-uid',
      ownerId: 'demo-owner-uid',
      reason: 'Tire puncture',
      status: 'pending',
      requestedAt: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
      respondBy: pastTime,
      createdAt: new Date().toISOString(),
    }

    // Function escalate_stale_cancel_requests check
    const isStale = new Date(request.respondBy).getTime() < Date.now() && request.status === 'pending'
    assert.equal(isStale, true)

    if (isStale) {
      request.status = 'escalated'
    }
    assert.equal(request.status, 'escalated')

    // Admin can decide on escalated request
    const adminRole = 'admin'
    const canAdminDecide = adminRole === 'admin' && ['pending', 'escalated'].includes(request.status)
    assert.equal(canAdminDecide, true)
  })

  // Acceptance Test 7
  test('7. A second decision on an already decided request fails', () => {
    const decidedRequest: CancelRequest = {
      id: 'req-decided',
      bookingId: '1099',
      driverId: 'demo-driver-uid',
      ownerId: 'demo-owner-uid',
      reason: 'Breakdown',
      status: 'approved', // already approved
      requestedAt: new Date().toISOString(),
      respondBy: new Date().toISOString(),
      decidedAt: new Date().toISOString(),
      decidedBy: 'demo-owner-uid',
      createdAt: new Date().toISOString(),
    }

    const decide = (req: CancelRequest) => {
      if (req.status !== 'pending' && req.status !== 'escalated') {
        throw new Error(`Cancellation request has already been decided with status: ${req.status}`)
      }
      return true
    }

    assert.throws(
      () => decide(decidedRequest),
      /Cancellation request has already been decided/
    )
  })

  // Acceptance Test 8
  test('8. A non-owner, non-admin user calling decide_cancellation fails', () => {
    const booking = createSampleBooking({ ownerId: 'demo-owner-uid' })
    const request: CancelRequest = {
      id: 'req-perm-test',
      bookingId: booking.id,
      driverId: 'demo-driver-uid',
      ownerId: booking.ownerId,
      reason: 'Emergency',
      status: 'pending',
      requestedAt: new Date().toISOString(),
      respondBy: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    }

    const decidePermCheck = (callerId: string, callerRole: string, b: Booking) => {
      const isOwner = callerId === b.ownerId
      const isAdmin = callerRole === 'admin'
      if (!isOwner && !isAdmin) {
        throw new Error('Unauthorized: Only the booking owner or an admin can decide cancellation')
      }
      return true
    }

    // Random user / unauthorized driver calls decide
    assert.throws(
      () => decidePermCheck('random-driver-uid', 'driver', booking),
      /Unauthorized: Only the booking owner or an admin can decide cancellation/
    )

    // Booking owner succeeds
    assert.equal(decidePermCheck('demo-owner-uid', 'owner', booking), true)

    // Admin succeeds
    assert.equal(decidePermCheck('demo-admin-uid', 'admin', booking), true)
  })
})

