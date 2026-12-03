import { supabase, isSupabaseConfigured } from '@/config/supabase'
import { createResilientRealtimeSubscription } from '@/lib/realtime'
import { getFallbackOtp, verifyOtpMatch } from '@/lib/bookingOtp'
import { sortDriverBookings } from '@/lib/bookingSort'
import { computeBookingPriority } from '@/lib/bookingPriority'
import { isRidePickupExpired, checkDriverRideConflict, CONFLICT_ERROR_MESSAGE } from '@/lib/rideScheduling'
import { requestDriverCancellation } from '@/services/cancellationService'
import {
  Booking,
  BookingPrivate,
  SavedCar,
  RateConfig,
  FeeSettingsConfig,
  DriverDoc,
  AdminAuditLog,
  TripExtension,
  UserDoc,
  UserRole,
  DriverDocumentItem,
  UserSettings,
  CarType,
  Transmission,
  FuelType,
  BoardType,
  City,
  CityPairDuration,
  BookingNotification,
} from '@/types'
import { PRICING, recalculateBoostedBookingFare, calculateExtensionPrice } from '@/config/pricing'
import { computeFare } from '@/lib/fareEngine'
import { parsePickupDateTime } from '@/lib/timeUtils'
import {
  DEFAULT_CITIES,
  DEFAULT_CITY_PAIR_DURATIONS,
  driverCanTakeTrip,
  calculateEstimatedEndDatetime,
} from '@/lib/cityRoutes'

let mockBookings: Booking[] = []

/**
 * Creates a Timestamp-like object compatible with Timestamp methods
 * (.toDate(), .toMillis(), .seconds) from a Date, ISO string, or timestamp.
 */
export function toTimestampLike(val: string | Date | number | undefined | null) {
  if (!val) return undefined
  const d = typeof val === 'string' || typeof val === 'number' ? new Date(val) : val
  const millis = d.getTime()
  return {
    toDate: () => d,
    toMillis: () => millis,
    seconds: Math.floor(millis / 1000),
    nanoseconds: (millis % 1000) * 1e6,
  } as any
}

/**
 * Maps a PostgreSQL snake_case row from `public.bookings` to the application's `Booking` interface.
 */
export function mapDbRowToBooking(row: any): Booking {
  return {
    id: String(row.id),
    ownerId: row.owner_id,
    ownerName: row.owner_name || 'Car Owner',
    driverId: row.driver_id || null,
    driverName: row.driver_name || null,
    driverPhone: row.driver_phone || null,
    city: row.city || '',
    dropCity: row.drop_city || row.fare_summary?.dropCity || row.city || '',
    estimatedEndDatetime: row.estimated_end_datetime || row.fare_summary?.estimatedEndDatetime || undefined,
    state: row.state || undefined,

    // Trip details
    tripType: row.trip_type,
    subTripMode: row.sub_trip_mode || 'one_way',
    durationDays: Number(row.duration_days ?? 1),
    durationHours: Number(row.duration_hours ?? 2),

    pickup: row.pickup,
    drop: row.drop_location || null,

    startDatetime: row.start_datetime,
    endDatetime: row.end_datetime || row.start_datetime,
    date: row.date,
    time: row.time,

    car: row.car || {
      type: row.car_type || 'sedan',
      name: 'Car',
      fuelType: 'petrol',
      transmission: row.transmission || 'manual',
    },

    pickupArea: row.pickup_area || '',
    dropoffArea: row.dropoff_area || '',
    carType: row.car_type || 'sedan',
    transmission: row.transmission || 'manual',

    boardType: row.board_type,
    days: Number(row.days ?? 1),
    ratePerDay: row.rate_per_day ? Number(row.rate_per_day) : undefined,
    totalPay: row.total_pay ? Number(row.total_pay) : undefined,
    price: Number(row.price ?? 0),
    driverPay: Number(row.driver_pay ?? 0),
    fareSummary: row.fare_summary,

    paymentSettlement: row.fare_summary?.paymentSettlement,
    paymentMethod: row.fare_summary?.paymentSettlement?.method,
    paymentStatus: row.fare_summary?.paymentSettlement ? 'collected' : undefined,
    collectedAmount: row.fare_summary?.paymentSettlement?.amount,
    collectedAt: row.fare_summary?.paymentSettlement?.collectedAt,

    mealsAcknowledged: Boolean(row.meals_acknowledged),
    returnTransportAcknowledged: Boolean(row.return_transport_acknowledged),
    shelterNoteShown: Boolean(row.shelter_note_shown),
    overtimeRuleApplied: row.overtime_rule_applied,

    notes: row.notes || '',
    status: row.status || 'open',

    // On-Demand Handshake OTPs
    startOtp:
      typeof row.fare_summary?.otp === 'string'
        ? row.fare_summary.otp
        : row.fare_summary?.otp?.startOtp || getFallbackOtp(row.id, 'start'),
    endOtp:
      typeof row.fare_summary?.end_otp === 'string'
        ? row.fare_summary.end_otp
        : row.fare_summary?.otp?.endOtp || getFallbackOtp(row.id, 'end'),
    startOtpRequested: Boolean(
      row.fare_summary?.otp?.startOtpRequested ||
      row.status === 'start_pending'
    ),
    startOtpRequestedAt: row.fare_summary?.otp?.startOtpRequestedAt || undefined,
    startOtpVerified: Boolean(row.fare_summary?.otp?.startOtpVerified || row.trip_started_at),
    completeOtpRequested: Boolean(
      row.fare_summary?.otp?.completeOtpRequested || row.status === 'complete_pending'
    ),
    completeOtpRequestedAt: row.fare_summary?.otp?.completeOtpRequestedAt || undefined,
    completeOtpVerified: Boolean(row.fare_summary?.otp?.completeOtpVerified || row.trip_completed_at),

    // GPS-verified lifecycle fields
    driverArrivedAt: row.driver_arrived_at || undefined,
    driverArrivedLat: row.driver_arrived_lat != null ? Number(row.driver_arrived_lat) : undefined,
    driverArrivedLng: row.driver_arrived_lng != null ? Number(row.driver_arrived_lng) : undefined,
    tripStartedAt: row.trip_started_at || undefined,
    tripStartedLat: row.trip_started_lat != null ? Number(row.trip_started_lat) : undefined,
    tripStartedLng: row.trip_started_lng != null ? Number(row.trip_started_lng) : undefined,
    tripCompletedAt: row.trip_completed_at || undefined,
    tripCompletedLat: row.trip_completed_lat != null ? Number(row.trip_completed_lat) : undefined,
    tripCompletedLng: row.trip_completed_lng != null ? Number(row.trip_completed_lng) : undefined,
    startOtpExpiresAt: row.start_otp_expires_at || undefined,
    startOtpAttempts: row.start_otp_attempts != null ? Number(row.start_otp_attempts) : 0,
    endOtpExpiresAt: row.end_otp_expires_at || undefined,
    endOtpAttempts: row.end_otp_attempts != null ? Number(row.end_otp_attempts) : 0,

    // Priority & Cancellation flow
    isUrgent: Boolean(row.is_urgent),
    priority: computeBookingPriority({
      status: row.status,
      date: row.date,
      time: row.time,
      startDatetime: row.start_datetime,
      priority: row.priority,
      isUrgent: Boolean(row.is_urgent),
      reopenedAt: row.reopened_at,
    }),
    reopenedAt: row.reopened_at || undefined,
    reopenedFromDriver: row.reopened_from_driver || undefined,
    excludedDriverIds: Array.isArray(row.excluded_driver_ids) ? row.excluded_driver_ids : [],
    escalationLevel: row.escalation_level !== undefined && row.escalation_level !== null ? Number(row.escalation_level) : 0,

    extensions: Array.isArray(row.extensions) ? row.extensions : [],
    isExtended: Boolean(row.is_extended),

    // Cancellation attribution
    cancelledBy:
      row.cancelled_by ||
      row.fare_summary?.cancellation?.cancelledBy ||
      row.fare_summary?.cancelledBy ||
      (row.reopened_from_driver ? 'driver' : row.status === 'cancelled' ? (row.cancelled_by || 'owner') : null),
    cancelledById:
      row.cancelled_by_id ||
      row.fare_summary?.cancellation?.cancelledById ||
      null,
    cancelledAt:
      row.cancelled_at ||
      row.fare_summary?.cancellation?.cancelledAt ||
      null,
    cancelReason:
      row.cancel_reason ||
      row.fare_summary?.cancellation?.cancelReason ||
      row.fare_summary?.cancellation?.reason ||
      null,

    lastModifiedByOwnerAt:
      row.last_modified_by_owner_at ||
      row.fare_summary?.lastModifiedByOwnerAt ||
      undefined,
    lastModifiedChanges:
      row.last_modified_changes ||
      row.fare_summary?.lastModifiedChanges ||
      undefined,

    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : undefined,

    createdAt: toTimestampLike(row.created_at),
    updatedAt: toTimestampLike(row.updated_at),
  }
}

/**
 * Maps a TypeScript `Booking` object to a PostgreSQL snake_case row for `public.bookings`.
 */
export function mapBookingToDbRow(data: Partial<Booking>): Record<string, any> {
  const row: Record<string, any> = {}

  if (data.id !== undefined) row.id = data.id
  if (data.ownerId !== undefined) row.owner_id = data.ownerId
  if (data.ownerName !== undefined) row.owner_name = data.ownerName
  if (data.driverId !== undefined) row.driver_id = data.driverId
  if (data.driverName !== undefined) row.driver_name = data.driverName
  if (data.driverPhone !== undefined) row.driver_phone = data.driverPhone
  if (data.city !== undefined) row.city = data.city ? data.city.toLowerCase().trim() : 'coimbatore'
  if (data.dropCity !== undefined) row.drop_city = data.dropCity ? data.dropCity.toLowerCase().trim() : (data.city ? data.city.toLowerCase().trim() : 'coimbatore')
  if (data.estimatedEndDatetime !== undefined) row.estimated_end_datetime = data.estimatedEndDatetime
  if (data.state !== undefined) row.state = data.state

  if (data.tripType !== undefined) row.trip_type = data.tripType
  if (data.subTripMode !== undefined) row.sub_trip_mode = data.subTripMode
  if (data.durationDays !== undefined) row.duration_days = data.durationDays
  if (data.durationHours !== undefined) row.duration_hours = data.durationHours

  if (data.pickup !== undefined) row.pickup = data.pickup
  if (data.drop !== undefined) row.drop_location = data.drop

  if (data.startDatetime !== undefined) row.start_datetime = data.startDatetime
  if (data.endDatetime !== undefined) row.end_datetime = data.endDatetime
  if (data.date !== undefined) row.date = data.date
  if (data.time !== undefined) row.time = data.time

  if (data.car !== undefined) row.car = data.car
  if (data.pickupArea !== undefined) row.pickup_area = data.pickupArea
  if (data.dropoffArea !== undefined) row.dropoff_area = data.dropoffArea
  if (data.carType !== undefined) row.car_type = data.carType
  if (data.transmission !== undefined) row.transmission = data.transmission

  if (data.boardType !== undefined) row.board_type = data.boardType
  if (data.days !== undefined) row.days = data.days
  if (data.ratePerDay !== undefined) row.rate_per_day = data.ratePerDay
  if (data.totalPay !== undefined) row.total_pay = data.totalPay
  if (data.price !== undefined) row.price = data.price
  if (data.driverPay !== undefined) row.driver_pay = data.driverPay

  const fsPayload: Record<string, any> = {
    ...(data.fareSummary || {}),
  }
  if (data.estimatedEndDatetime) {
    fsPayload.estimatedEndDatetime = data.estimatedEndDatetime
  }
  if (data.dropCity) {
    fsPayload.dropCity = data.dropCity
  }
  row.fare_summary = fsPayload

  if (data.mealsAcknowledged !== undefined) row.meals_acknowledged = data.mealsAcknowledged
  if (data.returnTransportAcknowledged !== undefined) {
    row.return_transport_acknowledged = data.returnTransportAcknowledged
  }
  if (data.shelterNoteShown !== undefined) row.shelter_note_shown = data.shelterNoteShown
  if (data.overtimeRuleApplied !== undefined) row.overtime_rule_applied = data.overtimeRuleApplied

  if (data.notes !== undefined) row.notes = data.notes
  if (data.status !== undefined) row.status = data.status

  if (data.isUrgent !== undefined) row.is_urgent = data.isUrgent
  if (data.priority !== undefined) row.priority = data.priority
  if (data.escalationLevel !== undefined) row.escalation_level = data.escalationLevel
  if (data.reopenedAt !== undefined) row.reopened_at = data.reopenedAt
  if (data.reopenedFromDriver !== undefined) row.reopened_from_driver = data.reopenedFromDriver
  if (data.excludedDriverIds !== undefined) row.excluded_driver_ids = data.excludedDriverIds

  if (data.cancelledBy !== undefined) row.cancelled_by = data.cancelledBy
  if (data.cancelledById !== undefined) row.cancelled_by_id = data.cancelledById
  if (data.cancelledAt !== undefined) row.cancelled_at = data.cancelledAt
  if (data.cancelReason !== undefined) row.cancel_reason = data.cancelReason

  if (data.extensions !== undefined) row.extensions = data.extensions
  if (data.isExtended !== undefined) row.is_extended = data.isExtended
  if (data.rating !== undefined) row.rating = data.rating

  return row
}

