import { useNavigate } from 'react-router-dom'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { useAuth } from '@/hooks/useAuth'
import { Trash2, ListChecks, Archive, Clock } from 'lucide-react'

/**
 * Public page describing how to delete an ActDrive account and what happens to the data.
 * Linked from the Play Console "Delete account URL" and the App Store listing, so it must work
 * without signing in.
 */
export default function DeleteAccountInfoPage() {
  const navigate = useNavigate()
  const { userDoc } = useAuth()

  return (
    <div className="page">
      <Header title="Delete your account" showBack showLogout={Boolean(userDoc)} />

      <div className="page-content px-4 py-3 space-y-4">
        <div className="glass !p-4 flex items-start gap-3">
          <div className="liquid-icon-bubble !w-11 !h-11 shrink-0 bg-gradient-to-br from-red-100 to-red-200 text-red-700">
            <Trash2 size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#142216] leading-tight">Delete your ActDrive account</h2>
            <p className="text-xs text-[#526353] mt-1 leading-relaxed">
              Car owners and drivers can delete their account and personal data at any time, from the app or from this website.
            </p>
          </div>
        </div>

        <div className="glass !p-4 space-y-3 text-xs leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <ListChecks size={16} className="text-[#84cc16]" />
            <span>How to delete</span>
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-[#526353]">
            <li>Open the ActDrive app, or sign in on this website with your mobile number.</li>
            <li>Go to <strong className="text-[#142216]">Settings → Privacy &amp; DPDP Act</strong>.</li>
            <li>Tap <strong className="text-[#142216]">Delete Account &amp; Erase Personal Data</strong>, type DELETE and confirm.</li>
          </ol>
          <p className="text-[#526353]">
            If you have an upcoming or ongoing ride, complete or cancel it first. Can’t sign in? Raise a ticket from the Support page with the mobile number on the account and we will delete it within 7 days.
          </p>
          <div className="flex gap-2 pt-1">
            <button className="btn-brand flex-1" onClick={() => navigate(userDoc ? '/settings' : '/login')}>
              {userDoc ? 'Go to Settings' : 'Sign in to delete'}
            </button>
            <button className="btn-outline flex-1" onClick={() => navigate('/support')}>
              Support
            </button>
          </div>
        </div>

        <div className="glass !p-4 space-y-3 text-xs leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Trash2 size={16} className="text-[#84cc16]" />
            <span>Deleted immediately</span>
          </div>
          <ul className="list-disc list-inside space-y-1.5 text-[#526353]">
            <li>Your sign-in (mobile number) and profile: name, city, address, email, GST details.</li>
            <li>Driver documents and photos (licence, ID proof, profile photo) and the driver record.</li>
            <li>Exact pickup and drop addresses and contact numbers on your bookings.</li>
            <li>Location history, notifications and push-notification registrations.</li>
            <li>Ride requests no driver has accepted yet are withdrawn.</li>
          </ul>
        </div>

        <div className="glass !p-4 space-y-3 text-xs leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Archive size={16} className="text-[#84cc16]" />
            <span>Kept, without your name or phone</span>
          </div>
          <p className="text-[#526353]">
            Records of completed or cancelled rides, fares, wallet and platform-fee transactions and support tickets are kept for accounting, tax and dispute purposes as required by Indian law. Your name and phone number are removed from them and replaced with “Deleted user”.
          </p>
          <div className="flex items-center gap-2 text-[#526353]">
            <Clock size={14} className="shrink-0" />
            <span>Retention of these records: up to 8 years (Income Tax / GST record-keeping rules).</span>
          </div>
        </div>
      </div>

      {userDoc && <BottomNav />}
    </div>
  )
}
