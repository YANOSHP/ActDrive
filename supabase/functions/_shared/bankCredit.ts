// Reads a bank's UPI credit alert (SMS or email text) into an amount and a UPI reference.
// Plain TypeScript with no runtime APIs, so the Edge Function and the Node tests share it.
//
// Indian bank alerts differ in wording but share the parts we need:
//   HDFC   "Money Received - INR 45.17 in your HDFC Bank A/c xx1234 ... (UPI 434512345678)"
//   SBI    "Dear UPI user A/C X1234 credited by 45.17 on date 07Dec26 trf from NAME Refno 434512345678 -SBI"
//          "Dear SBI UPI User, ur A/cX1234 credited by Rs45.17 on 07Dec26 by (Ref no 434512345678)"
//   ICICI  "Account XX234 credited:Rs. 45.17 on 07-Dec-26. Info UPI-434512345678-NAME. Available Balance is Rs. 1,234.00"
//   Axis   "INR 45.17 credited to A/c no. XX1234 ... Info- UPI/P2A/434512345678/NAME"
//   Kotak  "Received Rs.45.17 in your Kotak Bank A/c X1234 from abc@okhdfc on 07-12-26.UPI Ref:434512345678"

export interface BankCredit {
  amount: number
  utr: string | null
  accountHint: string | null
}

const CREDIT_WORDS = /\b(credited|received|deposited|credit of|cr\.?\s+(?:rs|inr))/i
const DEBIT_WORDS = /\b(debited|debit of|withdrawn|spent|paid to|sent to|dr\.?\s+(?:rs|inr))\b/i
const NOT_A_PAYMENT = /\b(otp|one time password|request(?:ed)? money|collect request|will be (?:credited|debited)|due on|failed|reversed)\b/i
const AMOUNT = /(?:rs\.?|inr|₹)\s*:?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi
// SBI leaves out the currency: "A/C X1234 credited by 45.17 on date 07Dec26".
const BARE_CREDIT_AMOUNT = /\bcredited\s+(?:by|with|for)\s*:?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?![0-9])/i
const BALANCE_BEFORE = /(bal(?:ance)?|avl\.?|available|limit)\W*(?:is\W*)?$/i
const UTR_AFTER_WORD = /(?:utr|rrn|ref(?:erence)?(?:\s*no)?|refno|upi(?:\s*ref)?)\s*(?:no\.?|number|id)?\s*[:.\-/]?\s*(?:[a-z0-9]{1,4}\/)*([0-9]{12})(?![0-9])/i
const ANY_12_DIGITS = /(?<![0-9])([0-9]{12})(?![0-9])/g
const ACCOUNT = /a\/?c(?:count)?\s*(?:no\.?)?\s*[x*]+\s*([0-9]{3,6})/i

/** The credited amount and UPI reference from an alert, or null if it isn't a UPI credit. */
export function parseBankCredit(text: string): BankCredit | null {
  const body = (text || '').replace(/\s+/g, ' ').trim()
  if (!body || !CREDIT_WORDS.test(body) || DEBIT_WORDS.test(body) || NOT_A_PAYMENT.test(body)) {
    return null
  }

  let amount: number | null = null
  for (const m of body.matchAll(AMOUNT)) {
    const before = body.slice(Math.max(0, (m.index ?? 0) - 25), m.index ?? 0)
    if (BALANCE_BEFORE.test(before)) continue
    const value = Number(m[1].replace(/,/g, ''))
    if (Number.isFinite(value) && value > 0) {
      amount = Math.round(value * 100) / 100
      break
    }
  }
  if (amount === null) {
    const bare = body.match(BARE_CREDIT_AMOUNT)
    const value = bare ? Number(bare[1].replace(/,/g, '')) : NaN
    if (Number.isFinite(value) && value > 0) amount = Math.round(value * 100) / 100
  }
  if (amount === null) return null

  let utr: string | null = body.match(UTR_AFTER_WORD)?.[1] ?? null
  if (!utr) {
    const all = [...body.matchAll(ANY_12_DIGITS)].map((m) => m[1])
    utr = all.length === 1 ? all[0] : null
  }

  return { amount, utr, accountHint: body.match(ACCOUNT)?.[1] ?? null }
}

/**
 * Whether an alert's sender is one of the bank sender IDs ActDrive trusts, e.g. "HDFCBK" matches
 * "AD-HDFCBK" and "VM-HDFCBK-S". Ordinary phone numbers are never trusted: anyone can send an
 * SMS that looks like a bank alert, but only the bank can send from its registered sender ID.
 */
export function isTrustedSender(sender: string | null | undefined, trusted: string[]): boolean {
  const s = (sender || '').toUpperCase().replace(/[^A-Z0-9@.-]/g, '')
  if (!s || /^\+?[0-9]{6,}$/.test(s)) return false
  return trusted
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean)
    // An email address must end the sender ("HDFC Bank <alerts@hdfcbank.net>" is reduced to
    // "HDFCBANKALERTS@HDFCBANK.NET"); an SMS header must be one of its dash-separated parts.
    .some((t) => (t.includes('@') ? s.endsWith(t) : s.split(/[-.]/).includes(t)))
}
