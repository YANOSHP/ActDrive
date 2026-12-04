import type { Booking, City, CityPairDuration } from '../types/index.ts'
import { parsePickupDateTime } from './timeUtils.ts'

export const TRIP_BUFFER_MINUTES = 30
export const SAME_CITY_TRAVEL_MINUTES = 20
export const MAX_LOCATION_SUGGESTION_DISTANCE_KM = 40
/** A pickup within this distance of a served city is dispatched to that city's drivers. */
export const SERVICE_AREA_RADIUS_KM = 50

export const NEXT_TRIP_MIN_GAP_MINUTES = 60 // Minimum 1-hour gap between back-to-back rides
export const NEXT_TRIP_MAX_DISTANCE_KM_LOCAL = 8 // Within 8 km for local drops
export const NEXT_TRIP_MAX_DISTANCE_KM_LONG = 15 // Within 15 km for long/outstation drops

export const DEFAULT_CITIES: City[] = [
  { id: 'coimbatore', name: 'Coimbatore', state: 'Tamil Nadu', lat: 11.016844, lng: 76.955833, active: true },
  { id: 'chennai', name: 'Chennai', state: 'Tamil Nadu', lat: 13.08268, lng: 80.270721, active: true },
  { id: 'salem', name: 'Salem', state: 'Tamil Nadu', lat: 11.664325, lng: 78.146011, active: true },
  { id: 'ooty', name: 'Ooty', state: 'Tamil Nadu', lat: 11.410204, lng: 76.695038, active: true },
  { id: 'tiruppur', name: 'Tiruppur', state: 'Tamil Nadu', lat: 11.108524, lng: 77.341064, active: true },
  { id: 'erode', name: 'Erode', state: 'Tamil Nadu', lat: 11.341036, lng: 77.717163, active: true },
  { id: 'madurai', name: 'Madurai', state: 'Tamil Nadu', lat: 9.925201, lng: 78.119774, active: true },
  { id: 'trichy', name: 'Tiruchirappalli', state: 'Tamil Nadu', lat: 10.790483, lng: 78.704674, active: true },
  { id: 'dindigul', name: 'Dindigul', state: 'Tamil Nadu', lat: 10.367312, lng: 77.980293, active: true },
  { id: 'karur', name: 'Karur', state: 'Tamil Nadu', lat: 10.9601, lng: 78.0766, active: true },
  { id: 'namakkal', name: 'Namakkal', state: 'Tamil Nadu', lat: 11.2189, lng: 78.1674, active: true },
  { id: 'pollachi', name: 'Pollachi', state: 'Tamil Nadu', lat: 10.6609, lng: 77.0048, active: true },
  { id: 'mettupalayam', name: 'Mettupalayam', state: 'Tamil Nadu', lat: 11.3, lng: 76.95, active: true },
  { id: 'hosur', name: 'Hosur', state: 'Tamil Nadu', lat: 12.7409, lng: 77.8253, active: true },
  { id: 'vellore', name: 'Vellore', state: 'Tamil Nadu', lat: 12.9165, lng: 79.1325, active: true },
  { id: 'tirunelveli', name: 'Tirunelveli', state: 'Tamil Nadu', lat: 8.7139, lng: 77.7567, active: true },
  { id: 'thanjavur', name: 'Thanjavur', state: 'Tamil Nadu', lat: 10.787, lng: 79.1378, active: true },
  { id: 'kanyakumari', name: 'Kanyakumari', state: 'Tamil Nadu', lat: 8.0883, lng: 77.5385, active: true },
  { id: 'kodaikanal', name: 'Kodaikanal', state: 'Tamil Nadu', lat: 10.2381, lng: 77.4892, active: true },
  { id: 'pondicherry', name: 'Puducherry', state: 'Tamil Nadu', lat: 11.9416, lng: 79.8083, active: true },
]

