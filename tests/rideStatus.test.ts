import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  getEffectiveBookingStatus,
  categorizeBooking,
  isBookingActiveOrUpcoming,
} from '../src/lib/rideStatus.ts'

describe('Ride Status Categorization & Expiry Synchronization', () => {
  const futureDate = '2099-12-31'
  const pastDate = '2020-01-01'

  it('marks open rides past pickup time as expired consistently', () => {
    const expiredOpen = {
      status: 'open' as const,
      date: pastDate,
      time: '10:00',
      startDatetime: `${pastDate}T10:00:00+05:30`,
    }
    assert.strictEqual(getEffectiveBookingStatus(expiredOpen), 'expired')
    assert.strictEqual(categorizeBooking(expiredOpen), 'expired')
    assert.strictEqual(isBookingActiveOrUpcoming(expiredOpen), false)
  })

  it('categorizes active/upcoming rides separately from completed, cancelled, and expired', () => {
    const base = { date: futureDate, time: '10:00', startDatetime: `${futureDate}T10:00:00+05:30` }

    assert.strictEqual(categorizeBooking({ ...base, status: 'open' }), 'requested')
    assert.strictEqual(categorizeBooking({ ...base, status: 'booked' }), 'assigned')
    assert.strictEqual(categorizeBooking({ ...base, status: 'driver_arrived' }), 'assigned')
    assert.strictEqual(categorizeBooking({ ...base, status: 'start_pending' }), 'assigned')
    assert.strictEqual(categorizeBooking({ ...base, status: 'cancel_requested' }), 'assigned')
    assert.strictEqual(categorizeBooking({ ...base, status: 'started' }), 'ongoing')
    assert.strictEqual(categorizeBooking({ ...base, status: 'complete_pending' }), 'ongoing')
    assert.strictEqual(categorizeBooking({ ...base, status: 'completed' }), 'completed')
    assert.strictEqual(categorizeBooking({ ...base, status: 'cancelled' }), 'cancelled')
    assert.strictEqual(categorizeBooking({ ...base, status: 'expired' }), 'expired')

    assert.strictEqual(isBookingActiveOrUpcoming({ ...base, status: 'booked' }), true)
    assert.strictEqual(isBookingActiveOrUpcoming({ ...base, status: 'started' }), true)
    assert.strictEqual(isBookingActiveOrUpcoming({ ...base, status: 'completed' }), false)
    assert.strictEqual(isBookingActiveOrUpcoming({ ...base, status: 'cancelled' }), false)
    assert.strictEqual(isBookingActiveOrUpcoming({ ...base, status: 'expired' }), false)
  })
})
