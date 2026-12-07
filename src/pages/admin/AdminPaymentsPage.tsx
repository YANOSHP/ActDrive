import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { AlertTriangle, BadgeCheck, Banknote, CheckCircle2, ImageIcon, Save, Settings2, XCircle } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { useAuth } from '@/hooks/useAuth'
import { useAdminCommissionPayments, usePaymentSettings } from '@/hooks/useCommissionPayments'
import {
  ignoreBankCredit,
  reviewCommissionPayment,
  qrImageToDataUrl,
  savePaymentSettings,
  type AdminCommissionPayment,
} from '@/services/commissionService'
import { formatUpiAmount, isValidUpiId } from '@/lib/commission'
import { formatPhoneDisplay } from '@/lib/phone'
import { openStoredFile } from '@/lib/storageUrl'
import type { BankCreditAlert, PaymentSettings } from '@/types'

type Filter = 'check' | 'waiting' | 'verified' | 'refund' | 'all'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'check', label: 'To check' },
  { id: 'waiting', label: 'Not paid yet' },
  { id: 'verified', label: 'Verified' },
  { id: 'refund', label: 'Refund' },
  { id: 'all', label: 'All' },
]

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-stone-100 text-stone-700',
  submitted: 'bg-sky-100 text-sky-800',
  verified: 'bg-lime-100 text-lime-800',
  rejected: 'bg-rose-100 text-rose-800',
  expired: 'bg-amber-100 text-amber-800',
  cancelled: 'bg-stone-100 text-stone-500',
}

function fmtTime(iso?: string) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

function matches(p: AdminCommissionPayment, f: Filter) {
  switch (f) {
    case 'check':
      return p.status === 'submitted'
    case 'waiting':
      return p.status === 'pending' || p.status === 'rejected' || p.status === 'expired'
    case 'verified':
      return p.status === 'verified'
    case 'refund':
      return Boolean(p.adminNote) || (p.status === 'verified' && p.payerRole === 'owner' && p.bookingStatus === 'cancelled')
    default:
      return true
  }
}

