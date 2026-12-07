import type { TripType, BoardType } from '../types/index.ts'
import {
  computeFare,
  DEFAULT_FARE_CONFIG,
  FIXED_PLATFORM_FEES,
} from '../lib/fareEngine.ts'

export { DEFAULT_FARE_CONFIG, FIXED_PLATFORM_FEES }

export const PRICING = {
  currency: '₹',
  currencyCode: 'INR',
  ratePerHour: 125,
  ownerFeePercent: 3,
  driverFeePercent: 3,
  minFee: 0, // no minimum fee: only the percentage commission is charged
  minWalletBalance: 100,
  fixedFees: 45,
  platformFee: 45,
  safetyFee: 0,
  convenienceFee: 0,
}

/**
 * Legacy compatibility wrapper over computeFare.
 */
export function calculatePrice(
  durationHours: number,
  tripType: TripType = 'one_way',
  durationDays: number = 1,
  boardType: BoardType = 'own'
): { totalPrice: number; driverPay: number; rateDescription: string } {
  const result = computeFare({
    tripType,
    subTripMode: tripType === 'round_trip' ? 'round_trip' : 'one_way',
    boardType,
    startDatetime: new Date(),
    durationHours,
    durationDays,
  })

  return {
    totalPrice: result.totalPayable,
    driverPay: result.driverPay,
    rateDescription: result.formula,
  }
}

export function calculateExtensionPrice(
  tripType: TripType,
  additionalDays: number,
  additionalHours: number = 0,
  boardType: BoardType = 'own'
): { extraFare: number; extraDriverPay: number } {
  const isT = boardType === 't_board'
  let extraDriverPay = 0

  if (tripType === 'round_trip' || tripType === 'long') {
    const dayRate = isT ? DEFAULT_FARE_CONFIG.longTDay : DEFAULT_FARE_CONFIG.longOwnDay
    extraDriverPay = Math.max(0, additionalDays) * dayRate
  } else {
    const dayRate = isT ? DEFAULT_FARE_CONFIG.localTDay : DEFAULT_FARE_CONFIG.localOwnDay
    extraDriverPay = Math.round((Math.max(0, additionalHours) * dayRate) / 12)
  }

  // Extensions do not re-levy fixed platform fees
  const extraFare = extraDriverPay
  return { extraFare, extraDriverPay }
}

export function recalculateBoostedBookingFare(
  newBaseFare: number,
  existingFareSummary?: any
) {
  const baseFare = Math.round(newBaseFare)
  const ownerFeePercent = Number(existingFareSummary?.ownerFeePercent ?? PRICING.ownerFeePercent ?? 3)
  const driverFeePercent = Number(existingFareSummary?.driverFeePercent ?? PRICING.driverFeePercent ?? 3)
  const ownerFee = Math.round((baseFare * ownerFeePercent) / 100)
  const driverFee = Math.round((baseFare * driverFeePercent) / 100)
  const totalPayable = baseFare + ownerFee
  const driverPay = baseFare - driverFee

  return {
    price: totalPayable,
    driverPay,
    fareSummary: {
      ...(existingFareSummary || {}),
      baseFare,
      driverBase: baseFare,
      driverFare: driverPay,
      driverPay,
      ownerFeePercent,
      driverFeePercent,
      ownerFee,
      driverFee,
      applicationFee: ownerFee,
      secureFee: 0,
      convenienceFee: 0,
      platformRevenue: ownerFee + driverFee,
      totalPayable,
      price: totalPayable,
      isBoosted: true,
      boostedAt: new Date().toISOString(),
    },
  }
}
