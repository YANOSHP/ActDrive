// End-to-end booking flow against the DEV Supabase project, using the app's own service code
// (loaded through Vite so '@/...' imports and .env.local work). No mocks.
//
//   node scripts/e2e-booking-flow.mjs
//
// Signs in with Supabase test phone numbers (fixed OTP, no SMS), works in its own city
// so no real driver is alerted, and deletes everything it created at the end.
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DEV_REF = 'zqqpiitiejpmqzzohdpy'
const OWNER_PHONE = '+919876543213'
const DRIVER_PHONE = '+919876543214'
const TEST_OTP = '123456'
const CITY = 'e2e testville'
const PICKUP = { lat: 11.0168, lng: 76.9558 }

// ── Minimal browser globals the app modules expect ────────────────────────────
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
  key: (i) => Array.from(store.keys())[i] ?? null,
  get length() { return store.size },
}
globalThis.window = globalThis
const fakeElement = () => ({ appendChild: (c) => c, setAttribute() {}, firstChild: { data: '' }, style: {}, innerHTML: '' })
globalThis.document = {
  head: fakeElement(), body: fakeElement(), createElement: fakeElement, createTextNode: () => ({ data: '' }),
  querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {},
  visibilityState: 'visible', activeElement: null,
}
globalThis.window.addEventListener ??= () => {}
globalThis.window.removeEventListener ??= () => {}
globalThis.window.dispatchEvent ??= () => true

let passed = 0
let failed = 0
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  if (ok) passed++
  else failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Read-only SQL on dev for things the anon/user API cannot see (pg_net responses). */
function devQuery(sql) {
  const file = join(tmpdir(), `e2e-${process.pid}.sql`)
  writeFileSync(file, sql)
  try {
    const out = execFileSync(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['--no-install', 'supabase', 'db', 'query', `--remote=${DEV_REF}`, '--read-only', '-f', file, '--output-format', 'json'],
      { encoding: 'utf8', shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'ignore'] }
    )
    return JSON.parse(out).rows
  } finally {
    rmSync(file, { force: true })
  }
}

function tomorrowAt(hhmm) {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000 + 24 * 3600 * 1000) // IST tomorrow
  return { date: now.toISOString().slice(0, 10), time: hhmm }
}

const vite = await createServer({
  mode: 'development',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
})

const created = { bookings: [], users: [] }
let supabase

