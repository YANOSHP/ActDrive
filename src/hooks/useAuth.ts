import { useEffect } from 'react'
import { supabase, isSupabaseConfigured } from '@/config/supabase'
import { useAuthStore, AuthUser } from '@/store/authStore'
import {
  fetchSupabaseUser,
  fetchSupabaseDriver,
  subscribeToSupabaseUser,
  subscribeToSupabaseDriver,
} from '@/services/supabaseService'

const isDemoLoginEnabled =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true'

export function useAuthInit() {
  const { setUser, setUserDoc, setDriverDoc, setLoading } = useAuthStore()

  useEffect(() => {
    // 1. Check if running a test role session (only permitted in DEV or explicit demo builds)
    const mockSession = isDemoLoginEnabled ? localStorage.getItem('actdrive_mock_session') : null
    if (!isDemoLoginEnabled && localStorage.getItem('actdrive_mock_session')) {
      localStorage.removeItem('actdrive_mock_session')
    }
    if (mockSession) {
      try {
        const parsed = JSON.parse(mockSession)
        const mockUser: AuthUser = parsed.user
        setUser(mockUser)
        setUserDoc(parsed.userDoc)
        setDriverDoc(parsed.driverDoc)
        setLoading(false)

        // Always sync with live Supabase database records if configured
        if (isSupabaseConfigured && mockUser?.id) {
          const isDriverRole = parsed.userDoc?.role === 'driver'
          Promise.all([
            fetchSupabaseUser(mockUser.id),
            isDriverRole ? fetchSupabaseDriver(mockUser.id) : Promise.resolve(null),
          ])
            .then(async ([uDoc, dDoc]) => {
              if (uDoc) {
                setUserDoc(uDoc)
                parsed.userDoc = uDoc
                if (uDoc.role === 'driver' && !dDoc) {
                  dDoc = await fetchSupabaseDriver(mockUser.id)
                }
              }
              if (dDoc) {
                setDriverDoc(dDoc)
                parsed.driverDoc = dDoc
              }
              localStorage.setItem('actdrive_mock_session', JSON.stringify(parsed))
            })
            .catch((err) => {
              console.warn('Could not sync session with live Supabase DB:', err)
            })
        }

        return
      } catch {
        localStorage.removeItem('actdrive_mock_session')
      }
    }

    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    // 2. Listen to Supabase Auth State Change
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        const sbUser = session?.user
        if (!sbUser) {
          setUser(null)
          setUserDoc(null)
          setDriverDoc(null)
          setLoading(false)
          return
        }

        const appUser: AuthUser = {
          id: sbUser.id,
          uid: sbUser.id,
          email: sbUser.email,
          phone: sbUser.phone,
          phoneNumber: sbUser.phone,
          displayName: sbUser.user_metadata?.full_name || sbUser.user_metadata?.name || '',
          user_metadata: sbUser.user_metadata,
        }

        setUser(appUser)

        try {
          const uDoc = await fetchSupabaseUser(sbUser.id)
          if (!uDoc) {
            // While on /otp, OTPPage handles creating/validating the userDoc atomically
            if (typeof window !== 'undefined' && window.location.pathname === '/otp') {
              return
            }
            // Stale/unregistered auth session without a users row: return to welcome screen
            setUser(null)
            setUserDoc(null)
            setDriverDoc(null)
            return
          }
          const dDoc = uDoc.role === 'driver' ? await fetchSupabaseDriver(sbUser.id) : null
          setUserDoc(uDoc)
          setDriverDoc(dDoc)
        } catch (err) {
          console.warn('Error fetching Supabase user/driver profile:', err)
        } finally {
          setLoading(false)
        }
      }
    )

    return () => {
      subscription.unsubscribe()
    }
  }, [setUser, setUserDoc, setDriverDoc, setLoading])

  // Realtime profile subscriptions for active user
  const user = useAuthStore((s) => s.user)
  const userRole = useAuthStore((s) => s.userDoc?.role)

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) return

    const syncLocalSession = (patch: { userDoc?: any; driverDoc?: any }) => {
      try {
        const raw = localStorage.getItem('actdrive_mock_session')
        if (!raw) return
        const parsed = JSON.parse(raw)
        localStorage.setItem('actdrive_mock_session', JSON.stringify({ ...parsed, ...patch }))
      } catch {
        // ignore storage errors
      }
    }

    const unsubUser = subscribeToSupabaseUser(user.id, (doc) => {
      setUserDoc(doc)
      syncLocalSession({ userDoc: doc })
    })

    const unsubDriver =
      userRole === 'driver'
        ? subscribeToSupabaseDriver(user.id, async () => {
            const d = await fetchSupabaseDriver(user.id)
            // Ignore a failed refresh: clearing the driver profile would send an approved
            // driver to the onboarding screen.
            if (!d) return
            setDriverDoc(d)
            syncLocalSession({ driverDoc: d })
          })
        : () => {}

    return () => {
      unsubUser()
      unsubDriver()
    }
  }, [user?.id, userRole, setUserDoc, setDriverDoc])
}

export function useAuth() {
  return useAuthStore()
}
