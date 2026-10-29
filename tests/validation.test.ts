import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  driverCancellationSchema,
  urgentBookingSchema,
  bookingFormSchema,
} from '../src/lib/bookingValidation.ts'

describe('Form and Reason Validation Schemas', () => {
  test('urgentBookingSchema defaults is_urgent to false', () => {
    const parsedDefault = urgentBookingSchema.parse({})
    assert.equal(parsedDefault.is_urgent, false)

    const parsedTrue = urgentBookingSchema.parse({ is_urgent: true })
    assert.equal(parsedTrue.is_urgent, true)
  })

  test('driverCancellationSchema requires 3 to 500 characters', () => {
    // Too short (< 3 characters)
    assert.throws(() => {
      driverCancellationSchema.parse({ reason: 'no' })
    })

    // Empty or only whitespace
    assert.throws(() => {
      driverCancellationSchema.parse({ reason: '   ' })
    })

    // Valid reasons
    const valid = driverCancellationSchema.parse({ reason: 'Car had sudden flat tire' })
    assert.equal(valid.reason, 'Car had sudden flat tire')

    const validTrim = driverCancellationSchema.parse({ reason: '  Medical emergency  ' })
    assert.equal(validTrim.reason, 'Medical emergency')

    // Too long (> 500 characters)
    const tooLong = 'a'.repeat(501)
    assert.throws(() => {
      driverCancellationSchema.parse({ reason: tooLong })
    })

    // Exactly 500 characters
    const exact500 = 'a'.repeat(500)
    const valid500 = driverCancellationSchema.parse({ reason: exact500 })
    assert.equal(valid500.reason.length, 500)
  })

  test('bookingFormSchema validates required fields and urgent flag', () => {
    const validForm = bookingFormSchema.parse({
      is_urgent: true,
      pickupArea: 'RS Puram',
      dropoffArea: 'Airport',
      city: 'Coimbatore',
      date: '2026-10-29',
      time: '10:00',
    })
    assert.equal(validForm.is_urgent, true)
    assert.equal(validForm.city, 'Coimbatore')

    // Missing required field
    assert.throws(() => {
      bookingFormSchema.parse({
        is_urgent: false,
        pickupArea: '',
        dropoffArea: 'Airport',
      })
    })
  })
})

