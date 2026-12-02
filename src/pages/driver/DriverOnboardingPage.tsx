import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import {
  useDriverProfile,
  useDriverDocuments,
  saveDriverDraft,
  saveDriverDocument,
  submitDriverApplication,
} from '@/hooks/useDrivers'
import { uploadPrivateDoc } from '@/lib/storage'
import { validateDocumentFile, compressImageFile } from '@/lib/imageCompressor'
import { Header } from '@/components/layout/Header'
import { T } from '@/constants/text'
import { CITIES } from '@/config/cities'
import { DEFAULT_CITIES } from '@/lib/cityRoutes'
import {
  DriverDoc,
  DocumentType,
  DriverPersonalDetails,
  DriverIdentityDetails,
  DriverLicenceDetails,
  DriverVehicleDetails,
  DriverPayoutDetails,
} from '@/types'
import toast from 'react-hot-toast'
import { signOutSupabase, updateSupabaseUserProfile } from '@/services/supabaseService'
import { useAuthStore } from '@/store/authStore'
import {
  User,
  CreditCard,
  FileText,
  Car,
  DollarSign,
  CheckCircle2,
  Upload,
  Camera,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Save,
  ShieldCheck,
  Eye,
  RefreshCw,
  LogOut,
  X,
  QrCode,
} from 'lucide-react'

const TOTAL_STEPS = 6

const STEP_TITLES = [
  'Personal Details',
  'Identity Proof',
  'Driving Licence',
  'Vehicle Documents',
  'Payout Details',
  'Review & Consent',
]

const VEHICLE_CLASSES = [
  { id: 'LMV', label: 'LMV (Light Motor Vehicle)' },
  { id: 'LMV-TR', label: 'LMV-TR (Transport / Commercial)' },
  { id: 'MCWG', label: 'MCWG (Motor Cycle with Gear)' },
  { id: 'HGMV', label: 'HGMV (Heavy Goods Motor Vehicle)' },
]

