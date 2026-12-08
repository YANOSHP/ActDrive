/**
 * One geolocation API for the browser/PWA and the store apps.
 *
 * In a browser this is navigator.geolocation. Inside the Android/iOS app it uses the native
 * location plugin instead, which asks for the app's own location permission (shown under the
 * app's App info), shows Android's "turn on location" dialog, and reports precise errors.
 * Callers keep the navigator.geolocation callback shapes, so existing code works unchanged.
 */
import { Geolocation, type Position } from '@capacitor/geolocation'
import { BackgroundGeolocation } from '@capgo/background-geolocation'
import { isNativeApp } from './native'
import { geolocationSupported, watchLocationPermission, type LocationPermission } from './locationAccess'

type Success = (pos: GeolocationPosition) => void
type Failure = (err: GeolocationPositionError) => void

function toPosition(p: Position): GeolocationPosition {
  const c = p.coords
  const coords = {
    latitude: c.latitude,
    longitude: c.longitude,
    accuracy: c.accuracy,
    altitude: c.altitude ?? null,
    altitudeAccuracy: c.altitudeAccuracy ?? null,
    heading: c.heading ?? null,
    speed: c.speed ?? null,
  }
  return {
    coords: { ...coords, toJSON: () => coords },
    timestamp: p.timestamp,
    toJSON: () => ({ coords, timestamp: p.timestamp }),
  } as GeolocationPosition
}

/** Maps native plugin errors onto the browser's codes: 1 denied, 2 unavailable/off, 3 timeout. */
export function nativeErrorCode(err: unknown): number {
  const code = String((err as { code?: string })?.code || '')
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase()
  if (/GLOC-00(03|08)$/.test(code) || /denied|restricted|not authori/.test(msg)) return 1
  if (/GLOC-0010$/.test(code) || /timeout|in time/.test(msg)) return 3
  return 2
}

function toError(err: unknown): GeolocationPositionError {
  const code = nativeErrorCode(err)
  return {
    code,
    message: String((err as { message?: string })?.message || err || 'Location unavailable'),
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  } as GeolocationPositionError
}

let nextWatchId = 1
const nativeWatches = new Map<number, Promise<string>>()

export const geo = {
  supported(): boolean {
    return isNativeApp || geolocationSupported()
  },

  getCurrentPosition(success: Success, failure?: Failure, options?: PositionOptions): void {
    if (!isNativeApp) {
      navigator.geolocation.getCurrentPosition(success, failure, options)
      return
    }
    Geolocation.getCurrentPosition({
      enableHighAccuracy: options?.enableHighAccuracy ?? true,
      timeout: options?.timeout ?? 20000,
      maximumAge: options?.maximumAge ?? 0,
    })
      .then((p) => success(toPosition(p)))
      .catch((e) => failure?.(toError(e)))
  },

  watchPosition(success: Success, failure?: Failure, options?: PositionOptions): number {
    if (!isNativeApp) return navigator.geolocation.watchPosition(success, failure, options)
    const id = nextWatchId++
    nativeWatches.set(
      id,
      Geolocation.watchPosition(
        {
          enableHighAccuracy: options?.enableHighAccuracy ?? true,
          timeout: options?.timeout ?? 15000,
          maximumAge: options?.maximumAge ?? 5000,
        },
        (p, e) => {
          if (p) success(toPosition(p))
          else if (e) failure?.(toError(e))
        }
      )
    )
    return id
  },

  clearWatch(id: number): void {
    if (!isNativeApp) {
      navigator.geolocation.clearWatch(id)
      return
    }
    const pending = nativeWatches.get(id)
    nativeWatches.delete(id)
    pending?.then((callbackId) => Geolocation.clearWatch({ id: callbackId })).catch(() => {})
  },
}

/**
 * Location permission, kept current. In the app it is the app's own permission (re-read by the
 * caller when the app returns to the foreground); in a browser it is the site permission.
 */
export async function watchPermission(
  onChange: (p: LocationPermission) => void
): Promise<{ initial: LocationPermission; stop: () => void }> {
  if (!isNativeApp) return watchLocationPermission(onChange)
  try {
    const { location } = await Geolocation.checkPermissions()
    const initial: LocationPermission =
      location === 'granted' ? 'granted' : location === 'denied' ? 'denied' : 'prompt'
    return { initial, stop: () => {} }
  } catch {
    // Android reports "location services are not enabled" here; the position watch then
    // classifies it as GPS off.
    return { initial: 'unknown', stop: () => {} }
  }
}

/** Requests foreground-only location permission on native Android/iOS (never background). */
export async function requestForegroundLocationPermission(): Promise<LocationPermission> {
  if (!isNativeApp) return 'prompt'
  try {
    const { location } = await Geolocation.requestPermissions({ permissions: ['location'] })
    return location === 'granted' ? 'granted' : location === 'denied' ? 'denied' : 'prompt'
  } catch {
    return 'unknown'
  }
}

/** Opens this app's page in the phone's Settings (store app only). */
export async function openAppSettings(): Promise<boolean> {
  if (!isNativeApp) return false
  try {
    await BackgroundGeolocation.openSettings()
    return true
  } catch {
    return false
  }
}
