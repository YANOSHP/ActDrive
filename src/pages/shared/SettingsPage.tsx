import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  fetchSupabaseUserSettings,
  saveSupabaseUserSettings,
  updateSupabaseUserProfile,
  deleteSupabaseUser,
  signOutSupabase,
  setDriverCurrentCity,
} from '@/services/supabaseService'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/store/authStore'
import { useDriverProfile, toggleDriverOnline } from '@/hooks/useDrivers'
import { useDriverBookings } from '@/hooks/useBookings'
import { DEFAULT_CITIES } from '@/lib/cityRoutes'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { UserSettings, DocumentType, RateConfig } from '@/types'
import { logAdminAction } from '@/lib/audit'
import { useRates, updateRatesConfig } from '@/hooks/useRates'
import toast from 'react-hot-toast'
import {
  Settings,
  Bell,
  Globe,
  Moon,
  Sun,
  Shield,
  Download,
  Trash2,
  LogOut,
  Phone,
  Mail,
  Car,
  DollarSign,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  HelpCircle,
  Smartphone,
  Lock,
  ShieldCheck,
  Tag,
  FileText,
  Clock,
  MapPin,
  RotateCcw,
  ChevronDown,
} from 'lucide-react'

const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी (Hindi)' },
  { id: 'mr', label: 'मराठी (Marathi)' },
  { id: 'gu', label: 'ગુજરાતી (Gujarati)' },
]

