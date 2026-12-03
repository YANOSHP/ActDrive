import { useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { useEscalatedCancelRequests } from '@/hooks/useCancelRequests'
import { decideCancellation, triggerEscalateStaleRequests } from '@/services/cancellationService'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { formatPhoneDisplay, toTelHref } from '@/lib/phone'
import toast from 'react-hot-toast'
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  User,
  Phone,
  RefreshCw,
  ShieldAlert,
  Car,
  MapPin,
  Calendar,
  CheckCheck,
} from 'lucide-react'

export default function EscalatedCancellationsPage() {
  const { user } = useAuth()
  const { requests, loading, refresh } = useEscalatedCancelRequests()
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)

  const handleManualScan = async () => {
    setScanning(true)
    try {
      const escalatedCount = await triggerEscalateStaleRequests()
      if (escalatedCount > 0) {
        toast.success(`Scanned: ${escalatedCount} timed-out request(s) escalated to Admin!`)
      } else {
        toast.success('Scan complete: No new timed-out requests found.')
      }
      refresh()
    } catch {
      toast.error('Scan failed')
    } finally {
      setScanning(false)
    }
  }

  const handleDecision = async (requestId: string, approve: boolean) => {
    setActionLoadingId(requestId)
    try {
      await decideCancellation(requestId, approve, user?.uid)
      toast.success(
        approve
          ? 'Cancellation APPROVED. Booking re-opened at high priority for other drivers.'
          : 'Cancellation REJECTED. Driver must complete the trip.'
      )
      refresh()
    } catch (err: any) {
      toast.error(err.message || 'Failed to decide cancellation')
    } finally {
      setActionLoadingId(null)
    }
  }

  return (
    <div className="page pb-24">
      <Header title="Escalated Requests" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        {/* Admin Banner & Scan Tool */}
        <div className="glass !p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-amber-500/20 text-amber-900 flex items-center justify-center font-bold">
                <ShieldAlert size={18} />
              </div>
              <div>
                <h2 className="text-[#142216] font-bold text-sm">Escalated Cancellations</h2>
                <p className="text-[11px] text-[#526353]">
                  Requests where the owner timed out without responding
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleManualScan}
              disabled={scanning}
              className="btn-ghost !py-1.5 !px-2.5 text-[11px] font-bold flex items-center gap-1 border-gray-300 hover:bg-white cursor-pointer"
              title="Scan and escalate any pending requests past respond_by"
            >
              <RefreshCw size={12} className={scanning ? 'animate-spin' : ''} />
              <span>{scanning ? 'Scanning…' : 'Scan Stale'}</span>
            </button>
          </div>
        </div>

        {/* Requests List */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading escalated requests…</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="glass flex flex-col items-center justify-center py-16 px-6 text-center my-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center mb-3">
              <CheckCheck size={28} />
            </div>
            <h3 className="text-[#142216] font-bold text-base mb-1">All Clear!</h3>
            <p className="text-[#526353] text-xs max-w-xs leading-relaxed">
              No escalated cancellation requests pending. All driver requests were resolved by car owners on time.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {requests.map((req) => {
              const b = req.booking
              const isActing = actionLoadingId === req.id

              return (
                <div
                  key={req.id}
                  className="rounded-3xl p-4 sm:p-5 border relative overflow-hidden text-left space-y-3.5 transition-all shadow-md"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(254, 243, 199, 0.4) 100%)',
                    borderColor: 'rgba(245, 158, 11, 0.4)',
                  }}
                >
                  {/* Top Bar */}
                  <div className="flex items-center justify-between pb-2.5 border-b border-amber-200/70">
                    <div className="flex items-center gap-1.5">
                      <span className="badge text-[10px] bg-amber-500 text-white font-extrabold uppercase tracking-wide">
                        Escalated to Admin
                      </span>
                      <span className="text-xs font-mono text-[#526353]">
                        Booking #{req.bookingId}
                      </span>
                    </div>

                    <span className="text-[11px] font-mono text-red-700 font-semibold flex items-center gap-1">
                      <Clock size={11} />
                      <span>Owner Timed Out</span>
                    </span>
                  </div>

                  {/* Route & Booking Info */}
                  {b && (
                    <div className="p-3 rounded-2xl bg-white/80 border border-gray-100 text-xs space-y-1.5">
                      <div className="flex items-center justify-between font-bold text-[#142216]">
                        <span>{b.pickupArea} → {b.dropoffArea}</span>
                        <span className="text-emerald-800 font-extrabold">₹{b.driverPay} (Pay)</span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-[#526353]">
                        <span className="flex items-center gap-1">
                          <Calendar size={11} />
                          <span>{formatDate(b.date)}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock size={11} />
                          <span>{formatTime12h(b.time)}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Car size={11} />
                          <span>{b.car?.name || b.carType}</span>
                        </span>
                      </div>
                      <div className="text-[11px] text-[#526353] pt-1 border-t border-gray-100 flex items-center justify-between">
                        <span>Owner: <strong>{b.ownerName}</strong></span>
                        <span>City: <strong>{b.city}</strong></span>
                      </div>
                    </div>
                  )}

                  {/* Driver Cancellation Reason */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#526353] flex items-center gap-1">
                        <User size={12} className="text-gray-600" />
                        <span>Driver: <strong className="text-[#142216]">{req.driverName || 'Driver'}</strong></span>
                      </span>
                      {req.driverPhone && (
                        <a
                          href={toTelHref(req.driverPhone)}
                          className="text-[#2b3e02] font-semibold text-[11px] flex items-center gap-1 hover:underline"
                        >
                          <Phone size={11} />
                          <span>{formatPhoneDisplay(req.driverPhone)}</span>
                        </a>
                      )}
                    </div>

                    <div className="p-3 rounded-2xl bg-white/90 border border-amber-200/80 shadow-2xs">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-0.5">
                        Driver's Stated Reason
                      </p>
                      <p className="text-xs text-[#142216] italic font-medium">
                        "{req.reason}"
                      </p>
                    </div>
                  </div>

                  {/* Decision Buttons */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDecision(req.id, false)}
                      disabled={isActing}
                      className="btn-ghost !border-gray-300 text-xs font-bold py-2.5 flex items-center justify-center gap-1.5 hover:bg-gray-100 cursor-pointer"
                    >
                      {isActing ? (
                        <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <XCircle size={15} className="text-rose-600" />
                          <span>Reject Cancellation</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDecision(req.id, true)}
                      disabled={isActing}
                      className="btn-brand text-xs font-bold py-2.5 flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                    >
                      {isActing ? (
                        <div className="w-4 h-4 border-2 border-[#15220f]/40 border-t-[#15220f] rounded-full animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 size={15} className="text-[#15220f]" />
                          <span>Approve & Re-open</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}

