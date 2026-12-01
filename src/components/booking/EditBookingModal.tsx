import { useState, useId } from 'react'
import {
  X,
  MapPin,
  Calendar,
  Clock,
  Car,
  FileText,
  AlertCircle,
  Lock,
  Plus,
  Minus,
  Sparkles,
  Check,
  Fuel,
  SlidersHorizontal,
} from 'lucide-react'
import { Booking, BookingPrivate, CarType, Transmission, FuelType, BoardType } from '@/types'
import { editBookingDetails } from '@/hooks/useBookings'
import { VEHICLE_BODY_TYPES } from '@/constants/vehicleBodyTypes'
import toast from 'react-hot-toast'

interface EditBookingModalProps {
  booking: Booking
  privateDetails?: BookingPrivate | null
  onClose: () => void
  onSaved: (changes: string[]) => void
}

export function EditBookingModal({
  booking,
  privateDetails,
  onClose,
  onSaved,
}: EditBookingModalProps) {
  const isStarted = booking.status === 'started'
  const isLockedPickup = isStarted

  // Unique accessible IDs for form fields
  const pickupAreaId = useId()
  const pickupAddressId = useId()
  const dropoffAreaId = useId()
  const dropoffAddressId = useId()
  const dateInputId = useId()
  const timeInputId = useId()
  const carModelId = useId()
  const carTypeId = useId()
  const notesId = useId()

  // Form states
  const [pickupArea, setPickupArea] = useState(booking.pickupArea || '')
  const [pickupAddress, setPickupAddress] = useState(
    privateDetails?.pickupAddress || booking.pickup?.address || booking.pickupArea || ''
  )
  const [dropoffArea, setDropoffArea] = useState(booking.dropoffArea || '')
  const [dropoffAddress, setDropoffAddress] = useState(
    privateDetails?.dropoffAddress || booking.drop?.address || booking.dropoffArea || ''
  )

  const [date, setDate] = useState(booking.date || '')
  const [time, setTime] = useState(booking.time || '')
  const [days, setDays] = useState(booking.days || 1)

  const [carModel, setCarModel] = useState(booking.car?.name || '')
  const [carType, setCarType] = useState<CarType>(booking.carType || 'sedan')
  const [transmission, setTransmission] = useState<Transmission>(
    booking.transmission || 'manual'
  )
  const [fuelType, setFuelType] = useState<FuelType>(
    (booking.car?.fuelType as FuelType) || 'petrol'
  )
  const [boardType, setBoardType] = useState<BoardType>(
    booking.boardType || 'own'
  )

  const [notes, setNotes] = useState(booking.notes || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Calculations for extra duration
  const originalDays = booking.days || 1
  const extraDays = Math.max(0, days - originalDays)
  const dailyDriverRate = booking.subTripMode === 'one_way' ? 1000 : 1200
  const dailyFareRate = booking.ratePerDay || 1500
  const extraDriverPay = extraDays * dailyDriverRate
  const extraFare = extraDays * dailyFareRate

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!pickupArea.trim()) {
      setError('Pickup area is required.')
      return
    }
    if (!dropoffArea.trim()) {
      setError('Dropoff destination area is required.')
      return
    }
    if (!date) {
      setError('Pickup date is required.')
      return
    }
    if (!time) {
      setError('Pickup time is required.')
      return
    }
    if (days < 1) {
      setError('Trip duration must be at least 1 day.')
      return
    }

    setSaving(true)
    try {
      const res = await editBookingDetails(booking.id, {
        pickupArea: pickupArea.trim(),
        pickupAddress: pickupAddress.trim(),
        dropoffArea: dropoffArea.trim(),
        dropoffAddress: dropoffAddress.trim(),
        date,
        time,
        days,
        carModel: carModel.trim() || undefined,
        carType,
        transmission,
        fuelType,
        boardType,
        notes: notes.trim(),
      })

      if (!res.success) {
        setError(res.error || 'Failed to update booking details.')
        setSaving(false)
        return
      }

      if (res.changes.length === 0) {
        toast('No changes were made.')
        onClose()
        return
      }

      toast.success(
        booking.driverId
          ? 'Booking updated & assigned driver notified!'
          : 'Booking details updated successfully!'
      )
      onSaved(res.changes)
      onClose()
    } catch (err: any) {
      console.error('Error saving booking edits:', err)
      setError(err?.message || 'Failed to save changes.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      style={{
        background: 'rgba(21, 34, 22, 0.72)',
        backdropFilter: 'blur(10px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <div
        className="w-full max-w-lg rounded-3xl p-5 sm:p-6 border border-white/90 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200 my-auto max-h-[92vh] overflow-y-auto"
        style={{
          background:
            'linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(246, 250, 244, 0.96) 100%)',
        }}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-gray-200/80 mb-4 sticky top-0 bg-white/80 backdrop-blur z-10 pt-1 -mt-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#84cc16]/20 border border-[#84cc16]/40 text-[#2b3e02] flex items-center justify-center shrink-0">
              <SlidersHorizontal size={18} />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#142216]">Edit Booking Details</h3>
              <p className="text-[11px] text-[#526353]">
                Booking #{booking.id} •{' '}
                <span className="capitalize font-semibold text-[#2b3e02]">
                  {booking.status}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="w-8 h-8 rounded-full flex items-center justify-center text-gray-500 hover:text-black hover:bg-gray-100 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Assigned Driver Notification Notice */}
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-300/80 mb-4 text-xs text-[#2b3e02] flex items-start gap-2.5">
          <Sparkles size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-bold text-[#142216]">Instant Driver Notification: </span>
            <span>
              {booking.driverId
                ? `The assigned driver (${booking.driverName || 'Driver'}) will immediately receive a chime alert and notification banner with your updated details.`
                : 'Any updates will be reflected in the open bookings feed for all available drivers.'}
            </span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-2xl bg-red-500/10 border border-red-300 mb-4 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {/* Section: Locations */}
          <div className="p-3.5 rounded-2xl bg-white/80 border border-gray-200/80 space-y-3">
            <div className="flex items-center justify-between pb-1.5 border-b border-gray-100">
              <h4 className="text-xs font-bold text-[#142216] flex items-center gap-1.5 uppercase tracking-wider">
                <MapPin size={14} className="text-emerald-600" />
                <span>Pickup & Dropoff Locations</span>
              </h4>
              {isLockedPickup && (
                <span className="badge text-[10px] bg-amber-100 text-amber-800 border-amber-300 font-bold flex items-center gap-1">
                  <Lock size={10} /> Pickup Locked (Ride Started)
                </span>
              )}
            </div>

            {/* Pickup */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor={pickupAreaId} className="text-[11px] font-bold text-[#142216]">
                  Pickup Area / Locality <span className="text-red-500">*</span>
                </label>
                {isLockedPickup && (
                  <span className="text-[10px] text-amber-700 italic">Trip in progress</span>
                )}
              </div>
              <input
                id={pickupAreaId}
                type="text"
                disabled={isLockedPickup || saving}
                value={pickupArea}
                onChange={(e) => setPickupArea(e.target.value)}
                placeholder="e.g. RS Puram, Gandhipuram"
                className={`w-full px-3 py-2 text-xs rounded-xl border ${isLockedPickup
                  ? 'bg-gray-100/80 border-gray-300 text-gray-500 cursor-not-allowed'
                  : 'bg-white border-gray-200 focus:border-[#84cc16] focus:ring-1 focus:ring-[#84cc16]'
                  }`}
              />
              <label htmlFor={pickupAddressId} className="text-[10px] text-[#526353] block pt-1">
                Detailed Pickup Address / Landmark
              </label>
              <input
                id={pickupAddressId}
                type="text"
                disabled={isLockedPickup || saving}
                value={pickupAddress}
                onChange={(e) => setPickupAddress(e.target.value)}
                placeholder="Door no, street name, landmark"
                className={`w-full px-3 py-2 text-xs rounded-xl border ${isLockedPickup
                  ? 'bg-gray-100/80 border-gray-300 text-gray-500 cursor-not-allowed'
                  : 'bg-white border-gray-200 focus:border-[#84cc16] focus:ring-1 focus:ring-[#84cc16]'
                  }`}
              />
            </div>

            {/* Dropoff */}
            <div className="space-y-1.5 pt-2 border-t border-gray-100">
              <label htmlFor={dropoffAreaId} className="text-[11px] font-bold text-[#142216] block">
                Destination / Dropoff Area <span className="text-red-500">*</span>
              </label>
              <input
                id={dropoffAreaId}
                type="text"
                disabled={saving}
                value={dropoffArea}
                onChange={(e) => setDropoffArea(e.target.value)}
                placeholder="e.g. Ooty, Bangalore, Returns to pickup"
                className="w-full px-3 py-2 text-xs rounded-xl border bg-white border-gray-200 focus:border-[#84cc16] focus:ring-1 focus:ring-[#84cc16]"
              />
              <label htmlFor={dropoffAddressId} className="text-[10px] text-[#526353] block pt-1">
                Detailed Destination Address / Notes
              </label>
              <input
                id={dropoffAddressId}
                type="text"
                disabled={saving}
                value={dropoffAddress}
                onChange={(e) => setDropoffAddress(e.target.value)}
                placeholder="Hotel, landmark, or specific destination"
                className="w-full px-3 py-2 text-xs rounded-xl border bg-white border-gray-200 focus:border-[#84cc16] focus:ring-1 focus:ring-[#84cc16]"
              />
            </div>
          </div>

          {/* Section: Schedule & Duration */}
          <div className="p-3.5 rounded-2xl bg-white/80 border border-gray-200/80 space-y-3">
            <h4 className="text-xs font-bold text-[#142216] flex items-center gap-1.5 uppercase tracking-wider pb-1.5 border-b border-gray-100">
              <Calendar size={14} className="text-blue-600" />
              <span>Schedule & Trip Duration</span>
            </h4>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor={dateInputId} className="text-[11px] font-bold text-[#142216] block mb-1">
                  Pickup Date <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id={dateInputId}
                    type="date"
                    disabled={isStarted || saving}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={`w-full px-2.5 py-2 text-xs rounded-xl border ${isStarted
                      ? 'bg-gray-100 text-gray-500 cursor-not-allowed border-gray-300'
                      : 'bg-white border-gray-200 focus:border-[#84cc16]'
                      }`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor={timeInputId} className="text-[11px] font-bold text-[#142216] block mb-1">
                  Pickup Time <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id={timeInputId}
                    type="time"
                    disabled={isStarted || saving}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className={`w-full px-2.5 py-2 text-xs rounded-xl border ${isStarted
                      ? 'bg-gray-100 text-gray-500 cursor-not-allowed border-gray-300'
                      : 'bg-white border-gray-200 focus:border-[#84cc16]'
                      }`}
                  />
                </div>
              </div>
            </div>

            {/* Duration Days Stepper (Works even after ride started) */}
            <div className="pt-2 border-t border-gray-100">
              <div className="flex items-center justify-between mb-1.5">
                <div>
                  <span className="text-[11px] font-bold text-[#142216] block">
                    Duration in Days (Trip Length)
                  </span>
                  <span className="text-[10px] text-[#526353]">
                    Booked originally for {originalDays} day{originalDays > 1 ? 's' : ''}.
                  </span>
                </div>
                <div className="flex items-center gap-2 bg-gray-100/90 p-1 rounded-2xl border border-gray-200">
                  <button
                    type="button"
                    disabled={days <= 1 || saving}
                    onClick={() => setDays((d) => Math.max(1, d - 1))}
                    className="w-7 h-7 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#142216] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 active:scale-95 transition-all"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="px-2 font-extrabold text-sm text-[#142216] min-w-[2.5rem] text-center">
                    {days} {days === 1 ? 'Day' : 'Days'}
                  </span>
                  <button
                    type="button"
                    disabled={days >= 30 || saving}
                    onClick={() => setDays((d) => Math.min(30, d + 1))}
                    className="w-7 h-7 rounded-xl bg-white shadow-sm flex items-center justify-center text-[#142216] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 active:scale-95 transition-all"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {/* Live Fare Preview when Extended */}
              {extraDays > 0 && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-300/80 text-xs text-[#2b3e02] space-y-1 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between font-bold">
                    <span className="flex items-center gap-1.5 text-emerald-800">
                      <Sparkles size={14} />
                      <span>Stay Extended (+{extraDays} {extraDays === 1 ? 'Day' : 'Days'}):</span>
                    </span>
                    <span className="text-emerald-900 font-extrabold">
                      +₹{extraFare} Total Fare
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#526353]">
                    <span>Driver Pay Adjustment:</span>
                    <span className="font-semibold text-emerald-700">
                      +₹{extraDriverPay} (+₹{dailyDriverRate}/day)
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section: Vehicle Details */}
          <div className="p-3.5 rounded-2xl bg-white/80 border border-gray-200/80 space-y-3">
            <h4 className="text-xs font-bold text-[#142216] flex items-center gap-1.5 uppercase tracking-wider pb-1.5 border-b border-gray-100">
              <Car size={14} className="text-purple-600" />
              <span>Vehicle Specifications</span>
            </h4>

            {/* Car Model & Body Type */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor={carModelId} className="text-[11px] font-bold text-[#142216] block mb-1">
                  Car Model Name
                </label>
                <input
                  id={carModelId}
                  type="text"
                  disabled={saving}
                  value={carModel}
                  onChange={(e) => setCarModel(e.target.value)}
                  placeholder="e.g. Swift, Creta, City"
                  className="w-full px-2.5 py-2 text-xs rounded-xl border bg-white border-gray-200 focus:border-[#84cc16]"
                />
              </div>

              <div>
                <label htmlFor={carTypeId} className="text-[11px] font-bold text-[#142216] block mb-1">
                  Car Type
                </label>
                <select
                  id={carTypeId}
                  disabled={saving}
                  value={carType}
                  onChange={(e) => setCarType(e.target.value as CarType)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl border bg-white border-gray-200 focus:border-[#84cc16]"
                >
                  {VEHICLE_BODY_TYPES.map((bt) => (
                    <option key={bt.type} value={bt.type}>
                      {bt.label} ({bt.seats})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Transmission & Board Type Toggles */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {/* Transmission */}
              <div>
                <span className="text-[11px] font-bold text-[#142216] block mb-1">
                  Transmission
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setTransmission('manual')}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition-all ${transmission === 'manual'
                      ? 'bg-white shadow text-[#142216]'
                      : 'text-gray-500 hover:text-gray-900'
                      }`}
                  >
                    Manual
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransmission('automatic')}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition-all ${transmission === 'automatic'
                      ? 'bg-white shadow text-[#142216]'
                      : 'text-gray-500 hover:text-gray-900'
                      }`}
                  >
                    Auto
                  </button>
                </div>
              </div>

              {/* Board Type */}
              <div>
                <span className="text-[11px] font-bold text-[#142216] block mb-1">
                  Number Plate
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setBoardType('own')}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition-all ${boardType === 'own'
                      ? 'bg-white shadow text-[#142216]'
                      : 'text-gray-500 hover:text-gray-900'
                      }`}
                  >
                    White
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardType('t_board')}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition-all ${boardType === 't_board'
                      ? 'bg-yellow-400/80 shadow text-[#142216]'
                      : 'text-gray-500 hover:text-gray-900'
                      }`}
                  >
                    Yellow (T)
                  </button>
                </div>
              </div>
            </div>

            {/* Fuel Type */}
            <div className="pt-1">
              <span className="text-[11px] font-bold text-[#142216] block mb-1 flex items-center gap-1">
                <Fuel size={12} className="text-gray-600" />
                <span>Fuel Type</span>
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 bg-gray-100 rounded-xl text-center">
                {(['petrol', 'diesel', 'cng', 'electric', 'hybrid'] as FuelType[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFuelType(f)}
                    className={`py-1 text-[10px] font-bold capitalize rounded-lg transition-all ${fuelType === f
                      ? 'bg-white shadow text-[#142216]'
                      : 'text-gray-500 hover:text-gray-900'
                      }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Section: Driver Notes */}
          <div className="p-3.5 rounded-2xl bg-white/80 border border-gray-200/80 space-y-1.5">
            <label htmlFor={notesId} className="text-xs font-bold text-[#142216] flex items-center gap-1.5 uppercase tracking-wider">
              <FileText size={14} className="text-amber-600" />
              <span>Special Driver Instructions / Notes</span>
            </label>
            <textarea
              id={notesId}
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Please bring clean uniform, meet at basement parking..."
              className="w-full px-3 py-2 text-xs rounded-xl border bg-white border-gray-200 focus:border-[#84cc16] focus:ring-1 focus:ring-[#84cc16]"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center gap-2.5 pt-2 sticky bottom-0 bg-white/80 backdrop-blur pb-8">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="flex-1 py-2.5 rounded-2xl border border-gray-300 font-bold text-xs text-[#526353] hover:bg-gray-100 active:scale-95 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-[#84cc16] to-[#65a30d] text-white font-bold text-xs shadow-md hover:shadow-lg active:scale-95 transition-all flex items-center justify-center gap-1.5"
            >
              {saving ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Saving Updates...</span>
                </>
              ) : (
                <>
                  <Check size={16} />
                  <span>Save & Notify Driver</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}