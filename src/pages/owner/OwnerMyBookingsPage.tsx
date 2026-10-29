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
import {
  Plus,
  Car,
  CheckCircle2,
  Clock,
  Archive,
  Radar,
  Sparkles,
  AlertTriangle,
} from 'lucide-react'
import { isRidePickupExpired } from '@/lib/rideScheduling'

type BookingFilterTab = 'all' | 'accepted' | 'open' | 'past' | 'expired'

export default function OwnerMyBookingsPage() {
  const navigate = useNavigate()
  const { user, userDoc } = useAuth()
  const { bookings, loading } = useOwnerBookings(user?.uid)
  const [activeTab, setActiveTab] = useState<BookingFilterTab>('all')
  const { requests: cancelRequests, refresh: refreshCancelRequests } = useOwnerPendingCancelRequests(user?.uid)

  const nowMs = Date.now()
  const isBookingExpired = (b: Booking) =>
    b.status === 'expired' || (b.status === 'open' && isRidePickupExpired(b.date, b.time, b.startDatetime, nowMs))

  const acceptedBookings = bookings.filter(
    (b) => b.status === 'booked' || b.status === 'started' || b.status === 'cancel_requested'
  )
  const openBookings = bookings.filter((b) => b.status === 'open' && !isBookingExpired(b))
  const pastBookings = bookings.filter(
    (b) => b.status === 'completed' || b.status === 'cancelled'
  )
  const expiredBookings = bookings.filter(isBookingExpired)

  const showAccepted =
    (activeTab === 'all' || activeTab === 'accepted') && acceptedBookings.length > 0
  const showOpen = (activeTab === 'all' || activeTab === 'open') && openBookings.length > 0
  const showExpired =
    (activeTab === 'all' || activeTab === 'expired') && expiredBookings.length > 0
  const showPast = (activeTab === 'all' || activeTab === 'past') && pastBookings.length > 0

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
          /* Empty state */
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
            {/* User Greeting & Stats Bar */}
            <div className="glass !p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[#142216] font-bold text-base leading-tight">
                    Welcome back{userDoc?.name ? `, ${userDoc.name}` : ''}!
                  </p>
                  <p className="text-xs text-[#526353] mt-0.5">
                    {acceptedBookings.length > 0
                      ? `${acceptedBookings.length} ride has an assigned driver`
                      : 'Track and manage all your driver bookings'}
                  </p>
                </div>
                {acceptedBookings.length > 0 && (
                  <span className="relative flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
                  </span>
                )}
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-white/60 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  id="tab-filter-all"
                  onClick={() => setActiveTab('all')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 ${
                    activeTab === 'all'
                      ? 'bg-[#142216] text-[#daf83c] shadow-xs'
                      : 'bg-white/70 text-[#526353] hover:bg-white'
                  }`}
                >
                  All ({bookings.length})
                </button>

                <button
                  type="button"
                  id="tab-filter-accepted"
                  onClick={() => setActiveTab('accepted')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                    activeTab === 'accepted'
                      ? 'bg-emerald-800 text-[#daf83c] shadow-xs'
                      : acceptedBookings.length > 0
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-white/70 text-[#526353] hover:bg-white'
                  }`}
                >
                  <CheckCircle2 size={13} className="text-emerald-500" />
                  <span>Accepted ({acceptedBookings.length})</span>
                  {acceptedBookings.length > 0 && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  id="tab-filter-open"
                  onClick={() => setActiveTab('open')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                    activeTab === 'open'
                      ? 'bg-[#142216] text-[#daf83c] shadow-xs'
                      : 'bg-white/70 text-[#526353] hover:bg-white'
                  }`}
                >
                  <Clock size={13} />
                  <span>Awaiting Driver ({openBookings.length})</span>
                </button>

                <button
                  type="button"
                  id="tab-filter-past"
                  onClick={() => setActiveTab('past')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                    activeTab === 'past'
                      ? 'bg-[#142216] text-[#daf83c] shadow-xs'
                      : 'bg-white/70 text-[#526353] hover:bg-white'
                  }`}
                >
                  <Archive size={13} />
                  <span>Past ({pastBookings.length})</span>
                </button>

                <button
                  type="button"
                  id="tab-filter-expired"
                  onClick={() => setActiveTab('expired')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                    activeTab === 'expired'
                      ? 'bg-amber-900 text-amber-100 shadow-xs'
                      : expiredBookings.length > 0
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : 'bg-white/70 text-[#526353] hover:bg-white'
                  }`}
                >
                  <AlertTriangle size={13} className="text-amber-600" />
                  <span>Expired ({expiredBookings.length})</span>
                </button>
              </div>
            </div>

            {/* ══════════════════════════════════════════════════════════════
                PENDING CANCELLATION REQUESTS (ACTION REQUIRED)
               ══════════════════════════════════════════════════════════════ */}
            {cancelRequests.length > 0 && (
              <section id="section-pending-cancellations" className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-xs animate-pulse">
                      <AlertTriangle size={14} />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                        <span>Cancellation Requests</span>
                        <span className="badge text-[9px] bg-rose-600 text-white font-extrabold uppercase animate-pulse">
                          {cancelRequests.length} Pending
                        </span>
                      </h3>
                      <p className="text-[11px] text-[#526353]">
                        A driver requested to cancel. Please review and decide.
                      </p>
                    </div>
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

            {/* ══════════════════════════════════════════════════════════════
                SEPARATE SECTION 1: DRIVER ACCEPTED RIDES
                Exclusively highlights bookings accepted by drivers!
               ══════════════════════════════════════════════════════════════ */}
            {showAccepted && (
              <section id="section-driver-accepted-rides" className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                      <CheckCircle2 size={14} />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                        <span>Driver Accepted Rides</span>
                        <span className="badge badge-completed text-[9px] font-bold">
                          {acceptedBookings.length} Active
                        </span>
                      </h3>
                      <p className="text-[11px] text-[#526353]">
                        Verified driver assigned · Contact driver or view schedule
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {acceptedBookings.map((b) => (
                    <OwnerAcceptedRideCard key={b.id} booking={b} />
                  ))}
                </div>
              </section>
            )}

            {/* ══════════════════════════════════════════════════════════════
                SEPARATE SECTION 2: AWAITING DRIVER ACCEPTANCE (OPEN RIDES)
               ══════════════════════════════════════════════════════════════ */}
            {showOpen && (
              <section id="section-open-rides" className="space-y-3">
                <div className="flex items-center justify-between px-1 pt-1">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-[#daf83c] text-[#15220f] flex items-center justify-center shadow-xs">
                      <Radar size={14} className="animate-spin text-[#15220f]" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                        <span>Awaiting Drivers</span>
                        <span className="badge badge-open text-[9px] font-bold">
                          {openBookings.length} Pending
                        </span>
                      </h3>
                      <p className="text-[11px] text-[#526353]">
                        Broadcasting to verified local drivers
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  {openBookings.map((b) => (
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

            {/* ══════════════════════════════════════════════════════════════
                SEPARATE SECTION: EXPIRED RIDES (NO DRIVER ACCEPTED)
               ══════════════════════════════════════════════════════════════ */}
            {showExpired && (
              <section id="section-expired-rides" className="space-y-3">
                <div className="flex items-center justify-between px-1 pt-1">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center shadow-xs">
                      <AlertTriangle size={14} />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[#142216] leading-tight flex items-center gap-1.5">
                        <span>Expired Bookings</span>
                        <span className="badge bg-amber-100 text-amber-900 border-amber-300 text-[9px] font-bold">
                          {expiredBookings.length} Expired
                        </span>
                      </h3>
                      <p className="text-[11px] text-[#526353]">No driver accepted before pickup. Reschedule, extend or boost fare.</p>
                    </div>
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

            {/* ══════════════════════════════════════════════════════════════
                SEPARATE SECTION 3: PAST & COMPLETED RIDES
               ══════════════════════════════════════════════════════════════ */}
            {showPast && (
              <section id="section-past-rides" className="space-y-3">
                <div className="flex items-center justify-between px-1 pt-1">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-white/90 text-[#526353] flex items-center justify-center shadow-xs">
                      <Archive size={14} />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-[#142216] leading-tight">
                        Past & Completed Trips
                      </h3>
                      <p className="text-[11px] text-[#526353]">History of your completed rides</p>
                    </div>
                  </div>
                  <span className="badge badge-completed text-[9px] font-bold">
                    {pastBookings.length} Done
                  </span>
                </div>

                <div className="space-y-3">
                  {pastBookings.map((b) => (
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

            {/* Tab Filter Empty state */}
            {activeTab === 'accepted' && acceptedBookings.length === 0 && (
              <div className="glass p-8 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center mx-auto text-emerald-700">
                  <CheckCircle2 size={24} />
                </div>
                <h4 className="font-bold text-sm text-[#142216]">No Accepted Rides Yet</h4>
                <p className="text-xs text-[#526353] max-w-xs mx-auto">
                  When a verified driver accepts your booking, it will appear right here with their direct phone number and profile.
                </p>
              </div>
            )}

            {activeTab === 'open' && openBookings.length === 0 && (
              <div className="glass p-8 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-lime-100 flex items-center justify-center mx-auto text-[#2b3e02]">
                  <Clock size={24} />
                </div>
                <h4 className="font-bold text-sm text-[#142216]">No Pending Requests</h4>
                <p className="text-xs text-[#526353] max-w-xs mx-auto">
                  All your active bookings have either been accepted by drivers or completed.
                </p>
              </div>
            )}

            {activeTab === 'expired' && expiredBookings.length === 0 && (
              <div className="glass p-8 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-zinc-100 flex items-center justify-center mx-auto text-zinc-600">
                  <AlertTriangle size={24} />
                </div>
                <h4 className="font-bold text-sm text-[#142216]">No Expired Bookings</h4>
                <p className="text-xs text-[#526353] max-w-xs mx-auto">
                  You have no expired trips. All your bookings are active or were fulfilled.
                </p>
              </div>
            )}

            {/* Book Another Driver Button */}
            <button
              id="btn-book-another"
              className="btn-brand mt-4"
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
