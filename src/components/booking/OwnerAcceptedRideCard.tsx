import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Booking } from '@/types'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { formatPhoneDisplay, toTelHref } from '@/lib/phone'
import { getCarImage } from '@/constants/vehicleBodyTypes'
import toast from 'react-hot-toast'
import {
  Phone,
  ShieldCheck,
  Star,
  MapPin,
  Calendar,
  Clock,
  ArrowRight,
  Compass,
  CheckCircle2,
  Navigation,
  Share2,
  KeyRound,
  Sparkles,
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

  const effectiveDrop = isRoundTrip
    ? isLong && booking.dropoffArea && !booking.dropoffArea.includes('Return')
      ? `${booking.dropoffArea} (Return)`
      : 'Return to pickup'
    : booking.dropoffArea || 'Destination'

  const handleShareTrip = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const shareText =
      `🚗 ActDrive Live Ride Status (#${booking.id})\n` +
      `Chauffeur: ${booking.driverName || 'Professional Driver'} (${booking.driverPhone || 'On Duty'})\n` +
      `Vehicle: ${carLabel}\n` +
      `Trip: ${booking.pickupArea} → ${effectiveDrop}\n` +
      `Status: Driver currently on duty.`

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `ActDrive Ride #${booking.id}`,
          text: shareText,
        })
        return
      } catch {
        // User cancelled or share failed, fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareText)
      toast.success('Live ride details copied to clipboard!')
    } catch {
      toast.success('Ride details ready to share!')
    }
  }

  return (
    <div
      className={`w-full rounded-3xl p-4 sm:p-5 transition-all duration-300 border relative overflow-hidden text-left ${
        isStarted
          ? 'shadow-[0_12px_36px_rgba(16,185,129,0.18),0_0_0_1.5px_rgba(16,185,129,0.35)]'
          : 'shadow-[0_8px_30px_rgba(22,101,52,0.08),0_2px_8px_rgba(0,0,0,0.04)]'
      }`}
      style={{
        background: isStarted
          ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.99) 0%, rgba(236, 253, 245, 0.96) 100%)'
          : 'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(240, 253, 244, 0.92) 100%)',
        borderColor: isStarted ? 'rgba(16, 185, 129, 0.6)' : 'rgba(34, 197, 94, 0.35)',
      }}
    >
      {/* Top Banner: Real-Time Trip Status Beacon */}
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-emerald-500/20">
        <div className="flex items-center gap-2">
          {isStarted ? (
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-600 shadow-xs" />
              </span>
              <span className="text-xs font-black uppercase tracking-wider text-emerald-950 flex items-center gap-1.5">
                <span>Trip In Progress</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-extrabold text-[9px] uppercase tracking-wider shadow-2xs">
                Live
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1">
                <CheckCircle2 size={13} className="text-emerald-600" />
                <span>Driver Confirmed</span>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Hide pre-dispatch priority pills once ride has already started */}
          {!isStarted && (booking.isUrgent || booking.priority === 'urgent') && (
            <span className="badge text-[9px] bg-rose-600 text-white font-extrabold uppercase tracking-wide border-rose-700 shadow-xs animate-pulse">
              URGENT
            </span>
          )}
          {!isStarted && booking.priority === 'high' && !booking.isUrgent && (
            <span className="badge text-[9px] bg-rose-600 text-white font-extrabold uppercase tracking-wide border-rose-700 shadow-xs">
              HIGH PRIORITY
            </span>
          )}
          {booking.status === 'cancel_requested' && (
            <span className="badge text-[9px] bg-amber-200 text-amber-900 border-amber-300 font-extrabold animate-pulse">
              Cancel Requested
            </span>
          )}
          {isStarted && booking.completeOtpRequested && (
            <span className="badge text-[10px] bg-amber-500 text-white border-amber-600 font-extrabold animate-bounce shadow-xs">
              🔑 End OTP Ready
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
      <div className={`p-3.5 rounded-2xl border shadow-xs mb-3.5 transition-all ${
        isStarted
          ? 'bg-white/95 border-emerald-300/80 ring-1 ring-emerald-500/10'
          : 'bg-white/80 border-emerald-200/60'
      }`}>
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
              <p className="text-[11px] text-[#526353] truncate mt-0.5 flex items-center gap-1">
                {isStarted ? (
                  <span className="text-emerald-800 font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-ping inline-block" />
                    Chauffeur Active on Duty
                  </span>
                ) : (
                  <span>Assigned Professional Driver</span>
                )}
              </p>
            </div>
          </div>

          {/* Quick Action: Call Driver Direct Button */}
          {booking.driverPhone && (
            <a
              id={`btn-call-driver-${booking.id}`}
              href={toTelHref(booking.driverPhone)}
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer border border-emerald-300 active:scale-95 hover:bg-emerald-50"
              style={{
                background: 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)',
                color: '#15220f',
              }}
              title={`Call ${booking.driverName || 'Driver'} (${formatPhoneDisplay(booking.driverPhone)})`}
            >
              <Phone size={13} className="fill-[#15220f]" />
              <span>Call</span>
            </a>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          LIVE JOURNEY STATUS (EXCLUSIVE TO "TRIP IN PROGRESS")
         ══════════════════════════════════════════════════════════════ */}
      {isStarted ? (
        <div className="p-3.5 rounded-2xl bg-emerald-950/5 border border-emerald-500/25 mb-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-[#142216]">
            <div className="flex items-center gap-1.5 min-w-0 max-w-[45%]">
              <div className="w-5 h-5 rounded-full bg-emerald-100 border border-emerald-400 flex items-center justify-center shrink-0">
                <MapPin size={11} className="text-emerald-800" />
              </div>
              <span className="truncate">{booking.pickupArea}</span>
            </div>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold shadow-2xs shrink-0">
              <Navigation size={10} className="animate-spin" style={{ animationDuration: '4s' }} />
              <span>In Transit</span>
            </span>

            <div className="flex items-center gap-1.5 min-w-0 max-w-[45%] justify-end text-[#38483a]">
              <span className="truncate">{effectiveDrop}</span>
              <div className="w-2.5 h-2.5 rounded-full bg-stone-400 shrink-0" />
            </div>
          </div>

          {/* Animated Journey Road Bar */}
          <div className="relative w-full h-2 bg-emerald-200/70 rounded-full overflow-hidden">
            <div className="absolute top-0 left-0 bottom-0 w-3/5 bg-gradient-to-r from-emerald-500 via-lime-400 to-emerald-600 rounded-full animate-pulse shadow-xs" />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#526353] pt-0.5">
            <span className="flex items-center gap-1.5 capitalize text-[#142216] font-medium">
              <img
                src={getCarImage(booking.car?.type || booking.carType)}
                alt="Car"
                className="w-5 h-3 object-contain shrink-0"
              />
              <span className="truncate max-w-[150px]">{carLabel}</span>
            </span>
            <span className="font-extrabold text-emerald-900">
              {booking.durationHours || 1}h booked duty
            </span>
          </div>
        </div>
      ) : (
        /* Standard Static Route & Schedule (for upcoming / booked) */
        <div className="space-y-1.5 mb-3 px-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#142216]">
            <div className="w-5 h-5 rounded-full bg-emerald-100 border border-emerald-300 flex items-center justify-center shrink-0">
              <MapPin size={11} className="text-emerald-800" />
            </div>
            <span className="truncate">{booking.pickupArea}</span>
            <span className="text-[#6e806f]">→</span>
            <span className="truncate text-[#38483a]">{effectiveDrop}</span>
          </div>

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
      )}

      {/* ══════════════════════════════════════════════════════════════
          END OTP BANNER (CAR OWNER GIVES THIS TO DRIVER TO COMPLETE)
         ══════════════════════════════════════════════════════════════ */}
      {isStarted && booking.completeOtpRequested && (
        <div className="p-3 rounded-2xl bg-amber-500/15 border-2 border-amber-400 mb-3 flex items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <KeyRound size={16} />
            </div>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900 leading-tight">
                Driver Ready to Complete
              </p>
              <p className="text-[11px] text-amber-950 font-medium leading-tight mt-0.5">
                Share End OTP to complete the trip:
              </p>
            </div>
          </div>
          <div className="px-3.5 py-1.5 rounded-xl bg-amber-950 text-white font-mono font-black text-base tracking-widest shadow-xs shrink-0">
            {booking.endOtp || '7390'}
          </div>
        </div>
      )}

      {/* Footer: Price & Details Action */}
      <div className="flex items-center justify-between pt-3 border-t border-emerald-500/20">
        <div>
          <p className="text-[10px] text-[#526353] font-medium uppercase tracking-wider">
            Total Pay
          </p>
          <p className="text-base font-bold text-[#142216]">₹{booking.price}</p>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Share Live Status Button for In-Progress Trips */}
          {isStarted && (
            <button
              type="button"
              onClick={handleShareTrip}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-xs cursor-pointer border border-emerald-300 bg-white/95 hover:bg-white text-emerald-900 active:scale-95"
              title="Share live trip with family"
            >
              <Share2 size={12} className="text-emerald-700" />
              <span>Share</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigate(`/booking/${booking.id}`)}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shadow-xs cursor-pointer border active:scale-95 hover:scale-105 ${
              isStarted
                ? 'bg-gradient-to-r from-[#15220f] to-[#2b3e02] text-[#daf83c] border-[#15220f]'
                : 'border-white/90 bg-white/90 hover:bg-white text-[#142216]'
            }`}
          >
            <span>{isStarted ? 'View Live Hub' : 'View Trip Details'}</span>
            <ArrowRight size={13} className={isStarted ? 'text-[#daf83c]' : 'text-emerald-700'} />
          </button>
        </div>
      </div>
    </div>
  )
}

