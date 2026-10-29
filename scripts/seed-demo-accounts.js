import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'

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
} catch (e) {}

supabaseUrl = (supabaseUrl || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
supabaseKey = (supabaseKey || process.env.VITE_SUPABASE_ANON_KEY || '').trim()

const supabase = createClient(supabaseUrl, supabaseKey)

async function seed() {
  console.log('🌱 Seeding Additional Demo Accounts...')

  // Demo Owner 2
  const { data: o2, error: o2Err } = await supabase.from('users').upsert({
    id: 'demo-owner-2-uid',
    name: 'Priya Sundaram',
    phone: '+919876543213',
    email: 'owner2@actdrive.com',
    role: 'owner',
    roles: ['owner'],
    city: 'Coimbatore',
    state: 'Tamil Nadu',
  }).select()

  if (o2Err) console.error('Error seeding Owner 2:', o2Err)
  else console.log('✅ Demo Owner 2 seeded:', o2[0]?.id, o2[0]?.name)

  // Demo Driver 2 user
  const { data: d2, error: d2Err } = await supabase.from('users').upsert({
    id: 'demo-driver-2-uid',
    name: 'Karthik Raja',
    phone: '+919876543214',
    email: 'driver2@actdrive.com',
    role: 'driver',
    roles: ['driver'],
    city: 'Coimbatore',
    state: 'Tamil Nadu',
  }).select()

  if (d2Err) console.error('Error seeding Driver 2 user:', d2Err)
  else console.log('✅ Demo Driver 2 user seeded:', d2[0]?.id, d2[0]?.name)

  // Demo Driver 2 profile
  const { data: dp2, error: dp2Err } = await supabase.from('drivers').upsert({
    id: 'demo-driver-2-uid',
    user_id: 'demo-driver-2-uid',
    status: 'approved',
    approved: true,
    online: true,
    rating: 4.95,
    total_rides: 14,
    licence_number: 'TN3820230098765',
  }).select()

  if (dp2Err) console.error('Error seeding Driver 2 profile:', dp2Err)
  else console.log('✅ Demo Driver 2 driver profile seeded:', dp2[0]?.id)
}

seed()

