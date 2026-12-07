import { useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  fetchSupabaseConfig,
  subscribeToSupabaseConfig,
  updateSupabaseConfig,
} from '@/services/supabaseService'
import { FeeSettingsConfig } from '@/types'

export const DEFAULT_FEE_SETTINGS: FeeSettingsConfig = {
  gstRate: 18, // 18% standard GST on services
  gstEnabled: false, // off unless the admin turns it on (new bookings never add GST)
  nightAllowancePerNight: 500,
  localNightAllowancePerNight: 200,
  longTripFoodStayPerDay: 500,
  // ActDrive charges only its percentage commission (see src/lib/commission.ts): no fixed fees.
  fees: [],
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
                // Fixed fees (₹39 platform, ₹19 safety, ₹49 insurance, ...) are no longer charged.
                fees: [],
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

    const config = { ...newConfig, fees: [] }
    if (isSupabaseConfigured) {
      await updateSupabaseConfig('fees', config, adminUser.uid, adminName)
    }
    setFeeSettings(config)
  }

  return { feeSettings, loading, error, updateFeeSettings }
}
