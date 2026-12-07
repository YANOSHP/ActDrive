import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import {
  useBooking,
  updateBookingStatus,
  getBookingPrivate,
  rateDriver,
  extendBooking,
  shortenBooking,
  rescheduleBooking,
  extendBookingWindow,
  boostBookingPrice,
  cancelExpiredBooking,
  cancelBookingByOwner,
} from '@/hooks/useBookings'
import { calculateExtensionPrice, PRICING } from '@/config/pricing'
import { T } from '@/constants/text'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { StatusBadge } from '@/components/booking/StatusBadge'
import { OwnerCommissionBanner } from '@/components/booking/OwnerCommissionBanner'
import { BookingPrivate, TripType, UserDoc, PaymentMode } from '@/types'
import { InvoiceModal } from '@/components/booking/InvoiceModal'
import { OwnerDriverMap } from '@/components/booking/OwnerDriverMap'
import { useDriverProfile, useDriverDocuments } from '@/hooks/useDrivers'
import { fetchSupabaseUser, subscribeToSupabaseUser } from '@/services/supabaseService'
import { formatDate, formatTime12h, formatDateTime12h, getRemainingHours } from '@/lib/timeUtils'
import { formatPhoneDisplay, toTelHref } from '@/lib/phone'
import { computeBookingPriority } from '@/lib/bookingPriority'
import { isRidePickupExpired } from '@/lib/rideScheduling'
import { getTripRouteDetails } from '@/lib/tripRouteUtils'
import { getCarImage } from '@/constants/vehicleBodyTypes'
import { useBookingCancelRequest } from '@/hooks/useCancelRequests'
import { OwnerCancelApprovalCard } from '@/components/booking/OwnerCancelApprovalCard'
import { EditBookingModal } from '@/components/booking/EditBookingModal'
import { RescheduleBookingModal } from '@/components/booking/RescheduleBookingModal'
import { BoostPriceModal } from '@/components/booking/BoostPriceModal'
import { useNotifications } from '@/hooks/useNotifications'
import toast from 'react-hot-toast'
import {
  Zap,
  Phone,
  X,
  Star,
  Calendar,
  Clock,
  Car,
  Fuel,
  Compass,
  ArrowRightLeft,
  Sparkles,
  AlertTriangle,
  History,
  CheckCircle2,
  MapPin,
  Utensils,
  Home,
  Tag,
  FileText,
  Bus,
  ShieldCheck,
  User,
  Edit3,
  XCircle,
  Flame,
  RotateCcw,
  Moon,
  KeyRound,
} from 'lucide-react'
import { StoredImage } from '@/components/common/StoredMedia'
import { vehicleCategoryLabel } from '@/constants/vehicleCategory'

// ─── Confirm Cancel Modal ────────────────────────────────────────────────────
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
          <button id="btn-confirm-no" className="btn-liquid-glass flex-1" onClick={onCancel}>
            {T.no}
          </button>
          <button id="btn-confirm-yes" className="btn-danger flex-1" onClick={onConfirm}>
            {T.yes}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Rating Modal ────────────────────────────────────────────────────────────
