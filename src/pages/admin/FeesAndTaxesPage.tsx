import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useFeeSettings, DEFAULT_FEE_SETTINGS } from '@/hooks/useFeeSettings'
import { useAdminPlatformFeePayments } from '@/hooks/useDriverWallet'
import { reviewPlatformFeePayments } from '@/services/walletService'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { formatPhoneDisplay } from '@/lib/phone'
import { FeeSettingsConfig, FeeItem, FeeCalculationType, FeeAppliesTo } from '@/types'
import toast from 'react-hot-toast'
import {
  Receipt,
  Percent,
  Plus,
  Trash2,
  Save,
  Clock,
  User,
  ShieldCheck,
  CheckCircle,
  HelpCircle,
  Moon,
  Utensils,
  ArrowLeft,
} from 'lucide-react'

export default function FeesAndTaxesPage() {
  const navigate = useNavigate()
  const { user, userDoc } = useAuth()
  const { feeSettings, loading, updateFeeSettings } = useFeeSettings()
  const { payments: feePayments, loading: feePaymentsLoading, refresh: refreshFeePayments } = useAdminPlatformFeePayments()
  const [feeStatusFilter, setFeeStatusFilter] = useState<'all' | 'submitted' | 'paid' | 'pending' | 'failed'>('all')
  const [reviewingId, setReviewingId] = useState<string | null>(null)

  // Drivers submit a UPI reference; an admin matches it to the bank statement and confirms it.
  const handleReviewFee = async (paymentId: string, approve: boolean) => {
    let reason: string | undefined
    if (!approve) {
      const input = window.prompt('Why could this payment not be verified? The driver will see this.')
      if (input === null) return
      reason = input.trim() || 'Reference not found in the bank statement'
    }
    setReviewingId(paymentId)
    try {
      const res = await reviewPlatformFeePayments([paymentId], approve, reason)
      if (!res.success || res.count === 0) {
        toast.error(res.error || 'This payment was already reviewed.')
      } else {
        toast.success(approve ? 'Payment confirmed.' : 'Payment rejected. The driver must pay again.')
      }
      await refreshFeePayments()
    } finally {
      setReviewingId(null)
    }
  }

  const [form, setForm] = useState<FeeSettingsConfig>(DEFAULT_FEE_SETTINGS)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (feeSettings) {
      setForm(feeSettings)
    }
  }, [feeSettings])

  const handleUpdateFee = (index: number, updates: Partial<FeeItem>) => {
    const updated = [...form.fees]
    updated[index] = { ...updated[index], ...updates }
    setForm({ ...form, fees: updated })
  }

  const handleToggleFee = (index: number) => {
    const updated = [...form.fees]
    updated[index].enabled = !updated[index].enabled
    setForm({ ...form, fees: updated })
  }

  const handleDeleteFee = (index: number) => {
    const updated = form.fees.filter((_, i) => i !== index)
    setForm({ ...form, fees: updated })
  }

  const handleAddFee = () => {
    const newFee: FeeItem = {
      id: `fee_${Date.now()}`,
      label: 'New Fee',
      description: 'Service fee description',
      type: 'fixed',
      value: 50,
      enabled: true,
      appliesTo: 'all',
    }
    setForm({ ...form, fees: [...form.fees, newFee] })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    setSaving(true)
    try {
      await updateFeeSettings(form, {
        uid: user.uid,
        name: userDoc?.name || 'Admin',
        email: userDoc?.email || user.email || undefined,
      })
      toast.success('Fees & Taxes updated successfully!')
    } catch (err: any) {
      console.error(err)
      toast.error('Failed to update fees & taxes: ' + (err?.message || 'Unknown error'))
    } finally {
      setSaving(false)
    }
  }

  const formattedUpdatedAt = form.updatedAt
    ? typeof form.updatedAt === 'object' && 'toDate' in form.updatedAt
      ? form.updatedAt.toDate().toLocaleString('en-IN')
      : String(form.updatedAt)
    : 'Default system policy'

  return (
    <div className="page pb-28">
      <Header title="Fees & Taxes Settings" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        {/* Intro Card */}
        <div className="glass !p-4">
          <div className="flex items-center gap-3">
            <div className="liquid-icon-bubble !w-11 !h-11">
              <Receipt size={22} className="text-[#2b3e02]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#142216]">Fare Breakdown Controls</h2>
              <p className="text-xs text-[#526353]">
                Manage line-item fees, platform charges, taxes & driver allowances live.
              </p>
            </div>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSave} className="space-y-4">
          {/* 1. GST & Statutory Taxes */}
          <div className="glass !p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/60 pb-2">
              <div className="flex items-center gap-2">
                <Percent size={16} className="text-[#84cc16]" />
                <h3 className="font-bold text-sm text-[#142216]">Goods & Services Tax (GST)</h3>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.gstEnabled}
                  onChange={(e) => setForm({ ...form, gstEnabled: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#84cc16]" />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <label className="text-xs font-semibold text-[#526353] block mb-1">
                  GST Rate Percentage (%)
                </label>
                <div className="flex items-center gap-1.5 bg-white/70 rounded-2xl px-3 py-2 border border-white">
                  <input
                    type="number"
                    min="0"
                    max="40"
                    step="0.5"
                    value={form.gstRate}
                    disabled={!form.gstEnabled}
                    onChange={(e) =>
                      setForm({ ...form, gstRate: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full bg-transparent text-sm font-bold text-[#142216] outline-none"
                  />
                  <span className="text-xs font-bold text-[#526353]">%</span>
                </div>
              </div>

              <div className="text-xs text-[#526353] leading-relaxed pt-3">
                {form.gstEnabled ? (
                  <span>
                    Applied as <strong>{form.gstRate}% GST</strong> on platform & service charges in the owner's fare summary.
                  </span>
                ) : (
                  <span className="text-amber-800">GST is currently toggled OFF.</span>
                )}
              </div>
            </div>
          </div>

          {/* 2. Driver Allowances (Night & Long Trip) */}
          <div className="glass !p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-white/60 pb-2">
              <Moon size={16} className="text-[#84cc16]" />
              <h3 className="font-bold text-sm text-[#142216]">Driver Allowances</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#526353] block mb-1">
                  Long Trip Night Allowance (₹)
                </label>
                <div className="flex items-center gap-1.5 bg-white/70 rounded-2xl px-3 py-2 border border-white">
                  <span className="text-xs font-bold text-[#526353]">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={form.nightAllowancePerNight}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        nightAllowancePerNight: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-transparent text-sm font-bold text-[#142216] outline-none"
                  />
                </div>
                <p className="text-[10px] text-[#526353] mt-1">Outstation pickups between 09:00 PM – 06:00 AM IST</p>
              </div>

              <div>
                <label className="text-xs font-semibold text-[#526353] block mb-1">
                  Local Trip Night Allowance (₹)
                </label>
                <div className="flex items-center gap-1.5 bg-white/70 rounded-2xl px-3 py-2 border border-white">
                  <span className="text-xs font-bold text-[#526353]">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={form.localNightAllowancePerNight ?? 200}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        localNightAllowancePerNight: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-transparent text-sm font-bold text-[#142216] outline-none"
                  />
                </div>
                <p className="text-[10px] text-[#526353] mt-1">Local pickups between 09:00 PM – 06:00 AM IST</p>
              </div>
            </div>
          </div>

          {/* 3. Platform & Service Fees List */}
          <div className="glass !p-4 space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/60 pb-2">
              <div className="flex items-center gap-2">
                <Receipt size={16} className="text-[#84cc16]" />
                <h3 className="font-bold text-sm text-[#142216]">Service Line Items</h3>
              </div>
              <button
                type="button"
                onClick={handleAddFee}
                className="text-xs font-bold text-[#2b3e02] bg-[#daf83c]/80 hover:bg-[#daf83c] px-3 py-1 rounded-full flex items-center gap-1 shadow-xs transition-all"
              >
                <Plus size={13} />
                <span>Add Fee</span>
              </button>
            </div>

            <div className="space-y-3">
              {form.fees.map((fee, idx) => (
                <div
                  key={fee.id}
                  className={`p-3.5 rounded-2xl border transition-all ${fee.enabled
                    ? 'bg-white/80 border-white shadow-xs'
                    : 'bg-white/40 border-white/60 opacity-65'
                    }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex-1">
                      <input
                        type="text"
                        value={fee.label}
                        onChange={(e) => handleUpdateFee(idx, { label: e.target.value })}
                        className="font-bold text-xs text-[#142216] bg-transparent border-b border-dashed border-[#526353]/30 focus:border-[#84cc16] w-full outline-none pb-0.5"
                        placeholder="Fee Label"
                      />
                      <input
                        type="text"
                        value={fee.description || ''}
                        onChange={(e) => handleUpdateFee(idx, { description: e.target.value })}
                        className="text-[10px] text-[#526353] bg-transparent border-b border-dashed border-transparent focus:border-[#84cc16] w-full outline-none mt-1"
                        placeholder="Description shown to passenger"
                      />
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={fee.enabled}
                          onChange={() => handleToggleFee(idx)}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#84cc16]" />
                      </label>

                      {form.fees.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFee(idx)}
                          className="text-red-500 hover:text-red-700 p-1 rounded-lg"
                          title="Remove fee"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Fee controls: Type, Value, AppliesTo */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                    <div>
                      <label className="text-[10px] font-semibold text-[#526353] block mb-0.5">
                        Type
                      </label>
                      <select
                        value={fee.type}
                        onChange={(e) =>
                          handleUpdateFee(idx, {
                            type: e.target.value as FeeCalculationType,
                          })
                        }
                        className="w-full bg-white text-xs font-semibold rounded-xl px-2 py-1.5 border border-slate-200 outline-none text-[#142216]"
                      >
                        <option value="fixed">Fixed (₹)</option>
                        <option value="percentage">Percent (%)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-[#526353] block mb-0.5">
                        Value ({fee.type === 'fixed' ? '₹' : '%'})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step={fee.type === 'percentage' ? '0.5' : '1'}
                        value={fee.value}
                        onChange={(e) =>
                          handleUpdateFee(idx, { value: parseFloat(e.target.value) || 0 })
                        }
                        className="w-full bg-white text-xs font-bold rounded-xl px-2 py-1.5 border border-slate-200 outline-none text-[#142216]"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold text-[#526353] block mb-0.5">
                        Applies To
                      </label>
                      <select
                        value={fee.appliesTo}
                        onChange={(e) =>
                          handleUpdateFee(idx, {
                            appliesTo: e.target.value as FeeAppliesTo,
                          })
                        }
                        className="w-full bg-white text-xs font-semibold rounded-xl px-2 py-1.5 border border-slate-200 outline-none text-[#142216]"
                      >
                        <option value="all">Both</option>
                        <option value="local">Local Only</option>
                        <option value="long">Long Trip Only</option>
                      </select>
                    </div>
                  </div>

                  {/* Badges / Options */}
                  <div className="flex items-center gap-2 mt-2 pt-1.5 text-[10px] text-[#526353]">
                    {fee.isOptional && (
                      <span className="badge bg-amber-100 text-amber-800 border-amber-300 !py-0.5 !px-1.5">
                        Optional toggle for user
                      </span>
                    )}
                    {fee.asActual && (
                      <span className="badge bg-blue-100 text-blue-800 border-blue-300 !py-0.5 !px-1.5">
                        Marked as actual (paid in trip)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Audit Logging Card */}
          <div className="glass !p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-[#526353]">
              <span className="flex items-center gap-1.5 font-semibold">
                <Clock size={13} className="text-[#84cc16]" />
                <span>Last Updated:</span>
              </span>
              <span className="font-bold text-[#142216]">{formattedUpdatedAt}</span>
            </div>
            {form.updatedByName && (
              <div className="flex items-center justify-between text-[#526353] pt-1 border-t border-white/50">
                <span className="flex items-center gap-1.5">
                  <User size={13} className="text-[#84cc16]" />
                  <span>Modified By:</span>
                </span>
                <span className="font-semibold text-[#142216]">{form.updatedByName}</span>
              </div>
            )}
            <p className="text-[10px] text-[#6e806f] pt-1">
              All fee edits are automatically logged in the immutable Supabase <code className="font-mono text-[#2b3e02]">audit_logs</code> table.
            </p>
          </div>

          {/* Save Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="btn-brand"
            >
              {saving ? (
                <div className="w-5 h-5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
              ) : (
                <>
                  <Save size={18} />
                  <span>Save Fees & Taxes Settings</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Platform Fee Collection Dashboard */}
        {(() => {
          const collectedTotal = feePayments
            .filter((p) => p.status === 'paid')
            .reduce((sum, p) => sum + p.amount, 0)
          const pendingTotal = feePayments
            .filter((p) => p.status === 'pending')
            .reduce((sum, p) => sum + p.amount, 0)
          const failedList = feePayments.filter((p) => p.status === 'failed')
          const failedTotal = failedList.reduce((sum, p) => sum + p.amount, 0)
          const visiblePayments =
            feeStatusFilter === 'all'
              ? feePayments
              : feePayments.filter((p) => p.status === feeStatusFilter)

          return (
            <div id="admin-platform-fee-dashboard" className="glass !p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/60 pb-2.5">
                <div>
                  <h3 className="text-sm font-bold text-[#142216]">
                    Driver Platform Fee Collections
                  </h3>
                  <p className="text-[11px] text-[#526353]">
                    Live tracking of collected, pending, and failed driver fee payments
                  </p>
                </div>
                <span className="badge badge-open text-[10px] font-bold">
                  {feePayments.length} total
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-2xl bg-emerald-50/90 border border-emerald-200">
                  <p className="text-[10px] font-bold text-emerald-700 uppercase">Collected</p>
                  <p className="text-base font-black text-emerald-900 mt-0.5">
                    ₹{collectedTotal.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="p-2.5 rounded-2xl bg-amber-50/90 border border-amber-200">
                  <p className="text-[10px] font-bold text-amber-700 uppercase">Pending</p>
                  <p className="text-base font-black text-amber-900 mt-0.5">
                    ₹{pendingTotal.toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="p-2.5 rounded-2xl bg-rose-50/90 border border-rose-200">
                  <p className="text-[10px] font-bold text-rose-700 uppercase">
                    Failed ({failedList.length})
                  </p>
                  <p className="text-base font-black text-rose-900 mt-0.5">
                    ₹{failedTotal.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'submitted', 'paid', 'pending', 'failed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFeeStatusFilter(st)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold capitalize transition-all ${
                      feeStatusFilter === st
                        ? 'bg-[#daf83c] text-[#15220f]'
                        : 'bg-white/70 text-[#526353] hover:text-[#142216]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {feePaymentsLoading ? (
                <p className="text-xs text-[#526353] text-center py-4">
                  Loading platform fee payment history...
                </p>
              ) : visiblePayments.length === 0 ? (
                <p className="text-xs text-[#526353] text-center py-4">
                  No {feeStatusFilter === 'all' ? '' : `${feeStatusFilter} `}platform fee records yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {visiblePayments.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-2xl bg-white/80 border border-white flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#142216] truncate">
                          {p.driverName || p.driverId} · Booking #{p.bookingId}
                        </p>
                        <p className="text-[10px] text-[#526353] mt-0.5">
                          {p.driverPhone ? `${formatPhoneDisplay(p.driverPhone)} · ` : ''}
                          {p.feePercent}% fee
                          {p.gatewayPaymentId ? ` · Ref: ${p.gatewayPaymentId}` : ''}
                          {p.failureReason ? ` · ${p.failureReason}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-black text-[#142216]">₹{p.amount}</p>
                        <span
                          className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            p.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.status === 'submitted'
                              ? 'bg-sky-100 text-sky-800'
                              : p.status === 'failed'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {p.status === 'submitted' ? 'to verify' : p.status}
                        </span>
                        {p.status === 'submitted' && (
                          <div className="flex gap-1 mt-1.5 justify-end">
                            <button
                              type="button"
                              disabled={reviewingId === p.id}
                              onClick={() => handleReviewFee(p.id, true)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold disabled:opacity-50"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              disabled={reviewingId === p.id}
                              onClick={() => handleReviewFee(p.id, false)}
                              className="px-2 py-1 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-bold disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })()}
      </div>

      <BottomNav />
    </div>
  )
}
