import { supabase, isSupabaseConfigured } from '@/config/supabase'
import { formatPhoneDisplay } from '@/lib/phone'
import { AppNotification, Booking } from '@/types'

const LOCAL_STORAGE_KEY_PREFIX = 'actdrive_notifications_'
const BROADCAST_CHANNEL_NAME = 'actdrive-notifications-channel'
const SUPABASE_CHANNEL_NAME = 'actdrive-notifications-realtime'

// In-browser BroadcastChannel for instant multi-tab sync
let localBroadcastChannel: BroadcastChannel | null = null
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    localBroadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME)
  }
} catch {
  localBroadcastChannel = null
}

/**
 * Plays a pleasant, subtle modern Web Audio chime notification sound.
 */
export function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()

    const now = ctx.currentTime

    // Two-tone soft acoustic bell
    const osc1 = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const gainNode = ctx.createGain()

    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(587.33, now) // D5
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.12) // A5

    osc2.type = 'triangle'
    osc2.frequency.setValueAtTime(880, now)
    osc2.frequency.exponentialRampToValueAtTime(1174.66, now + 0.15) // D6

    gainNode.gain.setValueAtTime(0.001, now)
    gainNode.gain.linearRampToValueAtTime(0.18, now + 0.04)
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.45)

    osc1.connect(gainNode)
    osc2.connect(gainNode)
    gainNode.connect(ctx.destination)

    osc1.start(now)
    osc2.start(now + 0.06)
    osc1.stop(now + 0.45)
    osc2.stop(now + 0.45)

    setTimeout(() => {
      ctx.close().catch(() => {})
    }, 600)
  } catch {
    // Audio autoplay restrictions or unsupported
  }
}

/**
 * Triggers a native browser notification if permission is granted.
 */
export function triggerBrowserNotification(title: string, body: string, url?: string) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const notif = new Notification(title, {
        body,
        icon: '/favicon.ico',
        badge: '/favicon.ico',
        tag: `actdrive-${Date.now()}`,
      })

      if (url) {
        notif.onclick = () => {
          window.focus()
          window.location.href = url
        }
      }
    }
  } catch (err) {
    console.warn('Native notification failed:', err)
  }
}

/**
 * Helper to get local stored notifications for a user or target audience.
 */
function getLocalNotifications(key: string): AppNotification[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORAGE_KEY_PREFIX}${key}`)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

/**
 * Helper to save local stored notifications for a user or target audience.
 */
function saveLocalNotifications(key: string, list: AppNotification[]) {
  try {
    localStorage.setItem(`${LOCAL_STORAGE_KEY_PREFIX}${key}`, JSON.stringify(list.slice(0, 100)))
  } catch (err) {
    console.warn('Failed saving notifications to localStorage:', err)
  }
}

/**
 * Creates and dispatches a notification across Supabase Realtime, BroadcastChannel,
 * window custom events, and persistent storage.
 */
export async function createNotification(
  data: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
): Promise<AppNotification> {
  const newNotif: AppNotification = {
    ...data,
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    read: false,
  }

  // 1. Save to local storage for target recipient
  const targetKey = newNotif.userId
  const existing = getLocalNotifications(targetKey)
  saveLocalNotifications(targetKey, [newNotif, ...existing])

  // 2. Attempt saving to Supabase DB table if it exists (swallows error gracefully if table not yet created)
  if (isSupabaseConfigured) {
    try {
      await supabase.from('notifications').insert({
        id: newNotif.id,
        user_id: newNotif.userId,
        title: newNotif.title,
        message: newNotif.message,
        type: newNotif.type,
        booking_id: newNotif.bookingId || null,
        read: false,
        data: newNotif.data || {},
        created_at: newNotif.createdAt,
      })
    } catch {
      // Table doesn't exist yet in remote schema, realtime broadcast still functions seamlessly
    }
  }

  // 3. Broadcast through Supabase Realtime Channel
  try {
    const channel = supabase.channel(SUPABASE_CHANNEL_NAME)
    channel.send({
      type: 'broadcast',
      event: 'broadcast_notification',
      payload: newNotif,
    })
  } catch (err) {
    console.warn('Supabase notification broadcast error:', err)
  }

  // 4. Broadcast through browser BroadcastChannel
  if (localBroadcastChannel) {
    try {
      localBroadcastChannel.postMessage(newNotif)
    } catch {
      // ignore
    }
  }

  // 5. In-window custom event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive_notification', { detail: newNotif }))
  }

  // 6. Dispatch Web Push for closed-app / background delivery via Supabase Edge Function
  if (isSupabaseConfigured) {
    supabase.functions
      .invoke('send-push', {
        body: {
          userId: newNotif.userId,
          title: newNotif.title,
          body: newNotif.message,
          bookingId: newNotif.bookingId,
        },
      })
      .catch(() => {})
  }

  return newNotif
}

/**
 * Broadcasts required notifications when a car owner creates a new booking:
 * 1. Owner gets confirmation notification
 * 2. All drivers get a "New Ride Available!" alert
 */
export async function sendBookingCreatedNotifications(booking: Booking): Promise<void> {
  const isUrgent = booking.isUrgent || booking.priority === 'urgent'

  // 1. Notification for the car owner
  await createNotification({
    userId: booking.ownerId,
    title: isUrgent ? 'Urgent Ride Booked! 🚨' : 'Ride Booked Successfully! 🚗',
    message: isUrgent
      ? `Your URGENT booking #${booking.id} (${booking.pickupArea} → ${booking.dropoffArea}) is posted with top priority. Nearby verified drivers have been alerted first!`
      : `Your booking #${booking.id} (${booking.pickupArea} → ${booking.dropoffArea}) is posted. We have notified verified drivers in ${booking.city || 'your area'}.`,
    type: isUrgent ? 'urgent_booking' : 'booking_created',
    bookingId: booking.id,
    data: {
      ownerId: booking.ownerId,
      ownerName: booking.ownerName,
      pickupArea: booking.pickupArea,
      dropoffArea: booking.dropoffArea,
      city: booking.city,
      price: booking.price,
      driverPay: booking.driverPay,
      date: booking.date,
      time: booking.time,
    },
  })

  // 2. Broadcast notification for ALL drivers
  await createNotification({
    userId: 'all_drivers',
    title: isUrgent ? '🚨 URGENT Ride Alert!' : 'New Ride Available! 🔔',
    message: isUrgent
      ? `Urgent booking #${booking.id} in ${booking.city || 'your area'} (${booking.pickupArea} → ${booking.dropoffArea}) · Earn ₹${booking.driverPay}. Tap to accept immediately!`
      : `New booking #${booking.id} in ${booking.city || 'your area'} (${booking.pickupArea} → ${booking.dropoffArea}) · Earn ₹${booking.driverPay}. Tap to accept.`,
    type: isUrgent ? 'urgent_booking' : 'booking_created',
    bookingId: booking.id,
    data: {
      ownerId: booking.ownerId,
      ownerName: booking.ownerName,
      pickupArea: booking.pickupArea,
      dropoffArea: booking.dropoffArea,
      city: booking.city,
      price: booking.price,
      driverPay: booking.driverPay,
      date: booking.date,
      time: booking.time,
    },
  })
}