function RatingModal({
  onSubmit,
  onCancel,
}: {
  onSubmit: (r: number) => void
  onCancel: () => void
}) {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(21, 34, 22, 0.45)', backdropFilter: 'blur(8px)' }}
    >
      <div className="glass !p-6 w-full max-w-sm animate-in fade-in slide-in-from-bottom-6 duration-200">
        <h3 className="text-[#142216] font-bold text-center text-xl mb-1">
          {T.rateDriver}
        </h3>
        <p className="text-[#526353] text-xs text-center mb-6">How was your journey experience?</p>
        <div className="flex justify-center gap-2 mb-6">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              className="star-btn cursor-pointer transition-transform hover:scale-110 active:scale-95"
              id={`star-${star}`}
              onClick={() => setRating(star)}
              onMouseEnter={() => setHover(star)}
              onMouseLeave={() => setHover(0)}
            >
              <Star
                size={34}
                className={
                  star <= (hover || rating) ? 'text-amber-400 fill-amber-400' : 'text-[#8ea290]'
                }
              />
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          <button className="btn-liquid-glass flex-1" onClick={onCancel}>
            Skip
          </button>
          <button
            id="btn-submit-rating"
            className="btn-brand flex-1"
            disabled={!rating}
            onClick={() => onSubmit(rating)}
          >
            {T.submitRating}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Extend Trip Modal ───────────────────────────────────────────────────────
function ExtendTripModal({
  currentEnd,
  tripType,
  onConfirm,
  onCancel,
}: {
  currentEnd: string
  tripType: TripType
  onConfirm: (params: {
    newEnd: string
    extraFare: number
    extraDriverPay: number
    reason?: string
    forceReassign?: boolean
  }) => Promise<{ success: boolean; conflict?: boolean; message?: string }>
  onCancel: () => void
}) {
  const currentEndDate = currentEnd.split('T')[0]
  const currentEndTime = currentEnd.includes('T') ? currentEnd.split('T')[1].slice(0, 5) : '18:00'

  // Default +1 day
  const defaultNextDay = new Date(currentEndDate)
  defaultNextDay.setDate(defaultNextDay.getDate() + 1)
  const defaultNewDateStr = defaultNextDay.toISOString().split('T')[0]

  const [newDate, setNewDate] = useState(defaultNewDateStr)
  const [newTime, setNewTime] = useState(currentEndTime)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [conflictPrompt, setConflictPrompt] = useState<string | null>(null)

  // Calculate extra days
  const oldMs = new Date(`${currentEndDate}T${currentEndTime}`).getTime()
  const newMs = new Date(`${newDate}T${newTime}`).getTime()
  const diffDays = Math.max(1, Math.round((newMs - oldMs) / (1000 * 60 * 60 * 24)))

  const { extraFare, extraDriverPay } = calculateExtensionPrice(tripType, diffDays)

  const handleSubmit = async (forceReassign = false) => {
    if (newMs <= oldMs) {
      toast.error('New return date & time must be after the current schedule')
      return
    }

    setLoading(true)
    try {
      const res = await onConfirm({
        newEnd: `${newDate}T${newTime}`,
        extraFare,
        extraDriverPay,
        reason,
        forceReassign,
      })

      if (!res.success && res.conflict) {
        setConflictPrompt(res.message || 'Driver has a conflicting booking.')
      } else if (res.success) {
        toast.success(forceReassign ? 'Trip extended & reassigned to open pool!' : 'Trip extended successfully!')
        onCancel()
      }
    } catch {
      toast.error(T.errorGeneric)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center px-4 pb-8"
      style={{ background: 'rgba(21, 34, 22, 0.45)', backdropFilter: 'blur(8px)' }}
    >
      <div className="glass !p-5 w-full max-w-sm animate-in fade-in slide-in-from-bottom-6 duration-200 space-y-4">
        {conflictPrompt ? (
          // Driver Conflict resolution options
          <div className="space-y-3.5 text-center">
            <div className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center mx-auto text-amber-700">
              <AlertTriangle size={24} />
            </div>
            <h3 className="font-bold text-base text-[#142216]">Driver Unavailable for Extension</h3>
            <p className="text-xs text-[#526353] leading-relaxed">
              {conflictPrompt}
            </p>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                className="btn-brand text-xs font-bold"
                disabled={loading}
                onClick={() => handleSubmit(true)}
              >
                Reassign Another Driver & Extend (+₹{extraFare})
              </button>
              <button
                type="button"
                className="btn-liquid-glass text-xs font-bold"
                onClick={onCancel}
              >
                Keep Original Dates
              </button>
            </div>
          </div>
        ) : (
          // Standard Extension Form
          <>
            <div className="flex items-center justify-between border-b border-white/60 pb-2">
              <div className="flex items-center gap-1.5">
                <Sparkles size={16} className="text-[#84cc16]" />
                <h3 className="font-bold text-base text-[#142216]">Extend Your Trip</h3>
              </div>
              <button
                onClick={onCancel}
                className="liquid-bubble-btn !w-7 !h-7 text-[#6e806f]"
              >
                <X size={14} />
              </button>
            </div>

            <div className="text-xs text-[#526353] leading-relaxed">
              Need to stay longer? Extend your return date. Your assigned driver will be notified in real-time.
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[10px] font-bold text-[#526353] block mb-1">
                  New Return Date
                </label>
                <input
                  type="date"
                  min={currentEndDate}
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="input-field !min-h-0 !py-2 !px-3 text-xs"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-[#526353] block mb-1">
                  New Return Time
                </label>
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="input-field !min-h-0 !py-2 !px-3 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-[#526353] block mb-1">
                Reason / Note for Driver (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g., Client meeting extended by 1 day"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="input-field !min-h-0 !py-2 !px-3 text-xs"
              />
            </div>

            {/* Additional fare breakdown */}
            <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
              <div>
                <p className="text-[11px] text-[#526353]">Additional Period</p>
                <p className="text-sm font-bold text-[#142216]">
                  +{diffDays} Day{diffDays > 1 ? 's' : ''}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-[#526353]">Additional Fare</p>
                <p className="text-lg font-bold text-[#2b3e02]">
                  +₹{extraFare}
                </p>
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                className="btn-liquid-glass flex-1 !py-2.5 text-xs font-bold"
                onClick={onCancel}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-brand flex-1 !py-2.5 text-xs font-bold"
                disabled={loading}
                onClick={() => handleSubmit(false)}
              >
                {loading ? 'Checking…' : 'Confirm & Extend'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────
export default function OwnerBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, userDoc } = useAuth()
  const { booking, loading, refresh } = useBooking(id)
  const [privateDetails, setPrivateDetails] = useState<BookingPrivate | null>(null)
  const [actionLoading, setActionLoading] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [showRating, setShowRating] = useState(false)
  const [showExtendModal, setShowExtendModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showRescheduleModal, setShowRescheduleModal] = useState(false)
  const [showBoostModal, setShowBoostModal] = useState(false)
  const { request: cancelRequest, refresh: refreshCancelRequest } = useBookingCancelRequest(id)
  const { notifications, markAsRead } = useNotifications()
  const [showInvoice, setShowInvoice] = useState(false)

  const delayAlert = useMemo(() => {
    return notifications.find((n) => n.bookingId === id && n.type === 'driver_delay_alert')
  }, [notifications, id])

  const { driver: driverProfile } = useDriverProfile(booking?.driverId)
  const { documents: driverDocs } = useDriverDocuments(booking?.driverId)
  const [driverUser, setDriverUser] = useState<UserDoc | null>(null)

  useEffect(() => {
    if (!booking?.driverId) {
      setDriverUser(null)
      return
    }
    let active = true
    fetchSupabaseUser(booking.driverId).then((res) => {
      if (active) setDriverUser(res)
    })
    const unsub = subscribeToSupabaseUser(booking.driverId, (res) => {
      if (active) setDriverUser(res)
    })
    return () => {
      active = false
      unsub()
    }
  }, [booking?.driverId])

  useEffect(() => {
    if (booking?.id && booking.ownerId === user?.uid) {
      getBookingPrivate(booking.id).then(setPrivateDetails)
    }
  }, [booking, user?.uid])

  useEffect(() => {
    if (booking?.status === 'completed' && !booking.rating) {
      setShowRating(true)
    }
  }, [booking?.status, booking?.rating])

  const handleCancel = async () => {
    if (!id) return
    setActionLoading(true)
    try {
      const actorId = user?.uid || user?.id || booking?.ownerId
      const res = await cancelBookingByOwner(id, 'Cancelled by owner', actorId)
      if (res && !res.success) {
        throw new Error(res.error || 'Failed to cancel booking')
      }
      toast.success('Booking cancelled.')
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
      refresh?.()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to cancel booking')
    } finally {
      setActionLoading(false)
      setShowConfirm(false)
    }
  }

  const handleRate = async (rating: number) => {
    if (!booking) return
    setShowRating(false)
    try {
      await rateDriver(booking.id, booking.driverId!, rating)
      toast.success('Rating submitted. Thank you!')
    } catch {
      toast.error(T.errorGeneric)
    }
  }

  const handleConfirmExtension = async (params: {
    newEnd: string
    extraFare: number
    extraDriverPay: number
    reason?: string
    forceReassign?: boolean
  }) => {
    if (!id) return { success: false }
    return await extendBooking(id, {
      newEndDatetime: params.newEnd,
      additionalFare: params.extraFare,
      additionalDriverPay: params.extraDriverPay,
      reason: params.reason,
      forceReassign: params.forceReassign,
    })
  }

  const handleReschedule = async (newStartDatetime: string) => {
    if (!id) return
    setActionLoading(true)
    try {
      const actorId = user?.uid || user?.id || booking?.ownerId
      const res = await rescheduleBooking(id, newStartDatetime, undefined, actorId)
      if (res.success) {
        toast.success('Booking rescheduled and reopened for drivers!')
        setShowRescheduleModal(false)
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
        }
        refresh?.()
      } else {
        toast.error(res.error || 'Failed to reschedule booking')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error rescheduling booking')
    } finally {
      setActionLoading(false)
    }
  }

  const handleExtendWindow = async (extraHours: number) => {
    if (!id) return
    setActionLoading(true)
    try {
      const actorId = user?.uid || user?.id || booking?.ownerId
      const res = await extendBookingWindow(id, extraHours, actorId)
      if (res.success) {
        toast.success(`Pickup window extended by +${extraHours}h and reopened!`)
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
        }
        refresh?.()
      } else {
        toast.error(res.error || 'Failed to extend booking window')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error extending booking')
    } finally {
      setActionLoading(false)
    }
  }

  const handleBoostPrice = async (newDriverPay: number) => {
    if (!id) return
    setActionLoading(true)
    try {
      const actorId = user?.uid || user?.id || booking?.ownerId
      const res = await boostBookingPrice(id, newDriverPay, actorId)
      if (res.success) {
        toast.success(`Driver pay boosted to ₹${newDriverPay}! Drivers notified.`)
        setShowBoostModal(false)
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
        }
        refresh?.()
      } else {
        toast.error(res.error || 'Failed to boost price')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error boosting price')
    } finally {
      setActionLoading(false)
    }
  }

  const handleCancelExpired = async () => {
    if (!id) return
    setActionLoading(true)
    try {
      const actorId = user?.uid || user?.id || booking?.ownerId
      const res = await cancelExpiredBooking(id, actorId)
      if (res.success) {
        toast.success('Booking cancelled. No fees applied.')
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
        }
        refresh?.()
      } else {
        toast.error(res.error || 'Failed to cancel booking')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error cancelling booking')
    } finally {
      setActionLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="page">
        <Header title="Booking Details" showBack />
        <div className="page-content px-4 py-20 flex flex-col items-center justify-center text-center">
          <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
          <p className="text-sm font-bold text-[#142216]">Loading booking details…</p>
          <p className="text-xs text-[#526353] mt-1">Please wait while we retrieve the booking information</p>
        </div>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="page">
        <Header title="Booking Details" showBack />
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
  const isExpired =
    booking.status === 'expired' ||
    (booking.status === 'open' && isRidePickupExpired(booking.date, booking.time, booking.startDatetime))
  const effectiveStatus = isExpired ? 'expired' : booking.status
  const computedPriority = isExpired ? 'normal' : computeBookingPriority({ ...booking, status: effectiveStatus })
  const isUrgent = !isExpired && computedPriority === 'urgent'
  const isHighPriority = !isExpired && computedPriority === 'high'
  const isNormalPriority = !isExpired && computedPriority === 'normal'

  const route = getTripRouteDetails(booking, privateDetails)
  const canCancel =
    booking.status === 'awaiting_payment' || ((booking.status === 'open' || booking.status === 'booked') && !isExpired)
  const canExtend = isRoundTrip && (booking.status === 'booked' || booking.status === 'started')
  const canEdit = (booking.status === 'open' || booking.status === 'booked' || booking.status === 'started') && !isExpired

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
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    : null

  return (
    <div className="page">
      <Header title="Booking Details" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        <OwnerCommissionBanner booking={booking} />

        {/* Status Capsule Header with Trip Type and Extended Badge */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {isUrgent && (
              <span className="badge text-[10px] bg-red-700 text-white font-black uppercase tracking-wide border-red-800 shadow-xs animate-pulse flex items-center gap-1">
                <Flame size={10} className="fill-white" />
                URGENT
              </span>
            )}
            {isHighPriority && (
              <span className="badge text-[10px] bg-rose-600 text-white font-black uppercase tracking-wide border-rose-700 shadow-xs animate-pulse flex items-center gap-1">
                <Flame size={10} className="fill-white" />
                HIGH PRIORITY
              </span>
            )}
            {isNormalPriority && (
              <span className="badge text-[10px] bg-slate-100 text-slate-700 border border-slate-300 font-bold shadow-2xs">
                Normal
              </span>
            )}
            {effectiveStatus === 'open' && Boolean(booking.reopenedAt || booking.reopenedFromDriver) && (
              <span className="badge text-[10px] bg-amber-500 text-white font-extrabold uppercase tracking-wide border-amber-600 shadow-xs flex items-center gap-1">
                <RotateCcw size={9} />
                RE-OPENED
              </span>
            )}
            <StatusBadge
              status={effectiveStatus}
              cancelledBy={booking.cancelledBy}
              viewerRole="owner"
            />
            <span className="badge badge-open text-[10px] flex items-center gap-1">
              {isRoundTrip ? <ArrowRightLeft size={10} /> : <Compass size={10} />}
              <span>{isRoundTrip ? (isLongTrip ? 'Long Round Trip' : 'Local Round Trip') : (isLongTrip ? 'Long One Way' : 'One Way')}</span>
            </span>
            <span className="badge text-[10px] bg-white/80 text-[#142216] border-white shadow-2xs font-bold">
              {vehicleCategoryLabel(booking.boardType)}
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
          <div className="flex items-center gap-2">
            <p className="text-xs text-[#526353] font-mono">ID: #{booking.id}</p>
            {canEdit && (
              <button
                type="button"
                id="btn-edit-trip-top"
                onClick={() => setShowEditModal(true)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 border border-[#84cc16]/50 text-[#142216] text-[11px] font-bold shadow-xs hover:bg-[#84cc16]/10 active:scale-95 transition-all"
              >
                <Edit3 size={11} className="text-[#84cc16]" />
                <span>Edit</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Driver Tracking Map for Owner (active trips or within 2h of pickup) */}
        {booking.driverId &&
          ['booked', 'driver_arrived', 'start_pending', 'started', 'complete_pending'].includes(
            booking.status
          ) &&
          booking.pickup &&
          (() => {
            const hoursToPickup = getRemainingHours(
              booking.date,
              booking.time,
              booking.startDatetime
            )
            const isTrackingWindowOpen =
              booking.status !== 'booked' ||
              hoursToPickup === null ||
              hoursToPickup <= 2

            if (!isTrackingWindowOpen) {
              return (
                <div
                  id="card-tracking-scheduled"
                  className="glass !p-3.5 mb-3 flex items-center gap-3 border-emerald-200/80"
                >
                  <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <Clock size={16} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#142216]">
                      Driver Assigned · Tracking Scheduled
                    </p>
                    <p className="text-[11px] text-[#526353] mt-0.5">
                      Live GPS location and arrival ETA will appear automatically 2 hours before pickup.
                    </p>
                  </div>
                </div>
              )
            }

            return (
              <OwnerDriverMap
                bookingId={booking.id}
                driverId={booking.driverId}
                pickup={booking.pickup}
                drop={booking.drop}
                status={booking.status}
                className="w-full mb-3"
              />
            )
          })()}

        {/* Dynamic Start Ride OTP Handshake Card (Only visible AFTER driver taps Start Ride) */}
        {['booked', 'driver_arrived', 'start_pending'].includes(booking.status) && booking.startOtpRequested && (
          <div
            id="card-start-otp-reveal"
            className="p-4 rounded-3xl bg-gradient-to-r from-emerald-500/20 via-lime-500/15 to-emerald-500/20 border-2 border-emerald-500 shadow-lg space-y-2.5 animate-in fade-in zoom-in-95"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-black text-sm text-emerald-950 uppercase tracking-wide">
                <KeyRound size={18} className="text-emerald-700 animate-pulse" />
                <span>Driver Has Arrived • Start Ride OTP</span>
              </span>
              <span className="badge badge-completed text-[10px] font-bold">Key Handover</span>
            </div>
            <p className="text-xs text-emerald-950 font-medium">
              Your driver <strong>{booking.driverName || 'Driver'}</strong> has arrived at pickup. Please meet them, verify car keys, and share this 4-digit OTP:
            </p>
            <div className="flex items-center justify-center py-1">
              <div className="px-6 py-2 rounded-2xl bg-white border-2 border-emerald-500 shadow-md flex items-center gap-2">
                <span className="text-3xl font-mono font-black tracking-widest text-[#142216]">
                  {booking.startOtp}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-emerald-900 text-center font-semibold">
              ⚠️ Share this OTP only after meeting the driver in person and verifying their identity.
            </p>
          </div>
        )}

        {/* Dynamic End Ride OTP Handshake Card (Only visible AFTER driver taps Complete Ride) */}
        {['started', 'complete_pending'].includes(booking.status) && booking.completeOtpRequested && (
          <div
            id="card-end-otp-reveal"
            className="p-4 rounded-3xl bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-amber-500/20 border-2 border-amber-500 shadow-lg space-y-2.5 animate-in fade-in zoom-in-95"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-black text-sm text-amber-950 uppercase tracking-wide">
                <CheckCircle2 size={18} className="text-amber-700 animate-pulse" />
                <span>Driver Requested Completion • End Ride OTP</span>
              </span>
              <span className="badge bg-amber-500 text-white text-[10px] font-bold">Vehicle Handover</span>
            </div>
            <p className="text-xs text-amber-950 font-medium">
              Your driver <strong>{booking.driverName || 'Driver'}</strong> has finished driving. Inspect your vehicle, take back your car keys, and share this 4-digit OTP to finalize the trip:
            </p>
            <div className="flex items-center justify-center py-1">
              <div className="px-6 py-2 rounded-2xl bg-white border-2 border-amber-500 shadow-md flex items-center gap-2">
                <span className="text-3xl font-mono font-black tracking-widest text-[#142216]">
                  {booking.endOtp}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-amber-900 text-center font-semibold">
              ⚠️ Verify car keys are returned and vehicle condition is checked before sharing this OTP.
            </p>
          </div>
        )}

        {/* Booking Cancellation Banner */}
        {booking.status === 'cancelled' && (
          <div className="glass !p-4 border-rose-300/80 bg-rose-500/10 text-xs rounded-2xl shadow-xs space-y-1">
            <div className="flex items-center gap-2">
              <XCircle size={16} className="text-rose-600 shrink-0" />
              <span className="font-bold text-sm text-rose-950">
                {booking.cancelledBy === 'driver' ? 'Cancelled by the Driver' : 'Cancelled by Me'}
              </span>
            </div>
            <p className="text-rose-800 text-[11px] leading-relaxed">
              {booking.cancelledBy === 'driver'
                ? 'This booking was cancelled by the assigned driver.'
                : 'You cancelled this booking.'}
            </p>
          </div>
        )}

        {/* Driver Delay Alert with Zero-Penalty Cancel or Wait option */}
        {delayAlert && booking.status === 'booked' && (
          <div className="glass !p-4 border-amber-400 bg-amber-500/15 text-xs rounded-3xl shadow-sm space-y-2.5">
            <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
              <Clock size={16} className="text-amber-700" />
              <span>Driver Potential Delay Notice</span>
            </div>
            <p className="text-amber-950 text-xs leading-relaxed">
              {delayAlert.message}
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await markAsRead(delayAlert.id)
                  toast.success('Thank you for waiting for your driver!')
                }}
                className="btn-liquid-glass flex-1 !py-2 text-xs font-bold text-amber-900 border-amber-300 bg-white/90 hover:bg-white cursor-pointer"
              >
                Wait for Driver
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!id) return
                  await updateBookingStatus(id, 'cancelled', {
                    cancelledBy: 'owner',
                    cancelledAt: new Date().toISOString(),
                    cancelReason: 'Cancelled due to driver delay (0 penalty)',
                  })
                  if (delayAlert?.id) {
                    await markAsRead(delayAlert.id)
                  }
                  toast.success('Booking cancelled with zero penalty.')
                }}
                className="btn-brand flex-1 !py-2 text-xs font-bold bg-rose-600 text-white border-rose-700 hover:bg-rose-700 cursor-pointer"
              >
                Cancel (0 Penalty)
              </button>
            </div>
          </div>
        )}

        {/* Expired Booking Card – No Driver Accepted */}
        {isExpired && (
          <div
            id="card-booking-expired"
            className="p-4 rounded-3xl bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-amber-500/5 border-2 border-amber-400 shadow-md space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-xs shrink-0">
                  <Clock size={20} className="animate-pulse" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-amber-950">
                    Expired – No Driver Accepted
                  </h3>
                  <p className="text-[11px] text-amber-900/80 leading-snug">
                    Scheduled pickup time passed without an accepted driver. Choose an option to proceed:
                  </p>
                </div>
              </div>
            </div>

            {/* The 4 Actions: Reschedule, Extend Window (+1h / +2h), Boost Price, Cancel */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                id="btn-expired-reschedule"
                onClick={() => setShowRescheduleModal(true)}
                disabled={actionLoading}
                className="py-2.5 px-3 rounded-2xl bg-white border border-amber-300 shadow-xs hover:bg-amber-50/80 text-[#142216] font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <Calendar size={14} className="text-amber-700" />
                <span>Reschedule</span>
              </button>

              <button
                type="button"
                id="btn-expired-boost"
                onClick={() => setShowBoostModal(true)}
                disabled={actionLoading}
                className="py-2.5 px-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold text-xs shadow-sm hover:brightness-105 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <Zap size={14} className="fill-white" />
                <span>Boost Price</span>
              </button>
            </div>

            {/* Quick Extension Buttons (+1h, +2h) */}
            <div className="pt-2 border-t border-amber-300/60 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                <Clock size={12} />
                <span>Extend Pickup:</span>
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  id="btn-extend-window-1h"
                  onClick={() => handleExtendWindow(1)}
                  disabled={actionLoading}
                  className="py-1 px-2.5 rounded-xl bg-white/90 border border-amber-400 text-amber-950 font-bold text-[11px] hover:bg-white shadow-2xs transition-all cursor-pointer"
                >
                  +1 Hour
                </button>
                <button
                  type="button"
                  id="btn-extend-window-2h"
                  onClick={() => handleExtendWindow(2)}
                  disabled={actionLoading}
                  className="py-1 px-2.5 rounded-xl bg-white/90 border border-amber-400 text-amber-950 font-bold text-[11px] hover:bg-white shadow-2xs transition-all cursor-pointer"
                >
                  +2 Hours
                </button>
              </div>
            </div>

            {/* Cancel Expired Booking */}
            <div className="pt-1.5 border-t border-amber-300/60 text-center">
              <button
                type="button"
                id="btn-cancel-expired"
                onClick={handleCancelExpired}
                disabled={actionLoading}
                className="text-xs font-semibold text-rose-700 hover:text-rose-900 underline cursor-pointer"
              >
                Close & Cancel Booking (No Fee)
              </button>
            </div>
          </div>
        )}

        {/* Owner Cancellation Approval Banner */}
        {cancelRequest && cancelRequest.status === 'pending' && (
          <OwnerCancelApprovalCard
            request={cancelRequest}
            currentUserId={user?.uid}
            onDecided={() => {
              refreshCancelRequest()
              if (id) {
                window.location.reload()
              }
            }}
          />
        )}

        {/* Owner Modification Alert */}
        {booking.lastModifiedByOwnerAt && (
          <div className="glass !p-3.5 border-emerald-400/80 shadow-xs bg-emerald-500/10">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-bold text-[#142216] flex items-center gap-1.5">
                <span>📝</span>
                <span>Trip Details Updated</span>
              </span>
              <span className="text-[10px] text-[#526353] font-medium">
                {formatDateTime12h(booking.lastModifiedByOwnerAt)}
              </span>
            </div>
            {booking.lastModifiedChanges && booking.lastModifiedChanges.length > 0 && (
              <div className="text-[11px] text-[#2b3e02] mt-1 space-y-0.5">
                <span className="font-semibold">Recent updates:</span>
                <ul className="list-disc list-inside text-[#354833] pl-1">
                  {booking.lastModifiedChanges.map((change, idx) => (
                    <li key={idx}>{change}</li>
                  ))}
                </ul>
              </div>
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
              <div>
                <p className="text-xs text-[#526353] font-medium mb-0.5">Pickup Location</p>
                <p className="text-[#142216] font-semibold text-sm">
                  {route.pickupAddress}
                </p>
                {privateDetails?.landmark && (
                  <p className="text-[11px] text-[#6e806f] mt-0.5">
                    Landmark: {privateDetails.landmark}
                  </p>
                )}
              </div>

              {/* 2. Reaching Location (For Long Round Trip) */}
              {route.isLongRoundTrip && (
                <div className="pt-2 border-t border-white/40">
                  <p className="text-xs text-blue-700 font-bold mb-0.5">Reaching Location</p>
                  <p className="text-[#142216] font-semibold text-sm">
                    {route.reachingLocation}
                  </p>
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
                  {route.isLongRoundTrip
                    ? route.finalReturnDropoff
                    : isRoundTrip
                      ? 'Return to pickup location'
                      : privateDetails?.dropoffAddress || booking.dropoffArea}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Trip Schedule & Extension Info */}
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
        </div>

        {/* Extension History Log (if trip was extended) */}
        {booking.extensions && booking.extensions.length > 0 && (
          <div className="glass !p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 border-b border-white/60 pb-2">
              <History size={15} className="text-[#84cc16]" />
              <h4 className="text-xs font-bold text-[#142216]">Extension History</h4>
            </div>

            <div className="space-y-2">
              {booking.extensions.map((ext, idx) => (
                <div
                  key={ext.id || idx}
                  className="p-2.5 rounded-2xl bg-white/70 border border-white text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-bold text-[#142216]">
                    <span>Extension #{idx + 1}</span>
                    <span className="text-[#2b3e02]">+₹{ext.extraFare}</span>
                  </div>
                  <p className="text-[11px] text-[#526353]">
                    New return: {formatDateTime12h(ext.newEnd)}
                  </p>
                  {ext.reason && (
                    <p className="text-[10px] text-[#6e806f] italic">"{ext.reason}"</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Full Driver Details Card (when assigned & authorized) or Awaiting Driver status */}
        {(() => {
          const isAuthorizedForDriverInfo = Boolean(
            booking.ownerId === user?.uid ||
              booking.driverId === user?.uid ||
              userDoc?.role === 'admin'
          )
          const hasAssignedDriver = Boolean(booking.driverId || booking.driverName)

          if (!hasAssignedDriver) {
            if (booking.status === 'cancelled' || booking.status === 'expired') {
              return null
            }
            return (
              <div
                id="card-awaiting-driver"
                className="glass !p-4 border-amber-300/60 bg-amber-50/40"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0 text-amber-700">
                    <Clock size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#142216]">Awaiting Driver Assignment</p>
                    <p className="text-[11px] text-[#526353] mt-0.5 leading-relaxed">
                      No driver has accepted this booking yet. Nearby verified drivers are being notified and details will appear here automatically once assigned.
                    </p>
                  </div>
                </div>
              </div>
            )
          }

          if (!isAuthorizedForDriverInfo) {
            return null
          }

          const assignedDriverName =
            booking.driverName ||
            driverProfile?.personal?.fullName ||
            driverUser?.name ||
            'Assigned Driver'
          const assignedDriverPhone = booking.driverPhone || driverUser?.phone || ''
          const assignedDriverAvatar =
            driverUser?.avatarUrl ||
            driverDocs?.selfie?.downloadUrl ||
            ''
          const assignedDriverDl =
            driverProfile?.licence?.dlNumber || driverProfile?.licenceNumber || ''
          const assignedDriverCity =
            driverProfile?.personal?.city || driverUser?.city || ''

          return (
            <div
              id="card-assigned-driver"
              className="glass !p-4 space-y-3 border-emerald-400/40 shadow-md"
            >
              <div className="flex items-center justify-between border-b border-white/60 pb-2.5">
                <span className="text-xs text-[#526353] font-bold flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-emerald-700" />
                  <span>Assigned Driver Profile</span>
                </span>
                <span className="badge badge-completed text-[10px] font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                  <span>Verified Driver</span>
                </span>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative shrink-0">
                  {assignedDriverAvatar ? (
                    <StoredImage
                      src={assignedDriverAvatar}
                      alt={assignedDriverName}
                      className="w-12 h-12 rounded-2xl object-cover border-2 border-white shadow-xs"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-2xl bg-[#15220f] text-[#daf83c] flex items-center justify-center font-bold text-base shadow-xs">
                      {assignedDriverName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#84cc16] border-2 border-white" />
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-bold text-[#142216] truncate">
                    {assignedDriverName}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[10px] font-bold">
                      <Star size={10} className="fill-amber-500 text-amber-500" />
                      <span>{driverProfile?.rating ?? 4.9}</span>
                      <span className="text-[10px] text-[#526353] font-normal">
                        ({driverProfile?.totalRides ?? 0} rides completed)
                      </span>
                    </span>

                    {assignedDriverDl && (
                      <span className="text-[10px] text-[#526353] font-mono font-medium">
                        DL: {assignedDriverDl}
                      </span>
                    )}

                    {assignedDriverCity && (
                      <span className="text-[10px] text-[#526353] capitalize">
                        • {assignedDriverCity}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Driver Vehicle Details (if driver registered with own vehicle) */}
              {driverProfile?.hasVehicle && driverProfile?.vehicle && (
                <div className="p-2.5 rounded-2xl bg-white/70 border border-white flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-lime-500/15 border border-lime-500/30 text-[#2b3e02] flex items-center justify-center shrink-0">
                      <Car size={13} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] text-[#526353]">Driver Registered Vehicle</p>
                      <p className="font-bold text-[#142216] truncate">
                        {driverProfile.vehicle.vehicleType || 'Vehicle'}
                      </p>
                    </div>
                  </div>
                  {driverProfile.vehicle.vehicleNumber && (
                    <span className="text-[11px] font-mono font-bold px-2 py-1 rounded-lg bg-[#15220f] text-[#daf83c] shrink-0">
                      {driverProfile.vehicle.vehicleNumber}
                    </span>
                  )}
                </div>
              )}

              {/* Direct Contact Button */}
              <div className="p-2.5 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-emerald-600/15 border border-emerald-600/30 text-emerald-800 flex items-center justify-center">
                    <Phone size={13} />
                  </div>
                  <div>
                    <p className="text-[10px] text-[#526353]">Driver Mobile Number</p>
                    <p className="text-xs font-bold text-[#142216]">
                      {assignedDriverPhone ? formatPhoneDisplay(assignedDriverPhone) : 'Contact unavailable'}
                    </p>
                  </div>
                </div>

                {assignedDriverPhone && (
                  <a
                    href={toTelHref(assignedDriverPhone)}
                    className="btn-brand !w-auto !py-1.5 !px-3 text-xs font-bold flex items-center gap-1 shadow-xs"
                  >
                    <Phone size={12} />
                    <span>Call Driver</span>
                  </a>
                )}
              </div>
            </div>
          )
        })()}

        {/* Total Driver Pay & Fare Summary Card */}
        {(() => {
          const fs = booking.fareSummary as any
          const isLocal = booking.tripType === 'local'
          const durationH = booking.durationHours || 1
          const ratePerDay = booking.ratePerDay || (isLocal ? 1300 : 1500)
          const driverBase =
            fs?.driverBase ||
            (isLocal ? Math.round((durationH * ratePerDay) / 12) : ratePerDay * (booking.days || 1))
          const isOvernightRoundTrip = Boolean(fs?.isOvernightRoundTrip)
          const hasNight = !isOvernightRoundTrip && (Number(fs?.nightAllowance ?? 0) > 0 || (Boolean(fs?.isNightPickup) && fs?.nightAllowance !== 0))
          const nightAllowance = hasNight
            ? Number(fs?.nightAllowance ?? (booking.tripType === 'long' || booking.tripType === 'round_trip' ? 500 : 200))
            : 0
          const ownerFee = fs?.ownerFee != null ? fs.ownerFee : Math.round(driverBase * 0.03)
          const ownerGst = fs?.gstEnabled ? (fs?.ownerGst ?? Math.round(ownerFee * 0.18)) : 0
          const totalPayable =
            fs?.ownerFee != null && fs?.totalPayable
              ? fs.totalPayable
              : driverBase + nightAllowance + ownerFee + ownerGst

          return (
            <div className="glass space-y-3">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs text-[#526353] font-medium">{T.fareCalculation}</p>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <p className="text-3xl font-extrabold text-[#142216]">
                      ₹{totalPayable}
                    </p>
                    <span className="text-xs font-semibold text-[#526353]">
                      Total Payable
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  {booking.tripType === 'local' && !booking.boardType ? (
                    <>
                      <span className="badge badge-completed text-xs font-bold">
                        ₹{booking.ratePerDay || 1300} / 12h
                      </span>
                      <p className="text-[10px] text-[#526353] mt-0.5 font-bold">
                        {booking.durationHours || 1} Hour{booking.durationHours === 1 ? '' : 's'}
                      </p>
                    </>
                  ) : (
                    <>
                      <span className="badge badge-completed text-xs font-bold">
                        ₹{booking.ratePerDay || 1500}/day
                      </span>
                      {booking.boardType && (
                        <p className="text-[10px] text-[#526353] mt-0.5 font-bold">
                          {vehicleCategoryLabel(booking.boardType)}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="border-t border-white/60 pt-2 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#526353]">Driver Fare:</span>
                  <span className="font-bold text-[#142216] font-mono">
                    {fs?.formula ||
                      (booking.tripType === 'local'
                        ? `₹${booking.ratePerDay || 1300}/12h × ${durationH}h = ₹${driverBase}`
                        : `₹${booking.ratePerDay || 1500}/day × ${booking.days || 1} day(s) = ₹${driverBase}`)}
                  </span>
                </div>

                {/* Night drive allowance when applicable */}
                {hasNight && (
                  <div className="flex items-center justify-between text-[11px] p-1.5 rounded-lg bg-amber-500/10 border border-amber-300/60 text-amber-900">
                    <span className="font-semibold flex items-center gap-1">
                      <Moon size={11} className="text-amber-700" />
                      Night Drive Allowance (9 PM to 6 AM):
                    </span>
                    <span className="font-bold text-amber-900">
                      ₹{nightAllowance}
                    </span>
                  </div>
                )}

                {/* ActDrive commission (3%): the only charge */}
                <div className="pt-1 border-t border-white/40 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between text-[#526353]">
                    <span>ActDrive commission ({fs?.ownerFeePercent ?? 3}%):</span>
                    <span className="font-semibold text-[#142216]">
                      ₹{ownerFee}
                    </span>
                  </div>
                  {fs?.gstEnabled && (
                    <div className="flex items-center justify-between text-indigo-900 font-semibold bg-indigo-50/50 p-1.5 rounded-lg">
                      <span>GST (18% on commission):</span>
                      <span>₹{ownerGst}</span>
                    </div>
                  )}
                </div>

                {/* View Official Invoice / Receipt Button */}
                <div className="pt-2 border-t border-white/40 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowInvoice(true)}
                    className="btn-liquid-glass !py-1.5 !px-3 text-xs font-bold flex items-center gap-1.5 text-stone-800"
                  >
                    <FileText size={13} className="text-[#84cc16]" />
                    <span>View Tax Invoice</span>
                  </button>
                </div>

                <div className="text-[10px] text-[#526353] italic pt-1 border-t border-white/40">
                  ℹ Tolls, parking, and interstate permits are paid separately by the vehicle owner as actuals.
                </div>

                {/* If detailed fare breakdown exists */}
                {booking.fareBreakdown && booking.fareBreakdown.length > 0 && (
                  <div className="pt-1 border-t border-white/40 space-y-1">
                    {booking.fareBreakdown
                      .filter((item) => item.key !== 'base_fare')
                      .map((item) => (
                        <div key={item.key} className="flex items-center justify-between text-[11px]">
                          <span className="text-[#526353]">{item.label}:</span>
                          {item.asActual ? (
                            <span className="badge bg-slate-200/80 text-slate-700 text-[9px]">
                              As actual
                            </span>
                          ) : (
                            <span
                              className={`font-semibold ${item.isDeduction ? 'text-emerald-700' : 'text-[#142216]'
                                }`}
                            >
                              {item.isDeduction ? '-' : '+'}₹{item.amount}
                            </span>
                          )}
                        </div>
                      ))}
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-[#526353] pt-1 border-t border-white/40">
                  <span className="flex items-center gap-1">
                    <Clock size={11} className="text-[#84cc16]" />
                    <span>Duty Limit:</span>
                  </span>
                  <span className="font-semibold text-[#142216]">12 hours per day</span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#526353]">
                  <span>Overtime Policy:</span>
                  <span className="font-semibold text-[#142216]">
                    {booking.overtimeRuleApplied || T.overtimeAsPerAgreement}
                  </span>
                </div>

                {/* Note if one-way trip */}
                {isOneWay && (
                  <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-300/70 text-[11px] text-[#526353] flex items-start gap-2 pt-2 mt-1">
                    <Bus size={14} className="text-amber-700 shrink-0 mt-0.5" />
                    <span className="leading-snug">
                      <strong className="text-[#142216]">Driver Return Transport:</strong> Not included in this fare. On one-way trips, the vehicle owner is responsible for booking or arranging the driver's return travel.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )
        })()}

        {/* Owner Obligations & Shelter Recommendation Cards */}
        <div className="space-y-3">
          {/* Obligation: Driver Meals (ALWAYS SHOWN) */}
          <div
            id="detail-card-meals"
            className="rounded-3xl p-3.5 border transition-all relative overflow-hidden"
            style={{
              background:
                'linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(254, 249, 235, 0.9) 100%)',
              borderColor: 'rgba(245, 158, 11, 0.35)',
            }}
          >
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-300 flex items-center justify-center shrink-0 text-amber-700">
                <Utensils size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-0.5">
                  <h4 className="font-bold text-xs text-[#142216]">Driver Meals Obligation</h4>
                  <span className="badge text-[9px] bg-amber-100 text-amber-800 border-amber-300 font-bold">
                    Agreed by Owner
                  </span>
                </div>
                <p className="text-xs text-[#142216] font-semibold leading-relaxed">
                  "{T.driverMealsObligation}"
                </p>
              </div>
            </div>
          </div>

          {/* Obligation: Driver Return Transport (One-Way Trips) */}
          {isOneWay && (
            <div
              id="detail-card-return-transport"
              className="rounded-3xl p-3.5 border transition-all relative overflow-hidden"
              style={{
                background:
                  'linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(254, 249, 235, 0.9) 100%)',
                borderColor: 'rgba(245, 158, 11, 0.35)',
              }}
            >
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-300 flex items-center justify-center shrink-0 text-amber-700">
                  <Bus size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-0.5">
                    <h4 className="font-bold text-xs text-[#142216]">Driver Return Transport</h4>
                    <span className="badge text-[9px] bg-amber-100 text-amber-800 border-amber-300 font-bold">
                      Owner Responsibility
                    </span>
                  </div>
                  <p className="text-xs text-[#142216] font-semibold leading-relaxed">
                    On this one-way trip, you are responsible for booking or arranging the driver's return travel from the drop location. This is not included in the driver fare.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Shelter Recommendation (shown for multi-day long trips) */}
          {(booking.shelterNoteShown || (booking.tripType === 'long' && (booking.days || 1) > 1)) && (
            <div
              id="detail-card-shelter"
              className="rounded-3xl p-3.5 border transition-all relative overflow-hidden"
              style={{
                background:
                  'linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(240, 250, 243, 0.9) 100%)',
                borderColor: 'rgba(132, 204, 22, 0.35)',
              }}
            >
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-300 flex items-center justify-center shrink-0 text-emerald-700">
                  <Home size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-0.5">
                    <h4 className="font-bold text-xs text-[#142216]">Driver Rest / Shelter Area</h4>
                    <span className="badge text-[9px] bg-emerald-100 text-emerald-800 border-emerald-300 font-bold">
                      Recommendation
                    </span>
                  </div>
                  <p className="text-xs text-[#142216] font-semibold leading-relaxed">
                    "{T.driverShelterRecommendation}"
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Rate Card Terms Reference */}
          <div className="glass !p-3 flex items-center justify-between">
            <span className="text-xs text-[#526353] flex items-center gap-1.5 font-medium">
              <Tag size={13} className="text-[#84cc16]" />
              <span>Standard Driver Rate Card applies</span>
            </span>
            <button
              type="button"
              onClick={() => navigate('/rates-and-terms')}
              className="text-xs font-bold text-[#2b3e02] hover:underline"
            >
              View Rate Card
            </button>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="space-y-3 pt-1 pb-20">
          {booking.status === 'completed' && (
            <div className="glass !p-4 space-y-2.5 border-emerald-400/50 shadow-md bg-emerald-500/10">
              <div className="flex items-center justify-between border-b border-white/60 pb-2">
                <span className="text-xs text-[#142216] font-bold flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-700" />
                  <span>Trip Completed & Fare Settled</span>
                </span>
                <span className="badge badge-completed text-[10px] font-bold">
                  {booking.paymentMethod === 'cash' ? '💵 Cash Paid' : '📱 UPI Paid'}
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#526353]">Driver Pay Settled:</span>
                  <span className="font-extrabold text-base text-[#142216]">
                    ₹{booking.collectedAmount || booking.driverPay}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#526353]">Payment Method:</span>
                  <strong className="text-[#142216] capitalize">
                    {booking.paymentMethod === 'cash'
                      ? 'Cash in Hand (Paid to Driver)'
                      : `UPI Transfer to Driver (${booking.paymentSettlement?.driverUpiId || 'UPI'})`}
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
              </div>
            </div>
          )}

          {/* Extend Trip button for Round Trips */}
          {canExtend && (
            <button
              type="button"
              id="btn-extend-trip"
              onClick={() => setShowExtendModal(true)}
              className="btn-brand"
            >
              <Sparkles size={18} />
              <span>Extend Trip (Stay Longer)</span>
            </button>
          )}

          {/* Edit Trip Details button */}
          {canEdit && (
            <button
              type="button"
              id="btn-edit-trip"
              onClick={() => setShowEditModal(true)}
              className="w-full py-3 rounded-2xl bg-white/90 border border-[#84cc16]/60 text-[#142216] font-bold text-sm shadow-xs hover:bg-[#84cc16]/10 active:scale-95 transition-all flex items-center justify-center gap-2"
            >
              <Edit3 size={18} className="text-[#84cc16]" />
              <span>Edit Booking Details</span>
            </button>
          )}

          {canCancel && (
            <button
              id="btn-owner-cancel"
              className="btn-danger"
              disabled={actionLoading}
              onClick={() => setShowConfirm(true)}
            >
              <X size={18} />
              {T.cancelBooking}
            </button>
          )}

          {booking.status === 'completed' && !booking.rating && (
            <button
              id="btn-rate-driver"
              className="btn-brand"
              onClick={() => setShowRating(true)}
            >
              <Star size={18} />
              {T.rateDriver}
            </button>
          )}
        </div>
      </div>

      {/* Modals */}
      {showExtendModal && (
        <ExtendTripModal
          currentEnd={booking.endDatetime || `${booking.date}T${booking.time}`}
          tripType={booking.tripType}
          onConfirm={handleConfirmExtension}
          onCancel={() => setShowExtendModal(false)}
        />
      )}

      {showConfirm && (
        <ConfirmModal
          message={T.confirmCancel}
          onConfirm={handleCancel}
          onCancel={() => setShowConfirm(false)}
        />
      )}

      {showRating && (
        <RatingModal onSubmit={handleRate} onCancel={() => setShowRating(false)} />
      )}

      {showEditModal && (
        <EditBookingModal
          booking={booking}
          privateDetails={privateDetails}
          onClose={() => setShowEditModal(false)}
          onSaved={() => {
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
            }
            refresh()
            if (booking?.id) {
              getBookingPrivate(booking.id).then(setPrivateDetails)
            }
          }}
        />
      )}

      {showRescheduleModal && (
        <RescheduleBookingModal
          currentDate={booking.date}
          currentTime={booking.time}
          isOpen={showRescheduleModal}
          loading={actionLoading}
          onClose={() => setShowRescheduleModal(false)}
          onConfirm={handleReschedule}
        />
      )}

      {showBoostModal && (
        <BoostPriceModal
          currentDriverPay={booking.driverPay}
          isOpen={showBoostModal}
          loading={actionLoading}
          onClose={() => setShowBoostModal(false)}
          onConfirm={handleBoostPrice}
        />
      )}

      {showInvoice && (
        <InvoiceModal
          booking={booking}
          onClose={() => setShowInvoice(false)}
        />
      )}

      <BottomNav />
    </div>
  )
}
