import { useEffect, useState } from 'react'
import { useAllBookings } from '@/hooks/useBookings'
import { useAdminCommissionPayments } from '@/hooks/useCommissionPayments'
import { getRecentAuditLogs } from '@/lib/audit'
import { Header } from '@/components/layout/Header'
import { BottomNav } from '@/components/layout/BottomNav'
import { AdminAuditLog } from '@/types'
import { BarChart3, Download, ShieldCheck } from 'lucide-react'

export default function AdminAuditAnalyticsPage() {
  const { bookings } = useAllBookings()
  const { payments } = useAdminCommissionPayments()
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([])
  const [searchLog, setSearchLog] = useState('')

  useEffect(() => {
    getRecentAuditLogs(100).then(setAuditLogs).catch(() => {})
  }, [])

  const completed = bookings.filter((b) => b.status === 'completed')
  const cancelled = bookings.filter((b) => b.status === 'cancelled')
  const grossFare = completed.reduce((s, b) => s + (b.price || 0), 0)
  // Commissions paid to ActDrive's bank account (owners and drivers), and those still owed.
  const collectedDriverFees = Math.round(
    payments.filter((p) => p.status === 'verified').reduce((s, p) => s + p.amountDue, 0)
  )
  const pendingDriverFees = Math.round(
    payments
      .filter((p) => p.status === 'pending' || p.status === 'submitted' || p.status === 'rejected')
      .reduce((s, p) => s + p.amountDue, 0)
  )

  const cityCounts = bookings.reduce<Record<string, number>>((acc, b) => {
    const c = (b.city || 'Unknown').toLowerCase()
    acc[c] = (acc[c] || 0) + 1
    return acc
  }, {})

  const exportCsv = () => {
    const header = 'BookingID,Status,City,TripType,Owner,Driver,Price,DriverPay,Date\n'
    const rows = bookings
      .map((b) =>
        [
          b.id,
          b.status,
          b.city,
          b.tripType,
          `"${(b.ownerName || '').replace(/"/g, '""')}"`,
          `"${(b.driverName || '').replace(/"/g, '""')}"`,
          b.price,
          b.driverPay,
          b.date,
        ].join(',')
      )
      .join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `actdrive-bookings-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredLogs = auditLogs.filter((l) => {
    if (!searchLog.trim()) return true
    const q = searchLog.toLowerCase()
    return (
      l.action.toLowerCase().includes(q) ||
      l.adminNameOrEmail.toLowerCase().includes(q) ||
      l.targetUid.toLowerCase().includes(q)
    )
  })

  return (
    <div className="page pb-24">
      <Header title="Analytics & Audit Logs" showBack />

      <div className="page-content px-4 py-3 space-y-4">
        {/* Revenue & Operations Summary */}
        <div className="glass !p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-white/60 pb-2">
            <h3 className="text-sm font-bold text-[#142216] flex items-center gap-1.5">
              <BarChart3 size={16} className="text-[#84cc16]" />
              <span>Operations & Revenue Report</span>
            </h3>
            <button
              type="button"
              onClick={exportCsv}
              className="px-2.5 py-1 rounded-xl bg-[#15220f] text-[#daf83c] text-[11px] font-bold flex items-center gap-1"
            >
              <Download size={12} />
              <span>Export CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-2xl bg-white/80 border border-white">
              <p className="text-[10px] text-[#526353] font-semibold">Gross Completed Fare</p>
              <p className="text-lg font-black text-[#142216]">₹{grossFare.toLocaleString('en-IN')}</p>
            </div>
            <div className="p-3 rounded-2xl bg-white/80 border border-white">
              <p className="text-[10px] text-[#526353] font-semibold">Completion / Cancel</p>
              <p className="text-lg font-black text-[#142216]">
                {completed.length} / {cancelled.length}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/90 border border-emerald-200">
              <p className="text-[10px] text-emerald-700 font-semibold">Commission Collected</p>
              <p className="text-lg font-black text-emerald-900">
                ₹{collectedDriverFees.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50/90 border border-amber-200">
              <p className="text-[10px] text-amber-700 font-semibold">Commission Pending</p>
              <p className="text-lg font-black text-amber-900">
                ₹{pendingDriverFees.toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {Object.keys(cityCounts).length > 0 && (
            <div className="pt-2 border-t border-white/60">
              <p className="text-[11px] font-bold text-[#142216] mb-1.5">Top Cities by Bookings</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(cityCounts)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 8)
                  .map(([city, count]) => (
                    <span
                      key={city}
                      className="px-2.5 py-1 rounded-full bg-white/80 border border-white text-[11px] font-semibold capitalize"
                    >
                      {city}: {count}
                    </span>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Admin Audit Logs */}
        <div className="glass !p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-white/60 pb-2">
            <h3 className="text-sm font-bold text-[#142216] flex items-center gap-1.5">
              <ShieldCheck size={16} className="text-[#84cc16]" />
              <span>Security & Admin Audit Logs</span>
            </h3>
            <span className="text-[10px] text-[#526353]">{filteredLogs.length} entries</span>
          </div>

          <input
            type="text"
            placeholder="Filter logs by action, admin, or target ID..."
            value={searchLog}
            onChange={(e) => setSearchLog(e.target.value)}
            className="w-full p-2.5 rounded-xl border border-white bg-white/80 text-xs outline-none"
          />

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {filteredLogs.length === 0 ? (
              <p className="text-xs text-[#526353] text-center py-4">No audit logs found.</p>
            ) : (
              filteredLogs.map((log, idx) => (
                <div
                  key={log.id || idx}
                  className="p-2.5 rounded-xl bg-white/80 border border-white text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#142216] text-[11px]">
                      {log.action}
                    </span>
                    <span className="text-[10px] text-[#526353]">{log.adminNameOrEmail}</span>
                  </div>
                  <p className="text-[10px] text-[#526353] truncate">Target: {log.targetUid}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <BottomNav />
    </div>
  )
}
