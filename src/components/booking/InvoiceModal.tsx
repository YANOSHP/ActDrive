import React, { useRef } from 'react'
import { X, Printer, ShieldCheck, CheckCircle2 } from 'lucide-react'
import type { Booking } from '@/types'

interface InvoiceModalProps {
  booking: Booking
  onClose: () => void
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ booking, onClose }) => {
  const invoiceRef = useRef<HTMLDivElement>(null)

  const fareSummary = booking.fareSummary as any
  const hours = booking.durationHours || fareSummary?.totalHours || 1
  const ratePerHour = fareSummary?.ratePerHour || 125
  const baseFare = fareSummary?.driverBase || fareSummary?.baseFare || (hours * ratePerHour)
  const nightAllowance = fareSummary?.nightAllowance || 0
  const ownerFee = fareSummary?.ownerFee || fareSummary?.applicationFee || Math.round(baseFare * 0.03)
  const gstEnabled = Boolean(fareSummary?.gstEnabled)
  const ownerGst = gstEnabled ? Math.round(ownerFee * 0.18) : 0
  const totalPaid = booking.paidAmount || (booking.paymentMode === 'mode_b_cash' ? (ownerFee + ownerGst) : (baseFare + nightAllowance + ownerFee + ownerGst))
  const paymentMode = booking.paymentMode || 'mode_a_full'

  const invoiceNumber = `INV-${booking.id.toUpperCase().slice(0, 8)}`
  const invoiceDate = booking.date || new Date().toISOString().split('T')[0]

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        ref={invoiceRef}
        className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="p-6 bg-stone-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#daf83c] text-stone-950 flex items-center justify-center font-black text-xl">
              A
            </div>
            <div>
              <h3 className="font-extrabold text-base tracking-tight">ActDrive Official Receipt</h3>
              <p className="text-[11px] text-stone-300 font-mono">Invoice #{invoiceNumber}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6 text-stone-800 text-sm">
          {/* Metadata Grid */}
          <div className="grid grid-cols-2 gap-4 pb-4 border-b border-stone-100 text-xs">
            <div>
              <p className="text-stone-400 font-semibold text-[10px] uppercase tracking-wider">Date & Time</p>
              <p className="font-bold text-stone-900 mt-0.5">{invoiceDate} • {booking.time || 'Scheduled'}</p>
            </div>
            <div>
              <p className="text-stone-400 font-semibold text-[10px] uppercase tracking-wider">Payment Mode</p>
              <p className="font-bold text-stone-900 mt-0.5">
                {paymentMode === 'mode_b_cash' ? '(Fee Online + Cash Fare)' : '(Full Payment Escrow)'}
              </p>
            </div>
            <div>
              <p className="text-stone-400 font-semibold text-[10px] uppercase tracking-wider">Vehicle Owner</p>
              <p className="font-bold text-stone-900 mt-0.5">{booking.ownerName || 'Car Owner'}</p>
            </div>
            <div>
              <p className="text-stone-400 font-semibold text-[10px] uppercase tracking-wider">Assigned Driver</p>
              <p className="font-bold text-stone-900 mt-0.5">{booking.driverName || 'Verified Driver'}</p>
            </div>
          </div>

          {/* Route details */}
          <div className="bg-stone-50 rounded-2xl p-3 border border-stone-200/60 text-xs space-y-1">
            <p className="text-stone-500 font-medium text-[11px]">Route</p>
            <p className="font-semibold text-stone-900">
              {booking.pickupArea || 'Pickup'} &rarr; {booking.dropoffArea || 'Dropoff'}
            </p>
            <p className="text-[10px] text-stone-400">
              Trip Duration: {hours} hours (Duty: {ratePerHour} ₹/hr)
            </p>
          </div>

          {/* Itemized Table */}
          <div className="space-y-3">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-stone-400">
              Itemized Charges
            </p>

            <div className="space-y-2 text-xs">
              {/* 1. Driver Service */}
              <div className="flex justify-between items-center py-1.5 border-b border-stone-100">
                <div>
                  <p className="font-bold text-stone-900">Driver Driving Service</p>
                  <p className="text-[10px] text-stone-500">{hours} hours @ ₹{ratePerHour}/hr</p>
                </div>
                <span className="font-bold text-stone-900">₹{baseFare}</span>
              </div>

              {/* 2. Night Allowance if applicable */}
              {nightAllowance > 0 && (
                <div className="flex justify-between items-center py-1.5 border-b border-stone-100 text-amber-900">
                  <div>
                    <p className="font-bold">Night Duty Allowance</p>
                    <p className="text-[10px] text-amber-700">9:00 PM to 6:00 AM window (100% to driver)</p>
                  </div>
                  <span className="font-bold">₹{nightAllowance}</span>
                </div>
              )}

              {/* 3. ActDrive commission (the only charge: no fixed fees) */}
              <div className="flex justify-between items-center py-1.5 border-b border-stone-100">
                <div>
                  <p className="font-bold text-stone-900">
                    ActDrive commission ({fareSummary?.ownerFeePercent ?? 3}%)
                  </p>
                  <p className="text-[10px] text-stone-500">No fixed fees or other charges</p>
                </div>
                <span className="font-bold text-stone-900">₹{ownerFee}</span>
              </div>

              {/* 4. GST Line - ONLY SHOWN WHEN gstEnabled IS TRUE */}
              {gstEnabled && (
                <div className="flex justify-between items-center py-1.5 border-b border-stone-100 text-indigo-950 bg-indigo-50/50 px-2 rounded-lg">
                  <div>
                    <p className="font-bold">GST @ 18% on commission</p>
                    <p className="text-[10px] text-indigo-700">CGST (9%) + SGST (9%)</p>
                  </div>
                  <span className="font-bold">₹{ownerGst}</span>
                </div>
              )}
            </div>

            {/* Total Section */}
            <div className="pt-3 border-t-2 border-stone-900 flex justify-between items-baseline">
              <div>
                <span className="text-sm font-extrabold text-stone-900">Total Paid Online</span>
                <span className="block text-[10px] text-stone-400">
                  {paymentMode === 'mode_b_cash'
                    ? `Owner commission paid online. ₹${baseFare + nightAllowance} payable in cash directly to driver.`
                    : 'All charges inclusive.'}
                </span>
              </div>
              <span className="text-2xl font-black text-stone-950">₹{totalPaid}</span>
            </div>
          </div>

          {/* Verification Badge */}
          <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200/80 flex items-center gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <p className="text-[11px] leading-relaxed">
              <strong>Verified Transaction:</strong> Verified by ActDrive Security. Retain this invoice for tax and company records.
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 border-t border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-stone-400 text-[10px]">
            <ShieldCheck size={14} className="text-emerald-600" />
            <span>ActDrive Technologies Pvt Ltd</span>
          </div>
          <button
            onClick={handlePrint}
            className="btn-brand !py-2 !px-4 text-xs font-bold flex items-center gap-2"
          >
            <Printer size={14} />
            <span>Print Receipt</span>
          </button>
        </div>
      </div>
    </div>
  )
}

