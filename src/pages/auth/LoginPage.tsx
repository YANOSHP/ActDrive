import { useNavigate } from 'react-router-dom'
import { isSupabaseConfigured } from '@/config/supabase'
import {
  fetchSupabaseUser,
  fetchSupabaseDriver,
} from '@/services/supabaseService'
import { useAuthStore } from '@/store/authStore'
import { T } from '@/constants/text'
import {
  ArrowRight,
  ShieldCheck,
  Car,
  Zap,
  UserCheck,
  LogIn,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { UserRole, UserDoc, DriverDoc } from '@/types'

const isDemoLoginEnabled =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true'

const DEMO_ACCOUNTS = [
  {
    uid: 'demo-owner-uid',
    role: 'owner' as UserRole,
    title: 'Car Owner 1',
    phone: '+919876543210',
    name: 'Alex Sharma',
    icon: '👤',
    targetRoute: '/',
  },
  {
    uid: 'demo-owner-2-uid',
    role: 'owner' as UserRole,
    title: 'Car Owner 2',
    phone: '+919876543213',
    name: 'Priya Sundaram',
    icon: '👤',
    targetRoute: '/',
  },
  {
    uid: 'demo-driver-uid',
    role: 'driver' as UserRole,
    title: 'Driver 1',
    phone: '+919876543211',
    name: 'Rajesh Verma',
    icon: '🚗',
    targetRoute: '/',
  },
  {
    uid: 'demo-driver-2-uid',
    role: 'driver' as UserRole,
    title: 'Driver 2',
    phone: '+919876543214',
    name: 'Karthik Raja',
    icon: '🚗',
    targetRoute: '/',
  },
  {
    uid: 'demo-admin-uid',
    role: 'admin' as UserRole,
    title: 'System Admin',
    phone: '+919876543212',
    name: 'Sarah Kapoor',
    icon: '🛡️',
    targetRoute: '/admin',
  },
]

export default function LoginPage() {
  const navigate = useNavigate()

  // 1-Click Instant Role Login for Testing (DEV / explicit demo mode only)
  const handleQuickLogin = async (acc: (typeof DEMO_ACCOUNTS)[0]) => {
    const roleUid = acc.uid || ('demo-' + acc.role + '-uid')
    const appUser: any = {
      id: roleUid,
      uid: roleUid,
      phone: acc.phone,
      phoneNumber: acc.phone,
      displayName: acc.name,
    }

    let realUserDoc: UserDoc | null = null
    let realDriverDoc: DriverDoc | null = null

    if (isSupabaseConfigured) {
      try {
        const [uDoc, dDoc] = await Promise.all([
          fetchSupabaseUser(roleUid),
          acc.role === 'driver' ? fetchSupabaseDriver(roleUid) : Promise.resolve(null),
        ])
        realUserDoc = uDoc
        realDriverDoc = dDoc
      } catch (err) {
        console.warn('Error fetching Supabase user/driver profile for test role:', err)
      }
    }

    if (!realUserDoc) {
      realUserDoc = {
        uid: roleUid,
        name: acc.name,
        phone: acc.phone,
        role: acc.role,
        roles: [acc.role],
        city: 'coimbatore',
        createdAt: {
          toDate: () => new Date(),
          toMillis: () => Date.now(),
          seconds: Math.floor(Date.now() / 1000),
          nanoseconds: 0,
        },
      }
    }

    if (!realDriverDoc && acc.role === 'driver') {
      realDriverDoc = {
        uid: roleUid,
        status: 'approved',
        approved: true,
        online: true,
        rating: 4.9,
        totalRides: 14,
        personal: {
          fullName: acc.name,
          dob: '1990-01-01',
          city: 'coimbatore',
          state: 'Tamil Nadu',
          pincode: '641018',
          address: 'Race Course Road, Coimbatore',
          emergencyName: 'Ramesh Verma',
          emergencyPhone: '+919876500000',
        },
        createdAt: realUserDoc.createdAt,
        updatedAt: realUserDoc.createdAt,
      }
    }

    localStorage.setItem(
      'actdrive_mock_session',
      JSON.stringify({
        user: appUser,
        userDoc: realUserDoc,
        driverDoc: realDriverDoc,
      })
    )

    const store = useAuthStore.getState()
    store.setUser(appUser)
    store.setUserDoc(realUserDoc)
    store.setDriverDoc(realDriverDoc)
    store.setLoading(false)

    toast.success(`Logged in as ${acc.title}!`)
    navigate(acc.targetRoute)
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] relative overflow-hidden">
      {/* Background Ambience */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-emerald-200/40 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-lime-200/40 blur-3xl" />
      </div>

      <div className="w-full max-w-sm relative z-10">
        {/* Brand Header */}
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

          <h1 className="text-3xl font-bold text-[#142216] tracking-wide mb-0.5">
            {T.appName}
          </h1>
          <p className="text-[#526353] text-xs tracking-widest uppercase">{T.appTagline}</p>
        </div>

        {/* 1-CLICK QUICK DEMO ACCOUNTS (DEV / EXPLICIT DEMO MODE ONLY) */}
        {isDemoLoginEnabled && (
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

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.uid || acc.role}
                  id={`btn-demo-${acc.uid || acc.role}`}
                  type="button"
                  onClick={() => handleQuickLogin(acc)}
                  className="flex flex-col items-center justify-center p-2.5 rounded-2xl border border-white/90 bg-white/80 hover:bg-white text-center transition-all hover:scale-[1.03] active:scale-95 shadow-xs cursor-pointer group"
                  style={{ backdropFilter: 'blur(10px)' }}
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
        )}

        {/* Initial Application Screen: Two Separate Registration Flows + Sign In */}
        <div className="glass p-5 shadow-2xl space-y-3.5">
          <div className="px-1">
            <h2 className="text-lg font-bold text-[#142216] leading-tight">
              Get Started with ActDrive
            </h2>
            <p className="text-xs text-[#526353] mt-0.5">
              Choose how you would like to register
            </p>
          </div>

          {/* Option 1: Register as an Owner */}
          <button
            id="btn-register-owner"
            type="button"
            onClick={() => navigate('/register/owner')}
            className="w-full text-left p-4 rounded-3xl border border-white/95 bg-white/80 hover:bg-white transition-all shadow-sm hover:shadow-md flex items-center gap-3.5 cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#daf83c] to-[#bde51b] flex items-center justify-center shrink-0 border border-white shadow-xs text-[#15220f]">
              <Car size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm text-[#142216]">Register as an Owner</p>
              <p className="text-[11px] text-[#526353] mt-0.5 leading-snug">
                Quick mobile &amp; OTP sign-up to book verified drivers for your car
              </p>
            </div>
            <ArrowRight
              size={18}
              className="text-[#526353] group-hover:translate-x-0.5 transition-transform shrink-0"
            />
          </button>

          {/* Option 2: Register as a Driver */}
          <button
            id="btn-register-driver"
            type="button"
            onClick={() => navigate('/register/driver')}
            className="w-full text-left p-4 rounded-3xl border border-white/95 bg-white/80 hover:bg-white transition-all shadow-sm hover:shadow-md flex items-center gap-3.5 cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 flex items-center justify-center shrink-0 border border-white shadow-xs text-emerald-900">
              <UserCheck size={22} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm text-[#142216]">Register as a Driver</p>
              <p className="text-[11px] text-[#526353] mt-0.5 leading-snug">
                Submit personal info, driving licence, vehicle &amp; documents for approval
              </p>
            </div>
            <ArrowRight
              size={18}
              className="text-[#526353] group-hover:translate-x-0.5 transition-transform shrink-0"
            />
          </button>

          {/* Existing Users Sign In */}
          <div className="pt-2 border-t border-white/60">
            <button
              id="btn-go-signin"
              type="button"
              onClick={() => navigate('/signin')}
              className="btn-liquid-glass !py-3 text-xs font-bold"
            >
              <LogIn size={15} />
              <span>Already Registered? Sign In with Mobile &amp; OTP</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#526353] pt-1">
            <ShieldCheck size={14} className="text-[#84cc16] shrink-0" />
            <span>Data protected under Digital Personal Data Protection Act, 2023.</span>
          </div>
        </div>
      </div>
    </div>
  )
}
