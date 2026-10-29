/**
 * CLI script to quickly check Supabase tables and rows
 * Run with: npm run db:check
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
  // Ignore file read error if env vars already in process.env
}

supabaseUrl = (supabaseUrl || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
supabaseKey = (supabaseKey || process.env.VITE_SUPABASE_ANON_KEY || '').trim()

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.local')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

const tables = [
  'users',
  'drivers',
  'bookings',
  'bookings_private',
  'config',
  'audit_logs',
  'notifications',
  'cancel_requests',
]

async function checkDatabase() {
  console.log('\n=============================================')
  console.log('🔍 Checking Supabase Database Tables')
  console.log('Project URL:', supabaseUrl)
  console.log('=============================================\n')

  let missingTables = 0

  for (const table of tables) {
    const { data, error, count } = await supabase
      .from(table)
      .select('*', { count: 'exact' })
      .limit(5)

    if (error) {
      if (error.code === 'PGRST205' || error.message.includes('Could not find')) {
        console.log(`❌ Table '${table}' NOT FOUND in Supabase schema yet.`)
        missingTables++
      } else {
        console.log(`⚠️ Table '${table}' returned error:`, error.message)
      }
    } else {
      console.log(`✅ Table '${table}' exists! (${count ?? (data ? data.length : 0)} rows found)`)
      if (data && data.length > 0) {
        console.log(`   Sample preview:`, data.map(d => d.id || d.key || d.name || 'row').join(', '))
      }
    }
  }

  console.log('\n---------------------------------------------')
  if (missingTables > 0) {
    console.log('💡 ACTION REQUIRED:')
    console.log('You need to run the SQL schema in Supabase once to create these tables:')
    console.log('1. Open: https://supabase.com/dashboard/project/zqqpiitiejpmqzzohdpy/sql/new')
    console.log('2. Paste the contents of supabase/schema.sql')
    console.log('3. Click the green "Run" button')
  } else {
    console.log('🎉 All tables are active and ready in your Supabase project!')
  }
  console.log('=============================================\n')
}

checkDatabase()
