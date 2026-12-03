import toast from 'react-hot-toast'
import { isSupabaseConfigured } from '@/config/supabase'
import { updateSupabaseUserProfile } from '@/services/supabaseService'

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

/**
 * Requests browser notification permission and registers Web Push (when VAPID key is set),
 * persisting the token/subscription on the user's Supabase profile.
 */
export async function requestNotificationPermission(userId?: string): Promise<string | null> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return null
    }

    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      return null
    }

    let token = 'browser-notifications-granted'
    const vapidKey = (
      import.meta.env.VITE_VAPID_PUBLIC_KEY ||
      'BFWX5NUvJoYbuBQ7_IKeBUSHzd1tHbwoPHshgdCxcuwyopeEeBCqC3pX8RhiDzrE4iAFDnSXs07hOszAZNJGnkY'
    ).trim()

    if (vapidKey && 'serviceWorker' in navigator && 'PushManager' in window) {
      try {
        const reg = await navigator.serviceWorker.ready
        const existingSub = await reg.pushManager.getSubscription()
        const sub =
          existingSub ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey),
          }))
        token = JSON.stringify(sub.toJSON())
      } catch (subErr) {
        console.warn('Web Push subscription fallback:', subErr)
      }
    }

    if (userId && isSupabaseConfigured && !userId.startsWith('demo-')) {
      try {
        await updateSupabaseUserProfile(userId, { fcmToken: token })
      } catch (saveErr) {
        console.warn('Could not persist notification token:', saveErr)
      }
    }

    return token
  } catch (error) {
    console.warn('Notification permission error:', error)
    return null
  }
}

/**
 * Initializes foreground notification listeners for service worker push events
 * and in-app notification broadcasts.
 */
export async function setupForegroundNotifications(): Promise<() => void> {
  if (typeof window === 'undefined') return () => {}

  const handleNotificationPayload = (title?: string, body?: string) => {
    if (!title && !body) return
    const text = title && body ? `${title}: ${body}` : title || body || ''
    if (document.visibilityState === 'visible') {
      toast(text, { icon: '🔔' })
    } else if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title || 'ActDrive', {
        body: body || '',
        icon: '/images/actdrive-logo.jpg',
      })
    }
  }

  const onCustomNotify = (e: Event) => {
    const detail = (e as CustomEvent<{ title?: string; body?: string }>).detail
    handleNotificationPayload(detail?.title, detail?.body)
  }

  const onSwMessage = (e: MessageEvent) => {
    if (e.data?.type === 'PUSH_NOTIFICATION') {
      handleNotificationPayload(e.data.title, e.data.body)
    }
  }

  window.addEventListener('actdrive:push-notification', onCustomNotify)
  navigator.serviceWorker?.addEventListener('message', onSwMessage)

  return () => {
    window.removeEventListener('actdrive:push-notification', onCustomNotify)
    navigator.serviceWorker?.removeEventListener('message', onSwMessage)
  }
}
