/**
 * Routing client — fetches driving routes from OSRM (or compatible Valhalla endpoint).
 * The ROUTING_URL is configurable; switching providers requires only an env-var change.
 * Credentials are never exposed: this module only calls public/proxied endpoints.
 */

import { ROUTING_URL } from '../config/maps.ts'

export interface RouteResult {
  /** GeoJSON LineString coordinates [[lng, lat], ...] */
  geometry: [number, number][]
  /** Total route distance in metres */
  distanceM: number
  /** Estimated travel duration in seconds */
  durationS: number
}

/**
 * Fetch a driving route between two points.
 * Falls back gracefully (returns null) on network errors so the map stays usable.
 */
export async function fetchRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): Promise<RouteResult | null> {
  try {
    const url = `${ROUTING_URL}/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!resp.ok) return null
    const data = await resp.json()
    const route = data?.routes?.[0]
    if (!route) return null
    return {
      geometry: route.geometry.coordinates as [number, number][],
      distanceM: route.distance as number,
      durationS: route.duration as number,
    }
  } catch {
    return null
  }
}

/**
 * Format travel duration in seconds into a human-readable string.
 * e.g. 300 → "5 min", 3900 → "1 hr 5 min"
 */
export function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`
}

/**
 * Format distance in metres into a human-readable string.
 * e.g. 450 → "450 m", 1500 → "1.5 km"
 */
export function formatRouteDistance(metres: number): string {
  if (metres < 1000) return `${Math.round(metres)} m`
  return `${(metres / 1000).toFixed(1)} km`
}

