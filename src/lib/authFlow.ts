import type { DriverDoc, UserDoc, UserRole } from '../types/index.ts'

export type AuthFlowMode = 'register_owner' | 'register_driver' | 'login'

export const DEMO_PHONE_UID_MAP: Record<string, string> = {
  '9876543210': 'demo-owner-uid',
  '9876543211': 'demo-driver-uid',
  '9876543212': 'demo-admin-uid',
  '9876543213': 'demo-owner-2-uid',
  '9876543214': 'demo-driver-2-uid',
}

export function normalizeIndianPhone(digitsOrPhone: string): string {
  const digits = digitsOrPhone.replace(/\D/g, '').slice(-10)
  return digits ? `+91${digits}` : ''
}

export function isValidIndianPhoneDigits(digits: string): boolean {
  return /^[6-9]\d{9}$/.test(digits.trim())
}

export function resolveDemoUidForPhone(phone: string): string | null {
  const clean = phone.replace(/\D/g, '')
  for (const [suffix, uid] of Object.entries(DEMO_PHONE_UID_MAP)) {
    if (clean.endsWith(suffix)) return uid
  }
  return null
}

/**
 * Validates whether a pre-OTP phone check is allowed for the requested auth mode.
 */
export function validatePreOtpPhoneStatus(
  mode: AuthFlowMode,
  existsInDb: boolean,
  isDemoBypass = false,
): { allowed: boolean; error?: string; redirectHint?: 'signin' | 'register' } {
  if (isDemoBypass) {
    return { allowed: true }
  }

  if (mode === 'register_owner' || mode === 'register_driver') {
    if (existsInDb) {
      return {
        allowed: false,
        error: 'This mobile number is already registered. Please sign in instead.',
        redirectHint: 'signin',
      }
    }
    return { allowed: true }
  }

  // mode === 'login'
  if (!existsInDb) {
    return {
      allowed: false,
      error: 'This mobile number is not registered. Please register as an Owner or Driver first.',
      redirectHint: 'register',
    }
  }

  return { allowed: true }
}

export function isOwnerProfileComplete(
  userDoc?: Pick<UserDoc, 'name' | 'city' | 'address' | 'profileCompleted'> | null
): boolean {
  if (!userDoc) return false
  if (userDoc.profileCompleted) return true
  return (
    Boolean((userDoc.name || '').trim()) &&
    Boolean((userDoc.city || '').trim()) &&
    Boolean((userDoc.address || '').trim())
  )
}

/**
 * Determines the post-login destination route based on user role and driver approval status.
 * Ensures pending/rejected/draft drivers never access the driver dashboard,
 * and incomplete owners complete their profile before booking.
 */
export function resolveAuthenticatedDestination(
  userDoc: Pick<UserDoc, 'role' | 'name' | 'city' | 'address' | 'profileCompleted'>,
  driverDoc?: Pick<DriverDoc, 'status' | 'approved'> | null,
): {
  route: '/' | '/onboarding' | '/pending' | '/admin' | '/owner/setup'
  needsOwnerName?: boolean
  role: UserRole
} {
  if (userDoc.role === 'admin') {
    return { route: '/admin', role: 'admin' }
  }

  if (userDoc.role === 'driver') {
    if (!driverDoc || driverDoc.status === 'draft') {
      return { route: '/onboarding', role: 'driver' }
    }
    if (driverDoc.approved && driverDoc.status === 'approved') {
      return { route: '/', role: 'driver' }
    }
    // Pending ('submitted' | 'under_review') or 'rejected'
    return { route: '/pending', role: 'driver' }
  }

  // Owner
  const complete = isOwnerProfileComplete(userDoc)
  return {
    route: complete ? '/' : '/owner/setup',
    role: 'owner',
    needsOwnerName: !complete,
  }
}
