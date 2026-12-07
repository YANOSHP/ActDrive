// End-to-end booking flow and access-control checks against the DEV Supabase project, using
// the app's own service code (loaded through Vite so '@/...' imports and .env.local work).
// No mocks: every step is a real request as a real signed-in user.
//
//   node scripts/e2e-booking-flow.mjs
//
// Uses Supabase test phone numbers on the dev project (fixed OTP, no SMS): its own owner and
// driver (…15, …16), plus the demo admin (…12), a second owner (…13) and a second driver (…14)
// as "other people" who must be refused. Works in its own city so no real driver is alerted,
// and deletes everything it created at the end (with privileged dev-only SQL).
import { createServer } from 'vite'
import { createClient } from '@supabase/supabase-js'
import { execFileSync } from 'node:child_process'
import { writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DEV_REF = 'zqqpiitiejpmqzzohdpy'
const OWNER_PHONE = '+919876543215'
const DRIVER_PHONE = '+919876543216'
const ADMIN_PHONE = '+919876543212'
const OTHER_OWNER_PHONE = '+919876543213'
const OTHER_DRIVER_PHONE = '+919876543214'
const TEST_OTP = '123456'
const CITY = 'e2e testville'
const PICKUP = { lat: 11.0168, lng: 76.9558 }
const DROP = { lat: 11.03, lng: 76.97 }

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
function check(name, ok, detail = '') {
  if (ok) passed++
  else failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** SQL on dev via the Supabase CLI. Read-only unless write=true (setup checks and cleanup only). */
function devSql(sql, write = false) {
  const file = join(tmpdir(), `e2e-${process.pid}-${Date.now()}.sql`)
  writeFileSync(file, sql)
  try {
    const out = execFileSync(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['--no-install', 'supabase', 'db', 'query', `--remote=${DEV_REF}`, write ? '--yes' : '--read-only',
        '-f', file, '--output-format', 'json'],
      { encoding: 'utf8', shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'ignore'] }
    )
    return JSON.parse(out).rows
  } finally {
    rmSync(file, { force: true })
  }
}

/** Deletes every row belonging to the E2E owner and driver (privileged SQL, dev only). */
function cleanupTestData() {
  const people = `(select id::text from auth.users where phone in ('${OWNER_PHONE.slice(1)}','${DRIVER_PHONE.slice(1)}'))`
  const rides = `(select id from public.bookings where owner_id in ${people})`
  devSql(`
    begin;
    delete from public.notifications where user_id in ${people} or data->>'driverId' in ${people} or booking_id in ${rides};
    delete from public.notification_dispatches where user_id in ${people} or booking_id in ${rides};
    delete from public.cancel_requests where booking_id in ${rides};
    delete from public.driver_locations where booking_id in ${rides};
    delete from public.booking_otps where booking_id in ${rides};
    delete from public.bookings_private where booking_id in ${rides};
    delete from public.wallet_transactions where driver_id in ${people};
    delete from public.platform_fee_payments where driver_id in ${people};
    delete from public.commission_payments where payer_id in ${people} or booking_id in ${rides};
    delete from public.bank_credits where sender = 'AD-E2EBNK';
    delete from public.bookings where id in ${rides};
    delete from public.driver_wallets where driver_id in ${people};
    delete from public.push_subscriptions where user_id in ${people};
    delete from public.audit_logs where target_uid in ${people};
    delete from public.drivers where id in ${people};
    delete from public.users where id in ${people};
    commit;
    select 1 as ok;`, true)
}

/** Local IST date and HH:MM, offset from now by the given hours. */
function istIn(hours) {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000 + hours * 3600 * 1000)
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) }
}
function tomorrowAt(hhmm) {
  return { date: istIn(24).date, time: hhmm }
}

const vite = await createServer({
  mode: 'development',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
})

cleanupTestData() // leftovers from an interrupted run
const runStart = new Date().toISOString()
const ids = { owner: null, driver: null, admin: null }
const createdBookings = []
let supabase
let driverClient
const uploaded = []

