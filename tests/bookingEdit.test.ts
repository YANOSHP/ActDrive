import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Booking, BookingPrivate, NotificationType } from '../src/types/index.ts'

// Simulated change-detection and calculation logic mirroring updateBookingDetailsByOwner
function applyOwnerBookingUpdates(
  booking: Booking,
  privateDetails: BookingPrivate | null,
  updates: {
    pickupArea?: string
    pickupAddress?: string
    dropoffArea?: string
    dropoffAddress?: string
    date?: string
    time?: string
    days?: number
    carModel?: string
    carType?: Booking['carType']
    transmission?: Booking['transmission']
    fuelType?: string
    boardType?: Booking['boardType']
    notes?: string
  }
) {
  const isStarted = booking.status === 'started'
  const changes: string[] = []
  const updatedBooking: Booking = { ...booking }
  const updatedPrivate: BookingPrivate = privateDetails
    ? { ...privateDetails }
    : { bookingId: booking.id, pickupAddress: booking.pickupArea, dropoffAddress: booking.dropoffArea }

  // 1. Pickup changes (locked if ride has started)
  if (updates.pickupArea && updates.pickupArea !== booking.pickupArea) {
    if (isStarted) {
      throw new Error('Pickup location cannot be changed after the ride has started.')
    }
    changes.push(`Pickup Area: ${booking.pickupArea} → ${updates.pickupArea}`)
    updatedBooking.pickupArea = updates.pickupArea
  }
  if (updates.pickupAddress && updates.pickupAddress !== updatedPrivate.pickupAddress) {
    if (isStarted) {
      throw new Error('Pickup address cannot be changed after the ride has started.')
    }
    changes.push(`Pickup Address updated`)
    updatedPrivate.pickupAddress = updates.pickupAddress
  }

  // 2. Dropoff changes (allowed even after started)
  if (updates.dropoffArea && updates.dropoffArea !== booking.dropoffArea) {
    changes.push(`Destination: ${booking.dropoffArea} → ${updates.dropoffArea}`)
    updatedBooking.dropoffArea = updates.dropoffArea
  }
  if (updates.dropoffAddress && updates.dropoffAddress !== updatedPrivate.dropoffAddress) {
    changes.push(`Destination Address updated`)
    updatedPrivate.dropoffAddress = updates.dropoffAddress
  }

  // 3. Schedule changes (date/time locked if started)
  if (updates.date && updates.date !== booking.date) {
    if (isStarted) {
      throw new Error('Pickup date cannot be changed after the ride has started.')
    }
    changes.push(`Pickup Date: ${booking.date} → ${updates.date}`)
    updatedBooking.date = updates.date
  }
  if (updates.time && updates.time !== booking.time) {
    if (isStarted) {
      throw new Error('Pickup time cannot be changed after the ride has started.')
    }
    changes.push(`Pickup Time: ${booking.time} → ${updates.time}`)
    updatedBooking.time = updates.time
  }

  // 4. Trip Duration / Days Extension (allowed before or during ride!)
  const oldDays = booking.days || 1
  let isTripExtended = false
  if (updates.days && updates.days !== oldDays) {
    const newDays = updates.days
    changes.push(`Trip Duration: ${oldDays} Days → ${newDays} Days`)
    updatedBooking.days = newDays

    if (newDays > oldDays) {
      isTripExtended = true
      const extraDays = newDays - oldDays
      const dailyDriverPay = booking.subTripMode === 'one_way' ? 1000 : 1200
      const dailyFare = booking.ratePerDay || 1500
      const extraDriverPay = extraDays * dailyDriverPay
      const extraFare = extraDays * dailyFare

      updatedBooking.driverPay = (booking.driverPay || 0) + extraDriverPay
      updatedBooking.price = (booking.price || 0) + extraFare
      updatedBooking.isExtended = true

      const extensionId = `ext-${Date.now()}`
      const newExt = {
        id: extensionId,
        oldEnd: booking.endDatetime || `${booking.date}T${booking.time}`,
        newEnd: new Date(Date.now() + newDays * 24 * 60 * 60 * 1000).toISOString(),
        extraFare,
        extraDriverPay,
        createdAt: new Date().toISOString(),
        acknowledgedByDriver: false,
      }
      updatedBooking.extensions = [...(booking.extensions || []), newExt]
    }
  }

  // 5. Vehicle changes
  if (updates.carModel && updates.carModel !== booking.car?.name) {
    changes.push(`Car Model: ${booking.car?.name || 'Unspecified'} → ${updates.carModel}`)
    updatedBooking.car = {
      ...(booking.car || {
        type: booking.carType,
        fuelType: 'petrol',
        transmission: booking.transmission,
      }),
      name: updates.carModel,
    }
  }
  if (updates.carType && updates.carType !== booking.carType) {
    changes.push(`Car Type: ${booking.carType} → ${updates.carType}`)
    updatedBooking.carType = updates.carType
  }
  if (updates.transmission && updates.transmission !== booking.transmission) {
    changes.push(`Transmission: ${booking.transmission} → ${updates.transmission}`)
    updatedBooking.transmission = updates.transmission
  }
  if (updates.fuelType && updates.fuelType !== booking.car?.fuelType) {
    changes.push(`Fuel: ${booking.car?.fuelType || 'petrol'} → ${updates.fuelType}`)
    if (updatedBooking.car) {
      updatedBooking.car.fuelType = updates.fuelType as any
    }
  }
  if (updates.boardType && updates.boardType !== booking.boardType) {
    changes.push(`Board: ${booking.boardType} → ${updates.boardType}`)
    updatedBooking.boardType = updates.boardType
  }

  // 6. Notes changes
  if (updates.notes !== undefined && updates.notes !== booking.notes) {
    changes.push(`Driver Instructions updated`)
    updatedBooking.notes = updates.notes
  }

  // 7. Notification creation for assigned driver
  let driverNotification: {
    userId: string
    title: string
    body: string
    type: NotificationType
    bookingId: string
  } | null = null

  if (booking.driverId && changes.length > 0) {
    driverNotification = {
      userId: booking.driverId,
      title: isTripExtended
        ? `Trip Extended to ${updatedBooking.days} Days ⏳`
        : `Booking #${booking.id} Updated by Owner 📝`,
      body: changes.join(', '),
      type: isTripExtended ? 'booking_extended' : 'booking_updated',
      bookingId: booking.id,
    }
  }

  return {
    updatedBooking,
    updatedPrivate,
    changes,
    isTripExtended,
    driverNotification,
  }
}

