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
  localOwnDay: 1300,
  localTDay: 1000,
  longOwnDay: 1500,
  longTDay: 1200,
  nightCharge: 500,
  nightStart: '21:00',
  nightEnd: '06:00',
  timezone: 'Asia/Kolkata',
  appFee: 39,
  secureFee: 19,
  convenienceFee: 9,
}

export const FIXED_PLATFORM_FEES = {
  applicationFee: 39,
  secureFee: 19,
  convenienceFee: 9,
  total: 67,
}

/**
 * Parses an ISO string or Date into a Date object anchored to Asia/Kolkata.
 * If the string has no timezone offset (e.g. "2026-10-29T21:00"), it appends +05:30
 * to ensure consistent UTC positioning across all client/server runtime timezones.
 */
export function parseToKolkataDate(input: string | Date): Date {
  if (input instanceof Date) return input
  const str = String(input).trim()
  if (!str) return new Date()

  // If already contains Z or +/- offset
  if (/[zZ]|[+-]\d{2}(:?\d{2})?$/.test(str)) {
    return new Date(str)
  }

  // If format is YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
  const normalized = str.includes(' ') ? str.replace(' ', 'T') : str
  if (normalized.length === 16) {
    return new Date(`${normalized}:00+05:30`)
  }
  if (normalized.length === 10) {
    return new Date(`${normalized}T00:00:00+05:30`)
  }
  return new Date(`${normalized}+05:30`)
}

/**
 * Extracts year, month, day, hour, and minute in Asia/Kolkata timezone.
 */
export function getKolkataTimeParts(date: Date, timeZone: string = 'Asia/Kolkata') {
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

  const parts = formatter.formatToParts(date)
  const map: Record<string, string> = {}
  for (const p of parts) {
    map[p.type] = p.value
  }

  const year = parseInt(map.year, 10)
  const month = parseInt(map.month, 10)
  const day = parseInt(map.day, 10)
  let hour = parseInt(map.hour, 10)
  if (hour === 24) hour = 0
  const minute = parseInt(map.minute, 10)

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
  const nightAllowance = isNight ? cfg.nightCharge : 0

  const isLongTrip = input.tripType === 'long' || input.tripType === 'round_trip'
  const isLocalOneWay =
    (input.subTripMode === 'one_way' || input.tripType === 'one_way') && input.tripType !== 'long'

  let driverBase = 0
  let billedDays = 1
  let formula = ''

  if (isLocalOneWay) {
    // 1. Local One-Way: (hours * dayRate) / 12, rounded once at the end
    const hours = Math.max(1, Math.min(12, Number(input.durationHours || 1)))
    const dayRate = isTBoard ? cfg.localTDay : cfg.localOwnDay
    driverBase = Math.round((hours * dayRate) / 12)
    formula = `Local 1-way: round(${hours}h × ₹${dayRate} / 12) = ₹${driverBase}`
  } else if (!isLongTrip) {
    // 2. Local Round / Day Duty (12h standard duty)
    billedDays = Math.max(1, Math.round(Number(input.durationDays || 1)))
    const dayRate = isTBoard ? cfg.localTDay : cfg.localOwnDay
    driverBase = dayRate * billedDays
    formula = `Local duty: ${billedDays} day${billedDays > 1 ? 's' : ''} × ₹${dayRate}/day = ₹${driverBase}`
  } else {
    // 3. Outstation / Long Trip
    const rawEnd =
      input.subTripMode === 'one_way' && input.estimatedEndDatetime
        ? input.estimatedEndDatetime
        : input.endDatetime || input.startDatetime

    const endDate = parseToKolkataDate(rawEnd)

    if (!isNight) {
      // Daytime pickup: ceil((end - start) / 24h), minimum 1
      const diffMs = Math.max(0, endDate.getTime() - startDate.getTime())
      const diffHours = diffMs / (1000 * 60 * 60)
      billedDays = Math.max(1, Math.ceil(diffHours / 24))
    } else {
      // Night pickup: night drive covered by allowance until 06:00
      const effectiveStart = getEffectiveStartForNightPickup(startDate, cfg.timezone)
      const diffMs = Math.max(0, endDate.getTime() - effectiveStart.getTime())
      const diffHours = diffMs / (1000 * 60 * 60)
      billedDays = Math.max(1, Math.ceil(diffHours / 24))
    }

    const dayRate = isTBoard ? cfg.longTDay : cfg.longOwnDay
    driverBase = dayRate * billedDays
    formula = `Outstation: ${billedDays} day${billedDays > 1 ? 's' : ''} × ₹${dayRate}/day = ₹${driverBase}`
  }

  // Driver Earnings = Driver Base + Night Allowance (never multiplied)
  const driverFare = driverBase + nightAllowance
  const driverPay = driverFare

  // Platform Fixed Fees (39 + 19 + 9 = 67)
  const applicationFee = cfg.appFee
  const secureFee = cfg.secureFee
  const convenienceFee = cfg.convenienceFee
  const fixedFees = applicationFee + secureFee + convenienceFee

  // Owner Total Payable
  const totalPayable = driverFare + fixedFees
  const price = totalPayable

  const fareSummary: FareSummary = {
    driverBase,
    nightAllowance,
    isNightPickup: isNight,
    billedDays,
    driverFare,
    driverPay,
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
    isNightPickup: isNight,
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

