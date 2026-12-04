import { registerSW } from 'virtual:pwa-register'
import { isNativeApp } from './native'

/**
 * Keeps every open copy of ActDrive on the latest deploy.
 *
 * Without this, an installed app or long-lived tab kept running the build it first loaded
 * (including that build's backend settings) until it was fully closed and reopened, which
 * is how an owner on an old build saved a booking to the retired database.
 */
export function registerAppUpdates(): void {
  // The store app ships its code inside the package and is updated through the store.
  if (isNativeApp || !('serviceWorker' in navigator)) return

  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => {
        if (navigator.onLine) registration.update().catch(() => {})
      }
      // Look for a new deploy whenever the app is opened or brought back to the foreground.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
      window.addEventListener('online', check)
      // Long-open screens (e.g. a driver's ride feed) still pick up deploys.
      window.setInterval(check, 30 * 60 * 1000)
    },
    // A new version is active: load it, but never wipe what someone is typing.
    onNeedReload() {
      const isTyping = () => {
        const el = document.activeElement
        return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'))
      }
      if (document.visibilityState === 'hidden' || !isTyping()) {
        window.location.reload()
        return
      }
      const reloadWhenHidden = () => {
        if (document.visibilityState === 'hidden') window.location.reload()
      }
      document.addEventListener('visibilitychange', reloadWhenHidden)
      document.addEventListener(
        'focusout',
        () => window.setTimeout(() => !isTyping() && window.location.reload(), 1500),
        { once: true }
      )
    },
  })
}
