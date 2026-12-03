import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAllDrivers } from '@/hooks/useDrivers'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { formatPhoneDisplay } from '@/lib/phone'
import { DriverDoc, UserDoc } from '@/types'
import {
  CheckCircle2,
  Search,
  Filter,
  User,
  Phone,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react'

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'submitted', label: 'Submitted' },
  { id: 'under_review', label: 'Under Review' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
]

export default function PendingDriversPage() {
  const navigate = useNavigate()
  const [statusFilter, setStatusFilter] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')

  const { drivers, loading } = useAllDrivers(statusFilter, searchTerm)

  return (
    <div className="page pb-24">
      <Header title="Driver Verification" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        {/* Search & Filter Bar */}
        <div className="glass !p-3 space-y-3">
          <div className="liquid-capsule-input">
            <div className="liquid-icon-bubble">
              <Search size={16} />
            </div>
            <input
              type="text"
              placeholder="Search by driver name, phone, city..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="liquid-inner-input text-xs"
            />
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((f) => {
              const active = statusFilter === f.id
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-all ${
                    active
                      ? 'bg-[#daf83c] text-[#15220f] shadow-xs'
                      : 'bg-white/70 text-[#526353] hover:text-[#15220f]'
                  }`}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Driver List */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading pending drivers…</p>
            <p className="text-xs text-[#526353] mt-1">Retrieving driver onboarding and verification applications</p>
          </div>
        ) : drivers.length === 0 ? (
          <div className="glass flex flex-col items-center justify-center py-16 px-6 text-center">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center mb-3 border border-white/90 shadow-md"
              style={{
                background:
                  'linear-gradient(135deg, rgba(218, 248, 60, 0.35) 0%, rgba(255, 255, 255, 0.7) 100%)',
              }}
            >
              <CheckCircle2 size={32} className="text-[#2b3e02]" />
            </div>
            <p className="text-[#142216] font-bold text-base mb-1">No Drivers Found</p>
            <p className="text-[#526353] text-xs">
              {searchTerm || statusFilter !== 'all'
                ? 'Try adjusting your search or filter.'
                : 'No driver applications have been received yet.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {drivers.map((driver) => {
              const name = driver.personal?.fullName || driver.user?.name || 'Driver'
              const phone = driver.user?.phone || 'No phone'
              const city = driver.personal?.city || driver.user?.city || 'City'
              const dl = driver.licence?.dlNumber || driver.licenceNumber || 'DL Pending'

              return (
                <button
                  key={driver.uid}
                  type="button"
                  onClick={() => navigate(`/admin/driver/${driver.uid}`)}
                  className="w-full text-left glass !p-4 transition-all hover:scale-[1.01] cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="liquid-icon-bubble !w-12 !h-12 shrink-0">
                      <User size={20} className="text-[#2b3e02]" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <p className="text-[#142216] font-bold text-sm truncate">{name}</p>
                        <div className="flex items-center gap-1 shrink-0">
                          {driver.approved && driver.status === 'approved' && driver.online && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                              Online
                            </span>
                          )}
                          <span
                            className={`badge text-[10px] uppercase font-bold shrink-0 ${
                              driver.approved && driver.status === 'approved'
                                ? 'badge-completed'
                                : driver.status === 'rejected'
                                ? 'bg-red-100 text-red-700'
                                : 'badge-open'
                            }`}
                          >
                            {driver.approved && driver.status === 'approved'
                              ? 'Approved & Active'
                              : driver.status === 'submitted'
                              ? 'Pending Approval'
                              : driver.status === 'under_review'
                              ? 'Under Review'
                              : driver.status === 'rejected'
                              ? 'Rejected'
                              : 'Draft'}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-[#526353] flex items-center gap-1.5">
                        <Phone size={12} />
                        <span className="font-mono">{formatPhoneDisplay(phone) || 'No phone'}</span>
                        <span>•</span>
                        <span>{city}</span>
                      </p>

                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/80 border border-white text-[#142216] font-semibold">
                          DL: {dl}
                        </span>
                        {driver.hasVehicle && (
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-lime-100 text-lime-800 font-semibold">
                            Own Car
                          </span>
                        )}
                      </div>
                    </div>

                    <ChevronRight
                      size={18}
                      className="text-[#6e806f] group-hover:translate-x-0.5 transition-transform"
                    />
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
