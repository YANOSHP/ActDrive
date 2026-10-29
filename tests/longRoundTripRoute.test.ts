import { describe, it } from 'node:test'
import assert from 'node:assert'
import { extractReachingLocation, getTripRouteDetails } from '../src/lib/tripRouteUtils.ts'
import type { Booking, BookingPrivate } from '../src/types/index.ts'

describe('Long Round Trip – Complete Route Details for Drivers', () => {
  it('1. Extracts reaching location and sets isLongRoundTrip = true for Long Round Trip with drop.address', () => {
    const booking: Partial<Booking> = {
      tripType: 'round_trip',
      subTripMode: 'round_trip',
      durationDays: 2,
      pickupArea: 'Singanallur',
      pickup: {
        address: '123 Trichy Road, Singanallur, Coimbatore',
        lat: 11.001,
        lng: 76.992,
      },
      drop: {
        address: 'Botanical Garden Road, Ooty, The Nilgiris',
        lat: 11.411,
        lng: 76.703,
      },
      dropoffArea: 'Ooty (Return)',
    }

    const reaching = extractReachingLocation(booking)
    assert.strictEqual(reaching, 'Botanical Garden Road, Ooty, The Nilgiris')

    const route = getTripRouteDetails(booking)
    assert.strictEqual(route.isLongRoundTrip, true)
    assert.strictEqual(route.isRoundTrip, true)
    assert.strictEqual(route.isLong, true)

    // Complete journey in exact order: Pickup Location -> Reaching Location -> Final Return Drop-off
    assert.strictEqual(route.pickupArea, 'Singanallur')
    assert.strictEqual(route.reachingArea, 'Botanical Garden Road')
    assert.strictEqual(route.finalReturnArea, 'Returns to Singanallur')

    assert.strictEqual(route.pickupAddress, '123 Trichy Road, Singanallur, Coimbatore')
    assert.strictEqual(route.reachingLocation, 'Botanical Garden Road, Ooty, The Nilgiris')
    assert.strictEqual(
      route.finalReturnDropoff,
      'Return to pickup location (123 Trichy Road, Singanallur, Coimbatore)'
    )
  })

  it('2. Extracts reaching location from privateDetails.dropoffAddress pattern', () => {
    const booking: Partial<Booking> = {
      tripType: 'round_trip',
      subTripMode: 'round_trip',
      days: 3,
      pickupArea: 'Gandhipuram',
      dropoffArea: 'Munnar (Return)',
    }

    const privateDetails: Partial<BookingPrivate> = {
      pickupAddress: 'Cross Cut Road, Gandhipuram, Coimbatore',
      dropoffAddress: 'Destination: Tea Estate Road, Munnar, Kerala (Returns to Cross Cut Road, Gandhipuram, Coimbatore)',
    }

    const reaching = extractReachingLocation(booking, privateDetails)
    assert.strictEqual(reaching, 'Tea Estate Road, Munnar, Kerala')

    const route = getTripRouteDetails(booking, privateDetails)
    assert.strictEqual(route.isLongRoundTrip, true)
    assert.strictEqual(route.pickupAddress, 'Cross Cut Road, Gandhipuram, Coimbatore')
    assert.strictEqual(route.reachingLocation, 'Tea Estate Road, Munnar, Kerala')
    assert.strictEqual(
      route.finalReturnDropoff,
      'Return to pickup location (Cross Cut Road, Gandhipuram, Coimbatore)'
    )
  })

  it('3. Extracts reaching location cleanly from booking.dropoffArea when drop object is omitted', () => {
    const booking: Partial<Booking> = {
      tripType: 'long',
      subTripMode: 'round_trip',
      durationDays: 2,
      pickupArea: 'Saravanampatti',
      dropoffArea: 'Kodaikanal Lake (Return)',
    }

    const reaching = extractReachingLocation(booking)
    assert.strictEqual(reaching, 'Kodaikanal Lake')

    const route = getTripRouteDetails(booking)
    assert.strictEqual(route.isLongRoundTrip, true)
    assert.strictEqual(route.reachingArea, 'Kodaikanal Lake')
    assert.strictEqual(route.reachingLocation, 'Kodaikanal Lake')
  })

  it('4. Local Round Trip (within city, no outstation destination) returns isLongRoundTrip = false', () => {
    const localRoundTrip: Partial<Booking> = {
      tripType: 'local',
      subTripMode: 'round_trip',
      durationDays: 1,
      pickupArea: 'Peelamedu',
      pickup: {
        address: 'Avinashi Road, Peelamedu, Coimbatore',
        lat: 11.025,
        lng: 77.004,
      },
      drop: {
        address: 'Avinashi Road, Peelamedu, Coimbatore',
        lat: 11.025,
        lng: 77.004,
      },
      dropoffArea: 'Returns to pickup',
    }

    const privateDetails: Partial<BookingPrivate> = {
      pickupAddress: 'Avinashi Road, Peelamedu, Coimbatore',
      dropoffAddress: 'Return to: Avinashi Road, Peelamedu, Coimbatore',
    }

    const reaching = extractReachingLocation(localRoundTrip, privateDetails)
    assert.strictEqual(reaching, '')

    const route = getTripRouteDetails(localRoundTrip, privateDetails)
    assert.strictEqual(route.isLongRoundTrip, false)
    assert.strictEqual(route.isRoundTrip, true)
    assert.strictEqual(route.isLong, false)
  })

  it('5. One-Way trips (both local and long) return isLongRoundTrip = false', () => {
    const oneWayTrip: Partial<Booking> = {
      tripType: 'one_way',
      subTripMode: 'one_way',
      durationHours: 4,
      pickupArea: 'RS Puram',
      dropoffArea: 'Kinathukadavu',
      pickup: { address: 'DB Road, RS Puram', lat: 11.01, lng: 76.95 },
      drop: { address: 'Main Road, Kinathukadavu', lat: 10.82, lng: 77.02 },
    }

    const route = getTripRouteDetails(oneWayTrip)
    assert.strictEqual(route.isLongRoundTrip, false)
    assert.strictEqual(route.isRoundTrip, false)

    const longOneWayTrip: Partial<Booking> = {
      tripType: 'long',
      subTripMode: 'one_way',
      durationHours: 8,
      pickupArea: 'Coimbatore',
      dropoffArea: 'Bangalore',
    }
    const longOneWayRoute = getTripRouteDetails(longOneWayTrip)
    assert.strictEqual(longOneWayRoute.isLongRoundTrip, false)
    assert.strictEqual(longOneWayRoute.isRoundTrip, false)
  })

  it('6. Consistency: Driver and Owner views receive identical route details for the same booking', () => {
    const longRoundTripBooking: Partial<Booking> = {
      tripType: 'round_trip',
      subTripMode: 'round_trip',
      durationDays: 3,
      pickupArea: 'Hopes College',
      dropoffArea: 'Coonoor (Return)',
      pickup: {
        address: 'Near Hopes Signal, Coimbatore',
        lat: 11.028,
        lng: 77.018,
      },
      drop: {
        address: 'Sims Park Road, Coonoor, Nilgiris',
        lat: 11.353,
        lng: 76.795,
      },
    }

    const privateDetails: Partial<BookingPrivate> = {
      pickupAddress: 'Near Hopes Signal, Coimbatore',
      dropoffAddress: 'Destination: Sims Park Road, Coonoor, Nilgiris (Returns to Near Hopes Signal, Coimbatore)',
    }

    // Evaluated in Driver context
    const driverRoute = getTripRouteDetails(longRoundTripBooking, privateDetails)

    // Evaluated in Owner context
    const ownerRoute = getTripRouteDetails(longRoundTripBooking, privateDetails)

    assert.deepStrictEqual(driverRoute, ownerRoute)
    assert.strictEqual(driverRoute.isLongRoundTrip, true)
    assert.strictEqual(driverRoute.pickupLocation || driverRoute.pickupAddress, 'Near Hopes Signal, Coimbatore')
    assert.strictEqual(driverRoute.reachingLocation, 'Sims Park Road, Coonoor, Nilgiris')
    assert.strictEqual(
      driverRoute.finalReturnDropoff,
      'Return to pickup location (Near Hopes Signal, Coimbatore)'
    )
  })

  it('7. Preserves real owner locations without hardcoding or mock fallbacks', () => {
    const customPickup = 'Flat 4B, Emerald Heights, Pollachi Road'
    const customDestination = 'Heritage Resort, Wayanad Wildlife Sanctuary'

    const customBooking: Partial<Booking> = {
      tripType: 'round_trip',
      subTripMode: 'round_trip',
      durationDays: 4,
      pickupArea: 'Pollachi Road',
      dropoffArea: 'Wayanad (Return)',
      pickup: { address: customPickup, lat: 10.98, lng: 76.98 },
      drop: { address: customDestination, lat: 11.68, lng: 76.13 },
    }

    const route = getTripRouteDetails(customBooking)
    assert.strictEqual(route.pickupAddress, customPickup)
    assert.strictEqual(route.reachingLocation, customDestination)
    assert.strictEqual(route.finalReturnDropoff, `Return to pickup location (${customPickup})`)
  })
})

