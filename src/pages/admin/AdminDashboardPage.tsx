import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { usePendingDrivers } from '@/hooks/useDrivers'
import { useAllBookings } from '@/hooks/useBookings'
import { useEscalatedCancelRequests } from '@/hooks/useCancelRequests'
import { T } from '@/constants/text'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import {
  Users,
  BookOpen,
  CheckCircle2,
  TrendingUp,
  ChevronRight,
  AlertCircle,
  Receipt,
  AlertTriangle,
  Megaphone,
  LifeBuoy,
  BarChart3,
  Tag,
  UserCheck,
} from 'lucide-react'

export default function AdminDashboardPage() {
  const navigate = useNavigate()
  const { userDoc } = useAuth()
  const { drivers: pendingDrivers } = usePendingDrivers()
  const { bookings } = useAllBookings()
  const { escalatedCount } = useEscalatedCancelRequests()

  const stats = [
    { label: 'Total Bookings', value: bookings.length, icon: <BookOpen size={18} />, tag: 'All' },
    { label: 'Pending Drivers', value: pendingDrivers.length, icon: <AlertCircle size={18} />, tag: 'Review' },
    { label: 'Completed Rides', value: bookings.filter(b => b.status === 'completed').length, icon: <CheckCircle2 size={18} />, tag: 'Success' },
    { label: 'Active Bookings', value: bookings.filter(b => ['open', 'booked', 'started'].includes(b.status)).length, icon: <TrendingUp size={18} />, tag: 'Live' },
  ]

  return (
    <div className="page pb-24">
      <Header title={T.adminDashboard} showLogout />

      <div className="page-content px-4 py-3">
        {/* Admin Header */}
        <div className="glass !p-4 mb-4">
          <p className="text-[#142216] font-bold text-base">
            Admin Console
          </p>
          <p className="text-xs text-[#526353] mt-0.5">
            Logged in as {userDoc?.name || 'Administrator'}
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          {stats.map((s) => (
            <div key={s.label} className="glass !p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <div className="liquid-icon-bubble !w-8 !h-8">
                  {s.icon}
                </div>
                <span className="badge badge-open text-[9px] !py-0.5 !px-2">
                  {s.tag}
                </span>
              </div>
              <p className="text-2xl font-extrabold text-[#142216]">{s.value}</p>
              <p className="text-[11px] font-semibold text-[#526353] mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Quick Actions */}
        <div className="flex items-center justify-between mb-3 px-1">
          <p className="text-xs font-bold text-[#1f3021] uppercase tracking-wider">
            Management
          </p>
          <span className="text-[11px] text-[#526353]">Quick links</span>
        </div>

        {/* GST Registration Limit Tracker */}
        {(() => {
          const completedRides = bookings.filter((b) => b.status === 'completed')
          const totalFeeRevenue = completedRides.reduce((sum, b) => {
            const fs = b.fareSummary as any
            const fee = fs?.platformRevenue || (fs?.ownerFee ? fs.ownerFee * 2 : 90)
            return sum + Number(fee || 0)
          }, 0)
          const limit = 2000000 // 20 Lakhs
          const pct = Math.min(100, Number(((totalFeeRevenue / limit) * 100).toFixed(2)))
          const remaining = Math.max(0, limit - totalFeeRevenue)

          return (
            <div className="glass !p-4 mb-4 space-y-2 border border-emerald-500/20">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#142216]">GST Registration Limit Tracker</p>
                  <p className="text-[11px] text-[#526353]">
                    Threshold: ₹20,00,000 (Turnover exemption)
                  </p>
                </div>
                <span className="badge badge-completed text-[10px] font-bold">
                  {pct >= 80 ? '⚠️ Action Required Soon' : '✅ Exempt (Pre-GST)'}
                </span>
              </div>

              <div className="flex justify-between items-baseline pt-1">
                <span className="text-xl font-black text-[#142216]">
                  ₹{totalFeeRevenue.toLocaleString('en-IN')}
                </span>
                <span className="text-xs font-semibold text-[#526353]">
                  ₹{remaining.toLocaleString('en-IN')} remaining
                </span>
              </div>

              {/* Progress bar */}
              <div className="w-full h-2 rounded-full bg-stone-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(2, pct)}%` }}
                />
              </div>

              <p className="text-[10px] text-stone-500 italic">
                ℹ Current status: You are operating below ₹20L annual platform commission. Keep gstEnabled=false until you reach this threshold.
              </p>
            </div>
          )
        })()}

        <div className="space-y-2.5">
          {[
            {
              label: 'Escalated Cancellations',
              count: `${escalatedCount} Pending Action`,
              path: '/admin/cancellations',
              icon: <AlertTriangle size={18} className={escalatedCount > 0 ? 'text-amber-700 animate-pulse' : ''} />,
              urgent: escalatedCount > 0,
            },
            {
              label: T.pendingDrivers,
              count: pendingDrivers.length,
              path: '/admin/drivers',
              icon: <Users size={18} />,
              urgent: pendingDrivers.length > 0,
            },
            {
              label: T.allBookings,
              count: bookings.length,
              path: '/admin/bookings',
              icon: <BookOpen size={18} />,
              urgent: false,
            },
            {
              label: 'Commission Payments',
              count: 'UPI payments, verification & UPI ID',
              path: '/admin/payments',
              icon: <Receipt size={18} />,
              urgent: false,
            },
            {
              label: 'Fees & Taxes Settings',
              count: 'Live GST, Charges & Collections',
              path: '/admin/fees',
              icon: <Receipt size={18} />,
              urgent: false,
            },
            {
              label: 'Car Owners Management',
              count: 'Directory & Account Controls',
              path: '/admin/owners',
              icon: <UserCheck size={18} />,
              urgent: false,
            },
            {
              label: 'Rate Card & Pricing',
              count: 'Local & Outstation Tariffs',
              path: '/admin/rates',
              icon: <Tag size={18} />,
              urgent: false,
            },
            {
              label: 'Broadcast Announcements',
              count: 'Notify Drivers & Owners',
              path: '/admin/announcements',
              icon: <Megaphone size={18} />,
              urgent: false,
            },
            {
              label: 'Support & Complaints',
              count: 'Tickets & Dispute Resolution',
              path: '/admin/support',
              icon: <LifeBuoy size={18} />,
              urgent: false,
            },
            {
              label: 'Analytics & Audit Logs',
              count: 'Revenue Reports & Security Logs',
              path: '/admin/analytics',
              icon: <BarChart3 size={18} />,
              urgent: false,
            },
          ].map((item) => (
            <button
              key={item.path}
              id={`admin-nav-${item.label.replace(/\s/g, '-').toLowerCase()}`}
              className="w-full flex items-center gap-3.5 p-3.5 rounded-3xl text-left transition-all border border-white/90 hover:scale-[1.01] active:scale-[0.99] cursor-pointer"
              style={{
                background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.8) 0%, rgba(240, 248, 242, 0.5) 100%)',
                backdropFilter: 'blur(20px)',
                boxShadow: '0 4px 14px rgba(70, 95, 80, 0.08), inset 0 1.5px 2px #fff',
              }}
              onClick={() => navigate(item.path)}
            >
              <div className="liquid-icon-bubble">
                {item.icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-[#142216]">{item.label}</p>
                <p className="text-xs text-[#526353]">{item.count} total</p>
              </div>
              {item.urgent && typeof item.count === 'number' && item.count > 0 && (
                <span
                  className="text-xs font-bold px-2.5 py-0.5 rounded-full shadow-sm"
                  style={{
                    background: 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)',
                    color: '#15220f',
                  }}
                >
                  {item.count} new
                </span>
              )}
              <ChevronRight size={18} className="text-[#6e806f]" />
            </button>
          ))}
        </div>
      </div>
      <BottomNav />
    </div>
  )
}
