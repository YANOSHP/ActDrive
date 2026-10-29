import { useAuth } from '@/hooks/useAuth'
import { useDriverBookings } from '@/hooks/useBookings'
import { BookingCard } from '@/components/booking/BookingCard'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { T } from '@/constants/text'
import { Car } from 'lucide-react'

export default function DriverMyBookingsPage() {
  const { user, userDoc } = useAuth()
  const { bookings, loading } = useDriverBookings(user?.uid)

  const activeRides = bookings.filter((b) => b.status === 'booked' || b.status === 'started').length
  const completedRides = bookings.filter((b) => b.status === 'completed').length
  const cancelledRides = bookings.filter((b) => b.status === 'cancelled').length

  return (
    <div className="page pb-24">
      <Header title="My Rides" showLogout />

      <div className="page-content px-4 py-3">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading your rides…</p>
            <p className="text-xs text-[#526353] mt-1">Retrieving your assigned trips and history</p>
          </div>
        ) : bookings.length === 0 ? (
          // ONE clean empty state message with NO blank cards above it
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
            <h3 className="text-[#142216] font-bold text-lg mb-1">{T.noBookingsDriver}</h3>
            <p className="text-[#526353] text-xs max-w-xs">
              Accept incoming ride requests from the Rides tab to see your assigned bookings here.
            </p>
          </div>
        ) : (
          <>
            {/* Quick Driver Stats only shown when real bookings exist */}
            <div className="glass !p-4 mb-4">
              <p className="text-[#142216] font-bold text-base">
                {userDoc?.name ? `${userDoc.name}'s Rides` : 'My Rides'}
              </p>
              <div className="flex items-center gap-2 mt-2">
                <span className="badge badge-booked text-[10px]">{activeRides} Active</span>
                <span className="badge badge-completed text-[10px]">{completedRides} Completed</span>
                {cancelledRides > 0 && (
                  <span className="badge badge-cancelled text-[10px]">{cancelledRides} Cancelled</span>
                )}
              </div>
            </div>

            <div className="space-y-3.5">
              {bookings.map((b) => (
                <BookingCard
                  key={b.id}
                  booking={b}
                  href={`/ride/${b.id}`}
                  showDriverPay
                  viewerRole="driver"
                />
              ))}
            </div>
          </>
        )}
      </div>
      <BottomNav />
    </div>
  )
}
