import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/store/authStore'
import {
  updateSupabaseUserProfile,
  uploadSupabaseStorageFile,
} from '@/services/supabaseService'
import { isSupabaseConfigured } from '@/config/supabase'
import { formatPhoneDisplay } from '@/lib/phone'
import { Header } from '@/components/layout/Header'
import toast from 'react-hot-toast'
import {
  User,
  MapPin,
  Home,
  Mail,
  Phone,
  Camera,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react'
import { StoredImage } from '@/components/common/StoredMedia'

export default function OwnerProfileSetupPage() {
  const navigate = useNavigate()
  const { user, userDoc } = useAuth()
  const [name, setName] = useState(userDoc?.name || '')
  const [city, setCity] = useState(userDoc?.city || '')
  const [address, setAddress] = useState(userDoc?.address || '')
  const [email, setEmail] = useState(userDoc?.email || '')
  const [gender, setGender] = useState(userDoc?.gender || '')
  const [emergencyPhone, setEmergencyPhone] = useState(userDoc?.emergencyPhone || '')
  const [avatarUrl, setAvatarUrl] = useState(userDoc?.avatarUrl || '')
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [saving, setSaving] = useState(false)

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user?.uid) return
    setUploadingPhoto(true)
    try {
      if (isSupabaseConfigured) {
        const ext = file.name.split('.').pop() || 'jpg'
        const url = await uploadSupabaseStorageFile(
          `avatars/${user.uid}/owner_${Date.now()}.${ext}`,
          file,
          'documents'
        )
        setAvatarUrl(url)
      } else {
        setAvatarUrl(URL.createObjectURL(file))
      }
      toast.success('Profile photo uploaded!')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload photo')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.uid || !userDoc) return

    const cleanName = name.trim()
    const cleanCity = city.trim()
    const cleanAddress = address.trim()

    if (!cleanName) {
      toast.error('Please enter your Full Name.')
      return
    }
    if (!cleanCity) {
      toast.error('Please enter your City / Location.')
      return
    }
    if (!cleanAddress) {
      toast.error('Please enter your Complete Address.')
      return
    }

    const cleanEmergency = emergencyPhone.replace(/\D/g, '').slice(-10)
    if (emergencyPhone.trim() && !/^[6-9]\d{9}$/.test(cleanEmergency)) {
      toast.error('Please enter a valid 10-digit Emergency Contact Number.')
      return
    }

    setSaving(true)
    try {
      const updates = {
        name: cleanName,
        city: cleanCity.toLowerCase(),
        address: cleanAddress,
        email: email.trim() || undefined,
        gender: gender || undefined,
        emergencyPhone: cleanEmergency ? `+91${cleanEmergency}` : undefined,
        avatarUrl: avatarUrl || undefined,
        profileCompleted: true,
      }

      if (isSupabaseConfigured) {
        await updateSupabaseUserProfile(user.uid, updates)
      }

      const updatedDoc = { ...userDoc, ...updates }
      useAuthStore.getState().setUserDoc(updatedDoc)
      try {
        const raw = localStorage.getItem('actdrive_mock_session')
        if (raw) {
          const parsed = JSON.parse(raw)
          localStorage.setItem(
            'actdrive_mock_session',
            JSON.stringify({ ...parsed, userDoc: updatedDoc })
          )
        }
      } catch {
        // ignore storage errors
      }

      toast.success('Profile setup complete! You can now book a driver.')
      navigate('/', { replace: true })
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save profile details')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page pb-12">
      <Header title="Complete Owner Profile" showLogout />

      <div className="page-content px-4 py-4 space-y-4">
        <div className="glass !p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#142216]">
              Owner Profile Setup
            </h2>
            <span className="badge badge-open text-[10px] font-bold">Required</span>
          </div>
          <p className="text-xs text-[#526353] leading-relaxed">
            Provide your basic details so verified drivers can identify and contact you smoothly for pickup.
          </p>
          <div className="p-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-emerald-900">
              <ShieldCheck size={14} className="text-emerald-700" />
              <span>Verified Mobile</span>
            </span>
            <span className="font-mono font-bold text-emerald-950">
              {formatPhoneDisplay(userDoc?.phone)}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="glass !p-4 space-y-3.5 text-xs">
          {/* Profile Photo (Optional) */}
          <div className="flex items-center gap-3 pb-2 border-b border-white/60">
            <div className="relative shrink-0">
              {avatarUrl ? (
                <StoredImage
                  src={avatarUrl}
                  alt="Owner profile"
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-white shadow-sm"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-[#15220f] text-[#daf83c] flex items-center justify-center font-black text-xl">
                  {(name || 'O').charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-[#142216]">Profile Photo (Optional)</p>
              <p className="text-[11px] text-[#526353] mb-1.5">
                Helps your assigned driver recognize you at pickup.
              </p>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-200 font-bold text-[11px] text-[#142216] cursor-pointer hover:bg-stone-50">
                <Camera size={12} />
                <span>{uploadingPhoto ? 'Uploading...' : avatarUrl ? 'Change Photo' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  disabled={uploadingPhoto}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Mandatory Fields */}
          <div>
            <label className="input-label ml-1">
              Full Name <span className="text-rose-600">*</span>
            </label>
            <div className="liquid-capsule-input">
              <div className="liquid-icon-bubble">
                <User size={16} />
              </div>
              <input
                id="input-owner-setup-name"
                type="text"
                required
                placeholder="e.g. Priya Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="liquid-inner-input"
              />
            </div>
          </div>

          <div>
            <label className="input-label ml-1">
              City / Location <span className="text-rose-600">*</span>
            </label>
            <div className="liquid-capsule-input">
              <div className="liquid-icon-bubble">
                <MapPin size={16} />
              </div>
              <input
                id="input-owner-setup-city"
                type="text"
                required
                placeholder="e.g. Coimbatore"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="liquid-inner-input"
              />
            </div>
          </div>

          <div>
            <label className="input-label ml-1">
              Complete Address <span className="text-rose-600">*</span>
            </label>
            <div className="flex items-start gap-2 p-3 rounded-2xl bg-white/80 border border-white">
              <Home size={16} className="text-[#526353] mt-0.5 shrink-0" />
              <textarea
                id="input-owner-setup-address"
                required
                placeholder="House/Flat No., Street, Area, Landmark, Pincode"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-transparent text-xs text-[#142216] outline-none resize-none min-h-[70px]"
              />
            </div>
          </div>

          {/* Optional Fields */}
          <div className="pt-2 border-t border-white/60 space-y-3">
            <p className="text-[11px] font-bold text-[#526353] uppercase tracking-wider">
              Optional Details
            </p>

            <div>
              <label className="input-label ml-1">Email Address</label>
              <div className="liquid-capsule-input">
                <div className="liquid-icon-bubble">
                  <Mail size={16} />
                </div>
                <input
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="liquid-inner-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="input-label ml-1">Emergency Contact</label>
                <div className="liquid-capsule-input">
                  <div className="liquid-icon-bubble">
                    <Phone size={15} />
                  </div>
                  <input
                    type="tel"
                    maxLength={10}
                    placeholder="10-digit mobile"
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="liquid-inner-input font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="input-label ml-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full min-h-[3.5rem] px-4 rounded-full bg-white/80 border border-white text-xs font-semibold text-[#142216] outline-none"
                >
                  <option value="">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
          </div>

          <button
            id="btn-save-owner-setup"
            type="submit"
            disabled={saving || uploadingPhoto}
            className="btn-brand mt-2"
          >
            <span>{saving ? 'Saving Profile...' : 'Save & Continue to Booking'}</span>
            <ArrowRight size={18} />
          </button>
        </form>
      </div>
    </div>
  )
}
