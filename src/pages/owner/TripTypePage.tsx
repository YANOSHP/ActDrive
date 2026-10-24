import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { T } from '@/constants/text'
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
} from 'lucide-react'

const DURATION_PRESETS = [
  { label: '1 Day', days: 1 },
  { label: '2 Days', days: 2 },
  { label: '3 Days', days: 3 },
  { label: '1 Week', days: 7 },
]

export default function TripTypePage() {
  const navigate = useNavigate()
  const { rates } = useRates()

  const [selectedType, setSelectedType] = useState<TripType>('local')
  const [localBoard, setLocalBoard] = useState<BoardType>('own')
  const [longBoard, setLongBoard] = useState<BoardType>('own')
  const [durationDays, setDurationDays] = useState(2)
  const [isCustom, setIsCustom] = useState(false)
  const [customDays, setCustomDays] = useState(4)

  const isLongSelected = selectedType === 'long' || selectedType === 'round_trip'
  const isLocalSelected = !isLongSelected

  const activeBoard = isLongSelected ? longBoard : localBoard
  const activeDays = isLongSelected ? (isCustom ? customDays : durationDays) : 1

  const handleContinue = () => {
    navigate(
      `/book?tripType=${selectedType}&durationDays=${activeDays}&boardType=${activeBoard}`
    )
  }

  // Strictly single price based on selected board type (NEVER both at the same time!)
  const localRate = localBoard === 'own' ? rates.local.own : rates.local.t
  const longRatePerDay = longBoard === 'own' ? rates.long.own : rates.long.t
  const longEstimatedPay = longRatePerDay * activeDays

  return (
    <div className="page pb-15">
      <Header title="Book a Driver" showLogout />

      <div className="page-content px-4 py-3 space-y-4">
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
          <h2 className="font-editorial text-2xl font-bold text-[#142216] leading-tight mb-1">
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
              <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-[#526353] uppercase tracking-wider block">
                    Local Driver Rates
                  </span>
                  <p className="text-xl font-editorial font-extrabold text-[#142216] mt-0.5">
                    ₹1,300/12h
                    <span className="text-[11px] font-sans font-normal text-[#526353] ml-1">
                      (₹108/hr One Way) • From ₹1,000 / day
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

            {/* Embedded Duration, Board Type & Pay inside Long Trip Card */}
            <div className="mt-4 pt-3.5 border-t border-white/80 space-y-3">
              {/* Duration Selector embedded inside Long Card */}
              <div onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-[#142216] flex items-center gap-1">
                    <Calendar size={13} className="text-[#84cc16]" />
                    <span>Duration in Days</span>
                  </label>
                  <span className="text-xs font-bold font-editorial text-[#2b3e02]">
                    {isCustom ? `${customDays} Days` : `${durationDays} Day${durationDays > 1 ? 's' : ''}`}
                  </span>
                </div>

                {/* Duration pills */}
                <div className="grid grid-cols-4 gap-1.5 mb-2">
                  {DURATION_PRESETS.map((preset) => {
                    const isActive = !isCustom && durationDays === preset.days
                    return (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => {
                          setSelectedType('long')
                          setIsCustom(false)
                          setDurationDays(preset.days)
                        }}
                        className={`liquid-pill-opt !text-xs !py-1.5 ${isActive ? 'active' : 'inactive'
                          }`}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                </div>

                {/* Custom days stepper */}
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType('long')
                      setIsCustom(true)
                    }}
                    className={`text-[11px] font-bold flex items-center gap-1 ${isCustom ? 'text-[#142216]' : 'text-[#526353]'
                      }`}
                  >
                    <Sparkles size={11} className="text-[#84cc16]" />
                    <span>Custom Days</span>
                  </button>

                  {isCustom && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCustomDays(Math.max(1, customDays - 1))}
                        className="liquid-bubble-btn !w-6 !h-6 text-xs font-bold"
                      >
                        -
                      </button>
                      <span className="font-bold text-xs text-[#142216] w-6 text-center">
                        {customDays}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCustomDays(Math.min(30, customDays + 1))}
                        className="liquid-bubble-btn !w-6 !h-6 text-xs font-bold"
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Embedded Board Type for Long Trip */}
              <div onClick={(e) => e.stopPropagation()}>
                <label className="text-[11px] font-bold text-[#142216] block mb-1.5 flex items-center gap-1">
                  <Car size={13} className="text-[#84cc16]" />
                  <span>Vehicle Board Type</span>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType('long')
                      setLongBoard('own')
                    }}
                    className={`py-2 px-2.5 rounded-2xl border text-left transition-all ${longBoard === 'own'
                      ? 'bg-gradient-to-br from-white to-[#f0faf3] border-white shadow-xs ring-1 ring-[#daf83c]'
                      : 'bg-white/60 border-white text-[#526353]'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-xs text-[#142216]">Own Board</span>
                      <span className="w-2 h-2 rounded-full border border-slate-400 bg-white" />
                    </div>
                    <span className="text-[10px] text-[#526353] block">Private plate</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType('long')
                      setLongBoard('t_board')
                    }}
                    className={`py-2 px-2.5 rounded-2xl border text-left transition-all ${longBoard === 't_board'
                      ? 'bg-gradient-to-br from-white to-[#f0faf3] border-white shadow-xs ring-1 ring-[#daf83c]'
                      : 'bg-white/60 border-white text-[#526353]'
                      }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-xs text-[#142216]">T Board</span>
                      <span className="w-2 h-2 rounded-full border border-amber-500 bg-amber-400" />
                    </div>
                    <span className="text-[10px] text-[#526353] block">Yellow commercial</span>
                  </button>
                </div>
              </div>

              {/* Strictly single price display for Long Trip based on active board selection */}
              <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-[#526353] uppercase tracking-wider block">
                    {longBoard === 'own' ? 'Own Board Rate' : 'T Board Rate'}
                  </span>
                  <p className="text-xl font-editorial font-extrabold text-[#142216] mt-0.5">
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
                  <span className="font-editorial font-bold text-base text-[#142216]">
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
