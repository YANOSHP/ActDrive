import { useMemo } from 'react'
import { useRideCountdown } from '@/hooks/useRideCountdown'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { Clock, Calendar } from 'lucide-react'

interface RidePickupTimerWidgetProps {
  date: string
  time?: string | null
  status?: string | null
  startDatetime?: string | null
  className?: string
}

export function RidePickupTimerWidget({
  date,
  time,
  status,
  startDatetime,
  className = '',
}: RidePickupTimerWidgetProps) {
  const countdown = useRideCountdown(date, time, status, startDatetime)

  const dateLabel = useMemo(() => {
    const dStr = formatDate(date)
    const tStr = formatTime12h(time)
    if (dStr && tStr) return `${dStr} • ${tStr}`
    return dStr || tStr || 'Scheduled Pickup'
  }, [date, time])

  // Do not display timer for cancelled or completed rides
  if (!countdown || status === 'cancelled' || status === 'completed') {
    return null
  }

  const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0')
  const daysStr = pad(countdown.days)
  const hoursStr = pad(countdown.hours)
  const minsStr = pad(countdown.minutes)
  const secsStr = pad(countdown.seconds)

  const isUrgentOrCritical = countdown.isCritical

  return (
    <div
      className={`rounded-2xl p-3 border transition-all duration-200 flex flex-col justify-between ${isUrgentOrCritical
        ? 'bg-[#fff5f5] border-rose-200 shadow-2xs'
        : 'bg-[#eef8f0] border-[#d2ead6] shadow-2xs'
        } ${className}`}
    >
      {/* 1. Header: Clock Icon + Label */}
      <div className="flex items-center gap-1.5">
        <div
          className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${isUrgentOrCritical ? 'text-rose-600' : 'text-[#32773f]'
            }`}
        >
          <Clock size={13} className="stroke-[2.5]" />
        </div>
        <span
          className={`text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider ${isUrgentOrCritical ? 'text-rose-900' : 'text-[#35543c]'
            }`}
        >
          Time Left Until Pickup
        </span>
      </div>

      {/* 2. 4 Rounded Boxes: [ Days ] [ Hrs ] [ Min ] [ Sec ] */}
      <div className="grid grid-cols-4 gap-1.5 py-1.5">
        {/* DAYS BOX */}
        <div
          className={`rounded-xl py-1.5 px-1 flex flex-col items-center justify-center transition-all ${isUrgentOrCritical ? 'bg-rose-100/80' : 'bg-[#e2f4e5]'
            }`}
        >
          <span
            className={`font-mono font-black text-base sm:text-lg leading-none ${isUrgentOrCritical ? 'text-rose-950' : 'text-[#0d2112]'
              }`}
          >
            {daysStr}
          </span>
          <span
            className={`text-[9px] font-semibold mt-1 leading-none ${isUrgentOrCritical ? 'text-rose-700' : 'text-[#486b4f]'
              }`}
          >
            Days
          </span>
        </div>

        {/* HOURS BOX */}
        <div
          className={`rounded-xl py-1.5 px-1 flex flex-col items-center justify-center transition-all ${isUrgentOrCritical ? 'bg-rose-100/80' : 'bg-[#e2f4e5]'
            }`}
        >
          <span
            className={`font-mono font-black text-base sm:text-lg leading-none ${isUrgentOrCritical ? 'text-rose-950' : 'text-[#0d2112]'
              }`}
          >
            {hoursStr}
          </span>
          <span
            className={`text-[9px] font-semibold mt-1 leading-none ${isUrgentOrCritical ? 'text-rose-700' : 'text-[#486b4f]'
              }`}
          >
            Hrs
          </span>
        </div>

        {/* MINUTES BOX */}
        <div
          className={`rounded-xl py-1.5 px-1 flex flex-col items-center justify-center transition-all ${isUrgentOrCritical ? 'bg-rose-100/80' : 'bg-[#e2f4e5]'
            }`}
        >
          <span
            className={`font-mono font-black text-base sm:text-lg leading-none ${isUrgentOrCritical ? 'text-rose-950' : 'text-[#0d2112]'
              }`}
          >
            {minsStr}
          </span>
          <span
            className={`text-[9px] font-semibold mt-1 leading-none ${isUrgentOrCritical ? 'text-rose-700' : 'text-[#486b4f]'
              }`}
          >
            Min
          </span>
        </div>

        {/* SECONDS BOX */}
        <div
          className={`rounded-xl py-1.5 px-1 flex flex-col items-center justify-center transition-all ${isUrgentOrCritical ? 'bg-rose-100/80' : 'bg-[#e2f4e5]'
            }`}
        >
          <span
            className={`font-mono font-black text-base sm:text-lg leading-none ${isUrgentOrCritical ? 'text-rose-950' : 'text-[#0d2112]'
              }`}
          >
            {secsStr}
          </span>
          <span
            className={`text-[9px] font-semibold mt-1 leading-none ${isUrgentOrCritical ? 'text-rose-700' : 'text-[#486b4f]'
              }`}
          >
            Sec
          </span>
        </div>
      </div>

      {/* 3. Footer: Calendar Icon + Date Time */}
      <div
        className={`flex items-center gap-1.5 pt-0.5 text-[10px] font-medium ${isUrgentOrCritical ? 'text-rose-800' : 'text-[#46654e]'
          }`}
      >
        <Calendar
          size={12}
          className={`shrink-0 ${isUrgentOrCritical ? 'text-rose-600' : 'text-[#46654e]'}`}
        />
        <span className="truncate">{dateLabel}</span>
      </div>
    </div>
  )
}