export const DEFAULT_CITY_PAIR_DURATIONS: CityPairDuration[] = [
  { fromCity: 'coimbatore', toCity: 'salem', minutes: 180, km: 165 },
  { fromCity: 'salem', toCity: 'coimbatore', minutes: 180, km: 165 },
  { fromCity: 'coimbatore', toCity: 'ooty', minutes: 180, km: 85 },
  { fromCity: 'ooty', toCity: 'coimbatore', minutes: 180, km: 85 },
  { fromCity: 'coimbatore', toCity: 'tiruppur', minutes: 65, km: 55 },
  { fromCity: 'tiruppur', toCity: 'coimbatore', minutes: 65, km: 55 },
  { fromCity: 'coimbatore', toCity: 'erode', minutes: 110, km: 100 },
  { fromCity: 'erode', toCity: 'coimbatore', minutes: 110, km: 100 },
  { fromCity: 'coimbatore', toCity: 'madurai', minutes: 240, km: 215 },
  { fromCity: 'madurai', toCity: 'coimbatore', minutes: 240, km: 215 },
  { fromCity: 'coimbatore', toCity: 'chennai', minutes: 540, km: 510 },
  { fromCity: 'chennai', toCity: 'coimbatore', minutes: 540, km: 510 },
  { fromCity: 'coimbatore', toCity: 'pollachi', minutes: 55, km: 45 },
  { fromCity: 'pollachi', toCity: 'coimbatore', minutes: 55, km: 45 },
  { fromCity: 'coimbatore', toCity: 'mettupalayam', minutes: 45, km: 35 },
  { fromCity: 'mettupalayam', toCity: 'coimbatore', minutes: 45, km: 35 },
  { fromCity: 'coimbatore', toCity: 'trichy', minutes: 240, km: 220 },
  { fromCity: 'trichy', toCity: 'coimbatore', minutes: 240, km: 220 },
  { fromCity: 'coimbatore', toCity: 'dindigul', minutes: 190, km: 170 },
  { fromCity: 'dindigul', toCity: 'coimbatore', minutes: 190, km: 170 },
  { fromCity: 'salem', toCity: 'chennai', minutes: 360, km: 345 },
  { fromCity: 'chennai', toCity: 'salem', minutes: 360, km: 345 },
  { fromCity: 'salem', toCity: 'erode', minutes: 75, km: 65 },
  { fromCity: 'erode', toCity: 'salem', minutes: 75, km: 65 },
  { fromCity: 'salem', toCity: 'hosur', minutes: 170, km: 160 },
  { fromCity: 'hosur', toCity: 'salem', minutes: 170, km: 160 },
  { fromCity: 'salem', toCity: 'trichy', minutes: 160, km: 140 },
  { fromCity: 'trichy', toCity: 'salem', minutes: 160, km: 140 },
  { fromCity: 'salem', toCity: 'namakkal', minutes: 55, km: 50 },
  { fromCity: 'namakkal', toCity: 'salem', minutes: 55, km: 50 },
  { fromCity: 'tiruppur', toCity: 'erode', minutes: 55, km: 50 },
  { fromCity: 'erode', toCity: 'tiruppur', minutes: 55, km: 50 },
  { fromCity: 'erode', toCity: 'karur', minutes: 80, km: 65 },
  { fromCity: 'karur', toCity: 'erode', minutes: 80, km: 65 },
  { fromCity: 'madurai', toCity: 'chennai', minutes: 480, km: 460 },
  { fromCity: 'chennai', toCity: 'madurai', minutes: 480, km: 460 },
  { fromCity: 'madurai', toCity: 'trichy', minutes: 130, km: 135 },
  { fromCity: 'trichy', toCity: 'madurai', minutes: 130, km: 135 },
  { fromCity: 'madurai', toCity: 'dindigul', minutes: 65, km: 60 },
  { fromCity: 'dindigul', toCity: 'madurai', minutes: 65, km: 60 },
  { fromCity: 'madurai', toCity: 'tirunelveli', minutes: 160, km: 160 },
  { fromCity: 'tirunelveli', toCity: 'madurai', minutes: 160, km: 160 },
  { fromCity: 'madurai', toCity: 'kanyakumari', minutes: 240, km: 245 },
  { fromCity: 'kanyakumari', toCity: 'madurai', minutes: 240, km: 245 },
  { fromCity: 'trichy', toCity: 'chennai', minutes: 340, km: 330 },
  { fromCity: 'chennai', toCity: 'trichy', minutes: 340, km: 330 },
  { fromCity: 'trichy', toCity: 'thanjavur', minutes: 55, km: 55 },
  { fromCity: 'thanjavur', toCity: 'trichy', minutes: 55, km: 55 },
  { fromCity: 'trichy', toCity: 'karur', minutes: 90, km: 80 },
  { fromCity: 'karur', toCity: 'trichy', minutes: 90, km: 80 },
  { fromCity: 'ooty', toCity: 'mettupalayam', minutes: 120, km: 50 },
  { fromCity: 'mettupalayam', toCity: 'ooty', minutes: 120, km: 50 },
]

