import { create } from 'zustand'
import { UserDoc, DriverDoc } from '@/types'

export interface AuthUser {
  id: string
  uid: string // alias for id
  email?: string | null
  phone?: string | null
  phoneNumber?: string | null // alias for phone
  displayName?: string | null
  user_metadata?: Record<string, any>
}

interface AuthState {
  user: AuthUser | null
  userDoc: UserDoc | null
  driverDoc: DriverDoc | null
  loading: boolean
  setUser: (user: AuthUser | null) => void
  setUserDoc: (doc: UserDoc | null) => void
  setDriverDoc: (doc: DriverDoc | null) => void
  setLoading: (v: boolean) => void
  reset: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  userDoc: null,
  driverDoc: null,
  loading: true,
  setUser: (user) => set({ user }),
  setUserDoc: (userDoc) => set({ userDoc }),
  setDriverDoc: (driverDoc) => set({ driverDoc }),
  setLoading: (loading) => set({ loading }),
  reset: () => set({ user: null, userDoc: null, driverDoc: null, loading: false }),
}))
