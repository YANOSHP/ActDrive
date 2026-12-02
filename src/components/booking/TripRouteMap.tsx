import { useEffect, useRef, useState, useCallback } from 'react'
import * as maplibregl from 'maplibre-gl'
import { ensureMapLibreReady } from '@/lib/initMapLibre'
import { Route, Maximize2, RotateCcw, MapPin, Compass } from 'lucide-react'
import { LocationPoint } from '@/types'
import {
  MAP_TILE_URL,
  MAP_TILE_URLS,
  MAP_TILE_ATTRIBUTION,
  NOMINATIM_URL,
} from '@/config/maps'
import {
  fetchRoute,
  formatDuration,
  formatRouteDistance,
  estimateFallbackDurationSeconds,
  RouteResult,
} from '@/lib/routing'
import { haversineDistanceKm } from '@/lib/haversine'
import {
  INDIA_COUNTRY_CENTER,
  getStateGeoRegion,
  getCityGeoRegion,
} from '@/data/indiaStateCoordinates'

export interface TripRouteMapProps {
  selectedState?: string
  selectedCity?: string
  pickup: LocationPoint | null
  drop: LocationPoint | null
  onPickupChange?: (loc: LocationPoint) => void
  onDropChange?: (loc: LocationPoint) => void
  isRoundTrip?: boolean
  className?: string
}

/** Check if a location has a real selected address and non-zero coordinates */
function isValidPoint(loc: LocationPoint | null | undefined): boolean {
  return Boolean(
    loc &&
    loc.address &&
    loc.address.trim().length > 0 &&
    typeof loc.lat === 'number' &&
    typeof loc.lng === 'number' &&
    loc.lat !== 0 &&
    loc.lng !== 0 &&
    !isNaN(loc.lat) &&
    !isNaN(loc.lng)
  )
}

