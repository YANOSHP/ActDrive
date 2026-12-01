import { useState } from 'react'
import { AlertTriangle, MapPin, RefreshCw, Settings, ShieldAlert } from 'lucide-react'

export interface LocationRequiredAlertProps {
  isVisible: boolean
  errorReason?: string | null
  accuracy?: number | null
  onRetry?: () => void
}

export function LocationRequiredAlert({
  isVisible,
  errorReason,
  accuracy,
  onRetry,
}: LocationRequiredAlertProps) {
  const [isRetrying, setIsRetrying] = useState(false)

  if (!isVisible) return null

  const handleRetry = () => {
    setIsRetrying(true)
    if (onRetry) onRetry()
    setTimeout(() => {
      setIsRetrying(false)
    }, 1500)
  }

  const handleOpenSettings = () => {
    // Attempt standard settings URL scheme or prompt user
    if (typeof window !== 'undefined') {
      window.open('app-settings:', '_system')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-sm rounded-3xl bg-white border border-rose-200/80 p-6 shadow-2xl text-center space-y-4">
        {/* Warning Badge Icon */}
        <div className="mx-auto w-16 h-16 rounded-full bg-rose-50 border-4 border-rose-100 flex items-center justify-center text-rose-600 animate-pulse">
          <ShieldAlert size={32} />
        </div>

        {/* Title & Description */}
        <div className="space-y-1.5">
          <h2 className="text-lg font-black text-slate-900 tracking-tight">Location Required</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your location is required to continue this ride. Please ensure GPS and device location
            services are turned on.
          </p>
        </div>

        {/* Status Callout Box */}
        <div className="rounded-2xl bg-rose-50/70 border border-rose-100 p-3 text-left space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
            <AlertTriangle size={13} className="shrink-0 text-rose-600" />
            <span>GPS Tracking Suspended</span>
          </div>
          <p className="text-[11px] text-rose-700 leading-snug">
            {errorReason || 'Location access is turned off or signal is lost.'}
          </p>
          {accuracy !== undefined && accuracy !== null && (
            <div className="text-[10px] text-slate-500 pt-0.5 flex items-center gap-1">
              <MapPin size={10} />
              <span>Current GPS Accuracy: ±{Math.round(accuracy)} m</span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="space-y-2 pt-2">
          <button
            type="button"
            onClick={handleRetry}
            disabled={isRetrying}
            className="w-full py-3.5 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider shadow-lg shadow-rose-600/30 transition-all flex items-center justify-center gap-2"
          >
            <RefreshCw size={14} className={isRetrying ? 'animate-spin' : ''} />
            <span>{isRetrying ? 'Checking GPS...' : 'Retry GPS Connection'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenSettings}
            className="w-full py-2.5 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-all flex items-center justify-center gap-1.5"
          >
            <Settings size={13} />
            <span>Device Location Settings</span>
          </button>
        </div>

        <p className="text-[10px] text-slate-400">
          ActDrive requires continuous GPS during active trips for safety and payment validation.
        </p>
      </div>
    </div>
  )
}

