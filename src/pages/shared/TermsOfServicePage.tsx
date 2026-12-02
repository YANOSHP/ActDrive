import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { useAuth } from '@/hooks/useAuth'
import { FileText, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react'

export default function TermsOfServicePage() {
  const { userDoc } = useAuth()

  return (
    <div className="page">
      <Header title="Terms of Service" showBack showLogout={Boolean(userDoc)} />

      <div className="page-content px-4 py-3 space-y-4">
        <div className="glass !p-4 flex items-start gap-3">
          <div className="liquid-icon-bubble !w-11 !h-11 shrink-0 bg-gradient-to-br from-[#daf83c] to-[#bde51b] text-[#15220f]">
            <FileText size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#142216] leading-tight">
              ActDrive Terms of Service
            </h2>
            <p className="text-xs text-[#526353] mt-1 leading-relaxed">
              Platform rules for car owners and verified drivers using ActDrive.
            </p>
          </div>
        </div>

        <div className="glass !p-4 space-y-2.5 text-xs text-[#526353] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <CheckCircle2 size={16} className="text-[#84cc16]" />
            <span>1. Service Scope</span>
          </div>
          <p>
            ActDrive connects private and commercial car owners with verified professional drivers to operate the owner&apos;s vehicle. Car owners are responsible for ensuring valid vehicle registration, insurance, PUC, and roadworthiness.
          </p>
        </div>

        <div className="glass !p-4 space-y-2.5 text-xs text-[#526353] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <Clock size={16} className="text-[#84cc16]" />
            <span>2. Duty Hours, Meals &amp; Return Travel</span>
          </div>
          <ul className="list-disc list-inside space-y-1.5">
            <li>Standard duty day is <strong>12 hours</strong>; overtime charges apply beyond 12 hours as shown in Rates &amp; Terms.</li>
            <li>For outstation and full-day bookings, owners must provide or cover the driver&apos;s meals during duty.</li>
            <li>For one-way drops, return travel for the driver from the drop point is borne by the car owner.</li>
          </ul>
        </div>

        <div className="glass !p-4 space-y-2.5 text-xs text-[#526353] leading-relaxed">
          <div className="flex items-center gap-2 text-[#142216] font-bold text-sm border-b border-white/60 pb-2">
            <AlertTriangle size={16} className="text-amber-600" />
            <span>3. Cancellations &amp; OTP Verification</span>
          </div>
          <ul className="list-disc list-inside space-y-1.5">
            <li>Drivers cancelling within <strong>5 hours</strong> of pickup require owner approval (or admin escalation).</li>
            <li>Trips must be started and completed using the on-demand 4-digit Start/End OTP handshake and GPS proximity checks.</li>
          </ul>
        </div>
      </div>

      {userDoc && <BottomNav />}
    </div>
  )
}
