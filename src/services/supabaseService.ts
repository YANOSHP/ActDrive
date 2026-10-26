import { supabase, isSupabaseConfigured } from '@/config/supabase'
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
  DriverDocumentItem,
  UserSettings,
} from '@/types'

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

    extensions: Array.isArray(row.extensions) ? row.extensions : [],
    isExtended: Boolean(row.is_extended),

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
  if (data.city !== undefined) row.city = data.city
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
  if (data.fareSummary !== undefined) row.fare_summary = data.fareSummary

  if (data.mealsAcknowledged !== undefined) row.meals_acknowledged = data.mealsAcknowledged
  if (data.returnTransportAcknowledged !== undefined) {
    row.return_transport_acknowledged = data.returnTransportAcknowledged
  }
  if (data.shelterNoteShown !== undefined) row.shelter_note_shown = data.shelterNoteShown
  if (data.overtimeRuleApplied !== undefined) row.overtime_rule_applied = data.overtimeRuleApplied

  if (data.notes !== undefined) row.notes = data.notes
  if (data.status !== undefined) row.status = data.status

  if (data.extensions !== undefined) row.extensions = data.extensions
  if (data.isExtended !== undefined) row.is_extended = data.isExtended
  if (data.rating !== undefined) row.rating = data.rating

  return row
}

// ─── Supabase Bookings Service ───────────────────────────────────────────────

export async function fetchSupabaseOpenBookings(city?: string): Promise<Booking[]> {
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

  return (data || [])
    .map(mapDbRowToBooking)
    .filter((b) => Boolean(b && b.pickupArea && b.date))
}