try {
  const cfg = await vite.ssrLoadModule('/src/config/supabase.ts')
  supabase = cfg.supabase
  const url = process.env.VITE_SUPABASE_URL || vite.config.env.VITE_SUPABASE_URL || ''
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || vite.config.env.VITE_SUPABASE_ANON_KEY || ''
  if (!url.includes(DEV_REF)) {
    throw new Error(`Refusing to run: .env.local points at ${url}, not the dev project ${DEV_REF}.`)
  }

  const bookingsMod = await vite.ssrLoadModule('/src/hooks/useBookings.ts')
  const svc = await vite.ssrLoadModule('/src/services/supabaseService.ts')

  // The app's own client switches between owner and driver; everyone else gets a separate client.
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
  async function separateClient(phone) {
    const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    if (!phone) return { client, id: null }
    await client.auth.signInWithOtp({ phone })
    const { data, error } = await client.auth.verifyOtp({ phone, token: TEST_OTP, type: 'sms' })
    if (error) throw new Error(`OTP verify failed for ${phone}: ${error.message}`)
    return { client, id: data.user.id }
  }

  const anon = (await separateClient(null)).client
  const admin = await separateClient(ADMIN_PHONE)
  ids.admin = admin.id
  const otherOwner = await separateClient(OTHER_OWNER_PHONE)
  const otherDriver = await separateClient(OTHER_DRIVER_PHONE)


  // ── 1. Owner registers ─────────────────────────────────────────────────────
  const ownerId = await signIn(OWNER_PHONE)
  ids.owner = ownerId
  await svc.saveSupabaseUser({
    uid: ownerId, name: 'E2E Owner', phone: OWNER_PHONE, role: 'owner', roles: ['owner'],
    city: CITY, address: 'E2E Street', profileCompleted: true,
  })
  const ownerRow = await svc.fetchSupabaseUser(ownerId)
  check('1. Owner registration is saved', ownerRow?.role === 'owner' && ownerRow?.name === 'E2E Owner')

  await supabase.from('users').update({ role: 'admin', roles: ['admin'], account_status: 'active' }).eq('id', ownerId)
  const afterEscalate = await svc.fetchSupabaseUser(ownerId)
  check('1b. An owner cannot make themselves admin', afterEscalate?.role === 'owner')

  // ── 2. Driver registers and submits; only an admin can approve ─────────────
  const driverId = await signIn(DRIVER_PHONE)
  ids.driver = driverId
  await svc.saveSupabaseUser({
    uid: driverId, name: 'E2E Driver', phone: DRIVER_PHONE, role: 'driver', roles: ['driver'], city: CITY,
  })
  await svc.saveSupabaseDriver(driverId, {
    uid: driverId, city: CITY, status: 'approved', approved: true, rating: 5,
    personal: { fullName: 'E2E Driver', city: CITY },
  })
  let { data: drv } = await supabase.from('drivers').select('approved, status').eq('id', driverId).maybeSingle()
  check('2. A driver cannot approve themselves', drv && drv.approved === false && drv.status === 'draft', JSON.stringify(drv))

  await supabase.from('drivers').update({ status: 'submitted' }).eq('id', driverId)
  await sleep(1500)
  const { data: adminNotes } = await admin.client.from('notifications').select('type, data')
    .eq('user_id', admin.id).eq('type', 'driver_submitted').gte('created_at', runStart)
  check('2b. Admin is notified of the driver application (by the server)',
    adminNotes?.some((n) => n.data?.driverId === driverId))

  const approve = await admin.client.from('drivers').update({ status: 'approved', approved: true }).eq('id', driverId).select('id')
  ;({ data: drv } = await supabase.from('drivers').select('approved, status').eq('id', driverId).maybeSingle())
  check('2c. Admin approves the driver', !approve.error && drv?.approved === true && drv?.status === 'approved', approve.error?.message)

  await svc.saveSupabaseDriver(driverId, { uid: driverId, status: 'draft', personal: { fullName: 'E2E Driver', city: CITY } })
  ;({ data: drv } = await supabase.from('drivers').select('approved, status').eq('id', driverId).maybeSingle())
  check('2d. Profile autosave keeps an approved driver approved', drv?.status === 'approved' && drv?.approved === true, JSON.stringify(drv))

  const sub = await supabase.rpc('save_push_subscription', {
    p_endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${driverId}`,
    p_p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    p_auth: 'tBHItJI5svbpez7KI4CCXg',
    p_user_agent: 'e2e-script',
  })
  const { data: hasSub } = await supabase.rpc('has_push_subscription')
  check('2e. Driver device registered for ride alerts', !sub.error && hasSub === true, sub.error?.message)

  // ── 3. Owner creates bookings; the server numbers them ─────────────────────
  await signIn(OWNER_PHONE)
  const { date, time } = tomorrowAt('10:30')
  const bookingData = {
    ownerId, ownerName: 'E2E Owner', city: CITY, tripType: 'local', subTripMode: 'one_way',
    durationDays: 1, durationHours: 4, days: 1,
    pickup: { address: 'E2E Pickup Road', lat: PICKUP.lat, lng: PICKUP.lng },
    drop: { address: 'E2E Drop Street', lat: DROP.lat, lng: DROP.lng },
    startDatetime: `${date}T${time}`, date, time,
    car: { name: 'Test Car', type: 'sedan', transmission: 'manual' },
    pickupArea: 'E2E Pickup Road', dropoffArea: 'E2E Drop Street',
    carType: 'sedan', transmission: 'manual', boardType: 'own_board',
    price: 1200, driverPay: 1000, notes: 'e2e test', status: 'booked', driverId: 'someone-else',
    paymentMode: 'mode_b_cash',
  }
  const privateDetails = { pickupAddress: 'E2E Pickup Road, Testville', dropoffAddress: 'E2E Drop Street', ownerPhone: OWNER_PHONE }
  const at = (hhmm) => ({ ...tomorrowAt(hhmm), startDatetime: `${tomorrowAt(hhmm).date}T${hhmm}` })

  const bookingId = await bookingsMod.createBooking(bookingData, privateDetails)
  createdBookings.push(bookingId)
  const saved = await svc.fetchSupabaseBookingById(bookingId)
  check('3. Booking is saved with a server-assigned number', /^\d+$/.test(bookingId) && saved?.status === 'open' && saved?.city === CITY, `#${bookingId}`)
  check('3b. The app cannot pre-set status or driver on a new booking', saved?.status === 'open' && !saved?.driverId)
  const priv = await svc.getSupabaseBookingPrivate(bookingId)
  check('3c. Private address is saved with the booking', priv?.pickupAddress === privateDetails.pickupAddress)

  const [p1, p2] = await Promise.all([
    bookingsMod.createBooking({ ...bookingData, ...at('16:00') }, privateDetails),
    bookingsMod.createBooking({ ...bookingData, ...at('16:05') }, privateDetails),
  ])
  createdBookings.push(p1, p2)
  check('3d. Two bookings made at the same moment get different numbers', p1 && p2 && p1 !== p2, `#${p1} #${p2}`)

  // ── 4. Eligible driver is alerted exactly once ─────────────────────────────
  await sleep(4000)
  await signIn(DRIVER_PHONE)
  const { data: alerts } = await supabase.from('notifications').select('id, type').eq('user_id', driverId).eq('booking_id', bookingId)
  check('4. Driver gets a "new ride" notification', alerts?.length === 1 && alerts[0].type === 'booking_created', String(alerts?.length))

  await signIn(OWNER_PHONE)
  await supabase.from('bookings').update({ notes: 'e2e test (edited)' }).eq('id', bookingId)
  await sleep(1500)
  await signIn(DRIVER_PHONE)
  const { data: alerts2 } = await supabase.from('notifications').select('id').eq('user_id', driverId).eq('booking_id', bookingId)
  check('4b. No duplicate alert when the booking is edited', alerts2?.length === 1)

  // ── Access control: outsiders see nothing ──────────────────────────────────
  const anonBookings = await anon.from('bookings').select('id')
  const anonUsers = await anon.from('users').select('id')
  const anonAdmin = await anon.rpc('admin_adjust_driver_wallet', {
    p_driver_id: driverId, p_amount: 1000, p_action: 'credit', p_reason: 'x', p_admin_uid: ids.admin, p_admin_name: 'x',
  })
  check('S1. Signed-out visitors cannot read bookings or users', (anonBookings.data?.length ?? 0) === 0 && (anonUsers.data?.length ?? 0) === 0)
  check('S1b. Signed-out visitors cannot call admin functions', Boolean(anonAdmin.error), anonAdmin.error?.message)

  const oo = await otherOwner.client.from('bookings').select('id').eq('id', bookingId)
  const ooUpd = await otherOwner.client.from('bookings').update({ price: 1 }).eq('id', bookingId).select('id')
  check('S2. Another owner cannot see or change this booking', (oo.data?.length ?? 0) === 0 && (ooUpd.data?.length ?? 0) === 0)
  const ooUser = await otherOwner.client.from('users').select('id').eq('id', ownerId)
  check('S2b. Another owner cannot read this owner\'s profile', (ooUser.data?.length ?? 0) === 0)

  const drvPriv = await supabase.from('bookings_private').select('booking_id').eq('booking_id', bookingId)
  const drvOtp = await supabase.from('booking_otps').select('booking_id').eq('booking_id', bookingId)
  check('S3. Before accepting, a driver cannot read the private address', (drvPriv.data?.length ?? 0) === 0)
  check('S3b. A driver can never read the ride OTPs', (drvOtp.data?.length ?? 0) === 0)

  // ── 5–6. Driver sees and accepts the ride ──────────────────────────────────
  const open = await svc.fetchSupabaseOpenBookings(undefined, driverId)
  check('5. Booking appears in the driver\'s available list', open.some((b) => b.id === bookingId))

  const accepted = await bookingsMod.acceptBooking(bookingId, { uid: driverId, name: 'E2E Driver', phone: DRIVER_PHONE })
  const afterAccept = await svc.fetchSupabaseBookingById(bookingId)
  check('6. Acceptance is persisted', accepted === true && afterAccept?.status === 'booked' && afterAccept?.driverId === driverId)
  const again = await otherDriver.client.rpc('accept_booking', {
    p_booking_id: bookingId, p_driver_id: otherDriver.id, p_driver_name: 'x', p_driver_phone: 'x',
  })
  check('6b. A second driver cannot take an accepted ride', Boolean(again.error), again.error?.message)
  const openAfter = await svc.fetchSupabaseOpenBookings(undefined, driverId)
  check('6c. Booking leaves the available list', !openAfter.some((b) => b.id === bookingId))
  const drvPriv2 = await svc.getSupabaseBookingPrivate(bookingId)
  check('6d. After accepting, the driver can read the pickup address', drvPriv2?.pickupAddress === privateDetails.pickupAddress)
  check('6e. The driver still cannot see the OTPs', !afterAccept?.startOtp && !afterAccept?.endOtp)

  await sleep(3000)
  await signIn(OWNER_PHONE)
  const { data: ownerNotes } = await supabase.from('notifications').select('type, message').eq('user_id', ownerId).eq('booking_id', bookingId)
  check('7. Owner is told the driver accepted, with contact', ownerNotes?.some((n) => n.type === 'driver_accepted' && n.message.includes(DRIVER_PHONE)),
    ownerNotes?.map((n) => n.type).join(','))
  const ownerView = await svc.fetchSupabaseBookingById(bookingId)
  check('7b. The owner can see the ride OTPs', /^\d{4}$/.test(ownerView?.startOtp || '') && /^\d{4}$/.test(ownerView?.endOtp || ''))

  // ── Driver cannot shortcut the ride ────────────────────────────────────────
  await signIn(DRIVER_PHONE)
  const jump = await supabase.from('bookings').update({ status: 'completed' }).eq('id', bookingId)
  const repriced = await supabase.from('bookings').update({ driver_pay: 99999 }).eq('id', bookingId)
  check('S4. A driver cannot mark a ride completed or change pay directly', Boolean(jump.error) && Boolean(repriced.error), jump.error?.message)
  const selfCredit = await supabase.from('wallet_transactions').insert({
    id: `e2e-credit-${Date.now()}`, driver_id: driverId, amount: 5000, type: 'credit', status: 'completed', reason: 'free money',
  })
  const feeRpc = await supabase.rpc('record_trip_platform_fee', { p_driver_id: driverId, p_booking_id: bookingId, p_fee_amount: 0 })
  check('S5. A driver cannot credit their own wallet or set their own fee', Boolean(selfCredit.error) && Boolean(feeRpc.error))

  // ── 8. Ride lifecycle: arrival → start OTP → complete OTP ───────────────────
  const far = await bookingsMod.confirmArrival(bookingId, PICKUP.lat + 0.01, PICKUP.lng, 10)
  check('8. Arrival is refused when the driver is ~1 km away', !far.success && /m from the pickup/.test(far.message || ''), far.message)
  const arrived = await bookingsMod.confirmArrival(bookingId, PICKUP.lat, PICKUP.lng, 10)
  check('8a. Driver arrival at the pickup is saved', arrived.success, arrived.message)

  const reqStart = await bookingsMod.requestStartOtp(bookingId, PICKUP.lat, PICKUP.lng, 10)
  await signIn(OWNER_PHONE)
  const forStart = await svc.fetchSupabaseBookingById(bookingId)
  const { data: otpNote } = await supabase.from('notifications').select('message').eq('user_id', ownerId)
    .eq('booking_id', bookingId).eq('type', 'start_otp_requested')
  check('8b. Owner is sent the Start OTP', reqStart.success && otpNote?.some((n) => n.message.includes(forStart?.startOtp)), reqStart.message)

  await signIn(DRIVER_PHONE)
  const wrong = await bookingsMod.verifyStartOtp(bookingId, forStart.startOtp === '1111' ? '2222' : '1111', PICKUP.lat, PICKUP.lng)
  check('8c. A wrong Start OTP is refused and counted', !wrong.success && /attempt/.test(wrong.message || ''), wrong.message)
  const startOk = await bookingsMod.verifyStartOtp(bookingId, forStart.startOtp, PICKUP.lat, PICKUP.lng)
  const started = await svc.fetchSupabaseBookingById(bookingId)
  check('8d. The right Start OTP starts the ride', startOk.success && started?.status === 'started', `${startOk.message || ''} status=${started?.status}`)

  const reqEnd = await bookingsMod.requestCompleteOtp(bookingId, DROP.lat, DROP.lng, 10)
  await signIn(OWNER_PHONE)
  const forEnd = await svc.fetchSupabaseBookingById(bookingId)
  await signIn(DRIVER_PHONE)
  const endOk = await bookingsMod.verifyCompleteRideOtp(bookingId, forEnd?.endOtp || '', { method: 'cash', amount: 1200 })
  const done = await svc.fetchSupabaseBookingById(bookingId)
  check('8e. The right End OTP completes the ride', reqEnd.success && endOk.success && done?.status === 'completed',
    `${reqEnd.message || ''} ${endOk.message || ''} status=${done?.status}`)

  // ── 9. Driver commission (server-side) and verification ────────────────────
  // This booking was made without an upfront owner payment, so the driver owes both shares.
  const driverComms = async (bid) =>
    (await supabase.from('commission_payments').select('*').eq('booking_id', bid).eq('payer_role', 'driver')).data || []
  const comms = await driverComms(bookingId)
  const comm = comms[0]
  check('9. Completing the ride creates the driver commission (owner did not pay upfront: 6% of ₹1000)',
    comms.length === 1 && Number(comm.commission_amount) === 60 && comm.includes_owner_share === true
      && Number(comm.amount_due) < 60 && Number(comm.amount_due) > 59 && endOk.platformFee === Number(comm.amount_due),
    JSON.stringify(comms))
  const endAgain = await bookingsMod.verifyCompleteRideOtp(bookingId, forEnd?.endOtp || '', { method: 'cash', amount: 1200 })
  check('9b. Completing twice does not double-charge', endAgain.success && (await driverComms(bookingId)).length === 1)

  const blocked = await supabase.rpc('accept_booking', { p_booking_id: p1, p_driver_id: driverId, p_driver_name: 'x', p_driver_phone: 'x' })
  check('9c. An unpaid commission blocks accepting the next ride (on the server)', /ActDrive commission/.test(blocked.error?.message || ''), blocked.error?.message)

  const fake = await supabase.rpc('submit_commission_payment', { p_payment_id: comm.id, p_utr: `GW_UPI_${Date.now()}` })
  check('9d. A made-up payment reference is refused', fake.data?.success === false, fake.data?.error || fake.error?.message)
  const notMine = await otherDriver.client.rpc('submit_commission_payment', { p_payment_id: comm.id, p_utr: '123456789012' })
  check('9d2. Another driver cannot report this payment', notMine.data?.success === false || Boolean(notMine.error))
  const utr = String(Date.now()).slice(-12).padStart(12, '7')
  const paid = await supabase.rpc('submit_commission_payment', { p_payment_id: comm.id, p_utr: utr })
  const { data: commAfter } = await supabase.from('commission_payments').select('status, utr').eq('id', comm.id).maybeSingle()
  check('9e. A UPI reference is submitted for verification', paid.data?.success && commAfter?.status === 'submitted' && commAfter?.utr === utr,
    paid.data?.error || paid.error?.message)
  const { data: clearance } = await supabase.rpc('driver_commission_due', { p_driver_id: driverId })
  check('9f. The driver can accept rides while the payment is checked', clearance?.ok === true, JSON.stringify(clearance))

  const ownerReview = await otherOwner.client.rpc('admin_review_commission_payment', { p_payment_id: comm.id, p_approve: true })
  check('9g. Only an admin can confirm a payment', Boolean(ownerReview.error))
  const review = await admin.client.rpc('admin_review_commission_payment', { p_payment_id: comm.id, p_approve: true })
  const { data: commFinal } = await supabase.from('commission_payments').select('status, verified_via').eq('id', comm.id).maybeSingle()
  check('9h. Admin confirms the payment; it is recorded as verified', review.data?.success && commFinal?.status === 'verified' && commFinal?.verified_via === 'admin',
    review.data?.error || review.error?.message)

  // ── 9i. Owner pays upfront: the booking waits until the bank alert matches ─
  const cfgRows = devSql(`select value->>'upiId' as upi from public.config where key = 'payments'`)
  const hadUpi = Boolean(cfgRows[0]?.upi)
  if (!hadUpi) {
    devSql(`update public.config set value = jsonb_set(value, '{upiId}', '"e2e-test@okhdfcbank"') where key = 'payments'; select 1 as ok;`, true)
  }
  try {
    await signIn(OWNER_PHONE)
    const p5 = await bookingsMod.createBooking({ ...bookingData, ...at('19:00'), commissionOption: 'owner_upfront' }, privateDetails)
    createdBookings.push(p5)
    const p5row = await svc.fetchSupabaseBookingById(p5)
    check('9i. An upfront booking waits for payment', p5row?.status === 'awaiting_payment' && p5row?.commissionOption === 'owner_upfront',
      `status=${p5row?.status}`)
    const { data: ownerComm } = await supabase.from('commission_payments').select('*').eq('booking_id', p5).eq('payer_role', 'owner').maybeSingle()
    check('9j. The owner is asked for 3% of ₹1000 with a unique paise amount',
      ownerComm?.status === 'pending' && Number(ownerComm.commission_amount) === 30 && Number(ownerComm.amount_due) < 30 && Number(ownerComm.amount_due) > 29,
      JSON.stringify(ownerComm))
    await supabase.from('bookings').update({ status: 'open' }).eq('id', p5)
    const forced = await svc.fetchSupabaseBookingById(p5)
    check('9k. The owner cannot open an unpaid booking to drivers themselves', forced?.status === 'awaiting_payment', `status=${forced?.status}`)

    await signIn(DRIVER_PHONE)
    const openUnpaid = await svc.fetchSupabaseOpenBookings(undefined, driverId)
    const takeUnpaid = await supabase.rpc('accept_booking', { p_booking_id: p5, p_driver_id: driverId, p_driver_name: 'x', p_driver_phone: 'x' })
    check('9l. Drivers cannot see or accept a booking until it is paid', !openUnpaid.some((b) => b.id === p5) && Boolean(takeUnpaid.error))

    // An alert from an unknown sender never verifies a payment by itself.
    const randomUtr = () => String(Math.floor(1e11 + Math.random() * 9e11))
    devSql(`select public.record_bank_credit(${ownerComm.amount_due}, '${randomUtr()}', now(), '+919800000000', 'e2e fake credit', 'sms', false) as r`, true)
    await signIn(OWNER_PHONE)
    const stillWaiting = await svc.fetchSupabaseBookingById(p5)
    check('9m. A look-alike SMS from an unknown sender does not confirm the booking', stillWaiting?.status === 'awaiting_payment')

    // The bank's real credit alert for exactly that amount confirms it.
    const res = devSql(`select public.record_bank_credit(${ownerComm.amount_due}, '${randomUtr()}', now(), 'AD-E2EBNK', 'e2e test credit', 'sms', true) as r`, true)
    const confirmed = await svc.fetchSupabaseBookingById(p5)
    const { data: ownerCommAfter } = await supabase.from('commission_payments').select('status, verified_via').eq('id', ownerComm.id).maybeSingle()
    check('9n. The bank alert verifies the payment and the booking goes to drivers',
      confirmed?.status === 'open' && ownerCommAfter?.status === 'verified' && ownerCommAfter?.verified_via === 'bank_alert',
      `${JSON.stringify(res)} status=${confirmed?.status}`)

    // The driver of an owner-paid booking owes only their own 3%.
    await signIn(DRIVER_PHONE)
    const took = await bookingsMod.acceptBooking(p5, { uid: driverId, name: 'E2E Driver', phone: DRIVER_PHONE })
    const dc = devSql(`select (c).commission_amount as amount, (c).includes_owner_share as with_owner
                       from (select public.create_driver_commission('${p5}') as c) x`, true)
    check('9o. When the owner paid upfront, the driver pays only 3%', took && Number(dc[0]?.amount) === 30 && dc[0]?.with_owner === false,
      JSON.stringify(dc))
    devSql(`update public.commission_payments set status = 'cancelled' where booking_id = '${p5}' and payer_role = 'driver';
            update public.bookings set status = 'cancelled' where id = '${p5}'; select 1 as ok;`, true)
  } finally {
    if (!hadUpi) {
      devSql(`update public.config set value = jsonb_set(value, '{upiId}', '""') where key = 'payments'; select 1 as ok;`, true)
    }
  }

  // ── Rating: computed on the server ─────────────────────────────────────────
  await signIn(OWNER_PHONE)
  await bookingsMod.rateDriver(bookingId, driverId, 4)
  const { data: rated } = await admin.client.from('drivers').select('rating, total_rides').eq('id', driverId).maybeSingle()
  check('10. Owner rating updates the driver\'s average and ride count', Number(rated?.rating) === 4 && Number(rated?.total_rides) === 1, JSON.stringify(rated))

  // ── 11. Cancellations ──────────────────────────────────────────────────────
  const cancel = await bookingsMod.cancelBookingByOwner(p2, 'e2e cancel', ownerId)
  const p2row = await svc.fetchSupabaseBookingById(p2)
  check('11. Owner cancellation is saved', cancel.success && p2row?.status === 'cancelled' && p2row?.cancelledBy === 'owner', cancel.error)

  await signIn(DRIVER_PHONE)
  const acc2 = await bookingsMod.acceptBooking(p1, { uid: driverId, name: 'E2E Driver', phone: DRIVER_PHONE })
  let directErr = ''
  try { await bookingsMod.driverDirectCancelBooking(p1, 'Vehicle breakdown at home', driverId) } catch (e) { directErr = e.message }
  const p1row = await svc.fetchSupabaseBookingById(p1)
  check('11b. Driver direct cancel (>5h before pickup) reopens the ride', acc2 && !directErr && p1row?.status === 'open', directErr)
  const reaccept = await supabase.rpc('accept_booking', { p_booking_id: p1, p_driver_id: driverId, p_driver_name: 'x', p_driver_phone: 'x' })
  check('11c. The driver who cancelled cannot take it again', Boolean(reaccept.error), reaccept.error?.message)

  await signIn(OWNER_PHONE)
  const soon = istIn(3)
  const p3 = await bookingsMod.createBooking({ ...bookingData, ...soon, startDatetime: `${soon.date}T${soon.time}` }, privateDetails)
  createdBookings.push(p3)
  await signIn(DRIVER_PHONE)
  await bookingsMod.acceptBooking(p3, { uid: driverId, name: 'E2E Driver', phone: DRIVER_PHONE })
  let lateErr = ''
  try { await bookingsMod.driverDirectCancelBooking(p3, 'Too late to cancel', driverId) } catch (e) { lateErr = e.message }
  const p3row = await svc.fetchSupabaseBookingById(p3)
  check('11d. Direct cancel within 5 hours is refused (needs owner approval)', /5 hours/.test(lateErr) && p3row?.status === 'booked', lateErr)

  // ── 12. Expiry on the server ───────────────────────────────────────────────
  await signIn(OWNER_PHONE)
  const p4 = await bookingsMod.createBooking({ ...bookingData, ...at('18:00') }, privateDetails)
  createdBookings.push(p4)
  const past = istIn(-1)
  await supabase.from('bookings').update({ date: past.date, time: past.time, start_datetime: `${past.date}T${past.time}` }).eq('id', p4)
  let p4row
  for (let i = 0; i < 18; i++) { // the cron job runs every minute
    await sleep(5000)
    p4row = await svc.fetchSupabaseBookingById(p4)
    if (p4row?.status === 'expired') break
  }
  check('12. Server marks the booking expired (no client needed)', p4row?.status === 'expired', `status=${p4row?.status}`)
  await sleep(2000)
  const { data: expNote } = await supabase.from('notifications').select('type').eq('user_id', ownerId).eq('booking_id', p4)
  check('12b. Owner is told the booking expired', expNote?.some((n) => n.type === 'booking_expired'))

  // ── 13. Push pipeline reached the send-push function ───────────────────────
  await sleep(3000)
  const responses = devSql(`select status_code, content from net._http_response where created > now() - interval '15 minutes' order by id desc limit 60`)
  const pushCalls = responses.filter((r) => String(r.content || '').includes('"devices"'))
  const reachedDevice = pushCalls.some((r) => /"devices":\s*[1-9]/.test(r.content))
  const unauthorized = responses.filter((r) => r.status_code === 401).length
  check('13. Database → send-push calls succeed', pushCalls.length > 0 && unauthorized === 0, `${pushCalls.length} calls, ${unauthorized} unauthorized`)
  check('13b. send-push found the driver\'s registered device', reachedDevice)

  // ── 14. Admin functions: admins only ───────────────────────────────────────
  const ownerAdjust = await supabase.rpc('admin_adjust_driver_wallet', {
    p_driver_id: driverId, p_amount: 5, p_action: 'credit', p_reason: 'e2e', p_admin_uid: ids.admin, p_admin_name: 'E2E',
  })
  check('14. An owner cannot use admin functions, even with an admin id', Boolean(ownerAdjust.error), ownerAdjust.error?.message)
  const broadcast = await admin.client.rpc('admin_broadcast_notification', {
    p_audience: 'city_drivers', p_city: CITY, p_title: 'E2E broadcast', p_body: 'test', p_admin_uid: 'spoofed', p_admin_name: 'E2E',
  })
  check('14b. Admin broadcast works', !broadcast.error, broadcast.error?.message)
  const adjust = await admin.client.rpc('admin_adjust_driver_wallet', {
    p_driver_id: driverId, p_amount: 5, p_action: 'credit', p_reason: 'e2e', p_admin_uid: 'spoofed', p_admin_name: 'E2E',
  })
  const { data: audit } = await admin.client.from('audit_logs').select('admin_uid').gte('timestamp', runStart).eq('target_uid', driverId)
  check('14c. Admin wallet adjustment works and is logged under the real admin', !adjust.error && audit?.some((a) => a.admin_uid === ids.admin),
    adjust.error?.message)

  // ── 15. Private document storage ───────────────────────────────────────────
  await signIn(DRIVER_PHONE)
  driverClient = supabase
  const png = new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' })
  const licencePath = `driver-docs/${driverId}/licence/e2e.png`
  const selfiePath = `driver-docs/${driverId}/selfie/e2e.png`
  const up1 = await supabase.storage.from('documents').upload(licencePath, png, { upsert: true })
  const up2 = await supabase.storage.from('documents').upload(selfiePath, png, { upsert: true })
  if (!up1.error) uploaded.push(licencePath)
  if (!up2.error) uploaded.push(selfiePath)
  const foreign = await supabase.storage.from('documents').upload(`driver-docs/${ownerId}/licence/e2e.png`, png, { upsert: true })
  check('15. A driver can upload their documents, but not into someone else\'s folder', !up1.error && !up2.error && Boolean(foreign.error),
    up1.error?.message || foreign.error?.message)

  const publicFetch = await fetch(`${url}/storage/v1/object/public/documents/${licencePath}`)
  check('15b. Documents are not publicly downloadable', publicFetch.status >= 400, `HTTP ${publicFetch.status}`)
  const anonSign = await anon.storage.from('documents').createSignedUrl(licencePath, 60)
  const strangerSign = await otherOwner.client.storage.from('documents').createSignedUrl(licencePath, 60)
  check('15c. Signed-out visitors and unrelated users cannot open a licence', Boolean(anonSign.error) && Boolean(strangerSign.error))

  await signIn(OWNER_PHONE)
  const ownerSelfie = await supabase.storage.from('documents').createSignedUrl(selfiePath, 60)
  const ownerLicence = await supabase.storage.from('documents').createSignedUrl(licencePath, 60)
  check('15d. The driver\'s owner can see their selfie, but not their licence', !ownerSelfie.error && Boolean(ownerLicence.error),
    ownerSelfie.error?.message)
  const adminLicence = await admin.client.storage.from('documents').createSignedUrl(licencePath, 60)
  check('15e. Admins can open driver documents', !adminLicence.error, adminLicence.error?.message)
} catch (err) {
  check('Script error', false, err?.stack || JSON.stringify(err))
} finally {
  // ── Clean up everything this run created (privileged, dev only) ────────────
  try {
    if (uploaded.length && driverClient) {
      const { data } = await driverClient.auth.getUser()
      if (data?.user?.id !== ids.driver) {
        await driverClient.auth.signOut().catch(() => {})
        await driverClient.auth.signInWithOtp({ phone: DRIVER_PHONE })
        await driverClient.auth.verifyOtp({ phone: DRIVER_PHONE, token: TEST_OTP, type: 'sms' })
      }
      await driverClient.storage.from('documents').remove(uploaded)
    }
  } catch (e) {
    console.warn('storage cleanup warning:', e.message)
  }
  try {
    cleanupTestData()
    await supabase?.auth.signOut().catch(() => {})
  } catch (e) {
    console.warn('cleanup warning:', e.message)
  }
  await vite.close()
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}