// ─── Supabase Bookings Service ───────────────────────────────────────────────

export async function fetchSupabaseOpenBookings(
  city?: string,
  driverId?: string
): Promise<Booking[]> {
  let query = supabase
    .from('bookings')
    .select('*')
    .eq('status', 'open')
    .order('created_at', { ascending: false })

  if (city && city !== 'all' && city.trim()) {
    query = query.ilike('city', city.trim())
  }

  const { data, error } = await query
  if (error) {
    console.error('Supabase fetch open bookings error:', error)
    return []
  }

  const nowMs = Date.now()
  let list = (data || [])
    .map(mapDbRowToBooking)
    .filter((b) => Boolean(b && b.pickupArea && b.date))
    .filter((b) => !isRidePickupExpired(b.date, b.time, b.startDatetime, nowMs))

  if (driverId) {
    list = list.filter((b) => {
      if (b.reopenedFromDriver === driverId) return false
      if (b.excludedDriverIds && b.excludedDriverIds.includes(driverId)) return false
      return true
    })
  }

  return sortDriverBookings(list, 'soonest')
}

export function subscribeToSupabaseBookings(
  onChange: () => void,
  filter?: { key: string; value: string },
  shouldNotify?: (payload: any) => boolean
) {
  return createResilientRealtimeSubscription({
    channelPrefix: 'bookings-channel',
    tables: [
      {
        table: 'bookings',
        event: '*',
        ...(filter ? { filter: `${filter.key}=eq.${filter.value}` } : {}),
        ...(shouldNotify ? { shouldNotify } : {}),
      },
    ],
    onEvent: () => onChange(),
    onReconnect: () => onChange(),
  })
}

export async function fetchSupabaseOwnerBookings(ownerId: string): Promise<Booking[]> {
  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Supabase fetch owner bookings error:', error)
    return []
  }

  return (data || []).map(mapDbRowToBooking)
}

export async function fetchSupabaseDriverBookings(driverId: string): Promise<Booking[]> {
  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .or(`driver_id.eq.${driverId},reopened_from_driver.eq.${driverId}`)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Supabase fetch driver bookings error:', error)
    return []
  }

  return (data || []).map((row) => {
    const booking = mapDbRowToBooking(row)
    // If this booking was reopened after being cancelled by THIS driver,
    // from this driver's perspective the booking status is 'cancelled' by them!
    if (
      row.reopened_from_driver === driverId ||
      (Array.isArray(row.excluded_driver_ids) && row.excluded_driver_ids.includes(driverId))
    ) {
      return {
        ...booking,
        status: 'cancelled',
        cancelledBy: 'driver',
        cancelledById: driverId,
      }
    }
    return booking
  })
}

export async function fetchSupabaseBookingById(id: string): Promise<Booking | null> {
  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error || !data) return null
  return mapDbRowToBooking(data)
}

export async function fetchSupabaseAllBookings(): Promise<Booking[]> {
  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Supabase fetch all bookings error:', error)
    return []
  }

  return (data || []).map(mapDbRowToBooking)
}

export async function fetchNextSupabaseBookingId(): Promise<string> {
  try {
    const { data, error } = await supabase
      .from('bookings')
      .select('id')
      .order('created_at', { ascending: false })
      .limit(100)

    if (!error && data && data.length > 0) {
      const numericIds = data
        .map((r) => parseInt(r.id, 10))
        .filter((n) => !isNaN(n) && n >= 1000)

      if (numericIds.length > 0) {
        return String(Math.max(...numericIds) + 1)
      }
    }
  } catch (err) {
    console.warn('Error fetching next Supabase booking ID, falling back to 1001:', err)
  }
  return '1001'
}

export async function ensureCityExists(
  cityId: string,
  cityName?: string,
  stateName?: string
): Promise<void> {
  if (!isSupabaseConfigured || !cityId) return
  const id = cityId.toLowerCase().trim()
  try {
    const { data } = await supabase.from('cities').select('id').eq('id', id).maybeSingle()
    if (!data) {
      await supabase.from('cities').upsert(
        {
          id,
          name: cityName || id.charAt(0).toUpperCase() + id.slice(1),
          state: stateName || 'Tamil Nadu',
          lat: 0,
          lng: 0,
          active: true,
        },
        { onConflict: 'id' }
      )
    }
  } catch (e) {
    console.warn('Could not ensure city in public.cities:', e)
  }
}

// Cache of columns detected as unmigrated in the live Supabase schema cache
const knownUnmigratedBookingColumns = new Set<string>()

export async function createSupabaseBooking(
  bookingId: string | null | undefined,
  data: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>,
  privateDetails: BookingPrivate
): Promise<string> {
  const resolvedId = bookingId || (await fetchNextSupabaseBookingId())

  // Ensure cities exist in foreign key reference table
  const cityId = (data.city || 'coimbatore').toLowerCase().trim()
  const dropCityId = (data.dropCity || data.city || 'coimbatore').toLowerCase().trim()
  await Promise.all([
    ensureCityExists(cityId, data.city, data.state),
    ensureCityExists(dropCityId, data.dropCity || data.city, data.state),
  ]).catch(() => { })

  const row: Record<string, any> = {
    id: resolvedId,
    ...mapBookingToDbRow(data),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  // Pre-strip any columns already known to be missing in live Supabase schema cache
  for (const col of knownUnmigratedBookingColumns) {
    delete row[col]
  }

  let insertError: any = null
  let attempts = 0
  while (attempts < 5) {
    const { error } = await supabase.from('bookings').insert(row)
    if (!error) {
      insertError = null
      break
    }
    insertError = error

    // Check if error is due to missing column in live Supabase schema cache or Postgres table
    const fullErrStr = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`
    const match =
      fullErrStr.match(/Could not find the ['"]([^'"]+)['"] column of ['"]?bookings['"]? in the schema cache/i) ||
      fullErrStr.match(/column ['"]([^'"]+)['"] of relation ['"]bookings['"] does not exist/i)

    let missingCol = match ? match[1] : null
    if (!missingCol) {
      if (fullErrStr.includes('estimated_end_datetime') && row.estimated_end_datetime !== undefined) {
        missingCol = 'estimated_end_datetime'
      } else if (fullErrStr.includes('drop_city') && row.drop_city !== undefined) {
        missingCol = 'drop_city'
      }
    }

    if (missingCol && row[missingCol] !== undefined) {
      console.warn(`Stripping unmigrated column '${missingCol}' from bookings insert and retrying:`, error.message)
      knownUnmigratedBookingColumns.add(missingCol)
      if (missingCol === 'estimated_end_datetime' && data.estimatedEndDatetime) {
        row.fare_summary = { ...(row.fare_summary || {}), estimatedEndDatetime: data.estimatedEndDatetime }
      }
      if (missingCol === 'drop_city' && data.dropCity) {
        row.fare_summary = { ...(row.fare_summary || {}), dropCity: data.dropCity }
      }
      delete row[missingCol]
      attempts++
      continue
    }
    break
  }

  if (insertError) {
    console.error('Supabase insert error on bookings:', insertError)
    throw insertError
  }

  // Insert private details
  const { error: privateError } = await supabase.from('bookings_private').upsert({
    booking_id: resolvedId,
    pickup_address: privateDetails.pickupAddress,
    dropoff_address: privateDetails.dropoffAddress,
    owner_phone: privateDetails.ownerPhone,
    landmark: privateDetails.landmark || '',
    created_at: new Date().toISOString(),
  })

  if (privateError) {
    console.warn('Supabase insert warning on bookings_private:', privateError)
  }

  return resolvedId
}

export async function acceptSupabaseBooking(
  bookingId: string,
  driver: { uid: string; name: string; phone: string }
): Promise<boolean> {
  // 0. Enforce platform fee clearance before allowing ride acceptance
  const { data: clearance, error: clearanceErr } = await supabase.rpc(
    'check_driver_platform_fee_clearance',
    { p_driver_id: driver.uid }
  )
  if (!clearanceErr && clearance && clearance.ok === false) {
    const due = Number(clearance.outstandingFees ?? 0)
    throw new Error(
      `Outstanding platform fee of ₹${due} must be paid before accepting your next ride.`
    )
  }

  // 1. Try atomic security definer RPC with row lock, expiration, excluded driver, and schedule overlap check
  try {
    const { data, error } = await supabase.rpc('accept_booking', {
      p_booking_id: bookingId,
      p_driver_id: driver.uid,
      p_driver_name: driver.name,
      p_driver_phone: driver.phone,
    })

    if (!error && data?.success) {
      return true
    }
    if (error) {
      const errStr = error.message || ''
      if (errStr.includes('Scheduling conflict: ')) {
        throw new Error(errStr.replace('Scheduling conflict: ', ''))
      }
      if (errStr.includes('You already have a ride scheduled during this time')) {
        throw new Error(CONFLICT_ERROR_MESSAGE)
      }
      if (errStr.includes('expired')) {
        throw new Error('This ride has already expired as the scheduled pickup time has passed.')
      }
      if (errStr.includes('cannot accept this trip because you previously cancelled it')) {
        throw new Error(error.message)
      }
    }
  } catch (rpcErr: any) {
    if (
      rpcErr.message?.includes('Overlaps your') ||
      rpcErr.message?.includes('Scheduling conflict') ||
      rpcErr.message?.includes('You already have a ride scheduled during this time') ||
      rpcErr.message?.includes('expired') ||
      rpcErr.message?.includes('cannot accept this trip because you previously cancelled it')
    ) {
      throw rpcErr
    }
    // Fallback to direct validation and update if RPC not yet deployed
  }

  // 2. Fallback direct update with pre-validation
  // Fetch target booking
  const { data: targetRow } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .maybeSingle()

  if (!targetRow || targetRow.status !== 'open') {
    return false
  }

  const targetBooking = mapDbRowToBooking(targetRow)
  if (isRidePickupExpired(targetBooking.date, targetBooking.time, targetBooking.startDatetime)) {
    throw new Error('This ride has already expired as the scheduled pickup time has passed.')
  }

  // Check driver existing active rides for schedule overlap
  const { data: driverRows } = await supabase
    .from('bookings')
    .select('*')
    .eq('driver_id', driver.uid)
    .in('status', ['booked', 'started', 'confirmed'])
    .neq('id', bookingId)

  if (driverRows && driverRows.length > 0) {
    const driverRides = driverRows.map(mapDbRowToBooking)
    const canTake = driverCanTakeTrip(targetBooking, driverRides)
    if (!canTake.ok) {
      throw new Error(canTake.reason)
    }
  }

  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: 'booked',
      driver_id: driver.uid,
      driver_name: driver.name,
      driver_phone: driver.phone,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
    .eq('status', 'open')
    .not('excluded_driver_ids', 'cs', `{${driver.uid}}`)
    .select('id')

  if (error || !data || data.length === 0) {
    return false
  }

  return true
}

/**
 * Escalates an open unaccepted booking to high priority when within 5 hours of pickup.
 */
export async function escalateSupabaseBookingPriority(bookingId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false
  try {
    const { data, error } = await supabase.rpc('escalate_booking_priority', {
      p_booking_id: bookingId,
    })
    if (!error && data !== undefined) {
      return Boolean(data)
    }
  } catch {
    // Fallback to direct update
  }

  try {
    const { error } = await supabase
      .from('bookings')
      .update({
        priority: 'high',
        updated_at: new Date().toISOString(),
      })
      .eq('id', bookingId)
      .eq('status', 'open')
    return !error
  } catch {
    return false
  }
}

export async function updateSupabaseBookingStatus(
  bookingId: string,
  status: 'open' | 'booked' | 'started' | 'completed' | 'cancelled' | 'cancel_requested' | 'expired',
  extraFields?: Record<string, any>
): Promise<void> {
  const mappedExtras = extraFields ? mapBookingToDbRow(extraFields) : {}
  const nowIso = new Date().toISOString()

  const notifyChange = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
  }

  if (status === 'cancelled') {
    let currentFareSummary: any = {}
    let currentBooking: any = null
    try {
      const { data: bData } = await supabase
        .from('bookings')
        .select('fare_summary, driver_id, owner_id')
        .eq('id', bookingId)
        .maybeSingle()
      if (bData) {
        currentBooking = bData
        currentFareSummary = bData.fare_summary || {}
      }
    } catch { }

    const cancelledBy = extraFields?.cancelledBy || extraFields?.cancelled_by || 'owner'
    const cancelReason =
      extraFields?.cancelReason ||
      extraFields?.cancel_reason ||
      (cancelledBy === 'owner' ? 'Cancelled by owner' : 'Cancelled by driver')
    const cancelledAt = extraFields?.cancelledAt || extraFields?.cancelled_at || nowIso
    const cancelledById = extraFields?.cancelledById || extraFields?.cancelled_by_id || null

    const updatedFareSummary = {
      ...currentFareSummary,
      ...(mappedExtras.fare_summary || {}),
      cancellation: {
        cancelledBy,
        cancelledById,
        cancelReason,
        cancelledAt,
      },
    }

    // Safe payload containing only universally supported columns in public.bookings
    const safeUpdate: Record<string, any> = {
      status,
      updated_at: nowIso,
      fare_summary: updatedFareSummary,
    }

    // Add safe non-destructive extra fields if present
    for (const [k, v] of Object.entries(mappedExtras)) {
      if (
        ![
          'cancelled_by',
          'cancelled_by_id',
          'cancel_reason',
          'cancelled_at',
          'fare_summary',
          'last_modified_by_owner_at',
          'last_modified_changes',
          'escalation_level',
        ].includes(k)
      ) {
        safeUpdate[k] = v
      }
    }

    // Full payload includes dedicated cancellation columns for migrated databases
    const fullUpdate: Record<string, any> = {
      ...safeUpdate,
      cancelled_by: cancelledBy,
      cancelled_by_id: cancelledById,
      cancel_reason: cancelReason,
      cancelled_at: cancelledAt,
    }

    const { error: fullError } = await supabase
      .from('bookings')
      .update(fullUpdate)
      .eq('id', bookingId)

    if (fullError) {
      console.warn('Full cancellation update failed (likely missing columns), retrying safeUpdate:', fullError.message)
      const { error: safeError } = await supabase
        .from('bookings')
        .update(safeUpdate)
        .eq('id', bookingId)

      if (safeError) {
        console.error('Safe cancellation update also failed:', safeError)
        throw new Error(safeError.message)
      }
    }

    notifyChange()

    // Notify counterpart of cancellation
    try {
      if (cancelledBy === 'owner' && currentBooking?.driver_id) {
        await supabase.from('notifications').insert({
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          user_id: currentBooking.driver_id,
          title: `Booking #${bookingId} Cancelled by Owner`,
          message: `The car owner has cancelled booking #${bookingId}.`,
          type: 'ride_cancelled',
          booking_id: bookingId,
          read: false,
          data: { bookingId, cancelledBy: 'owner' },
          created_at: nowIso,
        })
      } else if (cancelledBy === 'driver' && currentBooking?.owner_id) {
        await supabase.from('notifications').insert({
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          user_id: currentBooking.owner_id,
          title: `Booking #${bookingId} Cancelled by Driver`,
          message: `The assigned driver has cancelled booking #${bookingId}.`,
          type: 'ride_cancelled',
          booking_id: bookingId,
          read: false,
          data: { bookingId, cancelledBy: 'driver' },
          created_at: nowIso,
        })
      }
    } catch {
      // ignore notification errors
    }
    return
  }

  // Non-cancelled status update with resilient fallback
  const safeNonCancelled: Record<string, any> = {
    status,
    updated_at: nowIso,
  }
  for (const [k, v] of Object.entries(mappedExtras)) {
    if (
      ![
        'cancelled_by',
        'cancelled_by_id',
        'cancel_reason',
        'cancelled_at',
        'last_modified_by_owner_at',
        'last_modified_changes',
        'escalation_level',
      ].includes(k)
    ) {
      safeNonCancelled[k] = v
    }
  }

  const { error: updateErr } = await supabase
    .from('bookings')
    .update({
      status,
      updated_at: nowIso,
      ...mappedExtras,
    })
    .eq('id', bookingId)

  if (updateErr) {
    console.warn('updateSupabaseBookingStatus full update error, retrying safe payload:', updateErr.message)
    const { error: retryErr } = await supabase
      .from('bookings')
      .update(safeNonCancelled)
      .eq('id', bookingId)
    if (retryErr) {
      console.error('updateSupabaseBookingStatus safe update error:', retryErr)
      throw new Error(retryErr.message)
    }
  }

  notifyChange()
}

