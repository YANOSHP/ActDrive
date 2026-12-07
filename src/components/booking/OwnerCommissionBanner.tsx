import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Clock, Loader2, Wallet, XCircle } from 'lucide-react'
import { useMyCommissionPayments } from '@/hooks/useCommissionPayments'
import { formatUpiAmount } from '@/lib/commission'
import type { Booking } from '@/types'

/** The owner's side of the commission on their booking page: pay, being checked, or done. */
export function OwnerCommissionBanner({ booking }: { booking: Booking }) {
  const navigate = useNavigate()
  const { payments } = useMyCommissionPayments(booking.commissionOption ? booking.ownerId : null)

  if (!booking.commissionOption) return null

  const payment = payments.find((p) => p.bookingId === booking.id && p.payerRole === 'owner')
  const payDriver = Number((booking.fareSummary as any)?.modeBCashFare ?? 0)
  const goPay = () => payment && navigate(`/pay/${payment.id}`)

  if (booking.status === 'awaiting_payment') {
    const submitted = payment?.status === 'submitted'
    const rejected = payment?.status === 'rejected'
    return (
      <div id="banner-awaiting-payment" className={`glass !p-4 border-2 ${rejected ? 'border-rose-300' : 'border-amber-300'} space-y-2`}>
        <div className="flex items-start gap-2.5">
          {submitted ? (
            <Loader2 size={20} className="animate-spin text-sky-600 shrink-0 mt-0.5" />
          ) : rejected ? (
            <XCircle size={20} className="text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <Clock size={20} className="text-amber-600 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-[#142216]">
              {submitted ? 'Checking your payment' : rejected ? 'Payment not verified' : 'Not confirmed yet'}
            </p>
            <p className="text-xs text-[#526353] mt-0.5">
              {submitted
                ? 'Drivers will see this booking as soon as your payment shows up in ActDrive’s account.'
                : rejected
                  ? payment?.rejectionReason || 'We could not find your payment. Check the UPI reference number and submit again.'
                  : payment
                    ? `Pay ₹${formatUpiAmount(payment.amountDue)} commission to send this booking to drivers.`
                    : 'Preparing your payment…'}
            </p>
          </div>
        </div>
        {payment && (
          <button type="button" onClick={goPay} className="btn-brand !py-2.5 text-sm font-bold">
            {submitted ? 'View payment' : `Pay ₹${formatUpiAmount(payment.amountDue)} now`}
          </button>
        )}
      </div>
    )
  }

  if (booking.status === 'expired' && payment && ['expired', 'rejected', 'submitted'].includes(payment.status)) {
    return (
      <div className="glass !p-3.5 border-2 border-amber-200 flex items-center justify-between gap-3">
        <p className="text-xs text-amber-900">
          This booking was not confirmed because the commission wasn’t received. Already paid? Enter the UPI reference number.
        </p>
        <button type="button" onClick={goPay} className="btn-brand !w-auto !py-2 !px-3 text-xs font-bold shrink-0">
          Open
        </button>
      </div>
    )
  }

  if (booking.status === 'cancelled') return null

  const paidUpfront = payment?.status === 'verified'
  return (
    <div className="glass !p-3 flex items-start gap-2.5 text-xs">
      {paidUpfront ? (
        <CheckCircle2 size={16} className="text-lime-600 shrink-0 mt-0.5" />
      ) : (
        <Wallet size={16} className="text-[#2b3e02] shrink-0 mt-0.5" />
      )}
      <p className="text-[#142216]">
        {paidUpfront ? `Commission of ₹${formatUpiAmount(payment!.amountDue)} paid. ` : ''}
        {payDriver > 0 ? (
          <>
            Pay the driver <span className="font-extrabold">₹{payDriver}</span> after the ride
            {paidUpfront ? '.' : ' (fare + your commission, which the driver passes on to ActDrive).'}
          </>
        ) : (
          'Pay the driver directly after the ride.'
        )}
      </p>
    </div>
  )
}
