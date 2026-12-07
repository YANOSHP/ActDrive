import { supabase, isSupabaseConfigured } from '@/config/supabase'
import { compressImageFile } from '@/lib/imageCompressor'
import { normalizeUtr } from '@/lib/commission'
import type { BankCreditAlert, CommissionPayment, PaymentSettings } from '@/types'

// Commission payments go straight to ActDrive's bank account over UPI. Creating, verifying and
// rejecting them happens in the database; the app only reads them and reports payments.

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  upiId: '',
  payeeName: 'ActDrive',
  qrImageUrl: '',
  ownerCommissionPercent: 3,
  driverCommissionPercent: 3,
  paymentWindowMinutes: 15,
}

function requireSupabase() {
  if (!isSupabaseConfigured) {
    throw new Error('Payments need the ActDrive server. Please check your connection settings.')
  }
}

export function mapCommissionPayment(row: any): CommissionPayment {
  return {
    id: row.id,
    bookingId: row.booking_id,
    payerId: row.payer_id,
    payerRole: row.payer_role,
    baseFare: Number(row.base_fare ?? 0),
    commissionPercent: Number(row.commission_percent ?? 0),
    commissionAmount: Number(row.commission_amount ?? 0),
    amountDue: Number(row.amount_due ?? 0),
    includesOwnerShare: Boolean(row.includes_owner_share),
    status: row.status,
    utr: row.utr || undefined,
    proofPath: row.proof_path || undefined,
    submittedAt: row.submitted_at || undefined,
    expiresAt: row.expires_at || undefined,
    verifiedAt: row.verified_at || undefined,
    verifiedVia: row.verified_via || undefined,
    rejectionReason: row.rejection_reason || undefined,
    adminNote: row.admin_note || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at || undefined,
  }
}

function mapBankCredit(row: any): BankCreditAlert {
  return {
    id: row.id,
    amount: Number(row.amount ?? 0),
    utr: row.utr || undefined,
    creditedAt: row.credited_at,
    sender: row.sender || undefined,
    source: row.source,
    trusted: Boolean(row.trusted),
    rawText: row.raw_text || undefined,
    status: row.status,
    paymentId: row.payment_id || undefined,
    note: row.note || undefined,
    createdAt: row.created_at,
  }
}

// ─── Settings ─────────────────────────────────────────────────────────────────────────────

export async function getPaymentSettings(): Promise<PaymentSettings> {
  if (!isSupabaseConfigured) return DEFAULT_PAYMENT_SETTINGS
  const { data } = await supabase.from('config').select('value').eq('key', 'payments').maybeSingle()
  const v = (data?.value || {}) as Partial<PaymentSettings>
  return {
    upiId: String(v.upiId ?? '').trim(),
    payeeName: String(v.payeeName ?? DEFAULT_PAYMENT_SETTINGS.payeeName),
    qrImageUrl: String(v.qrImageUrl ?? '').trim(),
    ownerCommissionPercent: Number(v.ownerCommissionPercent ?? DEFAULT_PAYMENT_SETTINGS.ownerCommissionPercent),
    driverCommissionPercent: Number(v.driverCommissionPercent ?? DEFAULT_PAYMENT_SETTINGS.driverCommissionPercent),
    paymentWindowMinutes: Number(v.paymentWindowMinutes ?? DEFAULT_PAYMENT_SETTINGS.paymentWindowMinutes),
  }
}

export async function savePaymentSettings(settings: PaymentSettings, adminUid: string, adminName: string) {
  requireSupabase()
  const { error } = await supabase.from('config').upsert({
    key: 'payments',
    value: {
      upiId: settings.upiId.trim(),
      payeeName: settings.payeeName.trim() || 'ActDrive',
      qrImageUrl: (settings.qrImageUrl || '').trim(),
      ownerCommissionPercent: settings.ownerCommissionPercent,
      driverCommissionPercent: settings.driverCommissionPercent,
      paymentWindowMinutes: settings.paymentWindowMinutes,
    },
    updated_at: new Date().toISOString(),
    updated_by: adminUid,
    updated_by_name: adminName,
  })
  if (error) throw new Error(error.message || 'Could not save the payment settings.')
}

// ─── Payer ────────────────────────────────────────────────────────────────────────────────

export async function getCommissionPayment(paymentId: string): Promise<CommissionPayment | null> {
  if (!isSupabaseConfigured) return null
  const { data, error } = await supabase.from('commission_payments').select('*').eq('id', paymentId).maybeSingle()
  if (error) throw new Error(error.message)
  return data ? mapCommissionPayment(data) : null
}

/** The owner's latest upfront payment for a booking (pending, submitted, verified or closed). */
export async function getOwnerCommissionForBooking(bookingId: string): Promise<CommissionPayment | null> {
  if (!isSupabaseConfigured) return null
  const { data, error } = await supabase
    .from('commission_payments')
    .select('*')
    .eq('booking_id', bookingId)
    .eq('payer_role', 'owner')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data ? mapCommissionPayment(data) : null
}

