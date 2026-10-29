import { useRideCountdown } from '@/hooks/useRideCountdown'
import { Clock } from 'lucide-react'

interface RideCountdownBadgeProps {
  date: string
  time?: string
  status?: string
  startDatetime?: string
  className?: string
  showIcon?: boolean
  size?: 'sm' | 'md' | 'lg'
}

export function RideCountdownBadge({
  date,
  time,
  status,
  startDatetime,
  className = '',
  showIcon = true,
  size = 'sm',
}: RideCountdownBadgeProps) {
  const countdown = useRideCountdown(date, time, status, startDatetime)

  if (!countdown || !countdown.text) return null

  const sizeClasses =
    size === 'lg'
      ? 'text-xs px-3 py-1 gap-1.5'
      : size === 'md'
      ? 'text-[11px] px-2.5 py-0.5 gap-1'
      : 'text-[9px] sm:text-[10px] px-2 py-0.5 gap-1'

  const iconSize = size === 'lg' ? 14 : size === 'md' ? 12 : 10

  const themeClasses = countdown.isCritical
    ? 'bg-rose-100/95 text-rose-900 border-rose-300 shadow-xs animate-pulse font-extrabold'
    : 'bg-emerald-50/95 text-emerald-900 border-emerald-300 shadow-2xs font-bold'

  return (
    <span
      className={`inline-flex items-center rounded-full border ${sizeClasses} ${themeClasses} ${className}`}
      title={countdown.isCritical ? 'Urgent: Pickup within 5 hours' : 'Time until scheduled pickup'}
    >
      {showIcon && (
        <Clock
          size={iconSize}
          className={countdown.isCritical ? 'text-rose-600 shrink-0' : 'text-emerald-700 shrink-0'}
        />
      )}
      <span>{countdown.text}</span>
    </span>
  )
}

