/**
 * Geographic center coordinates and recommended zoom levels for all 28 Indian States
 * and 8 Union Territories.
 * Allows instant, zero-latency map focusing when a user selects a state.
 */

import { NOMINATIM_URL } from '@/config/maps'

export interface GeoRegion {
  lat: number
  lng: number
  zoom: number
}

export const INDIA_COUNTRY_CENTER: GeoRegion = {
  lat: 22.3511,
  lng: 78.6677,
  zoom: 4.6,
}

export const STATE_COORDINATES: Record<string, GeoRegion> = {
  // ─── 28 States ─────────────────────────────────────────────
  'Andhra Pradesh': { lat: 15.9129, lng: 79.74, zoom: 6.8 },
  'Arunachal Pradesh': { lat: 28.218, lng: 94.7278, zoom: 7.0 },
  Assam: { lat: 26.2006, lng: 92.9376, zoom: 7.2 },
  Bihar: { lat: 25.0961, lng: 85.3131, zoom: 7.2 },
  Chhattisgarh: { lat: 21.2787, lng: 81.8661, zoom: 6.8 },
  Goa: { lat: 15.2993, lng: 74.124, zoom: 9.5 },
  Gujarat: { lat: 22.2587, lng: 71.1924, zoom: 6.8 },
  Haryana: { lat: 29.0588, lng: 76.0856, zoom: 7.8 },
  'Himachal Pradesh': { lat: 31.1048, lng: 77.1734, zoom: 7.5 },
  Jharkhand: { lat: 23.6102, lng: 85.2799, zoom: 7.4 },
  Karnataka: { lat: 15.3173, lng: 75.7139, zoom: 6.8 },
  Kerala: { lat: 10.8505, lng: 76.2711, zoom: 7.4 },
  'Madhya Pradesh': { lat: 22.9734, lng: 78.6569, zoom: 6.4 },
  Maharashtra: { lat: 19.7515, lng: 75.7139, zoom: 6.7 },
  Manipur: { lat: 24.6637, lng: 93.9063, zoom: 8.0 },
  Meghalaya: { lat: 25.467, lng: 91.3662, zoom: 8.0 },
  Mizoram: { lat: 23.1645, lng: 92.9376, zoom: 7.8 },
  Nagaland: { lat: 26.1584, lng: 94.5624, zoom: 8.0 },
  Odisha: { lat: 20.9517, lng: 85.0985, zoom: 7.0 },
  Punjab: { lat: 31.1471, lng: 75.3412, zoom: 7.6 },
  Rajasthan: { lat: 27.0238, lng: 74.2179, zoom: 6.3 },
  Sikkim: { lat: 27.533, lng: 88.5122, zoom: 8.5 },
  'Tamil Nadu': { lat: 11.1271, lng: 78.6569, zoom: 7.0 },
  Telangana: { lat: 18.1124, lng: 79.0193, zoom: 7.2 },
  Tripura: { lat: 23.9408, lng: 91.9882, zoom: 8.2 },
  'Uttar Pradesh': { lat: 26.8467, lng: 80.9462, zoom: 6.6 },
  Uttarakhand: { lat: 30.0668, lng: 79.0193, zoom: 7.5 },
  'West Bengal': { lat: 22.9868, lng: 87.855, zoom: 7.0 },

  // ─── 8 Union Territories ───────────────────────────────────
  'Andaman and Nicobar Islands': { lat: 11.7401, lng: 92.6586, zoom: 7.0 },
  Chandigarh: { lat: 30.7333, lng: 76.7794, zoom: 11.5 },
  'Dadra and Nagar Haveli and Daman and Diu': { lat: 20.4283, lng: 72.8397, zoom: 10.0 },
  Delhi: { lat: 28.7041, lng: 77.1025, zoom: 10.5 },
  'Jammu and Kashmir': { lat: 33.7782, lng: 76.5762, zoom: 7.0 },
  Ladakh: { lat: 34.1526, lng: 77.5771, zoom: 7.0 },
  Lakshadweep: { lat: 10.5667, lng: 72.6417, zoom: 8.5 },
  Puducherry: { lat: 11.9416, lng: 79.8083, zoom: 11.0 },
}

export function getStateGeoRegion(stateName: string): GeoRegion | null {
  if (!stateName) return null
  const clean = stateName.trim()
  if (STATE_COORDINATES[clean]) return STATE_COORDINATES[clean]

  const lower = clean.toLowerCase()
  for (const [name, region] of Object.entries(STATE_COORDINATES)) {
    if (name.toLowerCase() === lower || name.toLowerCase().includes(lower)) {
      return region
    }
  }
  return null
}

const cityCoordsCache = new Map<string, GeoRegion>()

export async function getCityGeoRegion(
  cityName: string,
  stateName?: string
): Promise<GeoRegion | null> {
  if (!cityName) return null
  const cacheKey = `${cityName.toLowerCase().trim()}|${(stateName || '').toLowerCase().trim()}`
  if (cityCoordsCache.has(cacheKey)) {
    return cityCoordsCache.get(cacheKey)!
  }

  try {
    const query = [cityName, stateName, 'India'].filter(Boolean).join(', ')
    const resp = await fetch(
      `${NOMINATIM_URL}/search?format=json&q=${encodeURIComponent(query)}&limit=1`,
      { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) }
    )
    if (!resp.ok) return null
    const data = await resp.json()
    if (data && data[0] && data[0].lat && data[0].lon) {
      const region: GeoRegion = {
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon),
        zoom: 12.5,
      }
      cityCoordsCache.set(cacheKey, region)
      return region
    }
  } catch {
    // Graceful fallback
  }
  return null
}
