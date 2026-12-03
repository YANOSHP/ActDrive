/**
 * Driver Wallet & Platform Fee Service
 * Manages verified driver wallet balances (starting at ₹0, never fake defaults),
 * transaction history, per-trip outstanding platform fees, backend payment
 * verification, and ride acceptance blocking until pending fees are settled.
 */

import { supabase, isSupabaseConfigured } from '../config/supabase.ts'
import type {
  DriverWallet,
  WalletTransaction,
  PlatformFeePayment,
} from '../types/index.ts'

const STORAGE_PREFIX = 'actdrive_wallet_v2_'
const TRANSACTIONS_KEY = 'actdrive_wallet_txns_v2'
const PLATFORM_FEES_KEY = 'actdrive_platform_fees_v2'
const CUMULATIVE_REVENUE_KEY = 'actdrive_cumulative_platform_revenue'

// In-memory fallback caches (used only when Supabase is not configured, e.g. unit tests)
const memoryWallets: Record<string, DriverWallet> = {}
const memoryTransactions: WalletTransaction[] = []
const memoryPlatformFees: PlatformFeePayment[] = []

function mapWalletRow(driverId: string, data: any): DriverWallet {
  const balance = Number(data?.balance ?? 0)
  const outstandingFees = Number(data?.outstanding_fees ?? data?.dues ?? 0)
  const totalCredits = Number(data?.total_credits ?? 0)
  const totalDebits = Number(data?.total_debits ?? 0)
  return {
    driverId,
    balance,
    dues: outstandingFees,
    outstandingFees,
    totalCredits,
    totalDebits,
    minRequiredBalance: 0,
    canAcceptBookings: outstandingFees <= 0,
    updatedAt: data?.updated_at || new Date().toISOString(),
  }
}

function mapTransactionRow(row: any): WalletTransaction {
  return {
    id: String(row.id),
    driverId: String(row.driver_id),
    bookingId: row.booking_id || undefined,
    amount: Number(row.amount ?? 0),
    type: row.type,
    status: row.status || 'completed',
    reason: row.reason || '',
    paymentReference: row.payment_reference || undefined,
    createdAt: row.created_at || new Date().toISOString(),
  }
}

function mapPlatformFeeRow(row: any): PlatformFeePayment {
  return {
    id: String(row.id),
    driverId: String(row.driver_id),
    bookingId: String(row.booking_id),
    amount: Number(row.amount ?? 0),
    feePercent: Number(row.fee_percent ?? 3),
    status: row.status || 'pending',
    paymentGateway: row.payment_gateway || undefined,
    gatewayOrderId: row.gateway_order_id || undefined,
    gatewayPaymentId: row.gateway_payment_id || undefined,
    failureReason: row.failure_reason || undefined,
    paidAt: row.paid_at || undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || undefined,
  }
}

function emptyWallet(driverId: string): DriverWallet {
  return {
    driverId,
    balance: 0,
    dues: 0,
    outstandingFees: 0,
    totalCredits: 0,
    totalDebits: 0,
    minRequiredBalance: 0,
    canAcceptBookings: true,
    updatedAt: new Date().toISOString(),
  }
}