describe('Owner Booking Modification & Real-time Driver Notifications', () => {
  const baseBooking: Booking = {
    id: '1010',
    ownerId: 'demo-owner-uid',
    driverId: 'demo-driver-uid',
    driverName: 'Suresh Kumar',
    status: 'booked',
    tripType: 'round_trip',
    subTripMode: 'round_trip',
    pickupArea: 'Vadavalli',
    dropoffArea: 'Returns to pickup',
    date: '2026-11-01',
    time: '08:00',
    days: 2,
    ratePerDay: 1500,
    price: 3000,
    driverPay: 2400,
    carType: 'sedan',
    transmission: 'manual',
    boardType: 'own',
    car: {
      type: 'sedan',
      name: 'Honda City',
      fuelType: 'petrol',
      transmission: 'manual',
    },
    createdAt: new Date().toISOString(),
  }

  const basePrivate: BookingPrivate = {
    bookingId: '1010',
    pickupAddress: '42 Marudhamalai Road, Vadavalli, Coimbatore',
    dropoffAddress: 'Hotel Lakeview, Ooty',
  }

  it('1. Owner modifies pickup & dropoff location: updates addresses and notifies driver', () => {
    const result = applyOwnerBookingUpdates(baseBooking, basePrivate, {
      pickupArea: 'RS Puram',
      pickupAddress: '15 DB Road, RS Puram, Coimbatore',
      dropoffArea: 'Kodaikanal',
      dropoffAddress: 'Hilltop Resort, Kodaikanal',
    })

    assert.equal(result.updatedBooking.pickupArea, 'RS Puram')
    assert.equal(result.updatedPrivate.pickupAddress, '15 DB Road, RS Puram, Coimbatore')
    assert.equal(result.updatedBooking.dropoffArea, 'Kodaikanal')
    assert.equal(result.updatedPrivate.dropoffAddress, 'Hilltop Resort, Kodaikanal')
    assert.ok(result.changes.some((c) => c.includes('RS Puram')))
    assert.ok(result.changes.some((c) => c.includes('Kodaikanal')))

    // Driver notification check
    assert.ok(result.driverNotification)
    assert.equal(result.driverNotification.userId, 'demo-driver-uid')
    assert.equal(result.driverNotification.type, 'booking_updated')
    assert.ok(result.driverNotification.title.includes('Booking #1010 Updated by Owner'))
  })

  it('2. Owner modifies vehicle specifications (model, car type, transmission, fuel, board)', () => {
    const result = applyOwnerBookingUpdates(baseBooking, basePrivate, {
      carModel: 'Hyundai Creta',
      carType: 'suv',
      transmission: 'automatic',
      fuelType: 'diesel',
      boardType: 't_board',
    })

    assert.equal(result.updatedBooking.car?.name, 'Hyundai Creta')
    assert.equal(result.updatedBooking.carType, 'suv')
    assert.equal(result.updatedBooking.transmission, 'automatic')
    assert.equal(result.updatedBooking.car?.fuelType, 'diesel')
    assert.equal(result.updatedBooking.boardType, 't_board')

    assert.equal(result.changes.length, 5)
    assert.ok(result.driverNotification)
    assert.ok(result.driverNotification.body.includes('Hyundai Creta'))
    assert.ok(result.driverNotification.body.includes('automatic'))
  })

  it('3. Owner modifies duration from 2 days to 3 days (staying an extra day)', () => {
    const result = applyOwnerBookingUpdates(baseBooking, basePrivate, {
      days: 3,
    })

    assert.equal(result.updatedBooking.days, 3)
    assert.equal(result.isTripExtended, true)
    // +1 day: Driver pay increases by +₹1,200 (2400 + 1200 = 3600)
    assert.equal(result.updatedBooking.driverPay, 3600)
    // +1 day: Fare increases by +₹1,500 (3000 + 1500 = 4500)
    assert.equal(result.updatedBooking.price, 4500)
    assert.equal(result.updatedBooking.isExtended, true)
    assert.equal(result.updatedBooking.extensions?.length, 1)
    assert.equal(result.updatedBooking.extensions?.[0].extraDriverPay, 1200)
    assert.equal(result.updatedBooking.extensions?.[0].extraFare, 1500)

    // Notification check: specialized extended notification
    assert.ok(result.driverNotification)
    assert.equal(result.driverNotification.type, 'booking_extended')
    assert.equal(result.driverNotification.title, 'Trip Extended to 3 Days ⏳')
  })

  it('4. Owner modifies duration and destination after the ride has started (status: started)', () => {
    const startedBooking: Booking = {
      ...baseBooking,
      status: 'started',
    }

    // Changing days and destination is allowed when started
    const result = applyOwnerBookingUpdates(startedBooking, basePrivate, {
      days: 3,
      dropoffArea: 'Coonoor',
      dropoffAddress: 'Tea Estate Bungalow, Coonoor',
    })

    assert.equal(result.updatedBooking.days, 3)
    assert.equal(result.updatedBooking.dropoffArea, 'Coonoor')
    assert.equal(result.updatedBooking.driverPay, 3600)
    assert.ok(result.driverNotification)
    assert.equal(result.driverNotification.type, 'booking_extended')
  })

  it('5. Owner attempts to change pickup address after ride has started: fails with clear restriction', () => {
    const startedBooking: Booking = {
      ...baseBooking,
      status: 'started',
    }

    assert.throws(
      () => {
        applyOwnerBookingUpdates(startedBooking, basePrivate, {
          pickupArea: 'Gandhipuram',
        })
      },
      {
        message: 'Pickup location cannot be changed after the ride has started.',
      }
    )
  })

  it('6. When no fields are changed, changes list is empty and no notification is sent', () => {
    const result = applyOwnerBookingUpdates(baseBooking, basePrivate, {
      pickupArea: baseBooking.pickupArea,
      days: baseBooking.days,
      carType: baseBooking.carType,
    })

    assert.equal(result.changes.length, 0)
    assert.equal(result.driverNotification, null)
  })
})
