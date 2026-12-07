import { useState, useMemo, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '@/hooks/useAuth'
import { useOpenBookings, useDriverBookings, acceptBooking } from '@/hooks/useBookings'
import { useDriverLocationAccess } from '@/hooks/useDriverLocationAccess'
import { DriverLocationGate, DriverLocationBanner } from '@/components/driver/DriverLocationGate'
import { RideAlertsBanner, RideAlertsChip, useRideAlerts } from '@/components/driver/RideAlerts'
import { T } from '@/constants/text'
import { PRICING } from '@/config/pricing'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { StatusBadge } from '@/components/booking/StatusBadge'
import { RidePickupTimerWidget } from '@/components/booking/RidePickupTimerWidget'
import { formatDate, formatTime12h, formatDateTime12h, parsePickupDateTime } from '@/lib/timeUtils'
import {
  MapPin,
  Clock,
  Car,
  Calendar,
  Zap,
  ArrowRight,
  ArrowRightLeft,
  Compass,
  Bus,
  Info,
  X,
  User,
  Star,
  ShieldCheck,
  Fuel,
  CreditCard,
  FileText,
  Search,
  SlidersHorizontal,
  RotateCcw,
  ArrowUpDown,
  Check,
  Filter,
  Flame,
  Navigation,
  AlertTriangle,
  Globe,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Repeat,
  Home,
  Sparkles,
  Moon,
} from 'lucide-react'
import { getDriverCommissionDue } from '@/services/commissionService'
import { useMyCommissionPayments } from '@/hooks/useCommissionPayments'
import { getCarImage } from '@/constants/vehicleBodyTypes'
import { Booking } from '@/types'
import { sortDriverBookings } from '@/lib/bookingSort'
import { computeBookingPriority } from '@/lib/bookingPriority'
import { checkDriverRideConflict, CONFLICT_ERROR_MESSAGE } from '@/lib/rideScheduling'
import { getTripRouteDetails } from '@/lib/tripRouteUtils'
import { useDriverLocationStore, getKolkataDateString } from '@/store/driverLocationStore'
import {
  DEFAULT_CITIES,
  resolveNearestCity,
  driverCanTakeTrip,
  calculateEstimatedEndDatetime,
  getBookingLocationCoords,
  calculateHaversineDistanceKm,
  NEXT_TRIP_MAX_DISTANCE_KM_LOCAL,
  NEXT_TRIP_MAX_DISTANCE_KM_LONG,
  NEXT_TRIP_MIN_GAP_MINUTES,
  isLongTrip,
} from '@/lib/cityRoutes'
import { isBookingNightPickup } from '@/lib/fareEngine'
import { setDriverCurrentCity } from '@/services/supabaseService'
import { vehicleCategoryLabel, VEHICLE_CATEGORY_LABEL } from '@/constants/vehicleCategory'

export const checkIsRoundTrip = (b: Booking) =>
  b.subTripMode === 'round_trip' || b.tripType === 'round_trip'

export const checkIsLong = (b: Booking) => {
  if (b.tripType === 'local' || b.tripType === 'one_way') return false
  if (b.tripType === 'long') return true
  if (b.tripType === 'round_trip') {
    return b.subTripMode !== 'round_trip' && (b as any).subTripMode !== 'day_duty'
  }
  return Boolean(b.durationDays && b.durationDays > 1)
}

export default function OpenBookingsPage() {
  const navigate = useNavigate()
  const { user, userDoc, driverDoc } = useAuth()
  // Fetch ALL open bookings across the application in real-time
  const { bookings: allBookings, loading } = useOpenBookings(undefined, user?.uid)
  // Fetch this driver's accepted bookings to prevent scheduling conflicts
  const { bookings: driverAcceptedBookings } = useDriverBookings(user?.uid)
  const { due: commissionsDue, outstanding: commissionOutstanding } = useMyCommissionPayments(user?.uid)
  const hasOutstandingFee = commissionOutstanding > 0

  // Filter & Sort states
  const [scopeFilter, setScopeFilter] = useState<'all' | 'local' | 'long'>('all')
  const [modeFilter, setModeFilter] = useState<'all' | 'round_trip' | 'one_way'>('all')
  const [boardFilter, setBoardFilter] = useState<'all' | 'own_board' | 't_board'>('all')
  const [cityFilter, setCityFilter] = useState<string>('all')
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'upcoming'>('all')
  const [sortBy, setSortBy] = useState<'soonest' | 'highest_pay' | 'duration'>('soonest')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [showFiltersModal, setShowFiltersModal] = useState(false)

  const [accepting, setAccepting] = useState<string | null>(null)

  // Location: checked when the driver opens the app; required to accept rides.
  const driverLoc = useDriverLocationAccess()
  const [showLocationGate, setShowLocationGate] = useState(false)
  const locationPromptedRef = useRef(false)
  useEffect(() => {
    const blocked = ['needs_permission', 'denied', 'off', 'unsupported'].includes(driverLoc.status)
    if (blocked && !locationPromptedRef.current) {
      // Prompt once per app session; the banner stays visible afterwards.
      locationPromptedRef.current = true
      setShowLocationGate(true)
    }
    if (driverLoc.status === 'ready') setShowLocationGate(false)
  }, [driverLoc.status])
  const [previewBooking, setPreviewBooking] = useState<Booking | null>(null)
  const [suggestedCity, setSuggestedCity] = useState<string | null>(null)
  const [suggestionSource, setSuggestionSource] = useState<'geo' | 'drop'>('geo')

  // Approved drivers are always available; ride alerts replace the old Online/Offline switch.
  const rideAlerts = useRideAlerts()

  // Driver Location Resolution
  const driverHomeCity = (driverDoc?.city || userDoc?.city || 'coimbatore').toLowerCase().trim()
  const driverAlsoServes = useMemo(() => {
    return (driverDoc?.alsoServesCities || userDoc?.alsoServesCities || []).map((c) => c.toLowerCase().trim())
  }, [driverDoc?.alsoServesCities, userDoc?.alsoServesCities])

  const isOverrideActive = useMemo(() => {
    const updatedAt = driverDoc?.currentCityUpdatedAt || userDoc?.currentCityUpdatedAt
    if (!updatedAt) return false
    const updatedDate = new Date(updatedAt)
    const now = new Date()
    const diffHours = (now.getTime() - updatedDate.getTime()) / (1000 * 60 * 60)
    if (diffHours >= 12) return false
    return getKolkataDateString(updatedDate) === getKolkataDateString(now)
  }, [driverDoc?.currentCityUpdatedAt, userDoc?.currentCityUpdatedAt])

  const activeDriverCity = useMemo(() => {
    const curr = driverDoc?.currentCity || userDoc?.currentCity
    if (isOverrideActive && curr) {
      return curr.toLowerCase().trim()
    }
    return driverHomeCity
  }, [isOverrideActive, driverDoc?.currentCity, userDoc?.currentCity, driverHomeCity])

  // Zustand persistent store for active filter pill
  const {
    selectedPill,
    setSelectedPill,
    checkDayReset,
    dismissedSuggestionCity,
    dismissSuggestion,
  } = useDriverLocationStore()

  useEffect(() => {
    checkDayReset()
  }, [checkDayReset])

  // Scroll container and active pill refs for auto-scrolling & visual scroll affordance
  const pillScrollContainerRef = useRef<HTMLDivElement>(null)
  const activePillRef = useRef<HTMLButtonElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const checkScrollAffordance = () => {
    const el = pillScrollContainerRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 6)
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6)
  }

  const handleSlidePills = (direction: 'left' | 'right') => {
    const el = pillScrollContainerRef.current
    if (!el) return
    const scrollAmount = 180
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    })
    setTimeout(checkScrollAffordance, 250)
  }

  useEffect(() => {
    if (activePillRef.current) {
      activePillRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      })
    }
    const timer = setTimeout(checkScrollAffordance, 300)
    return () => clearTimeout(timer)
  }, [selectedPill])

  const scrollMaskStyle = useMemo(() => {
    if (canScrollLeft && canScrollRight) {
      return 'linear-gradient(to right, transparent 0px, black 20px, black calc(100% - 20px), transparent 100%)'
    }
    if (canScrollLeft) {
      return 'linear-gradient(to right, transparent 0px, black 20px, black 100%)'
    }
    if (canScrollRight) {
      return 'linear-gradient(to right, black 0px, black calc(100% - 20px), transparent 100%)'
    }
    return 'none'
  }, [canScrollLeft, canScrollRight])

  const nearestGpsCityId = useMemo(() => {
    if (driverLoc.lat == null || driverLoc.lng == null) return null
    return resolveNearestCity(driverLoc.lat, driverLoc.lng, DEFAULT_CITIES, 40)?.id.toLowerCase() || null
    // Round so small GPS drift doesn't recompute every update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverLoc.lat == null ? null : driverLoc.lat.toFixed(2), driverLoc.lng == null ? null : driverLoc.lng.toFixed(2)])

  // Suggestion detection: drop city from completed trip or current GPS position
  useEffect(() => {
    // 1. Check last completed trip drop city
    const lastCompleted = driverAcceptedBookings.find((b) => b.status === 'completed')
    if (lastCompleted && lastCompleted.dropCity && lastCompleted.dropCity.toLowerCase() !== activeDriverCity) {
      const dropCityId = lastCompleted.dropCity.toLowerCase()
      if (dropCityId !== dismissedSuggestionCity) {
        setSuggestedCity(dropCityId)
        setSuggestionSource('drop')
        return
      }
    }

    // 2. Current GPS position from the shared driver location monitor
    if (nearestGpsCityId && !suggestedCity) {
      if (nearestGpsCityId !== activeDriverCity && nearestGpsCityId !== dismissedSuggestionCity) {
        setSuggestedCity(nearestGpsCityId)
        setSuggestionSource('geo')
      }
    }
  }, [activeDriverCity, dismissedSuggestionCity, driverAcceptedBookings, suggestedCity, nearestGpsCityId])

  // Next Trips (Back-to-Back Rides) matching (trips ending within next 48 hours)
  const nextTripsData = useMemo(() => {
    const nowMs = Date.now()
    const activeTrip = driverAcceptedBookings.find((b) => {
      if (b.status !== 'booked' && b.status !== 'started') return false
      const endMs = b.estimatedEndDatetime
        ? new Date(b.estimatedEndDatetime).getTime()
        : b.endDatetime
          ? new Date(b.endDatetime).getTime()
          : 0
      return endMs >= nowMs - 2 * 60 * 60 * 1000 && endMs <= nowMs + 48 * 60 * 60 * 1000
    })

    if (!activeTrip) return null

    const isFirstLong = isLongTrip(activeTrip)
    const maxDistanceKm = isFirstLong ? NEXT_TRIP_MAX_DISTANCE_KM_LONG : NEXT_TRIP_MAX_DISTANCE_KM_LOCAL
    const dropCoords = getBookingLocationCoords(activeTrip, 'drop')
    const dropCity = (activeTrip.dropCity || activeTrip.city || '').toLowerCase().trim()
    const dropAreaName =
      activeTrip.dropoffArea ||
      activeTrip.drop?.address ||
      activeTrip.dropCity ||
      activeTrip.city ||
      'Drop Location'

    const arrivalDate = activeTrip.estimatedEndDatetime
      ? new Date(activeTrip.estimatedEndDatetime)
      : activeTrip.endDatetime
        ? new Date(activeTrip.endDatetime)
        : new Date(calculateEstimatedEndDatetime(activeTrip))
    const arrivalTimeMs = arrivalDate.getTime()
    const minPickupMs = arrivalTimeMs + NEXT_TRIP_MIN_GAP_MINUTES * 60 * 1000 // 1 hr minimum gap

    const matching = allBookings
      .filter((b) => {
        if (user?.uid && (b.reopenedFromDriver === user.uid || b.excludedDriverIds?.includes(user.uid))) {
          return false
        }
        // Distance check: pickup of next trip must be within maxDistanceKm of activeTrip drop location
        const pickupCoords = getBookingLocationCoords(b, 'pickup')
        if (dropCoords && pickupCoords) {
          const distKm = calculateHaversineDistanceKm(dropCoords.lat, dropCoords.lng, pickupCoords.lat, pickupCoords.lng)
          return distKm <= maxDistanceKm
        }
        // Fallback: same city
        const bCity = (b.city || '').toLowerCase().trim()
        return bCity === dropCity
      })
      .map((b) => {
        const canTake = driverCanTakeTrip(b, driverAcceptedBookings)
        const pickupDate = parsePickupDateTime(b.date, b.time, b.startDatetime) || new Date()
        const fitsAfterArrival = pickupDate.getTime() >= minPickupMs
        const headingHome = (b.dropCity || '').toLowerCase().trim() === driverHomeCity
        const pickupCoords = getBookingLocationCoords(b, 'pickup')
        const distanceKm =
          dropCoords && pickupCoords
            ? calculateHaversineDistanceKm(dropCoords.lat, dropCoords.lng, pickupCoords.lat, pickupCoords.lng)
            : undefined
        const gapMinutes = Math.round((pickupDate.getTime() - arrivalTimeMs) / (60 * 1000))

        return {
          booking: b,
          canTake,
          fitsAfterArrival,
          headingHome,
          pickupDate,
          distanceKm,
          gapMinutes,
        }
      })
      .sort((a, b) => {
        if (a.canTake.ok && !b.canTake.ok) return -1
        if (!a.canTake.ok && b.canTake.ok) return 1
        if (a.fitsAfterArrival && !b.fitsAfterArrival) return -1
        if (!a.fitsAfterArrival && b.fitsAfterArrival) return 1
        return a.pickupDate.getTime() - b.pickupDate.getTime()
      })

    return {
      activeTrip,
      dropCity,
      dropAreaName,
      maxDistanceKm,
      isFirstLong,
      arrivalTimeFormatted: formatTime12h(arrivalDate.toISOString()),
      rides: matching,
    }
  }, [driverAcceptedBookings, allBookings, driverHomeCity, user?.uid])

  // Bookings and counts strictly for the single active operating city
  const activeCityBookings = useMemo(() => {
    return allBookings.filter((b) => {
      if (user?.uid && (b.reopenedFromDriver === user.uid || b.excludedDriverIds?.includes(user.uid))) return false
      const c = (b.city || '').toLowerCase().trim()
      return c === activeDriverCity
    })
  }, [allBookings, activeDriverCity, user?.uid])

  const myCityCount = activeCityBookings.length
  const localCount = useMemo(() => activeCityBookings.filter((b) => !checkIsLong(b)).length, [activeCityBookings])
  const longCount = useMemo(() => activeCityBookings.filter((b) => checkIsLong(b)).length, [activeCityBookings])
  const outstationCount = longCount

  useEffect(() => {
    checkScrollAffordance()
    const el = pillScrollContainerRef.current
    if (!el) return
    el.addEventListener('scroll', checkScrollAffordance, { passive: true })
    window.addEventListener('resize', checkScrollAffordance)
    return () => {
      el.removeEventListener('scroll', checkScrollAffordance)
      window.removeEventListener('resize', checkScrollAffordance)
    }
  }, [allBookings.length])

  // Unique cities present across open bookings
  const availableCities = useMemo(() => {
    const set = new Set<string>()
    allBookings.forEach((b) => {
      if (user?.uid && (b.reopenedFromDriver === user.uid || b.excludedDriverIds?.includes(user.uid))) {
        return
      }
      if (b.city && b.city.trim()) set.add(b.city.trim())
    })
    return Array.from(set)
  }, [allBookings, user?.uid])

  // Bookings belonging to the selected scope (All, Local, or Long) within active city
  const scopedBookings = useMemo(() => {
    if (scopeFilter === 'local') return activeCityBookings.filter((b) => !checkIsLong(b))
    if (scopeFilter === 'long') return activeCityBookings.filter((b) => checkIsLong(b))
    return activeCityBookings
  }, [activeCityBookings, scopeFilter])

  const roundTripCount = useMemo(() => scopedBookings.filter((b) => checkIsRoundTrip(b)).length, [scopedBookings])
  const oneWayCount = useMemo(() => scopedBookings.filter((b) => !checkIsRoundTrip(b)).length, [scopedBookings])
  const ownBoardCount = useMemo(() => scopedBookings.filter((b) => b.boardType !== 't_board').length, [scopedBookings])
  const tBoardCount = useMemo(() => scopedBookings.filter((b) => b.boardType === 't_board').length, [scopedBookings])

  const todayStr = useMemo(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }, [])

  // Secondary filters
  const activeSecondaryFilterCount = useMemo(() => {
    let count = 0
    if (modeFilter !== 'all') count++
    if (boardFilter !== 'all') count++
    if (cityFilter !== 'all') count++
    if (dateFilter !== 'all') count++
    if (sortBy !== 'soonest') count++
    if (searchQuery.trim()) count++
    return count
  }, [modeFilter, boardFilter, cityFilter, dateFilter, sortBy, searchQuery])

  const hasAnyFilterActive = scopeFilter !== 'all' || activeSecondaryFilterCount > 0

  const resetAllFilters = () => {
    setScopeFilter('all')
    setModeFilter('all')
    setBoardFilter('all')
    setCityFilter('all')
    setDateFilter('all')
    setSortBy('soonest')
    setSearchQuery('')
    setSelectedPill('my_city')
  }

  // Displayed bookings filtered & sorted
  const bookings = useMemo(() => {
    const filtered = allBookings.filter((b) => {
      // 1. Strictly enforce single active working city:
      // "A driver sees only the rides whose pickup is in the city he has selected.
      // A driver set to Coimbatore sees Coimbatore rides, and if he moves to Erode and switches to Erode, he sees Erode rides.
      // One city at a time: A driver can have only one active city, so he doesn’t see rides from two cities at once."
      const bCity = (b.city || '').toLowerCase().trim()
      if (bCity !== activeDriverCity) {
        return false
      }

      // 2. Scope (Local vs Long)
      const isLong = checkIsLong(b)
      if (scopeFilter === 'local' && isLong) return false
      if (scopeFilter === 'long' && !isLong) return false

      // 3. Route Mode
      const isRound = checkIsRoundTrip(b)
      if (modeFilter === 'round_trip' && !isRound) return false
      if (modeFilter === 'one_way' && isRound) return false

      // 4. Board Type
      const isTBoard = b.boardType === 't_board'
      if (boardFilter === 't_board' && !isTBoard) return false
      if (boardFilter === 'own_board' && isTBoard) return false

      // 5. City Secondary Filter
      if (cityFilter !== 'all') {
        const bCity = (b.city || '').toLowerCase().trim()
        if (bCity !== cityFilter.toLowerCase().trim()) return false
      }

      // 6. Date
      if (dateFilter === 'today') {
        if (b.date !== todayStr) return false
      } else if (dateFilter === 'upcoming') {
        if (b.date <= todayStr) return false
      }

      // 7. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const text = [
          b.id,
          b.pickupArea,
          b.dropoffArea,
          b.city,
          b.dropCity,
          b.car?.name,
          b.car?.type,
          b.carType,
          b.ownerName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()

        if (!text.includes(q)) return false
      }

      return true
    })

    return sortDriverBookings(filtered, sortBy)
  }, [
    allBookings,
    scopeFilter,
    selectedPill,
    activeDriverCity,
    driverAlsoServes,
    modeFilter,
    boardFilter,
    cityFilter,
    dateFilter,
    searchQuery,
    sortBy,
    todayStr,
    user?.uid,
  ])

  const handleAccept = async (bookingId: string) => {
    if (!userDoc || !user) return

    // 0. Location must be on: drivers are tracked from acceptance to drop-off.
    if (!driverLoc.canAccept) {
      setAccepting(bookingId)
      const ok = await driverLoc.ensureLocation(12000)
      setAccepting(null)
      if (!ok) {
        setShowLocationGate(true)
        toast.error('Turn on location to accept rides.')
        return
      }
    }

    // 1. Block ride acceptance while an ActDrive commission is unpaid (the server checks too)
    const due = await getDriverCommissionDue(user.uid).catch(() => ({ ok: true, outstanding: 0 }))
    if (!due.ok) {
      toast.error(`Pay your ActDrive commission of ₹${due.outstanding} (Earnings → Pay now) before accepting new rides.`)
      return
    }

    const targetBooking = allBookings.find((b) => b.id === bookingId)
    if (targetBooking?.excludedDriverIds?.includes(user.uid)) {
      toast.error('You cannot accept this trip because you previously requested cancellation.')
      return
    }
    if (targetBooking) {
      const canTake = driverCanTakeTrip(targetBooking, driverAcceptedBookings)
      if (!canTake.ok) {
        toast.error(canTake.reason)
        return
      }
    }
    setAccepting(bookingId)
    try {
      const success = await acceptBooking(bookingId, {
        uid: user.uid,
        name: userDoc.name,
        phone: userDoc.phone,
      })
      if (success) toast.success('Ride accepted! Check My Rides.')
    } catch (err: any) {
      toast.error(err.message || 'Failed to accept booking')
    } finally {
      setAccepting(null)
    }
  }

  const handlePromptCitySwitch = async () => {
    if (!suggestedCity || !user) return

    // 1. Block changes during an ongoing active trip
    const hasActiveStartedTrip = driverAcceptedBookings.some(
      (b) => b.status === 'started' || b.startOtpRequested
    )
    if (hasActiveStartedTrip) {
      toast.error('Cannot change working city during an active trip. Complete current ride first.')
      return
    }

    // 2. Check if driver has accepted upcoming bookings in active city
    const upcoming = driverAcceptedBookings.filter(
      (b) => b.status === 'booked' && (b.city || '').toLowerCase().trim() === activeDriverCity
    )
    if (upcoming.length > 0) {
      const confirmSwitch = window.confirm(
        `You have ${upcoming.length} upcoming booking(s) in ${activeDriverCity.toUpperCase()}. Switching working city will keep these bookings active. Proceed to switch to ${suggestedCity.toUpperCase()}?`
      )
      if (!confirmSwitch) return
    }

    try {
      await setDriverCurrentCity(user.uid, suggestedCity)
      toast.success(`Working city switched to ${suggestedCity.toUpperCase()}!`)
      dismissSuggestion(suggestedCity)
      setSuggestedCity(null)
    } catch (err: any) {
      toast.error(err.message || 'Failed to switch working city')
    }
  }

  return (
    <div className="page">
      <Header
        title={T.openBookings}
        showLogout
        right={<RideAlertsChip {...rideAlerts} />}
      />

      <div className="page-content px-4 py-3 pb-24">
        <RideAlertsBanner {...rideAlerts} />
        <div className="mb-2.5">
          <DriverLocationBanner onOpenHelp={() => setShowLocationGate(true)} />
        </div>
        <DriverLocationGate
          open={showLocationGate}
          context="accept"
          onClose={() => setShowLocationGate(false)}
        />
        {/* Today's Location Chip & Home City Header */}
        <div className="flex items-center justify-between mb-2.5 px-1">
          <button
            type="button"
            id="btn-active-city-chip"
            onClick={() => navigate('/settings')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 border border-white/95 text-xs font-bold text-[#142216] shadow-2xs hover:bg-white active:scale-95 transition-all cursor-pointer"
            title="Manage working city in Settings"
          >
            <MapPin size={12} className={isOverrideActive ? 'text-amber-600' : 'text-[#84cc16]'} />
            <span>Active City: <strong className="capitalize">{activeDriverCity}</strong></span>
            {isOverrideActive && (
              <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-900 font-extrabold">
                Override
              </span>
            )}
            <ChevronRight size={12} className="text-gray-400 ml-0.5" />
          </button>
          <span className="text-[11px] text-[#526353] font-medium">
            Home: <strong className="capitalize text-[#142216]">{driverHomeCity}</strong>
          </span>
        </div>

        {/* Dismissible Location Suggestion Banner */}
        {suggestedCity && suggestedCity !== activeDriverCity && (
          <div className="p-3 mb-3 rounded-2xl bg-gradient-to-r from-lime-500/20 via-emerald-500/15 to-lime-500/20 border border-lime-400/40 shadow-xs flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-full bg-[#15220f] text-[#daf83c] flex items-center justify-center shrink-0">
                <Navigation size={13} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black text-[#142216] leading-tight truncate">
                  {suggestionSource === 'drop'
                    ? `You are now in ${suggestedCity.toUpperCase()}`
                    : `You're near ${suggestedCity.toUpperCase()}`}
                </p>
                <p className="text-[11px] text-[#526353] font-semibold">
                  You are now in {suggestedCity.toUpperCase()}. Switch your city?
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                id="btn-switch-suggested-city"
                onClick={handlePromptCitySwitch}
                className="px-3 py-1 rounded-full bg-[#15220f] text-white text-[11px] font-extrabold hover:bg-black transition-all cursor-pointer shadow-xs"
              >
                Switch City
              </button>
              <button
                type="button"
                onClick={() => {
                  dismissSuggestion(suggestedCity)
                  setSuggestedCity(null)
                }}
                className="w-6 h-6 rounded-full bg-white/70 border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
          </div>
        )}

        {/* Next Trips from {drop_location} Section (Back-to-Back Rides) */}
        {nextTripsData && nextTripsData.rides.length > 0 && (
          <div className="mb-4 p-3.5 rounded-3xl bg-gradient-to-br from-amber-50/90 via-emerald-50/80 to-lime-50/90 border border-amber-300/60 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                  <Repeat size={15} />
                </div>
                <div>
                  <h3 className="text-xs font-black text-[#142216] uppercase tracking-wide flex items-center gap-1.5">
                    <span>Next Trips from {nextTripsData.dropAreaName.toUpperCase()} (Back-to-Back)</span>
                    <span className="text-[10px] font-bold px-2 py-0.2 rounded-full bg-emerald-600 text-white">
                      {nextTripsData.rides.length}
                    </span>
                  </h3>
                  <p className="text-[11px] text-[#526353]">
                    Arriving ~{nextTripsData.arrivalTimeFormatted} (Trip #{nextTripsData.activeTrip.id}) • Max {nextTripsData.maxDistanceKm} km range ({nextTripsData.isFirstLong ? 'Long' : 'Local'} trip)
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {nextTripsData.rides.map(({ booking: rBooking, canTake, fitsAfterArrival, headingHome, distanceKm, gapMinutes }) => {
                const isAcceptingThis = accepting === rBooking.id
                return (
                  <div
                    key={`ret-${rBooking.id}`}
                    className="p-3 rounded-2xl bg-white border border-amber-200 shadow-2xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-1 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="badge text-[9px] bg-emerald-100 text-emerald-900 border-emerald-300 font-extrabold flex items-center gap-1">
                          <Sparkles size={9} />
                          Next Ride Match
                        </span>
                        {distanceKm !== undefined && (
                          <span className="badge text-[9px] bg-amber-100 text-amber-900 border-amber-300 font-bold">
                            📍 {distanceKm.toFixed(1)} km from drop
                          </span>
                        )}
                        {fitsAfterArrival && (
                          <span className="badge text-[9px] bg-blue-100 text-blue-900 border-blue-300 font-bold">
                            ⏱️ {gapMinutes >= 60 ? `${Math.floor(gapMinutes / 60)}h ${gapMinutes % 60}m` : `${gapMinutes}m`} gap after arrival
                          </span>
                        )}
                        {headingHome ? (
                          <span className="badge text-[9px] bg-indigo-100 text-indigo-900 border-indigo-300 font-bold">
                            🏡 To {driverHomeCity.toUpperCase()} (Home)
                          </span>
                        ) : (
                          <span className="badge text-[9px] bg-gray-100 text-gray-800 font-bold">
                            ➡️ To {(rBooking.dropoffArea || rBooking.dropCity || rBooking.city).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-black text-[#142216]">
                        {PRICING.currency}{rBooking.driverPay}
                      </span>
                    </div>

                    <div className="text-xs text-[#142216] font-bold flex items-center gap-2">
                      <span>{rBooking.pickupArea}</span>
                      <ArrowRight size={12} className="text-gray-400 shrink-0" />
                      <span>{rBooking.dropoffArea}</span>
                    </div>

                    <div className="text-[11px] text-gray-500 flex items-center gap-3">
                      <span>{formatDate(rBooking.date)} at {formatTime12h(rBooking.time)}</span>
                      <span>•</span>
                      <span>{rBooking.carType} ({rBooking.transmission})</span>
                    </div>

                    {!canTake.ok && (
                      <p className="text-[11px] text-amber-900 bg-amber-50 p-1.5 rounded-lg border border-amber-200 font-semibold">
                        ⚠️ {canTake.reason}
                      </p>
                    )}

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPreviewBooking(rBooking)}
                        className="btn-liquid-glass flex-1 !py-1.5 text-xs font-bold cursor-pointer"
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        disabled={!canTake.ok || isAcceptingThis}
                        onClick={() => handleAccept(rBooking.id)}
                        className={`flex-1 !py-1.5 text-xs font-black rounded-full shadow-xs transition-all ${canTake.ok
                          ? 'bg-[#15220f] text-white hover:bg-black cursor-pointer'
                          : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed'
                          }`}
                      >
                        {isAcceptingThis ? 'Accepting...' : canTake.ok ? 'Accept Next Ride' : 'Conflict'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {hasOutstandingFee && (
          <div
            id="banner-outstanding-platform-fee"
            className="glass !p-3.5 mb-3 border-2 border-rose-300 bg-rose-50/90 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-rose-800">
                ActDrive commission due: ₹{commissionOutstanding}
              </p>
              <p className="text-[11px] text-rose-700 mt-0.5 leading-snug">
                Pay the commission from your completed ride by UPI to unlock accepting new rides.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(commissionsDue.length === 1 ? `/pay/${commissionsDue[0].id}` : '/earnings')}
              className="btn-brand !w-auto !py-2 !px-3.5 text-xs font-bold shrink-0"
            >
              Pay Now
            </button>
          </div>
        )}

        {/* Live status bar */}
        <div className="flex items-center justify-between mb-3 px-1">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#daf83c] shadow-xs animate-pulse" />
              <p className="text-xs text-[#142216] font-bold">
                {bookings.length} Available Ride{bookings.length === 1 ? '' : 's'}
              </p>
            </div>
            <p className="text-xs text-[#2b3e02] font-semibold flex items-center gap-1 mt-0.5">
              <Zap size={11} className="text-[#84cc16]" />
              <span>Live Rides Feed</span>
            </p>
          </div>
        </div>

        {/* Filter Section Card */}
        <div className="card p-3.5 mb-3.5 rounded-3xl bg-white/80 border border-white/90 shadow-sm space-y-3">


          {/* 2. Primary Scope Tabs (Local vs Long) */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#f0f4ee] border border-gray-200/60 shadow-2xs">
            <button
              type="button"
              id="scope-all"
              onClick={() => setScopeFilter('all')}
              className={`py-2 px-1.5 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer ${scopeFilter === 'all'
                ? 'bg-[#15220f] text-white shadow-xs'
                : 'text-[#526353] hover:bg-white/80 hover:text-[#142216]'
                }`}
            >
              <span>All Rides</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${scopeFilter === 'all' ? 'bg-white/20 text-white' : 'bg-[#15220f]/10 text-[#142216]'
                  }`}
              >
                {myCityCount}
              </span>
            </button>

            <button
              type="button"
              id="scope-local"
              onClick={() => setScopeFilter('local')}
              className={`py-2 px-1.5 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer ${scopeFilter === 'local'
                ? 'bg-[#15220f] text-white shadow-xs'
                : 'text-[#526353] hover:bg-white/80 hover:text-[#142216]'
                }`}
            >
              <span>📍 Local</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${scopeFilter === 'local' ? 'bg-white/20 text-white' : 'bg-lime-500/20 text-lime-900'
                  }`}
              >
                {localCount}
              </span>
            </button>

            <button
              type="button"
              id="scope-long"
              onClick={() => setScopeFilter('long')}
              className={`py-2 px-1.5 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer ${scopeFilter === 'long'
                ? 'bg-[#15220f] text-white shadow-xs'
                : 'text-[#526353] hover:bg-white/80 hover:text-[#142216]'
                }`}
            >
              <span>🛣️ Long</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${scopeFilter === 'long' ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-900'
                  }`}
              >
                {longCount}
              </span>
            </button>
          </div>

          {/* 3. Essential Filter Pills Slider: Own Board, T Board & all options in the SAME LINE with slider */}
          <div className="relative flex items-center gap-1.5 w-full">
            {canScrollLeft && (
              <button
                type="button"
                id="filter-slide-left"
                onClick={() => handleSlidePills('left')}
                className="w-7 h-7 rounded-full bg-white text-[#142216] border border-gray-200 shadow-sm flex items-center justify-center shrink-0 hover:bg-gray-100 cursor-pointer active:scale-95 transition-all z-10"
                aria-label="Slide filters left"
              >
                <ChevronLeft size={14} />
              </button>
            )}

            <div
              ref={pillScrollContainerRef}
              className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1 px-0.5 scroll-smooth select-none w-full"
              style={{
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {/* Filters Modal Trigger */}
              <button
                type="button"
                id="open-filters-modal"
                onClick={() => setShowFiltersModal(true)}
                className={`h-7 px-2.5 py-1 text-xs font-semibold flex items-center gap-1.5 rounded-full border transition-all cursor-pointer select-none shrink-0 whitespace-nowrap ${activeSecondaryFilterCount > 0
                  ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                  : 'bg-white/90 text-[#142216] border-gray-200/90 hover:bg-white hover:border-gray-300'
                  }`}
              >
                <SlidersHorizontal size={11} className={activeSecondaryFilterCount > 0 ? 'text-[#daf83c]' : 'text-[#84cc16]'} />
                <span>Filters</span>
                {activeSecondaryFilterCount > 0 && (
                  <span className="w-3.5 h-3.5 rounded-full bg-[#daf83c] text-[#15220f] text-[9px] font-extrabold flex items-center justify-center">
                    {activeSecondaryFilterCount}
                  </span>
                )}
              </button>

              {/* Pill 4: [One-Way] */}
              <button
                type="button"
                id="pill-one-way"
                onClick={() => setModeFilter(modeFilter === 'one_way' ? 'all' : 'one_way')}
                className={`h-7 px-2.5 py-1 text-xs font-semibold flex items-center gap-1 rounded-full border transition-all cursor-pointer select-none shrink-0 whitespace-nowrap ${modeFilter === 'one_way'
                  ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                  : 'bg-white/90 text-[#142216] border-gray-200/90 hover:bg-white hover:border-gray-300'
                  }`}
              >
                <Compass size={11} className={modeFilter === 'one_way' ? 'text-[#daf83c]' : 'text-[#84cc16]'} />
                <span>One-Way</span>
                <span className="text-[10px] opacity-80 font-bold">({oneWayCount})</span>
              </button>

              {/* Pill 5: [Round Trip] */}
              <button
                type="button"
                id="pill-round-trip"
                onClick={() => setModeFilter(modeFilter === 'round_trip' ? 'all' : 'round_trip')}
                className={`h-7 px-2.5 py-1 text-xs font-semibold flex items-center gap-1 rounded-full border transition-all cursor-pointer select-none shrink-0 whitespace-nowrap ${modeFilter === 'round_trip'
                  ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                  : 'bg-white/90 text-[#142216] border-gray-200/90 hover:bg-white hover:border-gray-300'
                  }`}
              >
                <ArrowRightLeft size={11} className={modeFilter === 'round_trip' ? 'text-[#daf83c]' : 'text-[#84cc16]'} />
                <span>Round Trip</span>
                <span className="text-[10px] opacity-80 font-bold">({roundTripCount})</span>
              </button>

              {/* Board: Own Board (In the same line, not down) */}
              <button
                type="button"
                onClick={() => setBoardFilter(boardFilter === 'own_board' ? 'all' : 'own_board')}
                className={`h-7 px-2.5 py-1 text-xs font-semibold flex items-center gap-1 rounded-full border transition-all cursor-pointer select-none shrink-0 whitespace-nowrap ${boardFilter === 'own_board'
                  ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                  : 'bg-white/90 text-[#142216] border-gray-200/90 hover:bg-white hover:border-gray-300'
                  }`}
              >
                <span>🚗 {VEHICLE_CATEGORY_LABEL.own}</span>
                <span className="text-[10px] opacity-80 font-bold">({ownBoardCount})</span>
              </button>

              {/* Board: T Board (In the same line, not down) */}
              <button
                type="button"
                onClick={() => setBoardFilter(boardFilter === 't_board' ? 'all' : 't_board')}
                className={`h-7 px-2.5 py-1 text-xs font-semibold flex items-center gap-1 rounded-full border transition-all cursor-pointer select-none shrink-0 whitespace-nowrap ${boardFilter === 't_board'
                  ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                  : 'bg-white/90 text-[#142216] border-gray-200/90 hover:bg-white hover:border-gray-300'
                  }`}
              >
                <span>🚕 {VEHICLE_CATEGORY_LABEL.t_board}</span>
                <span className="text-[10px] opacity-80 font-bold">({tBoardCount})</span>
              </button>
            </div>

            {canScrollRight && (
              <button
                type="button"
                id="filter-slide-right"
                onClick={() => handleSlidePills('right')}
                className="w-7 h-7 rounded-full bg-white text-[#142216] border border-gray-200 shadow-sm flex items-center justify-center shrink-0 hover:bg-gray-100 cursor-pointer active:scale-95 transition-all z-10"
                aria-label="Slide filters right"
              >
                <ChevronRight size={14} />
              </button>
            )}
          </div>

          {/* 4. Active Filters Summary Bar */}
          {hasAnyFilterActive && (
            <div className="flex items-center justify-between text-xs pt-2.5 border-t border-gray-200/60">
              <span className="text-[#526353] font-medium text-[11px]">
                Showing <strong className="text-[#142216] font-bold">{bookings.length}</strong> of{' '}
                {scopeFilter === 'local'
                  ? `${localCount} Local`
                  : scopeFilter === 'long'
                    ? `${longCount} Long`
                    : `${myCityCount}`}{' '}
                rides
              </span>
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-[#2b3e02] hover:text-[#142216] font-bold flex items-center gap-1 cursor-pointer text-[11px] px-2 py-0.5 rounded-md hover:bg-black/5"
              >
                <RotateCcw size={11} />
                <span>Reset All</span>
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-10 h-10 rounded-full border-2 border-[#15220f]/30 border-t-[#15220f] animate-spin mb-3" />
            <p className="text-sm font-bold text-[#142216]">Loading open rides…</p>
            <p className="text-xs text-[#526353] mt-1">Connecting to live application ride feed</p>
          </div>
        ) : allBookings.length === 0 ? (
          <div className="glass flex flex-col items-center justify-center py-14 px-6 text-center">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center mb-4 border border-white/90 shadow-md"
              style={{
                background: 'linear-gradient(135deg, rgba(218, 248, 60, 0.35) 0%, rgba(255, 255, 255, 0.7) 100%)',
              }}
            >
              <Car size={34} className="text-[#2b3e02]" />
            </div>
            <p className="text-[#142216] font-bold text-lg mb-1">{T.noOpenBookings}</p>
            <p className="text-[#526353] text-xs max-w-xs">New bookings confirmed by car owners will appear instantly here for all drivers</p>
          </div>
        ) : bookings.length === 0 ? (
          <div className="glass flex flex-col items-center justify-center py-12 px-6 text-center">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center mb-3 border border-white/90 shadow-md"
              style={{
                background: 'linear-gradient(135deg, rgba(218, 248, 60, 0.35) 0%, rgba(255, 255, 255, 0.7) 100%)',
              }}
            >
              <Filter size={26} className="text-[#2b3e02]" />
            </div>
            <p className="text-[#142216] font-bold text-base mb-1">No rides match your filters</p>
            <p className="text-[#526353] text-xs max-w-xs mb-4">
              We found {allBookings.length} total open ride{allBookings.length === 1 ? '' : 's'}, but none match your selected filters.
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="btn-brand py-2 px-4 text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <RotateCcw size={13} />
              <span>Reset All Filters</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {bookings.map((booking) => {
              const dateStr = new Date(`${booking.date}T${booking.time}`).toLocaleDateString('en-IN', {
                weekday: 'short', day: 'numeric', month: 'short',
              })
              const isRoundTrip = booking.subTripMode === 'round_trip' || booking.tripType === 'round_trip'
              const isOneWay = !isRoundTrip
              const isLong = checkIsLong(booking)
              const nightAllowanceAmount =
                Number((booking.fareSummary as any)?.nightAllowance) > 0
                  ? Number((booking.fareSummary as any).nightAllowance)
                  : (isLong ? 500 : 200)
              const boardLabel = vehicleCategoryLabel(booking.boardType)

              // Compute true net earnings for display (base - driver fee + night allowance)
              const _bfs = booking.fareSummary as any
              const _bLocal = booking.tripType === 'local'
              const _bDurationH = booking.durationHours || 1
              const _bRatePerDay = booking.ratePerDay || (_bLocal ? 1300 : 1500)
              const _bDriverBase =
                _bfs?.driverBase ||
                (_bLocal ? Math.round((_bDurationH * _bRatePerDay) / 12) : _bRatePerDay * (booking.days || 1))
              const _bDriverFeePercent = _bfs?.driverFeePercent || 3
              const _bDriverFee =
                _bfs?.driverFee != null
                  ? _bfs.driverFee
                  : Math.round(_bDriverBase * (_bDriverFeePercent / 100))
              const _bNightAllowance = isBookingNightPickup(booking) ? nightAllowanceAmount : 0
              const cardNetEarnings =
                _bfs?.driverFee != null && _bfs?.driverPay != null
                  ? _bfs.driverPay
                  : _bDriverBase - _bDriverFee + _bNightAllowance

              const carLabel = booking.car?.name
                ? `${booking.car.name} (${booking.car.type})`
                : booking.carType
              const computedPriority = computeBookingPriority(booking)
              const isUrgent = computedPriority === 'urgent'
              const isHighPriority = computedPriority === 'high'
              const isNormalPriority = computedPriority === 'normal'
              const isHighOrUrgent = isUrgent || isHighPriority
              const isExcludedForThisDriver = Boolean(user?.uid && booking.excludedDriverIds?.includes(user.uid))
              const isAccepting = accepting === booking.id
              const canTake = driverCanTakeTrip(booking, driverAcceptedBookings)
              const route = getTripRouteDetails(booking)
              const isNightTrip = isBookingNightPickup(booking)

              return (
                <div
                  key={booking.id}
                  className={`card space-y-3 relative overflow-hidden transition-all duration-300 ${isNightTrip
                    ? 'night-card'
                    : isHighOrUrgent
                      ? '!border-2 !border-rose-500/80 shadow-[0_8px_30px_rgba(244,63,94,0.18)] hover:shadow-[0_12px_36px_rgba(244,63,94,0.28)] ring-1 ring-rose-400/30'
                      : ''
                    }`}
                  style={
                    isNightTrip
                      ? undefined
                      : isHighOrUrgent
                        ? {
                          background:
                            'linear-gradient(135deg, rgba(255, 241, 242, 0.96) 0%, rgba(255, 255, 255, 0.98) 50%, rgba(254, 226, 226, 0.92) 100%)',
                        }
                        : undefined
                  }
                >
                  {/* High Priority / Urgent In-Flow Ribbon (Daytime only; Night rides retain existing night UI without redesign) */}
                  {isHighOrUrgent && !isNightTrip && (
                    <div className="w-full rounded-2xl px-3.5 py-1.5 mb-1 bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 text-white shadow-xs flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-black text-[11px] tracking-wide uppercase">
                        <Flame size={14} className="text-amber-300 animate-pulse fill-amber-300" />
                        <span>{isUrgent ? 'URGENT • HIGH PRIORITY' : 'HIGH PRIORITY RIDE'}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full backdrop-blur-xs">
                        <Zap size={10} className="text-yellow-300 fill-yellow-300" />
                        <span>Top Driver Feed</span>
                      </div>
                    </div>
                  )}

                  {/* 1. Status & Filter Badges Row (Full Width - Clean Wrap) */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <StatusBadge
                      status={booking.status}
                      cancelledBy={booking.cancelledBy}
                      viewerRole="driver"
                      className={isNightTrip ? 'night-badge-open' : ''}
                    />
                    {isNightTrip && (
                      <span className="badge text-[9px] night-chip-night font-black shadow-xs flex items-center gap-1">
                        <Moon size={10} className="fill-indigo-300 text-indigo-300" />
                        <span>NIGHT (+₹{nightAllowanceAmount})</span>
                      </span>
                    )}
                    {isUrgent && (
                      <span className="badge text-[9px] bg-red-700 text-white font-black uppercase tracking-wide border-red-800 shadow-xs flex items-center gap-1 animate-pulse">
                        <Flame size={10} className="fill-white" />
                        URGENT
                      </span>
                    )}
                    {isHighPriority && (
                      <span className="badge text-[9px] bg-rose-600 text-white font-black uppercase tracking-wide border-rose-700 shadow-xs flex items-center gap-1 animate-pulse">
                        <Flame size={10} className="fill-white" />
                        HIGH PRIORITY
                      </span>
                    )}
                    {isNormalPriority && !isNightTrip && (
                      <span className="badge text-[9px] bg-slate-100 text-slate-700 border border-slate-300 font-bold shadow-2xs">
                        Normal
                      </span>
                    )}
                    {isExcludedForThisDriver && (
                      <span className="badge text-[9px] bg-amber-600 text-white font-bold border-amber-700 shadow-2xs">
                        Cancelled by You
                      </span>
                    )}
                    <span
                      className={`badge text-[9px] font-extrabold ${isNightTrip
                        ? 'night-chip-neutral'
                        : 'bg-white/90 text-[#142216] border border-white/90 shadow-2xs'
                        }`}
                    >
                      {boardLabel}
                    </span>
                    <span
                      className={`badge text-[9px] font-extrabold ${isNightTrip
                        ? 'night-chip-highlight'
                        : 'bg-lime-100 text-[#15220f] border border-lime-300/80 font-bold'
                        }`}
                    >
                      {isLong ? 'Long' : 'Local'}
                    </span>
                    {booking.city && (
                      <span
                        className={`badge text-[9px] font-extrabold ${isNightTrip
                          ? 'night-chip-neutral'
                          : 'bg-white/90 text-[#142216] border border-white/90 font-bold'
                          }`}
                      >
                        📍 {booking.city}
                      </span>
                    )}
                    {booking.isExtended && (
                      <span className="badge badge-completed text-[9px] animate-pulse">
                        Extended
                      </span>
                    )}
                    {isOneWay && (
                      <span
                        className={`badge text-[9px] font-bold flex items-center gap-1 ${isNightTrip
                          ? 'night-chip-neutral !text-amber-300 !border-amber-500/50'
                          : 'bg-amber-100 text-amber-800 border-amber-300'
                          }`}
                      >
                        <Bus size={9} />
                        <span>arranged return</span>
                      </span>
                    )}
                  </div>

                  {/* 2. Route & Timer Box (Side-by-Side as in Design) */}
                  <div
                    className={`p-3 sm:p-3.5 rounded-2xl space-y-2 ${isNightTrip
                      ? 'night-surface-box'
                      : 'bg-white/85 border border-white/90'
                      }`}
                  >
                    <div className="flex flex-col sm:flex-row items-stretch gap-3">
                      {/* Left Column: Route Details */}
                      <div className="min-w-0 flex-1 space-y-2 justify-center flex flex-col">
                        {/* 1. Pickup Location */}
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 shadow-xs mt-0.5 ${isHighOrUrgent
                              ? 'bg-rose-500/15 border border-rose-400/50 text-rose-700'
                              : isNightTrip
                                ? 'bg-indigo-500/25 border border-indigo-400 text-indigo-200'
                                : 'bg-emerald-500/15 border border-emerald-400 text-emerald-700'
                              }`}
                          >
                            <MapPin
                              size={11}
                              className={
                                isHighOrUrgent
                                  ? 'text-rose-600'
                                  : isNightTrip
                                    ? 'text-indigo-200'
                                    : 'text-emerald-700'
                              }
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-[#6e806f]'
                                }`}
                            >
                              Pickup Location
                            </p>
                            <p
                              className={`text-sm font-bold leading-snug break-words ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                                }`}
                            >
                              {route.pickupArea}
                            </p>
                          </div>
                        </div>

                        {/* 2. Reaching Location (For Long Round Trip) */}
                        {route.isLongRoundTrip && (
                          <div
                            className={`flex items-start gap-2.5 pt-2 border-t ${isNightTrip ? 'night-divider' : 'border-gray-100/80'
                              }`}
                          >
                            <div
                              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${isNightTrip
                                ? 'bg-blue-500/25 border border-blue-400 text-blue-200'
                                : 'bg-blue-500/15 border border-blue-400 text-blue-700'
                                }`}
                            >
                              <Compass
                                size={11}
                                className={isNightTrip ? 'text-blue-200' : 'text-blue-700'}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-blue-700'
                                  }`}
                              >
                                Reaching Location
                              </p>
                              <p
                                className={`text-sm font-bold leading-snug break-words ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                                  }`}
                              >
                                {route.reachingArea}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* 3. Final Return Drop-off (for Long Round Trip) OR Destination */}
                        <div
                          className={`flex items-start gap-2.5 pt-2 border-t ${isNightTrip ? 'night-divider' : 'border-gray-100/80'
                            }`}
                        >
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${route.isLongRoundTrip
                              ? isNightTrip
                                ? 'bg-indigo-500/25 border border-indigo-400 text-indigo-200'
                                : 'bg-emerald-500/15 border border-emerald-400'
                              : isNightTrip
                                ? 'bg-cyan-500/25 border border-cyan-400 text-cyan-200'
                                : 'bg-blue-500/15 border border-blue-400'
                              }`}
                          >
                            {isRoundTrip ? (
                              <ArrowRightLeft
                                size={11}
                                className={
                                  route.isLongRoundTrip
                                    ? isNightTrip
                                      ? 'text-indigo-200'
                                      : 'text-emerald-700'
                                    : isNightTrip
                                      ? 'text-cyan-200'
                                      : 'text-blue-700'
                                }
                              />
                            ) : (
                              <Navigation
                                size={11}
                                className={isNightTrip ? 'text-cyan-200' : 'text-blue-700'}
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-[#6e806f]'
                                }`}
                            >
                              {route.isLongRoundTrip
                                ? 'Final Return Drop-off'
                                : isRoundTrip
                                  ? 'Return / Destination'
                                  : 'Destination'}
                            </p>
                            <p
                              className={`text-sm font-bold leading-snug break-words ${isNightTrip ? 'night-val-primary' : 'text-[#28382a]'
                                }`}
                            >
                              {route.isLongRoundTrip
                                ? route.finalReturnArea
                                : isRoundTrip
                                  ? isLong &&
                                    booking.dropoffArea &&
                                    booking.dropoffArea !== 'Returns to pickup' &&
                                    booking.dropoffArea !== 'Return to pickup location'
                                    ? booking.dropoffArea.includes('Return')
                                      ? booking.dropoffArea
                                      : `${booking.dropoffArea} (Return)`
                                    : 'Returns to pickup location'
                                  : booking.dropoffArea}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Right Column: Time Left Until Pickup Widget */}
                      {booking.status !== 'cancelled' && booking.status !== 'completed' && (
                        <div className="w-full sm:w-[235px] shrink-0 flex flex-col justify-center">
                          <RidePickupTimerWidget
                            date={booking.date}
                            time={booking.time}
                            status={booking.status}
                            startDatetime={booking.startDatetime}
                            className="w-full h-full"
                            isNight={isNightTrip}
                            isHighPriority={isHighOrUrgent}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 3. Schedule & Mode Details (Clean Flow) */}
                  <div
                    className={`flex items-center gap-x-3 gap-y-1.5 text-xs flex-wrap px-1 ${isNightTrip ? 'night-val-secondary' : 'text-[#526353]'
                      }`}
                  >
                    <span
                      className={`flex items-center gap-1 font-bold ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                        }`}
                    >
                      {isRoundTrip ? (
                        <ArrowRightLeft
                          size={12}
                          className={isNightTrip ? 'text-indigo-300' : 'text-[#84cc16]'}
                        />
                      ) : (
                        <Compass
                          size={12}
                          className={isNightTrip ? 'text-indigo-300' : 'text-[#84cc16]'}
                        />
                      )}
                      <span>
                        {isRoundTrip
                          ? isLong
                            ? `${booking.durationDays || 1}days Round Trip`
                            : 'Local Round Trip'
                          : isLong
                            ? 'Long One Way'
                            : 'Local One Way'}
                      </span>
                    </span>
                    <span className={isNightTrip ? 'text-slate-400 font-bold' : 'text-gray-300'}>•</span>
                    <span className="flex items-center gap-1">
                      <Calendar
                        size={12}
                        className={isNightTrip ? 'text-indigo-300' : 'text-[#6e806f]'}
                      />
                      <span
                        className={
                          isNightTrip
                            ? 'font-bold night-val-primary'
                            : 'font-medium text-[#142216]'
                        }
                      >
                        {formatDate(booking.date)}
                      </span>
                    </span>
                    <span className={isNightTrip ? 'text-slate-400 font-bold' : 'text-gray-300'}>•</span>
                    <span
                      className={`flex items-center gap-1 font-bold ${isNightTrip ? 'night-time-val' : 'text-[#142216]'
                        }`}
                    >
                      {isNightTrip ? (
                        <Moon size={12} className="text-amber-300 fill-amber-300" />
                      ) : (
                        <Clock size={12} className="text-[#84cc16]" />
                      )}
                      <span>{formatTime12h(booking.time)}</span>
                    </span>
                  </div>

                  {/* 4. Car & Customer Details Summary */}
                  <div
                    className={`p-2.5 rounded-2xl text-xs flex items-center justify-between gap-2 flex-wrap ${isNightTrip
                      ? 'night-surface-box'
                      : 'bg-white/70 border border-white/90'
                      }`}
                  >
                    <span
                      className={`flex items-center gap-2 font-bold capitalize truncate min-w-0 ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                        }`}
                    >
                      <img
                        src={getCarImage(booking.car?.type || booking.carType)}
                        alt="Car"
                        className="w-6 h-4 object-contain shrink-0"
                        loading="lazy"
                      />
                      <span className="truncate">{carLabel}</span>
                    </span>
                    <span
                      className={`text-[11px] capitalize shrink-0 font-medium ${isNightTrip ? 'night-val-muted' : 'text-[#526353]'
                        }`}
                    >
                      {booking.car?.fuelType || 'Petrol'} · {booking.transmission}
                    </span>
                  </div>

                  {/* 5. Owner preview & rating */}
                  <div
                    className={`flex items-center justify-between px-1 text-xs ${isNightTrip ? 'night-val-muted' : 'text-[#526353]'
                      }`}
                  >
                    <span className="flex items-center gap-1">
                      <User
                        size={12}
                        className={isNightTrip ? 'text-indigo-300' : 'text-[#6e806f]'}
                      />
                      <span>
                        Owner:{' '}
                        <strong className={isNightTrip ? 'night-val-primary' : 'text-[#142216]'}>
                          {booking.ownerName}
                        </strong>
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${isNightTrip
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                        : 'bg-amber-500/15 text-amber-900 border border-amber-400/40'
                        }`}
                    >
                      <Star size={9} className="fill-amber-400 text-amber-400" />
                      <span>5.0</span>
                      <span className="opacity-80 font-normal ml-0.5">• Owner</span>
                    </span>
                  </div>

                  {/* 6. Duration + Earn Box */}
                  <div
                    className="grid grid-cols-3 items-center py-2.5 px-3 rounded-2xl border text-center"
                    style={{
                      background: isNightTrip
                        ? 'rgba(15, 23, 42, 0.85)'
                        : isHighOrUrgent
                          ? 'rgba(255, 241, 242, 0.85)'
                          : 'rgba(255, 255, 255, 0.7)',
                      borderColor: isNightTrip
                        ? 'rgba(99, 102, 241, 0.35)'
                        : isHighOrUrgent
                          ? 'rgba(244, 63, 94, 0.35)'
                          : 'rgba(255, 255, 255, 0.8)',
                    }}
                  >
                    <div>
                      <p
                        className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-[#6e806f]'
                          }`}
                      >
                        Duration
                      </p>
                      <p
                        className={`text-xs font-bold mt-0.5 ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                          }`}
                      >
                        {isRoundTrip
                          ? isLong
                            ? `${booking.durationDays || 1} Day${(booking.durationDays || 1) > 1 ? 's' : ''}`
                            : '12h (1 Day)'
                          : `${booking.durationHours || 2} Hours`}
                      </p>
                    </div>
                    <div>
                      <p
                        className={`text-[10px] font-bold uppercase tracking-wider ${isNightTrip ? 'night-label' : 'text-[#6e806f]'
                          }`}
                      >
                        Transmission
                      </p>
                      <p
                        className={`text-xs font-bold capitalize mt-0.5 ${isNightTrip ? 'night-val-primary' : 'text-[#142216]'
                          }`}
                      >
                        {booking.transmission}
                      </p>
                    </div>
                    <div>
                      <p
                        className={`text-[10px] font-bold uppercase tracking-wider ${isHighOrUrgent ? 'text-rose-700' : isNightTrip ? 'text-emerald-300' : 'text-[#6e806f]'
                          }`}
                      >
                        You earn
                      </p>
                      <p
                        className={`text-base font-black mt-0.5 ${isHighOrUrgent ? 'text-rose-700' : isNightTrip ? 'night-earn-val' : 'text-[#142216]'
                          }`}
                      >
                        {PRICING.currency}
                        {cardNetEarnings}
                      </p>
                    </div>
                  </div>

                  {/* Night Drive Allowance Highlight Chip */}
                  {isNightTrip && (
                    <div className="flex items-center justify-center gap-1.5 text-[10px] font-extrabold night-allowance-banner px-2.5 py-1 rounded-xl -mt-1 shadow-xs">
                      <Moon size={11} className="text-amber-300 fill-amber-300" />
                      <span>Includes ₹{nightAllowanceAmount} Night Drive Allowance</span>
                    </div>
                  )}

                  {/* 7. Actions: View Details + Accept */}
                  {/* Scheduling Conflict Banner */}
                  {!canTake.ok && (
                    <div className="w-full rounded-xl p-2.5 bg-amber-500/15 border border-amber-400/40 text-amber-950 text-xs flex items-start gap-2 shadow-2xs">
                      <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="font-extrabold text-[10px] uppercase tracking-wider text-white">
                          {canTake.reason.includes('Active trip') ? 'Active Ride In Progress' : 'Scheduling Conflict'}
                        </p>
                        <p className="text-[11px] leading-tight text-white font-medium">
                          {canTake.reason}
                        </p>
                      </div>
                    </div>
                  )}

                  {booking.commissionOption && (
                    <p
                      id={`commission-note-${booking.id}`}
                      className="w-full rounded-lg px-2.5 py-1.5 bg-white/85 border border-[#142216]/10 text-[10.5px] font-semibold text-[#142216]"
                    >
                      {booking.commissionOption === 'owner_upfront'
                        ? `✅ Owner paid their commission · you pay ${(booking.fareSummary as any)?.driverFeePercent ?? 3}% after the ride`
                        : `💵 Owner pays you fare + their commission · you pay ActDrive ${(booking.fareSummary as any)?.driverFeePercent ?? 6}% after the ride`}
                    </p>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      id={`btn-view-details-${booking.id}`}
                      onClick={() => setPreviewBooking(booking)}
                      className={`btn-liquid-glass flex-1 !py-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${isNightTrip
                        ? 'night-btn-view'
                        : isHighOrUrgent
                          ? 'border-rose-300/80 text-rose-950 bg-white/95 hover:bg-white'
                          : ''
                        }`}
                    >
                      <Info
                        size={14}
                        className={
                          isNightTrip
                            ? 'text-indigo-300'
                            : isHighOrUrgent
                              ? 'text-rose-600'
                              : 'text-[#84cc16]'
                        }
                      />
                      <span>View Trip Details</span>
                    </button>

                    {!canTake.ok ? (
                      <button
                        type="button"
                        id={`btn-conflict-${booking.id}`}
                        disabled
                        className="btn-liquid-glass flex-1 !py-2 text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300 opacity-80 cursor-not-allowed flex items-center justify-center gap-1.5 shadow-2xs"
                      >
                        <AlertTriangle size={13} className="text-amber-600" />
                        <span>{canTake.reason.includes('Active trip') ? 'Ride in Progress' : 'Conflict'}</span>
                      </button>
                    ) : isExcludedForThisDriver ? (
                      <button
                        type="button"
                        id={`btn-accept-${booking.id}`}
                        className="btn-liquid-glass flex-1 !py-2 text-xs font-bold text-amber-900 border-amber-400/80 bg-amber-50/90 shadow-2xs hover:bg-amber-100 cursor-pointer"
                        onClick={() =>
                          toast.error(
                            'You previously requested cancellation for this trip. Other drivers are prioritized to accept it.'
                          )
                        }
                      >
                        <span>Cancelled by You</span>
                      </button>
                    ) : (
                      <button
                        id={`btn-accept-${booking.id}`}
                        className={`flex-1 !py-2 text-xs font-black flex items-center justify-center gap-1.5 rounded-full transition-all duration-200 cursor-pointer shadow-md ${isNightTrip
                          ? 'night-btn-accept'
                          : isHighOrUrgent
                            ? 'text-rose-950 font-black border border-rose-500 hover:brightness-105 active:scale-95'
                            : 'btn-brand'
                          }`}
                        disabled={!!accepting}
                        onClick={() => handleAccept(booking.id)}
                      >
                        {isAccepting ? (
                          <div className={`w-4 h-4 border-2 rounded-full animate-spin ${!isNightTrip && isHighOrUrgent ? 'border-rose-950/30 border-t-rose-950' : 'border-white/30 border-t-white'}`} />
                        ) : (
                          <>
                            <span className={!isNightTrip && isHighOrUrgent ? 'text-rose-950 font-black' : ''}>{T.acceptRide}</span>
                            <ArrowRight size={14} className={!isNightTrip && isHighOrUrgent ? 'text-rose-950 stroke-[2.5]' : ''} />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            FULL TRIP DETAILS INSPECTION MODAL (BEFORE ACCEPTING)
           ══════════════════════════════════════════════════════════════ */}
        {previewBooking && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center pb-20 p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="glass-panel w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-4 border border-white shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/60 pb-3">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center ${previewBooking.isUrgent ||
                      previewBooking.priority === 'urgent' ||
                      previewBooking.priority === 'high' ||
                      Boolean(previewBooking.reopenedAt)
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#15220f] text-[#daf83c]'
                      }`}
                  >
                    {previewBooking.isUrgent ||
                      previewBooking.priority === 'urgent' ||
                      previewBooking.priority === 'high' ? (
                      <Flame size={16} />
                    ) : (
                      <Car size={16} />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-base font-bold text-white">Full Trip Details</h3>
                      {(previewBooking.isUrgent || previewBooking.priority === 'urgent' || computeBookingPriority(previewBooking) === 'urgent') && (
                        <span className="badge text-[9px] bg-red-700 text-white font-black uppercase">
                          URGENT
                        </span>
                      )}
                      {computeBookingPriority(previewBooking) === 'high' && (
                        <span className="badge text-[9px] bg-rose-600 text-white font-black uppercase">
                          HIGH PRIORITY
                        </span>
                      )}
                      {computeBookingPriority(previewBooking) === 'normal' && (
                        <span className="badge text-[9px] bg-slate-100 text-slate-700 border border-slate-300 font-bold">
                          Normal
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white">Inspect complete trip specifics before accepting</p>
                  </div>
                </div>
                <button
                  id="btn-close-trip-modal"
                  type="button"
                  onClick={() => setPreviewBooking(null)}
                  className="w-8 h-8 rounded-full bg-white/70 border border-white flex items-center justify-center text-[#142216] hover:bg-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Route */}
              {(() => {
                const previewRoute = getTripRouteDetails(previewBooking)
                return (
                  <div className="p-3.5 rounded-2xl bg-white/80 border border-white space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-[#526353]">
                      <MapPin size={12} className="text-[#84cc16]" />
                      <span>Route ({previewBooking.city})</span>
                    </div>
                    <div className="space-y-2">
                      {/* 1. Pickup Location */}
                      <div className="flex items-start gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#84cc16] mt-1 shrink-0" />
                        <div>
                          <p className="text-xs text-[#526353] font-semibold">Pickup Location</p>
                          <p className="text-sm font-bold text-[#142216]">{previewRoute.pickupAddress}</p>
                        </div>
                      </div>

                      {/* 2. Reaching Location (For Long Round Trip) */}
                      {previewRoute.isLongRoundTrip && (
                        <div className="flex items-start gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 mt-1 shrink-0" />
                          <div>
                            <p className="text-xs text-blue-700 font-bold">Reaching Location</p>
                            <p className="text-sm font-bold text-[#142216]">{previewRoute.reachingLocation}</p>
                          </div>
                        </div>
                      )}

                      {/* 3. Final Return Drop-off (for Long Round Trip) OR Destination */}
                      <div className="flex items-start gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-700 mt-1 shrink-0" />
                        <div>
                          <p className="text-xs text-[#526353] font-semibold">
                            {previewRoute.isLongRoundTrip ? 'Final Return Drop-off' : 'Destination'}
                          </p>
                          <p className="text-sm font-bold text-[#142216]">
                            {previewRoute.isLongRoundTrip
                              ? previewRoute.finalReturnDropoff
                              : previewBooking.subTripMode === 'round_trip' || previewBooking.tripType === 'round_trip'
                                ? 'Returns to pickup location'
                                : previewBooking.dropoffArea}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Schedule (Formatted with AM/PM!) */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
                  <span className="text-[#526353] flex items-center gap-1">
                    <Calendar size={12} />
                    <span>Pickup Date</span>
                  </span>
                  <p className="font-bold text-sm text-[#142216]">{formatDate(previewBooking.date)}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
                  <span className="text-[#526353] flex items-center gap-1">
                    <Clock size={12} className="text-[#84cc16]" />
                    <span>Pickup Time</span>
                  </span>
                  <p className="font-bold text-sm text-[#142216]">{formatTime12h(previewBooking.time)}</p>
                </div>
              </div>

              {/* Vehicle Specs */}
              <div className="p-3.5 rounded-2xl bg-white/70 border border-white space-y-2 text-xs">
                <span className="font-bold text-[#142216] flex items-center gap-1.5">
                  <Car size={13} className="text-[#84cc16]" />
                  <span>Vehicle Specifications</span>
                </span>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#526353]">
                  <div>
                    <span>Car Model: </span>
                    <strong className="text-[#142216]">{previewBooking.car?.name || previewBooking.carType}</strong>
                  </div>
                  <div>
                    <span>Transmission: </span>
                    <strong className="text-[#142216] capitalize">{previewBooking.transmission}</strong>
                  </div>
                  <div>
                    <span>Fuel: </span>
                    <strong className="text-[#142216] capitalize">{previewBooking.car?.fuelType || 'Petrol'}</strong>
                  </div>
                  <div>
                    <span>Board Type: </span>
                    <strong className="text-[#142216]">
                      {vehicleCategoryLabel(previewBooking.boardType)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Owner Info & Essential Rating */}
              <div className="p-3.5 rounded-2xl bg-white/70 border border-white flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-[#15220f] text-white flex items-center justify-center font-bold">
                    {previewBooking.ownerName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-bold text-sm text-[#142216]">{previewBooking.ownerName}</p>
                    <p className="text-[10px] text-[#526353]">Car Owner · {previewBooking.city}</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-900 border border-amber-400/40 text-xs font-bold">
                    <Star size={11} className="fill-amber-500 text-amber-500" />
                    <span>5.0 Rating</span>
                  </span>
                  <p className="text-[10px] text-emerald-800 font-semibold mt-0.5">Verified Owner</p>
                </div>
              </div>

              {/* Special Notes from Owner */}
              {previewBooking.notes && (
                <div className="p-3 rounded-2xl bg-white/70 border border-white text-xs space-y-1">
                  <span className="font-bold text-[#142216] flex items-center gap-1">
                    <FileText size={12} className="text-[#84cc16]" />
                    <span>Owner Instructions:</span>
                  </span>
                  <p className="text-[#526353] italic">"{previewBooking.notes}"</p>
                </div>
              )}

              {/* Policy Notices */}
              {previewBooking.subTripMode === 'one_way' || previewBooking.tripType === 'one_way' ? (
                <div className="p-3 rounded-2xl bg-white/70 border border-amber-300 text-xs flex items-start gap-2">
                  <Bus size={16} className="text-amber-800 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-amber-950 leading-relaxed">
                    <strong>Return Transport Included:</strong> On one-way trips, the vehicle owner is required to arrange and pay for your return transport back home from the drop location.
                  </p>
                </div>
              ) : null}

              {/* Driver Net Pay Card */}
              {(() => {
                const fs = previewBooking.fareSummary as any
                const isLocal = previewBooking.tripType === 'local'
                const durationH = previewBooking.durationHours || 1
                const ratePerDay = previewBooking.ratePerDay || (isLocal ? 1300 : 1500)
                const driverBase =
                  fs?.driverBase ||
                  (isLocal ? Math.round((durationH * ratePerDay) / 12) : ratePerDay * (previewBooking.days || 1))
                const driverFeePercent = fs?.driverFeePercent || 3
                const driverFee =
                  fs?.driverFee != null
                    ? fs.driverFee
                    : Math.round(driverBase * (driverFeePercent / 100))
                const hasNight = Boolean(fs?.nightAllowance > 0 || fs?.isNightPickup)
                const nightAllowance = hasNight
                  ? fs?.nightAllowance ||
                  (previewBooking.tripType === 'long' || previewBooking.tripType === 'round_trip' ? 500 : 200)
                  : 0
                const netEarnings =
                  fs?.driverFee != null && fs?.driverPay != null
                    ? fs.driverPay
                    : driverBase - driverFee + nightAllowance

                return (
                  <div className="p-4 rounded-2xl bg-linear-to-br from-[#daf83c]/30 to-white/90 border border-white shadow-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-white font-semibold">Your Net Earnings</p>
                        <p className="text-2xl font-extrabold text-[#142216]">
                          ₹{netEarnings}
                        </p>
                        <p className="text-[10px] text-white mt-0.5">
                          {fs?.formula || `${durationH}h duty`}
                        </p>
                      </div>
                      <span className="badge badge-completed text-xs font-bold">
                        {previewBooking.commissionOption === 'owner_upfront' ? '✅ Owner paid commission' : '💵 Owner pays you'}
                      </span>
                    </div>

                    {/* Detailed Breakdown */}
                    <div className="pt-2 border-t border-white/60 text-xs space-y-1">
                      <div className="flex justify-between text-stone-600">
                        <span>Base Driving Fare:</span>
                        <span className="font-semibold text-stone-900">
                          ₹{driverBase}
                        </span>
                      </div>
                      {previewBooking.commissionOption === 'driver_full' && Number(fs?.ownerFee) > 0 && (
                        <div className="flex justify-between text-stone-600">
                          <span>Owner's commission (owner pays you):</span>
                          <span className="font-semibold text-stone-900">+₹{fs.ownerFee}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-rose-700">
                        <span>ActDrive commission ({driverFeePercent}%, you pay after the ride):</span>
                        <span className="font-semibold">
                          -₹{driverFee}
                        </span>
                      </div>
                      {hasNight && (
                        <div className="flex justify-between text-amber-800 font-semibold">
                          <span>Night Duty Allowance:</span>
                          <span>+₹{nightAllowance}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-2 rounded-xl bg-white/70 text-[10px] text-stone-600">
                      {previewBooking.commissionOption === 'owner_upfront'
                        ? `💡 The owner already paid their commission. Collect ₹${Number(fs?.modeBCashFare) || driverBase + nightAllowance} from the owner after the ride, then pay your ${driverFeePercent}% commission to ActDrive by UPI.`
                        : previewBooking.commissionOption === 'driver_full'
                          ? `💡 The owner pays you ₹${Number(fs?.modeBCashFare) || driverBase + nightAllowance} (fare + their commission) after the ride. You then pay ActDrive ${driverFeePercent}% by UPI.`
                          : '💡 Collect the fare from the car owner after the ride, then pay your commission to ActDrive by UPI.'}
                    </div>
                  </div>
                )
              })()}

              {/* Conflict Banner in Modal */}
              {previewBooking && checkDriverRideConflict(previewBooking, driverAcceptedBookings).hasConflict && (
                <div className="rounded-xl p-3 bg-amber-500/15 border border-amber-400/50 text-amber-950 text-xs flex items-start gap-2 shadow-2xs">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="font-extrabold text-[11px] uppercase tracking-wider text-white">
                      Cannot Accept This Trip
                    </p>
                    <p className="text-xs text-white font-medium leading-snug mt-0.5">
                      You already have a ride scheduled during this time. Please choose another ride.
                    </p>
                  </div>
                </div>
              )}

              {/* Accept inside modal */}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPreviewBooking(null)}
                  className="btn-liquid-glass flex-1 py-3 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
                {previewBooking && checkDriverRideConflict(previewBooking, driverAcceptedBookings).hasConflict ? (
                  <button
                    type="button"
                    disabled
                    className="btn-liquid-glass flex-2 py-3 text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300 opacity-80 cursor-not-allowed flex items-center justify-center gap-1.5 shadow-2xs"
                  >
                    <AlertTriangle size={15} className="text-amber-600" />
                    <span>Schedule Conflict (Unavailable)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    id="btn-modal-accept-ride"
                    disabled={!!accepting}
                    onClick={async () => {
                      const id = previewBooking.id
                      setPreviewBooking(null)
                      await handleAccept(id)
                    }}
                    className="btn-brand flex-2 py-3 text-xs font-bold"
                  >
                    <span>Accept Ride (₹{previewBooking.driverPay})</span>
                    <ArrowRight size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        {/* ══════════════════════════════════════════════════════════════
            ADVANCED FILTERS & SORT MODAL FOR DRIVERS
           ══════════════════════════════════════════════════════════════ */}
        {showFiltersModal && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center pb-20 p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="glass-panel w-full sm:max-w-md max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-4 border border-white shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/60 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-[#15220f] text-[#daf83c] flex items-center justify-center">
                    <SlidersHorizontal size={16} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#142216]">Filter & Sort Rides</h3>
                    <p className="text-[11px] text-[#526353]">Customise which open rides you want to see</p>
                  </div>
                </div>
                <button
                  type="button"
                  id="btn-close-filter-modal"
                  onClick={() => setShowFiltersModal(false)}
                  className="w-8 h-8 rounded-full bg-white/70 border border-white flex items-center justify-center text-[#142216] hover:bg-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Filter Section: Trip Scope (Local vs Long) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#142216]">Trip Scope</label>
                  <span className="text-[10px] text-[#6e806f]">Local City Duty vs Outstation</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'all', label: 'All', count: allBookings.length },
                    { id: 'local', label: '📍 Local', count: localCount },
                    { id: 'long', label: '🛣️ Long', count: longCount },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setScopeFilter(item.id as any)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${scopeFilter === item.id
                        ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                        : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                        }`}
                    >
                      <div>{item.label}</div>
                      <div className="text-[10px] opacity-75 font-normal mt-0.5">({item.count})</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Section: Route Mode */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#142216]">Trip Direction</label>
                  <span className="text-[10px] text-[#6e806f]">Round Trip vs One Way</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'all', label: 'All Modes', count: scopedBookings.length },
                    { id: 'round_trip', label: '🔄 Round Trip', count: roundTripCount },
                    { id: 'one_way', label: '➡️ One Way', count: oneWayCount },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setModeFilter(item.id as any)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${modeFilter === item.id
                        ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                        : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                        }`}
                    >
                      <div>{item.label}</div>
                      <div className="text-[10px] opacity-75 font-normal mt-0.5">({item.count})</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Section: Board Type */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#142216]">Vehicle Board Type</label>
                  <span className="text-[10px] text-[#6e806f]">Private vs Commercial</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'all', label: 'All Boards', count: scopedBookings.length },
                    { id: 'own_board', label: `🚗 ${VEHICLE_CATEGORY_LABEL.own}`, count: ownBoardCount },
                    { id: 't_board', label: `🚕 ${VEHICLE_CATEGORY_LABEL.t_board}`, count: tBoardCount },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setBoardFilter(item.id as any)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${boardFilter === item.id
                        ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                        : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                        }`}
                    >
                      <div>{item.label}</div>
                      <div className="text-[10px] opacity-75 font-normal mt-0.5">({item.count})</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Section: Schedule */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#142216]">Schedule</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'all', label: 'All Dates' },
                    { id: 'today', label: '📅 Today' },
                    { id: 'upcoming', label: '⏳ Upcoming' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDateFilter(item.id as any)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${dateFilter === item.id
                        ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                        : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                        }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Section: Sort By */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#142216]">Sort Order</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'soonest', label: '⏱️ Soonest First' },
                    { id: 'highest_pay', label: '💰 Highest Pay' },
                    { id: 'duration', label: '⏳ Longest Duty' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSortBy(item.id as any)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${sortBy === item.id
                        ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                        : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                        }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Section: City (if any exist) */}
              {availableCities.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#142216]">City</label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCityFilter('all')}
                      className={`py-1.5 px-3 rounded-full text-xs font-semibold border transition-all cursor-pointer ${cityFilter === 'all'
                        ? 'bg-[#15220f] text-white border-[#15220f]'
                        : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                        }`}
                    >
                      All Cities
                    </button>
                    {availableCities.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCityFilter(c)}
                        className={`py-1.5 px-3 rounded-full text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1 ${cityFilter.toLowerCase() === c.toLowerCase()
                          ? 'bg-[#15220f] text-white border-[#15220f]'
                          : 'bg-white/70 text-[#142216] border-white/80 hover:bg-white'
                          }`}
                      >
                        <MapPin size={10} className={cityFilter.toLowerCase() === c.toLowerCase() ? 'text-[#daf83c]' : 'text-[#84cc16]'} />
                        <span>{c}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-2 pt-3 border-t border-white/60">
                <button
                  type="button"
                  id="btn-reset-filters-modal"
                  onClick={resetAllFilters}
                  className="btn-liquid-glass flex-1 py-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={14} />
                  <span>Reset All</span>
                </button>
                <button
                  type="button"
                  id="btn-apply-filters-modal"
                  onClick={() => setShowFiltersModal(false)}
                  className="btn-brand flex-2 py-3 text-xs font-bold"
                >
                  <span>Show {bookings.length} Ride{bookings.length === 1 ? '' : 's'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
