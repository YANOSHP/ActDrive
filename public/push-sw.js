// Web Push and notification-click handling, imported by the Workbox service worker.
// Runs even when ActDrive is closed (subject to the phone's notification settings).
const RIDE_ALERT_TYPES = ['booking_created', 'urgent_booking', 'ride_reopened']

self.addEventListener('push', (event) => {
  let msg = {}
  try {
    msg = event.data ? event.data.json() : {}
  } catch {
    msg = { body: event.data ? event.data.text() : '' }
  }

  const bookingId = msg.bookingId || ''
  const isRideAlert = RIDE_ALERT_TYPES.includes(msg.type)
  const title = msg.title || 'ActDrive'
  const options = {
    body: msg.body || msg.message || 'You have a new ride update.',
    icon: '/images/actdrive-logo.jpg',
    badge: '/images/actdrive-logo.jpg',
    // One notification per booking: "taken"/"expired" updates replace the earlier alert.
    tag: msg.tag || (bookingId ? `booking-${bookingId}` : 'actdrive-notification'),
    renotify: !msg.silent,
    silent: Boolean(msg.silent),
    requireInteraction: isRideAlert,
    vibrate: isRideAlert ? [300, 120, 300, 120, 300] : undefined,
    timestamp: Date.now(),
    data: { url: msg.url || '/', bookingId },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus()
          if ('navigate' in client) await client.navigate(targetUrl).catch(() => {})
          return
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(targetUrl)
    })
  )
})
