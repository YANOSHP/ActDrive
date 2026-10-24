import { useState } from 'react'
import { isSupabaseConfigured } from '@/config/supabase'
import { saveSupabaseUser } from '@/services/supabaseService'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/store/authStore'
import { T } from '@/constants/text'
import { UserRole, UserDoc } from '@/types'
import toast from 'react-hot-toast'
import { Car } from 'lucide-react'

const SteeringIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="3" />
    <line x1="12" y1="2" x2="12" y2="9" />
    <line x1="4.93" y1="6.93" x2="9.17" y2="9.17" />
    <line x1="19.07" y1="6.93" x2="14.83" y2="9.17" />
  </svg>
)

const roles: { value: UserRole; title: string; desc: string; icon: React.ReactNode }[] = [
  {
    value: 'owner',
    title: T.roleOwner,
    desc: T.roleOwnerDesc,
    icon: <Car size={26} />,
  },
  {
    value: 'driver',
    title: T.roleDriver,
    desc: T.roleDriverDesc,
    icon: <SteeringIcon />,
  },
]

export default function RoleSelectPage() {
  const { user } = useAuth()
  const [selected, setSelected] = useState<UserRole | null>(null)
  const [loading, setLoading] = useState(false)

  const handleContinue = async () => {
    if (!selected || !user) return
    setLoading(true)

    const userRecord: UserDoc = {
      uid: user.uid,
      name: user.displayName || (selected === 'driver' ? 'Demo Driver' : 'Demo Owner'),
      phone: user.phoneNumber || user.phone || '',
      role: selected,
      roles: [selected],
      city: 'Mumbai',
      createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
    }

    if (isSupabaseConfigured) {
      try {
        await saveSupabaseUser(userRecord)
      } catch {
        toast.error(T.errorGeneric)
      }
    }

    // Always update local session
    const existing = localStorage.getItem('drivergo_mock_session')
    const parsed = existing ? JSON.parse(existing) : { user }
    parsed.user = user
    parsed.userDoc = userRecord
    localStorage.setItem('drivergo_mock_session', JSON.stringify(parsed))
    useAuthStore.getState().setUserDoc(userRecord)
    setLoading(false)
  }

  return (
    <div className="min-h-svh flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden">
      <div className="w-full max-w-sm relative z-10">
        <div className="flex flex-col items-center mb-6">
          <div className="relative mb-3">
            <div className="w-16 h-16 rounded-3xl flex items-center justify-center shadow-xl backdrop-blur-md"
              style={{
                background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.7))',
                boxShadow: '0 12px 30px rgba(70, 95, 80, 0.15)',
                border: '1.5px solid rgba(255, 255, 255, 0.95)'
              }}>
              <span className="text-3xl">🚗</span>
            </div>
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#daf83c] shadow-md border-2 border-white" />
          </div>
          <h1 className="text-3xl font-editorial font-bold text-[#142216] text-center tracking-wide">{T.roleSelectTitle}</h1>
          <p className="text-[#526353] text-xs text-center mt-1">{T.roleSelectSubtitle}</p>
        </div>

        <div className="space-y-3 mb-6">
          {roles.map((role) => {
            const isSelected = selected === role.value
            return (
              <button
                key={role.value}
                id={`role-${role.value}`}
                onClick={() => setSelected(role.value)}
                className="w-full text-left rounded-3xl p-4 transition-all duration-200 cursor-pointer border"
                style={{
                  background: isSelected
                    ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, rgba(240, 250, 243, 0.75) 100%)'
                    : 'linear-gradient(135deg, rgba(255, 255, 255, 0.75) 0%, rgba(240, 248, 242, 0.45) 100%)',
                  borderColor: isSelected ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.85)',
                  boxShadow: isSelected
                    ? '0 12px 30px -4px rgba(70, 95, 80, 0.16), 0 0 18px 2px rgba(185, 225, 255, 0.55), inset 0 2px 3px #fff'
                    : '0 4px 14px rgba(70, 95, 80, 0.06), inset 0 1.5px 2px #fff',
                  backdropFilter: 'blur(20px)',
                  transform: isSelected ? 'scale(1.015)' : 'scale(1)',
                }}
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border border-white/90 shadow-sm"
                    style={{
                      background: isSelected
                        ? 'linear-gradient(135deg, #daf83c 0%, #bde51b 100%)'
                        : 'rgba(255, 255, 255, 0.85)',
                      color: '#15220f',
                    }}>
                    {role.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-[#142216] text-base">{role.title}</p>
                    <p className="text-xs text-[#526353] mt-0.5">{role.desc}</p>
                  </div>
                  <div className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all"
                    style={{
                      borderColor: isSelected ? '#bde51b' : 'rgba(160, 180, 160, 0.6)',
                      background: isSelected ? '#daf83c' : 'transparent',
                    }}>
                    {isSelected && <div className="w-2 h-2 bg-[#15220f] rounded-full" />}
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        <button
          id="btn-continue-role"
          className="btn-brand"
          disabled={!selected || loading}
          onClick={handleContinue}
        >
          {loading ? (
            <div className="w-5 h-5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
          ) : (
            'Continue'
          )}
        </button>
      </div>
    </div>
  )
}
