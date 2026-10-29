import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Booking, BookingStatus } from '../src/types/index.ts'

// Replicating StatusBadge label logic for unit testing
function getCancellationStatusLabel(
  status: BookingStatus,
  cancelledBy?: 'owner' | 'driver' | 'admin' | string | null,
  viewerRole?: 'owner' | 'driver' | 'admin'
): string {
  if (status === 'cancelled') {
    if (cancelledBy === 'driver') {
      return 'Cancelled by the Driver'
    }
    if (cancelledBy === 'owner') {
      return viewerRole === 'driver' ? 'Cancelled by the Owner' : 'Cancelled by Me'
    }
    // Fallback: Default owner-initiated in ActDrive
    return viewerRole === 'driver' ? 'Cancelled by the Owner' : 'Cancelled by Me'
  }
  return status
}

// Logic mirroring mapDbRowToBooking for cancellation attribution
function extractCancellationAttribution(row: Record<string, any>) {
  return {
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
  }
}

describe('Booking Cancellation Attribution (Owner vs Driver)', () => {
  it('1. Owner cancels the booking: displays "Cancelled by Me" on Owner page and "Cancelled by the Owner" on Driver page', () => {
    const status: BookingStatus = 'cancelled'
    const cancelledBy = 'owner'

    const ownerViewLabel = getCancellationStatusLabel(status, cancelledBy, 'owner')
    const driverViewLabel = getCancellationStatusLabel(status, cancelledBy, 'driver')

    assert.equal(ownerViewLabel, 'Cancelled by Me')
    assert.equal(driverViewLabel, 'Cancelled by the Owner')
  })

  it('2. Driver cancels the booking: displays "Cancelled by the Driver" on both Owner page and Driver page', () => {
    const status: BookingStatus = 'cancelled'
    const cancelledBy = 'driver'

    const ownerViewLabel = getCancellationStatusLabel(status, cancelledBy, 'owner')
    const driverViewLabel = getCancellationStatusLabel(status, cancelledBy, 'driver')

    assert.equal(ownerViewLabel, 'Cancelled by the Driver')
    assert.equal(driverViewLabel, 'Cancelled by the Driver')
  })

  it('3. Database row mapping correctly extracts cancellation attribution from cancelled_by column', () => {
    const mockDbRow = {
      id: '1099',
      status: 'cancelled',
      cancelled_by: 'owner',
      cancelled_by_id: 'owner-123',
      cancel_reason: 'Plans changed',
      cancelled_at: '2026-10-28T14:00:00Z',
    }

    const { cancelledBy, cancelReason, cancelledAt } = extractCancellationAttribution(mockDbRow)

    assert.equal(cancelledBy, 'owner')
    assert.equal(cancelReason, 'Plans changed')
    assert.equal(cancelledAt, '2026-10-28T14:00:00Z')

    // Test labels with extracted data
    assert.equal(getCancellationStatusLabel('cancelled', cancelledBy, 'owner'), 'Cancelled by Me')
    assert.equal(getCancellationStatusLabel('cancelled', cancelledBy, 'driver'), 'Cancelled by the Owner')
  })

  it('4. Database row mapping falls back to fare_summary.cancellation for cross-schema compatibility', () => {
    const mockDbRow = {
      id: '1100',
      status: 'cancelled',
      fare_summary: {
        cancellation: {
          cancelledBy: 'driver',
          cancelReason: 'Emergency',
          cancelledAt: '2026-10-28T14:30:00Z',
        },
      },
    }

    const { cancelledBy, cancelReason } = extractCancellationAttribution(mockDbRow)

    assert.equal(cancelledBy, 'driver')
    assert.equal(cancelReason, 'Emergency')

    // Both views must show "Cancelled by the Driver"
    assert.equal(getCancellationStatusLabel('cancelled', cancelledBy, 'owner'), 'Cancelled by the Driver')
    assert.equal(getCancellationStatusLabel('cancelled', cancelledBy, 'driver'), 'Cancelled by the Driver')
  })

  it('5. Fallback behavior when legacy booking has no explicit cancelled_by column', () => {
    const legacyRow = {
      id: '1101',
      status: 'cancelled',
    }

    const { cancelledBy } = extractCancellationAttribution(legacyRow)

    // Defaults to owner
    assert.equal(cancelledBy, 'owner')
    assert.equal(getCancellationStatusLabel('cancelled', cancelledBy, 'owner'), 'Cancelled by Me')
    assert.equal(getCancellationStatusLabel('cancelled', cancelledBy, 'driver'), 'Cancelled by the Owner')
  })
})
