import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Loader2, ReceiptIndianRupee } from 'lucide-react'
import { useMyCommissionPayments } from '@/hooks/useCommissionPayments'
import { formatUpiAmount } from '@/lib/commission'
import type { CommissionPayment } from '@/types'

function when(p: CommissionPayment) {
  return new Date(p.verifiedAt || p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/** The driver's ActDrive commissions: what's due, what's being checked, and what's paid. */
export function DriverCommissionCard({ driverId }: { driverId: string }) {
  const navigate = useNavigate()
  const { payments, due, outstanding, loading } = useMyCommissionPayments(driverId)
  const mine = payments.filter((p) => p.payerRole === 'driver')
  const checking = mine.filter((p) => p.status === 'submitted')
  const paid = mine.filter((p) => p.status === 'verified').slice(0, 10)

  if (loading) {
    return (
      <div className="glass !p-4 flex items-center gap-2 text-xs text-[#526353]">
        <Loader2 size={14} className="animate-spin" /> Loading commissions…
      </div>
    )
  }

  return (
    <div id="driver-commission-card" className="glass !p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="liquid-icon-bubble !w-8 !h-8">
            <ReceiptIndianRupee size={16} />
          </div>
          <div>
            <p className="text-sm font-extrabold text-[#142216]">ActDrive commission</p>
            <p className="text-[11px] text-[#526353]">Paid straight to ActDrive by UPI after each ride</p>
          </div>
        </div>
        <span className={`text-lg font-black ${outstanding > 0 ? 'text-rose-700' : 'text-[#2b3e02]'}`}>
          ₹{formatUpiAmount(outstanding)}
        </span>
      </div>

      {due.length > 0 ? (
        <div className="space-y-2">
          <p className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
            <AlertTriangle size={12} /> Pay to keep accepting rides
          </p>
          {due.map((p) => (
            <div key={p.id} className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#142216]">
                  Ride #{p.bookingId} · {p.commissionPercent}%
                </p>
                <p className="text-[10px] text-[#526353] truncate">
                  {p.status === 'rejected'
                    ? p.rejectionReason || 'Payment not verified, submit again'
                    : p.includesOwnerShare
                      ? 'Includes the owner’s share (paid to you with the fare)'
                      : 'Your share of the commission'}
                </p>
              </div>
              <button type="button" onClick={() => navigate(`/pay/${p.id}`)} className="btn-brand !w-auto !py-2 !px-3 text-xs font-bold shrink-0">
                Pay ₹{formatUpiAmount(p.amountDue)}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-[#2b3e02] flex items-center gap-1.5">
          <CheckCircle2 size={14} /> Nothing due. You can accept rides.
        </p>
      )}

      {checking.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold text-sky-800">Being checked ({checking.length})</p>
          {checking.map((p) => (
            <button key={p.id} type="button" onClick={() => navigate(`/pay/${p.id}`)} className="w-full rounded-xl border border-sky-200 bg-sky-50/80 p-2 flex items-center justify-between text-xs">
              <span className="text-[#142216]">Ride #{p.bookingId}{p.utr ? ` · UTR ${p.utr}` : ''}</span>
              <span className="font-bold">₹{formatUpiAmount(p.amountDue)}</span>
            </button>
          ))}
        </div>
      )}

      {paid.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-[#142216]/10">
          <p className="text-[11px] font-bold text-[#526353]">Paid</p>
          {paid.map((p) => (
            <div key={p.id} className="flex items-center justify-between text-[11px] text-[#526353]">
              <span>Ride #{p.bookingId} · {when(p)}</span>
              <span className="font-semibold text-[#142216]">₹{formatUpiAmount(p.amountDue)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
