/**
 * Centralized Time and Date formatting utilities for DriverGo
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