export async function driverCancelSupabaseBooking(
  bookingId: string,
  reason: string = 'Driver requested cancellation',
  actorId?: string
): Promise<void> {
  await requestDriverCancellation(bookingId, reason, actorId)
}

export async function rateSupabaseDriver(
  bookingId: string,
  driverId: string,
  rating: number
): Promise<void> {
  // Update booking
  await supabase
    .from('bookings')
    .update({
      rating,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)

  // Update driver rating in drivers table
  const { data: driverData } = await supabase
    .from('drivers')
    .select('rating, total_rides')
    .eq('id', driverId)
    .maybeSingle()

  if (driverData) {
    const total = (driverData.total_rides || 0) + 1
    const currentRating = driverData.rating || 5.0
    const updatedRating = Math.round(((currentRating * (total - 1) + rating) / total) * 10) / 10

    await supabase
      .from('drivers')
      .update({
        rating: updatedRating,
        total_rides: total,
        updated_at: new Date().toISOString(),
      })
      .eq('id', driverId)
  }
}

export async function getSupabaseBookingPrivate(
  bookingId: string
): Promise<BookingPrivate | null> {
  const { data, error } = await supabase
    .from('bookings_private')
    .select('*')
    .eq('booking_id', bookingId)
    .maybeSingle()

  if (error || !data) return null

  return {
    pickupAddress: data.pickup_address,
    dropoffAddress: data.dropoff_address,
    ownerPhone: data.owner_phone,
    landmark: data.landmark || undefined,
  }
}

export async function saveSupabaseUserCar(uid: string, car: SavedCar): Promise<void> {
  const { data: userData } = await supabase
    .from('users')
    .select('saved_cars')
    .eq('id', uid)
    .maybeSingle()

  const existingCars: SavedCar[] = Array.isArray(userData?.saved_cars) ? userData.saved_cars : []
  const updatedCars = [...existingCars, car]

  await supabase
    .from('users')
    .update({
      saved_cars: updatedCars,
      last_login_at: new Date().toISOString(),
    })
    .eq('id', uid)
}

export async function checkSupabaseDriverAvailability(
  driverId: string,
  startIso: string,
  endIso: string,
  excludeBookingId?: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, start_datetime, end_datetime, date, time')
    .eq('driver_id', driverId)
    .in('status', ['booked', 'started'])

  if (error || !data) return true

  const newStart = new Date(startIso).getTime()
  const newEnd = new Date(endIso).getTime()

  for (const b of data) {
    if (b.id === excludeBookingId) continue
    const bStart = new Date(b.start_datetime || `${b.date}T${b.time}`).getTime()
    const bEnd = new Date(b.end_datetime || b.start_datetime || `${b.date}T${b.time}`).getTime()

    if (newStart < bEnd && newEnd > bStart) {
      return false
    }
  }

  return true
}

export async function extendSupabaseBooking(
  bookingId: string,
  params: {
    newEndDatetime: string
    additionalFare: number
    additionalDriverPay: number
    reason?: string
    forceReassign?: boolean
  }
): Promise<{ success: boolean; conflict?: boolean; message?: string }> {
  const booking = await fetchSupabaseBookingById(bookingId)
  if (!booking) return { success: false, message: 'Booking not found' }

  const currentEnd = booking.endDatetime || `${booking.date}T${booking.time}`

  if (booking.driverId) {
    const available = await checkSupabaseDriverAvailability(
      booking.driverId,
      currentEnd,
      params.newEndDatetime,
      bookingId
    )

    if (!available && !params.forceReassign) {
      return {
        success: false,
        conflict: true,
        message: 'Assigned driver has another scheduled booking during this extended period.',
      }
    }
  }

  const newExtension: TripExtension = {
    id: 'ext-' + Date.now(),
    oldEnd: currentEnd,
    newEnd: params.newEndDatetime,
    extraFare: params.additionalFare,
    extraDriverPay: params.additionalDriverPay,
    requestedBy: 'owner',
    createdAt: new Date().toISOString(),
    reason: params.reason || 'Trip extended by car owner',
    acknowledgedByDriver: false,
  }

  const existingExtensions = booking.extensions || []

  const updatePayload: Record<string, any> = {
    end_datetime: params.newEndDatetime,
    price: (booking.price || 0) + params.additionalFare,
    driver_pay: (booking.driverPay || 0) + params.additionalDriverPay,
    extensions: [...existingExtensions, newExtension],
    is_extended: true,
    updated_at: new Date().toISOString(),
  }

  if (params.forceReassign) {
    updatePayload.driver_id = null
    updatePayload.driver_name = null
    updatePayload.driver_phone = null
    updatePayload.status = 'open'
  }

  const { error } = await supabase.from('bookings').update(updatePayload).eq('id', bookingId)
  if (error) {
    console.error('Supabase extend booking error:', error)
    return { success: false, message: error.message }
  }

  // Notify driver immediately if assigned
  if (booking.driverId && !params.forceReassign) {
    try {
      await supabase.from('notifications').insert({
        id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `notif-${Date.now()}`,
        user_id: booking.driverId,
        title: `Trip Extended by Owner ⏳`,
        message: `Car owner extended booking #${bookingId}. Extra driver pay: ₹${params.additionalDriverPay}. New scheduled end: ${new Date(params.newEndDatetime).toLocaleString('en-IN')}.`,
        type: 'booking_extended',
        booking_id: bookingId,
        read: false,
        data: {
          bookingId,
          newEnd: params.newEndDatetime,
          extraDriverPay: params.additionalDriverPay,
        },
        created_at: new Date().toISOString(),
      })
    } catch (e) {
      console.warn('Driver extend notification warning:', e)
    }
  }

  return { success: true }
}

export interface OwnerBookingEditInput {
  pickupArea?: string
  dropoffArea?: string
  pickupAddress?: string
  dropoffAddress?: string
  date?: string
  time?: string
  days?: number
  durationDays?: number
  durationHours?: number
  carType?: CarType
  carModel?: string
  transmission?: Transmission
  fuelType?: FuelType
  boardType?: BoardType
  notes?: string
}

export async function updateBookingDetailsByOwner(
  bookingId: string,
  updates: OwnerBookingEditInput
): Promise<{ success: boolean; changes: string[]; error?: string }> {
  let currentBooking: Booking | null = null
  if (isSupabaseConfigured) {
    currentBooking = await fetchSupabaseBookingById(bookingId)
  }
  if (!currentBooking) {
    currentBooking = mockBookings.find((b) => b.id === bookingId) || null
  }
  if (!currentBooking) {
    return { success: false, changes: [], error: 'Booking not found' }
  }

  const changes: string[] = []

  // Detect individual changes for the notification & audit log
  if (updates.pickupArea && updates.pickupArea !== currentBooking.pickupArea) {
    changes.push(`Pickup area updated to "${updates.pickupArea}"`)
  }
  if (updates.dropoffArea && updates.dropoffArea !== currentBooking.dropoffArea) {
    changes.push(`Destination updated to "${updates.dropoffArea}"`)
  }
  if (updates.date && updates.date !== currentBooking.date) {
    changes.push(`Pickup date changed from ${currentBooking.date} to ${updates.date}`)
  }
  if (updates.time && updates.time !== currentBooking.time) {
    changes.push(`Pickup time changed from ${currentBooking.time} to ${updates.time}`)
  }
  if (
    (updates.carModel && updates.carModel !== currentBooking.car?.name) ||
    (updates.carType && updates.carType !== currentBooking.carType) ||
    (updates.transmission && updates.transmission !== currentBooking.transmission) ||
    (updates.fuelType && updates.fuelType !== currentBooking.car?.fuelType)
  ) {
    const model = updates.carModel || currentBooking.car?.name || 'Car'
    const type = updates.carType || currentBooking.carType
    const trans = updates.transmission || currentBooking.transmission
    changes.push(`Vehicle updated to ${model} (${type}, ${trans})`)
  }
  if (updates.boardType && updates.boardType !== currentBooking.boardType) {
    changes.push(`Board type changed to ${updates.boardType === 't_board' ? 'T-Board' : 'Own Board'}`)
  }
  if (updates.notes !== undefined && updates.notes !== currentBooking.notes) {
    changes.push(`Trip notes updated: "${updates.notes}"`)
  }

  // Handle Days / Duration extension
  const oldDays = currentBooking.days || currentBooking.durationDays || 1
  const newDays = updates.days ?? updates.durationDays ?? oldDays
  let extraFare = 0
  let extraDriverPay = 0
  let newEndDatetime = currentBooking.endDatetime
  let updatedExtensions = currentBooking.extensions || []
  let isExtended = currentBooking.isExtended || false

  if (newDays > oldDays) {
    const diffDays = newDays - oldDays
    const extPricing = calculateExtensionPrice(
      currentBooking.tripType || 'long',
      diffDays,
      0,
      currentBooking.boardType || 'own'
    )
    extraFare = extPricing.extraFare
    extraDriverPay = extPricing.extraDriverPay

    const startStr = `${updates.date || currentBooking.date}T${updates.time || currentBooking.time}`
    const startMs = new Date(startStr).getTime()
    if (!isNaN(startMs)) {
      newEndDatetime = new Date(startMs + newDays * 24 * 60 * 60 * 1000).toISOString()
    }

    const newExt: TripExtension = {
      id: 'ext-' + Date.now(),
      oldEnd: currentBooking.endDatetime || startStr,
      newEnd: newEndDatetime,
      extraFare,
      extraDriverPay,
      requestedBy: 'owner',
      createdAt: new Date().toISOString(),
      reason: `Extended from ${oldDays} days to ${newDays} days (+${diffDays} day${diffDays > 1 ? 's' : ''})`,
      acknowledgedByDriver: false,
    }
    updatedExtensions = [...updatedExtensions, newExt]
    isExtended = true
    changes.push(`Duration extended from ${oldDays} to ${newDays} days (+₹${extraDriverPay} driver pay)`)
  }

  const newPrice = (currentBooking.price || 0) + extraFare
  const newDriverPay = (currentBooking.driverPay || 0) + extraDriverPay
  const nowIso = new Date().toISOString()

  const updatedFareSummary = {
    ...(currentBooking.fareSummary || {}),
    lastModifiedByOwnerAt: nowIso,
    lastModifiedChanges: changes,
  }

  const safeDbUpdates: Record<string, any> = {
    updated_at: nowIso,
    fare_summary: updatedFareSummary,
  }

  if (updates.pickupArea) safeDbUpdates.pickup_area = updates.pickupArea
  if (updates.dropoffArea) safeDbUpdates.dropoff_area = updates.dropoffArea
  if (updates.date) safeDbUpdates.date = updates.date
  if (updates.time) safeDbUpdates.time = updates.time
  if (updates.date || updates.time) {
    safeDbUpdates.start_datetime = `${updates.date || currentBooking.date}T${updates.time || currentBooking.time}`
    if (currentBooking.status === 'open' && !currentBooking.isUrgent) {
      safeDbUpdates.priority = computeBookingPriority({
        status: 'open',
        date: updates.date || currentBooking.date,
        time: updates.time || currentBooking.time,
        startDatetime: safeDbUpdates.start_datetime,
        isUrgent: currentBooking.isUrgent,
        priority: currentBooking.priority,
      })
    }
  }
  if (newEndDatetime) safeDbUpdates.end_datetime = newEndDatetime

  if (updates.carModel || updates.carType || updates.transmission || updates.fuelType) {
    safeDbUpdates.car = {
      name: updates.carModel || currentBooking.car?.name || 'Car',
      type: updates.carType || currentBooking.car?.type || 'sedan',
      transmission: updates.transmission || currentBooking.car?.transmission || 'manual',
      fuelType: updates.fuelType || currentBooking.car?.fuelType || 'petrol',
    }
    if (updates.carType) safeDbUpdates.car_type = updates.carType
    if (updates.transmission) safeDbUpdates.transmission = updates.transmission
  }
  if (updates.boardType) safeDbUpdates.board_type = updates.boardType
  if (updates.notes !== undefined) safeDbUpdates.notes = updates.notes

  if (newDays !== oldDays) {
    safeDbUpdates.days = newDays
    safeDbUpdates.duration_days = newDays
    safeDbUpdates.price = newPrice
    safeDbUpdates.driver_pay = newDriverPay
    safeDbUpdates.extensions = updatedExtensions
    safeDbUpdates.is_extended = isExtended
  }

  const fullDbUpdates: Record<string, any> = {
    ...safeDbUpdates,
    last_modified_by_owner_at: nowIso,
    last_modified_changes: changes,
  }

  if (isSupabaseConfigured) {
    let { error: updateErr } = await supabase
      .from('bookings')
      .update(fullDbUpdates)
      .eq('id', bookingId)

    if (updateErr) {
      console.warn('Full updateBookingDetailsByOwner failed (likely missing columns), retrying safeDbUpdates:', updateErr.message)
      const retry = await supabase
        .from('bookings')
        .update(safeDbUpdates)
        .eq('id', bookingId)
      updateErr = retry.error
    }

    if (updateErr) {
      console.error('updateBookingDetailsByOwner error:', updateErr)
      return { success: false, changes: [], error: updateErr.message }
    }

    if (updates.pickupAddress || updates.dropoffAddress) {
      try {
        await supabase
          .from('bookings_private')
          .update({
            ...(updates.pickupAddress ? { pickup_address: updates.pickupAddress } : {}),
            ...(updates.dropoffAddress ? { dropoff_address: updates.dropoffAddress } : {}),
          })
          .eq('booking_id', bookingId)
      } catch (privErr) {
        console.warn('Could not update bookings_private details:', privErr)
      }
    }

    // Notify Driver if assigned
    if (currentBooking.driverId && changes.length > 0) {
      const summaryMsg = changes.join('. ')
      const isTripExtension = newDays > oldDays
      try {
        await supabase.from('notifications').insert({
          id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `notif-${Date.now()}`,
          user_id: currentBooking.driverId,
          title: isTripExtension
            ? `Trip Extended to ${newDays} Days ⏳`
            : `Booking #${bookingId} Updated by Owner 📝`,
          message: `Car owner modified booking details: ${summaryMsg}. Please check your updated ride.`,
          type: isTripExtension ? 'booking_extended' : 'booking_updated',
          booking_id: bookingId,
          read: false,
          data: {
            bookingId,
            changes,
            updatedAt: nowIso,
            newPrice,
            newDriverPay,
          },
          created_at: nowIso,
        })
      } catch (e) {
        console.warn('Driver edit notification error:', e)
      }
    }

    try {
      await supabase.from('audit_logs').insert({
        action: 'booking_edited_by_owner',
        target_uid: currentBooking.driverId || 'unassigned',
        details: { bookingId, changes },
        created_at: nowIso,
      })
    } catch { }
  } else {
    // Local mock fallback
    const idx = mockBookings.findIndex((b) => b.id === bookingId)
    if (idx !== -1) {
      Object.assign(mockBookings[idx], {
        pickupArea: updates.pickupArea || mockBookings[idx].pickupArea,
        dropoffArea: updates.dropoffArea || mockBookings[idx].dropoffArea,
        date: updates.date || mockBookings[idx].date,
        time: updates.time || mockBookings[idx].time,
        days: newDays,
        durationDays: newDays,
        price: newPrice,
        driverPay: newDriverPay,
        extensions: updatedExtensions,
        isExtended,
        notes: updates.notes ?? mockBookings[idx].notes,
      })
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }

  return { success: true, changes }
}

export async function shortenSupabaseBooking(
  bookingId: string,
  params: {
    newEndDatetime: string
    fareAdjustment: number
    driverPayAdjustment: number
  }
): Promise<{ success: boolean }> {
  const booking = await fetchSupabaseBookingById(bookingId)
  if (!booking) return { success: false }

  const { error } = await supabase
    .from('bookings')
    .update({
      end_datetime: params.newEndDatetime,
      price: Math.max(150, (booking.price || 0) - params.fareAdjustment),
      driver_pay: Math.max(100, (booking.driverPay || 0) - params.driverPayAdjustment),
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)

  return { success: !error }
}

export async function acknowledgeSupabaseExtension(
  bookingId: string,
  extensionId: string
): Promise<void> {
  const booking = await fetchSupabaseBookingById(bookingId)
  if (!booking) return

  const exts = (booking.extensions || []).map((e) =>
    e.id === extensionId ? { ...e, acknowledgedByDriver: true } : e
  )

  await supabase
    .from('bookings')
    .update({
      extensions: exts,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
}

// ─── Supabase Config (Rates & Fees) ──────────────────────────────────────────

export async function fetchSupabaseConfig<T>(key: 'rates' | 'fees'): Promise<T | null> {
  const { data, error } = await supabase
    .from('config')
    .select('value')
    .eq('key', key)
    .maybeSingle()

  if (error || !data) return null
  return data.value as T
}

export function subscribeToSupabaseConfig(key: 'rates' | 'fees', onChange: () => void) {
  return createResilientRealtimeSubscription({
    channelPrefix: `config-${key}`,
    tables: [{ table: 'config', event: '*', filter: `key=eq.${key}` }],
    onEvent: () => onChange(),
    onReconnect: () => onChange(),
  })
}

export async function updateSupabaseConfig(
  key: 'rates' | 'fees',
  value: any,
  adminUid: string,
  adminName: string
): Promise<void> {
  await supabase
    .from('config')
    .upsert({
      key,
      value,
      updated_at: new Date().toISOString(),
      updated_by: adminUid,
      updated_by_name: adminName,
    })

  // Record in audit_logs
  await supabase.from('audit_logs').insert({
    admin_uid: adminUid,
    admin_name_or_email: adminName,
    action: `update_${key}_config`,
    target_uid: `config/${key}`,
    details: { newValue: value },
    timestamp: new Date().toISOString(),
  })
}

// ─── Supabase Users Service ──────────────────────────────────────────────────

export function mapDbRowToUser(data: any): UserDoc {
  return {
    uid: data.id,
    name: data.name || '',
    phone: data.phone || '',
    email: data.email || undefined,
    avatarUrl: data.avatar_url || undefined,
    role: data.role || 'owner',
    roles: Array.isArray(data.roles) ? data.roles : [data.role || 'owner'],
    city: data.city || '',
    state: data.state || undefined,
    address: data.address || undefined,
    gender: data.gender || undefined,
    emergencyPhone: data.emergency_phone || undefined,
    profileCompleted: Boolean(data.profile_completed),
    alsoServesCities: Array.isArray(data.also_serves_cities) ? data.also_serves_cities : [],
    currentCity: data.current_city || undefined,
    currentCityUpdatedAt: data.current_city_updated_at || undefined,
    homeCityUpdatedAt: data.home_city_updated_at || undefined,
    whatsappOptIn: data.whatsapp_opt_in !== undefined ? Boolean(data.whatsapp_opt_in) : true,
    smsOptIn: data.sms_opt_in !== undefined ? Boolean(data.sms_opt_in) : true,
    sandboxJoined: Boolean(data.sandbox_joined),
    savedCars: Array.isArray(data.saved_cars) ? data.saved_cars : [],
    businessDetails: data.business_details || undefined,
    createdAt: toTimestampLike(data.created_at) || { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
    lastLoginAt: toTimestampLike(data.last_login_at),
    dpdpConsentGiven: data.dpdp_consent_given,
    dpdpConsentTimestamp: data.dpdp_consent_timestamp,
    accountStatus: data.account_status === 'suspended' ? 'suspended' : 'active',
    suspendedReason: data.suspended_reason || null,
    suspendedAt: data.suspended_at || null,
  }
}

export async function fetchSupabaseUser(uid: string): Promise<UserDoc | null> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', uid)
    .maybeSingle()

  if (error || !data) return null
  return mapDbRowToUser(data)
}

export async function saveSupabaseUser(userDoc: Partial<UserDoc> & { uid: string }): Promise<void> {
  const row: Record<string, any> = {
    id: userDoc.uid,
  }

  if (userDoc.name !== undefined) row.name = userDoc.name
  if (userDoc.phone !== undefined) row.phone = userDoc.phone
  if (userDoc.email !== undefined) row.email = userDoc.email
  if (userDoc.avatarUrl !== undefined) row.avatar_url = userDoc.avatarUrl
  if (userDoc.role !== undefined) row.role = userDoc.role
  if (userDoc.roles !== undefined) row.roles = userDoc.roles
  if (userDoc.city !== undefined) row.city = userDoc.city ? userDoc.city.toLowerCase().trim() : ''
  if (userDoc.state !== undefined) row.state = userDoc.state
  if (userDoc.address !== undefined) row.address = userDoc.address
  if (userDoc.gender !== undefined) row.gender = userDoc.gender
  if (userDoc.emergencyPhone !== undefined) row.emergency_phone = userDoc.emergencyPhone
  if (userDoc.profileCompleted !== undefined) row.profile_completed = userDoc.profileCompleted
  if (userDoc.alsoServesCities !== undefined) row.also_serves_cities = userDoc.alsoServesCities.map((c) => c.toLowerCase().trim())
  if (userDoc.currentCity !== undefined) row.current_city = userDoc.currentCity ? userDoc.currentCity.toLowerCase().trim() : null
  if (userDoc.currentCityUpdatedAt !== undefined) row.current_city_updated_at = userDoc.currentCityUpdatedAt
  if (userDoc.homeCityUpdatedAt !== undefined) row.home_city_updated_at = userDoc.homeCityUpdatedAt
  if (userDoc.whatsappOptIn !== undefined) row.whatsapp_opt_in = userDoc.whatsappOptIn
  if (userDoc.smsOptIn !== undefined) row.sms_opt_in = userDoc.smsOptIn
  if (userDoc.sandboxJoined !== undefined) row.sandbox_joined = userDoc.sandboxJoined
  if (userDoc.savedCars !== undefined) row.saved_cars = userDoc.savedCars
  if (userDoc.businessDetails !== undefined) row.business_details = userDoc.businessDetails
  if (userDoc.dpdpConsentGiven !== undefined) row.dpdp_consent_given = userDoc.dpdpConsentGiven
  if (userDoc.dpdpConsentTimestamp !== undefined) row.dpdp_consent_timestamp = userDoc.dpdpConsentTimestamp
  row.last_login_at = new Date().toISOString()

  const { error } = await supabase.from('users').upsert(row)
  if (error) {
    throw error
  }
}

export async function updateSupabaseUserProfile(uid: string, updates: Record<string, any>): Promise<void> {
  const row: Record<string, any> = {
    last_login_at: new Date().toISOString(),
  }

  if (updates.name !== undefined) row.name = updates.name
  if (updates.phone !== undefined) row.phone = updates.phone
  if (updates.email !== undefined) row.email = updates.email
  if (updates.avatarUrl !== undefined) row.avatar_url = updates.avatarUrl
  if (updates.role !== undefined) row.role = updates.role
  if (updates.roles !== undefined) row.roles = updates.roles
  if (updates.city !== undefined) row.city = updates.city
  if (updates.state !== undefined) row.state = updates.state
  if (updates.address !== undefined) row.address = updates.address
  if (updates.gender !== undefined) row.gender = updates.gender
  if (updates.emergencyPhone !== undefined) row.emergency_phone = updates.emergencyPhone
  if (updates.profileCompleted !== undefined) row.profile_completed = updates.profileCompleted
  if (updates.savedCars !== undefined) row.saved_cars = updates.savedCars
  if (updates.businessDetails !== undefined) row.business_details = updates.businessDetails

  const { error } = await supabase.from('users').update(row).eq('id', uid)
  if (error) {
    throw error
  }
}

export async function deleteSupabaseUser(uid: string): Promise<void> {
  await supabase.from('users').delete().eq('id', uid)
  await supabase.from('drivers').delete().eq('id', uid)
}

export function subscribeToSupabaseUser(uid: string, onChange: (user: UserDoc | null) => void) {
  const refresh = async () => {
    const u = await fetchSupabaseUser(uid)
    onChange(u)
  }
  return createResilientRealtimeSubscription({
    channelPrefix: `user-${uid}`,
    tables: [{ table: 'users', event: '*', filter: `id=eq.${uid}` }],
    onEvent: () => {
      void refresh()
    },
    onReconnect: () => {
      void refresh()
    },
  })
}

export async function saveSupabaseUserSettings(uid: string, settings: UserSettings): Promise<void> {
  await supabase
    .from('users')
    .update({ settings })
    .eq('id', uid)
}

export async function fetchSupabaseUserSettings(uid: string): Promise<UserSettings | null> {
  const { data } = await supabase
    .from('users')
    .select('settings')
    .eq('id', uid)
    .maybeSingle()

  return data?.settings || null
}

// ─── Supabase Drivers Service ────────────────────────────────────────────────

export function mapDbRowToDriver(data: any): DriverDoc {
  return {
    uid: data.id,
    status: data.status || 'draft',
    approved: Boolean(data.approved),
    online: Boolean(data.online),
    rating: Number(data.rating ?? 5.0),
    totalRides: Number(data.total_rides ?? 0),
    city: data.city || undefined,
    alsoServesCities: Array.isArray(data.also_serves_cities) ? data.also_serves_cities : [],
    currentCity: data.current_city || undefined,
    currentCityUpdatedAt: data.current_city_updated_at || undefined,
    homeCityUpdatedAt: data.home_city_updated_at || undefined,
    whatsappOptIn: data.whatsapp_opt_in !== undefined ? Boolean(data.whatsapp_opt_in) : true,
    smsOptIn: data.sms_opt_in !== undefined ? Boolean(data.sms_opt_in) : true,
    sandboxJoined: Boolean(data.sandbox_joined),
    licenceNumber: data.licence_number,
    licencePhotoUrl: data.licence_photo_url,
    idPhotoUrl: data.id_photo_url,
    personal: data.personal,
    identity: data.identity,
    licence: data.licence,
    hasVehicle: data.has_vehicle,
    vehicle: data.vehicle,
    payout: data.payout,
    dpdpConsentGiven: data.dpdp_consent_given,
    dpdpConsentTimestamp: data.dpdp_consent_timestamp,
    submittedAt: toTimestampLike(data.submitted_at),
    reviewedAt: toTimestampLike(data.reviewed_at),
    reviewedBy: data.reviewed_by,
    rejectionReason: data.rejection_reason,
    createdAt: toTimestampLike(data.created_at),
    updatedAt: toTimestampLike(data.updated_at),
  }
}

export async function fetchSupabaseDriver(uid: string): Promise<DriverDoc | null> {
  const { data, error } = await supabase
    .from('drivers')
    .select('*')
    .eq('id', uid)
    .maybeSingle()

  if (error || !data) return null
  return mapDbRowToDriver(data)
}

export function subscribeToSupabaseDriver(uid: string, onChange: () => void) {
  return createResilientRealtimeSubscription({
    channelPrefix: `driver-${uid}`,
    tables: [{ table: 'drivers', event: '*', filter: `id=eq.${uid}` }],
    onEvent: () => onChange(),
    onReconnect: () => onChange(),
  })
}

export function subscribeToAllSupabaseDrivers(onChange: () => void) {
  return createResilientRealtimeSubscription({
    channelPrefix: 'all-drivers-admin',
    tables: [
      { table: 'drivers', event: '*' },
      { table: 'users', event: '*' },
    ],
    onEvent: () => onChange(),
    onReconnect: () => onChange(),
  })
}

export async function saveSupabaseDriver(uid: string, data: Partial<DriverDoc>): Promise<void> {
  const row: Record<string, any> = {
    id: uid,
    updated_at: new Date().toISOString(),
  }

  if (data.status !== undefined) {
    row.status = data.status
    if (data.status === 'submitted') {
      row.submitted_at = new Date().toISOString()
    }
  }
  if (data.approved !== undefined) row.approved = data.approved
  if (data.online !== undefined) row.online = data.online
  if (data.rating !== undefined) row.rating = data.rating
  if (data.totalRides !== undefined) row.total_rides = data.totalRides
  if (data.city !== undefined) row.city = data.city ? data.city.toLowerCase().trim() : null
  if (data.alsoServesCities !== undefined) row.also_serves_cities = data.alsoServesCities.map((c) => c.toLowerCase().trim())
  if (data.currentCity !== undefined) row.current_city = data.currentCity ? data.currentCity.toLowerCase().trim() : null
  if (data.currentCityUpdatedAt !== undefined) row.current_city_updated_at = data.currentCityUpdatedAt
  if (data.homeCityUpdatedAt !== undefined) row.home_city_updated_at = data.homeCityUpdatedAt
  if (data.whatsappOptIn !== undefined) row.whatsapp_opt_in = data.whatsappOptIn
  if (data.smsOptIn !== undefined) row.sms_opt_in = data.smsOptIn
  if (data.sandboxJoined !== undefined) row.sandbox_joined = data.sandboxJoined
  if (data.licenceNumber !== undefined) row.licence_number = data.licenceNumber
  if (data.personal !== undefined) row.personal = data.personal
  if (data.identity !== undefined) row.identity = data.identity
  if (data.licence !== undefined) row.licence = data.licence
  if (data.hasVehicle !== undefined) row.has_vehicle = data.hasVehicle
  if (data.vehicle !== undefined) row.vehicle = data.vehicle
  if (data.payout !== undefined) row.payout = data.payout
  if (data.rejectionReason !== undefined) row.rejection_reason = data.rejectionReason

  const { error } = await supabase.from('drivers').upsert(row)
  if (error) {
    throw error
  }
}

export async function fetchAllSupabaseDrivers(
  statusFilter = 'all',
  searchTerm = ''
): Promise<(DriverDoc & { user?: UserDoc })[]> {
  let query = supabase.from('drivers').select('*')
  if (statusFilter !== 'all') {
    query = query.eq('status', statusFilter)
  }

  const { data: driversData, error } = await query
  if (error || !driversData) return []

  const uids = driversData.map((d) => d.id)
  let usersMap: Record<string, UserDoc> = {}
  if (uids.length > 0) {
    const { data: usersData } = await supabase.from('users').select('*').in('id', uids)
    if (usersData) {
      usersData.forEach((u) => {
        usersMap[u.id] = mapDbRowToUser(u)
      })
    }
  }

  let list = driversData.map((d) => ({
    ...mapDbRowToDriver(d),
    user: usersMap[d.id],
  }))

  if (searchTerm.trim()) {
    const term = searchTerm.toLowerCase()
    list = list.filter(
      (d) =>
        d.user?.name?.toLowerCase().includes(term) ||
        d.user?.phone?.includes(term) ||
        d.licenceNumber?.toLowerCase().includes(term) ||
        d.personal?.city?.toLowerCase().includes(term)
    )
  }

  return list
}

// ─── Driver Documents Sub-Service ────────────────────────────────────────────

export async function saveSupabaseDriverDocument(
  uid: string,
  item: DriverDocumentItem
): Promise<DriverDocumentItem> {
  const { data, error: fetchError } = await supabase
    .from('drivers')
    .select('id, status, approved, documents')
    .eq('id', uid)
    .maybeSingle()

  if (fetchError) {
    throw fetchError
  }

  const savedItem: DriverDocumentItem = {
    ...item,
    uploadedAt: item.uploadedAt || new Date().toISOString(),
  }

  const docs = { ...((data?.documents || {}) as Record<string, DriverDocumentItem>) }
  docs[item.docType] = savedItem

  const upsertPayload: Record<string, any> = {
    id: uid,
    documents: docs,
    updated_at: new Date().toISOString(),
  }

  // Never allow a new driver row created during document upload to inherit DB defaults
  if (!data) {
    upsertPayload.status = 'draft'
    upsertPayload.approved = false
    upsertPayload.online = false
  }

  const { error: upsertError } = await supabase
    .from('drivers')
    .upsert(upsertPayload)

  if (upsertError) {
    throw upsertError
  }

  return savedItem
}

export async function notifyAdminsOfDriverSubmission(
  driverUid: string,
  driverName: string
): Promise<void> {
  try {
    const { data: admins } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'admin')

    const adminIds = (admins || []).map((a: any) => a.id).filter(Boolean)
    if (adminIds.length === 0) return

    const now = new Date().toISOString()
    const rows = adminIds.map((adminId: string) => ({
      id: `notif-driver-${driverUid}-${adminId}-${Date.now()}`,
      user_id: adminId,
      title: 'New Driver Application Submitted',
      body: `${driverName || 'A driver'} submitted their documents and is awaiting admin verification.`,
      type: 'driver_submitted',
      read: false,
      created_at: now,
    }))

    await supabase.from('notifications').insert(rows)
  } catch (err) {
    console.warn('Could not notify admins of driver submission:', err)
  }
}

export async function fetchSupabaseDriverDocuments(
  uid: string
): Promise<Record<string, DriverDocumentItem>> {
  const { data } = await supabase
    .from('drivers')
    .select('documents')
    .eq('id', uid)
    .maybeSingle()

  return (data?.documents || {}) as Record<string, DriverDocumentItem>
}

export function subscribeToSupabaseDriverDocuments(
  uid: string,
  onChange: (docs: Record<string, DriverDocumentItem>) => void
) {
  const refresh = async () => {
    const docs = await fetchSupabaseDriverDocuments(uid)
    onChange(docs)
  }
  return createResilientRealtimeSubscription({
    channelPrefix: `driver-docs-${uid}`,
    tables: [{ table: 'drivers', event: '*', filter: `id=eq.${uid}` }],
    onEvent: () => {
      void refresh()
    },
    onReconnect: () => {
      void refresh()
    },
  })
}

// ─── Supabase Storage Service ────────────────────────────────────────────────

export async function uploadSupabaseStorageFile(
  path: string,
  file: File,
  bucket = 'documents'
): Promise<string> {
  const cleanPath = path.startsWith('/') ? path.slice(1) : path

  if (!isSupabaseConfigured) {
    return URL.createObjectURL(file)
  }

  const { error } = await supabase.storage.from(bucket).upload(cleanPath, file, {
    cacheControl: '3600',
    upsert: true,
  })

  if (error) {
    throw new Error(error.message || 'Failed to upload file to storage.')
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath)
  return data?.publicUrl || URL.createObjectURL(file)
}

export async function deleteSupabaseStorageFile(path: string, bucket = 'documents'): Promise<void> {
  if (!isSupabaseConfigured) return
  const cleanPath = path.startsWith('/') ? path.slice(1) : path
  await supabase.storage.from(bucket).remove([cleanPath])
}

// ─── Supabase Auth Helpers ───────────────────────────────────────────────────

export interface PhoneRegistrationCheck {
  exists: boolean
  role?: UserRole
  driverStatus?: string | null
  driverApproved?: boolean | null
}

/**
 * Checks whether a mobile number is already registered in public.users
 * (and returns role + driver approval status without exposing PII).
 */
export async function checkPhoneRegistration(phone: string): Promise<PhoneRegistrationCheck> {
  if (!isSupabaseConfigured) return { exists: false }

  const { data, error } = await supabase.rpc('check_phone_registration', {
    p_phone: phone,
  })

  if (!error && data && typeof data === 'object') {
    return {
      exists: Boolean(data.exists),
      role: data.role as UserRole | undefined,
      driverStatus: data.driverStatus ?? null,
      driverApproved: data.driverApproved ?? null,
    }
  }

  // Fallback query if RPC is not yet deployed in Supabase
  const digits = phone.replace(/\D/g, '').slice(-10)
  const { data: userRow } = await supabase
    .from('users')
    .select('id, role')
    .or(`phone.eq.${phone},phone.ilike.%${digits}`)
    .limit(1)
    .maybeSingle()

  if (!userRow) return { exists: false }

  if (userRow.role === 'driver') {
    const { data: driverRow } = await supabase
      .from('drivers')
      .select('status, approved')
      .eq('id', userRow.id)
      .maybeSingle()

    return {
      exists: true,
      role: 'driver',
      driverStatus: driverRow?.status ?? 'draft',
      driverApproved: Boolean(driverRow?.approved),
    }
  }

  return {
    exists: true,
    role: userRow.role as UserRole,
  }
}

export async function signInWithSupabasePhone(phone: string): Promise<{ error: any }> {
  if (!isSupabaseConfigured) return { error: null }
  return await supabase.auth.signInWithOtp({ phone })
}

export async function verifySupabasePhoneOtp(
  phone: string,
  token: string
): Promise<{ data: any; error: any }> {
  if (!isSupabaseConfigured) return { data: { user: { id: 'mock-user-id', phone } }, error: null }
  return await supabase.auth.verifyOtp({ phone, token, type: 'sms' })
}

export async function signOutSupabase(): Promise<void> {
  if (isSupabaseConfigured) {
    await supabase.auth.signOut()
  }
  localStorage.removeItem('actdrive_mock_session')
}

// ─── Supabase Audit Logs Service ─────────────────────────────────────────────

export async function logSupabaseAdminAction(
  adminUid: string,
  adminNameOrEmail: string,
  action: string,
  targetUid: string,
  details?: Record<string, any>
): Promise<void> {
  await supabase.from('audit_logs').insert({
    admin_uid: adminUid,
    admin_name_or_email: adminNameOrEmail || 'Admin',
    action,
    target_uid: targetUid,
    details: details || {},
    timestamp: new Date().toISOString(),
  })
}

export async function fetchSupabaseAuditLogs(max = 20): Promise<AdminAuditLog[]> {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('timestamp', { ascending: false })
    .limit(max)

  if (error || !data) return []

  return data.map((d) => ({
    id: d.id,
    adminUid: d.admin_uid,
    adminNameOrEmail: d.admin_name_or_email,
    action: d.action,
    targetUid: d.target_uid,
    details: d.details,
    timestamp: toTimestampLike(d.timestamp),
  }))
}

// ─── Expired Bookings & Owner Recovery Service ─────────────────────────────────

function notifyChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
}

export async function rescheduleBookingRpc(
  bookingId: string,
  newStartDatetime: string,
  newEndDatetime?: string,
  actorId?: string
): Promise<{ success: boolean; error?: string; data?: any }> {

  if (!isSupabaseConfigured) {
    const idx = mockBookings.findIndex((b) => b.id === bookingId)
    if (idx !== -1) {
      const d = new Date(newStartDatetime)
      const year = d.getFullYear()
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      const hours = String(d.getHours()).padStart(2, '0')
      const mins = String(d.getMinutes()).padStart(2, '0')
      mockBookings[idx] = {
        ...mockBookings[idx],
        startDatetime: newStartDatetime,
        endDatetime: newEndDatetime || newStartDatetime,
        date: `${year}-${month}-${day}`,
        time: `${hours}:${mins}`,
        status: 'open',
        priority: 'normal',
        isUrgent: false,
        reopenedAt: new Date().toISOString(),
        driverId: null,
        driverName: null,
        driverPhone: null,
      }
    }
    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'open' } }
  }

  // 1. Try atomic RPC first
  let rpcError: any = null
  try {
    let res = await supabase.rpc('reschedule_booking', {
      p_booking_id: bookingId,
      p_new_start_datetime: newStartDatetime,
      p_new_end_datetime: newEndDatetime || newStartDatetime,
      p_actor_id: actorId || null,
    })

    if (res.error && res.error.message.includes('schema cache')) {
      res = await supabase.rpc('reschedule_booking', {
        p_booking_id: bookingId,
        p_new_start_datetime: newStartDatetime,
        p_new_end_datetime: newEndDatetime || newStartDatetime,
      })
    }

    if (!res.error && res.data) {
      notifyChange()
      return { success: true, data: res.data }
    }
    rpcError = res.error
  } catch (err) {
    rpcError = err
  }

  // 2. Direct database update fallback
  try {
    const startDate = new Date(newStartDatetime)
    if (isNaN(startDate.getTime()) || startDate.getTime() <= Date.now()) {
      return { success: false, error: 'New pickup date and time must be in the future.' }
    }

    const year = startDate.getFullYear()
    const month = String(startDate.getMonth() + 1).padStart(2, '0')
    const day = String(startDate.getDate()).padStart(2, '0')
    const hours = String(startDate.getHours()).padStart(2, '0')
    const mins = String(startDate.getMinutes()).padStart(2, '0')
    const dateStr = `${year}-${month}-${day}`
    const timeStr = `${hours}:${mins}`

    const { data: oldRow } = await supabase
      .from('bookings')
      .select('*')
      .eq('id', bookingId)
      .maybeSingle()

    let calculatedEnd = newEndDatetime
    if (!calculatedEnd && oldRow) {
      const oldStart = parsePickupDateTime(oldRow.date, oldRow.time, oldRow.start_datetime)
      const oldEnd = oldRow.end_datetime ? new Date(oldRow.end_datetime) : null
      if (oldStart && oldEnd && oldEnd.getTime() > oldStart.getTime()) {
        const diffMs = oldEnd.getTime() - oldStart.getTime()
        calculatedEnd = new Date(startDate.getTime() + diffMs).toISOString()
      } else {
        const days = oldRow.duration_days || oldRow.days || 1
        calculatedEnd = new Date(startDate.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
      }
    }

    let recomputedFare = null
    if (oldRow) {
      recomputedFare = computeFare({
        tripType: oldRow.trip_type || 'local',
        boardType: oldRow.board_type || 'own',
        startDatetime: newStartDatetime,
        endDatetime: calculatedEnd,
        durationHours: oldRow.duration_hours || 1,
        durationDays: oldRow.duration_days || oldRow.days || 1,
      })
    }

    const nowIso = new Date().toISOString()
    const updatedFareSummary = {
      ...(recomputedFare ? recomputedFare.fareSummary : oldRow?.fare_summary || {}),
      cancellation: null,
    }

    const safePayload: Record<string, any> = {
      start_datetime: newStartDatetime,
      end_datetime: calculatedEnd || newStartDatetime,
      date: dateStr,
      time: timeStr,
      status: 'open',
      priority: 'normal',
      is_urgent: false,
      reopened_at: nowIso,
      driver_id: null,
      driver_name: null,
      driver_phone: null,
      updated_at: nowIso,
      fare_summary: updatedFareSummary,
      ...(recomputedFare
        ? {
          price: recomputedFare.price,
          driver_pay: recomputedFare.driverPay,
          total_pay: recomputedFare.driverPay,
        }
        : {}),
    }

    const fullPayload: Record<string, any> = {
      ...safePayload,
      escalation_level: 0,
      cancelled_by: null,
      cancel_reason: null,
      cancelled_at: null,
      cancelled_by_id: null,
    }

    let { error: updateErr } = await supabase
      .from('bookings')
      .update(fullPayload)
      .eq('id', bookingId)

    if (updateErr) {
      console.warn('Full reschedule update failed (likely missing columns), retrying safePayload:', updateErr.message)
      const retry = await supabase.from('bookings').update(safePayload).eq('id', bookingId)
      updateErr = retry.error
    }

    if (updateErr) {
      console.error('Direct fallback reschedule update error:', updateErr)
      return { success: false, error: updateErr.message || rpcError?.message }
    }

    notifyChange()

    // Insert broadcast notification for drivers in that city
    try {
      if (oldRow?.city) {
        const { data: cityDrivers } = await supabase
          .from('users')
          .select('id')
          .eq('role', 'driver')
          .ilike('city', oldRow.city)

        if (cityDrivers && cityDrivers.length > 0) {
          const notifications = cityDrivers.map((d: any) => ({
            id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            user_id: d.id,
            title: 'Rescheduled Ride Available!',
            message: `A booking in ${oldRow.pickup_area || oldRow.city} was rescheduled for ${dateStr} at ${timeStr}. Tap to accept!`,
            type: 'ride_reopened',
            booking_id: bookingId,
            read: false,
            created_at: nowIso,
          }))
          await supabase.from('notifications').insert(notifications)
        }
      }
    } catch (e) {
      console.warn('Driver broadcast notification warning:', e)
    }

    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'open' } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to reschedule booking' }
  }
}

export async function extendBookingWindowRpc(
  bookingId: string,
  extraHours: number,
  actorId?: string
): Promise<{ success: boolean; error?: string; data?: any }> {
  const notifyChange = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
  }

  if (!isSupabaseConfigured) {
    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'open' } }
  }

  // 1. Try RPC
  try {
    let res = await supabase.rpc('extend_booking_window', {
      p_booking_id: bookingId,
      p_extra_hours: extraHours,
      p_actor_id: actorId || null,
    })

    if (res.error && res.error.message.includes('schema cache')) {
      res = await supabase.rpc('extend_booking_window', {
        p_booking_id: bookingId,
        p_extra_hours: extraHours,
      })
    }

    if (!res.error && res.data) {
      notifyChange()
      return { success: true, data: res.data }
    }
  } catch { }

  // 2. Direct fallback
  try {
    const { data: oldRow } = await supabase
      .from('bookings')
      .select('*')
      .eq('id', bookingId)
      .maybeSingle()

    if (!oldRow) return { success: false, error: 'Booking not found' }

    const currentStart = parsePickupDateTime(oldRow.date, oldRow.time, oldRow.start_datetime)
    const currentStartMs = currentStart ? currentStart.getTime() : Date.now()
    const baseMs = Math.max(Date.now(), currentStartMs)
    const newStartMs = baseMs + extraHours * 60 * 60 * 1000
    const newStartDate = new Date(newStartMs)

    let newEndIso = oldRow.end_datetime
    if (oldRow.end_datetime && currentStart) {
      const durationMs = new Date(oldRow.end_datetime).getTime() - currentStart.getTime()
      if (durationMs > 0) {
        newEndIso = new Date(newStartMs + durationMs).toISOString()
      }
    }
    if (!newEndIso) {
      newEndIso = new Date(newStartMs + 4 * 60 * 60 * 1000).toISOString()
    }

    const year = newStartDate.getFullYear()
    const month = String(newStartDate.getMonth() + 1).padStart(2, '0')
    const day = String(newStartDate.getDate()).padStart(2, '0')
    const hours = String(newStartDate.getHours()).padStart(2, '0')
    const mins = String(newStartDate.getMinutes()).padStart(2, '0')
    const dateStr = `${year}-${month}-${day}`
    const timeStr = `${hours}:${mins}`

    const nowIso = new Date().toISOString()
    const recomputedFare = computeFare({
      tripType: oldRow.trip_type || 'local',
      boardType: oldRow.board_type || 'own',
      startDatetime: newStartDate.toISOString(),
      endDatetime: newEndIso,
      durationHours: oldRow.duration_hours || 1,
      durationDays: oldRow.duration_days || oldRow.days || 1,
    })

    const updatePayload: Record<string, any> = {
      start_datetime: newStartDate.toISOString(),
      end_datetime: newEndIso,
      date: dateStr,
      time: timeStr,
      status: 'open',
      priority: 'normal',
      is_urgent: false,
      escalation_level: 0,
      reopened_at: nowIso,
      driver_id: null,
      driver_name: null,
      driver_phone: null,
      price: recomputedFare.price,
      driver_pay: recomputedFare.driverPay,
      total_pay: recomputedFare.driverPay,
      fare_summary: recomputedFare.fareSummary,
      updated_at: nowIso,
    }

    let { error: updateErr } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', bookingId)

    if (updateErr && updateErr.message?.includes('escalation_level')) {
      delete updatePayload.escalation_level
      const retry = await supabase.from('bookings').update(updatePayload).eq('id', bookingId)
      updateErr = retry.error
    }

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'open' } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to extend window' }
  }
}

