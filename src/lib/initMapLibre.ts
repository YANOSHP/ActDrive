import { setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

let initialized = false

/**
 * Lazily configures the MapLibre GL worker URL and CSS only when a map component mounts,
 * keeping maplibre-gl out of the initial entry bundle.
 */
export function ensureMapLibreReady(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  if (typeof setWorkerUrl === 'function') {
    setWorkerUrl(workerUrl)
  }
}
