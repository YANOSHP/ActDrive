import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useNotifications } from '@/hooks/useNotifications'
import { useAuth } from '@/hooks/useAuth'
import { AppNotification } from '@/types'
import {
  Bell,
  X,
  CheckCheck,
  Car,
  Clock,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Inbox,
  FileText,
} from 'lucide-react'

interface NotificationsModalProps {
  isOpen: boolean
  onClose: () => void
}

function timeAgo(isoString: string): string {
  try {
    const ms = Date.now() - new Date(isoString).getTime()
    const mins = Math.floor(ms / (1000 * 60))
    if (mins < 1) return 'Just now'
    if (mins < 60) return `${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    return `${days}d ago`
  } catch {
    return 'Recently'
  }
}

export function NotificationsModal({ isOpen, onClose }: NotificationsModalProps) {
  const navigate = useNavigate()
  const { userDoc } = useAuth()
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications()
  const [filter, setFilter] = useState<'all' | 'unread'>('all')

  if (!isOpen) return null

  const isDriver = userDoc?.role === 'driver'

  const filtered = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications

  const handleNotificationClick = async (notif: AppNotification) => {
    if (!notif.read) {
      await markAsRead(notif.id)
    }
    onClose()
    if (userDoc?.role === 'admin' && notif.type === 'cancel_escalated') {
      navigate('/admin/cancellations')
      return
    }
    if (notif.bookingId) {
      if (isDriver) {
        navigate(`/ride/${notif.bookingId}`)
      } else {
        navigate(`/booking/${notif.bookingId}`)
      }
    }
  }

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'urgent_booking':
        return <AlertCircle size={16} className="text-red-600 animate-pulse" />
      case 'reopened_booking':
        return <Clock size={16} className="text-orange-600" />
      case 'cancel_requested':
        return <AlertCircle size={16} className="text-amber-600" />
      case 'cancel_approved':
        return <CheckCheck size={16} className="text-emerald-700" />
      case 'cancel_rejected':
        return <X size={16} className="text-rose-600" />
      case 'cancel_escalated':
        return <Clock size={16} className="text-amber-700" />
      case 'booking_updated':
        return <FileText size={16} className="text-blue-600" />
      case 'booking_extended':
        return <Clock size={16} className="text-purple-600" />
      case 'driver_accepted':
        return <Car size={16} className="text-[#15220f]" />
      case 'booking_created':
        return <Bell size={16} className="text-[#2b3e02]" />
      case 'ride_started':
        return <Clock size={16} className="text-[#2b3e02]" />
      case 'ride_completed':
        return <ShieldCheck size={16} className="text-emerald-700" />
      default:
        return <AlertCircle size={16} className="text-[#526353]" />
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 pt-16 md:pt-20"
      style={{ background: 'rgba(21, 34, 22, 0.55)', backdropFilter: 'blur(8px)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="glass !p-0 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200 border border-white/90 shadow-2xl rounded-3xl flex flex-col max-h-[82vh]">
        {/* Header */}
        <div className="p-4 border-b border-white/60 flex items-center justify-between bg-white/70">
          <div className="flex items-center gap-2">
            <div className="liquid-icon-bubble !w-9 !h-9 text-[#2b3e02]">
              <Bell size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-[#142216]">Notifications</h3>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#daf83c] text-[#15220f] border border-white/80 shadow-2xs">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#526353]">Live alerts for rides & driver updates</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="text-[11px] font-bold text-[#2b3e02] hover:underline px-2 py-1 flex items-center gap-1 cursor-pointer"
                title="Mark all as read"
              >
                <CheckCheck size={14} />
                <span className="hidden sm:inline">Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="liquid-bubble-btn !w-8 !h-8 text-[#526353] hover:text-[#142216]"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="px-4 py-2 border-b border-white/40 flex items-center gap-2 bg-white/40">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
              filter === 'all'
                ? 'bg-[#142216] text-[#daf83c] shadow-xs'
                : 'bg-white/60 text-[#526353] hover:bg-white'
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
              filter === 'unread'
                ? 'bg-[#142216] text-[#daf83c] shadow-xs'
                : 'bg-white/60 text-[#526353] hover:bg-white'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>

        {/* List of Notifications */}
        <div className="overflow-y-auto flex-1 p-3 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center flex flex-col items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-white/80 border border-white flex items-center justify-center mb-3 text-[#6e806f] shadow-xs">
                <Inbox size={24} />
              </div>
              <p className="text-sm font-bold text-[#142216]">No notifications yet</p>
              <p className="text-xs text-[#526353] max-w-xs mt-1">
                {filter === 'unread'
                  ? 'You are all caught up! No unread notifications.'
                  : 'You will receive instant alerts here whenever a ride is booked or a driver accepts your ride.'}
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                onClick={() => handleNotificationClick(item)}
                className={`p-3 rounded-2xl transition-all cursor-pointer border relative text-left group ${
                  item.read
                    ? 'bg-white/60 border-white/80 hover:bg-white/80'
                    : 'bg-white/95 border-[#daf83c] shadow-xs hover:shadow-md'
                }`}
              >
                {!item.read && (
                  <span className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full bg-[#95bb03] shadow-xs animate-pulse" />
                )}

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#daf83c] to-[#bde51b] flex items-center justify-center shrink-0 border border-white shadow-xs mt-0.5">
                    {getNotificationIcon(item.type)}
                  </div>

                  <div className="flex-1 min-w-0 pr-4">
                    <div className="flex items-center justify-between mb-0.5">
                      <h4
                        className={`text-xs truncate ${
                          item.read ? 'font-semibold text-[#142216]' : 'font-bold text-[#142216]'
                        }`}
                      >
                        {item.title}
                      </h4>
                      <span className="text-[10px] text-[#6e806f] shrink-0">
                        {timeAgo(item.createdAt)}
                      </span>
                    </div>

                    <p className="text-[11px] text-[#526353] leading-relaxed line-clamp-2">
                      {item.message}
                    </p>

                    {item.bookingId && (
                      <div className="flex items-center gap-1 text-[11px] font-bold text-[#2b3e02] mt-2 group-hover:translate-x-0.5 transition-transform">
                        <span>View Ride #{item.bookingId}</span>
                        <ArrowRight size={11} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
