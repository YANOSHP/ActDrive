/**
 * Client-side Haversine distance calculation.
 * Mirrors the `haversine_distance_km` PostgreSQL function in the DB.
 * Used for UI feedback (live distance display) only.
 * The backend always performs the authoritative validation.
 */

const EARTH_RADIUS_KM = 6371

/**
 * Calculate great-circle distance between two GPS coordinates.
 * @returns Distance in kilometres.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return EARTH_RADIUS_KM * c
}

/**
 * Calculate distance in metres between two GPS coordinates.
 */
export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  return haversineDistanceKm(lat1, lon1, lat2, lon2) * 1000
}

/**
 * Returns a human-readable distance string.
 * e.g. "45 m", "1.2 km"
 */
export function formatDistance(metres: number): string {
  if (metres < 1000) return `${Math.round(metres)} m`
  return `${(metres / 1000).toFixed(1)} km`
}

/**
 * Returns a user-facing proximity message for GPS validation.
 */
export function getProximityMessage(
  distanceM: number,
  radiusM: number,
  context: 'arrival' | 'start' | 'completion',
): { within: boolean; message: string } {
  const within = distanceM <= radiusM
  const dist = formatDistance(distanceM)
  const labels: Record<typeof context, { action: string; location: string }> = {
    arrival: { action: 'confirm arrival', location: 'pickup location' },
    start: { action: 'start the trip', location: 'pickup location' },
    completion: { action: 'complete the trip', location: 'destination' },
  }
  const { action, location } = labels[context]
  if (within) {
    return {
      within: true,
      message: `You are near the ${location}. Slide to ${action}.`,
    }
  }
  return {
    within: false,
    message: `You are ${dist} away from the ${location}. You must be within ${Math.round(radiusM)} m to ${action}.`,
  }
}

