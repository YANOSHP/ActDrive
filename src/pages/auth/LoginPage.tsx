import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { isSupabaseConfigured } from '@/config/supabase'
import { signInWithSupabasePhone } from '@/services/supabaseService'
import { useAuthStore } from '@/store/authStore'
import { T } from '@/constants/text'
import {
  Phone,
  ArrowRight,
  ShieldCheck,
  Car,
  Sparkles,
  Zap,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { UserRole, UserDoc, DriverDoc } from '@/types'

const DEMO_ACCOUNTS = [
  {
    role: 'owner' as UserRole,
    title: 'Car Owner',
    phone: '+919876543210',
    name: 'Alex Sharma',
    icon: '👤',
    subtitle: 'Book rides',
    targetRoute: '/',
  },
  {
    role: 'driver' as UserRole,
    title: 'Driver',
    phone: '+919876543211',
    name: 'Rajesh Verma',
    icon: '🚗',
    subtitle: 'Approved & active',
    targetRoute: '/',
  },
  {
    role: 'admin' as UserRole,
    title: 'System Admin',
    phone: '+919876543212',
    name: 'Sarah Kapoor',
    icon: '🛡️',
    subtitle: 'Verification desk',
    targetRoute: '/admin',
  },
]

export default function LoginPage() {
  const [selectedRole, setSelectedRole] = useState<'owner' | 'driver'>('owner')
  const [phoneDigits, setPhoneDigits] = useState('9876543210')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  // Validate 10-digit Indian phone number starting with 6, 7, 8, or 9
  const isValidPhone = /^[6-9]\d{9}$/.test(phoneDigits.trim())

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '') // only digits
    if (raw.length <= 10) {
      setPhoneDigits(raw)
    }
  }

  // 1-Click Instant Demo Login
  const handleQuickLogin = (acc: (typeof DEMO_ACCOUNTS)[0]) => {
    const mockUid = 'demo-' + acc.role + '-uid'
    const mockUser: any = {
      id: mockUid,
      uid: mockUid,
      phone: acc.phone,
      phoneNumber: acc.phone,
      displayName: acc.name,
    }

    const mockUserDoc: UserDoc = {
      uid: mockUid,
      name: acc.name,
      phone: acc.phone,
      email: `${acc.role}@drivergo.com`,
      role: acc.role,
      roles: acc.role === 'admin' ? ['admin', 'owner'] : [acc.role],
      city: 'Coimbatore',
      createdAt: { toDate: () => new Date(), toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
      businessDetails:
        acc.role === 'owner'
          ? {
              companyName: 'Sharma Enterprises',
              address: 'RS Puram, Coimbatore',
              state: 'Tamil Nadu',
              pincode: '641002',
              gstNumber: '33ABCDE1234F1Z5',
            }
          : undefined,
    }

    const mockDriverDoc: DriverDoc | null =
      acc.role === 'driver'
        ? {
            uid: mockUid,
            status: 'approved',
            approved: true,
            online: true,
            rating: 4.9,
            totalRides: 48,
            licenceNumber: 'TN3820220012345',
            personal: {
              fullName: 'Rajesh Verma',
              dob: '1992-06-15',
              address: 'Gandhipuram, Coimbatore',
              city: 'Coimbatore',
              state: 'Tamil Nadu',
              pincode: '641012',
              emergencyName: 'Pooja Verma (Spouse)',
              emergencyPhone: '9876543219',
            },
            identity: {
              aadhaarLast4: '8892',
              panNumber: 'ABCDE1234F',
            },
            licence: {
              dlNumber: 'TN3820220012345',
              issueDate: '2020-01-10',
              expiryDate: '2030-01-10',
              vehicleClasses: ['LMV', 'LMV-TR'],
            },
            hasVehicle: true,
            vehicle: {
              vehicleNumber: 'TN38AB1234',
              vehicleType: 'Sedan',
              insuranceExpiry: '2027-12-31',
            },
            payout: {
              payoutType: 'bank',
              accountNumber: '918273645012',
              accountNumberMasked: '••••5012',
              ifsc: 'HDFC0001234',
              accountHolderName: 'Rajesh Verma',
            },
            dpdpConsentGiven: true,
          }
        : null

    localStorage.setItem(
      'drivergo_mock_session',
      JSON.stringify({
        user: mockUser,
        userDoc: mockUserDoc,
        driverDoc: mockDriverDoc,
      })
    )

    const store = useAuthStore.getState()
    store.setUser(mockUser)
    store.setUserDoc(mockUserDoc)
    store.setDriverDoc(mockDriverDoc)
    store.setLoading(false)

    toast.success(`Logged in as ${acc.title}!`)
    navigate(acc.targetRoute)
  }

  const handleSendOTP = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!isValidPhone) {
      toast.error('Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.')
      return
    }

    const fullPhoneNumber = `+91${phoneDigits.trim()}`
    setLoading(true)

    try {
      if (isSupabaseConfigured) {
        const { error } = await signInWithSupabasePhone(fullPhoneNumber)
        if (error) {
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
          role: selectedRole,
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
    <div className="min-h-svh flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden">
      {/* Background Ambience */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-emerald-200/40 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-lime-200/40 blur-3xl" />
      </div>

      <div className="w-full max-w-sm relative z-10">
        {/* Brand Header */}
        <div className="flex flex-col items-center mb-6">
          <div className="relative mb-3">
            <div
              className="w-16 h-16 rounded-3xl flex items-center justify-center shadow-xl backdrop-blur-md"
              style={{
                background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.95), rgba(255, 255, 255, 0.7))',
                boxShadow: '0 12px 30px rgba(70, 95, 80, 0.15)',
                border: '1.5px solid rgba(255, 255, 255, 0.95)',
              }}
            >
              <span className="text-3xl">🚗</span>
            </div>
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#daf83c] shadow-md border-2 border-white" />
          </div>

          <h1 className="text-3xl font-editorial font-bold text-[#142216] tracking-wide mb-0.5">
            {T.appName}
          </h1>
          <p className="text-[#526353] text-xs tracking-widest uppercase">{T.appTagline}</p>
        </div>

        {/* 1-CLICK QUICK DEMO ACCOUNTS (CAR OWNER, DRIVER, ADMIN) */}
        <div className="glass !p-3.5 mb-4 shadow-xl border-white/95">
          <div className="flex items-center justify-between mb-2.5 px-1">
            <div className="flex items-center gap-1.5">
              <Zap size={14} className="text-[#84cc16]" fill="#84cc16" />
              <span className="text-xs font-bold text-[#142216] uppercase tracking-wider">
                Quick Demo Login (1-Click)
              </span>
            </div>
            <span className="text-[10px] text-[#2b3e02] font-bold px-2 py-0.5 rounded-full bg-[#daf83c]">
              Instant Access
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.role}
                id={`btn-demo-${acc.role}`}
                type="button"
                onClick={() => handleQuickLogin(acc)}
                className="flex flex-col items-center justify-center p-2.5 rounded-2xl border border-white/90 bg-white/80 hover:bg-white text-center transition-all hover:scale-[1.03] active:scale-95 shadow-xs cursor-pointer group"
                style={{
                  backdropFilter: 'blur(10px)',
                }}
              >
                <span className="text-2xl mb-1 group-hover:scale-110 transition-transform">
                  {acc.icon}
                </span>
                <span className="text-xs font-bold text-[#142216] leading-tight truncate w-full">
                  {acc.title}
                </span>
                <span className="text-[10px] text-[#526353] mt-0.5 truncate w-full">
                  {acc.name.split(' ')[0]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Regular Phone OTP Login Card */}
        <div className="glass p-5 shadow-2xl">
          <div className="flex items-center justify-between mb-3 px-1">
            <span className="text-[11px] font-bold text-[#526353] uppercase tracking-wider">
              Or Sign In with Phone &amp; OTP
            </span>
          </div>

          {/* Role Selection Tabs */}
          <div className="mb-4">
            <div
              className="grid grid-cols-2 p-1 rounded-2xl border border-white/80"
              style={{
                background: 'rgba(255, 255, 255, 0.6)',
                backdropFilter: 'blur(10px)',
              }}
            >
              {/* Option 1: Owner */}
              <button
                type="button"
                id="role-tab-owner"
                onClick={() => setSelectedRole('owner')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedRole === 'owner'
                    ? 'bg-white text-[#15220f] shadow-md border border-white'
                    : 'text-[#526353] hover:text-[#15220f]'
                }`}
                style={
                  selectedRole === 'owner'
                    ? {
                        background: 'linear-gradient(135deg, #daf83c 0%, #c4ee1e 100%)',
                        color: '#15220f',
                      }
                    : {}
                }
              >
                <Car size={15} />
                <span>Car Owner</span>
              </button>

              {/* Option 2: Driver */}
              <button
                type="button"
                id="role-tab-driver"
                onClick={() => setSelectedRole('driver')}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedRole === 'driver'
                    ? 'bg-white text-[#15220f] shadow-md border border-white'
                    : 'text-[#526353] hover:text-[#15220f]'
                }`}
                style={
                  selectedRole === 'driver'
                    ? {
                        background: 'linear-gradient(135deg, #daf83c 0%, #c4ee1e 100%)',
                        color: '#15220f',
                      }
                    : {}
                }
              >
                <span className="text-sm">👨‍✈️</span>
                <span>Driver</span>
              </button>
            </div>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSendOTP} id="form-login">
            <div className="mb-4">
              <label htmlFor="phone-input" className="input-label ml-1">
                Mobile Number
              </label>

              <div className="liquid-capsule-input">
                {/* Fixed Country Code Prefix */}
                <div className="flex items-center gap-1 px-3 py-1 bg-white/70 rounded-full border border-white/90 text-xs font-bold text-[#142216] select-none">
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
                  className="liquid-inner-input font-mono tracking-wider font-semibold"
                  autoComplete="tel-national"
                  required
                  maxLength={10}
                />

                <div className="liquid-icon-bubble">
                  <Phone size={17} />
                </div>
              </div>

              {/* Helper note */}
              <div className="flex items-center justify-between mt-1 px-1">
                <span className="text-[10px] text-[#6e806f]">
                  {phoneDigits.length === 0
                    ? 'Enter 10-digit mobile number'
                    : phoneDigits.length < 10
                    ? `${10 - phoneDigits.length} more digits`
                    : isValidPhone
                    ? '✓ Ready to send OTP'
                    : 'Must start with 6-9'}
                </span>
                <span className="text-[10px] font-mono font-bold text-[#2b3e02]">
                  {phoneDigits.length}/10
                </span>
              </div>
            </div>

            {/* Send OTP Button */}
            <button
              type="submit"
              id="btn-send-otp"
              className="btn-brand mb-2.5 !py-3"
              disabled={loading || !isValidPhone}
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="w-5 h-5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
                  <span>Sending SMS OTP...</span>
                </div>
              ) : (
                <>
                  <span>Send OTP via SMS</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>

          {/* Privacy & DPDP Act compliance note */}
          <div className="pt-2.5 border-t border-white/60 flex items-start gap-1.5 text-[10px] text-[#6e806f] leading-tight">
            <ShieldCheck size={13} className="text-[#84cc16] shrink-0 mt-0.5" />
            <p>Data protected under Digital Personal Data Protection Act, 2023.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
