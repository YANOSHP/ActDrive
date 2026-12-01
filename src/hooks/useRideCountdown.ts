import { useState, useEffect } from 'react'
import {
  formatPickupCountdown,
  CountdownResult,
} from '@/lib/timeUtils'

/**
 * Hook to provide live countdown to scheduled pickup for a ride.
 * Ticks automatically on interval without requiring page refresh.
 * Returns null if ride is cancelled or completed.
 */
export function useRideCountdown(
  dateStr?: string | null,
  timeStr?: string | null,
  startDatetime?: string | null,
  status?: string | null
): CountdownResult | null {
  const [countdown, setCountdown] = useState<CountdownResult | null>(() =>
    formatPickupCountdown(dateStr, timeStr, startDatetime, status)
  )

  useEffect(() => {
    // Rule: Do not display countdown for cancelled, completed, or started (in-progress) rides
    if (status === 'cancelled' || status === 'completed' || status === 'started') {
      setCountdown(null)
      return
    }

    // Initial check
    const update = () => {
      setCountdown(formatPickupCountdown(dateStr, timeStr, startDatetime, status))
    }

    update()

    // Tick live every second so the SEC countdown updates smoothly in real-time
    const intervalMs = 1000

    const timer = setInterval(update, intervalMs)
    return () => clearInterval(timer)
  }, [dateStr, timeStr, startDatetime, status])

  return countdown
}

