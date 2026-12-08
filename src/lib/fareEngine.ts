/**
 * ActDrive Unified Fare Engine (Final)
 * Single source of truth for all trip fare calculations across ActDrive.
 * Uses integer rupees, strict Asia/Kolkata timezone handling, and verified mathematical rules.
 */

import type {
  FareConfig,
  FareCalculationInput,
  FareCalculationOutput,
  FareSummary,
  BoardType,
} from '../types/index.ts'

export const DEFAULT_FARE_CONFIG: FareConfig = {
  // Rates per trip type: Local is 1300/1000, Long is 1500/1200
  localOwnDay: 1300,
  localTDay: 1000,
  longOwnDay: 1500,
  longTDay: 1200,

  // Specific hourly rates
  ratePerHour: 125, // Long trip Private Car hourly rate: 1500 / 12 = 125
  tBoardRatePerHour: 100, // Long trip Commercial Car hourly rate: 1200 / 12 = 100
  localRatePerHour: 108.33, // Local trip Private Car hourly rate: 1300 / 12 = 108.33
  localTBoardRatePerHour: 83.33, // Local trip Commercial Car hourly rate: 1000 / 12 = 83.33

  // Separate Platform Fee Percentages for Local vs Long trips
  localOwnerFeePercent: 3, // 3% for local trips
  localDriverFeePercent: 3, // 3% for local trips
  longOwnerFeePercent: 3, // 3% for long trips
  longDriverFeePercent: 3, // 3% for long trips

  // Fallback fee percentages
  ownerFeePercent: 3,
  driverFeePercent: 3,

  minFeeEnabled: false, // no minimum fee: only the percentage commission is charged
  minFee: 0,
  gstEnabled: false, // default false (no GST for now)
  gstRate: 18, // 18% GST on platform fees only
  walletMinBalance: 100, // Rs 100 minimum wallet balance to accept bookings
  cancellationFeePercent: 10, // 10%
  cancellationFeeCap: 100, // Capped at Rs 100

  nightCharge: 500, // Long trip night charge
  localNightCharge: 200, // Local trip night charge
  nightStart: '21:00',
  nightEnd: '06:00',
  timezone: 'Asia/Kolkata',

  appFee: 45,
  secureFee: 0,
  convenienceFee: 0,
}

export const FIXED_PLATFORM_FEES = {
  applicationFee: 45,
  secureFee: 0,
  convenienceFee: 0,
  total: 45,
}

/**
 * Parses an ISO string or Date into a Date object anchored to Asia/Kolkata.
 * If the string has no timezone offset (e.g. "2026-10-29T21:00"), it appends +05:30
 * to ensure consistent UTC positioning across all client/server runtime timezones.
 */
export function parseToKolkataDate(input: string | Date): Date {
  if (input instanceof Date) {
    return isNaN(input.getTime()) ? new Date() : input
  }
  const str = String(input || '').trim()
  if (!str) return new Date()

  // Handle 12-hour AM/PM if present (e.g. "2026-11-02 01:30 PM" or "2026-11-02T01:30 PM")
  let cleanStr = str
  const ampmMatch = cleanStr.match(/\s*(AM|PM)$/i)
  if (ampmMatch) {
    const isPM = ampmMatch[1].toUpperCase() === 'PM'
    cleanStr = cleanStr.replace(/\s*(AM|PM)$/i, '').trim()
    const parts = cleanStr.split(/[T ]/)
    if (parts.length === 2) {
      const datePart = parts[0]
      const timeParts = parts[1].split(':')
      let h = parseInt(timeParts[0], 10) || 0
      const m = timeParts[1] || '00'
      if (isPM && h < 12) h += 12
      if (!isPM && h === 12) h = 0
      cleanStr = `${datePart}T${String(h).padStart(2, '0')}:${m}`
    }
  }

  let d: Date
  // If already contains Z or +/- offset
  if (/[zZ]|[+-]\d{2}(:?\d{2})?$/.test(cleanStr)) {
    d = new Date(cleanStr)
  } else {
    // If format is YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
    const normalized = cleanStr.includes(' ') ? cleanStr.replace(' ', 'T') : cleanStr
    if (normalized.length === 16) {
      d = new Date(`${normalized}:00+05:30`)
    } else if (normalized.length === 10) {
      d = new Date(`${normalized}T00:00:00+05:30`)
    } else {
      d = new Date(`${normalized}+05:30`)
    }
  }

  // If still invalid, try standard new Date(str), otherwise fallback to safe new Date()
  if (isNaN(d.getTime())) {
    const fallback = new Date(str)
    return isNaN(fallback.getTime()) ? new Date() : fallback
  }

  return d
}

