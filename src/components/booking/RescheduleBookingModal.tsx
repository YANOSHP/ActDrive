import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Calendar, Clock, X, AlertCircle } from 'lucide-react'
import { formatTime12h } from '@/lib/timeUtils'

const rescheduleSchema = z
  .object({
    date: z.string().min(1, 'Please select a pickup date'),
    time: z.string().min(1, 'Please select a pickup time'),
  })
  .refine(
    (data) => {
      const selected = new Date(`${data.date}T${data.time}`)
      return !isNaN(selected.getTime()) && selected.getTime() > Date.now()
    },
    {
      message: 'New pickup date and time must be in the future',
      path: ['time'],
    }
  )

export type RescheduleFormData = z.infer<typeof rescheduleSchema>

interface RescheduleBookingModalProps {
  currentDate: string
  currentTime: string
  isOpen: boolean
  loading: boolean
  onClose: () => void
  onConfirm: (newStartDatetime: string) => Promise<void>
}

export function RescheduleBookingModal({
  currentDate,
  currentTime,
  isOpen,
  loading,
  onClose,
  onConfirm,
}: RescheduleBookingModalProps) {
  const now = new Date()
  const nextHour = new Date(now.getTime() + 60 * 60 * 1000)
  const today = now.toLocaleDateString('en-CA')
  const defaultFutureDate = nextHour.toLocaleDateString('en-CA')
  const defaultFutureTime = `${String(nextHour.getHours()).padStart(2, '0')}:${String(nextHour.getMinutes()).padStart(2, '0')}`

  const isCurrentInFuture = (() => {
    if (!currentDate || !currentTime) return false
    const parsed = new Date(`${currentDate}T${currentTime}`)
    return !isNaN(parsed.getTime()) && parsed.getTime() > Date.now()
  })()

  const initialDate = isCurrentInFuture ? currentDate : defaultFutureDate
  const initialTime = isCurrentInFuture ? currentTime : defaultFutureTime

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RescheduleFormData>({
    resolver: zodResolver(rescheduleSchema),
    defaultValues: {
      date: initialDate,
      time: initialTime,
    },
  })

  const watchedTime = watch('time')

  if (!isOpen) return null

  const onSubmit = async (values: RescheduleFormData) => {
    const isoString = `${values.date}T${values.time}`
    await onConfirm(isoString)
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
            <div className="w-8 h-8 rounded-full bg-[#daf83c]/30 flex items-center justify-center text-[#2b3e02]">
              <Calendar size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#142216]">Reschedule Booking</h3>
              <p className="text-[11px] text-[#526353]">Pick a new future date and time</p>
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
          {/* Date Picker */}
          <div>
            <label className="text-xs font-semibold text-[#142216] block mb-1">
              New Pickup Date
            </label>
            <div className="liquid-capsule-input !pr-2">
              <div className="liquid-icon-bubble !w-8 !h-8">
                <Calendar size={14} className="text-[#84cc16]" />
              </div>
              <input
                type="date"
                min={today}
                {...register('date')}
                className="liquid-inner-input text-xs"
              />
            </div>
            {errors.date && (
              <p className="text-[11px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                <AlertCircle size={12} />
                <span>{errors.date.message}</span>
              </p>
            )}
          </div>

          {/* Time Picker */}
          <div>
            <label className="text-xs font-semibold text-[#142216] block mb-1">
              New Pickup Time{' '}
              <strong className="text-[#84cc16]">({formatTime12h(watchedTime)})</strong>
            </label>
            <div className="liquid-capsule-input !pr-2">
              <div className="liquid-icon-bubble !w-8 !h-8">
                <Clock size={14} className="text-[#84cc16]" />
              </div>
              <input
                type="time"
                {...register('time')}
                className="liquid-inner-input text-xs"
              />
            </div>
            {errors.time && (
              <p className="text-[11px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                <AlertCircle size={12} />
                <span>{errors.time.message}</span>
              </p>
            )}
          </div>

          <div className="p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/40 text-[11px] text-[#28382a] leading-relaxed">
            Rescheduling will reopen this booking for local verified drivers and notify them instantly.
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
              id="btn-confirm-reschedule"
              className="flex-1 btn-brand !py-2.5 text-xs font-bold shadow-md cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Rescheduling…' : 'Confirm & Reopen'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

