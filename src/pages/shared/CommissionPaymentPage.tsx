import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import toast from 'react-hot-toast'
import { CheckCircle2, Clock, Copy, ImagePlus, Loader2, ShieldCheck, Smartphone, XCircle } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { useAuth } from '@/hooks/useAuth'
import { useCommissionPayment, usePaymentSettings } from '@/hooks/useCommissionPayments'
import { submitCommissionPayment, switchToDriverPays } from '@/services/commissionService'
import {
  buildUpiPayUrl,
  commissionPaymentNote,
  isValidUtr,
  isValidUpiId,
  normalizeUtr,
  type UpiTarget,
} from '@/lib/commission'
import { validateDocumentFile } from '@/lib/imageCompressor'
import { nativePlatform } from '@/lib/native'

const isAndroidBrowser = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
const isIosBrowser = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)
const isPhone = nativePlatform !== 'web' || isAndroidBrowser || isIosBrowser

function googlePayTarget(): UpiTarget {
  if (nativePlatform === 'android') return 'gpay-android'
  if (nativePlatform === 'ios' || isIosBrowser) return 'gpay-ios'
  if (isAndroidBrowser) return 'gpay-android-web'
  return 'any'
}

function useCountdown(until?: string) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!until) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [until])
  if (!until) return null
  const left = Math.max(0, new Date(until).getTime() - now)
  const m = Math.floor(left / 60000)
  const s = Math.floor((left % 60000) / 1000)
  return { left, label: `${m}:${String(s).padStart(2, '0')}` }
}

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error(`Couldn't copy. ${what}: ${text}`)
  }
}

