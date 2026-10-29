import { useState } from 'react'
import { City } from '@/types'
import { DEFAULT_CITIES } from '@/lib/cityRoutes'
import { X, MapPin, Check, AlertCircle, Compass, Home, RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'

interface DriverCityPickerModalProps {
  isOpen: boolean
  onClose: () => void
  homeCity: string
  currentCity: string | null
  alsoServesCities?: string[]
  homeCityUpdatedAt?: string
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
  onSetCurrentCity,
  onChangeHomeCity,
}: DriverCityPickerModalProps) {
  const [activeTab, setActiveTab] = useState<'today' | 'home'>('today')
  const [selectedCityId, setSelectedCityId] = useState<string>(
    currentCity || homeCity || 'coimbatore'
  )
  const [newHomeCityId, setNewHomeCityId] = useState<string>(homeCity || 'coimbatore')
  const [saving, setSaving] = useState(false)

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

  const handleSaveTodayCity = async () => {
    setSaving(true)
    try {
      if (selectedCityId === homeCity) {
        // Clearing override
        await onSetCurrentCity(null)
        toast.success(`Reset operating city to your Home City (${homeCity})`)
      } else {
        await onSetCurrentCity(selectedCityId)
        toast.success(`Today's location set to ${selectedCityId.toUpperCase()}`)
      }
      onClose()
    } catch {
      toast.error('Failed to update today’s city')
    } finally {
      setSaving(false)
    }
  }

  const handleResetToHome = async () => {
    setSaving(true)
    try {
      await onSetCurrentCity(null)
      setSelectedCityId(homeCity)
      toast.success('Reset to Home City')
      onClose()
    } catch {
      toast.error('Failed to reset city')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveHomeCity = async () => {
    if (!canChangeHome) {
      toast.error(`Home city can only be changed once every 30 days (${30 - daysSinceChange} days remaining)`)
      return
    }
    setSaving(true)
    try {
      await onChangeHomeCity(newHomeCityId)
      toast.success(`Home city successfully updated to ${newHomeCityId.toUpperCase()}`)
      onClose()
    } catch (err: any) {
      toast.error(err.message || 'Failed to change home city')
    } finally {
      setSaving(false)
    }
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
            <div className="p-3 rounded-2xl bg-lime-500/10 border border-lime-400/30 text-xs text-[#2b3e02]">
              <p className="font-bold mb-0.5">Operating away from your home city today?</p>
              <p className="text-[11px] text-[#526353] leading-relaxed">
                Choose the city you are currently in. Your feed will prioritize open rides from this city. This override automatically resets to your registered home city after midnight or 12 hours.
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
                  disabled={saving}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 hover:bg-emerald-200 flex items-center gap-1 cursor-pointer"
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
                      onClick={() => setSelectedCityId(c.id)}
                      className={`p-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                          : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-800'
                      }`}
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
                onClick={handleSaveTodayCity}
                disabled={saving}
                className="w-full py-2.5 rounded-full bg-[#15220f] text-white font-extrabold text-xs shadow-md hover:bg-black active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Update Operating Location'}
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Permanent Home City */}
        {activeTab === 'home' && (
          <div className="p-4 flex-1 overflow-y-auto space-y-3.5">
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
                      disabled={!canChangeHome}
                      onClick={() => setNewHomeCityId(c.id)}
                      className={`p-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#15220f] text-white border-[#15220f] shadow-xs'
                          : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-800'
                      } ${!canChangeHome ? 'opacity-50 cursor-not-allowed' : ''}`}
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
                onClick={handleSaveHomeCity}
                disabled={saving || !canChangeHome || newHomeCityId.toLowerCase() === homeCity.toLowerCase()}
                className="w-full py-2.5 rounded-full bg-[#15220f] text-white font-extrabold text-xs shadow-md hover:bg-black active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Updating...' : 'Confirm Home City Change'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