/**
 * Extracts year, month, day, hour, and minute in Asia/Kolkata timezone.
 */
export function getKolkataTimeParts(date: Date, timeZone: string = 'Asia/Kolkata') {
  const safeDate = date instanceof Date && !isNaN(date.getTime()) ? date : new Date()
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })

  const parts = formatter.formatToParts(safeDate)
  const map: Record<string, string> = {}
  for (const p of parts) {
    map[p.type] = p.value
  }

  const year = parseInt(map.year, 10) || safeDate.getFullYear()
  const month = parseInt(map.month, 10) || safeDate.getMonth() + 1
  const day = parseInt(map.day, 10) || safeDate.getDate()
  let hour = parseInt(map.hour, 10) || 0
  if (hour === 24) hour = 0
  const minute = parseInt(map.minute, 10) || 0

  return { year, month, day, hour, minute }
}

/**
 * Evaluates whether a given pickup time falls within the night window (21:00 to 05:59 Asia/Kolkata).
 * 21:00 counts as night; 06:00 does not count as night.
 */
export function isNightPickupTime(
  date: Date,
  nightStartStr: string = '21:00',
  nightEndStr: string = '06:00',
  timeZone: string = 'Asia/Kolkata'
): boolean {
  const { hour, minute } = getKolkataTimeParts(date, timeZone)
  const [startHour, startMin] = nightStartStr.split(':').map((s) => parseInt(s, 10) || 0)
  const [endHour, endMin] = nightEndStr.split(':').map((s) => parseInt(s, 10) || 0)

  const currentTotalMins = hour * 60 + minute
  const startTotalMins = startHour * 60 + startMin
  const endTotalMins = endHour * 60 + endMin

  if (startTotalMins > endTotalMins) {
    // Overnight window (e.g. 21:00 (1260 min) to 06:00 (360 min))
    return currentTotalMins >= startTotalMins || currentTotalMins < endTotalMins
  }
  return currentTotalMins >= startTotalMins && currentTotalMins < endTotalMins
}

/**
 * Computes the effective start datetime for outstation night pickups.
 * If pickup is between 21:00 and 23:59: next morning at 06:00 AM IST.
 * If pickup is between 00:00 and 05:59: same day at 06:00 AM IST.
 * (In Asia/Kolkata UTC+05:30, 06:00 AM IST corresponds to 00:30:00 UTC).
 */
export function getEffectiveStartForNightPickup(
  startDate: Date,
  timeZone: string = 'Asia/Kolkata'
): Date {
  const { year, month, day, hour } = getKolkataTimeParts(startDate, timeZone)
  const effDate = new Date(Date.UTC(year, month - 1, day, 0, 30, 0, 0))

  if (hour >= 21) {
    effDate.setUTCDate(effDate.getUTCDate() + 1)
  }
  return effDate
}

/**
 * Evaluates whether a booking qualifies as a night drive trip.
 * Checks fareSummary night allowance flags, startDatetime, or time field (21:00 to 05:59 IST).
 */
