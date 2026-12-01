import { useState } from 'react'
import { City, Booking } from '@/types'
import { DEFAULT_CITIES } from '@/lib/cityRoutes'
import { X, MapPin, Check, AlertCircle, Compass, Home, RotateCcw, AlertTriangle, Calendar, Clock } from 'lucide-react'
import { formatDate, formatTime12h } from '@/lib/timeUtils'
import toast from 'react-hot-toast'

interface DriverCityPickerModalProps {
  isOpen: boolean
  onClose: () => void
  homeCity: string
  currentCity: string | null
  alsoServesCities?: string[]
  homeCityUpdatedAt?: string
  driverAcceptedBookings?: Booking[]
  onSetCurrentCity: (cityId: string | null) => Promise<void>
  onChangeHomeCity: (cityId: string) => Promise<void>
}

export function DriverCityPickerModal({
  isOpen,
  onClose,
  homeCity,
  currentCity,
  alsoServesCities = [],
  homeCityUpdatedAt,
  driverAcceptedBookings = [],
  onSetCurrentCity,
  onChangeHomeCity,
}: DriverCityPickerModalProps) {
  const [activeTab, setActiveTab] = useState<'today' | 'home'>('today')
  const [selectedCityId, setSelectedCityId] = useState<string>(
    currentCity || homeCity || 'coimbatore'
  )
  const [newHomeCityId, setNewHomeCityId] = useState<string>(homeCity || 'coimbatore')
  const [saving, setSaving] = useState(false)
  const [warningTarget, setWarningTarget] = useState<{
    cityId: string | null
    isHomeChange: boolean
  } | null>(null)

  // 1. Block changes during an ongoing trip
  const startedTrip = (driverAcceptedBookings || []).find(
    (b) => b.status === 'started' || b.startOtpRequested
  )
  const hasActiveStartedTrip = Boolean(startedTrip)

  // 2. Identify upcoming bookings in old city
  const currentActiveCity = (currentCity || homeCity).toLowerCase().trim()
  const upcomingBookingsInOldCity = (driverAcceptedBookings || []).filter(
    (b) => b.status === 'booked' && (b.city || '').toLowerCase().trim() === currentActiveCity
  )

  if (!isOpen) return null

  // Check 30-day home city change restriction
  let daysSinceChange = 999
  let canChangeHome = true
  if (homeCityUpdatedAt) {
    const lastDate = new Date(homeCityUpdatedAt).getTime()
    const diffDays = Math.floor((Date.now() - lastDate) / (1000 * 60 * 60 * 24))
    daysSinceChange = diffDays
    if (diffDays < 30) {
      canChangeHome = false
    }
  }

  const executeSaveTodayCity = async (targetCityId: string | null) => {
    setSaving(true)
    try {
      if (targetCityId === null || targetCityId === homeCity) {
        await onSetCurrentCity(null)
        toast.success(`Reset operating city to your Home City (${homeCity.toUpperCase()})`)
      } else {
        await onSetCurrentCity(targetCityId)
        toast.success(`Today's location set to ${targetCityId.toUpperCase()}`)
      }
      setWarningTarget(null)
      onClose()
    } catch {
      toast.error('Failed to update today’s city')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveTodayCity = async () => {
    if (hasActiveStartedTrip) {
      toast.error('Cannot change working city during an active trip. Complete current ride first.')
      return
    }

    const targetCity = selectedCityId === homeCity ? null : selectedCityId
    const targetClean = (targetCity || homeCity).toLowerCase().trim()

    // If driver has upcoming bookings in current city and is switching away, show warning dialog first
    if (targetClean !== currentActiveCity && upcomingBookingsInOldCity.length > 0) {
      setWarningTarget({ cityId: targetCity, isHomeChange: false })
      return
    }

    await executeSaveTodayCity(targetCity)
  }

  const handleResetToHome = async () => {
    if (hasActiveStartedTrip) {
      toast.error('Cannot reset city during an active trip. Complete current ride first.')
      return
    }

    if (homeCity.toLowerCase().trim() !== currentActiveCity && upcomingBookingsInOldCity.length > 0) {
      setWarningTarget({ cityId: null, isHomeChange: false })
      return
    }

    await executeSaveTodayCity(null)
  }

  const executeSaveHomeCity = async (targetHomeId: string) => {
    setSaving(true)
    try {
      await onChangeHomeCity(targetHomeId)
      toast.success(`Home city successfully updated to ${targetHomeId.toUpperCase()}`)
      setWarningTarget(null)
      onClose()
    } catch (err: any) {
      toast.error(err.message || 'Failed to change home city')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveHomeCity = async () => {
    if (hasActiveStartedTrip) {
      toast.error('Cannot change home city during an active trip. Complete current ride first.')
      return
    }

    if (!canChangeHome) {
      toast.error(`Home city can only be changed once every 30 days (${30 - daysSinceChange} days remaining)`)
      return
    }

    const targetClean = newHomeCityId.toLowerCase().trim()
    if (targetClean !== currentActiveCity && upcomingBookingsInOldCity.length > 0) {
      setWarningTarget({ cityId: newHomeCityId, isHomeChange: true })
      return
    }

    await executeSaveHomeCity(newHomeCityId)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-white/60 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-lime-50/80 to-emerald-50/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-[#15220f] text-white flex items-center justify-center">
              <MapPin size={16} className="text-[#daf83c]" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-[#142216]">Driver Location Settings</h3>
              <p className="text-[11px] text-[#526353]">Manage operating location & home city</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/80 border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-800 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 p-1.5 m-3 mb-1 bg-gray-100/90 rounded-2xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'today' ? 'bg-white text-[#142216] shadow-xs' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <Compass size={13} />
            <span>Today's Location</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'home' ? 'bg-white text-[#142216] shadow-xs' : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            <Home size={13} />
            <span>Home City</span>
          </button>
        </div>

        {/* Tab 1: Today's Temporary City Override */}
        {activeTab === 'today' && (
          <div className="p-4 flex-1 overflow-y-auto space-y-3.5">
            {hasActiveStartedTrip && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-950 text-xs flex items-start gap-2.5 shadow-2xs">
                <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold text-rose-900 uppercase tracking-wide text-[10px]">
                    City Change Blocked: Trip #{startedTrip?.id} in Progress
                  </p>
                  <p className="text-[11px] text-rose-950 mt-0.5 leading-relaxed">
                    You have an ongoing active trip. Working city cannot be changed while driving. Complete your current ride with the car owner OTP first.
                  </p>
                </div>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-lime-500/10 border border-lime-400/30 text-xs text-[#2b3e02]">
              <p className="font-bold mb-0.5">Operating away from your home city today?</p>
              <p className="text-[11px] text-[#526353] leading-relaxed">
                Choose the city you are currently in. Your feed will show only open rides from this city. This override automatically resets to your registered home city after midnight or 12 hours.
              </p>
            </div>

            {/* Current Active Status */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-white border border-gray-100 shadow-2xs text-xs">
              <div>
                <p className="text-[10px] text-gray-400 font-bold uppercase">Registered Home City</p>
                <p className="font-black text-sm text-[#142216] capitalize">{homeCity || 'Not set'}</p>
              </div>
              {currentCity && currentCity !== homeCity && (
                <button
                  type="button"
                  onClick={handleResetToHome}
                  disabled={saving || hasActiveStartedTrip}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 hover:bg-emerald-200 flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RotateCcw size={11} />
                  <span>Reset Override</span>
                </button>
              )}
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1.5">
                Select Active City:
              </label>
              <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto p-1 border rounded-2xl border-gray-200">
                {DEFAULT_CITIES.map((c) => {
                  const isSelected = selectedCityId.toLowerCase() === c.id.toLowerCase()
                  const isHome = homeCity.toLowerCase() === c.id.toLowerCase()
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={hasActiveStartedTrip}
                      onClick={() => setSelectedCityId(c.id)}
                      className={`p-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                          : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-800'
                      } ${hasActiveStartedTrip ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className="block truncate">{c.name}</span>
                        {isHome && (
                          <span
                            className={`text-[9px] font-bold ${
                              isSelected ? 'text-[#daf83c]' : 'text-emerald-700'
                            }`}
                          >
                            (Home)
                          </span>
                        )}
                      </div>
                      {isSelected && <Check size={13} className="text-[#daf83c] shrink-0" />}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                id="btn-update-today-city"
                onClick={handleSaveTodayCity}
                disabled={saving || hasActiveStartedTrip}
                className="w-full py-2.5 rounded-full bg-[#15220f] text-white font-extrabold text-xs shadow-md hover:bg-black active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {hasActiveStartedTrip
                  ? 'Blocked: Active Trip in Progress'
                  : saving
                    ? 'Saving...'
                    : 'Update Operating Location'}
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Permanent Home City */}
        {activeTab === 'home' && (
          <div className="p-4 flex-1 overflow-y-auto space-y-3.5">
            {hasActiveStartedTrip && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-950 text-xs flex items-start gap-2.5 shadow-2xs">
                <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold text-rose-900 uppercase tracking-wide text-[10px]">
                    City Change Blocked: Trip #{startedTrip?.id} in Progress
                  </p>
                  <p className="text-[11px] text-rose-950 mt-0.5 leading-relaxed">
                    You have an ongoing active trip. Working city cannot be changed while driving. Complete your current ride with the car owner OTP first.
                  </p>
                </div>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-950">
              <div className="flex items-start gap-1.5">
                <AlertCircle size={15} className="text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Permanent Home City (30-day limit)</p>
                  <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">
                    To maintain trusted local driver networks, permanent registered home city changes are limited to once every 30 days.
                  </p>
                </div>
              </div>
            </div>

            {!canChangeHome && (
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-400/30 text-xs text-rose-900 font-semibold">
                You changed your home city {daysSinceChange} days ago. You can change it again in {30 - daysSinceChange} days. Please contact support if you permanently relocated.
              </div>
            )}

            <div>
              <label className="text-[11px] font-bold text-gray-700 block mb-1.5">
                Select New Home City:
              </label>
              <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto p-1 border rounded-2xl border-gray-200">
                {DEFAULT_CITIES.map((c) => {
                  const isSelected = newHomeCityId.toLowerCase() === c.id.toLowerCase()
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!canChangeHome || hasActiveStartedTrip}
                      onClick={() => setNewHomeCityId(c.id)}
                      className={`p-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                          : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-800'
                      } ${!canChangeHome || hasActiveStartedTrip ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <span className="truncate">{c.name}</span>
                      {isSelected && <Check size={13} className="text-[#daf83c] shrink-0" />}
                    </button>
                  )
                })}
              </div>
            </div>

            {alsoServesCities.length > 0 && (
              <div className="text-[11px] text-gray-600 bg-gray-50 p-2.5 rounded-xl border border-gray-200">
                <span className="font-bold">Also Serves: </span>
                {alsoServesCities.map((c) => c.toUpperCase()).join(', ')}
              </div>
            )}

            <div className="pt-2">
              <button
                type="button"
                id="btn-update-home-city"
                onClick={handleSaveHomeCity}
                disabled={
                  saving ||
                  hasActiveStartedTrip ||
                  !canChangeHome ||
                  newHomeCityId.toLowerCase() === homeCity.toLowerCase()
                }
                className="w-full py-2.5 rounded-full bg-[#15220f] text-white font-extrabold text-xs shadow-md hover:bg-black active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {hasActiveStartedTrip
                  ? 'Blocked: Active Trip in Progress'
                  : saving
                    ? 'Updating...'
                    : 'Confirm Home City Change'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Upcoming Bookings Warning Dialog */}
      {warningTarget && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in zoom-in-95 duration-150">
          <div className="w-full max-w-sm bg-white rounded-3xl p-5 border-2 border-amber-300 shadow-2xl space-y-3.5">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-amber-100 flex items-center justify-center shrink-0 text-amber-700">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h4 className="font-black text-sm text-[#142216]">
                  Upcoming Bookings in {currentActiveCity.toUpperCase()}
                </h4>
                <p className="text-xs text-amber-900 font-semibold mt-0.5">
                  Bookings stay active and will not be cancelled
                </p>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
              <p className="font-bold">
                You have {upcomingBookingsInOldCity.length} accepted upcoming trip(s) in {currentActiveCity.toUpperCase()}:
              </p>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {upcomingBookingsInOldCity.slice(0, 3).map((b) => (
                  <div key={b.id} className="p-2 rounded-xl bg-white border border-amber-100 text-[11px] space-y-0.5">
                    <div className="flex justify-between font-bold text-[#142216]">
                      <span>Trip #{b.id} ({b.pickupArea})</span>
                      <span>₹{b.driverPay}</span>
                    </div>
                    <div className="text-gray-500 flex items-center gap-2">
                      <span>{formatDate(b.date)} at {formatTime12h(b.time)}</span>
                      <span>•</span>
                      <span>{b.carType}</span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-amber-900 leading-relaxed pt-1">
                ⚠️ Switching your working city will <strong>NOT cancel</strong> these bookings. You are still required to travel and fulfill your scheduled rides on time.
              </p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                id="btn-cancel-switch-warning"
                className="btn-outline flex-1 py-2.5 text-xs font-bold"
                onClick={() => setWarningTarget(null)}
                disabled={saving}
              >
                Keep {currentActiveCity.toUpperCase()}
              </button>
              <button
                type="button"
                id="btn-confirm-switch-warning"
                className="btn-brand flex-1 py-2.5 text-xs font-black shadow-xs"
                onClick={() => {
                  if (warningTarget.isHomeChange) {
                    executeSaveHomeCity(warningTarget.cityId || homeCity)
                  } else {
                    executeSaveTodayCity(warningTarget.cityId)
                  }
                }}
                disabled={saving}
              >
                {saving ? 'Switching...' : `Confirm Switch to ${(warningTarget.cityId || homeCity).toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