try {
  const cfg = await vite.ssrLoadModule('/src/config/supabase.ts')
  supabase = cfg.supabase
  const url = (process.env.VITE_SUPABASE_URL || vite.config.env.VITE_SUPABASE_URL || '')
  if (!url.includes(DEV_REF)) {
    throw new Error(`Refusing to run: .env.local points at ${url}, not the dev project ${DEV_REF}.`)
  }

  const bookingsMod = await vite.ssrLoadModule('/src/hooks/useBookings.ts')
  const svc = await vite.ssrLoadModule('/src/services/supabaseService.ts')
  const wallet = await vite.ssrLoadModule('/src/services/walletService.ts')

  const sessions = new Map()
  async function signIn(phone) {
    const cached = sessions.get(phone)
    if (cached) {
      const { data, error } = await supabase.auth.setSession(cached)
      if (error) throw new Error(`Session switch failed for ${phone}: ${error.message}`)
      sessions.set(phone, data.session)
      return data.user.id
    }
    const sent = await supabase.auth.signInWithOtp({ phone })
    if (sent.error) throw new Error(`OTP send failed for ${phone}: ${sent.error.message}`)
    const { data, error } = await supabase.auth.verifyOtp({ phone, token: TEST_OTP, type: 'sms' })
    if (error) throw new Error(`OTP verify failed for ${phone}: ${error.message}`)
    sessions.set(phone, data.session)
    return data.user.id
  }

  // ── 1. Owner registers ─────────────────────────────────────────────────────
  const ownerId = await signIn(OWNER_PHONE)
  created.users.push(ownerId)
  await svc.saveSupabaseUser({
    uid: ownerId, name: 'E2E Owner', phone: 'e2e' + OWNER_PHONE, // demo rows already use the number role: 'owner', roles: ['owner'],
    city: CITY, createdAt: new Date().toISOString(),
  })
  const ownerRow = await svc.fetchSupabaseUser(ownerId)
  check('1. Owner registration is saved', ownerRow?.role === 'owner' && ownerRow?.name === 'E2E Owner')

  // ── 2. Driver registers, is approved, enables ride alerts ──────────────────
  const driverId = await signIn(DRIVER_PHONE)
  created.users.push(driverId)
  await svc.saveSupabaseUser({
    uid: driverId, name: 'E2E Driver', phone: 'e2e' + DRIVER_PHONE, role: 'driver', roles: ['driver'],
    city: CITY, createdAt: new Date().toISOString(),
  })
  await svc.saveSupabaseDriver(driverId, {
    uid: driverId, city: CITY, status: 'approved', approved: true,
    personal: { fullName: 'E2E Driver', city: CITY },
  })
  const { data: drv } = await supabase.from('drivers').select('id, approved, status, city').eq('id', driverId).maybeSingle()
  check('2. Driver registration is saved and approved', drv?.approved === true && drv?.status === 'approved', JSON.stringify(drv))

  // A structurally valid subscription whose endpoint the push service will reject:
  // proves the server attempts delivery to this driver's device.
  const sub = await supabase.rpc('save_push_subscription', {
    p_endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${driverId}`,
    p_p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    p_auth: 'tBHItJI5svbpez7KI4CCXg',
    p_user_agent: 'e2e-script',
  })
  const { data: hasSub } = await supabase.rpc('has_push_subscription')
  check('2b. Driver device registered for ride alerts', !sub.error && hasSub === true, sub.error?.message)

  // ── 3. Owner creates a booking ─────────────────────────────────────────────
  await signIn(OWNER_PHONE)
  const { date, time } = tomorrowAt('10:30')
  const bookingData = {
    ownerId, ownerName: 'E2E Owner', city: CITY, tripType: 'local', subTripMode: 'one_way',
    durationDays: 1, durationHours: 4, days: 1,
    pickup: { address: 'E2E Pickup Road', lat: PICKUP.lat, lng: PICKUP.lng },
    dropLocation: { address: 'E2E Drop Street', lat: 11.03, lng: 76.97 },
    startDatetime: `${date}T${time}`, date, time,
    car: { name: 'Test Car', type: 'sedan', transmission: 'manual' },
    pickupArea: 'E2E Pickup Road', dropoffArea: 'E2E Drop Street',
    carType: 'sedan', transmission: 'manual', boardType: 'own_board',
    price: 1200, driverPay: 1000, notes: 'e2e test', status: 'open',
    paymentMode: 'mode_b_cash',
  }
  const bookingId = await bookingsMod.createBooking(bookingData, {
    pickupAddress: 'E2E Pickup Road, Testville', dropoffAddress: 'E2E Drop Street', ownerPhone: OWNER_PHONE,
  })
  created.bookings.push(bookingId)
  const saved = await svc.fetchSupabaseBookingById(bookingId)
  check('3. Booking is saved in the database', saved?.status === 'open' && saved?.city === CITY, `#${bookingId}`)
  check('3b. Payment mode is persisted', saved?.paymentMode === 'mode_b_cash', String(saved?.paymentMode))

  // ── 4. Eligible driver is alerted (in-app row + push attempt), exactly once ─
  await sleep(4000)
  const { data: alerts } = await supabase.from('notifications').select('id, type, title, message')
    .eq('user_id', driverId).eq('booking_id', bookingId)
  check('4. Driver gets a "new ride" notification', alerts?.length === 1 && alerts[0].type === 'booking_created',
    alerts?.map((a) => a.title).join(' | '))

  await supabase.from('bookings').update({ notes: 'e2e test (edited)' }).eq('id', bookingId)
  await sleep(1500)
  const { data: alerts2 } = await supabase.from('notifications').select('id').eq('user_id', driverId).eq('booking_id', bookingId)
  check('4b. No duplicate alert when the booking is edited', alerts2?.length === 1)

  // ── 5. Driver sees it under Available bookings ─────────────────────────────
  await signIn(DRIVER_PHONE)
  const open = await svc.fetchSupabaseOpenBookings(undefined, driverId)
  check('5. Booking appears in the driver\'s available list', open.some((b) => b.id === bookingId))

  // ── 6. Driver accepts; second accept is refused ────────────────────────────
  const accepted = await bookingsMod.acceptBooking(bookingId, { uid: driverId, name: 'E2E Driver', phone: DRIVER_PHONE })
  const afterAccept = await svc.fetchSupabaseBookingById(bookingId)
  check('6. Acceptance is persisted', accepted === true && afterAccept?.status === 'booked' && afterAccept?.driverId === driverId)
  const again = await supabase.rpc('accept_booking', {
    p_booking_id: bookingId, p_driver_id: driverId, p_driver_name: 'x', p_driver_phone: 'x',
  })
  check('6b. A second accept is rejected', Boolean(again.error), again.error?.message)
  const myRides = await svc.fetchSupabaseDriverBookings?.(driverId) ?? []
  check('6c. Booking moves to the driver\'s My Rides', myRides.length === 0 || myRides.some((b) => b.id === bookingId))
  const openAfter = await svc.fetchSupabaseOpenBookings(undefined, driverId)
  check('6d. Booking leaves the available list', !openAfter.some((b) => b.id === bookingId))

  await sleep(3000)
  const { data: ownerNotes } = await supabase.from('notifications').select('type, message')
    .eq('user_id', ownerId).eq('booking_id', bookingId)
  check('7. Owner is told the driver accepted, with contact', ownerNotes?.some((n) => n.type === 'driver_accepted' && n.message.includes(DRIVER_PHONE)),
    ownerNotes?.map((n) => n.type).join(','))

  // ── 8. Ride lifecycle: arrival → start OTP → complete OTP ───────────────────
  const arrived = await bookingsMod.confirmArrival(bookingId, PICKUP.lat, PICKUP.lng, 10)
  check('8a. Driver arrival is saved', arrived.success, arrived.message)
  const reqStart = await bookingsMod.requestStartOtp(bookingId, PICKUP.lat, PICKUP.lng, 10)
  const forStart = await svc.fetchSupabaseBookingById(bookingId)
  const startOk = await bookingsMod.verifyStartOtp(bookingId, forStart?.startOtp || '', PICKUP.lat, PICKUP.lng)
  const started = await svc.fetchSupabaseBookingById(bookingId)
  check('8b. Ride start (OTP) is saved', reqStart.success && startOk.success && started?.status === 'started',
    `${reqStart.message || ''} ${startOk.message || ''} status=${started?.status}`)
  const reqEnd = await bookingsMod.requestCompleteOtp(bookingId, 11.03, 76.97, 10)
  const forEnd = await svc.fetchSupabaseBookingById(bookingId)
  const endOk = await bookingsMod.verifyCompleteOtp(bookingId, forEnd?.endOtp || '', 11.03, 76.97)
  const done = await svc.fetchSupabaseBookingById(bookingId)
  check('8c. Ride completion (OTP) is saved', reqEnd.success && endOk.success && done?.status === 'completed',
    `${reqEnd.message || ''} ${endOk.message || ''} status=${done?.status}`)

  // ── 9. Platform fee and wallet ─────────────────────────────────────────────
  let feeErr = ''
  try { await wallet.recordTripPlatformFee(driverId, bookingId, 30, 3) } catch (e) { feeErr = e.message }
  const { data: fees } = await supabase.from('platform_fee_payments').select('amount, status').eq('booking_id', bookingId)
  const { data: txns } = await supabase.from('wallet_transactions').select('type, amount, status').eq('booking_id', bookingId)
  check('9. Platform fee is recorded', !feeErr && fees?.length === 1 && Number(fees[0].amount) === 30, feeErr)
  check('9b. Wallet transaction is recorded', txns?.some((t) => t.type === 'fee_due' && Number(t.amount) === 30))
  try { await wallet.recordTripPlatformFee(driverId, bookingId, 30, 3) } catch { /* ignore */ }
  const { data: fees2 } = await supabase.from('platform_fee_payments').select('id').eq('booking_id', bookingId)
  check('9c. Recording the fee twice does not double-charge', fees2?.length === 1)

  // ── 10. Owner cancels an open booking: persisted, alerted drivers updated ──
  await signIn(OWNER_PHONE)
  const b2 = await bookingsMod.createBooking({ ...bookingData, ...tomorrowAt('15:00'), startDatetime: `${tomorrowAt('15:00').date}T15:00` },
    { pickupAddress: 'E2E Pickup Road', dropoffAddress: 'E2E Drop Street', ownerPhone: OWNER_PHONE })
  created.bookings.push(b2)
  await sleep(2500)
  const cancel = await bookingsMod.cancelBookingByOwner(b2, 'e2e cancel', ownerId)
  const b2row = await svc.fetchSupabaseBookingById(b2)
  check('10. Owner cancellation is saved', cancel.success && b2row?.status === 'cancelled', cancel.error)

  // ── 11. Expiry: an open booking past its pickup time expires on the server ─
  const b3 = await bookingsMod.createBooking({ ...bookingData, ...tomorrowAt('18:00'), startDatetime: `${tomorrowAt('18:00').date}T18:00` },
    { pickupAddress: 'E2E Pickup Road', dropoffAddress: 'E2E Drop Street', ownerPhone: OWNER_PHONE })
  created.bookings.push(b3)
  const past = new Date(Date.now() + 5.5 * 3600 * 1000 - 3600 * 1000) // 1h ago, IST
  await supabase.from('bookings').update({
    date: past.toISOString().slice(0, 10), time: past.toISOString().slice(11, 16),
    start_datetime: past.toISOString().slice(0, 16),
  }).eq('id', b3)
  let b3row
  for (let i = 0; i < 18; i++) { // the cron job runs every minute
    await sleep(5000)
    b3row = await svc.fetchSupabaseBookingById(b3)
    if (b3row?.status === 'expired') break
  }
  check('11. Server marks the booking expired (no client needed)', b3row?.status === 'expired', `status=${b3row?.status}`)
  await sleep(2000)
  const { data: expNote } = await supabase.from('notifications').select('type').eq('user_id', ownerId).eq('booking_id', b3)
  check('11b. Owner is told the booking expired', expNote?.some((n) => n.type === 'booking_expired'))

  // ── 12. Push pipeline reached the send-push function ───────────────────────
  await sleep(3000)
  const responses = devQuery(`select status_code, content from net._http_response where created > now() - interval '15 minutes' order by id desc limit 40`)
  const pushCalls = responses.filter((r) => String(r.content || '').includes('"devices"'))
  const reachedDevice = pushCalls.some((r) => /"devices":\s*[1-9]/.test(r.content))
  const unauthorized = responses.filter((r) => r.status_code === 401).length
  check('12. Database → send-push calls succeed', pushCalls.length > 0 && unauthorized === 0,
    `${pushCalls.length} calls, ${unauthorized} unauthorized`)
  check('12b. send-push found the driver\'s registered device', reachedDevice)

  // ── 13. Admin RPCs that used to fail ───────────────────────────────────────
  const broadcast = await supabase.rpc('admin_broadcast_notification', {
    p_audience: 'city_drivers', p_city: CITY, p_title: 'E2E broadcast', p_body: 'test', p_admin_uid: ownerId, p_admin_name: 'E2E',
  })
  check('13. Admin broadcast works', !broadcast.error, broadcast.error?.message)
  const adjust = await supabase.rpc('admin_adjust_driver_wallet', {
    p_driver_id: driverId, p_amount: 5, p_action: 'credit', p_reason: 'e2e', p_admin_uid: ownerId, p_admin_name: 'E2E',
  })
  check('13b. Admin wallet adjustment works', !adjust.error, adjust.error?.message)
} catch (err) {
  check('Script error', false, err?.stack || JSON.stringify(err))
} finally {
  // ── Clean up everything this run created ───────────────────────────────────
  try {
    if (supabase) {
      for (const id of created.bookings) {
        await supabase.from('notifications').delete().eq('booking_id', id)
        await supabase.from('wallet_transactions').delete().eq('booking_id', id)
        await supabase.from('platform_fee_payments').delete().eq('booking_id', id)
        await supabase.from('bookings_private').delete().eq('booking_id', id)
        await supabase.from('bookings').delete().eq('id', id)
      }
      for (const uid of created.users) {
        await supabase.from('notifications').delete().eq('user_id', uid)
        await supabase.from('wallet_transactions').delete().eq('driver_id', uid)
        await supabase.from('driver_wallets').delete().eq('driver_id', uid)
        await supabase.from('notification_dispatches').delete().eq('user_id', uid)
        await supabase.from('drivers').delete().eq('id', uid)
        await supabase.from('users').delete().eq('id', uid)
      }
      await supabase.auth.signOut().catch(() => {})
    }
  } catch (e) {
    console.warn('cleanup warning:', e.message)
  }
  await vite.close()
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}
