import { useCallback, useEffect, useState } from 'react'
import { isNativeApp } from '@/lib/native'
import toast from 'react-hot-toast'
import { Bell, BellOff, BellRing } from 'lucide-react'
import { enableRideAlerts, getRideAlertState, type RideAlertState } from '@/lib/fcm'

type State = RideAlertState | 'checking'

/** Tracks whether this device will receive ride alerts while the app is closed. */
export function useRideAlerts() {
  const [state, setState] = useState<State>('checking')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setState(await getRideAlertState().catch(() => 'unsupported' as const))
  }, [])

  useEffect(() => {
    void refresh()
    // Permission can change in browser settings while the app is in the background.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  const enable = useCallback(async () => {
    setBusy(true)
    try {
      const next = await enableRideAlerts()
      setState(next)
      if (next === 'enabled') toast.success('Ride alerts are on for this phone.')
      else toast.error(STATE_HELP[next])
    } catch (err) {
      toast.error((err as Error)?.message || 'Could not turn on ride alerts. Please try again.')
      await refresh()
    } finally {
      setBusy(false)
    }
  }, [refresh])

  return { state, busy, enable }
}

const STATE_HELP: Record<RideAlertState, string> = {
  enabled: 'Ride alerts are on. New bookings in your city reach this phone even when ActDrive is closed.',
  'needs-permission': 'Allow notifications so new bookings reach you even when ActDrive is closed.',
  blocked: isNativeApp
    ? 'Notifications are turned off for ActDrive. Open your phone’s Settings → Apps → ActDrive → Notifications, turn them on, then come back.'
    : 'Notifications are blocked for ActDrive. Open your browser’s site settings for ActDrive, allow Notifications, then come back.',
  'install-required':
    'On iPhone, ride alerts work only from the installed app: tap Share → Add to Home Screen, then open ActDrive from your Home Screen.',
  unsupported:
    'This browser cannot receive ride alerts in the background. Use Chrome on Android, or install ActDrive to your Home Screen.',
}

/** Compact header control: shows alert status and turns alerts on with one tap. */
export function RideAlertsChip({ state, busy, enable }: ReturnType<typeof useRideAlerts>) {
  if (state === 'checking') return null
  const on = state === 'enabled'
  return (
    <button
      type="button"
      id="btn-ride-alerts"
      onClick={() => (on ? toast.success(STATE_HELP.enabled) : void enable())}
      disabled={busy}
      aria-label={on ? 'Ride alerts on' : 'Turn on ride alerts'}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer border"
      style={{
        background: on
          ? 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)'
          : 'linear-gradient(135deg, #fde68a 0%, #fcd34d 100%)',
        color: '#15220f',
        borderColor: 'rgba(255, 255, 255, 0.95)',
      }}
    >
      {on ? <BellRing size={13} /> : <BellOff size={13} />}
      <span>{busy ? 'Turning on…' : on ? 'Alerts on' : 'Turn on alerts'}</span>
    </button>
  )
}

/** Explains why alerts are off and how to fix it. Hidden once alerts are on. */
export function RideAlertsBanner({ state, busy, enable }: ReturnType<typeof useRideAlerts>) {
  if (state === 'checking' || state === 'enabled') return null
  const canTap = state === 'needs-permission'
  return (
    <div
      role="status"
      className="mb-3 p-3.5 rounded-2xl bg-amber-50/95 border border-amber-300/80 text-amber-950 shadow-sm"
    >
      <div className="flex items-start gap-2.5">
        <Bell size={18} className="shrink-0 mt-0.5 text-amber-700" />
        <div className="space-y-2 min-w-0">
          <p className="text-[13px] font-bold">Don’t miss new bookings</p>
          <p className="text-xs leading-relaxed">{STATE_HELP[state]}</p>
          {canTap && (
            <button
              type="button"
              id="btn-enable-ride-alerts"
              onClick={() => void enable()}
              disabled={busy}
              className="btn-brand !py-2 !px-4 text-xs font-bold"
            >
              {busy ? 'Turning on…' : 'Turn on ride alerts'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
