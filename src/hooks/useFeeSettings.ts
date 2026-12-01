import { useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  fetchSupabaseConfig,
  subscribeToSupabaseConfig,
  updateSupabaseConfig,
} from '@/services/supabaseService'
import {
  FeeSettingsConfig,
  FeeItem,
  FareCalculationResult,
  FareBreakdownItem,
  TripType,
  BoardType,
} from '@/types'

export const DEFAULT_FEE_SETTINGS: FeeSettingsConfig = {
  gstRate: 18, // 18% standard GST on services
  gstEnabled: true,
  nightAllowancePerNight: 500,
  localNightAllowancePerNight: 200,
  longTripFoodStayPerDay: 500,
  fees: [
    {
      id: 'platform_fee',
      label: 'Platform / ActDrive Fee',
      description: 'Platform maintenance & instant driver dispatch',
      type: 'fixed',
      value: 39,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'safety_fee',
      label: 'Secure / Safety Fee',
      description: 'Police-verified driver assurance & SOS assistance',
      type: 'fixed',
      value: 19,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'convenience_fee',
      label: 'Convenience Fee',
      description: '24/7 dedicated support & digital billing',
      type: 'fixed',
      value: 9,
      enabled: true,
      appliesTo: 'all',
    },
    {
      id: 'insurance_fee',
      label: 'Trip Protection & Insurance Fee',
      description: 'Accidental medical & baggage coverage up to ₹5,00,000',
      type: 'fixed',
      value: 49,
      enabled: true,
      appliesTo: 'all',
      isOptional: true, // User can toggle on/off
    },
    {
      id: 'toll_parking',
      label: 'Toll, Parking & State-Permit Charges',
      description: 'State border permits, toll plazas & local parking',
      type: 'fixed',
      value: 0,
      enabled: true,
      appliesTo: 'all',
      asActual: true, // Marked "as actual"
    },
  ],
}

