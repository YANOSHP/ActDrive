import { useDriverGps } from '@/hooks/useDriverGps'
import { gpsTrackingService } from '@/services/gpsTrackingService'
import { SlideToConfirm } from '@/components/driver/SlideToConfirm'
import { LocationRequiredAlert } from '@/components/driver/LocationRequiredAlert'
import { DriverTripMap } from '@/components/driver/DriverTripMap'
import { haversineDistanceM, getProximityMessage } from '@/lib/haversine'
import { formatPhoneDisplay, toTelHref } from '@/lib/phone'
import {
  confirmArrival,
  requestStartOtp,
  verifyStartOtp,
  requestCompleteOtp,
  verifyCompleteOtp,
} from '@/hooks/useBookings'
import { useState, useEffect, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import {
  useBooking,
  updateBookingStatus,
  getBookingPrivate,
  acknowledgeExtension,
  useDriverBookings,
  reassignDelayedNextTrip,
} from '@/hooks/useBookings'
import { useDriverDocuments } from '@/hooks/useDrivers'
import {
  requestDriverCancellation,
  cancelDriverBookingDirect,
  fetchActiveCancelRequestForBooking,
} from '@/services/cancellationService'
import { DriverCancelRequestModal } from '@/components/driver/DriverCancelRequestModal'
import { CancelRequest } from '@/types'
import { T } from '@/constants/text'
import { PRICING } from '@/config/pricing'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { StatusBadge } from '@/components/booking/StatusBadge'
import { RidePickupTimerWidget } from '@/components/booking/RidePickupTimerWidget'
import { BookingPrivate, UserDoc } from '@/types'
import { fetchSupabaseUser } from '@/services/supabaseService'
import {
  formatDate,
  formatTime12h,
  formatDateTime12h,
  getRemainingHours,
  parsePickupDateTime,
} from '@/lib/timeUtils'
import { calculateEstimatedEndDatetime } from '@/lib/cityRoutes'
import { computeBookingPriority } from '@/lib/bookingPriority'
import { isBookingNightPickup } from '@/lib/fareEngine'
import { getTripRouteDetails } from '@/lib/tripRouteUtils'
import { useRideCountdown } from '@/hooks/useRideCountdown'
import { getCarImage } from '@/constants/vehicleBodyTypes'
import { recordTripPlatformFee, settleDriverPayout } from '@/services/walletService'
import toast from 'react-hot-toast'
import {
  Phone,
  CheckCircle2,
  Play,
  X,
  Compass,
  ArrowRightLeft,
  Calendar,
  Clock,
  Car,
  Fuel,
  MapPin,
  Sparkles,
  History,
  Bus,
  Star,
  User,
  ShieldCheck,
  Navigation,
  ExternalLink,
  Banknote,
  QrCode,
  Check,
  XCircle,
  Copy,
  Flame,
  RotateCcw,
  AlertTriangle,
  Moon,
  KeyRound,
} from 'lucide-react'
import {
  requestStartRideOtp,
  verifyStartRideOtp,
  requestCompleteRideOtp,
  verifyCompleteRideOtp,
} from '@/hooks/useBookings'

function ConfirmModal({
  message,
  onConfirm,
  onCancel,
}: {
  message: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(21, 34, 22, 0.45)', backdropFilter: 'blur(8px)' }}
    >
      <div className="glass !p-6 w-full max-w-sm animate-in fade-in slide-in-from-bottom-6 duration-200">
        <p className="text-[#142216] font-bold text-center text-base mb-6">{message}</p>
        <div className="flex gap-3">
          <button id="btn-cancel-no" className="btn-liquid-glass flex-1" onClick={onCancel}>
            {T.no}
          </button>
          <button id="btn-cancel-yes" className="btn-danger flex-1" onClick={onConfirm}>
            {T.yes}
          </button>
        </div>
      </div>
    </div>
  )
}

function StartRideModal({
  pickupAddress,
  landmark,
  notes,
  ownerName,
  ownerPhone,
  onGetDirections,
  onGetExternalDirections,
  onConfirmStart,
  onCancel,
  loading,
}: {
  pickupAddress: string
  landmark?: string
  notes?: string
  ownerName: string
  ownerPhone?: string
  onGetDirections: () => void
  onGetExternalDirections?: () => void
  onConfirmStart: (enteredOtp: string) => void
  onCancel: () => void
  loading: boolean
}) {
  const [otp, setOtp] = useState('')
  const [otpError, setOtpError] = useState('')

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-4 pb-60 sm:pb-0"
      style={{ background: 'rgba(21, 34, 22, 0.55)', backdropFilter: 'blur(8px)' }}
    >
      <div className="glass !p-5 w-full max-w-sm rounded-3xl animate-in fade-in slide-in-from-bottom-6 duration-200 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/60 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-linear-to-br from-[#daf83c] to-[#84cc16] flex items-center justify-center text-[#15220f] shadow-xs">
              <KeyRound size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#142216]">Start Ride Verification</h3>
              <p className="text-[10px] text-[#526353]">Meet owner & verify OTP</p>
            </div>
          </div>
          <button
            id="btn-close-start-modal"
            type="button"
            onClick={onCancel}
            className="w-7 h-7 rounded-full bg-white/70 border border-white flex items-center justify-center text-[#142216] hover:bg-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        {/* Owner's Pickup Directions & Address */}
        <div className="p-3.5 rounded-2xl bg-white/80 border border-white space-y-2 text-xs">
          <div className="flex items-start gap-2">
            <MapPin size={15} className="text-[#84cc16] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-[10px] text-[#526353] font-semibold">Exact Pickup Address</p>
              <p className="text-sm font-bold text-[#142216] leading-snug">{pickupAddress}</p>
              {landmark && (
                <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-[10px] text-amber-900 font-semibold">
                  <span>Landmark: {landmark}</span>
                </div>
              )}
            </div>
          </div>

          {notes && (
            <div className="pt-2 border-t border-white/60">
              <p className="text-[10px] text-[#526353] font-semibold">Owner's Directions / Notes:</p>
              <p className="text-xs text-[#142216] italic mt-0.5">"{notes}"</p>
            </div>
          )}

          {ownerPhone && (
            <div className="pt-2 border-t border-white/60 flex items-center justify-between">
              <div>
                <p className="text-[10px] text-[#526353]">Owner Contact</p>
                <p className="text-xs font-bold text-[#142216]">{formatPhoneDisplay(ownerPhone)}</p>
              </div>
              <a
                href={toTelHref(ownerPhone)}
                className="btn-liquid-glass !w-auto !py-1 !px-2.5 text-[11px] font-bold flex items-center gap-1 border-emerald-600/30 text-emerald-800"
              >
                <Phone size={11} />
                <span>Call Owner</span>
              </a>
            </div>
          )}
        </div>

        {/* Action 1: In-App Pickup Route Button */}
        <button
          id="btn-modal-get-directions"
          type="button"
          onClick={onGetDirections}
          className="btn-brand flex items-center justify-center gap-2 w-full py-2.5 text-xs font-bold shadow-xs cursor-pointer"
        >
          <Navigation size={15} />
          <span>View In-App Pickup Route</span>
        </button>

        {onGetExternalDirections && (
          <div className="text-center -mt-2">
            <button
              type="button"
              onClick={onGetExternalDirections}
              className="text-[11px] text-emerald-800 underline font-semibold hover:text-emerald-950 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Open in Google Maps (external)</span>
              <ExternalLink size={10} />
            </button>
          </div>
        )}

        {/* Action 2: Enter Start OTP Handshake Box */}
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border-2 border-emerald-500 space-y-2 text-center">
          <div className="flex items-center justify-center gap-1.5 text-emerald-950 font-bold text-xs">
            <KeyRound size={15} className="text-emerald-700" />
            <span>Enter Start OTP from Car Owner</span>
          </div>
          <p className="text-[11px] text-emerald-900 leading-snug">
            The Start OTP is now visible on <strong>{ownerName}</strong>'s screen. Collect car keys and enter the 4-digit code:
          </p>
          <div className="pt-1 flex justify-center">
            <input
              id="input-start-otp"
              type="text"
              maxLength={6}
              placeholder="• • • •"
              value={otp}
              onChange={(e) => {
                setOtpError('')
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
              }}
              className="input-field text-center font-mono font-black text-xl tracking-widest !min-h-0 !py-2 !w-40 bg-white shadow-xs"
              autoFocus
            />
          </div>
          {otpError && (
            <p className="text-[11px] font-bold text-rose-700 mt-1">{otpError}</p>
          )}
        </div>

        <button
          id="btn-modal-confirm-start"
          type="button"
          className="btn-brand w-full py-3.5 text-xs font-bold flex items-center justify-center gap-2"
          disabled={loading || otp.length < 4}
          onClick={() => {
            if (otp.length < 4) {
              setOtpError('Please enter 4-digit Start OTP')
              return
            }
            onConfirmStart(otp)
          }}
        >
          {loading ? (
            <div className="w-4 h-4 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
          ) : (
            <>
              <Play size={16} />
              <span>Verify Start OTP & Begin Ride</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}

function CompleteRidePaymentModal({
  driverPay,
  driverName,
  initialUpiId,
  initialQrUrl,
  onConfirmComplete,
  onCancel,
  loading,
}: {
  driverPay: number
  driverName: string
  initialUpiId?: string
  initialQrUrl?: string
  onConfirmComplete: (settlement: {
    method: 'cash' | 'upi'
    amount: number
    notes?: string
    driverUpiId?: string
    endOtp: string
  }) => void
  onCancel: () => void
  loading: boolean
}) {
  const [method, setMethod] = useState<'cash' | 'upi'>('cash')
  const [amount, setAmount] = useState<number>(driverPay)
  const [upiId, setUpiId] = useState<string>(initialUpiId || '')
  const [notes, setNotes] = useState<string>('')
  const [copied, setCopied] = useState<boolean>(false)
  const [endOtp, setEndOtp] = useState('')
  const [endOtpError, setEndOtpError] = useState('')

  const effectiveUpi = upiId.trim()

  const handleCopyUpi = () => {
    if (!effectiveUpi) return
    navigator.clipboard.writeText(effectiveUpi)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('UPI ID copied!')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-4 pb-70 sm:pb-0"
      style={{ background: 'rgba(21, 34, 22, 0.65)', backdropFilter: 'blur(8px)' }}
    >
      <div className="glass !p-5 w-full max-w-sm rounded-3xl animate-in fade-in slide-in-from-bottom-6 duration-200 space-y-4 max-h-[100vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/60 pb-2.5">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-linear-to-br from-emerald-400 to-[#84cc16] flex items-center justify-center text-[#15220f] shadow-xs">
              <CheckCircle2 size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#142216]">Complete Trip & Settle Fare</h3>
              <p className="text-[10px] text-[#526353]">Verify vehicle handover & End OTP</p>
            </div>
          </div>
          <button
            id="btn-close-payment-modal"
            type="button"
            onClick={onCancel}
            className="w-7 h-7 rounded-full bg-white/70 border border-white flex items-center justify-center text-[#142216] hover:bg-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        {/* Fare Card */}
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#daf83c]/35 to-white/90 border border-white shadow-xs text-center space-y-1">
          <span className="text-[11px] text-[#526353] font-semibold uppercase tracking-wider block">
            Total Driver Fare to Collect
          </span>
          <p className="text-3xl font-extrabold  text-[#142216]">
            ₹{amount}
          </p>
          <p className="text-[10px] text-emerald-800 font-semibold">
            Direct settlement from car owner
          </p>
        </div>

        {/* Method Toggle */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#142216] block">
            Select How Customer Paid:
          </label>
          <div className="grid grid-cols-2 gap-2">
            {/* Cash in Hand */}
            <button
              type="button"
              id="opt-pay-cash"
              onClick={() => setMethod('cash')}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${method === 'cash'
                ? 'bg-white border-emerald-500 ring-2 ring-emerald-500/40 shadow-sm'
                : 'bg-white/60 border-white/80 opacity-75'
                }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <Banknote size={16} className={method === 'cash' ? 'text-emerald-700' : 'text-[#526353]'} />
                <span className="font-bold text-xs text-[#142216]">Cash by Hand</span>
              </div>
              <p className="text-[10px] text-[#526353] leading-tight">
                Physical cash received directly
              </p>
            </button>

            {/* UPI / QR */}
            <button
              type="button"
              id="opt-pay-upi"
              onClick={() => setMethod('upi')}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${method === 'upi'
                ? 'bg-white border-emerald-500 ring-2 ring-emerald-500/40 shadow-sm'
                : 'bg-white/60 border-white/80 opacity-75'
                }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                <QrCode size={16} className={method === 'upi' ? 'text-emerald-700' : 'text-[#526353]'} />
                <span className="font-bold text-xs text-[#142216]">UPI / QR Transfer</span>
              </div>
              <p className="text-[10px] text-[#526353] leading-tight">
                GPay, PhonePe, Paytm QR
              </p>
            </button>
          </div>
        </div>

        {/* UPI Details & Dynamic QR Code (if UPI chosen) */}
        {method === 'upi' && (
          <div className="p-3 rounded-2xl bg-white/85 border border-white space-y-2.5 animate-in fade-in">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-[#142216]">Your UPI ID / Number:</label>
                {effectiveUpi && (
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="text-[10px] text-emerald-800 font-semibold flex items-center gap-0.5 cursor-pointer"
                  >
                    {copied ? <Check size={10} /> : <Copy size={10} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                placeholder="e.g. 9876543210@upi or yourname@okaxis"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="input-field !min-h-0 !py-1.5 !px-2.5 text-xs font-mono"
              />
            </div>

            {/* Driver's Personal Payment QR Code from Registered Profile */}
            {initialQrUrl ? (
              <div className="p-3 rounded-2xl bg-white border border-emerald-200/80 text-center space-y-2 shadow-2xs">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold border border-emerald-200">
                  <CheckCircle2 size={11} className="text-emerald-600" />
                  <span>Personal UPI QR · Registered Profile</span>
                </div>
                <p className="text-[11px] font-bold text-[#142216]">
                  Show this QR to Customer to Scan & Pay:
                </p>
                <div className="flex justify-center py-1">
                  <img
                    src={initialQrUrl}
                    alt="Driver Personal UPI QR Code"
                    className="w-44 h-44 object-contain rounded-2xl border-2 border-emerald-500/30 p-1 shadow-sm bg-white"
                  />
                </div>
                <p className="text-[10px] text-[#526353]">
                  Works with Google Pay, PhonePe, Paytm, BHIM & UPI Apps
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-center space-y-1.5">
                <div className="flex items-center justify-center gap-1.5 text-amber-800 text-xs font-bold">
                  <AlertTriangle size={14} className="text-amber-600" />
                  <span>No Personal Payment QR Uploaded</span>
                </div>
                <p className="text-[10px] text-amber-900 leading-snug">
                  Ask the customer to pay using your UPI ID above, or update your registered profile to show your personal QR code.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Action: Enter End OTP Handshake Box */}
        <div className="p-3.5 rounded-2xl bg-amber-500/15 border-2 border-amber-400 space-y-2 text-center">
          <div className="flex items-center justify-center gap-1.5 text-amber-950 font-bold text-xs">
            <KeyRound size={15} className="text-amber-700" />
            <span>Enter End Ride OTP from Car Owner *</span>
          </div>
          <p className="text-[11px] text-amber-900 leading-snug">
            The End OTP is now visible on the car owner's screen. Confirm vehicle keys are returned and enter their OTP:
          </p>
          <div className="pt-1 flex justify-center">
            <input
              id="input-end-otp"
              type="text"
              maxLength={4}
              placeholder="• • • •"
              value={endOtp}
              onChange={(e) => {
                setEndOtpError('')
                setEndOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
              }}
              className="input-field text-center font-mono font-black text-xl tracking-widest !min-h-0 !py-2 !w-40 bg-white shadow-xs"
              required
            />
          </div>
          {endOtpError && (
            <p className="text-[11px] font-bold text-rose-700 mt-1">{endOtpError}</p>
          )}
        </div>

        {/* Optional notes */}
        <div className="space-y-1">
          <label className="text-xs font-semibold text-[#526353] block">
            Driver Note / Remarks (Optional):
          </label>
          <input
            type="text"
            placeholder="e.g. Paid in full, customer gave ₹50 extra tip"
            className="input-field !min-h-0 !py-1.5 !px-2.5 text-xs"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {/* Confirm and Submit Button */}
        <div className="pt-2">
          <button
            type="button"
            id="btn-confirm-payment-complete"
            disabled={loading || amount <= 0 || endOtp.length < 4}
            onClick={() => {
              if (endOtp.length < 4) {
                setEndOtpError('Please enter 4-digit End OTP')
                return
              }
              onConfirmComplete({
                method,
                amount,
                notes: notes.trim(),
                driverUpiId: method === 'upi' ? effectiveUpi : undefined,
                endOtp,
              })
            }}
            className="btn-brand w-full py-3 text-xs font-bold flex items-center justify-center gap-2"
          >
            {loading ? (
              <div className="w-4 h-4 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
            ) : (
              <>
                <CheckCircle2 size={16} />
                <span>Verify End OTP & Finish Ride</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function DriverBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user, driverDoc } = useAuth()
  const { documents } = useDriverDocuments(user?.uid)
  const { booking, loading } = useBooking(id)
  const [privateDetails, setPrivateDetails] = useState<BookingPrivate | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [showDirectCancelModal, setShowDirectCancelModal] = useState(false)
  const [directCancelReason, setDirectCancelReason] = useState('')
  const [activeCancelRequest, setActiveCancelRequest] = useState<CancelRequest | null>(null)
  const [showStartModal, setShowStartModal] = useState(false)
  const [showCompletePaymentModal, setShowCompletePaymentModal] = useState(false)
  const [ownerUser, setOwnerUser] = useState<UserDoc | null>(null)
  const [showReassignNextTripModal, setShowReassignNextTripModal] = useState(false)
  const [reassigning, setReassigning] = useState(false)

  const { bookings: driverAllBookings } = useDriverBookings(user?.uid)

  const currentTripEndMs = booking
    ? booking.estimatedEndDatetime
      ? new Date(booking.estimatedEndDatetime).getTime()
      : booking.endDatetime
        ? new Date(booking.endDatetime).getTime()
        : calculateEstimatedEndDatetime(booking)
          ? new Date(calculateEstimatedEndDatetime(booking)).getTime()
          : 0
    : 0

  const nextTrip = useMemo(() => {
    if (!booking || !driverAllBookings?.length) return null
    const upcoming = driverAllBookings
      .filter((b) => {
        if (b.id === booking.id) return false
        if (b.status !== 'booked') return false
        const bStartMs = parsePickupDateTime(b.date, b.time, b.startDatetime)?.getTime() || 0
        return bStartMs >= currentTripEndMs - 60 * 60 * 1000
      })
      .sort((a, b) => {
        const aStart = parsePickupDateTime(a.date, a.time, a.startDatetime)?.getTime() || 0
        const bStart = parsePickupDateTime(b.date, b.time, b.startDatetime)?.getTime() || 0
        return aStart - bStart
      })
    return upcoming[0] || null
  }, [booking, driverAllBookings, currentTripEndMs])

  const nextTripStartMs = nextTrip
    ? parsePickupDateTime(nextTrip.date, nextTrip.time, nextTrip.startDatetime)?.getTime() || 0
    : 0

  const nowMs = Date.now()
  const effectiveCurrentEndMs = Math.max(nowMs, currentTripEndMs)
  const bufferRemainingMinutes = nextTripStartMs
    ? Math.round((nextTripStartMs - effectiveCurrentEndMs) / (60 * 1000))
    : null

  const isTripRunningLate =
    (booking?.status === 'started' || booking?.status === 'booked') &&
    nextTrip !== null &&
    (nowMs > currentTripEndMs || (bufferRemainingMinutes !== null && bufferRemainingMinutes < 60))

  const handleConfirmReassignNextTrip = async () => {
    if (!nextTrip || !booking) return
    setReassigning(true)
    try {
      await reassignDelayedNextTrip(
        nextTrip.id,
        booking.id,
        `Current trip #${booking.id} running late`,
        user?.uid
      )
      toast.success(`Trip #${nextTrip.id} successfully reassigned for other drivers.`)
      setShowReassignNextTripModal(false)
    } catch (err: any) {
      toast.error(err.message || 'Failed to reassign next trip.')
    } finally {
      setReassigning(false)
    }
  }



  const countdown = useRideCountdown(
    booking?.date || '',
    booking?.time,
    booking?.status,
    booking?.startDatetime
  )

  const remainingHours = booking
    ? getRemainingHours(booking.date, booking.time, booking.startDatetime)
    : null
  const isDirectCancelAllowed = remainingHours !== null ? remainingHours > 5 : false

  const isCancelledByThisDriver = Boolean(
    booking &&
    user?.uid &&
    (
      (booking.driverId !== user.uid && (
        booking.reopenedFromDriver === user.uid ||
        booking.excludedDriverIds?.includes(user.uid) ||
        (booking.cancelledBy === 'driver' && booking.cancelledById === user.uid)
      )) ||
      (booking.status === 'cancelled' &&
        booking.cancelledBy === 'driver' &&
        (booking.cancelledById === user.uid ||
          booking.reopenedFromDriver === user.uid ||
          booking.excludedDriverIds?.includes(user.uid)))
    )
  )

  const effectiveStatus = isCancelledByThisDriver ? 'cancelled' : booking?.status
  const effectiveCancelledBy = isCancelledByThisDriver ? 'driver' : booking?.cancelledBy

  // GPS & Live Tracking
  const isActiveRide = Boolean(
    booking &&
    ['booked', 'driver_arrived', 'start_pending', 'started', 'complete_pending'].includes(booking.status) &&
    booking.driverId === user?.uid &&
    !isCancelledByThisDriver
  )

  const gpsState = useDriverGps(isActiveRide)

  useEffect(() => {
    if (isActiveRide && id) {
      gpsTrackingService.startTracking(id)
    } else {
      gpsTrackingService.stopTracking()
    }
    return () => {
      gpsTrackingService.stopTracking()
    }
  }, [isActiveRide, id])

  useEffect(() => {
    if (gpsState.lat != null && gpsState.lng != null) {
      gpsTrackingService.updateCoordinates({
        lat: gpsState.lat,
        lng: gpsState.lng,
        accuracy: gpsState.accuracy,
        heading: gpsState.heading,
        speed: gpsState.speed,
        timestamp: gpsState.timestamp || Date.now(),
      })
    }
  }, [gpsState.lat, gpsState.lng, gpsState.accuracy, gpsState.heading, gpsState.speed, gpsState.timestamp])

  useEffect(() => {
    if (isActiveRide && (gpsState.error || gpsState.isStale)) {
      gpsTrackingService.playLocationRequiredAlert()
    }
  }, [isActiveRide, gpsState.error, gpsState.isStale])

  const distanceToPickup =
    gpsState.lat != null && gpsState.lng != null && booking?.pickup?.lat != null && booking?.pickup?.lng != null
      ? haversineDistanceM(gpsState.lat, gpsState.lng, booking.pickup.lat, booking.pickup.lng)
      : null

  const targetDestPoint =
    booking?.tripType === 'round_trip' || booking?.subTripMode === 'round_trip'
      ? booking?.pickup
      : (booking?.drop || booking?.pickup)

  const distanceToDestination =
    gpsState.lat != null && gpsState.lng != null && targetDestPoint?.lat != null && targetDestPoint?.lng != null
      ? haversineDistanceM(gpsState.lat, gpsState.lng, targetDestPoint.lat, targetDestPoint.lng)
      : null

  const handleConfirmArrival = async () => {
    if (!id || gpsState.lat == null || gpsState.lng == null) {
      toast.error('GPS location required to confirm arrival.')
      return
    }
    setActionLoading(true)
    try {
      const res = await confirmArrival(id, gpsState.lat, gpsState.lng, gpsState.accuracy)
      if (!res.success) {
        toast.error(res.message || 'Could not confirm arrival. Must be within 150m of pickup.')
        return
      }
      toast.success('Arrival confirmed! Slide to Start Trip when customer is ready.')
    } catch (err: any) {
      toast.error(err.message || 'Error confirming arrival')
    } finally {
      setActionLoading(false)
    }
  }

  const handleSlideToStartTrip = async () => {
    if (!id || gpsState.lat == null || gpsState.lng == null) {
      toast.error('GPS location required to start trip.')
      return
    }
    setActionLoading(true)
    try {
      const res = await requestStartOtp(id, gpsState.lat, gpsState.lng, gpsState.accuracy)
      if (!res.success) {
        toast.error(res.message || 'Could not generate Start OTP. Must be within 150m of pickup.')
        return
      }
      toast.success('Start OTP generated! Ask customer for their code.')
      setShowStartModal(true)
    } catch (err: any) {
      toast.error(err.message || 'Error starting trip')
    } finally {
      setActionLoading(false)
    }
  }

  const handleSlideToCompleteTrip = async () => {
    if (!id || gpsState.lat == null || gpsState.lng == null) {
      toast.error('GPS location required to complete trip.')
      return
    }
    setActionLoading(true)
    try {
      const res = await requestCompleteOtp(id, gpsState.lat, gpsState.lng, gpsState.accuracy)
      if (!res.success) {
        toast.error(res.message || 'Could not complete trip. Must be within 150m of destination.')
        return
      }
      toast.success('End OTP generated! Collect payment and enter code.')
      setShowCompletePaymentModal(true)
    } catch (err: any) {
      toast.error(err.message || 'Error completing trip')
    } finally {
      setActionLoading(false)
    }
  }

  useEffect(() => {
    if (booking?.ownerId) {
      fetchSupabaseUser(booking.ownerId).then(setOwnerUser)
    }
  }, [booking?.ownerId])

  useEffect(() => {
    if (booking?.id && booking.driverId === user?.uid && !isCancelledByThisDriver) {
      getBookingPrivate(booking.id).then(setPrivateDetails)
    } else {
      setPrivateDetails(null)
    }
  }, [booking?.id, booking?.driverId, user?.uid, isCancelledByThisDriver])

  useEffect(() => {
    if (booking?.id && (booking.status === 'cancel_requested' || booking.status === 'booked')) {
      fetchActiveCancelRequestForBooking(booking.id).then(setActiveCancelRequest)
    }
  }, [booking?.id, booking?.status])

  const [mapFocusTrigger, setMapFocusTrigger] = useState(0)

  const handleShowInAppNavigation = () => {
    setMapFocusTrigger((prev) => prev + 1)
    const el = document.getElementById('driver-live-map-section')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.classList.add('ring-4', 'ring-[#daf83c]', 'transition-all', 'duration-500')
      setTimeout(() => {
        el.classList.remove('ring-4', 'ring-[#daf83c]')
      }, 1800)
    }
  }

  const getPickupMapsUrl = () => {
    const lat = booking?.pickup?.lat
    const lng = booking?.pickup?.lng
    const address = privateDetails?.pickupAddress || booking?.pickup?.address || booking?.pickupArea
    const city = booking?.city || ''

    if (lat && lng && (lat !== 0 || lng !== 0)) {
      return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    } else if (address) {
      const fullQuery = city && !address.toLowerCase().includes(city.toLowerCase())
        ? `${address}, ${city}`
        : address
      return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fullQuery)}`
    }
    return ''
  }

  const getDropoffMapsUrl = () => {
    const isReturn = booking?.tripType === 'round_trip' || booking?.subTripMode === 'round_trip'
    const targetPoint = isReturn ? booking?.pickup : booking?.drop
    const lat = targetPoint?.lat
    const lng = targetPoint?.lng
    const address = isReturn
      ? (privateDetails?.pickupAddress || booking?.pickup?.address || booking?.pickupArea)
      : (privateDetails?.dropoffAddress || booking?.drop?.address || booking?.dropoffArea)
    const city = booking?.city || ''

    if (lat && lng && (lat !== 0 || lng !== 0)) {
      return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    } else if (address) {
      const fullQuery = city && !address.toLowerCase().includes(city.toLowerCase())
        ? `${address}, ${city}`
        : address
      return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(fullQuery)}`
    }
    return ''
  }

  const activeExternalMapsUrl = ['started', 'complete_pending'].includes(booking?.status || '')
    ? getDropoffMapsUrl()
    : getPickupMapsUrl()

  const handleGetDirectionsToPickup = () => {
    const url = getPickupMapsUrl()
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer')
    } else {
      toast.error('Pickup location address is unavailable.')
    }
  }

  const handleGetDirectionsToDropoff = () => {
    const url = getDropoffMapsUrl()
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer')
    } else {
      toast.error('Destination location address is unavailable.')
    }
  }

  const handleInitiateStartRide = async () => {
    if (!id) return
    setShowStartModal(true)
    try {
      await requestStartRideOtp(id)
    } catch (err) {
      console.warn('requestStartRideOtp error:', err)
    }
  }

  const handleVerifyStartRide = async (enteredOtp: string) => {
    if (!id) return
    setActionLoading(true)
    try {
      const res = await verifyStartRideOtp(id, enteredOtp)
      if (!res.success) {
        toast.error(res.message || 'Invalid Start OTP')
        return
      }
      toast.success('Start OTP verified! Ride started.')
      setShowStartModal(false)
    } catch (err: any) {
      toast.error(err.message || 'Error verifying Start OTP')
    } finally {
      setActionLoading(false)
    }
  }

  const handleInitiateCompleteRide = async () => {
    if (!id) return
    setShowCompletePaymentModal(true)
    try {
      await requestCompleteRideOtp(id)
    } catch (err) {
      console.warn('requestCompleteRideOtp error:', err)
    }
  }

  const handleDirectCancellation = async (reason: string) => {
    if (!id) return
    setActionLoading(true)
    try {
      await cancelDriverBookingDirect(id, reason, user?.uid)
      toast.success('Ride cancelled. Booking re-opened for reassignment.')
      setShowDirectCancelModal(false)
      window.location.reload()
    } catch (err: any) {
      toast.error(err.message || T.errorGeneric)
    } finally {
      setActionLoading(false)
    }
  }

  const handleRequestCancellation = async (reason: string) => {
    if (!id) return
    setActionLoading(true)
    try {
      await requestDriverCancellation(id, reason, user?.uid)
      toast.success('Cancellation request submitted. Waiting for owner approval.')
      setShowCancelModal(false)
      fetchActiveCancelRequestForBooking(id).then(setActiveCancelRequest)
    } catch (err: any) {
      toast.error(err.message || T.errorGeneric)
    } finally {
      setActionLoading(false)
    }
  }

  const handleCompleteWithPayment = async (settlement: {
    method: 'cash' | 'upi'
    amount: number
    notes?: string
    driverUpiId?: string
    endOtp: string
  }) => {
    if (!id || !booking) return
    setActionLoading(true)
    try {
      const res = await verifyCompleteRideOtp(id, settlement.endOtp, {
        method: settlement.method,
        amount: settlement.amount,
        notes: settlement.notes,
        driverUpiId: settlement.driverUpiId,
      })

      if (!res.success) {
        toast.error(res.message || 'Invalid End OTP')
        return
      }

      // Record platform fee due after trip completion & notify driver
      if (user?.uid) {
        const driverFee =
          (booking.fareSummary as any)?.driverFee ??
          Math.round(((booking.fareSummary as any)?.driverBase || booking.driverPay) * 0.03)
        const feePercent = Number((booking.fareSummary as any)?.driverFeePercent ?? 3)

        if (driverFee > 0) {
          await recordTripPlatformFee(user.uid, id, driverFee, feePercent)
        }

        if (booking.paymentMode !== 'mode_b_cash' && booking.driverPay > 0) {
          await settleDriverPayout(user.uid, id, booking.driverPay)
        }

        if (driverFee > 0) {
          toast.success(
            `Trip completed! Please pay ₹${driverFee} platform fee in Earnings & Wallet before accepting your next ride.`
          )
        } else {
          toast.success('End OTP verified! Ride completed.')
        }
      } else {
        toast.success('End OTP verified! Payment recorded & ride completed.')
      }

      setShowCompletePaymentModal(false)
    } catch (err: any) {
      toast.error(err?.message || T.errorGeneric)
    } finally {
      setActionLoading(false)
    }
  }

  const handleAcknowledge = async (extId: string) => {
    if (!id) return
    try {
      await acknowledgeExtension(id, extId)
      toast.success('Extension acknowledged!')
    } catch {
      toast.error(T.errorGeneric)
    }
  }

  if (loading) {
    return (
      <div className="page">
        <Header title="Ride Details" showBack />
        <div className="page-content px-4 py-20 flex flex-col items-center justify-center text-center">
          <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
          <p className="text-sm font-bold text-[#142216]">Loading ride details…</p>
          <p className="text-xs text-[#526353] mt-1">Please wait while we retrieve the booking information</p>
        </div>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="page">
        <Header title="Ride Details" showBack />
        <div className="page-content flex items-center justify-center py-20 px-4">
          <div className="glass p-6 text-center">
            <p className="text-[#526353]">Booking not found.</p>
          </div>
        </div>
      </div>
    )
  }

  const isRoundTrip = booking.subTripMode === 'round_trip' || booking.tripType === 'round_trip'
  const isOneWay = !isRoundTrip
  const isLongTrip =
    booking.tripType === 'long' ||
    booking.tripType === 'round_trip' ||
    (Boolean(booking.durationDays) && (booking.durationDays || 1) > 1) ||
    Boolean(booking.ratePerDay && booking.ratePerDay >= 1500)
  const isLocal = !isLongTrip
  const route = getTripRouteDetails(booking, privateDetails)
  const dateStr = new Date(`${booking.date}T${booking.time}`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

  const endDateStr = booking.endDatetime
    ? new Date(booking.endDatetime).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
    : null

  const unacknowledgedExt = (booking.extensions || []).find((e) => !e.acknowledgedByDriver)

  return (
    <div className="page">
      <Header title="Ride Details" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        {/* Status Header with Trip Type and Extended Badge */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {computeBookingPriority(booking) === 'urgent' && (
              <span className="badge text-[10px] bg-red-700 text-white font-black uppercase tracking-wide border-red-800 shadow-xs flex items-center gap-1 animate-pulse">
                <Flame size={10} className="fill-white" />
                URGENT
              </span>
            )}
            {computeBookingPriority(booking) === 'high' && (
              <span className="badge text-[10px] bg-rose-600 text-white font-black uppercase tracking-wide border-rose-700 shadow-xs flex items-center gap-1 animate-pulse">
                <Flame size={10} className="fill-white" />
                HIGH PRIORITY
              </span>
            )}
            {computeBookingPriority(booking) === 'normal' && (
              <span className="badge text-[10px] bg-slate-100 text-slate-700 border border-slate-300 font-bold shadow-2xs">
                Normal
              </span>
            )}
            <StatusBadge
              status={effectiveStatus || booking.status}
              cancelledBy={effectiveCancelledBy || booking.cancelledBy}
              viewerRole="driver"
            />
            <span className="badge badge-open text-[10px] flex items-center gap-1">
              {isRoundTrip ? <ArrowRightLeft size={10} /> : <Compass size={10} />}
              <span>{isRoundTrip ? (isLongTrip ? 'Long Round Trip' : 'Local Round Trip') : (isLongTrip ? 'Long One Way' : 'One Way')}</span>
            </span>
            <span className="badge text-[10px] bg-white/80 text-[#142216] border-white shadow-2xs font-bold">
              {booking.boardType === 't_board' ? 'T Board' : 'Own Board'}
            </span>
            <span className="badge text-[10px] bg-lime-100 text-[#15220f] border-lime-300 font-bold">
              {isLongTrip ? 'Long Trip' : 'Local'}
            </span>
            {booking.isExtended && (
              <span className="badge badge-completed text-[10px] animate-pulse">
                {T.tripExtended}
              </span>
            )}
          </div>
          <p className="text-xs text-[#526353] font-mono">ID: #{booking.id}</p>
        </div>

        {/* Live Pickup Countdown Banner for Driver - Only before trip starts */}
        {!['started', 'complete_pending', 'completed', 'cancelled'].includes(effectiveStatus || '') && !['started', 'complete_pending', 'completed', 'cancelled'].includes(booking.status || '') && !isCancelledByThisDriver && (
          <RidePickupTimerWidget
            date={booking.date}
            time={booking.time}
            status={booking.status}
            startDatetime={booking.startDatetime}
            className="w-full"
            isNight={isBookingNightPickup(booking)}
            isHighPriority={computeBookingPriority(booking) !== 'normal'}
          />
        )}

        {/* You Cancelled This Ride Banner */}
        {isCancelledByThisDriver && (
          <div className="glass !p-4 border-rose-300 bg-rose-50/80 text-rose-950 space-y-1.5 rounded-2xl shadow-xs">
            <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
              <XCircle size={16} />
              <span>You Cancelled This Ride</span>
            </div>
            <p className="text-xs text-rose-900 leading-relaxed">
              You previously cancelled this trip.
            </p>
          </div>
        )}

        {/* Booking Cancellation Banner for Driver */}
        {effectiveStatus === 'cancelled' && !isCancelledByThisDriver && (
          <div className="glass !p-4 border-rose-300/80 bg-rose-500/10 text-xs rounded-2xl shadow-xs space-y-1">
            <div className="flex items-center gap-2">
              <XCircle size={16} className="text-rose-600 shrink-0" />
              <span className="font-bold text-sm text-rose-950">
                Cancelled by the Owner
              </span>
            </div>
            <p className="text-rose-800 text-[11px] leading-relaxed">
              The car owner cancelled this booking.
            </p>
          </div>
        )}

        {/* Cancellation Pending Banner for Driver */}
        {booking.status === 'cancel_requested' && (
          <div className="glass !p-4 border-amber-400/80 bg-gradient-to-r from-amber-50/90 to-yellow-50/80 shadow-md space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-950 flex items-center gap-2">
                <Clock size={16} className="text-amber-700 animate-spin" />
                <span>Waiting for owner approval</span>
              </span>
              <span className="badge text-[10px] bg-amber-200 text-amber-900 border-amber-300 font-bold">
                Pending Review
              </span>
            </div>
            <p className="text-xs text-[#526353] leading-relaxed">
              You submitted a cancellation request for this trip. The car owner has been notified and must approve or decline before the trip is unassigned.
            </p>
            {activeCancelRequest?.reason && (
              <div className="p-2.5 rounded-xl bg-white/90 border border-amber-200 text-xs">
                <span className="font-bold text-[#142216]">Your Reason: </span>
                <span className="italic text-[#526353]">"{activeCancelRequest.reason}"</span>
              </div>
            )}
          </div>
        )}

        {/* Real-Time Extension Notification Banner for Driver */}
        {booking.isExtended && unacknowledgedExt && (
          <div className="glass !p-3.5 border-lime-400 shadow-md animate-in fade-in duration-200 bg-lime-500/10">
            <div className="flex items-center gap-2 mb-1.5">
              <Sparkles size={16} className="text-[#84cc16]" />
              <p className="text-xs font-bold text-[#142216]">Trip Has Been Extended!</p>
            </div>
            <p className="text-xs text-[#354833] leading-relaxed mb-3">
              The customer extended the return date to{' '}
              <span className="font-bold">
                {new Date(unacknowledgedExt.newEnd).toLocaleDateString('en-IN', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              . You earn an extra{' '}
              <span className="font-bold text-[#2b3e02]">
                +{PRICING.currency}{unacknowledgedExt.extraDriverPay}
              </span>
              .
            </p>
            <button
              type="button"
              onClick={() => handleAcknowledge(unacknowledgedExt.id)}
              className="btn-brand !py-2 text-xs font-bold w-full"
            >
              Acknowledge New Schedule
            </button>
          </div>
        )}

        {/* Real-Time Owner Modifications Banner for Driver */}
        {booking.lastModifiedByOwnerAt && (
          <div className="glass !p-3.5 border-amber-400/80 shadow-md animate-in fade-in duration-200 bg-amber-500/10">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <span className="text-base">📝</span>
                <p className="text-xs font-bold text-[#142216]">Trip Details Updated by Owner</p>
              </div>
              <span className="text-[10px] text-[#526353] font-medium">
                {formatDateTime12h(booking.lastModifiedByOwnerAt)}
              </span>
            </div>
            <p className="text-xs text-[#354833] leading-relaxed mb-2">
              The car owner has modified trip details. Please review the updated schedule and requirements:
            </p>
            {booking.lastModifiedChanges && booking.lastModifiedChanges.length > 0 && (
              <ul className="space-y-1 bg-white/90 p-2.5 rounded-xl border border-amber-200/80 text-xs">
                {booking.lastModifiedChanges.map((change, idx) => (
                  <li key={idx} className="flex items-center gap-1.5 text-[#142216]">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span className="font-medium">{change}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Route Card */}
        <div className="glass space-y-3">
          <div className="flex gap-3">
            <div className="flex flex-col items-center gap-1 pt-1">
              <div className="w-3 h-3 rounded-full bg-[#daf83c] border border-white shadow-xs" />
              <div className="w-0.5 flex-1 bg-white/70 my-0.5" />
              {route.isLongRoundTrip && (
                <>
                  <div className="w-3 h-3 rounded-full bg-blue-500 border border-white shadow-xs" />
                  <div className="w-0.5 flex-1 bg-white/70 my-0.5" />
                </>
              )}
              <div className="w-3 h-3 rounded-full bg-emerald-600 border border-white shadow-xs" />
            </div>
            <div className="flex-1 space-y-3">
              {/* 1. Pickup Location */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-[#526353] font-medium mb-0.5">Pickup Location</p>
                  <p className="text-[#142216] font-semibold text-sm">
                    {isCancelledByThisDriver
                      ? (booking.pickupArea || booking.city)
                      : route.pickupAddress}
                  </p>
                  {!isCancelledByThisDriver && privateDetails?.landmark && (
                    <p className="text-[11px] text-[#6e806f] mt-0.5">
                      Landmark: {privateDetails.landmark}
                    </p>
                  )}
                </div>
                {!isCancelledByThisDriver && (
                  <button
                    type="button"
                    id="btn-pickup-route-directions"
                    onClick={isActiveRide ? handleShowInAppNavigation : handleGetDirectionsToPickup}
                    className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#daf83c]/35 hover:bg-[#daf83c]/60 border border-[#84cc16]/50 text-[#142216] text-[11px] font-bold cursor-pointer transition-all shadow-2xs"
                    title={isActiveRide ? 'View in-app route to owner' : 'Get exact directions to owner'}
                  >
                    <Navigation size={12} className="text-[#2b3e02]" />
                    <span>{isActiveRide ? 'In-App Route' : 'Directions'}</span>
                  </button>
                )}
              </div>

              {/* 2. Reaching Location (For Long Round Trip) */}
              {route.isLongRoundTrip && (
                <div className="flex items-start justify-between gap-2 pt-2 border-t border-white/40">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-blue-700 font-bold mb-0.5">Reaching Location</p>
                    <p className="text-[#142216] font-semibold text-sm">
                      {isCancelledByThisDriver
                        ? (route.reachingArea || booking.dropoffArea || booking.city)
                        : route.reachingLocation}
                    </p>
                  </div>
                  {!isCancelledByThisDriver && (
                    <button
                      type="button"
                      id="btn-reaching-route-directions"
                      onClick={() => {
                        const query = encodeURIComponent(route.reachingLocation)
                        window.open(`https://www.google.com/maps/search/?api=1&query=${query}`, '_blank', 'noopener,noreferrer')
                      }}
                      className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-900 text-[11px] font-bold cursor-pointer transition-all shadow-2xs"
                      title="Get directions to reaching destination"
                    >
                      <Navigation size={12} className="text-blue-700" />
                      <span>Directions</span>
                    </button>
                  )}
                </div>
              )}

              {/* 3. Final Return Drop-off (for Long Round Trip) OR Destination */}
              <div className={route.isLongRoundTrip ? 'pt-2 border-t border-white/40' : ''}>
                <p className="text-xs text-[#526353] font-medium mb-0.5">
                  {route.isLongRoundTrip
                    ? 'Final Return Drop-off'
                    : isRoundTrip
                      ? 'Return / Destination'
                      : T.dropoffAddress}
                </p>
                <p className="text-[#142216] font-semibold text-sm">
                  {isCancelledByThisDriver
                    ? (route.isLongRoundTrip
                      ? `Return to ${booking.pickupArea || booking.city}`
                      : isRoundTrip
                        ? 'Return to pickup area'
                        : booking.dropoffArea || booking.city)
                    : (route.isLongRoundTrip
                      ? route.finalReturnDropoff
                      : isRoundTrip
                        ? 'Return to pickup location'
                        : privateDetails?.dropoffAddress || booking.dropoffArea)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* One-Way Return Transport Notice for Driver */}
        {isOneWay && (
          <div
            id="driver-return-transport-banner"
            className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-300/80 space-y-1"
          >
            <div className="flex items-center gap-1.5 text-[#142216] font-bold text-xs">
              <Bus size={15} className="text-amber-700 shrink-0" />
              <span>One-Way Trip: Return Transport Notice</span>
            </div>
            <p className="text-[11px] text-[#526353] leading-relaxed">
              Once you complete the drop-off at the destination, the vehicle owner is responsible for booking or arranging your return transport back home at their own expense (not included in the trip fare).
            </p>
          </div>
        )}

        {/* Schedule & Car Specifications */}
        <div className="glass space-y-2.5">
          <div className="flex justify-between items-center text-sm py-1 border-b border-white/50">
            <span className="text-[#526353] flex items-center gap-1">
              <Calendar size={13} />
              <span>Start Date & Time</span>
            </span>
            <span className="text-[#142216] font-semibold">
              {formatDate(booking.date)} · {formatTime12h(booking.time)}
            </span>
          </div>

          {/* Return Date & Time shown ONLY for Long (outstation) round trips */}
          {isRoundTrip && isLongTrip && (booking.endDatetime || endDateStr) && (
            <div className="flex justify-between items-center text-sm py-1 border-b border-white/50">
              <span className="text-[#526353] flex items-center gap-1">
                <Clock size={13} />
                <span>Return Date & Time</span>
              </span>
              <span className="text-[#142216] font-semibold">
                {formatDateTime12h(booking.endDatetime)}
              </span>
            </div>
          )}

          <div className="flex justify-between items-center text-sm py-1 border-b border-white/50">
            <span className="text-[#526353]">Duration</span>
            <span className="text-[#142216] font-semibold">
              {isRoundTrip
                ? isLongTrip
                  ? `${booking.durationDays || 1} Days`
                  : '12 Hours (1 Day Local Duty)'
                : `${booking.durationHours || 2} Hours`}
            </span>
          </div>

          <div className="flex justify-between items-center text-sm py-1.5">
            <span className="text-[#526353] flex items-center gap-2">
              <img
                src={getCarImage(booking.car?.type || booking.carType)}
                alt="Car"
                className="w-8 h-5 object-contain"
                loading="lazy"
              />
              <span>Car Details</span>
            </span>
            <span className="text-[#142216] font-semibold capitalize text-right">
              {booking.car?.name || booking.carType} · {booking.car?.fuelType || 'Petrol'} ·{' '}
              {booking.transmission}
            </span>
          </div>

          {booking.notes && !isCancelledByThisDriver && (
            <div className="flex justify-between text-xs py-1 border-t border-white/50 pt-2">
              <span className="text-[#526353]">{T.notes}:</span>
              <span className="text-[#142216] font-medium text-right max-w-[65%]">
                {booking.notes}
              </span>
            </div>
          )}
        </div>

        {/* Customer & Vehicle Owner Profile Card */}
        <div className="glass !p-4 space-y-3 border-emerald-400/40 shadow-md">
          <div className="flex items-center justify-between border-b border-white/60 pb-2.5">
            <span className="text-xs text-[#526353] font-bold flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-emerald-700" />
              <span>Vehicle Owner & Customer</span>
            </span>
            <span className="badge badge-completed text-[10px] font-bold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
              <span>Verified Customer</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              {ownerUser?.avatarUrl ? (
                <img
                  src={ownerUser.avatarUrl}
                  alt={booking.ownerName}
                  className="w-12 h-12 rounded-2xl object-cover border-2 border-white shadow-xs"
                />
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-[#15220f] text-[#daf83c] flex items-center justify-center font-bold text-base shadow-xs">
                  {booking.ownerName.charAt(0).toUpperCase()}
                </div>
              )}
              <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#84cc16] border-2 border-white" />
            </div>

            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-bold text-[#142216] truncate">
                {ownerUser?.name || booking.ownerName}
              </h3>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                {/* Essential Rating */}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[10px] font-bold">
                  <Star size={10} className="fill-amber-500 text-amber-500" />
                  <span>5.0</span>
                  <span className="text-[10px] text-[#526353] font-normal">
                    Owner Rating
                  </span>
                </span>
                <span className="text-[10px] text-[#526353]">
                  📍 {ownerUser?.city || booking.city}
                </span>
              </div>
            </div>
          </div>

          {/* Direct Phone & Contact Details */}
          {(privateDetails?.ownerPhone || booking.ownerPhone) && !isCancelledByThisDriver && (
            <div className="p-2.5 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-emerald-600/15 border border-emerald-600/30 text-emerald-800 flex items-center justify-center">
                  <Phone size={13} />
                </div>
                <div>
                  <p className="text-[10px] text-[#526353]">Owner Contact Phone</p>
                  <p className="text-xs font-bold text-[#142216]">
                    {formatPhoneDisplay(privateDetails?.ownerPhone || booking.ownerPhone)}
                  </p>
                </div>
              </div>

              <a
                href={toTelHref(privateDetails?.ownerPhone || booking.ownerPhone)}
                className="btn-brand !w-auto !py-1.5 !px-3 text-xs font-bold flex items-center gap-1 shadow-xs"
              >
                <Phone size={12} />
                <span>Call Owner</span>
              </a>
            </div>
          )}
        </div>

        {/* Earnings Card */}
        {(() => {
          const fs = booking.fareSummary as any
          const isLocal = booking.tripType === 'local'
          const durationH = booking.durationHours || 1
          const ratePerDay = booking.ratePerDay || (isLocal ? 1300 : 1500)
          const driverBase =
            fs?.driverBase ||
            (isLocal ? Math.round((durationH * ratePerDay) / 12) : ratePerDay * (booking.days || 1))
          const driverFeePercent = fs?.driverFeePercent || 3
          const driverFee =
            fs?.driverFee != null
              ? fs.driverFee
              : Math.max(10, Math.round(driverBase * (driverFeePercent / 100)))
          const isOvernightRoundTrip = Boolean(fs?.isOvernightRoundTrip)
          const hasNight = !isOvernightRoundTrip && (Number(fs?.nightAllowance ?? 0) > 0 || (Boolean(fs?.isNightPickup) && fs?.nightAllowance !== 0))
          const nightAllowance = hasNight
            ? Number(fs?.nightAllowance ?? (booking.tripType === 'long' || booking.tripType === 'round_trip' ? 500 : 200))
            : 0
          const netEarnings =
            fs?.driverFee != null && fs?.driverPay != null
              ? fs.driverPay
              : driverBase - driverFee + nightAllowance

          return (
            <div className="glass space-y-2.5">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs text-[#526353] font-medium">{T.earning}</p>
                  <p className="text-3xl font-extrabold text-[#142216]">
                    {PRICING.currency}
                    {netEarnings}
                  </p>
                </div>
                <span className="badge badge-completed text-xs font-bold">
                  {booking.paymentMode === 'mode_b_cash' ? '💵 Cash Ride' : '📱 Direct Payout'}
                </span>
              </div>

              {/* Detailed Itemized Payout */}
              <div className="pt-2 border-t border-white/60 space-y-1 text-xs">
                <div className="flex items-center justify-between text-stone-600">
                  <span>Base Driving Fare:</span>
                  <span className="font-semibold text-stone-900">
                    ₹{driverBase}
                  </span>
                </div>

                <div className="flex items-center justify-between text-rose-700">
                  <span>Platform Service Fee ({driverFeePercent}%):</span>
                  <span className="font-semibold">
                    -₹{driverFee}
                  </span>
                </div>

                {hasNight && (
                  <div className="flex items-center justify-between text-amber-800 font-semibold">
                    <span className="flex items-center gap-1">
                      <Moon size={12} className="text-amber-600" />
                      Night Drive Allowance:
                    </span>
                    <span>
                      +₹{nightAllowance}
                    </span>
                  </div>
                )}
              </div>

              {/* Mode Guidance */}
              <div className="p-2.5 rounded-2xl bg-white/70 border border-white text-[11px] text-stone-700 leading-relaxed">
                {booking.paymentMode === 'mode_b_cash' ? (
                  <p>
                    <strong>(Cash):</strong> Collect full fare of{' '}
                    <strong>
                      ₹{driverBase + nightAllowance}
                    </strong>{' '}
                    in cash from vehicle owner. Platform fee of ₹
                    {driverFee}{' '}
                    is deducted from your in-app wallet.
                  </p>
                ) : (
                  <p>
                    <strong>(Escrow):</strong> Customer paid full amount online. Net payout of{' '}
                    <strong>₹{netEarnings}</strong> will be deposited to your account after drop confirmation.
                  </p>
                )}
              </div>
            </div>
          )
        })()}

        {/* Extension History (if modified) */}
        {booking.extensions && booking.extensions.length > 0 && (
          <div className="glass !p-4 space-y-2">
            <div className="flex items-center gap-1.5 border-b border-white/60 pb-2">
              <History size={14} className="text-[#84cc16]" />
              <h4 className="text-xs font-bold text-[#142216]">Extension History</h4>
            </div>
            {booking.extensions.map((ext, idx) => (
              <div key={ext.id || idx} className="text-xs text-[#526353] space-y-0.5">
                <div className="flex justify-between font-semibold text-[#142216]">
                  <span>Extension #{idx + 1}</span>
                  <span className="text-[#2b3e02]">+₹{ext.extraDriverPay}</span>
                </div>
                <p className="text-[11px]">
                  New End: {formatDateTime12h(ext.newEnd)}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Live In-App Navigation Map for Active Driver */}
        {isActiveRide && !isCancelledByThisDriver && booking.pickup && (
          <div id="driver-live-map-section" className="scroll-mt-4 transition-all duration-300">
            <DriverTripMap
              driverLat={gpsState.lat}
              driverLng={gpsState.lng}
              driverAccuracy={gpsState.accuracy}
              driverHeading={gpsState.heading}
              pickup={booking.pickup}
              drop={targetDestPoint}
              tripType={booking.tripType}
              status={booking.status}
              focusTrigger={mapFocusTrigger}
              externalMapsUrl={activeExternalMapsUrl}
            />
          </div>
        )}

        {/* Owner Directions & Location Card for Reaching Owner */}
        {booking.status === 'booked' && !isCancelledByThisDriver && (
          <div className="glass !p-4 space-y-3 border-emerald-400/50 shadow-md">
            <div className="flex items-center justify-between border-b border-white/60 pb-2">
              <span className="text-xs text-[#142216] font-bold flex items-center gap-1.5">
                <Navigation size={14} className="text-emerald-700" />
                <span>Reach Owner (Pickup Directions)</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-900 border border-emerald-400/40 text-[10px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                <span>En Route to Owner</span>
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div>
                <p className="text-[10px] text-[#526353] font-semibold">Exact Pickup Location</p>
                <p className="text-sm font-bold text-[#142216]">
                  {privateDetails ? privateDetails.pickupAddress : booking.pickupArea}
                </p>
              </div>

              {(privateDetails?.landmark || booking.pickup?.landmark) && (
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-950 border border-amber-300 text-xs font-medium">
                  <MapPin size={11} className="text-amber-700" />
                  <span>Landmark: {privateDetails?.landmark || booking.pickup?.landmark}</span>
                </div>
              )}

              {booking.notes && (
                <div className="p-2.5 rounded-xl bg-white/70 border border-white text-xs space-y-0.5 mt-1">
                  <p className="text-[10px] font-bold text-[#526353]">Directions / Note from Owner:</p>
                  <p className="text-[#142216] italic">"{booking.notes}"</p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                id="btn-reach-owner-directions"
                type="button"
                onClick={handleShowInAppNavigation}
                className="btn-brand !py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                title="View in-app route to owner"
              >
                <Navigation size={13} />
                <span>View In-App Route</span>
              </button>
              {(privateDetails?.ownerPhone || booking.ownerPhone) ? (
                <a
                  href={`tel:${privateDetails?.ownerPhone || booking.ownerPhone}`}
                  className="btn-liquid-glass !py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-white bg-white/80 shadow-xs"
                >
                  <Phone size={13} className="text-emerald-700" />
                  <span>Call Owner</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="btn-liquid-glass !py-2.5 text-xs font-bold opacity-60 cursor-not-allowed"
                >
                  No Phone
                </button>
              )}
            </div>

            <div className="text-center pt-0.5">
              <button
                type="button"
                onClick={handleGetDirectionsToPickup}
                className="text-[11px] text-emerald-800 underline font-semibold hover:text-emerald-950 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open in Google Maps (external voice navigation)</span>
                <ExternalLink size={10} />
              </button>
            </div>
          </div>
        )}

        {/* Action Capsule Buttons */}
        <div className="space-y-3 pt-1 pb-20">
          {/* Delay Warning & Next Trip Reassignment Banner */}
          {nextTrip && isTripRunningLate && (
            <div className="w-full rounded-2xl p-4 bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-400 text-amber-950 shadow-sm space-y-2.5 animate-in fade-in duration-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-black uppercase tracking-wide text-amber-900 text-[11px] flex items-center gap-1.5 flex-wrap">
                    <span>⚠️ Trip Running Late</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-extrabold">
                      {bufferRemainingMinutes !== null && bufferRemainingMinutes < 0
                        ? 'Schedule Overdue'
                        : `${bufferRemainingMinutes}m Buffer Left`}
                    </span>
                  </p>
                  <p className="text-xs text-amber-950 leading-relaxed">
                    Your current trip is running close to or past schedule. Your next scheduled trip <strong>#{nextTrip.id}</strong> ({nextTrip.pickupArea} ➔ {nextTrip.dropoffArea}) starts at <strong>{formatTime12h(nextTrip.time)}</strong>. Buffer remaining is under 1 hour. You can reassign the next trip so the customer is not delayed.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-amber-200">
                <span className="text-[11px] font-bold text-amber-800">
                  Reassign without cancellation penalty
                </span>
                <button
                  type="button"
                  id="btn-reassign-next-trip"
                  onClick={() => setShowReassignNextTripModal(true)}
                  className="px-3.5 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <RotateCcw size={13} />
                  <span>Reassign Next Trip</span>
                </button>
              </div>
            </div>
          )}

          {effectiveStatus === 'booked' && !isCancelledByThisDriver && (
            <>
              {/* Slide 1: Slide to Confirm Arrival */}
              <SlideToConfirm
                variant="arrival"
                label="Slide to Confirm Arrival"
                isLoading={actionLoading}
                isLocked={gpsState.lat == null || (distanceToPickup !== null && distanceToPickup > 150)}
                lockedReason={
                  gpsState.lat == null
                    ? 'Location required to confirm arrival. Please enable GPS.'
                    : distanceToPickup !== null
                      ? getProximityMessage(distanceToPickup, 150, 'arrival').message
                      : undefined
                }
                onConfirm={handleConfirmArrival}
              />

              {isDirectCancelAllowed ? (
                <div className="space-y-1">
                  <button
                    id="btn-driver-direct-cancel"
                    className="btn-danger w-full flex items-center justify-center gap-2 py-3.5"
                    disabled={actionLoading}
                    onClick={() => setShowDirectCancelModal(true)}
                  >
                    <X size={18} />
                    <span>Cancel Ride</span>
                  </button>
                  <p className="text-[11px] text-center text-[#6e806f]">
                    More than 5 hours remaining: you can cancel directly without owner approval.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">






                  <button
                    id="btn-driver-request-cancel"
                    className="btn-danger w-full flex items-center justify-center gap-2 py-3.5"
                    disabled={actionLoading}
                    onClick={() => setShowCancelModal(true)}
                  >
                    <X size={18} />
                    <span>Request Cancellation (Owner Approval)</span>
                  </button>
                  <p className="text-[11px] text-center text-amber-800 font-medium">
                    High Priority Ride cancellation requires car owner approval.
                  </p>
                </div>
              )}
            </>
          )}

          {booking.status === 'cancel_requested' && (
            <div className="space-y-2">
              <button
                id="btn-driver-cancel-disabled"
                className="btn-danger opacity-60 cursor-not-allowed w-full flex items-center justify-center gap-2 py-3"
                disabled
              >
                <Clock size={16} className="animate-spin" />
                <span>Waiting for owner approval</span>
              </button>
            </div>
          )}


          {effectiveStatus === 'driver_arrived' && !isCancelledByThisDriver && (
            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-blue-50/80 border border-blue-200 text-center">
                <span className="text-xs font-bold text-blue-900 flex items-center justify-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
                  Arrival Confirmed · Ready to Start
                </span>
                <p className="text-[11px] text-blue-700 mt-0.5">
                  Slide below when customer is onboard to generate the Start OTP.
                </p>
              </div>

              {/* Slide 2: Slide to Start Trip */}
              <SlideToConfirm
                variant="start"
                label="Slide to Start Trip"
                isLoading={actionLoading}
                isLocked={gpsState.lat == null || (distanceToPickup !== null && distanceToPickup > 150)}
                lockedReason={
                  gpsState.lat == null
                    ? 'Location required to start trip.'
                    : distanceToPickup !== null
                      ? getProximityMessage(distanceToPickup, 150, 'start').message
                      : undefined
                }
                onConfirm={handleSlideToStartTrip}
              />
            </div>
          )}

          {effectiveStatus === 'start_pending' && !isCancelledByThisDriver && (
            <div className="glass !p-4 rounded-3xl border-2 border-emerald-500 bg-emerald-50/50 space-y-3 text-center animate-in fade-in">
              <div className="flex items-center justify-center gap-2 text-emerald-950 font-bold text-xs">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                <span>Start OTP Generated · Waiting for Customer</span>
              </div>
              <p className="text-xs text-emerald-900">
                The 6-digit Start OTP is visible on <strong>{booking.ownerName}</strong>'s screen. Ask the customer and enter it to begin the trip.
              </p>
              <button
                type="button"
                id="btn-open-start-otp-modal"
                onClick={() => setShowStartModal(true)}
                className="btn-brand w-full py-3 text-xs font-bold flex items-center justify-center gap-2"
              >
                <Play size={16} />
                <span>Enter Start OTP</span>
              </button>
            </div>
          )}

          {booking.status === 'started' && (
            <>
              {booking.estimatedEndDatetime && new Date(booking.estimatedEndDatetime).getTime() < Date.now() && (
                <div className="w-full rounded-2xl p-3 bg-amber-500/15 border border-amber-400 text-amber-950 text-xs flex items-start gap-2.5 shadow-2xs">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold uppercase tracking-wide text-amber-900 text-[10px]">
                      Trip Running Past Estimated Arrival Time
                    </p>
                    <p className="text-[11px] text-amber-950 mt-0.5">
                      This trip has exceeded its estimated completion time ({formatTime12h(booking.estimatedEndDatetime)}). Any subsequent booked trips have been alerted.
                    </p>
                  </div>
                </div>
              )}

              {/* Navigation to Destination once ride has started */}
              <button
                id="btn-navigate-dropoff"
                type="button"
                onClick={handleShowInAppNavigation}
                className="btn-brand flex items-center justify-center gap-2 w-full py-3.5 text-xs font-bold shadow-xs cursor-pointer"
              >
                <Compass size={16} />
                <span>
                  {isRoundTrip
                    ? 'View In-App Return Route'
                    : 'View In-App Navigation Route'}
                </span>
                <Navigation size={14} />
              </button>

              <div className="text-center -mt-1 pb-1">
                <button
                  type="button"
                  onClick={handleGetDirectionsToDropoff}
                  className="text-[11px] text-emerald-800 underline font-semibold hover:text-emerald-950 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Open turn-by-turn in Google Maps</span>
                  <ExternalLink size={10} />
                </button>
              </div>


              {/* Slide 3: Slide to Complete Trip */}
              <SlideToConfirm
                variant="complete"
                label="Slide to Complete Trip"
                isLoading={actionLoading}
                isLocked={gpsState.lat == null || (distanceToDestination !== null && distanceToDestination > 150)}
                lockedReason={
                  gpsState.lat == null
                    ? 'Location required to complete trip.'
                    : distanceToDestination !== null
                      ? getProximityMessage(distanceToDestination, 150, 'completion').message
                      : undefined
                }
                onConfirm={handleSlideToCompleteTrip}
              />

            </>
          )}


          {effectiveStatus === 'complete_pending' && !isCancelledByThisDriver && (
            <div className="glass !p-4 rounded-3xl border-2 border-emerald-500 bg-emerald-50/50 space-y-3 text-center animate-in fade-in">
              <div className="flex items-center justify-center gap-2 text-emerald-950 font-bold text-xs">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                <span>End OTP Generated · Handover & Payment</span>
              </div>
              <p className="text-xs text-emerald-900">
                Vehicle handover in progress. Collect payment and ask customer for the End OTP.
              </p>
              <button
                type="button"
                id="btn-open-complete-modal"
                onClick={() => setShowCompletePaymentModal(true)}
                className="btn-brand w-full py-3 text-xs font-bold flex items-center justify-center gap-2"
              >
                <CheckCircle2 size={16} />
                <span>Enter End OTP & Collect Payment</span>
              </button>
            </div>
          )}

          {booking.status === 'completed' && (
            <div className="glass !p-4 space-y-3 border-emerald-400/50 shadow-md bg-emerald-500/10">
              <div className="flex items-center justify-between border-b border-white/60 pb-2">
                <span className="text-xs text-[#142216] font-bold flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-700" />
                  <span>Trip Completed & Payment Settled</span>
                </span>
                <span className="badge badge-completed text-[10px] font-bold">
                  {booking.paymentMethod === 'cash' ? '💵 Cash Collected' : '📱 UPI Received'}
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#526353]">Total Driver Earnings:</span>
                  <span className="font-extrabold text-base text-[#142216]">
                    ₹{booking.collectedAmount || booking.driverPay}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#526353]">Payment Method:</span>
                  <strong className="text-[#142216] capitalize">
                    {booking.paymentMethod === 'cash'
                      ? 'Direct Cash by Hand'
                      : `UPI Transfer (${booking.paymentSettlement?.driverUpiId || 'UPI'})`}
                  </strong>
                </div>
                {booking.collectedAt && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#526353]">Settlement Time:</span>
                    <span className="text-[#142216] font-medium">
                      {formatDateTime12h(booking.collectedAt)}
                    </span>
                  </div>
                )}
                {booking.paymentSettlement?.notes && (
                  <p className="text-[11px] text-[#526353] italic pt-1 border-t border-white/60">
                    "{booking.paymentSettlement.notes}"
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Complete Ride & Payment Settlement Modal */}
      {showCompletePaymentModal && (
        <CompleteRidePaymentModal
          driverPay={booking.driverPay}
          driverName={booking.driverName || 'Driver'}
          initialUpiId={driverDoc?.payout?.upiId}
          initialQrUrl={driverDoc?.payout?.upiQrUrl || driverDoc?.upiQrUrl || documents?.['upi_qr']?.downloadUrl}
          onConfirmComplete={handleCompleteWithPayment}
          onCancel={() => setShowCompletePaymentModal(false)}
          loading={actionLoading}
        />
      )}

      {/* Location Required Alert Modal when GPS unavailable during active ride */}
      <LocationRequiredAlert
        isVisible={isActiveRide && Boolean(gpsState.error || gpsState.isStale)}
        errorReason={gpsState.error}
        accuracy={gpsState.accuracy}
        onRetry={() => window.location.reload()}
      />

      {/* Start Ride Guidance Modal with Owner Pickup Details & Live Maps Navigation */}
      {showStartModal && (
        <StartRideModal
          pickupAddress={privateDetails ? privateDetails.pickupAddress : (booking.pickup?.address || booking.pickupArea)}
          landmark={privateDetails?.landmark || booking.pickup?.landmark}
          notes={booking.notes}
          ownerName={booking.ownerName}
          ownerPhone={privateDetails?.ownerPhone || booking.ownerPhone}
          onGetDirections={() => {
            setShowStartModal(false)
            handleShowInAppNavigation()
          }}
          onGetExternalDirections={handleGetDirectionsToPickup}
          onConfirmStart={handleVerifyStartRide}
          onCancel={() => setShowStartModal(false)}
          loading={actionLoading}
        />
      )}

      {showCancelModal && (
        <DriverCancelRequestModal
          bookingId={booking.id}
          pickupArea={booking.pickupArea}
          dropoffArea={booking.dropoffArea}
          onConfirm={handleRequestCancellation}
          onClose={() => setShowCancelModal(false)}
          loading={actionLoading}
        />
      )}

      {showDirectCancelModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(21, 34, 22, 0.55)', backdropFilter: 'blur(8px)' }}
        >
          <div className="glass w-full max-w-sm rounded-3xl p-5 border-rose-300 shadow-2xl bg-white/95 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 flex items-center justify-center shrink-0 text-rose-600">
                <XCircle size={22} />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-[#142216]">Cancel Ride</h3>
                <p className="text-xs text-[#526353]">
                  Booking #{booking.id} · {booking.pickupArea}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
              <span className="font-bold">Notice: </span>
              Since more than 5 hours remain before pickup, you can cancel directly without car owner approval. The ride will be reopened for other drivers.
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#142216]">
                Reason for Cancellation (Optional)
              </label>
              <textarea
                value={directCancelReason}
                onChange={(e) => setDirectCancelReason(e.target.value)}
                placeholder="e.g. Schedule conflict, vehicle breakdown..."
                className="input-field text-xs resize-none h-20"
                maxLength={300}
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                className="btn-outline flex-1 py-2.5 text-xs font-bold"
                onClick={() => setShowDirectCancelModal(false)}
                disabled={actionLoading}
              >
                Keep Ride
              </button>
              <button
                type="button"
                className="btn-danger flex-1 py-2.5 text-xs font-bold"
                onClick={() => handleDirectCancellation(directCancelReason || 'Driver direct cancel (>5h notice)')}
                disabled={actionLoading}
              >
                {actionLoading ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showReassignNextTripModal && nextTrip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(21, 34, 22, 0.55)', backdropFilter: 'blur(8px)' }}
        >
          <div className="glass w-full max-w-sm rounded-3xl p-5 border-amber-300 shadow-2xl bg-white/95 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center shrink-0 text-amber-600">
                <AlertTriangle size={22} />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-[#142216]">Reassign Next Trip?</h3>
                <p className="text-xs text-[#526353]">
                  Booking #{nextTrip.id} · {nextTrip.pickupArea}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
              <span className="font-bold">Next Trip Schedule: </span>
              Starts at <strong>{formatTime12h(nextTrip.time)}</strong>. Reassigning releases this trip back to available drivers with <strong>High Priority</strong>, ensuring the passenger gets picked up on time without penalty to you.
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                className="btn-outline flex-1 py-2.5 text-xs font-bold"
                onClick={() => setShowReassignNextTripModal(false)}
                disabled={reassigning}
              >
                Keep Next Trip
              </button>
              <button
                type="button"
                id="btn-confirm-reassign-next"
                className="btn-danger flex-1 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5"
                onClick={handleConfirmReassignNextTrip}
                disabled={reassigning}
              >
                {reassigning ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <RotateCcw size={14} />
                    <span>Confirm Reassign</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <BottomNav />
    </div>
  )
}
