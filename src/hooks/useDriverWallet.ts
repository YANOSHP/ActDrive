import { useCallback, useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import { createResilientRealtimeSubscription } from '@/lib/realtime'
import {
  getDriverWallet,
  getWalletTransactions,
  getDriverPlatformFeePayments,
  getAllPlatformFeePayments,
} from '@/services/walletService'
import type { DriverWallet, WalletTransaction, PlatformFeePayment } from '@/types'

/**
 * Real-time hook for a driver's wallet, transaction history, and platform fee dues.
 */
export function useDriverWallet(driverId?: string | null) {
  const [wallet, setWallet] = useState<DriverWallet | null>(null)
  const [transactions, setTransactions] = useState<WalletTransaction[]>([])
  const [platformFees, setPlatformFees] = useState<PlatformFeePayment[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!driverId) {
      setWallet(null)
      setTransactions([])
      setPlatformFees([])
      setLoading(false)
      return
    }

    try {
      const [w, txns, fees] = await Promise.all([
        getDriverWallet(driverId),
        getWalletTransactions(driverId),
        getDriverPlatformFeePayments(driverId),
      ])
      setWallet(w)
      setTransactions(txns)
      setPlatformFees(fees)
    } catch (err) {
      console.warn('Error loading driver wallet:', err)
    } finally {
      setLoading(false)
    }
  }, [driverId])

  useEffect(() => {
    if (!driverId) {
      setWallet(null)
      setTransactions([])
      setPlatformFees([])
      setLoading(false)
      return
    }

    let active = true
    const load = () => {
      if (active) void refresh()
    }

    load()

    if (!isSupabaseConfigured) return

    const unsub = createResilientRealtimeSubscription({
      channelPrefix: `driver-wallet-${driverId}`,
      tables: [
        { table: 'driver_wallets', event: '*', filter: `driver_id=eq.${driverId}` },
        { table: 'wallet_transactions', event: '*', filter: `driver_id=eq.${driverId}` },
        { table: 'platform_fee_payments', event: '*', filter: `driver_id=eq.${driverId}` },
      ],
      onEvent: load,
      onReconnect: load,
    })

    return () => {
      active = false
      unsub()
    }
  }, [driverId, refresh])

  const pendingFees = platformFees.filter(
    (f) => f.status === 'pending' || f.status === 'failed'
  )
  // Paid by the driver, waiting for an admin to match the reference to the bank statement.
  const submittedFees = platformFees.filter((f) => f.status === 'submitted')

  return {
    wallet,
    transactions,
    platformFees,
    pendingFees,
    submittedFees,
    loading,
    refresh,
  }
}

/**
 * Real-time Admin hook to track all platform fee collections, pending dues, and failed payments.
 */
export function useAdminPlatformFeePayments() {
  const [payments, setPayments] = useState<
    (PlatformFeePayment & { driverName?: string; driverPhone?: string })[]
  >([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const list = await getAllPlatformFeePayments()
      setPayments(list)
    } catch (err) {
      console.warn('Error loading admin platform fee payments:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    const load = () => {
      if (active) void refresh()
    }

    load()

    if (!isSupabaseConfigured) return

    const unsub = createResilientRealtimeSubscription({
      channelPrefix: 'admin-platform-fees',
      tables: [{ table: 'platform_fee_payments', event: '*' }],
      onEvent: load,
      onReconnect: load,
    })

    return () => {
      active = false
      unsub()
    }
  }, [refresh])

  return { payments, loading, refresh }
}
