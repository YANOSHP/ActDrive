import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  detectPlatform,
  classifyPositionError,
  canAcceptRides,
  locationHelp,
} from '../src/lib/locationAccess.ts'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1'
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15'
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36'

describe('platform detection', () => {
  test('android, iphone, iPadOS (reports Mac) and desktop', () => {
    assert.equal(detectPlatform(ANDROID), 'android')
    assert.equal(detectPlatform(IPHONE), 'ios')
    assert.equal(detectPlatform(IPAD, 5), 'ios')
    assert.equal(detectPlatform(IPAD, 0), 'desktop')
    assert.equal(detectPlatform(DESKTOP), 'desktop')
  })
})

describe('position error classification', () => {
  test('code 1 with site permission granted means device location is off, not a denial', () => {
    assert.equal(classifyPositionError(1, 'granted'), 'off')
  })
  test('code 1 otherwise is a denial', () => {
    assert.equal(classifyPositionError(1, 'denied'), 'denied')
    assert.equal(classifyPositionError(1, 'prompt'), 'denied')
    assert.equal(classifyPositionError(1, 'unknown'), 'denied')
  })
  test('code 2 (unavailable) means GPS off; code 3 (timeout) keeps searching', () => {
    assert.equal(classifyPositionError(2, 'granted'), 'off')
    assert.equal(classifyPositionError(3, 'granted'), 'checking')
  })
})

describe('ride acceptance', () => {
  test('only a fresh position allows accepting rides', () => {
    assert.equal(canAcceptRides('ready'), true)
    for (const s of ['checking', 'needs_permission', 'denied', 'off', 'stale', 'unsupported'] as const) {
      assert.equal(canAcceptRides(s), false, s)
    }
  })
})

describe('help text', () => {
  test('never points to a fake settings URL and always has steps', () => {
    for (const status of ['needs_permission', 'denied', 'off', 'stale', 'unsupported', 'checking'] as const) {
      for (const platform of ['android', 'ios', 'desktop'] as const) {
        for (const standalone of [true, false]) {
          const h = locationHelp(status, platform, standalone)
          assert.ok(h.title && h.action && h.steps.length > 0, `${status}/${platform}`)
          assert.ok(!JSON.stringify(h).includes('app-settings:'))
        }
      }
    }
  })
  test('installed Android app (Chrome WebAPK) points to Chrome site settings, not the app App info', () => {
    const steps = locationHelp('denied', 'android', true).steps.join(' ')
    assert.match(steps, /Site settings → Location/)
    assert.match(steps, /Apps → Chrome → Permissions/)
    assert.doesNotMatch(steps, /ActDrive icon/)
  })
  test('Android with GPS off offers the in-app turn-on action', () => {
    assert.equal(locationHelp('off', 'android', true).action, 'Turn on location')
  })
  test('iPhone explains Location Services and Safari Websites', () => {
    const steps = locationHelp('off', 'ios', true).steps.join(' ')
    assert.match(steps, /Location Services/)
    assert.match(steps, /Safari Websites/)
  })
})

describe('store app help text', () => {
  test('blocked location in the app opens the app settings, never Chrome site settings', () => {
    for (const platform of ['android', 'ios'] as const) {
      const h = locationHelp('denied', platform, true, true)
      assert.equal(h.action, 'Open settings')
      assert.doesNotMatch(h.steps.join(' '), /Chrome|Safari|Site settings/)
    }
  })
  test('GPS off on Android offers the in-app turn-on dialog', () => {
    assert.equal(locationHelp('off', 'android', true, true).action, 'Turn on location')
  })
})
