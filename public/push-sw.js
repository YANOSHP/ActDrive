// Custom Web Push & Notification Click Handler imported by Workbox Service Worker
self.addEventListener('push', (event) => {
  let payload = {
    title: 'ActDrive',
    body: 'You have a new ride update.',
    url: '/',
    bookingId: '',
  }

  try {
    if (event.data) {
      const parsed = event.data.json()
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || parsed.message || payload.body,
        url: parsed.url || (parsed.bookingId ? `/booking/${parsed.bookingId}` : '/'),
        bookingId: parsed.bookingId || '',
      }
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text()
    }
  }

  const options = {
    body: payload.body,
    icon: '/images/actdrive-logo.jpg',
    badge: '/images/actdrive-logo.jpg',
    tag: payload.bookingId ? `actdrive-${payload.bookingId}` : 'actdrive-notification',
    renotify: true,
    data: {
      url: payload.url,
      bookingId: payload.bookingId,
    },
  }

  event.waitUntil(self.registration.showNotification(payload.title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = (event.notification.data && event.notification.data.url) || '/'

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.navigate(targetUrl).catch(() => {})
            return client.focus()
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl)
        }
      })
  )
})
