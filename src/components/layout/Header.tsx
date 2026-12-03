import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { signOutSupabase } from '@/services/supabaseService'
import { useAuthStore } from '@/store/authStore'
import { useAuth } from '@/hooks/useAuth'
import { useNotifications } from '@/hooks/useNotifications'
import { NotificationsModal } from '@/components/common/NotificationsModal'
import {
  ChevronLeft,
  LogOut,
  User,
  Settings,
  FileText,
  Bell,
  HelpCircle,
} from 'lucide-react'
import { StoredImage } from '@/components/common/StoredMedia'

interface HeaderProps {
  title: string
  showBack?: boolean
  showLogout?: boolean
  left?: React.ReactNode
  right?: React.ReactNode
}

export function Header({ title, showBack, showLogout = true, left, right }: HeaderProps) {
  const navigate = useNavigate()
  const { userDoc, driverDoc } = useAuth()
  const { reset } = useAuthStore()
  const isUnapprovedDriver =
    userDoc?.role === 'driver' && !(driverDoc?.approved && driverDoc?.status === 'approved')
  const { unreadCount } = useNotifications()
  const [menuOpen, setMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // Close menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleLogout = async () => {
    try {
      await signOutSupabase()
    } finally {
      reset()
      navigate('/login')
    }
  }

  const initial = (userDoc?.name || 'U').charAt(0).toUpperCase()

  return (
    <header className="sticky top-0 z-40 px-4 pb-1 pt-[calc(0.625rem+env(safe-area-inset-top,0px))]">
      <div className="liquid-header-bar relative">
        <div className="flex items-center shrink-0 min-w-[2.5rem]">
          {left ? (
            left
          ) : showBack ? (
            <button
              id="btn-back"
              onClick={() => navigate(-1)}
              className="liquid-bubble-btn"
              aria-label="Go back"
            >
              <ChevronLeft size={20} />
            </button>
          ) : (
            <div className="w-10 h-10 flex items-center justify-center">
              <img
                src="/images/actdrive-logo.jpg"
                alt="ActDrive"
                className="w-8 h-8 rounded-full object-cover border border-white/90 shadow-xs"
              />
            </div>
          )}
        </div>

        <h1 className="flex-1 min-w-0 font-bold text-center text-[#142216] text-lg sm:text-xl tracking-wide leading-tight px-2 truncate">
          {title}
        </h1>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Notification Bell with Realtime Unread Counter (hidden for unapproved drivers) */}
          {!isUnapprovedDriver && (
            <button
              id="btn-header-notifications"
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="liquid-bubble-btn relative"
              aria-label="Notifications"
              title="Notifications"
            >
              <Bell size={18} className="text-[#142216]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#142216] text-[#daf83c] border-2 border-white text-[9px] font-black flex items-center justify-center shadow-xs animate-pulse">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
          )}

          {right ? (
            right
          ) : (
            <div className="relative" ref={menuRef}>
              {/* User Avatar Bubble with Dropdown Trigger */}
              <button
                id="btn-user-menu"
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                className="liquid-bubble-btn !p-0.5 overflow-hidden border border-white/90 shadow-sm transition-transform active:scale-95"
                aria-label="User Menu"
              >
                {userDoc?.avatarUrl ? (
                  <StoredImage
                    src={userDoc.avatarUrl}
                    alt={userDoc.name || 'User'}
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-gradient-to-br from-[#daf83c] to-[#bde51b] flex items-center justify-center font-bold text-xs text-[#15220f]">
                    {initial}
                  </div>
                )}
              </button>

            {/* Glass Dropdown Menu */}
            {menuOpen && (
              <div
                className="absolute right-0 mt-2 w-48 rounded-2xl border border-white/95 shadow-2xl p-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(255, 255, 255, 0.95) 0%, rgba(240, 250, 243, 0.9) 100%)',
                  backdropFilter: 'blur(24px)',
                }}
              >
                {/* User snippet */}
                <div className="px-3 py-2 border-b border-white/70">
                  <p className="text-xs font-bold text-[#142216] truncate">
                    {userDoc?.name || 'User'}
                  </p>
                  <p className="text-[10px] text-[#526353] font-mono truncate">
                    {userDoc?.phone}
                  </p>
                </div>

                <div className="py-1">
                  {!isUnapprovedDriver && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        navigate('/profile')
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#142216] hover:bg-white/80 rounded-xl transition-colors"
                    >
                      <User size={14} className="text-[#84cc16]" />
                      <span>My Profile</span>
                    </button>
                  )}

                  <button
                    id="menu-rates-and-terms"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      navigate('/rates-and-terms')
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#142216] hover:bg-white/80 rounded-xl transition-colors"
                  >
                    <FileText size={14} className="text-[#84cc16]" />
                    <span>Rates & Terms</span>
                  </button>

                  {!isUnapprovedDriver && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        navigate('/settings')
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#142216] hover:bg-white/80 rounded-xl transition-colors"
                    >
                      <Settings size={14} className="text-[#84cc16]" />
                      <span>Settings</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      navigate('/support')
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#142216] hover:bg-white/80 rounded-xl transition-colors"
                  >
                    <HelpCircle size={14} className="text-[#84cc16]" />
                    <span>Help &amp; Support</span>
                  </button>
                </div>

                <div className="pt-1 border-t border-white/70">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      handleLogout()
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                  >
                    <LogOut size={14} />
                    <span>Log Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        </div>
      </div>

      <NotificationsModal
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
    </header>
  )
}