export default function CommissionPaymentPage() {
  const { paymentId } = useParams<{ paymentId: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { payment, loading } = useCommissionPayment(paymentId)
  const { settings, loading: settingsLoading } = usePaymentSettings()

  const [utr, setUtr] = useState('')
  const [screenshot, setScreenshot] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [switching, setSwitching] = useState(false)
  // 'actdrive': ActDrive's own Google Pay QR (amount typed by the payer); 'amount': a QR with the amount filled in.
  const [qrMode, setQrMode] = useState<'actdrive' | 'amount'>('actdrive')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [openedUpiApp, setOpenedUpiApp] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const countdown = useCountdown(payment?.payerRole === 'owner' && payment.status === 'pending' ? payment.expiresAt : undefined)
  const upiReady = isValidUpiId(settings.upiId)
  const payeeDisplayName = settings.payeeName?.trim() || 'ActDrive'

  const roundedAmount = payment
    ? Math.max(
        1,
        Math.ceil(
          payment.baseFare > 0 && payment.commissionPercent > 0
            ? (payment.baseFare * payment.commissionPercent) / 100
            : payment.amountDue
        )
      )
    : 0

  const upi = useMemo(
    () =>
      payment
        ? {
            upiId: settings.upiId,
            payeeName: payeeDisplayName,
            amount: roundedAmount,
            note: commissionPaymentNote(payment.bookingId, payment.payerRole),
          }
        : null,
    [payment, settings.upiId, payeeDisplayName, roundedAmount]
  )

  const hasOwnQr = Boolean(settings.qrImageUrl)
  const showOwnQr = hasOwnQr && qrMode === 'actdrive'

  useEffect(() => {
    if (!upi || !upiReady || showOwnQr) return
    QRCode.toDataURL(buildUpiPayUrl(upi), { width: 260, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''))
  }, [upi, upiReady, showOwnQr])

  const backPath = payment?.payerRole === 'owner' ? `/booking/${payment.bookingId}` : '/earnings'

  if (loading || settingsLoading) {
    return (
      <div className="page">
        <Header title="Pay commission" showBack showLogout={false} />
        <div className="page-content flex items-center justify-center py-20">
          <Loader2 className="animate-spin text-[#526353]" />
        </div>
      </div>
    )
  }

  if (!payment || payment.payerId !== user?.uid) {
    return (
      <div className="page">
        <Header title="Pay commission" showBack showLogout={false} />
        <div className="page-content px-4 py-10 text-center text-sm text-[#526353]">This payment was not found.</div>
      </div>
    )
  }

  const canPay = ['pending', 'rejected', 'expired'].includes(payment.status)
  const canReport = ['pending', 'submitted', 'rejected', 'expired'].includes(payment.status)
  const amountText = String(roundedAmount)

  const openUpiApp = (target: UpiTarget) => {
    if (!upi) return
    setOpenedUpiApp(true)
    window.location.href = buildUpiPayUrl(upi, target)
  }

  const handleScreenshot = (file?: File | null) => {
    if (!file) return
    const check = validateDocumentFile(file)
    if (!check.valid || file.type === 'application/pdf') {
      toast.error(check.error || 'Upload a screenshot image (JPG or PNG).')
      return
    }
    setScreenshot(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUtr = normalizeUtr(utr)
    if (!cleanUtr && !screenshot) {
      toast.error('Enter the 12-digit UPI reference number or add a screenshot.')
      return
    }
    if (cleanUtr && !isValidUtr(cleanUtr)) {
      toast.error('The UPI reference number (UTR) has 12 digits.')
      return
    }
    setSubmitting(true)
    try {
      const res = await submitCommissionPayment({ payment, utr: cleanUtr, screenshot })
      toast.success(res.verified ? 'Payment verified ✅' : 'Thanks! We are checking your payment.')
      setUtr('')
      setScreenshot(null)
    } catch (err: any) {
      toast.error(err?.message || 'Could not submit the payment.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSwitch = async () => {
    if (!window.confirm('Skip paying now? Your booking goes to drivers right away. You pay the driver the full fare plus your commission after the ride, and the driver pays ActDrive.')) return
    setSwitching(true)
    try {
      await switchToDriverPays(payment.bookingId)
      toast.success('Booking confirmed. Finding a driver…')
      navigate(`/booking/${payment.bookingId}`, { replace: true })
    } catch (err: any) {
      toast.error(err?.message || 'Could not change the payment option.')
    } finally {
      setSwitching(false)
    }
  }

  return (
    <div className="page pb-10">
      <Header title={payment.payerRole === 'owner' ? 'Confirm your booking' : 'Pay commission'} showBack showLogout={false} />

      <div className="page-content px-4 py-3 space-y-3 max-w-md mx-auto">
        {/* Status */}
        {payment.status === 'verified' && (
          <div className="glass !p-4 border-2 border-lime-300 text-center space-y-2">
            <CheckCircle2 size={40} className="mx-auto text-lime-600" />
            <p className="font-extrabold text-[#142216]">Payment received</p>
            <p className="text-xs text-[#526353]">
              ₹{amountText} was received in ActDrive's bank account
              {payment.payerRole === 'owner' ? '. Your booking is confirmed and drivers are being alerted.' : '. Thank you!'}
            </p>
            {payment.adminNote && <p className="text-xs text-amber-700">{payment.adminNote}</p>}
            <button type="button" className="btn-brand !py-2.5 text-sm font-bold" onClick={() => navigate(backPath, { replace: true })}>
              {payment.payerRole === 'owner' ? 'View booking' : 'Back to earnings'}
            </button>
          </div>
        )}

        {payment.status === 'submitted' && (
          <div className="glass !p-4 border-2 border-sky-200 flex items-start gap-3">
            <Loader2 size={22} className="animate-spin text-sky-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-sm text-[#142216]">Checking your payment</p>
              <p className="text-xs text-[#526353] mt-0.5">
                We confirm it as soon as it shows up in ActDrive's bank account, usually within a few minutes. You'll get a notification.
                {payment.payerRole === 'owner' && ' Your booking goes to drivers once it is confirmed.'}
              </p>
              {payment.utr && <p className="text-[11px] text-[#526353] mt-1">UPI reference {payment.utr}</p>}
            </div>
          </div>
        )}

        {payment.status === 'rejected' && (
          <div className="glass !p-4 border-2 border-rose-200 flex items-start gap-3">
            <XCircle size={22} className="text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-sm text-rose-800">Payment not verified</p>
              <p className="text-xs text-rose-700 mt-0.5">
                {payment.rejectionReason || 'We could not find this payment.'} Check the UPI reference number and submit again, or pay below.
              </p>
            </div>
          </div>
        )}

        {payment.status === 'expired' && (
          <div className="glass !p-4 border-2 border-amber-200 flex items-start gap-3">
            <Clock size={22} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-sm text-amber-900">Time ran out</p>
              <p className="text-xs text-amber-800 mt-0.5">
                We didn't receive this payment in time, so the booking was not sent to drivers. Already paid? Enter the UPI reference number below and we'll confirm it.
              </p>
            </div>
          </div>
        )}

        {payment.status === 'cancelled' && (
          <div className="glass !p-4 text-center text-sm text-[#526353]">This payment is no longer needed.</div>
        )}

        {/* Amount */}
        {payment.status !== 'verified' && payment.status !== 'cancelled' && (
          <div className="glass !p-4 text-center space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#526353]">
              {payment.payerRole === 'owner'
                ? `Your ${payment.commissionPercent}% commission · booking #${payment.bookingId}`
                : `${payment.commissionPercent}% commission · ride #${payment.bookingId}`}
            </p>
            <p className="text-4xl font-black text-[#142216]">₹{amountText}</p>
            {payment.includesOwnerShare && (
              <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg p-1.5 mt-1">
                Includes the owner's share: the owner chose to pay you their commission with the fare.
              </p>
            )}
            {countdown && (
              <p className={`text-xs font-bold mt-1 ${countdown.left < 120000 ? 'text-rose-600' : 'text-[#2b3e02]'}`}>
                <Clock size={12} className="inline -mt-0.5 mr-1" />
                Pay within {countdown.label} to confirm your booking
              </p>
            )}
          </div>
        )}

        {/* Pay */}
        {canPay && !upiReady && (
          <div className="glass !p-4 text-sm text-rose-700">
            Online payment isn't set up yet. Please contact ActDrive support.
          </div>
        )}

        {canPay && upiReady && upi && (
          <div className="glass !p-4 space-y-2.5">
            {isPhone && (
              <>
                <button type="button" onClick={() => openUpiApp(googlePayTarget())} className="btn-brand !py-3 text-sm font-extrabold flex items-center justify-center gap-2">
                  <Smartphone size={18} /> Pay ₹{amountText} with Google Pay
                </button>
                <button type="button" onClick={() => openUpiApp('any')} className="btn-liquid-glass w-full !py-2.5 text-xs font-bold">
                  Pay with another UPI app (PhonePe, Paytm, BHIM…)
                </button>
                <p className="text-[11px] text-[#526353] bg-amber-50/80 border border-amber-200/70 rounded-xl p-2 leading-snug">
                  If your UPI app shows a bank limit error, tap <strong>Copy UPI ID</strong> below, pay <strong>₹{amountText}</strong> directly in Google Pay/PhonePe, then enter the 12-digit UTR.
                </p>
              </>
            )}

            {hasOwnQr && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-white/60 rounded-xl text-[11px] font-bold">
                <button type="button" onClick={() => setQrMode('actdrive')} className={`py-1.5 rounded-lg ${qrMode === 'actdrive' ? 'bg-[#daf83c] text-[#2b3e02]' : 'text-[#526353]'}`}>
                  ActDrive Google Pay QR
                </button>
                <button type="button" onClick={() => setQrMode('amount')} className={`py-1.5 rounded-lg ${qrMode === 'amount' ? 'bg-[#daf83c] text-[#2b3e02]' : 'text-[#526353]'}`}>
                  QR with amount filled in
                </button>
              </div>
            )}

            <div className="text-center">
              {showOwnQr ? (
                <img src={settings.qrImageUrl} alt={`ActDrive Google Pay QR code, UPI ID ${settings.upiId}`} className="mx-auto w-56 rounded-xl border border-stone-200 bg-white" />
              ) : qrDataUrl ? (
                <img src={qrDataUrl} alt={`UPI QR code to pay ₹${amountText}`} className="mx-auto w-52 h-52 rounded-xl border border-stone-200 bg-white" />
              ) : (
                <Loader2 className="animate-spin mx-auto my-10 text-[#526353]" />
              )}
              {showOwnQr ? (
                <p className="text-xs font-bold text-amber-900 bg-amber-50 rounded-lg p-1.5 mt-1.5">
                  This QR has no amount in it. Type exactly ₹{amountText} when you pay.
                </p>
              ) : (
                <p className="text-[11px] text-[#526353] mt-1">Scan with any UPI app. The amount fills in by itself.</p>
              )}
            </div>

            <ol className="list-decimal list-inside text-[11px] text-[#142216] space-y-0.5 rounded-xl bg-white/60 p-2.5">
              {isPhone ? (
                <li>Tap <strong>Pay with Google Pay</strong> above, or scan this QR from another phone (or save a screenshot and pick it in Google Pay's scanner).</li>
              ) : (
                <li>Open Google Pay (or any UPI app) on your phone and scan this QR.</li>
              )}
              <li>Check the name and UPI ID: <strong>{settings.upiId}</strong>.</li>
              <li>{showOwnQr ? <>Type the amount <strong>₹{amountText}</strong> when you pay.</> : <>Check the amount is <strong>₹{amountText}</strong>.</>}</li>
              <li>Pay with your UPI PIN, then come back here. We confirm it once the money reaches our bank, usually within a few minutes.</li>
              <li>To speed it up, enter the 12-digit UPI reference number (UTR) below.</li>
            </ol>

            <div className="rounded-xl bg-white/70 border border-stone-200 p-2.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#526353]">UPI ID</span>
                <button type="button" onClick={() => copy(settings.upiId, 'UPI ID')} className="font-bold text-[#142216] flex items-center gap-1 truncate">
                  {settings.upiId} <Copy size={12} />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#526353]">Name</span>
                <span className="font-bold text-[#142216] truncate">{payeeDisplayName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#526353]">Amount</span>
                <button type="button" onClick={() => copy(amountText, 'Amount')} className="font-bold text-[#142216] flex items-center gap-1">
                  ₹{amountText} <Copy size={12} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Report the payment */}
        {canReport && upiReady && (
          <form onSubmit={handleSubmit} className={`glass !p-4 space-y-2.5 ${openedUpiApp ? 'ring-2 ring-lime-400' : ''}`}>
            <div className="flex items-start gap-2">
              <ShieldCheck size={18} className="text-[#2b3e02] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-extrabold text-[#142216]">
                  {payment.status === 'submitted' ? 'Add more details' : 'Paid? Tell us'}
                </p>
                <p className="text-[11px] text-[#526353]">
                  Most payments are confirmed automatically. Adding the UPI reference number makes it faster. Opening the payment app alone doesn't confirm anything.
                </p>
              </div>
            </div>

            <label className="block">
              <span className="block text-[11px] font-bold text-[#526353] uppercase mb-1">UPI reference number (UTR)</span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={utr}
                onChange={(e) => setUtr(e.target.value)}
                placeholder="12 digits, from the payment details in your UPI app"
                maxLength={16}
                className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-lime-500"
              />
            </label>

            <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => handleScreenshot(e.target.files?.[0])} />
            <button type="button" onClick={() => fileInput.current?.click()} className="w-full rounded-xl border border-dashed border-stone-300 py-2.5 text-xs font-bold text-[#142216] flex items-center justify-center gap-2">
              <ImagePlus size={16} /> {screenshot ? `Screenshot: ${screenshot.name}` : 'Add payment screenshot (optional)'}
            </button>

            <button type="submit" disabled={submitting} className="btn-brand !py-2.5 text-sm font-bold">
              {submitting ? 'Submitting…' : 'Submit payment details'}
            </button>
          </form>
        )}

        {payment.payerRole === 'owner' && ['pending', 'rejected'].includes(payment.status) && (
          <button type="button" onClick={handleSwitch} disabled={switching} className="w-full text-xs text-[#526353] underline py-2">
            {switching ? 'Updating…' : "Can't pay now? Pay the driver after the ride instead"}
          </button>
        )}
      </div>
    </div>
  )
}
