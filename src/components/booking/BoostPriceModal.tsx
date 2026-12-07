
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Zap, X, AlertCircle } from 'lucide-react'
import { PRICING } from '@/config/pricing'

interface BoostPriceModalProps {
  currentDriverPay: number
  isOpen: boolean
  loading: boolean
  onClose: () => void
  onConfirm: (newDriverPay: number) => Promise<void>
}

export function BoostPriceModal({
  currentDriverPay,
  isOpen,
  loading,
  onClose,
  onConfirm,
}: BoostPriceModalProps) {
  const boostSchema = z.object({
    newDriverPay: z
      .number({ message: 'Enter a valid amount' })
      .min(currentDriverPay + 50, `Boost must be at least ₹${currentDriverPay + 50}`),
  })

  type BoostFormData = z.infer<typeof boostSchema>

  const defaultBoost = currentDriverPay + 200

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<BoostFormData>({
    resolver: zodResolver(boostSchema),
    defaultValues: {
      newDriverPay: defaultBoost,
    },
  })

  const watchedPay = Math.round(Number(watch('newDriverPay') || currentDriverPay))
  const ownerCommission = Math.round((watchedPay * PRICING.ownerFeePercent) / 100)
  const newTotal = watchedPay + ownerCommission

  if (!isOpen) return null

  const onSubmit = async (data: BoostFormData) => {
    await onConfirm(data.newDriverPay)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass !p-5 w-full max-w-sm space-y-4 bg-white/95 border border-white shadow-2xl rounded-3xl">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-700">
              <Zap size={18} className="fill-amber-500 text-amber-500" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#142216]">Boost Driver Pay</h3>
              <p className="text-[11px] text-[#526353]">Attract nearby drivers faster</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition-all cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          {/* Quick preset increments */}
          <div>
            <label className="text-xs font-semibold text-[#142216] block mb-1.5">
              Quick Boost Presets
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[100, 200, 300].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => setValue('newDriverPay', currentDriverPay + inc, { shouldValidate: true })}
                  className="py-1.5 px-2 rounded-xl text-xs font-bold border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 transition-all cursor-pointer text-center"
                >
                  +₹{inc}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Amount Input */}
          <div>
            <label className="text-xs font-semibold text-[#142216] block mb-1">
              New Driver Pay (₹)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-sm text-gray-500">
                ₹
              </span>
              <input
                type="number"
                step="50"
                {...register('newDriverPay', { valueAsNumber: true })}
                className="input-field !pl-8 text-sm font-bold text-[#142216]"
              />
            </div>
            {errors.newDriverPay && (
              <p className="text-[11px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                <AlertCircle size={12} />
                <span>{errors.newDriverPay.message}</span>
              </p>
            )}
          </div>

          {/* Fare Summary Breakdown Preview */}
          <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200 space-y-1.5 text-xs">
            <div className="flex justify-between text-[#526353]">
              <span>Previous Driver Pay:</span>
              <span className="font-semibold text-gray-700">₹{currentDriverPay}</span>
            </div>
            <div className="flex justify-between text-amber-800 font-bold">
              <span>New Boosted Driver Pay:</span>
              <span>₹{watchedPay}</span>
            </div>
            <div className="flex justify-between text-[11px] text-[#6e806f]">
              <span>ActDrive Commission ({PRICING.ownerFeePercent}%):</span>
              <span>+₹{ownerCommission}</span>
            </div>
            <div className="border-t border-gray-200 pt-1.5 flex justify-between font-extrabold text-sm text-[#142216]">
              <span>New Total Price:</span>
              <span>₹{newTotal}</span>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              id="btn-confirm-boost"
              className="flex-1 btn-brand !py-2.5 text-xs font-bold shadow-md cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Boosting…' : 'Boost & Broadcast'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
