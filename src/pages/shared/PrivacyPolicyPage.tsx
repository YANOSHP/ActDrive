import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { ShieldCheck, Lock, MapPin, FileText, Trash2, Share2, Bell } from 'lucide-react'

export default function PrivacyPolicyPage() {
  const { userDoc } = useAuth()

  return (
    <div className="page">
      <Header title="Privacy Policy" showBack showLogout={Boolean(userDoc)} />

      <div className="page-content px-4 py-3 space-y-4">
        <div className="glass !p-4 flex items-start gap-3">
          <div className="liquid-icon-bubble !w-11 !h-11 shrink-0 bg-gradient-to-br from-[#daf83c] to-[#bde51b] text-[#15220f]">
            <ShieldCheck size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#142216] leading-tight">
              Privacy &amp; Data Protection
            </h2>
            <p className="text-xs text-[#526353] mt-1 leading-relaxed">
              Aligned with India&apos;s Digital Personal Data Protection (DPDP) Act. Last updated December 2026.
            </p>
          </div>
        </div>

        <div className="glass !p-4 space-y-3 text-xs text-[#384634] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <FileText size={16} className="text-[#84cc16]" />
            <span>1. Information We Collect</span>
          </div>
          <ul className="list-disc list-inside space-y-1.5 text-[#526353]">
            <li>
              <strong className="text-[#142216]">Account Details:</strong> Mobile number (for OTP authentication), name, city, and optional email/business GST details.
            </li>
            <li>
              <strong className="text-[#142216]">Driver Verification:</strong> Driving licence, identity proof, and vehicle/profile photos stored securely in private cloud storage for admin verification.
            </li>
            <li>
              <strong className="text-[#142216]">Booking &amp; Trip Data:</strong> Pickup/drop areas, vehicle specifications, fare summaries, and ride status timestamps.
            </li>
            <li>
              <strong className="text-[#142216]">Commission Payments:</strong> You pay ActDrive’s commission in your own UPI app; ActDrive never sees your UPI PIN or bank login. We record the amount, the UPI reference number (UTR) and any payment screenshot you upload, and match them against the credit alerts from ActDrive’s bank account to confirm the payment.
            </li>
          </ul>
        </div>

        <div className="glass !p-4 space-y-3 text-xs text-[#384634] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Lock size={16} className="text-[#84cc16]" />
            <span>2. How We Protect Sensitive Data</span>
          </div>
          <p className="text-[#526353]">
            Exact pickup addresses, landmarks, and owner contact numbers are stored in a protected table (<code className="font-mono text-[#142216]">bookings_private</code>) governed by PostgreSQL Row Level Security (RLS). Unassigned drivers only see general area names until a booking is accepted.
          </p>
        </div>

        <div className="glass !p-4 space-y-3 text-xs text-[#384634] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <MapPin size={16} className="text-[#84cc16]" />
            <span>3. Live GPS &amp; Location Usage</span>
          </div>
          <p className="text-[#526353]">
            <strong className="text-[#142216]">Drivers:</strong> the app reads your precise location while you are online in ActDrive to show nearby ride requests and confirm you can reach pickup. During an assigned ride (from heading to pickup until the ride ends) the ActDrive mobile app keeps sharing your location even when it is in the background or the screen is off, so the car owner can follow the trip live and pickup arrival (within 150 m) and drop-off can be verified. A notification is shown while this is on. Location is not collected when you have no active ride, and only your latest position is stored.
            <br />
            <strong className="text-[#142216]">Car owners:</strong> if you choose “Use my location” or move the map pin, that position is used to fill the pickup address. Addresses are looked up with OpenStreetMap services (Photon and Nominatim), which receive the search text or coordinates but no account details.
          </p>
        </div>

        <div className="glass !p-4 space-y-3 text-xs text-[#384634] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Trash2 size={16} className="text-[#84cc16]" />
            <span>4. Your Rights &amp; Data Deletion</span>
          </div>
          <p className="text-[#526353]">
            You may download your personal data or delete your account at any time from <strong>Settings → Privacy &amp; DPDP Act</strong>. Deletion removes your sign-in, profile, documents, photos, exact addresses, location and notifications immediately. Ride, fare and payment records are kept for up to 8 years for tax and accounting, with your name and phone removed. Details and help if you can’t sign in: <Link to="/delete-account" className="underline font-semibold text-[#142216]">Delete your account</Link>.
          </p>
        </div>
        <div className="glass !p-4 space-y-3 text-xs text-[#384634] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Share2 size={16} className="text-[#84cc16]" />
            <span>5. Who We Share Data With</span>
          </div>
          <ul className="list-disc list-inside space-y-1.5 text-[#526353]">
            <li>The other side of a confirmed ride: the owner sees the driver&apos;s name, phone and live location; the driver sees the exact pickup, drop and owner contact.</li>
            <li>Service providers that run ActDrive for us: Supabase (database, sign-in, file storage), the SMS provider that delivers OTPs, Google Firebase Cloud Messaging and Apple Push Notification service (ride alerts), and OpenStreetMap-based map and address services.</li>
            <li>Authorities, when required by law.</li>
          </ul>
          <p className="text-[#526353]">We do not sell personal data, show third-party ads, or use it for advertising tracking.</p>
        </div>

        <div className="glass !p-4 space-y-3 text-xs text-[#384634] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Bell size={16} className="text-[#84cc16]" />
            <span>6. Notifications, Children &amp; Contact</span>
          </div>
          <p className="text-[#526353]">
            With your permission we send ride alerts and booking updates as push notifications; you can turn them off in your phone settings. ActDrive is not intended for anyone under 18. For privacy questions or grievances (DPDP Act), raise a ticket from the <Link to="/support" className="underline font-semibold text-[#142216]">Support</Link> page; we respond within 7 days.
          </p>
        </div>
      </div>

      {userDoc && <BottomNav />}
    </div>
  )
}
