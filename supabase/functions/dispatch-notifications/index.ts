// Supabase Edge Function: dispatch-notifications
// Dispatches notifications to drivers via Twilio (WhatsApp & SMS)
// Follows strict privacy guidelines: never logs owner phone or private full address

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
    const expectedSecret = Deno.env.get('DISPATCH_WEBHOOK_SECRET') || Deno.env.get('PUSH_WEBHOOK_SECRET') || ''
    const providedSecret = req.headers.get('x-actdrive-secret') || ''
    const authHeader = req.headers.get('authorization') || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    let authorized =
      (expectedSecret && constantTimeEqual(providedSecret, expectedSecret)) ||
      (supabaseServiceKey && constantTimeEqual(bearer, supabaseServiceKey))

    if (!authorized && bearer) {
      const { data: userData } = await supabase.auth.getUser(bearer)
      authorized = Boolean(userData?.user?.id)
    }

    if (!authorized) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { to, channel, body, bookingId, driverId, round } = await req.json()

    if (!to || !channel || !body) {
      return new Response(JSON.stringify({ error: 'Missing to, channel, or body' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID')
    const authToken = Deno.env.get('TWILIO_AUTH_TOKEN')
    const whatsappFrom = Deno.env.get('TWILIO_WHATSAPP_FROM') || 'whatsapp:+14155238886'
    const smsFrom = Deno.env.get('TWILIO_SMS_FROM') || '+14155238886'
    const notifyMode = Deno.env.get('NOTIFY_MODE') || 'sandbox'

    // Format phone numbers
    let formattedTo = to.trim()
    if (!formattedTo.startsWith('+')) {
      formattedTo = '+91' + formattedTo.replace(/^0+/, '')
    }

    let fromNumber = smsFrom
    let toNumber = formattedTo

    if (channel === 'whatsapp') {
      fromNumber = whatsappFrom.startsWith('whatsapp:') ? whatsappFrom : `whatsapp:${whatsappFrom}`
      toNumber = `whatsapp:${formattedTo}`
    }

    if (!accountSid || !authToken) {
      // Mock / Dry run mode when credentials are not configured yet
      console.log(`[Twilio Mock ${channel}] To: ${toNumber}, Body: ${body}`)

      if (bookingId && driverId && round) {
        await supabase.from('booking_notifications').upsert({
          booking_id: bookingId,
          driver_id: driverId,
          round: Number(round),
          channel,
          status: 'sent',
          provider_message_id: `mock-${Date.now()}`,
          created_at: new Date().toISOString(),
        })
      }

      return new Response(
        JSON.stringify({ success: true, sid: `mock-${Date.now()}`, mode: notifyMode }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Call Twilio REST API
    const twilioEndpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`
    const params = new URLSearchParams()
    params.append('From', fromNumber)
    params.append('To', toNumber)
    params.append('Body', body)

    const basicAuth = btoa(`${accountSid}:${authToken}`)
    const response = await fetch(twilioEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    })

    const twilioData = await response.json()

    if (!response.ok) {
      console.error('Twilio API error:', twilioData)
      if (bookingId && driverId && round) {
        await supabase.from('booking_notifications').upsert({
          booking_id: bookingId,
          driver_id: driverId,
          round: Number(round),
          channel,
          status: 'failed',
          error: twilioData.message || 'Twilio send error',
          created_at: new Date().toISOString(),
        })
      }

      return new Response(
        JSON.stringify({ error: twilioData.message || 'Failed to send notification' }),
        { status: response.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Record sent notification in booking_notifications table
    if (bookingId && driverId && round) {
      await supabase.from('booking_notifications').upsert({
        booking_id: bookingId,
        driver_id: driverId,
        round: Number(round),
        channel,
        status: 'sent',
        provider_message_id: twilioData.sid,
        created_at: new Date().toISOString(),
      })
    }

    return new Response(
      JSON.stringify({ success: true, sid: twilioData.sid, status: twilioData.status }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})

