import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  driverCancellationSchema,
  DriverCancellationInput,
} from '@/lib/bookingValidation'
import { X, AlertTriangle, Send } from 'lucide-react'

interface DriverCancelRequestModalProps {
  bookingId: string
  pickupArea: string
  dropoffArea: string
  onConfirm: (reason: string) => Promise<void>
  onClose: () => void
  loading: boolean
}

export function DriverCancelRequestModal({
  bookingId,
  pickupArea,
  dropoffArea,
  onConfirm,
  onClose,
  loading,
}: DriverCancelRequestModalProps) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<DriverCancellationInput>({
    resolver: zodResolver(driverCancellationSchema),
    defaultValues: {
      reason: '',
    },
  })

  const reasonValue = watch('reason') || ''

  const onSubmit = async (data: DriverCancellationInput) => {
    await onConfirm(data.reason)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{
        background: 'rgba(21, 34, 22, 0.65)',
        backdropFilter: 'blur(8px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose()
      }}
    >
      <div
        className="w-full max-w-sm rounded-3xl p-5 border border-white/90 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200"
        style={{
          background:
            'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(246, 250, 244, 0.95) 100%)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-gray-200/80 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-amber-500/20 text-amber-900 flex items-center justify-center">
              <AlertTriangle size={16} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#142216]">Request Cancellation</h3>
              <p className="text-[10px] text-[#526353]">Booking #{bookingId}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="w-7 h-7 rounded-full flex items-center justify-center text-gray-500 hover:text-black hover:bg-gray-100 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Trip context */}
        <div className="p-2.5 rounded-2xl bg-amber-50/60 border border-amber-200/60 mb-3 text-xs text-[#2b3e02]">
          <p className="font-semibold">{pickupArea} → {dropoffArea}</p>
          <p className="text-[11px] text-[#526353] mt-0.5">
            The car owner must review and approve your cancellation request before this booking can be unassigned.
          </p>
        </div>

        {/* Reason form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="cancel-reason" className="input-label ml-1 !mb-0 text-xs font-bold text-[#142216]">
                Reason for Cancellation <span className="text-red-500">*</span>
              </label>
              <span
                className={`text-[10px] font-mono ${
                  reasonValue.length > 500 ? 'text-red-600 font-bold' : 'text-[#526353]'
                }`}
              >
                {reasonValue.length}/500
              </span>
            </div>
            <textarea
              id="cancel-reason"
              rows={3}
              {...register('reason')}
              disabled={loading}
              placeholder="Please explain why you cannot complete this booking (e.g. Vehicle breakdown, emergency)…"
              className={`input-field text-xs resize-none ${
                errors.reason ? 'border-red-500 ring-1 ring-red-400' : ''
              }`}
            />
            {errors.reason && (
              <p className="text-[11px] text-red-600 font-medium mt-1 ml-1">
                {errors.reason.message}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="btn-ghost flex-1 py-2.5 text-xs font-semibold"
            >
              Keep Trip
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-danger flex-1 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Send size={14} />
                  <span>Submit Request</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

