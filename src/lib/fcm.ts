import toast from 'react-hot-toast'

/**
 * Requests browser notification permission using standard Web Notifications API.
 */
export async function requestNotificationPermission(_userId?: string): Promise<string | null> {
  try {
    if (!('Notification' in window)) {
      return null
    }

    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      return null
    }

    return 'browser-notifications-granted'
  } catch (error) {
    console.warn('Notification permission error:', error)
    return null
  }
}

/**
 * Initializes foreground notifications listener.
 */
export async function setupForegroundNotifications() {
  return () => {}
}
