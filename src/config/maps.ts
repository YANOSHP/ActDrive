/**
 * Centralised map configuration.
 * All provider URLs are driven by environment variables — switch tile/geocoding/routing
 * providers without touching any other source file.
 *
 * DO NOT put API keys here. Keys live server-side and are never exposed to the frontend.
 */

const globalObj: any = typeof globalThis !== 'undefined' ? globalThis : {}
const env: any =
  typeof import.meta !== 'undefined' && (import.meta as any).env
    ? (import.meta as any).env
    : globalObj.process?.env || {}

/** Working OSM-compatible raster tile URLs (Clean OpenStreetMap tiles, no watermark, no API key needed). */
export const MAP_TILE_URLS: string[] = [
  'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
  'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
  'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
]

/** MapLibre GL tile URL template ({z}/{x}/{y} placeholders). */
export const MAP_TILE_URL: string =
  env.VITE_MAP_TILE_URL ||
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

/** Tile layer attribution string. */
export const MAP_TILE_ATTRIBUTION: string =
  env.VITE_MAP_TILE_ATTRIBUTION ||
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors'

/** Nominatim base URL (no trailing slash). */
export const NOMINATIM_URL: string =
  env.VITE_NOMINATIM_URL ||
  'https://nominatim.openstreetmap.org'

/**
 * Photon base URL (no trailing slash) — OSM-based search-as-you-type geocoder.
 * Defaults to the free public instance; point at a self-hosted Photon to scale.
 */
export const PHOTON_URL: string =
  env.VITE_PHOTON_URL ||
  'https://photon.komoot.io'

/** OSRM / Valhalla routing base URL (no trailing slash). */
export const ROUTING_URL: string =
  env.VITE_ROUTING_URL ||
  'https://router.project-osrm.org/route/v1'

/** Default map centre — Coimbatore, Tamil Nadu. */
export const DEFAULT_MAP_CENTER: [number, number] = [11.0168, 76.9558]

/** Default zoom level for city-level view. */
export const DEFAULT_MAP_ZOOM = 13

/** Initial zoom when centering on a specific pin. */
export const PIN_ZOOM = 16

/** Arrival / start GPS validation radius in metres. */
export const ARRIVAL_RADIUS_M: number =
  Number(env.VITE_ARRIVAL_RADIUS_M) || 150

/** Completion GPS validation radius in metres. */
export const COMPLETION_RADIUS_M: number =
  Number(env.VITE_COMPLETION_RADIUS_M) || 150

/** Driver GPS upload interval in milliseconds. */
export const GPS_UPLOAD_INTERVAL_MS: number =
  Number(env.VITE_GPS_UPLOAD_INTERVAL_MS) || 5000

/** How old (ms) a GPS fix can be before it is considered stale. */
export const GPS_STALE_THRESHOLD_MS: number =
  Number(env.VITE_GPS_STALE_THRESHOLD_MS) || 30000

/** Minimum GPS accuracy (metres) required for validation actions. */
export const GPS_MIN_ACCURACY_M: number =
  Number(env.VITE_GPS_MIN_ACCURACY_M) || 100

/** Interval (ms) between alert-sound repetitions when GPS is unavailable. */
export const GPS_ALERT_INTERVAL_MS: number =
  Number(env.VITE_GPS_ALERT_INTERVAL_MS) || 30000

/** OTP expiry in minutes. */
export const OTP_EXPIRY_MINUTES: number =
  Number(env.VITE_OTP_EXPIRY_MINUTES) || 10

/** Maximum OTP verification attempts before lockout. */
export const OTP_MAX_ATTEMPTS: number =
  Number(env.VITE_OTP_MAX_ATTEMPTS) || 5