export async function listMyCommissionPayments(payerId: string): Promise<CommissionPayment[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('commission_payments')
    .select('*')
    .eq('payer_id', payerId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw new Error(error.message)
  return (data || []).map(mapCommissionPayment)
}

async function uploadPaymentProof(payerId: string, paymentId: string, file: File): Promise<string> {
  const compressed = await compressImageFile(file, 1400, 1400, 0.8)
  const ext = compressed.type === 'image/png' ? 'png' : 'jpg'
  const path = `payment-proofs/${payerId}/${paymentId}-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('documents').upload(path, compressed, {
    cacheControl: '3600',
    upsert: false,
    contentType: compressed.type || 'image/jpeg',
  })
  if (error) throw new Error(error.message || 'Could not upload the screenshot.')
  return path
}

export interface SubmitPaymentResult {
  verified: boolean
}

/** Reports a payment with its UPI reference and/or a screenshot. */
export async function submitCommissionPayment(params: {
  payment: CommissionPayment
  utr?: string
  screenshot?: File | null
}): Promise<SubmitPaymentResult> {
  requireSupabase()
  const utr = params.utr ? normalizeUtr(params.utr) : ''
  const proofPath = params.screenshot
    ? await uploadPaymentProof(params.payment.payerId, params.payment.id, params.screenshot)
    : null

  const { data, error } = await supabase.rpc('submit_commission_payment', {
    p_payment_id: params.payment.id,
    p_utr: utr || null,
    p_proof_path: proofPath,
  })
  if (error) throw new Error(error.message || 'Could not submit the payment.')
  if (!data?.success) throw new Error(data?.error || 'Could not submit the payment.')
  return { verified: Boolean(data.verified) }
}

/** The owner stops paying upfront: the booking opens now and the driver pays both shares. */
export async function switchToDriverPays(bookingId: string): Promise<void> {
  requireSupabase()
  const { data, error } = await supabase.rpc('owner_switch_to_driver_pays', { p_booking_id: bookingId })
  if (error) throw new Error(error.message)
  if (!data?.success) throw new Error(data?.error || 'Could not change the payment option.')
}

export async function getDriverCommissionDue(driverId: string): Promise<{ ok: boolean; outstanding: number }> {
  if (!isSupabaseConfigured) return { ok: true, outstanding: 0 }
  const { data, error } = await supabase.rpc('driver_commission_due', { p_driver_id: driverId })
  if (error) throw new Error(error.message)
  return { ok: Boolean(data?.ok), outstanding: Number(data?.outstanding ?? 0) }
}

// ─── Admin ────────────────────────────────────────────────────────────────────────────────

export type AdminCommissionPayment = CommissionPayment & {
  payerName?: string
  payerPhone?: string
  bookingStatus?: string
}

export async function listCommissionPaymentsForAdmin(): Promise<AdminCommissionPayment[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('commission_payments')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300)
  if (error) throw new Error(error.message)
  const payments = (data || []).map(mapCommissionPayment)

  const payerIds = [...new Set(payments.map((p) => p.payerId))]
  const bookingIds = [...new Set(payments.map((p) => p.bookingId))]
  const [users, bookings] = await Promise.all([
    payerIds.length
      ? supabase.from('users').select('id, name, phone').in('id', payerIds)
      : Promise.resolve({ data: [] as any[] }),
    bookingIds.length
      ? supabase.from('bookings').select('id, status').in('id', bookingIds)
      : Promise.resolve({ data: [] as any[] }),
  ])
  const userById = new Map((users.data || []).map((u: any) => [u.id, u]))
  const statusById = new Map((bookings.data || []).map((b: any) => [b.id, b.status]))
  return payments.map((p) => ({
    ...p,
    payerName: userById.get(p.payerId)?.name || undefined,
    payerPhone: userById.get(p.payerId)?.phone || undefined,
    bookingStatus: statusById.get(p.bookingId),
  }))
}

export async function listBankCredits(): Promise<BankCreditAlert[]> {
  if (!isSupabaseConfigured) return []
  const { data, error } = await supabase
    .from('bank_credits')
    .select('*')
    .order('credited_at', { ascending: false })
    .limit(200)
  if (error) throw new Error(error.message)
  return (data || []).map(mapBankCredit)
}

export async function reviewCommissionPayment(params: {
  paymentId: string
  approve: boolean
  reason?: string
  creditId?: string | null
}): Promise<void> {
  requireSupabase()
  const { data, error } = await supabase.rpc('admin_review_commission_payment', {
    p_payment_id: params.paymentId,
    p_approve: params.approve,
    p_reason: params.reason || null,
    p_credit_id: params.creditId || null,
  })
  if (error) throw new Error(error.message)
  if (!data?.success) throw new Error(data?.error || 'Could not update the payment.')
}

export async function ignoreBankCredit(creditId: string, note?: string): Promise<void> {
  requireSupabase()
  const { error } = await supabase.rpc('admin_ignore_bank_credit', { p_credit_id: creditId, p_note: note || null })
  if (error) throw new Error(error.message)
}

/** Turns an uploaded QR image into a small data URL that can be kept with the payment settings. */
export async function qrImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Upload the QR code as an image (JPG or PNG).')
  const small = await compressImageFile(file, 720, 820, 0.9)
  if (small.size > 400 * 1024) throw new Error('That image is too large. Crop it to just the QR code and try again.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Could not read the image.'))
    reader.readAsDataURL(small)
  })
}