export default function DriverOnboardingPage() {
  const { user, userDoc } = useAuth()
  const navigate = useNavigate()
  const { driver, loading: profileLoading } = useDriverProfile(user?.uid)
  const { documents, loading: docsLoading } = useDriverDocuments(user?.uid)

  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [showExitModal, setShowExitModal] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({})
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({})

  // Step 1: Personal Details
  const [personal, setPersonal] = useState<DriverPersonalDetails>({
    fullName: userDoc?.name || '',
    dob: '',
    address: '',
    city: userDoc?.city || 'coimbatore',
    state: userDoc?.state || 'Tamil Nadu',
    pincode: '',
    emergencyName: '',
    emergencyPhone: '',
  })
  const [alsoServesCities, setAlsoServesCities] = useState<string[]>(
    driver?.alsoServesCities || userDoc?.alsoServesCities || []
  )
  const [whatsappOptIn, setWhatsappOptIn] = useState<boolean>(
    driver?.whatsappOptIn ?? userDoc?.whatsappOptIn ?? true
  )
  const [smsOptIn, setSmsOptIn] = useState<boolean>(
    driver?.smsOptIn ?? userDoc?.smsOptIn ?? true
  )

  // Step 2: Identity (Aadhaar last 4 digits only! PAN)
  const [identity, setIdentity] = useState<DriverIdentityDetails>({
    aadhaarLast4: '',
    panNumber: '',
  })

  // Step 3: Driving Licence
  const [licence, setLicence] = useState<DriverLicenceDetails>({
    dlNumber: '',
    issueDate: '',
    expiryDate: '',
    vehicleClasses: ['LMV'],
  })

  // Step 4: Vehicle (Optional)
  const [hasVehicle, setHasVehicle] = useState(false)
  const [vehicle, setVehicle] = useState<DriverVehicleDetails>({
    vehicleNumber: '',
    vehicleType: 'Sedan',
    insuranceExpiry: '',
    fitnessExpiry: '',
    pucExpiry: '',
  })

  // Step 5: Payout
  const [payout, setPayout] = useState<DriverPayoutDetails>({
    payoutType: 'bank',
    accountNumber: '',
    accountNumberMasked: '',
    ifsc: '',
    accountHolderName: '',
    upiId: '',
  })
  const [confirmAccount, setConfirmAccount] = useState('')

  // Step 6: Consent
  const [dpdpConsent, setDpdpConsent] = useState(false)
  const [draftHydrated, setDraftHydrated] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const localDraftKey = user?.uid ? `actdrive_driver_draft_${user.uid}` : null

  // Load existing draft (merging Supabase driver doc + offline localStorage backup)
  useEffect(() => {
    if (profileLoading || draftHydrated) return

    let localDraft: any = null
    if (localDraftKey && typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(localDraftKey)
        if (raw) localDraft = JSON.parse(raw)
      } catch {
        // ignore corrupt local draft
      }
    }

    if (driver) {
      // If already submitted and under review, clear local draft and redirect to pending page
      if (driver.status === 'submitted' || driver.status === 'under_review' || driver.status === 'approved') {
        if (localDraftKey) localStorage.removeItem(localDraftKey)
        navigate('/pending', { replace: true })
        return
      }
    }

    const dbUpdatedMs = driver?.updatedAt?.toMillis ? driver.updatedAt.toMillis() : 0
    const localUpdatedMs = localDraft?.savedAtMs || 0
    const preferLocal = Boolean(localDraft && localUpdatedMs > dbUpdatedMs)

    const source = preferLocal ? localDraft : driver
    if (source) {
      if (source.currentStep && source.currentStep >= 1 && source.currentStep <= TOTAL_STEPS) {
        setStep(source.currentStep)
      }
      if (source.personal) setPersonal((prev) => ({ ...prev, ...source.personal }))
      if (Array.isArray(source.alsoServesCities)) setAlsoServesCities(source.alsoServesCities)
      if (typeof source.whatsappOptIn === 'boolean') setWhatsappOptIn(source.whatsappOptIn)
      if (typeof source.smsOptIn === 'boolean') setSmsOptIn(source.smsOptIn)
      if (source.identity) setIdentity((prev) => ({ ...prev, ...source.identity }))
      if (source.licence) setLicence((prev) => ({ ...prev, ...source.licence }))
      if (typeof source.hasVehicle === 'boolean') setHasVehicle(source.hasVehicle)
      if (source.vehicle) setVehicle((prev) => ({ ...prev, ...source.vehicle }))
      if (source.payout) {
        setPayout((prev) => ({ ...prev, ...source.payout }))
        if (source.payout.accountNumber) setConfirmAccount(source.payout.accountNumber)
      }
      if (source.upiQrUrl) {
        setPayout((prev) => ({ ...prev, upiQrUrl: source.upiQrUrl }))
      }
      if (typeof source.dpdpConsentGiven === 'boolean') setDpdpConsent(source.dpdpConsentGiven)
    }

    setDraftHydrated(true)
  }, [driver, profileLoading, draftHydrated, localDraftKey, navigate])

  // Autosave draft helper (persists to both localStorage and Supabase)
  const handleAutosave = async (nextStep?: number) => {
    if (!user) return
    const payload = {
      currentStep: nextStep || step,
      city: personal.city ? personal.city.toLowerCase().trim() : undefined,
      alsoServesCities,
      whatsappOptIn,
      smsOptIn,
      personal,
      identity: {
        aadhaarLast4: identity.aadhaarLast4.slice(-4),
        panNumber: identity.panNumber.toUpperCase().trim(),
      },
      licence: {
        ...licence,
        dlNumber: licence.dlNumber.toUpperCase().trim(),
      },
      hasVehicle,
      vehicle: hasVehicle ? vehicle : undefined,
      payout: {
        ...payout,
        upiQrUrl: payout.upiQrUrl || documents['upi_qr']?.downloadUrl,
        accountNumberMasked: payout.accountNumber ? `••••${payout.accountNumber.slice(-4)}` : undefined,
      },
      upiQrUrl: payout.upiQrUrl || documents['upi_qr']?.downloadUrl,
      dpdpConsentGiven: dpdpConsent,
    }

    if (localDraftKey && typeof window !== 'undefined') {
      try {
        localStorage.setItem(localDraftKey, JSON.stringify({ ...payload, savedAtMs: Date.now() }))
      } catch {
        // ignore storage quota errors
      }
    }

    setSaving(true)
    try {
      await saveDriverDraft(user.uid, payload)
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
    } catch (e) {
      console.warn('Autosave warning:', e)
    } finally {
      setSaving(false)
    }
  }

  // Automatic field-level persistence (immediate localStorage + 1.2s debounced Supabase sync)
  useEffect(() => {
    if (!draftHydrated || !user?.uid || submitting) return

    if (localDraftKey && typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          localDraftKey,
          JSON.stringify({
            currentStep: step,
            alsoServesCities,
            whatsappOptIn,
            smsOptIn,
            personal,
            identity,
            licence,
            hasVehicle,
            vehicle,
            payout,
            dpdpConsentGiven: dpdpConsent,
            savedAtMs: Date.now(),
          })
        )
      } catch {
        // ignore
      }
    }

    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current)
    autosaveTimerRef.current = setTimeout(() => {
      handleAutosave(step)
    }, 1200)

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    draftHydrated,
    user?.uid,
    submitting,
    step,
    personal,
    alsoServesCities,
    whatsappOptIn,
    smsOptIn,
    identity,
    licence,
    hasVehicle,
    vehicle,
    payout,
    dpdpConsent,
  ])

  // Flush draft to Supabase when internet connection is restored
  useEffect(() => {
    const onOnline = () => {
      if (draftHydrated && user?.uid && !submitting) {
        handleAutosave(step)
      }
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHydrated, user?.uid, submitting, step])

  // Prevent accidental browser refresh/close during active registration
  useEffect(() => {
    if (!draftHydrated || submitting) return
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [draftHydrated, submitting])

  // Handle Exit from Onboarding
  const handleExitToLogin = async () => {
    setExiting(true)
    try {
      await handleAutosave()
      await signOutSupabase()
      useAuthStore.getState().reset()
      toast.success('Progress saved as draft. See you soon!')
      navigate('/login', { replace: true })
    } catch {
      useAuthStore.getState().reset()
      navigate('/login', { replace: true })
    } finally {
      setExiting(false)
    }
  }

  const handleSwitchToOwner = async () => {
    if (!user) return
    setExiting(true)
    try {
      await handleAutosave()
      await updateSupabaseUserProfile(user.uid, {
        role: 'owner',
      })
      toast.success('Switched to Car Owner mode')
      navigate('/', { replace: true })
    } catch (err: any) {
      toast.error(err.message || 'Could not switch role')
    } finally {
      setExiting(false)
    }
  }

  // Upload handler with client-side compression and private storage path
  const handleFileUpload = async (docType: DocumentType, file: File, expiryDate?: string) => {
    if (!user) return

    // 1. Validate
    const validation = validateDocumentFile(file)
    if (!validation.valid) {
      const msg = validation.error || 'Invalid file'
      setUploadErrors((prev) => ({ ...prev, [docType]: msg }))
      toast.error(msg)
      return
    }

    try {
      setUploadErrors((prev) => {
        const next = { ...prev }
        delete next[docType]
        return next
      })
      setUploadProgress((prev) => ({ ...prev, [docType]: 5 }))

      // 2. Client-side Image Compression (preserves PDFs)
      const compressed = await compressImageFile(file)
      setUploadProgress((prev) => ({ ...prev, [docType]: 25 }))

      // 3. Upload to private Storage path driver-docs/{uid}/{docType}/{filename}
      const ext = file.name.split('.').pop() || 'jpg'
      const storagePath = `driver-docs/${user.uid}/${docType}/${Date.now()}.${ext}`

      const res = await uploadPrivateDoc(storagePath, compressed, (pct) => {
        setUploadProgress((prev) => ({ ...prev, [docType]: Math.max(25, pct) }))
      })

      // 4. Save metadata to Supabase drivers table documents JSONB (and sync local state immediately)
      await saveDriverDocument(user.uid, {
        docType,
        storagePath: res.storagePath,
        fileName: file.name,
        fileSize: res.fileSize,
        fileType: res.fileType,
        downloadUrl: res.downloadUrl,
        uploadedAt: new Date().toISOString(),
        expiryDate: expiryDate || '',
        status: 'pending',
      })

      if (docType === 'upi_qr') {
        setPayout((prev) => ({ ...prev, upiQrUrl: res.downloadUrl }))
        saveDriverDraft(user.uid, {
          payout: { ...payout, upiQrUrl: res.downloadUrl },
          upiQrUrl: res.downloadUrl,
        }).catch(() => {})
      }

      toast.success(`${docType.replace('_', ' ').toUpperCase()} uploaded successfully!`)
    } catch (err: any) {
      console.error('File upload error:', err)
      const msg = err?.message || 'File upload failed. Please try again.'
      setUploadErrors((prev) => ({ ...prev, [docType]: msg }))
      toast.error(msg)
    } finally {
      setUploadProgress((prev) => ({ ...prev, [docType]: 0 }))
    }
  }

  // Step Navigators & Validation
  const validateStep1 = () => {
    if (!personal.fullName.trim()) {
      toast.error('Please enter your full name')
      return false
    }
    if (!personal.dob) {
      toast.error('Please enter your date of birth')
      return false
    }
    // Age >= 18
    const birthYear = new Date(personal.dob).getFullYear()
    const currentYear = new Date().getFullYear()
    if (currentYear - birthYear < 18) {
      toast.error('Drivers must be at least 18 years of age')
      return false
    }
    if (!personal.address.trim()) {
      toast.error('Please enter your residential address')
      return false
    }
    if (!personal.city || !personal.city.trim()) {
      toast.error('Registered home city is required to proceed with verification')
      return false
    }
    if (!personal.pincode || !/^[1-9][0-9]{5}$/.test(personal.pincode.trim())) {
      toast.error('Please enter a valid 6-digit Indian PIN code')
      return false
    }
    if (!personal.emergencyName.trim()) {
      toast.error('Please enter an emergency contact name')
      return false
    }
    if (!personal.emergencyPhone || !/^[6-9]\d{9}$/.test(personal.emergencyPhone.replace(/\D/g, ''))) {
      toast.error('Emergency contact number must be a valid 10-digit mobile number')
      return false
    }
    return true
  }

  const validateStep2 = () => {
    if (!identity.aadhaarLast4 || !/^\d{4}$/.test(identity.aadhaarLast4.trim())) {
      toast.error('Please enter the last 4 digits of your Aadhaar card')
      return false
    }
    if (!documents['aadhaar_front']) {
      toast.error('Please upload Aadhaar Front photo/document')
      return false
    }
    if (!documents['aadhaar_back']) {
      toast.error('Please upload Aadhaar Back photo/document')
      return false
    }
    const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/
    if (!identity.panNumber || !panRegex.test(identity.panNumber.toUpperCase().trim())) {
      toast.error('Please enter a valid 10-character PAN number (e.g. ABCDE1234F)')
      return false
    }
    if (!documents['pan']) {
      toast.error('Please upload PAN card photo')
      return false
    }
    if (!documents['selfie']) {
      toast.error('Please upload or capture a live selfie / profile photo')
      return false
    }
    return true
  }

  const validateStep3 = () => {
    if (!licence.dlNumber.trim() || licence.dlNumber.length < 8) {
      toast.error('Please enter a valid Driving Licence number')
      return false
    }
    if (!licence.issueDate) {
      toast.error('Please enter DL Issue Date')
      return false
    }
    if (!licence.expiryDate) {
      toast.error('Please enter DL Expiry Date')
      return false
    }
    if (new Date(licence.expiryDate) <= new Date()) {
      toast.error('Driving Licence expiry date must be in the future')
      return false
    }
    if (licence.vehicleClasses.length === 0) {
      toast.error('Please select at least one vehicle class')
      return false
    }
    if (!documents['dl_front']) {
      toast.error('Please upload Driving Licence Front photo')
      return false
    }
    if (!documents['dl_back']) {
      toast.error('Please upload Driving Licence Back photo')
      return false
    }
    return true
  }

  const validateStep4 = () => {
    if (!hasVehicle) return true // Skipped if no vehicle
    if (!vehicle.vehicleNumber.trim()) {
      toast.error('Please enter vehicle registration number (e.g. MH02AB1234)')
      return false
    }
    if (!documents['rc']) {
      toast.error('Please upload Registration Certificate (RC)')
      return false
    }
    if (!vehicle.insuranceExpiry || new Date(vehicle.insuranceExpiry) <= new Date()) {
      toast.error('Insurance expiry date must be in the future')
      return false
    }
    if (!documents['insurance']) {
      toast.error('Please upload valid Insurance document')
      return false
    }
    return true
  }

  const validateStep5 = () => {
    if (payout.payoutType === 'bank') {
      if (!payout.accountNumber || payout.accountNumber.length < 9) {
        toast.error('Please enter a valid bank account number')
        return false
      }
      if (payout.accountNumber !== confirmAccount) {
        toast.error('Bank account numbers do not match')
        return false
      }
      const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/
      if (!payout.ifsc || !ifscRegex.test(payout.ifsc.toUpperCase().trim())) {
        toast.error('Please enter a valid 11-character IFSC code (e.g. HDFC0001234)')
        return false
      }
      if (!payout.accountHolderName?.trim()) {
        toast.error('Please enter account holder name as per bank records')
        return false
      }
    } else {
      const upiRegex = /^[\w.-]+@[\w.-]+$/
      if (!payout.upiId || !upiRegex.test(payout.upiId.trim())) {
        toast.error('Please enter a valid UPI ID (e.g. name@okhdfcbank)')
        return false
      }
    }
    return true
  }

  const handleNext = async () => {
    let ok = false
    if (step === 1) ok = validateStep1()
    else if (step === 2) ok = validateStep2()
    else if (step === 3) ok = validateStep3()
    else if (step === 4) ok = validateStep4()
    else if (step === 5) ok = validateStep5()
    else ok = true

    if (!ok) return

    const nextStep = Math.min(TOTAL_STEPS, step + 1)
    await handleAutosave(nextStep)
    setStep(nextStep)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handlePrev = () => {
    const prevStep = Math.max(1, step - 1)
    handleAutosave(prevStep)
    setStep(prevStep)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Final Submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dpdpConsent) {
      toast.error('Please check the consent box to proceed with verification.')
      return
    }

    if (!validateStep1() || !validateStep2() || !validateStep3() || !validateStep4() || !validateStep5()) {
      return
    }

    if (!user) return
    setSubmitting(true)

    try {
      await submitDriverApplication(user.uid, {
        city: personal.city.toLowerCase().trim(),
        alsoServesCities,
        whatsappOptIn,
        smsOptIn,
        personal,
        identity: {
          aadhaarLast4: identity.aadhaarLast4.slice(-4),
          panNumber: identity.panNumber.toUpperCase().trim(),
        },
        licence: {
          ...licence,
          dlNumber: licence.dlNumber.toUpperCase().trim(),
        },
        hasVehicle,
        vehicle: hasVehicle ? vehicle : undefined,
        payout: {
          ...payout,
          upiQrUrl: payout.upiQrUrl || documents['upi_qr']?.downloadUrl,
          accountNumberMasked: payout.accountNumber ? `••••${payout.accountNumber.slice(-4)}` : undefined,
        },
        upiQrUrl: payout.upiQrUrl || documents['upi_qr']?.downloadUrl,
        dpdpConsentGiven: true,
        dpdpConsentTimestamp: new Date().toISOString(),
        currentStep: TOTAL_STEPS,
      })

      await updateSupabaseUserProfile(user.uid, {
        city: personal.city.toLowerCase().trim(),
        state: personal.state,
        alsoServesCities,
        whatsappOptIn,
        smsOptIn,
      })

      if (localDraftKey && typeof window !== 'undefined') {
        localStorage.removeItem(localDraftKey)
      }

      toast.success('Application submitted successfully! Our team is reviewing your documents.')
      navigate('/pending', { replace: true })
    } catch (err: any) {
      console.error('Submission failed:', err)
      toast.error(err.message || 'Submission failed. Please check connection and try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (profileLoading || docsLoading) {
    return (
      <div className="min-h-svh flex items-center justify-center bg-[#e5eee3]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
          <p className="text-xs font-semibold text-[#526353]">Loading Driver Verification...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="page pb-24">
      <Header
        title="Driver Onboarding"
        left={
          <button
            id="btn-exit-onboarding"
            type="button"
            onClick={() => setShowExitModal(true)}
            className="liquid-bubble-btn flex items-center gap-1 !w-auto !px-2.5 text-xs font-bold text-[#526353] hover:text-red-700 transition-colors"
            title="Exit Onboarding"
          >
            <LogOut size={14} />
            <span className="text-[11px]">Exit</span>
          </button>
        }
        right={
          <button
            type="button"
            onClick={() => handleAutosave()}
            disabled={saving}
            className="liquid-bubble-btn flex items-center gap-1 !px-2.5 !w-auto text-xs font-bold"
            title="Save draft"
          >
            <Save size={14} className={saving ? 'animate-spin' : ''} />
            <span className="text-[11px]">{saving ? 'Saved' : 'Save'}</span>
          </button>
        }
      />

      <div className="page-content px-4 py-3">
        {/* Progress Bar & Step Header */}
        <div className="glass !p-4 mb-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <p className="text-[11px] font-bold text-[#526353] uppercase tracking-wider">
                Step {step} of {TOTAL_STEPS}
              </p>
              <h2 className="text-base font-bold text-[#142216]">
                {STEP_TITLES[step - 1]}
              </h2>
            </div>
            <div className="text-right">
              <span className="text-xs font-mono font-bold text-[#2b3e02] block">
                {Math.round((step / TOTAL_STEPS) * 100)}%
              </span>
              {(saving || lastSavedAt) && (
                <span className="text-[10px] text-[#526353] block">
                  {saving ? 'Auto-saving…' : `Saved ${lastSavedAt}`}
                </span>
              )}
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-white/70 overflow-hidden shadow-inner">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#daf83c] to-[#a3e635] transition-all duration-300"
              style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
            />
          </div>
        </div>

        {/* ================= STEP 1: PERSONAL DETAILS ================= */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-3 flex items-center gap-2">
                <User size={16} className="text-[#84cc16]" />
                <span>Basic Information</span>
              </h3>

              <div className="space-y-3.5">
                <div>
                  <label className="input-label ml-1">Full Name (as per Govt ID)</label>
                  <div className="liquid-capsule-input">
                    <input
                      type="text"
                      className="liquid-inner-input"
                      placeholder="e.g. Ramesh Kumar"
                      value={personal.fullName}
                      onChange={(e) => setPersonal({ ...personal, fullName: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="input-label ml-1">Date of Birth</label>
                  <div className="liquid-capsule-input">
                    <input
                      type="date"
                      className="liquid-inner-input cursor-pointer"
                      value={personal.dob}
                      onChange={(e) => setPersonal({ ...personal, dob: e.target.value })}
                      required
                    />
                  </div>
                  <p className="text-[10px] text-[#6e806f] mt-1 ml-1">Must be at least 18 years old.</p>
                </div>

                <div>
                  <label className="input-label ml-1">Residential Address</label>
                  <textarea
                    className="liquid-capsule-input !rounded-2xl w-full p-3 text-xs text-[#142216] outline-none border border-white/80 bg-white/70 resize-none min-h-[70px]"
                    placeholder="House/Flat No., Street, Landmark"
                    value={personal.address}
                    onChange={(e) => setPersonal({ ...personal, address: e.target.value })}
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="input-label ml-1">Home City *</label>
                    <div className="liquid-capsule-input">
                      <select
                        id="select-driver-home-city"
                        className="liquid-inner-input cursor-pointer capitalize"
                        value={personal.city}
                        onChange={(e) => setPersonal({ ...personal, city: e.target.value })}
                        required
                      >
                        <option value="">Select Home City...</option>
                        {DEFAULT_CITIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="input-label ml-1">State</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="text"
                        className="liquid-inner-input"
                        value={personal.state || 'Tamil Nadu'}
                        onChange={(e) => setPersonal({ ...personal, state: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* Also Serves Cities (Optional Multi-Select) */}
                <div>
                  <label className="input-label ml-1">Also Serves Cities (Optional)</label>
                  <p className="text-[11px] text-[#526353] mb-1.5 ml-1">
                    Select additional nearby cities where you are regularly available for rides
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 p-2 bg-white/70 border border-gray-200 rounded-2xl max-h-36 overflow-y-auto">
                    {DEFAULT_CITIES.filter((c) => c.id !== personal.city.toLowerCase()).map((c) => {
                      const isChecked = alsoServesCities.includes(c.id)
                      return (
                        <label
                          key={c.id}
                          className="flex items-center gap-1.5 text-xs p-1.5 rounded-lg hover:bg-gray-100/70 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setAlsoServesCities([...alsoServesCities, c.id])
                              } else {
                                setAlsoServesCities(alsoServesCities.filter((id) => id !== c.id))
                              }
                            }}
                            className="rounded text-[#15220f] focus:ring-0"
                          />
                          <span className="truncate">{c.name}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>

                {/* WhatsApp & SMS Notifications Consent */}
                <div className="p-3 bg-white/80 border border-gray-200/80 rounded-2xl space-y-2">
                  <p className="text-xs font-bold text-[#142216]">Dispatch Notifications Consent</p>
                  <label className="flex items-start gap-2 text-xs text-[#526353] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={whatsappOptIn}
                      onChange={(e) => setWhatsappOptIn(e.target.checked)}
                      className="mt-0.5 rounded text-[#15220f]"
                    />
                    <span>Receive instant new ride alerts via WhatsApp</span>
                  </label>
                  <label className="flex items-start gap-2 text-xs text-[#526353] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smsOptIn}
                      onChange={(e) => setSmsOptIn(e.target.checked)}
                      className="mt-0.5 rounded text-[#15220f]"
                    />
                    <span>Receive SMS backup alerts when offline</span>
                  </label>
                </div>

                <div>
                  <label className="input-label ml-1">Pincode (6 Digits)</label>
                  <div className="liquid-capsule-input">
                    <input
                      type="tel"
                      maxLength={6}
                      className="liquid-inner-input font-mono"
                      placeholder="e.g. 400050"
                      value={personal.pincode}
                      onChange={(e) =>
                        setPersonal({ ...personal, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                      }
                      required
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Emergency Contact */}
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-3 flex items-center gap-2">
                <AlertCircle size={16} className="text-[#84cc16]" />
                <span>Emergency Contact Details</span>
              </h3>

              <div className="space-y-3.5">
                <div>
                  <label className="input-label ml-1">Contact Person Name</label>
                  <div className="liquid-capsule-input">
                    <input
                      type="text"
                      className="liquid-inner-input"
                      placeholder="e.g. Sunita Kumar (Spouse / Parent)"
                      value={personal.emergencyName}
                      onChange={(e) => setPersonal({ ...personal, emergencyName: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="input-label ml-1">Emergency Mobile Number</label>
                  <div className="liquid-capsule-input">
                    <div className="text-xs font-bold px-2.5 py-1 bg-white/70 rounded-full border border-white">
                      +91
                    </div>
                    <input
                      type="tel"
                      maxLength={10}
                      className="liquid-inner-input font-mono"
                      placeholder="9876543210"
                      value={personal.emergencyPhone}
                      onChange={(e) =>
                        setPersonal({
                          ...personal,
                          emergencyPhone: e.target.value.replace(/\D/g, '').slice(0, 10),
                        })
                      }
                      required
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 2: IDENTITY PROOF ================= */}
        {step === 2 && (
          <div className="space-y-4">
            {/* Aadhaar Info */}
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-2 flex items-center gap-2">
                <CreditCard size={16} className="text-[#84cc16]" />
                <span>Aadhaar Card Verification</span>
              </h3>
              <p className="text-[11px] text-[#526353] mb-3 leading-relaxed">
                In strict adherence to the DPDP Act and UIDAI guidelines, we do <strong>NOT</strong> store your complete Aadhaar number. Only the last 4 digits are recorded.
              </p>

              <div className="mb-4">
                <label className="input-label ml-1">Last 4 Digits of Aadhaar</label>
                <div className="liquid-capsule-input">
                  <span className="font-mono text-xs text-[#6e806f] px-2 select-none">XXXX-XXXX-</span>
                  <input
                    type="tel"
                    maxLength={4}
                    className="liquid-inner-input font-mono text-base font-bold tracking-widest"
                    placeholder="1234"
                    value={identity.aadhaarLast4}
                    onChange={(e) =>
                      setIdentity({
                        ...identity,
                        aadhaarLast4: e.target.value.replace(/\D/g, '').slice(0, 4),
                      })
                    }
                    required
                  />
                </div>
              </div>

              {/* Aadhaar Front & Back Uploads */}
              <div className="space-y-3">
                <DocUploadCard
                  label="Aadhaar Front Photo"
                  hint="Ensure photo, name, and address are clearly legible."
                  docType="aadhaar_front"
                  docItem={documents['aadhaar_front']}
                  progress={uploadProgress['aadhaar_front']}
                  error={uploadErrors['aadhaar_front']}
                  onUpload={(f) => handleFileUpload('aadhaar_front', f)}
                />

                <DocUploadCard
                  label="Aadhaar Back Photo"
                  hint="Ensure barcode/QR code and address are visible."
                  docType="aadhaar_back"
                  docItem={documents['aadhaar_back']}
                  progress={uploadProgress['aadhaar_back']}
                  error={uploadErrors['aadhaar_back']}
                  onUpload={(f) => handleFileUpload('aadhaar_back', f)}
                />
              </div>
            </div>

            {/* PAN Card */}
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-3 flex items-center gap-2">
                <FileText size={16} className="text-[#84cc16]" />
                <span>Permanent Account Number (PAN)</span>
              </h3>

              <div className="mb-4">
                <label className="input-label ml-1">PAN Number</label>
                <div className="liquid-capsule-input">
                  <input
                    type="text"
                    maxLength={10}
                    className="liquid-inner-input uppercase font-mono tracking-wider font-bold"
                    placeholder="ABCDE1234F"
                    value={identity.panNumber}
                    onChange={(e) =>
                      setIdentity({
                        ...identity,
                        panNumber: e.target.value.toUpperCase().slice(0, 10),
                      })
                    }
                    required
                  />
                </div>
                <p className="text-[10px] text-[#6e806f] mt-1 ml-1">10 characters: 5 letters, 4 digits, 1 letter.</p>
              </div>

              <DocUploadCard
                label="PAN Card Photo"
                hint="Capture or upload the physical PAN card clearly."
                docType="pan"
                docItem={documents['pan']}
                progress={uploadProgress['pan']}
                error={uploadErrors['pan']}
                onUpload={(f) => handleFileUpload('pan', f)}
              />
            </div>

            {/* Live Selfie */}
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-2 flex items-center gap-2">
                <Camera size={16} className="text-[#84cc16]" />
                <span>Live Profile Photo / Selfie</span>
              </h3>
              <p className="text-[11px] text-[#526353] mb-3">
                Take a clear front-facing portrait. Do not wear sunglasses or caps.
              </p>

              <DocUploadCard
                label="Live Selfie"
                hint="Use front camera or upload a recent clean portrait."
                docType="selfie"
                allowCameraCapture
                docItem={documents['selfie']}
                progress={uploadProgress['selfie']}
                error={uploadErrors['selfie']}
                onUpload={(f) => handleFileUpload('selfie', f)}
              />
            </div>
          </div>
        )}

        {/* ================= STEP 3: DRIVING LICENCE ================= */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-3 flex items-center gap-2">
                <CreditCard size={16} className="text-[#84cc16]" />
                <span>Driving Licence Particulars</span>
              </h3>

              <div className="space-y-3.5">
                <div>
                  <label className="input-label ml-1">Driving Licence Number</label>
                  <div className="liquid-capsule-input">
                    <input
                      type="text"
                      className="liquid-inner-input uppercase font-mono tracking-wider font-bold"
                      placeholder="e.g. MH0120220012345"
                      value={licence.dlNumber}
                      onChange={(e) =>
                        setLicence({ ...licence, dlNumber: e.target.value.toUpperCase() })
                      }
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="input-label ml-1">Issue Date</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="date"
                        className="liquid-inner-input cursor-pointer"
                        value={licence.issueDate}
                        onChange={(e) => setLicence({ ...licence, issueDate: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="input-label ml-1">Expiry Date</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="date"
                        className="liquid-inner-input cursor-pointer"
                        value={licence.expiryDate}
                        onChange={(e) => setLicence({ ...licence, expiryDate: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="input-label ml-1 block mb-1">Vehicle Classes Authorized</label>
                  <div className="grid grid-cols-1 gap-2">
                    {VEHICLE_CLASSES.map((vc) => {
                      const checked = licence.vehicleClasses.includes(vc.id)
                      return (
                        <label
                          key={vc.id}
                          className="flex items-center gap-2.5 p-2.5 rounded-2xl border border-white/80 bg-white/60 cursor-pointer text-xs font-semibold text-[#142216]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setLicence({
                                  ...licence,
                                  vehicleClasses: [...licence.vehicleClasses, vc.id],
                                })
                              } else {
                                setLicence({
                                  ...licence,
                                  vehicleClasses: licence.vehicleClasses.filter((x) => x !== vc.id),
                                })
                              }
                            }}
                            className="rounded text-[#84cc16] focus:ring-0"
                          />
                          <span>{vc.label}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* DL Photos */}
            <div className="glass !p-4 space-y-3">
              <DocUploadCard
                label="Driving Licence Front"
                hint="Capture front side with clear photo and DL number."
                docType="dl_front"
                docItem={documents['dl_front']}
                progress={uploadProgress['dl_front']}
                error={uploadErrors['dl_front']}
                onUpload={(f) => handleFileUpload('dl_front', f, licence.expiryDate)}
              />

              <DocUploadCard
                label="Driving Licence Back"
                hint="Capture back side showing vehicle authorization classes."
                docType="dl_back"
                docItem={documents['dl_back']}
                progress={uploadProgress['dl_back']}
                error={uploadErrors['dl_back']}
                onUpload={(f) => handleFileUpload('dl_back', f, licence.expiryDate)}
              />
            </div>
          </div>
        )}

        {/* ================= STEP 4: VEHICLE DOCUMENTS ================= */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="glass !p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#142216]">Do you drive your own vehicle?</h3>
                  <p className="text-[11px] text-[#526353]">
                    If you only drive customer cars, select &quot;No&quot;.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHasVehicle(!hasVehicle)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${hasVehicle ? 'bg-[#84cc16]' : 'bg-slate-300'
                    }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${hasVehicle ? 'translate-x-5' : 'translate-x-0'
                      }`}
                  />
                </button>
              </div>
            </div>

            {hasVehicle ? (
              <div className="glass !p-4 space-y-3.5">
                <h3 className="text-sm font-bold text-[#142216] flex items-center gap-2">
                  <Car size={16} className="text-[#84cc16]" />
                  <span>Vehicle Documents & Details</span>
                </h3>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="input-label ml-1">Vehicle Number</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="text"
                        className="liquid-inner-input uppercase font-mono"
                        placeholder="MH02AB1234"
                        value={vehicle.vehicleNumber}
                        onChange={(e) =>
                          setVehicle({ ...vehicle, vehicleNumber: e.target.value.toUpperCase() })
                        }
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="input-label ml-1">Vehicle Type</label>
                    <div className="liquid-capsule-input">
                      <select
                        className="liquid-inner-input cursor-pointer"
                        value={vehicle.vehicleType}
                        onChange={(e) => setVehicle({ ...vehicle, vehicleType: e.target.value })}
                      >
                        <option value="Hatchback">Hatchback</option>
                        <option value="Sedan">Sedan</option>
                        <option value="SUV">SUV</option>
                        <option value="MUV">MUV / MPV</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="input-label ml-1">Insurance Expiry Date</label>
                  <div className="liquid-capsule-input">
                    <input
                      type="date"
                      className="liquid-inner-input cursor-pointer"
                      value={vehicle.insuranceExpiry}
                      onChange={(e) => setVehicle({ ...vehicle, insuranceExpiry: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <DocUploadCard
                    label="Registration Certificate (RC)"
                    hint="Upload clear copy of RC front/smart card."
                    docType="rc"
                    docItem={documents['rc']}
                    progress={uploadProgress['rc']}
                    onUpload={(f) => handleFileUpload('rc', f)}
                  />

                  <DocUploadCard
                    label="Insurance Certificate"
                    hint="Upload active comprehensive/commercial insurance policy."
                    docType="insurance"
                    docItem={documents['insurance']}
                    progress={uploadProgress['insurance']}
                    onUpload={(f) => handleFileUpload('insurance', f, vehicle.insuranceExpiry)}
                  />

                  <DocUploadCard
                    label="Fitness Certificate (Optional)"
                    hint="Required for commercial yellow-board vehicles."
                    docType="fitness"
                    docItem={documents['fitness']}
                    progress={uploadProgress['fitness']}
                    onUpload={(f) => handleFileUpload('fitness', f)}
                  />

                  <DocUploadCard
                    label="Pollution Certificate (PUC)"
                    hint="Upload active emission test certificate."
                    docType="puc"
                    docItem={documents['puc']}
                    progress={uploadProgress['puc']}
                    onUpload={(f) => handleFileUpload('puc', f)}
                  />
                </div>
              </div>
            ) : (
              <div className="glass !p-6 text-center">
                <Car size={36} className="mx-auto text-[#84cc16] mb-2 opacity-80" />
                <p className="text-xs font-bold text-[#142216]">Driving Customer Cars Only</p>
                <p className="text-[11px] text-[#526353] mt-1 max-w-xs mx-auto">
                  You are registering as a chauffeur to drive owners in their vehicles. You do not need to submit personal vehicle documents.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 5: PAYOUT DETAILS ================= */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-2 flex items-center gap-2">
                <DollarSign size={16} className="text-[#84cc16]" />
                <span>Bank & Earnings Payout Method</span>
              </h3>
              <p className="text-[11px] text-[#526353] mb-4">
                Your ride earnings and tips will be transferred directly to this account every week.
              </p>

              {/* Toggle Bank vs UPI */}
              <div className="grid grid-cols-2 p-1 rounded-2xl border border-white/80 bg-white/60 mb-4">
                <button
                  type="button"
                  onClick={() => setPayout({ ...payout, payoutType: 'bank' })}
                  className={`py-2 rounded-xl text-xs font-bold transition-all ${payout.payoutType === 'bank'
                      ? 'bg-[#daf83c] text-[#15220f] shadow-sm'
                      : 'text-[#526353]'
                    }`}
                >
                  Bank Account
                </button>
                <button
                  type="button"
                  onClick={() => setPayout({ ...payout, payoutType: 'upi' })}
                  className={`py-2 rounded-xl text-xs font-bold transition-all ${payout.payoutType === 'upi'
                      ? 'bg-[#daf83c] text-[#15220f] shadow-sm'
                      : 'text-[#526353]'
                    }`}
                >
                  UPI ID
                </button>
              </div>

              {payout.payoutType === 'bank' ? (
                <div className="space-y-3.5">
                  <div>
                    <label className="input-label ml-1">Account Holder Name</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="text"
                        className="liquid-inner-input"
                        placeholder="Name as per passbook/cheque"
                        value={payout.accountHolderName}
                        onChange={(e) =>
                          setPayout({ ...payout, accountHolderName: e.target.value })
                        }
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="input-label ml-1">Bank Account Number</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="password"
                        className="liquid-inner-input font-mono"
                        placeholder="Enter account number"
                        value={payout.accountNumber}
                        onChange={(e) =>
                          setPayout({ ...payout, accountNumber: e.target.value.replace(/\D/g, '') })
                        }
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="input-label ml-1">Confirm Bank Account Number</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="text"
                        className="liquid-inner-input font-mono"
                        placeholder="Re-enter account number"
                        value={confirmAccount}
                        onChange={(e) => setConfirmAccount(e.target.value.replace(/\D/g, ''))}
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="input-label ml-1">IFSC Code</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="text"
                        maxLength={11}
                        className="liquid-inner-input uppercase font-mono tracking-wider font-bold"
                        placeholder="HDFC0001234"
                        value={payout.ifsc}
                        onChange={(e) =>
                          setPayout({ ...payout, ifsc: e.target.value.toUpperCase().slice(0, 11) })
                        }
                        required
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div>
                    <label className="input-label ml-1">Your UPI ID (VPA)</label>
                    <div className="liquid-capsule-input">
                      <input
                        type="text"
                        className="liquid-inner-input font-mono"
                        placeholder="mobile@okhdfcbank or name@paytm"
                        value={payout.upiId}
                        onChange={(e) => setPayout({ ...payout, upiId: e.target.value.trim() })}
                        required
                      />
                    </div>
                    <p className="text-[10px] text-[#6e806f] mt-1 ml-1">
                      Payments will be routed instantaneously via NPCI UPI network.
                    </p>
                  </div>
                </div>
              )}

              {/* Personal UPI QR Code Upload */}
              <div className="pt-4 mt-4 border-t border-white/60 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-[#daf83c]/30 flex items-center justify-center text-[#15220f]">
                    <QrCode size={16} className="text-[#2b3e02]" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-[#142216]">Upload Your UPI QR Code</h4>
                    <p className="text-[10px] text-[#526353]">Direct customer payment scanning during ride completion</p>
                  </div>
                </div>
                <p className="text-[11px] text-[#526353] leading-relaxed">
                  Upload a photo or screenshot of your personal UPI QR code (Google Pay, PhonePe, Paytm, BHIM). When a ride is completed and you select UPI / QR Transfer, this exact QR code will be displayed on-screen for the car owner to scan and pay you.
                </p>

                <DocUploadCard
                  label="Personal UPI Payment QR Code"
                  hint="Upload your personal Google Pay / PhonePe / Paytm payment QR code image."
                  docType="upi_qr"
                  docItem={documents['upi_qr']}
                  progress={uploadProgress['upi_qr']}
                  allowCameraCapture={true}
                  onUpload={(f) => handleFileUpload('upi_qr', f)}
                />
              </div>
            </div>
          </div>
        )}

        {/* ================= STEP 6: REVIEW & SUBMIT ================= */}
        {step === 6 && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="glass !p-4">
              <h3 className="text-sm font-bold text-[#142216] mb-3 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-[#84cc16]" />
                <span>Application Summary</span>
              </h3>

              <div className="space-y-3 text-xs divide-y divide-white/60">
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">Name:</span>
                  <span className="font-bold text-[#142216]">{personal.fullName}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">City:</span>
                  <span className="font-bold text-[#142216]">{personal.city}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">Aadhaar:</span>
                  <span className="font-mono font-bold text-[#142216]">
                    XXXX-XXXX-{identity.aadhaarLast4}
                  </span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">PAN:</span>
                  <span className="font-mono font-bold text-[#142216]">{identity.panNumber}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">DL Number:</span>
                  <span className="font-mono font-bold text-[#142216]">{licence.dlNumber}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">DL Expiry:</span>
                  <span className="font-mono font-bold text-[#142216]">{licence.expiryDate}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">Payout Method:</span>
                  <span className="font-bold text-[#142216]">
                    {payout.payoutType === 'bank'
                      ? `Bank (${payout.ifsc})`
                      : `UPI (${payout.upiId})`}
                  </span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">Personal UPI QR:</span>
                  <span className="font-bold text-[#2b3e02]">
                    {documents['upi_qr']?.downloadUrl || payout.upiQrUrl ? '✓ Uploaded & Linked' : 'Not Uploaded'}
                  </span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-[#526353]">Documents Uploaded:</span>
                  <span className="font-bold text-[#2b3e02]">
                    {Object.keys(documents).length} Verified Files
                  </span>
                </div>
              </div>
            </div>

            {/* DPDP Act Consent Box */}
            <div className="glass !p-4 bg-emerald-50/50 border-emerald-200">
              <div className="flex items-start gap-3">
                <ShieldCheck size={22} className="text-[#4d7c0f] shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h4 className="text-xs font-bold text-[#142216] mb-1">
                    Digital Personal Data Protection Act, 2023 Consent
                  </h4>
                  <p className="text-[11px] text-[#3f6212] leading-relaxed mb-3">
                    By submitting this application, I explicitly consent to ActDrive verifying my identity, licence credentials, and background records for platform safety and insurance purposes. My data will be encrypted and stored in compliance with applicable Indian privacy laws.
                  </p>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-[#142216]">
                    <input
                      type="checkbox"
                      checked={dpdpConsent}
                      onChange={(e) => setDpdpConsent(e.target.checked)}
                      className="rounded text-[#84cc16] focus:ring-0 w-4 h-4"
                      required
                    />
                    <span>I understand and provide my explicit consent</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Final Submit Button */}
            <button
              type="submit"
              disabled={submitting || !dpdpConsent}
              className="btn-brand"
            >
              {submitting ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="w-5 h-5 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
                  <span>Submitting Application...</span>
                </div>
              ) : (
                <>
                  <span>Submit for Verification</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
        )}

        {/* Step Navigation Buttons (Steps 1 to 5) */}
        {step < TOTAL_STEPS && (
          <div className="flex items-center gap-3 pt-3">
            {step > 1 && (
              <button
                type="button"
                onClick={handlePrev}
                className="flex-1 py-3 px-4 rounded-2xl border border-white/90 bg-white/70 text-xs font-bold text-[#142216] flex items-center justify-center gap-1.5 shadow-sm hover:bg-white"
              >
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="flex-1 btn-brand"
            >
              <span>Continue</span>
              <ArrowRight size={18} />
            </button>
          </div>
        )}

        {/* Secondary Save & Exit button */}
        <div className="pt-4 text-center">
          <button
            type="button"
            id="btn-secondary-exit"
            onClick={() => setShowExitModal(true)}
            className="text-xs font-semibold text-[#6e806f] hover:text-red-700 inline-flex items-center gap-1.5 py-1.5 px-3 rounded-xl hover:bg-white/60 transition-colors cursor-pointer"
          >
            <LogOut size={13} />
            <span>Save Draft &amp; Exit</span>
          </button>
        </div>

        {/* Exit Confirmation Modal */}
        {showExitModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
            <div className="glass !p-5 w-full max-w-sm bg-white shadow-2xl">
              <div className="flex items-start justify-between gap-2 mb-2">
                <h4 className="text-sm font-bold text-[#142216] flex items-center gap-1.5">
                  <AlertCircle size={17} className="text-amber-600" />
                  <span>Exit Driver Onboarding?</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowExitModal(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <p className="text-xs text-[#526353] mb-4 leading-relaxed">
                Your entered details and uploaded documents will be safely preserved as a draft in the cloud. You can log back in and resume anytime.
              </p>

              <div className="space-y-2">
                {userDoc?.roles?.includes('owner') && (
                  <button
                    type="button"
                    onClick={handleSwitchToOwner}
                    disabled={exiting}
                    className="w-full py-2.5 px-3 rounded-2xl bg-[#daf83c] hover:bg-[#c4ee1e] text-[#15220f] font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <Car size={14} />
                    <span>Switch to Car Owner Mode</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExitToLogin}
                  disabled={exiting}
                  className="w-full py-2.5 px-3 rounded-2xl bg-red-100 hover:bg-red-200 text-red-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <LogOut size={14} />
                  <span>{exiting ? 'Saving & Exiting...' : 'Save Draft & Exit to Login'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowExitModal(false)}
                  disabled={exiting}
                  className="w-full py-2 px-3 rounded-2xl border border-slate-300 text-slate-700 font-semibold text-xs text-center hover:bg-slate-50 transition-all cursor-pointer"
                >
                  Keep Editing
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Reusable Document Upload Card with client-side compression, progress indicator, and replacement option.
 */
interface DocUploadCardProps {
  label: string
  hint: string
  docType: DocumentType
  docItem?: any
  progress?: number
  error?: string
  allowCameraCapture?: boolean
  onUpload: (file: File) => void
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function DocUploadCard({
  label,
  hint,
  docType,
  docItem,
  progress = 0,
  error,
  allowCameraCapture = false,
  onUpload,
}: DocUploadCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const isUploaded = Boolean(docItem?.storagePath || docItem?.downloadUrl)
  const sizeLabel = formatFileSize(docItem?.fileSize)

  return (
    <div
      data-doc-type={docType}
      className="p-3.5 rounded-2xl border transition-all"
      style={{
        borderColor: error
          ? 'rgba(239, 68, 68, 0.7)'
          : isUploaded
            ? 'rgba(218, 248, 60, 0.8)'
            : 'rgba(255, 255, 255, 0.85)',
        background: isUploaded
          ? 'linear-gradient(135deg, rgba(218, 248, 60, 0.18) 0%, rgba(255, 255, 255, 0.75) 100%)'
          : 'rgba(255, 255, 255, 0.65)',
        backdropFilter: 'blur(16px)',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        capture={allowCameraCapture ? 'user' : undefined}
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          e.target.value = ''
          if (picked) {
            onUpload(picked)
          }
        }}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border border-white"
            style={{
              background: isUploaded ? '#daf83c' : 'rgba(255, 255, 255, 0.9)',
              color: '#15220f',
            }}
          >
            {isUploaded ? <CheckCircle2 size={18} /> : allowCameraCapture ? <Camera size={18} /> : <Upload size={18} />}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-xs font-bold text-[#142216]">{label}</p>
              {isUploaded && (
                <span className="badge badge-completed text-[9px] !py-0.5 !px-2">
                  Uploaded
                </span>
              )}
            </div>
            <p className="text-[10px] text-[#6e806f] mt-0.5">{hint}</p>

            {isUploaded && (
              <p className="text-[10px] font-semibold text-[#2b3e02] mt-1 flex items-center gap-1 truncate">
                <span className="truncate">✓ {docItem.fileName || 'Document uploaded'}</span>
                {sizeLabel && <span className="text-[#526353] shrink-0">({sizeLabel})</span>}
                {docItem.status === 'rejected' && (
                  <span className="text-red-600 font-bold ml-1 shrink-0">• Rejected</span>
                )}
              </p>
            )}

            {error && (
              <p className="text-[10px] font-semibold text-red-600 mt-1">
                {error}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="liquid-bubble-btn !w-auto !px-3 !h-8 text-[11px] font-bold shrink-0 flex items-center gap-1"
        >
          {error ? <RefreshCw size={12} /> : isUploaded ? <RefreshCw size={12} /> : <Upload size={12} />}
          <span>{error ? 'Retry' : isUploaded ? 'Replace' : 'Upload'}</span>
        </button>
      </div>

      {progress > 0 && progress < 100 && (
        <div className="mt-2.5 h-1.5 w-full bg-white/70 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#84cc16] transition-all duration-200"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </div>
  )
}
