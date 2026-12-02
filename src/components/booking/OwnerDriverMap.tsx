import { useEffect, useRef, useState, useCallback } from 'react'
import * as maplibregl from 'maplibre-gl'
import { ensureMapLibreReady } from '@/lib/initMapLibre'
import { Navigation, Compass, Sparkles } from 'lucide-react'
import { LocationPoint } from '@/types'
import { MAP_TILE_URL, MAP_TILE_URLS, MAP_TILE_ATTRIBUTION } from '@/config/maps'
import { useDriverLocation } from '@/hooks/useDriverLocation'
import { fetchRoute, formatDuration, formatRouteDistance, RouteResult } from '@/lib/routing'
import { haversineDistanceM, formatDistance } from '@/lib/haversine'

export interface OwnerDriverMapProps {
  bookingId: string
  driverId?: string | null
  pickup: LocationPoint
  drop?: LocationPoint | null
  status: string
  className?: string
}

function createCarMarkerElement(): HTMLElement {
  const el = document.createElement('div')
  el.className = 'owner-driver-car-marker'
  el.style.cssText = `
    width: 34px;
    height: 34px;
    border-radius: 9999px;
    background: #15220f;
    border: 3px solid #daf83c;
    box-shadow: 0 4px 18px rgba(21, 34, 15, 0.45), inset 0 1px 1px #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    cursor: pointer;
    transition: transform 0.4s ease;
  `
  el.innerHTML = '🚗'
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

export function OwnerDriverMap({
  bookingId,
  driverId,
  pickup,
  drop,
  status,
  className = '',
}: OwnerDriverMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const driverMarkerRef = useRef<maplibregl.Marker | null>(null)
  const pickupMarkerRef = useRef<maplibregl.Marker | null>(null)
  const dropMarkerRef = useRef<maplibregl.Marker | null>(null)

  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null)
  const [isExpanded, setIsExpanded] = useState(true)

  // Live driver location from Supabase Realtime
  const { driverLocation } = useDriverLocation(bookingId, driverId)

  const isTripStarted = ['started', 'complete_pending'].includes(status)
  const targetPoint = isTripStarted ? (drop || pickup) : pickup

  // Initialize MapLibre
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    ensureMapLibreReady()

    const initialLng = pickup.lng
    const initialLat = pickup.lat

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

    // Add pickup pin
    const pEl = createPointMarkerElement('pickup')
    pickupMarkerRef.current = new maplibregl.Marker({ element: pEl })
      .setLngLat([pickup.lng, pickup.lat])
      .addTo(map)

    // Add drop pin if available
    if (drop && drop.lat && drop.lng) {
      const dEl = createPointMarkerElement('destination')
      dropMarkerRef.current = new maplibregl.Marker({ element: dEl })
        .setLngLat([drop.lng, drop.lat])
        .addTo(map)
    }

    mapRef.current = map

    setTimeout(() => {
      map.resize()
    }, 250)

    return () => {
      map.remove()
      mapRef.current = null
      driverMarkerRef.current = null
      pickupMarkerRef.current = null
      dropMarkerRef.current = null
    }
  }, [pickup.lat, pickup.lng, drop])

  // Move driver marker smoothly when driverLocation changes (Realtime)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !driverLocation) return

    if (!driverMarkerRef.current) {
      const el = createCarMarkerElement()
      driverMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([driverLocation.lng, driverLocation.lat])
        .addTo(map)
    } else {
      driverMarkerRef.current.setLngLat([driverLocation.lng, driverLocation.lat])
    }
  }, [driverLocation])

  // Fetch routing polyline between driver and current target
  const updateRoute = useCallback(async () => {
    const map = mapRef.current
    if (!map) return

    const fromLng = driverLocation ? driverLocation.lng : pickup.lng
    const fromLat = driverLocation ? driverLocation.lat : pickup.lat
    const toLng = targetPoint ? targetPoint.lng : pickup.lng
    const toLat = targetPoint ? targetPoint.lat : pickup.lat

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
      if (map.getSource('live-route')) {
        ;(map.getSource('live-route') as maplibregl.GeoJSONSource).setData(geojsonData)
      } else {
        map.addSource('live-route', { type: 'geojson', data: geojsonData })
        map.addLayer({
          id: 'live-route-layer',
          type: 'line',
          source: 'live-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#15220f',
            'line-width': 4,
            'line-dasharray': [2, 1],
            'line-opacity': 0.8,
          },
        })
      }
    }

    if (map.isStyleLoaded()) {
      applyRoute()
    } else {
      map.once('load', applyRoute)
    }
  }, [driverLocation, targetPoint, pickup])

  useEffect(() => {
    updateRoute()
  }, [updateRoute])

  const handleFitAll = () => {
    const map = mapRef.current
    if (!map) return

    const bounds = new maplibregl.LngLatBounds()
    bounds.extend([pickup.lng, pickup.lat])
    if (drop && drop.lng) bounds.extend([drop.lng, drop.lat])
    if (driverLocation) bounds.extend([driverLocation.lng, driverLocation.lat])

    map.fitBounds(bounds, { padding: 45, duration: 800 })
  }

  const directDistanceM =
    driverLocation && targetPoint
      ? haversineDistanceM(driverLocation.lat, driverLocation.lng, targetPoint.lat, targetPoint.lng)
      : null

  return (
    <div className={`glass overflow-hidden rounded-3xl border border-white/80 p-3 shadow-lg ${className}`}>
      {/* Header bar */}
      <div className="flex items-center justify-between mb-2 px-1">
        <div className="flex items-center gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-[#84cc16] animate-pulse" />
          <span className="text-xs font-black text-[#15220f] uppercase tracking-wider">
            {isTripStarted ? 'Live Trip Tracking' : 'Driver On The Way'}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 font-bold text-slate-700">
            Live GPS
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="text-xs font-bold text-[#2b3e02] hover:underline cursor-pointer flex items-center gap-1"
        >
          <Sparkles size={11} className="text-[#84cc16]" />
          <span>{isExpanded ? 'Collapse' : 'View Live Map'}</span>
        </button>
      </div>

      {isExpanded && (
        <div className="relative rounded-2xl overflow-hidden border border-white/90 shadow-inner h-56 w-full">
          <div ref={containerRef} className="h-full w-full z-0" />

          {/* Top Status Pill */}
          <div className="absolute top-2 left-2 z-10 pointer-events-none">
            <div className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-white/95 backdrop-blur-md text-[#15220f] shadow-md border border-white flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span>
                {routeInfo
                  ? `ETA: ${formatDuration(routeInfo.durationS)} (${formatRouteDistance(routeInfo.distanceM)})`
                  : directDistanceM !== null
                  ? `${formatDistance(directDistanceM)} away`
                  : 'Tracking driver GPS...'}
              </span>
            </div>
          </div>

          {/* Fit Bounds Control */}
          <button
            type="button"
            onClick={handleFitAll}
            title="Fit Full Route"
            className="absolute bottom-2 right-2 z-10 w-9 h-9 rounded-full bg-white/95 text-slate-700 hover:bg-white shadow-md flex items-center justify-center"
          >
            <Compass size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

