import toast from 'react-hot-toast'
import { isSupabaseConfigured, supabase } from '@/config/supabase'

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim()

export type RideAlertState =
  | 'enabled' // permission granted and this device is subscribed
  | 'needs-permission' // can ask (must be from a tap)
  | 'blocked' // user denied notifications in browser settings
  | 'install-required' // iPhone/iPad: push works only from the installed Home Screen app
  | 'unsupported' // browser has no Web Push

function isIosDevice(): boolean {
  const ua = navigator.userAgent.toLowerCase()
  return /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && navigator.maxTouchPoints > 1)
}

function isStandaloneDisplay(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    Boolean((navigator as { standalone?: boolean }).standalone)
  )
}

function pushSupported(): boolean {
  return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

/** Where this device stands for receiving ride alerts while the app is closed. */
export async function getRideAlertState(): Promise<RideAlertState> {
  if (typeof window === 'undefined') return 'unsupported'
  if (!pushSupported()) return isIosDevice() && !isStandaloneDisplay() ? 'install-required' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted') return 'needs-permission'
  const sub = await currentSubscription().catch(() => null)
  return sub ? 'enabled' : 'needs-permission'
}

/**
 * Creates (or reuses) this device's push subscription and stores it for the signed-in user.
 * Throws when it cannot be saved, so callers never report alerts as on when they are not.
 */
async function subscribeAndSave(): Promise<void> {
  if (!VAPID_PUBLIC_KEY) throw new Error('Push notifications are not configured for this app.')
  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    }))

  const json = sub.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('This browser returned an incomplete push subscription.')
  }
  if (!isSupabaseConfigured) return

  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth,
    p_user_agent: navigator.userAgent,
  })
  if (error) throw new Error(error.message)
}

/**
 * Asks for notification permission (call from a tap) and registers this device for ride alerts.
 * Returns the resulting state.
 */
export async function enableRideAlerts(): Promise<RideAlertState> {
  const state = await getRideAlertState()
  if (state === 'install-required' || state === 'unsupported' || state === 'blocked') return state

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'needs-permission'

  await subscribeAndSave()
  return 'enabled'
}

/**
 * On every app start for a signed-in user: if notifications are already allowed, make sure
 * this device's (possibly rotated) subscription is saved. Never prompts.
 */
export async function syncPushSubscription(): Promise<void> {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return
    await subscribeAndSave()
  } catch (err) {
    console.warn('Could not refresh ride alert subscription:', err)
  }
}

/** On sign-out: stop this device receiving the previous user's alerts. */
export async function removePushSubscription(): Promise<void> {
  try {
    const sub = await currentSubscription()
    if (!sub) return
    if (isSupabaseConfigured) {
      await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
    }
    await sub.unsubscribe()
  } catch (err) {
    console.warn('Could not remove push subscription:', err)
  }
}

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
 * Asks for notification permission and registers this device for push.
 * Kept for existing callers; the user id now comes from the signed-in session.
 */
export async function requestNotificationPermission(_userId?: string): Promise<RideAlertState> {
  try {
    return await enableRideAlerts()
  } catch (error) {
    console.warn('Notification permission error:', error)
    return 'needs-permission'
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
