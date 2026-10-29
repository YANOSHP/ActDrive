import type { UserDoc, Booking, BookingNotification } from '../types/index.ts'

export type NotificationChannel = 'push' | 'whatsapp' | 'sms'

export interface NotificationParams {
  bookingId: string
  pickupArea: string
  dropoffArea: string
  date: string
  time: string
  carType: string
  transmission: string
  driverPay: number
  deepLink: string
  delayMinutes?: number
}

export interface NotificationResult {
  success: boolean
  channel: NotificationChannel
  providerMessageId?: string
  status: 'sent' | 'delivered' | 'failed' | 'skipped'
  error?: string
}

export interface NotificationProvider {
  name: string
  sendNotification(
    driver: UserDoc,
    templateKey: string,
    params: NotificationParams,
    channel: NotificationChannel
  ): Promise<NotificationResult>
}

export const DAILY_NOTIFICATION_CAP = 100
export const PER_ROUND_RECIPIENT_CAP = 15

/**
 * Builds safe notification text omitting sensitive owner phone numbers and exact private addresses.
 */
export function formatSafeNotificationMessage(
  template: string,
  params: NotificationParams
): string {
  let msg = template
  msg = msg.replace(/\{\{bookingId\}\}/g, params.bookingId)
  msg = msg.replace(/\{\{pickupArea\}\}/g, params.pickupArea)
  msg = msg.replace(/\{\{dropoffArea\}\}/g, params.dropoffArea)
  msg = msg.replace(/\{\{date\}\}/g, params.date)
  msg = msg.replace(/\{\{time\}\}/g, params.time)
  msg = msg.replace(/\{\{carType\}\}/g, params.carType)
  msg = msg.replace(/\{\{transmission\}\}/g, params.transmission)
  msg = msg.replace(/\{\{driverPay\}\}/g, String(params.driverPay))
  msg = msg.replace(/\{\{deepLink\}\}/g, params.deepLink)
  if (params.delayMinutes !== undefined) {
    msg = msg.replace(/\{\{delayMinutes\}\}/g, String(params.delayMinutes))
  }
  return msg
}

/**
 * Default templates for WhatsApp and SMS messages.
 */
export const NOTIFICATION_TEMPLATES: Record<string, Record<'whatsapp' | 'sms', string>> = {
  booking_open: {
    whatsapp:
      'ActDrive: New ride available in {{pickupArea}} -> {{dropoffArea}} on {{date}} at {{time}}. Vehicle: {{carType}} ({{transmission}}). Driver pay: ₹{{driverPay}}. View: {{deepLink}}',
    sms:
      'ActDrive: Ride in {{pickupArea}} -> {{dropoffArea}} on {{date}} {{time}}. Pay: Rs.{{driverPay}}. Open app: {{deepLink}}',
  },
  late_driver_alert: {
    whatsapp:
      'ActDrive Alert: Your driver for trip #{{bookingId}} may be delayed by ~{{delayMinutes}} mins. Tap to view status, wait, or cancel with 0 penalty: {{deepLink}}',
    sms:
      'ActDrive: Trip #{{bookingId}} driver may be delayed by ~{{delayMinutes}}m. Manage trip: {{deepLink}}',
  },
}

/**
 * Twilio Notification Provider implementation.
 * Supports WhatsApp and SMS with sandbox vs live routing.
 */
export class TwilioProvider implements NotificationProvider {
  name = 'Twilio'
  private notifyMode: 'sandbox' | 'live'
  private functionUrl: string

  constructor(notifyMode: 'sandbox' | 'live' = 'sandbox', functionUrl: string = '') {
    this.notifyMode = notifyMode
    this.functionUrl = functionUrl
  }

  async sendNotification(
    driver: UserDoc,
    templateKey: string,
    params: NotificationParams,
    channel: NotificationChannel
  ): Promise<NotificationResult> {
    // 1. Opt-in verification
    if (channel === 'whatsapp' && driver.whatsappOptIn === false) {
      return {
        success: false,
        channel,
        status: 'skipped',
        error: 'Driver opted out of WhatsApp notifications',
      }
    }
    if (channel === 'sms' && driver.smsOptIn === false) {
      return {
        success: false,
        channel,
        status: 'skipped',
        error: 'Driver opted out of SMS notifications',
      }
    }

    // 2. Sandbox mode check
    if (this.notifyMode === 'sandbox' && !driver.sandboxJoined) {
      // In sandbox mode, log and skip drivers who haven't joined the Twilio sandbox
      console.log(`[Twilio Sandbox] Simulated ${channel} to ${driver.phone}: template ${templateKey}`)
      return {
        success: true,
        channel,
        status: 'skipped',
        error: 'Sandbox mode: Driver has not joined Twilio sandbox',
      }
    }

    // 3. Format safe content
    const template =
      NOTIFICATION_TEMPLATES[templateKey]?.[channel === 'whatsapp' ? 'whatsapp' : 'sms'] ||
      'ActDrive: New trip update. View: {{deepLink}}'
    const messageContent = formatSafeNotificationMessage(template, params)

    // 4. Send via Edge Function if configured, or record simulated delivery
    if (this.functionUrl) {
      try {
        const res = await fetch(`${this.functionUrl}/dispatch-notifications`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: driver.phone,
            channel,
            body: messageContent,
            bookingId: params.bookingId,
            driverId: driver.uid,
          }),
        })
        const data = await res.json()
        return {
          success: res.ok,
          channel,
          providerMessageId: data.sid,
          status: res.ok ? 'sent' : 'failed',
          error: data.error,
        }
      } catch (err: any) {
        return {
          success: false,
          channel,
          status: 'failed',
          error: err.message,
        }
      }
    }

    // Fallback: successful simulation
    return {
      success: true,
      channel,
      providerMessageId: `tw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      status: 'sent',
    }
  }
}
