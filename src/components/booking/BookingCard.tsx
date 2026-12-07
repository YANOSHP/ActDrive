import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Booking } from '@/types'
import { StatusBadge } from './StatusBadge'
import { T } from '@/constants/text'
import { PRICING } from '@/config/pricing'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { computeBookingPriority } from '@/lib/bookingPriority'
import { isRidePickupExpired } from '@/lib/rideScheduling'
import { getTripRouteDetails } from '@/lib/tripRouteUtils'
import { RidePickupTimerWidget } from './RidePickupTimerWidget'
import { RescheduleBookingModal } from './RescheduleBookingModal'
import { cancelExpiredBooking, rescheduleBooking } from '@/hooks/useBookings'
import { useAuth } from '@/hooks/useAuth'
import { getCarImage } from '@/constants/vehicleBodyTypes'
import { isBookingNightPickup } from '@/lib/fareEngine'
import {
  MapPin,
  Clock,
  Car,
  Calendar,
  ArrowRight,
  ArrowRightLeft,
  Compass,
  Sparkles,
  Star,
  Flame,
  Zap,
  RotateCcw,
  Navigation,
  X,
  Moon,
  KeyRound,
  CheckCircle2,
} from 'lucide-react'
import { vehicleCategoryLabel } from '@/constants/vehicleCategory'

interface BookingCardProps {
  booking: Booking
  href: string
  showDriverPay?: boolean
  showDriverInfo?: boolean
  viewerRole?: 'owner' | 'driver' | 'admin'
}

