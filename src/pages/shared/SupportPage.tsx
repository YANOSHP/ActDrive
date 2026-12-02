import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { useAuth } from '@/hooks/useAuth'
import {
  submitSupportTicket,
  fetchSupportTickets,
  subscribeToSupportTickets,
} from '@/services/supabaseService'
import { SupportTicket } from '@/types'
import toast from 'react-hot-toast'
import {
  HelpCircle,
  ShieldAlert,
  PhoneCall,
  FileText,
  Settings,
  ChevronRight,
  MessageSquare,
} from 'lucide-react'

const FAQS = [
  {
    q: 'How do Start & End Ride OTPs work?',
    a: 'When the driver arrives at pickup (within 150 m) and taps Start Ride, a 4-digit Start OTP appears on the owner’s screen. Share it with the driver to begin the trip. Repeat with the End OTP at drop-off.',
  },
  {
    q: 'What happens if a driver cancels close to pickup?',
    a: 'Cancellations within 5 hours of pickup require owner approval. If approved, the booking is automatically re-opened as Urgent/High Priority for other drivers.',
  },
  {
    q: 'How long does driver verification take?',
    a: 'Admin verification typically completes within 24 hours after all required licence and identity documents are uploaded.',
  },
]

export default function SupportPage() {
  const navigate = useNavigate()
  const { user, userDoc } = useAuth()
  const [subject, setSubject] = useState('')
  const [bookingId, setBookingId] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([])

  const loadTickets = useCallback(async () => {
    if (!user?.uid) return
    const list = await fetchSupportTickets(user.uid)
    setMyTickets(list)
  }, [user?.uid])

  useEffect(() => {
    if (!user?.uid) return
    loadTickets()
    const unsub = subscribeToSupportTickets(loadTickets, user.uid)
    return () => unsub()
  }, [user?.uid, loadTickets])

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user?.uid || !userDoc) return
    if (!subject.trim() || !message.trim()) {
      toast.error('Please enter a subject and message.')
      return
    }
    setSubmitting(true)
    try {
      await submitSupportTicket({
        userId: user.uid,
        userRole: userDoc.role,
        userName: userDoc.name || 'User',
        userPhone: userDoc.phone || '',
        bookingId: bookingId.trim() || undefined,
        subject: subject.trim(),
        message: message.trim(),
      })
      toast.success('Support ticket submitted! Admin will respond shortly.')
      setSubject('')
      setBookingId('')
      setMessage('')
      await loadTickets()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to submit ticket')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page">
      <Header title="Help & Support" showBack showLogout={Boolean(userDoc)} />

      <div className="page-content px-4 py-3 space-y-4">
        {/* Hero */}
        <div className="glass !p-4 flex items-start gap-3">
          <div className="liquid-icon-bubble !w-11 !h-11 shrink-0 bg-gradient-to-br from-[#daf83c] to-[#bde51b] text-[#15220f]">
            <HelpCircle size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#142216] leading-tight">
              Support &amp; Safety Center
            </h2>
            <p className="text-xs text-[#526353] mt-1 leading-relaxed">
              Need help with an active booking, OTP, or driver verification?
            </p>
          </div>
        </div>

        {/* Emergency Safety Card */}
        <div
          className="rounded-3xl p-4 border space-y-3"
          style={{
            background: 'linear-gradient(135deg, rgba(254, 242, 242, 0.95) 0%, rgba(255, 255, 255, 0.9) 100%)',
            borderColor: 'rgba(248, 113, 113, 0.45)',
          }}
        >
          <div className="flex items-center gap-2 text-red-700 font-bold text-sm">
            <ShieldAlert size={18} />
            <span>On-Trip Emergency</span>
          </div>
          <p className="text-xs text-[#384634] leading-relaxed">
            If you face an immediate safety emergency during an active ride, contact local emergency services right away.
          </p>
          <a
            href="tel:112"
            className="btn-danger !py-2.5 text-xs no-underline"
          >
            <PhoneCall size={15} />
            <span>Call Emergency Helpline (112)</span>
          </a>
        </div>

        {/* Quick Links */}
        <div className="glass !p-4 space-y-2">
          <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider mb-2">
            Quick Resources
          </h3>
          <button
            type="button"
            onClick={() => navigate('/rates-and-terms')}
            className="w-full p-3 rounded-2xl bg-white/75 border border-white flex items-center justify-between text-xs font-bold text-[#142216] hover:bg-white transition-colors"
          >
            <span className="flex items-center gap-2">
              <FileText size={15} className="text-[#84cc16]" />
              <span>Rates, Overtime &amp; Obligations</span>
            </span>
            <ChevronRight size={15} className="text-[#526353]" />
          </button>

          {userDoc && (
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="w-full p-3 rounded-2xl bg-white/75 border border-white flex items-center justify-between text-xs font-bold text-[#142216] hover:bg-white transition-colors"
            >
              <span className="flex items-center gap-2">
                <Settings size={15} className="text-[#84cc16]" />
                <span>Account &amp; Privacy Settings</span>
              </span>
              <ChevronRight size={15} className="text-[#526353]" />
            </button>
          )}
        </div>

        {/* Submit a Support Ticket (logged-in users) */}
        {userDoc && (
          <div className="glass !p-4 space-y-3">
            <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider">
              Submit a Support Ticket or Complaint
            </h3>
            <form onSubmit={handleSubmitTicket} className="space-y-2.5 text-xs">
              <input
                type="text"
                placeholder="Subject (e.g. Payment issue, Trip dispute)"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                className="w-full p-2.5 rounded-xl border border-white bg-white/80 outline-none"
              />
              <input
                type="text"
                placeholder="Booking ID (optional)"
                value={bookingId}
                onChange={(e) => setBookingId(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-white bg-white/80 outline-none"
              />
              <textarea
                placeholder="Describe your issue..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
                className="w-full p-2.5 rounded-xl border border-white bg-white/80 outline-none min-h-[80px] resize-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="btn-brand !py-2.5 text-xs font-bold"
              >
                {submitting ? 'Submitting...' : 'Submit Support Ticket'}
              </button>
            </form>

            {myTickets.length > 0 && (
              <div className="pt-2 border-t border-white/60 space-y-2">
                <p className="text-[11px] font-bold text-[#142216]">My Recent Tickets</p>
                {myTickets.map((t) => (
                  <div key={t.id} className="p-2.5 rounded-xl bg-white/75 border border-white text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#142216]">{t.subject}</span>
                      <span className="badge badge-open text-[9px] uppercase">{t.status.replace('_', ' ')}</span>
                    </div>
                    {t.adminResponse && (
                      <p className="text-[11px] text-emerald-800 font-semibold">
                        Admin reply: {t.adminResponse}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* FAQs */}
        <div className="glass !p-4 space-y-3">
          <div className="flex items-center gap-1.5 border-b border-white/60 pb-2">
            <MessageSquare size={15} className="text-[#84cc16]" />
            <h3 className="text-xs font-bold text-[#142216] uppercase tracking-wider">
              Frequently Asked Questions
            </h3>
          </div>
          <div className="space-y-2.5">
            {FAQS.map((item) => (
              <div key={item.q} className="p-3 rounded-2xl bg-white/70 border border-white space-y-1">
                <p className="text-xs font-bold text-[#142216]">{item.q}</p>
                <p className="text-[11px] text-[#526353] leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {userDoc && <BottomNav />}
    </div>
  )
}