export function isBookingNightPickup(
  booking: {
    fareSummary?: any
    time?: string
    date?: string
    startDatetime?: string
    tripType?: string
    subTripMode?: string
    durationDays?: number
    endDatetime?: string
  } | null | undefined
): boolean {
  if (!booking) return false
  if (booking.fareSummary?.isOvernightRoundTrip) return false
  if (booking.fareSummary?.nightAllowance != null) {
    return Number(booking.fareSummary.nightAllowance) > 0
  }
  if (booking.fareSummary?.isNightPickup != null) {
    return Boolean(booking.fareSummary.isNightPickup)
  }
  // Check if overnight round trip starting after 6 PM
  if (booking.startDatetime && (booking.endDatetime || booking.durationDays)) {
    try {
      const s = parseToKolkataDate(booking.startDatetime)
      const sp = getKolkataTimeParts(s)
      const isOneWay = booking.subTripMode === 'one_way' || booking.tripType === 'one_way'
      if (!isOneWay && sp.hour >= 18) {
        if (booking.durationDays && booking.durationDays >= 2) return false
        if (booking.endDatetime) {
          const e = parseToKolkataDate(booking.endDatetime)
          const ep = getKolkataTimeParts(e)
          const sCal = Date.UTC(sp.year, sp.month - 1, sp.day)
          const eCal = Date.UTC(ep.year, ep.month - 1, ep.day)
          const diff = Math.round((eCal - sCal) / (1000 * 60 * 60 * 24))
          if (diff >= 1) return false
        }
      }
    } catch {
      // ignore
    }
  }
  if (booking.time) {
    const timeParts = booking.time.split(':').map((s) => parseInt(s, 10))
    if (!isNaN(timeParts[0])) {
      const minutes = timeParts[0] * 60 + (timeParts[1] || 0)
      if (minutes >= 21 * 60 || minutes < 6 * 60) return true
    }
  }
  if (booking.startDatetime) {
    try {
      const d = parseToKolkataDate(booking.startDatetime)
      if (isNightPickupTime(d)) return true
    } catch {
      // ignore
    }
  }
  if (booking.date && booking.time) {
    try {
      const d = parseToKolkataDate(`${booking.date}T${booking.time}`)
      if (isNightPickupTime(d)) return true
    } catch {
      // ignore
    }
  }
  return false
}

/**
 * Single, pure function to calculate trip fares.
 * Used identically by the booking creation form, update triggers, RPCs, and tests.
 */
