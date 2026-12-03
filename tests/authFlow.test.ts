import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  isValidIndianPhoneDigits,
  normalizeIndianPhone,
  validatePreOtpPhoneStatus,
  resolveAuthenticatedDestination,
} from '../src/lib/authFlow.ts'

describe('Separate Owner & Driver Auth Flow Rules', () => {
  it('validates and normalizes Indian 10-digit mobile numbers', () => {
    assert.equal(isValidIndianPhoneDigits('9876543210'), true)
    assert.equal(isValidIndianPhoneDigits('5123456789'), false)
    assert.equal(isValidIndianPhoneDigits('98765'), false)
    assert.equal(normalizeIndianPhone('9876543210'), '+919876543210')
    assert.equal(normalizeIndianPhone('+91 98765 43210'), '+919876543210')
  })

  it('blocks duplicate registrations for both Owner and Driver', () => {
    const ownerDup = validatePreOtpPhoneStatus('register_owner', true)
    assert.equal(ownerDup.allowed, false)
    assert.equal(ownerDup.redirectHint, 'signin')

    const driverDup = validatePreOtpPhoneStatus('register_driver', true)
    assert.equal(driverDup.allowed, false)
    assert.equal(driverDup.redirectHint, 'signin')

    assert.equal(validatePreOtpPhoneStatus('register_owner', false).allowed, true)
    assert.equal(validatePreOtpPhoneStatus('register_driver', false).allowed, true)
  })

  it('blocks unregistered users from logging in', () => {
    const unregistered = validatePreOtpPhoneStatus('login', false)
    assert.equal(unregistered.allowed, false)
    assert.equal(unregistered.redirectHint, 'register')

    const registered = validatePreOtpPhoneStatus('login', true)
    assert.equal(registered.allowed, true)
  })

  it('routes Owners, Drivers (by verification status), and Admins automatically', () => {
    // New owner without completed profile is routed to /owner/setup
    const newOwner = resolveAuthenticatedDestination({ role: 'owner', name: '' })
    assert.deepEqual(newOwner, { route: '/owner/setup', role: 'owner', needsOwnerName: true })

    // Existing owner with completed profile goes straight to Owner Dashboard
    const existingOwner = resolveAuthenticatedDestination({
      role: 'owner',
      name: 'Priya',
      city: 'Coimbatore',
      address: '123 Race Course Road',
    })
    assert.deepEqual(existingOwner, { route: '/', role: 'owner', needsOwnerName: false })

    // Draft or missing driver profile goes to onboarding
    assert.equal(
      resolveAuthenticatedDestination({ role: 'driver', name: 'Raj' }, null).route,
      '/onboarding',
    )
    assert.equal(
      resolveAuthenticatedDestination(
        { role: 'driver', name: 'Raj' },
        { status: 'draft', approved: false },
      ).route,
      '/onboarding',
    )

    // Pending / under review / rejected drivers are blocked from driver dashboard
    for (const status of ['submitted', 'under_review', 'rejected'] as const) {
      assert.equal(
        resolveAuthenticatedDestination(
          { role: 'driver', name: 'Raj' },
          { status, approved: false },
        ).route,
        '/pending',
      )
    }

    // Approved driver goes directly to Driver Dashboard without re-submitting docs
    assert.equal(
      resolveAuthenticatedDestination(
        { role: 'driver', name: 'Raj' },
        { status: 'approved', approved: true },
      ).route,
      '/',
    )

    // Admin goes to Admin Dashboard
    assert.equal(
      resolveAuthenticatedDestination({ role: 'admin', name: 'Sarah' }).route,
      '/admin',
    )

    // Safety guard: even if approved flag is true while status is still draft/submitted, block dashboard
    assert.equal(
      resolveAuthenticatedDestination(
        { role: 'driver', name: 'Raj' },
        { status: 'draft', approved: true },
      ).route,
      '/onboarding',
    )
    assert.equal(
      resolveAuthenticatedDestination(
        { role: 'driver', name: 'Raj' },
        { status: 'submitted', approved: true },
      ).route,
      '/pending',
    )
  })
})
