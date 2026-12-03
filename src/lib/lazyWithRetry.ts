import { ComponentType, lazy } from 'react'

const CHUNK_RELOAD_KEY = 'actdrive_chunk_reload_at'
const RELOAD_COOLDOWN_MS = 15_000

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|error loading dynamically imported module/i

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return CHUNK_ERROR_PATTERN.test(message)
}

export async function reloadAppForUpdate(force = false): Promise<boolean> {
  try {
    if (!force) {
      const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0')
      if (lastReload && Date.now() - lastReload < RELOAD_COOLDOWN_MS) {
        return false
      }
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
    } else {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY)
    }

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined)
      await reg?.update().catch(() => undefined)
    }
  } catch {
    // Ignore storage or service worker errors and proceed with reload
  }

  window.location.reload()
  return true
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(() =>
    factory().catch(async (error) => {
      if (isChunkLoadError(error)) {
        const reloaded = await reloadAppForUpdate(false)
        if (reloaded) {
          // Keep Suspense pending while the browser reloads the new version
          return new Promise<{ default: T }>(() => {})
        }
      }
      throw error
    })
  )
}
