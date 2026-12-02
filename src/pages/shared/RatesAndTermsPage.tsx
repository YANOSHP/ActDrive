import { useNavigate } from 'react-router-dom'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { useAuth } from '@/hooks/useAuth'
import { useRates } from '@/hooks/useRates'
import { T } from '@/constants/text'
import {
  FileText,
  Clock,
  Utensils,
  Home,
  ShieldCheck,
  Car,
  Tag,
  ArrowRight,
  Info,
  Sparkles,
  Bus,
} from 'lucide-react'

export default function RatesAndTermsPage() {
  const navigate = useNavigate()
  const { userDoc } = useAuth()
  const { rates, loading } = useRates()
  const isOwner = userDoc?.role === 'owner'

  const overtimeDisplay =
    rates.overtimeRatePerHour && rates.overtimeRatePerHour > 0
      ? `₹${rates.overtimeRatePerHour}/hr (after ${rates.overtimeAfterHours || rates.dayHours || 12} hours of duty)`
      : T.overtimeAsPerAgreement

  return (
    <div className="page">
      <Header title={T.ratesAndTermsTitle} showBack showLogout />

      <div className="page-content px-4 py-3 pb-24 space-y-4">
        {/* Hero Title Card */}
        <div className="glass !p-4 relative overflow-hidden">
          <div className="flex items-start gap-3">
            <div className="liquid-icon-bubble !w-11 !h-11 shrink-0 bg-gradient-to-br from-[#daf83c] to-[#bde51b] text-[#15220f]">
              <FileText size={22} />
            </div>
            <div className="flex-1">
              <h2 className="text-2xl font-bold text-[#142216] leading-tight">
                {T.ratesAndTermsTitle}
              </h2>
              <p className="text-xs text-[#526353] mt-1 leading-relaxed">
                {T.ratesAndTermsSubtitle}
              </p>
            </div>
          </div>
        </div>

        {/* 1. RATE CARD TABLE */}
        <div className="glass !p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-white/60 pb-2.5">
            <div className="flex items-center gap-1.5">
              <Tag size={16} className="text-[#84cc16]" />
              <h3 className="font-bold text-sm text-[#142216]">{T.rateCardTitle}</h3>
            </div>
            <span className="badge badge-open text-[10px]">Per Day (12h Duty)</span>
          </div>

          <p className="text-[11px] text-[#526353] leading-relaxed">
            Standard pricing applies per day of service across local journeys and outstation long trips.
          </p>

          {/* Pricing Table */}
          <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/60 shadow-xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-white/80 border-b border-white/80">
                  <th className="py-2.5 px-3 font-bold text-[#142216]">Trip Type</th>
                  <th className="py-2.5 px-3 font-bold text-[#142216] text-right">
                    Own Board
                    <span className="block text-[9px] font-normal text-[#526353]">Private</span>
                  </th>
                  <th className="py-2.5 px-3 font-bold text-[#142216] text-right">
                    T Board
                    <span className="block text-[9px] font-normal text-[#526353]">Commercial</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/60">
                <tr className="hover:bg-white/40 transition-colors">
                  <td className="py-3 px-3">
                    <p className="font-bold text-[#142216]">Local Trip</p>
                    <p className="text-[10px] text-[#526353]">Inside city (1 to 12 hrs)</p>
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-base text-[#142216]">
                    ₹{rates.local.own}
                    <span className="block text-[10px] font-sans font-normal text-[#526353]">
                      / 12h duty day
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-base text-[#142216]">
                    ₹{rates.local.t}
                    <span className="block text-[10px] font-sans font-normal text-[#526353]">
                      / 12h duty day
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-white/40 transition-colors">
                  <td className="py-3 px-3">
                    <p className="font-bold text-[#142216]">Long Trip</p>
                    <p className="text-[10px] text-[#526353]">Outstation duty</p>
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-base text-[#142216]">
                    ₹{rates.long.own}
                    <span className="block text-[10px] font-sans font-normal text-[#526353]">
                      / 12h duty day
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-base text-[#142216]">
                    ₹{rates.long.t}
                    <span className="block text-[10px] font-sans font-normal text-[#526353]">
                      / 12h duty day
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1 text-xs">
            <p className="font-bold text-[#142216]">Trip Direction & Calculation Rules:</p>
            <ul className="text-[11px] text-[#526353] list-disc list-inside space-y-0.5">
              <li><strong>Local One Way:</strong> Prorated by hours (₹{rates.local.own} ÷ 12 × hours driven, approx. ₹{Math.round(rates.local.own / 12)}/hr).</li>
              <li><strong>Long Trip One Way:</strong> Prorated by hours (Default rate ÷ 12 × hours driven).</li>
              <li><strong>Long Trip Round Trip:</strong> Standard rate per day × duration in days.</li>
              <li><strong>Platform Fees:</strong> ₹39 ActDrive fee + ₹19 Secure fee + ₹9 Convenience fee = ₹67 total.</li>
              <li><strong>One-Way Return Travel:</strong> Driver return transport is <em>not included in the fare</em>. The owner must arrange or book the driver's return travel from the drop location at the owner's expense.</li>
            </ul>
          </div>

          {/* Duty & Overtime Summary Box */}
          <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 text-[#142216] font-bold">
              <Clock size={14} className="text-[#84cc16]" />
              <span>{T.dutyNotice}</span>
            </div>
            <div className="flex items-start justify-between gap-2 pt-1 border-t border-white/60 text-[11px]">
              <span className="text-[#526353] font-semibold">{T.overtimePolicyTitle}:</span>
              <span className="text-[#142216] font-bold text-right">{overtimeDisplay}</span>
            </div>
          </div>
        </div>

        {/* 2. VEHICLE BOARD TYPES EXPLAINED */}
        <div className="glass !p-4 space-y-3">
          <div className="flex items-center gap-1.5 border-b border-white/60 pb-2">
            <Car size={16} className="text-[#84cc16]" />
            <h3 className="font-bold text-sm text-[#142216]">{T.boardTypeLabel}</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {/* Own Board */}
            <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#142216] text-sm">{T.ownBoard}</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-700 border">
                  Private Plate
                </span>
              </div>
              <p className="text-[#526353] text-[11px] leading-relaxed">
                Standard private passenger vehicle (white number plate for petrol/diesel/CNG, green for EV).
              </p>
            </div>

            {/* T Board */}
            <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#142216] text-sm">{T.tBoard}</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-[10px] font-bold text-amber-800 border border-amber-200">
                  Yellow Plate
                </span>
              </div>
              <p className="text-[#526353] text-[11px] leading-relaxed">
                Commercial / tourist taxi plate vehicle registered for commercial transport operations.
              </p>
            </div>
          </div>
        </div>

        {/* 3. OWNER OBLIGATIONS (MANDATORY & RECOMMENDATIONS) */}
        <div className="space-y-3">
          {/* Obligation 1: Meals (MANDATORY) */}
          <div
            id="card-meals-obligation"
            className="rounded-3xl p-4 border transition-all relative overflow-hidden"
            style={{
              background:
                'linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(254, 249, 235, 0.9) 100%)',
              borderColor: 'rgba(245, 158, 11, 0.35)',
              boxShadow: '0 8px 24px -4px rgba(245, 158, 11, 0.12), inset 0 1.5px 2px #fff',
            }}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-300 flex items-center justify-center shrink-0 text-amber-700">
                <Utensils size={20} />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#142216]">Driver Meals Obligation</h4>
                  <span className="badge text-[10px] bg-amber-100 text-amber-800 border-amber-300 font-bold">
                    Mandatory
                  </span>
                </div>
                <p className="text-xs text-[#142216] font-semibold mt-1.5 leading-relaxed">
                  "{T.driverMealsObligation}"
                </p>
                <p className="text-[11px] text-[#526353] mt-1.5 leading-relaxed">
                  Car owners must provide breakfast, lunch, and dinner directly or cover food expenses during the duty period.
                </p>
              </div>
            </div>
          </div>

          {/* Obligation 2: Driver Return Transport (One-Way Trips) (MANDATORY) */}
          <div
            id="card-return-transport-obligation"
            className="rounded-3xl p-4 border transition-all relative overflow-hidden"
            style={{
              background:
                'linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(254, 249, 235, 0.9) 100%)',
              borderColor: 'rgba(245, 158, 11, 0.35)',
              boxShadow: '0 8px 24px -4px rgba(245, 158, 11, 0.12), inset 0 1.5px 2px #fff',
            }}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-300 flex items-center justify-center shrink-0 text-amber-700">
                <Bus size={20} />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#142216]">Driver Return Transport (One-Way Trips)</h4>
                  <span className="badge text-[10px] bg-amber-100 text-amber-800 border-amber-300 font-bold">
                    Mandatory
                  </span>
                </div>
                <p className="text-xs text-[#142216] font-semibold mt-1.5 leading-relaxed">
                  "{T.driverReturnTransportObligation}"
                </p>
                <p className="text-[11px] text-[#526353] mt-1.5 leading-relaxed">
                  Since the driver is dropped at your destination, they need to return to their home location. The owner must arrange and cover transport on their own — this is not included in the driver fare.
                </p>
              </div>
            </div>
          </div>

          {/* Obligation 2: Shelter (RECOMMENDATION for >1 Day) */}
          <div
            id="card-shelter-recommendation"
            className="rounded-3xl p-4 border transition-all relative overflow-hidden"
            style={{
              background:
                'linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(240, 250, 243, 0.9) 100%)',
              borderColor: 'rgba(132, 204, 22, 0.35)',
              boxShadow: '0 8px 24px -4px rgba(70, 95, 80, 0.08), inset 0 1.5px 2px #fff',
            }}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-300 flex items-center justify-center shrink-0 text-emerald-700">
                <Home size={20} />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#142216]">Shelter / Fresh-up Area</h4>
                  <span className="badge text-[10px] bg-emerald-100 text-emerald-800 border-emerald-300 font-bold">
                    Recommendation
                  </span>
                </div>
                <p className="text-xs text-[#142216] font-semibold mt-1.5 leading-relaxed">
                  "{T.driverShelterRecommendation}"
                </p>
                <p className="text-[11px] text-[#526353] mt-1.5 leading-relaxed">
                  {T.driverShelterNoticeNote} A well-rested driver ensures peak safety and alertness for you and your family.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Action Button: Book Now (Owners only) */}
        {isOwner && (
          <div className="pt-2">
            <button
              type="button"
              id="btn-book-from-rates"
              onClick={() => navigate('/book')}
              className="btn-brand"
            >
              <span>Proceed to Book a Driver</span>
              <ArrowRight size={18} />
            </button>
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
