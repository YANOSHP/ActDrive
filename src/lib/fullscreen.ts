/** True when running as an installed app (standalone or fullscreen display mode). */
export function isInstalledApp(): boolean {
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && Boolean((navigator as { standalone?: boolean }).standalone))
  )
}

/**
 * On touch devices, enter fullscreen on the first user tap so the status bar and the
 * Android navigation strip are hidden. This also covers installed apps that the OS
 * launched in standalone mode despite the manifest's `display: fullscreen`.
 * Browsers only allow fullscreen from a user gesture.
 */
export function enableMobileFullscreen(): void {
  const isTouch = window.matchMedia('(pointer: coarse)').matches
  const el = document.documentElement
  if (!isTouch || typeof el.requestFullscreen !== 'function') return
  if (window.matchMedia('(display-mode: fullscreen)').matches) return

  const enter = () => {
    if (document.fullscreenElement) return
    el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
      /* Denied or unsupported (e.g. iPhone Safari): keep the normal layout. */
    })
  }

  // Re-arm after the user leaves fullscreen (back gesture), on their next tap.
  document.addEventListener('pointerup', enter, { passive: true })
}
