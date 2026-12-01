/**
 * Centralized Time and Date formatting utilities for ActDrive
 * Ensures 12-hour AM/PM format is consistently displayed across all pages.
 */

/**
 * Converts a 24-hour time string (e.g. "14:30", "09:05", "18:00:00")
 * into a formatted 12-hour string with AM/PM (e.g. "02:30 PM", "09:05 AM").
 */
export function formatTime12h(timeStr?: string | null): string {
  if (!timeStr) return '--:--'

  const trimmed = timeStr.trim()
  if (!trimmed) return '--:--'

  // If already formatted with AM or PM, normalize spacing and return
  if (/am|pm/i.test(trimmed)) {
    return trimmed.toUpperCase()
  }

  // Handle ISO string e.g. "2026-10-24T14:30:00"
  if (trimmed.includes('T')) {
    const timePart = trimmed.split('T')[1]
    if (timePart) return formatTime12h(timePart)
  }

  // Parse "HH:MM" or "HH:MM:SS"
  const parts = trimmed.split(':')
  if (parts.length >= 2) {
    const hours24 = parseInt(parts[0], 10)
    const minutes = parseInt(parts[1], 10)

    if (!isNaN(hours24) && !isNaN(minutes)) {
      const period = hours24 >= 12 ? 'PM' : 'AM'
      const hours12 = hours24 % 12 || 12
      const formattedHours = String(hours12).padStart(2, '0')
      const formattedMinutes = String(minutes).padStart(2, '0')
      return `${formattedHours}:${formattedMinutes} ${period}`
    }
  }

  return trimmed
}

/**
 * Formats a date string (e.g. "2026-10-24") into "24 Oct 2026"
 */
