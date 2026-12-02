import { useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { adminBroadcastNotification } from '@/services/supabaseService'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import toast from 'react-hot-toast'
import { Megaphone, Send } from 'lucide-react'

export default function AdminAnnouncementsPage() {
  const { user, userDoc } = useAuth()
  const [audience, setAudience] = useState<'all_users' | 'all_drivers' | 'all_owners' | 'city_drivers'>('all_users')
  const [city, setCity] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !body.trim()) {
      toast.error('Please enter both title and message.')
      return
    }
    if (audience === 'city_drivers' && !city.trim()) {
      toast.error('Please specify the target city.')
      return
    }

    setSending(true)
    try {
      const res = await adminBroadcastNotification({
        audience,
        city: city.trim(),
        title: title.trim(),
        body: body.trim(),
        adminUid: user?.uid,
        adminName: userDoc?.name || 'Admin',
      })
      if (!res.success) {
        toast.error(res.error || 'Failed to send broadcast')
        return
      }
      toast.success(`Announcement delivered to ${res.recipients ?? 0} user(s)!`)
      setTitle('')
      setBody('')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="page pb-24">
      <Header title="Broadcast Announcements" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        <div className="glass !p-4 flex items-center gap-3">
          <div className="liquid-icon-bubble !w-11 !h-11">
            <Megaphone size={20} className="text-[#2b3e02]" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#142216]">Send Platform Announcement</h2>
            <p className="text-xs text-[#526353]">
              Push real-time notifications directly to Owners and Drivers.
            </p>
          </div>
        </div>

        <form onSubmit={handleSend} className="glass !p-4 space-y-3 text-xs">
          <div>
            <label className="block font-bold text-[#142216] mb-1">Target Audience</label>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as any)}
              className="w-full p-2.5 rounded-xl border border-white bg-white/80 font-semibold outline-none"
            >
              <option value="all_users">All Owners & Drivers</option>
              <option value="all_drivers">All Drivers</option>
              <option value="all_owners">All Car Owners</option>
              <option value="city_drivers">Drivers in Specific City</option>
            </select>
          </div>

          {audience === 'city_drivers' && (
            <div>
              <label className="block font-bold text-[#142216] mb-1">City</label>
              <input
                type="text"
                placeholder="e.g. Chennai, Coimbatore"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-white bg-white/80 outline-none"
              />
            </div>
          )}

          <div>
            <label className="block font-bold text-[#142216] mb-1">Title</label>
            <input
              type="text"
              placeholder="e.g. Weekend Peak Demand Bonus"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full p-2.5 rounded-xl border border-white bg-white/80 outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-[#142216] mb-1">Message</label>
            <textarea
              placeholder="Write your announcement message..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              className="w-full p-2.5 rounded-xl border border-white bg-white/80 outline-none min-h-[110px] resize-none"
            />
          </div>

          <button type="submit" disabled={sending} className="btn-brand !py-2.5 text-xs font-bold">
            <Send size={14} />
            <span>{sending ? 'Sending...' : 'Send Announcement'}</span>
          </button>
        </form>
      </div>

      <BottomNav />
    </div>
  )
}
