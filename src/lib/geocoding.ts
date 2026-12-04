/**
 * Location search + reverse geocoding for pickup / drop-off points.
 *
 * Provider split (all free, OpenStreetMap data, no API keys):
 *  - Photon     → search-as-you-type suggestions (supports partial words, location bias)
 *  - Nominatim  → 6-digit PIN code lookups, full-text fallback on explicit search,
 *                 and reverse geocoding (pin drops / GPS). Nominatim's usage policy
 *                 forbids autocomplete, so it is never called per keystroke.
 *
 * Results are cached in memory and every request accepts an AbortSignal so stale
 * keystroke requests are cancelled rather than piling up.
 */
import { NOMINATIM_URL, PHOTON_URL } from '../config/maps.ts'

export interface PlaceSuggestion {
  id: string
  lat: number
  lng: number
  /** Primary line, e.g. "Brookefields Mall" or "Peelamedu". */
  mainText: string
  /** Context line, e.g. "Coimbatore, Tamil Nadu, 641004". */
  secondaryText: string
  /** Full address saved on the booking. */
  fullAddress: string
}

export interface BiasPoint {
  lat: number
  lng: number
}

/** India bounding box: minLon,minLat,maxLon,maxLat. */
const INDIA_BBOX = '68.1,6.5,97.5,35.7'
const CACHE_LIMIT = 150

const searchCache = new Map<string, PlaceSuggestion[]>()
const reverseCache = new Map<string, string>()

function remember<V>(cache: Map<string, V>, key: string, value: V): V {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, value)
  return value
}

/** Joins non-empty parts, dropping case-insensitive duplicates. */
function joinUnique(parts: Array<string | undefined | null>): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of parts) {
    const p = (raw || '').trim()
    if (!p) continue
    const k = p.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(p)
  }
  return out.join(', ')
}

export function isPinCode(query: string): boolean {
  return /^\d{6}$/.test(query.replace(/\s+/g, ''))
}

/** True when a point carries real coordinates (not the 0,0 "unset" placeholder). */
export function hasCoordinates(loc: { lat: number; lng: number } | null | undefined): boolean {
  return Boolean(
    loc &&
      Number.isFinite(loc.lat) &&
      Number.isFinite(loc.lng) &&
      !(loc.lat === 0 && loc.lng === 0)
  )
}

export function formatCoordinates(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
}

/** Converts one Photon GeoJSON feature into a suggestion; null for unusable / non-India results. */
export function photonFeatureToSuggestion(feature: any): PlaceSuggestion | null {
  const p = feature?.properties || {}
  const coords = feature?.geometry?.coordinates
  if (!Array.isArray(coords) || coords.length < 2) return null
  if (p.countrycode && String(p.countrycode).toUpperCase() !== 'IN') return null

  const lng = Number(coords[0])
  const lat = Number(coords[1])
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const streetLine = joinUnique([p.housenumber, p.street]).replace(', ', ' ')
  const mainText = (p.name || streetLine || p.locality || p.district || p.city || p.county || '').trim()
  if (!mainText) return null

  const secondaryText = joinUnique([
    p.name ? streetLine : '',
    p.locality || p.district,
    p.city || p.county,
    p.state,
    p.postcode,
  ]
    .filter((part) => (part || '').trim().toLowerCase() !== mainText.toLowerCase()))

  return {
    id: `photon:${p.osm_type || ''}${p.osm_id || `${lat},${lng}`}`,
    lat,
    lng,
    mainText,
    secondaryText,
    fullAddress: joinUnique([mainText, secondaryText]),
  }
}

