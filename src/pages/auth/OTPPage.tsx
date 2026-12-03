import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  verifySupabasePhoneOtp,
  signInWithSupabasePhone,
  fetchSupabaseUser,
  saveSupabaseUser,
  updateSupabaseUserProfile,
  fetchSupabaseDriver,
  signOutSupabase,
} from '@/services/supabaseService'
import {
  AuthFlowMode,
  resolveAuthenticatedDestination,
  resolveDemoUidForPhone,
} from '@/lib/authFlow'
import { formatPhoneDisplay } from '@/lib/phone'
import { useAuthStore, AuthUser } from '@/store/authStore'
import { T } from '@/constants/text'
import toast from 'react-hot-toast'
import { ArrowRight, RefreshCw, ArrowLeft, User } from 'lucide-react'
import { UserRole, UserDoc } from '@/types'

export default function OTPPage() {
  const { state } = useLocation() as {
    state: { phone: string; mode?: AuthFlowMode; role?: 'owner' | 'driver' } | null
  }
  const navigate = useNavigate()
  const { setUser, setUserDoc, setDriverDoc, reset } = useAuthStore()
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [countdown, setCountdown] = useState(30)
  const [ownerNamePrompt, setOwnerNamePrompt] = useState(false)
  const [ownerName, setOwnerName] = useState('')
  const [verifiedUid, setVerifiedUid] = useState<string | null>(null)
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])

  const OTP_STORAGE_KEY = 'actdrive_otp_pending'
  const cachedOtpState = (() => {
    try {
      const raw = sessionStorage.getItem(OTP_STORAGE_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })()

  const phone = state?.phone || cachedOtpState?.phone || ''
  const authMode: AuthFlowMode =
    state?.mode ||
    cachedOtpState?.mode ||
    (state?.role === 'driver' ? 'register_driver' : 'register_owner')
  const selectedRole: UserRole =
    authMode === 'register_driver' ? 'driver' : state?.role || cachedOtpState?.role || 'owner'

  useEffect(() => {
    if (phone) {
      try {
        sessionStorage.setItem(
          OTP_STORAGE_KEY,
          JSON.stringify({ phone, mode: authMode, role: selectedRole })
        )
      } catch {
        // ignore
      }
    }
  }, [phone, authMode, selectedRole])

  // Warn before accidental refresh while OTP or Owner Name registration is in progress
  useEffect(() => {
    if (!phone) return
    const hasProgress = ownerNamePrompt || otp.some(Boolean)
    if (!hasProgress) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [phone, ownerNamePrompt, otp])

  useEffect(() => {
    if (!phone) {
      navigate('/login', { replace: true })
      return
    }
    inputRefs.current[0]?.focus()
  }, [phone, navigate])

  useEffect(() => {
    if (countdown === 0) return
    const t = setInterval(() => setCountdown((c) => c - 1), 1000)
    return () => clearInterval(t)
  }, [countdown])

  const handleChange = (idx: number, val: string) => {
    if (!/^\d*$/.test(val)) return
    const next = [...otp]
    next[idx] = val.slice(-1)
    setOtp(next)
    if (val && idx < 5) {
      inputRefs.current[idx + 1]?.focus()
    }
  }

  const handleKeyDown = (idx: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !otp[idx] && idx > 0) {
      inputRefs.current[idx - 1]?.focus()
    }
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (text.length === 6) {
      setOtp(text.split(''))
      inputRefs.current[5]?.focus()
    }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    const code = otp.join('')
    if (code.length !== 6) {
      toast.error('Please enter all 6 digits of the verification code.')
      return
    }

    setLoading(true)
    try {
      let uid = ''
      let userPhone = phone

      const isDemoLoginEnabled =
        import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true'

      const knownDemoUid = isDemoLoginEnabled ? resolveDemoUidForPhone(phone) : null

      if (isSupabaseConfigured) {
        const { data, error } = await verifySupabasePhoneOtp(phone, code)
        if (knownDemoUid) {
          uid = knownDemoUid
        } else if (error) {
          if (!isDemoLoginEnabled) {
            throw error
          }
          console.warn('Supabase OTP verification message:', error.message)
          uid = 'user-' + phone.slice(-6)
        } else if (data?.user) {
          uid = data.user.id
          userPhone = data.user.phone || phone
        } else {
          if (!isDemoLoginEnabled) {
            throw new Error('Invalid or expired OTP code.')
          }
          uid = 'user-' + phone.slice(-6)
        }
      } else {
        if (!isDemoLoginEnabled) {
          throw new Error('Authentication service is not configured.')
        }
        uid = knownDemoUid || ('demo-user-' + phone.slice(-4))
      }

      setVerifiedUid(uid)

      const appUser: AuthUser = {
        id: uid,
        uid: uid,
        phone: userPhone,
        phoneNumber: userPhone,
      }

      // 1. Fetch existing user record in Supabase users table
      let existingUserDoc: UserDoc | null = null
      if (isSupabaseConfigured) {
        existingUserDoc = await fetchSupabaseUser(uid)
      }

      // Enforce Login vs Registration rules:
      // - Unregistered users cannot sign in via /signin (unless demo mode)
      if (authMode === 'login' && !existingUserDoc && isSupabaseConfigured && !knownDemoUid) {
        await signOutSupabase()
        reset()
        toast.error('This mobile number is not registered. Please register as an Owner or Driver first.')
        navigate('/login', { replace: true })
        return
      }

      let activeUserDoc: UserDoc
      if (!existingUserDoc) {
        const newDoc: UserDoc = {
          uid,
          name: '',
          phone: userPhone,
          role: selectedRole,
          roles: [selectedRole],
          city: '',
          createdAt: {
            toDate: () => new Date(),
            toMillis: () => Date.now(),
            seconds: Math.floor(Date.now() / 1000),
            nanoseconds: 0,
          },
        }
        if (isSupabaseConfigured) {
          await saveSupabaseUser(newDoc)
        }
        activeUserDoc = newDoc
      } else {
        // Keep existing role intact — never overwrite or duplicate roles
        activeUserDoc = existingUserDoc
        if (authMode === 'register_owner' || authMode === 'register_driver') {
          toast.success('This number is already registered. Signing you into your existing account.')
        }
      }

      const driverDoc =
        activeUserDoc.role === 'driver' && isSupabaseConfigured
          ? await fetchSupabaseDriver(uid)
          : null

      setUser(appUser)
      setUserDoc(activeUserDoc)
      setDriverDoc(driverDoc)

      localStorage.setItem(
        'actdrive_mock_session',
        JSON.stringify({
          user: appUser,
          userDoc: activeUserDoc,
          driverDoc,
        })
      )

      // 2. Route automatically based on verified role & profile/approval status
      const dest = resolveAuthenticatedDestination(activeUserDoc, driverDoc)
      if (dest.role === 'owner' && dest.route === '/owner/setup') {
        toast.success('Mobile verified! Please complete your Owner profile to continue.')
      } else if (dest.role === 'driver') {
        if (dest.route === '/onboarding') {
          toast.success('Please complete your driver verification details & documents.')
        } else if (dest.route === '/pending') {
          toast.success('Your driver application is awaiting verification approval.')
        } else {
          toast.success('Welcome back, Driver!')
        }
      } else {
        toast.success('Logged in successfully!')
      }

      try {
        sessionStorage.removeItem(OTP_STORAGE_KEY)
        sessionStorage.removeItem(`actdrive_auth_phone_${authMode}`)
      } catch {
        // ignore
      }
      navigate(dest.route, { replace: true })
    } catch (err: unknown) {
      console.error('Verify OTP Error:', err)
      toast.error('Verification failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleSaveOwnerName = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!verifiedUid) return
    const trimmed = ownerName.trim()
    if (trimmed) {
      try {
        if (isSupabaseConfigured) {
          await updateSupabaseUserProfile(verifiedUid, { name: trimmed })
        }
        const state = useAuthStore.getState()
        if (state.userDoc) {
          state.setUserDoc({ ...state.userDoc, name: trimmed })
        }
      } catch (e) {
        console.warn('Could not save name:', e)
      }
    }
    try {
      sessionStorage.removeItem(OTP_STORAGE_KEY)
      sessionStorage.removeItem(`actdrive_auth_phone_${authMode}`)
    } catch {
      // ignore
    }
    toast.success('Welcome to ActDrive!')
    navigate('/', { replace: true })
  }

  const handleResend = async () => {
    if (resending || countdown > 0) return
    setResending(true)

    try {
      if (isSupabaseConfigured) {
        await signInWithSupabasePhone(phone)
      }
      setCountdown(30)
      toast.success('New OTP sent to your phone!')
    } catch (err: unknown) {
      console.error('Resend OTP error:', err)
      toast.error('Failed to resend OTP. Please try changing number.')
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] relative overflow-hidden">
      {/* Background Ambience */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-emerald-200/40 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-lime-200/40 blur-3xl" />
      </div>

      <div className="w-full max-w-sm relative z-10">
        {/* Logo */}
        <div className="flex flex-col items-center mb-6">
          <div className="relative mb-3">
            <div className="w-20 h-20 rounded-full p-0.5 bg-gradient-to-b from-white via-white/80 to-[#daf83c]/50 shadow-xl ring-2 ring-white/90">
              <img
                src="/images/actdrive-logo.jpg"
                alt="ActDrive"
                className="w-full h-full rounded-full object-cover shadow-inner"
              />
            </div>
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#daf83c] shadow-md border-2 border-white" />
          </div>
          <h1 className="text-3xl font-bold text-[#142216] tracking-wide mb-1">
            {T.appName}
          </h1>
          <p className="text-[#526353] text-xs tracking-widest uppercase">{T.appTagline}</p>
        </div>

        {/* Modal: Minimal Name Collection for New Owners */}
        {ownerNamePrompt ? (
          <div className="glass p-6 shadow-2xl animate-in fade-in duration-200">
            <h2 className="text-2xl font-bold text-[#142216] mb-1">Welcome!</h2>
            <p className="text-xs text-[#526353] mb-5">
              What should your drivers call you?
            </p>

            <form onSubmit={handleSaveOwnerName} className="space-y-4">
              <div>
                <label className="input-label ml-1">Your Full Name</label>
                <div className="liquid-capsule-input">
                  <div className="liquid-icon-bubble">
                    <User size={18} />
                  </div>
                  <input
                    type="text"
                    className="liquid-inner-input"
                    placeholder="e.g. Priya Sharma"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              <button type="submit" className="btn-brand">
                <span>Continue to Dashboard</span>
                <ArrowRight size={18} />
              </button>
            </form>
          </div>
        ) : (
          /* Normal OTP Form */
          <div className="glass p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-2xl font-bold text-[#142216]">
                Verify Mobile
              </h2>
              <span className="badge badge-open text-[10px] uppercase tracking-wide">
                {authMode === 'login'
                  ? 'Sign In'
                  : authMode === 'register_driver'
                    ? 'Driver Sign Up'
                    : 'Owner Sign Up'}
              </span>
            </div>

            <p className="text-xs text-[#526353] mb-6">
              Enter the 6-digit code sent to{' '}
              <span className="text-[#203417] font-bold font-mono">{formatPhoneDisplay(phone)}</span>
            </p>

            <form onSubmit={handleVerify} id="form-otp">
              {/* 6 Digit Inputs */}
              <div className="flex gap-1.5 sm:gap-2 justify-center mb-6" onPaste={handlePaste}>
                {otp.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-${idx}`}
                    ref={(el) => {
                      inputRefs.current[idx] = el
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    onChange={(e) => handleChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    className="flex-1 min-w-0 max-w-[2.75rem] h-12 sm:h-14 text-center text-lg sm:text-xl font-bold rounded-2xl border transition-all outline-none"
                    style={{
                      background: digit ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.7)',
                      borderColor: digit ? '#daf83c' : 'rgba(255, 255, 255, 0.95)',
                      color: '#15220f',
                      boxShadow: digit
                        ? '0 6px 18px rgba(185, 230, 25, 0.35), inset 0 2px 2px #fff'
                        : '0 4px 12px rgba(70, 95, 80, 0.08), inset 0 1.5px 2px #fff',
                    }}
                    aria-label={`OTP digit ${idx + 1}`}
                  />
                ))}
              </div>

              {/* Verify Button */}
              <button
                type="submit"
                id="btn-verify-otp"
                className="btn-brand mb-4"
                disabled={loading || otp.join('').length < 6}
              >
                {loading ? (
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-5 h-5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
                    <span>Verifying...</span>
                  </div>
                ) : (
                  <>
                    <span>Verify & Continue</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            {/* Countdown / Resend */}
            <div className="flex flex-col items-center gap-2 text-xs">
              {countdown > 0 ? (
                <p className="text-[#526353]">
                  Resend OTP in <span className="text-[#142216] font-bold font-mono">{countdown}s</span>
                </p>
              ) : (
                <button
                  type="button"
                  id="btn-resend-otp"
                  className="flex items-center gap-1.5 font-bold text-[#203417] hover:underline cursor-pointer disabled:opacity-50"
                  onClick={handleResend}
                  disabled={resending}
                >
                  <RefreshCw size={13} className={resending ? 'animate-spin' : ''} />
                  <span>Resend OTP</span>
                </button>
              )}

              {/* Change Phone Number Link */}
              <button
                type="button"
                id="btn-change-number"
                onClick={() => navigate('/login', { replace: true })}
                className="flex items-center gap-1 text-[#6e806f] hover:text-[#142216] mt-1 font-medium transition-colors"
              >
                <ArrowLeft size={13} />
                <span>Change mobile number</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
