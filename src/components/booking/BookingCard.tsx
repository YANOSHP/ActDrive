import { useNavigate } from 'react-router-dom'
import { Booking } from '@/types'
import { StatusBadge } from './StatusBadge'
import { T } from '@/constants/text'
import { PRICING } from '@/config/pricing'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { computeBookingPriority } from '@/lib/bookingPriority'
import { getTripRouteDetails } from '@/lib/tripRouteUtils'
import { RidePickupTimerWidget } from './RidePickupTimerWidget'
import { getCarImage } from '@/constants/vehicleBodyTypes'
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
} from 'lucide-react'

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
    booking.tripType === 'round_trip' ||
    (Boolean(booking.durationDays) && (booking.durationDays || 1) > 1) ||
    Boolean(booking.ratePerDay && booking.ratePerDay >= 1500)
  const route = getTripRouteDetails(booking)
  const boardLabel = booking.boardType === 't_board' ? 'T Board' : 'Own Board'

  const formattedDate = formatDate(booking.date)
  const formattedTime = formatTime12h(booking.time)

  const isDriverView = viewerRole === 'driver' || (!viewerRole && Boolean(showDriverPay))
  const computedPriority = computeBookingPriority(booking)
  const isUrgent = computedPriority === 'urgent'
  const isHighPriority = computedPriority === 'high'
  const isNormalPriority = computedPriority === 'normal'
  const isHighOrUrgent = isUrgent || isHighPriority

  const carLabel = booking.car?.name
    ? `${booking.car.name} (${booking.car.type})`
    : booking.carType || 'Sedan'

  return (
    <button
      className={`card w-full text-left cursor-pointer group relative overflow-hidden transition-all duration-300 space-y-3 ${
        isHighOrUrgent
          ? '!border-2 !border-rose-500/80 shadow-[0_8px_30px_rgba(244,63,94,0.18)] hover:shadow-[0_12px_36px_rgba(244,63,94,0.28)] ring-1 ring-rose-400/30'
          : ''
      }`}
      style={
        isHighOrUrgent
          ? {
              background:
                'linear-gradient(135deg, rgba(255, 241, 242, 0.96) 0%, rgba(255, 255, 255, 0.98) 50%, rgba(254, 226, 226, 0.92) 100%)',
            }
          : undefined
      }
      onClick={() => navigate(href)}
      aria-label={`Booking from ${booking.pickupArea} on ${formattedDate}`}
    >
      {/* High Priority / Urgent In-Flow Ribbon */}
      {isHighOrUrgent && (
        <div className="w-full rounded-2xl px-3.5 py-1.5 mb-1 bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 text-white shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-black text-[11px] tracking-wide uppercase">
            <Flame size={13} className="text-amber-300 animate-pulse fill-amber-300" />
            <span>{isUrgent ? 'URGENT • HIGH PRIORITY' : 'HIGH PRIORITY RIDE'}</span>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full backdrop-blur-xs">
            <Zap size={10} className="text-yellow-300 fill-yellow-300" />
            <span>{booking.reopenedAt && !isDriverView ? 'Re-opened' : 'Top Priority'}</span>
          </div>
        </div>
      )}

      {/* 1. Status & Filter Badges Row (Full Width - Clean Wrap) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <StatusBadge
          status={booking.status}
          cancelledBy={booking.cancelledBy}
          viewerRole={viewerRole || (showDriverPay ? 'driver' : 'owner')}
        />
        {isUrgent && (
          <span className="badge text-[10px] bg-red-700 text-white font-black uppercase tracking-wide border-red-800 shadow-xs flex items-center gap-1 animate-pulse">
            <Flame size={10} className="fill-white" />
            URGENT
          </span>
        )}
        {isHighPriority && (
          <span className="badge text-[10px] bg-rose-600 text-white font-black uppercase tracking-wide border-rose-700 shadow-xs flex items-center gap-1 animate-pulse">
            <Flame size={10} className="fill-white" />
            HIGH PRIORITY
          </span>
        )}
        {isNormalPriority && (
          <span className="badge text-[10px] bg-slate-100 text-slate-700 border border-slate-300 font-bold shadow-2xs">
            Normal
          </span>
        )}
        {Boolean(booking.reopenedAt) && !isDriverView && (
          <span className="badge text-[10px] bg-amber-500 text-white font-extrabold uppercase tracking-wide border-amber-600 shadow-xs flex items-center gap-1">
            <RotateCcw size={9} />
            RE-OPENED
          </span>
        )}
        <span className="badge text-[10px] bg-white/90 text-[#142216] border border-white/90 shadow-2xs font-bold">
          {boardLabel}
        </span>
        <span className="badge text-[10px] bg-lime-100 text-[#15220f] border border-lime-300/80 font-bold">
          {isLong ? 'Long' : 'Local'}
        </span>
        {booking.city && (
          <span className="badge text-[10px] bg-white/90 text-[#142216] border border-white/90 font-bold">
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
      <div className="p-3 sm:p-3.5 rounded-2xl bg-white/85 border border-white/90 space-y-2">
        <div className="flex flex-col sm:flex-row items-stretch gap-3">
          {/* Left Column: Route Details */}
          <div className="min-w-0 flex-1 space-y-2 justify-center flex flex-col">
            {/* 1. Pickup Location */}
            <div className="flex items-start gap-2.5">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 shadow-xs mt-0.5 ${
                  isHighOrUrgent
                    ? 'bg-rose-500/15 border border-rose-400/50 text-rose-700'
                    : 'bg-emerald-500/15 border border-emerald-400 text-emerald-700'
                }`}
              >
                <MapPin size={11} className={isHighOrUrgent ? 'text-rose-600' : 'text-emerald-700'} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-[#6e806f] font-semibold uppercase tracking-wider">Pickup Location</p>
                <p className="text-sm font-bold text-[#142216] leading-snug break-words">
                  {route.pickupArea}
                </p>
              </div>
            </div>

            {/* 2. Reaching Location (For Long Round Trip) */}
            {route.isLongRoundTrip && (
              <div className="flex items-start gap-2.5 pt-2 border-t border-gray-100/80">
                <div className="w-5 h-5 rounded-full bg-blue-500/15 border border-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Compass size={11} className="text-blue-700" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] text-blue-700 font-bold uppercase tracking-wider">Reaching Location</p>
                  <p className="text-sm font-bold text-[#142216] leading-snug break-words">
                    {route.reachingArea}
                  </p>
                </div>
              </div>
            )}

            {/* 3. Final Return Drop-off (for Long Round Trip) OR Destination */}
            <div className="flex items-start gap-2.5 pt-2 border-t border-gray-100/80">
              <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                route.isLongRoundTrip ? 'bg-emerald-500/15 border border-emerald-400' : 'bg-blue-500/15 border border-blue-400'
              }`}>
                {isRoundTrip ? (
                  <ArrowRightLeft size={11} className={route.isLongRoundTrip ? 'text-emerald-700' : 'text-blue-700'} />
                ) : (
                  <Navigation size={11} className="text-blue-700" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-[#6e806f] font-semibold uppercase tracking-wider">
                  {route.isLongRoundTrip
                    ? 'Final Return Drop-off'
                    : isRoundTrip
                    ? 'Return / Destination'
                    : 'Destination'}
                </p>
                <p className="text-sm font-semibold text-[#28382a] leading-snug break-words">
                  {route.isLongRoundTrip
                    ? route.finalReturnArea
                    : isRoundTrip
                    ? isLong && booking.dropoffArea && booking.dropoffArea !== 'Returns to pickup' && booking.dropoffArea !== 'Return to pickup location'
                      ? booking.dropoffArea.includes('Return') ? booking.dropoffArea : `${booking.dropoffArea} (Return)`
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
              />
            </div>
          )}
        </div>
      </div>

      {showDriverInfo && booking.driverName && (
        <div className="flex items-center gap-1.5 text-xs text-[#526353] px-1">
          <span className="font-semibold text-[#142216]">Driver: {booking.driverName}</span>
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[10px] font-bold">
            <Star size={9} className="fill-amber-500 text-amber-500" />
            <span>4.9</span>
          </span>
        </div>
      )}

      {/* 3. Details Row: Trip Type + Date + Time with AM/PM + Car Info */}
      <div className="flex items-center gap-x-3 gap-y-1.5 text-xs text-[#526353] flex-wrap px-1">
        <span className="flex items-center gap-1 font-semibold text-[#142216]">
          {isRoundTrip ? <ArrowRightLeft size={12} className="text-[#84cc16]" /> : <Compass size={12} />}
          <span>
            {isRoundTrip
              ? isLong
                ? `${booking.durationDays || 1}d Round Trip`
                : 'Local Round Trip'
              : isLong
                ? 'Long One Way'
                : 'One Way'}
          </span>
        </span>
        <span className="text-gray-300">•</span>
        <span className="flex items-center gap-1">
          <Calendar size={12} className="text-[#6e806f]" />
          <span>{formattedDate}</span>
        </span>
        <span className="text-gray-300">•</span>
        <span className="flex items-center gap-1 font-medium text-[#142216]">
          <Clock size={12} className="text-[#84cc16]" />
          <span>{formattedTime}</span>
        </span>
        <span className="text-gray-300">•</span>
        <span className="flex items-center gap-1.5 capitalize">
          <img
            src={getCarImage(booking.car?.type || booking.carType)}
            alt="Car"
            className="w-5 h-3 object-contain shrink-0"
            loading="lazy"
          />
          <span className="truncate max-w-[140px]">{carLabel}</span>
        </span>
      </div>

      {/* 4. Price & View Details Row */}
      <div
        className={`flex items-center justify-between pt-3 border-t ${
          isHighOrUrgent ? 'border-rose-200/80' : 'border-white/60'
        }`}
      >
        {showDriverPay ? (
          <div>
            <p className={`text-[11px] font-semibold ${isHighOrUrgent ? 'text-rose-800' : 'text-[#6e806f]'}`}>
              {T.driverPay}
            </p>
            <p className={`text-lg font-extrabold ${isHighOrUrgent ? 'text-rose-700' : 'text-[#142216]'}`}>
              {PRICING.currency}
              {booking.driverPay}
            </p>
          </div>
        ) : (
          <div>
            <p className={`text-[11px] font-semibold ${isHighOrUrgent ? 'text-rose-800' : 'text-[#6e806f]'}`}>
              {T.estimatedPrice}
            </p>
            <p className={`text-lg font-extrabold ${isHighOrUrgent ? 'text-rose-700' : 'text-[#142216]'}`}>
              {PRICING.currency}
              {booking.price}
            </p>
          </div>
        )}

        <span
          className={`text-xs px-3.5 py-1.5 rounded-full font-bold transition-all shadow-sm flex items-center gap-1 border group-hover:scale-105 ${
            isHighOrUrgent ? 'border-rose-400 text-white' : 'border-white/90 text-[#15220f]'
          }`}
          style={
            isHighOrUrgent
              ? {
                  background: 'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
                  boxShadow: '0 4px 14px rgba(225, 29, 72, 0.45)',
                }
              : {
                  background: 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)',
                  boxShadow: '0 4px 14px rgba(185, 230, 25, 0.4), inset 0 1px 1px #fff',
                }
          }
        >
          <span>View Details</span>
          <ArrowRight size={12} />
        </span>
      </div>
    </button>
  )
}
