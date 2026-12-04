/**
 * Driver location access: permission + GPS status classification and device-specific help.
 *
 * ActDrive is a web app (PWA). A web page cannot open the phone's Settings app or switch GPS on
 * itself, and it cannot track location while the app is closed or the screen is locked. What it
 * can do:
 *  - read the site's location permission (Permissions API) and be told when it changes;
 *  - ask for a position, which shows the browser's permission prompt and, on Android Chrome,
 *    the system "Turn on device location" dialog when GPS is off;
 *  - keep the screen on during a ride (Wake Lock) so tracking continues.
 */

export type LocationPermission = 'granted' | 'denied' | 'prompt' | 'unknown'

export type LocationStatus =
  /** Waiting for the first position after starting or resuming. */
  | 'checking'
  /** Fresh position available. */
  | 'ready'
  /** Permission not asked yet — show an explanation before the browser prompt. */
  | 'needs_permission'
  /** The driver (or the browser) blocked location for ActDrive. */
  | 'denied'
  /** Device location / GPS is switched off or no position can be found. */
  | 'off'
  /** Had a position but no update for too long (weak signal, GPS turned off mid-ride). */
  | 'stale'
  /** Browser has no geolocation, or the page isn't on HTTPS. */
  | 'unsupported'

export type DevicePlatform = 'android' | 'ios' | 'desktop'

export function detectPlatform(userAgent: string, maxTouchPoints = 0): DevicePlatform {
  const ua = userAgent || ''
  if (/android/i.test(ua)) return 'android'
  // iPadOS reports itself as Mac; touch support gives it away.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && maxTouchPoints > 1)) return 'ios'
  return 'desktop'
}

/**
 * Turns a GeolocationPositionError code into a status.
 * code 1 means "permission denied" — but browsers also report it when the site is allowed and the
 * *device* blocks location (GPS off, or the browser app itself lacks the OS permission). The site
 * permission tells the two apart.
 */
export function classifyPositionError(code: number, permission: LocationPermission): LocationStatus {
  if (code === 1) return permission === 'granted' ? 'off' : 'denied'
  if (code === 2) return 'off'
  // 3 = timeout: still searching for a fix.
  return 'checking'
}

export function canAcceptRides(status: LocationStatus): boolean {
  return status === 'ready'
}

export interface LocationHelp {
  title: string
  why: string
  steps: string[]
  /** Label for the main action button. */
  action: string
}

const WHY =
  'ActDrive uses your location to confirm pickup and drop-off, share your live position with the car owner, and keep both of you safe.'

export function locationHelp(
  status: LocationStatus,
  platform: DevicePlatform,
  standalone: boolean,
  /** Inside the Google Play / App Store app: the permission belongs to the app itself. */
  nativeApp = false
): LocationHelp {
  if (nativeApp) {
    const native = nativeLocationHelp(status, platform)
    if (native) return native
  }
  switch (status) {
    case 'needs_permission':
      return {
        title: 'Allow location access',
        why: WHY,
        steps: ['Tap “Allow location” below, then choose “Allow” (or “Allow while using the app”).'],
        action: 'Allow location',
      }
    case 'denied':
      if (platform === 'android') {
        return {
          title: 'Location is blocked for ActDrive',
          why: WHY,
          // The installed app is a Chrome WebAPK: its own App info has no location entry.
          // Location is held by Chrome, per website.
          steps: standalone
            ? [
                'Open the Chrome app → ⋮ menu → Settings → Site settings → Location.',
                'Under “Blocked”, tap the ActDrive site and choose “Allow”.',
                'Also check Android Settings → Apps → Chrome → Permissions → Location is “Allow”.',
                'Come back to ActDrive and tap “Check again”.',
              ]
            : [
                'Tap the icon at the left of the address bar (🔒 or ⚙).',
                'Open “Permissions” → “Location” and choose “Allow”.',
                'Tap “Check again”.',
              ],
          action: 'Check again',
        }
      }
      if (platform === 'ios') {
        return {
          title: 'Location is blocked for ActDrive',
          why: WHY,
          steps: [
            'Open the Settings app → Privacy & Security → Location Services and make sure it is On.',
            'In the same list open “Safari Websites” and choose “While Using the App”.',
            standalone
              ? 'Come back to ActDrive and tap “Check again”. If it is still blocked, open the site in Safari once, tap “aA” → Website Settings → Location → Allow.'
              : 'In Safari tap “aA” → Website Settings → Location → Allow, then tap “Check again”.',
          ],
          action: 'Check again',
        }
      }
      return {
        title: 'Location is blocked for ActDrive',
        why: WHY,
        steps: [
          'Click the icon at the left of the address bar and set Location to “Allow”.',
          'Click “Check again”.',
        ],
        action: 'Check again',
      }
    case 'off':
      if (platform === 'android') {
        return {
          title: 'Turn on device location',
          why: WHY,
          steps: [
            'Tap “Turn on location” below — your phone may ask to switch location on; tap “OK”.',
            'If nothing appears: swipe down from the top of the screen and tap the “Location” tile.',
            'Make sure your browser (Chrome) is allowed location in Settings → Apps → Chrome → Permissions.',
          ],
          action: 'Turn on location',
        }
      }
      if (platform === 'ios') {
        return {
          title: 'Turn on Location Services',
          why: WHY,
          steps: [
            'Open the Settings app → Privacy & Security → Location Services and switch it On.',
            'In the same list set “Safari Websites” to “While Using the App”.',
            'Come back to ActDrive and tap “Check again”.',
          ],
          action: 'Check again',
        }
      }
      return {
        title: 'Location is unavailable',
        why: WHY,
        steps: ['Turn on location services for this device and browser, then click “Check again”.'],
        action: 'Check again',
      }
    case 'stale':
      return {
        title: 'Waiting for GPS signal',
        why: WHY,
        steps: [
          'Keep ActDrive open on screen — your phone pauses location when the app is in the background.',
          'Move to an open area away from tall buildings if the signal is weak.',
          'Check that device location is still switched on.',
        ],
        action: 'Check again',
      }
    case 'unsupported':
      return {
        title: 'Location isn’t available in this browser',
        why: WHY,
        steps: ['Open ActDrive in Chrome (Android) or Safari (iPhone) and allow location.'],
        action: 'Check again',
      }
    default:
      return {
        title: 'Finding your location…',
        why: WHY,
        steps: ['Keep ActDrive open on screen with location switched on.'],
        action: 'Check again',
      }
  }
}

