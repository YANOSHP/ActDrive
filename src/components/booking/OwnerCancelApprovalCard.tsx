import { useState, useEffect } from 'react'
import { CancelRequest } from '@/types'
import { decideCancellation } from '@/services/cancellationService'
import { getRemainingHours } from '@/lib/timeUtils'
import { formatPhoneDisplay, toTelHref } from '@/lib/phone'
import toast from 'react-hot-toast'
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  User,
  Phone,
  ShieldAlert,
} from 'lucide-react'

interface OwnerCancelApprovalCardProps {
  request: CancelRequest
  onDecided?: (status: 'approved' | 'rejected') => void
  currentUserId?: string
}

export function OwnerCancelApprovalCard({
  request,
  onDecided,
  currentUserId,
}: OwnerCancelApprovalCardProps) {
  const [loading, setLoading] = useState(false)
  const [timeLeft, setTimeLeft] = useState<string>('')
  const [isExpired, setIsExpired] = useState(false)

  // Live countdown timer to `respond_by`
  useEffect(() => {
    const updateCountdown = () => {
      const now = Date.now()
      const target = new Date(request.respondBy).getTime()
      const diffMs = target - now

      if (diffMs <= 0) {
        setTimeLeft('Time expired (Escalating to Admin)')
        setIsExpired(true)
        return
      }

      const totalSec = Math.floor(diffMs / 1000)
      const mins = Math.floor(totalSec / 60)
      const secs = totalSec % 60
      setTimeLeft(
        `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} left to respond`
      )
      setIsExpired(false)
    }

    updateCountdown()
    const timer = setInterval(updateCountdown, 1000)
    return () => clearInterval(timer)
  }, [request.respondBy])

  const remHours = request.booking
    ? getRemainingHours(request.booking.date, request.booking.time, request.booking.startDatetime)
    : null
  const willBeUrgent = remHours !== null && remHours <= 5

  const handleDecision = async (approve: boolean) => {
    setLoading(true)
    try {
      await decideCancellation(request.id, approve, currentUserId)
      toast.success(
        approve
          ? (willBeUrgent
              ? 'Cancellation approved! Booking re-opened with URGENT priority.'
              : 'Cancellation approved! Booking re-opened with high priority.')
          : 'Cancellation rejected. Driver must proceed with the booking.'
      )
      if (onDecided) {
        onDecided(approve ? 'approved' : 'rejected')
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to process decision')
    } finally {
      setLoading(false)
    }
  }

  const driverDisplayName = request.driverName || 'Assigned Driver'

  return (
    <div
      className="w-full rounded-3xl p-4 sm:p-5 border relative overflow-hidden text-left space-y-3.5 transition-all duration-200"
      style={{
        background:
          'linear-gradient(135deg, rgba(254, 242, 242, 0.95) 0%, rgba(255, 255, 255, 0.98) 100%)',
        borderColor: 'rgba(239, 68, 68, 0.35)',
        boxShadow:
          '0 8px 30px rgba(185, 28, 28, 0.12), inset 0 1px 1px rgba(255, 255, 255, 0.9)',
      }}
    >
      {/* Header Banner */}
      <div className="flex items-center justify-between pb-2.5 border-b border-red-200/60 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-red-950 flex items-center gap-1.5">
            <AlertTriangle size={14} className="text-red-600 shrink-0" />
            <span>Driver Cancellation Request</span>
          </span>
        </div>

        <span className="badge text-[10px] bg-red-100 text-red-900 border-red-300 font-extrabold shrink-0">
          Action Required
        </span>
      </div>

      {/* Driver Info & Reason */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs flex-wrap gap-1">
          <span className="text-[#526353] flex items-center gap-1.5">
            <User size={13} className="text-gray-600 shrink-0" />
            <strong className="text-[#142216]">{driverDisplayName}</strong>
          </span>
          {request.driverPhone && (
            <a
              href={toTelHref(request.driverPhone)}
              className="text-[#2b3e02] font-semibold text-[11px] flex items-center gap-1 hover:underline shrink-0"
            >
              <Phone size={11} />
              <span>{formatPhoneDisplay(request.driverPhone)}</span>
            </a>
          )}
        </div>

        {/* Reason Box */}
        <div className="p-3 rounded-2xl bg-white/95 border border-red-100/90 shadow-2xs">
          <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
            Cancellation Reason
          </p>
          <p className="text-xs text-[#142216] font-medium leading-relaxed italic break-words">
            "{request.reason}"
          </p>
        </div>
      </div>

      {/* Timer Bar */}
      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-red-50/90 border border-red-200/60 text-xs flex-wrap gap-1">
        <span className="text-[#526353] flex items-center gap-1.5 font-medium">
          <Clock size={12} className={isExpired ? 'text-red-700' : 'text-amber-600 animate-spin'} />
          <span>Decision Window:</span>
        </span>
        <span
          className={`font-mono font-bold ${
            isExpired ? 'text-red-700' : 'text-amber-900'
          }`}
        >
          {timeLeft}
        </span>
      </div>

      {/* Action Buttons: Approve vs Reject */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => handleDecision(false)}
          disabled={loading}
          className="btn-ghost !border-gray-300 text-xs font-bold py-2.5 flex items-center justify-center gap-1.5 hover:bg-gray-100 cursor-pointer shadow-2xs"
        >
          {loading ? (
            <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
          ) : (
            <>
              <XCircle size={15} className="text-rose-600" />
              <span>Reject Request</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleDecision(true)}
          disabled={loading}
          className="btn-brand text-xs font-bold py-2.5 flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
        >
          {loading ? (
            <div className="w-4 h-4 border-2 border-[#15220f]/40 border-t-[#15220f] rounded-full animate-spin" />
          ) : (
            <>
              <CheckCircle2 size={15} className="text-[#15220f]" />
              <span>Approve & Re-open</span>
            </>
          )}
        </button>
      </div>

      <p className="text-[10px] text-center text-[#526353] leading-snug">
        {willBeUrgent
          ? 'Approving unassigns this driver and re-opens the ride as URGENT (≤5h left) for immediate replacement.'
          : 'Approving re-opens this booking at high priority for other verified drivers.'}
      </p>
    </div>
  )
}