export function subscribeToSupabaseBookings(
  onChange: () => void,
  filter?: { key: string; value: string }
) {
  const channelName = `bookings-channel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const channel = supabase.channel(channelName)

  const config: Record<string, any> = {
    event: '*',
    schema: 'public',
    table: 'bookings',
  }

  if (filter) {
    config.filter = `${filter.key}=eq.${filter.value}`
  }

  channel
    .on('postgres_changes' as any, config, () => {
      onChange()
    })
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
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
    .eq('driver_id', driverId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('Supabase fetch driver bookings error:', error)
    return []
  }

  return (data || []).map(mapDbRowToBooking)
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

export async function createSupabaseBooking(
  bookingId: string | null | undefined,
  data: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>,
  privateDetails: BookingPrivate
): Promise<string> {
  const resolvedId = bookingId || (await fetchNextSupabaseBookingId())
  const row = {
    id: resolvedId,
    ...mapBookingToDbRow(data),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }

  const { error: insertError } = await supabase.from('bookings').insert(row)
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
    .select('id')

  if (error || !data || data.length === 0) {
    return false
  }

  return true
}

export async function updateSupabaseBookingStatus(
  bookingId: string,
  status: 'open' | 'booked' | 'started' | 'completed' | 'cancelled',
  extraFields?: Record<string, any>
): Promise<void> {
  const mappedExtras = extraFields ? mapBookingToDbRow(extraFields) : {}
  await supabase
    .from('bookings')
    .update({
      status,
      updated_at: new Date().toISOString(),
      ...mappedExtras,
    })
    .eq('id', bookingId)
}

export async function driverCancelSupabaseBooking(bookingId: string): Promise<void> {
  await supabase
    .from('bookings')
    .update({
      status: 'open',
      driver_id: null,
      driver_name: null,
      driver_phone: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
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

  return { success: true }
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
  const channel = supabase
    .channel(`config-${key}-${Date.now()}`)
    .on(
      'postgres_changes' as any,
      {
        event: '*',
        schema: 'public',
        table: 'config',
        filter: `key=eq.${key}`,
      },
      () => {
        onChange()
      }
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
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
    savedCars: Array.isArray(data.saved_cars) ? data.saved_cars : [],
    businessDetails: data.business_details || undefined,
    createdAt: toTimestampLike(data.created_at) || { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
    lastLoginAt: toTimestampLike(data.last_login_at),
    dpdpConsentGiven: data.dpdp_consent_given,
    dpdpConsentTimestamp: data.dpdp_consent_timestamp,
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
    updated_at: new Date().toISOString(),
  }

  if (userDoc.name !== undefined) row.name = userDoc.name
  if (userDoc.phone !== undefined) row.phone = userDoc.phone
  if (userDoc.email !== undefined) row.email = userDoc.email
  if (userDoc.avatarUrl !== undefined) row.avatar_url = userDoc.avatarUrl
  if (userDoc.role !== undefined) row.role = userDoc.role
  if (userDoc.roles !== undefined) row.roles = userDoc.roles
  if (userDoc.city !== undefined) row.city = userDoc.city
  if (userDoc.state !== undefined) row.state = userDoc.state
  if (userDoc.savedCars !== undefined) row.saved_cars = userDoc.savedCars
  if (userDoc.businessDetails !== undefined) row.business_details = userDoc.businessDetails
  if (userDoc.dpdpConsentGiven !== undefined) row.dpdp_consent_given = userDoc.dpdpConsentGiven
  if (userDoc.dpdpConsentTimestamp !== undefined) row.dpdp_consent_timestamp = userDoc.dpdpConsentTimestamp
  row.last_login_at = new Date().toISOString()

  await supabase.from('users').upsert(row)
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
  if (updates.savedCars !== undefined) row.saved_cars = updates.savedCars
  if (updates.businessDetails !== undefined) row.business_details = updates.businessDetails

  await supabase.from('users').update(row).eq('id', uid)
}

export async function deleteSupabaseUser(uid: string): Promise<void> {
  await supabase.from('users').delete().eq('id', uid)
  await supabase.from('drivers').delete().eq('id', uid)
}

export function subscribeToSupabaseUser(uid: string, onChange: (user: UserDoc | null) => void) {
  const channel = supabase
    .channel(`user-${uid}-${Date.now()}`)
    .on(
      'postgres_changes' as any,
      {
        event: '*',
        schema: 'public',
        table: 'users',
        filter: `id=eq.${uid}`,
      },
      async () => {
        const u = await fetchSupabaseUser(uid)
        onChange(u)
      }
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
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
  const channel = supabase
    .channel(`driver-${uid}-${Date.now()}`)
    .on(
      'postgres_changes' as any,
      {
        event: '*',
        schema: 'public',
        table: 'drivers',
        filter: `id=eq.${uid}`,
      },
      () => {
        onChange()
      }
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}

export async function saveSupabaseDriver(uid: string, data: Partial<DriverDoc>): Promise<void> {
  const row: Record<string, any> = {
    id: uid,
    updated_at: new Date().toISOString(),
  }

  if (data.status !== undefined) row.status = data.status
  if (data.approved !== undefined) row.approved = data.approved
  if (data.online !== undefined) row.online = data.online
  if (data.rating !== undefined) row.rating = data.rating
  if (data.totalRides !== undefined) row.total_rides = data.totalRides
  if (data.licenceNumber !== undefined) row.licence_number = data.licenceNumber
  if (data.personal !== undefined) row.personal = data.personal
  if (data.identity !== undefined) row.identity = data.identity
  if (data.licence !== undefined) row.licence = data.licence
  if (data.hasVehicle !== undefined) row.has_vehicle = data.hasVehicle
  if (data.vehicle !== undefined) row.vehicle = data.vehicle
  if (data.payout !== undefined) row.payout = data.payout
  if (data.rejectionReason !== undefined) row.rejection_reason = data.rejectionReason

  await supabase.from('drivers').upsert(row)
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
): Promise<void> {
  const { data } = await supabase
    .from('drivers')
    .select('documents')
    .eq('id', uid)
    .maybeSingle()

  const docs = (data?.documents || {}) as Record<string, DriverDocumentItem>
  docs[item.docType] = {
    ...item,
    uploadedAt: new Date().toISOString(),
  }

  await supabase
    .from('drivers')
    .update({ documents: docs, updated_at: new Date().toISOString() })
    .eq('id', uid)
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
  const channel = supabase
    .channel(`driver-docs-${uid}-${Date.now()}`)
    .on(
      'postgres_changes' as any,
      {
        event: '*',
        schema: 'public',
        table: 'drivers',
        filter: `id=eq.${uid}`,
      },
      async () => {
        const docs = await fetchSupabaseDriverDocuments(uid)
        onChange(docs)
      }
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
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
    console.warn('Supabase storage upload error, falling back to local object URL:', error)
    return URL.createObjectURL(file)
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
  localStorage.removeItem('drivergo_mock_session')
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
