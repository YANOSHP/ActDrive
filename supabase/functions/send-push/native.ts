// Native push for the store apps: FCM HTTP v1 (Android) and APNs (iOS).
// Each channel is used only when its secrets are set, so the web push path keeps working alone.
//
// Secrets:
//   FCM_SERVICE_ACCOUNT  JSON of a Firebase service account (project_id, client_email, private_key)
//   APNS_KEY_P8          contents of the AuthKey_XXXX.p8 file
//   APNS_KEY_ID          the key's 10-character id
//   APNS_TEAM_ID         Apple developer team id
//   APNS_BUNDLE_ID       app id, e.g. in.actdrive.app
//   APNS_PRODUCTION      "true" for App Store / TestFlight builds, "false" for Xcode debug builds

export interface NativeMessage {
  title: string
  body: string
  bookingId: string
  url: string
  tag: string
  type: string
  silent: boolean
}

export type SendResult = 'ok' | 'gone' | 'error' | 'unconfigured'

const enc = new TextEncoder()
const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === 'string' ? enc.encode(data) : new Uint8Array(data)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')
  const raw = atob(b64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out.buffer
}

async function signJwt(
  header: Record<string, unknown>,
  claims: Record<string, unknown>,
  key: CryptoKey,
  algorithm: AlgorithmIdentifier | EcdsaParams
): Promise<string> {
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`
  const sig = await crypto.subtle.sign(algorithm, key, enc.encode(unsigned))
  return `${unsigned}.${b64url(sig)}`
}

// ─── FCM (Android) ───────────────────────────────────────────────────────────────────────────
let fcmAuth: { token: string; expires: number; projectId: string } | null = null

async function fcmAccessToken(): Promise<{ token: string; projectId: string } | null> {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT')
  if (!raw) return null
  if (fcmAuth && fcmAuth.expires > Date.now() + 60_000) return fcmAuth
  const sa = JSON.parse(raw) as { project_id: string; client_email: string; private_key: string }
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const now = Math.floor(Date.now() / 1000)
  const assertion = await signJwt(
    { alg: 'RS256', typ: 'JWT' },
    {
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    },
    key,
    { name: 'RSASSA-PKCS1-v1_5' }
  )
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  if (!res.ok) throw new Error(`FCM auth failed: ${res.status} ${await res.text()}`)
  const j = await res.json()
  fcmAuth = { token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000, projectId: sa.project_id }
  return fcmAuth
}

export async function sendFcm(token: string, m: NativeMessage, ttlSeconds: number, urgent: boolean): Promise<SendResult> {
  const auth = await fcmAccessToken()
  if (!auth) return 'unconfigured'
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${auth.projectId}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: m.title, body: m.body },
        data: { url: m.url, bookingId: m.bookingId, type: m.type, tag: m.tag },
        android: {
          priority: urgent ? 'HIGH' : 'NORMAL',
          ttl: `${ttlSeconds}s`,
          collapse_key: m.tag.slice(0, 64),
          notification: {
            tag: m.tag,
            channel_id: urgent ? 'ride_alerts' : 'updates',
            ...(m.silent ? { notification_priority: 'PRIORITY_LOW' } : { sound: 'default' }),
          },
        },
      },
    }),
  })
  if (res.ok) return 'ok'
  const text = await res.text()
  if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) return 'gone'
  if (res.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text)) return 'gone'
  console.warn('fcm failed', res.status, text.slice(0, 300))
  return 'error'
}

// ─── APNs (iOS) ──────────────────────────────────────────────────────────────────────────────
let apnsJwt: { token: string; created: number } | null = null

async function apnsToken(): Promise<string | null> {
  const p8 = Deno.env.get('APNS_KEY_P8')
  const keyId = Deno.env.get('APNS_KEY_ID')
  const teamId = Deno.env.get('APNS_TEAM_ID')
  if (!p8 || !keyId || !teamId) return null
  // Apple accepts a provider token for up to an hour; refresh every 50 minutes.
  if (apnsJwt && Date.now() - apnsJwt.created < 50 * 60_000) return apnsJwt.token
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(p8), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const token = await signJwt(
    { alg: 'ES256', kid: keyId },
    { iss: teamId, iat: Math.floor(Date.now() / 1000) },
    key,
    { name: 'ECDSA', hash: 'SHA-256' }
  )
  apnsJwt = { token, created: Date.now() }
  return token
}

export async function sendApns(deviceToken: string, m: NativeMessage, ttlSeconds: number, urgent: boolean): Promise<SendResult> {
  const jwt = await apnsToken()
  const topic = Deno.env.get('APNS_BUNDLE_ID')
  if (!jwt || !topic) return 'unconfigured'
  const host = Deno.env.get('APNS_PRODUCTION') === 'false' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'
  const res = await fetch(`https://${host}/3/device/${deviceToken}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${jwt}`,
      'apns-topic': topic,
      'apns-push-type': 'alert',
      'apns-priority': urgent ? '10' : '5',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + ttlSeconds),
      'apns-collapse-id': m.tag.slice(0, 64),
    },
    body: JSON.stringify({
      aps: {
        alert: { title: m.title, body: m.body },
        ...(m.silent ? {} : { sound: 'default' }),
        'thread-id': m.tag,
        ...(urgent ? { 'interruption-level': 'time-sensitive' } : {}),
      },
      url: m.url,
      bookingId: m.bookingId,
      type: m.type,
    }),
  })
  if (res.ok) return 'ok'
  const text = await res.text()
  if (res.status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(text)) return 'gone'
  console.warn('apns failed', res.status, text.slice(0, 300))
  return 'error'
}
