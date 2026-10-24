import { TripType } from '@/types'

// Pricing configuration
export const PRICING = {
  baseFee: 150,           // ₹ base fee per booking
  hourlyRate: 100,        // ₹ per hour for short trips
  dailyRate: 999,         // ₹ per day for multi-day round trips
  driverCutPercent: 75,   // 75% goes directly to the driver
  currency: '₹',
  currencyCode: 'INR',
}

export function calculatePrice(
  durationHours: number,
  tripType: TripType = 'one_way',
  durationDays: number = 1
): { totalPrice: number; driverPay: number; rateDescription: string } {
  let totalPrice = 0
  let rateDescription = ''

  if (tripType === 'round_trip') {
    const days = Math.max(1, durationDays)
    totalPrice = PRICING.dailyRate * days
    rateDescription = `${days} day${days > 1 ? 's' : ''} × ${PRICING.currency}${PRICING.dailyRate}/day`
  } else {
    // One way
    const hours = Math.max(1, durationHours)
    totalPrice = PRICING.baseFee + PRICING.hourlyRate * hours
    rateDescription = `Base ${PRICING.currency}${PRICING.baseFee} + ${hours}h × ${PRICING.currency}${PRICING.hourlyRate}`
  }

  const driverPay = Math.round(totalPrice * (PRICING.driverCutPercent / 100))
  return { totalPrice, driverPay, rateDescription }
}

export function calculateExtensionPrice(
  tripType: TripType,
  additionalDays: number,
  additionalHours: number = 0
): { extraFare: number; extraDriverPay: number } {
  let extraFare = 0
  if (tripType === 'round_trip') {
    extraFare = Math.max(0, additionalDays) * PRICING.dailyRate
  } else {
    extraFare = Math.max(0, additionalHours) * PRICING.hourlyRate
  }
  const extraDriverPay = Math.round(extraFare * (PRICING.driverCutPercent / 100))
  return { extraFare, extraDriverPay }
}
