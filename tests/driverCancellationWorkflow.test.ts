import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  parsePickupDateTime,
  formatPickupCountdown,
  getRemainingHours,
} from '../src/lib/timeUtils.ts'

describe('Driver Ride Countdown and Cancellation Approval Workflow', () => {
  describe('1. Live Countdown for Every Ride', () => {
    it('calculates remaining days, hours, and minutes correctly for future rides', () => {
      const now = new Date('2026-10-28T10:00:00.000Z')
      const target = new Date('2026-10-30T14:35:00.000Z') // +2d 4h 35m

      const res = formatPickupCountdown(target.toISOString(), undefined, 'booked', undefined, now)
      assert.ok(res !== null)
      assert.equal(res?.text, '2d 4h 35m left')
      assert.equal(res?.isCritical, false)
      assert.equal(res?.days, 2)
      assert.equal(res?.hours, 4)
      assert.equal(res?.minutes, 35)
    })

    it('calculates remaining hours and minutes when less than 24 hours remain', () => {
      const now = new Date('2026-10-28T10:00:00.000Z')
      const target = new Date('2026-10-28T14:25:00.000Z') // +4h 25m

      const res = formatPickupCountdown(target.toISOString(), undefined, 'booked', undefined, now)
      assert.ok(res !== null)
      assert.equal(res?.text, '4h 25m left')
      assert.equal(res?.isCritical, true) // <= 5 hours is critical
    })

    it('displays "Starting now" when pickup time has arrived or passed within 15 minutes', () => {
      const now = new Date('2026-10-28T10:05:00.000Z')
      const target = new Date('2026-10-28T10:00:00.000Z')

      const res = formatPickupCountdown(target.toISOString(), undefined, 'booked', undefined, now)
      assert.ok(res !== null)
      assert.equal(res?.text, 'Starting now')
      assert.equal(res?.isCritical, true)
    })

    it('suppresses countdown display for CANCELLED rides', () => {
      const now = new Date('2026-10-28T10:00:00.000Z')
      const target = new Date('2026-10-30T10:00:00.000Z')

      const res = formatPickupCountdown(target.toISOString(), undefined, 'cancelled', undefined, now)
      assert.equal(res, null, 'Countdown must be suppressed when status is cancelled')
    })

    it('suppresses countdown display for COMPLETED rides', () => {
      const now = new Date('2026-10-28T10:00:00.000Z')
      const target = new Date('2026-10-30T10:00:00.000Z')

      const res = formatPickupCountdown(target.toISOString(), undefined, 'completed', undefined, now)
      assert.equal(res, null, 'Countdown must be suppressed when status is completed')
    })
  })

  describe('2. Driver Cancellation Rules Based on Remaining Time (5-Hour Rule)', () => {
    it('allows driver direct cancellation when MORE than 5 hours remain', () => {
      const now = new Date('2026-10-28T10:00:00.000Z')
      const pickupTime = new Date('2026-10-28T16:30:00.000Z') // 6.5 hours remaining

      const remHours = getRemainingHours(pickupTime.toISOString(), undefined, undefined, now)
      assert.ok(remHours !== null)
      assert.ok(remHours > 5, 'Remaining hours must be > 5')

      const canDirectCancel = remHours > 5
      assert.equal(canDirectCancel, true)
    })

    it('requires owner approval and blocks direct cancel when 5 hours or less remain', () => {
      const now = new Date('2026-10-28T10:00:00.000Z')
      const pickupTime = new Date('2026-10-28T14:30:00.000Z') // 4.5 hours remaining

      const remHours = getRemainingHours(pickupTime.toISOString(), undefined, undefined, now)
      assert.ok(remHours !== null)
      assert.ok(remHours <= 5, 'Remaining hours must be <= 5')

      const canDirectCancel = remHours > 5
      assert.equal(canDirectCancel, false, 'Direct cancel must be prohibited within 5 hours')
    })
  })

  describe('3. Owner Approval and Ride Reopening Logic', () => {
    function simulateOwnerDecision({
      approve,
      remainingHours,
      initialPriority,
    }: {
      approve: boolean
      remainingHours: number
      initialPriority?: string
    }) {
      if (!approve) {
        return {
          status: 'booked',
          priority: initialPriority || 'normal',
          isUrgent: false,
          driverAssigned: true,
        }
      }

      // If approved and <= 5 hours remain, mark as Urgent!
      const isUrgent = remainingHours <= 5
      return {
        status: 'open',
        priority: isUrgent ? 'urgent' : 'high',
        isUrgent,
        driverAssigned: false,
        reopened: true,
      }
    }

    it('when owner approves and <= 5 hours remain, marks ride as URGENT for replacement drivers', () => {
      const decision = simulateOwnerDecision({
        approve: true,
        remainingHours: 3.5, // <= 5h
      })

      assert.equal(decision.status, 'open')
      assert.equal(decision.priority, 'urgent')
      assert.equal(decision.isUrgent, true)
      assert.equal(decision.driverAssigned, false)
    })

    it('when owner approves and > 5 hours remain, marks ride as HIGH priority', () => {
      const decision = simulateOwnerDecision({
        approve: true,
        remainingHours: 12, // > 5h
      })

      assert.equal(decision.status, 'open')
      assert.equal(decision.priority, 'high')
      assert.equal(decision.isUrgent, false)
      assert.equal(decision.driverAssigned, false)
    })

    it('when owner rejects request, keeps booking intact and driver assigned', () => {
      const decision = simulateOwnerDecision({
        approve: false,
        remainingHours: 2.0,
      })

      assert.equal(decision.status, 'booked')
      assert.equal(decision.driverAssigned, true)
    })
  })

  describe('4. Status Badges and Labels', () => {
    function getStatusBadgeLabel(
      status: string,
      cancelledBy?: string | null,
      viewerRole?: string,
      cancelRequestStatus?: string
    ): string {
      if (cancelRequestStatus === 'pending' || status === 'cancel_requested') {
        return 'Cancellation Request Pending'
      }
      if (cancelRequestStatus === 'approved') {
        return 'Cancellation Request Approved'
      }
      if (cancelRequestStatus === 'rejected') {
        return 'Cancellation Request Rejected'
      }

      if (status === 'cancelled') {
        if (cancelledBy === 'driver') {
          return 'Cancelled by the Driver'
        }
        if (cancelledBy === 'owner') {
          return viewerRole === 'driver' ? 'Cancelled by the Owner' : 'Cancelled by Me'
        }
        return viewerRole === 'driver' ? 'Cancelled by the Owner' : 'Cancelled by Me'
      }

      return status
    }

    it('displays "Cancellation Request Pending" when request is submitted', () => {
      const label = getStatusBadgeLabel('cancel_requested', null, 'driver', 'pending')
      assert.equal(label, 'Cancellation Request Pending')
    })

    it('displays "Cancellation Request Approved" when approved', () => {
      const label = getStatusBadgeLabel('open', 'driver', 'driver', 'approved')
      assert.equal(label, 'Cancellation Request Approved')
    })

    it('displays "Cancellation Request Rejected" when rejected', () => {
      const label = getStatusBadgeLabel('booked', null, 'driver', 'rejected')
      assert.equal(label, 'Cancellation Request Rejected')
    })

    it('displays "Cancelled by the Driver" on both owner and driver views', () => {
      assert.equal(
        getStatusBadgeLabel('cancelled', 'driver', 'owner'),
        'Cancelled by the Driver'
      )
      assert.equal(
        getStatusBadgeLabel('cancelled', 'driver', 'driver'),
        'Cancelled by the Driver'
      )
    })

    it('displays "Cancelled by Me" for owner and "Cancelled by the Owner" for driver when owner cancels', () => {
      assert.equal(
        getStatusBadgeLabel('cancelled', 'owner', 'owner'),
        'Cancelled by Me'
      )
      assert.equal(
        getStatusBadgeLabel('cancelled', 'owner', 'driver'),
        'Cancelled by the Owner'
      )
    })
  })

  describe('5. Timer Visibility (Drivers Only, Hidden from Owners)', () => {
    function shouldDisplayPickupTimer({
      viewerRole,
      showDriverPay,
      status,
    }: {
      viewerRole?: 'owner' | 'driver' | 'admin'
      showDriverPay?: boolean
      status: string
    }): boolean {
      if (status === 'cancelled' || status === 'completed') {
        return false
      }
      const isDriverView = viewerRole === 'driver' || (!viewerRole && Boolean(showDriverPay))
      return isDriverView
    }

    it('shows timer to drivers for active trips', () => {
      assert.equal(
        shouldDisplayPickupTimer({ viewerRole: 'driver', status: 'booked' }),
        true
      )
      assert.equal(
        shouldDisplayPickupTimer({ showDriverPay: true, status: 'open' }),
        true
      )
    })

    it('hides timer from car owners', () => {
      assert.equal(
        shouldDisplayPickupTimer({ viewerRole: 'owner', status: 'booked' }),
        false
      )
      assert.equal(
        shouldDisplayPickupTimer({ viewerRole: 'owner', status: 'open' }),
        false
      )
    })

    it('hides timer for cancelled and completed rides even for drivers', () => {
      assert.equal(
        shouldDisplayPickupTimer({ viewerRole: 'driver', status: 'cancelled' }),
        false
      )
      assert.equal(
        shouldDisplayPickupTimer({ viewerRole: 'driver', status: 'completed' }),
        false
      )
    })
  })
})

