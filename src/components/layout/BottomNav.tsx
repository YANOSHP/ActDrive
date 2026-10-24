import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { Home, PlusCircle, List, TrendingUp, Users, BookOpen, LayoutDashboard } from 'lucide-react'

export function BottomNav() {
  const { userDoc } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const active = (path: string) => (pathname === path ? 'bottom-nav-item active' : 'bottom-nav-item')

  if (userDoc?.role === 'owner') {
    const isBookActive = pathname === '/' || pathname === '/book' || pathname === '/trip-type'
    const isBookingsActive = pathname === '/bookings' || pathname === '/my-bookings' || pathname.startsWith('/booking/')

    return (
      <nav className="bottom-nav safe-bottom">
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
          <List size={19} />
          <span>Bookings</span>
        </button>
      </nav>
    )
  }

  if (userDoc?.role === 'driver') {
    return (
      <nav className="bottom-nav safe-bottom">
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
      <nav className="bottom-nav safe-bottom">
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