export function computeFare(
  input: FareCalculationInput,
  customConfig?: Partial<FareConfig>
): FareCalculationOutput {
  const cfg: FareConfig = {
    ...DEFAULT_FARE_CONFIG,
    ...(input.customConfig || {}),
    ...(customConfig || {}),
  }

  const boardType: BoardType = input.boardType === 't_board' ? 't_board' : 'own'
  const isTBoard = boardType === 't_board'

  const startDate = parseToKolkataDate(input.startDatetime)
  const isNight = isNightPickupTime(startDate, cfg.nightStart, cfg.nightEnd, cfg.timezone)

  const isLongTrip =
    input.tripType === 'long' ||
    (input.tripType as string) === 'outstation' ||
    (input.tripType === 'round_trip' && (input as any).mainTripType !== 'local')

  const isOneWay = input.subTripMode === 'one_way' || input.tripType === 'one_way'
  const isLongOneWay = isLongTrip && input.subTripMode === 'one_way'
  const isLocalOneWay = isOneWay && !isLongTrip

  // Determine Daily Rate and Hourly Rate based on trip type & vehicle category
  let dayRate: number
  let ratePerHour: number

  if (isLongTrip) {
    dayRate = isTBoard ? (cfg.longTDay ?? 1200) : (cfg.longOwnDay ?? 1500)
    ratePerHour = isTBoard ? (cfg.tBoardRatePerHour ?? 100) : (cfg.ratePerHour ?? 125)
  } else {
    dayRate = isTBoard ? (cfg.localTDay ?? 1000) : (cfg.localOwnDay ?? 1300)
    ratePerHour = isTBoard
      ? (cfg.localTBoardRatePerHour ?? 83.33)
      : (cfg.localRatePerHour ?? 108.33)
  }

  const rawEnd = input.endDatetime || input.startDatetime
  const endDate = parseToKolkataDate(rawEnd)

  const startParts = getKolkataTimeParts(startDate, cfg.timezone)
  const endParts = getKolkataTimeParts(endDate, cfg.timezone)
  const startCal = Date.UTC(startParts.year, startParts.month - 1, startParts.day)
  const endCal = Date.UTC(endParts.year, endParts.month - 1, endParts.day)
  const calDaysDiff = Math.max(0, Math.round((endCal - startCal) / (1000 * 60 * 60 * 24)))

  // Special Rule: When a customer picks up after 6:00 PM (18:00 IST), travels to destination,
  // stays overnight, and returns the vehicle to original pickup location the following day (or later),
  // it must be calculated as a multi-day trip (minimum 2 days = ₹3,000 for Private Car).
  // ₹500 is NOT applied as a night charge for this type of trip.
  const isOvernightRoundTrip =
    isLongTrip &&
    !isOneWay &&
    startParts.hour >= 18 &&
    (calDaysDiff >= 1 || (input.durationDays != null && input.durationDays >= 2))

  // Night Allowance:
  // For overnight outstation round trips starting after 6 PM, the trip is charged as a 2-day trip (₹3,000),
  // so no separate ₹500 night charge applies.
  // Otherwise: ₹500 for long/outstation trips, ₹200 for local trips (100% direct driver pass-through)
  const applicableNightCharge = isLongTrip ? cfg.nightCharge : (cfg.localNightCharge ?? 200)
  const nightAllowance = (isNight && !isOvernightRoundTrip) ? applicableNightCharge : 0
  const isNightPickup = isNight && !isOvernightRoundTrip

  // Calculate effective hours and base fare (calculated in paise for precision)
  let effectiveHours = 1
  let driverBase = 0
  let billedDays = 1
  let formula = ''

  if (isLongOneWay) {
    // Long trip One-Way: (1500 / 12) = ₹125/hr for Private Car, ₹100/hr for Commercial Car
    effectiveHours = Math.max(1, Number(input.durationHours || 1))
    billedDays = 1
    const farePaise = Math.round(effectiveHours * (ratePerHour * 100))
    driverBase = Math.round(farePaise / 100)
    formula = `${effectiveHours}h @ ₹${ratePerHour}/h = ₹${driverBase}`
  } else if (isLocalOneWay) {
    // Local trip One-Way: (1300 / 12) = ₹108.33/hr for Private Car, ₹83.33/hr for Commercial Car
    effectiveHours = Math.max(1, Number(input.durationHours || 1))
    billedDays = 1
    const farePaise = Math.round((effectiveHours * dayRate * 100) / 12)
    driverBase = Math.round(farePaise / 100)
    formula = `${effectiveHours}h @ ₹${ratePerHour.toFixed(2)}/h = ₹${driverBase}`
  } else if (!isLongTrip) {
    // Local round / day duty (within city)
    if (input.durationHours && Number(input.durationHours) > 0 && Number(input.durationHours) !== 12) {
      effectiveHours = Number(input.durationHours)
      billedDays = 1
      const farePaise = Math.round((effectiveHours * dayRate * 100) / 12)
      driverBase = Math.round(farePaise / 100)
      formula = `${effectiveHours}h duty @ ₹${ratePerHour.toFixed(2)}/h = ₹${driverBase}`
    } else {
      billedDays = Math.max(1, Math.round(Number(input.durationDays || 1)))
      effectiveHours = billedDays * 12
      const farePaise = Math.round(billedDays * dayRate * 100)
      driverBase = Math.round(farePaise / 100)
      formula = `Local: ${billedDays} day${billedDays > 1 ? 's' : ''} (12h duty) = ₹${driverBase}`
    }
  } else {
    // Outstation / Multi-day long trip
    if (input.durationHours && Number(input.durationHours) > 0 && !input.endDatetime && !input.durationDays) {
      effectiveHours = Number(input.durationHours)
      billedDays = Math.max(1, Math.round(effectiveHours / 12))
      const farePaise = Math.round(effectiveHours * (ratePerHour * 100))
      driverBase = Math.round(farePaise / 100)
      formula = `Outstation: ${effectiveHours}h @ ₹${ratePerHour}/h = ₹${driverBase}`
    } else if (isOvernightRoundTrip) {
      // Overnight round trip starting after 6 PM and returning the following day (or later):
      // Minimum 2-day trip (₹3,000 for Private Car, ₹2,400 for Commercial Car).
      billedDays = Math.max(2, input.durationDays || 0, calDaysDiff + 1)
      effectiveHours = billedDays * 12
      const farePaise = Math.round(billedDays * dayRate * 100)
      driverBase = Math.round(farePaise / 100)
      formula = `Outstation Overnight: ${billedDays} days (${effectiveHours}h) @ ₹${dayRate}/day = ₹${driverBase}`
    } else {
      if (input.durationDays && input.durationDays > 0) {
        billedDays = input.durationDays
      } else {
        const diffMs = Math.max(0, endDate.getTime() - startDate.getTime())
        const diffHours = diffMs / (1000 * 60 * 60)
        billedDays = Math.max(1, Math.ceil(diffHours / 24))
      }

      effectiveHours = billedDays * 12
      const farePaise = Math.round(billedDays * dayRate * 100)
      driverBase = Math.round(farePaise / 100)
      formula = `Outstation: ${billedDays} day${billedDays > 1 ? 's' : ''} (${effectiveHours}h) @ ₹${ratePerHour}/h = ₹${driverBase}`
    }
  }

  // 2. Separate Platform Fee Percentages for Local vs Long trips
  const ownerFeePercent = isLongTrip
    ? (cfg.longOwnerFeePercent ?? cfg.ownerFeePercent ?? 3)
    : (cfg.localOwnerFeePercent ?? cfg.ownerFeePercent ?? 3)

  const driverFeePercent = isLongTrip
    ? (cfg.longDriverFeePercent ?? cfg.driverFeePercent ?? 3)
    : (cfg.localDriverFeePercent ?? cfg.driverFeePercent ?? 3)

  const farePaise = Math.round(driverBase * 100)
  // Exactly the commission percentage: no minimum fee or other fixed charge on top.
  const ownerFeePaise = Math.round(farePaise * (ownerFeePercent / 100))
  const driverFeePaise = Math.round(farePaise * (driverFeePercent / 100))
  const minFeeApplied = false

  // 18% GST on platform fees only (when gstEnabled is true)
  let ownerGstPaise = 0
  let driverGstPaise = 0
  if (cfg.gstEnabled) {
    const gstRate = cfg.gstRate ?? 18
    ownerGstPaise = Math.round(ownerFeePaise * (gstRate / 100))
    driverGstPaise = Math.round(driverFeePaise * (gstRate / 100))
  }

  // Round only at the end (to whole rupees)
  const ownerFee = Math.round(ownerFeePaise / 100)
  const driverFee = Math.round(driverFeePaise / 100)
  const ownerGst = Math.round(ownerGstPaise / 100)
  const driverGst = Math.round(driverGstPaise / 100)
  const totalGst = ownerGst + driverGst
  const platformRevenue = ownerFee + driverFee

  // Cancellation fee: 10% of the fare, capped at Rs 100
  const cancellationCapPaise = (cfg.cancellationFeeCap ?? 100) * 100
  const cancellationFeePercent = cfg.cancellationFeePercent ?? 10
  const cancellationFeePaise = Math.min(
    cancellationCapPaise,
    Math.round(farePaise * (cancellationFeePercent / 100))
  )
  const cancellationFee = Math.round(cancellationFeePaise / 100)

  // Driver Net Pay: (fare - driver fee - driver GST) + nightAllowance
  const driverPay = Math.round((farePaise - driverFeePaise - driverGstPaise) / 100) + nightAllowance
  const driverFare = driverPay

  // Owner Total Payable: (fare + owner fee + owner GST) + nightAllowance
  const totalPayable = Math.round((farePaise + ownerFeePaise + ownerGstPaise) / 100) + nightAllowance
  const price = totalPayable

  const modeAPayable = totalPayable
  const modeBPayable = ownerFee + ownerGst
  const modeBCashFare = driverBase + nightAllowance
  const refundAmountFull = totalPayable
  const refundAmountVoluntary = Math.max(0, totalPayable - cancellationFee)

  const applicationFee = ownerFee
  const secureFee = 0
  const convenienceFee = 0

  const fareSummary: FareSummary = {
    driverBase,
    nightAllowance,
    isNightPickup,
    isOvernightRoundTrip,
    billedDays,
    driverFare,
    driverPay,
    totalHours: effectiveHours,
    ratePerHour: Number(ratePerHour.toFixed(2)),
    ownerFee,
    driverFee,
    ownerFeePercent,
    driverFeePercent,
    minFeeApplied,
    gstEnabled: cfg.gstEnabled ?? false,
    ownerGst,
    driverGst,
    totalGst,
    platformRevenue,
    modeAPayable,
    modeBPayable,
    modeBCashFare,
    cancellationFee,
    refundAmountFull,
    refundAmountVoluntary,
    applicationFee,
    secureFee,
    convenienceFee,
    totalPayable,
    price,
    formula,
    driverAllowance: nightAllowance,
    baseFare: driverBase,
  }

  return {
    driverBase,
    nightAllowance,
    isNightPickup,
    isOvernightRoundTrip,
    billedDays,
    driverFare,
    driverPay,
    applicationFee,
    secureFee,
    convenienceFee,
    totalPayable,
    price,
    formula,
    fareSummary,
  }
}