export async function boostBookingPriceRpc(
  bookingId: string,
  newDriverPay: number,
  actorId?: string
): Promise<{ success: boolean; error?: string; data?: any }> {
  const notifyChange = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
  }

  if (!isSupabaseConfigured) {
    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'open' } }
  }

  // 1. Try RPC
  try {
    let res = await supabase.rpc('boost_booking_price', {
      p_booking_id: bookingId,
      p_new_driver_pay: newDriverPay,
      p_actor_id: actorId || null,
    })

    if (res.error && res.error.message.includes('schema cache')) {
      res = await supabase.rpc('boost_booking_price', {
        p_booking_id: bookingId,
        p_new_driver_pay: newDriverPay,
      })
    }

    if (!res.error && res.data) {
      notifyChange()
      return { success: true, data: res.data }
    }
  } catch { }

  // 2. Direct fallback
  try {
    const { data: oldRow } = await supabase
      .from('bookings')
      .select('*')
      .eq('id', bookingId)
      .maybeSingle()

    if (!oldRow) return { success: false, error: 'Booking not found' }

    if (isRidePickupExpired(oldRow.date, oldRow.time, oldRow.start_datetime)) {
      return {
        success: false,
        error: 'Scheduled pickup time has already passed. Please reschedule to a future time first.',
      }
    }

    const { price: newPrice, fareSummary: newFareSummary } = recalculateBoostedBookingFare(
      newDriverPay,
      oldRow.fare_summary
    )

    const nowIso = new Date().toISOString()
    const updatePayload: Record<string, any> = {
      driver_pay: newDriverPay,
      price: newPrice,
      fare_summary: newFareSummary,
      status: 'open',
      priority: 'high',
      reopened_at: nowIso,
      updated_at: nowIso,
    }

    const { error: updateErr } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', bookingId)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'open' } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to boost price' }
  }
}