function syncMemoryWalletFromLocal(driverId: string): DriverWallet {
  const txns = memoryTransactions.filter((t) => t.driverId === driverId)
  const totalCredits = txns
    .filter((t) => t.type === 'credit' && (t.status || 'completed') === 'completed')
    .reduce((sum, t) => sum + t.amount, 0)
  const totalDebits = txns
    .filter((t) => t.type === 'debit' && (t.status || 'completed') === 'completed')
    .reduce((sum, t) => sum + t.amount, 0)
  const outstandingFees = memoryPlatformFees
    .filter((f) => f.driverId === driverId && (f.status === 'pending' || f.status === 'failed'))
    .reduce((sum, f) => sum + f.amount, 0)

  const balance = totalCredits - totalDebits
  const wallet: DriverWallet = {
    driverId,
    balance,
    dues: outstandingFees,
    outstandingFees,
    totalCredits,
    totalDebits,
    minRequiredBalance: 0,
    canAcceptBookings: outstandingFees <= 0,
    updatedAt: new Date().toISOString(),
  }
  memoryWallets[driverId] = wallet
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${driverId}`, JSON.stringify(wallet))
    } catch {
      // ignore
    }
  }
  return wallet
}

/**
 * Retrieves a driver's verified wallet balance & outstanding fees.
 * Never returns a fake ₹200 default balance; uninitialized drivers start at ₹0.
 */
export async function getDriverWallet(driverId: string): Promise<DriverWallet> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('driver_wallets')
      .select('*')
      .eq('driver_id', driverId)
      .maybeSingle()

    if (!error && data) {
      return mapWalletRow(driverId, data)
    }

    // Recompute from verified transactions & platform_fee_payments if no wallet row exists yet
    const { data: rpcData, error: rpcErr } = await supabase.rpc('recompute_driver_wallet', {
      p_driver_id: driverId,
    })

    if (!rpcErr && rpcData) {
      const outstandingFees = Number(rpcData.outstandingFees ?? 0)
      return {
        driverId,
        balance: Number(rpcData.balance ?? 0),
        dues: outstandingFees,
        outstandingFees,
        totalCredits: Number(rpcData.totalCredits ?? 0),
        totalDebits: Number(rpcData.totalDebits ?? 0),
        minRequiredBalance: 0,
        canAcceptBookings: outstandingFees <= 0,
        updatedAt: new Date().toISOString(),
      }
    }

    return emptyWallet(driverId)
  }

  return syncMemoryWalletFromLocal(driverId)
}

/**
 * Checks whether a driver is allowed to accept a new booking.
 * Strictly blocks ride acceptance if the driver has any unpaid platform fee.
 */
export async function checkDriverCanAccept(driverId: string): Promise<{
  ok: boolean
  balance: number
  outstandingFees: number
  minRequired: number
  reason?: string
}> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase.rpc('check_driver_platform_fee_clearance', {
      p_driver_id: driverId,
    })

    if (!error && data) {
      const outstandingFees = Number(data.outstandingFees ?? 0)
      const ok = Boolean(data.ok) && outstandingFees <= 0
      const wallet = await getDriverWallet(driverId)
      if (!ok) {
        return {
          ok: false,
          balance: wallet.balance,
          outstandingFees,
          minRequired: 0,
          reason: `You have an outstanding platform fee of ₹${outstandingFees} from a completed trip. Please pay the platform fee before accepting your next ride.`,
        }
      }
      return {
        ok: true,
        balance: wallet.balance,
        outstandingFees: 0,
        minRequired: 0,
      }
    }
  }

  const wallet = await getDriverWallet(driverId)
  if (wallet.outstandingFees > 0) {
    return {
      ok: false,
      balance: wallet.balance,
      outstandingFees: wallet.outstandingFees,
      minRequired: 0,
      reason: `You have an outstanding platform fee of ₹${wallet.outstandingFees} from a completed trip. Please pay the platform fee before accepting your next ride.`,
    }
  }
  return {
    ok: true,
    balance: wallet.balance,
    outstandingFees: 0,
    minRequired: 0,
  }
}

/**
 * Records the applicable platform fee as an outstanding due after trip completion.
 * Idempotent per booking_id on the backend.
 */
export async function recordTripPlatformFee(
  driverId: string,
  bookingId: string,
  feeAmount: number,
  feePercent = 3
): Promise<DriverWallet> {
  const amount = Math.max(0, Math.round(feeAmount))

  if (isSupabaseConfigured) {
    const { data, error } = await supabase.rpc('record_trip_platform_fee', {
      p_driver_id: driverId,
      p_booking_id: bookingId,
      p_fee_amount: amount,
      p_fee_percent: feePercent,
    })

    if (error) {
      throw error
    }

    if (data?.wallet) {
      const w = data.wallet
      const outstandingFees = Number(w.outstandingFees ?? 0)
      return {
        driverId,
        balance: Number(w.balance ?? 0),
        dues: outstandingFees,
        outstandingFees,
        totalCredits: Number(w.totalCredits ?? 0),
        totalDebits: Number(w.totalDebits ?? 0),
        minRequiredBalance: 0,
        canAcceptBookings: outstandingFees <= 0,
        updatedAt: new Date().toISOString(),
      }
    }
    return getDriverWallet(driverId)
  }

  // In-memory / local fallback for offline tests
  const existing = memoryPlatformFees.find((f) => f.bookingId === bookingId)
  if (!existing) {
    memoryPlatformFees.unshift({
      id: `pfee_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      driverId,
      bookingId,
      amount,
      feePercent,
      status: amount <= 0 ? 'paid' : 'pending',
      createdAt: new Date().toISOString(),
    })

    if (amount > 0) {
      memoryTransactions.unshift({
        id: `txn_due_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        driverId,
        bookingId,
        amount,
        type: 'fee_due',
        status: 'pending',
        reason: `Platform fee due for completed booking #${bookingId}`,
        createdAt: new Date().toISOString(),
      })
    }
  }

  return syncMemoryWalletFromLocal(driverId)
}

