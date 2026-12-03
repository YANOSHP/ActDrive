import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useAllBookings } from '@/hooks/useBookings'
import {
  fetchAllSupabaseOwners,
  subscribeToAllSupabaseOwners,
  adminSetUserSuspension,
} from '@/services/supabaseService'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { isOwnerProfileComplete } from '@/lib/authFlow'
import { formatPhoneDisplay } from '@/lib/phone'
import { UserDoc } from '@/types'
import toast from 'react-hot-toast'
import { Search, User, Phone, MapPin, ShieldAlert, CheckCircle2 } from 'lucide-react'

export default function AdminOwnersPage() {
  const { user, userDoc } = useAuth()
  const { bookings } = useAllBookings()
  const [owners, setOwners] = useState<UserDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [actingUid, setActingUid] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const list = await fetchAllSupabaseOwners(search)
      setOwners(list)
    } finally {
      setLoading(false)
    }
  }, [search])

  useEffect(() => {
    load()
    const unsub = subscribeToAllSupabaseOwners(load)
    return () => unsub()
  }, [load])

  const handleToggleSuspend = async (owner: UserDoc) => {
    const isSuspended = owner.accountStatus === 'suspended'
    const reason = isSuspended
      ? 'Reactivated by Admin'
      : window.prompt(`Reason for suspending ${owner.name || owner.phone}:`, 'Policy violation') || ''
    if (!isSuspended && !reason.trim()) return

    setActingUid(owner.uid)
    try {
      const res = await adminSetUserSuspension({
        targetUid: owner.uid,
        suspended: !isSuspended,
        reason,
        adminUid: user?.uid,
        adminName: userDoc?.name || 'Admin',
      })
      if (!res.success) {
        toast.error(res.error || 'Action failed')
        return
      }
      toast.success(isSuspended ? 'Owner reactivated!' : 'Owner suspended!')
      await load()
    } finally {
      setActingUid(null)
    }
  }

  return (
    <div className="page pb-24">
      <Header title="Car Owners Management" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        <div className="glass !p-3">
          <div className="liquid-capsule-input">
            <div className="liquid-icon-bubble">
              <Search size={16} />
            </div>
            <input
              type="text"
              placeholder="Search owner name, phone, city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="liquid-inner-input text-xs"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-2 border-[#15220f]/30 border-t-[#15220f] rounded-full animate-spin" />
          </div>
        ) : owners.length === 0 ? (
          <div className="glass !p-8 text-center text-xs text-[#526353]">
            No registered Car Owners found.
          </div>
        ) : (
          <div className="space-y-3">
            {owners.map((o) => {
              const ownerBookings = bookings.filter((b) => b.ownerId === o.uid)
              const completed = ownerBookings.filter((b) => b.status === 'completed').length
              const isSuspended = o.accountStatus === 'suspended'

              return (
                <div key={o.uid} className="glass !p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="liquid-icon-bubble !w-10 !h-10 shrink-0">
                        <User size={18} className="text-[#2b3e02]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#142216] truncate">
                          {o.name || 'Unnamed Owner'}
                        </p>
                        <p className="text-xs text-[#526353] flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <Phone size={11} />
                          <span className="font-mono">{formatPhoneDisplay(o.phone)}</span>
                          {o.city && (
                            <>
                              <span>•</span>
                              <MapPin size={11} />
                              <span className="capitalize">{o.city}</span>
                            </>
                          )}
                        </p>
                        {(o.email || o.address) && (
                          <p className="text-[11px] text-[#526353] mt-0.5 truncate">
                            {o.email ? `${o.email}` : ''}
                            {o.email && o.address ? ' · ' : ''}
                            {o.address ? o.address : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`badge text-[10px] font-bold uppercase ${
                          isSuspended
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : 'badge-completed'
                        }`}
                      >
                        {isSuspended ? 'Suspended' : 'Active'}
                      </span>
                      <span
                        className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                          isOwnerProfileComplete(o)
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {isOwnerProfileComplete(o) ? 'Profile Complete' : 'Setup Pending'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/60 text-xs">
                    <span className="text-[#526353]">
                      <strong>{ownerBookings.length}</strong> bookings ({completed} completed)
                    </span>

                    <button
                      type="button"
                      disabled={actingUid === o.uid}
                      onClick={() => handleToggleSuspend(o)}
                      className={`px-3 py-1.5 rounded-xl font-bold text-[11px] flex items-center gap-1 transition-all ${
                        isSuspended
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                      }`}
                    >
                      {isSuspended ? <CheckCircle2 size={12} /> : <ShieldAlert size={12} />}
                      <span>{isSuspended ? 'Reactivate' : 'Suspend'}</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}
