import { useEffect, useRef, useState, useCallback } from 'react'
import { GPS_STALE_THRESHOLD_MS, GPS_MIN_ACCURACY_M } from '@/config/maps'

export interface DriverGpsState {
  lat: number | null
  lng: number | null
  accuracy: number | null
  heading: number | null
  speed: number | null
  timestamp: number | null
  error: string | null
  errorCode: number | null // GeolocationPositionError codes: 1=PERMISSION_DENIED, 2=POSITION_UNAVAILABLE, 3=TIMEOUT
  isTracking: boolean
  isStale: boolean
  isLowAccuracy: boolean
}

/**
 * Hook to continuously monitor driver GPS using navigator.geolocation.watchPosition.
 * Tracks accuracy, freshness (staleness), and detects permission denial / hardware off.
 */
export function useDriverGps(enabled: boolean = false) {
  const [gpsState, setGpsState] = useState<DriverGpsState>({
    lat: null,
    lng: null,
    accuracy: null,
    heading: null,
    speed: null,
    timestamp: null,
    error: null,
    errorCode: null,
    isTracking: false,
    isStale: false,
    isLowAccuracy: false,
  })

  const watchIdRef = useRef<number | null>(null)
  const lastUpdateRef = useRef<number>(Date.now())

  const clearWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!enabled) {
      clearWatch()
      setGpsState((prev) => ({ ...prev, isTracking: false }))
      return
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState((prev) => ({
        ...prev,
        error: 'Geolocation is not supported by your browser',
        errorCode: 2,
        isTracking: false,
      }))
      return
    }

    // Set tracking true
    setGpsState((prev) => ({ ...prev, isTracking: true, error: null, errorCode: null }))

    const successHandler = (pos: GeolocationPosition) => {
      const now = Date.now()
      lastUpdateRef.current = now
      const acc = pos.coords.accuracy

      setGpsState({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: acc,
        heading: pos.coords.heading ?? null,
        speed: pos.coords.speed ?? null,
        timestamp: now,
        error: null,
        errorCode: null,
        isTracking: true,
        isStale: false,
        isLowAccuracy: acc > GPS_MIN_ACCURACY_M,
      })
    }

    const errorHandler = (err: GeolocationPositionError) => {
      let msg = 'Unable to retrieve location.'
      if (err.code === err.PERMISSION_DENIED) {
        msg = 'Location permission was denied. Please enable GPS permissions.'
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        msg = 'GPS location is unavailable. Please check your device location services.'
      } else if (err.code === err.TIMEOUT) {
        msg = 'Location request timed out. Retrying...'
      }

      setGpsState((prev) => ({
        ...prev,
        error: msg,
        errorCode: err.code,
      }))
    }

    try {
      watchIdRef.current = navigator.geolocation.watchPosition(
        successHandler,
        errorHandler,
        {
          enableHighAccuracy: true,
          maximumAge: 5000,
          timeout: 10000,
        }
      )
    } catch (e: any) {
      setGpsState((prev) => ({
        ...prev,
        error: e.message || 'Error initializing GPS watch',
        errorCode: 2,
        isTracking: false,
      }))
    }

    // Stale check interval
    const staleInterval = setInterval(() => {
      if (lastUpdateRef.current && Date.now() - lastUpdateRef.current > GPS_STALE_THRESHOLD_MS) {
        setGpsState((prev) => (prev.isStale ? prev : { ...prev, isStale: true }))
      }
    }, 5000)

    return () => {
      clearWatch()
      clearInterval(staleInterval)
    }
  }, [enabled, clearWatch])

  return gpsState
}

