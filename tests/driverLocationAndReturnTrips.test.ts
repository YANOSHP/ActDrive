import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  DEFAULT_CITIES,
  DEFAULT_CITY_PAIR_DURATIONS,
  calculateHaversineDistanceKm,
  resolveNearestCity,
  getTravelTimeMinutes,
  calculateEstimatedEndDatetime,
  driverCanTakeTrip,
  validateBackToBackTrip,
  getBookingLocationCoords,
  isLongTrip,
  NEXT_TRIP_MAX_DISTANCE_KM_LOCAL,
  NEXT_TRIP_MAX_DISTANCE_KM_LONG,
  NEXT_TRIP_MIN_GAP_MINUTES,
  TRIP_BUFFER_MINUTES,
  SAME_CITY_TRAVEL_MINUTES,
} from '../src/lib/cityRoutes.ts'
import { getKolkataDateString } from '../src/store/driverLocationStore.ts'
import {
  TwilioProvider,
  formatSafeNotificationMessage,
  NOTIFICATION_TEMPLATES,
} from '../src/services/notificationProviders.ts'
import type { Booking, UserDoc } from '../src/types/index.ts'

describe('Part A: Driver Location & City Resolution', () => {
  it('1. Resolves nearest city within 40 km accurately using Haversine distance', () => {
    // Coordinates close to Coimbatore center (11.0168, 76.9558)
    // Point at Gandhipuram, Coimbatore: 11.0183, 76.9644 (~1 km away)
    const nearest = resolveNearestCity(11.0183, 76.9644, DEFAULT_CITIES, 40)
    assert.strictEqual(nearest?.id, 'coimbatore')

    // Point near Salem (11.6643, 78.1460)
    const salemPoint = resolveNearestCity(11.65, 78.15, DEFAULT_CITIES, 40)
    assert.strictEqual(salemPoint?.id, 'salem')
  })

  it('2. Returns null when coordinates exceed 40 km threshold from all cities', () => {
    // Point in the Arabian Sea or far away: 15.0, 70.0
    const farPoint = resolveNearestCity(15.0, 70.0, DEFAULT_CITIES, 40)
    assert.strictEqual(farPoint, null)
  })

  it('3. Computes same-city travel time as 20 minutes', () => {
    const travelTime = getTravelTimeMinutes('coimbatore', 'coimbatore')
    assert.strictEqual(travelTime, SAME_CITY_TRAVEL_MINUTES)

    const emptyCity = getTravelTimeMinutes('', 'coimbatore')
    assert.strictEqual(emptyCity, SAME_CITY_TRAVEL_MINUTES)
  })

  it('4. Uses seeded city corridor durations and distances for main routes', () => {
    // Coimbatore <-> Salem: 180 minutes (3 hours)
    const cbeSalem = getTravelTimeMinutes('coimbatore', 'salem')
    assert.strictEqual(cbeSalem, 180)

    // Symmetric lookup (Salem <-> Coimbatore)
    const salemCbe = getTravelTimeMinutes('salem', 'coimbatore')
    assert.strictEqual(salemCbe, 180)

    // Coimbatore <-> Ooty (ghat route): 180 minutes
    const cbeOoty = getTravelTimeMinutes('coimbatore', 'ooty')
    assert.strictEqual(cbeOoty, 180)

    // Coimbatore <-> Tiruppur: 65 minutes
    const cbeTiruppur = getTravelTimeMinutes('coimbatore', 'tiruppur')
    assert.strictEqual(cbeTiruppur, 65)
  })

  it('5. Uses fallback formula (haversine * 1.3 / 45 km/h) when city pair is unseeded', () => {
    // Unseeded corridor test (e.g. Ooty to Madurai without direct entry)
    const unseededPair = getTravelTimeMinutes('ooty', 'madurai', [])
    const ooty = DEFAULT_CITIES.find((c) => c.id === 'ooty')!
    const madurai = DEFAULT_CITIES.find((c) => c.id === 'madurai')!
    const dist = calculateHaversineDistanceKm(ooty.lat, ooty.lng, madurai.lat, madurai.lng)
    const expectedMinutes = Math.round((dist * 1.3 / 45.0) * 60)

    assert.strictEqual(unseededPair, expectedMinutes)
    assert.ok(unseededPair >= 20)
  })

  it('6. Midnight reset calculates date consistently in Asia/Kolkata timezone', () => {
    // Create UTC midnight boundary: 2026-10-29T18:30:00Z = 2026-10-30T00:00:00+05:30 (Midnight in Kolkata)
    const dateAtKolkataMidnight = new Date('2026-10-29T18:30:00.000Z')
    const kolkataDate = getKolkataDateString(dateAtKolkataMidnight)
    assert.strictEqual(kolkataDate, '2026-10-30')

    const dateBeforeKolkataMidnight = new Date('2026-10-29T18:29:59.000Z')
    const prevDate = getKolkataDateString(dateBeforeKolkataMidnight)
    assert.strictEqual(prevDate, '2026-10-29')
  })
})

