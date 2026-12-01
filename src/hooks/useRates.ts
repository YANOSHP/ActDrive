import { useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  fetchSupabaseConfig,
  subscribeToSupabaseConfig,
  updateSupabaseConfig,
} from '@/services/supabaseService'
import { RateConfig, BoardType, TripType } from '@/types'
import { T } from '@/constants/text'

export const DEFAULT_RATES: RateConfig = {
  local: { own: 1300, t: 1000 },
  long: { own: 1500, t: 1200 },
  currency: 'INR',
  dayHours: 12,
  overtimeRatePerHour: null, // null until admin sets it -> "as per agreement"
  overtimeAfterHours: 12,
  localOwnerFeePercent: 3,
  localDriverFeePercent: 3,
  longOwnerFeePercent: 3,
  longDriverFeePercent: 3,
}

export function useRates() {
  const [rates, setRates] = useState<RateConfig>(DEFAULT_RATES)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseConfig<RateConfig>('rates')
          .then((cfg) => {
            if (active && cfg) {
              setRates({
                local: {
                  own: Number(cfg.local?.own ?? DEFAULT_RATES.local.own),
                  t: Number(cfg.local?.t ?? DEFAULT_RATES.local.t),
                },
                long: {
                  own: Number(cfg.long?.own ?? DEFAULT_RATES.long.own),
                  t: Number(cfg.long?.t ?? DEFAULT_RATES.long.t),
                },
                currency: cfg.currency || DEFAULT_RATES.currency,
                dayHours: Number(cfg.dayHours ?? DEFAULT_RATES.dayHours),
                overtimeRatePerHour:
                  cfg.overtimeRatePerHour !== undefined && cfg.overtimeRatePerHour !== null
                    ? Number(cfg.overtimeRatePerHour)
                    : null,
                overtimeAfterHours: Number(cfg.overtimeAfterHours ?? DEFAULT_RATES.overtimeAfterHours),
                localOwnerFeePercent: Number(cfg.localOwnerFeePercent ?? DEFAULT_RATES.localOwnerFeePercent ?? 3),
                localDriverFeePercent: Number(cfg.localDriverFeePercent ?? DEFAULT_RATES.localDriverFeePercent ?? 3),
                longOwnerFeePercent: Number(cfg.longOwnerFeePercent ?? DEFAULT_RATES.longOwnerFeePercent ?? 3),
                longDriverFeePercent: Number(cfg.longDriverFeePercent ?? DEFAULT_RATES.longDriverFeePercent ?? 3),
              })
              setLoading(false)
            } else if (active) {
              setRates(DEFAULT_RATES)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.warn('Supabase config/rates load error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseConfig('rates', load)
      return () => {
        active = false
        unsub()
      }
    }

    // Default rates
    setRates(DEFAULT_RATES)
    setLoading(false)
  }, [])

  return { rates, loading, error }
}

/**
 * Calculates rate per day and total pay based on the rate card.
 * Normalizes 'one_way' -> 'local' and 'round_trip' -> 'long' for backwards compatibility.
 */
export function calculateBookingFare(
  rates: RateConfig,
  tripType: TripType,
  boardType: BoardType,
  days: number = 1
): {
  ratePerDay: number
  totalPay: number
  days: number
  dayHours: number
  overtimeRule: string
  normalizedTripType: 'local' | 'long'
} {
  const normalizedTripType: 'local' | 'long' =
    tripType === 'long' || tripType === 'round_trip' ? 'long' : 'local'

  const effectiveDays = normalizedTripType === 'long' ? Math.max(1, days) : 1
  const tier = rates[normalizedTripType] || DEFAULT_RATES[normalizedTripType]
  const ratePerDay = boardType === 't_board' ? tier.t : tier.own
  const totalPay = ratePerDay * effectiveDays

  // Overtime rule: "as per agreement" until the admin sets it
  const overtimeRule =
    rates.overtimeRatePerHour && rates.overtimeRatePerHour > 0
      ? `₹${rates.overtimeRatePerHour}/hr after ${rates.overtimeAfterHours || rates.dayHours || 12}h`
      : T.overtimeAsPerAgreement

  return {
    ratePerDay,
    totalPay,
    days: effectiveDays,
    dayHours: rates.dayHours || 12,
    overtimeRule,
    normalizedTripType,
  }
}

/**
 * Admin action to update rate configuration and write an entry into audit logs in Supabase.
 */
export async function updateRatesConfig(
  newRates: Partial<RateConfig>,
  adminUid: string,
  adminName: string
) {
  const payload: RateConfig = {
    local: {
      own: Number(newRates.local?.own ?? DEFAULT_RATES.local.own),
      t: Number(newRates.local?.t ?? DEFAULT_RATES.local.t),
    },
    long: {
      own: Number(newRates.long?.own ?? DEFAULT_RATES.long.own),
      t: Number(newRates.long?.t ?? DEFAULT_RATES.long.t),
    },
    currency: newRates.currency || 'INR',
    dayHours: Number(newRates.dayHours ?? 12),
    overtimeRatePerHour:
      newRates.overtimeRatePerHour !== undefined &&
        newRates.overtimeRatePerHour !== null &&
        newRates.overtimeRatePerHour > 0
        ? Number(newRates.overtimeRatePerHour)
        : null,
    overtimeAfterHours: Number(newRates.overtimeAfterHours ?? 12),
    localOwnerFeePercent: Number(newRates.localOwnerFeePercent ?? DEFAULT_RATES.localOwnerFeePercent ?? 3),
    localDriverFeePercent: Number(newRates.localDriverFeePercent ?? DEFAULT_RATES.localDriverFeePercent ?? 3),
    longOwnerFeePercent: Number(newRates.longOwnerFeePercent ?? DEFAULT_RATES.longOwnerFeePercent ?? 3),
    longDriverFeePercent: Number(newRates.longDriverFeePercent ?? DEFAULT_RATES.longDriverFeePercent ?? 3),
  }

  if (isSupabaseConfigured) {
    await updateSupabaseConfig('rates', payload, adminUid, adminName)
  }
}
