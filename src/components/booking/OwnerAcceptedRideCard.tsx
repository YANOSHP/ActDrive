import { useNavigate } from 'react-router-dom'
import { Booking } from '@/types'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { getCarImage } from '@/constants/vehicleBodyTypes'
import {
  Phone,
  ShieldCheck,
  Star,
  MapPin,
  Calendar,
  Clock,
  ArrowRight,
  Compass,
  ArrowRightLeft,
  CheckCircle2,
  Navigation,
} from 'lucide-react'

interface OwnerAcceptedRideCardProps {
  booking: Booking
}

export function OwnerAcceptedRideCard({ booking }: OwnerAcceptedRideCardProps) {
  const navigate = useNavigate()

  const isRoundTrip = booking.subTripMode === 'round_trip' || booking.tripType === 'round_trip'
  const isLong =
    booking.tripType === 'long' ||
    booking.tripType === 'round_trip' ||
    (Boolean(booking.durationDays) && (booking.durationDays || 1) > 1) ||
    Boolean(booking.ratePerDay && booking.ratePerDay >= 1500)

  const formattedDate = formatDate(booking.date)
  const formattedTime = formatTime12h(booking.time)
  const isStarted = booking.status === 'started'

  const carLabel = booking.car?.name
    ? `${booking.car.name} (${booking.car.type})`
    : booking.carType || 'Car'

  return (
    <div
      className="w-full rounded-3xl p-4 sm:p-5 transition-all duration-200 border relative overflow-hidden text-left"
      style={{
        background:
          'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(240, 253, 244, 0.92) 100%)',
        borderColor: 'rgba(34, 197, 94, 0.35)',
        boxShadow: '0 8px 30px rgba(22, 101, 52, 0.08), 0 2px 8px rgba(0,0,0,0.04)',
      }}
    >
      {/* Top Banner: Celebration & Confirmation Beacon */}
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-emerald-500/20">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1">
            <CheckCircle2 size={13} className="text-emerald-600" />
            <span>{isStarted ? 'Trip In Progress' : 'Driver Confirmed'}</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(booking.isUrgent || booking.priority === 'urgent') && (
            <span className="badge text-[9px] bg-rose-600 text-white font-extrabold uppercase tracking-wide border-rose-700 shadow-xs animate-pulse">
              URGENT
            </span>
          )}
          {(booking.priority === 'high' || Boolean(booking.reopenedAt)) && (
            <span className="badge text-[9px] bg-amber-500 text-white font-extrabold uppercase tracking-wide border-amber-600 shadow-xs">
              RE-OPENED
            </span>
          )}
          {booking.status === 'cancel_requested' && (
            <span className="badge text-[9px] bg-amber-200 text-amber-900 border-amber-300 font-extrabold animate-pulse">
              Cancel Requested
            </span>
          )}
          <span className="badge text-[10px] bg-white/90 text-[#142216] border border-emerald-300 font-bold">
            #{booking.id}
          </span>
          <span className="badge text-[10px] bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
            {isLong ? 'Outstation' : 'Local'}
          </span>
        </div>
      </div>

      {/* Prominent Assigned Driver Profile Box */}
      <div className="p-3.5 rounded-2xl bg-white/80 border border-emerald-200/60 shadow-xs mb-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Driver Avatar Bubble */}
            <div className="relative shrink-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#15220f] to-[#2b3e02] text-[#daf83c] flex items-center justify-center font-bold text-lg shadow-sm border border-white">
                {(booking.driverName || 'D').charAt(0).toUpperCase()}
              </div>
              <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs border-2 border-white">
                <ShieldCheck size={11} />
              </div>
            </div>

            {/* Driver Details */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="font-bold text-sm text-[#142216] truncate">
                  {booking.driverName || 'Verified Driver'}
                </h4>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[10px] font-bold">
                  <Star size={9} className="fill-amber-500 text-amber-500" />
                  <span>4.9</span>
                </span>
              </div>
              <p className="text-[11px] text-[#526353] truncate mt-0.5">
                Assigned Professional Driver
              </p>
            </div>
          </div>

          {/* Quick Action: Call Driver Direct Button */}
          {booking.driverPhone && (
            <a
              id={`btn-call-driver-${booking.id}`}
              href={`tel:${booking.driverPhone}`}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer border border-emerald-300 active:scale-95 hover:bg-emerald-50"
              style={{
                background: 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)',
                color: '#15220f',
              }}
              title={`Call ${booking.driverName || 'Driver'}`}
            >
              <Phone size={13} className="fill-[#15220f]" />
              <span>Call</span>
            </a>
          )}
        </div>
      </div>

      {/* Trip Route */}
      <div className="space-y-1.5 mb-3 px-1">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#142216]">
          <div className="w-5 h-5 rounded-full bg-emerald-100 border border-emerald-300 flex items-center justify-center shrink-0">
            <MapPin size={11} className="text-emerald-800" />
          </div>
          <span className="truncate">{booking.pickupArea}</span>
          <span className="text-[#6e806f]">→</span>
          <span className="truncate text-[#38483a]">
            {isRoundTrip
              ? isLong && booking.dropoffArea && !booking.dropoffArea.includes('Return')
                ? `${booking.dropoffArea} (Return)`
                : 'Return to pickup'
              : booking.dropoffArea}
          </span>
        </div>

        {/* Schedule & Vehicle */}
        <div className="flex items-center gap-2 text-xs text-[#526353] flex-wrap ml-7">
          <span className="flex items-center gap-1 font-medium text-[#142216]">
            <Calendar size={12} className="text-[#6e806f]" />
            <span>{formattedDate}</span>
          </span>
          <span className="text-emerald-400">•</span>
          <span className="flex items-center gap-1 font-medium text-[#142216]">
            <Clock size={12} className="text-emerald-700" />
            <span>{formattedTime}</span>
          </span>
          <span className="text-emerald-400">•</span>
          <span className="flex items-center gap-1.5 capitalize">
            <img
              src={getCarImage(booking.car?.type || booking.carType)}
              alt="Car"
              className="w-5 h-3 object-contain shrink-0"
            />
            <span className="truncate max-w-[130px]">{carLabel}</span>
          </span>
        </div>
      </div>

      {/* Footer: Price & Details Action */}
      <div className="flex items-center justify-between pt-3 border-t border-emerald-500/20">
        <div>
          <p className="text-[10px] text-[#526353] font-medium uppercase tracking-wider">
            Total Driver Pay
          </p>
          <p className="text-base font-bold text-[#142216]">₹{booking.price}</p>
        </div>

        <button
          type="button"
          onClick={() => navigate(`/booking/${booking.id}`)}
          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shadow-xs cursor-pointer border border-white/90 bg-white/90 hover:bg-white text-[#142216] hover:scale-105"
        >
          <span>View Trip Details</span>
          <ArrowRight size={13} className="text-emerald-700" />
        </button>
      </div>
    </div>
  )
}
