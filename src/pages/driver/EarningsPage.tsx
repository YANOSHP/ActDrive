import { useAuth } from '@/hooks/useAuth'
import { useDriverBookings } from '@/hooks/useBookings'
import { T } from '@/constants/text'
import { PRICING } from '@/config/pricing'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { TrendingUp, Star, Car, IndianRupee } from 'lucide-react'
import { DriverCommissionCard } from '@/components/driver/DriverCommissionCard'

export default function EarningsPage() {
  const { user, driverDoc } = useAuth()
  const { bookings, loading } = useDriverBookings(user?.uid)

  const completed = bookings.filter((b) => b.status === 'completed')
  const totalEarned = completed.reduce((sum, b) => sum + b.driverPay, 0)

  return (
    <div className="page pb-24">
      <Header title="Earnings & Commission" showLogout />

      <div className="page-content px-4 py-3">
        {/* ActDrive commissions, paid by UPI after each ride */}
        {user?.uid && (
          <div className="mb-4">
            <DriverCommissionCard driverId={user.uid} />
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading earnings & payouts…</p>
            <p className="text-xs text-[#526353] mt-1">Calculating your completed trip earnings</p>
          </div>
        ) : completed.length === 0 ? (
          // Clean empty state when no transactions exist yet
          <div className="glass flex flex-col items-center justify-center py-16 px-6 text-center my-6">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center mb-4 border border-white/90 shadow-md"
              style={{
                background:
                  'linear-gradient(135deg, rgba(218, 248, 60, 0.45) 0%, rgba(255, 255, 255, 0.8) 100%)',
              }}
            >
              <TrendingUp size={34} className="text-[#2b3e02]" />
            </div>
            <h3 className="text-[#142216] font-bold text-lg mb-1">No transactions yet</h3>
            <p className="text-[#526353] text-xs max-w-xs">
              Complete your accepted rides to start earning payouts directly to your account.
            </p>
          </div>
        ) : (
          <>
            {/* Stats Key Insights only when data exists */}
            <div className="grid grid-cols-3 gap-2.5 mb-5">
              {[
                {
                  label: T.totalEarned,
                  value: `${PRICING.currency}${totalEarned}`,
                  icon: <IndianRupee size={17} />,
                  tag: 'Total',
                },
                {
                  label: T.totalRides,
                  value: driverDoc?.totalRides ?? completed.length,
                  icon: <Car size={17} />,
                  tag: 'Completed',
                },
                {
                  label: T.avgRating,
                  value: driverDoc?.rating ? driverDoc.rating.toFixed(1) : '5.0',
                  icon: <Star size={17} />,
                  tag: 'Rating',
                },
              ].map((stat) => (
                <div key={stat.label} className="glass !p-3 text-center flex flex-col items-center min-w-0">
                  <div className="liquid-icon-bubble mb-2 !w-8 !h-8">
                    {stat.icon}
                  </div>
                  <p className="text-lg sm:text-xl font-extrabold text-[#142216] truncate w-full">{stat.value}</p>
                  <p className="text-[10px] font-semibold text-[#526353] mt-0.5 truncate w-full">{stat.label}</p>
                  <span className="badge badge-open text-[9px] mt-2 !py-0.5 !px-2">
                    {stat.tag}
                  </span>
                </div>
              ))}
            </div>

            {/* Section Header */}
            <div className="flex items-center justify-between mb-3 px-1">
              <p className="text-xs font-bold text-[#1f3021] uppercase tracking-wider">
                Ride History ({completed.length})
              </p>
              <span className="text-[11px] text-[#526353]">All-time</span>
            </div>

            <div className="space-y-2.5">
              {completed.slice(0, 25).map((b) => (
                <div key={b.id} className="card !p-3.5 flex items-center gap-3">
                  <div className="liquid-icon-bubble !w-9 !h-9">
                    <Car size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-[#142216] font-semibold truncate">
                      {b.pickupArea} → {b.dropoffArea}
                    </p>
                    <p className="text-xs text-[#526353] mt-0.5">
                      {formatDate(b.date)} · {formatTime12h(b.time)} · {b.durationHours}h · {b.carType}
                    </p>
                  </div>
                  <p className="text-base font-extrabold text-[#2b3e02] shrink-0">
                    +{PRICING.currency}{b.driverPay}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <BottomNav />
    </div>
  )
}
