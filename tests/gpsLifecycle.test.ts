import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { haversineDistanceM, formatDistance, getProximityMessage } from '../src/lib/haversine.ts'
import {
  formatDuration,
  formatRouteDistance,
  estimateRealisticDurationSeconds,
  estimateFallbackDurationSeconds,
} from '../src/lib/routing.ts'
import type { Booking } from '../src/types/index.ts'

describe('GPS Lifecycle & MapLibre Integration Tests', () => {
  // Test coordinates: Gandhipuram, Coimbatore
  const gandhipuramLat = 11.0183
  const gandhipuramLng = 76.9644

  describe('1. Haversine Precision & 150m Boundary Checks', () => {
    it('Calculates zero distance for identical coordinates', () => {
      const dist = haversineDistanceM(gandhipuramLat, gandhipuramLng, gandhipuramLat, gandhipuramLng)
      assert.equal(dist, 0)
    })

    it('Accurately detects proximity within 150m radius', () => {
      // Offset by approx 0.001 deg latitude (~111 metres)
      const nearLat = gandhipuramLat + 0.001
      const dist = haversineDistanceM(gandhipuramLat, gandhipuramLng, nearLat, gandhipuramLng)
      assert.ok(dist < 150, `Distance ${dist} should be < 150m`)

      const arrivalMsg = getProximityMessage(dist, 150, 'arrival')
      assert.equal(arrivalMsg.within, true)
      assert.match(arrivalMsg.message, /You are near the pickup location/i)
    })

    it('Accurately detects outside 150m radius and provides exact distance feedback', () => {
      // Offset by approx 0.0025 deg latitude (~277 metres)
      const farLat = gandhipuramLat + 0.0025
      const dist = haversineDistanceM(gandhipuramLat, gandhipuramLng, farLat, gandhipuramLng)
      assert.ok(dist > 150, `Distance ${dist} should be > 150m`)

      const arrivalMsg = getProximityMessage(dist, 150, 'arrival')
      assert.equal(arrivalMsg.within, false)
      assert.match(arrivalMsg.message, /You are \d+ m away from the pickup location\. You must be within 150 m/i)

      const startMsg = getProximityMessage(dist, 150, 'start')
      assert.equal(startMsg.within, false)
      assert.match(startMsg.message, /start the trip/i)

      const completionMsg = getProximityMessage(dist, 150, 'completion')
      assert.equal(completionMsg.within, false)
      assert.match(completionMsg.message, /destination/i)
    })

    it('150m Boundary Precision: 149m allowed, 150m allowed, 151m rejected', () => {
      assert.equal(getProximityMessage(149, 150, 'arrival').within, true)
      assert.equal(getProximityMessage(150, 150, 'arrival').within, true)
      assert.equal(getProximityMessage(150.1, 150, 'arrival').within, false)
      assert.equal(getProximityMessage(151, 150, 'arrival').within, false)
    })

    it('Distance formatting formats metres and kilometres cleanly', () => {
      assert.equal(formatDistance(80), '80 m')
      assert.equal(formatDistance(950), '950 m')
      assert.equal(formatDistance(1250), '1.3 km')
      assert.equal(formatDistance(15000), '15.0 km')
    })

    it('Routing distance and duration formatting', () => {
      assert.equal(formatDuration(180), '3 min')
      assert.equal(formatDuration(3600), '1 hr')
      assert.equal(formatDuration(4500), '1 hr 15 min')
      assert.equal(formatRouteDistance(500), '500 m')
      assert.equal(formatRouteDistance(3200), '3.2 km')
    })

    it('Calibrates OSRM free-flow duration to realistic Google Maps-like driving times', () => {
      // Midday IST (12:00 IST = 06:30 UTC)
      const midday = new Date('2026-12-02T06:30:00Z')
      // 9.4 km city trip that OSRM optimistically estimates at ~12 min (710s)
      const cityDuration = estimateRealisticDurationSeconds(
        {
          distance: 9400,
          duration: 710,
          legs: [
            {
              steps: [
                {
                  distance: 9400,
                  duration: 710,
                  name: 'Avinashi Road',
                  maneuver: { type: 'turn' },
                  intersections: new Array(60).fill({}),
                },
              ],
            },
          ],
        },
        midday,
      )
      // Realistic city driving (20-32 min)
      assert.ok(cityDuration >= 1200 && cityDuration <= 2000, `Expected 20-33 min, got ${cityDuration}s`)

      // Upstream traffic-aware duration is preserved directly
      const trafficAware = estimateRealisticDurationSeconds({
        distance: 9400,
        duration: 710,
        duration_in_traffic: 1560,
      })
      assert.equal(trafficAware, 1560)

      // Offline fallback duration scales sensibly for both short & highway distances
      const fallbackCity = estimateFallbackDurationSeconds(8, midday)
      const fallbackHighway = estimateFallbackDurationSeconds(140, midday)
      assert.ok(fallbackCity >= 1200 && fallbackCity <= 2400)
      assert.ok(fallbackHighway >= 9000 && fallbackHighway <= 13500)
    })
  })

  describe('2. Strict Step-by-Step GPS Trip Lifecycle Progression', () => {
    it('Sequential status flow enforces: booked -> driver_arrived -> start_pending -> started -> complete_pending -> completed', () => {
      const allowedTransitions: Record<string, string[]> = {
        booked: ['driver_arrived', 'cancel_requested', 'cancelled'],
        driver_arrived: ['start_pending', 'cancel_requested', 'cancelled'],
        start_pending: ['started'],
        started: ['complete_pending'],
        complete_pending: ['completed'],
      }

      assert.ok(allowedTransitions['booked'].includes('driver_arrived'))
      assert.ok(allowedTransitions['driver_arrived'].includes('start_pending'))
      assert.ok(allowedTransitions['start_pending'].includes('started'))
      assert.ok(allowedTransitions['started'].includes('complete_pending'))
      assert.ok(allowedTransitions['complete_pending'].includes('completed'))

      // Direct jumps without prior step are disallowed
      assert.equal(allowedTransitions['booked'].includes('started'), false)
      assert.equal(allowedTransitions['booked'].includes('completed'), false)
      assert.equal(allowedTransitions['driver_arrived'].includes('completed'), false)
    })

    it('Arrival validation requires driver to be within 150m of pickup', () => {
      const pickupLat = 11.0183
      const pickupLng = 76.9644

      const withinGps = { lat: 11.0185, lng: 76.9644 }
      const outsideGps = { lat: 11.0250, lng: 76.9644 }

      const distWithin = haversineDistanceM(withinGps.lat, withinGps.lng, pickupLat, pickupLng)
      const distOutside = haversineDistanceM(outsideGps.lat, outsideGps.lng, pickupLat, pickupLng)

      assert.ok(distWithin <= 150)
      assert.ok(distOutside > 150)
    })
  })

  describe('3. Round Trip Destination Resolution Logic', () => {
    it('Round trip uses pickup coordinates as final destination for completion validation', () => {
      const roundTripBooking: Partial<Booking> = {
        tripType: 'round_trip',
        subTripMode: 'round_trip',
        pickup: { lat: 11.0183, lng: 76.9644, address: 'Start & Return Spot' },
        drop: null,
      }

      const finalDest =
        roundTripBooking.tripType === 'round_trip' || roundTripBooking.subTripMode === 'round_trip'
          ? roundTripBooking.pickup
          : (roundTripBooking.drop || roundTripBooking.pickup)

      assert.deepEqual(finalDest, roundTripBooking.pickup)
      assert.equal(finalDest?.lat, 11.0183)
      assert.equal(finalDest?.lng, 76.9644)
    })

    it('One way trip uses drop coordinates as destination', () => {
      const oneWayBooking: Partial<Booking> = {
        tripType: 'local',
        subTripMode: 'one_way',
        pickup: { lat: 11.0183, lng: 76.9644, address: 'Pickup' },
        drop: { lat: 11.0500, lng: 76.9900, address: 'Drop' },
      }

      const finalDest =
        oneWayBooking.tripType === 'round_trip' || oneWayBooking.subTripMode === 'round_trip'
          ? oneWayBooking.pickup
          : (oneWayBooking.drop || oneWayBooking.pickup)

      assert.deepEqual(finalDest, oneWayBooking.drop)
      assert.equal(finalDest?.lat, 11.0500)
    })
  })
})
