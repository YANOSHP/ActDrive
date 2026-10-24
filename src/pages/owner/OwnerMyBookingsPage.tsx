import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useOwnerBookings } from '@/hooks/useBookings'
import { BookingCard } from '@/components/booking/BookingCard'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { T } from '@/constants/text'
import { Plus, Car } from 'lucide-react'

export default function OwnerMyBookingsPage() {
  const navigate = useNavigate()
  const { user, userDoc } = useAuth()
  const { bookings, loading } = useOwnerBookings(user?.uid)

  const openCount = bookings.filter((b) => b.status === 'open').length
  const bookedCount = bookings.filter((b) => b.status === 'booked' || b.status === 'started').length
  const completedCount = bookings.filter((b) => b.status === 'completed').length

  return (
    <div className="page pb-24">
      <Header
        title="My Bookings"
        showLogout
        right={
          bookings.length > 0 ? (
            <button
              id="btn-new-booking-header"
              onClick={() => navigate('/')}
              className="liquid-bubble-btn"
              aria-label="Create new booking"
            >
              <Plus size={20} />
            </button>
          ) : undefined
        }
      />

      <div className="page-content px-4 py-3">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading your bookings…</p>
            <p className="text-xs text-[#526353] mt-1">Retrieving your driver bookings and trip statuses</p>
          </div>
        ) : bookings.length === 0 ? (
          // ONE clean empty-state message (NO blank placeholder cards)
          <div className="glass flex flex-col items-center justify-center py-16 px-6 text-center my-6">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center mb-4 border border-white/90 shadow-md"
              style={{
                background:
                  'linear-gradient(135deg, rgba(218, 248, 60, 0.45) 0%, rgba(255, 255, 255, 0.8) 100%)',
              }}
            >
              <Car size={34} className="text-[#2b3e02]" />
            </div>
            <h3 className="text-[#142216] font-bold text-lg mb-1">No bookings yet</h3>
            <p className="text-[#526353] text-xs mb-6 max-w-xs">
              Book your first driver for local or outstation travel.
            </p>
            <button
              id="btn-create-first-booking"
              className="btn-brand max-w-xs"
              onClick={() => navigate('/')}
            >
              <Plus size={18} />
              <span>Book a Driver</span>
            </button>
          </div>
        ) : (
          // Real data exists: render greeting stats + cards
          <>
            <div className="glass !p-4 mb-4">
              <p className="text-[#142216] font-bold text-base">
                Welcome back{userDoc?.name ? `, ${userDoc.name}` : ''}!
              </p>
              <div className="flex items-center gap-2 mt-2">
                <span className="badge badge-open text-[10px]">{openCount} Open</span>
                <span className="badge badge-booked text-[10px]">{bookedCount} Active</span>
                <span className="badge badge-completed text-[10px]">{completedCount} Done</span>
              </div>
            </div>

            <div className="space-y-3">
              {bookings.map((b) => (
                <BookingCard key={b.id} booking={b} href={`/booking/${b.id}`} showDriverInfo />
              ))}
            </div>

            <button
              id="btn-book-another"
              className="btn-brand mt-5"
              onClick={() => navigate('/')}
            >
              <Plus size={18} />
              <span>Book Another Driver</span>
            </button>
          </>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
