// Web Push sender. Called only by the database (pg_net), never by browsers:
//  - { type: 'INSERT', record }            one stored notification -> that user's devices
//  - { mode: 'replace', bookingId, userIds, title, body }
//                                           quietly replaces an earlier ride alert on each device
// Requests must carry x-actdrive-secret = PUSH_WEBHOOK_SECRET.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import { sendApns, sendFcm } from './native.ts'

interface PushMessage {
  title: string
  body: string
  bookingId: string
  url: string
  tag: string
  type: string
  silent: boolean
}

interface SubscriptionRow {
  endpoint: string
  user_id: string
  p256dh: string
  auth: string
  failure_count: number
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// Ride availability alerts are urgent; they also stop mattering once the ride is gone.
const RIDE_ALERT_TYPES = new Set(['booking_created', 'urgent_booking', 'ride_reopened'])

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Push service topic: a newer message with the same topic replaces an undelivered older one,
// so a phone that was offline receives only the latest state of each booking.
function topicFor(bookingId: string): string | undefined {
  const clean = bookingId.replace(/[^A-Za-z0-9_-]/g, '')
  return clean ? ('b' + clean).slice(0, 32) : undefined
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET') || ''
  const provided = req.headers.get('x-actdrive-secret') || ''
  if (!secret || !constantTimeEqual(provided, secret)) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || ''
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || ''
  if (!vapidPublicKey || !vapidPrivateKey) {
    return json({ error: 'VAPID keys are not configured' }, 500)
  }
  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT') || 'mailto:support@actdrive.in',
    vapidPublicKey,
    vapidPrivateKey
  )

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') || '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  )

  try {
    const raw = await req.json()

    // Build one message per recipient.
    const recipients = new Map<string, PushMessage>()
    let ttlSeconds = 24 * 60 * 60
    let urgency: 'high' | 'normal' = 'normal'
    let bookingId = ''

    if (raw?.type === 'INSERT' && raw.record) {
      const r = raw.record
      const userId = String(r.user_id || '')
      if (!userId || userId.startsWith('all_')) return json({ delivered: 0, reason: 'broadcast row' })

      bookingId = String(r.booking_id || '')
      const type = String(r.type || '')
      const data = (r.data && typeof r.data === 'object') ? r.data : {}
      const isRideAlert = RIDE_ALERT_TYPES.has(type)

      if (isRideAlert) {
        urgency = 'high'
        // Keep trying only until the pickup time (or 1h when unknown).
        const pickup = Date.parse(`${data.date}T${data.time}:00+05:30`)
        ttlSeconds = Number.isFinite(pickup)
          ? Math.max(60, Math.min(24 * 60 * 60, Math.floor((pickup - Date.now()) / 1000)))
          : 60 * 60
      }

      let url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : ''
      if (!url && bookingId) {
        const { data: user } = await supabase.from('users').select('role').eq('id', userId).maybeSingle()
        url = user?.role === 'driver' ? `/ride/${bookingId}` : `/booking/${bookingId}`
      }

      recipients.set(userId, {
        title: String(r.title || 'ActDrive'),
        body: String(r.message || r.body || ''),
        bookingId,
        url: url || '/',
        tag: bookingId ? `booking-${bookingId}` : `notif-${r.id}`,
        type,
        silent: false,
      })
    } else if (raw?.mode === 'replace' && Array.isArray(raw.userIds)) {
      bookingId = String(raw.bookingId || '')
      ttlSeconds = 60 * 60
      for (const id of raw.userIds) {
        const userId = String(id || '')
        if (!userId) continue
        recipients.set(userId, {
          title: String(raw.title || 'Ride no longer available'),
          body: String(raw.body || ''),
          bookingId,
          url: '/',
          tag: `booking-${bookingId}`,
          type: 'ride_unavailable',
          silent: true,
        })
      }
    } else {
      return json({ error: 'Unsupported payload' }, 400)
    }

    if (recipients.size === 0) return json({ delivered: 0 })

    const { data: subs, error } = await supabase
      .from('push_subscriptions')
      .select('endpoint, user_id, p256dh, auth, failure_count')
      .in('user_id', Array.from(recipients.keys()))
    if (error) throw error

    let delivered = 0
    let failed = 0
    let removed = 0
    const topic = topicFor(bookingId)

    await Promise.all(
      ((subs || []) as SubscriptionRow[]).map(async (s) => {
        const message = recipients.get(s.user_id)
        if (!message) return
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(message),
            { TTL: ttlSeconds, urgency, ...(topic ? { topic } : {}) }
          )
          delivered++
          await supabase
            .from('push_subscriptions')
            .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
            .eq('endpoint', s.endpoint)
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode
          // 404/410: the browser unsubscribed or the app was uninstalled.
          if (status === 404 || status === 410 || s.failure_count >= 9) {
            await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
            removed++
          } else {
            await supabase
              .from('push_subscriptions')
              .update({ failure_count: s.failure_count + 1 })
              .eq('endpoint', s.endpoint)
            failed++
          }
          console.warn('push failed', status, (err as Error)?.message)
        }
      })
    )

    // Store apps (Android FCM / iOS APNs).
    const { data: tokens, error: tokenError } = await supabase
      .from('native_push_tokens')
      .select('token, user_id, platform, failure_count')
      .in('user_id', Array.from(recipients.keys()))
    if (tokenError) console.warn('native token lookup failed', tokenError.message)
    let nativeDelivered = 0
    await Promise.all(
      ((tokens || []) as { token: string; user_id: string; platform: string; failure_count: number }[]).map(async (t) => {
        const message = recipients.get(t.user_id)
        if (!message) return
        let result: Awaited<ReturnType<typeof sendFcm>>
        try {
          result = t.platform === 'ios'
            ? await sendApns(t.token, message, ttlSeconds, urgency === 'high')
            : await sendFcm(t.token, message, ttlSeconds, urgency === 'high')
        } catch (err) {
          console.warn('native push failed', (err as Error)?.message)
          result = 'error'
        }
        if (result === 'ok') {
          nativeDelivered++
          await supabase.from('native_push_tokens')
            .update({ last_success_at: new Date().toISOString(), failure_count: 0 }).eq('token', t.token)
        } else if (result === 'gone' || (result === 'error' && t.failure_count >= 9)) {
          await supabase.from('native_push_tokens').delete().eq('token', t.token)
          removed++
        } else if (result === 'error') {
          await supabase.from('native_push_tokens').update({ failure_count: t.failure_count + 1 }).eq('token', t.token)
          failed++
        }
      })
    )
    delivered += nativeDelivered

    return json({
      delivered, failed, removed, recipients: recipients.size,
      devices: (subs?.length || 0) + (tokens?.length || 0), nativeDelivered,
    })
  } catch (error) {
    console.error('send-push error', error)
    return json({ error: (error as Error).message }, 500)
  }
})
