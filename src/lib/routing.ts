/**
 * Routing client — fetches driving routes from OSRM (or a traffic-aware proxy).
 * The ROUTING_URL is configurable; switching providers requires only an env-var change.
 * Credentials are never exposed: this module only calls public/proxied endpoints.
 *
 * OSRM's public server computes duration from raw OSM free-flow speed limits without
 * traffic, signal delays, or Indian road-condition factors. When the upstream route
 * does not include `duration_in_traffic`, we calibrate each step's travel time using
 * road class, step speed, intersection/turn density, and time-of-day traffic so that
 * both distance and ETA closely match Google Maps.
 */

import { ROUTING_URL } from '../config/maps.ts'

export interface RouteStep {
  distance: number
  duration: number
  name?: string
  ref?: string
  maneuver?: {
    type?: string
    modifier?: string
  }
  intersections?: unknown[]
}

export interface RouteLeg {
  distance?: number
  duration?: number
  steps?: RouteStep[]
}

export interface RawOsrmRoute {
  geometry: { coordinates: [number, number][] }
  distance: number
  duration: number
  duration_in_traffic?: number
  traffic_aware?: boolean
  legs?: RouteLeg[]
}

export interface RouteResult {
  /** GeoJSON LineString coordinates [[lng, lat], ...] */
  geometry: [number, number][]
  /** Total route distance in metres */
  distanceM: number
  /** Estimated travel duration in seconds (traffic & road calibrated) */
  durationS: number
  /** Raw uncalibrated provider duration in seconds */
  rawDurationS?: number
}

/**
 * Determine time-of-day traffic multipliers (IST) for urban and highway segments.
 */
export function getTrafficMultipliers(date: Date = new Date()): {
  urban: number
  arterial: number
  highway: number
} {
  // Convert to IST (UTC+5:30) so estimates are accurate regardless of device timezone
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60000
  const istDate = new Date(utcMs + 5.5 * 3600 * 1000)
  const hour = istDate.getHours() + istDate.getMinutes() / 60

  // Morning peak (08:30 - 11:00) & Evening peak (17:00 - 20:30)
  if ((hour >= 8.5 && hour <= 11.0) || (hour >= 17.0 && hour <= 20.5)) {
    return { urban: 1.18, arterial: 1.12, highway: 1.05 }
  }
  // Late night / early morning free-flow (22:30 - 06:00)
  if (hour >= 22.5 || hour < 6.0) {
    return { urban: 0.88, arterial: 0.92, highway: 0.98 }
  }
  // Normal daytime traffic
  return { urban: 1.05, arterial: 1.03, highway: 1.0 }
}

const MAJOR_TURN_TYPES = new Set([
  'turn',
  'roundabout',
  'rotary',
  'fork',
  'end of road',
  'merge',
  'on ramp',
  'off ramp',
])

/**
 * Calibrate OSRM route duration to match real-world Google Maps driving estimates.
 * Uses step-level road classification, speed caps, intersection/turn friction,
 * and time-of-day traffic multipliers.
 */
