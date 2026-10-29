import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type FeedCityPill = 'my_city' | 'all' | 'outstation_return' | string

export function getKolkataDateString(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  } catch {
    const d = new Date(date.getTime() + 5.5 * 60 * 60 * 1000)
    return d.toISOString().split('T')[0]
  }
}

interface DriverLocationState {
  selectedPill: FeedCityPill
  lastActiveDate: string
  dismissedSuggestionCity: string | null
  setSelectedPill: (pill: FeedCityPill) => void
  resetToMyCity: () => void
  checkDayReset: () => void
  dismissSuggestion: (cityId: string) => void
}

export const useDriverLocationStore = create<DriverLocationState>()(
  persist(
    (set, get) => ({
      selectedPill: 'my_city',
      lastActiveDate: getKolkataDateString(),
      dismissedSuggestionCity: null,

      setSelectedPill: (pill: FeedCityPill) => {
        set({
          selectedPill: pill,
          lastActiveDate: getKolkataDateString(),
        })
      },

      resetToMyCity: () => {
        set({
          selectedPill: 'my_city',
          lastActiveDate: getKolkataDateString(),
        })
      },

      checkDayReset: () => {
        const todayKolkata = getKolkataDateString()
        const state = get()
        if (state.lastActiveDate !== todayKolkata) {
          // New day in Asia/Kolkata: reset filter to 'my_city'
          set({
            selectedPill: 'my_city',
            lastActiveDate: todayKolkata,
            dismissedSuggestionCity: null,
          })
        }
      },

      dismissSuggestion: (cityId: string) => {
        set({ dismissedSuggestionCity: cityId })
      },
    }),
    {
      name: 'actdrive_driver_location_store',
    }
  )
)

