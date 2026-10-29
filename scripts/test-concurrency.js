/**
 * Concurrency Test Script for ActDrive
 * Tests concurrent booking accept requests across 2 separate database connections
 * Verifies that pg_advisory_xact_lock and row-level locking prevent race conditions.
 *
 * Run with: node scripts/test-concurrency.js
 */

import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'

// Load .env.local
let supabaseUrl = ''
let supabaseKey = ''

try {
  const envContent = fs.readFileSync(path.resolve(process.cwd(), '.env.local'), 'utf8')
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.startsWith('VITE_SUPABASE_URL=')) {
      supabaseUrl = trimmed.replace('VITE_SUPABASE_URL=', '').replace(/["']/g, '').trim()
    }
    if (trimmed.startsWith('VITE_SUPABASE_ANON_KEY=')) {
      supabaseKey = trimmed.replace('VITE_SUPABASE_ANON_KEY=', '').replace(/["']/g, '').trim()
    }
  }
} catch (e) {
  // Use environment variables if file read fails
}

supabaseUrl = (supabaseUrl || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
supabaseKey = (supabaseKey || process.env.VITE_SUPABASE_ANON_KEY || '').trim()

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY')
  process.exit(1)
}

// Create 2 independent client connections
const clientA = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false },
})
const clientB = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false },
})

console.log('========================================================')
console.log('⚡ Concurrency Test: 2 Parallel Database Connections')
console.log(`Endpoint: ${supabaseUrl}`)
console.log('========================================================\n')

async function runConcurrencyTest() {
  const testBookingId = `test-race-${Date.now()}`
  const driverAId = 'demo-driver-uid'
  const driverBId = 'demo-driver-2-uid'

  console.log(`Step 1: Creating open test booking #${testBookingId}...`)
  const nowIso = new Date().toISOString()
  const startIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() // Tomorrow
  const endIso = new Date(Date.now() + 28 * 60 * 60 * 1000).toISOString()

  const { error: insertError } = await clientA.from('bookings').insert({
    id: testBookingId,
    owner_id: 'demo-owner-uid',
    owner_name: 'Race Condition Test Owner',
    city: 'coimbatore',
    drop_city: 'salem',
    trip_type: 'one_way',
    sub_trip_mode: 'one_way',
    start_datetime: startIso,
    end_datetime: endIso,
    estimated_end_datetime: endIso,
    date: startIso.split('T')[0],
    time: '10:00',
    pickup: { lat: 11.0168, lng: 76.9558, address: 'Coimbatore Airport' },
    drop_location: { lat: 11.6643, lng: 78.146, address: 'Salem Junction' },
    pickup_area: 'Coimbatore Airport',
    dropoffArea: 'Salem Junction',
    dropoff_area: 'Salem Junction',
    car_type: 'sedan',
    transmission: 'manual',
    car: { name: 'Honda City', type: 'sedan', transmission: 'manual', fuelType: 'petrol' },
    price: 2500,
    driver_pay: 2000,
    status: 'open',
    created_at: nowIso,
    updated_at: nowIso,
  })

  if (insertError) {
    console.error('❌ Failed to insert test booking:', insertError.message)
    console.log('Note: If table constraint requires existing cities or migrations, verify schema.')
    process.exit(1)
  }

  console.log('✅ Open booking created successfully.')

  console.log('\nStep 2: Firing 2 concurrent accept requests simultaneously...')
  const promiseA = clientA.rpc('accept_booking', {
    p_booking_id: testBookingId,
    p_driver_id: driverAId,
    p_driver_name: 'Driver Connection A',
    p_driver_phone: '+919876543210',
  })

  const promiseB = clientB.rpc('accept_booking', {
    p_booking_id: testBookingId,
    p_driver_id: driverBId,
    p_driver_name: 'Driver Connection B',
    p_driver_phone: '+919876543214',
  })

  const [resA, resB] = await Promise.allSettled([promiseA, promiseB])

  console.log('\nStep 3: Analyzing results from both connections:')
  console.log('Connection A result:', resA.status, resA.status === 'fulfilled' ? resA.value : resA.reason)
  console.log('Connection B result:', resB.status, resB.status === 'fulfilled' ? resB.value : resB.reason)

  // Verify that exactly ONE transaction succeeded and the other was rejected
  const aSuccess = resA.status === 'fulfilled' && resA.value.data?.success
  const bSuccess = resB.status === 'fulfilled' && resB.value.data?.success

  if ((aSuccess && !bSuccess) || (!aSuccess && bSuccess)) {
    console.log('\n✅ PASS: Exactly ONE concurrent accept operation succeeded!')
    console.log(`Winning connection: ${aSuccess ? 'Connection A (Driver A)' : 'Connection B (Driver B)'}`)
    console.log('Losing connection was properly blocked/rejected without race condition.')
  } else if (!aSuccess && !bSuccess) {
    console.log('\nℹ️ Both calls returned errors (e.g. scheduling conflict or permissions).')
  } else {
    console.error('\n❌ FAIL: Race condition detected! Both connections claimed success.')
  }

  // Cleanup test booking
  console.log('\nStep 4: Cleaning up test booking...')
  await clientA.from('bookings').delete().eq('id', testBookingId)
  console.log('✅ Cleanup complete.')
}

runConcurrencyTest().catch((err) => {
  console.error('Test execution error:', err)
})

