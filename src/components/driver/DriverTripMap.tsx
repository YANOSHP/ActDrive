import { useEffect, useRef, useState, useCallback } from 'react'
import * as maplibregl from 'maplibre-gl'
import { ensureMapLibreReady } from '@/lib/initMapLibre'
import { Navigation, Compass, Sparkles, ExternalLink, MapPin } from 'lucide-react'
import { LocationPoint, TripType } from '@/types'
import { MAP_TILE_URL, MAP_TILE_URLS, MAP_TILE_ATTRIBUTION, DEFAULT_MAP_CENTER } from '@/config/maps'
import { fetchRoute, formatDuration, formatRouteDistance, RouteResult } from '@/lib/routing'
import { haversineDistanceM, formatDistance } from '@/lib/haversine'

export interface DriverTripMapProps {
  driverLat: number | null
  driverLng: number | null
  driverAccuracy?: number | null
  driverHeading?: number | null
  pickup: LocationPoint
  drop?: LocationPoint | null
  tripType: TripType
  status: string
  className?: string
  focusTrigger?: number
  externalMapsUrl?: string
}

function createDriverMarkerElement(heading?: number | null): HTMLElement {
  const el = document.createElement('div')
  el.className = 'driver-gps-marker'
  el.style.cssText = `
    width: 32px;
    height: 32px;
    border-radius: 9999px;
    background: #15220f;
    border: 3px solid #daf83c;
    box-shadow: 0 4px 16px rgba(21, 34, 15, 0.4), inset 0 1px 1px #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.3s ease;
  `
  const arrow = document.createElement('div')
  arrow.style.cssText = `
    width: 0;
    height: 0;
    border-left: 5px solid transparent;
    border-right: 5px solid transparent;
    border-bottom: 9px solid #daf83c;
    transform: rotate(${heading || 0}deg);
    transition: transform 0.3s ease;
  `
  el.appendChild(arrow)
  return el
}

function createPointMarkerElement(type: 'pickup' | 'destination'): HTMLElement {
  const isPickup = type === 'pickup'
  const bg = isPickup ? '#daf83c' : '#f43f5e'
  const shadow = isPickup ? 'rgba(185, 230, 25, 0.5)' : 'rgba(244, 63, 94, 0.45)'

  const el = document.createElement('div')
  el.style.cssText = `
    width: 28px;
    height: 28px;
    border-radius: 9999px;
    background: ${bg};
    border: 2.5px solid #ffffff;
    box-shadow: 0 4px 14px ${shadow}, inset 0 2px 2px #fff;
    display: flex;
    align-items: center;
    justify-content: center;
  `
  const inner = document.createElement('div')
  inner.style.cssText = 'width: 8px; height: 8px; border-radius: 9999px; background: #15220f;'
  el.appendChild(inner)
  return el
}