/**
 * Broadcasts required notifications when a driver accepts a ride:
 * 1. Car owner gets "Driver Accepted Your Ride!" notification with driver name and contact
 * 2. Driver gets "Ride Accepted!" confirmation notification
 */
export async function sendDriverAcceptedNotifications(
  booking: Booking,
  driver: { uid: string; name: string; phone: string }
): Promise<void> {
  // 1. Notification for the CAR OWNER
  await createNotification({
    userId: booking.ownerId,
    title: 'Driver Accepted Your Ride! 🚘',
    message: `${driver.name} has accepted your booking #${booking.id} (${booking.pickupArea} → ${booking.dropoffArea}). Contact driver: ${formatPhoneDisplay(driver.phone) || driver.phone}. Check Assigned Rides section.`,
    type: 'driver_accepted',
    bookingId: booking.id,
    data: {
      ownerId: booking.ownerId,
      ownerName: booking.ownerName,
      driverId: driver.uid,
      driverName: driver.name,
      driverPhone: driver.phone,
      pickupArea: booking.pickupArea,
      dropoffArea: booking.dropoffArea,
      city: booking.city,
      price: booking.price,
      driverPay: booking.driverPay,
      date: booking.date,
      time: booking.time,
    },
  })

  // 2. Notification for the DRIVER
  await createNotification({
    userId: driver.uid,
    title: 'Ride Confirmed! ✅',
    message: `You accepted booking #${booking.id} for ${booking.ownerName || 'Car Owner'}. Pickup on ${booking.date} at ${booking.time}. Check My Rides.`,
    type: 'driver_accepted',
    bookingId: booking.id,
    data: {
      ownerId: booking.ownerId,
      ownerName: booking.ownerName,
      driverId: driver.uid,
      driverName: driver.name,
      driverPhone: driver.phone,
      pickupArea: booking.pickupArea,
      dropoffArea: booking.dropoffArea,
      city: booking.city,
      price: booking.price,
      driverPay: booking.driverPay,
      date: booking.date,
      time: booking.time,
    },
  })
}

/**
 * Fetches notifications relevant to a user based on their ID and role.
 */