/**
 * Calculates haversine distance in kilometers between two lat/lng coordinates.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371 // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

/**
 * Resolves the nearest city within maxDistanceKm (default 40 km).
 * Returns null if no city is within the threshold.
 */
export function resolveNearestCity(
  lat: number,
  lng: number,
  cities: City[] = DEFAULT_CITIES,
  maxDistanceKm: number = MAX_LOCATION_SUGGESTION_DISTANCE_KM
): City | null {
  let nearest: City | null = null
  let minDistance = Infinity

  for (const city of cities) {
    if (!city.active && city.active !== undefined) continue
    const dist = calculateHaversineDistanceKm(lat, lng, city.lat, city.lng)
    if (dist < minDistance) {
      minDistance = dist
      nearest = city
    }
  }

  if (nearest && minDistance <= maxDistanceKm) {
    return nearest
  }
  return null
}

/**
 * Returns travel time between two cities in minutes.
 * - Same-city = 20 minutes (SAME_CITY_TRAVEL_MINUTES)
 * - Seeded corridor = lookup minutes
 * - Missing corridor fallback = haversine * 1.3 / 45 km/h in minutes (without 30-min stop allowance)
 */
export function getTravelTimeMinutes(
  fromCityId: string,
  toCityId: string,
  durations: CityPairDuration[] = DEFAULT_CITY_PAIR_DURATIONS,
  cities: City[] = DEFAULT_CITIES
): number {
  const fromClean = (fromCityId || '').toLowerCase().trim()
  const toClean = (toCityId || '').toLowerCase().trim()

  if (!fromClean || !toClean || fromClean === toClean) {
    return SAME_CITY_TRAVEL_MINUTES
  }

  // 1. Direct or reverse lookup
  const pair = durations.find(
    (d) =>
      (d.fromCity.toLowerCase() === fromClean && d.toCity.toLowerCase() === toClean) ||
      (d.fromCity.toLowerCase() === toClean && d.toCity.toLowerCase() === fromClean)
  )

  if (pair) {
    return pair.minutes
  }

  // 2. Fallback using haversine coordinates
  const c1 = cities.find((c) => c.id.toLowerCase() === fromClean)
  const c2 = cities.find((c) => c.id.toLowerCase() === toClean)

  if (c1 && c2) {
    const dist = calculateHaversineDistanceKm(c1.lat, c1.lng, c2.lat, c2.lng)
    const minutes = Math.round((dist * 1.3 / 45.0) * 60)
    return Math.max(minutes, SAME_CITY_TRAVEL_MINUTES)
  }

  return 60
}

/**
 * Calculates the estimated end datetime for a booking.
 * - One-way trips: start + route travel time + 30 min buffer
 * - Local, round-trip, or multi-day trips: uses existing endDatetime or duration
 */
export function calculateEstimatedEndDatetime(
  booking: {
    tripType?: string
    subTripMode?: string
    city?: string
    dropCity?: string
    startDatetime?: string
    endDatetime?: string
    date?: string
    time?: string
    durationHours?: number
    durationDays?: number
    days?: number
  },
  durations: CityPairDuration[] = DEFAULT_CITY_PAIR_DURATIONS,
  cities: City[] = DEFAULT_CITIES
): string {
  const startDate = parsePickupDateTime(booking.date, booking.time, booking.startDatetime) || new Date()
  const startMs = startDate.getTime()

  const isOneWay =
    booking.tripType === 'one_way' ||
    booking.subTripMode === 'one_way' ||
    (booking.tripType === 'long' && booking.subTripMode === 'one_way')

  if (isOneWay) {
    const fromCity = (booking.city || '').toLowerCase().trim()
    const toCity = (booking.dropCity || fromCity).toLowerCase().trim()
    const travelTimeMin = getTravelTimeMinutes(fromCity, toCity, durations, cities)
    // If explicit durationHours is provided for a local hourly trip, use durationHours
    const durationMin =
      booking.durationHours && (!booking.dropCity || booking.dropCity === fromCity)
        ? Math.round(booking.durationHours * 60)
        : travelTimeMin + TRIP_BUFFER_MINUTES
    const endMs = startMs + durationMin * 60 * 1000
    return new Date(endMs).toISOString()
  }

  if (booking.endDatetime) {
    const parsed = new Date(booking.endDatetime)
    if (!isNaN(parsed.getTime()) && parsed.getTime() > startMs) {
      return parsed.toISOString()
    }
  }

  // Local trips (day duty) default to 12 hours duty, not 24 hours
  if (booking.tripType === 'local') {
    const hours = booking.durationHours || 12
    return new Date(startMs + hours * 60 * 60 * 1000).toISOString()
  }

  const days = booking.durationDays || booking.days
  if (days && days > 0) {
    return new Date(startMs + days * 24 * 60 * 60 * 1000).toISOString()
  }

  const hours = booking.durationHours || 4
  return new Date(startMs + hours * 60 * 60 * 1000).toISOString()
}