/** Converts one Nominatim search result into a suggestion. */
export function nominatimItemToSuggestion(item: any): PlaceSuggestion | null {
  const lat = parseFloat(item?.lat)
  const lng = parseFloat(item?.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const a = item.address || {}
  const isPostcode = item.addresstype === 'postcode' || item.type === 'postcode'
  const mainText = (
    (isPostcode ? a.postcode : '') ||
    item.name ||
    a.road ||
    a.suburb ||
    a.neighbourhood ||
    a.village ||
    a.town ||
    a.city ||
    a.postcode ||
    ''
  ).trim()
  if (!mainText) return null
  const secondaryText = joinUnique(
    [
      a.suburb,
      a.village || a.town || a.city,
      a.state_district || a.county,
      a.state,
      a.postcode,
    ].filter((part) => (part || '').trim().toLowerCase() !== mainText.toLowerCase())
  )
  return {
    id: `nominatim:${item.place_id}`,
    lat,
    lng,
    mainText,
    secondaryText: secondaryText || item.display_name || '',
    fullAddress: joinUnique([mainText, secondaryText]) || item.display_name,
  }
}

/** Formats a Nominatim reverse-geocode response into a short, readable address. */
export function formatReverseAddress(data: any): string | null {
  if (!data || (!data.display_name && !data.address)) return null
  const a = data.address || {}
  const place = a.amenity || a.building || a.shop || a.tourism || a.office || ''
  const street = joinUnique([a.house_number, a.road]).replace(', ', ' ')
  const formatted = joinUnique([
    place,
    street,
    a.neighbourhood || a.suburb || a.quarter,
    a.village || a.hamlet || a.town || a.city || a.city_district,
    a.state_district || a.county,
    a.postcode,
  ])
  return formatted || data.display_name || null
}

async function fetchJson(url: string, signal?: AbortSignal, timeoutMs = 6000): Promise<any> {
  const timeout = AbortSignal.timeout(timeoutMs)
  const combined = signal && typeof (AbortSignal as any).any === 'function'
    ? (AbortSignal as any).any([signal, timeout])
    : signal || timeout
  const resp = await fetch(url, { headers: { 'Accept-Language': 'en' }, signal: combined })
  if (!resp.ok) throw new Error(`Geocoder HTTP ${resp.status}`)
  return resp.json()
}

async function photonSearch(query: string, bias: BiasPoint | null | undefined, signal?: AbortSignal) {
  const params = new URLSearchParams({ q: query, limit: '8', lang: 'en', bbox: INDIA_BBOX })
  if (bias && hasCoordinates(bias)) {
    params.set('lat', bias.lat.toFixed(4))
    params.set('lon', bias.lng.toFixed(4))
  }
  const data = await fetchJson(`${PHOTON_URL}/api/?${params}`, signal)
  const features: any[] = Array.isArray(data?.features) ? data.features : []
  return features.map(photonFeatureToSuggestion).filter((s): s is PlaceSuggestion => Boolean(s))
}

async function nominatimSearch(query: string, signal?: AbortSignal) {
  const params = new URLSearchParams({
    format: 'json',
    addressdetails: '1',
    limit: '6',
    countrycodes: 'in',
  })
  if (isPinCode(query)) params.set('postalcode', query.replace(/\s+/g, ''))
  else params.set('q', query)
  const data = await fetchJson(`${NOMINATIM_URL}/search?${params}`, signal)
  const items: any[] = Array.isArray(data) ? data : []
  return items.map(nominatimItemToSuggestion).filter((s): s is PlaceSuggestion => Boolean(s))
}

function dedupe(list: PlaceSuggestion[]): PlaceSuggestion[] {
  const seen = new Set<string>()
  return list.filter((s) => {
    const key = `${s.mainText.toLowerCase()}|${s.lat.toFixed(3)}|${s.lng.toFixed(3)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export interface SearchPlacesOptions {
  bias?: BiasPoint | null
  signal?: AbortSignal
  /**
   * Allow a Nominatim full-text fallback when Photon finds nothing. Only set this for an
   * explicit search (Enter / search button), never for per-keystroke suggestions.
   */
  allowFallback?: boolean
}

/**
 * Searches India for cities, towns, villages, areas, streets, landmarks or PIN codes.
 * Throws on network failure / abort so callers can tell "no results" from "offline".
 */
export async function searchPlaces(query: string, opts: SearchPlacesOptions = {}): Promise<PlaceSuggestion[]> {
  const q = query.trim().replace(/\s+/g, ' ')
  if (q.length < 3) return []

  const biasKey = opts.bias && hasCoordinates(opts.bias)
    ? `${opts.bias.lat.toFixed(1)},${opts.bias.lng.toFixed(1)}`
    : ''
  const key = `${q.toLowerCase()}|${biasKey}|${opts.allowFallback ? 'f' : ''}`
  const cached = searchCache.get(key)
  if (cached) return cached

  let results: PlaceSuggestion[]
  if (isPinCode(q)) {
    results = await nominatimSearch(q, opts.signal)
  } else {
    results = await photonSearch(q, opts.bias, opts.signal)
    if (results.length === 0 && opts.allowFallback) {
      results = await nominatimSearch(q, opts.signal)
    }
  }
  return remember(searchCache, key, dedupe(results))
}

/** Turns coordinates into a readable address; falls back to "lat, lng" when unavailable. */
export async function reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<string> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
  const cached = reverseCache.get(key)
  if (cached) return cached
  try {
    const params = new URLSearchParams({
      format: 'json',
      lat: String(lat),
      lon: String(lng),
      zoom: '18',
      addressdetails: '1',
    })
    const data = await fetchJson(`${NOMINATIM_URL}/reverse?${params}`, signal)
    const formatted = formatReverseAddress(data)
    if (formatted) return remember(reverseCache, key, formatted)
  } catch (err) {
    if (signal?.aborted) throw err
  }
  return formatCoordinates(lat, lng)
}
