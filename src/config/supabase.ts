import { createClient, SupabaseClient } from '@supabase/supabase-js'

const globalObj: any = typeof globalThis !== 'undefined' ? globalThis : {}
const env: any =
  typeof import.meta !== 'undefined' && (import.meta as any).env
    ? (import.meta as any).env
    : globalObj.process?.env || {}

const rawSupabaseUrl = (env.VITE_SUPABASE_URL || '').trim()
const cleanedUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '')
const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY || '').trim()

export const isSupabaseConfigured = Boolean(
  cleanedUrl &&
  supabaseAnonKey &&
  cleanedUrl.startsWith('http') &&
  !cleanedUrl.includes('your-project')
)

// Fallback URL and anon key for dummy client initialization when keys not yet set
const safeUrl = isSupabaseConfigured ? cleanedUrl : 'https://dummyproject.supabase.co'
const safeKey = isSupabaseConfigured ? supabaseAnonKey : 'dummy-anon-key'

export const supabase: SupabaseClient = createClient(safeUrl, safeKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
})