export async function fetchUserNotifications(
  userId: string,
  role: string
): Promise<AppNotification[]> {
  const userList = getLocalNotifications(userId)
  const roleList = role === 'driver' ? getLocalNotifications('all_drivers') : []
  const ownerList = role === 'owner' ? getLocalNotifications('all_owners') : []

  // Combine and deduplicate
  const map = new Map<string, AppNotification>()
  ;[...userList, ...roleList, ...ownerList].forEach((n) => {
    map.set(n.id, n)
  })

  // Try DB query if configured
  if (isSupabaseConfigured) {
    try {
      const filters = [`user_id.eq.${userId}`]
      if (role === 'driver') filters.push('user_id.eq.all_drivers')
      if (role === 'owner') filters.push('user_id.eq.all_owners')
      filters.push('user_id.eq.all_users')

      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .or(filters.join(','))
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) {
        // Table doesn't exist yet in remote schema, ignore gracefully
        if (error.code !== 'PGRST205' && !error.message?.includes('not find')) {
          console.warn('Supabase fetch notifications notice:', error.message)
        }
      } else if (data && data.length > 0) {
        data.forEach((row: any) => {
          map.set(row.id, {
            id: row.id,
            userId: row.user_id,
            title: row.title,
            message: row.message,
            type: row.type,
            bookingId: row.booking_id,
            read: Boolean(row.read),
            createdAt: row.created_at,
            data: row.data || {},
          })
        })
      }
    } catch {
      // ignore if table doesn't exist
    }
  }

  const result = Array.from(map.values())
  result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  return result
}

/**
 * Marks a notification as read.
 */
export async function markNotificationAsRead(id: string, userId: string, role: string): Promise<void> {
  const updateList = (key: string) => {
    const list = getLocalNotifications(key)
    const updated = list.map((n) => (n.id === id ? { ...n, read: true } : n))
    saveLocalNotifications(key, updated)
  }

  updateList(userId)
  if (role === 'driver') updateList('all_drivers')
  if (role === 'owner') updateList('all_owners')

  if (isSupabaseConfigured) {
    try {
      await supabase.from('notifications').update({ read: true }).eq('id', id)
    } catch {
      // ignore
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive_notification_read', { detail: { id } }))
  }
}

/**
 * Marks all notifications for a user as read.
 */
export async function markAllNotificationsAsRead(userId: string, role: string): Promise<void> {
  const markList = (key: string) => {
    const list = getLocalNotifications(key)
    const updated = list.map((n) => ({ ...n, read: true }))
    saveLocalNotifications(key, updated)
  }

  markList(userId)
  if (role === 'driver') markList('all_drivers')
  if (role === 'owner') markList('all_owners')

  if (isSupabaseConfigured) {
    try {
      const filters = [`user_id.eq.${userId}`]
      if (role === 'driver') filters.push('user_id.eq.all_drivers')
      if (role === 'owner') filters.push('user_id.eq.all_owners')
      await supabase.from('notifications').update({ read: true }).or(filters.join(','))
    } catch {
      // ignore
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('actdrive_notification_read_all', { detail: { userId } }))
  }
}

/**
 * Real-time subscription to notifications for the current user and their role.
 */
export function subscribeToNotifications(
  userId: string,
  role: string,
  onNotification: (notif: AppNotification) => void
): () => void {
  const isMatch = (n: AppNotification) => {
    if (n.userId === userId) return true
    if (role === 'driver' && (n.userId === 'all_drivers' || n.userId === 'all_users')) return true
    if (role === 'owner' && (n.userId === 'all_owners' || n.userId === 'all_users')) return true
    if (role === 'admin' && (n.userId === 'all_admins' || n.userId === 'all_users')) return true
    return false
  }

  // 1. Supabase Realtime Channel: broadcast + postgres_changes on notifications table
  let channel: any = null
  if (isSupabaseConfigured) {
    try {
      const channelName = `notifs-${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
      channel = supabase
        .channel(channelName)
        .on('broadcast', { event: 'broadcast_notification' }, ({ payload }) => {
          if (payload && isMatch(payload)) {
            onNotification(payload)
          }
        })
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
          },
          (payload) => {
            const row = payload.new as any
            if (!row) return
            const notif: AppNotification = {
              id: String(row.id),
              userId: row.user_id,
              title: row.title,
              message: row.message,
              type: row.type,
              bookingId: row.booking_id,
              read: Boolean(row.read),
              createdAt: row.created_at,
              data: row.data || {},
            }
            if (isMatch(notif)) {
              onNotification(notif)
            }
          }
        )
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR') {
            // Notifications table might not be in publication or not exist yet
          }
        })
    } catch (err) {
      console.warn('Realtime channel initialization warning:', err)
    }
  }

  // 2. Browser BroadcastChannel
  const handleBc = (evt: MessageEvent) => {
    if (evt.data && isMatch(evt.data)) {
      onNotification(evt.data)
    }
  }
  if (localBroadcastChannel) {
    localBroadcastChannel.addEventListener('message', handleBc)
  }

  // 3. In-window custom event listener
  const handleWindow = (evt: Event) => {
    const custom = evt as CustomEvent<AppNotification>
    if (custom.detail && isMatch(custom.detail)) {
      onNotification(custom.detail)
    }
  }
  window.addEventListener('actdrive_notification', handleWindow)

  return () => {
    if (channel) {
      try {
        supabase.removeChannel(channel)
      } catch {
        // ignore
      }
    }
    if (localBroadcastChannel) {
      localBroadcastChannel.removeEventListener('message', handleBc)
    }
    window.removeEventListener('actdrive_notification', handleWindow)
  }
}
