import { BookingStatus } from '@/types'
import { T } from '@/constants/text'
import { Circle, CheckCircle2, Clock, XCircle, Car } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'

const statusConfig: Record<
  BookingStatus,
  { label: string; className: string; icon: React.ReactNode }
> = {
  awaiting_payment: {
    label: 'Awaiting Payment',
    className: 'bg-amber-100 text-amber-900 border-amber-300 font-bold',
    icon: <Clock size={10} className="text-amber-700" />,
  },
  open: {
    label: T.statusOpen,
    className: 'badge-open',
    icon: <Circle size={8} className="fill-current" />,
  },
  booked: {
    label: T.statusBooked,
    className: 'badge-booked',
    icon: <Car size={10} />,
  },
  driver_arrived: {
    label: 'Driver Arrived',
    className: 'bg-blue-100 text-blue-900 border-blue-300 font-bold',
    icon: <Car size={10} className="text-blue-700" />,
  },
  start_pending: {
    label: 'Start OTP Pending',
    className: 'bg-lime-100 text-lime-900 border-lime-400 font-bold',
    icon: <Clock size={10} className="text-lime-700 animate-pulse" />,
  },
  started: {
    label: T.statusStarted,
    className: 'badge-started',
    icon: <Clock size={10} />,
  },
  complete_pending: {
    label: 'Completion OTP Pending',
    className: 'bg-emerald-100 text-emerald-900 border-emerald-400 font-bold',
    icon: <Clock size={10} className="text-emerald-700 animate-pulse" />,
  },
  completed: {
    label: T.statusCompleted,
    className: 'badge-completed',
    icon: <CheckCircle2 size={10} />,
  },
  cancelled: {
    label: T.statusCancelled,
    className: 'badge-cancelled',
    icon: <XCircle size={10} />,
  },
  cancel_requested: {
    label: 'Cancellation Request Pending',
    className: 'bg-amber-100 text-amber-900 border-amber-300 font-bold',
    icon: <Clock size={10} className="text-amber-700 animate-pulse" />,
  },
  expired: {
    label: 'Expired – No Driver Accepted',
    className: 'bg-amber-100 text-amber-900 border-amber-300 font-bold',
    icon: <Clock size={10} className="text-amber-700" />,
  },
}

export interface StatusBadgeProps {
  status: BookingStatus
  cancelledBy?: 'owner' | 'driver' | 'admin' | string | null
  cancelRequestStatus?: 'pending' | 'approved' | 'rejected' | null
  viewerRole?: 'owner' | 'driver' | 'admin'
  className?: string
}

export function StatusBadge({
  status,
  cancelledBy,
  cancelRequestStatus,
  viewerRole,
  className = '',
}: StatusBadgeProps) {
  const currentRole = useAuthStore((s) => s.userDoc?.role)
  const role = viewerRole || currentRole || 'owner'

  // Explicit cancellation request decision statuses
  if (cancelRequestStatus === 'rejected') {
    return (
      <span className={`badge bg-rose-100 text-rose-900 border-rose-300 font-bold ${className}`}>
        <XCircle size={10} className="text-rose-700" />
        Cancellation Request Rejected
      </span>
    )
  }

  if (cancelRequestStatus === 'approved') {
    return (
      <span className={`badge bg-emerald-100 text-emerald-900 border-emerald-300 font-bold ${className}`}>
        <CheckCircle2 size={10} className="text-emerald-700" />
        Cancellation Request Approved
      </span>
    )
  }

  if (cancelRequestStatus === 'pending' || status === 'cancel_requested') {
    return (
      <span className={`badge bg-amber-100 text-amber-900 border-amber-300 font-bold ${className}`}>
        <Clock size={10} className="text-amber-700 animate-pulse" />
        Cancellation Request Pending
      </span>
    )
  }

  if (status === 'cancelled') {
    let label = T.statusCancelled

    if (cancelledBy === 'driver') {
      // Driver cancels: "Cancelled by Me" on Driver page, "Cancelled by the Driver" on Owner page
      label = role === 'driver' ? 'Cancelled by Me' : 'Cancelled by the Driver'
    } else if (cancelledBy === 'owner') {
      // Owner cancels: "Cancelled by Me" on Owner page and "Cancelled by the Owner" on Driver page
      label = role === 'driver' ? 'Cancelled by the Owner' : 'Cancelled by Me'
    } else if (cancelledBy === 'admin') {
      label = 'Cancelled by Admin'
    } else {
      // Default fallback when not explicitly specified
      label = role === 'driver' ? 'Cancelled by the Owner' : 'Cancelled by Me'
    }

    return (
      <span className={`badge badge-cancelled ${className}`}>
        <XCircle size={10} />
        {label}
      </span>
    )
  }

  const cfg = statusConfig[status] || statusConfig.open
  return (
    <span className={`badge ${cfg.className} ${className}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  )
}
