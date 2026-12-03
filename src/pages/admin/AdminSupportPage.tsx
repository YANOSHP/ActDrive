import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '@/hooks/useAuth'
import {
  fetchSupportTickets,
  resolveSupportTicket,
  subscribeToSupportTickets,
} from '@/services/supabaseService'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { SupportTicket } from '@/types'
import toast from 'react-hot-toast'
import { LifeBuoy, CheckCircle2, Clock } from 'lucide-react'

export default function AdminSupportPage() {
  const { user, userDoc } = useAuth()
  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all')
  const [responses, setResponses] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const list = await fetchSupportTickets()
      setTickets(list)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const unsub = subscribeToSupportTickets(load)
    return () => unsub()
  }, [load])

  const handleResolve = async (ticket: SupportTicket, status: 'in_progress' | 'resolved') => {
    const reply = (responses[ticket.id] ?? ticket.adminResponse ?? '').trim()
    if (!reply) {
      toast.error('Please enter a response note before updating the ticket.')
      return
    }
    setSavingId(ticket.id)
    try {
      await resolveSupportTicket({
        ticketId: ticket.id,
        status,
        adminResponse: reply,
        adminUid: user?.uid,
        adminName: userDoc?.name || 'Admin',
      })
      toast.success(`Ticket marked ${status.replace('_', ' ')}!`)
      await load()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update ticket')
    } finally {
      setSavingId(null)
    }
  }

  const visible =
    filter === 'all' ? tickets : tickets.filter((t) => t.status === filter)

  return (
    <div className="page pb-24">
      <Header title="Support & Complaints" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        <div className="glass !p-3 flex flex-wrap items-center gap-1.5">
          {(['all', 'open', 'in_progress', 'resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold capitalize ${
                filter === st ? 'bg-[#daf83c] text-[#15220f]' : 'bg-white/75 text-[#526353]'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
          </div>
        ) : visible.length === 0 ? (
          <div className="glass !p-8 text-center space-y-2">
            <LifeBuoy size={28} className="mx-auto text-[#84cc16]" />
            <p className="text-sm font-bold text-[#142216]">No Support Tickets</p>
            <p className="text-xs text-[#526353]">
              Owner and driver support requests will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((t) => (
              <div key={t.id} className="glass !p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-sm text-[#142216]">{t.subject}</p>
                    <p className="text-[11px] text-[#526353]">
                      {t.userName || 'User'} ({t.userRole}) · {t.userPhone}
                      {t.bookingId ? ` · Booking #${t.bookingId}` : ''}
                    </p>
                  </div>
                  <span
                    className={`badge text-[10px] font-bold uppercase ${
                      t.status === 'resolved'
                        ? 'badge-completed'
                        : t.status === 'in_progress'
                        ? 'badge-open'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {t.status.replace('_', ' ')}
                  </span>
                </div>

                <p className="p-2.5 rounded-xl bg-white/75 border border-white text-[#142216]">
                  {t.message}
                </p>

                <textarea
                  placeholder="Write admin response / resolution notes..."
                  value={responses[t.id] ?? t.adminResponse ?? ''}
                  onChange={(e) => setResponses((prev) => ({ ...prev, [t.id]: e.target.value }))}
                  className="w-full p-2.5 rounded-xl border border-white bg-white/85 outline-none resize-none min-h-[60px]"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={savingId === t.id}
                    onClick={() => handleResolve(t, 'in_progress')}
                    className="flex-1 py-2 rounded-xl bg-amber-100 text-amber-900 font-bold flex items-center justify-center gap-1"
                  >
                    <Clock size={12} />
                    <span>In Progress</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingId === t.id}
                    onClick={() => handleResolve(t, 'resolved')}
                    className="flex-1 py-2 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 size={12} />
                    <span>Mark Resolved</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
