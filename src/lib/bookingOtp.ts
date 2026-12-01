/**
 * Booking OTP Generation and Validation Utilities
 * Used for physical verification handshakes between Car Owner and Driver.
 */

export function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return hash
}

/**
 * Generates two distinct 4-digit PINs for Start Ride and End Ride
 */
export function generateBookingOtps(): { startOtp: string; endOtp: string } {
  const start = String(Math.floor(1000 + Math.random() * 9000))
  let end = String(Math.floor(1000 + Math.random() * 9000))
  while (end === start) {
    end = String(Math.floor(1000 + Math.random() * 9000))
  }
  return { startOtp: start, endOtp: end }
}

/**
 * Computes deterministic fallback 4-digit OTP for legacy or existing bookings
 */
export function getFallbackOtp(bookingId: string | number, type: 'start' | 'end'): string {
  const base = String(bookingId || '1001')
  const salt = type === 'start' ? '-start' : '-end'
  return String(1000 + (Math.abs(hashString(base + salt)) % 9000))
}

/**
 * Validates entered OTP against expected OTP
 */
export function verifyOtpMatch(expectedOtp: string | undefined, enteredOtp: string | undefined): boolean {
  if (!expectedOtp || !enteredOtp) return false
  return expectedOtp.trim() === enteredOtp.trim()
}

