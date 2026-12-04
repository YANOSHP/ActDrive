import { useEffect, useRef, useState } from 'react'
import { geo } from '@/lib/geo'
import { createPortal } from 'react-dom'
import * as maplibregl from 'maplibre-gl'
import { X, Check, Navigation, Search, MapPin, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { ensureMapLibreReady } from '@/lib/initMapLibre'
import { MAP_TILE_URL, MAP_TILE_URLS, MAP_TILE_ATTRIBUTION, PIN_ZOOM } from '@/config/maps'
import { INDIA_COUNTRY_CENTER } from '@/data/indiaStateCoordinates'
import {
  BiasPoint,
  PlaceSuggestion,
  formatCoordinates,
  hasCoordinates,
  reverseGeocode,
  searchPlaces,
} from '@/lib/geocoding'

export interface PickedPoint {
  lat: number
  lng: number
  address: string
}

interface MapPinPickerModalProps {
  open: boolean
  title: string
  /** Where to start: the current pin if set, else the search bias point, else all-India. */
  initial?: BiasPoint | null
  fallbackCenter?: BiasPoint | null
  color?: 'brand' | 'accent' | 'rose'
  onClose: () => void
  onConfirm: (point: PickedPoint) => void
}

/** Wait this long after the map stops moving before looking up the address under the pin. */
const ADDRESS_LOOKUP_DELAY_MS = 900

/**
 * Full-screen "choose on map" picker. The pin is fixed at the centre of the screen and the
 * owner moves the map underneath it (drag, pinch, or tap a spot to jump there), then confirms.
 */
export function MapPinPickerModal({
  open,
  title,
  initial,
  fallbackCenter,
  color = 'brand',
  onClose,
  onConfirm,
}: MapPinPickerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const lookupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lookupAbortRef = useRef<AbortController | null>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchAbortRef = useRef<AbortController | null>(null)

  const [center, setCenter] = useState<BiasPoint | null>(null)
  const [address, setAddress] = useState('')
  const [isLookingUp, setIsLookingUp] = useState(false)
  const [isMoving, setIsMoving] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceSuggestion[]>([])
  const [isSearching, setIsSearching] = useState(false)

  const pinColor = color === 'rose' ? '#f43f5e' : '#84cc16'

  // Look up the address for the point under the pin (debounced, cancels stale lookups).
  const scheduleLookup = (lat: number, lng: number) => {
    if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current)
    lookupAbortRef.current?.abort()
    setAddress('')
    lookupTimerRef.current = setTimeout(async () => {
      const ctrl = new AbortController()
      lookupAbortRef.current = ctrl
      setIsLookingUp(true)
      try {
        const addr = await reverseGeocode(lat, lng, ctrl.signal)
        if (!ctrl.signal.aborted) setAddress(addr)
      } catch {
        // aborted — a newer lookup is on its way
      } finally {
        if (!ctrl.signal.aborted) setIsLookingUp(false)
      }
    }, ADDRESS_LOOKUP_DELAY_MS)
  }

  // Create the map when the modal opens; tear it down on close.
  useEffect(() => {
    if (!open || !containerRef.current) return
    ensureMapLibreReady()

    const start = hasCoordinates(initial) ? initial! : hasCoordinates(fallbackCenter) ? fallbackCenter! : null
    const startZoom = hasCoordinates(initial) ? PIN_ZOOM : start ? 13 : INDIA_COUNTRY_CENTER.zoom
    const startCenter: [number, number] = start
      ? [start.lng, start.lat]
      : [INDIA_COUNTRY_CENTER.lng, INDIA_COUNTRY_CENTER.lat]

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: MAP_TILE_URLS.length > 0 ? MAP_TILE_URLS : [MAP_TILE_URL],
            tileSize: 256,
            attribution: MAP_TILE_ATTRIBUTION,
          },
        },
        layers: [{ id: 'osm-layer', type: 'raster', source: 'osm' }],
      },
      center: startCenter,
      zoom: startZoom,
      attributionControl: { compact: true },
    })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    mapRef.current = map

    const handleMoveStart = () => setIsMoving(true)
    const handleMoveEnd = () => {
      setIsMoving(false)
      const c = map.getCenter()
      setCenter({ lat: c.lat, lng: c.lng })
      scheduleLookup(c.lat, c.lng)
    }
    // Tap a spot to move the pin there.
    const handleClick = (e: maplibregl.MapMouseEvent) => {
      map.easeTo({ center: e.lngLat, duration: 400 })
    }
    map.on('movestart', handleMoveStart)
    map.on('moveend', handleMoveEnd)
    map.on('click', handleClick)

    // Seed the first lookup for the starting point.
    if (start) {
      setCenter(start)
      scheduleLookup(start.lat, start.lng)
    } else {
      setCenter(null)
      setAddress('')
    }

    const resizeTimer = setTimeout(() => map.resize(), 150)
    // Keep the canvas sized to its box (rotation, keyboard opening, window resize).
    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => map.resize())
      : null
    resizeObserver?.observe(containerRef.current)

    return () => {
      clearTimeout(resizeTimer)
      resizeObserver?.disconnect()
      if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current)
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      lookupAbortRef.current?.abort()
      searchAbortRef.current?.abort()
      map.remove()
      mapRef.current = null
      setQuery('')
      setResults([])
      setIsLookingUp(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // While open: lock page scroll, turn off the browser's swipe-to-go-back / overscroll
  // navigation (trackpad two-finger swipe, mobile edge swipe), support Escape, and make the
  // Back button / back gesture close the map instead of leaving the booking form.
  useEffect(() => {
    if (!open) return
    const html = document.documentElement
    const body = document.body
    const prev = {
      bodyOverflow: body.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverscroll: body.style.overscrollBehavior,
    }
    body.style.overflow = 'hidden'
    html.style.overscrollBehavior = 'none'
    body.style.overscrollBehavior = 'none'

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }

    // Same URL, router state preserved (idx/key), plus our marker — so the router sees no
    // navigation, and Back pops only this entry.
    const MARK = 'actdriveMapPicker'
    window.history.pushState({ ...(window.history.state || {}), [MARK]: true }, '')
    const onPopState = (e: PopStateEvent) => {
      if (!e.state?.[MARK]) onCloseRef.current()
    }

    window.addEventListener('keydown', onKey)
    window.addEventListener('popstate', onPopState)
    return () => {
      body.style.overflow = prev.bodyOverflow
      html.style.overscrollBehavior = prev.htmlOverscroll
      body.style.overscrollBehavior = prev.bodyOverscroll
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('popstate', onPopState)
      // Closed via X / Confirm / Escape: drop the history entry we added.
      if (window.history.state?.[MARK]) window.history.back()
    }
  }, [open])

  const flyTo = (lat: number, lng: number, zoom = PIN_ZOOM) => {
    mapRef.current?.flyTo({ center: [lng, lat], zoom, duration: 700 })
  }

  const runSearch = (text: string, explicit: boolean) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    searchAbortRef.current?.abort()
    if (text.trim().length < 3) {
      setResults([])
      setIsSearching(false)
      return
    }
    searchTimerRef.current = setTimeout(async () => {
      const ctrl = new AbortController()
      searchAbortRef.current = ctrl
      setIsSearching(true)
      try {
        const found = await searchPlaces(text, {
          bias: center || fallbackCenter,
          signal: ctrl.signal,
          allowFallback: explicit,
        })
        if (ctrl.signal.aborted) return
        setResults(found)
        if (explicit && found.length === 0) toast.error('No place found. Try another name or move the map.')
      } catch {
        if (!ctrl.signal.aborted && explicit) toast.error('Search is unavailable right now. Move the map instead.')
      } finally {
        if (!ctrl.signal.aborted) setIsSearching(false)
      }
    }, explicit ? 0 : 350)
  }

  const handlePickResult = (s: PlaceSuggestion) => {
    setResults([])
    setQuery(s.mainText)
    flyTo(s.lat, s.lng)
  }

  const handleLocateMe = () => {
    if (!geo.supported()) {
      toast.error('Location is not supported on this device')
      return
    }
    setIsLocating(true)
    geo.getCurrentPosition(
      (pos) => {
        setIsLocating(false)
        flyTo(pos.coords.latitude, pos.coords.longitude, 17)
      },
      (err) => {
        setIsLocating(false)
        toast.error(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Move the map to your spot instead.'
            : 'Could not detect your location. Move the map to your spot instead.'
        )
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleConfirm = async () => {
    if (!center) {
      toast.error('Move the map to place the pin first')
      return
    }
    let finalAddress = address
    if (!finalAddress) {
      // The owner confirmed before the debounced lookup finished — resolve it now.
      if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current)
      lookupAbortRef.current?.abort()
      setIsLookingUp(true)
      finalAddress = await reverseGeocode(center.lat, center.lng).catch(() =>
        formatCoordinates(center.lat, center.lng)
      )
      setIsLookingUp(false)
    }
    onConfirm({ lat: center.lat, lng: center.lng, address: finalAddress })
  }

  if (!open) return null

  const busy = isMoving || isLookingUp

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex flex-col bg-[#eef3ea] overscroll-none" role="dialog" aria-modal="true" aria-label={title}>
      {/* Header + search */}
      <div className="shrink-0 bg-white/95 backdrop-blur-xl border-b border-gray-200 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 space-y-2.5 shadow-sm relative z-20">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-gray-100 cursor-pointer"
          >
            <X size={20} className="text-[#142216]" />
          </button>
          <h2 className="font-bold text-sm text-[#142216] flex-1 truncate">{title}</h2>
        </div>
        <div className="relative">
          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-full px-3.5 py-2">
            <Search size={15} className="text-[#526353] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                runSearch(e.target.value, false)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (results[0]) handlePickResult(results[0])
                  else runSearch(query, true)
                }
              }}
              placeholder="Jump to area, landmark or PIN code…"
              className="flex-1 min-w-0 bg-transparent outline-none text-sm text-[#142216] placeholder-[#6e806f]"
            />
            {isSearching && <Loader2 size={15} className="animate-spin text-[#526353] shrink-0" />}
          </div>
          {results.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1.5 bg-white rounded-2xl border border-gray-100 shadow-xl overflow-hidden max-h-64 overflow-y-auto divide-y divide-gray-100">
              {results.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handlePickResult(s)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#daf83c]/20 flex items-start gap-2.5 cursor-pointer"
                >
                  <MapPin size={15} className="shrink-0 mt-0.5 text-[#84cc16]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#142216] truncate">{s.mainText}</p>
                    <p className="text-[11px] text-[#526353] truncate mt-0.5">{s.secondaryText}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Map with fixed centre pin */}
      <div className="relative flex-1 min-h-0">
        {/* MapLibre's CSS forces position:relative on the map element, so the map sits
            inside an absolutely-positioned wrapper and simply fills it. */}
        <div className="absolute inset-0 touch-none">
          <div ref={containerRef} className="w-full h-full" />
        </div>
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-full flex flex-col items-center">
          <div
            className={`transition-transform duration-150 ${isMoving ? '-translate-y-2' : ''}`}
            style={{ filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.3))' }}
          >
            <svg width="38" height="48" viewBox="0 0 38 48" aria-hidden="true">
              <path
                d="M19 0C8.5 0 0 8.4 0 18.8 0 32.9 19 48 19 48s19-15.1 19-29.2C38 8.4 29.5 0 19 0z"
                fill={pinColor}
                stroke="#fff"
                strokeWidth="2.5"
              />
              <circle cx="19" cy="18.5" r="6.5" fill="#fff" />
            </svg>
          </div>
        </div>
        {/* Ground dot marks the exact saved point */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-black/40" />

        <button
          type="button"
          onClick={handleLocateMe}
          disabled={isLocating}
          title="Go to my current location"
          className="absolute right-3 top-3 z-10 w-10 h-10 rounded-full bg-white shadow-lg flex items-center justify-center cursor-pointer"
        >
          <Navigation size={17} className={isLocating ? 'animate-spin text-[#84cc16]' : 'text-[#2b3e02]'} />
        </button>

        {!center && (
          <div className="pointer-events-none absolute left-1/2 top-4 z-10 -translate-x-1/2 bg-white/95 rounded-full px-3.5 py-1.5 text-[11px] font-semibold text-[#142216] shadow">
            Search or zoom in to your area
          </div>
        )}
      </div>

      {/* Address preview + confirm */}
      <div className="shrink-0 bg-white border-t border-gray-200 px-4 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom))] space-y-2.5 relative z-20">
        <div className="flex items-start gap-2.5 min-h-[2.5rem]">
          <MapPin size={17} className="shrink-0 mt-0.5" style={{ color: pinColor }} />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#526353]">Pin location</p>
            {busy ? (
              <p className="text-xs text-[#6e806f] mt-0.5">Finding address…</p>
            ) : center ? (
              <>
                <p className="text-xs font-semibold text-[#142216] line-clamp-2 mt-0.5">
                  {address || formatCoordinates(center.lat, center.lng)}
                </p>
                <p className="text-[10px] text-[#6e806f] mt-0.5">{formatCoordinates(center.lat, center.lng)}</p>
              </>
            ) : (
              <p className="text-xs text-[#6e806f] mt-0.5">Move the map to put the pin on the exact spot</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={!center || isMoving}
          className="btn-brand"
        >
          {isLookingUp ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          Confirm this location
        </button>
      </div>
    </div>,
    document.body
  )
}
