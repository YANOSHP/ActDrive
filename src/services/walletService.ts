/**
 * Driver Wallet Service
 * Manages driver wallet balance, dues, deductions, payouts,
 * balance validations (< Rs 100 blocks acceptance), and cumulative platform fee tracking.
 */

import { supabase, isSupabaseConfigured } from '../config/supabase.ts'
import { DEFAULT_FARE_CONFIG } from '../lib/fareEngine.ts'
import type { DriverWallet, WalletTransaction } from '../types/index.ts'

const STORAGE_PREFIX = 'actdrive_wallet_'
const TRANSACTIONS_KEY = 'actdrive_wallet_txns'
const CUMULATIVE_REVENUE_KEY = 'actdrive_cumulative_platform_revenue'

// In-memory fallback caches
const memoryWallets: Record<string, DriverWallet> = {}
const memoryTransactions: WalletTransaction[] = []

/**
 * Retrieves or initializes a driver's wallet.
 * Default starting balance for testing/demo is Rs 200 (sufficient to accept rides).
 */
export async function getDriverWallet(driverId: string): Promise<DriverWallet> {
  const minRequired = DEFAULT_FARE_CONFIG.walletMinBalance ?? 100

  // 1. Try Supabase
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('driver_wallets')
        .select('*')
        .eq('driver_id', driverId)
        .maybeSingle()

      if (!error && data) {
        const balance = Number(data.balance ?? 0)
        const dues = balance < 0 ? Math.abs(balance) : 0
        return {
          driverId,
          balance,
          dues,
          minRequiredBalance: minRequired,
          canAcceptBookings: balance >= minRequired,
          updatedAt: data.updated_at,
        }
      }
    } catch {
      // Fall through to local storage / memory
    }
  }

  // 2. Try LocalStorage
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const stored = localStorage.getItem(`${STORAGE_PREFIX}${driverId}`)
      if (stored) {
        const parsed = JSON.parse(stored)
        const balance = Number(parsed.balance ?? 200)
        const dues = balance < 0 ? Math.abs(balance) : 0
        return {
          driverId,
          balance,
          dues,
          minRequiredBalance: minRequired,
          canAcceptBookings: balance >= minRequired,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        }
      }
    } catch {
      // ignore
    }
  }

  // 3. Fallback memory / initial state (Default starting balance is Rs 200)
  if (!memoryWallets[driverId]) {
    memoryWallets[driverId] = {
      driverId,
      balance: 200,
      dues: 0,
      minRequiredBalance: minRequired,
      canAcceptBookings: true,
      updatedAt: new Date().toISOString(),
    }
  }

  return memoryWallets[driverId]
}

/**
 * Persists wallet updates across Supabase, LocalStorage, and memory.
 */
async function saveWallet(wallet: DriverWallet): Promise<void> {
  memoryWallets[wallet.driverId] = wallet

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${wallet.driverId}`, JSON.stringify(wallet))
    } catch {
      // ignore
    }
  }

  if (isSupabaseConfigured) {
    try {
      await supabase.from('driver_wallets').upsert({
        driver_id: wallet.driverId,
        balance: wallet.balance,
        dues: wallet.dues,
        updated_at: new Date().toISOString(),
      })
    } catch {
      // ignore
    }
  }
}

/**
 * Checks whether a driver has enough wallet balance to accept a booking.
 * Minimum required balance is Rs 100.
 */
export async function checkDriverCanAccept(driverId: string): Promise<{
  ok: boolean
  balance: number
  minRequired: number
  reason?: string
}> {
  const wallet = await getDriverWallet(driverId)
  if (wallet.balance < wallet.minRequiredBalance) {
    return {
      ok: false,
      balance: wallet.balance,
      minRequired: wallet.minRequiredBalance,
      reason: `Insufficient wallet balance (₹${wallet.balance}). A minimum balance of ₹${wallet.minRequiredBalance} is required to accept new rides. Please recharge your wallet.`,
    }
  }
  return {
    ok: true,
    balance: wallet.balance,
    minRequired: wallet.minRequiredBalance,
  }
}

/**
 * (Fee Only + Cash): Deducts the 3% driver platform fee from the driver's wallet.
 */
export async function deductDriverFee(
  driverId: string,
  bookingId: string,
  feeAmount: number
): Promise<DriverWallet> {
  const wallet = await getDriverWallet(driverId)
  const newBalance = wallet.balance - Math.round(feeAmount)
  const dues = newBalance < 0 ? Math.abs(newBalance) : 0

  const updated: DriverWallet = {
    ...wallet,
    balance: newBalance,
    dues,
    canAcceptBookings: newBalance >= wallet.minRequiredBalance,
    updatedAt: new Date().toISOString(),
  }

  await saveWallet(updated)
  await recordWalletTransaction({
    id: `txn_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    driverId,
    bookingId,
    amount: Math.round(feeAmount),
    type: 'debit',
    reason: `Service fee for booking #${bookingId}`,
    createdAt: new Date().toISOString(),
  })

  // Track cumulative platform revenue
  await addPlatformRevenue(Math.round(feeAmount))

  return updated
}

