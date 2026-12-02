import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useOwnerBookings } from '@/hooks/useBookings'
import { useOwnerPendingCancelRequests } from '@/hooks/useCancelRequests'
import { Home, PlusCircle, List, TrendingUp, Users, BookOpen, LayoutDashboard } from 'lucide-react'

export function BottomNav() {
  const { user, userDoc, driverDoc } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { bookings } = useOwnerBookings(userDoc?.role === 'owner' ? user?.uid : undefined)
  const { pendingCount: pendingCancelCount } = useOwnerPendingCancelRequests(
    userDoc?.role === 'owner' ? user?.uid : undefined
  )

  const acceptedCount = bookings.filter((b) => b.status === 'booked' || b.status === 'started').length

  const active = (path: string) => (pathname === path ? 'bottom-nav-item active' : 'bottom-nav-item')

  if (userDoc?.role === 'owner') {
    const isBookActive = pathname === '/' || pathname === '/book' || pathname === '/trip-type'
    const isBookingsActive = pathname === '/bookings' || pathname === '/my-bookings' || pathname.startsWith('/booking/')

    return (
      <nav className="bottom-nav">
        {/* Book is on the LEFT */}
        <button
          id="nav-create-booking"
          className={isBookActive ? 'bottom-nav-item active' : 'bottom-nav-item'}
          onClick={() => navigate('/')}
        >
          <PlusCircle size={19} />
          <span>Book</span>
        </button>

        <div className="nav-divider" />

        {/* Bookings is on the RIGHT */}
        <button
          id="nav-my-bookings"
          className={isBookingsActive ? 'bottom-nav-item active' : 'bottom-nav-item'}
          onClick={() => navigate('/bookings')}
        >
          <div className="relative flex items-center justify-center">
            <List size={19} />
            {pendingCancelCount > 0 ? (
              <span
                id="badge-pending-cancel-nav"
                className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-extrabold flex items-center justify-center border-2 border-white shadow-xs animate-pulse"
              >
                {pendingCancelCount > 9 ? '9+' : pendingCancelCount}
              </span>
            ) : acceptedCount > 0 ? (
              <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white animate-pulse" />
            ) : null}
          </div>
          <span>Bookings</span>
        </button>
      </nav>
    )
  }

  if (userDoc?.role === 'driver') {
    if (!(driverDoc?.approved && driverDoc?.status === 'approved')) {
      return null
    }
    return (
      <nav className="bottom-nav">
        <button id="nav-open-bookings" className={active('/')} onClick={() => navigate('/')}>
          <Home size={19} />
          <span>Rides</span>
        </button>
        <div className="nav-divider" />
        <button id="nav-my-rides" className={active('/my-rides')} onClick={() => navigate('/my-rides')}>
          <List size={19} />
          <span>My Rides</span>
        </button>
        <div className="nav-divider" />
        <button id="nav-earnings" className={active('/earnings')} onClick={() => navigate('/earnings')}>
          <TrendingUp size={19} />
          <span>Earnings</span>
        </button>
      </nav>
    )
  }

  if (userDoc?.role === 'admin') {
    return (
      <nav className="bottom-nav">
        <button id="nav-admin-home" className={active('/admin')} onClick={() => navigate('/admin')}>
          <LayoutDashboard size={19} />
          <span>Dashboard</span>
        </button>
        <div className="nav-divider" />
        <button id="nav-admin-drivers" className={active('/admin/drivers')} onClick={() => navigate('/admin/drivers')}>
          <Users size={19} />
          <span>Drivers</span>
        </button>
        <div className="nav-divider" />
        <button id="nav-admin-bookings" className={active('/admin/bookings')} onClick={() => navigate('/admin/bookings')}>
          <BookOpen size={19} />
          <span>Bookings</span>
        </button>
      </nav>
    )
  }

  return null
}
