import { useEffect } from 'react'

/**
 * Keeps the screen on while `active` (e.g. during a ride), so the browser keeps delivering GPS
 * updates — web apps stop receiving location when the screen locks. The lock is released by the
 * browser whenever the app is hidden, so it is re-acquired on return. Silently does nothing where
 * the Wake Lock API is unavailable.
 */
export function useScreenWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return
    let lock: any = null
    let cancelled = false

    const acquire = async () => {
      if (cancelled || document.hidden) return
      try {
        lock = await (navigator as any).wakeLock.request('screen')
      } catch {
        // Denied (battery saver, unsupported context) — tracking still works while the screen is on.
      }
    }
    const onVisibility = () => {
      if (!document.hidden) void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      try {
        lock?.release?.()
      } catch {
        // ignore
      }
    }
  }, [active])
}
