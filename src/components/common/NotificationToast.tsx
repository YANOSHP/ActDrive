import { AppNotification } from '@/types'

export interface NotificationToastProps {
  notif: AppNotification
  targetUrl?: string
  onDismiss: () => void
}

function getNotificationIcon(type: string): string {
  switch (type) {
    case 'urgent_booking':
      return '🚨'
    case 'reopened_booking':
      return '⚡'
    case 'cancel_requested':
      return '⚠️'
    case 'cancel_approved':
      return '✅'
    case 'cancel_rejected':
      return '❌'
    case 'cancel_escalated':
      return '⏳'
    case 'driver_accepted':
      return '🚘'
    case 'booking_updated':
      return '📝'
    case 'booking_extended':
      return '⏳'
    default:
      return '🔔'
  }
}

export function NotificationToast({ notif, targetUrl, onDismiss }: NotificationToastProps) {
  const isUrgent = notif.type === 'urgent_booking' || notif.type === 'cancel_requested'
  return (
    <div className="flex items-start gap-3 max-w-sm text-left">
      <div
        className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shadow-xs mt-0.5 ${
          isUrgent
            ? 'bg-gradient-to-br from-red-500 to-rose-600 text-white animate-bounce'
            : 'bg-gradient-to-br from-[#daf83c] to-[#bde51b] text-[#15220f]'
        }`}
      >
        {getNotificationIcon(notif.type)}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-[#142216] leading-snug">{notif.title}</p>
        <p className="text-[11px] text-[#526353] leading-snug line-clamp-2 mt-0.5">
          {notif.message}
        </p>
        {targetUrl && (
          <button
            type="button"
            onClick={() => {
              onDismiss()
              window.location.href = targetUrl
            }}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#2b3e02] bg-[#daf83c]/60 hover:bg-[#daf83c] px-2.5 py-1 rounded-full transition-all cursor-pointer"
          >
            <span>{notif.type === 'driver_accepted' ? 'View Driver →' : 'View Details →'}</span>
          </button>
        )}
      </div>
    </div>
  )
}
