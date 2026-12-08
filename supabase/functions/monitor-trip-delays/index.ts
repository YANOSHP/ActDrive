// Supabase Edge Function: monitor-trip-delays
// Server-side delay monitoring triggered on schedule (or pg_cron)
// Flags started trips exceeding estimated_end_datetime and alerts upcoming ride owners

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-actdrive-secret',
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const expectedSecret = Deno.env.get('CRON_WEBHOOK_SECRET') || Deno.env.get('PUSH_WEBHOOK_SECRET') || ''
    const providedSecret = req.headers.get('x-actdrive-secret') || ''
    const authHeader = req.headers.get('authorization') || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

    const authorized =
      (expectedSecret && constantTimeEqual(providedSecret, expectedSecret)) ||
      (supabaseServiceKey && constantTimeEqual(bearer, supabaseServiceKey))

    if (!authorized) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Execute the database RPC check_and_alert_trip_delays
    const { data, error } = await supabase.rpc('check_and_alert_trip_delays')

    if (error) {
      console.error('Error checking trip delays:', error)
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const alertsCreated = data || []
    console.log(`[Trip Delay Monitor] Checked delays: ${alertsCreated.length} alert(s) dispatched`)

    return new Response(
      JSON.stringify({
        success: true,
        checkedAt: new Date().toISOString(),
        alerts: alertsCreated,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})

