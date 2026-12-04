import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { MapPin, RefreshCw, ShieldAlert, Navigation, X, CheckCircle2 } from 'lucide-react'
import { useDriverLocationAccess } from '@/hooks/useDriverLocationAccess'
import { currentPlatform, isStandaloneApp, locationHelp } from '@/lib/locationAccess'
import { openAppSettings } from '@/lib/geo'
import { isNativeApp } from '@/lib/native'

interface GateProps {
  /** Show the full-screen gate. */
  open: boolean
  /** Where the driver is: changes the wording only. */
  context: 'ride' | 'accept'
  /** Optional close (not offered during an active ride). */
  onClose?: () => void
}

/**
 * Full-screen location gate. Explains why location is needed and how to turn it on for this
 * device. It never opens fake settings URLs or reloads the page (both left the app blank).
 */
export function DriverLocationGate({ open, context, onClose }: GateProps) {
  const loc = useDriverLocationAccess()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!busy) return
    const t = setTimeout(() => setBusy(false), 2500)
    return () => clearTimeout(t)
  }, [busy])

  if (!open || loc.status === 'ready') return null

  const help = locationHelp(loc.status, currentPlatform(), isStandaloneApp(), isNativeApp)
  const isChecking = loc.status === 'checking'

  const handleAction = () => {
    setBusy(true)
    if (help.action === 'Open settings') void openAppSettings()
    loc.retry()
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={help.title}
    >
      <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-rose-200/80 p-6 shadow-2xl space-y-4 relative">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100 cursor-pointer"
          >
            <X size={16} className="text-slate-500" />
          </button>
        )}

        <div className="mx-auto w-16 h-16 rounded-full bg-rose-50 border-4 border-rose-100 flex items-center justify-center text-rose-600">
          {isChecking ? <Navigation size={28} className="animate-pulse" /> : <ShieldAlert size={30} />}
        </div>

        <div className="space-y-1.5 text-center">
          <h2 className="text-lg font-black text-slate-900 tracking-tight">{help.title}</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {context === 'ride'
              ? 'Your live location is required to continue this ride.'
              : 'Turn on location to accept rides.'}{' '}
            {help.why}
          </p>
        </div>

        <ol className="rounded-2xl bg-rose-50/70 border border-rose-100 p-3 space-y-2 list-none">
          {help.steps.map((step, i) => (
            <li key={i} className="flex gap-2 text-[11.5px] text-rose-900 leading-snug">
              <span className="shrink-0 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center mt-0.5">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        {loc.accuracy != null && (
          <p className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
            <MapPin size={10} /> Last GPS accuracy: ±{Math.round(loc.accuracy)} m
          </p>
        )}

        <button
          type="button"
          onClick={handleAction}
          disabled={busy}
          className="w-full py-3.5 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider shadow-lg shadow-rose-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
        >
          <RefreshCw size={14} className={busy || isChecking ? 'animate-spin' : ''} />
          <span>{busy ? 'Checking location…' : help.action}</span>
        </button>

        <p className="text-[10px] text-slate-400 text-center">
          ActDrive only uses your location while the app is open. It is shared with the car owner only during your ride.
        </p>
      </div>
    </div>,
    document.body
  )
}

/** Compact status strip for the driver home screen. */
export function DriverLocationBanner({ onOpenHelp }: { onOpenHelp: () => void }) {
  const loc = useDriverLocationAccess()

  if (loc.status === 'ready') {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#daf83c]/25 border border-[#84cc16]/30">
        <CheckCircle2 size={14} className="text-[#4d7c0f] shrink-0" />
        <p className="text-[11px] text-[#142216] font-semibold">
          Location on{loc.accuracy != null ? ` · ±${Math.round(loc.accuracy)} m` : ''} — you can accept rides
        </p>
      </div>
    )
  }

  const help = locationHelp(loc.status, currentPlatform(), isStandaloneApp(), isNativeApp)
  const isChecking = loc.status === 'checking'

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl border ${
        isChecking ? 'bg-amber-50 border-amber-200' : 'bg-rose-50 border-rose-200'
      }`}
    >
      {isChecking ? (
        <Navigation size={15} className="text-amber-600 shrink-0 animate-pulse" />
      ) : (
        <ShieldAlert size={15} className="text-rose-600 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-[11.5px] font-bold ${isChecking ? 'text-amber-900' : 'text-rose-900'}`}>{help.title}</p>
        <p className={`text-[10.5px] ${isChecking ? 'text-amber-800' : 'text-rose-800'}`}>
          {isChecking ? 'Finding your GPS position…' : 'You can’t accept rides until location is on.'}
        </p>
      </div>
      {!isChecking && (
        <button
          type="button"
          onClick={() => {
            if (help.action === 'Open settings') void openAppSettings()
            loc.retry()
            onOpenHelp()
          }}
          className="shrink-0 text-[11px] font-bold text-white bg-rose-600 rounded-full px-3 py-1.5 cursor-pointer"
        >
          {help.action}
        </button>
      )}
    </div>
  )
}
