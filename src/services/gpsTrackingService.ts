import { supabase } from '@/config/supabase'
import {
  GPS_UPLOAD_INTERVAL_MS,
  GPS_ALERT_INTERVAL_MS,
} from '@/config/maps'

class GpsTrackingService {
  private activeBookingId: string | null = null
  private uploadIntervalId: any = null
  private alertIntervalId: any = null
  private isTracking = false
  private audioContext: AudioContext | null = null
  private lastAlertTime = 0
  private latestCoords: {
    lat: number
    lng: number
    accuracy?: number | null
    heading?: number | null
    speed?: number | null
    timestamp: number
  } | null = null

  /**
   * Start tracking driver for an active booking.
   */
  public startTracking(bookingId: string) {
    if (this.activeBookingId === bookingId && this.isTracking) {
      return
    }

    this.activeBookingId = bookingId
    this.isTracking = true

    if (this.uploadIntervalId) clearInterval(this.uploadIntervalId)
    this.uploadIntervalId = setInterval(() => {
      this.uploadLatestLocation()
    }, GPS_UPLOAD_INTERVAL_MS)
  }

  /**
   * Stop tracking driver (e.g. ride completed or cancelled).
   */
  public stopTracking() {
    this.isTracking = false
    this.activeBookingId = null
    this.latestCoords = null

    if (this.uploadIntervalId) {
      clearInterval(this.uploadIntervalId)
      this.uploadIntervalId = null
    }

    if (this.alertIntervalId) {
      clearInterval(this.alertIntervalId)
      this.alertIntervalId = null
    }

    if (this.audioContext) {
      try {
        this.audioContext.close()
      } catch {}
      this.audioContext = null
    }
  }

  /**
   * Update the current coordinates received from useDriverGps or Geolocation.
   */
  public updateCoordinates(coords: {
    lat: number
    lng: number
    accuracy?: number | null
    heading?: number | null
    speed?: number | null
    timestamp: number
  }) {
    this.latestCoords = coords
  }

  /**
   * Plays a subtle audible beep when location is required but unavailable.
   */
  public playLocationRequiredAlert() {
    const now = Date.now()
    if (now - this.lastAlertTime < GPS_ALERT_INTERVAL_MS) {
      return
    }
    this.lastAlertTime = now

    // Check document visibility
    if (typeof document !== 'undefined' && document.hidden) {
      return
    }

    try {
      if (typeof window !== 'undefined' && (window.AudioContext || (window as any).webkitAudioContext)) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
        if (!this.audioContext || this.audioContext.state === 'closed') {
          this.audioContext = new AudioCtx()
        }
        if (this.audioContext.state === 'suspended') {
          this.audioContext.resume()
        }

        const osc = this.audioContext.createOscillator()
        const gain = this.audioContext.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(587.33, this.audioContext.currentTime) // D5
        osc.frequency.setValueAtTime(880, this.audioContext.currentTime + 0.15) // A5

        gain.gain.setValueAtTime(0.2, this.audioContext.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.01, this.audioContext.currentTime + 0.35)

        osc.connect(gain)
        gain.connect(this.audioContext.destination)

        osc.start()
        osc.stop(this.audioContext.currentTime + 0.35)
      }
    } catch (e) {
      // Audio playback fails gracefully if not permitted yet
    }
  }

  /**
   * Push latest location to Supabase driver_locations table.
   */
  private async uploadLatestLocation() {
    if (!this.isTracking || !this.activeBookingId || !this.latestCoords) {
      return
    }

    try {
      const { error } = await supabase.rpc('upsert_driver_location', {
        p_booking_id: this.activeBookingId,
        p_lat: this.latestCoords.lat,
        p_lng: this.latestCoords.lng,
        p_accuracy: this.latestCoords.accuracy || null,
        p_heading: this.latestCoords.heading || null,
        p_speed: this.latestCoords.speed || null,
      })

      if (error) {
        // Fallback to direct upsert if RPC has an issue
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (user) {
          await supabase.from('driver_locations').upsert({
            driver_id: user.id,
            booking_id: this.activeBookingId,
            lat: this.latestCoords.lat,
            lng: this.latestCoords.lng,
            accuracy: this.latestCoords.accuracy || null,
            heading: this.latestCoords.heading || null,
            speed: this.latestCoords.speed || null,
            timestamp: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
        }
      }
    } catch (err) {
      console.warn('GPS location upload failed:', err)
    }
  }
}

export const gpsTrackingService = new GpsTrackingService()