export function BookingCard({
  booking,
  href,
  showDriverPay,
  showDriverInfo,
  viewerRole,
}: BookingCardProps) {
  const navigate = useNavigate()
  const isRoundTrip = booking.subTripMode === 'round_trip' || booking.tripType === 'round_trip'
  const isLong =
    booking.tripType === 'long' ||
    (booking.tripType === 'round_trip' && booking.subTripMode !== 'round_trip' && (booking as any).subTripMode !== 'day_duty') ||
    (booking.tripType !== 'local' && booking.tripType !== 'one_way' && Boolean(booking.durationDays) && (booking.durationDays || 1) > 1)
  const route = getTripRouteDetails(booking)
  const boardLabel = vehicleCategoryLabel(booking.boardType)

  const formattedDate = formatDate(booking.date)
  const formattedTime = formatTime12h(booking.time)

  const isDriverView = viewerRole === 'driver' || (!viewerRole && Boolean(showDriverPay))
  const isExpired =
    booking.status === 'expired' ||
    (booking.status === 'open' && isRidePickupExpired(booking.date, booking.time, booking.startDatetime))
  const effectiveStatus = isExpired ? 'expired' : booking.status
  const computedPriority = isExpired ? 'normal' : computeBookingPriority({ ...booking, status: effectiveStatus })
  const isUrgent = !isExpired && computedPriority === 'urgent'
  const isHighPriority = !isExpired && computedPriority === 'high'
  const isNormalPriority = !isExpired && computedPriority === 'normal'
  const isHighOrUrgent = !isExpired && (isUrgent || isHighPriority)
  const fs = booking.fareSummary as any
  const hasExplicitNightAllowance = fs?.nightAllowance != null
  const nightAllowanceAmount = hasExplicitNightAllowance
    ? Number(fs.nightAllowance)
    : (isBookingNightPickup(booking) ? (isLong ? 500 : 200) : 0)
  const isNightTrip = nightAllowanceAmount > 0
  const isReopenedOpen =
    effectiveStatus === 'open' &&
    Boolean(booking.reopenedAt || booking.reopenedFromDriver)

  const isAirportTrip = booking.tripType === 'airport'
  const isLocalTrip = booking.tripType === 'local'
  const durationH = booking.durationHours || 1
  const ratePerDay = booking.ratePerDay || (isLocalTrip || isAirportTrip ? 1300 : 1500)
  const driverBase =
    fs?.driverBase ||
    (isLocalTrip || isAirportTrip
      ? Math.round((durationH * ratePerDay) / 12)
      : ratePerDay * (booking.days || 1))
  const driverFeePercent = fs?.driverFeePercent || 3
  const driverFee =
    fs?.driverFee != null
      ? fs.driverFee
      : Math.round(driverBase * (driverFeePercent / 100))
  const cardDriverPay =
    fs?.driverFee != null && fs?.driverPay != null
      ? fs.driverPay
      : driverBase - driverFee + (isNightTrip ? nightAllowanceAmount : 0)
  const ownerFee = fs?.ownerFee != null ? fs.ownerFee : Math.round(driverBase * 0.03)
  const cardOwnerPrice =
    fs?.ownerFee != null && fs?.totalPayable
      ? fs.totalPayable
      : driverBase + (isNightTrip ? nightAllowanceAmount : 0) + ownerFee

  const carLabel = booking.car?.name
    ? `${booking.car.name} (${booking.car.type})`
    : booking.carType || 'Sedan'

  const [showRescheduleModal, setShowRescheduleModal] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isRescheduling, setIsRescheduling] = useState(false)
  const { user } = useAuth()

  const handleCancelExpired = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!window.confirm('Cancel this expired booking? No cancellation fee will be charged.')) return
    setIsCancelling(true)
    try {
      const actorId = user?.uid || user?.id || booking.ownerId
      const res = await cancelExpiredBooking(booking.id, actorId)
      if (res && !res.success) {
        throw new Error(res.error || 'Failed to cancel booking')
      }
      toast.success('Expired booking cancelled with ₹0 fee.')
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to cancel booking')
    } finally {
      setIsCancelling(false)
    }
  }

  const handleConfirmReschedule = async (newStartDatetime: string) => {
    setIsRescheduling(true)
    try {
      const actorId = user?.uid || user?.id || booking.ownerId
      const res = await rescheduleBooking(booking.id, newStartDatetime, undefined, actorId)
      if (res && !res.success) {
        throw new Error(res.error || 'Failed to reschedule booking')
      }
      toast.success('Booking rescheduled! Broadcasted to drivers.')
      setShowRescheduleModal(false)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reschedule booking')
    } finally {
      setIsRescheduling(false)
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={`card w-full text-left cursor-pointer group relative overflow-hidden transition-all duration-300 space-y-3 ${isExpired
        ? '!border-2 !border-amber-400/90 shadow-[0_8px_30px_rgba(245,158,11,0.18)] hover:shadow-[0_12px_36px_rgba(245,158,11,0.26)] ring-1 ring-amber-300/40'
        : isNightTrip
          ? 'night-card'
          : isHighOrUrgent
            ? '!border-2 !border-rose-500/80 shadow-[0_8px_30px_rgba(244,63,94,0.18)] hover:shadow-[0_12px_36px_rgba(244,63,94,0.28)] ring-1 ring-rose-400/30'
            : ''
        }`}
      style={
        isExpired
          ? {
            background:
              'linear-gradient(135deg, rgba(254, 243, 199, 0.75) 0%, rgba(255, 255, 255, 0.95) 50%, rgba(254, 240, 138, 0.45) 100%)',
          }
          : isNightTrip
            ? undefined
            : isHighOrUrgent
              ? {
                background:
                  'linear-gradient(135deg, rgba(255, 241, 242, 0.96) 0%, rgba(255, 255, 255, 0.98) 50%, rgba(254, 226, 226, 0.92) 100%)',
              }
              : undefined
      }
      onClick={() => navigate(href)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          navigate(href)
        }
      }}
      aria-label={`Booking from ${booking.pickupArea} on ${formattedDate}`}
    >
      {/* Expired In-Flow Ribbon (Warm Amber Option 1) */}
      {isExpired && (
        <div className="w-full rounded-2xl px-3.5 py-1.5 mb-1 bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500 text-white shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-black text-[11px] tracking-wide uppercase">
            <Clock size={13} className="text-amber-100 fill-amber-100" />
            <span>EXPIRED • NO DRIVER ACCEPTED</span>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-bold bg-black/15 px-2 py-0.5 rounded-full backdrop-blur-xs text-amber-50">
            <span>Action Needed</span>
          </div>
        </div>
      )}

      {/* High Priority / Urgent In-Flow Ribbon (Daytime only; Night rides retain existing night UI without redesign) */}
      {!isExpired && isHighOrUrgent && !isNightTrip && (
        <div className="w-full rounded-2xl px-3.5 py-1.5 mb-1 bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 text-white shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-black text-[11px] tracking-wide uppercase">
            <Flame size={13} className="text-amber-300 animate-pulse fill-amber-300" />
            <span>{isUrgent ? 'URGENT • HIGH PRIORITY' : 'HIGH PRIORITY RIDE'}</span>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full backdrop-blur-xs">
            <Zap size={10} className="text-yellow-300 fill-yellow-300" />
            <span>{isReopenedOpen && !isDriverView ? 'Re-opened' : 'Top Priority'}</span>
          </div>
        </div>
      )}

      {/* 1. Status & Filter Badges Row (Full Width - Clean Wrap) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <StatusBadge
          status={effectiveStatus}
          cancelledBy={booking.cancelledBy}
          viewerRole={viewerRole || (showDriverPay ? 'driver' : 'owner')}
          className={isNightTrip ? 'night-badge-open' : ''}
        />
        {isNightTrip && (
          <span className="badge text-[10px] night-chip-night font-black shadow-xs flex items-center gap-1">
            <Moon size={10} className="fill-indigo-300 text-indigo-300" />
            <span>NIGHT (+₹{nightAllowanceAmount})</span>
          </span>
        )}
        {isUrgent && effectiveStatus !== 'started' && effectiveStatus !== 'completed' && (
          <span className="badge text-[10px] bg-red-700 text-white font-black uppercase tracking-wide border-red-800 shadow-xs flex items-center gap-1 animate-pulse">
            <Flame size={10} className="fill-white" />
            URGENT
          </span>
        )}
        {isHighPriority && effectiveStatus !== 'started' && effectiveStatus !== 'completed' && (
          <span className="badge text-[10px] bg-rose-600 text-white font-black uppercase tracking-wide border-rose-700 shadow-xs flex items-center gap-1 animate-pulse">
            <Flame size={10} className="fill-white" />
            HIGH PRIORITY
          </span>
        )}
        {isNormalPriority && !isNightTrip && effectiveStatus !== 'started' && effectiveStatus !== 'completed' && (
          <span className="badge text-[10px] bg-slate-100 text-slate-700 border border-slate-300 font-bold shadow-2xs">
            Normal
          </span>
        )}
        {/* Dynamic OTP Badges for Owner (only visible once requested by driver) */}
        {!isDriverView && booking.status === 'booked' && booking.startOtpRequested && (
          <span className="badge bg-emerald-500 text-white font-black text-[10px] tracking-wider shadow-xs flex items-center gap-1 animate-pulse">
            <KeyRound size={10} className="fill-white" />
            <span>Start OTP: {booking.startOtp}</span>
          </span>
        )}
        {!isDriverView && booking.status === 'started' && booking.completeOtpRequested && (
          <span className="badge bg-amber-500 text-white font-black text-[10px] tracking-wider shadow-xs flex items-center gap-1 animate-pulse">
            <CheckCircle2 size={10} className="fill-white" />
            <span>End OTP: {booking.endOtp}</span>
          </span>
        )}
        {isReopenedOpen && !isDriverView && (
          <span className="badge text-[10px] bg-amber-500 text-white font-extrabold uppercase tracking-wide border-amber-600 shadow-xs flex items-center gap-1">
            <RotateCcw size={9} />
            RE-OPENED
          </span>
        )}
        <span
          className={`badge text-[10px] font-extrabold ${isNightTrip
            ? 'night-chip-neutral'
            : 'bg-white/90 text-[#142216] border border-white/90 shadow-2xs font-bold'
            }`}
        >
          {boardLabel}
        </span>
        <span
          className={`badge text-[10px] font-extrabold ${isNightTrip
            ? 'night-chip-highlight'
            : isAirportTrip
              ? 'bg-sky-100 text-sky-900 border border-sky-300/80 font-bold'
              : 'bg-lime-100 text-[#15220f] border border-lime-300/80 font-bold'
            }`}
        >
          {isAirportTrip
            ? booking.airportTransferType === 'drop'
              ? '✈ Airport Drop'
              : '✈ Airport Pickup'
            : isLong
              ? 'Long'
              : 'Local'}
        </span>
        {booking.flightNumber && (
          <span className="badge text-[10px] font-bold bg-sky-50 text-sky-900 border border-sky-200">
            Flight {booking.flightNumber}
          </span>
        )}
        {booking.city && (
          <span
            className={`badge text-[10px] font-extrabold ${isNightTrip
              ? 'night-chip-neutral'
              : 'bg-white/90 text-[#142216] border border-white/90 font-bold'
              }`}
          >
            📍 {booking.city}
          </span>
        )}
        {booking.isExtended && (
          <span className="badge badge-completed text-[9px] animate-pulse">
            Extended
          </span>
        )}
      </div>

      {/* 2. Route & Timer Box (Side-by-Side as in Design) */}
      <div
        className={`p-3 sm:p-3.5 rounded-2xl space-y-2 ${isNightTrip
          ? 'night-surface-box'
          : 'bg-white/85 border border-white/90'
          }`}
      >
        <div className="flex flex-col sm:flex-row items-stretch gap-3">
          {/* Left Column: Route Details */}
          <div className="min-w-0 flex-1 space-y-2 justify-center flex flex-col">
            {/* 1. Pickup Location */}
            <div className="flex items-start gap-2.5">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 shadow-xs mt-0.5 ${isHighOrUrgent
                  ? 'bg-rose-500/15 border border-rose-400/50 text-rose-700'
                  : isNightTrip
                    ? 'bg-indigo-500/25 border border-indigo-400 text-indigo-200'
                    : 'bg-emerald-500/15 border border-emerald-400 text-emerald-700'
                  }`}
              >
                <MapPin
                  size={11}
                  className={
                    isHighOrUrgent
                      ? 'text-rose-600'
                      : isNightTrip
                        ? 'text-indigo-200'
                        : 'text-emerald-700'
                  }
                />
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-[#6e806f]'
                    }`}
                >
                  Pickup Location
                </p>
                <p
                  className={`text-sm font-bold leading-snug break-words ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                    }`}
                >
                  {route.pickupArea}
                </p>
              </div>
            </div>

            {/* 2. Reaching Location (For Long Round Trip) */}
            {route.isLongRoundTrip && (
              <div
                className={`flex items-start gap-2.5 pt-2 border-t ${isNightTrip ? 'night-divider' : 'border-gray-100/80'
                  }`}
              >
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${isNightTrip
                    ? 'bg-blue-500/25 border border-blue-400 text-blue-200'
                    : 'bg-blue-500/15 border border-blue-400 text-blue-700'
                    }`}
                >
                  <Compass
                    size={11}
                    className={isNightTrip ? 'text-blue-200' : 'text-blue-700'}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-blue-700'
                      }`}
                  >
                    Reaching Location
                  </p>
                  <p
                    className={`text-sm font-bold leading-snug break-words ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                      }`}
                  >
                    {route.reachingArea}
                  </p>
                </div>
              </div>
            )}

            {/* 3. Final Return Drop-off (for Long Round Trip) OR Destination */}
            <div
              className={`flex items-start gap-2.5 pt-2 border-t ${isNightTrip ? 'night-divider' : 'border-gray-100/80'
                }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${route.isLongRoundTrip
                  ? isNightTrip
                    ? 'bg-indigo-500/25 border border-indigo-400 text-indigo-200'
                    : 'bg-emerald-500/15 border border-emerald-400'
                  : isNightTrip
                    ? 'bg-cyan-500/25 border border-cyan-400 text-cyan-200'
                    : 'bg-blue-500/15 border border-blue-400'
                  }`}
              >
                {isRoundTrip ? (
                  <ArrowRightLeft
                    size={11}
                    className={
                      route.isLongRoundTrip
                        ? isNightTrip
                          ? 'text-indigo-200'
                          : 'text-emerald-700'
                        : isNightTrip
                          ? 'text-cyan-200'
                          : 'text-blue-700'
                    }
                  />
                ) : (
                  <Navigation
                    size={11}
                    className={isNightTrip ? 'text-cyan-200' : 'text-blue-700'}
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-[#6e806f]'
                    }`}
                >
                  {route.isLongRoundTrip
                    ? 'Final Return Drop-off'
                    : isRoundTrip
                      ? 'Return / Destination'
                      : 'Destination'}
                </p>
                <p
                  className={`text-sm font-bold leading-snug break-words ${isNightTrip ? 'night-val-primary' : 'text-[#28382a]'
                    }`}
                >
                  {route.isLongRoundTrip
                    ? route.finalReturnArea
                    : isRoundTrip
                      ? isLong &&
                        booking.dropoffArea &&
                        booking.dropoffArea !== 'Returns to pickup' &&
                        booking.dropoffArea !== 'Return to pickup location'
                        ? booking.dropoffArea.includes('Return')
                          ? booking.dropoffArea
                          : `${booking.dropoffArea} (Return)`
                        : 'Returns to pickup location'
                      : booking.dropoffArea}
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Time Left Until Pickup Widget (Only shown to Drivers, not Owners) */}
          {isDriverView && booking.status !== 'cancelled' && booking.status !== 'completed' && (
            <div className="w-full sm:w-[235px] shrink-0 flex flex-col justify-center">
              <RidePickupTimerWidget
                date={booking.date}
                time={booking.time}
                status={booking.status}
                startDatetime={booking.startDatetime}
                className="w-full h-full"
                isNight={isNightTrip}
                isHighPriority={isHighOrUrgent}
              />
            </div>
          )}
        </div>
      </div>

      {showDriverInfo && booking.driverName && (
        <div
          className={`flex items-center gap-1.5 text-xs px-1 ${isNightTrip ? 'night-val-muted' : 'text-[#526353]'
            }`}
        >
          <span
            className={`font-semibold ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
              }`}
          >
            Driver: {booking.driverName}
          </span>
          <span
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isNightTrip
              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
              : 'bg-amber-500/15 text-amber-900 border border-amber-400/40'
              }`}
          >
            <Star size={9} className="fill-amber-400 text-amber-400" />
            <span>4.9</span>
          </span>
        </div>
      )}

      {/* 3. Details Row: Trip Type + Date + Time with AM/PM + Car Info */}
      <div
        className={`flex items-center gap-x-3 gap-y-1.5 text-xs flex-wrap px-1 ${isNightTrip ? 'night-val-secondary' : 'text-[#526353]'
          }`}
      >
        <span
          className={`flex items-center gap-1 font-bold ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
            }`}
        >
          {isRoundTrip ? (
            <ArrowRightLeft
              size={12}
              className={isNightTrip ? 'text-indigo-300' : 'text-[#84cc16]'}
            />
          ) : (
            <Compass
              size={12}
              className={isNightTrip ? 'text-indigo-300' : ''}
            />
          )}
          <span>
            {isRoundTrip
              ? isLong
                ? `${booking.durationDays || 1}days Round Trip`
                : 'Local Round Trip'
              : isLong
                ? 'Long One Way'
                : 'One Way'}
          </span>
        </span>
        <span className={isNightTrip ? 'text-slate-400 font-bold' : 'text-gray-300'}>•</span>
        <span className="flex items-center gap-1">
          <Calendar
            size={12}
            className={isNightTrip ? 'text-indigo-300' : 'text-[#6e806f]'}
          />
          <span className={isNightTrip ? 'font-bold night-val-primary' : ''}>
            {formattedDate}
          </span>
        </span>
        <span className={isNightTrip ? 'text-slate-400 font-bold' : 'text-gray-300'}>•</span>
        <span
          className={`flex items-center gap-1 font-bold ${isNightTrip ? 'night-time-val' : 'text-[#142216]'
            }`}
        >
          {isNightTrip ? (
            <Moon size={12} className="text-amber-300 fill-amber-300" />
          ) : (
            <Clock size={12} className="text-[#84cc16]" />
          )}
          <span>{formattedTime}</span>
        </span>
        <span className={isNightTrip ? 'text-slate-400 font-bold' : 'text-gray-300'}>•</span>
        <span className="flex items-center gap-1.5 capitalize">
          <img
            src={getCarImage(booking.car?.type || booking.carType)}
            alt="Car"
            className="w-5 h-3 object-contain shrink-0"
            loading="lazy"
          />
          <span
            className={`truncate max-w-[140px] ${isNightTrip ? 'night-val-primary font-medium' : ''
              }`}
          >
            {carLabel}
          </span>
        </span>
      </div>

      {/* 4. Price & View Details Row */}
      <div
        className={`flex items-center justify-between pt-3 border-t ${isHighOrUrgent
          ? 'border-rose-200/80'
          : isNightTrip
            ? 'night-divider'
            : 'border-white/60'
          }`}
      >
        {showDriverPay ? (
          <div>
            <p
              className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip
                ? 'night-label'
                : isHighOrUrgent
                  ? 'text-rose-800'
                  : 'text-[#6e806f]'
                }`}
            >
              {T.driverPay}
            </p>
            <p
              className={`text-lg font-black ${isNightTrip
                ? 'night-earn-val'
                : isHighOrUrgent
                  ? 'text-rose-700'
                  : 'text-[#142216]'
                }`}
            >
              {PRICING.currency}
              {cardDriverPay}
            </p>
            {nightAllowanceAmount > 0 && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold px-2 py-0.5 rounded-lg mt-1 shadow-xs ${isNightTrip
                    ? 'night-allowance-banner'
                    : 'text-amber-800 bg-amber-100/90 border border-amber-300'
                    }`}
                >
                  <Moon
                    size={10}
                    className={
                      isNightTrip ? 'text-amber-300 fill-amber-300' : 'text-amber-700'
                    }
                  />{' '}
                  Includes night drive allowance: ₹{nightAllowanceAmount}
                </span>
              )}
          </div>
        ) : (
          <div>
            <p
              className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip
                ? 'night-label'
                : isHighOrUrgent
                  ? 'text-rose-800'
                  : 'text-[#6e806f]'
                }`}
            >
              {T.estimatedPrice}
            </p>
            <p
              className={`text-lg font-black ${isNightTrip
                ? 'night-earn-val'
                : isHighOrUrgent
                  ? 'text-rose-700'
                  : 'text-[#142216]'
                }`}
            >
              {PRICING.currency}
              {cardOwnerPrice}
            </p>
            {nightAllowanceAmount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold night-allowance-banner px-2 py-0.5 rounded-lg mt-1 shadow-xs">
                <Moon size={10} className="text-amber-300 fill-amber-300" /> Includes night drive allowance: ₹{nightAllowanceAmount}
              </span>
            )}
          </div>
        )}

        {isExpired ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              id={`btn-card-cancel-${booking.id}`}
              disabled={isCancelling}
              onClick={handleCancelExpired}
              className="px-3 py-1.5 rounded-full text-xs font-bold border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-all cursor-pointer flex items-center gap-1 shadow-xs active:scale-95 disabled:opacity-50"
            >
              <X size={12} />
              <span>{isCancelling ? 'Cancelling…' : 'Cancel'}</span>
            </button>
            <button
              type="button"
              id={`btn-card-reschedule-${booking.id}`}
              disabled={isRescheduling}
              onClick={(e) => {
                e.stopPropagation()
                setShowRescheduleModal(true)
              }}
              className="px-3.5 py-1.5 rounded-full text-xs font-bold text-amber-950 transition-all shadow-xs flex items-center gap-1.5 border border-amber-400 hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-50"
              style={{
                background:
                  'linear-gradient(135deg, #fef08a 0%, #fde047 50%, #f59e0b 100%)',
                boxShadow: '0 4px 14px rgba(245, 158, 11, 0.35)',
              }}
            >
              <Calendar size={12} className="text-amber-900" />
              <span>Reschedule</span>
            </button>
          </div>
        ) : (
          <span
            className={`text-xs px-3.5 py-1.5 rounded-full font-bold transition-all shadow-sm flex items-center gap-1 border group-hover:scale-105 ${isHighOrUrgent
              ? 'border-rose-400 text-white'
              : isNightTrip
                ? 'night-btn-accept'
                : 'border-white/90 text-[#15220f]'
              }`}
            style={
              isHighOrUrgent
                ? {
                  background:
                    'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
                  boxShadow: '0 4px 14px rgba(225, 29, 72, 0.45)',
                }
                : isNightTrip
                  ? undefined
                  : {
                    background:
                      'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)',
                    boxShadow:
                      '0 4px 14px rgba(185, 230, 25, 0.4), inset 0 1px 1px #fff',
                  }
            }
          >
            <span>View Details</span>
            <ArrowRight size={12} />
          </span>
        )}
      </div>

      {showRescheduleModal && (
        <div onClick={(e) => e.stopPropagation()}>
          <RescheduleBookingModal
            currentDate={booking.date}
            currentTime={booking.time}
            isOpen={showRescheduleModal}
            loading={isRescheduling}
            onClose={() => setShowRescheduleModal(false)}
            onConfirm={handleConfirmReschedule}
          />
        </div>
      )}
    </div>
  )
}
