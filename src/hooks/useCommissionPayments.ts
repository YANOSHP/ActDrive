import { useCallback, useEffect, useState } from 'react'
import { createResilientRealtimeSubscription } from '@/lib/realtime'
import {
  DEFAULT_PAYMENT_SETTINGS,
  getCommissionPayment,
  getPaymentSettings,
  listBankCredits,
  listCommissionPaymentsForAdmin,
  listMyCommissionPayments,
  type AdminCommissionPayment,
} from '@/services/commissionService'
import type { BankCreditAlert, CommissionPayment, PaymentSettings } from '@/types'

/** One payment, kept live: it flips to verified when the bank alert is matched. */
export function useCommissionPayment(paymentId?: string) {
  const [payment, setPayment] = useState<CommissionPayment | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!paymentId) {
      setPayment(null)
      setLoading(false)
      return
    }
    try {
      setPayment(await getCommissionPayment(paymentId))
    } catch (err) {
      console.warn('Error loading payment:', err)
    } finally {
      setLoading(false)
    }
  }, [paymentId])

  useEffect(() => {
    void refresh()
    if (!paymentId) return
    return createResilientRealtimeSubscription({
      channelPrefix: `commission-payment-${paymentId}`,
      tables: [{ table: 'commission_payments', event: '*', filter: `id=eq.${paymentId}` }],
      onEvent: () => void refresh(),
      onReconnect: () => void refresh(),
    })
  }, [paymentId, refresh])

  return { payment, loading, refresh }
}

/** The signed-in user's commission payments, newest first. */
export function useMyCommissionPayments(payerId?: string | null) {
  const [payments, setPayments] = useState<CommissionPayment[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!payerId) {
      setPayments([])
      setLoading(false)
      return
    }
    try {
      setPayments(await listMyCommissionPayments(payerId))
    } catch (err) {
      console.warn('Error loading commission payments:', err)
    } finally {
      setLoading(false)
    }
  }, [payerId])

  useEffect(() => {
    void refresh()
    if (!payerId) return
    return createResilientRealtimeSubscription({
      channelPrefix: `my-commissions-${payerId}`,
      tables: [{ table: 'commission_payments', event: '*', filter: `payer_id=eq.${payerId}` }],
      onEvent: () => void refresh(),
      onReconnect: () => void refresh(),
    })
  }, [payerId, refresh])

  // A reported (submitted) payment doesn't block new rides while it's checked; these do.
  const due = payments.filter((p) => p.payerRole === 'driver' && (p.status === 'pending' || p.status === 'rejected'))
  const outstanding = Math.round(due.reduce((sum, p) => sum + p.amountDue, 0) * 100) / 100

  return { payments, due, outstanding, loading, refresh }
}

export function usePaymentSettings() {
  const [settings, setSettings] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      setSettings(await getPaymentSettings())
    } catch (err) {
      console.warn('Error loading payment settings:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { settings, loading, refresh }
}

export function useAdminCommissionPayments() {
  const [payments, setPayments] = useState<AdminCommissionPayment[]>([])
  const [credits, setCredits] = useState<BankCreditAlert[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([listCommissionPaymentsForAdmin(), listBankCredits()])
      setPayments(p)
      setCredits(c)
    } catch (err) {
      console.warn('Error loading admin payments:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    return createResilientRealtimeSubscription({
      channelPrefix: 'admin-commission-payments',
      tables: [
        { table: 'commission_payments', event: '*' },
        { table: 'bank_credits', event: '*' },
      ],
      onEvent: () => void refresh(),
      onReconnect: () => void refresh(),
      debounceMs: 400,
    })
  }, [refresh])

  return { payments, credits, loading, refresh }
}
