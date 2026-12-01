import { useEffect, useState } from 'react'
import { supabase } from '@/config/supabase'
import { DriverLocation } from '@/types'

export function useDriverLocation(bookingId?: string | null, driverId?: string | null) {
  const [driverLocation, setDriverLocation] = useState<DriverLocation | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

  useEffect(() => {
    if (!bookingId && !driverId) {
      setDriverLocation(null)
      setLoading(false)
      return
    }

    let isMounted = true

    // Fetch initial location
    const fetchInitial = async () => {
      try {
        let query = supabase.from('driver_locations').select('*')
        if (bookingId) {
          query = query.eq('booking_id', bookingId)
        } else if (driverId) {
          query = query.eq('driver_id', driverId)
        }

        const { data, error } = await query.maybeSingle()
        if (!error && data && isMounted) {
          setDriverLocation({
            driverId: data.driver_id,
            bookingId: data.booking_id,
            lat: Number(data.lat),
            lng: Number(data.lng),
            accuracy: data.accuracy ? Number(data.accuracy) : null,
            heading: data.heading ? Number(data.heading) : null,
            speed: data.speed ? Number(data.speed) : null,
            timestamp: data.timestamp,
            updatedAt: data.updated_at,
          })
        }
      } catch (err) {
        console.warn('Error fetching driver location:', err)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    fetchInitial()

    // Realtime subscription
    const channelName = `driver-loc-${bookingId || driverId}-${Date.now()}`
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'driver_locations',
          ...(bookingId ? { filter: `booking_id=eq.${bookingId}` } : {}),
        },
        (payload) => {
          if (!isMounted) return
          if (payload.eventType === 'DELETE') {
            setDriverLocation(null)
            return
          }
          const row = payload.new as any
          if (row && row.lat && row.lng) {
            setDriverLocation({
              driverId: row.driver_id,
              bookingId: row.booking_id,
              lat: Number(row.lat),
              lng: Number(row.lng),
              accuracy: row.accuracy ? Number(row.accuracy) : null,
              heading: row.heading ? Number(row.heading) : null,
              speed: row.speed ? Number(row.speed) : null,
              timestamp: row.timestamp,
              updatedAt: row.updated_at,
            })
          }
        }
      )
      .subscribe()

    return () => {
      isMounted = false
      supabase.removeChannel(channel)
    }
  }, [bookingId, driverId])

  return { driverLocation, loading }
}