export function DriverTripMap({
  driverLat,
  driverLng,
  driverHeading,
  pickup,
  drop,
  tripType,
  status,
  className = '',
  focusTrigger,
  externalMapsUrl,
}: DriverTripMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const driverMarkerRef = useRef<maplibregl.Marker | null>(null)
  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null)
  const dropMarkerRef = useRef<maplibregl.Marker | null>(null)
  const lastRouteFetchRef = useRef<{ lat: number; lng: number; time: number } | null>(null)

  const [followDriver, setFollowDriver] = useState(true)
  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null)
  const [isExpanded, setIsExpanded] = useState(true)

  const isTripInProgress = ['started', 'complete_pending'].includes(status)
  const targetPoint = isTripInProgress ? (drop || pickup) : pickup

  const hasValidDriver = driverLat != null && driverLng != null && (driverLat !== 0 || driverLng !== 0)
  const hasValidPickup = pickup && pickup.lat != null && pickup.lng != null && (pickup.lat !== 0 || pickup.lng !== 0)
  const hasValidDrop = drop && drop.lat != null && drop.lng != null && (drop.lat !== 0 || drop.lng !== 0)

  // Center fit bounds helper
  const handleFitAll = useCallback(() => {
    const map = mapRef.current
    if (!map) return

    const bounds = new maplibregl.LngLatBounds()
    let pointsAdded = 0

    if (hasValidPickup) {
      bounds.extend([pickup.lng, pickup.lat])
      pointsAdded++
    }
    if (hasValidDrop && isTripInProgress) {
      bounds.extend([drop.lng, drop.lat])
      pointsAdded++
    }
    if (hasValidDriver) {
      bounds.extend([driverLng, driverLat])
      pointsAdded++
    }

    if (pointsAdded > 1) {
      map.fitBounds(bounds, { padding: 50, duration: 800 })
      setFollowDriver(false)
    } else if (hasValidDriver) {
      map.easeTo({ center: [driverLng, driverLat], zoom: 15, duration: 800 })
    }
  }, [hasValidDriver, hasValidPickup, hasValidDrop, isTripInProgress, driverLat, driverLng, pickup, drop])

  // Initialize MapLibre
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    ensureMapLibreReady()

    const initialLng = hasValidDriver
      ? driverLng!
      : hasValidPickup
      ? pickup.lng
      : DEFAULT_MAP_CENTER[1]
    const initialLat = hasValidDriver
      ? driverLat!
      : hasValidPickup
      ? pickup.lat
      : DEFAULT_MAP_CENTER[0]

    const map = new maplibregl.Map({
      container: containerRef.current,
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
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
      },
      center: [initialLng, initialLat],
      zoom: 14,
    })

    map.on('dragstart', () => {
      setFollowDriver(false)
    })

    // Add pickup pin if valid
    if (hasValidPickup) {
      const pEl = createPointMarkerElement('pickup')
      pickupMarkerRef.current = new maplibregl.Marker({ element: pEl })
        .setLngLat([pickup.lng, pickup.lat])
        .addTo(map)
    }

    // Add drop pin if valid
    if (hasValidDrop) {
      const dEl = createPointMarkerElement('destination')
      dropMarkerRef.current = new maplibregl.Marker({ element: dEl })
        .setLngLat([drop.lng, drop.lat])
        .addTo(map)
    }

    // Add initial driver marker if valid
    if (hasValidDriver) {
      const dEl = createDriverMarkerElement(driverHeading)
      driverMarkerRef.current = new maplibregl.Marker({ element: dEl })
        .setLngLat([driverLng!, driverLat!])
        .addTo(map)
    }

    mapRef.current = map

    setTimeout(() => {
      map.resize()
      if (hasValidDriver && hasValidPickup) {
        handleFitAll()
      }
    }, 250)

    return () => {
      map.remove()
      mapRef.current = null
      driverMarkerRef.current = null
      pickupMarkerRef.current = null
      dropMarkerRef.current = null
    }
  }, [hasValidPickup, hasValidDrop])

  // React to focus trigger (when driver clicks "Get Directions" / "View In-App Route")
  useEffect(() => {
    if (focusTrigger && focusTrigger > 0) {
      setIsExpanded(true)
      setFollowDriver(true)
      const map = mapRef.current
      if (map) {
        setTimeout(() => {
          map.resize()
          if (hasValidDriver) {
            map.easeTo({ center: [driverLng!, driverLat!], zoom: 15, duration: 800 })
          } else {
            handleFitAll()
          }
        }, 100)
      }
    }
  }, [focusTrigger, hasValidDriver, driverLat, driverLng, handleFitAll])

  // Update driver GPS marker & center
  useEffect(() => {
    const map = mapRef.current
    if (!map || !hasValidDriver) return

    if (!driverMarkerRef.current) {
      const dEl = createDriverMarkerElement(driverHeading)
      driverMarkerRef.current = new maplibregl.Marker({ element: dEl })
        .setLngLat([driverLng!, driverLat!])
        .addTo(map)
    } else {
      driverMarkerRef.current.setLngLat([driverLng!, driverLat!])
      const arrow = driverMarkerRef.current.getElement().querySelector('div')
      if (arrow) {
        arrow.style.transform = `rotate(${driverHeading || 0}deg)`
      }
    }

    if (followDriver) {
      map.easeTo({ center: [driverLng!, driverLat!], duration: 800 })
    }
  }, [hasValidDriver, driverLat, driverLng, driverHeading, followDriver])

  // Fetch routing polyline with throttling to prevent rate limiting
  const updateRoute = useCallback(async () => {
    const map = mapRef.current
    if (!map) return

    // Origin: Driver GPS if available, else pickup
    const fromLat = hasValidDriver ? driverLat! : hasValidPickup ? pickup.lat : null
    const fromLng = hasValidDriver ? driverLng! : hasValidPickup ? pickup.lng : null

    // Destination: targetPoint (pickup before ride starts, drop once ride starts)
    const toLat = targetPoint?.lat && targetPoint.lat !== 0 ? targetPoint.lat : null
    const toLng = targetPoint?.lng && targetPoint.lng !== 0 ? targetPoint.lng : null

    if (fromLat == null || fromLng == null || toLat == null || toLng == null) return
    if (fromLat === toLat && fromLng === toLng) return

    // Throttle: Skip if less than 30 metres moved and less than 15s elapsed
    const now = Date.now()
    if (lastRouteFetchRef.current) {
      const distFromLast = haversineDistanceM(
        fromLat,
        fromLng,
        lastRouteFetchRef.current.lat,
        lastRouteFetchRef.current.lng,
      )
      const elapsed = now - lastRouteFetchRef.current.time
      if (distFromLast < 30 && elapsed < 15000) {
        return
      }
    }

    lastRouteFetchRef.current = { lat: fromLat, lng: fromLng, time: now }

    const route = await fetchRoute(fromLat, fromLng, toLat, toLng)
    if (!route) return
    setRouteInfo(route)

    const geojsonData: any = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: route.geometry,
      },
    }

    const applyRoute = () => {
      if (!map.isStyleLoaded()) return
      if (map.getSource('driver-route')) {
        ;(map.getSource('driver-route') as maplibregl.GeoJSONSource).setData(geojsonData)
      } else {
        map.addSource('driver-route', { type: 'geojson', data: geojsonData })
        map.addLayer({
          id: 'driver-route-layer',
          type: 'line',
          source: 'driver-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#15220f',
            'line-width': 4.5,
            'line-dasharray': [2, 1],
            'line-opacity': 0.85,
          },
        })
      }
    }

    if (map.isStyleLoaded()) {
      applyRoute()
    } else {
      map.once('load', applyRoute)
    }
  }, [hasValidDriver, hasValidPickup, driverLat, driverLng, pickup, targetPoint])

  useEffect(() => {
    updateRoute()
  }, [updateRoute])

  // Live straight-line distance fallback
  const directDistanceM =
    hasValidDriver && targetPoint?.lat && targetPoint.lat !== 0
      ? haversineDistanceM(driverLat!, driverLng!, targetPoint.lat, targetPoint.lng)
      : null

  return (
    <div className={`glass overflow-hidden rounded-3xl border border-white/80 p-3 shadow-lg ${className}`}>
      {/* Header bar */}
      <div className="flex items-center justify-between mb-2 px-1">
        <div className="flex items-center gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-[#84cc16] animate-pulse" />
          <span className="text-xs font-black text-[#15220f] uppercase tracking-wider">
            {isTripInProgress ? 'Trip Navigation' : 'Pickup Route'}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 font-bold text-slate-700">
            Live In-App Map
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !isExpanded
            setIsExpanded(next)
            if (next && mapRef.current) {
              setTimeout(() => mapRef.current?.resize(), 200)
            }
          }}
          className="text-xs font-bold text-[#2b3e02] hover:underline cursor-pointer flex items-center gap-1"
        >
          <Sparkles size={11} className="text-[#84cc16]" />
          <span>{isExpanded ? 'Collapse Map' : 'Show Map'}</span>
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-2">
          <div className="relative rounded-2xl overflow-hidden border border-white/90 shadow-inner h-64 w-full">
            <div ref={containerRef} className="h-full w-full z-0" />

            {/* Top Info Pill */}
            <div className="absolute top-2 left-2 z-10 pointer-events-none">
              <div className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-white/95 backdrop-blur-md text-[#15220f] shadow-md border border-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                <span>
                  {routeInfo
                    ? `${formatRouteDistance(routeInfo.distanceM)} (${formatDuration(routeInfo.durationS)})`
                    : directDistanceM !== null
                    ? `${formatDistance(directDistanceM)} away`
                    : 'Locating route...'}
                </span>
              </div>
            </div>

            {/* Map Controls */}
            <div className="absolute bottom-2 right-2 z-10 flex flex-col gap-1.5">
              {/* Follow Driver Toggle */}
              <button
                type="button"
                onClick={() => {
                  setFollowDriver(!followDriver)
                  if (!followDriver && hasValidDriver && mapRef.current) {
                    mapRef.current.easeTo({ center: [driverLng!, driverLat!], zoom: 15 })
                  }
                }}
                title={followDriver ? 'Following Driver' : 'Free Pan Mode'}
                className={`w-9 h-9 rounded-full shadow-md flex items-center justify-center transition-all ${
                  followDriver
                    ? 'bg-[#15220f] text-[#daf83c]'
                    : 'bg-white/95 text-slate-700 hover:bg-white'
                }`}
              >
                <Navigation size={15} />
              </button>

              {/* Fit All Bounds */}
              <button
                type="button"
                onClick={handleFitAll}
                title="Fit Full Route"
                className="w-9 h-9 rounded-full bg-white/95 text-slate-700 hover:bg-white shadow-md flex items-center justify-center"
              >
                <Compass size={15} />
              </button>
            </div>
          </div>

          {/* Quick legend & external fallback link */}
          <div className="flex items-center justify-between text-[11px] px-1 text-[#526353]">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#daf83c] border border-black/20" />
                <span className="font-medium text-[#142216]">Pickup</span>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#f43f5e] border border-black/20" />
                <span className="font-medium text-[#142216]">Destination</span>
              </div>
            </div>

            {externalMapsUrl && (
              <a
                href={externalMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[10px] text-emerald-800 hover:text-emerald-950 font-bold inline-flex items-center gap-1 cursor-pointer underline"
              >
                <span>Google Maps voice nav</span>
                <ExternalLink size={10} />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
