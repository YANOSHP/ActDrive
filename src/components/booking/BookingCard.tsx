import { useNavigate } from 'react-router-dom'
import { Booking } from '@/types'
import { StatusBadge } from './StatusBadge'
import { T } from '@/constants/text'
import { PRICING } from '@/config/pricing'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { getCarImage } from '@/constants/vehicleBodyTypes'
import { MapPin, Clock, Car, Calendar, ArrowRight, ArrowRightLeft, Compass, Sparkles, Star } from 'lucide-react'

interface BookingCardProps {
  booking: Booking
  href: string
  showDriverPay?: boolean
  showDriverInfo?: boolean
}

export function BookingCard({ booking, href, showDriverPay, showDriverInfo }: BookingCardProps) {
  const navigate = useNavigate()
  const isRoundTrip = booking.subTripMode === 'round_trip' || booking.tripType === 'round_trip'
  const isLong =
    booking.tripType === 'long' ||
    booking.tripType === 'round_trip' ||
    (Boolean(booking.durationDays) && (booking.durationDays || 1) > 1) ||
    Boolean(booking.ratePerDay && booking.ratePerDay >= 1500)
  const boardLabel = booking.boardType === 't_board' ? 'T Board' : 'Own Board'

  const formattedDate = formatDate(booking.date)
  const formattedTime = formatTime12h(booking.time)

  const carLabel = booking.car?.name
    ? `${booking.car.name} (${booking.car.type})`
    : booking.carType || 'Sedan'

  return (
    <button
      className="card w-full text-left cursor-pointer group"
      onClick={() => navigate(href)}
      aria-label={`Booking from ${booking.pickupArea} on ${formattedDate}`}
    >
      {/* Header & Badges */}
      <div className="flex items-start justify-between mb-3 gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 text-[#142216] font-semibold text-sm">
            <div className="w-6 h-6 rounded-full bg-white/70 border border-white/90 flex items-center justify-center shrink-0 shadow-xs">
              <MapPin size={12} className="text-[#2b3e02]" />
            </div>
            <span className="truncate">{booking.pickupArea}</span>
            <span className="text-[#6e806f]">→</span>
            <span className="truncate text-[#38483a]">
              {isRoundTrip
                ? isLong && booking.dropoffArea && booking.dropoffArea !== 'Returns to pickup' && booking.dropoffArea !== 'Return to pickup location'
                  ? booking.dropoffArea.includes('Return') ? booking.dropoffArea : `${booking.dropoffArea} (Return)`
                  : 'Return to pickup'
                : booking.dropoffArea}
            </span>
          </div>
          {showDriverInfo && booking.driverName && (
            <div className="flex items-center gap-1.5 text-xs text-[#526353] mt-1 ml-7">
              <span className="font-semibold text-[#142216]">Driver: {booking.driverName}</span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[10px] font-bold">
                <Star size={9} className="fill-amber-500 text-amber-500" />
                <span>4.9</span>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
          <span className="badge text-[10px] bg-white/90 text-[#142216] border border-white/90 shadow-2xs font-bold">
            {boardLabel}
          </span>
          <span className="badge text-[10px] bg-lime-100 text-[#15220f] border border-lime-300/80 font-bold">
            {isLong ? 'Long' : 'Local'}
          </span>
          <StatusBadge status={booking.status} />
          {booking.isExtended && (
            <span className="badge badge-completed text-[9px] animate-pulse">
              Extended
            </span>
          )}
        </div>
      </div>

      {/* Details Row: Trip Type + Date + Time with AM/PM + Car Info */}
      <div className="flex items-center gap-2 text-xs text-[#526353] ml-1 flex-wrap">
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
        <span className="text-white/80">•</span>
        <span className="flex items-center gap-1">
          <Calendar size={12} className="text-[#6e806f]" />
          <span>{formattedDate}</span>
        </span>
        <span className="text-white/80">•</span>
        <span className="flex items-center gap-1 font-medium text-[#142216]">
          <Clock size={12} className="text-[#84cc16]" />
          <span>{formattedTime}</span>
        </span>
        <span className="text-white/80">•</span>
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

      {/* Price row */}
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/60">
        {showDriverPay ? (
          <div>
            <p className="text-[11px] text-[#6e806f] font-medium">{T.driverPay}</p>
            <p className="text-lg font-bold text-[#142216]">
              {PRICING.currency}
              {booking.driverPay}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-[11px] text-[#6e806f] font-medium">{T.estimatedPrice}</p>
            <p className="text-lg font-bold text-[#142216]">
              {PRICING.currency}
              {booking.price}
            </p>
          </div>
        )}

        <span
          className="text-xs px-3.5 py-1.5 rounded-full font-bold transition-all shadow-sm flex items-center gap-1 border border-white/90 group-hover:scale-105"
          style={{
            background: 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)',
            color: '#15220f',
            boxShadow: '0 4px 14px rgba(185, 230, 25, 0.4), inset 0 1px 1px #fff',
          }}
        >
          <span>View Details</span>
          <ArrowRight size={12} />
        </span>
      </div>
    </button>
  )
}
