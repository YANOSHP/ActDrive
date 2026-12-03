import React, { useState, useEffect } from 'react'
import {
  Wallet,
  AlertCircle,
  CheckCircle,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  ShieldCheck,
  Clock,
  XCircle,
} from 'lucide-react'
import { useDriverWallet } from '@/hooks/useDriverWallet'
import {
  verifyAndSettlePlatformFee,
  recordFailedPlatformFeePayment,
} from '@/services/walletService'
import type { DriverWallet } from '@/types'
import toast from 'react-hot-toast'

interface DriverWalletCardProps {
  driverId: string
  onBalanceUpdated?: (wallet: DriverWallet) => void
}

const GATEWAYS = [
  { id: 'upi', label: 'UPI (GPay / PhonePe / Paytm)' },
  { id: 'razorpay', label: 'Razorpay (Card / NetBanking)' },
] as const

export const DriverWalletCard: React.FC<DriverWalletCardProps> = ({
  driverId,
  onBalanceUpdated,
}) => {
  const { wallet, transactions, pendingFees, submittedFees, loading, refresh } = useDriverWallet(driverId)
  const [showPayModal, setShowPayModal] = useState(false)
  const [selectedGateway, setSelectedGateway] = useState<'upi' | 'razorpay'>('upi')
  const [paymentRefInput, setPaymentRefInput] = useState('')
  const [paying, setPaying] = useState(false)
  const [idempotencyKey, setIdempotencyKey] = useState(() => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)

  useEffect(() => {
    if (wallet && onBalanceUpdated) {
      onBalanceUpdated(wallet)
    }
  }, [wallet, onBalanceUpdated])

  const openPaymentModal = () => {
    setIdempotencyKey(`idem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
    setPaymentRefInput('')
    setShowPayModal(true)
  }

  const handlePayPlatformFee = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!wallet || pendingFees.length === 0 || paying) return

    const paymentIds = pendingFees.map((f) => f.id)
    // The reference is what an admin matches against the bank statement, so it is required.
    const cleanRef = paymentRefInput.replace(/\s/g, '')
    if (!/^\d{12}$/.test(cleanRef) && !/^pay_[A-Za-z0-9]{14}$/i.test(cleanRef)) {
      toast.error('Enter the 12-digit UPI reference number (UTR) from your payment app.')
      return
    }

    setPaying(true)
    try {
      const res = await verifyAndSettlePlatformFee({
        driverId,
        paymentIds,
        gateway: selectedGateway,
        gatewayPaymentId: cleanRef,
        gatewayOrderId: `ord_${Date.now()}`,
        idempotencyKey,
      })

      if (!res.success) {
        // A wrong or reused reference is not a failed payment; let the driver correct it.
        toast.error(res.error || 'Platform fee payment could not be submitted. Please retry.')
        await refresh()
        return
      }

      toast.success(
        `₹${res.totalPaid ?? wallet.outstandingFees} payment submitted. You can accept rides again while ActDrive verifies it.`
      )
      setShowPayModal(false)
      await refresh()
    } catch (err: any) {
      await recordFailedPlatformFeePayment({
        driverId,
        paymentIds,
        gateway: selectedGateway,
        reason: err?.message || 'Gateway error',
      }).catch(() => {})
      toast.error(err?.message || 'Failed to verify platform fee payment. Please retry.')
    } finally {
      setPaying(false)
    }
  }

  const handleSimulateCancelOrFail = async () => {
    if (pendingFees.length > 0) {
      await recordFailedPlatformFeePayment({
        driverId,
        paymentIds: pendingFees.map((f) => f.id),
        gateway: selectedGateway,
        reason: 'Cancelled by driver before payment confirmation',
      }).catch(() => {})
      await refresh()
    }
    setShowPayModal(false)
  }

  if (loading && !wallet) {
    return (
      <div className="p-4 rounded-3xl border border-stone-200/80 bg-white/80 animate-pulse space-y-3">
        <div className="h-5 w-36 bg-stone-200 rounded" />
        <div className="h-8 w-24 bg-stone-200 rounded" />
      </div>
    )
  }

  const activeWallet: DriverWallet = wallet || {
    driverId,
    balance: 0,
    dues: 0,
    outstandingFees: 0,
    totalCredits: 0,
    totalDebits: 0,
    minRequiredBalance: 0,
    canAcceptBookings: true,
  }

  const hasOutstandingFees = activeWallet.outstandingFees > 0

  return (
    <div className="space-y-3">
      <div
        id="driver-wallet-card"
        className={`p-4 rounded-3xl border transition-all ${
          hasOutstandingFees
            ? 'bg-rose-50/95 border-rose-300 shadow-sm'
            : 'bg-white/85 border-stone-200/80 shadow-xs'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                hasOutstandingFees ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              <Wallet size={20} />
            </div>
            <div>
              <p className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                Verified Driver Wallet
              </p>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span id="wallet-balance-value" className="text-2xl font-black text-stone-900">
                  ₹{activeWallet.balance.toLocaleString('en-IN')}
                </span>
                {hasOutstandingFees && (
                  <span className="text-[10px] font-extrabold text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-full">
                    Fee Due: ₹{activeWallet.outstandingFees.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {hasOutstandingFees ? (
            <button
              id="btn-pay-platform-fee"
              type="button"
              onClick={openPaymentModal}
              className="btn-brand !w-auto !py-2 !px-3.5 text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <CreditCard size={14} />
              <span>Pay Fee ₹{activeWallet.outstandingFees}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => refresh()}
              disabled={loading}
              className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-semibold text-stone-600 hover:text-stone-900 flex items-center gap-1"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              <span>Sync</span>
            </button>
          )}
        </div>

        {/* Credits / Debits / Outstanding Breakdown */}
        <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-stone-200/60 text-center">
          <div className="p-2 rounded-2xl bg-white/75 border border-stone-100">
            <p className="text-[10px] text-stone-500 font-semibold">Credits</p>
            <p className="text-xs font-extrabold text-emerald-700 mt-0.5">
              ₹{activeWallet.totalCredits.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="p-2 rounded-2xl bg-white/75 border border-stone-100">
            <p className="text-[10px] text-stone-500 font-semibold">Debits</p>
            <p className="text-xs font-extrabold text-stone-800 mt-0.5">
              ₹{activeWallet.totalDebits.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="p-2 rounded-2xl bg-white/75 border border-stone-100">
            <p className="text-[10px] text-stone-500 font-semibold">Fee Due</p>
            <p
              className={`text-xs font-extrabold mt-0.5 ${
                hasOutstandingFees ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              ₹{activeWallet.outstandingFees.toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        {/* Ride Acceptance Eligibility Status */}
        <div className="mt-3 pt-2.5 border-t border-stone-200/60 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {hasOutstandingFees ? (
              <AlertCircle size={14} className="text-rose-600 shrink-0" />
            ) : (
              <CheckCircle size={14} className="text-emerald-600 shrink-0" />
            )}
            <span
              className={`text-[11px] font-semibold ${
                hasOutstandingFees ? 'text-rose-700 font-bold' : 'text-stone-600'
              }`}
            >
              {hasOutstandingFees
                ? `Pay ₹${activeWallet.outstandingFees} platform fee to unlock your next ride.`
                : 'No pending platform fees — ready to accept rides.'}
            </span>
          </div>
        </div>
      </div>

      {/* Pending Platform Fee Items */}
      {pendingFees.length > 0 && (
        <div className="glass !p-3.5 space-y-2 border border-rose-200/80">
          <p className="text-[11px] font-bold text-rose-800 uppercase tracking-wider flex items-center gap-1.5">
            <Clock size={12} />
            <span>Pending Platform Fee Settlement ({pendingFees.length})</span>
          </p>
          <div className="space-y-1.5">
            {pendingFees.map((fee) => (
              <div
                key={fee.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/80 border border-rose-100 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#142216] truncate">
                    Booking #{fee.bookingId}
                  </p>
                  <p className="text-[10px] text-[#526353]">
                    {fee.feePercent}% platform fee ·{' '}
                    {fee.status === 'failed' ? (
                      <span className="text-rose-600 font-bold">
                        Last attempt failed ({fee.failureReason || 'Retry'})
                      </span>
                    ) : (
                      'Awaiting payment'
                    )}
                  </p>
                </div>
                <span className="font-black text-rose-700 shrink-0">₹{fee.amount}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {submittedFees.length > 0 && (
        <div className="glass !p-3.5 space-y-2 border border-amber-200/80">
          <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
            <Clock size={12} />
            <span>Payments being verified ({submittedFees.length})</span>
          </p>
          <div className="space-y-1.5">
            {submittedFees.map((fee) => (
              <div
                key={fee.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/80 border border-amber-100 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#142216] truncate">Booking #{fee.bookingId}</p>
                  <p className="text-[10px] text-[#526353] truncate">UPI ref {fee.gatewayPaymentId}</p>
                </div>
                <span className="font-black text-amber-700 shrink-0">₹{fee.amount}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Transaction History */}
      <div className="glass !p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-[#142216] uppercase tracking-wider">
            Wallet & Fee Transactions
          </p>
          <span className="text-[10px] text-[#526353]">{transactions.length} records</span>
        </div>

        {transactions.length === 0 ? (
          <p className="text-xs text-[#526353] py-3 text-center">
            No verified wallet or platform fee transactions yet.
          </p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {transactions.slice(0, 20).map((txn) => {
              const isCredit = txn.type === 'credit'
              const isFeePaid = txn.type === 'fee_paid'
              const isFeeDue = txn.type === 'fee_due'
              return (
                <div
                  key={txn.id}
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white/75 border border-white text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isCredit
                          ? 'bg-emerald-100 text-emerald-700'
                          : isFeePaid
                          ? 'bg-lime-100 text-lime-800'
                          : isFeeDue
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft size={14} />
                      ) : isFeePaid ? (
                        <ShieldCheck size={14} />
                      ) : isFeeDue ? (
                        <Clock size={14} />
                      ) : (
                        <ArrowUpRight size={14} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-[#142216] truncate">{txn.reason}</p>
                      <p className="text-[10px] text-[#526353] truncate">
                        {new Date(txn.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {txn.paymentReference ? ` · Ref: ${txn.paymentReference}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`font-extrabold ${
                        isCredit
                          ? 'text-emerald-700'
                          : isFeePaid
                          ? 'text-lime-800'
                          : isFeeDue
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {isCredit ? '+' : ''}₹{txn.amount}
                    </p>
                    <span className="text-[9px] uppercase font-bold text-[#526353]">
                      {txn.status || 'completed'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Platform Fee Payment Gateway Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <form
            onSubmit={handlePayPlatformFee}
            className="w-full max-w-sm bg-white rounded-3xl p-5 shadow-2xl border border-stone-200 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-base text-stone-900">
                  Pay Platform Fee
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Pay ₹{activeWallet.outstandingFees}, then enter the payment's UPI reference number. Rides unlock right away; ActDrive checks the payment against its bank statement.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSimulateCancelOrFail}
                className="text-stone-400 hover:text-stone-700"
              >
                <XCircle size={18} />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-lime-50 border border-lime-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700">
                Total Payable ({pendingFees.length} trip{pendingFees.length > 1 ? 's' : ''})
              </span>
              <span className="text-lg font-black text-stone-950">
                ₹{activeWallet.outstandingFees}
              </span>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-stone-600 uppercase">
                Payment Gateway
              </label>
              <div className="space-y-1.5">
                {GATEWAYS.map((gw) => (
                  <button
                    key={gw.id}
                    type="button"
                    onClick={() => setSelectedGateway(gw.id)}
                    className={`w-full p-2.5 rounded-xl border text-left text-xs font-bold transition-all ${
                      selectedGateway === gw.id
                        ? 'border-lime-500 bg-lime-50 text-stone-950'
                        : 'border-stone-200 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {gw.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-stone-600 uppercase">
                UPI reference number (UTR)
              </label>
              <input
                type="text"
                value={paymentRefInput}
                onChange={(e) => setPaymentRefInput(e.target.value)}
                placeholder="12-digit UTR from your payment app"
                inputMode="numeric"
                required
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-lime-500"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleSimulateCancelOrFail}
                disabled={paying}
                className="btn-liquid-glass flex-1 py-2.5 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paying}
                className="btn-brand flex-1 !py-2.5 text-xs font-bold"
              >
                {paying ? 'Submitting...' : `Submit ₹${activeWallet.outstandingFees} payment`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
