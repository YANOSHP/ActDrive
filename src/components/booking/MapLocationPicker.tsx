import { useCallback, useEffect, useRef, useState } from 'react'
import { geo } from '@/lib/geo'
import { MapPin, Navigation, Search, Check, Map as MapIcon } from 'lucide-react'
import toast from 'react-hot-toast'
import { LocationPoint } from '@/types'
import {
  BiasPoint,
  PlaceSuggestion,
  hasCoordinates,
  reverseGeocode,
  searchPlaces,
} from '@/lib/geocoding'
import { MapPinPickerModal, PickedPoint } from './MapPinPickerModal'

interface MapLocationPickerProps {
  label: string
  location: LocationPoint | null
  onChange: (loc: LocationPoint) => void
  placeholder?: string
  color?: 'brand' | 'accent' | 'rose'
  /** Rank search results near this point (e.g. the owner's city or the pickup point). */
  biasPoint?: BiasPoint | null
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

const EMPTY_POINT = { lat: 0, lng: 0, address: '' }

export function MapLocationPicker({
  label,
  location,
  onChange,
  placeholder = 'Search area, street, landmark or PIN code…',
  color = 'brand',
  biasPoint,
}: MapLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  /** Address we last cleared ourselves, so the prop-sync effect doesn't wipe what the owner is typing. */
  const selfClearedRef = useRef(false)

  const [addressInput, setAddressInput] = useState(location?.address || '')
  const [landmarkInput, setLandmarkInput] = useState(location?.landmark || '')
  const [isLocating, setIsLocating] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [noResults, setNoResults] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)

  const isPinned = hasCoordinates(location) && Boolean(location?.address)