export async function cancelExpiredBookingRpc(
  bookingId: string,
  actorId?: string
): Promise<{ success: boolean; error?: string }> {
  const notifyChange = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
  }

  if (!isSupabaseConfigured) {
    const idx = mockBookings.findIndex((b) => b.id === bookingId)
    if (idx !== -1) {
      mockBookings[idx] = {
        ...mockBookings[idx],
        status: 'cancelled',
        cancelledBy: 'owner',
        cancelReason: 'No driver accepted (expired)',
        cancelledAt: new Date().toISOString(),
      }
    }
    notifyChange()
    return { success: true }
  }

  // 1. Try RPC first
  try {
    let res = await supabase.rpc('cancel_expired_booking', {
      p_booking_id: bookingId,
      p_actor_id: actorId || null,
    })

    if (res.error && res.error.message.includes('schema cache')) {
      res = await supabase.rpc('cancel_expired_booking', {
        p_booking_id: bookingId,
      })
    }

    if (!res.error) {
      notifyChange()
      return { success: true }
    }
  } catch { }

  // 2. Direct fallback update
  try {
    await updateSupabaseBookingStatus(bookingId, 'cancelled', {
      cancelledBy: 'owner',
      cancelledById: actorId,
      cancelReason: 'No driver accepted (expired)',
      cancelledAt: new Date().toISOString(),
    })
    notifyChange()
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to cancel expired booking' }
  }
}