/**
 * Determines whether a booking is considered a long/outstation trip or a local trip.
 */
export function isLongTrip(booking: Partial<Booking>): boolean {
  if (booking.tripType === 'long' || (booking.subTripMode as string) === 'outstation') return true
  if (booking.tripType === 'local') return false
  const c1 = (booking.city || '').toLowerCase().trim()
  const c2 = (booking.dropCity || '').toLowerCase().trim()
  if (c1 && c2 && c1 !== c2) return true
  return false
}

/**
 * Extracts coordinates for either pickup or dropoff location of a booking.
 * Respects round trips (returning to pickup) and falls back to default city coordinates when available.
 */
export function getBookingLocationCoords(
  booking: Partial<Booking>,
  type: 'pickup' | 'drop',
  cities: City[] = DEFAULT_CITIES
): { lat: number; lng: number } | null {
  if (!booking) return null

  if (type === 'pickup') {
    if (
      typeof booking.pickup?.lat === 'number' &&
      typeof booking.pickup?.lng === 'number' &&
      (booking.pickup.lat !== 0 || booking.pickup.lng !== 0)
    ) {
      return { lat: booking.pickup.lat, lng: booking.pickup.lng }
    }
    const cityName = (booking.city || '').toLowerCase().trim()
    const city = cities.find((c) => c.id.toLowerCase() === cityName || c.name.toLowerCase() === cityName)
    if (city) {
      return { lat: city.lat, lng: city.lng }
    }
    return null
  }

  // type === 'drop'
  const isRoundOrDuty =
    booking.subTripMode === 'round_trip' ||
    (booking.subTripMode as string) === 'day_duty' ||
    (booking.tripType === 'local' && !booking.dropCity && !booking.drop)

  if (
    typeof booking.drop?.lat === 'number' &&
    typeof booking.drop?.lng === 'number' &&
    (booking.drop.lat !== 0 || booking.drop.lng !== 0)
  ) {
    return { lat: booking.drop.lat, lng: booking.drop.lng }
  }

  if (isRoundOrDuty) {
    if (
      typeof booking.pickup?.lat === 'number' &&
      typeof booking.pickup?.lng === 'number' &&
      (booking.pickup.lat !== 0 || booking.pickup.lng !== 0)
    ) {
      return { lat: booking.pickup.lat, lng: booking.pickup.lng }
    }
  }

  const dropCityName = (booking.dropCity || booking.city || '').toLowerCase().trim()
  const city = cities.find((c) => c.id.toLowerCase() === dropCityName || c.name.toLowerCase() === dropCityName)
  if (city) {
    return { lat: city.lat, lng: city.lng }
  }

  if (
    typeof booking.pickup?.lat === 'number' &&
    typeof booking.pickup?.lng === 'number' &&
    (booking.pickup.lat !== 0 || booking.pickup.lng !== 0)
  ) {
    return { lat: booking.pickup.lat, lng: booking.pickup.lng }
  }

  return null
}

export interface BackToBackValidationResult {
  ok: boolean
  reason: string
  distanceKm?: number
  gapMinutes?: number
  requiredGapMinutes?: number
  maxDistanceKm?: number
}

/**
 * Validates whether secondTrip can be accepted as a back-to-back next trip following firstTrip.
 * Rules:
 * 1. Pickup distance must be within 8 km (for local first trip) or 15 km (for long first trip) of drop location.
 * 2. Pickup time must be at least 1 hour after first trip's end time.
 * 3. Gap must cover travel time between drop & pickup + 20-30m buffer (Math.max(60, travel + buffer)).
 * 4. Destination is unrestricted (can be any destination, not limited to return).
 */
