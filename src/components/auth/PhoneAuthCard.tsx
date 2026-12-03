import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  checkPhoneRegistration,
  signInWithSupabasePhone,
} from '@/services/supabaseService'
import {
  AuthFlowMode,
  isValidIndianPhoneDigits,
  normalizeIndianPhone,
  resolveDemoUidForPhone,
  validatePreOtpPhoneStatus,
} from '@/lib/authFlow'
import { T } from '@/constants/text'
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import toast from 'react-hot-toast'

const isDemoLoginEnabled =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true'

interface PhoneAuthCardProps {
  mode: AuthFlowMode
}

const MODE_CONFIG: Record<
  AuthFlowMode,
  {
    badge: string
    title: string
    subtitle: string
    cta: string
    icon: React.ReactNode
  }
> = {
  register_owner: {
    badge: 'Owner Registration',
    title: 'Register as Car Owner',
    subtitle:
      'Enter your mobile number to verify via OTP and create your Car Owner account.',
    cta: 'Verify Mobile & Register',
    icon: <Car size={16} className="text-[#15220f]" />,
  },
  register_driver: {
    badge: 'Driver Registration',
    title: 'Register as Driver',
    subtitle:
      'Verify your mobile number via OTP, then submit your personal details, driving licence, vehicle & documents.',
    cta: 'Verify Mobile & Continue',
    icon: <UserCheck size={16} className="text-[#15220f]" />,
  },
  login: {
    badge: 'Existing Users',
    title: 'Sign In to ActDrive',
    subtitle:
      'Enter your registered mobile number. We will automatically detect your Owner or Driver account.',
    cta: 'Send Login OTP',
    icon: <ShieldCheck size={16} className="text-[#15220f]" />,
  },
}

