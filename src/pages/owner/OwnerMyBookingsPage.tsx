import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useOwnerBookings } from '@/hooks/useBookings'
import { Booking } from '@/types'
import { useOwnerPendingCancelRequests } from '@/hooks/useCancelRequests'
import { BookingCard } from '@/components/booking/BookingCard'
import { OwnerAcceptedRideCard } from '@/components/booking/OwnerAcceptedRideCard'
import { OwnerCancelApprovalCard } from '@/components/booking/OwnerCancelApprovalCard'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { categorizeBooking, getEffectiveBookingStatus } from '@/lib/rideStatus'
import {
  Plus,
  Car,
  CheckCircle2,
  Clock,
  Radar,
  AlertTriangle,
  Navigation,
  XCircle,
  Archive,
} from 'lucide-react'

type OwnerBookingTab =
  | 'active'
  | 'requested'
  | 'assigned'
  | 'ongoing'
  | 'completed'
  | 'cancelled'
  | 'expired'

export default function OwnerMyBookingsPage() {
  const navigate = useNavigate()
  const { user, userDoc } = useAuth()
  const { bookings, loading } = useOwnerBookings(user?.uid)
  const [activeTab, setActiveTab] = useState<OwnerBookingTab>('active')
  const { requests: cancelRequests, refresh: refreshCancelRequests } =
    useOwnerPendingCancelRequests(user?.uid)

  const nowMs = Date.now()
  const normalizedBookings: Booking[] = bookings.map((b) => ({
    ...b,
    status: getEffectiveBookingStatus(b, nowMs),
  }))

  const requestedBookings = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'requested'
  )
  const assignedBookings = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'assigned'
  )
  const ongoingBookings = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'ongoing'
  )
  const completedBookings = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'completed'
  )
  const cancelledBookings = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'cancelled'
  )
  const expiredBookings = normalizedBookings.filter(
    (b) => categorizeBooking(b, nowMs) === 'expired'
  )

  const activeTotal =
    ongoingBookings.length + assignedBookings.length + requestedBookings.length

  const tabs: { id: OwnerBookingTab; label: string; count: number }[] = [
    { id: 'active', label: 'Active', count: activeTotal },
    { id: 'ongoing', label: 'Ongoing', count: ongoingBookings.length },
    { id: 'assigned', label: 'Assigned', count: assignedBookings.length },
    { id: 'requested', label: 'Requested', count: requestedBookings.length },
    { id: 'completed', label: 'Completed', count: completedBookings.length },
    { id: 'cancelled', label: 'Cancelled', count: cancelledBookings.length },
    { id: 'expired', label: 'Expired', count: expiredBookings.length },
  ]

  const showOngoing =
    (activeTab === 'active' || activeTab === 'ongoing') && ongoingBookings.length > 0
  const showAssigned =
    (activeTab === 'active' || activeTab === 'assigned') && assignedBookings.length > 0
  const showRequested =
    (activeTab === 'active' || activeTab === 'requested') && requestedBookings.length > 0
  const showCompleted = activeTab === 'completed' && completedBookings.length > 0
  const showCancelled = activeTab === 'cancelled' && cancelledBookings.length > 0
  const showExpired = activeTab === 'expired' && expiredBookings.length > 0

  const hasVisibleInCurrentTab =
    showOngoing ||
    showAssigned ||
    showRequested ||
    showCompleted ||
    showCancelled ||
    showExpired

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

      <div className="page-content px-4 py-3 space-y-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading your bookings…</p>
            <p className="text-xs text-[#526353] mt-1">
              Retrieving your driver bookings and trip statuses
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
            <h3 className="text-[#142216] font-bold text-lg mb-1">No bookings yet</h3>
            <p className="text-[#526353] text-xs mb-6 max-w-xs">
              Book your first verified professional driver for city or outstation travel.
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
          <>
            {/* User Greeting & Status Tabs */}
            <div className="glass !p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[#142216] font-bold text-base leading-tight truncate">
                    Welcome back{userDoc?.name ? `, ${userDoc.name}` : ''}!
                  </p>
                  <p className="text-xs text-[#526353] mt-0.5">
                    {ongoingBookings.length > 0
                      ? `${ongoingBookings.length} ride currently in progress`
                      : assignedBookings.length > 0
                      ? `${assignedBookings.length} ride has an assigned driver`
                      : 'Track and manage all your driver bookings'}
                  </p>
                </div>
                {(ongoingBookings.length > 0 || assignedBookings.length > 0) && (
                  <span className="relative flex h-3 w-3 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-white/60">
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      id={`tab-filter-${tab.id}`}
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

            {/* Pending Driver Cancellation Requests */}
            {cancelRequests.length > 0 && activeTab === 'active' && (
              <section id="section-pending-cancellations" className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-xs animate-pulse">
                    <AlertTriangle size={14} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                      <span>Cancellation Requests</span>
                      <span className="badge text-[9px] bg-rose-600 text-white font-extrabold uppercase">
                        {cancelRequests.length} Pending
                      </span>
                    </h3>
                    <p className="text-[11px] text-[#526353]">
                      A driver requested to cancel. Please review and decide.
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {cancelRequests.map((req) => (
                    <OwnerCancelApprovalCard
                      key={req.id}
                      request={req}
                      currentUserId={user?.uid}
                      onDecided={() => refreshCancelRequests()}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 1. ONGOING TRIPS */}
            {showOngoing && (
              <section id="section-ongoing-rides" className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                    <Navigation size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                      <span>Ongoing Rides</span>
                      <span className="badge badge-started text-[9px] font-bold">
                        {ongoingBookings.length} Live
                      </span>
                    </h3>
                    <p className="text-[11px] text-[#526353]">
                      Trips currently in progress
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {ongoingBookings.map((b) => (
                    <OwnerAcceptedRideCard key={b.id} booking={b} />
                  ))}
                </div>
              </section>
            )}

            {/* 2. DRIVER ASSIGNED / ACCEPTED */}
            {showAssigned && (
              <section id="section-driver-accepted-rides" className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                    <CheckCircle2 size={14} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                      <span>Driver Assigned</span>
                      <span className="badge badge-completed text-[9px] font-bold">
                        {assignedBookings.length} Upcoming
                      </span>
                    </h3>
                    <p className="text-[11px] text-[#526353]">
                      Verified driver assigned · Contact driver or view schedule
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {assignedBookings.map((b) => (
                    <OwnerAcceptedRideCard key={b.id} booking={b} />
                  ))}
                </div>
              </section>
            )}

            {/* 3. NEW / REQUESTED (AWAITING DRIVER) */}
            {showRequested && (
              <section id="section-open-rides" className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-[#daf83c] text-[#15220f] flex items-center justify-center shadow-xs">
                    <Radar size={14} className="animate-spin text-[#15220f]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                      <span>Requested / Awaiting Driver</span>
                      <span className="badge badge-open text-[9px] font-bold">
                        {requestedBookings.length} Pending
                      </span>
                    </h3>
                    <p className="text-[11px] text-[#526353]">
                      Broadcasting to verified local drivers
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {requestedBookings.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/booking/${b.id}`}
                      showDriverInfo
                      viewerRole="owner"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 4. COMPLETED HISTORY */}
            {showCompleted && (
              <section id="section-completed-rides" className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center">
                    <Archive size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Completed Rides</h3>
                    <p className="text-[11px] text-[#526353]">
                      Successfully completed trips ({completedBookings.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {completedBookings.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/booking/${b.id}`}
                      showDriverInfo
                      viewerRole="owner"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 5. CANCELLED RIDES */}
            {showCancelled && (
              <section id="section-cancelled-rides" className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center">
                    <XCircle size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Cancelled Rides</h3>
                    <p className="text-[11px] text-[#526353]">
                      Rides cancelled by owner, driver, or admin ({cancelledBookings.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {cancelledBookings.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/booking/${b.id}`}
                      showDriverInfo
                      viewerRole="owner"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 6. EXPIRED RIDES */}
            {showExpired && (
              <section id="section-expired-rides" className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                  <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center">
                    <Clock size={13} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[#142216]">Expired Rides</h3>
                    <p className="text-[11px] text-[#526353]">
                      Scheduled pickup passed without driver assignment ({expiredBookings.length})
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {expiredBookings.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      href={`/booking/${b.id}`}
                      showDriverInfo
                      viewerRole="owner"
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
                  Switch tabs above to view other booking categories or create a new booking.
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
