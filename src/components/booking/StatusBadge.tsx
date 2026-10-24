import { BookingStatus } from '@/types'
import { T } from '@/constants/text'
import { Circle, CheckCircle2, Clock, XCircle, Car } from 'lucide-react'

const statusConfig: Record<BookingStatus, { label: string; className: string; icon: React.ReactNode }> = {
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
  started: {
    label: T.statusStarted,
    className: 'badge-started',
    icon: <Clock size={10} />,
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
}

export function StatusBadge({ status }: { status: BookingStatus }) {
  const cfg = statusConfig[status]
  return (
    <span className={`badge ${cfg.className}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  )
}
