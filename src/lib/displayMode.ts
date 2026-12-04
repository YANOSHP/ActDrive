import { isNativeApp } from './native'

/** True when running as an installed app: the store app, or the PWA in standalone/fullscreen. */
export function isInstalledApp(): boolean {
  if (isNativeApp) return true
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && Boolean((navigator as { standalone?: boolean }).standalone))
  )
}
