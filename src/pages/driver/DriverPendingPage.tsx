import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useDriverProfile, useDriverDocuments, reuploadDriverDocument } from '@/hooks/useDrivers'
import { uploadPrivateDoc } from '@/lib/storage'
import { compressImageFile, validateDocumentFile } from '@/lib/imageCompressor'
import { Header } from '@/components/layout/Header'
import { T } from '@/constants/text'
import toast from 'react-hot-toast'
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  Upload,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
  FileText,
  Car,
} from 'lucide-react'

export default function DriverPendingPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { driver, loading: profileLoading } = useDriverProfile(user?.uid)
  const { documents, loading: docsLoading } = useDriverDocuments(user?.uid)

  const [reuploading, setReuploading] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [selectedDocType, setSelectedDocType] = useState<string | null>(null)

  const status = driver?.status || 'under_review'

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !selectedDocType || !user) return

    const validation = validateDocumentFile(file)
    if (!validation.valid) {
      toast.error(validation.error || 'Invalid file')
      return
    }

    setReuploading(selectedDocType)
    try {
      const compressed = await compressImageFile(file)
      const ext = file.name.split('.').pop() || 'jpg'
      const storagePath = `driver-docs/${user.uid}/${selectedDocType}/${Date.now()}.${ext}`

      const res = await uploadPrivateDoc(storagePath, compressed)
      await reuploadDriverDocument(user.uid, selectedDocType, {
        docType: selectedDocType as any,
        storagePath: res.storagePath,
        downloadUrl: res.downloadUrl,
        fileName: file.name,
        fileSize: res.fileSize,
        fileType: res.fileType,
      })

      toast.success('Document re-uploaded! Moved to Under Review.')
    } catch (err: any) {
      console.error('Reupload failed:', err)
      toast.error(err.message || 'Failed to re-upload document')
    } finally {
      setReuploading(null)
      setSelectedDocType(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const triggerReupload = (docType: string) => {
    setSelectedDocType(docType)
    fileInputRef.current?.click()
  }

  if (profileLoading || docsLoading) {
    return (
      <div className="min-h-svh flex items-center justify-center bg-[#e5eee3]">
        <div className="w-10 h-10 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
      </div>
    )
  }

  const rejectedDocs = Object.values(documents).filter((d) => d.status === 'rejected')

  return (
    <div className="page pb-20">
      <Header title="Driver Verification" showLogout />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={handleFilePicked}
      />

      <div className="page-content px-4 py-6 flex flex-col items-center">
        {/* ================= CASE 1: APPROVED ================= */}
        {driver?.approved || status === 'approved' ? (
          <div className="w-full max-w-sm flex flex-col items-center text-center">
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center mb-5 border border-white/90 shadow-xl"
              style={{
                background: 'linear-gradient(135deg, rgba(218, 248, 60, 0.4) 0%, rgba(255, 255, 255, 0.9) 100%)',
              }}
            >
              <CheckCircle2 size={46} className="text-[#2b3e02]" />
            </div>

            <span className="badge badge-completed text-xs uppercase tracking-wide mb-2">
              Account Approved
            </span>

            <h2 className="text-2xl font-bold text-[#142216] mb-2">
              You&apos;re Ready to Drive!
            </h2>
            <p className="text-xs text-[#526353] max-w-xs mb-6">
              Your identity and driving credentials have been verified by the ActDrive safety team. You can now start accepting rides and earning immediately.
            </p>

            <button
              onClick={() => navigate('/', { replace: true })}
              className="btn-brand"
            >
              <Car size={18} />
              <span>Go to Available Rides</span>
            </button>
          </div>
        ) : status === 'rejected' ? (
          /* ================= CASE 2: REJECTED ================= */
          <div className="w-full max-w-sm">
            <div className="flex flex-col items-center text-center mb-5">
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center mb-3 border border-red-200 shadow-lg bg-red-100"
              >
                <ShieldAlert size={38} className="text-red-600" />
              </div>

              <span className="badge text-xs uppercase tracking-wide bg-red-100 text-red-700 border border-red-300 mb-2">
                Action Required
              </span>

              <h2 className="text-2xl font-bold text-[#142216] mb-1">
                Application Needs Attention
              </h2>
              <p className="text-xs text-[#526353]">
                Our review team noticed some issues with your submitted documents. Please review and re-upload the rejected documents below.
              </p>
            </div>

            {/* Overall Reason */}
            {driver?.rejectionReason && (
              <div className="glass !p-4 mb-4 border-red-200 bg-red-50/60">
                <p className="text-[11px] font-bold text-red-800 uppercase tracking-wider mb-1">
                  Reviewer Feedback:
                </p>
                <p className="text-xs text-red-900 font-medium leading-relaxed">
                  &ldquo;{driver.rejectionReason}&rdquo;
                </p>
              </div>
            )}

            {/* Rejected Documents List with direct re-upload */}
            <div className="glass !p-4 mb-5">
              <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider mb-3">
                Rejected Documents ({rejectedDocs.length})
              </h3>

              {rejectedDocs.length === 0 ? (
                <div className="text-center py-4 text-xs text-[#526353]">
                  All rejected files have been re-uploaded and are pending re-review!
                </div>
              ) : (
                <div className="space-y-3">
                  {rejectedDocs.map((doc) => (
                    <div
                      key={doc.docType}
                      className="p-3 rounded-2xl border border-red-200 bg-white/70 flex items-start justify-between gap-3 shadow-xs"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#142216]">
                          {doc.docType.replace('_', ' ').toUpperCase()}
                        </p>
                        {doc.reviewerComment && (
                          <p className="text-[11px] text-red-700 mt-1 leading-snug">
                            Note: {doc.reviewerComment}
                          </p>
                        )}
                        <p className="text-[10px] text-[#6e806f] mt-0.5">
                          File: {doc.fileName || 'Document'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => triggerReupload(doc.docType)}
                        disabled={reuploading === doc.docType}
                        className="liquid-bubble-btn !w-auto !px-3 !h-8 text-xs font-bold shrink-0 flex items-center gap-1.5"
                      >
                        {reuploading === doc.docType ? (
                          <div className="w-3.5 h-3.5 border-2 border-slate-700 border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <Upload size={13} />
                        )}
                        <span>Re-upload</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 mt-4">
              <button
                type="button"
                onClick={() => navigate('/onboarding')}
                className="btn-brand"
              >
                <span>Edit &amp; Resubmit Application</span>
                <ArrowRight size={16} />
              </button>
              <p className="text-center text-[11px] text-[#6e806f]">
                Once all rejected items are corrected and resubmitted, our team will re-evaluate your application.
              </p>
            </div>
          </div>
        ) : (
          /* ================= CASE 3: SUBMITTED / UNDER REVIEW ================= */
          <div className="w-full max-w-sm flex flex-col items-center text-center">
            {/* Animated 3D Liquid Clock Bubble */}
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center mb-6 relative border border-white/90 shadow-xl"
              style={{
                background: 'linear-gradient(135deg, rgba(218, 248, 60, 0.35) 0%, rgba(255, 255, 255, 0.8) 100%)',
                backdropFilter: 'blur(20px)',
              }}
            >
              <Clock size={40} className="text-[#2b3e02]" style={{ animation: 'spin 14s linear infinite' }} />
              <div
                className="absolute inset-0 rounded-full animate-ping opacity-20"
                style={{ background: 'rgba(218, 248, 60, 0.6)' }}
              />
            </div>

            <span className="badge badge-open text-xs uppercase tracking-wide mb-2">
              {status === 'under_review' ? 'Under Review' : 'Pending Admin Approval'}
            </span>

            <h2 className="text-2xl font-bold text-[#142216] mb-2">
              Profile Under Verification
            </h2>
            <p className="text-[#526353] text-xs max-w-xs mb-1">
              Our safety and document verification team is inspecting your Aadhaar, PAN, and Driving Licence credentials.
            </p>
            <p className="text-[#6e806f] text-[11px] mb-6">
              Verification is usually completed within 24 hours.
            </p>

            {/* Checklist of what was submitted */}
            <div className="glass !p-4 w-full text-left mb-4">
              <p className="text-xs font-bold text-[#1f3021] uppercase tracking-wide mb-3 px-1">
                Verification Checklist
              </p>
              <div className="space-y-2.5">
                {[
                  { title: 'Personal Details & Emergency Contact', done: Boolean(driver?.personal?.fullName) },
                  { title: 'Aadhaar Card Verification', done: Boolean(documents['aadhaar_front']) },
                  { title: 'PAN Card Verification', done: Boolean(documents['pan']) },
                  { title: 'Driving Licence & Vehicle Authorization', done: Boolean(documents['dl_front']) },
                  { title: 'Payout Bank / UPI Verification', done: Boolean(driver?.payout) },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs py-1">
                    <span className="text-[#142216] font-medium">{item.title}</span>
                    {item.done ? (
                      <span className="text-[#2b3e02] font-bold flex items-center gap-1">
                        <CheckCircle2 size={14} className="text-[#84cc16]" />
                        <span>Received</span>
                      </span>
                    ) : (
                      <span className="text-amber-700 font-semibold text-[11px]">
                        Pending
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={() => navigate('/onboarding')}
              className="text-xs font-bold text-[#2b3e02] hover:underline flex items-center gap-1.5"
            >
              <span>View or edit submitted details</span>
              <ArrowRight size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
