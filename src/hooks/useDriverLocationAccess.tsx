import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react'
import { GPS_MIN_ACCURACY_M, GPS_STALE_THRESHOLD_MS } from '@/config/maps'
import {
  LocationPermission,
  LocationStatus,
  canAcceptRides,
  classifyPositionError,
} from '@/lib/locationAccess'
import { geo, openAppSettings, requestForegroundLocationPermission, watchPermission } from '@/lib/geo'
import { isNativeApp } from '@/lib/native'

interface Fix {
  lat: number
  lng: number
  accuracy: number | null
  heading: number | null
  speed: number | null
  timestamp: number
}

export interface DriverLocationAccess {
  status: LocationStatus
  permission: LocationPermission
  canAccept: boolean
  // Same shape the ride screen used from useDriverGps.
  lat: number | null
  lng: number | null
  accuracy: number | null
  heading: number | null
  speed: number | null
  timestamp: number | null
  error: string | null
  errorCode: number | null
  isTracking: boolean
  isStale: boolean
  isLowAccuracy: boolean
  /** Ask again (shows the browser prompt / Android "turn on location" dialog). Call from a tap. */
  retry: () => void
  /** Resolves true once a fresh position is available (asks for one if needed). */
  ensureLocation: (timeoutMs?: number) => Promise<boolean>
}

const Ctx = createContext<DriverLocationAccess | null>(null)

const WATCH_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }

function errorMessage(status: LocationStatus): string | null {
  switch (status) {
    case 'denied':
      return 'Location permission is blocked for ActDrive.'
    case 'off':
      return 'Device location (GPS) is switched off or unavailable.'
    case 'stale':
      return 'No GPS update for a while — keep ActDrive open with location on.'
    case 'unsupported':
      return 'This browser cannot share location.'
    default:
      return null
  }
}

/**
 * One location monitor for the whole driver app. It watches the site permission and GPS while
 * the app is on screen, restarts automatically when the driver returns from Settings or the
 * permission changes, and never reloads the page.
 */