function nativeLocationHelp(status: LocationStatus, platform: DevicePlatform): LocationHelp | null {
  if (status === 'denied') {
    return {
      title: 'Location is blocked for ActDrive',
      why: WHY,
      steps:
        platform === 'ios'
          ? [
              'Tap “Open settings” below.',
              'Tap Location and choose “While Using the App” (or “Always”), and turn on Precise Location.',
              'Come back to ActDrive — it continues automatically.',
            ]
          : [
              'Tap “Open settings” below.',
              'Open Permissions → Location, choose “Allow only while using the app” and turn on “Use precise location”.',
              'Come back to ActDrive — it continues automatically.',
            ],
      action: 'Open settings',
    }
  }
  if (status === 'off') {
    return platform === 'ios'
      ? {
          title: 'Turn on Location Services',
          why: WHY,
          steps: [
            'Open the Settings app → Privacy & Security → Location Services and switch it On.',
            'Come back to ActDrive and tap “Check again”.',
          ],
          action: 'Check again',
        }
      : {
          title: 'Turn on device location',
          why: WHY,
          steps: [
            'Tap “Turn on location” below and choose “OK” when your phone asks.',
            'If nothing appears: swipe down from the top of the screen and tap the “Location” tile.',
          ],
          action: 'Turn on location',
        }
  }
  if (status === 'stale') {
    return {
      title: 'Waiting for GPS signal',
      why: WHY,
      steps: [
        'Move to an open area away from tall buildings if the signal is weak.',
        'Check that device location is still switched on.',
      ],
      action: 'Check again',
    }
  }
  return null
}

// ─── Browser helpers (guarded: never throw) ─────────────────────────────────────────────────

export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      (navigator as any).standalone === true
    )
  } catch {
    return false
  }
}

export function currentPlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'desktop'
  return detectPlatform(navigator.userAgent, navigator.maxTouchPoints || 0)
}

export function geolocationSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.geolocation) &&
    (typeof window === 'undefined' || window.isSecureContext !== false)
  )
}

/**
 * Reads the site's location permission and calls `onChange` when it changes (e.g. the driver
 * allows it in Settings and returns). Returns a cleanup function.
 */
export async function watchLocationPermission(
  onChange: (p: LocationPermission) => void
): Promise<{ initial: LocationPermission; stop: () => void }> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return { initial: 'unknown', stop: () => {} }
    }
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName })
    const read = (): LocationPermission =>
      status.state === 'granted' || status.state === 'denied' || status.state === 'prompt' ? status.state : 'unknown'
    const handler = () => onChange(read())
    status.addEventListener?.('change', handler)
    return { initial: read(), stop: () => status.removeEventListener?.('change', handler) }
  } catch {
    return { initial: 'unknown', stop: () => {} }
  }
}
