import { useState, useEffect, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { updateSupabaseUserProfile } from '@/services/supabaseService'
import { useAuth } from '@/hooks/useAuth'
import { isOwnerProfileComplete } from '@/lib/authFlow'
import { createBooking, saveUserCar, getUserSavedCars } from '@/hooks/useBookings'
import { usePaymentSettings } from '@/hooks/useCommissionPayments'
import { getOwnerCommissionForBooking } from '@/services/commissionService'
import { commissionPlan, isValidUpiId, type CommissionOption } from '@/lib/commission'
import { VEHICLE_CATEGORY_OPTIONS, vehicleCategoryLabel } from '@/constants/vehicleCategory'
import { T } from '@/constants/text'
import { useRates } from '@/hooks/useRates'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { MapLocationPicker, calculateDistanceKm } from '@/components/booking/MapLocationPicker'
import { TripRouteMap } from '@/components/booking/TripRouteMap'
import {
  VEHICLE_BODY_TYPES,
  CAR_MODEL_SUGGESTIONS_BY_TYPE,
  ALL_CAR_MODEL_SUGGESTIONS,
} from '@/constants/vehicleBodyTypes'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { urgentBookingSchema, UrgentBookingInput } from '@/lib/bookingValidation'
import toast from 'react-hot-toast'
import {
  TripType,
  BoardType,
  CarType,
  FuelType,
  Transmission,
  LocationPoint,
  SavedCar,
  PaymentMode,
  City,
} from '@/types'
import { requestNotificationPermission } from '@/lib/fcm'
import { isNativeApp } from '@/lib/native'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import { computeBookingPriority } from '@/lib/bookingPriority'
import {
  calculateEstimatedEndDatetime,
  resolveNearestCity,
  DEFAULT_CITIES,
  SERVICE_AREA_RADIUS_KM,
} from '@/lib/cityRoutes'
import { hasCoordinates } from '@/lib/geocoding'
import { computeFare, FIXED_PLATFORM_FEES } from '@/lib/fareEngine'
import {
  Calendar,
  Clock,
  Car,
  Bookmark,
  Sparkles,
  ArrowRight,
  Utensils,
  Home,
  MapPin,
  Check,
  Receipt,
  AlertCircle,
  Compass,
  ArrowRightLeft,
  Navigation,
  RotateCcw,
  Bus,
  Moon,
  Info,
  Plane,
  Zap,
} from 'lucide-react'

const FUEL_TYPES: { type: FuelType; label: string }[] = [
  { type: 'petrol', label: 'Petrol' },
  { type: 'diesel', label: 'Diesel' },
  { type: 'cng', label: 'CNG' },
  { type: 'hybrid', label: 'Hybrid' },
  { type: 'electric', label: 'Electric' },
  { type: 'other', label: 'Other' },
]

const TRANSMISSIONS: { type: Transmission; label: string }[] = [
  { type: 'manual', label: 'Manual' },
  { type: 'automatic', label: 'Automatic' },
]

const HOURS_LIST = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const DAYS_PRESETS = [1, 2, 3, 4, 5, 7, 10, 14]

export default function CreateBookingPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, userDoc } = useAuth()

  // 1. Main Trip Type from URL: 'local' vs 'long' vs 'airport'
  const rawTripType = (searchParams.get('tripType') as TripType) || 'local'
  const isMainAirport = rawTripType === 'airport'
  const isMainLong = rawTripType === 'long' || rawTripType === 'round_trip'
  const mainTripType: 'local' | 'long' | 'airport' = isMainAirport
    ? 'airport'
    : isMainLong
      ? 'long'
      : 'local'

  // 2. Sub Selector: One Way vs Round Trip inside the chosen flow (Airport is always one_way transfer)
  const initialMode =
    isMainAirport
      ? 'one_way'
      : rawTripType === 'round_trip'
        ? 'round_trip'
        : (searchParams.get('mode') as 'one_way' | 'round_trip') || 'one_way'
  const [subTripMode, setSubTripMode] = useState<'one_way' | 'round_trip'>(initialMode)

  // Airport-specific options
  const [airportTransferType, setAirportTransferType] = useState<'pickup' | 'drop'>('pickup')
  const [flightNumber, setFlightNumber] = useState('')

  // 3. Hours Selector (1 to 12 hrs): Used for Local (all) & Long One Way
  const [tripHours, setTripHours] = useState<number>(3)

  // 4. Days Selector: Used for Long Round Trip
  const initialDays = parseInt(searchParams.get('durationDays') || '2', 10)
  const [durationDays, setDurationDays] = useState<number>(Math.max(1, initialDays))

  // 5. Vehicle Category: ONLY for Long Trips (Private Car vs Commercial Car)
  const initialBoard = (searchParams.get('boardType') as BoardType) || 'own'
  const [boardType, setBoardType] = useState<BoardType>(initialBoard)

  // React Hook Form + Zod for Urgent Booking toggle
  const { register, watch } = useForm<z.input<typeof urgentBookingSchema>, any, UrgentBookingInput>({
    resolver: zodResolver(urgentBookingSchema),
    defaultValues: {
      is_urgent: false,
    },
  })
  const isUrgent = watch('is_urgent')

  // 6. Rates from configuration
  const { rates } = useRates()
  const ownBoardLongRate = rates.long.own || 1500
  const tBoardLongRate = rates.long.t || 1200
  const ownBoardLocalRate = rates.local.own || 1300
  const tBoardLocalRate = rates.local.t || 1000

  // Vehicle Category applies to all trip types (Private Car vs Commercial Car)
  const shouldShowBoardType = true

  // 8. Served cities: the same built-in list drivers choose their city from. The booking's
  //    dispatch city is derived from the pickup pin — drivers are matched on it.
  const servedCities: City[] = DEFAULT_CITIES

  // 9. Locations: dynamic non-mock, starting completely empty until selected
  const [pickupLoc, setPickupLoc] = useState<LocationPoint>({
    lat: 0,
    lng: 0,
    address: '',
    landmark: '',
  })

  const [dropLoc, setDropLoc] = useState<LocationPoint | null>(null)

  const pickupPinned = Boolean(pickupLoc.address.trim() && hasCoordinates(pickupLoc))
  const dropPinned = Boolean(dropLoc && dropLoc.address.trim() && hasCoordinates(dropLoc))

  /** Served city nearest the pickup pin — becomes the booking's city for driver matching. */
  const serviceCity = useMemo<City | null>(
    () =>
      pickupPinned
        ? resolveNearestCity(pickupLoc.lat, pickupLoc.lng, servedCities, SERVICE_AREA_RADIUS_KM)
        : null,
    [pickupPinned, pickupLoc.lat, pickupLoc.lng, servedCities]
  )
  /** Served city nearest the drop pin (for outstation timing); falls back to the pickup city. */
  const dropServiceCity = useMemo<City | null>(
    () =>
      dropPinned && dropLoc
        ? resolveNearestCity(dropLoc.lat, dropLoc.lng, servedCities, SERVICE_AREA_RADIUS_KM)
        : null,
    [dropPinned, dropLoc, servedCities]
  )

  /** Owner's profile city (if served) — used to rank search results before a pin exists. */
  const homeCity = useMemo<City | null>(() => {
    const raw = (userDoc?.city || '').toLowerCase().trim()
    if (!raw) return null
    return servedCities.find((c) => c.id === raw || c.name.toLowerCase() === raw) || null
  }, [userDoc?.city, servedCities])

  const searchBias = pickupPinned
    ? { lat: pickupLoc.lat, lng: pickupLoc.lng }
    : homeCity
      ? { lat: homeCity.lat, lng: homeCity.lng }
      : null

  // 10. Dates & Times Schedule
  const today = new Date().toISOString().split('T')[0]
  const [startDate, setStartDate] = useState(today)
  const [startTime, setStartTime] = useState(() => {
    const d = new Date()
    d.setMinutes(d.getMinutes() + 60)
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = d.getMinutes() < 30 ? '30' : '00'
    return `${hh}:${mm}`
  })

  const calculateReturnDate = (start: string, days: number) => {
    const d = new Date(start)
    // The date input can be emptied (phone date pickers have a "Clear" button) —
    // keep the current value instead of crashing on an invalid date.
    if (!start || isNaN(d.getTime())) return start
    // 1-day trips return on the same day (e.g. start Oct 30 -> return Oct 30)
    // Multi-day trips return on (start + days - 1)
    const addDays = Math.max(0, days - 1)
    d.setDate(d.getDate() + addDays)
    return d.toISOString().split('T')[0]
  }

  const [returnDate, setReturnDate] = useState(() => calculateReturnDate(today, durationDays))
  const [returnTime, setReturnTime] = useState('18:00')

  const startHour = parseInt(startTime.split(':')[0], 10) || 0
  const isAfter6PM = startHour >= 18
  const isOvernightRoundTrip = mainTripType === 'long' && subTripMode === 'round_trip' && isAfter6PM

  useEffect(() => {
    if (isOvernightRoundTrip && durationDays < 2) {
      setDurationDays(2)
    }
  }, [isOvernightRoundTrip, durationDays])

  useEffect(() => {
    if (subTripMode === 'round_trip') {
      setReturnDate(calculateReturnDate(startDate, durationDays))
    }
  }, [startDate, durationDays, subTripMode])

  const startIso = `${startDate}T${startTime}`
  const endIso =
    mainTripType === 'long' && subTripMode === 'round_trip'
      ? `${returnDate}T${returnTime}`
      : startIso

  const normalizedCity = (serviceCity?.id || 'coimbatore').toLowerCase().trim()
  const normalizedDropCity = (dropServiceCity?.id || normalizedCity).toLowerCase().trim()

  const recordedTripType: TripType =
    mainTripType === 'airport'
      ? 'airport'
      : subTripMode === 'round_trip'
        ? mainTripType === 'long'
          ? 'round_trip'
          : 'local'
        : mainTripType === 'long'
          ? 'long'
          : 'one_way'

  const estimatedEndIso = useMemo(() => {
    return calculateEstimatedEndDatetime({
      tripType: recordedTripType,
      subTripMode,
      city: normalizedCity,
      dropCity: subTripMode === 'round_trip' && mainTripType !== 'long' ? normalizedCity : normalizedDropCity,
      startDatetime: startIso,
      endDatetime: endIso,
      durationHours: subTripMode === 'round_trip' ? durationDays * 12 : tripHours,
      durationDays,
    })
  }, [recordedTripType, subTripMode, mainTripType, normalizedCity, normalizedDropCity, startIso, endIso, durationDays, tripHours])

  const computedFare = useMemo(() => {
    return computeFare({
      tripType: mainTripType,
      subTripMode,
      boardType,
      startDatetime: startIso,
      endDatetime: mainTripType === 'long' && subTripMode === 'round_trip' ? endIso : undefined,
      estimatedEndDatetime: subTripMode === 'one_way' ? estimatedEndIso : undefined,
      durationHours: tripHours,
      durationDays,
      customConfig: {
        localOwnDay: ownBoardLocalRate,
        localTDay: tBoardLocalRate,
        longOwnDay: ownBoardLongRate,
        longTDay: tBoardLongRate,
        localOwnerFeePercent: rates.localOwnerFeePercent,
        localDriverFeePercent: rates.localDriverFeePercent,
        longOwnerFeePercent: rates.longOwnerFeePercent,
        longDriverFeePercent: rates.longDriverFeePercent,
      },
    })
  }, [
    mainTripType,
    subTripMode,
    boardType,
    startIso,
    endIso,
    estimatedEndIso,
    tripHours,
    durationDays,
    ownBoardLocalRate,
    tBoardLocalRate,
    ownBoardLongRate,
    tBoardLongRate,
    rates.localOwnerFeePercent,
    rates.localDriverFeePercent,
    rates.longOwnerFeePercent,
    rates.longDriverFeePercent,
  ])

  const driverFare = computedFare.driverFare
  const driverBase = computedFare.driverBase
  const nightAllowance = computedFare.nightAllowance
  const isNightPickup = computedFare.isNightPickup
  const billedDays = computedFare.billedDays
  const driverFareFormula = computedFare.formula
  const ownerFee = computedFare.fareSummary.ownerFee
  const driverFee = computedFare.fareSummary.driverFee
  const gstEnabled = Boolean(computedFare.fareSummary.gstEnabled)
  const ownerGst = computedFare.fareSummary.ownerGst || 0
  const modeBPayable = computedFare.fareSummary.modeBPayable || ownerFee
  const modeBCashFare = computedFare.fareSummary.modeBCashFare || (driverBase + nightAllowance)
  const applicationFee = ownerFee
  const secureFee = 0
  const convenienceFee = 0
  const fixedFeesTotal = ownerFee
  const totalPayable = computedFare.totalPayable
  const effectiveDays = billedDays
  const activeDailyRate =
    mainTripType === 'local'
      ? (boardType === 'own' ? ownBoardLocalRate : tBoardLocalRate)
      : (boardType === 'own' ? ownBoardLongRate : tBoardLongRate)

  // ActDrive's commission: paid by the owner upfront over UPI, or by the driver after the ride.
  const { settings: paymentSettings } = usePaymentSettings()
  const upiPaymentsReady = isValidUpiId(paymentSettings.upiId)
  const commissionRates = paymentSettings
  const [commissionOption, setCommissionOption] = useState<CommissionOption>('owner_upfront')
  useEffect(() => {
    if (!upiPaymentsReady && commissionOption === 'owner_upfront') setCommissionOption('driver_full')
  }, [upiPaymentsReady, commissionOption])
  const fareToDriver = driverBase + nightAllowance
  const upfrontPlan = commissionPlan('owner_upfront', driverBase, fareToDriver, commissionRates)
  const driverFullPlan = commissionPlan('driver_full', driverBase, fareToDriver, commissionRates)
  const activePlan = commissionOption === 'owner_upfront' ? upfrontPlan : driverFullPlan

  // 11. Car Details with Car Images
  const [carType, setCarType] = useState<CarType>('sedan')
  const [carName, setCarName] = useState('')
  const [fuelType, setFuelType] = useState<FuelType>('petrol')
  const [transmission, setTransmission] = useState<Transmission>('manual')
  const [saveThisCar, setSaveThisCar] = useState(true)

  // Saved Cars
  const [savedCars, setSavedCars] = useState<SavedCar[]>([])
  const [selectedSavedCarId, setSelectedSavedCarId] = useState<string | null>(null)

  useEffect(() => {
    if (user?.uid) {
      const localCars = getUserSavedCars(user.uid)
      const savedAccountCars = userDoc?.savedCars || []
      const merged = [...savedAccountCars]
      localCars.forEach((lc) => {
        if (!merged.find((m) => m.name === lc.name && m.type === lc.type)) {
          merged.push(lc)
        }
      })
      setSavedCars(merged)
    }
  }, [user?.uid, userDoc?.savedCars])

  const handleSelectSavedCar = (car: SavedCar) => {
    setSelectedSavedCarId(car.id)
    setCarType(car.type)
    setCarName(car.name)
    setFuelType(car.fuelType)
    setTransmission(car.transmission)
  }

  // 12. Obligations & Form Submission
  const [mealsAcknowledged, setMealsAcknowledged] = useState(false)
  const [returnTransportAcknowledged, setReturnTransportAcknowledged] = useState(false)
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)

  // Form Validation
  const isPickupValid = Boolean(pickupPinned && pickupLoc.address.trim().length > 2)
  const isDropValid =
    subTripMode === 'round_trip'
      ? mainTripType === 'long'
        ? Boolean(
          dropLoc &&
          dropPinned &&
          dropLoc.address.trim().length > 2 &&
          pickupLoc.address.trim().toLowerCase() !== dropLoc.address.trim().toLowerCase()
        )
        : true
      : Boolean(
        dropLoc &&
        dropPinned &&
        dropLoc.address.trim().length > 2 &&
        pickupLoc.address.trim().toLowerCase() !== dropLoc.address.trim().toLowerCase()
      )
  const isCarValid = Boolean(carName.trim().length > 0)
  const isLocationValid = Boolean(serviceCity)
  const isBoardValid = shouldShowBoardType ? Boolean(boardType) : true
  const isReturnTransportValid = subTripMode === 'one_way' ? returnTransportAcknowledged : true

  const isValidDateTime = (date: string, time: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    /^\d{2}:\d{2}/.test(time) &&
    !isNaN(new Date(`${date}T${time}`).getTime())
  const isScheduleValid =
    isValidDateTime(startDate, startTime) &&
    (mainTripType === 'long' && subTripMode === 'round_trip'
      ? isValidDateTime(returnDate, returnTime)
      : true)

  const isFormValid =
    isScheduleValid &&
    isLocationValid &&
    isPickupValid &&
    isDropValid &&
    isCarValid &&
    isBoardValid &&
    mealsAcknowledged &&
    isReturnTransportValid

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!user || !userDoc) return

    if (!isPickupValid) {
      toast.error('Please pick the pickup location from the suggestions or on the map')
      return
    }

    if (!isLocationValid || !serviceCity) {
      toast.error('Sorry, we don’t have drivers near this pickup location yet')
      return
    }

    if (!isScheduleValid) {
      toast.error('Please choose a valid pickup date and time')
      return
    }

    const selectedPickup = new Date(`${startDate}T${startTime}`)
    if (!isNaN(selectedPickup.getTime()) && selectedPickup.getTime() <= Date.now()) {
      toast.error('Scheduled pickup time cannot be in the past. Please select a future time.')
      return
    }

    if (subTripMode === 'one_way' && !isDropValid) {
      toast.error('Please enter a valid drop-off address distinct from pickup')
      return
    }

    if (subTripMode === 'round_trip' && mainTripType === 'long' && !isDropValid) {
      toast.error('Please enter where you are traveling to (reaching location)')
      return
    }

    if (!isCarValid) {
      toast.error('Please enter your car name / model')
      return
    }

    if (!mealsAcknowledged) {
      toast.error(T.mealsAcknowledgementError)
      return
    }

    if (subTripMode === 'one_way' && !returnTransportAcknowledged) {
      toast.error(T.returnTransportAcknowledgementError)
      return
    }

    setLoading(true)
    try {
      if (userDoc.city !== serviceCity.name) {
        await updateSupabaseUserProfile(user.uid, {
          city: serviceCity.name,
          state: serviceCity.state,
        }).catch((e) => console.warn('Could not update user profile city:', e))
      }

      if (saveThisCar && !selectedSavedCarId) {
        await saveUserCar(user.uid, {
          type: carType,
          name: carName.trim(),
          fuelType,
          transmission,
        })
      }

      const pickupArea = pickupLoc.address.split(',')[0]?.trim() || pickupLoc.address
      const dropoffArea =
        subTripMode === 'round_trip'
          ? mainTripType === 'long' && dropLoc?.address
            ? `${dropLoc.address.split(',')[0]?.trim() || dropLoc.address} (Return)`
            : 'Returns to pickup'
          : dropLoc?.address.split(',')[0]?.trim() || dropLoc?.address || 'Destination'

      const effectiveDrop =
        subTripMode === 'round_trip'
          ? mainTripType === 'long' && dropLoc
            ? dropLoc
            : pickupLoc
          : dropLoc
      if (!isOwnerProfileComplete(userDoc)) {
        toast.error('Please complete your Owner profile before booking a driver.')
        navigate('/owner/setup')
        return
      }
      const ownerShare = upfrontPlan.ownerPaysActDriveNow
      const bookingId = await createBooking(
        {
          ownerId: user.uid,
          ownerName: userDoc.name.trim(),
          driverId: null,
          driverName: null,
          driverPhone: null,

          tripType: recordedTripType,
          subTripMode: subTripMode,
          boardType,
          days: effectiveDays,
          durationDays: effectiveDays,
          durationHours:
            subTripMode === 'round_trip'
              ? effectiveDays * 12
              : tripHours,

          ratePerDay: subTripMode === 'round_trip' || mainTripType === 'long' ? activeDailyRate : ownBoardLocalRate,
          totalPay: activePlan.driverKeeps,
          price: fareToDriver + ownerShare,
          driverPay: activePlan.driverKeeps,
          paymentMode: 'mode_b_cash',
          commissionOption,
          paymentStatus: 'pending',
          paidAmount: 0,
          ownerFee: ownerShare,
          driverFee: activePlan.driverPaysActDrive,
          gstAmount: 0,

          // The server recomputes the commission itself; these keep every screen's numbers in step.
          fareSummary: {
            ...computedFare.fareSummary,
            ownerFee: ownerShare,
            ownerFeePercent: commissionRates.ownerCommissionPercent,
            driverFee: activePlan.driverPaysActDrive,
            driverFeePercent: activePlan.driverPercent,
            gstEnabled: false,
            ownerGst: 0,
            driverGst: 0,
            totalGst: 0,
            driverPay: activePlan.driverKeeps,
            driverFare: activePlan.driverKeeps,
            totalPayable: fareToDriver + ownerShare,
            modeAPayable: fareToDriver + ownerShare,
            modeBPayable: activePlan.ownerPaysActDriveNow,
            modeBCashFare: activePlan.ownerPaysDriver,
            platformRevenue: ownerShare + upfrontPlan.driverPaysActDrive,
            applicationFee: ownerShare,
            commissionOption,
            ...(mainTripType === 'airport'
              ? {
                  airportTransferType,
                  flightNumber: flightNumber.trim() || undefined,
                }
              : {}),
          } as any,
          ...(mainTripType === 'airport'
            ? {
                airportTransferType,
                flightNumber: flightNumber.trim() || undefined,
              }
            : {}),

          mealsAcknowledged: true,
          ...(subTripMode === 'one_way' ? { returnTransportAcknowledged: true } : {}),
          shelterNoteShown: mainTripType === 'long' && durationDays > 1 && subTripMode === 'round_trip',

          pickup: pickupLoc,
          drop: effectiveDrop,

          startDatetime: startIso,
          endDatetime: endIso,
          estimatedEndDatetime: estimatedEndIso,
          date: startDate,
          time: startTime,

          car: {
            type: carType,
            name: carName.trim(),
            fuelType,
            transmission,
          },

          pickupArea,
          dropoffArea,
          carType,
          transmission,

          notes: notes.trim(),
          status: 'open',
          city: serviceCity.id,
          dropCity:
            subTripMode === 'round_trip' && mainTripType !== 'long'
              ? serviceCity.id
              : dropServiceCity?.id || serviceCity.id,
          state: serviceCity.state,
          isUrgent: Boolean(isUrgent),
          priority: computeBookingPriority({
            status: 'open',
            date: startDate,
            time: startTime,
            startDatetime: startIso,
            isUrgent: Boolean(isUrgent),
          }),
        },
        {
          pickupAddress: pickupLoc.address,
          dropoffAddress:
            subTripMode === 'round_trip'
              ? mainTripType === 'long' && dropLoc?.address
                ? `Destination: ${dropLoc.address} (Returns to ${pickupLoc.address})`
                : `Return to: ${pickupLoc.address}`
              : dropLoc?.address || pickupLoc.address,
          ownerPhone: userDoc.phone || '',
          landmark: pickupLoc.landmark || '',
        }
      )

      if (
        user.uid &&
        (isNativeApp || ('Notification' in window && Notification.permission === 'default'))
      ) {
        requestNotificationPermission(user.uid)
      }

      // Upfront: the booking waits for the commission payment before drivers see it.
      if (commissionOption === 'owner_upfront') {
        const payment = await getOwnerCommissionForBooking(bookingId).catch(() => null)
        toast.success('Booking saved. Pay the commission to confirm it.')
        navigate(payment ? `/pay/${payment.id}` : `/booking/${bookingId}`)
        return
      }
      toast.success(T.bookingCreated)
      navigate('/bookings')
    } catch (err: any) {
      console.error(err)
      toast.error(err?.message || T.errorGeneric)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page pb-24 md:pb-36">
      <Header title="Book a Driver" showBack showLogout />

      <div className="page-content px-4 py-3">
        <form id="form-create-booking" onSubmit={handleSubmit} className="space-y-4">
          {/* ══════════════════════════════════════════════════════════════
              1. MAIN TRIP BANNER & STRICT FLOW ISOLATION
             ══════════════════════════════════════════════════════════════ */}
          <div className="glass !p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/60 pb-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#daf83c] shadow-xs" />
                <span className="text-xs font-bold uppercase tracking-wider text-[#142216]">
                  {mainTripType === 'long' ? 'Long Trip Booking' : 'Local Trip Booking'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/trip-type')}
                className="text-xs font-bold text-[#2b3e02] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>← Change trip type</span>
              </button>
            </div>

            {/* Main trip info capsule */}
            <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="liquid-icon-bubble !w-10 !h-10 text-[#2b3e02]">
                  {mainTripType === 'airport' ? (
                    <Plane size={20} />
                  ) : mainTripType === 'long' ? (
                    <ArrowRightLeft size={20} />
                  ) : (
                    <Compass size={20} />
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-xs text-[#142216]">
                    {mainTripType === 'airport'
                      ? 'Airport Transfer'
                      : mainTripType === 'long'
                        ? 'Outstation Long Trip'
                        : 'Local City Travel'}
                  </h3>
                  <p className="text-[10px] text-[#526353]">
                    {mainTripType === 'airport'
                      ? 'Point-to-point airport pickup or drop with flight tracking'
                      : mainTripType === 'long'
                        ? 'Accompanied journey outside city limits'
                        : subTripMode === 'one_way'
                          ? 'Flexible hourly booking (₹1,300/12h)'
                          : 'Full day city duty (12 hours per day)'}
                  </p>
                </div>
              </div>
              <span className="badge badge-completed text-[10px] font-bold">
                {mainTripType === 'airport'
                  ? 'Airport'
                  : mainTripType === 'long'
                    ? 'Outstation'
                    : subTripMode === 'one_way'
                      ? '₹1,300 / 12h'
                      : 'Daily Duty'}
              </span>
            </div>

            {mainTripType === 'airport' ? (
              <div className="space-y-3 pt-1">
                <div>
                  <label className="text-[11px] font-bold text-[#142216] block mb-1.5">
                    Transfer Type *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      id="btn-airport-pickup"
                      onClick={() => setAirportTransferType('pickup')}
                      className={`py-2.5 px-3 rounded-2xl border text-left transition-all cursor-pointer ${airportTransferType === 'pickup'
                        ? 'bg-gradient-to-br from-white to-[#f0faf3] border-white shadow-xs ring-2 ring-[#daf83c]'
                        : 'bg-white/60 border-white text-[#526353]'
                        }`}
                    >
                      <span className="font-bold text-xs text-[#142216] block">Airport Pickup</span>
                      <span className="text-[10px] text-[#526353] block">From Airport to City</span>
                    </button>
                    <button
                      type="button"
                      id="btn-airport-drop"
                      onClick={() => setAirportTransferType('drop')}
                      className={`py-2.5 px-3 rounded-2xl border text-left transition-all cursor-pointer ${airportTransferType === 'drop'
                        ? 'bg-gradient-to-br from-white to-[#f0faf3] border-white shadow-xs ring-2 ring-[#daf83c]'
                        : 'bg-white/60 border-white text-[#526353]'
                        }`}
                    >
                      <span className="font-bold text-xs text-[#142216] block">Airport Drop</span>
                      <span className="text-[10px] text-[#526353] block">From City to Airport</span>
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#142216] block mb-1">
                    Flight Number (Optional)
                  </label>
                  <input
                    id="input-flight-number"
                    type="text"
                    value={flightNumber}
                    onChange={(e) => setFlightNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. 6E-214 or AI-505"
                    maxLength={16}
                    className="w-full px-3 py-2 rounded-xl border border-white bg-white/90 text-xs font-semibold text-[#142216] focus:outline-none focus:ring-2 focus:ring-[#daf83c]"
                  />
                </div>
              </div>
            ) : (
            /* ══════════════════════════════════════════════════════════════
                SUB-SELECTOR: ONE WAY vs ROUND TRIP (INSIDE FLOW)
               ══════════════════════════════════════════════════════════════ */
            <div>
              <label className="text-[11px] font-bold text-[#142216] block mb-1.5">
                Trip Direction *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  id="btn-sub-one-way"
                  onClick={() => setSubTripMode('one_way')}
                  className={`py-2.5 px-3 rounded-2xl border text-left transition-all cursor-pointer ${subTripMode === 'one_way'
                    ? 'bg-gradient-to-br from-white to-[#f0faf3] border-white shadow-xs ring-2 ring-[#daf83c]'
                    : 'bg-white/60 border-white text-[#526353]'
                    }`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="font-bold text-xs text-[#142216] flex items-center gap-1">
                      <Navigation size={13} className="text-[#84cc16]" />
                      <span>One Way</span>
                    </span>
                    <span
                      className={`w-2.5 h-2.5 rounded-full border ${subTripMode === 'one_way'
                        ? 'border-[#84cc16] bg-[#daf83c]'
                        : 'border-slate-300 bg-white'
                        }`}
                    />
                  </div>
                  <span className="text-[10px] text-[#526353] block leading-tight">
                    Different drop-off point
                  </span>
                </button>

                <button
                  type="button"
                  id="btn-sub-round-trip"
                  onClick={() => setSubTripMode('round_trip')}
                  className={`py-2.5 px-3 rounded-2xl border text-left transition-all cursor-pointer ${subTripMode === 'round_trip'
                    ? 'bg-gradient-to-br from-white to-[#f0faf3] border-white shadow-xs ring-2 ring-[#daf83c]'
                    : 'bg-white/60 border-white text-[#526353]'
                    }`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="font-bold text-xs text-[#142216] flex items-center gap-1">
                      <RotateCcw size={13} className="text-[#84cc16]" />
                      <span>Round Trip</span>
                    </span>
                    <span
                      className={`w-2.5 h-2.5 rounded-full border ${subTripMode === 'round_trip'
                        ? 'border-[#84cc16] bg-[#daf83c]'
                        : 'border-slate-300 bg-white'
                        }`}
                    />
                  </div>
                  <span className="text-[10px] text-[#526353] block leading-tight">
                    Returns to pickup point
                  </span>
                </button>
              </div>
            </div>
            )}
          </div>

          {/* ══════════════════════════════════════════════════════════════
              2. DURATION SELECTOR
                 - One Way: Hours (1 to 12 hrs) [Local @ 1300/12*hr, Long prorated]
                 - Round Trip: Days (1, 2, 3...) daily rate [both Local & Long]
             ══════════════════════════════════════════════════════════════ */}
          {subTripMode === 'one_way' ? (
            /* HOURLY SELECTOR (1 to 12 hrs) */
            <div className="glass !p-4 space-y-2.5 animate-in fade-in">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#142216] flex items-center gap-1.5">
                  <Clock size={14} className="text-[#84cc16]" />
                  <span>Select Hours (1 to 12 hrs) *</span>
                </label>
                <span className="badge badge-completed text-xs font-bold">
                  {tripHours} Hour{tripHours > 1 ? 's' : ''}
                </span>
              </div>

              {mainTripType === 'airport' ? (
                <p className="text-[11px] text-[#526353]">
                  Airport transfer rate is <strong>₹{activeDailyRate}/12h (₹{Math.round(activeDailyRate / 12)}/hr)</strong> for {tripHours} hrs = <strong>₹{driverBase}</strong>
                </p>
              ) : mainTripType === 'local' ? (
                <p className="text-[11px] text-[#526353]">
                  Local rate is <strong>₹{activeDailyRate}/12h (₹{Math.round(activeDailyRate / 12)}/hr)</strong> for {tripHours} hrs = <strong>₹{driverBase}</strong>
                </p>
              ) : (
                <p className="text-[11px] text-[#526353]">
                  Outstation 1-way rate is <strong>₹{activeDailyRate}/12h (₹{Math.round(activeDailyRate / 12)}/hr)</strong> for {tripHours} hrs = <strong>₹{driverBase}</strong>{nightAllowance > 0 ? ` + ₹${nightAllowance} night allowance = ₹${driverFare}` : ''}
                </p>
              )}

              {/* Hours Grid (1 to 12 hrs) */}
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5 pt-1">
                {HOURS_LIST.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setTripHours(h)}
                    className={`py-2 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${tripHours === h
                      ? 'bg-[#daf83c] border-[#daf83c] text-[#15220f] shadow-xs'
                      : 'bg-white/70 border-white text-[#526353] hover:bg-white'
                      }`}
                  >
                    {h}h
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* DAYS SELECTOR (Round Trip for both Local & Long) */
            <div className="glass !p-4 space-y-2.5 animate-in fade-in">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#142216] flex items-center gap-1.5">
                  <Calendar size={14} className="text-[#84cc16]" />
                  <span>Trip Duration (Days) *</span>
                </label>
                <span className="badge badge-completed text-xs font-bold">
                  {durationDays} Day{durationDays > 1 ? 's' : ''} (12h/day)
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {DAYS_PRESETS.map((d) => {
                  const isOneDayDisabled = d === 1 && mainTripType === 'long' && isOvernightRoundTrip
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={isOneDayDisabled}
                      onClick={() => setDurationDays(d)}
                      title={isOneDayDisabled ? 'Overnight trips starting after 6:00 PM are minimum 2 days' : undefined}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                        isOneDayDisabled
                          ? 'opacity-40 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400'
                          : durationDays === d
                          ? 'bg-[#daf83c] border-[#daf83c] text-[#15220f] shadow-xs cursor-pointer'
                          : 'bg-white/70 border-white text-[#526353] hover:bg-white cursor-pointer'
                      }`}
                    >
                      {d} {d === 1 ? 'Day' : 'Days'}
                    </button>
                  )
                })}
              </div>

              {mainTripType === 'long' && isOvernightRoundTrip && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-300/60 text-amber-950 text-xs flex items-center gap-2 mt-2">
                  <Info size={14} className="text-amber-700 shrink-0" />
                  <span>
                    Pickup after 6:00 PM with overnight return next day is charged as a <strong>2-day trip (₹3,000)</strong>.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              3. VEHICLE CATEGORY
                 - Hidden for Local One Way (uses standard Local 1300/12*hr)
                 - Shown for Local Round Trip and Long Trips
             ══════════════════════════════════════════════════════════════ */}
          {shouldShowBoardType && (
            <div className="glass !p-4 space-y-3 animate-in fade-in">
              <div className="flex items-center justify-between border-b border-white/60 pb-2">
                <label className="text-xs font-bold text-[#142216] flex items-center gap-1.5">
                  <Car size={14} className="text-[#84cc16]" />
                  <span>Vehicle Category *</span>
                </label>
                <span className="text-[10px] font-bold text-red-600 uppercase">Required</span>
              </div>

              <select
                id="select-vehicle-category"
                aria-label="Vehicle category"
                value={boardType}
                onChange={(e) => setBoardType(e.target.value as BoardType)}
                className="w-full px-3 py-2.5 rounded-xl border border-white bg-white/90 text-sm font-semibold text-[#142216] shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#daf83c] cursor-pointer"
              >
                {VEHICLE_CATEGORY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between rounded-xl bg-white/60 border border-white px-3 py-2">
                <span className="text-[10px] text-[#6e806f] font-semibold">Active Rate</span>
                <span className="font-bold text-xs text-[#142216]">
                  {(() => {
                    const isT = boardType === 't_board'
                    const rate = mainTripType === 'local'
                      ? (isT ? tBoardLocalRate : ownBoardLocalRate)
                      : (isT ? tBoardLongRate : ownBoardLongRate)
                    return subTripMode === 'one_way' ? `₹${rate} / 12h (₹${driverBase} for ${tripHours}h)` : `₹${rate}/day`
                  })()}
                </span>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              5. PICKUP AND DROP FIELDS
                 - One Way: Show both Pickup and Drop
                 - Round Trip: Show only Pickup (Drop is auto-set to Pickup)
             ══════════════════════════════════════════════════════════════ */}
          <div className="space-y-3 relative z-10">
            {/* Pickup Location is always shown */}
            <MapLocationPicker
              label="Pickup Location *"
              location={pickupLoc}
              onChange={setPickupLoc}
              placeholder="Search area, street, landmark or PIN code…"
              color="brand"
              biasPoint={searchBias}
            />

            {/* Service area: the dispatch city is derived from the pickup pin */}
            {pickupPinned && (
              serviceCity ? (
                <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#daf83c]/25 border border-[#84cc16]/30">
                  <Check size={14} className="text-[#4d7c0f] shrink-0" />
                  <p className="text-[11px] text-[#142216]">
                    Drivers from <strong>{serviceCity.name}</strong>
                    {serviceCity.state ? `, ${serviceCity.state}` : ''} will be alerted for this ride.
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2 px-3 py-2 rounded-2xl bg-rose-50 border border-rose-200">
                  <AlertCircle size={14} className="text-rose-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-rose-800">
                    We don’t have drivers within {SERVICE_AREA_RADIUS_KM} km of this pickup yet. We currently serve:{' '}
                    {servedCities.map((c) => c.name).join(', ')}.
                  </p>
                </div>
              )
            )}

            {/* Drop-off for One Way OR Reaching Location for Long Round Trip */}
            {subTripMode === 'one_way' ? (
              <div className="space-y-3">
                <MapLocationPicker
                  label="Drop-off Destination *"
                  location={dropLoc}
                  onChange={setDropLoc}
                  placeholder="Search drop-off area, landmark or PIN code…"
                  color="rose"
                  biasPoint={searchBias}
                />
              </div>
            ) : mainTripType === 'long' ? (
              <div className="space-y-3">
                <MapLocationPicker
                  label="Reaching Location (Destination) *"
                  location={dropLoc}
                  onChange={setDropLoc}
                  placeholder="Search destination town, area or landmark…"
                  color="rose"
                  biasPoint={searchBias}
                />
                <div className="liquid-capsule-input !bg-white/60 !border-dashed">
                  <div className="liquid-icon-bubble">
                    <RotateCcw size={16} className="text-[#2b3e02]" />
                  </div>
                  <div className="flex-1 min-w-0 py-1">
                    <p className="text-xs font-bold text-[#142216]">
                      Final Return: Returns to Pickup Location
                    </p>
                    <p className="text-[11px] text-[#526353]">
                      Driver travels with you to the destination and brings you & your vehicle back to starting point.
                    </p>
                  </div>
                  <span className="badge badge-completed text-[9px]">Auto Included</span>
                </div>
              </div>
            ) : (
              /* Local Round Trip: auto-returns to pickup banner */
              <div className="liquid-capsule-input !bg-white/60 !border-dashed">
                <div className="liquid-icon-bubble">
                  <RotateCcw size={16} className="text-[#2b3e02]" />
                </div>
                <div className="flex-1 min-w-0 py-1">
                  <p className="text-xs font-bold text-[#142216]">
                    Drop-off: Returns to Pickup Location
                  </p>
                  <p className="text-[11px] text-[#526353]">
                    12-hour local city duty. Driver drives you locally and returns you to your starting point.
                  </p>
                </div>
                <span className="badge badge-completed text-[9px]">Auto Included</span>
              </div>
            )}

            {/* Single Combined Map directly below Drop-off Destination */}
            <TripRouteMap
              selectedState={serviceCity?.state || homeCity?.state}
              selectedCity={serviceCity?.name || homeCity?.name}
              pickup={pickupLoc}
              drop={subTripMode === 'one_way' || mainTripType === 'long' ? dropLoc : pickupLoc}
              onPickupChange={setPickupLoc}
              onDropChange={setDropLoc}
              isRoundTrip={subTripMode === 'round_trip'}
            />
          </div>

          {/* ══════════════════════════════════════════════════════════════
              6. SCHEDULE: DATE & TIME
             ══════════════════════════════════════════════════════════════ */}
          <div className="glass !p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-white/60 pb-2">
              <Calendar size={16} className="text-[#84cc16]" />
              <h3 className="font-bold text-sm text-[#142216]">Trip Schedule *</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-[11px] font-semibold text-[#526353] block mb-1">
                  Pickup Date
                </span>
                <div className="liquid-capsule-input !pr-2">
                  <div className="liquid-icon-bubble !w-8 !h-8">
                    <Calendar size={14} />
                  </div>
                  <input
                    type="date"
                    min={today}
                    className="liquid-inner-input text-xs"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <span className="text-[11px] font-semibold text-[#526353] block mb-1">
                  Pickup Time <strong className="text-[#142216]">({formatTime12h(startTime)})</strong>
                </span>
                <div className="liquid-capsule-input !pr-2">
                  <div className="liquid-icon-bubble !w-8 !h-8">
                    <Clock size={14} />
                  </div>
                  <input
                    type="time"
                    className="liquid-inner-input text-xs"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            {/* Long Round Trip return date & time */}
            {mainTripType === 'long' && subTripMode === 'round_trip' && (
              <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-2 mt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#142216]">
                    Estimated Return Schedule
                  </span>
                  <span className="text-[10px] text-[#526353]">{durationDays} days duty</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-[#6e806f] block mb-0.5">Return Date</span>
                    <input
                      type="date"
                      min={startDate}
                      className="input-field !min-h-0 !py-1.5 !px-2.5 text-xs"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-[#6e806f] block mb-0.5">
                      Return Time <strong className="text-[#142216]">({formatTime12h(returnTime)})</strong>
                    </span>
                    <input
                      type="time"
                      className="input-field !min-h-0 !py-1.5 !px-2.5 text-xs"
                      value={returnTime}
                      onChange={(e) => setReturnTime(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ══════════════════════════════════════════════════════════════
              7. VEHICLE BODY TYPE WITH IMAGES
             ══════════════════════════════════════════════════════════════ */}
          <div className="glass !p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/60 pb-2">
              <div className="flex items-center gap-2">
                <Car size={16} className="text-[#84cc16]" />
                <h3 className="font-bold text-sm text-[#142216]">Vehicle Body Type *</h3>
              </div>
              <span className="text-[10px] font-bold text-red-600 uppercase">Required</span>
            </div>

            {/* Saved Cars Quick Select */}
            {savedCars.length > 0 && (
              <div>
                <span className="text-xs font-semibold text-[#526353] block mb-1.5 flex items-center gap-1">
                  <Bookmark size={12} className="text-[#84cc16]" />
                  <span>Choose from Saved Cars:</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {savedCars.map((sc) => {
                    const isSelected = selectedSavedCarId === sc.id
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => handleSelectSavedCar(sc)}
                        className={`liquid-pill-opt !py-1.5 !px-3 text-xs flex items-center gap-1.5 ${isSelected ? 'active' : 'inactive'
                          }`}
                      >
                        <Car size={13} />
                        <span>{sc.name}</span>
                        <span className="text-[10px] opacity-75 capitalize">({sc.type})</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Visual Body Type Cards with High-Quality Car Images */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {VEHICLE_BODY_TYPES.map((bt) => {
                const isSelected = carType === bt.type
                return (
                  <button
                    key={bt.type}
                    type="button"
                    onClick={() => {
                      setCarType(bt.type)
                      setSelectedSavedCarId(null)
                    }}
                    className={`rounded-2xl p-2.5 border text-left transition-all cursor-pointer relative overflow-hidden group ${isSelected
                      ? 'bg-gradient-to-br from-white to-[#f0faf3] border-white shadow-md ring-2 ring-[#daf83c]'
                      : 'bg-white/60 hover:bg-white/80 border-white text-[#526353]'
                      }`}
                  >
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-[#84cc16] text-[#15220f] flex items-center justify-center shadow-xs z-10">
                        <Check size={11} strokeWidth={3} />
                      </div>
                    )}

                    <div className="w-full h-14 flex items-center justify-center mb-1">
                      <img
                        src={bt.imageSrc}
                        alt={bt.label}
                        className="max-h-12 max-w-full object-contain transition-transform duration-200 group-hover:scale-105"
                        loading="lazy"
                      />
                    </div>

                    <div className="pt-1 border-t border-white/60">
                      <p className="font-bold text-xs text-[#142216]">{bt.label}</p>
                      <div className="flex items-center justify-between text-[10px] text-[#526353] mt-0.5">
                        <span>{bt.seats}</span>
                        <span className="opacity-75 truncate max-w-[85px]">{bt.subtitle}</span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Car Name / Model input with quick suggestions */}
            <div>
              <label htmlFor="car-name-input" className="text-xs font-semibold text-[#526353] block mb-1">
                Car Model / Name *
              </label>
              <input
                id="car-name-input"
                className="input-field text-xs"
                placeholder="e.g. Honda - City"
                value={carName}
                onChange={(e) => {
                  setCarName(e.target.value)
                  setSelectedSavedCarId(null)
                }}
                required
              />

              <div className="flex flex-wrap gap-1.5 mt-2">
                {(CAR_MODEL_SUGGESTIONS_BY_TYPE[carType] || ALL_CAR_MODEL_SUGGESTIONS).map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => {
                      setCarName(sug)
                      setSelectedSavedCarId(null)
                    }}
                    className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/70 hover:bg-white text-[#142216] font-medium border border-white/80 shadow-2xs cursor-pointer transition-all active:scale-95"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            {/* Fuel & Transmission */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-semibold text-[#526353] block mb-1">
                  Fuel Type
                </label>
                <select
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value as FuelType)}
                  className="w-full bg-white/80 text-xs font-bold rounded-2xl px-3 py-2 border border-white outline-none text-[#142216]"
                >
                  {FUEL_TYPES.map((ft) => (
                    <option key={ft.type} value={ft.type}>
                      {ft.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#526353] block mb-1">
                  Transmission
                </label>
                <select
                  value={transmission}
                  onChange={(e) => setTransmission(e.target.value as Transmission)}
                  className="w-full bg-white/80 text-xs font-bold rounded-2xl px-3 py-2 border border-white outline-none text-[#142216]"
                >
                  {TRANSMISSIONS.map((tr) => (
                    <option key={tr.type} value={tr.type}>
                      {tr.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Save car for future */}
            <div className="pt-2 border-t border-white/60">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#142216]">
                <input
                  type="checkbox"
                  checked={saveThisCar}
                  onChange={(e) => setSaveThisCar(e.target.checked)}
                  className="rounded text-[#84cc16] focus:ring-0 w-4 h-4 cursor-pointer"
                />
                <span>Save this vehicle to profile for future bookings</span>
              </label>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════
              8. FARE SUMMARY: driver fare + the 3% commission (no fixed fees)
             ══════════════════════════════════════════════════════════════ */}
          <div className="glass !p-4 space-y-3">
            <div className="flex justify-between items-center border-b border-white/60 pb-2">
              <div className="flex items-center gap-2">
                <Receipt size={16} className="text-[#84cc16]" />
                <h3 className="font-bold text-sm text-[#142216]">Fare Summary</h3>
              </div>
              <span className="text-xs font-bold text-[#526353]">
                {subTripMode === 'one_way' ? 'Hourly Duty' : 'Daily Duty'}
              </span>
            </div>

            {/* Exact fee lines */}
            <div className="space-y-2 text-xs">
              {/* 1. Base Fare */}
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[#142216] font-bold block">
                    Base Fare ({subTripMode === 'one_way' ? `${tripHours}h` : `${billedDays} ${billedDays > 1 ? 'Days' : 'Day'}`})
                  </span>
                  <span className="text-[10px] text-[#526353] font-mono">
                    {driverFareFormula}
                  </span>
                </div>
                <span className="font-bold text-sm text-[#142216]">₹{driverBase}</span>
              </div>

              {/* 2. Night drive allowance when applicable */}
              {isNightPickup && nightAllowance > 0 && (
                <div className="flex items-center justify-between p-2 rounded-xl bg-amber-500/10 border border-amber-300/60 text-amber-900">
                  <div className="flex items-center gap-1.5">
                    <Moon size={14} className="text-amber-700 shrink-0" />
                    <div>
                      <span className="font-bold text-xs block">Night drive allowance (9 PM to 6 AM)</span>
                      <span className="text-[10px] text-amber-700">Applied once for night drive • Paid 100% to driver</span>
                    </div>
                  </div>
                  <span className="font-bold text-sm text-amber-900">₹{nightAllowance}</span>
                </div>
              )}

              {/* Driver Total Pay line if night drive */}
              {isNightPickup && nightAllowance > 0 && (
                <div className="flex items-center justify-between text-[#142216] font-semibold pt-1 border-t border-dashed border-[#142216]/10">
                  <span>Driver Total Pay:</span>
                  <span>₹{driverFare}</span>
                </div>
              )}

              {/* 3. Commission & Total Amount Payable Breakdown */}
              <div className="flex items-center justify-between text-[#142216]">
                <span className="text-[#526353]">
                  Commission ({commissionRates.ownerCommissionPercent}%):
                </span>
                <span className="font-bold text-[#142216]">+₹{ownerFee}</span>
              </div>

              {gstEnabled && ownerGst > 0 && (
                <div className="flex items-center justify-between text-indigo-900">
                  <span>GST (18% on commission):</span>
                  <span className="font-bold">+₹{ownerGst}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-[#142216]/15">
                <span className="font-extrabold text-sm text-[#142216]">Total Amount Payable:</span>
                <span className="font-extrabold text-lg text-[#142216]">₹{totalPayable}</span>
              </div>

              {/* 4. ActDrive commission payment option */}
              <div className="pt-2 border-t border-[#142216]/10 space-y-1.5">
                <span className="font-bold text-xs text-[#142216] block">How would you like to pay the {commissionRates.ownerCommissionPercent}% commission?</span>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    id="opt-commission-upfront"
                    type="button"
                    disabled={!upiPaymentsReady}
                    onClick={() => setCommissionOption('owner_upfront')}
                    className={`p-2.5 rounded-xl border text-left transition-all disabled:opacity-50 ${commissionOption === 'owner_upfront'
                      ? 'bg-[#142216] text-white border-[#142216] shadow-xs'
                      : 'bg-white/80 text-[#142216] border-[#142216]/15 hover:border-[#142216]/30'
                      }`}
                  >
                    <span className="font-bold text-xs block">Pay ₹{upfrontPlan.ownerPaysActDriveNow} now with Google Pay / UPI</span>
                    <span className="text-[10px] opacity-80 block mt-0.5">
                      {upiPaymentsReady
                        ? `Booking is confirmed once payment is received. Pay the driver ₹${upfrontPlan.ownerPaysDriver} after the ride.`
                        : 'Online payment is not available right now.'}
                    </span>
                  </button>

                  <button
                    id="opt-commission-driver"
                    type="button"
                    onClick={() => setCommissionOption('driver_full')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${commissionOption === 'driver_full'
                      ? 'bg-[#142216] text-white border-[#142216] shadow-xs'
                      : 'bg-white/80 text-[#142216] border-[#142216]/15 hover:border-[#142216]/30'
                      }`}
                  >
                    <span className="font-bold text-xs block">Pay the driver after the ride</span>
                    <span className="text-[10px] opacity-80 block mt-0.5">
                      Booking goes to drivers now. Pay the driver ₹{driverFullPlan.ownerPaysDriver} (fare + your commission); the driver pays ActDrive.
                    </span>
                  </button>
                </div>
              </div>

              {/* 4. What the owner pays */}
              <div className="pt-2 border-t border-[#142216]/15 flex items-baseline justify-between">
                <div>
                  <span className="font-bold text-sm text-[#142216]">
                    {commissionOption === 'owner_upfront' ? 'Pay ActDrive now:' : 'Pay now:'}
                  </span>
                  <span className="text-[10px] text-[#526353] block">
                    {commissionOption === 'owner_upfront'
                      ? `Then ₹${activePlan.ownerPaysDriver} to the driver after the ride`
                      : `₹${activePlan.ownerPaysDriver} to the driver after the ride`}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-extrabold text-[#142216]">₹{activePlan.ownerPaysActDriveNow}</span>
                </div>
              </div>

              {/* 7. Tolls & Parking note */}
              <div className="pt-1.5 text-[10px] text-[#526353] italic">
                ℹ Tolls, parking, and interstate permits are paid separately by the vehicle owner as actuals.
              </div>
            </div>

            {/* Informational callout on One Way trips: Driver return transport is NOT included in fare */}
            {subTripMode === 'one_way' && (
              <div
                id="fare-notice-return-transport"
                className="p-3 rounded-2xl bg-amber-500/10 border border-amber-300/70 flex items-start gap-2.5"
              >
                <Bus size={16} className="text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#142216]">
                    Driver Return Transport: Not Included in Fare
                  </p>
                  <p className="text-[11px] text-[#526353] leading-relaxed">
                    This fare covers driving your vehicle one way to the destination only. Since the driver needs to return to their place after the drop, the vehicle owner must arrange or book the driver's return transport on their own.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* ══════════════════════════════════════════════════════════════
              9. OWNER OBLIGATIONS & MANDATORY ACKNOWLEDGEMENT
             ══════════════════════════════════════════════════════════════ */}
          <div className="glass !p-4 space-y-3">
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-300/60 flex items-start gap-2.5">
              <Utensils size={18} className="text-amber-700 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-xs text-[#142216]">Owner Obligation: Meals</h4>
                <p className="text-xs text-[#526353] mt-0.5 leading-relaxed">
                  Driver meals must be provided by the vehicle owner during the duty period.
                </p>
              </div>
            </div>

            {durationDays > 1 && subTripMode === 'round_trip' && (
              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-300/60 flex items-start gap-2.5">
                <Home size={18} className="text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-xs text-[#142216]">Driver Rest / Shelter Area</h4>
                  <p className="text-xs text-[#526353] mt-0.5 leading-relaxed">
                    Recommended: Provide safe rest area or allowance for outstation overnight stays.
                  </p>
                </div>
              </div>
            )}

            {/* Meals Acknowledgement Checkbox */}
            <div className="p-3 rounded-2xl bg-white/70 border border-amber-300/80 shadow-xs">
              <label
                id="label-meals-acknowledgement"
                className="flex items-start gap-3 cursor-pointer select-none"
              >
                <input
                  id="checkbox-meals-acknowledged"
                  type="checkbox"
                  checked={mealsAcknowledged}
                  onChange={(e) => setMealsAcknowledged(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer shrink-0"
                  required
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-[#142216] leading-snug">
                    "{T.mealsAcknowledgementCheckbox}"
                  </p>
                  <p className="text-[10px] text-[#526353] mt-0.5">
                    Required to confirm booking. Driver meals will be provided directly by you.
                  </p>
                </div>
              </label>
            </div>

            {/* Driver Return Transport Obligation & Mandatory Checkbox for One Way Trips */}
            {subTripMode === 'one_way' && (
              <>
                <div
                  id="card-return-transport-obligation"
                  className="p-3 rounded-2xl bg-amber-500/10 border border-amber-300/70 flex items-start gap-2.5"
                >
                  <Bus size={18} className="text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="font-bold text-xs text-[#142216]">
                        Owner Obligation: Driver Return Transport
                      </h4>
                      <span className="badge text-[9px] bg-amber-100 text-amber-800 border-amber-300 font-bold">
                        Mandatory
                      </span>
                    </div>
                    <p className="text-xs text-[#526353] mt-0.5 leading-relaxed">
                      On one-way trips, after the driver drops you at the drop location, they need to return to their place. The owner takes responsibility to book or arrange transport on their own — this is <strong>not included in the driver fare</strong>.
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-white/70 border border-amber-300/80 shadow-xs">
                  <label
                    id="label-return-transport-acknowledgement"
                    className="flex items-start gap-3 cursor-pointer select-none"
                  >
                    <input
                      id="checkbox-return-transport-acknowledged"
                      type="checkbox"
                      checked={returnTransportAcknowledged}
                      onChange={(e) => setReturnTransportAcknowledged(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer shrink-0"
                      required
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-[#142216] leading-snug">
                        "{T.returnTransportCheckbox}"
                      </p>
                      <p className="text-[10px] text-[#526353] mt-0.5">
                        Required for one-way trips. Driver return transport must be arranged by the owner.
                      </p>
                    </div>
                  </label>
                </div>
              </>
            )}
          </div>

          {/* Urgent Dispatch Toggle */}
          <label className="flex items-start gap-3 p-3 rounded-2xl border border-amber-300/70 bg-amber-500/10 cursor-pointer">
            <input
              id="chk-urgent-booking"
              type="checkbox"
              {...register('is_urgent')}
              className="mt-0.5 rounded text-[#84cc16] focus:ring-0 w-4 h-4 cursor-pointer"
            />
            <div className="flex-1">
              <span className="text-xs font-bold text-[#142216] flex items-center gap-1.5">
                <Zap size={14} className="text-amber-600" fill="currentColor" />
                <span>Mark as Urgent Dispatch (High Priority)</span>
              </span>
              <span className="text-[11px] text-[#526353] block mt-0.5">
                Pins your request at the top of nearby drivers&apos; feeds at no extra fee.
              </span>
            </div>
          </label>

          {/* Form Notes */}
          <div>
            <label htmlFor="booking-notes" className="input-label ml-1">
              Special Instructions / Notes (Optional)
            </label>
            <textarea
              id="booking-notes"
              rows={2}
              className="input-field text-xs resize-none"
              placeholder="e.g. Please come on time, Thankyou…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {/* Form-Level Confirm & Book Now button */}
          <div className="pt-2">
            <button
              type="submit"
              id="btn-book-now"
              className="btn-brand"
              disabled={loading || !isFormValid}
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
              ) : (
                <>
                  <span>
                    {commissionOption === 'owner_upfront'
                      ? `Pay ₹${activePlan.ownerPaysActDriveNow} & ${T.bookNow}`
                      : `Confirm & ${T.bookNow} (₹0 now)`}
                  </span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>
            {!isFormValid && (
              <p className="text-[11px] text-amber-800 text-center mt-2 flex items-center justify-center gap-1 font-semibold">
                <AlertCircle size={13} />
                <span>
                  {subTripMode === 'one_way' && !returnTransportAcknowledged
                    ? 'Fill required fields & acknowledge meals and driver return transport'
                    : 'Fill required fields & acknowledge driver meals to book'}
                </span>
              </p>
            )}
          </div>
        </form>
      </div>

      <BottomNav />
    </div>
  )
}