/**
 * Calculates cancellation fee: 10% of fare, capped at Rs 100.
 */
export function computeCancellationFee(
  fare: number,
  customConfig?: Partial<FareConfig>
): number {
  const cfg = { ...DEFAULT_FARE_CONFIG, ...(customConfig || {}) }
  const farePaise = Math.round(fare * 100)
  const capPaise = (cfg.cancellationFeeCap ?? 100) * 100
  const feePercent = cfg.cancellationFeePercent ?? 10
  const feePaise = Math.min(capPaise, Math.round(farePaise * (feePercent / 100)))
  return Math.round(feePaise / 100)
}

/**
 * Calculates refund amount.
 * - If driver cancels or no-show: 100% full refund.
 * - If owner voluntary cancel without valid reason: refund everything except cancellation fee (10% capped at Rs 100).
 */
export function computeRefundAmount(
  paidAmount: number,
  fare: number,
  hasValidReason: boolean,
  customConfig?: Partial<FareConfig>
): { refundAmount: number; cancellationFee: number } {
  if (hasValidReason) {
    return { refundAmount: paidAmount, cancellationFee: 0 }
  }
  const cancellationFee = computeCancellationFee(fare, customConfig)
  return {
    refundAmount: Math.max(0, paidAmount - cancellationFee),
    cancellationFee,
  }
}

