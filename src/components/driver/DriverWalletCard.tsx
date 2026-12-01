import React, { useState, useEffect } from 'react'
import { Wallet, Plus, AlertCircle, CheckCircle, RefreshCw } from 'lucide-react'
import { getDriverWallet, rechargeDriverWallet } from '@/services/walletService'
import type { DriverWallet } from '@/types'

interface DriverWalletCardProps {
  driverId: string
  onBalanceUpdated?: (wallet: DriverWallet) => void
}

export const DriverWalletCard: React.FC<DriverWalletCardProps> = ({
  driverId,
  onBalanceUpdated,
}) => {
  const [wallet, setWallet] = useState<DriverWallet | null>(null)
  const [loading, setLoading] = useState(false)
  const [recharging, setRecharging] = useState(false)
  const [showRechargeModal, setShowRechargeModal] = useState(false)

  const loadWallet = async () => {
    setLoading(true)
    try {
      const data = await getDriverWallet(driverId)
      setWallet(data)
      if (onBalanceUpdated) onBalanceUpdated(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadWallet()
  }, [driverId])

  const handleRecharge = async (amount: number) => {
    setRecharging(true)
    try {
      const updated = await rechargeDriverWallet(driverId, amount)
      setWallet(updated)
      if (onBalanceUpdated) onBalanceUpdated(updated)
      setShowRechargeModal(false)
    } finally {
      setRecharging(false)
    }
  }

  if (!wallet) return null

  const isBelowMin = wallet.balance < wallet.minRequiredBalance

  return (
    <div
      className={`p-4 rounded-3xl border transition-all ${isBelowMin
        ? 'bg-rose-50/90 border-rose-300 shadow-sm'
        : 'bg-white/80 border-stone-200/80 shadow-xs'
        }`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center ${isBelowMin ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-700'
              }`}
          >
            <Wallet size={20} />
          </div>
          <div>
            <p className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
              Driver In-App Wallet
            </p>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-stone-900">
                ₹{wallet.balance}
              </span>
              {wallet.dues > 0 && (
                <span className="text-[10px] font-extrabold text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded-full">
                  Dues: ₹{wallet.dues}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowRechargeModal(true)}
          className="btn-brand !py-2 !px-3 text-xs font-bold flex items-center gap-1 shadow-xs"
        >
          <Plus size={14} />
          <span>Add Money</span>
        </button>
      </div>

      {/* Threshold Status */}
      <div className="mt-3 pt-3 border-t border-stone-200/60 flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5">
          {isBelowMin ? (
            <AlertCircle size={14} className="text-rose-600 shrink-0" />
          ) : (
            <CheckCircle size={14} className="text-emerald-600 shrink-0" />
          )}
          <span
            className={`text-[11px] font-semibold ${isBelowMin ? 'text-rose-700 font-bold' : 'text-stone-600'
              }`}
          >
            {isBelowMin
              ? `Below ₹${wallet.minRequiredBalance} min required. Cannot accept new rides!`
              : `Balance OK (Min required: ₹${wallet.minRequiredBalance})`}
          </span>
        </div>

        <button
          onClick={loadWallet}
          disabled={loading}
          className="text-[10px] text-stone-400 hover:text-stone-700 flex items-center gap-1"
        >
          <RefreshCw size={10} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Quick Recharge Modal */}
      {showRechargeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl border border-stone-200 space-y-4">
            <div>
              <h3 className="font-extrabold text-base text-stone-900">Recharge Driver Wallet</h3>
              <p className="text-xs text-stone-500 mt-1">
                Maintain at least ₹{wallet.minRequiredBalance} to accept bookings in Fee Only
                (Cash Rides).
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              {[100, 200, 500].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={recharging}
                  onClick={() => handleRecharge(amt)}
                  className="py-3 px-2 rounded-2xl border border-stone-300 hover:border-lime-500 hover:bg-lime-50 font-bold text-stone-800 transition-all text-center flex flex-col items-center"
                >
                  <span className="text-sm font-extrabold text-stone-950">+₹{amt}</span>
                  <span className="text-[10px] text-stone-500">Quick Add</span>
                </button>
              ))}
            </div>

            <div className="pt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setShowRechargeModal(false)}
                className="btn-liquid-glass flex-1 py-2.5 text-xs font-bold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

