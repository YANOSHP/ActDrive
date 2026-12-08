import { useEffect, useRef } from 'react'
import { CheckCircle2, MapPin, Navigation } from 'lucide-react'
import toast from 'react-hot-toast'
import { useDriverLocationAccess } from '@/hooks/useDriverLocationAccess'
import { isNativeApp } from '@/lib/native'

interface GateProps {
  /** Triggers the native location permission / GPS request when true. */
  open: boolean
  /** Where the driver is: changes wording if needed. */
  context: 'ride' | 'accept'
  /** Optional close callback. */
  onClose?: () => void
}

/**
 * Native location permission trigger. Never shows a custom blocked popup or manual
 * Chrome settings instructions; instead triggers the native Android / browser
 * foreground location permission request ("Allow this time" / "Allow while using").
 */
export function DriverLocationGate({ open, context, onClose }: GateProps) {
  const loc = useDriverLocationAccess()
  const promptedRef = useRef(false)

  useEffect(() => {
    if (!open) {
      promptedRef.current = false
      return
    }
    if (loc.status === 'ready') {
      onClose?.()
      return
    }
    if (!promptedRef.current) {
      promptedRef.current = true
      loc.retry()
      if (loc.status === 'denied') {
        toast.error(
          context === 'ride'
            ? 'Please allow location access to continue this ride.'
            : 'Please allow location access to accept rides.'
        )
      }
      onClose?.()
    }
  }, [open, loc, context, onClose])

  return null
}

/** Compact status strip for the driver home screen. */
export function DriverLocationBanner({ onOpenHelp: _onOpenHelp }: { onOpenHelp?: () => void }) {
  const loc = useDriverLocationAccess()

  if (loc.status === 'ready') {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#daf83c]/25 border border-[#84cc16]/30">
        <CheckCircle2 size={14} className="text-[#4d7c0f] shrink-0" />
        <p className="text-[11px] text-[#142216] font-semibold">
          Location on{loc.accuracy != null ? ` · ±${Math.round(loc.accuracy)} m` : ''}
        </p>
      </div>
    )
  }

  const isChecking = loc.status === 'checking'

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl border ${
        isChecking ? 'bg-amber-50 border-amber-200' : 'bg-white/85 border-[#142216]/15'
      }`}
    >
      {isChecking ? (
        <Navigation size={15} className="text-amber-600 shrink-0 animate-pulse" />
      ) : (
        <MapPin size={15} className="text-[#4d7c0f] shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[11.5px] font-bold text-[#142216]">
          {isChecking ? 'Detecting your location…' : 'Location access needed'}
        </p>
        <p className="text-[10.5px] text-[#526353]">
          {isChecking
            ? 'Finding your GPS position…'
            : 'Allow location while using the app to accept rides.'}
        </p>
      </div>
      {!isChecking && (
        <button
          type="button"
          onClick={() => {
            loc.retry()
            if (!isNativeApp && loc.status === 'denied') {
              toast.error('Location is blocked by your browser. Allow location in browser site settings, then tap again.')
            } else if (loc.status === 'off') {
              toast('Turn on device GPS/Location to continue.', { icon: '📍' })
            }
          }}
          className="shrink-0 text-[11px] font-bold text-[#15220f] bg-[#daf83c] rounded-full px-3 py-1.5 cursor-pointer shadow-2xs"
        >
          Allow Location
        </button>
      )}
    </div>
  )
}
