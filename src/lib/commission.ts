// Commission rules and UPI payment links. Payments go straight to ActDrive's bank account over
// UPI; the database decides when a payment is verified (see the commission_payments migration).

export type CommissionOption = 'owner_upfront' | 'driver_full'

export interface CommissionRates {
  ownerCommissionPercent: number
  driverCommissionPercent: number
}

export const DEFAULT_COMMISSION_RATES: CommissionRates = {
  ownerCommissionPercent: 3,
  driverCommissionPercent: 3,
}

/** Commission in whole rupees, as the server computes it (the owner's is at least ₹1). */
export function commissionAmount(baseFare: number, percent: number, minimum = 0): number {
  const value = Math.floor((Math.max(0, baseFare || 0) * Math.max(0, percent || 0)) / 100)
  return Math.max(minimum, value)
}

/**
 * The driver's commission percent after the ride: their own share, plus the owner's share when
 * the owner did not pay upfront. Bookings without an option predate this rule and keep the
 * driver's share only.
 */
export function driverCommissionPercent(
  option: CommissionOption | null | undefined,
  ownerPaidUpfront: boolean,
  rates: CommissionRates = DEFAULT_COMMISSION_RATES
): number {
  const withOwner = !ownerPaidUpfront && (option === 'driver_full' || option === 'owner_upfront')
  return rates.driverCommissionPercent + (withOwner ? rates.ownerCommissionPercent : 0)
}

export interface CommissionPlan {
  option: CommissionOption
  ownerPaysActDriveNow: number
  ownerPaysDriver: number
  driverPaysActDrive: number
  driverPercent: number
  driverKeeps: number
}

/**
 * Who pays what for a booking. `fare` is what the driver is paid for the trip (base fare plus
 * any night allowance); `baseFare` is what commission is charged on. The driver keeps the same
 * amount either way: when the owner doesn't pay upfront they hand their commission to the
 * driver with the fare, and the driver passes it on to ActDrive.
 */
export function commissionPlan(
  option: CommissionOption,
  baseFare: number,
  fare: number,
  rates: CommissionRates = DEFAULT_COMMISSION_RATES
): CommissionPlan {
  const ownerShare = commissionAmount(baseFare, rates.ownerCommissionPercent, 1)
  const driverPercent = driverCommissionPercent(option, option === 'owner_upfront', rates)
  const driverPays = commissionAmount(baseFare, driverPercent)
  const ownerPaysDriver = option === 'owner_upfront' ? fare : fare + ownerShare
  return {
    option,
    ownerPaysActDriveNow: option === 'owner_upfront' ? ownerShare : 0,
    ownerPaysDriver,
    driverPaysActDrive: driverPays,
    driverPercent,
    driverKeeps: ownerPaysDriver - driverPays,
  }
}

// ─── UPI ──────────────────────────────────────────────────────────────────────────────────

export const GOOGLE_PAY_ANDROID_PACKAGE = 'com.google.android.apps.nbu.paisa.user'

export function isValidUpiId(value: string): boolean {
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test((value || '').trim())
}

/** UPI amounts always carry two decimals ("45.17"). */
export function formatUpiAmount(amount: number): string {
  return (Math.round((amount || 0) * 100) / 100).toFixed(2)
}

// Spaces as %20 (some UPI apps show "+" literally) and "@" left readable in the UPI ID.
function encodeParam(value: string): string {
  return encodeURIComponent(value).replace(/%40/g, '@')
}

export type UpiTarget = 'any' | 'gpay-android' | 'gpay-ios' | 'gpay-android-web'

export interface UpiPayment {
  upiId: string
  payeeName: string
  amount: number
  note: string
}

/** A UPI payment link with the payee, amount and note filled in. */
export function buildUpiPayUrl(p: UpiPayment, target: UpiTarget = 'any'): string {
  const query = [
    `pa=${encodeParam(p.upiId.trim())}`,
    `pn=${encodeParam((p.payeeName || 'ActDrive').trim())}`,
    `am=${formatUpiAmount(p.amount)}`,
    'cu=INR',
    `tn=${encodeParam((p.note || '').slice(0, 50))}`,
  ].join('&')

  switch (target) {
    case 'gpay-android':
      return `tez://upi/pay?${query}`
    case 'gpay-ios':
      return `gpay://upi/pay?${query}`
    case 'gpay-android-web':
      return `intent://pay?${query}#Intent;scheme=upi;package=${GOOGLE_PAY_ANDROID_PACKAGE};end`
    default:
      return `upi://pay?${query}`
  }
}

/** The note on the payment, so ActDrive can tell payments apart in the bank statement. */
export function commissionPaymentNote(bookingId: string, payerRole: 'owner' | 'driver'): string {
  return `ActDrive ${payerRole === 'owner' ? 'booking' : 'ride'} ${bookingId}`
}

/** The 12-digit UPI reference (UTR / RRN), with spaces and dashes removed. */
export function normalizeUtr(value: string): string {
  return (value || '').replace(/[\s-]/g, '')
}

export function isValidUtr(value: string): boolean {
  return /^[0-9]{12}$/.test(normalizeUtr(value))
}
