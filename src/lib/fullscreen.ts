/** True when running as an installed app (standalone or fullscreen display mode). */
export function isInstalledApp(): boolean {
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && Boolean((navigator as { standalone?: boolean }).standalone))
  )
}

/**
 * In a mobile browser tab (not the installed app, which is already fullscreen via the
 * manifest), enter fullscreen on the first user tap so the status bar and the
 * navigation strip are hidden. Browsers only allow fullscreen from a user gesture.
 */
export function enableMobileFullscreen(): void {
  const isTouch = window.matchMedia('(pointer: coarse)').matches
  const el = document.documentElement
  if (!isTouch || isInstalledApp() || typeof el.requestFullscreen !== 'function') return

  const enter = () => {
    if (document.fullscreenElement) return
    el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
      /* Denied or unsupported (e.g. iPhone Safari): keep the normal layout. */
    })
  }

  // Re-arm after the user leaves fullscreen (back gesture), on their next tap.
  document.addEventListener('pointerup', enter, { passive: true })
}