/**
 * Submits the payment reference (UPI UTR) for outstanding platform fees.
 * There is no payment-gateway account yet, so the server cannot confirm the money arrived:
 * it checks the reference format and that it hasn't been used before, marks the fees
 * 'submitted' (which lets the driver keep accepting rides), and asks an admin to verify it.
 */
export async function verifyAndSettlePlatformFee(params: {
  driverId: string
  paymentIds: string[]
  gateway: string
  gatewayPaymentId: string
  gatewayOrderId?: string
  idempotencyKey: string
}): Promise<{
  success: boolean
  settledCount?: number
  totalPaid?: number
  wallet?: DriverWallet
  error?: string
  /** True when the payment awaits admin verification. */
  submitted?: boolean
}> {
  const {
    driverId,
    paymentIds,
    gateway,
    gatewayPaymentId,
    gatewayOrderId = '',
    idempotencyKey,
  } = params

  if (isSupabaseConfigured) {
    const { data, error } = await supabase.rpc('verify_and_settle_platform_fee', {
      p_driver_id: driverId,
      p_payment_ids: paymentIds,
      p_gateway: gateway,
      p_gateway_payment_id: gatewayPaymentId,
      p_gateway_order_id: gatewayOrderId,
      p_idempotency_key: idempotencyKey,
    })

    if (error) {
      throw error
    }

    if (!data?.success) {
      return {
        success: false,
        error: data?.error || 'Payment verification failed.',
      }
    }

    const w = data.wallet
    const outstandingFees = Number(w?.outstandingFees ?? 0)
    const wallet: DriverWallet = w
      ? {
          driverId,
          balance: Number(w.balance ?? 0),
          dues: outstandingFees,
          outstandingFees,
          totalCredits: Number(w.totalCredits ?? 0),
          totalDebits: Number(w.totalDebits ?? 0),
          minRequiredBalance: 0,
          canAcceptBookings: outstandingFees <= 0,
          updatedAt: new Date().toISOString(),
        }
      : await getDriverWallet(driverId)

    return {
      success: true,
      settledCount: Number(data.settledCount ?? 0),
      totalPaid: Number(data.totalPaid ?? 0),
      wallet,
      submitted: Boolean(data.submitted),
    }
  }

  // Offline / unit-test fallback
  const targets = memoryPlatformFees.filter(
    (f) =>
      f.driverId === driverId &&
      paymentIds.includes(f.id) &&
      (f.status === 'pending' || f.status === 'failed')
  )
  if (targets.length === 0) {
    return { success: false, error: 'No pending platform fees found for settlement.' }
  }

  let totalPaid = 0
  for (const fee of targets) {
    fee.status = 'paid'
    fee.paymentGateway = gateway
    fee.gatewayPaymentId = gatewayPaymentId
    fee.gatewayOrderId = gatewayOrderId
    fee.paidAt = new Date().toISOString()
    totalPaid += fee.amount

    memoryTransactions.unshift({
      id: `txn_paid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      driverId,
      bookingId: fee.bookingId,
      amount: fee.amount,
      type: 'fee_paid',
      status: 'completed',
      reason: `Platform fee paid for booking #${fee.bookingId} via ${gateway}`,
      paymentReference: gatewayPaymentId,
      createdAt: new Date().toISOString(),
    })
  }

  await addPlatformRevenue(totalPaid)
  const wallet = syncMemoryWalletFromLocal(driverId)
  return { success: true, settledCount: targets.length, totalPaid, wallet }
}

