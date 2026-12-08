// Supabase Edge Function: twilio-webhook
// Handles delivery status callbacks and incoming STOP/UNSUBSCRIBE replies

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function verifyTwilioSignature(
  req: Request,
  formData: FormData,
  authToken: string
): Promise<boolean> {
  const providedSig = req.headers.get('x-twilio-signature') || ''
  if (!providedSig || !authToken) return false

  // Reconstruct public URL (respecting proxy headers if present)
  const rawUrl = new URL(req.url)
  const proto = req.headers.get('x-forwarded-proto') || rawUrl.protocol.replace(':', '')
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || rawUrl.host
  const canonicalUrl = `${proto}://${host}${rawUrl.pathname}${rawUrl.search}`

  const entries: [string, string][] = []
  for (const [k, v] of formData.entries()) {
    entries.push([k, typeof v === 'string' ? v : ''])
  }
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

  const dataToSign = canonicalUrl + entries.map(([k, v]) => `${k}${v}`).join('')
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(authToken),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  )
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(dataToSign))
  const expectedSig = btoa(String.fromCharCode(...new Uint8Array(sigBuf)))
  return constantTimeEqual(providedSig, expectedSig)
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const twilioAuthToken = Deno.env.get('TWILIO_AUTH_TOKEN') || ''
    const webhookSecret = Deno.env.get('TWILIO_WEBHOOK_SECRET') || ''
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const formData = await req.formData()

    const providedSecret = req.headers.get('x-actdrive-secret') || ''
    const hasSecretBypass = Boolean(webhookSecret && constantTimeEqual(providedSecret, webhookSecret))
    if (!hasSecretBypass) {
      if (!twilioAuthToken || !(await verifyTwilioSignature(req, formData, twilioAuthToken))) {
        return new Response('Unauthorized', { status: 401 })
      }
    }

    const messageSid = formData.get('MessageSid')?.toString()
    const messageStatus = formData.get('MessageStatus')?.toString()
    const fromNumber = formData.get('From')?.toString() || ''
    const bodyText = (formData.get('Body')?.toString() || '').trim().toUpperCase()

    // 1. Handle STOP/UNSUBSCRIBE opt-outs
    if (['STOP', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'].includes(bodyText)) {
      const digits10 = fromNumber.replace(/\D/g, '').slice(-10)
      if (digits10.length === 10) {
        console.log(`Driver requested opt-out: ***${digits10.slice(-4)}`)

        await supabase
          .from('users')
          .update({ whatsapp_opt_in: false, sms_opt_in: false })
          .eq('phone', `+91${digits10}`)

        await supabase
          .from('drivers')
          .update({ whatsapp_opt_in: false, sms_opt_in: false })
          .eq('id', digits10)
      }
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
    return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
      headers: { 'Content-Type': 'text/xml' },
    })
  } catch (err: any) {
    console.error('Twilio Webhook error:', err)
    return new Response(err.message, { status: 500 })
  }
})