export function validateBackToBackTrip(
  firstTrip: Partial<Booking>,
  secondTrip: Partial<Booking>,
  durations: CityPairDuration[] = DEFAULT_CITY_PAIR_DURATIONS,
  cities: City[] = DEFAULT_CITIES
): BackToBackValidationResult {
  if (!firstTrip || !secondTrip) {
    return { ok: true, reason: 'Available' }
  }

  const firstStart = parsePickupDateTime(firstTrip.date, firstTrip.time, firstTrip.startDatetime) || new Date()
  let firstEndMs: number
  if (firstTrip.estimatedEndDatetime) {
    firstEndMs = new Date(firstTrip.estimatedEndDatetime).getTime()
  } else if (firstTrip.endDatetime) {
    firstEndMs = new Date(firstTrip.endDatetime).getTime()
  } else {
    firstEndMs = new Date(calculateEstimatedEndDatetime(firstTrip, durations, cities)).getTime()
  }

  if (isNaN(firstEndMs) || firstEndMs <= firstStart.getTime()) {
    firstEndMs = firstStart.getTime() + 4 * 60 * 60 * 1000
  }

  const secondStart = parsePickupDateTime(secondTrip.date, secondTrip.time, secondTrip.startDatetime) || new Date()
  const secondStartMs = secondStart.getTime()

  // 1. Distance Constraint Check
  const isFirstLong = isLongTrip(firstTrip)
  const maxDistanceKm = isFirstLong ? NEXT_TRIP_MAX_DISTANCE_KM_LONG : NEXT_TRIP_MAX_DISTANCE_KM_LOCAL
  const firstDropCoords = getBookingLocationCoords(firstTrip, 'drop', cities)
  const secondPickupCoords = getBookingLocationCoords(secondTrip, 'pickup', cities)

  let distanceKm: number | undefined
  if (firstDropCoords && secondPickupCoords) {
    distanceKm = calculateHaversineDistanceKm(
      firstDropCoords.lat,
      firstDropCoords.lng,
      secondPickupCoords.lat,
      secondPickupCoords.lng
    )
    if (distanceKm > maxDistanceKm) {
      return {
        ok: false,
        reason: `Pickup is ${Math.round(distanceKm)} km away from your drop location (max ${maxDistanceKm} km allowed for back-to-back ${isFirstLong ? 'long' : 'local'} trips).`,
        distanceKm,
        maxDistanceKm,
      }
    }
  }

  // 2. Timing & Gap Check: at least 1 hour and covers travel time + buffer
  const firstDropCity = (firstTrip.dropCity || firstTrip.city || 'coimbatore').toLowerCase().trim()
  const secondPickupCity = (secondTrip.city || 'coimbatore').toLowerCase().trim()

  const travelMin = getTravelTimeMinutes(firstDropCity, secondPickupCity, durations, cities)
  const requiredGapMinutes = Math.max(NEXT_TRIP_MIN_GAP_MINUTES, travelMin + TRIP_BUFFER_MINUTES)
  const requiredGapMs = requiredGapMinutes * 60 * 1000
  const actualGapMinutes = Math.round((secondStartMs - firstEndMs) / (60 * 1000))

  if (secondStartMs < firstEndMs + requiredGapMs) {
    if (secondStartMs < firstEndMs) {
      const fromPlace = firstTrip.pickupArea || firstTrip.city || 'pickup'
      const toPlace = firstTrip.dropoffArea || firstTrip.dropCity || 'dropoff'
      return {
        ok: false,
        reason: `Overlaps your ${fromPlace} to ${toPlace} trip (#${firstTrip.id})`,
        gapMinutes: actualGapMinutes,
        requiredGapMinutes,
        distanceKm,
        maxDistanceKm,
      }
    }

    return {
      ok: false,
      reason: `Pickup must be at least ${requiredGapMinutes >= 60 ? '1 hour' : `${requiredGapMinutes} mins`} after your current trip ends (includes travel time and buffer, currently ${actualGapMinutes} mins).`,
      gapMinutes: actualGapMinutes,
      requiredGapMinutes,
      distanceKm,
      maxDistanceKm,
    }
  }

  return {
    ok: true,
    reason: 'Available',
    distanceKm,
    gapMinutes: actualGapMinutes,
    requiredGapMinutes,
    maxDistanceKm,
  }
}