export async function cancelBookingByOwnerRpc(
  bookingId: string,
  reason: string = 'Cancelled by owner',
  actorId?: string
): Promise<{ success: boolean; error?: string; data?: any }> {
  const notifyChange = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
  }

  if (!isSupabaseConfigured) {
    const idx = mockBookings.findIndex((b) => b.id === bookingId)
    if (idx !== -1) {
      mockBookings[idx] = {
        ...mockBookings[idx],
        status: 'cancelled',
        cancelledBy: 'owner',
        cancelledById: actorId,
        cancelReason: reason,
        cancelledAt: new Date().toISOString(),
      }
    }
    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'cancelled' } }
  }

  // 1. Try atomic SECURITY DEFINER RPC cancel_booking_by_owner
  try {
    let res = await supabase.rpc('cancel_booking_by_owner', {
      p_booking_id: bookingId,
      p_cancel_reason: reason,
      p_actor_id: actorId || null,
    })

    if (res.error && res.error.message.includes('schema cache')) {
      res = await supabase.rpc('cancel_booking_by_owner', {
        p_booking_id: bookingId,
        p_cancel_reason: reason,
      })
    }

    if (!res.error && res.data) {
      notifyChange()
      return { success: true, data: res.data }
    }

    if (res.error) {
      const isMissingRpc =
        res.error.message.includes('function') ||
        res.error.message.includes('not found') ||
        res.error.message.includes('schema cache') ||
        res.error.code === 'PGRST202'
      if (!isMissingRpc) {
        return { success: false, error: res.error.message }
      }
    }
  } catch (err: any) {
    const msg = err?.message || ''
    const isMissingRpc = msg.includes('function') || msg.includes('not found') || msg.includes('schema cache')
    if (!isMissingRpc) {
      return { success: false, error: msg }
    }
  }

  // 2. Direct fallback update
  try {
    await updateSupabaseBookingStatus(bookingId, 'cancelled', {
      cancelledBy: 'owner',
      cancelled_by: 'owner',
      cancelledById: actorId,
      cancelled_by_id: actorId,
      cancelReason: reason,
      cancel_reason: reason,
      cancelledAt: new Date().toISOString(),
      cancelled_at: new Date().toISOString(),
    })
    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'cancelled' } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to cancel booking' }
  }
}

