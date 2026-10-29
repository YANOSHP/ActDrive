// Supabase Edge Function: twilio-webhook
// Handles delivery status callbacks and incoming STOP/UNSUBSCRIBE replies

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

serve(async (req) => {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const formData = await req.formData()
    const messageSid = formData.get('MessageSid')?.toString()
    const messageStatus = formData.get('MessageStatus')?.toString()
    const fromNumber = formData.get('From')?.toString() || ''
    const bodyText = (formData.get('Body')?.toString() || '').trim().toUpperCase()

    // 1. Handle STOP/UNSUBSCRIBE opt-outs
    if (['STOP', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'].includes(bodyText)) {
      const cleanPhone = fromNumber.replace(/^whatsapp:/, '').replace(/^\+91/, '').trim()
      console.log(`Driver requested opt-out: ${cleanPhone}`)

      await supabase
        .from('users')
        .update({ whatsapp_opt_in: false, sms_opt_in: false })
        .ilike('phone', `%${cleanPhone}%`)

      await supabase
        .from('drivers')
        .update({ whatsapp_opt_in: false, sms_opt_in: false })
        .eq('id', cleanPhone)
    }

    // 2. Handle Status Callback updates (delivered, failed, undelivered)
    if (messageSid && messageStatus) {
      const dbStatus =
        messageStatus === 'delivered'
          ? 'delivered'
          : ['failed', 'undelivered'].includes(messageStatus)
          ? 'failed'
          : 'sent'

      await supabase
        .from('booking_notifications')
        .update({ status: dbStatus })
        .eq('provider_message_id', messageSid)
    }

    // Return TwiML empty response
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
      {
        headers: { 'Content-Type': 'text/xml' },
      }
    )
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }
})

