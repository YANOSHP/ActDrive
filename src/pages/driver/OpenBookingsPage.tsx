import { useState, useMemo } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '@/hooks/useAuth'
import { useOpenBookings, acceptBooking } from '@/hooks/useBookings'
import { toggleDriverOnline } from '@/hooks/useDrivers'
import { T } from '@/constants/text'
import { PRICING } from '@/config/pricing'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { StatusBadge } from '@/components/booking/StatusBadge'
import { formatDate, formatTime12h, formatDateTime12h } from '@/lib/timeUtils'
import {
  MapPin,
  Clock,
  Car,
  Calendar,
  Wifi,
  WifiOff,
  Zap,
  ArrowRight,
  ArrowRightLeft,
  Compass,
  Bus,
  Info,
  X,
  User,
  Star,
  ShieldCheck,
  Fuel,
  CreditCard,
  FileText
} from 'lucide-react'
import { requestNotificationPermission } from '@/lib/fcm'
import { Booking } from '@/types'

export default function OpenBookingsPage() {
  const { user, userDoc, driverDoc } = useAuth()
  // Fetch ALL open bookings across the application in real-time
  const { bookings: allBookings, loading } = useOpenBookings()
  const [cityFilter, setCityFilter] = useState<string>('all')
  const [accepting, setAccepting] = useState<string | null>(null)
  const [togglingOnline, setTogglingOnline] = useState(false)
  const [previewBooking, setPreviewBooking] = useState<Booking | null>(null)

  const isOnline = driverDoc?.online ?? false

  // Unique cities present across open bookings
  const availableCities = useMemo(() => {
    const set = new Set<string>()
    allBookings.forEach((b) => {
      if (b.city && b.city.trim()) set.add(b.city.trim())
    })
    return Array.from(set)
  }, [allBookings])

  // Displayed bookings (all by default, or filtered by selected city)
  const bookings = useMemo(() => {
    if (cityFilter === 'all') return allBookings
    return allBookings.filter(
      (b) => (b.city || '').toLowerCase().trim() === cityFilter.toLowerCase().trim()
    )
  }, [allBookings, cityFilter])

  const handleToggleOnline = async () => {
    if (!user) return
    setTogglingOnline(true)
    try {
      const nextState = !isOnline
      await toggleDriverOnline(user.uid, nextState)
      if (nextState && 'Notification' in window && Notification.permission === 'default') {
        requestNotificationPermission(user.uid)
      }
    } catch {
      toast.error(T.errorGeneric)
    } finally {
      setTogglingOnline(false)
    }
  }

  const handleAccept = async (bookingId: string) => {
    if (!userDoc || !user) return
    setAccepting(bookingId)
    try {
      const success = await acceptBooking(bookingId, {
        uid: user.uid,
        name: userDoc.name,
        phone: userDoc.phone,
      })
      if (success) toast.success('Ride accepted! Check My Rides.')
    } finally {
      setAccepting(null)
    }
  }

  return (
    <div className="page">
      <Header
        title={T.openBookings}
        showLogout
        right={
          <button
            id="btn-toggle-online"
            onClick={handleToggleOnline}
            disabled={togglingOnline}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer border"
            style={{
              background: isOnline
                ? 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)'
                : 'linear-gradient(135deg, rgba(255,255,255,0.85) 0%, rgba(240,248,242,0.6) 100%)',
              color: '#15220f',
              borderColor: 'rgba(255, 255, 255, 0.95)',
              boxShadow: isOnline
                ? '0 4px 14px rgba(185, 230, 25, 0.45), inset 0 1px 1px #fff'
                : '0 2px 8px rgba(70,95,80,0.08), inset 0 1px 1px #fff',
            }}
          >
            {isOnline ? <Wifi size={13} className="text-[#15220f]" /> : <WifiOff size={13} className="text-[#6e806f]" />}
            <span>{isOnline ? T.online : T.offline}</span>
            {isOnline && <span className="w-2 h-2 rounded-full bg-[#15220f] ml-0.5" />}
          </button>
        }
      />

      <div className="page-content px-4 py-3">
        {/* Live status bar */}
        <div className="flex items-center justify-between mb-3 px-1">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#daf83c] shadow-xs animate-pulse" />
              <p className="text-xs text-[#142216] font-bold">
                {bookings.length} Available Ride{bookings.length === 1 ? '' : 's'}
              </p>
            </div>
            <p className="text-xs text-[#2b3e02] font-semibold flex items-center gap-1 mt-0.5">
              <Zap size={11} className="text-[#84cc16]" />
              <span>Live Application Feed</span>
            </p>
          </div>
          {!isOnline && (
            <div className="text-[11px] font-semibold text-amber-800 bg-amber-500/15 border border-amber-500/30 px-3 py-1 rounded-full backdrop-blur-md">
              Go online to accept rides
            </div>
          )}
        </div>

        {/* City Filter Pills (when multiple cities exist or driver city is known) */}
        {availableCities.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 scrollbar-none text-xs">
            <button
              type="button"
              id="filter-all-cities"
              onClick={() => setCityFilter('all')}
              className={`px-3 py-1 rounded-full font-bold transition-all cursor-pointer border shrink-0 text-xs ${
                cityFilter === 'all'
                  ? 'bg-[#15220f] text-white border-[#15220f]'
                  : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
              }`}
            >
              All Rides ({allBookings.length})
            </button>
            {availableCities.map((c) => {
              const count = allBookings.filter(
                (b) => (b.city || '').toLowerCase().trim() === c.toLowerCase().trim()
              ).length
              return (
                <button
                  key={c}
                  type="button"
                  id={`filter-city-${c.toLowerCase()}`}
                  onClick={() => setCityFilter(c)}
                  className={`px-3 py-1 rounded-full font-semibold transition-all cursor-pointer border flex items-center gap-1 shrink-0 text-xs ${
                    cityFilter.toLowerCase() === c.toLowerCase()
                      ? 'bg-[#15220f] text-white border-[#15220f]'
                      : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                  }`}
                >
                  <MapPin size={10} className="text-[#84cc16]" />
                  <span>{c}</span>
                  <span className="opacity-70">({count})</span>
                </button>
              )
            })}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading open rides…</p>
            <p className="text-xs text-[#526353] mt-1">Connecting to live application ride feed</p>
          </div>
        ) : bookings.length === 0 ? (
          <div className="glass flex flex-col items-center justify-center py-14 px-6 text-center">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center mb-4 border border-white/90 shadow-md"
              style={{
                background: 'linear-gradient(135deg, rgba(218, 248, 60, 0.35) 0%, rgba(255, 255, 255, 0.7) 100%)',
              }}
            >
              <Car size={34} className="text-[#2b3e02]" />
            </div>
            <p className="text-[#142216] font-bold text-lg mb-1">{T.noOpenBookings}</p>
            <p className="text-[#526353] text-xs max-w-xs">New bookings confirmed by car owners will appear instantly here for all drivers</p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {bookings.map((booking) => {
              const dateStr = new Date(`${booking.date}T${booking.time}`).toLocaleDateString('en-IN', {
                weekday: 'short', day: 'numeric', month: 'short',
              })
              const isOneWay = Boolean(
                booking.subTripMode === 'one_way' ||
                booking.tripType === 'one_way' ||
                booking.returnTransportAcknowledged
              )
              const isRoundTrip = !isOneWay && (booking.tripType === 'round_trip' || booking.subTripMode === 'round_trip')
              const carLabel = booking.car?.name
                ? `${booking.car.name} (${booking.car.type})`
                : booking.carType
              const isAccepting = accepting === booking.id

              return (
                <div key={booking.id} className="card space-y-3">
                  {/* Route & Badges */}
                  <div className="flex items-start gap-2">
                    <div className="w-6 h-6 rounded-full bg-white/70 border border-white/90 flex items-center justify-center shrink-0 shadow-xs mt-0.5">
                      <MapPin size={13} className="text-[#2b3e02]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-[#142216] font-bold text-sm truncate">{booking.pickupArea}</p>
                        {booking.city && (
                          <span className="badge text-[9px] bg-white/90 text-[#142216] border border-white/90 font-bold">
                            📍 {booking.city}
                          </span>
                        )}
                      </div>
                      <p className="text-[#526353] text-xs truncate mt-0.5">
                        → {isRoundTrip ? 'Return to pickup location' : booking.dropoffArea}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                      <StatusBadge status={booking.status} />
                      {booking.isExtended && (
                        <span className="badge badge-completed text-[9px] animate-pulse">
                          Extended
                        </span>
                      )}
                      {isOneWay && (
                        <span className="badge text-[9px] bg-amber-100 text-amber-800 border-amber-300 font-bold flex items-center gap-1">
                          <Bus size={9} />
                          <span>Owner arranged return</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Trip Type & Schedule Details */}
                  <div className="grid grid-cols-3 gap-2 text-xs text-[#526353]">
                    <span className="flex items-center gap-1 font-semibold text-[#142216]">
                      {isRoundTrip ? <ArrowRightLeft size={11} className="text-[#84cc16]" /> : <Compass size={11} />}
                      <span>{isRoundTrip ? `${booking.durationDays || 1}d Round` : 'One Way'}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar size={11} className="text-[#6e806f]" />
                      <span>{formatDate(booking.date)}</span>
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-[#142216]">
                      <Clock size={11} className="text-[#84cc16]" />
                      <span>{formatTime12h(booking.time)}</span>
                    </span>
                  </div>

                  {/* Car & Customer Details Summary */}
                  <div className="p-2.5 rounded-2xl bg-white/60 border border-white/80 text-xs flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-bold text-[#142216] capitalize truncate">
                      <Car size={13} className="text-[#2b3e02]" />
                      <span>{carLabel}</span>
                    </span>
                    <span className="text-[11px] text-[#526353] capitalize">
                      {booking.car?.fuelType || 'Petrol'} · {booking.transmission}
                    </span>
                  </div>

                  {/* Owner preview & rating */}
                  <div className="flex items-center justify-between px-1 text-xs text-[#526353]">
                    <span className="flex items-center gap-1">
                      <User size={12} className="text-[#6e806f]" />
                      <span>Owner: <strong className="text-[#142216]">{booking.ownerName}</strong></span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[10px] font-bold">
                      <Star size={9} className="fill-amber-500 text-amber-500" />
                      <span>5.0</span>
                      <span className="opacity-70 font-normal ml-0.5">• Owner</span>
                    </span>
                  </div>

                  {/* Duration + earn */}
                  <div
                    className="flex items-center justify-between py-2 px-3 rounded-2xl border border-white/70"
                    style={{ background: 'rgba(255, 255, 255, 0.65)' }}
                  >
                    <div className="text-center">
                      <p className="text-[11px] text-[#6e806f]">Duration</p>
                      <p className="text-sm font-bold text-[#142216]">
                        {isRoundTrip ? `${booking.durationDays || 1} Days` : `${booking.durationHours}h`}
                      </p>
                    </div>
                    <div className="text-center">
                      <p className="text-[11px] text-[#6e806f]">Transmission</p>
                      <p className="text-sm font-bold text-[#142216] capitalize">{booking.transmission}</p>
                    </div>
                    <div className="text-center">
                      <p className="text-[11px] text-[#6e806f]">You earn</p>
                      <p className="text-lg font-extrabold font-editorial text-[#142216]">
                        {PRICING.currency}{booking.driverPay}
                      </p>
                    </div>
                  </div>

                  {/* Actions: View Details + Accept */}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      id={`btn-view-details-${booking.id}`}
                      onClick={() => setPreviewBooking(booking)}
                      className="btn-liquid-glass flex-1 !py-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Info size={14} className="text-[#84cc16]" />
                      <span>View Trip Details</span>
                    </button>

                    {isOnline ? (
                      <button
                        id={`btn-accept-${booking.id}`}
                        className="btn-brand flex-1 !py-2 text-xs font-bold"
                        disabled={!!accepting}
                        onClick={() => handleAccept(booking.id)}
                      >
                        {isAccepting ? (
                          <div className="w-4 h-4 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
                        ) : (
                          <>
                            <span>{T.acceptRide}</span>
                            <ArrowRight size={14} />
                          </>
                        )}
                      </button>
                    ) : (
                      <button
                        className="btn-liquid-glass flex-1 !py-2 text-xs font-bold opacity-70 cursor-not-allowed"
                        disabled
                      >
                        Go Online to Accept
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            FULL TRIP DETAILS INSPECTION MODAL (BEFORE ACCEPTING)
           ══════════════════════════════════════════════════════════════ */}
        {previewBooking && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="glass-panel w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-4 border border-white shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/60 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-[#15220f] text-[#daf83c] flex items-center justify-center">
                    <Car size={16} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#142216]">Full Trip Details</h3>
                    <p className="text-[11px] text-[#526353]">Inspect complete trip specifics before accepting</p>
                  </div>
                </div>
                <button
                  id="btn-close-trip-modal"
                  type="button"
                  onClick={() => setPreviewBooking(null)}
                  className="w-8 h-8 rounded-full bg-white/70 border border-white flex items-center justify-center text-[#142216] hover:bg-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Route */}
              <div className="p-3.5 rounded-2xl bg-white/80 border border-white space-y-2">
                <div className="flex items-center gap-1.5 text-xs text-[#526353]">
                  <MapPin size={12} className="text-[#84cc16]" />
                  <span>Route ({previewBooking.city})</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#84cc16] mt-1 shrink-0" />
                    <div>
                      <p className="text-xs text-[#526353]">Pickup</p>
                      <p className="text-sm font-bold text-[#142216]">{previewBooking.pickupArea}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-700 mt-1 shrink-0" />
                    <div>
                      <p className="text-xs text-[#526353]">Destination</p>
                      <p className="text-sm font-bold text-[#142216]">
                        {previewBooking.subTripMode === 'round_trip' || previewBooking.tripType === 'round_trip'
                          ? 'Returns to pickup location'
                          : previewBooking.dropoffArea}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Schedule (Formatted with AM/PM!) */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
                  <span className="text-[#526353] flex items-center gap-1">
                    <Calendar size={12} />
                    <span>Pickup Date</span>
                  </span>
                  <p className="font-bold text-sm text-[#142216]">{formatDate(previewBooking.date)}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
                  <span className="text-[#526353] flex items-center gap-1">
                    <Clock size={12} className="text-[#84cc16]" />
                    <span>Pickup Time</span>
                  </span>
                  <p className="font-bold text-sm text-[#142216]">{formatTime12h(previewBooking.time)}</p>
                </div>
              </div>

              {/* Vehicle Specs */}
              <div className="p-3.5 rounded-2xl bg-white/70 border border-white space-y-2 text-xs">
                <span className="font-bold text-[#142216] flex items-center gap-1.5">
                  <Car size={13} className="text-[#84cc16]" />
                  <span>Vehicle Specifications</span>
                </span>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#526353]">
                  <div>
                    <span>Car Model: </span>
                    <strong className="text-[#142216]">{previewBooking.car?.name || previewBooking.carType}</strong>
                  </div>
                  <div>
                    <span>Transmission: </span>
                    <strong className="text-[#142216] capitalize">{previewBooking.transmission}</strong>
                  </div>
                  <div>
                    <span>Fuel: </span>
                    <strong className="text-[#142216] capitalize">{previewBooking.car?.fuelType || 'Petrol'}</strong>
                  </div>
                  <div>
                    <span>Board Type: </span>
                    <strong className="text-[#142216]">
                      {previewBooking.boardType === 't_board' ? 'T-Board (Commercial)' : 'Own Board (Private)'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Owner Info & Essential Rating */}
              <div className="p-3.5 rounded-2xl bg-white/70 border border-white flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#15220f] text-white flex items-center justify-center font-bold">
                    {previewBooking.ownerName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-bold text-sm text-[#142216]">{previewBooking.ownerName}</p>
                    <p className="text-[10px] text-[#526353]">Car Owner · {previewBooking.city}</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-xs font-bold">
                    <Star size={11} className="fill-amber-500 text-amber-500" />
                    <span>5.0 Rating</span>
                  </span>
                  <p className="text-[10px] text-emerald-800 font-semibold mt-0.5">Verified Owner</p>
                </div>
              </div>

              {/* Special Notes from Owner */}
              {previewBooking.notes && (
                <div className="p-3 rounded-2xl bg-white/70 border border-white text-xs space-y-1">
                  <span className="font-bold text-[#142216] flex items-center gap-1">
                    <FileText size={12} className="text-[#84cc16]" />
                    <span>Owner Instructions:</span>
                  </span>
                  <p className="text-[#526353] italic">"{previewBooking.notes}"</p>
                </div>
              )}

              {/* Policy Notices */}
              {previewBooking.subTripMode === 'one_way' || previewBooking.tripType === 'one_way' ? (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-300 text-xs flex items-start gap-2">
                  <Bus size={16} className="text-amber-800 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-amber-950 leading-relaxed">
                    <strong>Return Transport Included:</strong> On one-way trips, the vehicle owner is required to arrange and pay for your return transport back home from the drop location.
                  </p>
                </div>
              ) : null}

              {/* Driver Net Pay Card */}
              <div className="p-4 rounded-2xl bg-linear-to-br from-[#daf83c]/30 to-white/90 border border-white shadow-xs flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#526353] font-semibold">Your Net Earnings</p>
                  <p className="text-2xl font-editorial font-extrabold text-[#142216]">
                    ₹{previewBooking.driverPay}
                  </p>
                  <p className="text-[10px] text-[#6e806f] mt-0.5">
                    {(previewBooking.fareSummary as any)?.formula || `${previewBooking.durationHours || 2}h duty`}
                  </p>
                </div>
                <span className="badge badge-completed text-xs font-bold">Direct Payout</span>
              </div>

              {/* Accept inside modal */}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPreviewBooking(null)}
                  className="btn-liquid-glass flex-1 py-3 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
                {isOnline ? (
                  <button
                    type="button"
                    id="btn-modal-accept-ride"
                    disabled={!!accepting}
                    onClick={async () => {
                      const id = previewBooking.id
                      setPreviewBooking(null)
                      await handleAccept(id)
                    }}
                    className="btn-brand flex-2 py-3 text-xs font-bold"
                  >
                    <span>Accept Ride (₹{previewBooking.driverPay})</span>
                    <ArrowRight size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="btn-liquid-glass flex-2 py-3 text-xs font-bold opacity-60 cursor-not-allowed"
                  >
                    Go Online to Accept
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      <BottomNav />
    </div>
  )
}
