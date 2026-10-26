import { useEffect, useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  fetchSupabaseOpenBookings,
  fetchSupabaseOwnerBookings,
  fetchSupabaseDriverBookings,
  fetchSupabaseBookingById,
  fetchSupabaseAllBookings,
  subscribeToSupabaseBookings,
  createSupabaseBooking,
  fetchNextSupabaseBookingId,
  acceptSupabaseBooking,
  updateSupabaseBookingStatus,
  driverCancelSupabaseBooking,
  rateSupabaseDriver,
  getSupabaseBookingPrivate,
  extendSupabaseBooking,
  shortenSupabaseBooking,
  acknowledgeSupabaseExtension,
  saveSupabaseUserCar,
  checkSupabaseDriverAvailability,
} from '@/services/supabaseService'
import { Booking, BookingPrivate, SavedCar } from '@/types'
import toast from 'react-hot-toast'
import { T } from '@/constants/text'

// In-memory demo bookings store when Supabase is not configured yet
let mockBookings: Booking[] = []
let mockPrivate: Record<string, BookingPrivate> = {}

// ─── Owner hooks ────────────────────────────────────────────────────────────

export function useOwnerBookings(ownerId: string | undefined) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!ownerId) {
      setBookings([])
      setLoading(false)
      return
    }

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseOwnerBookings(ownerId)
          .then((res) => {
            if (active) {
              setBookings(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useOwnerBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load, { key: 'owner_id', value: ownerId })
      return () => {
        active = false
        unsub()
      }
    }

    // Mock fallback
    const list = mockBookings.filter((b) => b.ownerId === ownerId)
    setBookings(list)
    setLoading(false)
  }, [ownerId])

  return { bookings, loading }
}

// ─── Driver hooks ────────────────────────────────────────────────────────────

export function useOpenBookings(city?: string | undefined) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseOpenBookings(city)
          .then((res) => {
            if (active) {
              setBookings(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useOpenBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load)
      return () => {
        active = false
        unsub()
      }
    }

    // Mock fallback
    let list = mockBookings.filter((b) => b.status === 'open')
    if (city && city !== 'all' && city.trim()) {
      const target = city.toLowerCase().trim()
      list = list.filter((b) => (b.city || '').toLowerCase().trim() === target)
    }
    setBookings(list)
    setLoading(false)
  }, [city])

  return { bookings, loading }
}

export function useDriverBookings(driverId: string | undefined) {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!driverId) {
      setBookings([])
      setLoading(false)
      return
    }

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseDriverBookings(driverId)
          .then((res) => {
            if (active) {
              setBookings(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useDriverBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load, { key: 'driver_id', value: driverId })
      return () => {
        active = false
        unsub()
      }
    }

    // Mock fallback
    const list = mockBookings.filter((b) => b.driverId === driverId)
    setBookings(list)
    setLoading(false)
  }, [driverId])

  return { bookings, loading }
}

// ─── Single booking ───────────────────────────────────────────────────────────

export function useBooking(bookingId: string | undefined) {
  const [booking, setBooking] = useState<Booking | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!bookingId) {
      setBooking(null)
      setLoading(false)
      return
    }

    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseBookingById(bookingId)
          .then((res) => {
            if (active) {
              setBooking(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useBooking error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load, { key: 'id', value: bookingId })
      return () => {
        active = false
        unsub()
      }
    }

    const found = mockBookings.find((b) => b.id === bookingId) || null
    setBooking(found)
    setLoading(false)
  }, [bookingId])

  return { booking, loading }
}

// ─── Actions ─────────────────────────────────────────────────────────────────

export async function acceptBooking(
  bookingId: string,
  driver: { uid: string; name: string; phone: string }
): Promise<boolean> {
  if (isSupabaseConfigured) {
    const ok = await acceptSupabaseBooking(bookingId, driver)
    if (!ok) {
      toast.error(T.rideTaken)
      return false
    }
    return true
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b || b.status !== 'open') {
    toast.error(T.rideTaken)
    return false
  }
  b.status = 'booked'
  b.driverId = driver.uid
  b.driverName = driver.name
  b.driverPhone = driver.phone
  return true
}

export async function updateBookingStatus(
  bookingId: string,
  status: 'open' | 'booked' | 'started' | 'completed' | 'cancelled',
  extraFields?: Record<string, unknown>
) {
  if (isSupabaseConfigured) {
    await updateSupabaseBookingStatus(bookingId, status, extraFields)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.status = status
    Object.assign(b, extraFields || {})
  }
}

export async function driverCancelBooking(bookingId: string) {
  if (isSupabaseConfigured) {
    await driverCancelSupabaseBooking(bookingId)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.status = 'open'
    b.driverId = null
    b.driverName = null
    b.driverPhone = null
  }
}

export async function rateDriver(bookingId: string, driverId: string, rating: number) {
  if (isSupabaseConfigured) {
    await rateSupabaseDriver(bookingId, driverId, rating)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b) {
    b.rating = rating
  }
}