export function PhoneAuthCard({ mode }: PhoneAuthCardProps) {
  const storageKey = `actdrive_auth_phone_${mode}`
  const [phoneDigits, setPhoneDigits] = useState(() => {
    try {
      return sessionStorage.getItem(storageKey) || ''
    } catch {
      return ''
    }
  })
  const [loading, setLoading] = useState(false)
  const [inlineHint, setInlineHint] = useState<'signin' | 'register' | null>(null)
  const navigate = useNavigate()

  const cfg = MODE_CONFIG[mode]
  const isValidPhone = isValidIndianPhoneDigits(phoneDigits)

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '')
    if (raw.length <= 10) {
      setPhoneDigits(raw)
      try {
        sessionStorage.setItem(storageKey, raw)
      } catch {
        // ignore
      }
      if (inlineHint) setInlineHint(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!isValidPhone) {
      toast.error('Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.')
      return
    }

    const fullPhoneNumber = normalizeIndianPhone(phoneDigits)
    const isDemoPhone = isDemoLoginEnabled && Boolean(resolveDemoUidForPhone(fullPhoneNumber))
    setLoading(true)
    setInlineHint(null)

    try {
      // Check database registration status before sending OTP
      if (isSupabaseConfigured && !isDemoPhone) {
        const regCheck = await checkPhoneRegistration(fullPhoneNumber)
        const validation = validatePreOtpPhoneStatus(mode, regCheck.exists, false)
        if (!validation.allowed) {
          toast.error(validation.error || 'Action not allowed.')
          setInlineHint(validation.redirectHint || null)
          setLoading(false)
          return
        }
      } else if (!isSupabaseConfigured && !isDemoLoginEnabled) {
        throw new Error('Authentication service is not configured.')
      }

      if (isSupabaseConfigured) {
        const { error } = await signInWithSupabasePhone(fullPhoneNumber)
        if (error) {
          if (!isDemoLoginEnabled) {
            throw error
          }
          console.warn('Supabase SMS OTP notice:', error.message)
          toast.success(`OTP requested for ${fullPhoneNumber}. (Enter code on next screen)`)
        } else {
          toast.success(`OTP sent successfully to ${fullPhoneNumber}`)
        }
      } else {
        toast.success(`Demo mode: Proceeding with ${fullPhoneNumber}`)
      }

      navigate('/otp', {
        state: {
          phone: fullPhoneNumber,
          mode,
          role: mode === 'register_driver' ? 'driver' : 'owner',
        },
      })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send OTP'
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-emerald-200/40 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-lime-200/40 blur-3xl" />
      </div>

      <div className="w-full max-w-sm relative z-10">
        {/* Top Back & Brand */}
        <div className="flex items-center justify-between mb-4">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="liquid-bubble-btn !w-9 !h-9"
            aria-label="Back to welcome"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="flex items-center gap-2">
            <img
              src="/images/actdrive-logo.jpg"
              alt="ActDrive"
              className="w-7 h-7 rounded-full object-cover border border-white shadow-xs"
            />
            <span className="font-bold text-sm text-[#142216]">{T.appName}</span>
          </div>
          <div className="w-9" />
        </div>

        <div className="glass p-5 shadow-2xl">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-8 h-8 rounded-full bg-[#daf83c] border border-white flex items-center justify-center shadow-xs shrink-0">
              {cfg.icon}
            </div>
            <span className="badge badge-open text-[10px]">{cfg.badge}</span>
          </div>

          <h1 className="text-2xl font-bold text-[#142216] leading-tight mb-1">
            {cfg.title}
          </h1>
          <p className="text-xs text-[#526353] leading-relaxed mb-5">
            {cfg.subtitle}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="phone-input" className="input-label ml-1">
                Mobile Number
              </label>
              <div className="liquid-capsule-input">
                <div className="flex items-center gap-1 px-3 py-1 bg-white/70 rounded-full border border-white/90 text-xs font-bold text-[#142216] select-none shrink-0">
                  <span>🇮🇳</span>
                  <span>+91</span>
                </div>
                <input
                  id="phone-input"
                  type="tel"
                  inputMode="numeric"
                  placeholder="98765 43210"
                  value={phoneDigits}
                  onChange={handlePhoneChange}
                  className="liquid-inner-input font-mono tracking-wider text-base"
                  maxLength={10}
                  autoFocus
                  required
                />
                <div className="liquid-icon-bubble !w-9 !h-9">
                  <Phone size={15} />
                </div>
              </div>
              <div className="flex justify-between items-center mt-1.5 px-1">
                <span className="text-[11px] text-[#526353]">
                  Enter 10-digit mobile number
                </span>
                <span className="text-[11px] font-mono text-[#526353]">
                  {phoneDigits.length}/10
                </span>
              </div>
            </div>

            {inlineHint === 'signin' && (
              <div className="p-3 rounded-2xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 flex items-center justify-between gap-2">
                <span>Already registered?</span>
                <button
                  type="button"
                  onClick={() => navigate('/signin')}
                  className="font-bold underline cursor-pointer shrink-0"
                >
                  Sign In Instead →
                </button>
              </div>
            )}

            {inlineHint === 'register' && (
              <div className="p-3 rounded-2xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 space-y-2">
                <p className="font-semibold">Number not registered yet.</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/register/owner')}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-white border border-amber-300 font-bold text-[11px] cursor-pointer"
                  >
                    Register Owner
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/register/driver')}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-[#daf83c] border border-white font-bold text-[11px] text-[#15220f] cursor-pointer"
                  >
                    Register Driver
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              id="btn-send-otp"
              className="btn-brand"
              disabled={!isValidPhone || loading}
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="w-5 h-5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
                  <span>Checking &amp; Sending OTP...</span>
                </div>
              ) : (
                <>
                  <span>{cfg.cta}</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>

          {/* Cross-navigation link */}
          <div className="mt-5 pt-4 border-t border-white/60 text-center text-xs text-[#526353]">
            {mode === 'login' ? (
              <span>
                New to ActDrive?{' '}
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="font-bold text-[#142216] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </span>
            ) : (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => navigate('/signin')}
                  className="font-bold text-[#142216] hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
