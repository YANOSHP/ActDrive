import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useOwnerBookings } from '@/hooks/useBookings'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { T } from '@/constants/text'
import { VEHICLE_CATEGORY_OPTIONS, vehicleCategoryLabel } from '@/constants/vehicleCategory'
import { TripType, BoardType } from '@/types'
import { useRates } from '@/hooks/useRates'
import {
  ArrowRight,
  ArrowRightLeft,
  Compass,
  Calendar,
  Sparkles,
  Car,
  Tag,
  FileText,
  Utensils,
  CheckCircle2,
  Plane,
} from 'lucide-react'

const DURATION_PRESETS = [
  { label: '1 Day', days: 1 },
  { label: '2 Days', days: 2 },
  { label: '3 Days', days: 3 },
  { label: '1 Week', days: 7 },
]

export default function TripTypePage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { bookings } = useOwnerBookings(user?.uid)
  const { rates } = useRates()

  const acceptedBookings = bookings.filter(
    (b) => b.status === 'booked' || b.status === 'started'
  )
  const latestAccepted = acceptedBookings[0]

  const [selectedType, setSelectedType] = useState<TripType>('local')
  const [localBoard, setLocalBoard] = useState<BoardType>('own')
  const [longBoard, setLongBoard] = useState<BoardType>('own')
  const [airportBoard, setAirportBoard] = useState<BoardType>('own')
  const [durationDays, setDurationDays] = useState(2)
  const [isCustom, setIsCustom] = useState(false)
  const [customDays, setCustomDays] = useState(4)

  const isLongSelected = selectedType === 'long' || selectedType === 'round_trip'
  const isAirportSelected = selectedType === 'airport'
  const isLocalSelected = !isLongSelected && !isAirportSelected

  const activeBoard = isLongSelected ? longBoard : isAirportSelected ? airportBoard : localBoard
  const activeDays = isLongSelected ? (isCustom ? customDays : durationDays) : 1

  const handleContinue = () => {
    navigate(
      `/book?tripType=${selectedType}&durationDays=${activeDays}&boardType=${activeBoard}`
    )
  }

  // Strictly single price based on selected vehicle category (NEVER both at the same time!)
  const localRate = localBoard === 'own' ? rates.local.own : rates.local.t
  const longRatePerDay = longBoard === 'own' ? rates.long.own : rates.long.t
  const longEstimatedPay = longRatePerDay * activeDays
  const airportDayRate = airportBoard === 'own' ? rates.local.own : rates.local.t
  const airportHourlyRate = Math.round(airportDayRate / 12)
  const airportThreeHourRate = Math.round((airportDayRate * 3) / 12)

  return (
    <div className="page">
      <Header title="Book a Driver" showLogout />

      <div className="page-content px-4 py-3 space-y-4">
        {/* Banner: Driver Accepted Ride Notification Banner */}
        {latestAccepted && (
          <div
            id="banner-driver-accepted"
            onClick={() => navigate(`/booking/${latestAccepted.id}`)}
            className="p-3.5 rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-500/15 via-white/95 to-emerald-500/10 shadow-xs cursor-pointer hover:shadow-md transition-all flex items-center justify-between gap-3 group animate-in fade-in slide-in-from-top-2 duration-200"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <CheckCircle2 size={18} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-emerald-950">
                    Driver {latestAccepted.driverName} Accepted Your Ride!
                  </span>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                </div>
                <p className="text-[11px] text-[#526353] truncate">
                  Ride #{latestAccepted.id} · {latestAccepted.pickupArea} → {latestAccepted.dropoffArea}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-900 shrink-0 group-hover:translate-x-1 transition-transform">
              <span>View Ride</span>
              <ArrowRight size={12} />
            </span>
          </div>
        )}

        {/* Progress Step Header */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#daf83c] shadow-xs" />
            <p className="text-xs font-bold text-[#142216]">Step 1 of 2: Select Trip Type</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/rates-and-terms')}
            className="text-[11px] font-bold text-[#2b3e02] hover:underline flex items-center gap-1"
          >
            <FileText size={12} />
            <span>Rates & Terms</span>
          </button>
        </div>

        {/* Introduction */}
        <div className="glass !p-4">
          <h2 className="text-2xl font-bold text-[#142216] leading-tight mb-1">
            Where are you traveling?
          </h2>
          <p className="text-xs text-[#526353] leading-relaxed">
            Select your journey type below. All driver pay is calculated transparently per 12-hour duty day with verified professional drivers.
          </p>
        </div>

        {/* ─── EXACTLY TWO SELECTABLE CARDS ONLY ─── */}
        <div className="space-y-4">
          {/* ══════════════════════════════════════════
              CARD 1: LOCAL TRIP
             ══════════════════════════════════════════ */}
          <div
            id="card-local-trip"
            onClick={() => setSelectedType('local')}
            className={`w-full rounded-3xl p-4.5 transition-all duration-200 cursor-pointer border relative overflow-hidden ${isLocalSelected ? 'ring-2 ring-[#daf83c]' : 'opacity-85 hover:opacity-100'
              }`}
            style={{
              background: isLocalSelected
                ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(240, 250, 243, 0.9) 100%)'
                : 'linear-gradient(135deg, rgba(255, 255, 255, 0.72) 0%, rgba(240, 248, 242, 0.45) 100%)',
              borderColor: isLocalSelected ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.85)',
              boxShadow: isLocalSelected
                ? '0 12px 30px -4px rgba(70, 95, 80, 0.16), 0 0 18px 2px rgba(185, 225, 255, 0.55), inset 0 2px 3px #fff'
                : '0 4px 14px rgba(70, 95, 80, 0.06), inset 0 1.5px 2px #fff',
              backdropFilter: 'blur(20px)',
              transform: isLocalSelected ? 'scale(1.01)' : 'scale(1)',
            }}
          >
            {/* Header info inside Local Card */}
            <div className="flex items-start gap-3.5">
              <div
                className="liquid-icon-bubble !w-12 !h-12 shrink-0 transition-transform"
                style={{
                  background: isLocalSelected
                    ? 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)'
                    : 'rgba(255, 255, 255, 0.85)',
                  color: '#15220f',
                }}
              >
                <Compass size={24} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base text-[#142216]">{T.tripTypeLocal}</h3>
                  <div
                    className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0"
                    style={{
                      borderColor: isLocalSelected ? '#bde51b' : 'rgba(160, 180, 160, 0.6)',
                      background: isLocalSelected ? '#daf83c' : 'transparent',
                    }}
                  >
                    {isLocalSelected && <div className="w-2 h-2 bg-[#15220f] rounded-full" />}
                  </div>
                </div>

                <p className="text-xs text-[#526353] mt-1 leading-relaxed">
                  Local travel inside the city or metropolitan area. Prorated ₹1,300/12h (₹108/hr) for One Way, or daily duty for Round Trip.
                </p>
              </div>
            </div>

            {/* Embedded Pricing inside Local Card */}
            <div className="mt-4 pt-3.5 border-t border-white/80 space-y-3">
              <div onClick={(e) => e.stopPropagation()}>
                <label className="text-[11px] font-bold text-[#142216] block mb-1.5 flex items-center gap-1">
                  <Car size={13} className="text-[#84cc16]" />
                  <span>Vehicle Category (Round Trip)</span>
                </label>

                <select
                  id="select-local-vehicle-category"
                  aria-label="Local vehicle category"
                  value={localBoard}
                  onChange={(e) => {
                    setSelectedType('local')
                    setLocalBoard(e.target.value as BoardType)
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-white bg-white/90 text-sm font-semibold text-[#142216] shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#daf83c] cursor-pointer"
                >
                  {VEHICLE_CATEGORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-[#526353] uppercase tracking-wider block">
                    {vehicleCategoryLabel(localBoard)} rate
                  </span>
                  <p className="text-xl font-extrabold text-[#142216] mt-0.5">
                    ₹{localRate}/12h
                    <span className="text-[11px] font-sans font-normal text-[#526353] ml-1">
                      (₹{Math.round(localRate / 12)}/hr)
                    </span>
                  </p>
                </div>
              </div>

              {/* Obligation note */}
              <div className="flex items-center gap-1.5 text-[11px] text-[#526353] pt-1">
                <Utensils size={12} className="text-amber-600 shrink-0" />
                <span>Driver meals provided by owner at owner's cost</span>
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════
              CARD 2: LONG TRIP
             ══════════════════════════════════════════ */}
          <div
            id="card-long-trip"
            onClick={() => setSelectedType('long')}
            className={`w-full rounded-3xl p-4.5 transition-all duration-200 cursor-pointer border relative overflow-hidden ${isLongSelected ? 'ring-2 ring-[#daf83c]' : 'opacity-85 hover:opacity-100'
              }`}
            style={{
              background: isLongSelected
                ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(240, 250, 243, 0.9) 100%)'
                : 'linear-gradient(135deg, rgba(255, 255, 255, 0.72) 0%, rgba(240, 248, 242, 0.45) 100%)',
              borderColor: isLongSelected ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.85)',
              boxShadow: isLongSelected
                ? '0 12px 30px -4px rgba(70, 95, 80, 0.16), 0 0 18px 2px rgba(185, 225, 255, 0.55), inset 0 2px 3px #fff'
                : '0 4px 14px rgba(70, 95, 80, 0.06), inset 0 1.5px 2px #fff',
              backdropFilter: 'blur(20px)',
              transform: isLongSelected ? 'scale(1.01)' : 'scale(1)',
            }}
          >
            {/* Header info inside Long Trip Card */}
            <div className="flex items-start gap-3.5">
              <div
                className="liquid-icon-bubble !w-12 !h-12 shrink-0 transition-transform"
                style={{
                  background: isLongSelected
                    ? 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)'
                    : 'rgba(255, 255, 255, 0.85)',
                  color: '#15220f',
                }}
              >
                <ArrowRightLeft size={22} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base text-[#142216]">{T.tripTypeLong}</h3>
                  <div
                    className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0"
                    style={{
                      borderColor: isLongSelected ? '#bde51b' : 'rgba(160, 180, 160, 0.6)',
                      background: isLongSelected ? '#daf83c' : 'transparent',
                    }}
                  >
                    {isLongSelected && <div className="w-2 h-2 bg-[#15220f] rounded-full" />}
                  </div>
                </div>

                <p className="text-xs text-[#526353] mt-1 leading-relaxed">
                  Multi-day or outstation journey beyond city limits with dedicated driver accompaniment.
                </p>
              </div>
            </div>

            {/* Embedded Duration, Vehicle Category & Pay inside Long Trip Card */}
            <div className="mt-4 pt-3.5 border-t border-white/80 space-y-3">
              {/* Embedded Vehicle Category for Long Trip */}
              <div onClick={(e) => e.stopPropagation()}>
                <label className="text-[11px] font-bold text-[#142216] block mb-1.5 flex items-center gap-1">
                  <Car size={13} className="text-[#84cc16]" />
                  <span>Vehicle Category</span>
                </label>

                <select
                  id="select-long-vehicle-category"
                  aria-label="Vehicle category"
                  value={longBoard}
                  onChange={(e) => {
                    setSelectedType('long')
                    setLongBoard(e.target.value as BoardType)
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-white bg-white/90 text-sm font-semibold text-[#142216] shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#daf83c] cursor-pointer"
                >
                  {VEHICLE_CATEGORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Strictly single price display for Long Trip based on active vehicle category */}
              <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-[#526353] uppercase tracking-wider block">
                    {vehicleCategoryLabel(longBoard)} rate
                  </span>
                  <p className="text-xl font-extrabold text-[#142216] mt-0.5">
                    ₹{longRatePerDay}
                    <span className="text-[11px] font-sans font-normal text-[#526353] ml-1">
                      / day
                    </span>
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-[#526353] block font-semibold">
                    {activeDays} day{activeDays > 1 ? 's' : ''} pay:
                  </span>
                  <span className="font-bold text-base text-[#142216]">
                    ₹{longEstimatedPay}
                  </span>
                </div>
              </div>

              {/* Obligation note */}
              <div className="flex items-center gap-1.5 text-[11px] text-[#526353] pt-1">
                <Utensils size={12} className="text-amber-600 shrink-0" />
                <span>Driver meals and stay allowance/shelter provided by owner</span>
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════
              CARD 3: AIRPORT TRANSFER
             ══════════════════════════════════════════ */}
          <div
            id="card-airport-trip"
            onClick={() => setSelectedType('airport')}
            className={`w-full rounded-3xl p-4.5 transition-all duration-200 cursor-pointer border relative overflow-hidden ${isAirportSelected ? 'ring-2 ring-[#daf83c]' : 'opacity-85 hover:opacity-100'
              }`}
            style={{
              background: isAirportSelected
                ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(240, 250, 243, 0.9) 100%)'
                : 'linear-gradient(135deg, rgba(255, 255, 255, 0.72) 0%, rgba(240, 248, 242, 0.45) 100%)',
              borderColor: isAirportSelected ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.85)',
              boxShadow: isAirportSelected
                ? '0 12px 30px -4px rgba(70, 95, 80, 0.16), 0 0 18px 2px rgba(185, 225, 255, 0.55), inset 0 2px 3px #fff'
                : '0 4px 14px rgba(70, 95, 80, 0.06), inset 0 1.5px 2px #fff',
              backdropFilter: 'blur(20px)',
              transform: isAirportSelected ? 'scale(1.01)' : 'scale(1)',
            }}
          >
            <div className="flex items-start gap-3.5">
              <div
                className="liquid-icon-bubble !w-12 !h-12 shrink-0 transition-transform"
                style={{
                  background: isAirportSelected
                    ? 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)'
                    : 'rgba(255, 255, 255, 0.85)',
                  color: '#15220f',
                }}
              >
                <Plane size={22} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base text-[#142216]">{T.tripTypeAirport}</h3>
                  <div
                    className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0"
                    style={{
                      borderColor: isAirportSelected ? '#bde51b' : 'rgba(160, 180, 160, 0.6)',
                      background: isAirportSelected ? '#daf83c' : 'transparent',
                    }}
                  >
                    {isAirportSelected && <div className="w-2 h-2 bg-[#15220f] rounded-full" />}
                  </div>
                </div>

                <p className="text-xs text-[#526353] mt-1 leading-relaxed">
                  {T.tripTypeAirportDesc}. Optional flight number tracking for punctual terminal pickups &amp; drops.
                </p>
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-white/80 space-y-3">
              <div onClick={(e) => e.stopPropagation()}>
                <label className="text-[11px] font-bold text-[#142216] block mb-1.5 flex items-center gap-1">
                  <Car size={13} className="text-[#84cc16]" />
                  <span>Vehicle Category</span>
                </label>

                <select
                  id="select-airport-vehicle-category"
                  aria-label="Airport vehicle category"
                  value={airportBoard}
                  onChange={(e) => {
                    setSelectedType('airport')
                    setAirportBoard(e.target.value as BoardType)
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-white bg-white/90 text-sm font-semibold text-[#142216] shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#daf83c] cursor-pointer"
                >
                  {VEHICLE_CATEGORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-[#526353] uppercase tracking-wider block">
                    {vehicleCategoryLabel(airportBoard)} Transfer Rate
                  </span>
                  <p className="text-xl font-extrabold text-[#142216] mt-0.5">
                    ₹{airportThreeHourRate}
                    <span className="text-[11px] font-sans font-normal text-[#526353] ml-1">
                      (3h package • ₹{airportHourlyRate}/hr)
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Continue Button */}
        <div className="pt-2 pb-6">
          <button
            type="button"
            id="btn-continue-trip-type"
            onClick={handleContinue}
            className="btn-brand"
          >
            <span>Booking Form</span>
            <ArrowRight size={18} />
          </button>
        </div>
      </div>

      <BottomNav />
    </div>
  )
}
