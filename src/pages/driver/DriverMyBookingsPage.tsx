import { useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useDriverBookings } from '@/hooks/useBookings'
import { BookingCard } from '@/components/booking/BookingCard'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { T } from '@/constants/text'
import { categorizeBooking, getEffectiveBookingStatus } from '@/lib/rideStatus'
import { Booking } from '@/types'
import {
  Car,
  CheckCircle2,
  Navigation,
  Archive,
  XCircle,
  Clock,
} from 'lucide-react'

type DriverRideTab =
  | 'active'
  | 'accepted'
  | 'ongoing'
  | 'completed'
  | 'cancelled'
  | 'expired'

export default function DriverMyBookingsPage() {
  const { user, userDoc } = useAuth()
  const { bookings, loading } = useDriverBookings(user?.uid)
  const [activeTab, setActiveTab] = useState<DriverRideTab>('active')

  const nowMs = Date.now()
  const normalizedBookings: Booking[] = bookings.map((b) => ({
    ...b,
    status: getEffectiveBookingStatus(b, nowMs),
  }))

  const acceptedRides = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'assigned'
  )
  const ongoingRides = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'ongoing'
  )
  const completedRides = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'completed'
  )
  const cancelledRides = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'cancelled'
  )
  const expiredRides = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'expired'
  )

  const activeTotal = ongoingRides.length + acceptedRides.length

  const tabs: { id: DriverRideTab; label: string; count: number }[] = [
    { id: 'active', label: 'Active', count: activeTotal },
    { id: 'ongoing', label: 'Ongoing', count: ongoingRides.length },
    { id: 'accepted', label: 'Accepted', count: acceptedRides.length },
    { id: 'completed', label: 'Completed', count: completedRides.length },
    { id: 'cancelled', label: 'Cancelled', count: cancelledRides.length },
    { id: 'expired', label: 'Expired', count: expiredRides.length },
  ]

  const showOngoing =
    (activeTab === 'active' || activeTab === 'ongoing') && ongoingRides.length > 0
  const showAccepted =
    (activeTab === 'active' || activeTab === 'accepted') && acceptedRides.length > 0
  const showCompleted = activeTab === 'completed' && completedRides.length > 0
  const showCancelled = activeTab === 'cancelled' && cancelledRides.length > 0
  const showExpired = activeTab === 'expired' && expiredRides.length > 0

  const hasVisibleInCurrentTab =
    showOngoing || showAccepted || showCompleted || showCancelled || showExpired

  return (
    <div className="page pb-24">
      <Header title="My Rides" showLogout />

      <div className="page-content px-4 py-3 space-y-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading your rides…</p>
            <p className="text-xs text-[#526353] mt-1">
              Retrieving your assigned trips and history
            </p>
          </div>
        ) : bookings.length === 0 ? (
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
            {/* Driver Header & Status Filter Tabs */}
            <div className="glass !p-4 space-y-3">
              <div>
                <p className="text-[#142216] font-bold text-base">
                  {userDoc?.name ? `${userDoc.name}'s Rides` : 'My Rides'}
                </p>
                <p className="text-xs text-[#526353] mt-0.5">
                  {ongoingRides.length > 0
                    ? `${ongoingRides.length} trip currently in progress`
                    : acceptedRides.length > 0
                    ? `${acceptedRides.length} upcoming assigned trip(s)`
                    : 'View your active, completed, cancelled, and expired rides'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-white/60">
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      id={`driver-tab-${tab.id}`}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                        isActive
                          ? tab.id === 'expired'
                            ? 'bg-amber-900 text-amber-100 shadow-xs'
                            : tab.id === 'cancelled'
                            ? 'bg-rose-700 text-white shadow-xs'
                            : 'bg-[#142216] text-[#daf83c] shadow-xs'
                          : 'bg-white/75 text-[#526353] hover:bg-white'
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 1. ONGOING RIDES */}
            {showOngoing && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                    <Navigation size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Ongoing Trips</h3>
                    <p className="text-[11px] text-[#526353]">
                      Currently active rides ({ongoingRides.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {ongoingRides.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/ride/${b.id}`}
                      showDriverPay
                      viewerRole="driver"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 2. ACCEPTED / UPCOMING RIDES */}
            {showAccepted && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                    <CheckCircle2 size={14} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Accepted &amp; Upcoming</h3>
                    <p className="text-[11px] text-[#526353]">
                      Assigned trips awaiting pickup ({acceptedRides.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {acceptedRides.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/ride/${b.id}`}
                      showDriverPay
                      viewerRole="driver"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 3. COMPLETED RIDES */}
            {showCompleted && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center">
                    <Archive size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Completed Rides</h3>
                    <p className="text-[11px] text-[#526353]">
                      Finished trips ({completedRides.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {completedRides.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/ride/${b.id}`}
                      showDriverPay
                      viewerRole="driver"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 4. CANCELLED RIDES */}
            {showCancelled && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center">
                    <XCircle size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Cancelled Rides</h3>
                    <p className="text-[11px] text-[#526353]">
                      Cancelled bookings ({cancelledRides.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {cancelledRides.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/ride/${b.id}`}
                      showDriverPay
                      viewerRole="driver"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 5. EXPIRED RIDES */}
            {showExpired && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center">
                    <Clock size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Expired Rides</h3>
                    <p className="text-[11px] text-[#526353]">
                      Past-window rides ({expiredRides.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {expiredRides.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/ride/${b.id}`}
                      showDriverPay
                      viewerRole="driver"
                    />
                  ))}
                </div>
              </section>
            )}

            {!hasVisibleInCurrentTab && (
              <div className="glass !p-8 text-center space-y-2">
                <p className="text-sm font-bold text-[#142216]">
                  No {activeTab} rides
                </p>
                <p className="text-xs text-[#526353]">
                  Select another tab above or browse incoming rides on the Rides tab.
                </p>
              </div>
            )}
          </>
        )}
      </div>
      <BottomNav />
    </div>
  )
}