// ─── Private details ─────────────────────────────────────────────────────────

export async function saveBookingPrivate(bookingId: string, details: BookingPrivate) {
  mockPrivate[bookingId] = details
}

export async function getBookingPrivate(bookingId: string): Promise<BookingPrivate | null> {
  if (isSupabaseConfigured) {
    const data = await getSupabaseBookingPrivate(bookingId)
    if (data) return data
  }
  return mockPrivate[bookingId] || null
}

// ─── Create booking ───────────────────────────────────────────────────────────

export async function getNextBookingId(): Promise<string> {
  if (isSupabaseConfigured) {
    return await fetchNextSupabaseBookingId()
  }
  const numericIds = (mockBookings || [])
    .map((b) => parseInt(b.id, 10))
    .filter((n) => !isNaN(n) && n >= 1000)
  const max = numericIds.length > 0 ? Math.max(...numericIds) : 1000
  return String(max + 1)
}

export async function createBooking(
  data: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>,
  privateDetails: BookingPrivate
): Promise<string> {
  const bookingId = await getNextBookingId()

  if (isSupabaseConfigured) {
    return await createSupabaseBooking(bookingId, data, privateDetails)
  }

  const newBooking: Booking = {
    ...data,
    id: bookingId,
    createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 } as any,
    updatedAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 } as any,
  }
  mockBookings.unshift(newBooking)
  mockPrivate[bookingId] = privateDetails
  return bookingId
}

// ─── Trip Extension & Shortening Logic ────────────────────────────────────────

export async function checkDriverAvailability(
  driverId: string,
  startIso: string,
  endIso: string,
  excludeBookingId?: string
): Promise<boolean> {
  if (isSupabaseConfigured) {
    return await checkSupabaseDriverAvailability(driverId, startIso, endIso, excludeBookingId)
  }
  return true
}

export async function extendBooking(
  bookingId: string,
  params: {
    newEndDatetime: string
    additionalFare: number
    additionalDriverPay: number
    reason?: string
    forceReassign?: boolean
  }
): Promise<{ success: boolean; conflict?: boolean; message?: string }> {
  if (isSupabaseConfigured) {
    return await extendSupabaseBooking(bookingId, params)
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false, message: 'Booking not found' }
  b.endDatetime = params.newEndDatetime
  b.price = (b.price || 0) + params.additionalFare
  b.driverPay = (b.driverPay || 0) + params.additionalDriverPay
  b.isExtended = true
  return { success: true }
}

export async function shortenBooking(
  bookingId: string,
  params: {
    newEndDatetime: string
    fareAdjustment: number
    driverPayAdjustment: number
  }
): Promise<{ success: boolean }> {
  if (isSupabaseConfigured) {
    return await shortenSupabaseBooking(bookingId, params)
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (!b) return { success: false }
  b.endDatetime = params.newEndDatetime
  b.price = Math.max(150, (b.price || 0) - params.fareAdjustment)
  b.driverPay = Math.max(100, (b.driverPay || 0) - params.driverPayAdjustment)
  return { success: true }
}

export async function acknowledgeExtension(bookingId: string, extensionId: string) {
  if (isSupabaseConfigured) {
    await acknowledgeSupabaseExtension(bookingId, extensionId)
    return
  }

  const b = mockBookings.find((item) => item.id === bookingId)
  if (b && b.extensions) {
    b.extensions = b.extensions.map((e) =>
      e.id === extensionId ? { ...e, acknowledgedByDriver: true } : e
    )
  }
}

// ─── Saved Cars Helpers ──────────────────────────────────────────────────────

export async function saveUserCar(uid: string, car: Omit<SavedCar, 'id'>): Promise<SavedCar> {
  const newCar: SavedCar = {
    ...car,
    id: 'car-' + Date.now().toString(36),
  }

  if (isSupabaseConfigured) {
    await saveSupabaseUserCar(uid, newCar).catch((e) =>
      console.warn('Could not save car to Supabase:', e)
    )
  }

  try {
    const local = JSON.parse(localStorage.getItem(`saved_cars_${uid}`) || '[]')
    localStorage.setItem(`saved_cars_${uid}`, JSON.stringify([...local, newCar]))
  } catch {}

  return newCar
}

export function getUserSavedCars(uid: string | undefined): SavedCar[] {
  if (!uid) return []
  try {
    return JSON.parse(localStorage.getItem(`saved_cars_${uid}`) || '[]')
  } catch {
    return []
  }
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export function useAllBookings() {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isSupabaseConfigured) {
      let active = true
      const load = () => {
        fetchSupabaseAllBookings()
          .then((res) => {
            if (active) {
              setBookings(res)
              setLoading(false)
            }
          })
          .catch((err) => {
            console.error('Supabase useAllBookings error:', err)
            if (active) setLoading(false)
          })
      }

      load()
      const unsub = subscribeToSupabaseBookings(load)
      return () => {
        active = false
        unsub()
      }
    }

    setBookings(mockBookings)
    setLoading(false)
  }, [])

  return { bookings, loading }
}
