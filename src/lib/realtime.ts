import { supabase, isSupabaseConfigured } from '@/config/supabase'
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'

export interface TableSubscriptionSpec {
  table: string
  schema?: string
  event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE'
  filter?: string
  shouldNotify?: (payload: RealtimePostgresChangesPayload<Record<string, any>>) => boolean
}

export interface ResilientSubscriptionOptions {
  channelPrefix: string
  tables: TableSubscriptionSpec[]
  onEvent: (payload?: RealtimePostgresChangesPayload<Record<string, any>>) => void
  onReconnect?: () => void
  debounceMs?: number
}

/**
 * Creates a resilient Supabase Realtime subscription with:
 * - Automatic reconnect with exponential backoff on CHANNEL_ERROR / TIMED_OUT / CLOSED
 * - Automatic re-sync when the browser comes back online or the tab becomes visible
 * - Debounced event delivery to prevent duplicate refetches during multi-row updates
 */
export function createResilientRealtimeSubscription({
  channelPrefix,
  tables,
  onEvent,
  onReconnect,
  debounceMs = 150,
}: ResilientSubscriptionOptions): () => void {
  if (!isSupabaseConfigured) {
    return () => {}
  }

  let active = true
  let currentChannel: RealtimeChannel | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let attempt = 0
  let hadDisconnected = false

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }

  const clearDebounceTimer = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
  }

  const triggerCallback = (payload?: RealtimePostgresChangesPayload<Record<string, any>>) => {
    if (!active) return
    if (debounceMs <= 0) {
      onEvent(payload)
      return
    }
    clearDebounceTimer()
    debounceTimer = setTimeout(() => {
      if (active) onEvent(payload)
    }, debounceMs)
  }

  const teardownChannel = () => {
    if (currentChannel) {
      const ch = currentChannel
      currentChannel = null
      try {
        supabase.removeChannel(ch)
      } catch {
        // ignore cleanup errors
      }
    }
  }

  const scheduleReconnect = () => {
    if (!active || reconnectTimer !== null) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return

    const delayMs = Math.min(30000, 1000 * Math.pow(2, attempt))
    attempt = Math.min(attempt + 1, 5)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (active) connect()
    }, delayMs)
  }

  const connect = () => {
    if (!active) return
    clearReconnectTimer()
    teardownChannel()

    const uniqueName = `${channelPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    let channel = supabase.channel(uniqueName)

    for (const spec of tables) {
      const pgConfig: Record<string, any> = {
        event: spec.event || '*',
        schema: spec.schema || 'public',
        table: spec.table,
      }
      if (spec.filter) {
        pgConfig.filter = spec.filter
      }

      channel = channel.on(
        'postgres_changes' as any,
        pgConfig,
        (payload: RealtimePostgresChangesPayload<Record<string, any>>) => {
          if (!active) return
          if (spec.shouldNotify && !spec.shouldNotify(payload)) {
            return
          }
          triggerCallback(payload)
        }
      )
    }

    currentChannel = channel.subscribe((status) => {
      if (!active) return
      if (status === 'SUBSCRIBED') {
        const wasReconnecting = hadDisconnected
        attempt = 0
        hadDisconnected = false
        if (wasReconnecting) {
          onReconnect?.()
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        hadDisconnected = true
        scheduleReconnect()
      }
    })
  }

  const handleOnline = () => {
    if (!active) return
    attempt = 0
    connect()
    onReconnect?.()
  }

  const handleVisibilityChange = () => {
    if (!active || typeof document === 'undefined') return
    if (document.visibilityState === 'visible') {
      onReconnect?.()
    }
  }

  connect()

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline)
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }

  return () => {
    active = false
    clearReconnectTimer()
    clearDebounceTimer()
    teardownChannel()
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }
}
