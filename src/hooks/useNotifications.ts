import React, { useEffect, useState, useCallback } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { AppNotification } from '@/types'
import {
  fetchUserNotifications,
  subscribeToNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  playNotificationSound,
  triggerBrowserNotification,
} from '@/services/notificationService'
import { NotificationToast } from '@/components/common/NotificationToast'
import toast from 'react-hot-toast'

// Deduplicate audio chime & toasts across multiple hook consumers (e.g. Header + Modal)
const seenNotificationIds = new Set<string>()

export function useNotifications() {
  const { user, userDoc } = useAuth()
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(true)

  const role = userDoc?.role || 'owner'
  const userId = user?.uid

  const load = useCallback(() => {
    if (!userId) {
      setNotifications([])
      setLoading(false)
      return
    }

    fetchUserNotifications(userId, role)
      .then((res) => {
        setNotifications(res)
        setLoading(false)
      })
      .catch((err) => {
        console.error('Failed to load notifications:', err)
        setLoading(false)
      })
  }, [userId, role])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!userId) return

    // Setup realtime subscription
    const unsub = subscribeToNotifications(userId, role, (newNotif) => {
      // Prepend notification
      setNotifications((prev) => {
        if (prev.some((n) => n.id === newNotif.id)) return prev
        return [newNotif, ...prev]
      })

      // Audio feedback & native web notification (deduplicated across component instances)
      if (!seenNotificationIds.has(newNotif.id)) {
        seenNotificationIds.add(newNotif.id)
        if (seenNotificationIds.size > 200) {
          const first = seenNotificationIds.keys().next().value
          if (first) seenNotificationIds.delete(first)
        }

        playNotificationSound()

        const targetUrl = newNotif.bookingId
          ? role === 'driver'
            ? `/ride/${newNotif.bookingId}`
            : `/booking/${newNotif.bookingId}`
          : undefined

        triggerBrowserNotification(newNotif.title, newNotif.message, targetUrl)

        // Interactive in-app Toast banner with action button
        toast(
          (t) =>
            React.createElement(NotificationToast, {
              notif: newNotif,
              targetUrl,
              onDismiss: () => toast.dismiss(t.id),
            }),
          {
            duration: 6000,
            position: 'top-right',
            style: {
              background: 'rgba(255, 255, 255, 0.95)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(218, 248, 60, 0.6)',
              boxShadow: '0 8px 30px rgba(21, 34, 15, 0.15)',
              borderRadius: '1.25rem',
              padding: '12px 14px',
            },
          }
        )
      }
    })

    // Listen to local read updates
    const handleRead = () => load()
    window.addEventListener('actdrive_notification_read', handleRead)
    window.addEventListener('actdrive_notification_read_all', handleRead)

    return () => {
      unsub()
      window.removeEventListener('actdrive_notification_read', handleRead)
      window.removeEventListener('actdrive_notification_read_all', handleRead)
    }
  }, [userId, role, load])

  const handleMarkAsRead = useCallback(
    async (id: string) => {
      if (!userId) return
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
      await markNotificationAsRead(id, userId, role)
    },
    [userId, role]
  )

  const handleMarkAllAsRead = useCallback(async () => {
    if (!userId) return
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    await markAllNotificationsAsRead(userId, role)
  }, [userId, role])

  const unreadCount = notifications.filter((n) => !n.read).length

  return {
    notifications,
    unreadCount,
    hasUnread: unreadCount > 0,
    markAsRead: handleMarkAsRead,
    markAllAsRead: handleMarkAllAsRead,
    refresh: load,
    loading,
  }
}
