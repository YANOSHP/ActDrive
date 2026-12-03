import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { updateSupabaseUserProfile, saveSupabaseDriver } from '@/services/supabaseService'
import { useAuth } from '@/hooks/useAuth'
import { useDriverProfile, useDriverDocuments } from '@/hooks/useDrivers'
import { useOwnerBookings } from '@/hooks/useBookings'
import { uploadPrivateDoc, deleteFileFromStorage } from '@/lib/storage'
import { compressImageFile, validateDocumentFile } from '@/lib/imageCompressor'
import { getRecentAuditLogs } from '@/lib/audit'
import { formatPhoneDisplay } from '@/lib/phone'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { AdminAuditLog, UserDoc } from '@/types'
import toast from 'react-hot-toast'
import {
  User,
  Camera,
  Trash2,
  Mail,
  Phone,
  Shield,
  Calendar,
  Building2,
  Car,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit2,
  Save,
  X,
  ExternalLink,
  Star,
  Activity,
  ArrowRight,
} from 'lucide-react'
import { StoredImage } from '@/components/common/StoredMedia'

export default function ProfilePage() {
  const { user, userDoc } = useAuth()
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  // Common editable state
  const [name, setName] = useState(userDoc?.name || '')
  const [email, setEmail] = useState(userDoc?.email || '')
  const [city, setCity] = useState(userDoc?.city || '')

  // Owner specific state
  const [companyName, setCompanyName] = useState(userDoc?.businessDetails?.companyName || '')
  const [address, setAddress] = useState(userDoc?.businessDetails?.address || '')
  const [state, setState] = useState(userDoc?.businessDetails?.state || '')
  const [pincode, setPincode] = useState(userDoc?.businessDetails?.pincode || '')
  const [gstNumber, setGstNumber] = useState(userDoc?.businessDetails?.gstNumber || '')

  // Driver specific hooks & state
  const { driver } = useDriverProfile(user?.uid)
  const { documents } = useDriverDocuments(user?.uid)
  const [emergencyName, setEmergencyName] = useState('')
  const [emergencyPhone, setEmergencyPhone] = useState('')

  // Owner bookings for activity summary
  const { bookings: ownerBookings } = useOwnerBookings(
    userDoc?.role === 'owner' ? user?.uid : undefined
  )

  // Admin audit logs
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([])

  useEffect(() => {
    if (userDoc) {
      setName(userDoc.name || '')
      setEmail(userDoc.email || '')
      setCity(userDoc.city || '')
      if (userDoc.businessDetails) {
        setCompanyName(userDoc.businessDetails.companyName || '')
        setAddress(userDoc.businessDetails.address || '')
        setState(userDoc.businessDetails.state || '')
        setPincode(userDoc.businessDetails.pincode || '')
        setGstNumber(userDoc.businessDetails.gstNumber || '')
      }
    }
  }, [userDoc])

  useEffect(() => {
    if (driver?.personal) {
      setEmergencyName(driver.personal.emergencyName || '')
      setEmergencyPhone(driver.personal.emergencyPhone || '')
    }
  }, [driver])

  useEffect(() => {
    if (userDoc?.role === 'admin') {
      getRecentAuditLogs(10).then(setAuditLogs)
    }
  }, [userDoc?.role])

  // Profile Photo Upload / Replace
  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user) return

    const validation = validateDocumentFile(file)
    if (!validation.valid) {
      toast.error(validation.error || 'Invalid image')
      return
    }

    setUploadingPhoto(true)
    try {
      const compressed = await compressImageFile(file, 800, 800, 0.85)
      const storagePath = `profile-photos/${user.uid}/avatar.jpg`
      const res = await uploadPrivateDoc(storagePath, compressed)

      await updateSupabaseUserProfile(user.uid, {
        avatarUrl: res.downloadUrl,
      })
      toast.success('Profile photo updated!')
    } catch (err: any) {
      console.error('Photo upload failed:', err)
      toast.error(err.message || 'Failed to update photo')
    } finally {
      setUploadingPhoto(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  // Remove Profile Photo
  const handleRemovePhoto = async () => {
    if (!user || !userDoc?.avatarUrl) return
    try {
      await deleteFileFromStorage(`profile-photos/${user.uid}/avatar.jpg`)
      await updateSupabaseUserProfile(user.uid, {
        avatarUrl: '',
      })
      toast.success('Profile photo removed')
    } catch (e) {
      console.warn('Could not remove photo:', e)
    }
  }

  // Save Profile Changes
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    if (!name.trim()) {
      toast.error('Name cannot be empty')
      return
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Please enter a valid email address')
      return
    }

    if (gstNumber.trim() && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstNumber.trim().toUpperCase())) {
      toast.error('Invalid GST number format (15 characters: e.g. 27ABCDE1234F1Z5)')
      return
    }

    setSaving(true)
    try {
      const updates: Partial<UserDoc> = {
        name: name.trim(),
        email: email.trim(),
        city: city.trim(),
      }

      if (userDoc?.role === 'owner') {
        updates.businessDetails = {
          companyName: companyName.trim(),
          address: address.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
          gstNumber: gstNumber.trim().toUpperCase(),
        }
      }

      await updateSupabaseUserProfile(user.uid, updates)

      // If driver, update emergency contact if changed
      if (userDoc?.role === 'driver' && driver) {
        await saveSupabaseDriver(user.uid, {
          personal: {
            ...(driver.personal || {}),
            emergencyName: emergencyName.trim(),
            emergencyPhone: emergencyPhone.trim(),
          } as any,
        })
      }

      toast.success('Profile updated successfully!')
      setIsEditing(false)
    } catch (err: any) {
      console.error('Update failed:', err)
      toast.error(err.message || 'Failed to save changes')
    } finally {
      setSaving(false)
    }
  }

  // Calculate 30-day document expiry warnings
  const checkExpiringSoon = (expiryDateStr?: string) => {
    if (!expiryDateStr) return false
    const exp = new Date(expiryDateStr).getTime()
    const now = Date.now()
    const thirtyDays = 30 * 24 * 60 * 60 * 1000
    return exp > now && exp - now <= thirtyDays
  }

  const memberSince = userDoc?.createdAt
    ? new Date(userDoc.createdAt.toMillis?.() || Date.now()).toLocaleDateString('en-IN', {
      month: 'short',
      year: 'numeric',
    })
    : 'Recently'

  return (
    <div className="page pb-24">
      <Header
        title="My Profile"
        showBack
        right={
          !isEditing ? (
            <button
              type="button"
              id="btn-edit-profile"
              onClick={() => setIsEditing(true)}
              className="liquid-bubble-btn flex items-center gap-1 !w-auto !px-3 text-xs font-bold"
            >
              <Edit2 size={13} />
              <span>Edit</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="liquid-bubble-btn !w-8 !h-8 text-xs font-bold"
            >
              <X size={15} />
            </button>
          )
        }
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handlePhotoSelected}
      />

      <div className="page-content px-4 py-3 space-y-4">
        {/* User Card: Avatar, Name, Role Badges */}
        <div className="glass !p-5 text-center relative overflow-hidden">
          {/* Avatar with Camera Bubble */}
          <div className="relative inline-block mb-3">
            <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-white shadow-xl mx-auto bg-white/80 flex items-center justify-center">
              {uploadingPhoto ? (
                <div className="w-8 h-8 border-2 border-slate-700 border-t-transparent rounded-full animate-spin" />
              ) : userDoc?.avatarUrl ? (
                <StoredImage
                  src={userDoc.avatarUrl}
                  alt={userDoc.name || 'Profile'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-3xl font-bold text-[#2b3e02]">
                  {(userDoc?.name || 'U').charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            {/* Change photo button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="absolute bottom-0 right-0 p-2 rounded-full bg-[#daf83c] border-2 border-white text-[#15220f] shadow-md hover:scale-105 transition-transform"
              title="Upload photo"
            >
              <Camera size={14} />
            </button>

            {/* Remove photo option if exists */}
            {userDoc?.avatarUrl && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="absolute top-0 right-0 p-1.5 rounded-full bg-white/90 text-red-600 shadow-xs hover:bg-red-50"
                title="Remove photo"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>

          <h2 className="text-xl font-bold text-[#142216] mb-1">
            {userDoc?.name || 'Anonymous User'}
          </h2>
          <p className="text-xs text-[#526353] flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 mb-3">
            <Phone size={12} />
            <span className="font-mono">{userDoc?.phone}</span>
            <span className="mx-1">•</span>
            <Calendar size={12} />
            <span>Member since {memberSince}</span>
          </p>

          {/* Role Badges */}
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {(userDoc?.roles || [userDoc?.role || 'owner']).map((r) => (
              <span
                key={r}
                className={`badge text-[11px] font-bold uppercase tracking-wider ${r === 'admin'
                  ? 'bg-purple-100 text-purple-800 border-purple-200'
                  : r === 'driver'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : 'badge-open'
                  }`}
              >
                {r === 'owner' ? 'Car Owner' : r === 'driver' ? 'Driver' : 'Admin'}
              </span>
            ))}
          </div>
        </div>

        {/* Edit Form or Read-only Display */}
        {isEditing ? (
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="glass !p-4 space-y-3.5">
              <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
                <User size={15} className="text-[#84cc16]" />
                <span>Personal Information</span>
              </h3>

              <div>
                <label className="input-label ml-1">Full Name</label>
                <div className="liquid-capsule-input">
                  <input
                    type="text"
                    className="liquid-inner-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="input-label ml-1">Email Address (Optional)</label>
                <div className="liquid-capsule-input">
                  <input
                    type="email"
                    className="liquid-inner-input"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="input-label ml-1">City</label>
                <div className="liquid-capsule-input">
                  <input
                    type="text"
                    className="liquid-inner-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>
              </div>

              {/* Owner extras */}
              {userDoc?.role === 'owner' && (
                <>
                  <div className="pt-2 border-t border-white/60">
                    <p className="text-xs font-bold text-[#142216] mb-3">Business & Invoicing</p>

                    <div className="space-y-3">
                      <div>
                        <label className="input-label ml-1">Company / Business Name</label>
                        <div className="liquid-capsule-input">
                          <input
                            type="text"
                            className="liquid-inner-input"
                            value={companyName}
                            onChange={(e) => setCompanyName(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="input-label ml-1">GST Number (Optional)</label>
                        <div className="liquid-capsule-input">
                          <input
                            type="text"
                            maxLength={15}
                            className="liquid-inner-input uppercase font-mono"
                            placeholder="27ABCDE1234F1Z5"
                            value={gstNumber}
                            onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Driver editable emergency contact */}
              {userDoc?.role === 'driver' && (
                <div className="pt-2 border-t border-white/60">
                  <p className="text-xs font-bold text-[#142216] mb-3">Emergency Contact</p>
                  <div className="space-y-3">
                    <div>
                      <label className="input-label ml-1">Emergency Contact Person</label>
                      <div className="liquid-capsule-input">
                        <input
                          type="text"
                          className="liquid-inner-input"
                          value={emergencyName}
                          onChange={(e) => setEmergencyName(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="input-label ml-1">Emergency Mobile</label>
                      <div className="liquid-capsule-input">
                        <input
                          type="tel"
                          maxLength={10}
                          className="liquid-inner-input font-mono"
                          value={emergencyPhone}
                          onChange={(e) => setEmergencyPhone(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="flex-1 py-3 rounded-2xl border border-white/90 bg-white/70 text-xs font-bold text-[#142216]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 btn-brand"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : (
          /* ================= READ-ONLY ROLE-SPECIFIC SECTIONS ================= */
          <div className="space-y-4">
            {/* Common Details Card */}
            <div className="glass !p-4">
              <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <User size={15} className="text-[#84cc16]" />
                <span>Account Information</span>
              </h3>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-white/60">
                  <span className="text-[#526353]">Registered Mobile:</span>
                  <span className="font-mono font-bold text-[#142216]">
                    {formatPhoneDisplay(userDoc?.phone)} (Verified)
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/60">
                  <span className="text-[#526353]">Email:</span>
                  <span className="font-medium text-[#142216]">
                    {userDoc?.email || 'Not added'}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-white/60">
                  <span className="text-[#526353]">City:</span>
                  <span className="font-medium text-[#142216] capitalize">
                    {userDoc?.city || 'Not specified'}
                  </span>
                </div>
                {userDoc?.address && (
                  <div className="flex justify-between gap-4 py-1 border-b border-white/60">
                    <span className="text-[#526353] shrink-0">Address:</span>
                    <span className="font-medium text-[#142216] text-right">
                      {userDoc.address}
                    </span>
                  </div>
                )}
                {userDoc?.emergencyPhone && (
                  <div className="flex justify-between py-1">
                    <span className="text-[#526353]">Emergency Contact:</span>
                    <span className="font-mono font-medium text-[#142216]">
                      {formatPhoneDisplay(userDoc.emergencyPhone)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* OWNER ROLE DETAILS */}
            {userDoc?.role === 'owner' && (
              <div className="glass !p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
                  <Activity size={15} className="text-[#84cc16]" />
                  <span>Ride Activity Summary</span>
                </h3>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-2xl bg-white/70 border border-white">
                    <p className="text-lg font-bold text-[#142216]">
                      {ownerBookings.length}
                    </p>
                    <p className="text-[10px] text-[#526353] font-semibold">Total Rides</p>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/70 border border-white">
                    <p className="text-lg font-bold text-[#2b3e02]">
                      {ownerBookings.filter((b) => b.status === 'booked' || b.status === 'started').length}
                    </p>
                    <p className="text-[10px] text-[#526353] font-semibold">Active</p>
                  </div>
                  <div className="p-2.5 rounded-2xl bg-white/70 border border-white">
                    <p className="text-lg font-bold text-emerald-800">
                      {ownerBookings.filter((b) => b.status === 'completed').length}
                    </p>
                    <p className="text-[10px] text-[#526353] font-semibold">Completed</p>
                  </div>
                </div>

                {userDoc.businessDetails?.companyName && (
                  <div className="pt-2 border-t border-white/60 text-xs">
                    <p className="font-bold text-[#142216] mb-1">
                      {userDoc.businessDetails.companyName}
                    </p>
                    {userDoc.businessDetails.gstNumber && (
                      <p className="font-mono text-[11px] text-[#526353]">
                        GSTIN: {userDoc.businessDetails.gstNumber}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* DRIVER ROLE DETAILS */}
            {userDoc?.role === 'driver' && driver && (
              <div className="space-y-4">
                {/* Verification Status Card */}
                <div className="glass !p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-[#526353] uppercase tracking-wider">
                      Verification Status
                    </span>
                    <span
                      className={`badge text-[11px] font-bold uppercase ${driver.status === 'approved'
                        ? 'badge-completed'
                        : driver.status === 'rejected'
                          ? 'bg-red-100 text-red-700'
                          : 'badge-open'
                        }`}
                    >
                      {driver.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-center my-3">
                    <div className="p-2.5 rounded-2xl bg-white/70 border border-white">
                      <div className="flex items-center justify-center gap-1 text-amber-500 font-bold text-base">
                        <Star size={16} fill="currentColor" />
                        <span>{driver.rating || 5.0}</span>
                      </div>
                      <p className="text-[10px] text-[#526353] font-semibold">Rating</p>
                    </div>
                    <div className="p-2.5 rounded-2xl bg-white/70 border border-white">
                      <p className="text-base font-bold text-[#142216]">
                        {driver.totalRides || 0}
                      </p>
                      <p className="text-[10px] text-[#526353] font-semibold">Rides Driven</p>
                    </div>
                  </div>

                  {/* Read-only verified details */}
                  <div className="p-3 rounded-2xl bg-white/60 border border-white text-xs space-y-1.5 mb-3">
                    <p className="text-[11px] font-bold text-[#142216] uppercase tracking-wider mb-1">
                      Verified Credentials
                    </p>
                    <p className="flex justify-between">
                      <span className="text-[#6e806f]">Licence No:</span>
                      <span className="font-mono font-bold text-[#142216]">
                        {driver.licence?.dlNumber || driver.licenceNumber || 'Pending'}
                      </span>
                    </p>
                    <p className="flex justify-between">
                      <span className="text-[#6e806f]">DL Expiry:</span>
                      <span className="font-semibold text-[#142216]">
                        {driver.licence?.expiryDate || 'N/A'}
                      </span>
                    </p>
                    <p className="flex justify-between">
                      <span className="text-[#6e806f]">Payout Method:</span>
                      <span className="font-semibold text-[#142216]">
                        {driver.payout?.payoutType === 'bank'
                          ? `Bank (A/C ${driver.payout.accountNumberMasked || '••••' + (driver.payout.accountNumber || '').slice(-4)})`
                          : `UPI (${driver.payout?.upiId})`}
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Editing verified details (Licence, Vehicle, Bank) triggers re-verification and sets affected documents to Pending. Proceed to onboarding editor?'
                        )
                      ) {
                        navigate('/onboarding')
                      }
                    }}
                    className="w-full text-center py-2 text-xs font-bold text-[#2b3e02] hover:underline"
                  >
                    Edit Verified Details (Requires Re-verification)
                  </button>
                </div>

                {/* Document Expiry Warnings & List */}
                <div className="glass !p-4">
                  <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider mb-3">
                    Submitted Documents ({Object.keys(documents).length})
                  </h3>

                  <div className="space-y-2.5">
                    {Object.values(documents).map((doc) => {
                      const isExpiring = checkExpiringSoon(doc.expiryDate)
                      return (
                        <div
                          key={doc.docType}
                          className="p-2.5 rounded-2xl border border-white bg-white/70 flex items-center justify-between text-xs"
                        >
                          <div>
                            <p className="font-bold text-[#142216]">
                              {doc.docType.replace('_', ' ').toUpperCase()}
                            </p>
                            {doc.expiryDate && (
                              <p
                                className={`text-[10px] mt-0.5 ${isExpiring ? 'text-amber-700 font-bold' : 'text-[#6e806f]'
                                  }`}
                              >
                                {isExpiring ? '⚠️ Expiring soon: ' : 'Expiry: '}
                                {doc.expiryDate}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span
                              className={`badge text-[9px] uppercase ${doc.status === 'approved'
                                ? 'badge-completed'
                                : doc.status === 'rejected'
                                  ? 'bg-red-100 text-red-700'
                                  : 'badge-open'
                                }`}
                            >
                              {doc.status}
                            </span>

                            <button
                              type="button"
                              onClick={() => navigate('/onboarding')}
                              className="text-[10px] font-bold text-[#2b3e02] hover:underline px-1"
                            >
                              Re-upload
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ADMIN ROLE AUDIT LOGS */}
            {userDoc?.role === 'admin' && (
              <div className="glass !p-4 space-y-3">
                <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
                  <Activity size={15} className="text-[#84cc16]" />
                  <span>Recent Audit Logs</span>
                </h3>

                {auditLogs.length === 0 ? (
                  <p className="text-xs text-[#526353]">No administrative actions recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-2 rounded-xl bg-white/70 border border-white text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#142216]">{log.action}</span>
                          <span className="text-[10px] text-[#6e806f]">
                            {log.timestamp && typeof log.timestamp === 'object' && 'toDate' in log.timestamp
                              ? (log.timestamp as any).toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                              : 'Recent'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#526353] mt-0.5">
                          By {log.adminNameOrEmail} • Target: {log.targetUid || 'N/A'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