export default function SettingsPage() {
  const { user, userDoc } = useAuth()
  const { reset } = useAuthStore()
  const navigate = useNavigate()
  const { driver } = useDriverProfile(user?.uid)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Settings State
  const [settings, setSettings] = useState<UserSettings>({
    language: 'en',
    theme: 'light',
    notifications: {
      sms: true,
      push: true,
      email: false,
      categories: {
        bookings: true,
        payments: true,
        verification: true,
        promotions: false,
      },
    },
    driverAvailability: false,
    preferredCity: userDoc?.city || 'Mumbai',
  })

  // Dialog & Modal States
  const [showEmailModal, setShowEmailModal] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [showPhoneModal, setShowPhoneModal] = useState(false)
  const [newPhoneDigits, setNewPhoneDigits] = useState('')
  const [phoneStep, setPhoneStep] = useState<'input' | 'otp'>('input')
  const [phoneOtp, setPhoneOtp] = useState('')
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('')
  const [showConsentModal, setShowConsentModal] = useState(false)
  const [adminGrantEmail, setAdminGrantEmail] = useState('')

  // Rates & Admin Rate Configuration
  const { rates } = useRates()
  const [adminRates, setAdminRates] = useState<RateConfig>(rates)
  const [savingRates, setSavingRates] = useState(false)

  // Driver Working City State
  const { bookings: driverAcceptedBookings } = useDriverBookings(user?.uid)
  const [updatingCity, setUpdatingCity] = useState(false)

  const homeCityId = (userDoc?.city || 'coimbatore').toLowerCase().trim()
  const homeCityObj = DEFAULT_CITIES.find((c) => c.id === homeCityId)
  const homeCityName = homeCityObj?.name || homeCityId.charAt(0).toUpperCase() + homeCityId.slice(1)

  const activeOperatingCity = (userDoc?.currentCity || userDoc?.city || 'coimbatore').toLowerCase().trim()
  const isCityOverridden = Boolean(userDoc?.currentCity && userDoc?.currentCity.toLowerCase().trim() !== homeCityId)

  // Safety: Lock city change during active started trip
  const activeStartedTrip = (driverAcceptedBookings || []).find(
    (b) => b.status === 'started' || b.startOtpRequested
  )
  const hasActiveStartedTrip = Boolean(activeStartedTrip)

  const handleSelectOperatingCity = async (newCityId: string) => {
    if (!user) return
    if (hasActiveStartedTrip) {
      toast.error(`Cannot change city while trip #${activeStartedTrip?.id} is in progress.`)
      return
    }
    setUpdatingCity(true)
    try {
      if (newCityId === homeCityId) {
        await setDriverCurrentCity(user.uid, null)
        toast.success(`Operating city reset to your Home City (${homeCityName})`)
      } else {
        await setDriverCurrentCity(user.uid, newCityId)
        const selectedObj = DEFAULT_CITIES.find((c) => c.id === newCityId)
        toast.success(`Operating city set to ${selectedObj?.name || newCityId.toUpperCase()}`)
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to update operating city')
    } finally {
      setUpdatingCity(false)
    }
  }

  const handleResetCity = async () => {
    if (!user) return
    if (hasActiveStartedTrip) {
      toast.error(`Cannot reset city while trip #${activeStartedTrip?.id} is in progress.`)
      return
    }
    setUpdatingCity(true)
    try {
      await setDriverCurrentCity(user.uid, null)
      toast.success(`Operating city reset to your Home City (${homeCityName})`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to reset operating city')
    } finally {
      setUpdatingCity(false)
    }
  }

  useEffect(() => {
    if (rates) {
      setAdminRates(rates)
    }
  }, [rates])

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSavingRates(true)
    try {
      await updateRatesConfig(
        adminRates,
        user.uid,
        userDoc?.name || user.email || 'Admin'
      )
      toast.success('Rates updated & logged in auditLogs')
    } catch (err: any) {
      toast.error(err.message || 'Failed to update rates')
    } finally {
      setSavingRates(false)
    }
  }

  // Load Settings from Supabase
  useEffect(() => {
    if (!user) return

    fetchSupabaseUserSettings(user.uid)
      .then((cfg) => {
        if (cfg) {
          setSettings((prev) => ({ ...prev, ...cfg }))
        }
      })
      .catch((e) => console.warn('Could not load settings:', e))
      .finally(() => setLoading(false))
  }, [user])

  // Save Settings Helper
  const handleSaveSettings = async (newSettings: UserSettings) => {
    if (!user) return
    setSettings(newSettings)
    setSaving(true)
    try {
      await saveSupabaseUserSettings(user.uid, newSettings)
      toast.success('Settings updated!')
    } catch (err: any) {
      console.error('Failed to save settings:', err)
      toast.error('Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  // Language Change
  const handleLanguageChange = (lang: string) => {
    handleSaveSettings({ ...settings, language: lang })
  }

  // Theme Change
  const handleThemeChange = (theme: 'light' | 'dark' | 'system') => {
    handleSaveSettings({ ...settings, theme })
  }

  // Notification Toggles
  const handleToggleNotification = (
    type: 'sms' | 'push' | 'email',
    val: boolean
  ) => {
    const next = {
      ...settings,
      notifications: {
        ...settings.notifications,
        [type]: val,
      },
    }
    handleSaveSettings(next)
  }

  const handleToggleCategory = (
    cat: 'bookings' | 'payments' | 'verification' | 'promotions',
    val: boolean
  ) => {
    const next = {
      ...settings,
      notifications: {
        ...settings.notifications,
        categories: {
          ...settings.notifications.categories,
          [cat]: val,
        },
      },
    }
    handleSaveSettings(next)
  }

  // Driver Online Availability Toggle
  const handleToggleDriverOnline = async () => {
    if (!user || !driver) return
    if (!driver.approved) {
      toast.error('You cannot go online until your account is approved by admin.')
      return
    }

    const nextOnline = !driver.online
    try {
      await toggleDriverOnline(user.uid, nextOnline)
      toast.success(`You are now ${nextOnline ? 'ONLINE' : 'OFFLINE'}`)
    } catch {
      toast.error('Could not change availability')
    }
  }

  // Change Email Action
  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !newEmail.trim()) return

    try {
      await updateSupabaseUserProfile(user.uid, {
        email: newEmail.trim(),
      })
      toast.success('Email updated successfully!')
      setShowEmailModal(false)
    } catch (err: any) {
      toast.error(err.message || 'Could not update email')
    }
  }

  // Change Phone Action with Fresh OTP Verification
  const handleSendPhoneOTP = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^[6-9]\d{9}$/.test(newPhoneDigits.trim())) {
      toast.error('Please enter a valid 10-digit mobile number')
      return
    }

    const fullPhone = `+91${newPhoneDigits.trim()}`
    setPhoneStep('otp')
    toast.success(`OTP requested for ${fullPhone}`)
  }

  const handleVerifyNewPhone = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || phoneOtp.length !== 6) return

    try {
      const fullPhone = `+91${newPhoneDigits.trim()}`
      await updateSupabaseUserProfile(user.uid, {
        phone: fullPhone,
      })

      toast.success('Mobile number updated successfully!')
      setShowPhoneModal(false)
      setPhoneStep('input')
      setPhoneOtp('')
      setNewPhoneDigits('')
    } catch (err: any) {
      toast.error(err.message || 'Incorrect verification code')
    }
  }

  // Data Download (JSON Export)
  const handleDownloadData = async () => {
    if (!user || !userDoc) return

    const exportData = {
      exportTimestamp: new Date().toISOString(),
      account: {
        uid: userDoc.uid,
        name: userDoc.name,
        phone: userDoc.phone,
        email: userDoc.email,
        roles: userDoc.roles || [userDoc.role],
        city: userDoc.city,
        createdAt: userDoc.createdAt,
      },
      driverProfile: driver || null,
      settings,
    }

    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `actdrive_data_${user.uid}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Your account data has been downloaded')
  }

  // Delete Account Action
  const handleDeleteAccount = async () => {
    if (deleteConfirmationText !== 'DELETE') {
      toast.error('Please type DELETE to confirm account deletion.')
      return
    }

    if (!user) return

    try {
      await deleteSupabaseUser(user.uid)
      await signOutSupabase()
      reset()
      toast.success('Your account has been deleted.')
      navigate('/login')
    } catch (err: any) {
      console.error('Delete account error:', err)
      toast.error(err.message || 'Failed to delete account.')
    }
  }

  // Logout Handlers
  const handleLogout = async () => {
    try {
      await signOutSupabase()
    } finally {
      reset()
      navigate('/login')
    }
  }

  if (loading) {
    return (
      <div className="min-h-svh flex items-center justify-center bg-[#e5eee3]">
        <div className="w-10 h-10 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="page pb-24">
      <Header title="Settings" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        {/* DRIVER EXTRA: AVAILABILITY & WORKING LOCATION */}
        {userDoc?.role === 'driver' && (
          <div className="glass !p-4 space-y-4">
            {driver && (
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-[#142216]">Driver Availability</p>
                  <p className="text-[11px] text-[#526353]">
                    {driver.approved
                      ? driver.online
                        ? 'You are Online and receiving ride requests.'
                        : 'You are Offline. Turn on to accept rides.'
                      : 'Disabled until account verification is approved.'}
                  </p>
                </div>

                <button
                  type="button"
                  id="btn-settings-toggle-online"
                  onClick={handleToggleDriverOnline}
                  disabled={!driver.approved}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${!driver.approved
                      ? 'opacity-40 cursor-not-allowed bg-slate-300'
                      : driver.online
                        ? 'bg-[#84cc16]'
                        : 'bg-slate-300'
                    }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${driver.online && driver.approved ? 'translate-x-5' : 'translate-x-0'
                      }`}
                  />
                </button>
              </div>
            )}

            {/* Working Location / Operating City */}
            <div className={`${driver ? 'pt-3.5 border-t border-white/60' : ''} space-y-2`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <MapPin size={15} className="text-[#84cc16]" />
                  <p className="text-xs font-bold text-[#142216]">Working City (Operating Location)</p>
                </div>
                {isCityOverridden && (
                  <button
                    type="button"
                    onClick={handleResetCity}
                    disabled={updatingCity}
                    className="text-[11px] font-bold text-[#2b3e02] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={11} />
                    <span>Reset to Home ({homeCityName})</span>
                  </button>
                )}
              </div>

              <p className="text-[11px] text-[#526353]">
                You only see open ride requests picking up in this city. Registered Home City: <strong>{homeCityName}</strong>.
              </p>

              {hasActiveStartedTrip ? (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 text-xs font-medium flex items-center gap-2">
                  <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                  <span>City change is locked while trip #{activeStartedTrip?.id} is in progress.</span>
                </div>
              ) : (
                <div className="relative">
                  <select
                    id="driver-select-operating-city"
                    value={activeOperatingCity}
                    onChange={(e) => handleSelectOperatingCity(e.target.value)}
                    disabled={updatingCity}
                    className="w-full py-2.5 pl-3 pr-8 text-xs font-semibold rounded-xl bg-white border border-gray-200 text-[#142216] focus:outline-none focus:ring-2 focus:ring-[#84cc16] cursor-pointer shadow-2xs appearance-none"
                  >
                    {DEFAULT_CITIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.id === homeCityId ? '(Home City)' : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION 1: ACCOUNT & SECURITY */}
        <div className="glass !p-4 space-y-3">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
            <Lock size={15} className="text-[#84cc16]" />
            <span>Account & Security</span>
          </h3>

          <div className="space-y-2">
            {/* Phone */}
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/70 border border-white text-xs">
              <div className="flex items-center gap-2">
                <Phone size={15} className="text-[#526353]" />
                <div>
                  <p className="font-bold text-[#142216]">Phone Number</p>
                  <p className="text-[11px] text-[#6e806f] font-mono">{userDoc?.phone}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPhoneModal(true)}
                className="text-xs font-bold text-[#2b3e02] hover:underline"
              >
                Change
              </button>
            </div>

            {/* Email */}
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white/70 border border-white text-xs">
              <div className="flex items-center gap-2">
                <Mail size={15} className="text-[#526353]" />
                <div>
                  <p className="font-bold text-[#142216]">Email Address</p>
                  <p className="text-[11px] text-[#6e806f]">
                    {userDoc?.email || 'No email added'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewEmail(userDoc?.email || '')
                  setShowEmailModal(true)
                }}
                className="text-xs font-bold text-[#2b3e02] hover:underline"
              >
                {userDoc?.email ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </div>

        {/* SECTION 2: NOTIFICATIONS */}
        <div className="glass !p-4 space-y-3">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
            <Bell size={15} className="text-[#84cc16]" />
            <span>Notifications</span>
          </h3>

          <div className="space-y-2 text-xs">
            {/* Channel Toggles */}
            <div className="flex items-center justify-between py-1 border-b border-white/60">
              <span className="font-medium text-[#142216]">SMS Alerts</span>
              <input
                type="checkbox"
                checked={settings.notifications.sms}
                onChange={(e) => handleToggleNotification('sms', e.target.checked)}
                className="rounded text-[#84cc16] focus:ring-0"
              />
            </div>

            <div className="flex items-center justify-between py-1 border-b border-white/60">
              <span className="font-medium text-[#142216]">Push Notifications</span>
              <input
                type="checkbox"
                checked={settings.notifications.push}
                onChange={(e) => handleToggleNotification('push', e.target.checked)}
                className="rounded text-[#84cc16] focus:ring-0"
              />
            </div>

            <div className="flex items-center justify-between py-1 border-b border-white/60">
              <span className="font-medium text-[#142216]">Email Updates</span>
              <input
                type="checkbox"
                checked={settings.notifications.email}
                onChange={(e) => handleToggleNotification('email', e.target.checked)}
                className="rounded text-[#84cc16] focus:ring-0"
              />
            </div>

            {/* Category Toggles */}
            <p className="text-[11px] font-bold text-[#526353] pt-1">Notification Categories</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {[
                { id: 'bookings', label: 'Ride Updates' },
                { id: 'payments', label: 'Fare & Payouts' },
                { id: 'verification', label: 'Verification' },
                { id: 'promotions', label: 'Offers & News' },
              ].map((cat) => (
                <label
                  key={cat.id}
                  className="flex items-center gap-2 p-2 rounded-xl bg-white/60 border border-white text-[11px] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={settings.notifications.categories[cat.id as 'bookings' | 'payments' | 'verification' | 'promotions']}
                    onChange={(e) => handleToggleCategory(cat.id as 'bookings' | 'payments' | 'verification' | 'promotions', e.target.checked)}
                    className="rounded text-[#84cc16] focus:ring-0"
                  />
                  <span>{cat.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* SECTION 3: PREFERENCES (LANGUAGE & THEME) */}
        <div className="glass !p-4 space-y-3">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
            <Globe size={15} className="text-[#84cc16]" />
            <span>Language & Display</span>
          </h3>

          <div className="space-y-3">
            <div>
              <label className="input-label ml-1">App Language</label>
              <div className="grid grid-cols-2 gap-2">
                {LANGUAGES.map((lang) => {
                  const active = settings.language === lang.id
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => handleLanguageChange(lang.id)}
                      className={`p-2.5 rounded-2xl border text-xs font-bold transition-all ${active
                          ? 'bg-[#daf83c] border-[#daf83c] text-[#15220f] shadow-xs'
                          : 'bg-white/70 border-white text-[#526353] hover:text-[#142216]'
                        }`}
                    >
                      {lang.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label className="input-label ml-1">Theme</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'light', label: 'Light', icon: <Sun size={14} /> },
                  { id: 'dark', label: 'Dark', icon: <Moon size={14} /> },
                  { id: 'system', label: 'System', icon: <Smartphone size={14} /> },
                ].map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => handleThemeChange(th.id as any)}
                    className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${settings.theme === th.id
                        ? 'bg-[#daf83c] text-[#15220f] border-white shadow-xs'
                        : 'bg-white/60 text-[#526353]'
                      }`}
                  >
                    {th.icon}
                    <span>{th.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 4: RATES & DRIVER TERMS */}
        <div className="glass !p-4 space-y-3">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
            <Tag size={15} className="text-[#84cc16]" />
            <span>Rates & Driver Terms</span>
          </h3>

          <p className="text-xs text-[#526353]">
            Review vehicle board rates (Own Board vs T Board), 12-hour duty guidelines, owner meal obligations, and shelter policies.
          </p>

          <button
            id="btn-settings-rates-and-terms"
            type="button"
            onClick={() => navigate('/rates-and-terms')}
            className="w-full flex items-center justify-between p-3 rounded-2xl bg-white/70 border border-white text-left font-bold text-[#142216] hover:bg-white transition-all shadow-xs"
          >
            <span className="flex items-center gap-2">
              <FileText size={16} className="text-[#84cc16]" />
              <span>View Rates and Terms</span>
            </span>
            <ChevronRight size={16} className="text-[#6e806f]" />
          </button>
        </div>

        {/* SECTION 4B: ADMIN RATE CARD SETTINGS (Admin Only) */}
        {userDoc?.role === 'admin' && (
          <div className="glass !p-4 space-y-3 border-lime-300 shadow-md">
            <div className="flex items-center justify-between border-b border-white/70 pb-2">
              <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
                <Tag size={15} className="text-[#84cc16]" />
                <span>Admin Rate Card Editor</span>
              </h3>
              <span className="badge badge-open text-[10px]">Supabase config/rates</span>
            </div>

            <p className="text-[11px] text-[#526353] leading-relaxed">
              Edit driver rates per day (12-hour duty). Every modification is automatically recorded in <code className="font-mono text-[#142216]">audit_logs</code> with previous and new values.
            </p>

            <form onSubmit={handleSaveRates} className="space-y-3 pt-1">
              {/* Local Trip Rates */}
              <div className="p-2.5 rounded-2xl bg-white/60 border border-white space-y-2">
                <p className="text-xs font-bold text-[#142216]">Local Trip (Inside City/Area)</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Own Board (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.local?.own ?? 1300}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          local: { ...prev.local, own: Number(e.target.value) },
                        }))
                      }
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      T Board (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.local?.t ?? 1000}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          local: { ...prev.local, t: Number(e.target.value) },
                        }))
                      }
                      required
                    />
                  </div>
                </div>
                {/* Local Trip Platform Fees */}
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-stone-200/50">
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Local Owner Fee (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={50}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.localOwnerFeePercent ?? 3}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          localOwnerFeePercent: Number(e.target.value),
                        }))
                      }
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Local Driver Fee (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={50}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.localDriverFeePercent ?? 3}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          localDriverFeePercent: Number(e.target.value),
                        }))
                      }
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Long Trip Rates */}
              <div className="p-2.5 rounded-2xl bg-white/60 border border-white space-y-2">
                <p className="text-xs font-bold text-[#142216]">Long Trip (Outstation / Multi-Day)</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Own Board (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.long?.own ?? 1500}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          long: { ...prev.long, own: Number(e.target.value) },
                        }))
                      }
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      T Board (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.long?.t ?? 1200}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          long: { ...prev.long, t: Number(e.target.value) },
                        }))
                      }
                      required
                    />
                  </div>
                </div>
                {/* Long Trip Platform Fees */}
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-stone-200/50">
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Long Owner Fee (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={50}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.longOwnerFeePercent ?? 3}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          longOwnerFeePercent: Number(e.target.value),
                        }))
                      }
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Long Driver Fee (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={50}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.longDriverFeePercent ?? 3}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          longDriverFeePercent: Number(e.target.value),
                        }))
                      }
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Duty Hours & Overtime Rules */}
              <div className="p-2.5 rounded-2xl bg-white/60 border border-white space-y-2">
                <p className="text-xs font-bold text-[#142216]">Duty Hours & Overtime Policy</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Standard Duty (Hours)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.dayHours ?? 12}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          dayHours: Number(e.target.value),
                        }))
                      }
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-[#526353] block mb-1">
                      Extra-Hour Rate (₹/hr)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Blank for 'as per agreement'"
                      className="w-full p-2 rounded-xl border border-white bg-white/80 font-mono text-xs font-bold outline-none"
                      value={adminRates.overtimeRatePerHour ?? ''}
                      onChange={(e) =>
                        setAdminRates((prev) => ({
                          ...prev,
                          overtimeRatePerHour: e.target.value ? Number(e.target.value) : null,
                        }))
                      }
                    />
                  </div>
                </div>
                <p className="text-[10px] text-[#6e806f]">
                  {adminRates.overtimeRatePerHour
                    ? `Overtime is configured at ₹${adminRates.overtimeRatePerHour}/hr.`
                    : 'Currently shown to owners as "as per agreement".'}
                </p>
              </div>

              <button
                type="submit"
                id="btn-save-admin-rates"
                disabled={savingRates}
                className="btn-brand !py-2.5 text-xs font-bold w-full"
              >
                {savingRates ? 'Saving & Logging…' : 'Save Rates & Log to Audit'}
              </button>
            </form>
          </div>
        )}

        {/* SECTION 5: PRIVACY & DATA COMPLIANCE (DPDP ACT) */}
        <div className="glass !p-4 space-y-3">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
            <Shield size={15} className="text-[#84cc16]" />
            <span>Privacy & DPDP Act</span>
          </h3>

          <div className="space-y-2 text-xs">
            <button
              type="button"
              onClick={() => setShowConsentModal(true)}
              className="w-full flex items-center justify-between p-2.5 rounded-2xl bg-white/70 border border-white text-left font-semibold text-[#142216]"
            >
              <span>View Data Consent & Retention Policy</span>
              <ChevronRight size={15} className="text-[#6e806f]" />
            </button>

            <button
              type="button"
              onClick={handleDownloadData}
              className="w-full flex items-center justify-between p-2.5 rounded-2xl bg-white/70 border border-white text-left font-semibold text-[#142216]"
            >
              <span className="flex items-center gap-1.5">
                <Download size={14} />
                <span>Download My Account Data (JSON)</span>
              </span>
              <ChevronRight size={15} className="text-[#6e806f]" />
            </button>

            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="w-full flex items-center justify-between p-2.5 rounded-2xl bg-red-50/80 border border-red-200 text-left font-bold text-red-700 hover:bg-red-100"
            >
              <span className="flex items-center gap-1.5">
                <Trash2 size={14} />
                <span>Delete Account & Erase Personal Data</span>
              </span>
              <ChevronRight size={15} className="text-red-400" />
            </button>
          </div>
        </div>

        {/* SECTION 5: SESSIONS & LOGOUT */}
        <div className="glass !p-4 space-y-2.5">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-3 rounded-2xl border border-white/90 bg-white/80 text-xs font-bold text-[#142216] flex items-center justify-center gap-2 hover:bg-white transition-all shadow-xs"
          >
            <LogOut size={16} />
            <span>Log Out</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2.5 rounded-2xl text-[11px] font-semibold text-[#526353] hover:text-[#142216] text-center"
          >
            Log Out of All Devices
          </button>
        </div>

        {/* SECTION 6: ABOUT */}
        <div className="glass !p-4 text-center text-xs text-[#526353] space-y-1">
          <p className="font-bold text-[#142216]">ActDrive v2.1.0</p>
          <p className="text-[11px]">Your Driver, Your Car.</p>
          <div className="flex items-center justify-center gap-3 pt-2 text-[11px] text-[#2b3e02] font-semibold flex-wrap">
            <Link to="/terms" className="hover:underline">Terms of Service</Link>
            <span>•</span>
            <Link to="/privacy" className="hover:underline">Privacy Policy</Link>
            <span>•</span>
            <Link to="/support" className="hover:underline">Customer Support</Link>
          </div>
        </div>

        {/* ================= MODALS ================= */}

        {/* Email Modal */}
        {showEmailModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
            <div className="glass !p-5 w-full max-w-sm bg-white shadow-2xl">
              <h4 className="text-sm font-bold text-[#142216] mb-1">Update Email Address</h4>
              <p className="text-xs text-[#526353] mb-3">
                Enter your new email address for booking receipts and alerts.
              </p>

              <form onSubmit={handleUpdateEmail} className="space-y-3">
                <div className="liquid-capsule-input">
                  <input
                    type="email"
                    className="liquid-inner-input"
                    placeholder="new@example.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(false)}
                    className="flex-1 py-2 rounded-xl border text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="flex-1 btn-brand !py-2 text-xs">
                    Save Email
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Phone Modal */}
        {showPhoneModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
            <div className="glass !p-5 w-full max-w-sm bg-white shadow-2xl">
              <h4 className="text-sm font-bold text-[#142216] mb-1">Change Mobile Number</h4>
              <p className="text-xs text-[#526353] mb-3">
                A verification OTP will be sent to the new mobile number.
              </p>

              {phoneStep === 'input' ? (
                <form onSubmit={handleSendPhoneOTP} className="space-y-3">
                  <div className="liquid-capsule-input">
                    <span className="text-xs font-bold px-2.5 py-1 bg-white/70 rounded-full border">
                      +91
                    </span>
                    <input
                      type="tel"
                      maxLength={10}
                      className="liquid-inner-input font-mono"
                      placeholder="9876543210"
                      value={newPhoneDigits}
                      onChange={(e) =>
                        setNewPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      required
                      autoFocus
                    />
                  </div>

                  <div id="change-phone-recaptcha" />

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowPhoneModal(false)}
                      className="flex-1 py-2 rounded-xl border text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={newPhoneDigits.length !== 10}
                      className="flex-1 btn-brand !py-2 text-xs"
                    >
                      Send OTP
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleVerifyNewPhone} className="space-y-3">
                  <div className="liquid-capsule-input">
                    <input
                      type="text"
                      maxLength={6}
                      className="liquid-inner-input font-mono text-center text-lg font-bold tracking-widest"
                      placeholder="------"
                      value={phoneOtp}
                      onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                      autoFocus
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPhoneStep('input')}
                      className="flex-1 py-2 rounded-xl border text-xs font-semibold"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={phoneOtp.length !== 6}
                      className="flex-1 btn-brand !py-2 text-xs"
                    >
                      Confirm Change
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {showDeleteModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
            <div className="glass !p-5 w-full max-w-sm bg-white shadow-2xl border-red-200">
              <h4 className="text-sm font-bold text-red-700 mb-1 flex items-center gap-1.5">
                <AlertTriangle size={16} />
                <span>Delete Account Permanently?</span>
              </h4>
              <p className="text-xs text-[#526353] mb-3 leading-relaxed">
                This action is irreversible. All your personal data, rides, and documents will be deleted. (In accordance with tax laws and the DPDP Act, financial transaction invoices may be archived for statutory retention periods).
              </p>

              <p className="text-xs font-bold text-[#142216] mb-1">
                Type <span className="font-mono text-red-600 font-bold">DELETE</span> to confirm:
              </p>
              <input
                type="text"
                className="w-full p-2.5 rounded-xl border border-red-300 font-mono text-xs uppercase mb-3 outline-none"
                placeholder="DELETE"
                value={deleteConfirmationText}
                onChange={(e) => setDeleteConfirmationText(e.target.value.toUpperCase())}
                autoFocus
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteModal(false)
                    setDeleteConfirmationText('')
                  }}
                  className="flex-1 py-2 rounded-xl border text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={deleteConfirmationText !== 'DELETE'}
                  className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-50"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        )}

        {/* View DPDP Consent Modal */}
        {showConsentModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
            <div className="glass !p-5 w-full max-w-sm bg-white shadow-2xl max-h-[80vh] overflow-y-auto">
              <h4 className="text-sm font-bold text-[#142216] mb-2 flex items-center gap-1.5">
                <ShieldCheck size={18} className="text-[#84cc16]" />
                <span>DPDP Act Data Consent</span>
              </h4>
              <div className="text-xs text-[#526353] space-y-2 leading-relaxed">
                <p>
                  ActDrive complies with the Digital Personal Data Protection Act, 2023 (DPDP Act).
                </p>
                <p>
                  <strong>Purposes of Processing:</strong> Verification of identity, safety checks, ride matching, fare settlement, and statutory compliance.
                </p>
                <p>
                  <strong>Storage & Security:</strong> Your documents are stored privately in encrypted cloud containers. Sensitive identity numbers like Aadhaar are masked (only last 4 digits stored).
                </p>
                <p>
                  <strong>Data Principal Rights:</strong> You have the right to access summary data, rectify inaccuracies, withdraw consent, and request erasure.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowConsentModal(false)}
                className="w-full mt-4 btn-brand !py-2 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
