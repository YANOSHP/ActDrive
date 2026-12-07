// Supabase Edge Function: bank-credit-webhook
//
// Receives ActDrive's bank credit alerts and verifies commission payments with them. Point an
// SMS-forwarding app on the phone that gets the bank's SMS (or an email forwarder for the bank's
// alert emails) at:
//
//   POST https://<project>.supabase.co/functions/v1/bank-credit-webhook?key=<BANK_WEBHOOK_SECRET>
//
// Body: JSON or form data with the message text (text | message | body | msg | content) and the
// sender (from | sender | address | phone). The key can also go in an x-webhook-secret header.
//
// Secrets:
//   BANK_WEBHOOK_SECRET   required; a long random string
//   BANK_TRUSTED_SENDERS  comma-separated bank SMS sender IDs and/or alert email addresses,
//                         e.g. "HDFCBK,HDFCBN,alerts@hdfcbank.net". Alerts from anyone else are
//                         stored for an admin but never verify a payment by themselves.
//   BANK_ACCOUNT_LAST4    optional; when set, an alert must name this account to be trusted.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isTrustedSender, parseBankCredit } from '../_shared/bankCredit.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function pick(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === 'string' && v.trim()) return v.trim()
    if (typeof v === 'number') return String(v)
  }
  return ''
}

// Forwarders send epoch milliseconds, epoch seconds or ISO text; anything odd means "now".
function parseTime(raw: string): string {
  if (!raw) return new Date().toISOString()
  const n = Number(raw)
  const d = Number.isFinite(n) ? new Date(n > 1e12 ? n : n * 1000) : new Date(raw)
  const t = d.getTime()
  const now = Date.now()
  if (!Number.isFinite(t) || t > now + 5 * 60_000 || t < now - 3 * 24 * 3600_000) return new Date().toISOString()
  return d.toISOString()
}

serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })

  const secret = Deno.env.get('BANK_WEBHOOK_SECRET') || ''
  const url = new URL(req.url)
  const given = req.headers.get('x-webhook-secret') || url.searchParams.get('key') || ''
  if (!secret || !sameSecret(given, secret)) return json(401, { error: 'unauthorized' })

  let payload: Record<string, unknown> = {}
  const type = req.headers.get('content-type') || ''
  try {
    if (type.includes('application/json')) {
      payload = await req.json()
    } else if (type.includes('form')) {
      payload = Object.fromEntries((await req.formData()).entries())
    } else {
      payload = { text: await req.text() }
    }
  } catch {
    return json(400, { error: 'unreadable body' })
  }

  const text = pick(payload, ['text', 'message', 'body', 'msg', 'content', 'sms'])
  const sender = pick(payload, ['from', 'sender', 'address', 'phone', 'source_number'])
  const when = parseTime(pick(payload, ['receivedStamp', 'received_at', 'timestamp', 'sentStamp', 'date', 'time']))
  const source = pick(payload, ['channel', 'source']) === 'email' || sender.includes('@') ? 'email' : 'sms'

  const credit = parseBankCredit(text)
  if (!credit) return json(200, { ok: true, ignored: 'not a UPI credit alert' })

  const trustedSenders = (Deno.env.get('BANK_TRUSTED_SENDERS') || '').split(',')
  const last4 = (Deno.env.get('BANK_ACCOUNT_LAST4') || '').trim()
  const accountOk = !last4 || (credit.accountHint !== null && last4.endsWith(credit.accountHint.slice(-Math.min(4, credit.accountHint.length))))
  const trusted = isTrustedSender(sender, trustedSenders) && accountOk

  const supabase = createClient(Deno.env.get('SUPABASE_URL') || '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '')
  const { data, error } = await supabase.rpc('record_bank_credit', {
    p_amount: credit.amount,
    p_utr: credit.utr,
    p_credited_at: when,
    p_sender: sender || null,
    p_raw_text: text,
    p_source: source,
    p_trusted: trusted,
  })
  if (error) {
    console.error('record_bank_credit failed:', error.message)
    return json(500, { error: 'could not record the credit' })
  }

  // The forwarder only needs a 2xx; the details help when testing the setup.
  return json(200, { ok: true, trusted, amount: credit.amount, utr: credit.utr, result: data })
})
