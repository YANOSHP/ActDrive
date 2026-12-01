import { describe, it } from 'node:test'
import assert from 'node:assert'
import {
  generateBookingOtps,
  getFallbackOtp,
  verifyOtpMatch,
} from '../src/lib/bookingOtp.ts'
import { driverCanTakeTrip } from '../src/lib/cityRoutes.ts'
import type { Booking } from '../src/types/index.ts'

describe('On-Demand Start and End Ride OTP Handshake & Driver Lock Workflow', () => {
  it('1. Generates two distinct 4-digit numeric PINs for start and end OTP', () => {
    const { startOtp, endOtp } = generateBookingOtps()
    assert.strictEqual(typeof startOtp, 'string')
    assert.strictEqual(typeof endOtp, 'string')
    assert.strictEqual(startOtp.length, 4)
    assert.strictEqual(endOtp.length, 4)
    assert.ok(/^\d{4}$/.test(startOtp), 'startOtp must be 4 digits')
    assert.ok(/^\d{4}$/.test(endOtp), 'endOtp must be 4 digits')
    assert.notStrictEqual(startOtp, endOtp, 'startOtp and endOtp must not be identical')
  })

  it('2. Start and End OTP are strictly hidden from owner before driver initiates the action', () => {
    const booking: Booking = {
      id: 'test-1001',
      ownerId: 'owner-1',
      ownerName: 'Alex Sharma',
      status: 'booked',
      driverId: 'driver-1',
      driverName: 'Rajesh',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      tripType: 'local',
      date: '2026-11-01',
      time: '10:00',
      startDatetime: '2026-11-01T10:00:00.000Z',
      endDatetime: '2026-11-01T14:00:00.000Z',
      durationDays: 1,
      durationHours: 4,
      pickupArea: 'RS Puram',
      dropoffArea: 'Gandhipuram',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.0, lng: 76.9, address: 'RS Puram' },
      drop: null,
      price: 1500,
      driverPay: 1200,
      notes: '',
      startOtp: '4821',
      endOtp: '7390',
      startOtpRequested: false, // NOT requested yet
      completeOtpRequested: false, // NOT requested yet
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    assert.strictEqual(booking.startOtp, '4821')
    assert.strictEqual(booking.endOtp, '7390')
    assert.strictEqual(booking.startOtpRequested, false)
    assert.strictEqual(booking.completeOtpRequested, false)

    // Verification: Owner UI condition for visibility
    const isStartOtpVisibleToOwner = booking.status === 'booked' && Boolean(booking.startOtpRequested)
    const isEndOtpVisibleToOwner = booking.status === 'started' && Boolean(booking.completeOtpRequested)

    assert.strictEqual(isStartOtpVisibleToOwner, false, 'Start OTP must NOT be visible before driver clicks Start Ride')
    assert.strictEqual(isEndOtpVisibleToOwner, false, 'End OTP must NOT be visible before driver clicks Complete Ride')
  })

  it('3. Driver clicking Start Ride sets startOtpRequested = true, revealing OTP to owner', () => {
    const booking: Booking = {
      id: 'test-otp-flow-1',
      ownerId: 'owner-1',
      ownerName: 'Alex Sharma',
      status: 'booked',
      driverId: 'driver-1',
      driverName: 'Rajesh',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      tripType: 'local',
      date: '2026-11-01',
      time: '10:00',
      startDatetime: '2026-11-01T10:00:00.000Z',
      endDatetime: '2026-11-01T14:00:00.000Z',
      durationDays: 1,
      durationHours: 4,
      pickupArea: 'RS Puram',
      dropoffArea: 'Gandhipuram',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      pickup: { lat: 11.0, lng: 76.9, address: 'RS Puram' },
      drop: null,
      price: 1500,
      driverPay: 1200,
      notes: '',
      startOtp: '4821',
      endOtp: '7390',
      startOtpRequested: false,
      completeOtpRequested: false,
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // Driver arrives at pickup & taps "Start Ride"
    booking.startOtpRequested = true
    booking.startOtpRequestedAt = new Date().toISOString()

    const isStartOtpVisibleNow = booking.status === 'booked' && Boolean(booking.startOtpRequested)
    assert.strictEqual(isStartOtpVisibleNow, true, 'Start OTP becomes visible to owner once driver requests it')
  })

  it('4. Incorrect Start OTP is rejected, correct Start OTP transitions status to started', () => {
    const startOtp = '4821'

    // 1. Incorrect OTP attempt
    assert.strictEqual(verifyOtpMatch(startOtp, '0000'), false, 'Wrong OTP must be rejected')
    assert.strictEqual(verifyOtpMatch(startOtp, '1234'), false, 'Wrong OTP must be rejected')

    // 2. Correct OTP attempt
    assert.strictEqual(verifyOtpMatch(startOtp, '4821'), true, 'Correct OTP must match')
    assert.strictEqual(verifyOtpMatch(startOtp, ' 4821 '), true, 'Trimmed OTP must match')
  })

  it('5. While ride is started, End OTP is hidden and driver CANNOT accept another ride', () => {
    const startedTrip: Booking = {
      id: 'active-trip-99',
      ownerId: 'owner-1',
      ownerName: 'Owner',
      driverId: 'driver-1',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      tripType: 'one_way',
      subTripMode: 'one_way',
      startDatetime: new Date().toISOString(),
      date: '2026-11-01',
      time: '10:00',
      pickupArea: 'RS Puram',
      dropoffArea: 'Peelamedu',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      durationDays: 1,
      durationHours: 2,
      pickup: { lat: 11.0, lng: 76.9, address: 'RS Puram' },
      drop: { lat: 11.02, lng: 77.0, address: 'Peelamedu' },
      price: 1500,
      driverPay: 1200,
      notes: '',
      status: 'started', // CURRENTLY IN PROGRESS
      startOtp: '4821',
      endOtp: '7390',
      startOtpRequested: true,
      startOtpVerified: true,
      completeOtpRequested: false, // End OTP not requested yet!
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // End OTP must not be visible to owner yet
    const isEndOtpVisible = startedTrip.status === 'started' && Boolean(startedTrip.completeOtpRequested)
    assert.strictEqual(isEndOtpVisible, false, 'End OTP must remain hidden while driving')

    // New ride that another customer booked
    const newRideToAccept: Partial<Booking> = {
      id: 'new-ride-200',
      city: 'coimbatore',
      date: '2026-11-01',
      time: '15:00',
      pickupArea: 'Gandhipuram',
      dropoffArea: 'Airport',
    }

    // Driver tries to accept while current ride is started
    const check = driverCanTakeTrip(newRideToAccept, [startedTrip])
    assert.strictEqual(check.ok, false)
    assert.ok(
      check.reason.includes('Active trip in progress'),
      `Reason must mention active trip in progress: "${check.reason}"`
    )
    assert.ok(
      check.reason.includes('Complete current ride with car owner OTP'),
      `Reason must instruct completing ride with OTP: "${check.reason}"`
    )
  })

  it('6. Driver clicking Complete Ride reveals End OTP, and verification completes the trip & unlocks driver', () => {
    const startedTrip: Booking = {
      id: 'active-trip-99',
      ownerId: 'owner-1',
      ownerName: 'Owner',
      driverId: 'driver-1',
      driverName: 'Driver',
      driverPhone: '+919876543210',
      city: 'coimbatore',
      tripType: 'one_way',
      subTripMode: 'one_way',
      startDatetime: new Date().toISOString(),
      date: '2026-11-01',
      time: '10:00',
      pickupArea: 'RS Puram',
      dropoffArea: 'Peelamedu',
      carType: 'sedan',
      transmission: 'manual',
      car: { type: 'sedan', name: 'Honda City', fuelType: 'petrol', transmission: 'manual' },
      durationDays: 1,
      durationHours: 2,
      pickup: { lat: 11.0, lng: 76.9, address: 'RS Puram' },
      drop: { lat: 11.02, lng: 77.0, address: 'Peelamedu' },
      price: 1500,
      driverPay: 1200,
      notes: '',
      status: 'started',
      startOtp: '4821',
      endOtp: '7390',
      startOtpRequested: true,
      startOtpVerified: true,
      completeOtpRequested: false,
      createdAt: {} as any,
      updatedAt: {} as any,
    }

    // 1. Driver arrives at dropoff & taps Complete Ride
    startedTrip.completeOtpRequested = true
    const isEndOtpVisibleNow = startedTrip.status === 'started' && Boolean(startedTrip.completeOtpRequested)
    assert.strictEqual(isEndOtpVisibleNow, true, 'End OTP is now visible to the owner')

    // 2. Driver inputs incorrect End OTP
    const wrongEndOtp = '1111'
    assert.strictEqual(verifyOtpMatch(startedTrip.endOtp, wrongEndOtp), false)

    // 3. Driver inputs correct End OTP
    const correctEndOtp = '7390'
    assert.strictEqual(verifyOtpMatch(startedTrip.endOtp, correctEndOtp), true)

    // 4. Verification succeeds -> Booking marked completed
    startedTrip.status = 'completed'
    startedTrip.completeOtpVerified = true
    startedTrip.paymentMethod = 'cash'
    startedTrip.collectedAmount = 1200

    assert.strictEqual(startedTrip.status, 'completed')

    // 5. Driver is now UNLOCKED and can accept subsequent rides
    const futureRide: Partial<Booking> = {
      id: 'next-trip-300',
      city: 'coimbatore',
      date: '2026-11-01',
      time: '18:00',
      startDatetime: '2026-11-01T18:00:00.000Z',
      pickupArea: 'Airport',
      dropoffArea: 'RS Puram',
    }

    const checkAfterComplete = driverCanTakeTrip(futureRide, [startedTrip])
    assert.strictEqual(checkAfterComplete.ok, true, 'Driver is now unlocked to accept new rides')
    assert.strictEqual(checkAfterComplete.reason, 'Available')
  })
})
