import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { MapPin, Navigation, Search, Check, AlertCircle, Sparkles } from 'lucide-react'
import toast from 'react-hot-toast'
import { LocationPoint } from '@/types'

interface MapLocationPickerProps {
  label: string
  location: LocationPoint | null
  onChange: (loc: LocationPoint) => void
  placeholder?: string
  color?: 'brand' | 'accent' | 'rose'
  routeDestination?: LocationPoint | null // If provided, shows route line
  isReturnToPickup?: boolean
}

// Calculate distance in km between two lat/lng points (Haversine formula)
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371 // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 10) / 10
}

export function MapLocationPicker({
  label,
  location,
  onChange,
  placeholder = 'Search address or tap map…',
  color = 'brand',
  routeDestination,
  isReturnToPickup = false,
}: MapLocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)
  const destMarkerRef = useRef<L.Marker | null>(null)
  const polylineRef = useRef<L.Polyline | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [addressInput, setAddressInput] = useState(location?.address || '')
  const [landmarkInput, setLandmarkInput] = useState(location?.landmark || '')
  const [isLocating, setIsLocating] = useState(false)
  const [isGeocoding, setIsGeocoding] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [distanceKm, setDistanceKm] = useState<number | null>(null)

  // Default coordinate (Mumbai center)
  const defaultLat = location?.lat || 19.076
  const defaultLng = location?.lng || 72.8777

  // Update address when prop changes
  useEffect(() => {
    if (location?.address && location.address !== addressInput) {
      setAddressInput(location.address)
    }
    if (location?.landmark && location.landmark !== landmarkInput) {
      setLandmarkInput(location.landmark)
    }
  }, [location])

  // Calculate distance if destination is available
  useEffect(() => {
    if (location && routeDestination && !isReturnToPickup) {
      const d = calculateDistanceKm(
        location.lat,
        location.lng,
        routeDestination.lat,
        routeDestination.lng
      )
      setDistanceKm(d)
    } else {
      setDistanceKm(null)
    }
  }, [location, routeDestination, isReturnToPickup])

  // Custom liquid gel pin icon
  const createLiquidPin = (type: 'pickup' | 'drop') => {
    const isPickup = type === 'pickup'
    const bg = isPickup ? '#daf83c' : '#f43f5e'
    const border = '#ffffff'
    const shadow = isPickup
      ? 'rgba(185, 230, 25, 0.5)'
      : 'rgba(244, 63, 94, 0.45)'

    return L.divIcon({
      className: 'custom-liquid-pin',
      html: `
        <div style="
          width: 30px;
          height: 30px;
          border-radius: 9999px;
          background: ${bg};
          border: 2.5px solid ${border};
          box-shadow: 0 4px 14px ${shadow}, inset 0 2px 2px #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          transform: translate(-15px, -15px);
        ">
          <div style="width: 8px; height: 8px; border-radius: 9999px; background: #15220f;"></div>
        </div>
      `,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    })
  }

  // Reverse geocode coordinate into readable address
  const reverseGeocode = async (lat: number, lng: number) => {
    setIsGeocoding(true)

    // Check if Google Geocoder is available
    if (typeof window !== 'undefined' && (window as any).google?.maps?.Geocoder) {
      try {
        const geocoder = new (window as any).google.maps.Geocoder()
        const res = await geocoder.geocode({ location: { lat, lng } })
        if (res.results && res.results[0]) {
          const addr = res.results[0].formatted_address
          setAddressInput(addr)
          onChange({
            lat,
            lng,
            address: addr,
            landmark: landmarkInput,
          })
          setIsGeocoding(false)
          return
        }
      } catch (e) {
        // Fallback to OSM
      }
    }

    // High quality OpenStreetMap reverse geocoding fallback
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        { headers: { 'Accept-Language': 'en' } }
      )
      const data = await resp.json()
      if (data && data.display_name) {
        // Create concise address
        const parts = [
          data.address?.road || data.address?.suburb,
          data.address?.neighbourhood || data.address?.city_district,
          data.address?.city || data.address?.town || data.address?.state,
        ].filter(Boolean)
        const formatted = parts.length > 0 ? parts.join(', ') : data.display_name
        setAddressInput(formatted)
        onChange({
          lat,
          lng,
          address: formatted,
          landmark: landmarkInput,
        })
      } else {
        const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`
        setAddressInput(fallback)
        onChange({
          lat,
          lng,
          address: fallback,
          landmark: landmarkInput,
        })
      }
    } catch {
      const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`
      setAddressInput(fallback)
      onChange({
        lat,
        lng,
        address: fallback,
        landmark: landmarkInput,
      })
    } finally {
      setIsGeocoding(false)
    }
  }

  // Forward geocode search text
  const searchAddress = async (query: string) => {
    if (!query.trim()) return
    setIsGeocoding(true)

    // Check Google Maps Places
    if (typeof window !== 'undefined' && (window as any).google?.maps?.places) {
      // Autocomplete already handles place selection
    }

    // OSM Nominatim Geocoding fallback
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          query
        )}&limit=1`,
        { headers: { 'Accept-Language': 'en' } }
      )
      const data = await resp.json()
      if (data && data[0]) {
        const lat = parseFloat(data[0].lat)
        const lng = parseFloat(data[0].lon)
        const addr = data[0].display_name
        setAddressInput(addr)
        onChange({
          lat,
          lng,
          address: addr,
          landmark: landmarkInput,
        })
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([lat, lng], 16)
          if (markerRef.current) {
            markerRef.current.setLatLng([lat, lng])
          }
        }
        setShowMap(true)
      } else {
        toast.error('Address not found. Please tap the map to pin.')
      }
    } catch {
      toast.error('Could not search address. Please tap the map to pin.')
    } finally {
      setIsGeocoding(false)
    }
  }

  // Initialize Google Maps Places Autocomplete if key is loaded
  useEffect(() => {
    const googleApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
    if (!googleApiKey || typeof window === 'undefined') return

    if (!(window as any).google?.maps?.places) {
      const script = document.createElement('script')
      script.src = `https://maps.googleapis.com/maps/api/js?key=${googleApiKey}&libraries=places`
      script.async = true
      script.onload = initGoogleAutocomplete
      document.head.appendChild(script)
    } else {
      initGoogleAutocomplete()
    }

    function initGoogleAutocomplete() {
      if (!searchInputRef.current || !(window as any).google?.maps?.places) return
      try {
        const autocomplete = new (window as any).google.maps.places.Autocomplete(
          searchInputRef.current,
          { fields: ['geometry', 'formatted_address', 'name'] }
        )
        autocomplete.addListener('place_changed', () => {
          const place = autocomplete.getPlace()
          if (place.geometry?.location) {
            const lat = place.geometry.location.lat()
            const lng = place.geometry.location.lng()
            const addr = place.formatted_address || place.name || ''
            setAddressInput(addr)
            onChange({
              lat,
              lng,
              address: addr,
              landmark: landmarkInput,
            })
            if (mapInstanceRef.current) {
              mapInstanceRef.current.setView([lat, lng], 16)
              if (markerRef.current) markerRef.current.setLatLng([lat, lng])
            }
            setShowMap(true)
          }
        })
      } catch (e) {
        console.warn('Google autocomplete init failed', e)
      }
    }
  }, [])

  // Initialize or update Leaflet map when `showMap` is true
  useEffect(() => {
    if (!showMap || !mapContainerRef.current) return

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [defaultLat, defaultLng],
        zoom: 15,
        zoomControl: false,
      })

      // Soft luxury OpenStreetMap tile layer
      L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
        {
          attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
          maxZoom: 19,
        }
      ).addTo(map)

      // Add draggable pin
      const marker = L.marker([defaultLat, defaultLng], {
        draggable: true,
        icon: createLiquidPin('pickup'),
      }).addTo(map)

      marker.on('dragend', () => {
        const pos = marker.getLatLng()
        reverseGeocode(pos.lat, pos.lng)
      })

      map.on('click', (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng)
        reverseGeocode(e.latlng.lat, e.latlng.lng)
      })

      mapInstanceRef.current = map
      markerRef.current = marker

      // Small delay to ensure proper rendering inside liquid card
      setTimeout(() => {
        map.invalidateSize()
      }, 200)
    } else {
      if (location) {
        mapInstanceRef.current.setView([location.lat, location.lng], 15)
        markerRef.current?.setLatLng([location.lat, location.lng])
      }
    }

    // Update destination marker & route polyline if available
    if (mapInstanceRef.current && routeDestination && !isReturnToPickup) {
      if (!destMarkerRef.current) {
        destMarkerRef.current = L.marker(
          [routeDestination.lat, routeDestination.lng],
          { icon: createLiquidPin('drop') }
        ).addTo(mapInstanceRef.current)
      } else {
        destMarkerRef.current.setLatLng([
          routeDestination.lat,
          routeDestination.lng,
        ])
      }

      const points: [number, number][] = [
        [location?.lat || defaultLat, location?.lng || defaultLng],
        [routeDestination.lat, routeDestination.lng],
      ]

      if (!polylineRef.current) {
        polylineRef.current = L.polyline(points, {
          color: '#15220f',
          weight: 4,
          dashArray: '8, 8',
          opacity: 0.8,
        }).addTo(mapInstanceRef.current)
      } else {
        polylineRef.current.setLatLngs(points)
      }

      // Fit bounds to show both pins
      mapInstanceRef.current.fitBounds(L.latLngBounds(points), {
        padding: [30, 30],
      })
    } else {
      if (destMarkerRef.current && mapInstanceRef.current) {
        mapInstanceRef.current.removeLayer(destMarkerRef.current)
        destMarkerRef.current = null
      }
      if (polylineRef.current && mapInstanceRef.current) {
        mapInstanceRef.current.removeLayer(polylineRef.current)
        polylineRef.current = null
      }
    }

    return () => {
      // Don't destroy immediately to prevent flickering on toggles
    }
  }, [showMap, location?.lat, location?.lng, routeDestination])

  // GPS Current Location detection
  const handleCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser')
      return
    }

    setIsLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setIsLocating(false)
        setShowMap(true)

        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([lat, lng], 16)
          markerRef.current?.setLatLng([lat, lng])
        }

        reverseGeocode(lat, lng)
        toast.success('Location found!')
      },
      (err) => {
        setIsLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          toast.error('Location permission denied. Please search or tap on map.')
        } else {
          toast.error('Could not detect location. Please search manually.')
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  // Handle landmark change
  const handleLandmarkChange = (val: string) => {
    setLandmarkInput(val)
    if (location) {
      onChange({
        ...location,
        landmark: val,
      })
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between ml-1">
        <label className="input-label !mb-0">{label}</label>
        <button
          type="button"
          onClick={() => setShowMap(!showMap)}
          className="text-xs font-bold text-[#2b3e02] flex items-center gap-1 hover:underline cursor-pointer"
        >
          <Sparkles size={12} className="text-[#84cc16]" />
          <span>{showMap ? 'Hide Map' : 'Adjust on Map'}</span>
        </button>
      </div>

      {/* Main Liquid Capsule Input with embedded GPS & Search */}
      <div className="liquid-capsule-input">
        <div className="liquid-icon-bubble">
          <MapPin size={18} className={color === 'rose' ? 'text-rose-600' : 'text-[#2b3e02]'} />
        </div>

        <input
          ref={searchInputRef}
          type="text"
          className="liquid-inner-input"
          placeholder={placeholder}
          value={addressInput}
          onChange={(e) => {
            setAddressInput(e.target.value)
            if (location) {
              onChange({
                ...location,
                address: e.target.value,
              })
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              searchAddress(addressInput)
            }
          }}
        />

        {/* Action bubble: GPS locator */}
        <button
          type="button"
          onClick={handleCurrentLocation}
          disabled={isLocating}
          title="Use GPS current location"
          className="liquid-bubble-btn !w-8 !h-8 text-[#1d2c1f] hover:bg-white"
        >
          <Navigation
            size={14}
            className={isLocating ? 'animate-spin text-[#84cc16]' : 'text-[#2b3e02]'}
          />
        </button>

        {/* Action bubble: Search button */}
        <button
          type="button"
          onClick={() => searchAddress(addressInput)}
          disabled={isGeocoding}
          className="liquid-bubble-btn !w-8 !h-8 text-[#1d2c1f] hover:bg-white"
        >
          {isGeocoding ? (
            <div className="w-3.5 h-3.5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
          ) : (
            <Search size={14} />
          )}
        </button>
      </div>

      {/* Landmark note input */}
      <div className="px-1">
        <input
          type="text"
          className="w-full text-xs bg-white/50 border border-white/80 rounded-full py-1.5 px-3.5 text-[#142216] placeholder-[#6e806f] outline-none focus:bg-white/80 transition-all"
          placeholder="Add landmark note (e.g., Gate 2, near metro station)..."
          value={landmarkInput}
          onChange={(e) => handleLandmarkChange(e.target.value)}
        />
      </div>

      {/* Embedded Interactive Map Card */}
      {showMap && (
        <div className="glass !p-2 mt-2 animate-in fade-in zoom-in-95 duration-200">
          <div className="relative rounded-2xl overflow-hidden border border-white/90 shadow-inner h-52 w-full">
            <div ref={mapContainerRef} className="h-full w-full z-0" />

            {/* Map overlay helper pill */}
            <div className="absolute top-2 left-2 z-10 pointer-events-none">
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md text-[#15220f] shadow-sm border border-white flex items-center gap-1">
                <MapPin size={10} className="text-[#84cc16]" />
                Drag or tap map to drop pin
              </span>
            </div>

            {/* GPS re-center button overlay */}
            <button
              type="button"
              onClick={handleCurrentLocation}
              className="absolute bottom-2 right-2 z-10 liquid-bubble-btn !w-9 !h-9 bg-white/95 shadow-md"
              title="My current location"
            >
              <Navigation size={15} className="text-[#2b3e02]" />
            </button>
          </div>

          {/* Distance and route preview badge if route is available */}
          {distanceKm !== null && (
            <div className="flex items-center justify-between px-2 pt-2 text-xs">
              <span className="text-[#526353] flex items-center gap-1">
                Estimated Distance:
              </span>
              <span className="font-bold font-editorial text-sm text-[#142216]">
                {distanceKm} km (~{Math.round(distanceKm * 2)} mins)
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