function SettingsCard() {
  const { user, userDoc } = useAuth()
  const { settings, loading, refresh } = usePaymentSettings()
  const [form, setForm] = useState<PaymentSettings>(settings)
  const [saving, setSaving] = useState(false)
  const qrInput = useRef<HTMLInputElement>(null)

  useEffect(() => setForm(settings), [settings])

  const pickQr = async (file?: File | null) => {
    if (!file) return
    try {
      const dataUrl = await qrImageToDataUrl(file)
      setForm((f) => ({ ...f, qrImageUrl: dataUrl }))
      toast.success('QR code added. Press Save to use it.')
    } catch (err: any) {
      toast.error(err?.message || 'Could not use that image.')
    }
  }

  const save = async () => {
    if (form.upiId && !isValidUpiId(form.upiId)) {
      toast.error('Enter a valid UPI ID, like yourname@okhdfcbank.')
      return
    }
    if (!user) return
    setSaving(true)
    try {
      await savePaymentSettings(
        {
          ...form,
          ownerCommissionPercent: Math.min(50, Math.max(0, Number(form.ownerCommissionPercent) || 0)),
          driverCommissionPercent: Math.min(50, Math.max(0, Number(form.driverCommissionPercent) || 0)),
          paymentWindowMinutes: Math.min(120, Math.max(5, Math.round(Number(form.paymentWindowMinutes) || 15))),
        },
        user.uid,
        userDoc?.name || 'Admin'
      )
      toast.success('Payment settings saved.')
      await refresh()
    } catch (err: any) {
      toast.error(err?.message || 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  const field = 'w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-lime-500'
  return (
    <div className="glass !p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Settings2 size={18} className="text-[#2b3e02]" />
        <h2 className="text-sm font-extrabold text-[#142216]">Where commissions are paid</h2>
      </div>
      {!loading && !isValidUpiId(settings.upiId) && (
        <p className="text-xs text-rose-700 bg-rose-50 rounded-lg p-2">
          No UPI ID yet. Owners can't pay upfront until you add one, so new bookings use "driver pays".
        </p>
      )}
      <label className="block text-xs font-bold text-[#526353]">
        UPI ID (linked to your bank account)
        <input className={field} value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} placeholder="yourname@okhdfcbank" />
      </label>
      <label className="block text-xs font-bold text-[#526353]">
        Name shown to payers
        <input className={field} value={form.payeeName} onChange={(e) => setForm({ ...form, payeeName: e.target.value })} />
      </label>
      <div className="space-y-1.5">
        <p className="text-xs font-bold text-[#526353]">Your Google Pay QR code (shown on the payment screen)</p>
        {form.qrImageUrl ? (
          <img src={form.qrImageUrl} alt="Your UPI QR code" className="w-36 rounded-xl border border-stone-200 bg-white" />
        ) : (
          <p className="text-[11px] text-[#526353]">No QR uploaded. Payers see a QR generated from your UPI ID instead.</p>
        )}
        <input ref={qrInput} type="file" accept="image/*" className="hidden" onChange={(e) => { pickQr(e.target.files?.[0]); e.target.value = '' }} />
        <div className="flex gap-2">
          <button type="button" onClick={() => qrInput.current?.click()} className="btn-liquid-glass !py-1.5 !px-3 text-xs font-bold">
            {form.qrImageUrl ? 'Replace QR' : 'Upload QR'}
          </button>
          {form.qrImageUrl && (
            <button type="button" onClick={() => setForm({ ...form, qrImageUrl: '' })} className="text-xs font-bold text-rose-700 px-2">
              Remove
            </button>
          )}
        </div>
        <p className="text-[11px] text-[#526353]">Make sure the QR is for the same UPI ID as above.</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="block text-xs font-bold text-[#526353]">
          Owner %
          <input className={field} type="number" step="0.5" min={0} max={50} value={form.ownerCommissionPercent} onChange={(e) => setForm({ ...form, ownerCommissionPercent: Number(e.target.value) })} />
        </label>
        <label className="block text-xs font-bold text-[#526353]">
          Driver %
          <input className={field} type="number" step="0.5" min={0} max={50} value={form.driverCommissionPercent} onChange={(e) => setForm({ ...form, driverCommissionPercent: Number(e.target.value) })} />
        </label>
        <label className="block text-xs font-bold text-[#526353]">
          Pay within (min)
          <input className={field} type="number" min={5} max={120} value={form.paymentWindowMinutes} onChange={(e) => setForm({ ...form, paymentWindowMinutes: Number(e.target.value) })} />
        </label>
      </div>
      <p className="text-[11px] text-[#526353]">
        If the owner doesn't pay upfront, the driver pays both shares ({form.ownerCommissionPercent + form.driverCommissionPercent}%) after the ride.
      </p>
      <button type="button" onClick={save} disabled={saving} className="btn-brand !py-2.5 text-sm font-bold flex items-center justify-center gap-2">
        <Save size={16} /> {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  )
}

function PaymentRow({ p, credits }: { p: AdminCommissionPayment; credits: BankCreditAlert[] }) {
  const [busy, setBusy] = useState(false)
  // Bank credits with the same amount that aren't linked yet: likely this payment.
  const candidates = credits.filter((c) => (c.status === 'unmatched' || c.status === 'ambiguous') && c.amount === p.amountDue)
  const canDecide = ['pending', 'submitted', 'rejected', 'expired'].includes(p.status)

  const approve = async (creditId?: string) => {
    if (!creditId && !window.confirm(`Approve ₹${formatUpiAmount(p.amountDue)} without a matching bank alert? Only do this after finding it in your bank statement.`)) return
    setBusy(true)
    try {
      await reviewCommissionPayment({ paymentId: p.id, approve: true, creditId })
      toast.success('Payment verified.')
    } catch (err: any) {
      toast.error(err?.message || 'Could not verify.')
    } finally {
      setBusy(false)
    }
  }

  const reject = async () => {
    const reason = window.prompt('Why can’t this payment be verified? The payer will see this.', 'We could not find this payment in our bank account')
    if (reason === null) return
    setBusy(true)
    try {
      await reviewCommissionPayment({ paymentId: p.id, approve: false, reason })
      toast.success('Payment rejected. The payer was told.')
    } catch (err: any) {
      toast.error(err?.message || 'Could not reject.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card !p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#142216] truncate">
            {p.payerName || 'Unknown'} <span className="text-[11px] font-semibold text-[#526353]">· {p.payerRole === 'owner' ? 'Owner' : 'Driver'}</span>
          </p>
          <p className="text-[11px] text-[#526353]">
            {p.payerPhone ? formatPhoneDisplay(p.payerPhone) + ' · ' : ''}Booking #{p.bookingId}
            {p.bookingStatus ? ` (${p.bookingStatus.replace('_', ' ')})` : ''} · {fmtTime(p.submittedAt || p.createdAt)}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-base font-black text-[#142216]">₹{formatUpiAmount(p.amountDue)}</p>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS_STYLE[p.status] || ''}`}>{p.status}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#526353]">
        <span>{p.commissionPercent}%{p.includesOwnerShare ? ' (incl. owner share)' : ''}</span>
        {p.utr && <span>UTR <span className="font-mono font-bold text-[#142216]">{p.utr}</span></span>}
        {p.verifiedVia && <span>Verified by {p.verifiedVia === 'bank_alert' ? 'bank alert' : 'admin'} {fmtTime(p.verifiedAt)}</span>}
        {p.proofPath && (
          <button type="button" onClick={() => openStoredFile(p.proofPath)} className="font-bold text-[#2b3e02] flex items-center gap-1">
            <ImageIcon size={12} /> Screenshot
          </button>
        )}
      </div>
      {p.rejectionReason && p.status === 'rejected' && <p className="text-[11px] text-rose-700">Rejected: {p.rejectionReason}</p>}
      {p.adminNote && (
        <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg p-1.5 flex items-start gap-1">
          <AlertTriangle size={12} className="shrink-0 mt-0.5" /> {p.adminNote}
        </p>
      )}

      {canDecide && (
        <div className="space-y-1.5">
          {candidates.map((c) => (
            <button key={c.id} type="button" disabled={busy} onClick={() => approve(c.id)} className="w-full rounded-xl border border-lime-300 bg-lime-50 p-2 text-left text-[11px]">
              <span className="font-bold text-[#142216]">Match to bank credit ₹{formatUpiAmount(c.amount)}</span>
              <span className="text-[#526353]"> · {fmtTime(c.creditedAt)}{c.utr ? ` · UTR ${c.utr}` : ''}{c.trusted ? '' : ' · unverified sender'}</span>
            </button>
          ))}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => approve()} className="btn-liquid-glass flex-1 !py-2 text-xs font-bold flex items-center justify-center gap-1">
              <CheckCircle2 size={14} className="text-lime-600" /> Found in statement
            </button>
            {(p.status === 'submitted' || p.status === 'pending') && (
              <button type="button" disabled={busy} onClick={reject} className="btn-liquid-glass flex-1 !py-2 text-xs font-bold flex items-center justify-center gap-1 text-rose-700">
                <XCircle size={14} /> Not received
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function BankCreditsCard({ credits }: { credits: BankCreditAlert[] }) {
  const open = credits.filter((c) => c.status === 'unmatched' || c.status === 'ambiguous')
  const recent = credits.slice(0, 15)

  const ignore = async (c: BankCreditAlert) => {
    const note = window.prompt('Note (optional), e.g. "personal transfer":', '')
    if (note === null) return
    try {
      await ignoreBankCredit(c.id, note)
      toast.success('Marked as not a commission.')
    } catch (err: any) {
      toast.error(err?.message || 'Could not update.')
    }
  }

  return (
    <div className="glass !p-4 space-y-2">
      <div className="flex items-center gap-2">
        <Banknote size={18} className="text-[#2b3e02]" />
        <h2 className="text-sm font-extrabold text-[#142216]">Bank credit alerts</h2>
        <span className="text-[11px] text-[#526353]">({open.length} not matched)</span>
      </div>
      {credits.length === 0 && (
        <p className="text-xs text-[#526353]">
          None received yet. Set up SMS forwarding (see docs/commission-payments.md) so payments are verified automatically.
        </p>
      )}
      {recent.map((c) => (
        <div key={c.id} className="rounded-xl border border-stone-200 bg-white/70 p-2 text-[11px] space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#142216]">
              ₹{formatUpiAmount(c.amount)} {c.utr ? <span className="font-mono font-normal">· {c.utr}</span> : null}
            </span>
            <span className="flex items-center gap-1">
              {c.trusted ? <BadgeCheck size={12} className="text-lime-600" /> : <AlertTriangle size={12} className="text-amber-600" />}
              <span className="font-semibold">{c.status}</span>
            </span>
          </div>
          <p className="text-[#526353]">
            {fmtTime(c.creditedAt)} · {c.sender || c.source}
            {c.trusted ? '' : ' · sender not on the trusted list, so it was not matched automatically'}
          </p>
          {c.note && <p className="text-amber-800">{c.note}</p>}
          {(c.status === 'unmatched' || c.status === 'ambiguous') && (
            <button type="button" onClick={() => ignore(c)} className="text-[#526353] underline">
              Not a commission
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export default function AdminPaymentsPage() {
  const { payments, credits, loading } = useAdminCommissionPayments()
  const [filter, setFilter] = useState<Filter>('check')
  const shown = useMemo(() => payments.filter((p) => matches(p, filter)), [payments, filter])
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.id, payments.filter((p) => matches(p, f.id)).length])) as Record<Filter, number>,
    [payments]
  )
  const verifiedTotal = payments.filter((p) => p.status === 'verified').reduce((s, p) => s + p.amountDue, 0)

  return (
    <div className="page pb-24">
      <Header title="Commission Payments" showBack />
      <div className="page-content px-4 py-3 space-y-4 max-w-2xl mx-auto">
        <div className="grid grid-cols-2 gap-2">
          <div className="glass !p-3 text-center">
            <p className="text-[11px] text-[#526353] font-semibold">To check</p>
            <p className="text-2xl font-black text-[#142216]">{counts.check}</p>
          </div>
          <div className="glass !p-3 text-center">
            <p className="text-[11px] text-[#526353] font-semibold">Verified (recent)</p>
            <p className="text-2xl font-black text-[#2b3e02]">₹{formatUpiAmount(verifiedTotal)}</p>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${filter === f.id ? 'bg-[#142216] text-white border-[#142216]' : 'bg-white/80 text-[#142216] border-stone-200'}`}
            >
              {f.label} ({counts[f.id]})
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {loading ? (
            <p className="text-xs text-[#526353]">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="text-xs text-[#526353] text-center py-6">Nothing here.</p>
          ) : (
            shown.map((p) => <PaymentRow key={p.id} p={p} credits={credits} />)
          )}
        </div>

        <BankCreditsCard credits={credits} />
        <SettingsCard />
      </div>
      <BottomNav />
    </div>
  )
}