/**
 * (Full Payment Escrow): Settle driver net payout into driver wallet / account.
 */
export async function settleDriverPayout(
  driverId: string,
  bookingId: string,
  netPayout: number
): Promise<DriverWallet> {
  const wallet = await getDriverWallet(driverId)
  const newBalance = wallet.balance + Math.round(netPayout)
  const dues = newBalance < 0 ? Math.abs(newBalance) : 0

  const updated: DriverWallet = {
    ...wallet,
    balance: newBalance,
    dues,
    canAcceptBookings: newBalance >= wallet.minRequiredBalance,
    updatedAt: new Date().toISOString(),
  }

  await saveWallet(updated)
  await recordWalletTransaction({
    id: `txn_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    driverId,
    bookingId,
    amount: Math.round(netPayout),
    type: 'credit',
    reason: `Net trip payout for booking #${bookingId}`,
    createdAt: new Date().toISOString(),
  })

  return updated
}

/**
 * Recharges the driver's wallet with funds (e.g. via UPI / demo recharge).
 */
export async function rechargeDriverWallet(
  driverId: string,
  amount: number
): Promise<DriverWallet> {
  const wallet = await getDriverWallet(driverId)
  const newBalance = wallet.balance + Math.round(amount)
  const dues = newBalance < 0 ? Math.abs(newBalance) : 0

  const updated: DriverWallet = {
    ...wallet,
    balance: newBalance,
    dues,
    canAcceptBookings: newBalance >= wallet.minRequiredBalance,
    updatedAt: new Date().toISOString(),
  }

  await saveWallet(updated)
  await recordWalletTransaction({
    id: `txn_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    driverId,
    amount: Math.round(amount),
    type: 'credit',
    reason: `Wallet recharge via UPI / Card`,
    createdAt: new Date().toISOString(),
  })

  return updated
}

/**
 * Records a wallet credit / debit transaction.
 */
export async function recordWalletTransaction(txn: WalletTransaction): Promise<void> {
  memoryTransactions.unshift(txn)

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existing = localStorage.getItem(TRANSACTIONS_KEY)
      const list: WalletTransaction[] = existing ? JSON.parse(existing) : []
      list.unshift(txn)
      localStorage.setItem(TRANSACTIONS_KEY, JSON.stringify(list.slice(0, 100)))
    } catch {
      // ignore
    }
  }

  if (isSupabaseConfigured) {
    try {
      await supabase.from('wallet_transactions').insert({
        id: txn.id,
        driver_id: txn.driverId,
        booking_id: txn.bookingId || null,
        amount: txn.amount,
        type: txn.type,
        reason: txn.reason,
        created_at: txn.createdAt,
      })
    } catch {
      // ignore
    }
  }
}

/**
 * Gets transaction history for a driver.
 */
export async function getWalletTransactions(driverId: string): Promise<WalletTransaction[]> {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existing = localStorage.getItem(TRANSACTIONS_KEY)
      if (existing) {
        const list: WalletTransaction[] = JSON.parse(existing)
        return list.filter((t) => t.driverId === driverId)
      }
    } catch {
      // ignore
    }
  }
  return memoryTransactions.filter((t) => t.driverId === driverId)
}

/**
 * Cumulative Platform Fee Income Tracker
 * GST Registration threshold in India is Rs 20,00,000 (20 Lakhs).
 */
export const GST_REGISTRATION_THRESHOLD = 2000000

export async function addPlatformRevenue(amount: number): Promise<number> {
  let current = 0
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      current = Number(localStorage.getItem(CUMULATIVE_REVENUE_KEY) || 0)
      current += Math.round(amount)
      localStorage.setItem(CUMULATIVE_REVENUE_KEY, String(current))
    } catch {
      // ignore
    }
  }
  return current
}

export async function getCumulativePlatformRevenue(): Promise<{
  totalRevenue: number
  gstThreshold: number
  percentage: number
  remainingUntilGST: number
}> {
  let totalRevenue = 0
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      totalRevenue = Number(localStorage.getItem(CUMULATIVE_REVENUE_KEY) || 0)
    } catch {
      // ignore
    }
  }

  const percentage = Math.min(100, Number(((totalRevenue / GST_REGISTRATION_THRESHOLD) * 100).toFixed(2)))
  const remainingUntilGST = Math.max(0, GST_REGISTRATION_THRESHOLD - totalRevenue)

  return {
    totalRevenue,
    gstThreshold: GST_REGISTRATION_THRESHOLD,
    percentage,
    remainingUntilGST,
  }
}
