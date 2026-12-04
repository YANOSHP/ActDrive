import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  isPinCode,
  hasCoordinates,
  photonFeatureToSuggestion,
  nominatimItemToSuggestion,
  formatReverseAddress,
  searchPlaces,
} from '../src/lib/geocoding.ts'
import { resolveNearestCity, DEFAULT_CITIES, SERVICE_AREA_RADIUS_KM } from '../src/lib/cityRoutes.ts'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function photonFeature(props: Record<string, unknown>, lng = 76.99, lat = 11.03) {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: props }
}

describe('geocoding helpers', () => {
  test('isPinCode accepts 6-digit Indian PIN codes only', () => {
    assert.equal(isPinCode('641004'), true)
    assert.equal(isPinCode(' 641 004 '), true)
    assert.equal(isPinCode('64100'), false)
    assert.equal(isPinCode('Peelamedu 641004'), false)
  })

  test('hasCoordinates rejects the 0,0 placeholder and NaN', () => {
    assert.equal(hasCoordinates({ lat: 0, lng: 0 }), false)
    assert.equal(hasCoordinates({ lat: NaN, lng: 77 }), false)
    assert.equal(hasCoordinates(null), false)
    assert.equal(hasCoordinates({ lat: 11.02, lng: 76.96 }), true)
  })

  test('photon feature becomes a readable suggestion', () => {
    const s = photonFeatureToSuggestion(
      photonFeature({
        osm_type: 'N',
        osm_id: 42,
        name: 'Brookefields Mall',
        street: 'Krishnasamy Road',
        city: 'Coimbatore',
        state: 'Tamil Nadu',
        postcode: '641001',
        countrycode: 'IN',
      })
    )
    assert.ok(s)
    assert.equal(s.mainText, 'Brookefields Mall')
    assert.equal(s.secondaryText, 'Krishnasamy Road, Coimbatore, Tamil Nadu, 641001')
    assert.equal(s.fullAddress, 'Brookefields Mall, Krishnasamy Road, Coimbatore, Tamil Nadu, 641001')
    assert.equal(s.lat, 11.03)
    assert.equal(s.lng, 76.99)
  })

  test('photon results outside India are dropped', () => {
    assert.equal(photonFeatureToSuggestion(photonFeature({ name: 'Colombo', countrycode: 'LK' })), null)
  })

  test('photon village without a separate name uses its locality fields', () => {
    const s = photonFeatureToSuggestion(
      photonFeature({ name: 'Kinathukadavu', county: 'Coimbatore', state: 'Tamil Nadu', countrycode: 'IN' })
    )
    assert.ok(s)
    assert.equal(s.mainText, 'Kinathukadavu')
    assert.equal(s.secondaryText, 'Coimbatore, Tamil Nadu')
  })

  test('nominatim PIN code result maps to a suggestion', () => {
    const s = nominatimItemToSuggestion({
      place_id: 7,
      addresstype: 'postcode',
      lat: '11.03',
      lon: '76.98',
      display_name: '641004, Coimbatore, Tamil Nadu, India',
      address: { postcode: '641004', city: 'Coimbatore', state: 'Tamil Nadu' },
    })
    assert.ok(s)
    assert.equal(s.mainText, '641004')
    assert.equal(s.secondaryText, 'Coimbatore, Tamil Nadu')
  })

  test('reverse address includes village and PIN for rural pins', () => {
    const addr = formatReverseAddress({
      display_name: 'long form',
      address: { road: 'Pollachi Main Road', village: 'Kinathukadavu', county: 'Coimbatore', postcode: '642109' },
    })
    assert.equal(addr, 'Pollachi Main Road, Kinathukadavu, Coimbatore, 642109')
  })
})

describe('searchPlaces provider routing', () => {
  test('partial words go to Photon, not Nominatim', async () => {
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => {
      urls.push(String(url))
      return new Response(JSON.stringify({ features: [photonFeature({ name: 'Peelamedu', countrycode: 'IN' })] }))
    }) as typeof fetch
    const res = await searchPlaces('Peela-unique-1', { bias: { lat: 11.0, lng: 77.0 } })
    assert.equal(res.length, 1)
    assert.equal(urls.length, 1)
    assert.match(urls[0], /photon/)
    assert.match(urls[0], /lat=11\.0000/)
  })

  test('PIN codes use Nominatim postalcode search', async () => {
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => {
      urls.push(String(url))
      return new Response('[]')
    }) as typeof fetch
    await searchPlaces('560034')
    assert.match(urls[0], /nominatim/)
    assert.match(urls[0], /postalcode=560034/)
    assert.match(urls[0], /countrycodes=in/)
  })

  test('Nominatim fallback only on explicit search', async () => {
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => {
      urls.push(String(url))
      return new Response(String(url).includes('photon') ? '{"features":[]}' : '[]')
    }) as typeof fetch
    await searchPlaces('nowhere-typing')
    assert.equal(urls.length, 1)
    await searchPlaces('nowhere-enter', { allowFallback: true })
    assert.equal(urls.length, 3)
    assert.match(urls[2], /nominatim/)
  })

  test('repeat queries are served from cache', async () => {
    let calls = 0
    globalThis.fetch = (async () => {
      calls++
      return new Response('{"features":[]}')
    }) as typeof fetch
    await searchPlaces('cache-me-please')
    await searchPlaces('Cache-me-please ')
    assert.equal(calls, 1)
  })
})

describe('dispatch city from pickup pin', () => {
  test('a village near Coimbatore dispatches to Coimbatore drivers', () => {
    // Thondamuthur, ~20 km west of Coimbatore
    const c = resolveNearestCity(10.99, 76.84, DEFAULT_CITIES, SERVICE_AREA_RADIUS_KM)
    assert.equal(c?.id, 'coimbatore')
  })

  test('Trichy pickup resolves to the id drivers store ("trichy")', () => {
    const c = resolveNearestCity(10.8, 78.69, DEFAULT_CITIES, SERVICE_AREA_RADIUS_KM)
    assert.equal(c?.id, 'trichy')
  })

  test('a pickup far from every served city is not dispatched', () => {
    // Mumbai
    assert.equal(resolveNearestCity(19.07, 72.88, DEFAULT_CITIES, SERVICE_AREA_RADIUS_KM), null)
  })
})
