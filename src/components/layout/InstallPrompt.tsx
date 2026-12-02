import { useState, useEffect } from 'react'
import { Download, X } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function InstallPrompt() {
  const { userDoc } = useAuth()
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [showPrompt, setShowPrompt] = useState(false)
  const [isIOS, setIsIOS] = useState(false)

  useEffect(() => {
    const dismissed = localStorage.getItem('actdrive_install_dismissed')
    if (dismissed && Date.now() - Number(dismissed) < 86400000 * 3) {
      return
    }

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator && (navigator as { standalone?: boolean }).standalone)
    if (isStandalone) {
      return
    }

    const userAgent = window.navigator.userAgent.toLowerCase()
    const iosDevice = /iphone|ipad|ipod/.test(userAgent)
    if (iosDevice && !('standalone' in window.navigator)) {
      setIsIOS(true)
      setShowPrompt(true)
      return
    }

    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      setShowPrompt(true)
    }

    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstallClick = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setShowPrompt(false)
    }
    setDeferredPrompt(null)
  }

  const handleDismiss = () => {
    setShowPrompt(false)
    localStorage.setItem('actdrive_install_dismissed', String(Date.now()))
  }

  if (!showPrompt) return null

  const hasBottomNav = Boolean(userDoc)

  return (
    <div
      className={`fixed left-4 right-4 z-40 max-w-md mx-auto ${
        hasBottomNav
          ? 'bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))]'
          : 'bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]'
      }`}
    >
      <div className="glass !p-3.5 shadow-2xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="liquid-icon-bubble !w-9 !h-9 shrink-0">
            <Download className="w-4 h-4 text-[#2b3e02]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#142216] truncate">Install ActDrive App</p>
            <p className="text-[11px] text-[#526353] truncate">
              {isIOS ? 'Tap Share and "Add to Home Screen"' : 'Instant access & live ride updates'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isIOS && deferredPrompt && (
            <button
              onClick={handleInstallClick}
              className="px-3.5 py-1.5 text-xs font-bold rounded-full transition-all shadow-sm border border-white/95"
              style={{
                background: 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)',
                color: '#15220f',
                boxShadow: '0 4px 12px rgba(185, 230, 25, 0.4), inset 0 1px 1px #fff',
              }}
            >
              Install
            </button>
          )}
          <button
            onClick={handleDismiss}
            aria-label="Dismiss install prompt"
            className="liquid-bubble-btn !w-7 !h-7 text-[#6e806f]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
