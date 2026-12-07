import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useFeeSettings, DEFAULT_FEE_SETTINGS } from '@/hooks/useFeeSettings'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { FeeSettingsConfig } from '@/types'
import toast from 'react-hot-toast'
import {
  Receipt,
  Percent,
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
  const [form, setForm] = useState<FeeSettingsConfig>(DEFAULT_FEE_SETTINGS)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (feeSettings) {
      setForm(feeSettings)
    }
  }, [feeSettings])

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

          {/* 3. No fixed fees: only the commission */}
          <div className="glass !p-4 space-y-1.5">
            <div className="flex items-center gap-2 border-b border-white/60 pb-2">
              <Receipt size={16} className="text-[#84cc16]" />
              <h3 className="font-bold text-sm text-[#142216]">Service Charges</h3>
            </div>
            <p className="text-xs text-[#526353] leading-relaxed">
              ActDrive charges no fixed fees. The only charge is the commission: 3% from the owner and 3% from the
              driver (the driver pays 6% when the owner pays the driver after the ride). Change the percentages on the
              Commission payments page.
            </p>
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

        {/* Commission collection moved to its own page */}
        <button
          type="button"
          id="link-commission-payments"
          onClick={() => navigate('/admin/payments')}
          className="glass !p-4 w-full text-left flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-sm font-extrabold text-[#142216]">Commission payments</p>
            <p className="text-xs text-[#526353]">
              Owner and driver commissions paid to your bank by UPI: verification, bank alerts and your UPI ID.
            </p>
          </div>
          <ShieldCheck size={20} className="text-[#2b3e02] shrink-0" />
        </button>
      </div>

      <BottomNav />
    </div>
  )
}
