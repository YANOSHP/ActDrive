import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  fetchSupabaseUser,
  subscribeToSupabaseUser,
  adminSetUserSuspension,
  adminAdjustDriverWallet,
} from '@/services/supabaseService'
import { useAuth } from '@/hooks/useAuth'
import { useDriverWallet } from '@/hooks/useDriverWallet'
import {
  useDriverProfile,
  useDriverDocuments,
  adminReviewDocument,
  adminSetDriverStatus,
} from '@/hooks/useDrivers'
import { Header } from '@/components/layout/Header'
import { formatPhoneDisplay } from '@/lib/phone'
import { DriverDoc, UserDoc, DocumentType } from '@/types'
import toast from 'react-hot-toast'
import {
  CheckCircle2,
  XCircle,
  ExternalLink,
  ShieldCheck,
  User,
  Phone,
  CreditCard,
  Car,
  DollarSign,
  AlertTriangle,
  ArrowLeft,
  FileText,
} from 'lucide-react'

export default function AdminDriverDetailPage() {
  const { uid } = useParams<{ uid: string }>()
  const navigate = useNavigate()
  const { userDoc, user } = useAuth()
  const { driver, loading: driverLoading, setDriver, refetch } = useDriverProfile(uid)
  const { documents, loading: docsLoading } = useDriverDocuments(uid)
  const { wallet, refresh: refreshWallet } = useDriverWallet(uid)

  const [driverUser, setDriverUser] = useState<UserDoc | null>(null)
  const [rejectModalDoc, setRejectModalDoc] = useState<string | null>(null)
  const [rejectComment, setRejectComment] = useState('')
  const [overallRejectModal, setOverallRejectModal] = useState(false)
  const [overallRejectReason, setOverallRejectReason] = useState('')
  const [processing, setProcessing] = useState(false)
  const [suspendReason, setSuspendReason] = useState('')
  const [showSuspendModal, setShowSuspendModal] = useState(false)
  const [walletAction, setWalletAction] = useState<'credit' | 'debit' | 'waive_fees'>('credit')
  const [walletAmount, setWalletAmount] = useState('')
  const [walletReason, setWalletReason] = useState('')
  const [adjustingWallet, setAdjustingWallet] = useState(false)

  // Fetch & subscribe to user account info
  useEffect(() => {
    if (!uid) return
    let active = true
    fetchSupabaseUser(uid).then((res) => {
      if (active && res) setDriverUser(res)
    })
    const unsub = subscribeToSupabaseUser(uid, (res) => {
      if (active && res) setDriverUser(res)
    })
    return () => {
      active = false
      unsub()
    }
  }, [uid])

  const adminInfo = {
    uid: user?.uid || 'admin',
    nameOrEmail: userDoc?.name || user?.email || 'Admin',
  }

  // Handle individual doc review
  const handleApproveDoc = async (docType: string) => {
    if (!uid) return
    try {
      await adminReviewDocument(uid, docType, 'approved', '', adminInfo)
      toast.success(`${docType.toUpperCase()} marked as Approved`)
    } catch (e: any) {
      toast.error(e.message || 'Failed to approve document')
    }
  }

  const handleConfirmRejectDoc = async () => {
    if (!uid || !rejectModalDoc) return
    try {
      await adminReviewDocument(uid, rejectModalDoc, 'rejected', rejectComment, adminInfo)
      toast.error(`${rejectModalDoc.toUpperCase()} marked as Rejected`)
      setRejectModalDoc(null)
      setRejectComment('')
    } catch (e: any) {
      toast.error(e.message || 'Failed to reject document')
    }
  }

  const isAlreadyApproved = Boolean(driver?.approved && driver?.status === 'approved')
  const isSuspended = driverUser?.accountStatus === 'suspended'

  const handleToggleSuspension = async () => {
    if (!uid) return
    setProcessing(true)
    try {
      const res = await adminSetUserSuspension({
        targetUid: uid,
        suspended: !isSuspended,
        reason: suspendReason.trim() || (isSuspended ? 'Reactivated by Admin' : 'Suspended by Admin'),
        adminUid: adminInfo.uid,
        adminName: adminInfo.nameOrEmail,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to update suspension status')
        return
      }
      toast.success(isSuspended ? 'Driver account reactivated!' : 'Driver account suspended!')
      setShowSuspendModal(false)
      setSuspendReason('')
      await refetch()
    } finally {
      setProcessing(false)
    }
  }

  const handleWalletAdjust = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!uid) return
    setAdjustingWallet(true)
    try {
      const res = await adminAdjustDriverWallet({
        driverId: uid,
        amount: walletAction === 'waive_fees' ? 0 : Number(walletAmount || 0),
        action: walletAction,
        reason: walletReason.trim() || `Admin ${walletAction}`,
        adminUid: adminInfo.uid,
        adminName: adminInfo.nameOrEmail,
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to adjust driver wallet')
        return
      }
      toast.success('Driver wallet updated!')
      setWalletAmount('')
      setWalletReason('')
      await refreshWallet()
    } finally {
      setAdjustingWallet(false)
    }
  }

  // Overall status actions
  const handleApproveDriver = async () => {
    if (!uid || isAlreadyApproved || processing) return
    setProcessing(true)
    try {
      await adminSetDriverStatus(uid, 'approved', '', adminInfo)
      setDriver((prev) =>
        prev
          ? {
              ...prev,
              status: 'approved',
              approved: true,
              rejectionReason: null,
            }
          : prev
      )
      await refetch()
      toast.success('Driver approved & activated!')
    } catch (e: any) {
      toast.error(e.message || 'Failed to approve driver')
    } finally {
      setProcessing(false)
    }
  }

  const handleConfirmRejectDriver = async () => {
    if (!uid || !overallRejectReason.trim()) {
      toast.error('Please provide a reason for rejection')
      return
    }
    setProcessing(true)
    try {
      const trimmedReason = overallRejectReason.trim()
      await adminSetDriverStatus(uid, 'rejected', trimmedReason, adminInfo)
      setDriver((prev) =>
        prev
          ? {
              ...prev,
              status: 'rejected',
              approved: false,
              rejectionReason: trimmedReason,
            }
          : prev
      )
      await refetch()
      toast.error('Driver application rejected.')
      setOverallRejectModal(false)
    } catch (e: any) {
      toast.error(e.message || 'Failed to reject driver')
    } finally {
      setProcessing(false)
    }
  }

  if (driverLoading || docsLoading) {
    return (
      <div className="min-h-svh flex items-center justify-center bg-[#e5eee3]">
        <div className="w-10 h-10 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
      </div>
    )
  }

  if (!driver) {
    return (
      <div className="page p-6 text-center">
        <Header title="Driver Not Found" showBack />
        <p className="text-xs text-[#526353] mt-8">Could not find driver record for ID {uid}</p>
      </div>
    )
  }

  const docsList = Object.values(documents)

  return (
    <div className="page pb-24">
      <Header title="Driver Verification Details" showBack />

      <div className="page-content px-4 py-4 space-y-4">
        {/* Top Header & Status */}
        <div className="glass !p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#142216]">
                {driver.personal?.fullName || driverUser?.name || 'Driver Application'}
              </h2>
              <p className="text-xs text-[#526353] flex items-center gap-1.5 mt-0.5">
                <Phone size={13} />
                <span className="font-mono">{formatPhoneDisplay(driverUser?.phone)}</span>
                <span>•</span>
                <span>{driver.personal?.city || driverUser?.city || 'No City'}</span>
              </p>
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <span
                id="driver-status-badge"
                className={`badge text-xs uppercase tracking-wide ${
                  isAlreadyApproved
                    ? 'badge-completed'
                    : driver.status === 'rejected'
                    ? 'bg-red-100 text-red-700 border border-red-300'
                    : 'badge-open'
                }`}
              >
                {isAlreadyApproved
                  ? 'Approved & Active'
                  : driver.status === 'submitted'
                  ? 'Pending Approval'
                  : driver.status === 'under_review'
                  ? 'Under Review'
                  : driver.status === 'rejected'
                  ? 'Rejected'
                  : 'Draft'}
              </span>
              {isAlreadyApproved && driver.online && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  ● Online Now
                </span>
              )}
            </div>
          </div>

          {/* Action Bar */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 mt-4 pt-3 border-t border-white/60">
            {isAlreadyApproved ? (
              <button
                id="btn-approve-driver"
                type="button"
                disabled
                aria-disabled="true"
                className="col-span-2 sm:flex-1 py-2.5 px-3 rounded-2xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm opacity-95 cursor-default"
              >
                <ShieldCheck size={16} />
                <span>Approved & Active</span>
              </button>
            ) : (
              <button
                id="btn-approve-driver"
                type="button"
                onClick={handleApproveDriver}
                disabled={processing}
                className="col-span-2 sm:flex-1 py-2.5 px-3 rounded-2xl bg-[#84cc16] hover:bg-[#65a30d] disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all"
              >
                <CheckCircle2 size={16} />
                <span>{processing ? 'Approving...' : 'Approve All & Activate'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setOverallRejectModal(true)}
              disabled={processing}
              className="py-2.5 px-3 rounded-2xl bg-red-100 hover:bg-red-200 text-red-700 font-bold text-xs flex items-center justify-center gap-1.5 border border-red-200 transition-all"
            >
              <XCircle size={16} />
              <span>Reject</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSuspendModal(true)}
              disabled={processing}
              className={`py-2.5 px-3 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-all ${
                isSuspended
                  ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border-emerald-200'
                  : 'bg-amber-100 hover:bg-amber-200 text-amber-800 border-amber-200'
              }`}
            >
              <AlertTriangle size={15} />
              <span>{isSuspended ? 'Reactivate' : 'Suspend'}</span>
            </button>
          </div>
        </div>

        {/* Admin Driver Wallet & Fee Adjustment Card */}
        <div className="glass !p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-white/60 pb-2">
            <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider flex items-center gap-1.5">
              <DollarSign size={15} className="text-[#84cc16]" />
              <span>Wallet & Platform Fees</span>
            </h3>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="text-emerald-700">Bal: ₹{wallet?.balance ?? 0}</span>
              <span className="text-rose-600">Due: ₹{wallet?.outstandingFees ?? 0}</span>
            </div>
          </div>

          <form onSubmit={handleWalletAdjust} className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <select
              value={walletAction}
              onChange={(e) => setWalletAction(e.target.value as any)}
              className="p-2 rounded-xl border border-white bg-white/80 font-bold text-xs outline-none sm:w-36 shrink-0"
            >
              <option value="credit">Credit (+₹)</option>
              <option value="debit">Debit (-₹)</option>
              <option value="waive_fees">Waive Pending Fees</option>
            </select>
            {walletAction !== 'waive_fees' && (
              <input
                type="number"
                min={1}
                required
                placeholder="Amount (₹)"
                value={walletAmount}
                onChange={(e) => setWalletAmount(e.target.value)}
                className="p-2 rounded-xl border border-white bg-white/80 text-xs outline-none sm:w-28 shrink-0"
              />
            )}
            <input
              type="text"
              placeholder="Reason / Note"
              value={walletReason}
              onChange={(e) => setWalletReason(e.target.value)}
              className="p-2 rounded-xl border border-white bg-white/80 text-xs outline-none flex-1 min-w-0"
            />
            <button
              type="submit"
              disabled={adjustingWallet}
              className="btn-brand !w-full sm:!w-auto !py-2 !px-4 text-xs font-bold shrink-0"
            >
              {adjustingWallet ? 'Applying...' : 'Apply'}
            </button>
          </form>
        </div>

        {/* Suspend / Reactivate Modal */}
        {showSuspendModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div className="glass !p-5 w-full max-w-sm shadow-2xl bg-white space-y-3">
              <h4 className="text-sm font-bold text-[#142216]">
                {isSuspended ? 'Reactivate Driver Account' : 'Suspend Driver Account'}
              </h4>
              <textarea
                className="w-full p-3 rounded-2xl border border-slate-300 text-xs text-[#142216] outline-none resize-none min-h-[80px]"
                placeholder={
                  isSuspended ? 'Optional reactivation note...' : 'Reason for suspension...'
                }
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowSuspendModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={handleToggleSuspension}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold text-white ${
                    isSuspended ? 'bg-emerald-600' : 'bg-amber-600'
                  }`}
                >
                  {processing ? 'Saving...' : isSuspended ? 'Reactivate' : 'Suspend'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Section 1: Personal Particulars */}
        <div className="glass !p-4">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
            <User size={15} className="text-[#84cc16]" />
            <span>Personal Particulars</span>
          </h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <p className="text-[#6e806f] text-[11px]">DOB</p>
              <p className="font-semibold text-[#142216]">{driver.personal?.dob || 'N/A'}</p>
            </div>
            <div>
              <p className="text-[#6e806f] text-[11px]">Address</p>
              <p className="font-semibold text-[#142216] truncate">
                {driver.personal?.address || 'N/A'}
              </p>
            </div>
            <div>
              <p className="text-[#6e806f] text-[11px]">Pincode</p>
              <p className="font-semibold text-[#142216]">{driver.personal?.pincode || 'N/A'}</p>
            </div>
            <div>
              <p className="text-[#6e806f] text-[11px]">Emergency Contact</p>
              <p className="font-semibold text-[#142216]">
                {driver.personal?.emergencyName} ({driver.personal?.emergencyPhone})
              </p>
            </div>
          </div>
        </div>

        {/* Section 2: Identity & Licence */}
        <div className="glass !p-4">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
            <CreditCard size={15} className="text-[#84cc16]" />
            <span>Identity & Driving Licence</span>
          </h3>
          <div className="grid grid-cols-2 gap-2 text-xs mb-3">
            <div>
              <p className="text-[#6e806f] text-[11px]">Aadhaar (Last 4)</p>
              <p className="font-mono font-bold text-[#142216]">
                XXXX-XXXX-{driver.identity?.aadhaarLast4 || 'N/A'}
              </p>
            </div>
            <div>
              <p className="text-[#6e806f] text-[11px]">PAN Number</p>
              <p className="font-mono font-bold text-[#142216]">
                {driver.identity?.panNumber || 'N/A'}
              </p>
            </div>
            <div>
              <p className="text-[#6e806f] text-[11px]">DL Number</p>
              <p className="font-mono font-bold text-[#142216]">
                {driver.licence?.dlNumber || driver.licenceNumber || 'N/A'}
              </p>
            </div>
            <div>
              <p className="text-[#6e806f] text-[11px]">DL Expiry Date</p>
              <p className="font-semibold text-[#142216]">
                {driver.licence?.expiryDate || 'N/A'}
              </p>
            </div>
          </div>

          {/* Vehicle info if any */}
          {driver.hasVehicle && driver.vehicle && (
            <div className="pt-2 border-t border-white/60">
              <p className="text-[11px] font-bold text-[#142216] flex items-center gap-1 mb-1">
                <Car size={13} />
                <span>Vehicle: {driver.vehicle.vehicleNumber} ({driver.vehicle.vehicleType})</span>
              </p>
              <p className="text-[11px] text-[#6e806f]">
                Insurance Expiry: {driver.vehicle.insuranceExpiry || 'N/A'}
              </p>
            </div>
          )}

          {/* Payout Details */}
          {driver.payout && (
            <div className="pt-2 border-t border-white/60 mt-2 text-xs">
              <p className="text-[11px] font-bold text-[#142216] flex items-center gap-1 mb-0.5">
                <DollarSign size={13} />
                <span>Payout Method</span>
              </p>
              <p className="text-[#526353]">
                {driver.payout.payoutType === 'bank'
                  ? `Bank A/C: ${driver.payout.accountNumberMasked || '••••' + (driver.payout.accountNumber || '').slice(-4)} (${driver.payout.ifsc})`
                  : `UPI: ${driver.payout.upiId}`}
              </p>
            </div>
          )}
        </div>

        {/* Section 3: Document Inspection & Per-Document Review */}
        <div className="glass !p-4">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <FileText size={15} className="text-[#84cc16]" />
              <span>Uploaded Documents ({docsList.length})</span>
            </span>
          </h3>

          <div className="space-y-3">
            {docsList.map((d) => (
              <div
                key={d.docType}
                className="p-3 rounded-2xl border border-white/90 bg-white/70 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <p className="text-xs font-bold text-[#142216]">
                      {d.docType.replace('_', ' ').toUpperCase()}
                    </p>
                    <p className="text-[10px] text-[#6e806f] truncate max-w-[200px]">
                      {d.fileName}
                    </p>
                  </div>

                  <span
                    className={`badge text-[10px] uppercase font-bold ${
                      d.status === 'approved'
                        ? 'badge-completed'
                        : d.status === 'rejected'
                        ? 'bg-red-100 text-red-700'
                        : 'badge-open'
                    }`}
                  >
                    {d.status}
                  </span>
                </div>

                {d.reviewerComment && (
                  <p className="text-[11px] text-red-700 bg-red-50 p-2 rounded-xl mb-2">
                    Comment: {d.reviewerComment}
                  </p>
                )}

                {/* Document Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/60">
                  {d.downloadUrl ? (
                    <a
                      href={d.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="py-1.5 px-2.5 rounded-xl bg-white border border-white/90 text-[11px] font-bold text-[#142216] flex items-center gap-1 hover:bg-slate-50 shrink-0"
                    >
                      <ExternalLink size={12} />
                      <span>View Full Doc</span>
                    </a>
                  ) : (
                    <span className="text-[10px] text-[#6e806f] truncate min-w-0 max-w-full">
                      Path: {d.storagePath}
                    </span>
                  )}

                  <div className="flex-1 min-w-[8px]" />

                  {/* Individual Approve / Reject buttons */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleApproveDoc(d.docType)}
                      className="py-1.5 px-2.5 rounded-xl bg-emerald-100 text-emerald-800 hover:bg-emerald-200 text-[11px] font-bold flex items-center gap-1"
                    >
                      <CheckCircle2 size={12} />
                      <span>Approve</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRejectModalDoc(d.docType)
                        setRejectComment(d.reviewerComment || '')
                      }}
                      className="py-1.5 px-2.5 rounded-xl bg-red-100 text-red-800 hover:bg-red-200 text-[11px] font-bold flex items-center gap-1"
                    >
                      <XCircle size={12} />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Modal: Reject Individual Document */}
        {rejectModalDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
            <div className="glass !p-5 w-full max-w-sm shadow-2xl bg-white">
              <h4 className="text-sm font-bold text-[#142216] mb-1">
                Reject Document: {rejectModalDoc.replace('_', ' ').toUpperCase()}
              </h4>
              <p className="text-xs text-[#526353] mb-3">
                Specify what needs correction so the driver can re-upload correctly.
              </p>

              <textarea
                className="w-full p-3 rounded-2xl border border-slate-300 text-xs text-[#142216] outline-none resize-none min-h-[80px] mb-3"
                placeholder="e.g. Image blurry or corners cropped. Please re-upload clear full photo."
                value={rejectComment}
                onChange={(e) => setRejectComment(e.target.value)}
                autoFocus
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRejectModalDoc(null)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRejectDoc}
                  className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
                >
                  Confirm Reject
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Overall Application Reject */}
        {overallRejectModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
            <div className="glass !p-5 w-full max-w-sm shadow-2xl bg-white">
              <h4 className="text-sm font-bold text-red-700 mb-1 flex items-center gap-1.5">
                <AlertTriangle size={16} />
                <span>Reject Driver Application</span>
              </h4>
              <p className="text-xs text-[#526353] mb-3">
                Provide overall reason for rejection. The driver will see this reason on their verification screen.
              </p>

              <textarea
                className="w-full p-3 rounded-2xl border border-slate-300 text-xs text-[#142216] outline-none resize-none min-h-[80px] mb-3"
                placeholder="e.g. Driving licence expired or mismatch in name."
                value={overallRejectReason}
                onChange={(e) => setOverallRejectReason(e.target.value)}
                autoFocus
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOverallRejectModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRejectDriver}
                  disabled={processing}
                  className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
                >
                  {processing ? 'Processing...' : 'Reject Application'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