export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '--'

  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`)
    if (isNaN(d.getTime())) return dateStr

    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

/**
 * Formats combined date & time into "24 Oct 2026, 02:30 PM"
 */
export function formatDateTime12h(dateStr?: string | null, timeStr?: string | null): string {
  if (!dateStr && !timeStr) return '--'

  if (dateStr && dateStr.includes('T') && !timeStr) {
    const [dPart, tPart] = dateStr.split('T')
    return `${formatDate(dPart)}, ${formatTime12h(tPart)}`
  }

  const formattedD = dateStr ? formatDate(dateStr) : ''
  const formattedT = timeStr ? formatTime12h(timeStr) : ''

  if (formattedD && formattedT && formattedT !== '--:--') {
    return `${formattedD}, ${formattedT}`
  }

  return formattedD || formattedT || '--'
}

/**
 * Parses scheduled pickup date and time into a Date object.
 * Supports date ("2026-10-30"), time ("08:00" or "08:00:00" or "08:00 AM"), or ISO startDatetime.
 */
export function parsePickupDateTime(
  dateStr?: string | null,
  timeStr?: string | null,
  startDatetime?: string | null
): Date | null {
  if (startDatetime) {
    const d = new Date(startDatetime)
    if (!isNaN(d.getTime())) return d
  }

  if (!dateStr) return null

  // If dateStr already contains a full ISO timestamp with time and no separate timeStr was provided
  if (dateStr.includes('T') && dateStr.length > 10 && !timeStr) {
    const parsedIso = new Date(dateStr)
    if (!isNaN(parsedIso.getTime())) return parsedIso
  }

  const cleanDate = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr.trim()
  let cleanTime = timeStr ? timeStr.trim() : '00:00'

  // If time is 12h formatted e.g. "08:00 AM" or "02:30 PM", convert to 24h
  if (/am|pm/i.test(cleanTime)) {
    const isPM = /pm/i.test(cleanTime)
    const match = cleanTime.match(/(\d+):(\d+)/)
    if (match) {
      let h = parseInt(match[1], 10)
      const m = match[2]
      if (isPM && h < 12) h += 12
      if (!isPM && h === 12) h = 0
      cleanTime = `${String(h).padStart(2, '0')}:${m}:00`
    }
  } else {
    // Ensure "HH:mm:ss"
    const parts = cleanTime.split(':')
    if (parts.length === 2) {
      cleanTime = `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}:00`
    } else if (parts.length === 1) {
      cleanTime = `${parts[0].padStart(2, '0')}:00:00`
    }
  }

  const isoCandidate = `${cleanDate}T${cleanTime}`
  const parsed = new Date(isoCandidate)
  if (!isNaN(parsed.getTime())) return parsed

  return null
}

export interface CountdownResult {
  formatted: string // e.g. "1d 16h 25m left"
  text: string // alias to formatted
  verbose: string // e.g. "1 day, 16 hours, 25 minutes remaining"
  days: number
  hours: number
  minutes: number
  seconds: number
  totalHours: number
  isUnder5Hours: boolean
  isCritical: boolean // alias to isUnder5Hours
  isPast: boolean
}

/**
 * Calculates remaining hours until scheduled pickup.
 * Positive if in future, 0 or negative if already passed.
 */
export function getRemainingHours(
  dateStr?: string | null,
  timeStr?: string | null,
  startDatetime?: string | null,
  fromTimeMs: number | Date = Date.now()
): number | null {
  const pickupDate = parsePickupDateTime(dateStr, timeStr, startDatetime)
  if (!pickupDate) return null
  const fromMs = typeof fromTimeMs === 'number' ? fromTimeMs : fromTimeMs.getTime()
  return (pickupDate.getTime() - fromMs) / (1000 * 60 * 60)
}

/**
 * Formats the exact live countdown until scheduled pickup.
 * If status is 'cancelled' or 'completed', returns null as countdown is omitted.
 */
export function formatPickupCountdown(
  dateStr?: string | null,
  timeStr?: string | null,
  arg3?: string | null,
  arg4?: string | null | number | Date,
  arg5?: number | Date
): CountdownResult | null {
  let startDatetime: string | null | undefined = undefined
  let status: string | null | undefined = undefined
  let fromTimeInput: number | Date = Date.now()

  const knownStatuses = ['booked', 'open', 'started', 'completed', 'cancelled', 'cancel_requested', 'confirmed']
  if (typeof arg3 === 'string' && knownStatuses.includes(arg3)) {
    status = arg3
    if (typeof arg4 === 'string') startDatetime = arg4
    else if (typeof arg4 === 'number' || arg4 instanceof Date) fromTimeInput = arg4
    if (arg5) fromTimeInput = arg5
  } else {
    if (typeof arg3 === 'string') startDatetime = arg3
    if (typeof arg4 === 'string') status = arg4
    else if (typeof arg4 === 'number' || arg4 instanceof Date) fromTimeInput = arg4
    if (arg5) fromTimeInput = arg5
  }

  // Rule: Do not display a countdown for cancelled, completed, or started (in-progress) rides
  if (status === 'cancelled' || status === 'completed' || status === 'started') {
    return null
  }

  const pickupDate = parsePickupDateTime(dateStr, timeStr, startDatetime)
  if (!pickupDate) return null

  const fromTimeMs = typeof fromTimeInput === 'number' ? fromTimeInput : fromTimeInput.getTime()
  const diffMs = pickupDate.getTime() - fromTimeMs
  const totalHours = diffMs / (1000 * 60 * 60)
  const isUnder5Hours = totalHours <= 5

  if (diffMs <= 0) {
    return {
      formatted: 'Starting now',
      text: 'Starting now',
      verbose: 'Pickup time has arrived',
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalHours: 0,
      isUnder5Hours: true,
      isCritical: true,
      isPast: true,
    }
  }

  const totalMinutes = Math.floor(diffMs / (1000 * 60))
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const minutes = totalMinutes % 60
  const seconds = Math.floor((diffMs % (1000 * 60)) / 1000)

  let formatted = ''
  let verboseParts: string[] = []

  if (days > 0) {
    formatted = `${days}d ${hours}h ${minutes}m left`
    verboseParts.push(`${days} day${days > 1 ? 's' : ''}`)
    if (hours > 0) verboseParts.push(`${hours} hr${hours > 1 ? 's' : ''}`)
    if (minutes > 0) verboseParts.push(`${minutes} min${minutes > 1 ? 's' : ''}`)
  } else if (hours > 0) {
    formatted = `${hours}h ${minutes}m left`
    verboseParts.push(`${hours} hour${hours > 1 ? 's' : ''}`)
    if (minutes > 0) verboseParts.push(`${minutes} min${minutes > 1 ? 's' : ''}`)
  } else {
    formatted = `${minutes}m ${seconds}s left`
    verboseParts.push(`${minutes} minute${minutes > 1 ? 's' : ''}`)
    verboseParts.push(`${seconds} second${seconds > 1 ? 's' : ''}`)
  }

  return {
    formatted,
    text: formatted,
    verbose: `${verboseParts.join(', ')} left`,
    days,
    hours,
    minutes,
    seconds,
    totalHours,
    isUnder5Hours,
    isCritical: isUnder5Hours,
    isPast: false,
  }
}