export async function adminAssignDriverRpc(
  bookingId: string,
  driverId: string,
  actorId?: string
): Promise<{ success: boolean; error?: string; data?: any }> {
  const notifyChange = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
    }
  }

  if (!isSupabaseConfigured) {
    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'booked' } }
  }

  // 1. Try RPC
  try {
    let res = await supabase.rpc('admin_assign_driver', {
      p_booking_id: bookingId,
      p_driver_id: driverId,
      p_actor_id: actorId || null,
    })

    if (res.error && res.error.message.includes('schema cache')) {
      res = await supabase.rpc('admin_assign_driver', {
        p_booking_id: bookingId,
        p_driver_id: driverId,
      })
    }

    if (!res.error && res.data) {
      notifyChange()
      return { success: true, data: res.data }
    }
  } catch { }

  // 2. Direct fallback
  try {
    const { data: driverUser } = await supabase
      .from('users')
      .select('name, phone')
      .eq('id', driverId)
      .maybeSingle()

    const nowIso = new Date().toISOString()
    const updatePayload: Record<string, any> = {
      status: 'booked',
      driver_id: driverId,
      driver_name: driverUser?.name || 'Assigned Driver',
      driver_phone: driverUser?.phone || '',
      updated_at: nowIso,
    }

    const { error: updateErr } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', bookingId)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    try {
      await supabase.from('notifications').insert({
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        user_id: driverId,
        title: 'New Trip Assigned by Admin',
        message: `Admin has assigned you to booking #${bookingId}.`,
        type: 'ride_booked',
        booking_id: bookingId,
        read: false,
        created_at: nowIso,
      })
    } catch { }

    notifyChange()
    return { success: true, data: { booking_id: bookingId, status: 'booked' } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to assign driver' }
  }
}

export async function fetchBookingExpiryAnalytics(): Promise<any[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('vw_booking_expiry_analytics')
    .select('*')
  if (error) {
    console.warn('Could not fetch vw_booking_expiry_analytics:', error)
    return []
  }
  return data || []
}

// ─── City and Route Durations Service ────────────────────────────────────────

export async function fetchCities(): Promise<City[]> {
  if (!isSupabaseConfigured) return DEFAULT_CITIES
  try {
    const { data, error } = await supabase
      .from('cities')
      .select('*')
      .eq('active', true)
      .order('name', { ascending: true })

    if (error || !data || data.length === 0) {
      return DEFAULT_CITIES
    }

    return data.map((c: any) => ({
      id: c.id,
      name: c.name,
      state: c.state || 'Tamil Nadu',
      lat: Number(c.lat),
      lng: Number(c.lng),
      active: Boolean(c.active),
    }))
  } catch {
    return DEFAULT_CITIES
  }
}

export async function fetchCityPairDurations(): Promise<CityPairDuration[]> {
  if (!isSupabaseConfigured) return DEFAULT_CITY_PAIR_DURATIONS
  try {
    const { data, error } = await supabase
      .from('city_pair_durations')
      .select('*')

    if (error || !data || data.length === 0) {
      return DEFAULT_CITY_PAIR_DURATIONS
    }

    return data.map((d: any) => ({
      fromCity: d.from_city,
      toCity: d.to_city,
      minutes: Number(d.minutes),
      km: Number(d.km),
    }))
  } catch {
    return DEFAULT_CITY_PAIR_DURATIONS
  }
}

export async function changeDriverHomeCity(
  driverId: string,
  newCity: string,
  isAdmin: boolean = false
): Promise<{ success: boolean; message?: string }> {
  const cleanCity = newCity.toLowerCase().trim()
  try {
    const { data, error } = await supabase.rpc('change_driver_home_city', {
      p_driver_id: driverId,
      p_new_city: cleanCity,
      p_is_admin: isAdmin,
    })

    if (error) {
      throw new Error(error.message)
    }

    notifyChange()
    return { success: true, message: data?.message }
  } catch (err: any) {
    if (err.message?.includes('Home city can only be changed once every 30 days')) {
      throw err
    }
    // Direct table fallback
    const nowIso = new Date().toISOString()
    await supabase.from('users').update({ city: cleanCity, home_city_updated_at: nowIso }).eq('id', driverId)
    await supabase.from('drivers').update({ city: cleanCity, home_city_updated_at: nowIso }).eq('id', driverId)
    notifyChange()
    return { success: true }
  }
}

export async function setDriverCurrentCity(
  driverId: string,
  currentCity: string | null
): Promise<void> {
  const cleanCity = currentCity ? currentCity.toLowerCase().trim() : null
  const nowIso = new Date().toISOString()
  try {
    const { error } = await supabase.rpc('set_driver_current_city', {
      p_driver_id: driverId,
      p_current_city: cleanCity,
    })
    if (!error) {
      notifyChange()
      return
    }
  } catch {
    // Fallback to table update
  }

  await supabase
    .from('users')
    .update({
      current_city: cleanCity,
      current_city_updated_at: cleanCity ? nowIso : null,
    })
    .eq('id', driverId)

  await supabase
    .from('drivers')
    .update({
      current_city: cleanCity,
      current_city_updated_at: cleanCity ? nowIso : null,
    })
    .eq('id', driverId)

  notifyChange()
}

export async function checkDriverCanTake(
  driverId: string,
  bookingId: string
): Promise<{ ok: boolean; reason: string }> {
  try {
    const { data, error } = await supabase.rpc('driver_can_take', {
      p_driver_id: driverId,
      p_booking_id: bookingId,
    })

    if (!error && data && data.length > 0) {
      return { ok: Boolean(data[0].ok), reason: data[0].reason || '' }
    }
  } catch {
    // Fallback
  }

  const { data: targetRow } = await supabase.from('bookings').select('*').eq('id', bookingId).maybeSingle()
  if (!targetRow) return { ok: false, reason: 'Booking not found' }
  const target = mapDbRowToBooking(targetRow)

  const { data: driverRows } = await supabase
    .from('bookings')
    .select('*')
    .eq('driver_id', driverId)
    .in('status', ['booked', 'started'])
    .neq('id', bookingId)

  const driverRides = (driverRows || []).map(mapDbRowToBooking)
  return driverCanTakeTrip(target, driverRides)
}



// ─── OTP & GPS-Verified Ride Lifecycle RPC Methods ───────────────────────────

