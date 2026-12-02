import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { useAuth } from '@/hooks/useAuth'
import { ShieldCheck, Lock, MapPin, FileText, Trash2 } from 'lucide-react'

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
            Driver GPS coordinates are used strictly during active assigned rides to verify pickup arrival (150 m radius), trip completion, and live ETA sharing with the car owner.
          </p>
        </div>

        <div className="glass !p-4 space-y-3 text-xs text-[#384634] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Trash2 size={16} className="text-[#84cc16]" />
            <span>4. Your Rights &amp; Data Deletion</span>
          </div>
          <p className="text-[#526353]">
            You may export your personal data or request account deletion at any time from <strong>Settings → Privacy &amp; DPDP Act</strong>.
          </p>
        </div>
      </div>

      {userDoc && <BottomNav />}
    </div>
  )
}
