import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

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

    let payload: PushPayload
    if (raw.record && raw.type === 'INSERT') {
      payload = {
        userId: raw.record.user_id,
        title: raw.record.title,
        body: raw.record.body || raw.record.message,
        bookingId: raw.record.booking_id,
        data: raw.record.data,
      }
    } else {
      payload = raw
    }

    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || ''
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || ''
    const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:support@actdrive.in'

    if (!vapidPublicKey || !vapidPrivateKey) {
      return new Response(
        JSON.stringify({
          success: true,
          delivered: 0,
          reason: 'VAPID keys not configured in Edge Function secrets',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    let query = supabase
      .from('users')
      .select('id, role, fcm_token')
      .not('fcm_token', 'is', null)

    if (payload.userId === 'all_drivers') {
      query = query.eq('role', 'driver')
    } else if (payload.userId === 'all_owners') {
      query = query.eq('role', 'owner')
    } else if (payload.userId && payload.userId !== 'all_users') {
      query = query.eq('id', payload.userId)
    }

    const { data: users, error } = await query
    if (error) throw error

    let delivered = 0
    let skipped = 0

    for (const u of users || []) {
      const rawToken = String(u.fcm_token || '').trim()
      if (!rawToken.startsWith('{')) {
        skipped++
        continue
      }

      try {
        const subscription = JSON.parse(rawToken)
        if (!subscription?.endpoint) {
          skipped++
          continue
        }

        const defaultUrl = payload.bookingId
          ? u.role === 'driver'
            ? `/ride/${payload.bookingId}`
            : `/booking/${payload.bookingId}`
          : '/'

        const pushBody = JSON.stringify({
          title: payload.title || 'ActDrive',
          body: payload.body || '',
          bookingId: payload.bookingId || '',
          url: payload.url || defaultUrl,
        })

        await webpush.sendNotification(subscription, pushBody)
        delivered++
      } catch (pushErr: any) {
        const statusCode = pushErr?.statusCode
        if (statusCode === 404 || statusCode === 410) {
          await supabase.from('users').update({ fcm_token: null }).eq('id', u.id)
        }
        skipped++
      }
    }

    return new Response(
      JSON.stringify({ success: true, delivered, skipped }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