  // Sync input text when the parent changes the location (map drag, reset, etc.)
  useEffect(() => {
    if (selfClearedRef.current) {
      selfClearedRef.current = false
      return
    }
    if (location?.address !== undefined && location.address !== addressInput) {
      setAddressInput(location.address)
    }
    if (location?.landmark !== undefined && location.landmark !== landmarkInput) {
      setLandmarkInput(location.landmark)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  useEffect(() => () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    abortRef.current?.abort()
  }, [])

  const commit = (point: { lat: number; lng: number; address: string }) => {
    setAddressInput(point.address)
    setShowSuggestions(false)
    setSuggestions([])
    setNoResults(false)
    onChange({ ...point, landmark: landmarkInput })
  }

  const runSearch = (text: string, explicit: boolean) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    abortRef.current?.abort()

    if (text.trim().length < 3) {
      setSuggestions([])
      setShowSuggestions(false)
      setNoResults(false)
      setIsSearching(false)
      return
    }

    debounceTimerRef.current = setTimeout(async () => {
      const ctrl = new AbortController()
      abortRef.current = ctrl
      setIsSearching(true)
      try {
        const found = await searchPlaces(text, { bias: biasPoint, signal: ctrl.signal, allowFallback: explicit })
        if (ctrl.signal.aborted) return
        if (explicit && found.length > 0) {
          commit({ lat: found[0].lat, lng: found[0].lng, address: found[0].fullAddress })
          toast.success('Location pinned — check it on the map below')
          return
        }
        setSuggestions(found)
        setNoResults(found.length === 0)
        setShowSuggestions(true)
      } catch {
        if (ctrl.signal.aborted) return
        setSuggestions([])
        setNoResults(true)
        setShowSuggestions(true)
        if (explicit) toast.error('Search is unavailable right now. Use “Choose on map” instead.')
      } finally {
        if (!ctrl.signal.aborted) setIsSearching(false)
      }
    }, explicit ? 0 : 350)
  }

  const handleTyping = (val: string) => {
    setAddressInput(val)
    // The typed text no longer matches the pinned coordinates — un-pin so the booking
    // can't be saved with an address and lat/lng that disagree.
    if (isPinned) {
      selfClearedRef.current = true
      onChange({ ...EMPTY_POINT, landmark: landmarkInput })
    }
    runSearch(val, false)
  }

  const handleSelectSuggestion = (s: PlaceSuggestion) => {
    commit({ lat: s.lat, lng: s.lng, address: s.fullAddress })
  }

  const handleExplicitSearch = () => {
    if (showSuggestions && suggestions[0]) {
      handleSelectSuggestion(suggestions[0])
      return
    }
    if (addressInput.trim().length < 3) {
      toast.error('Type at least 3 letters, or use “Choose on map”')
      return
    }
    runSearch(addressInput, true)
  }

  const handleCurrentLocation = () => {
    if (!geo.supported()) {
      toast.error('Geolocation is not supported by your browser')
      return
    }
    setIsLocating(true)
    geo.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords
        setShowSuggestions(false)
        const address = await reverseGeocode(lat, lng).catch(() => `${lat.toFixed(5)}, ${lng.toFixed(5)}`)
        setIsLocating(false)
        commit({ lat, lng, address })
        toast.success('Location detected — adjust on the map if needed')
      },
      (err) => {
        setIsLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          toast.error('Location permission denied. Search or choose on map instead.')
        } else {
          toast.error('Could not detect location. Search or choose on map instead.')
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleMapConfirm = (p: PickedPoint) => {
    setMapOpen(false)
    commit(p)
    toast.success('Pin saved')
  }

  const closeMap = useCallback(() => setMapOpen(false), [])

  const handleLandmarkChange = (val: string) => {
    setLandmarkInput(val)
    if (location && location.address) {
      onChange({ ...location, landmark: val })
    }
  }

  const iconColor = color === 'rose' ? 'text-rose-600' : 'text-[#2b3e02]'

  return (
    <div ref={containerRef} className="space-y-2 relative">
      <div className="flex items-center justify-between ml-1">
        <label className="input-label !mb-0">{label}</label>
        {isPinned && (
          <span className="text-[10px] font-semibold text-[#4d7c0f] flex items-center gap-1 mr-1">
            <Check size={11} /> Pinned
          </span>
        )}
      </div>

      <div className="relative">
        <div className="liquid-capsule-input">
          <div className="liquid-icon-bubble">
            <MapPin size={18} className={iconColor} />
          </div>

          <input
            type="text"
            className="liquid-inner-input"
            placeholder={placeholder}
            value={addressInput}
            onChange={(e) => handleTyping(e.target.value)}
            onFocus={() => {
              if (suggestions.length > 0 || noResults) setShowSuggestions(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleExplicitSearch()
              } else if (e.key === 'Escape') {
                setShowSuggestions(false)
              }
            }}
          />

          <button
            type="button"
            onClick={handleCurrentLocation}
            disabled={isLocating}
            title="Use GPS current location"
            className="liquid-bubble-btn !w-8 !h-8 text-[#1d2c1f] hover:bg-white cursor-pointer"
          >
            <Navigation size={14} className={isLocating ? 'animate-spin text-[#84cc16]' : 'text-[#2b3e02]'} />
          </button>

          <button
            type="button"
            onClick={handleExplicitSearch}
            disabled={isSearching}
            title="Search address"
            className="liquid-bubble-btn !w-8 !h-8 text-[#1d2c1f] hover:bg-white cursor-pointer"
          >
            {isSearching ? (
              <div className="w-3.5 h-3.5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
            ) : (
              <Search size={14} />
            )}
          </button>
        </div>

        {showSuggestions && (suggestions.length > 0 || noResults) && (
          <div className="absolute top-full left-0 right-0 z-50 mt-1.5 bg-white/95 backdrop-blur-xl rounded-2xl border border-white shadow-xl overflow-hidden divide-y divide-gray-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="px-3 py-1.5 bg-slate-50/80 text-[10px] font-bold text-[#526353] flex items-center justify-between">
              <span>{noResults ? 'No matches yet' : 'Suggested Locations'}</span>
              <span className="text-[9px] text-[#84cc16] font-semibold">
                {noResults ? 'Press Enter to search wider' : 'Select to place pin'}
              </span>
            </div>
            <div className="max-h-56 overflow-y-auto">
              {suggestions.map((s) => (
                <button
                  key={s.id}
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
                    <p className="text-xs font-bold text-[#142216] truncate group-hover:text-black">{s.mainText}</p>
                    <p className="text-[11px] text-[#526353] truncate mt-0.5">{s.secondaryText}</p>
                  </div>
                  <Check
                    size={14}
                    className="text-[#84cc16] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-1"
                  />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowSuggestions(false)
                setMapOpen(true)
              }}
              className="w-full text-left px-3.5 py-2.5 hover:bg-[#daf83c]/20 flex items-center gap-2.5 cursor-pointer"
            >
              <MapIcon size={15} className="shrink-0 text-[#2b3e02]" />
              <span className="text-xs font-bold text-[#142216]">Can’t find it? Choose on map</span>
            </button>
          </div>
        )}
      </div>

      <div className="px-1 flex items-center gap-2">
        <input
          type="text"
          className="flex-1 min-w-0 text-xs bg-white/50 border border-white/80 rounded-full py-1.5 px-3.5 text-[#142216] placeholder-[#6e806f] outline-none focus:bg-white/80 transition-all"
          placeholder="Add landmark note (e.g., Gate 2, near metro station)..."
          value={landmarkInput}
          onChange={(e) => handleLandmarkChange(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setMapOpen(true)}
          className="shrink-0 flex items-center gap-1.5 text-[11px] font-bold text-[#142216] bg-white/70 border border-white rounded-full py-1.5 px-3 hover:bg-white cursor-pointer"
        >
          <MapIcon size={13} className={iconColor} />
          {isPinned ? 'Adjust pin' : 'Choose on map'}
        </button>
      </div>

      <MapPinPickerModal
        open={mapOpen}
        title={label.replace(/\s*\*+$/, '')}
        initial={isPinned ? { lat: location!.lat, lng: location!.lng } : null}
        fallbackCenter={biasPoint}
        color={color}
        onClose={closeMap}
        onConfirm={handleMapConfirm}
      />
    </div>
  )
}