export async function requestSupabaseStartRideOtp(bookingId: string): Promise<boolean> {
  const { data: bData, error: fetchErr } = await supabase
    .from('bookings')
    .select('id, fare_summary')
    .eq('id', bookingId)
    .maybeSingle()

  if (fetchErr || !bData) return false

  const currentSummary = bData.fare_summary || {}
  const currentOtp = currentSummary.otp || {}
  const fallbackStartOtp = getFallbackOtp(bookingId, 'start')
  const fallbackEndOtp = getFallbackOtp(bookingId, 'end')

  const updatedOtp = {
    ...currentOtp,
    startOtp: currentOtp.startOtp || fallbackStartOtp,
    endOtp: currentOtp.endOtp || fallbackEndOtp,
    startOtpRequested: true,
    startOtpRequestedAt: new Date().toISOString(),
  }

  const { error } = await supabase
    .from('bookings')
    .update({
      fare_summary: {
        ...currentSummary,
        otp: updatedOtp,
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)

  if (error) {
    console.error('requestSupabaseStartRideOtp error:', error)
    return false
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return true
}

export async function verifySupabaseStartRideOtp(
  bookingId: string,
  enteredOtp: string
): Promise<{ success: boolean; message?: string }> {
  const { data: bData, error: fetchErr } = await supabase
    .from('bookings')
    .select('id, fare_summary, status')
    .eq('id', bookingId)
    .maybeSingle()

  if (fetchErr || !bData) return { success: false, message: 'Booking not found.' }

  const currentSummary = bData.fare_summary || {}
  const currentOtp = currentSummary.otp || {}
  const expectedOtp = currentOtp.startOtp || getFallbackOtp(bookingId, 'start')

  if (!verifyOtpMatch(expectedOtp, enteredOtp)) {
    return { success: false, message: 'Invalid Start OTP. Please ask the car owner.' }
  }

  const nowIso = new Date().toISOString()
  const updatedOtp = {
    ...currentOtp,
    startOtpVerified: true,
    startOtpVerifiedAt: nowIso,
  }

  const { error } = await supabase
    .from('bookings')
    .update({
      status: 'started',
      fare_summary: {
        ...currentSummary,
        otp: updatedOtp,
      },
      updated_at: nowIso,
    })
    .eq('id', bookingId)

  if (error) {
    console.error('verifySupabaseStartRideOtp error:', error)
    return { success: false, message: error.message }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

export async function requestSupabaseCompleteRideOtp(bookingId: string): Promise<boolean> {
  const { data: bData, error: fetchErr } = await supabase
    .from('bookings')
    .select('id, fare_summary')
    .eq('id', bookingId)
    .maybeSingle()

  if (fetchErr || !bData) return false

  const currentSummary = bData.fare_summary || {}
  const currentOtp = currentSummary.otp || {}
  const fallbackEndOtp = getFallbackOtp(bookingId, 'end')

  const updatedOtp = {
    ...currentOtp,
    endOtp: currentOtp.endOtp || fallbackEndOtp,
    completeOtpRequested: true,
    completeOtpRequestedAt: new Date().toISOString(),
  }

  const { error } = await supabase
    .from('bookings')
    .update({
      fare_summary: {
        ...currentSummary,
        otp: updatedOtp,
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)

  if (error) {
    console.error('requestSupabaseCompleteRideOtp error:', error)
    return false
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return true
}

export async function verifySupabaseCompleteRideOtp(
  bookingId: string,
  enteredOtp: string,
  settlement: {
    method: 'cash' | 'upi'
    amount: number
    notes?: string
    driverUpiId?: string
  }
): Promise<{ success: boolean; message?: string }> {
  const { data: bData, error: fetchErr } = await supabase
    .from('bookings')
    .select('id, fare_summary')
    .eq('id', bookingId)
    .maybeSingle()

  if (fetchErr || !bData) return { success: false, message: 'Booking not found.' }

  const currentSummary = bData.fare_summary || {}
  const currentOtp = currentSummary.otp || {}
  const expectedOtp = currentOtp.endOtp || getFallbackOtp(bookingId, 'end')

  if (!verifyOtpMatch(expectedOtp, enteredOtp)) {
    return { success: false, message: 'Invalid End OTP. Please check with the car owner after vehicle handover.' }
  }

  const nowIso = new Date().toISOString()
  const updatedOtp = {
    ...currentOtp,
    completeOtpVerified: true,
    completeOtpVerifiedAt: nowIso,
  }

  const updatedPayment = {
    ...settlement,
    collectedAt: nowIso,
  }

  const { error } = await supabase
    .from('bookings')
    .update({
      status: 'completed',
      fare_summary: {
        ...currentSummary,
        otp: updatedOtp,
        paymentSettlement: updatedPayment,
      },
      updated_at: nowIso,
    })
    .eq('id', bookingId)

  if (error) {
    console.error('verifySupabaseCompleteRideOtp error:', error)
    return { success: false, message: error.message }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

/**
 * Driver confirms arrival at pickup location with GPS validation (within 150m).
 */
export async function confirmDriverArrival(
  bookingId: string,
  lat: number,
  lng: number,
  accuracy?: number | null
): Promise<{ success: boolean; message?: string; distanceM?: number }> {
  try {
    const { data, error } = await supabase.rpc('confirm_driver_arrival', {
      p_booking_id: bookingId,
      p_lat: lat,
      p_lng: lng,
      p_accuracy: accuracy || null,
    })

    if (!error && data) {
      if (!data.success) {
        return { success: false, message: data.error || 'Failed to confirm arrival', distanceM: data.distanceM }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
      return { success: true, distanceM: data.distanceM }
    }
  } catch {
    // Fallback to direct update if RPC is unavailable
  }

  const { data: bData, error: bErr } = await supabase
    .from('bookings')
    .select('id, pickup, status')
    .eq('id', bookingId)
    .maybeSingle()

  if (bErr || !bData) return { success: false, message: 'Booking not found' }

  const nowIso = new Date().toISOString()
  const { error: updErr } = await supabase
    .from('bookings')
    .update({
      status: 'driver_arrived',
      driver_arrived_at: nowIso,
      driver_arrived_lat: lat,
      driver_arrived_lng: lng,
      updated_at: nowIso,
    })
    .eq('id', bookingId)

  if (updErr) {
    return { success: false, message: updErr.message }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

/**
 * Driver requests start OTP after arrival is confirmed (GPS re-verified within 150m).
 */
export async function requestStartOtpGps(
  bookingId: string,
  lat: number,
  lng: number,
  accuracy?: number | null
): Promise<{ success: boolean; message?: string }> {
  try {
    const { data, error } = await supabase.rpc('request_start_otp', {
      p_booking_id: bookingId,
      p_lat: lat,
      p_lng: lng,
      p_accuracy: accuracy || null,
    })

    if (!error && data) {
      if (!data.success) {
        return { success: false, message: data.error || 'Failed to request start OTP' }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
      return { success: true }
    }
  } catch {
    // Fallback
  }

  const ok = await requestSupabaseStartRideOtp(bookingId)
  if (!ok) return { success: false, message: 'Could not generate start OTP' }

  await supabase
    .from('bookings')
    .update({
      status: 'start_pending',
      start_otp_expires_at: new Date(Date.now() + 10 * 60000).toISOString(),
      start_otp_attempts: 0,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

/**
 * Driver verifies start OTP with GPS validation.
 */
export async function verifyStartOtpGps(
  bookingId: string,
  enteredOtp: string,
  lat: number,
  lng: number
): Promise<{ success: boolean; message?: string }> {
  try {
    const { data, error } = await supabase.rpc('verify_start_otp', {
      p_booking_id: bookingId,
      p_entered_otp: enteredOtp,
      p_lat: lat,
      p_lng: lng,
    })

    if (!error && data) {
      if (!data.success) {
        return { success: false, message: data.error || 'Invalid OTP' }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
      return { success: true }
    }
  } catch {
    // Fallback
  }

  const result = await verifySupabaseStartRideOtp(bookingId, enteredOtp)
  if (result.success) {
    await supabase
      .from('bookings')
      .update({
        trip_started_at: new Date().toISOString(),
        trip_started_lat: lat,
        trip_started_lng: lng,
      })
      .eq('id', bookingId)
  }
  return result
}

/**
 * Driver requests completion OTP near destination.
 */
export async function requestCompleteOtpGps(
  bookingId: string,
  lat: number,
  lng: number,
  accuracy?: number | null
): Promise<{ success: boolean; message?: string }> {
  try {
    const { data, error } = await supabase.rpc('request_complete_otp', {
      p_booking_id: bookingId,
      p_lat: lat,
      p_lng: lng,
      p_accuracy: accuracy || null,
    })

    if (!error && data) {
      if (!data.success) {
        return { success: false, message: data.error || 'Failed to request completion OTP' }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
      return { success: true }
    }
  } catch {
    // Fallback
  }

  const ok = await requestSupabaseCompleteRideOtp(bookingId)
  if (!ok) return { success: false, message: 'Could not generate completion OTP' }

  await supabase
    .from('bookings')
    .update({
      status: 'complete_pending',
      end_otp_expires_at: new Date(Date.now() + 10 * 60000).toISOString(),
      end_otp_attempts: 0,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

/**
 * Driver verifies completion OTP.
 */
export async function verifyCompleteOtpGps(
  bookingId: string,
  enteredOtp: string,
  lat: number,
  lng: number,
  settlement?: {
    method: 'cash' | 'upi'
    amount: number
    notes?: string
    driverUpiId?: string
  }
): Promise<{ success: boolean; message?: string }> {
  try {
    const { data, error } = await supabase.rpc('verify_complete_otp', {
      p_booking_id: bookingId,
      p_entered_otp: enteredOtp,
      p_lat: lat,
      p_lng: lng,
      p_settlement: settlement || null,
    })

    if (!error && data) {
      if (!data.success) {
        return { success: false, message: data.error || 'Invalid OTP' }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
      }
      return { success: true }
    }
  } catch {
    // Fallback
  }

  const result = await verifySupabaseCompleteRideOtp(
    bookingId,
    enteredOtp,
    settlement || { method: 'cash', amount: 0 }
  )
  if (result.success) {
    await supabase
      .from('bookings')
      .update({
        trip_completed_at: new Date().toISOString(),
        trip_completed_lat: lat,
        trip_completed_lng: lng,
      })
      .eq('id', bookingId)
  }
  return result
}

// ─── Launch Admin Controls: Owners, Suspension, Force-Cancel, Wallet Adjust, Broadcast, Support ───

export async function fetchAllSupabaseOwners(searchTerm = ''): Promise<UserDoc[]> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('role', 'owner')
    .order('created_at', { ascending: false })

  if (error || !data) return []
  let owners = data.map(mapDbRowToUser)
  if (searchTerm.trim()) {
    const term = searchTerm.toLowerCase()
    owners = owners.filter(
      (o) =>
        o.name.toLowerCase().includes(term) ||
        o.phone.includes(term) ||
        (o.city || '').toLowerCase().includes(term)
    )
  }
  return owners
}

export function subscribeToAllSupabaseOwners(onChange: () => void) {
  return createResilientRealtimeSubscription({
    channelPrefix: 'all-owners-admin',
    tables: [{ table: 'users', event: '*' }],
    onEvent: () => onChange(),
    onReconnect: () => onChange(),
  })
}

export async function adminSetUserSuspension(params: {
  targetUid: string
  suspended: boolean
  reason: string
  adminUid?: string
  adminName?: string
}): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('admin_set_user_suspension', {
    p_target_uid: params.targetUid,
    p_suspended: params.suspended,
    p_reason: params.reason || '',
    p_admin_uid: params.adminUid || 'admin',
    p_admin_name: params.adminName || 'Admin',
  })

  if (error) return { success: false, error: error.message }
  if (data && data.success === false) {
    return { success: false, error: data.error || 'Failed to update account status.' }
  }
  return { success: true }
}

export async function adminForceCancelBooking(params: {
  bookingId: string
  reason: string
  refundAmount?: number
  adminUid?: string
  adminName?: string
}): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('admin_force_cancel_booking', {
    p_booking_id: params.bookingId,
    p_reason: params.reason || 'Cancelled by Admin',
    p_refund_amount: params.refundAmount ?? 0,
    p_admin_uid: params.adminUid || 'admin',
    p_admin_name: params.adminName || 'Admin',
  })

  if (error) return { success: false, error: error.message }
  if (data && data.success === false) {
    return { success: false, error: data.error || 'Failed to force cancel booking.' }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive:bookings-changed'))
  }
  return { success: true }
}

export async function adminAdjustDriverWallet(params: {
  driverId: string
  amount: number
  action: 'credit' | 'debit' | 'waive_fees'
  reason: string
  adminUid?: string
  adminName?: string
}): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('admin_adjust_driver_wallet', {
    p_driver_id: params.driverId,
    p_amount: params.amount,
    p_action: params.action,
    p_reason: params.reason,
    p_admin_uid: params.adminUid || 'admin',
    p_admin_name: params.adminName || 'Admin',
  })

  if (error) return { success: false, error: error.message }
  if (data && data.success === false) {
    return { success: false, error: data.error || 'Failed to adjust wallet.' }
  }
  return { success: true }
}

export async function adminBroadcastNotification(params: {
  audience: 'all_drivers' | 'all_owners' | 'all_users' | 'city_drivers'
  city?: string
  title: string
  body: string
  adminUid?: string
  adminName?: string
}): Promise<{ success: boolean; recipients?: number; error?: string }> {
  const { data, error } = await supabase.rpc('admin_broadcast_notification', {
    p_audience: params.audience,
    p_city: params.city || '',
    p_title: params.title,
    p_body: params.body,
    p_admin_uid: params.adminUid || 'admin',
    p_admin_name: params.adminName || 'Admin',
  })

  if (error) return { success: false, error: error.message }
  return { success: true, recipients: Number(data?.recipients ?? 0) }
}

function mapDbRowToSupportTicket(row: any): import('@/types').SupportTicket {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    userRole: row.user_role || 'owner',
    userName: row.user_name || '',
    userPhone: row.user_phone || '',
    bookingId: row.booking_id || undefined,
    subject: row.subject || '',
    message: row.message || '',
    status: row.status || 'open',
    adminResponse: row.admin_response || undefined,
    resolvedBy: row.resolved_by || undefined,
    resolvedAt: row.resolved_at || undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || undefined,
  }
}

export async function submitSupportTicket(ticket: {
  userId: string
  userRole: UserRole
  userName: string
  userPhone: string
  bookingId?: string
  subject: string
  message: string
}): Promise<void> {
  const id = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const { error } = await supabase.from('support_tickets').insert({
    id,
    user_id: ticket.userId,
    user_role: ticket.userRole,
    user_name: ticket.userName,
    user_phone: ticket.userPhone,
    booking_id: ticket.bookingId || null,
    subject: ticket.subject,
    message: ticket.message,
    status: 'open',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function fetchSupportTickets(userId?: string): Promise<import('@/types').SupportTicket[]> {
  let query = supabase
    .from('support_tickets')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)

  if (userId) {
    query = query.eq('user_id', userId)
  }

  const { data, error } = await query
  if (error || !data) return []
  return data.map(mapDbRowToSupportTicket)
}

export async function resolveSupportTicket(params: {
  ticketId: string
  status: 'in_progress' | 'resolved'
  adminResponse: string
  adminUid?: string
  adminName?: string
}): Promise<void> {
  const { error } = await supabase
    .from('support_tickets')
    .update({
      status: params.status,
      admin_response: params.adminResponse,
      resolved_by: params.adminName || 'Admin',
      resolved_at: params.status === 'resolved' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.ticketId)

  if (error) throw error

  await logSupabaseAdminAction(
    params.adminUid || 'admin',
    params.adminName || 'Admin',
    `SUPPORT_TICKET_${params.status.toUpperCase()}`,
    params.ticketId,
    { adminResponse: params.adminResponse }
  )
}

export function subscribeToSupportTickets(onChange: () => void, userId?: string) {
  return createResilientRealtimeSubscription({
    channelPrefix: userId ? `support-tickets-${userId}` : 'support-tickets-admin',
    tables: [
      {
        table: 'support_tickets',
        event: '*',
        ...(userId ? { filter: `user_id=eq.${userId}` } : {}),
      },
    ],
    onEvent: () => onChange(),
    onReconnect: () => onChange(),
  })
}