/** Reverse geocodes coordinates to a friendly street address using Nominatim */
async function reverseGeocodeCoord(lat: number, lng: number): Promise<string> {
  try {
    const resp = await fetch(
      `${NOMINATIM_URL}/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) }
    )
    if (!resp.ok) return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
    const data = await resp.json()
    if (data && data.display_name) {
      const parts = [
        data.address?.road || data.address?.suburb,
        data.address?.neighbourhood || data.address?.city_district,
        data.address?.city || data.address?.town || data.address?.state,
      ].filter(Boolean)
      return parts.length > 0 ? parts.join(', ') : data.display_name
    }
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  } catch {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  }
}

/** Creates a styled DOM pin element for pickup (green 'P') or drop-off (rose 'D') */
function createMarkerElement(type: 'pickup' | 'drop'): HTMLElement {
  const isPickup = type === 'pickup'
  const color = isPickup ? '#84cc16' : '#f43f5e'
  const label = isPickup ? 'P' : 'D'
  const title = isPickup ? 'Pickup Location' : 'Drop-off Destination'
  const glow = isPickup ? 'rgba(132, 204, 22, 0.45)' : 'rgba(244, 63, 94, 0.45)'

  const el = document.createElement('div')
  el.className = 'group cursor-grab active:cursor-grabbing select-none'
  el.title = `${title} (Drag on map to adjust)`
  el.innerHTML = `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; pointer-events: auto;">
      <div style="
        background: ${color};
        color: #ffffff;
        font-weight: 800;
        font-size: 12px;
        width: 32px;
        height: 32px;
        border-radius: 9999px;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 14px ${glow}, 0 2px 4px rgba(0,0,0,0.25);
        border: 2.5px solid #ffffff;
        transition: transform 0.15s ease;
      ">
        ${label}
      </div>
      <div style="
        width: 0;
        height: 0;
        border-left: 6px solid transparent;
        border-right: 6px solid transparent;
        border-top: 7px solid ${color};
        margin-top: -1px;
      "></div>
    </div>
  `
  return el
}

export function TripRouteMap({
  selectedState,
  selectedCity,
  pickup,
  drop,
  onPickupChange,
  onDropChange,
  isRoundTrip = false,
  className = '',
}: TripRouteMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null)
  const dropMarkerRef = useRef<maplibregl.Marker | null>(null)

  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null)
  const [isLoadingRoute, setIsLoadingRoute] = useState(false)
  const [isReverseGeocoding, setIsReverseGeocoding] = useState(false)

  // Determine whether pickup and drop locations are valid selected coordinates
  const hasPickup = isValidPoint(pickup)
  const hasDrop = isValidPoint(drop)

  const isSamePoint = Boolean(
    hasPickup &&
    hasDrop &&
    Math.abs(pickup!.lat - drop!.lat) < 0.0001 &&
    Math.abs(pickup!.lng - drop!.lng) < 0.0001
  )

  const shouldShowDropMarker = Boolean(hasDrop && (!isSamePoint || !isRoundTrip))

  // Fit bounds helper
  const fitMapBounds = useCallback(
    (routeCoords?: [number, number][]) => {
      const map = mapRef.current
      if (!map) return

      if (routeCoords && routeCoords.length > 0) {
        const bounds = new maplibregl.LngLatBounds()
        routeCoords.forEach((coord) => bounds.extend(coord))
        map.fitBounds(bounds, {
          padding: { top: 50, bottom: 50, left: 50, right: 50 },
          maxZoom: 15,
          duration: 700,
        })
        return
      }

      if (hasPickup && hasDrop && !isSamePoint) {
        const bounds = new maplibregl.LngLatBounds(
          [Math.min(pickup!.lng, drop!.lng), Math.min(pickup!.lat, drop!.lat)],
          [Math.max(pickup!.lng, drop!.lng), Math.max(pickup!.lat, drop!.lat)]
        )
        map.fitBounds(bounds, {
          padding: { top: 50, bottom: 50, left: 50, right: 50 },
          maxZoom: 15,
          duration: 700,
        })
      } else if (hasPickup) {
        map.flyTo({ center: [pickup!.lng, pickup!.lat], zoom: 15, duration: 700 })
      } else if (hasDrop) {
        map.flyTo({ center: [drop!.lng, drop!.lat], zoom: 15, duration: 700 })
      } else if (selectedCity) {
        getCityGeoRegion(selectedCity, selectedState).then((reg) => {
          if (reg && mapRef.current) {
            mapRef.current.flyTo({ center: [reg.lng, reg.lat], zoom: reg.zoom, duration: 700 })
          }
        })
      } else if (selectedState) {
        const reg = getStateGeoRegion(selectedState)
        if (reg) {
          map.flyTo({ center: [reg.lng, reg.lat], zoom: reg.zoom, duration: 700 })
        }
      } else {
        map.flyTo({
          center: [INDIA_COUNTRY_CENTER.lng, INDIA_COUNTRY_CENTER.lat],
          zoom: INDIA_COUNTRY_CENTER.zoom,
          duration: 700,
        })
      }
    },
    [hasPickup, hasDrop, isSamePoint, pickup, drop, selectedCity, selectedState]
  )

  // Initialize MapLibre Map (Stage 0)
  useEffect(() => {
    if (!mapContainerRef.current) return
    ensureMapLibreReady()

    // Decide initial center based on available selections
    let initialCenter: [number, number] = [INDIA_COUNTRY_CENTER.lng, INDIA_COUNTRY_CENTER.lat]
    let initialZoom = INDIA_COUNTRY_CENTER.zoom

    if (hasPickup) {
      initialCenter = [pickup!.lng, pickup!.lat]
      initialZoom = 15
    } else if (selectedState) {
      const reg = getStateGeoRegion(selectedState)
      if (reg) {
        initialCenter = [reg.lng, reg.lat]
        initialZoom = reg.zoom
      }
    }

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: MAP_TILE_URLS && MAP_TILE_URLS.length > 0 ? MAP_TILE_URLS : [MAP_TILE_URL],
            tileSize: 256,
            attribution: MAP_TILE_ATTRIBUTION,
          },
        },
        layers: [
          {
            id: 'osm-layer',
            type: 'raster',
            source: 'osm',
          },
        ],
      },
      center: initialCenter,
      zoom: initialZoom,
      attributionControl: { compact: true },
    })

    mapRef.current = map

    const timer = setTimeout(() => {
      map.resize()
    }, 200)
    const timer2 = setTimeout(() => {
      map.resize()
    }, 500)

    return () => {
      clearTimeout(timer)
      clearTimeout(timer2)
      map.remove()
      mapRef.current = null
      pickupMarkerRef.current = null
      dropMarkerRef.current = null
    }
  }, [])

  // Stage 1: Focus map when State changes (and no pickup/drop is selected yet)
  useEffect(() => {
    const map = mapRef.current
    if (!map || hasPickup || hasDrop) return

    if (selectedState && !selectedCity) {
      const region = getStateGeoRegion(selectedState)
      if (region) {
        map.flyTo({
          center: [region.lng, region.lat],
          zoom: region.zoom,
          duration: 800,
        })
      }
    } else if (!selectedState && !selectedCity) {
      map.flyTo({
        center: [INDIA_COUNTRY_CENTER.lng, INDIA_COUNTRY_CENTER.lat],
        zoom: INDIA_COUNTRY_CENTER.zoom,
        duration: 800,
      })
    }
  }, [selectedState, selectedCity, hasPickup, hasDrop])

  // Stage 2: Focus map when City changes (and no pickup/drop is selected yet)
  useEffect(() => {
    const map = mapRef.current
    if (!map || hasPickup || hasDrop) return

    if (selectedCity) {
      getCityGeoRegion(selectedCity, selectedState).then((region) => {
        if (region && mapRef.current) {
          mapRef.current.flyTo({
            center: [region.lng, region.lat],
            zoom: region.zoom,
            duration: 800,
          })
        }
      })
    }
  }, [selectedCity, selectedState, hasPickup, hasDrop])

  // Stage 3: Sync Pickup Marker when user selects a valid pickup address
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!hasPickup) {
      if (pickupMarkerRef.current) {
        pickupMarkerRef.current.remove()
        pickupMarkerRef.current = null
      }
      return
    }

    const lngLat: [number, number] = [pickup!.lng, pickup!.lat]

    if (!pickupMarkerRef.current) {
      const el = createMarkerElement('pickup')
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat(lngLat)
        .addTo(map)

      marker.on('dragend', async () => {
        const pos = marker.getLngLat()
        setIsReverseGeocoding(true)
        const addr = await reverseGeocodeCoord(pos.lat, pos.lng)
        setIsReverseGeocoding(false)
        if (onPickupChange) {
          onPickupChange({
            lat: pos.lat,
            lng: pos.lng,
            address: addr,
            landmark: pickup?.landmark || '',
          })
        }
      })

      pickupMarkerRef.current = marker

      // Center on pickup if no drop yet
      if (!hasDrop) {
        map.flyTo({ center: lngLat, zoom: 15, duration: 700 })
      }
    } else {
      pickupMarkerRef.current.setLngLat(lngLat)
      if (!hasDrop) {
        map.flyTo({ center: lngLat, zoom: 15, duration: 700 })
      }
    }
  }, [hasPickup, hasDrop, pickup?.lat, pickup?.lng, onPickupChange])

  // Stage 4: Sync Drop-off Marker when user selects a valid drop-off address
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!shouldShowDropMarker) {
      if (dropMarkerRef.current) {
        dropMarkerRef.current.remove()
        dropMarkerRef.current = null
      }
      return
    }

    const lngLat: [number, number] = [drop!.lng, drop!.lat]

    if (!dropMarkerRef.current) {
      const el = createMarkerElement('drop')
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat(lngLat)
        .addTo(map)

      marker.on('dragend', async () => {
        const pos = marker.getLngLat()
        setIsReverseGeocoding(true)
        const addr = await reverseGeocodeCoord(pos.lat, pos.lng)
        setIsReverseGeocoding(false)
        if (onDropChange) {
          onDropChange({
            lat: pos.lat,
            lng: pos.lng,
            address: addr,
            landmark: drop?.landmark || '',
          })
        }
      })

      dropMarkerRef.current = marker
    } else {
      dropMarkerRef.current.setLngLat(lngLat)
    }
  }, [shouldShowDropMarker, drop?.lat, drop?.lng, onDropChange])

  // Stage 4 (cont.): Fetch driving route and draw on Map when both points exist
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (hasPickup && hasDrop && !isSamePoint) {
      let isMounted = true
      setIsLoadingRoute(true)

      fetchRoute(pickup!.lat, pickup!.lng, drop!.lat, drop!.lng)
        .then((route) => {
          if (!isMounted) return
          setIsLoadingRoute(false)

          let coordinates: [number, number][] = []
          if (route && route.geometry && route.geometry.length > 0) {
            setRouteInfo(route)
            coordinates = route.geometry
          } else {
            setRouteInfo(null)
            coordinates = [
              [pickup!.lng, pickup!.lat],
              [drop!.lng, drop!.lat],
            ]
          }

          const geojson: any = {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates,
            },
          }

          const applyRouteLayers = () => {
            if (!map.isStyleLoaded()) return

            if (map.getSource('trip-route')) {
              ;(map.getSource('trip-route') as maplibregl.GeoJSONSource).setData(geojson)
            } else {
              map.addSource('trip-route', { type: 'geojson', data: geojson })

              map.addLayer({
                id: 'trip-route-casing',
                type: 'line',
                source: 'trip-route',
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: {
                  'line-color': '#ffffff',
                  'line-width': 7,
                  'line-opacity': 0.85,
                },
              })

              map.addLayer({
                id: 'trip-route-layer',
                type: 'line',
                source: 'trip-route',
                layout: { 'line-join': 'round', 'line-cap': 'round' },
                paint: {
                  'line-color': '#182b13',
                  'line-width': 4.5,
                  'line-opacity': 0.95,
                },
              })
            }

            fitMapBounds(coordinates)
          }

          if (map.isStyleLoaded()) {
            applyRouteLayers()
          } else {
            map.once('load', applyRouteLayers)
          }
        })
        .catch(() => {
          if (!isMounted) return
          setIsLoadingRoute(false)
        })

      return () => {
        isMounted = false
      }
    } else {
      // Clear route line if only one location or points are identical
      setRouteInfo(null)
      setIsLoadingRoute(false)

      const clearRoute = () => {
        if (!map.isStyleLoaded()) return
        if (map.getLayer('trip-route-layer')) map.removeLayer('trip-route-layer')
        if (map.getLayer('trip-route-casing')) map.removeLayer('trip-route-casing')
        if (map.getSource('trip-route')) map.removeSource('trip-route')
      }

      if (map.isStyleLoaded()) {
        clearRoute()
        if (hasPickup) fitMapBounds()
      } else {
        map.once('load', () => {
          clearRoute()
          if (hasPickup) fitMapBounds()
        })
      }
    }
  }, [hasPickup, hasDrop, isSamePoint, pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, fitMapBounds])

  // Computed fallback distance
  const fallbackKm =
    hasPickup && hasDrop && !isSamePoint
      ? haversineDistanceKm(pickup!.lat, pickup!.lng, drop!.lat, drop!.lng)
      : null

  const displayDistance = routeInfo
    ? formatRouteDistance(routeInfo.distanceM)
    : fallbackKm !== null
      ? `${fallbackKm} km`
      : null

  const displayDuration = routeInfo
    ? formatDuration(routeInfo.durationS)
    : fallbackKm !== null
      ? `~${formatDuration(estimateFallbackDurationSeconds(fallbackKm))}`
      : null

  // Contextual helper status label
  const statusLabel = hasPickup && hasDrop
    ? 'Route Active'
    : hasPickup
      ? 'Pickup Set • Select Drop-off'
      : selectedCity
        ? `Focusing on ${selectedCity}`
        : selectedState
          ? `Focusing on ${selectedState}`
          : 'Select State & City to begin'

  return (
    <div className={`glass !p-3 space-y-2 mt-1 rounded-2xl ${className}`}>
      {/* Map Header & Route Stats */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <Route size={15} className="text-[#84cc16] shrink-0" />
          <span className="text-xs font-bold text-[#142216]">Trip Route Preview</span>
          <span className="text-[10px] text-[#526353] truncate hidden sm:inline">
            • {statusLabel}
          </span>
          {isLoadingRoute && (
            <span className="text-[10px] text-[#526353] flex items-center gap-1 animate-pulse">
              • calculating route…
            </span>
          )}
          {isReverseGeocoding && (
            <span className="text-[10px] text-[#84cc16] flex items-center gap-1 animate-pulse">
              • updating address…
            </span>
          )}
        </div>

        {/* Re-center / Fit bounds button */}
        <button
          type="button"
          onClick={() => fitMapBounds(routeInfo?.geometry)}
          title="Fit view to current selection"
          className="text-xs font-bold text-[#2b3e02] hover:text-[#15220f] flex items-center gap-1 cursor-pointer bg-white/70 px-2.5 py-1 rounded-full border border-white/80 shadow-xs hover:bg-white transition-all shrink-0"
        >
          <Maximize2 size={12} className="text-[#84cc16]" />
          <span className="text-[11px]">Fit View</span>
        </button>
      </div>

      {/* Main Interactive Map Canvas */}
      <div className="relative rounded-2xl overflow-hidden border border-white/90 shadow-inner h-60 sm:h-72 w-full bg-[#e8f0e5]">
        <div ref={mapContainerRef} className="h-full w-full z-0" />

        {/* Helper overlay pill when locations are placed */}
        {hasPickup && (
          <div className="absolute top-2.5 left-2.5 z-10 pointer-events-none flex flex-col gap-1">
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md text-[#15220f] shadow-sm border border-white flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#84cc16]" />
              <span>P: Pickup</span>
              {shouldShowDropMarker && (
                <>
                  <span className="text-gray-300">|</span>
                  <span className="w-2 h-2 rounded-full bg-[#f43f5e]" />
                  <span>D: Drop-off</span>
                </>
              )}
            </span>
            <span className="text-[9px] text-[#526353] px-2 py-0.5 rounded-md bg-white/80 backdrop-blur-xs shadow-2xs w-fit">
              Drag P or D pin to adjust
            </span>
          </div>
        )}

        {/* Compass / State focus overlay when no pins are selected yet */}
        {!hasPickup && (selectedCity || selectedState) && (
          <div className="absolute top-2.5 left-2.5 z-10 pointer-events-none">
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md text-[#15220f] shadow-sm border border-white flex items-center gap-1.5">
              <Compass size={12} className="text-[#84cc16]" />
              <span>{selectedCity ? `${selectedCity}, ${selectedState}` : selectedState}</span>
            </span>
          </div>
        )}

        {/* Local Round Trip banner overlay if drop returns to pickup */}
        {isRoundTrip && hasPickup && !shouldShowDropMarker && (
          <div className="absolute bottom-2.5 left-2.5 z-10 pointer-events-none">
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#daf83c]/90 text-[#15220f] shadow-sm border border-white flex items-center gap-1 backdrop-blur-xs">
              <RotateCcw size={11} className="text-[#2b3e02]" />
              12h Duty: Returns to Pickup point
            </span>
          </div>
        )}
      </div>

      {/* Route Distance & Driving Duration Footer Pill */}
      {displayDistance && (
        <div className="flex items-center justify-between px-2 pt-1 text-xs bg-white/50 rounded-xl py-1.5 border border-white/70">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-[#526353]">
              <MapPin size={13} className="text-[#84cc16]" />
              <span className="text-[11px] font-medium">Estimated Drive:</span>
            </div>
            <span className="font-extrabold text-sm text-[#142216]">
              {displayDistance}
            </span>
            {displayDuration && (
              <span className="text-xs text-[#526353] font-semibold">
                ({displayDuration})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-[10px] font-bold">
            <span className="text-[#2b3e02] flex items-center gap-1 bg-[#daf83c]/60 px-2 py-0.5 rounded-md">
              <span className="w-1.5 h-1.5 rounded-full bg-[#84cc16]" />
              Live Route
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
