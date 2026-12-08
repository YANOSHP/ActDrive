import { useState, useEffect } from 'react'
import { useAllBookings, adminAssignDriver } from '@/hooks/useBookings'
import { useAllDrivers } from '@/hooks/useDrivers'
import { useAuth } from '@/hooks/useAuth'
import {
  adminForceCancelBooking,
  fetchSupabaseUser,
  fetchSupabaseDriver,
  updateSupabaseBookingStatus,
  logSupabaseAdminAction,
} from '@/services/supabaseService'
import { OwnerDriverMap } from '@/components/booking/OwnerDriverMap'
import toast from 'react-hot-toast'
import { T } from '@/constants/text'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { StatusBadge } from '@/components/booking/StatusBadge'
import { Booking, BookingStatus, UserDoc, DriverDoc } from '@/types'
import { PRICING } from '@/config/pricing'
import { extractFareBreakdown } from '@/lib/fareEngine'
import { formatDate, formatTime12h, formatDateTime12h, getRemainingHours } from '@/lib/timeUtils'
import { formatPhoneDisplay } from '@/lib/phone'
import {
  Search,
  MapPin,
  Calendar,
  Clock,
  Car,
  User,
  Star,
  ShieldCheck,
  Phone,
  Compass,
  ArrowRightLeft,
  X,
  CreditCard,
  FileText,
  Bus,
  Eye,
  UserCheck,
  AlertTriangle,
} from 'lucide-react'
import { vehicleCategoryLabel } from '@/constants/vehicleCategory'

const STATUS_FILTERS: (BookingStatus | 'all')[] = [
  'all',
  'open',
  'booked',
  'cancel_requested',
  'started',
  'completed',
  'cancelled',
  'expired',
]

