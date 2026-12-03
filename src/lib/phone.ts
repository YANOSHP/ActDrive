/**
 * Centralized Indian & international phone number display formatter.
 * Preserves underlying database values; formats UI output consistently as `+91 7339088106`.
 */

export function formatPhoneDisplay(phone?: string | null): string {
  if (!phone) return ''
  const raw = String(phone).trim()
  if (!raw) return ''

  const digits = raw.replace(/\D/g, '')
  if (!digits) return raw

  // Standard 10-digit Indian mobile number
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91 ${digits}`
  }

  // 12-digit Indian number stored as 91XXXXXXXXXX or +91XXXXXXXXXX
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+91 ${digits.slice(2)}`
  }

  // Fallback for 11-digit starting with 0 (0XXXXXXXXXX)
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    return `+91 ${digits.slice(1)}`
  }

  // Generic international fallback (e.g. +CC NNNNN...)
  if (raw.startsWith('+') && digits.length > 10) {
    const ccLen = digits.length - 10
    return `+${digits.slice(0, ccLen)} ${digits.slice(ccLen)}`
  }

  return raw
}

/**
 * Produces a clean `tel:` href without spaces, preserving `+91` for Indian numbers.
 */
export function toTelHref(phone?: string | null): string {
  if (!phone) return ''
  const digits = String(phone).replace(/\D/g, '')
  if (!digits) return ''

  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `tel:+91${digits}`
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `tel:+${digits}`
  }
  return `tel:+${digits}`
}