export function DriverLocationProvider({ children }: { children: ReactNode }) {
  const supported = geo.supported()
  const [permission, setPermission] = useState<LocationPermission>('unknown')
  const [permissionKnown, setPermissionKnown] = useState(false)
  // Ask for location as soon as the app opens: the watch below triggers the permission prompt.
  const [userAsked, setUserAsked] = useState(true)
  const [fix, setFix] = useState<Fix | null>(null)
  const [posError, setPosError] = useState<{ code: number; at: number } | null>(null)
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  const [visibleSince, setVisibleSince] = useState(() => Date.now())
  const [restartKey, setRestartKey] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const permissionRef = useRef<LocationPermission>('unknown')
  useEffect(() => {
    permissionRef.current = permission
  }, [permission])

  const onPosition = useCallback((pos: GeolocationPosition) => {
    setFix({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
      heading: pos.coords.heading ?? null,
      speed: pos.coords.speed ?? null,
      timestamp: Date.now(),
    })
    setPosError(null)
    // A position means permission is effectively granted, even if the Permissions API lags.
    setPermission((p) => (p === 'granted' ? p : 'granted'))
  }, [])

  const onPositionError = useCallback((err: GeolocationPositionError) => {
    setPosError({ code: err.code, at: Date.now() })
  }, [])

  // Site permission, kept current (fires when the driver changes it in Settings and returns).
  useEffect(() => {
    let stop = () => {}
    let cancelled = false
    watchPermission((p) => {
      setPermission(p)
      setPosError(null)
      setRestartKey((k) => k + 1)
    }).then(({ initial, stop: s }) => {
      if (cancelled) {
        s()
        return
      }
      stop = s
      setPermission(initial)
      setPermissionKnown(true)
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  // Foreground / background. Browsers pause location in the background, so restart on return.
  useEffect(() => {
    // Some browsers don't fire permission "change"; re-read it on return from Settings.
    const rereadPermission = () => {
      watchPermission(() => {}).then(({ initial, stop }) => {
        stop()
        if (initial !== 'unknown' && initial !== permissionRef.current) {
          setPermission(initial)
          setPosError(null)
          setRestartKey((k) => k + 1)
        }
      })
    }
    const onVisibility = () => {
      const isVisible = !document.hidden
      setVisible(isVisible)
      if (isVisible) {
        // Keep any last error until a new position arrives, so the status never flickers to
        // "ready" on a few-seconds-old fix while GPS is actually still off.
        setVisibleSince(Date.now())
        setRestartKey((k) => k + 1)
        rereadPermission()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', rereadPermission)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', rereadPermission)
    }
  }, [])

  // Clock for staleness (only runs while visible and a GPS fix exists).
  const hasFix = fix !== null
  useEffect(() => {
    if (!visible || !hasFix) return
    const t = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(t)
  }, [visible, hasFix])

  // The position watch itself.
  const shouldWatch =
    supported &&
    visible &&
    permissionKnown &&
    permission !== 'denied' &&
    (permission !== 'prompt' || userAsked)

  useEffect(() => {
    if (!shouldWatch) return
    let id: number | null = null
    try {
      id = geo.watchPosition(onPosition, onPositionError, WATCH_OPTIONS)
    } catch {
      setPosError({ code: 2, at: Date.now() })
    }
    return () => {
      if (id !== null) {
        try {
          geo.clearWatch(id)
        } catch {
          // ignore
        }
      }
    }
  }, [shouldWatch, restartKey, onPosition, onPositionError])

  const status: LocationStatus = useMemo(() => {
    if (!supported) return 'unsupported'
    if (permission === 'denied') return 'denied'
    if (!permissionKnown) return 'checking'
    if (permission === 'prompt' && !userAsked) return 'needs_permission'
    const fresh = fix && now - fix.timestamp <= GPS_STALE_THRESHOLD_MS
    if (fresh && !(posError && posError.at > fix!.timestamp && posError.code !== 3)) return 'ready'
    if (posError && posError.code !== 3) return classifyPositionError(posError.code, permission)
    if (fix && visible && now - visibleSince > GPS_STALE_THRESHOLD_MS) return 'stale'
    return 'checking'
  }, [supported, permission, permissionKnown, userAsked, fix, posError, now, visible, visibleSince])

  const retry = useCallback(() => {
    if (!geo.supported()) return
    setUserAsked(true)
    setVisibleSince(Date.now())

    const fetchCurrent = () => {
      try {
        geo.getCurrentPosition(onPosition, onPositionError, {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 20000,
        })
      } catch {
        setPosError({ code: 2, at: Date.now() })
      }
      watchPermission(() => {}).then(({ initial, stop }) => {
        stop()
        if (initial !== 'unknown') setPermission(initial)
      })
      setRestartKey((k) => k + 1)
    }

    if (!isNativeApp) {
      // Must run synchronously inside the tap handler so Chrome/Safari keeps the user gesture.
      fetchCurrent()
      return
    }

    void requestForegroundLocationPermission().then((perm) => {
      if (perm !== 'unknown') setPermission(perm)
      if (perm === 'denied') {
        void openAppSettings()
      }
      fetchCurrent()
    })
  }, [onPosition, onPositionError])

  const fixRef = useRef(fix)
  useEffect(() => {
    fixRef.current = fix
  }, [fix])

  const ensureLocation = useCallback(
    (timeoutMs = 15000) =>
      new Promise<boolean>((resolve) => {
        const current = fixRef.current
        if (current && Date.now() - current.timestamp <= GPS_STALE_THRESHOLD_MS) {
          resolve(true)
          return
        }
        if (!geo.supported()) {
          resolve(false)
          return
        }
        setUserAsked(true)
        try {
          geo.getCurrentPosition(
            (pos) => {
              onPosition(pos)
              resolve(true)
            },
            (err) => {
              onPositionError(err)
              resolve(false)
            },
            { enableHighAccuracy: true, maximumAge: 5000, timeout: timeoutMs }
          )
        } catch {
          resolve(false)
        }
      }),
    [onPosition, onPositionError]
  )

  const value: DriverLocationAccess = useMemo(
    () => ({
      status,
      permission,
      canAccept: canAcceptRides(status),
      lat: fix?.lat ?? null,
      lng: fix?.lng ?? null,
      accuracy: fix?.accuracy ?? null,
      heading: fix?.heading ?? null,
      speed: fix?.speed ?? null,
      timestamp: fix?.timestamp ?? null,
      error: errorMessage(status),
      errorCode: posError?.code ?? null,
      isTracking: shouldWatch,
      isStale: status === 'stale',
      isLowAccuracy: fix?.accuracy != null && fix.accuracy > GPS_MIN_ACCURACY_M,
      retry,
      ensureLocation,
    }),
    [status, permission, fix, posError, shouldWatch, retry, ensureLocation]
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useDriverLocationAccess(): DriverLocationAccess {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useDriverLocationAccess must be used inside DriverLocationProvider')
  return ctx
}
