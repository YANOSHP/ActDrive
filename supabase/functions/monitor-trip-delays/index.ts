// Supabase Edge Function: monitor-trip-delays
// Server-side delay monitoring triggered on schedule (or pg_cron)
// Flags started trips exceeding estimated_end_datetime and alerts upcoming ride owners

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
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

