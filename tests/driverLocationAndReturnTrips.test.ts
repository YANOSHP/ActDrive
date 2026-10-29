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