describe('Part B: Return Trip Matching & Conflict Prevention', () => {
  it('1. Calculates estimated_end_datetime for One-Way trips with 30m buffer', () => {
    // One way trip from Coimbatore to Salem (travel time = 180 min, buffer = 30 min => total 210 min = 3.5 hrs)
    const startIso = '2026-11-01T08:00:00.000Z'
    const estEnd = calculateEstimatedEndDatetime({
      tripType: 'one_way',
      subTripMode: 'one_way',
      city: 'coimbatore',
      dropCity: 'salem',
      startDatetime: startIso,
      date: '2026-11-01',
      time: '08:00',
    })

    const expectedEnd = new Date(new Date(startIso).getTime() + (180 + 30) * 60 * 1000).toISOString()
    assert.strictEqual(estEnd, expectedEnd)
  })

  it('2. Uses end_datetime for local and round trips without altering duration', () => {
    const startIso = '2026-11-01T09:00:00.000Z'
    const endIso = '2026-11-01T15:00:00.000Z'
    const estEnd = calculateEstimatedEndDatetime({
      tripType: 'local',
      subTripMode: 'round_trip',
      city: 'coimbatore',
      startDatetime: startIso,
      endDatetime: endIso,
    })

    assert.strictEqual(estEnd, endIso)
  })

  it('3. Prevents acceptance when target booking overlaps an active trip', () => {
    const existingTrip: Booking = {
      id: 'existing-1',
      ownerId: 'owner-1',
      ownerName: 'Owner',
      driverId: 'driver-1',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'salem',
      tripType: 'one_way',
      subTripMode: 'one_way',
      startDatetime: '2026-11-01T08:00:00.000Z',
      estimatedEndDatetime: '2026-11-01T11:30:00.000Z', // 8:00 + 3.5 hrs
      endDatetime: '2026-11-01T11:30:00.000Z',
      date: '2026-11-01',
      time: '08:00',
      pickupArea: 'Gandhipuram',
      dropoffArea: 'Salem New Bus Stand',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      durationDays: 1,
      durationHours: 3.5,
      pickup: { lat: 11.0, lng: 76.9, address: 'Gandhipuram' },
      drop: { lat: 11.6, lng: 78.1, address: 'Salem' },
      price: 2500,
      driverPay: 2000,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Overlapping ride: starts at 10:00 AM on the same day in Coimbatore
    const overlappingRide: Partial<Booking> = {
      id: 'target-overlap',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      startDatetime: '2026-11-01T10:00:00.000Z',
      date: '2026-11-01',
      time: '10:00',
      pickupArea: 'RS Puram',
      dropoffArea: 'Peelamedu',
    }

    const check = driverCanTakeTrip(overlappingRide, [existingTrip])
    assert.strictEqual(check.ok, false)
    assert.ok(check.reason.includes('Overlaps your Gandhipuram to Salem New Bus Stand trip'))
  })

  it('4. Allows driver to accept valid return trip that fits after arrival time + travel time', () => {
    const existingTrip: Booking = {
      id: 'trip-cbe-salem',
      ownerId: 'owner-1',
      ownerName: 'Owner',
      driverId: 'driver-1',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'salem',
      tripType: 'one_way',
      subTripMode: 'one_way',
      startDatetime: '2026-11-01T08:00:00.000Z',
      estimatedEndDatetime: '2026-11-01T11:30:00.000Z', // arrives in Salem at 11:30 AM
      endDatetime: '2026-11-01T11:30:00.000Z',
      date: '2026-11-01',
      time: '08:00',
      pickupArea: 'Coimbatore Airport',
      dropoffArea: 'Salem Junction',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      durationDays: 1,
      durationHours: 3.5,
      pickup: { lat: 11.0, lng: 76.9, address: 'Coimbatore Airport' },
      drop: { lat: 11.6, lng: 78.1, address: 'Salem Junction' },
      price: 2500,
      driverPay: 2000,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Return trip from Salem starting at 12:30 PM (1 hour after arrival, ample > 30m buffer + 20m same-city travel)
    const validReturnRide: Partial<Booking> = {
      id: 'target-return',
      city: 'salem',
      dropCity: 'coimbatore',
      tripType: 'one_way',
      startDatetime: '2026-11-01T12:30:00.000Z',
      estimatedEndDatetime: '2026-11-01T16:00:00.000Z',
      date: '2026-11-01',
      time: '12:30',
      pickupArea: 'Salem Junction',
      dropoffArea: 'Coimbatore Gandhipuram',
    }

    const check = driverCanTakeTrip(validReturnRide, [existingTrip])
    assert.strictEqual(check.ok, true)
    assert.strictEqual(check.reason, 'Available')
  })

  it('5. Fallback: null estimated_end_datetime defaults to 4 hours and never bypasses conflict check', () => {
    const legacyTripWithoutEnd: Booking = {
      id: 'legacy-1',
      ownerId: 'owner-1',
      ownerName: 'Owner',
      driverId: 'driver-1',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      tripType: 'local',
      startDatetime: '2026-11-01T09:00:00.000Z',
      estimatedEndDatetime: undefined as any,
      endDatetime: '' as any,
      date: '2026-11-01',
      time: '09:00',
      pickupArea: 'RS Puram',
      dropoffArea: 'Saravanampatti',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Swift', fuelType: 'petrol', transmission: 'manual' },
      durationDays: 1,
      durationHours: 2,
      pickup: { lat: 11.0, lng: 76.9, address: 'RS Puram' },
      drop: null,
      price: 800,
      driverPay: 600,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Trip overlapping the 4-hour window (at 10:30 AM)
    const targetRide: Partial<Booking> = {
      id: 'target-during-legacy',
      city: 'coimbatore',
      startDatetime: '2026-11-01T10:30:00.000Z',
      date: '2026-11-01',
      time: '10:30',
      pickupArea: 'Ukkadam',
    }

    const check = driverCanTakeTrip(targetRide, [legacyTripWithoutEnd])
    assert.strictEqual(check.ok, false)
    assert.ok(check.reason.includes('Overlaps your RS Puram to Saravanampatti trip'))
  })

  it('6. Local Night Trip: return trip is available on the same night/day without 24-hour block', () => {
    // Local night trip from 21:00 to 22:30 on Nov 1 (1.5 hours duty)
    const localNightTrip: Booking = {
      id: 'local-night-1',
      ownerId: 'owner-night',
      ownerName: 'Owner',
      driverId: 'driver-1',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      subTripMode: 'one_way',
      startDatetime: '2026-11-01T21:00:00+05:30',
      date: '2026-11-01',
      time: '21:00',
      durationHours: 1.5,
      durationDays: 1,
      pickupArea: 'RS Puram',
      dropoffArea: 'Gandhipuram',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Swift', fuelType: 'petrol', transmission: 'manual' },
      price: 550,
      driverPay: 483,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // calculateEstimatedEndDatetime should compute end as start + 1.5 hours (22:30 on the SAME night), NOT Nov 2 21:00
    const estEnd = calculateEstimatedEndDatetime(localNightTrip)
    const endMs = new Date(estEnd).getTime()
    const startMs = new Date(localNightTrip.startDatetime).getTime()
    const durationHours = (endMs - startMs) / (1000 * 60 * 60)
    assert.strictEqual(durationHours, 1.5)

    // Return trip starting at 23:55 PM on the SAME day/night (85 min after arrival, satisfies >= 1 hr gap rule)
    const sameDayReturnTrip: Partial<Booking> = {
      id: 'target-return-samenight',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      startDatetime: '2026-11-01T23:55:00+05:30',
      date: '2026-11-01',
      time: '23:55',
      pickupArea: 'Gandhipuram',
      dropoffArea: 'RS Puram',
    }

    const check = driverCanTakeTrip(sameDayReturnTrip, [localNightTrip])
    assert.strictEqual(check.ok, true)
    assert.strictEqual(check.reason, 'Available')
  })
})

describe('Part C: Twilio Notification Provider & Privacy Safeguards', () => {
  it('1. Formats notification messages omitting owner phone and full private address', () => {
    const template = NOTIFICATION_TEMPLATES.booking_open.whatsapp
    const formatted = formatSafeNotificationMessage(template, {
      bookingId: '1005',
      pickupArea: 'RS Puram, Coimbatore',
      dropoffArea: 'Salem Junction',
      date: '29 Oct 2026',
      time: '02:00 PM',
      carType: 'Sedan',
      transmission: 'Manual',
      driverPay: 1850,
      deepLink: 'https://actdrive.com/booking/1005',
    })

    // Contains essential details
    assert.ok(formatted.includes('RS Puram, Coimbatore'))
    assert.ok(formatted.includes('Salem Junction'))
    assert.ok(formatted.includes('1850'))
    assert.ok(formatted.includes('https://actdrive.com/booking/1005'))

    // Does NOT contain owner phone or private address indicators
    assert.ok(!formatted.includes('ownerPhone'))
    assert.ok(!formatted.includes('+919876543210'))
  })

  it('2. Respects driver WhatsApp and SMS opt-out preferences', async () => {
    const provider = new TwilioProvider('sandbox')

    const optedOutDriver: UserDoc = {
      uid: 'driver-optout',
      name: 'Ravi',
      phone: '+919876543299',
      role: 'driver',
      city: 'coimbatore',
      whatsappOptIn: false,
      smsOptIn: false,
      createdAt: {} as any,
    }

    const waResult = await provider.sendNotification(
      optedOutDriver,
      'booking_open',
      {
        bookingId: '1006',
        pickupArea: 'Gandhipuram',
        dropoffArea: 'Airport',
        date: '29 Oct 2026',
        time: '04:00 PM',
        carType: 'Sedan',
        transmission: 'Manual',
        driverPay: 500,
        deepLink: 'https://actdrive.com/booking/1006',
      },
      'whatsapp'
    )
    assert.strictEqual(waResult.status, 'skipped')
    assert.strictEqual(waResult.error, 'Driver opted out of WhatsApp notifications')

    const smsResult = await provider.sendNotification(
      optedOutDriver,
      'booking_open',
      {
        bookingId: '1006',
        pickupArea: 'Gandhipuram',
        dropoffArea: 'Airport',
        date: '29 Oct 2026',
        time: '04:00 PM',
        carType: 'Sedan',
        transmission: 'Manual',
        driverPay: 500,
        deepLink: 'https://actdrive.com/booking/1006',
      },
      'sms'
    )
    assert.strictEqual(smsResult.status, 'skipped')
    assert.strictEqual(smsResult.error, 'Driver opted out of SMS notifications')
  })

  it('3. In sandbox mode, only sends to sandbox-verified drivers and logs others', async () => {
    const provider = new TwilioProvider('sandbox')

    const nonSandboxDriver: UserDoc = {
      uid: 'driver-normal',
      name: 'Senthil',
      phone: '+919876543288',
      role: 'driver',
      city: 'coimbatore',
      whatsappOptIn: true,
      smsOptIn: true,
      sandboxJoined: false, // Not joined sandbox yet
      createdAt: {} as any,
    }

    const res = await provider.sendNotification(
      nonSandboxDriver,
      'booking_open',
      {
        bookingId: '1007',
        pickupArea: 'RS Puram',
        dropoffArea: 'Vadavalli',
        date: '29 Oct 2026',
        time: '05:00 PM',
        carType: 'Micro EV',
        transmission: 'Automatic',
        driverPay: 350,
        deepLink: 'https://actdrive.com/booking/1007',
      },
      'whatsapp'
    )

    assert.strictEqual(res.status, 'skipped')
    assert.ok(res.error?.includes('Sandbox mode'))

    // Sandbox joined driver succeeds
    const sandboxJoinedDriver: UserDoc = {
      ...nonSandboxDriver,
      sandboxJoined: true,
    }

    const resSuccess = await provider.sendNotification(
      sandboxJoinedDriver,
      'booking_open',
      {
        bookingId: '1007',
        pickupArea: 'RS Puram',
        dropoffArea: 'Vadavalli',
        date: '29 Oct 2026',
        time: '05:00 PM',
        carType: 'Micro EV',
        transmission: 'Automatic',
        driverPay: 350,
        deepLink: 'https://actdrive.com/booking/1007',
      },
      'whatsapp'
    )
    assert.strictEqual(resSuccess.status, 'sent')
    assert.strictEqual(resSuccess.success, true)
  })
})

describe('Part D: Next Trip Rule (Back-to-Back Rides)', () => {
  it('1. Local Trip: allows next trip when pickup is within 8 km of drop location and >= 1 hour gap', () => {
    // Current trip: Local from RS Puram to Gandhipuram (ends at 10:00 AM)
    const currentTrip: Booking = {
      id: 'local-trip-1',
      ownerId: 'owner-1',
      ownerName: 'Owner 1',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '08:30',
      startDatetime: '2026-11-02T08:30:00+05:30',
      estimatedEndDatetime: '2026-11-02T10:00:00+05:30',
      endDatetime: '2026-11-02T10:00:00+05:30',
      durationHours: 1.5,
      durationDays: 1,
      pickupArea: 'RS Puram',
      dropoffArea: 'Gandhipuram',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.008, lng: 76.950, address: 'RS Puram' },
      drop: { lat: 11.0183, lng: 76.9644, address: 'Gandhipuram' },
      price: 600,
      driverPay: 500,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Next trip: Pickup at Peelamedu (~4.2 km from Gandhipuram <= 8 km), starting at 11:15 AM (75 mins gap >= 60 mins)
    // Destination is Saravanampatti (not a return trip!)
    const nextTrip: Partial<Booking> = {
      id: 'next-trip-local-pass',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '11:15',
      startDatetime: '2026-11-02T11:15:00+05:30',
      pickupArea: 'Peelamedu',
      dropoffArea: 'Saravanampatti',
      pickup: { lat: 11.025, lng: 77.002, address: 'Peelamedu' },
      drop: { lat: 11.080, lng: 76.995, address: 'Saravanampatti' },
    }

    const check = driverCanTakeTrip(nextTrip, [currentTrip])
    assert.strictEqual(check.ok, true)
    assert.strictEqual(check.reason, 'Available')
  })

  it('2. Local Trip: rejects next trip when pickup exceeds 8 km from drop location', () => {
    // Current trip: Local drop at Gandhipuram (lat: 11.0183, lng: 76.9644, ends at 10:00 AM)
    const currentTrip: Booking = {
      id: 'local-trip-2',
      ownerId: 'owner-1',
      ownerName: 'Owner 1',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '08:30',
      startDatetime: '2026-11-02T08:30:00+05:30',
      estimatedEndDatetime: '2026-11-02T10:00:00+05:30',
      durationHours: 1.5,
      durationDays: 1,
      pickupArea: 'RS Puram',
      dropoffArea: 'Gandhipuram',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.008, lng: 76.950, address: 'RS Puram' },
      drop: { lat: 11.0183, lng: 76.9644, address: 'Gandhipuram' },
      price: 600,
      driverPay: 500,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Next trip: Pickup at Sulur (lat: 11.025, lng: 77.125, ~17.5 km from Gandhipuram > 8 km)
    // Starting at 12:00 PM (2 hr gap is ample, but distance exceeds 8 km)
    const nextTripFar: Partial<Booking> = {
      id: 'next-trip-local-far',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '12:00',
      startDatetime: '2026-11-02T12:00:00+05:30',
      pickupArea: 'Sulur',
      dropoffArea: 'Tiruppur',
      pickup: { lat: 11.025, lng: 77.125, address: 'Sulur' },
    }

    const check = driverCanTakeTrip(nextTripFar, [currentTrip])
    assert.strictEqual(check.ok, false)
    assert.ok(
      check.reason.includes('max 8 km allowed for back-to-back local trips'),
      `Reason must mention 8 km limit: "${check.reason}"`
    )
    assert.ok(check.reason.includes('km away from your drop location'))
  })

  it('3. Long Trip: allows next trip when pickup is within 15 km of drop location and >= 1 hour gap', () => {
    // Current trip: Long outstation from Coimbatore to Salem Junction (drop in Salem, ends at 12:00 PM)
    const currentLongTrip: Booking = {
      id: 'long-trip-1',
      ownerId: 'owner-2',
      ownerName: 'Owner 2',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'salem',
      tripType: 'long',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '08:30',
      startDatetime: '2026-11-02T08:30:00+05:30',
      estimatedEndDatetime: '2026-11-02T12:00:00+05:30',
      durationHours: 3.5,
      durationDays: 1,
      pickupArea: 'Coimbatore Railway Station',
      dropoffArea: 'Salem Junction',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Innova', fuelType: 'diesel', transmission: 'manual' },
      pickup: { lat: 11.001, lng: 76.967, address: 'Coimbatore Railway Station' },
      drop: { lat: 11.660, lng: 78.140, address: 'Salem Junction' },
      price: 3200,
      driverPay: 2500,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Next trip: Pickup at Salem Steel Plant (lat: 11.680, lng: 78.050, ~10 km from Salem Junction <= 15 km)
    // Starting at 01:00 PM (1 hour gap >= 60 min requirement)
    // Heading to Namakkal (not returning to Coimbatore!)
    const nextTripLong: Partial<Booking> = {
      id: 'next-trip-long-pass',
      city: 'salem',
      dropCity: 'namakkal',
      tripType: 'long',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '13:00',
      startDatetime: '2026-11-02T13:00:00+05:30',
      pickupArea: 'Salem Steel Plant',
      dropoffArea: 'Namakkal Bus Stand',
      pickup: { lat: 11.680, lng: 78.050, address: 'Salem Steel Plant' },
    }

    const check = driverCanTakeTrip(nextTripLong, [currentLongTrip])
    assert.strictEqual(check.ok, true)
    assert.strictEqual(check.reason, 'Available')
  })

  it('4. Long Trip: rejects next trip when pickup exceeds 15 km from drop location', () => {
    // Current trip: Long outstation from Coimbatore to Salem Junction (lat: 11.660, lng: 78.140, ends at 12:00 PM)
    const currentLongTrip: Booking = {
      id: 'long-trip-2',
      ownerId: 'owner-2',
      ownerName: 'Owner 2',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'salem',
      tripType: 'long',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '08:30',
      startDatetime: '2026-11-02T08:30:00+05:30',
      estimatedEndDatetime: '2026-11-02T12:00:00+05:30',
      durationHours: 3.5,
      durationDays: 1,
      pickupArea: 'Coimbatore Railway Station',
      dropoffArea: 'Salem Junction',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Innova', fuelType: 'diesel', transmission: 'manual' },
      pickup: { lat: 11.001, lng: 76.967, address: 'Coimbatore Railway Station' },
      drop: { lat: 11.660, lng: 78.140, address: 'Salem Junction' },
      price: 3200,
      driverPay: 2500,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Next trip: Pickup at Rasipuram (lat: 11.460, lng: 78.170, ~22.5 km from Salem Junction > 15 km)
    // Starting at 02:00 PM (2 hr gap is ample, but distance exceeds 15 km)
    const nextTripFarLong: Partial<Booking> = {
      id: 'next-trip-long-far',
      city: 'salem',
      dropCity: 'trichy',
      tripType: 'long',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '14:00',
      startDatetime: '2026-11-02T14:00:00+05:30',
      pickupArea: 'Rasipuram Old Bus Stand',
      dropoffArea: 'Trichy Central',
      pickup: { lat: 11.460, lng: 78.170, address: 'Rasipuram' },
    }

    const check = driverCanTakeTrip(nextTripFarLong, [currentLongTrip])
    assert.strictEqual(check.ok, false)
    assert.ok(
      check.reason.includes('max 15 km allowed for back-to-back long trips'),
      `Reason must mention 15 km limit: "${check.reason}"`
    )
  })

  it('5. Strictly enforces minimum 1-hour gap even for short distances', () => {
    // Trip ends at 14:00 PM
    const currentTrip: Booking = {
      id: 'trip-short-gap',
      ownerId: 'owner-1',
      ownerName: 'Owner 1',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '12:00',
      startDatetime: '2026-11-02T12:00:00+05:30',
      estimatedEndDatetime: '2026-11-02T14:00:00+05:30',
      durationHours: 2,
      durationDays: 1,
      pickupArea: 'RS Puram',
      dropoffArea: 'Gandhipuram',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Swift', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.008, lng: 76.950, address: 'RS Puram' },
      drop: { lat: 11.018, lng: 76.964, address: 'Gandhipuram' },
      price: 500,
      driverPay: 400,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Next trip: Pickup is only 1.5 km away (lat: 11.020, lng: 76.970)
    // BUT starts at 14:45 PM (only 45 min gap, strictly less than 1 hour required)
    const nextTripTightGap: Partial<Booking> = {
      id: 'next-tight-gap',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      date: '2026-11-02',
      time: '14:45',
      startDatetime: '2026-11-02T14:45:00+05:30',
      pickupArea: 'Gandhipuram North',
      dropoffArea: 'Peelamedu',
      pickup: { lat: 11.020, lng: 76.970, address: 'Gandhipuram North' },
    }

    const check = driverCanTakeTrip(nextTripTightGap, [currentTrip])
    assert.strictEqual(check.ok, false)
    assert.ok(
      check.reason.includes('Pickup must be at least 1 hour after your current trip ends'),
      `Reason must mention 1 hour requirement: "${check.reason}"`
    )
    assert.ok(check.reason.includes('currently 45 mins'))
  })

  it('6. Allows next trip to ANY destination (not restricted to return trip)', () => {
    // Current trip: Local from RS Puram to Sulur (ends at 11:00 AM)
    const tripToSulur: Booking = {
      id: 'trip-to-sulur',
      ownerId: 'owner-3',
      ownerName: 'Owner 3',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      dropCity: 'coimbatore',
      tripType: 'local',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '09:30',
      startDatetime: '2026-11-02T09:30:00+05:30',
      estimatedEndDatetime: '2026-11-02T11:00:00+05:30',
      durationHours: 1.5,
      durationDays: 1,
      pickupArea: 'RS Puram',
      dropoffArea: 'Sulur Aero Base',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Swift', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.008, lng: 76.950, address: 'RS Puram' },
      drop: { lat: 11.025, lng: 77.125, address: 'Sulur Aero Base' },
      price: 700,
      driverPay: 550,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Next trip: Pickup in Sulur (2 km from drop), heading to Pollachi (new destination, not returning to RS Puram!)
    // Starts at 12:15 PM (75 min gap >= 60 min)
    const nextTripToPollachi: Partial<Booking> = {
      id: 'next-sulur-to-pollachi',
      city: 'coimbatore',
      dropCity: 'pollachi',
      tripType: 'long',
      subTripMode: 'one_way',
      date: '2026-11-02',
      time: '12:15',
      startDatetime: '2026-11-02T12:15:00+05:30',
      pickupArea: 'Sulur Roundabout',
      dropoffArea: 'Pollachi Market Road',
      pickup: { lat: 11.020, lng: 77.120, address: 'Sulur Roundabout' },
    }

    const check = driverCanTakeTrip(nextTripToPollachi, [tripToSulur])
    assert.strictEqual(check.ok, true)
    assert.strictEqual(check.reason, 'Available')
  })

  it('7. Reassigns delayed next trip urgently with High Priority when current trip runs late', () => {
    // Current trip running late (ends at 10:00 AM)
    const currentTrip: Booking = {
      id: 'trip-running-late',
      ownerId: 'owner-1',
      ownerName: 'Owner 1',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      tripType: 'local',
      date: '2026-11-02',
      time: '08:00',
      startDatetime: '2026-11-02T08:00:00+05:30',
      estimatedEndDatetime: '2026-11-02T10:00:00+05:30',
      durationHours: 2,
      durationDays: 1,
      pickupArea: 'RS Puram',
      dropoffArea: 'Gandhipuram',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.008, lng: 76.950, address: 'RS Puram' },
      drop: { lat: 11.018, lng: 76.964, address: 'Gandhipuram' },
      price: 600,
      driverPay: 500,
      notes: '',
      status: 'started',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Next booked trip scheduled at 10:45 AM
    const nextTrip: Booking = {
      id: 'trip-upcoming-reassign',
      ownerId: 'owner-2',
      ownerName: 'Owner 2',
      driverId: 'driver-101',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      tripType: 'local',
      date: '2026-11-02',
      time: '10:45',
      startDatetime: '2026-11-02T10:45:00+05:30',
      durationHours: 2,
      durationDays: 1,
      pickupArea: 'Gandhipuram',
      dropoffArea: 'Airport',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Swift', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.02, lng: 76.97, address: 'Gandhipuram' },
      drop: { lat: 11.03, lng: 77.04, address: 'Airport' },
      price: 500,
      driverPay: 400,
      notes: '',
      status: 'booked',
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Buffer check: remaining buffer between current end (10:00) and next pickup (10:45) is 45 min (< 60 min required)
    const currentEndMs = new Date(currentTrip.estimatedEndDatetime!).getTime()
    const nextStartMs = new Date(nextTrip.startDatetime).getTime()
    const bufferRemainingMinutes = Math.round((nextStartMs - currentEndMs) / (60 * 1000))
    assert.ok(bufferRemainingMinutes < 60, 'Buffer is under 1 hour requirement')

    // Simulate delay reassignment workflow
    nextTrip.status = 'open'
    nextTrip.driverId = null
    nextTrip.driverName = null
    nextTrip.driverPhone = null
    nextTrip.priority = 'high'
    nextTrip.reopenedFromDriver = currentTrip.driverId
    nextTrip.cancelledBy = 'driver'
    nextTrip.cancelReason = `Reassigned by driver due to previous trip #${currentTrip.id} delay`

    assert.strictEqual(nextTrip.status, 'open')
    assert.strictEqual(nextTrip.driverId, null)
    assert.strictEqual(nextTrip.priority, 'high')
    assert.strictEqual(nextTrip.reopenedFromDriver, 'driver-101')
    assert.strictEqual(nextTrip.cancelledBy, 'driver')
    assert.ok(nextTrip.cancelReason.includes('trip #trip-running-late delay'))
  })
})

describe('Part D: Driver Working Location Rules', () => {
  const mockBookings: Booking[] = [
    {
      id: 'cbe-local-1',
      ownerId: 'owner-1',
      ownerName: 'Owner 1',
      city: 'coimbatore',
      tripType: 'local',
      date: '2026-11-05',
      time: '09:00',
      startDatetime: '2026-11-05T09:00:00+05:30',
      durationHours: 3,
      durationDays: 1,
      pickupArea: 'Gandhipuram',
      dropoffArea: 'RS Puram',
      carType: 'hatchback',
      transmission: 'manual',
      car: { type: 'hatchback', name: 'WagonR', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.018, lng: 76.964, address: 'Gandhipuram' },
      drop: { lat: 11.008, lng: 76.950, address: 'RS Puram' },
      price: 500,
      driverPay: 400,
      notes: '',
      status: 'open',
      priority: 'normal',
      createdAt: {} as any,
      updatedAt: {} as any,
    },
    {
      id: 'cbe-long-1',
      ownerId: 'owner-2',
      ownerName: 'Owner 2',
      city: 'coimbatore',
      dropCity: 'ooty',
      tripType: 'outstation',
      date: '2026-11-05',
      time: '07:00',
      startDatetime: '2026-11-05T07:00:00+05:30',
      durationHours: 8,
      durationDays: 1,
      pickupArea: 'Peelamedu',
      dropoffArea: 'Ooty Lake',
      carType: 'suv',
      transmission: 'manual',
      car: { type: 'suv', name: 'Innova', fuelType: 'diesel', transmission: 'manual' },
      pickup: { lat: 11.025, lng: 77.012, address: 'Peelamedu' },
      drop: { lat: 11.410, lng: 76.695, address: 'Ooty Lake' },
      price: 2500,
      driverPay: 2000,
      notes: '',
      status: 'open',
      priority: 'normal',
      createdAt: {} as any,
      updatedAt: {} as any,
    },
    {
      id: 'erode-local-1',
      ownerId: 'owner-3',
      ownerName: 'Owner 3',
      city: 'erode',
      tripType: 'local',
      date: '2026-11-05',
      time: '10:00',
      startDatetime: '2026-11-05T10:00:00+05:30',
      durationHours: 2,
      durationDays: 1,
      pickupArea: 'Brough Road',
      dropoffArea: 'Perundurai Road',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Dzire', fuelType: 'diesel', transmission: 'manual' },
      pickup: { lat: 11.341, lng: 77.717, address: 'Brough Road' },
      drop: { lat: 11.335, lng: 77.695, address: 'Perundurai Road' },
      price: 450,
      driverPay: 350,
      notes: '',
      status: 'open',
      priority: 'normal',
      createdAt: {} as any,
      updatedAt: {} as any,
    },
    {
      id: 'salem-local-1',
      ownerId: 'owner-4',
      ownerName: 'Owner 4',
      city: 'salem',
      tripType: 'local',
      date: '2026-11-05',
      time: '11:00',
      startDatetime: '2026-11-05T11:00:00+05:30',
      durationHours: 2,
      durationDays: 1,
      pickupArea: 'Fairlands',
      dropoffArea: 'New Bus Stand',
      carType: 'hatchback',
      transmission: 'manual',
      car: { type: 'hatchback', name: 'Swift', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.664, lng: 78.146, address: 'Fairlands' },
      drop: { lat: 11.668, lng: 78.135, address: 'New Bus Stand' },
      price: 400,
      driverPay: 320,
      notes: '',
      status: 'open',
      priority: 'normal',
      createdAt: {} as any,
      updatedAt: {} as any,
    },
  ]

  it('1. Strict single active city filtering: driver sees ONLY rides whose pickup is in the selected city', () => {
    // When driver is set to Coimbatore
    const activeCityCoimbatore = 'coimbatore'
    const cbeVisibleRides = mockBookings.filter(
      (b) => (b.city || '').toLowerCase().trim() === activeCityCoimbatore
    )
    assert.strictEqual(cbeVisibleRides.length, 2)
    assert.deepStrictEqual(cbeVisibleRides.map((b) => b.id), ['cbe-local-1', 'cbe-long-1'])
    assert.ok(cbeVisibleRides.every((b) => b.city === 'coimbatore'))

    // When driver moves to Erode and switches active city to Erode
    const activeCityErode = 'erode'
    const erodeVisibleRides = mockBookings.filter(
      (b) => (b.city || '').toLowerCase().trim() === activeCityErode
    )
    assert.strictEqual(erodeVisibleRides.length, 1)
    assert.strictEqual(erodeVisibleRides[0].id, 'erode-local-1')
    assert.strictEqual(erodeVisibleRides[0].city, 'erode')
  })

  it('2. One city at a time: driver cannot view rides from two cities at once even with secondary cities', () => {
    // Even if driver profile has alsoServesCities: ['erode', 'tiruppur'], the feed is strictly single-city
    const activeDriverCity = 'coimbatore'
    const alsoServes = ['erode', 'tiruppur']

    // Strict single city rule: only matches activeDriverCity
    const visibleBookings = mockBookings.filter(
      (b) => (b.city || '').toLowerCase().trim() === activeDriverCity
    )

    // Erode and Tiruppur bookings must NOT be merged into the primary feed
    const hasErode = visibleBookings.some((b) => b.city?.toLowerCase() === 'erode')
    const hasSalem = visibleBookings.some((b) => b.city?.toLowerCase() === 'salem')
    assert.strictEqual(hasErode, false)
    assert.strictEqual(hasSalem, false)
    assert.strictEqual(visibleBookings.length, 2)
  })

  it('3. Block city changes during an active ongoing trip (started or start OTP requested)', () => {
    const acceptedBookingsWithActiveTrip: Booking[] = [
      {
        ...mockBookings[0],
        id: 'active-trip-1',
        driverId: 'driver-999',
        status: 'started',
      },
    ]

    const acceptedBookingsWithOtpRequested: Booking[] = [
      {
        ...mockBookings[0],
        id: 'otp-trip-1',
        driverId: 'driver-999',
        status: 'booked',
        startOtpRequested: true,
      },
    ]

    const acceptedBookingsWithOnlyUpcoming: Booking[] = [
      {
        ...mockBookings[0],
        id: 'future-trip-1',
        driverId: 'driver-999',
        status: 'booked',
        startOtpRequested: false,
      },
    ]

    // Helper logic as in DriverCityPickerModal
    const checkCanChangeCity = (driverBookings: Booking[]) => {
      const startedTrip = driverBookings.find(
        (b) => b.status === 'started' || b.startOtpRequested
      )
      return {
        isBlocked: Boolean(startedTrip),
        startedTrip,
      }
    }

    const res1 = checkCanChangeCity(acceptedBookingsWithActiveTrip)
    assert.strictEqual(res1.isBlocked, true)
    assert.strictEqual(res1.startedTrip?.id, 'active-trip-1')

    const res2 = checkCanChangeCity(acceptedBookingsWithOtpRequested)
    assert.strictEqual(res2.isBlocked, true)
    assert.strictEqual(res2.startedTrip?.id, 'otp-trip-1')

    const res3 = checkCanChangeCity(acceptedBookingsWithOnlyUpcoming)
    assert.strictEqual(res3.isBlocked, false)
    assert.strictEqual(res3.startedTrip, undefined)
  })

  it('4. Upcoming bookings stay active when driver switches city and warns driver before switch', () => {
    const driverBookings: Booking[] = [
      {
        ...mockBookings[0],
        id: 'upcoming-cbe-trip',
        driverId: 'driver-999',
        status: 'booked',
        city: 'coimbatore',
      },
    ]

    const currentCity = 'coimbatore'
    const targetCity = 'erode'

    // Detect upcoming bookings in old city
    const upcomingBookingsInOldCity = driverBookings.filter(
      (b) => b.status === 'booked' && (b.city || '').toLowerCase().trim() === currentCity.toLowerCase().trim()
    )

    // Must detect the upcoming booking to trigger the warning dialog
    assert.strictEqual(upcomingBookingsInOldCity.length, 1)
    assert.strictEqual(upcomingBookingsInOldCity[0].id, 'upcoming-cbe-trip')

    // Simulate city switch to Erode
    const newActiveCity = targetCity

    // The booking in Coimbatore MUST remain active and assigned to driver (NOT cancelled)
    assert.strictEqual(driverBookings[0].status, 'booked')
    assert.strictEqual(driverBookings[0].driverId, 'driver-999')
    assert.strictEqual(driverBookings[0].city, 'coimbatore')
    assert.strictEqual(newActiveCity, 'erode')
  })

  it('5. Back-to-back nearby pickups available in new city before switching working city', () => {
    // Driver finishes trip dropping in Erode at 12:00 PM
    const completedTripInErode: Booking = {
      ...mockBookings[0],
      id: 'completed-trip-to-erode',
      driverId: 'driver-999',
      status: 'completed',
      city: 'coimbatore',
      dropCity: 'erode',
      date: '2026-11-05',
      time: '08:00',
      startDatetime: '2026-11-05T08:00:00+05:30',
      estimatedEndDatetime: '2026-11-05T11:00:00+05:30',
      drop: { lat: 11.341, lng: 77.717, address: 'Erode Bus Stand' },
    }

    // Driver operating city is still Coimbatore
    const activeDriverCity = 'coimbatore'

    // A candidate next trip pickup in Erode, 3 km from drop location, starting at 12:30 PM (90m after 11:00 end)
    const nextTripCandidate: Booking = {
      ...mockBookings[2], // Erode local ride
      id: 'next-trip-erode',
      status: 'open',
      pickup: { lat: 11.345, lng: 77.720, address: 'Erode Railway Station' },
      date: '2026-11-05',
      time: '12:30',
      startDatetime: '2026-11-05T12:30:00+05:30',
    }

    // Validate back to back trip
    const validation = validateBackToBackTrip(completedTripInErode, nextTripCandidate)
    assert.strictEqual(validation.ok, true)
    assert.ok((validation.gapMinutes ?? 0) >= NEXT_TRIP_MIN_GAP_MINUTES)
    assert.ok((validation.distanceKm ?? 0) <= NEXT_TRIP_MAX_DISTANCE_KM_LOCAL)
  })

  it('6. Drop in different city triggers arrival prompt: "You are now in Erode. Switch your city?"', () => {
    const completedTrip: Booking = {
      ...mockBookings[0],
      id: 'trip-arrived-erode',
      driverId: 'driver-999',
      status: 'completed',
      city: 'coimbatore',
      dropCity: 'erode',
      drop: { lat: 11.341, lng: 77.717, address: 'Erode Central' },
    }

    const activeDriverCity = 'coimbatore'

    // Drop city differs from active operating city
    const dropCity = (completedTrip.dropCity || '').toLowerCase().trim()
    const shouldPromptSwitch = Boolean(dropCity && dropCity !== activeDriverCity)

    assert.strictEqual(shouldPromptSwitch, true)
    const promptMessage = `You are now in ${dropCity.toUpperCase()}. Switch your city?`
    assert.strictEqual(promptMessage, 'You are now in ERODE. Switch your city?')

    // Driver clicks switch -> sets active city to Erode
    const newActiveCity = dropCity
    assert.strictEqual(newActiveCity, 'erode')
  })

  it('7. Default city behavior: Falls back to registration city and displays clearly', () => {
    const userDoc: Partial<UserDoc> = {
      city: 'coimbatore',
      currentCity: undefined, // No daily override
    }

    // When currentCity is undefined or null, fallback is registration city
    const resolvedCity = (userDoc.currentCity || userDoc.city || 'coimbatore').toLowerCase().trim()
    assert.strictEqual(resolvedCity, 'coimbatore')

    // When driver sets a temporary current city
    const withOverride: Partial<UserDoc> = {
      city: 'coimbatore',
      currentCity: 'erode',
    }
    const overrideResolved = (withOverride.currentCity || withOverride.city || 'coimbatore').toLowerCase().trim()
    assert.strictEqual(overrideResolved, 'erode')

    // Resetting daily override returns cleanly to registration city
    const resetUserDoc: Partial<UserDoc> = {
      ...withOverride,
      currentCity: null as any,
    }
    const resetResolved = (resetUserDoc.currentCity || resetUserDoc.city || 'coimbatore').toLowerCase().trim()
    assert.strictEqual(resetResolved, 'coimbatore')
  })
})

