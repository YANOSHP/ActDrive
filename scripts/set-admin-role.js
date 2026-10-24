/**
 * Supabase Script to grant/revoke admin role to a user.
 * Usage:
 *   node scripts/set-admin-role.js <USER_ID_OR_PHONE_OR_EMAIL> [true|false]
 */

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
} catch (e) {
  // Ignore
}

supabaseUrl = (supabaseUrl || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
supabaseKey = (supabaseKey || process.env.VITE_SUPABASE_ANON_KEY || '').trim()

if (!supabaseUrl || !supabaseKey) {
  console.error('Error: VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY missing in .env.local')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

const target = process.argv[2]
const shouldBeAdmin = process.argv[3] !== 'false'

if (!target) {
  console.error('Error: Please provide a target user ID, Phone number, or Email')
  console.error('Usage: node scripts/set-admin-role.js <ID_OR_PHONE_OR_EMAIL> [true|false]')
  process.exit(1)
}

async function run() {
  try {
    let query = supabase.from('users').select('*')
    if (target.includes('@')) {
      query = query.eq('email', target)
    } else if (target.startsWith('+')) {
      query = query.eq('phone', target)
    } else {
      query = query.eq('id', target)
    }

    const { data: users, error: findError } = await query
    if (findError) throw findError
    if (!users || users.length === 0) {
      console.error(`User '${target}' not found in public.users table.`)
      process.exit(1)
    }

    const user = users[0]
    const newRole = shouldBeAdmin ? 'admin' : 'owner'
    const newRoles = shouldBeAdmin ? ['admin', 'owner'] : ['owner']

    const { error: updateError } = await supabase
      .from('users')
      .update({
        role: newRole,
        roles: newRoles,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)

    if (updateError) throw updateError

    await supabase.from('audit_logs').insert({
      admin_uid: 'cli-script',
      admin_name_or_email: 'CLI Script',
      action: shouldBeAdmin ? 'GRANT_ADMIN_ROLE' : 'REVOKE_ADMIN_ROLE',
      target_uid: user.id,
      details: { targetPhone: user.phone, targetEmail: user.email },
      timestamp: new Date().toISOString(),
    })

    console.log(`Successfully updated user ${user.id} (${user.phone || user.email}) to role: '${newRole}'`)
  } catch (err) {
    console.error('Failed to set admin role:', err.message || err)
    process.exit(1)
  }
}

run()