export function estimateRealisticDurationSeconds(
  route: Pick<RawOsrmRoute, 'distance' | 'duration' | 'duration_in_traffic' | 'traffic_aware' | 'legs'>,
  departureTime: Date = new Date(),
): number {
  // If an upstream traffic-aware API (e.g., Google Routes proxy) already provided
  // traffic-adjusted duration, trust it directly.
  if (typeof route.duration_in_traffic === 'number' && route.duration_in_traffic > 0) {
    return Math.round(route.duration_in_traffic)
  }
  if (route.traffic_aware && route.duration > 0) {
    return Math.round(route.duration)
  }

  const traffic = getTrafficMultipliers(departureTime)
  const steps = route.legs?.flatMap((leg) => leg.steps || []) ?? []

  if (steps.length > 0) {
    let totalSeconds = 0

    for (const step of steps) {
      const distM = Math.max(0, step.distance || 0)
      const rawDurS = Math.max(0, step.duration || 0)
      if (distM === 0 && rawDurS === 0) continue

      const distKm = distM / 1000
      const rawKmh = rawDurS > 0 ? (distKm / rawDurS) * 3600 : 25
      const refUpper = (step.ref || '').toUpperCase()
      const nameUpper = (step.name || '').toUpperCase()
      const isHighwayRef =
        /\b(NH|AH|NE|EXPRESSWAY)\b/.test(refUpper) ||
        /\b(NH|EXPRESSWAY|BYPASS|HIGHWAY)\b/.test(nameUpper)

      // Classify segment & apply realistic Indian driving speed calibration
      let effectiveKmh: number
      let trafficFactor: number
      let intersectionPenaltyS: number

      if (isHighwayRef || (rawKmh >= 62 && distKm >= 2.5)) {
        // National Highway / Expressway: factor in toll plazas, heavy vehicles, town fringes
        effectiveKmh = Math.min(rawKmh * 0.82, 66)
        effectiveKmh = Math.max(effectiveKmh, 38)
        trafficFactor = traffic.highway
        intersectionPenaltyS = 0.8
      } else if (rawKmh >= 42 && distKm >= 1.2) {
        // Arterial / State Highway / Ring Road
        effectiveKmh = Math.min(rawKmh * 0.68, 44)
        effectiveKmh = Math.max(effectiveKmh, 24)
        trafficFactor = traffic.arterial
        intersectionPenaltyS = 2.0
      } else {
        // Urban / City / Local streets
        effectiveKmh = Math.min(rawKmh * 0.54, 27)
        effectiveKmh = Math.max(effectiveKmh, 15)
        trafficFactor = traffic.urban
        intersectionPenaltyS = 3.2
      }

      const baseStepS = distKm > 0 ? (distKm / effectiveKmh) * 3600 : rawDurS * 1.4
      const intersectionCount = step.intersections?.length || 0
      const turnType = step.maneuver?.type || ''
      const turnPenaltyS = MAJOR_TURN_TYPES.has(turnType) ? 10 : 0

      totalSeconds += baseStepS * trafficFactor + intersectionCount * intersectionPenaltyS + turnPenaltyS
    }

    // Ensure calibrated duration is never unrealistically faster than raw OSRM in daytime
    const minReasonableS = route.duration * (traffic.urban >= 1 ? 1.12 : 0.95)
    return Math.max(60, Math.round(Math.max(totalSeconds, minReasonableS)))
  }

  // Fallback calibration when step details are absent (distance + raw duration curve)
  const totalKm = Math.max(0, (route.distance || 0) / 1000)
  const rawS = Math.max(0, route.duration || 0)
  if (totalKm <= 0) return Math.round(rawS)

  let targetAvgKmh: number
  let trafficFactor: number
  if (totalKm < 15) {
    targetAvgKmh = 21
    trafficFactor = traffic.urban
  } else if (totalKm < 50) {
    targetAvgKmh = 34
    trafficFactor = traffic.arterial
  } else {
    targetAvgKmh = 54
    trafficFactor = traffic.highway
  }

  const distanceBasedS = (totalKm / targetAvgKmh) * 3600 * trafficFactor
  const blendedS = rawS > 0 ? Math.max(rawS * 1.25, distanceBasedS * 0.75 + rawS * 0.25) : distanceBasedS
  return Math.max(60, Math.round(blendedS))
}

/**
 * Fallback duration estimate when routing API is unreachable and only Haversine km is known.
 * Applies a realistic road-detour factor (1.28x) and distance-tiered average speed.
 */
export function estimateFallbackDurationSeconds(straightLineKm: number, departureTime: Date = new Date()): number {
  if (straightLineKm <= 0) return 0
  const roadKm = straightLineKm * 1.28
  return estimateRealisticDurationSeconds(
    { distance: roadKm * 1000, duration: 0 },
    departureTime,
  )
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
    const url = `${ROUTING_URL}/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!resp.ok) return null
    const data = await resp.json()
    const route = data?.routes?.[0] as RawOsrmRoute | undefined
    if (!route) return null
    const durationS = estimateRealisticDurationSeconds(route)
    return {
      geometry: route.geometry.coordinates as [number, number][],
      distanceM: route.distance,
      durationS,
      rawDurationS: route.duration,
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