export function useFeeSettings() {
  const [feeSettings, setFeeSettings] = useState<FeeSettingsConfig>(DEFAULT_FEE_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseConfig<FeeSettingsConfig>('fees')
          .then((cfg) => {
            if (active && cfg) {
              setFeeSettings({
                gstRate: Number(cfg.gstRate ?? DEFAULT_FEE_SETTINGS.gstRate),
                gstEnabled:
                  cfg.gstEnabled !== undefined ? Boolean(cfg.gstEnabled) : DEFAULT_FEE_SETTINGS.gstEnabled,
                nightAllowancePerNight: Number(
                  cfg.nightAllowancePerNight ?? DEFAULT_FEE_SETTINGS.nightAllowancePerNight
                ),
                longTripFoodStayPerDay: Number(
                  cfg.longTripFoodStayPerDay ?? DEFAULT_FEE_SETTINGS.longTripFoodStayPerDay
                ),
                fees:
                  Array.isArray(cfg.fees) && cfg.fees.length > 0
                    ? cfg.fees
                    : DEFAULT_FEE_SETTINGS.fees,
              })
              setLoading(false)
            } else if (active) {
              setFeeSettings(DEFAULT_FEE_SETTINGS)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.warn('Supabase config/fees load error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseConfig('fees', load)
      return () => {
        active = false
        unsub()
      }
    }

    setFeeSettings(DEFAULT_FEE_SETTINGS)
    setLoading(false)
  }, [])

  const updateFeeSettings = async (
    newConfig: FeeSettingsConfig,
    adminUser: { uid: string; name?: string; email?: string }
  ) => {
    const adminName = adminUser.name || adminUser.email || 'Admin'

    if (isSupabaseConfigured) {
      await updateSupabaseConfig('fees', newConfig, adminUser.uid, adminName)
    }
    setFeeSettings(newConfig)
  }

  return { feeSettings, loading, error, updateFeeSettings }
}

/**
 * Calculates live fare breakdown including base fare, driver allowances,
 * individual platform/safety/convenience fees, insurance (optional), and GST.
 */
export function calculateDynamicFare(
  baseFare: number,
  feeSettings: FeeSettingsConfig,
  context: {
    tripType: TripType
    boardType: BoardType
    days?: number
    isNightTrip?: boolean
    optInInsurance?: boolean
  }
): FareCalculationResult {
  const { tripType, days = 1, isNightTrip = false, optInInsurance = false } = context

  const normalizedTrip: 'local' | 'long' =
    tripType === 'long' || tripType === 'round_trip' ? 'long' : 'local'

  const effectiveDays = normalizedTrip === 'long' ? Math.max(1, days) : 1

  let driverPay = baseFare
  let driverAllowance = 0

  if (isNightTrip) {
    const nightAllowance =
      normalizedTrip === 'long'
        ? (feeSettings.nightAllowancePerNight > 0 ? feeSettings.nightAllowancePerNight : 500)
        : (feeSettings.localNightAllowancePerNight ?? 200)
    driverAllowance += nightAllowance
  }

  let platformFee = 0
  let safetyFee = 0
  let convenienceFee = 0
  let insuranceFee = 0

  const items: FareBreakdownItem[] = []

  items.push({
    key: 'base_fare',
    label: `Driver Fee (${effectiveDays} ${effectiveDays > 1 ? 'Days' : 'Day'})`,
    amount: baseFare,
  })

  if (driverAllowance > 0) {
    items.push({
      key: 'night_allowance',
      label: 'Night Driver Allowance',
      amount: driverAllowance,
    })
  }

  const activeFees = (feeSettings.fees || []).filter(
    (fee) => fee.enabled && (fee.appliesTo === 'all' || fee.appliesTo === normalizedTrip)
  )

  for (const fee of activeFees) {
    if (fee.id === 'insurance_fee') {
      if (optInInsurance) {
        insuranceFee = fee.value
        items.push({
          key: fee.id,
          label: fee.label,
          amount: fee.value,
          optional: true,
          selected: true,
        })
      }
      continue
    }

    if (fee.asActual) {
      items.push({
        key: fee.id,
        label: fee.label,
        amount: 0,
        asActual: true,
      })
      continue
    }

    let calculatedAmount = 0
    if (fee.type === 'fixed') {
      calculatedAmount = fee.value
    } else if (fee.type === 'percentage') {
      calculatedAmount = Math.round((baseFare * fee.value) / 100)
    }

    if (fee.id === 'platform_fee' || fee.id === 'app_fee') platformFee += calculatedAmount
    else if (fee.id === 'safety_fee' || fee.id === 'secure_fee') safetyFee += calculatedAmount
    else if (fee.id === 'convenience_fee' || fee.id === 'conv_fee') convenienceFee += calculatedAmount

    items.push({
      key: fee.id,
      label: fee.label,
      amount: calculatedAmount,
      percentage: fee.type === 'percentage' ? fee.value : undefined,
    })
  }

  const subtotalBeforeGst =
    baseFare + driverAllowance + platformFee + safetyFee + convenienceFee + insuranceFee

  let gstAmount = 0
  const gstPercentage = feeSettings.gstEnabled ? feeSettings.gstRate : 0
  if (feeSettings.gstEnabled && feeSettings.gstRate > 0) {
    const serviceFeeBase = platformFee + safetyFee + convenienceFee
    gstAmount = Math.round((serviceFeeBase * feeSettings.gstRate) / 100)
    if (gstAmount > 0) {
      items.push({
        key: 'gst',
        label: `GST (${feeSettings.gstRate}%)`,
        amount: gstAmount,
        percentage: feeSettings.gstRate,
      })
    }
  }

  const totalPayable = subtotalBeforeGst + gstAmount

  return {
    baseFare,
    driverPay,
    driverAllowance,
    platformFee,
    safetyFee,
    convenienceFee,
    insuranceFee,
    gstPercentage,
    gstAmount,
    tollParkingNote: 'Toll & Parking charges as actual (to be paid by owner on trip)',
    discountAmount: 0,
    totalPayable,
    items,
  }
}
