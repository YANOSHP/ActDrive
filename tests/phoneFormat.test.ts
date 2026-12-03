import { describe, it } from 'node:test'
import assert from 'node:assert'
import { formatPhoneDisplay, toTelHref } from '../src/lib/phone.ts'

describe('Centralized Phone Number Formatting', () => {
  it('formats 91XXXXXXXXXX without + as +91 XXXXXXXXXX', () => {
    assert.strictEqual(formatPhoneDisplay('917339088106'), '+91 7339088106')
  })

  it('formats +91XXXXXXXXXX without duplicating +91', () => {
    assert.strictEqual(formatPhoneDisplay('+917339088106'), '+91 7339088106')
    assert.strictEqual(formatPhoneDisplay('+91 7339088106'), '+91 7339088106')
  })

  it('formats 10-digit Indian mobile numbers as +91 XXXXXXXXXX', () => {
    assert.strictEqual(formatPhoneDisplay('7339088106'), '+91 7339088106')
    assert.strictEqual(formatPhoneDisplay('07339088106'), '+91 7339088106')
  })

  it('handles empty or null safely', () => {
    assert.strictEqual(formatPhoneDisplay(''), '')
    assert.strictEqual(formatPhoneDisplay(null), '')
    assert.strictEqual(formatPhoneDisplay(undefined), '')
  })

  it('builds clean tel: hrefs without spaces', () => {
    assert.strictEqual(toTelHref('917339088106'), 'tel:+917339088106')
    assert.strictEqual(toTelHref('+91 7339088106'), 'tel:+917339088106')
    assert.strictEqual(toTelHref('7339088106'), 'tel:+917339088106')
  })
})