export interface DriverCanTakeResult {
  ok: boolean
  reason: string
  conflictingBooking?: Booking | null
}

/**
 * Checks whether a driver can accept a booking without scheduling conflict.
 * Synchronized with the PostgreSQL driver_can_take RPC & Back-to-Back next trip rules:
 * - Direct overlap is blocked.
 * - If target is after existing: target pickup must be within 8 km (local) or 15 km (long) of drop, and >= 1 hr gap (covers travel + buffer).
 * - If target is before existing: existing pickup must be within 8 km (local) or 15 km (long) of target drop, and >= 1 hr gap.
 */
export function driverCanTakeTrip(
  targetBooking: Partial<Booking>,
  driverBookings: Booking[],
  durations: CityPairDuration[] = DEFAULT_CITY_PAIR_DURATIONS,
  cities: City[] = DEFAULT_CITIES
): DriverCanTakeResult {
  if (!targetBooking) {
    return { ok: true, reason: 'Available' }
  }

  const targetStart = parsePickupDateTime(targetBooking.date, targetBooking.time, targetBooking.startDatetime) || new Date()
  const targetStartMs = targetStart.getTime()

  let targetEndMs: number
  if (targetBooking.estimatedEndDatetime) {
    targetEndMs = new Date(targetBooking.estimatedEndDatetime).getTime()
  } else if (targetBooking.endDatetime) {
    targetEndMs = new Date(targetBooking.endDatetime).getTime()
  } else {
    targetEndMs = new Date(calculateEstimatedEndDatetime(targetBooking, durations, cities)).getTime()
  }

  if (isNaN(targetEndMs) || targetEndMs <= targetStartMs) {
    targetEndMs = targetStartMs + 4 * 60 * 60 * 1000
  }

  const activeBookings = driverBookings.filter(
    (b) =>
      b.id !== targetBooking.id &&
      (b.status === 'booked' || b.status === 'started' || (b.status as string) === 'confirmed')
  )

  // Strict In-Progress Lock: A driver cannot accept or take another ride until the active started ride is completed with the owner's End OTP
  for (const existing of activeBookings) {
    if (existing.status === 'started' || existing.startOtpRequested) {
      return {
        ok: false,
        reason: `Active trip in progress (Trip #${existing.id}). Complete current ride with car owner OTP before taking another ride.`,
      }
    }
  }

  for (const existing of activeBookings) {
    const existStart = parsePickupDateTime(existing.date, existing.time, existing.startDatetime) || new Date()
    const existStartMs = existStart.getTime()

    let existEndMs: number
    if (existing.estimatedEndDatetime) {
      existEndMs = new Date(existing.estimatedEndDatetime).getTime()
    } else if (existing.endDatetime) {
      existEndMs = new Date(existing.endDatetime).getTime()
    } else {
      existEndMs = new Date(calculateEstimatedEndDatetime(existing, durations, cities)).getTime()
    }

    if (isNaN(existEndMs) || existEndMs <= existStartMs) {
      existEndMs = existStartMs + 4 * 60 * 60 * 1000
    }

    // Direct temporal overlap check
    if (targetStartMs < existEndMs && targetEndMs > existStartMs) {
      const fromPlace = existing.pickupArea || existing.city || 'pickup'
      const toPlace = existing.dropoffArea || existing.dropCity || 'dropoff'
      return {
        ok: false,
        reason: `Overlaps your ${fromPlace} to ${toPlace} trip (#${existing.id})`,
        conflictingBooking: existing,
      }
    }

    // Back-to-back: target is scheduled after existing
    if (targetStartMs >= existEndMs) {
      const val = validateBackToBackTrip(existing, targetBooking, durations, cities)
      if (!val.ok) {
        return {
          ok: false,
          reason: val.reason,
          conflictingBooking: existing,
        }
      }
    }
    // Back-to-back: target is scheduled before existing
    else if (targetEndMs <= existStartMs) {
      const val = validateBackToBackTrip(targetBooking, existing, durations, cities)
      if (!val.ok) {
        return {
          ok: false,
          reason: val.reason,
          conflictingBooking: existing,
        }
      }
    }
  }

  return { ok: true, reason: 'Available' }
}

