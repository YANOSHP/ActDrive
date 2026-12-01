import { useEffect, useRef, useState } from 'react'
import { MapPin, Navigation, Search, Check } from 'lucide-react'
import toast from 'react-hot-toast'
import { LocationPoint } from '@/types'
import { NOMINATIM_URL } from '@/config/maps'

interface AddressSuggestion {
  place_id: number
  display_name: string
  lat: number
  lng: number
  mainText: string
  secondaryText: string
}

interface MapLocationPickerProps {
  label: string
  location: LocationPoint | null
  onChange: (loc: LocationPoint) => void
  placeholder?: string
  color?: 'brand' | 'accent' | 'rose'
  selectedState?: string
  selectedCity?: string
  routeDestination?: LocationPoint | null
  isReturnToPickup?: boolean
}

// Calculate distance in km between two lat/lng points (Haversine formula)
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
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
  selectedState,
  selectedCity,
}: MapLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [addressInput, setAddressInput] = useState(location?.address || '')
  const [landmarkInput, setLandmarkInput] = useState(location?.landmark || '')
  const [isLocating, setIsLocating] = useState(false)
  const [isSearchingSuggestions, setIsSearchingSuggestions] = useState(false)
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)

  // Sync address when prop changes
  useEffect(() => {
    if (location?.address !== undefined && location.address !== addressInput) {
      setAddressInput(location.address)
    }
    if (location?.landmark !== undefined && location.landmark !== landmarkInput) {
      setLandmarkInput(location.landmark)
    }
  }, [location?.address, location?.landmark])

  // Close suggestions popover on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Reverse geocode coordinate into readable address
  const reverseGeocode = async (lat: number, lng: number) => {
    setIsSearchingSuggestions(true)
    try {
      const resp = await fetch(
        `${NOMINATIM_URL}/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) }
      )
      const data = await resp.json()
      if (data && data.display_name) {
        const parts = [
          data.address?.road || data.address?.suburb,
          data.address?.neighbourhood || data.address?.city_district,
          data.address?.city || data.address?.town || data.address?.state,
        ].filter(Boolean)
        const formatted = parts.length > 0 ? parts.join(', ') : data.display_name
        setAddressInput(formatted)
        onChange({ lat, lng, address: formatted, landmark: landmarkInput })
      } else {
        const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`
        setAddressInput(fallback)
        onChange({ lat, lng, address: fallback, landmark: landmarkInput })
      }
    } catch {
      const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`
      setAddressInput(fallback)
      onChange({ lat, lng, address: fallback, landmark: landmarkInput })
    } finally {
      setIsSearchingSuggestions(false)
    }
  }

  // Fetch address suggestions debounced
  const fetchSuggestions = (query: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }

    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setSuggestions([])
      setShowSuggestions(false)
      return
    }

    debounceTimerRef.current = setTimeout(async () => {
      setIsSearchingSuggestions(true)
      try {
        const contextualQuery = [trimmed, selectedCity, selectedState, 'India']
          .filter(Boolean)
          .join(', ')

        let resp = await fetch(
          `${NOMINATIM_URL}/search?format=json&q=${encodeURIComponent(contextualQuery)}&limit=5&addressdetails=1`,
          { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(5000) }
        )

        let data = resp.ok ? await resp.json() : []

        // If scoped search returned nothing, fall back to broader query
        if ((!data || data.length === 0) && selectedCity) {
          const fallbackQuery = [trimmed, selectedState, 'India'].filter(Boolean).join(', ')
          resp = await fetch(
            `${NOMINATIM_URL}/search?format=json&q=${encodeURIComponent(fallbackQuery)}&limit=5&addressdetails=1`,
            { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(5000) }
          )
          if (resp.ok) {
            data = await resp.json()
          }
        }

        if (Array.isArray(data) && data.length > 0) {
          const parsed: AddressSuggestion[] = data.map((item: any) => {
            const roadOrSuburb =
              item.address?.suburb ||
              item.address?.road ||
              item.address?.neighbourhood ||
              item.address?.amenity ||
              item.name ||
              trimmed

            const secondaryParts = [
              item.address?.city || item.address?.town || item.address?.county,
              item.address?.state,
              item.address?.postcode,
            ].filter(Boolean)

            return {
              place_id: item.place_id,
              display_name: item.display_name,
              lat: parseFloat(item.lat),
              lng: parseFloat(item.lon),
              mainText: roadOrSuburb,
              secondaryText: secondaryParts.join(', ') || item.display_name,
            }
          })

          setSuggestions(parsed)
          setShowSuggestions(true)
        } else {
          setSuggestions([])
          setShowSuggestions(false)
        }
      } catch {
        setSuggestions([])
        setShowSuggestions(false)
      } finally {
        setIsSearchingSuggestions(false)
      }
    }, 320)
  }

  // Handle selecting an address suggestion
  const handleSelectSuggestion = (s: AddressSuggestion) => {
    setAddressInput(s.display_name)
    setShowSuggestions(false)
    setSuggestions([])
    onChange({
      lat: s.lat,
      lng: s.lng,
      address: s.display_name,
      landmark: landmarkInput,
    })
  }

  // Explicit forward search (Enter or Search button)
  const searchAddress = async (query: string) => {
    const trimmed = query.trim()
    if (!trimmed) return
    setIsSearchingSuggestions(true)
    try {
      const contextualQuery = [trimmed, selectedCity, selectedState, 'India']
        .filter(Boolean)
        .join(', ')

      const resp = await fetch(
        `${NOMINATIM_URL}/search?format=json&q=${encodeURIComponent(contextualQuery)}&limit=1&addressdetails=1`,
        { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(6000) }
      )
      const data = await resp.json()
      if (data && data[0]) {
        const lat = parseFloat(data[0].lat)
        const lng = parseFloat(data[0].lon)
        const addr = data[0].display_name
        setAddressInput(addr)
        setShowSuggestions(false)
        onChange({ lat, lng, address: addr, landmark: landmarkInput })
        toast.success('Address located!')
      } else {
        toast.error('Address not found. Please pick an address suggestion.')
      }
    } catch {
      toast.error('Could not search address. Please try again.')
    } finally {
      setIsSearchingSuggestions(false)
    }
  }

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
        setShowSuggestions(false)
        reverseGeocode(lat, lng)
        toast.success('Location detected!')
      },
      (err) => {
        setIsLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          toast.error('Location permission denied. Please search or pick suggestion.')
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
    if (location && location.address) {
      onChange({
        ...location,
        landmark: val,
      })
    }
  }

  return (
    <div ref={containerRef} className="space-y-2 relative">
      <div className="flex items-center justify-between ml-1">
        <label className="input-label !mb-0">{label}</label>
      </div>

      {/* Main Liquid Capsule Input with embedded GPS & Search */}
      <div className="relative">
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
              const val = e.target.value
              setAddressInput(val)
              fetchSuggestions(val)
            }}
            onFocus={() => {
              if (suggestions.length > 0) setShowSuggestions(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                searchAddress(addressInput)
              } else if (e.key === 'Escape') {
                setShowSuggestions(false)
              }
            }}
          />

          {/* Action bubble: GPS locator */}
          <button
            type="button"
            onClick={handleCurrentLocation}
            disabled={isLocating}
            title="Use GPS current location"
            className="liquid-bubble-btn !w-8 !h-8 text-[#1d2c1f] hover:bg-white cursor-pointer"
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
            disabled={isSearchingSuggestions}
            title="Search address"
            className="liquid-bubble-btn !w-8 !h-8 text-[#1d2c1f] hover:bg-white cursor-pointer"
          >
            {isSearchingSuggestions ? (
              <div className="w-3.5 h-3.5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
            ) : (
              <Search size={14} />
            )}
          </button>
        </div>

        {/* Address Autocomplete Suggestions Dropdown Popover */}
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute top-full left-0 right-0 z-50 mt-1.5 bg-white/95 backdrop-blur-xl rounded-2xl border border-white shadow-xl overflow-hidden divide-y divide-gray-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-3 py-1.5 bg-slate-50/80 text-[10px] font-bold text-[#526353] flex items-center justify-between">
              <span>Suggested Locations</span>
              <span className="text-[9px] text-[#84cc16] font-semibold">Select to place pin</span>
            </div>
            <div className="max-h-56 overflow-y-auto">
              {suggestions.map((s) => (
                <button
                  key={s.place_id}
                  type="button"
                  onClick={() => handleSelectSuggestion(s)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#daf83c]/20 transition-colors flex items-start gap-2.5 cursor-pointer group"
                >
                  <MapPin
                    size={15}
                    className={`shrink-0 mt-0.5 ${
                      color === 'rose'
                        ? 'text-rose-500 group-hover:text-rose-600'
                        : 'text-[#84cc16] group-hover:text-[#2b3e02]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#142216] truncate group-hover:text-black">
                      {s.mainText}
                    </p>
                    <p className="text-[11px] text-[#526353] truncate mt-0.5">
                      {s.secondaryText}
                    </p>
                  </div>
                  <Check
                    size={14}
                    className="text-[#84cc16] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-1"
                  />
                </button>
              ))}
            </div>
          </div>
        )}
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
    </div>
  )
}