/**
 * Admin confirms (or rejects) submitted platform-fee payments after checking the bank statement.
 * A rejected payment becomes due again and blocks new rides until it is paid.
 */
export async function reviewPlatformFeePayments(
  paymentIds: string[],
  approve: boolean,
  reason?: string
): Promise<{ success: boolean; count: number; error?: string }> {
  const { data, error } = await supabase.rpc('admin_review_platform_fee', {
    p_payment_ids: paymentIds,
    p_approve: approve,
    p_reason: reason || null,
  })
  if (error) return { success: false, count: 0, error: error.message }
  return { success: Boolean(data?.success), count: Number(data?.count ?? 0) }
}

/**
 * Records a failed platform fee payment attempt for Admin audit and Driver retry.
 */
export async function recordFailedPlatformFeePayment(params: {
  driverId: string
  paymentIds: string[]
  gateway: string
  reason: string
}): Promise<void> {
  const { driverId, paymentIds, gateway, reason } = params

  if (isSupabaseConfigured) {
    await supabase.rpc('record_failed_platform_fee_payment', {
      p_driver_id: driverId,
      p_payment_ids: paymentIds,
      p_gateway: gateway,
      p_reason: reason,
    })
    return
  }

  for (const fee of memoryPlatformFees) {
    if (fee.driverId === driverId && paymentIds.includes(fee.id) && fee.status !== 'paid') {
      fee.status = 'failed'
      fee.paymentGateway = gateway
      fee.failureReason = reason
      fee.updatedAt = new Date().toISOString()
    }
  }
  syncMemoryWalletFromLocal(driverId)
}

/**
 * Credits net trip payout into driver's verified wallet transactions.
 */
export async function settleDriverPayout(
  driverId: string,
  bookingId: string,
  netPayout: number
): Promise<DriverWallet> {
  const amount = Math.max(0, Math.round(netPayout))
  await recordWalletTransaction({
    id: `txn_payout_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    driverId,
    bookingId,
    amount,
    type: 'credit',
    status: 'completed',
    reason: `Net trip payout for booking #${bookingId}`,
    createdAt: new Date().toISOString(),
  })

  return getDriverWallet(driverId)
}

/**
 * Legacy helper preserved for compatibility: records a debit transaction (never creates fake ₹200).
 */
export async function deductDriverFee(
  driverId: string,
  bookingId: string,
  feeAmount: number
): Promise<DriverWallet> {
  return recordTripPlatformFee(driverId, bookingId, feeAmount)
}

/**
 * Records a verified wallet recharge transaction (credit).
 */