export default function AllBookingsPage() {
  const { user, userDoc } = useAuth()
  const { bookings, loading } = useAllBookings()
  const { drivers: approvedDrivers } = useAllDrivers('approved')
  const [filter, setFilter] = useState<BookingStatus | 'all'>('all')
  const [atRiskOnly, setAtRiskOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null)
  const [ownerProfile, setOwnerProfile] = useState<UserDoc | null>(null)
  const [driverUserProfile, setDriverUserProfile] = useState<UserDoc | null>(null)
  const [driverRecord, setDriverRecord] = useState<DriverDoc | null>(null)
  const [assignDriverId, setAssignDriverId] = useState('')
  const [isAssigning, setIsAssigning] = useState(false)
  const [nextStatus, setNextStatus] = useState<'open' | 'booked' | 'started' | 'completed' | 'cancelled' | 'cancel_requested' | 'expired'>('open')
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [forceCancelReason, setForceCancelReason] = useState('')
  const [forceRefundAmount, setForceRefundAmount] = useState('0')
  const [isForceCancelling, setIsForceCancelling] = useState(false)

  const liveSelectedBooking = selectedBooking
    ? bookings.find((b) => b.id === selectedBooking.id) || selectedBooking
    : null

  useEffect(() => {
    if (!liveSelectedBooking) {
      setOwnerProfile(null)
      setDriverUserProfile(null)
      setDriverRecord(null)
      return
    }
    setNextStatus(
      (['open', 'booked', 'started', 'completed', 'cancelled', 'cancel_requested', 'expired'].includes(
        liveSelectedBooking.status
      )
        ? liveSelectedBooking.status
        : 'booked') as 'open' | 'booked' | 'started' | 'completed' | 'cancelled' | 'cancel_requested' | 'expired'
    )
    setAssignDriverId(liveSelectedBooking.driverId || '')

    let active = true
    if (liveSelectedBooking.ownerId) {
      fetchSupabaseUser(liveSelectedBooking.ownerId)
        .then((u) => {
          if (active) setOwnerProfile(u)
        })
        .catch(() => {})
    }
    if (liveSelectedBooking.driverId) {
      Promise.all([
        fetchSupabaseUser(liveSelectedBooking.driverId),
        fetchSupabaseDriver(liveSelectedBooking.driverId),
      ])
        .then(([du, dr]) => {
          if (active) {
            setDriverUserProfile(du)
            setDriverRecord(dr)
          }
        })
        .catch(() => {})
    } else {
      setDriverUserProfile(null)
      setDriverRecord(null)
    }

    return () => {
      active = false
    }
  }, [liveSelectedBooking?.id, liveSelectedBooking?.driverId, liveSelectedBooking?.ownerId, liveSelectedBooking?.status])

  const handleAdminUpdateStatus = async () => {
    if (!liveSelectedBooking || nextStatus === liveSelectedBooking.status) return
    setUpdatingStatus(true)
    try {
      await updateSupabaseBookingStatus(liveSelectedBooking.id, nextStatus)
      await logSupabaseAdminAction(
        user?.uid || 'admin',
        userDoc?.name || 'Admin',
        'BOOKING_STATUS_UPDATED',
        liveSelectedBooking.id,
        { from: liveSelectedBooking.status, to: nextStatus }
      ).catch(() => {})
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
      toast.success(`Booking status updated to ${nextStatus.replace('_', ' ')}!`)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update booking status')
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleAdminAssignDriver = async () => {
    if (!selectedBooking || !assignDriverId) return
    setIsAssigning(true)
    try {
      const res = await adminAssignDriver(selectedBooking.id, assignDriverId, user?.uid)
      if (res.success) {
        toast.success(`Driver successfully assigned to booking #${selectedBooking.id}!`)
        setSelectedBooking(null)
        setAssignDriverId('')
      } else {
        toast.error(res.error || 'Failed to assign driver')
      }
    } catch (err: any) {
      toast.error(err.message || 'Error assigning driver')
    } finally {
      setIsAssigning(false)
    }
  }

  const handleForceCancel = async () => {
    if (!selectedBooking) return
    setIsForceCancelling(true)
    try {
      const res = await adminForceCancelBooking({
        bookingId: selectedBooking.id,
        reason: forceCancelReason.trim() || 'Cancelled by Admin',
        refundAmount: Number(forceRefundAmount || 0),
        adminUid: user?.uid,
        adminName: userDoc?.name || 'Admin',
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to force cancel booking')
        return
      }
      toast.success(`Booking #${selectedBooking.id} force-cancelled by Admin.`)
      setForceCancelReason('')
      setForceRefundAmount('0')
      setSelectedBooking(null)
    } catch (err: any) {
      toast.error(err?.message || 'Error cancelling booking')
    } finally {
      setIsForceCancelling(false)
    }
  }

  const atRiskCount = bookings.filter((b) => {
    if (b.status === 'expired') return true
    if (b.status === 'open') {
      const rem = getRemainingHours(b.date, b.time, b.startDatetime)
      return rem !== null && rem <= 2
    }
    return false
  }).length

  const filtered = bookings
    .filter((b) => {
      if (atRiskOnly) {
        if (b.status === 'expired') return true
        if (b.status === 'open') {
          const rem = getRemainingHours(b.date, b.time, b.startDatetime)
          return rem !== null && rem <= 2
        }
        return false
      }
      return filter === 'all' || b.status === filter
    })
    .filter((b) => {
      if (!search) return true
      const s = search.toLowerCase()
      return (
        b.pickupArea.toLowerCase().includes(s) ||
        b.dropoffArea.toLowerCase().includes(s) ||
        b.city.toLowerCase().includes(s) ||
        b.ownerName.toLowerCase().includes(s) ||
        (b.driverName || '').toLowerCase().includes(s) ||
        b.id.toLowerCase().includes(s)
      )
    })

  return (
    <div className="page pb-24">
      <Header title={T.allBookings} showBack />

      <div className="page-content px-4 py-3">
        {/* Search & Filter Pills */}
        <div className="glass !p-3 mb-4 space-y-2.5">
          <div className="liquid-capsule-input">
            <div className="liquid-icon-bubble">
              <Search size={17} />
            </div>
            <input
              id="admin-search-bookings"
              className="liquid-inner-input"
              placeholder="Search area, city, owner, driver, or ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              id="filter-at-risk"
              onClick={() => setAtRiskOnly(!atRiskOnly)}
              className={`shrink-0 py-1.5 px-3 rounded-full text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
                atRiskOnly
                  ? 'bg-rose-700 text-white border-rose-800 shadow-sm animate-pulse'
                  : 'bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100'
              }`}
            >
              <AlertTriangle size={12} className={atRiskOnly ? 'text-white' : 'text-rose-600'} />
              <span>At-Risk & Expired ({atRiskCount})</span>
            </button>

            {STATUS_FILTERS.map((s) => (
              <button
                key={s}
                id={`filter-${s}`}
                onClick={() => {
                  setAtRiskOnly(false)
                  setFilter(s)
                }}
                className={`shrink-0 liquid-pill-opt capitalize ${
                  !atRiskOnly && filter === s ? 'active' : 'inactive'
                }`}
              >
                {s === 'all' ? `All (${bookings.length})` : s.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading all bookings…</p>
            <p className="text-xs text-[#526353] mt-1">
              Retrieving system-wide bookings and status history
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass flex flex-col items-center justify-center py-16 px-6 text-center">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center mb-3 border border-white/90 shadow-md"
              style={{
                background:
                  'linear-gradient(135deg, rgba(218, 248, 60, 0.35) 0%, rgba(255, 255, 255, 0.7) 100%)',
              }}
            >
              <Search size={28} className="text-[#2b3e02]" />
            </div>
            <p className="text-[#142216] font-bold text-base mb-1">
              {bookings.length === 0 ? 'No bookings yet' : 'No matching bookings'}
            </p>
            <p className="text-[#526353] text-xs max-w-xs">
              {bookings.length === 0
                ? 'Owner bookings created across India will appear here in real time.'
                : 'Try adjusting your search query or status filter.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((b) => {
              const formattedDate = formatDate(b.date)
              const formattedTime = formatTime12h(b.time)
              const isRoundTrip = b.tripType === 'round_trip' || b.subTripMode === 'round_trip'
              const isLong =
                b.tripType === 'long' ||
                b.tripType === 'round_trip' ||
                (Boolean(b.durationDays) && (b.durationDays || 1) > 1) ||
                Boolean(b.ratePerDay && b.ratePerDay >= 1500)
              const boardLabel = vehicleCategoryLabel(b.boardType)

              return (
                <div
                  key={b.id}
                  className="card !p-4 space-y-3 cursor-pointer transition-all hover:shadow-md"
                  onClick={() => setSelectedBooking(b)}
                >
                  {/* Badges & Route */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="badge text-[9px] bg-white/90 text-[#142216] border border-white/90 shadow-2xs font-bold">
                        {boardLabel}
                      </span>
                      <span className="badge text-[9px] bg-lime-100 text-[#15220f] border border-lime-300/80 font-bold">
                        {isLong ? 'Long' : 'Local'}
                      </span>
                      <StatusBadge
                        status={b.status}
                        cancelledBy={b.cancelledBy}
                        viewerRole="admin"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-[#142216]">
                        <MapPin size={14} className="text-[#84cc16] shrink-0" />
                        <span className="truncate">{b.pickupArea}</span>
                        <span className="text-[#526353] shrink-0">→</span>
                        <span className="truncate text-[#38483a]">
                          {isRoundTrip
                            ? isLong && b.dropoffArea && b.dropoffArea !== 'Returns to pickup' && b.dropoffArea !== 'Return to pickup location'
                              ? b.dropoffArea.includes('Return') ? b.dropoffArea : `${b.dropoffArea} (Return)`
                              : 'Return to pickup'
                            : b.dropoffArea}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#526353] mt-0.5 ml-5 truncate">
                        📍 {b.city} {b.state ? `(${b.state})` : ''} · ID: #{b.id}
                      </p>
                    </div>
                  </div>

                  {/* Date, Time with AM/PM, Trip Mode and Car */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-[#526353] pt-1 border-t border-white/60">
                    <span className="flex items-center gap-1">
                      <Calendar size={11} className="text-[#6e806f]" />
                      <span>{formattedDate}</span>
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-[#142216]">
                      <Clock size={11} className="text-[#84cc16]" />
                      <span>{formattedTime}</span>
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-[#142216]">
                      {isRoundTrip ? <ArrowRightLeft size={11} className="text-[#84cc16]" /> : <Compass size={11} />}
                      <span className="truncate">
                        {isRoundTrip
                          ? isLong
                            ? `${b.durationDays || 1}days Round`
                            : 'Local Round'
                          : isLong
                            ? 'Long One Way'
                            : 'One Way'}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 capitalize">
                      <Car size={11} className="text-[#6e806f]" />
                      <span className="truncate">{b.car?.name || b.carType}</span>
                    </span>
                  </div>

                  {/* Owner & Driver Row */}
                  <div className="p-2.5 rounded-2xl bg-white/70 border border-white flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <User size={13} className="text-[#526353] shrink-0" />
                      <span className="truncate">
                        Owner: <strong className="text-[#142216]">{b.ownerName}</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {b.driverName ? (
                        <span className="flex items-center gap-1 text-emerald-800 font-semibold text-[11px]">
                          <ShieldCheck size={12} className="text-emerald-600" />
                          <span>{b.driverName}</span>
                          <span className="inline-flex items-center gap-0.5 px-1 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[9px] font-bold">
                            <Star size={8} className="fill-amber-500 text-amber-500" />
                            <span>4.9</span>
                          </span>
                        </span>
                      ) : (
                        <span className="text-amber-800 font-medium text-[11px] bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-300">
                          Awaiting Driver
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Price & View Details button */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="shrink-0">
                      <span className="text-[10px] text-[#6e806f] block whitespace-nowrap">Total Fare</span>
                      <span className="text-base font-extrabold text-[#142216] whitespace-nowrap">
                        {PRICING.currency}{b.price}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedBooking(b)
                      }}
                      className="btn-liquid-glass !w-auto !py-2 !px-4 text-xs font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <Eye size={13} className="text-[#84cc16]" />
                      <span>View Full Details</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            ADMIN RIDE DETAILS INSPECTION MODAL
           ══════════════════════════════════════════════════════════════ */}
        {selectedBooking && (
          <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full sm:max-w-xl max-h-[92svh] overflow-y-auto overflow-x-hidden rounded-3xl p-4 sm:p-5 space-y-3.5 bg-[#f2f7f2] border border-white shadow-2xl text-[#142216]">
              {/* Modal Header */}
              <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 pb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#15220f] text-[#daf83c] flex items-center justify-center shrink-0">
                    <Car size={18} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-[#142216] truncate">Trip Inspection</h3>
                    <p className="text-[11px] font-medium text-[#4a5a4b] truncate">
                      ID: {selectedBooking.id}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge
                    status={selectedBooking.status}
                    cancelledBy={selectedBooking.cancelledBy}
                    viewerRole="admin"
                  />
                  <button
                    id="btn-close-admin-modal"
                    type="button"
                    onClick={() => setSelectedBooking(null)}
                    className="w-8 h-8 rounded-full bg-white border border-stone-200 flex items-center justify-center text-[#142216] hover:bg-stone-100 cursor-pointer shrink-0"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Route & City */}
              <div className="p-3.5 rounded-2xl bg-white border border-stone-200/80 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-[#4a5a4b]">
                  <span className="flex items-center gap-1 font-semibold">
                    <MapPin size={12} className="text-[#65a30d]" />
                    <span>Route & Region</span>
                  </span>
                  <span className="font-bold text-[#142216] capitalize truncate">
                    {selectedBooking.city} {selectedBooking.state ? `· ${selectedBooking.state}` : ''}
                  </span>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#84cc16] mt-1 shrink-0" />
                    <div>
                      <p className="text-[10px] text-[#526353]">Pickup Location</p>
                      <p className="text-sm font-bold text-[#142216]">{selectedBooking.pickupArea}</p>
                    </div>
                  </div>
                  {(selectedBooking.subTripMode === 'round_trip' || selectedBooking.tripType === 'round_trip') &&
                    (selectedBooking.tripType === 'long' || selectedBooking.tripType === 'round_trip' || (selectedBooking.durationDays && selectedBooking.durationDays > 1)) &&
                    (selectedBooking.dropoffArea && selectedBooking.dropoffArea !== 'Returns to pickup' && selectedBooking.dropoffArea !== 'Return to pickup location') && (
                      <div className="flex items-start gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 mt-1 shrink-0" />
                        <div>
                          <p className="text-[10px] text-[#526353]">Reaching Location (Destination)</p>
                          <p className="text-sm font-bold text-[#142216]">
                            {selectedBooking.drop?.address || selectedBooking.dropoffArea.replace(/\s*\(Return\)$/, '')}
                          </p>
                        </div>
                      </div>
                    )}
                  <div className="flex items-start gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-700 mt-1 shrink-0" />
                    <div>
                      <p className="text-[10px] text-[#526353]">Final Destination / Drop-off</p>
                      <p className="text-sm font-bold text-[#142216]">
                        {selectedBooking.subTripMode === 'round_trip' ||
                          selectedBooking.tripType === 'round_trip'
                          ? 'Returns to pickup location'
                          : selectedBooking.dropoffArea}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Schedule Timing (12h AM/PM) */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
                  <span className="text-[#526353] flex items-center gap-1">
                    <Calendar size={12} />
                    <span>Departure Date & Time</span>
                  </span>
                  <p className="font-bold text-sm text-[#142216]">
                    {formatDate(selectedBooking.date)}, {formatTime12h(selectedBooking.time)}
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
                  <span className="text-[#526353] flex items-center gap-1">
                    <Clock size={12} className="text-[#84cc16]" />
                    <span>Duration & Mode</span>
                  </span>
                  <p className="font-bold text-sm text-[#142216]">
                    {selectedBooking.subTripMode === 'round_trip' || selectedBooking.tripType === 'round_trip'
                      ? (selectedBooking.tripType === 'long' || selectedBooking.tripType === 'round_trip' || (selectedBooking.durationDays && selectedBooking.durationDays > 1))
                        ? `${selectedBooking.durationDays || 1} Days (Round Trip)`
                        : '12 Hours (Local Round Trip)'
                      : `${selectedBooking.durationHours || 2} Hours (One Way)`}
                  </p>
                </div>
              </div>

              {/* Vehicle Specifications */}
              <div className="p-3.5 rounded-2xl bg-white border border-stone-200/80 shadow-xs space-y-2 text-xs">
                <span className="font-bold text-[#142216] flex items-center gap-1.5">
                  <Car size={13} className="text-[#84cc16]" />
                  <span>Vehicle Specifications</span>
                </span>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#526353]">
                  <div>
                    <span>Model: </span>
                    <strong className="text-[#142216]">
                      {selectedBooking.car?.name || selectedBooking.carType}
                    </strong>
                  </div>
                  <div>
                    <span>Transmission: </span>
                    <strong className="text-[#142216] capitalize">
                      {selectedBooking.transmission}
                    </strong>
                  </div>
                  <div>
                    <span>Fuel: </span>
                    <strong className="text-[#142216] capitalize">
                      {selectedBooking.car?.fuelType || 'Petrol'}
                    </strong>
                  </div>
                  <div>
                    <span>Vehicle Category: </span>
                    <strong className="text-[#142216]">
                      {vehicleCategoryLabel(selectedBooking.boardType)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Owner Details Card */}
              <div className="p-3.5 rounded-2xl bg-white border border-stone-200/80 shadow-xs space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-white/60 pb-2">
                  <span className="font-bold text-[#142216] flex items-center gap-1.5">
                    <User size={13} className="text-[#84cc16]" />
                    <span>Owner / Customer Details</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-[10px] font-bold">
                    <Star size={9} className="fill-amber-500 text-amber-500" />
                    <span>5.0</span>
                    <span className="font-normal text-[9px] opacity-75">• Verified Owner</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#526353]">
                  <div>
                    <span>Name: </span>
                    <strong className="text-[#142216]">
                      {ownerProfile?.name || selectedBooking.ownerName}
                    </strong>
                  </div>
                  <div>
                    <span>Phone: </span>
                    <strong className="text-[#142216] font-mono">
                      {formatPhoneDisplay(ownerProfile?.phone || selectedBooking.ownerPhone) || 'Not provided'}
                    </strong>
                  </div>
                  <div>
                    <span>Email: </span>
                    <strong className="text-[#142216] break-all">
                      {ownerProfile?.email || 'Not provided'}
                    </strong>
                  </div>
                  <div>
                    <span>City: </span>
                    <strong className="text-[#142216] capitalize">
                      {ownerProfile?.city || selectedBooking.city}
                    </strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span>Pickup Location: </span>
                    <strong className="text-[#142216]">
                      {selectedBooking.pickup?.address || selectedBooking.pickupArea}
                    </strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span>Owner UID: </span>
                    <strong className="text-[#142216] font-mono text-[10px] break-all">
                      {selectedBooking.ownerId}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Driver Details & Assignment Status Card */}
              <div className="p-3.5 rounded-2xl bg-white border border-stone-200/80 shadow-xs space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-white/60 pb-2 gap-2 flex-wrap">
                  <span className="font-bold text-[#142216] flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-emerald-700" />
                    <span>Driver & Assignment Status</span>
                  </span>
                  {selectedBooking.driverId || selectedBooking.driverName ? (
                    <span className="badge badge-completed text-[10px] font-bold">
                      Assigned
                    </span>
                  ) : selectedBooking.status === 'open' ? (
                    <span className="badge badge-open text-[10px] font-bold">
                      Pending Assignment
                    </span>
                  ) : (
                    <span className="badge bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                      Not Yet Assigned
                    </span>
                  )}
                </div>

                {selectedBooking.driverId || selectedBooking.driverName ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#526353]">
                    <div>
                      <span>Driver Name: </span>
                      <strong className="text-[#142216]">
                        {selectedBooking.driverName ||
                          driverRecord?.personal?.fullName ||
                          driverUserProfile?.name ||
                          'Assigned Driver'}
                      </strong>
                    </div>
                    <div>
                      <span>Contact Number: </span>
                      <strong className="text-[#142216] font-mono">
                        {formatPhoneDisplay(selectedBooking.driverPhone || driverUserProfile?.phone) || 'N/A'}
                      </strong>
                    </div>
                    <div>
                      <span>Driver Status: </span>
                      <strong className="text-emerald-800">
                        {driverRecord
                          ? driverRecord.approved ? 'Approved' : driverRecord.status
                          : 'Confirmed'}
                      </strong>
                    </div>
                    <div>
                      <span>DL Number: </span>
                      <strong className="text-[#142216] font-mono">
                        {driverRecord?.licence?.dlNumber || driverRecord?.licenceNumber || 'N/A'}
                      </strong>
                    </div>
                    {driverRecord?.hasVehicle && driverRecord?.vehicle && (
                      <>
                        <div>
                          <span>Driver Vehicle: </span>
                          <strong className="text-[#142216]">
                            {driverRecord.vehicle.vehicleType || 'Registered Vehicle'}
                          </strong>
                        </div>
                        <div>
                          <span>Reg. Number: </span>
                          <strong className="text-[#142216] font-mono">
                            {driverRecord.vehicle.vehicleNumber || 'N/A'}
                          </strong>
                        </div>
                      </>
                    )}
                    <div className="sm:col-span-2">
                      <span>Driver UID: </span>
                      <strong className="text-[#142216] font-mono text-[10px] break-all">
                        {selectedBooking.driverId || 'N/A'}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#526353] italic">
                    No driver has been assigned yet. This booking is visible to approved drivers in{' '}
                    {selectedBooking.city}.
                  </p>
                )}
              </div>

              {/* Admin Driver Assignment / Reassignment Action */}
              {['open', 'expired', 'booked', 'driver_arrived', 'start_pending'].includes(
                selectedBooking.status
              ) && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-[#142216] flex items-center gap-1.5">
                      <UserCheck size={14} className="text-amber-700 shrink-0" />
                      <span>
                        {selectedBooking.driverId
                          ? 'Change / Reassign Driver'
                          : 'Admin Driver Assignment'}
                      </span>
                    </span>
                    <span className="badge bg-amber-200 text-amber-950 border border-amber-300 font-bold text-[9px] shrink-0">
                      Admin Only
                    </span>
                  </div>
                  <p className="text-[11px] text-[#4a5a4b] leading-relaxed">
                    {selectedBooking.driverId
                      ? 'Reassign this booking to a different approved driver.'
                      : 'Manually assign an approved driver to this unfulfilled or expired booking.'}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center pt-0.5">
                    <select
                      id="select-admin-assign-driver"
                      value={assignDriverId}
                      onChange={(e) => setAssignDriverId(e.target.value)}
                      className="w-full min-w-0 flex-1 rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-xs font-semibold text-[#142216] outline-none focus:border-[#84cc16]"
                    >
                      <option value="">Select an approved driver…</option>
                      {approvedDrivers.map((d) => {
                        const name = d.personal?.fullName || d.user?.name || 'Driver'
                        const phone = d.user?.phone || 'No phone'
                        const city = d.personal?.city || d.user?.city || 'Tamil Nadu'
                        return (
                          <option key={d.uid} value={d.uid}>
                            {name} ({formatPhoneDisplay(phone) || 'No phone'}) - {city}
                          </option>
                        )
                      })}
                    </select>
                    <button
                      type="button"
                      id="btn-admin-assign-driver"
                      disabled={!assignDriverId || isAssigning}
                      onClick={handleAdminAssignDriver}
                      className="btn-brand !w-full sm:!w-auto !py-2.5 !px-5 text-xs font-bold disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                      {isAssigning ? 'Assigning…' : 'Assign Driver'}
                    </button>
                  </div>
                </div>
              )}

              {/* Financial & Fee Breakdown Card */}
              {(() => {
                const breakdown = extractFareBreakdown(selectedBooking)
                return (
                  <div className="p-3.5 rounded-2xl bg-white border border-stone-200/80 shadow-xs space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-[#142216] flex items-center gap-1.5">
                        <CreditCard size={13} className="text-[#84cc16]" />
                        <span>Fare Summary &amp; Commission Breakdown</span>
                      </span>
                      <span
                        className={`badge text-[10px] font-bold ${
                          breakdown.isDriverFullModel
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                        }`}
                      >
                        {breakdown.isDriverFullModel
                          ? `Driver-Paid Commission (${breakdown.driverFeePercent}%)`
                          : selectedBooking.commissionOption === 'owner_upfront'
                            ? 'Owner-Paid Commission'
                            : 'Standard Commission'}
                      </span>
                    </div>

                    {/* Customer (Vehicle Owner) Breakdown */}
                    <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200/70 space-y-1.5 text-[11px]">
                      <p className="font-bold text-[#142216] text-xs">Customer (Vehicle Owner)</p>
                      <div className="flex items-center justify-between">
                        <span className="text-[#526353]">Base Fare:</span>
                        <span className="font-semibold text-[#142216]">
                          {PRICING.currency}{breakdown.baseFare}
                        </span>
                      </div>
                      {breakdown.hasNight && (
                        <div className="flex items-center justify-between text-amber-800">
                          <span>Night Drive Allowance:</span>
                          <span className="font-semibold">+{PRICING.currency}{breakdown.nightAllowance}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-[#526353]">{breakdown.ownerFeePercent}% Commission:</span>
                        <span className="font-semibold text-[#142216]">
                          +{PRICING.currency}{breakdown.ownerCommission}
                        </span>
                      </div>
                      {breakdown.gstEnabled && breakdown.ownerGst > 0 && (
                        <div className="flex items-center justify-between text-indigo-900">
                          <span>GST (18% on commission):</span>
                          <span className="font-semibold">+{PRICING.currency}{breakdown.ownerGst}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-stone-200 pt-1.5 text-xs">
                        <span className="font-bold text-[#142216]">Total Amount Payable:</span>
                        <span className="font-extrabold text-[#142216]">
                          {PRICING.currency}{breakdown.ownerTotalPayable}
                        </span>
                      </div>
                    </div>

                    {/* Driver Breakdown */}
                    <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200/70 space-y-1.5 text-[11px]">
                      <p className="font-bold text-[#142216] text-xs">Driver</p>
                      <div className="flex items-center justify-between">
                        <span className="text-[#526353]">
                          {breakdown.isDriverFullModel
                            ? 'Amount Collected from Customer:'
                            : 'Base Ride Fare:'}
                        </span>
                        <span className="font-semibold text-[#142216]">
                          {PRICING.currency}
                          {breakdown.isDriverFullModel
                            ? breakdown.driverCollectAmount
                            : breakdown.baseFare}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-rose-700">
                        <span>{breakdown.driverFeePercent}% Commission Deduction:</span>
                        <span className="font-semibold">
                          -{PRICING.currency}{breakdown.driverCommission}
                        </span>
                      </div>
                      {breakdown.hasNight && (
                        <div className="flex items-center justify-between text-amber-800">
                          <span>Night Drive Allowance:</span>
                          <span className="font-semibold">+{PRICING.currency}{breakdown.nightAllowance}</span>
                        </div>
                      )}
                      {breakdown.gstEnabled && breakdown.driverGst > 0 && (
                        <div className="flex items-center justify-between text-rose-700">
                          <span>GST (18% on commission):</span>
                          <span className="font-semibold">-{PRICING.currency}{breakdown.driverGst}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-stone-200 pt-1.5 text-xs">
                        <span className="font-bold text-[#142216]">Driver&apos;s Final Earnings:</span>
                        <span className="font-extrabold text-emerald-700">
                          {PRICING.currency}{breakdown.driverFinalEarnings}
                        </span>
                      </div>
                    </div>

                    {/* Platform Total & Formula */}
                    <div className="space-y-1 text-[11px] pt-0.5">
                      <div className="flex items-center justify-between font-bold text-[#142216]">
                        <span>
                          {breakdown.isDriverFullModel
                            ? `Total ActDrive Commission (${breakdown.driverFeePercent}% Driver-Paid):`
                            : `Total ActDrive Commission (${breakdown.ownerFeePercent}% + ${breakdown.driverFeePercent}%):`}
                        </span>
                        <span>{PRICING.currency}{breakdown.totalPlatformCommission}</span>
                      </div>
                      {breakdown.formula && (
                        <p className="text-[10px] text-[#6e806f] pt-0.5">
                          Formula: {breakdown.formula}
                        </p>
                      )}
                      {selectedBooking.paymentMethod && (
                        <div className="pt-1.5 mt-1 border-t border-stone-200/70 flex items-center justify-between text-emerald-900 font-semibold">
                          <span>Payment Settlement:</span>
                          <span className="badge badge-completed text-[10px]">
                            {selectedBooking.paymentMethod === 'cash' ? '💵 Cash Collected' : '📱 UPI Received'} ({PRICING.currency}{selectedBooking.collectedAmount || breakdown.driverFinalEarnings})
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* Notes & Obligations */}
              {selectedBooking.notes && (
                <div className="p-3 rounded-2xl bg-white/70 border border-white text-xs space-y-1">
                  <span className="font-bold text-[#142216] flex items-center gap-1">
                    <FileText size={12} className="text-[#84cc16]" />
                    <span>Customer Instructions:</span>
                  </span>
                  <p className="text-[#526353] italic">"{selectedBooking.notes}"</p>
                </div>
              )}

              {/* Live Trip Tracking Map for Active Rides */}
              {selectedBooking.driverId &&
                ['booked', 'driver_arrived', 'start_pending', 'started', 'complete_pending'].includes(
                  selectedBooking.status
                ) &&
                selectedBooking.pickup && (
                  <div className="rounded-2xl overflow-hidden border border-white/80">
                    <OwnerDriverMap
                      bookingId={selectedBooking.id}
                      driverId={selectedBooking.driverId}
                      pickup={selectedBooking.pickup}
                      drop={selectedBooking.drop}
                      status={selectedBooking.status}
                    />
                  </div>
                )}

              {/* Admin Update Booking Status */}
              <div className="p-3.5 rounded-2xl bg-white border border-stone-200/80 shadow-xs space-y-2 text-xs">
                <p className="font-bold text-[#142216]">Update Booking Status</p>
                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as any)}
                    className="w-full min-w-0 flex-1 rounded-2xl border border-stone-300 bg-white px-3 py-2.5 text-xs font-semibold text-[#142216] outline-none focus:border-[#84cc16]"
                  >
                    <option value="open">Open</option>
                    <option value="booked">Booked</option>
                    <option value="started">Started</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="expired">Expired</option>
                  </select>
                  <button
                    type="button"
                    disabled={updatingStatus || nextStatus === selectedBooking.status}
                    onClick={handleAdminUpdateStatus}
                    className="btn-brand !w-full sm:!w-auto !py-2.5 !px-5 text-xs font-bold shrink-0"
                  >
                    {updatingStatus ? 'Updating...' : 'Update Status'}
                  </button>
                </div>
              </div>

              {/* Admin Force Cancel & Refund Control */}
              {!['completed', 'cancelled', 'expired'].includes(selectedBooking.status) && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-2 text-xs">
                  <p className="font-bold text-rose-900 flex items-center gap-1.5">
                    <AlertTriangle size={13} />
                    <span>Admin Force Cancel & Refund</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={forceCancelReason}
                      onChange={(e) => setForceCancelReason(e.target.value)}
                      placeholder="Cancellation reason"
                      className="p-2 rounded-xl border border-rose-200 bg-white text-xs outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      value={forceRefundAmount}
                      onChange={(e) => setForceRefundAmount(e.target.value)}
                      placeholder="Refund amount (₹)"
                      className="p-2 rounded-xl border border-rose-200 bg-white text-xs outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isForceCancelling}
                    onClick={handleForceCancel}
                    className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-all cursor-pointer"
                  >
                    {isForceCancelling ? 'Cancelling...' : 'Force Cancel Booking'}
                  </button>
                </div>
              )}

              {/* Close Button */}
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="btn-brand w-full py-2.5 text-xs font-bold"
              >
                Close Inspection
              </button>
            </div>
          </div>
        )}
      </div>
      <BottomNav />
    </div>
  )
}