export interface StandardizedFareBreakdown {
  baseFare: number
  nightAllowance: number
  hasNight: boolean
  ownerFeePercent: number
  driverFeePercent: number
  ownerCommission: number
  driverCommission: number
  gstEnabled: boolean
  ownerGst: number
  driverGst: number
  ownerTotalPayable: number
  driverFinalEarnings: number
  driverCollectAmount: number
  isDriverFullModel: boolean
  totalPlatformCommission: number
  formula?: string
}

/**
 * Extracts a consistent, dynamic fare & commission breakdown for Owner, Driver, and Admin views.
 * - Owner-Paid model (`owner_upfront`): Owner pays 3%, Driver pays 3%.
 * - Driver-Paid 6% model (`driver_full`): Owner pays full amount directly to driver; Driver pays 6%.
 */
export function extractFareBreakdown(booking: {
  tripType?: string
  durationHours?: number
  days?: number
  ratePerDay?: number
  price?: number
  driverPay?: number
  commissionOption?: string
  fareSummary?: any
}): StandardizedFareBreakdown {
  const fs = booking.fareSummary as any
  const isLocal = booking.tripType === 'local'
  const durationH = booking.durationHours || 1
  const ratePerDay = booking.ratePerDay || (isLocal ? 1300 : 1500)

  const baseFare =
    fs?.driverBase != null
      ? Number(fs.driverBase)
      : fs?.baseFare != null
        ? Number(fs.baseFare)
        : isLocal
          ? Math.round((durationH * ratePerDay) / 12)
          : ratePerDay * (booking.days || 1)

  const isOvernightRoundTrip = Boolean(fs?.isOvernightRoundTrip)
  const hasNight =
    !isOvernightRoundTrip &&
    (Number(fs?.nightAllowance ?? 0) > 0 ||
      (Boolean(fs?.isNightPickup) && fs?.nightAllowance !== 0))
  const nightAllowance = hasNight
    ? Number(
        fs?.nightAllowance ??
          (booking.tripType === 'long' || booking.tripType === 'round_trip' ? 500 : 200)
      )
    : 0

  const isDriverFullModel = booking.commissionOption === 'driver_full'
  const ownerFeePercent = Number(fs?.ownerFeePercent ?? 3)
  const driverFeePercent = Number(fs?.driverFeePercent ?? (isDriverFullModel ? 6 : 3))

  const ownerCommission =
    fs?.ownerFee != null
      ? Number(fs.ownerFee)
      : Math.round((baseFare * ownerFeePercent) / 100)
  const driverCommission =
    fs?.driverFee != null
      ? Number(fs.driverFee)
      : Math.round((baseFare * driverFeePercent) / 100)

  const gstEnabled = Boolean(fs?.gstEnabled)
  const ownerGst = gstEnabled
    ? Number(fs?.ownerGst ?? Math.round(ownerCommission * 0.18))
    : 0
  const driverGst = gstEnabled
    ? Number(fs?.driverGst ?? Math.round(driverCommission * 0.18))
    : 0

  const ownerTotalPayable =
    fs?.ownerFee != null && fs?.totalPayable != null
      ? Number(fs.totalPayable)
      : baseFare + nightAllowance + ownerCommission + ownerGst

  const driverCollectAmount = Number(
    fs?.modeBCashFare ??
      (isDriverFullModel ? ownerTotalPayable : baseFare + nightAllowance)
  )

  const driverFinalEarnings =
    fs?.driverFee != null && fs?.driverPay != null
      ? Number(fs.driverPay)
      : isDriverFullModel
        ? driverCollectAmount - driverCommission - driverGst
        : baseFare - driverCommission - driverGst + nightAllowance

  const totalPlatformCommission = isDriverFullModel
    ? driverCommission
    : ownerCommission + driverCommission

  return {
    baseFare,
    nightAllowance,
    hasNight,
    ownerFeePercent,
    driverFeePercent,
    ownerCommission,
    driverCommission,
    gstEnabled,
    ownerGst,
    driverGst,
    ownerTotalPayable,
    driverFinalEarnings,
    driverCollectAmount,
    isDriverFullModel,
    totalPlatformCommission,
    formula: fs?.formula,
  }
}

