// Follow this setup guide to integrate the Deno language server with your editor:
// https://deno.land/manual/getting_started/setup_your_environment
// This code runs in Supabase Edge Functions environment

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

interface PushPayload {
  userId?: string
  title: string
  body: string
  bookingId?: string
  url?: string
  data?: Record<string, unknown>
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const raw = await req.json()

    // Handle both direct invocation and Supabase database webhook payloads
    let payload: PushPayload
    if (raw.record && raw.type === 'INSERT') {
      // Database Webhook from public.notifications table
      payload = {
        userId: raw.record.user_id,
        title: raw.record.title,
        body: raw.record.message,
        bookingId: raw.record.booking_id,
        data: raw.record.data,
      }
    } else {
      payload = raw
    }

    const fcmServerKey = Deno.env.get('FCM_SERVER_KEY')
    if (!fcmServerKey) {
      console.warn('FCM_SERVER_KEY not set. Push notification logged only:', payload.title)
      return new Response(
        JSON.stringify({
          success: true,
          delivered: false,
          reason: 'FCM_SERVER_KEY not configured',
          payload,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Determine FCM topic or token target
    let targetTopic = ''
    if (payload.userId === 'all_drivers') {
      targetTopic = '/topics/all_drivers'
    } else if (payload.userId === 'all_owners') {
      targetTopic = '/topics/all_owners'
    } else if (payload.userId) {
      targetTopic = `/topics/user_${payload.userId}`
    }

    const fcmResponse = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `key=${fcmServerKey}`,
      },
      body: JSON.stringify({
        to: targetTopic,
        notification: {
          title: payload.title,
          body: payload.body,
          icon: '/favicon.ico',
        },
        data: {
          bookingId: payload.bookingId || '',
          url: payload.url || `/owner/booking/${payload.bookingId || ''}`,
          ...payload.data,
        },
      }),
    })

    const fcmResult = await fcmResponse.json()

    return new Response(
      JSON.stringify({ success: true, delivered: true, fcmResult }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