export async function rechargeDriverWallet(
  driverId: string,
  amount: number,
  paymentReference?: string
): Promise<DriverWallet> {
  const creditAmount = Math.max(0, Math.round(amount))
  await recordWalletTransaction({
    id: `txn_topup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    driverId,
    amount: creditAmount,
    type: 'credit',
    status: 'completed',
    reason: `Wallet top-up via ${paymentReference ? 'Gateway' : 'UPI / Card'}`,
    paymentReference,
    createdAt: new Date().toISOString(),
  })

  return getDriverWallet(driverId)
}

/**
 * Records a wallet credit / debit transaction in Supabase and recomputes wallet totals.
 */
export async function recordWalletTransaction(txn: WalletTransaction): Promise<void> {
  if (isSupabaseConfigured) {
    const { error } = await supabase.from('wallet_transactions').insert({
      id: txn.id,
      driver_id: txn.driverId,
      booking_id: txn.bookingId || null,
      amount: txn.amount,
      type: txn.type,
      status: txn.status || 'completed',
      reason: txn.reason,
      payment_reference: txn.paymentReference || null,
      created_at: txn.createdAt,
    })
    if (error) {
      throw error
    }
    await supabase.rpc('recompute_driver_wallet', { p_driver_id: txn.driverId })
    return
  }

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
}

/**
 * Gets verified transaction history for a driver from Supabase.
 */
export async function getWalletTransactions(driverId: string): Promise<WalletTransaction[]> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('wallet_transactions')
      .select('*')
      .eq('driver_id', driverId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (!error && data) {
      return data.map(mapTransactionRow)
    }
    return []
  }

  return memoryTransactions.filter((t) => t.driverId === driverId)
}

/**
 * Gets platform fee payment records for a specific driver.
 */
export async function getDriverPlatformFeePayments(
  driverId: string
): Promise<PlatformFeePayment[]> {
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('platform_fee_payments')
      .select('*')
      .eq('driver_id', driverId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (!error && data) {
      return data.map(mapPlatformFeeRow)
    }
    return []
  }

  return memoryPlatformFees.filter((f) => f.driverId === driverId)
}

/**
 * Admin: Gets all platform fee payments across all drivers, joined with driver names/phones.
 */
export async function getAllPlatformFeePayments(): Promise<
  (PlatformFeePayment & { driverName?: string; driverPhone?: string })[]
> {
  if (!isSupabaseConfigured) {
    return memoryPlatformFees
  }

  const { data, error } = await supabase
    .from('platform_fee_payments')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)

  if (error || !data) return []

  const mapped = data.map(mapPlatformFeeRow)
  const driverIds = Array.from(new Set(mapped.map((m) => m.driverId)))

  const userMap: Record<string, { name?: string; phone?: string }> = {}
  if (driverIds.length > 0) {
    const { data: users } = await supabase
      .from('users')
      .select('id, name, phone')
      .in('id', driverIds)
    if (users) {
      for (const u of users) {
        userMap[u.id] = { name: u.name, phone: u.phone }
      }
    }
  }

  return mapped.map((m) => ({
    ...m,
    driverName: userMap[m.driverId]?.name || 'Driver',
    driverPhone: userMap[m.driverId]?.phone || '',
  }))
}

/**
 * Clears in-memory/local test wallet state (for unit tests).
 */
export function _resetMockWalletStore(driverId?: string): void {
  if (!driverId) {
    for (const k of Object.keys(memoryWallets)) delete memoryWallets[k]
    memoryTransactions.length = 0
    memoryPlatformFees.length = 0
    return
  }
  delete memoryWallets[driverId]
  for (let i = memoryTransactions.length - 1; i >= 0; i--) {
    if (memoryTransactions[i].driverId === driverId) memoryTransactions.splice(i, 1)
  }
  for (let i = memoryPlatformFees.length - 1; i >= 0; i--) {
    if (memoryPlatformFees[i].driverId === driverId) memoryPlatformFees.splice(i, 1)
  }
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

export function getPlatformRevenueSummary() {
  let cumulative = 0
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      cumulative = Number(localStorage.getItem(CUMULATIVE_REVENUE_KEY) || 0)
    } catch {
      // ignore
    }
  }
  const remaining = Math.max(0, GST_REGISTRATION_THRESHOLD - cumulative)
  const percentReached = Math.min(
    100,
    Number(((cumulative / GST_REGISTRATION_THRESHOLD) * 100).toFixed(2))
  )

  return {
    cumulativeRevenue: cumulative,
    gstThreshold: GST_REGISTRATION_THRESHOLD,
    remainingUntilGst: remaining,
    percentReached,
    isGstApplicable: cumulative >= GST_REGISTRATION_THRESHOLD,
  }
}
