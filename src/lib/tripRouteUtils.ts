import type { Booking, BookingPrivate } from '../types/index.ts'

export interface TripRouteDetails {
  isLongRoundTrip: boolean
  isRoundTrip: boolean
  isLong: boolean
  pickupAddress: string
  pickupArea: string
  reachingLocation: string
  reachingArea: string
  finalReturnDropoff: string
  finalReturnArea: string
}

/**
 * Extracts the reaching location (destination) for a round trip booking.
 * Looks in privateDetails.dropoffAddress ("Destination: ... (Returns to ...)"),
 * booking.drop.address, or clean booking.dropoffArea.
 */
export function extractReachingLocation(
  booking: Partial<Booking> | null | undefined,
  privateDetails?: Partial<BookingPrivate> | null
): string {
  if (!booking) return ''

  // 1. Try to extract from privateDetails.dropoffAddress: "Destination: <Reaching> (Returns to <Pickup>)"
  if (privateDetails?.dropoffAddress) {
    const match = privateDetails.dropoffAddress.match(/Destination:\s*(.*?)\s*\(Returns to/i)
    if (match && match[1]?.trim()) {
      return match[1].trim()
    }
  }

  // 2. Check booking.drop?.address (if defined and not identical to pickup address)
  if (booking.drop?.address && booking.drop.address.trim()) {
    const dropAddr = booking.drop.address.trim()
    const pickupAddr = (booking.pickup?.address || '').trim()
    if (dropAddr.toLowerCase() !== pickupAddr.toLowerCase()) {
      return dropAddr
    }
  }

  // 3. Check booking.dropoffArea
  if (booking.dropoffArea && booking.dropoffArea.trim()) {
    const clean = booking.dropoffArea
      .replace(/\s*\(Return\)$/i, '')
      .replace(/^Returns? to pickup location$/i, '')
      .replace(/^Returns? to pickup$/i, '')
      .trim()
    if (clean && !clean.toLowerCase().includes('returns to pickup')) {
      return clean
    }
  }

  // 4. Fallback if privateDetails.dropoffAddress has non-roundtrip content
  if (
    privateDetails?.dropoffAddress &&
    !privateDetails.dropoffAddress.toLowerCase().startsWith('return to') &&
    !privateDetails.dropoffAddress.toLowerCase().startsWith('returns to')
  ) {
    return privateDetails.dropoffAddress.replace(/\s*\(Return\)$/i, '').trim()
  }

  return ''
}

/**
 * Parses and returns the comprehensive 3-point route for Long Round Trips,
 * or standard 2-point route for other trip types.
 */
export function getTripRouteDetails(
  booking: Partial<Booking> | null | undefined,
  privateDetails?: Partial<BookingPrivate> | null
): TripRouteDetails {
  if (!booking) {
    return {
      isLongRoundTrip: false,
      isRoundTrip: false,
      isLong: false,
      pickupAddress: '',
      pickupArea: '',
      reachingLocation: '',
      reachingArea: '',
      finalReturnDropoff: '',
      finalReturnArea: '',
    }
  }

  const isRoundTrip =
    booking.subTripMode === 'round_trip' ||
    booking.tripType === 'round_trip'

  const isLong =
    booking.tripType === 'long' ||
    booking.tripType === 'round_trip' ||
    (Boolean(booking.durationDays) && (booking.durationDays || 1) > 1) ||
    (Boolean(booking.days) && (booking.days || 1) > 1) ||
    Boolean(booking.ratePerDay && booking.ratePerDay >= 1500)

  const reachingLocation = extractReachingLocation(booking, privateDetails)
  // A long round trip must be both a round trip and a long trip, with a distinct reaching location
  const isLongRoundTrip = isRoundTrip && isLong && Boolean(reachingLocation)

  const pickupAddress =
    privateDetails?.pickupAddress ||
    booking.pickup?.address ||
    booking.pickupArea ||
    'Pickup Location'

  const pickupArea =
    booking.pickupArea ||
    pickupAddress.split(',')[0]?.trim() ||
    'Pickup'

  const reachingArea = reachingLocation
    ? reachingLocation.split(',')[0]?.trim()
    : 'Destination'

  const finalReturnDropoff = `Return to pickup location (${pickupAddress})`
  const finalReturnArea = `Returns to ${pickupArea}`

  return {
    isLongRoundTrip,
    isRoundTrip,
    isLong,
    pickupAddress,
    pickupArea,
    reachingLocation,
    reachingArea,
    finalReturnDropoff,
    finalReturnArea,
  }
}

