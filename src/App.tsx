import { Component, ErrorInfo, ReactNode, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthInit, useAuth } from '@/hooks/useAuth'
import { T } from '@/constants/text'
import { InstallPrompt } from '@/components/layout/InstallPrompt'
import { SplashScreen } from '@/components/common/SplashScreen'
import { isOwnerProfileComplete } from '@/lib/authFlow'
import { DriverLocationProvider } from '@/hooks/useDriverLocationAccess'
import { geo } from '@/lib/geo'
import { setupForegroundNotifications, syncPushSubscription } from '@/lib/fcm'
import { isChunkLoadError, lazyWithRetry, reloadAppForUpdate } from '@/lib/lazyWithRetry'
import DriverOnboardingPage from '@/pages/driver/DriverOnboardingPage'
import DriverPendingPage from '@/pages/driver/DriverPendingPage'

// Auth pages
const LoginPage = lazyWithRetry(() => import('@/pages/auth/LoginPage'))
const RegisterOwnerPage = lazyWithRetry(() => import('@/pages/auth/RegisterOwnerPage'))
const RegisterDriverPage = lazyWithRetry(() => import('@/pages/auth/RegisterDriverPage'))
const SignInPage = lazyWithRetry(() => import('@/pages/auth/SignInPage'))
const OTPPage = lazyWithRetry(() => import('@/pages/auth/OTPPage'))

// Owner pages
const TripTypePage = lazyWithRetry(() => import('@/pages/owner/TripTypePage'))
const CreateBookingPage = lazyWithRetry(() => import('@/pages/owner/CreateBookingPage'))
const OwnerMyBookingsPage = lazyWithRetry(() => import('@/pages/owner/OwnerMyBookingsPage'))
const OwnerBookingDetailPage = lazyWithRetry(() => import('@/pages/owner/OwnerBookingDetailPage'))
const OwnerProfileSetupPage = lazyWithRetry(() => import('@/pages/owner/OwnerProfileSetupPage'))

// Driver pages (OpenBookingsPage & others lazy-loaded; Onboarding & Pending eager for instant transition)
const OpenBookingsPage = lazyWithRetry(() => import('@/pages/driver/OpenBookingsPage'))
const DriverMyBookingsPage = lazyWithRetry(() => import('@/pages/driver/DriverMyBookingsPage'))
const DriverBookingDetailPage = lazyWithRetry(() => import('@/pages/driver/DriverBookingDetailPage'))
const EarningsPage = lazyWithRetry(() => import('@/pages/driver/EarningsPage'))

// Admin pages
const AdminDashboardPage = lazyWithRetry(() => import('@/pages/admin/AdminDashboardPage'))
const PendingDriversPage = lazyWithRetry(() => import('@/pages/admin/PendingDriversPage'))
const AdminDriverDetailPage = lazyWithRetry(() => import('@/pages/admin/AdminDriverDetailPage'))
const AllBookingsPage = lazyWithRetry(() => import('@/pages/admin/AllBookingsPage'))
const FeesAndTaxesPage = lazyWithRetry(() => import('@/pages/admin/FeesAndTaxesPage'))
const EscalatedCancellationsPage = lazyWithRetry(() => import('@/pages/admin/EscalatedCancellationsPage'))
const AdminOwnersPage = lazyWithRetry(() => import('@/pages/admin/AdminOwnersPage'))
const AdminAnnouncementsPage = lazyWithRetry(() => import('@/pages/admin/AdminAnnouncementsPage'))
const AdminSupportPage = lazyWithRetry(() => import('@/pages/admin/AdminSupportPage'))
const AdminAuditAnalyticsPage = lazyWithRetry(() => import('@/pages/admin/AdminAuditAnalyticsPage'))
const AdminPaymentsPage = lazyWithRetry(() => import('@/pages/admin/AdminPaymentsPage'))

// Shared pages
const ProfilePage = lazyWithRetry(() => import('@/pages/shared/ProfilePage'))
const SettingsPage = lazyWithRetry(() => import('@/pages/shared/SettingsPage'))
const RatesAndTermsPage = lazyWithRetry(() => import('@/pages/shared/RatesAndTermsPage'))
const PrivacyPolicyPage = lazyWithRetry(() => import('@/pages/shared/PrivacyPolicyPage'))
const TermsOfServicePage = lazyWithRetry(() => import('@/pages/shared/TermsOfServicePage'))
const DeleteAccountInfoPage = lazyWithRetry(() => import('@/pages/shared/DeleteAccountInfoPage'))
const SupportPage = lazyWithRetry(() => import('@/pages/shared/SupportPage'))
const CommissionPaymentPage = lazyWithRetry(() => import('@/pages/shared/CommissionPaymentPage'))

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string; isUpdateError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false, message: '', isUpdateError: false }
  }

  static getDerivedStateFromError(error: Error) {
    const isUpdateError = isChunkLoadError(error)
    return {
      hasError: true,
      isUpdateError,
      message: isUpdateError
        ? 'A new version of ActDrive is available. Please reload to load the latest update.'
        : error?.message || 'Unexpected application error',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AppErrorBoundary caught:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-svh flex items-center justify-center px-4">
          <div className="glass p-6 w-full max-w-sm text-center space-y-3">
            <h2 className="text-lg font-bold text-[#142216]">
              {this.state.isUpdateError ? 'Update Available' : 'Something went wrong'}
            </h2>
            <p className="text-xs text-[#526353] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => void reloadAppForUpdate(true)}
              className="btn-brand"
            >
              Reload Page
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function RouteFallback() {
  return (
    <div className="min-h-svh flex items-center justify-center">
      <div className="w-8 h-8 rounded-full border-2 border-[#15220f]/25 border-t-[#15220f] animate-spin" />
    </div>
  )
}

const publicInfoRoutes = (
  <>
    <Route path="/rates" element={<RatesAndTermsPage />} />
    <Route path="/rates-and-terms" element={<RatesAndTermsPage />} />
    <Route path="/privacy" element={<PrivacyPolicyPage />} />
    <Route path="/terms" element={<TermsOfServicePage />} />
    <Route path="/support" element={<SupportPage />} />
    <Route path="/delete-account" element={<DeleteAccountInfoPage />} />
  </>
)

const sharedRoutes = (
  <>
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/settings" element={<SettingsPage />} />
    {publicInfoRoutes}
  </>
)

function AppRoutes() {
  const { user, userDoc, driverDoc, loading } = useAuth()

  if (loading) {
    return <RouteFallback />
  }

  // Not logged in or profile not yet registered
  if (!user || !userDoc) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register/owner" element={<RegisterOwnerPage />} />
        <Route path="/register/driver" element={<RegisterDriverPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/otp" element={<OTPPage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/delete-account" element={<DeleteAccountInfoPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  // Suspended Account Guard (for Owners & Drivers)
  if (userDoc.accountStatus === 'suspended' && userDoc.role !== 'admin') {
    return (
      <div className="min-h-svh flex items-center justify-center p-6 bg-[#e5eee3]">
        <div className="glass !p-6 max-w-sm w-full text-center space-y-3 border-rose-300">
          <div className="w-14 h-14 mx-auto rounded-full bg-rose-100 text-rose-700 flex items-center justify-center font-black text-xl">
            !
          </div>
          <h2 className="text-lg font-extrabold text-[#142216]">Account Suspended</h2>
          <p className="text-xs text-[#526353] leading-relaxed">
            {userDoc.suspendedReason ||
              'Your ActDrive account has been suspended by an administrator. Please contact support for assistance.'}
          </p>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('actdrive_mock_session')
              window.location.href = '/login'
            }}
            className="btn-brand !py-2.5 text-xs font-bold"
          >
            Sign Out
          </button>
        </div>
      </div>
    )
  }

  // Admin Role Guard
  if (userDoc.role === 'admin') {
    return (
      <Routes>
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="/admin/drivers" element={<PendingDriversPage />} />
        <Route path="/admin/driver/:uid" element={<AdminDriverDetailPage />} />
        <Route path="/admin/owners" element={<AdminOwnersPage />} />
        <Route path="/admin/bookings" element={<AllBookingsPage />} />
        <Route path="/admin/fees" element={<FeesAndTaxesPage />} />
        <Route path="/admin/payments" element={<AdminPaymentsPage />} />
        <Route path="/admin/cancellations" element={<EscalatedCancellationsPage />} />
        <Route path="/admin/announcements" element={<AdminAnnouncementsPage />} />
        <Route path="/admin/support" element={<AdminSupportPage />} />
        <Route path="/admin/analytics" element={<AdminAuditAnalyticsPage />} />
        <Route path="/admin/rates" element={<SettingsPage />} />
        {sharedRoutes}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    )
  }

  // Driver Role Guard
  if (userDoc.role === 'driver') {
    const isDriverApproved = Boolean(driverDoc?.approved && driverDoc?.status === 'approved')

    // If onboarding not completed or draft — restrict strictly to onboarding (and allow /pending during submit transition)
    if (!driverDoc || driverDoc.status === 'draft') {
      return (
        <Routes>
          <Route path="/onboarding" element={<DriverOnboardingPage />} />
          <Route path="/pending" element={<DriverPendingPage />} />
          {publicInfoRoutes}
          <Route path="*" element={<Navigate to="/onboarding" replace />} />
        </Routes>
      )
    }

    // If submitted, under review, or rejected — restrict strictly to pending/resubmit
    if (!isDriverApproved) {
      return (
        <Routes>
          <Route path="/pending" element={<DriverPendingPage />} />
          <Route path="/onboarding" element={<DriverOnboardingPage />} />
          {publicInfoRoutes}
          <Route path="*" element={<Navigate to="/pending" replace />} />
        </Routes>
      )
    }

    // Approved Driver Dashboard & Rides (one shared location monitor for every driver screen)
    return (
      <DriverLocationProvider>
        <Routes>
          <Route path="/" element={<OpenBookingsPage />} />
          <Route path="/my-rides" element={<DriverMyBookingsPage />} />
          <Route path="/ride/:id" element={<DriverBookingDetailPage />} />
          <Route path="/earnings" element={<EarningsPage />} />
          <Route path="/pay/:paymentId" element={<CommissionPaymentPage />} />
          {sharedRoutes}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </DriverLocationProvider>
    )
  }

  // Owner Role Guard
  const ownerComplete = isOwnerProfileComplete(userDoc)
  if (!ownerComplete) {
    return (
      <Routes>
        <Route path="/owner/setup" element={<OwnerProfileSetupPage />} />
        {publicInfoRoutes}
        <Route path="*" element={<Navigate to="/owner/setup" replace />} />
      </Routes>
    )
  }

  return (
    <Routes>
      <Route path="/owner/setup" element={<OwnerProfileSetupPage />} />
      {/* Book page is visible first right after login */}
      <Route path="/" element={<TripTypePage />} />
      <Route path="/trip-type" element={<TripTypePage />} />
      <Route path="/book" element={<CreateBookingPage />} />
      {/* Bookings page is on the right */}
      <Route path="/bookings" element={<OwnerMyBookingsPage />} />
      <Route path="/my-bookings" element={<Navigate to="/bookings" replace />} />
      <Route path="/booking/:id" element={<OwnerBookingDetailPage />} />
      <Route path="/pay/:paymentId" element={<CommissionPaymentPage />} />
      {sharedRoutes}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  useAuthInit()
  const { user, userDoc, loading } = useAuth()
  const [splashActive, setSplashActive] = useState(() => {
    if (typeof window === 'undefined') return false
    try {
      return sessionStorage.getItem('actdrive_booted') !== '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    const unsub = setupForegroundNotifications()
    return () => {
      unsub.then((fn) => fn && fn())
    }
  }, [])

  // Ask for location access when the app opens (drivers are asked by DriverLocationProvider).
  // Optional: nothing is blocked if the user says no.
  useEffect(() => {
    if (!user?.uid || !userDoc || userDoc.role === 'driver' || !geo.supported()) return
    try {
      geo.getCurrentPosition(() => {}, () => {}, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 })
    } catch {
      // ignore
    }
  }, [user?.uid, userDoc?.role])

  // Keep this device's push subscription saved for the signed-in user (no prompt).
  useEffect(() => {
    if (user?.uid && userDoc) {
      void syncPushSubscription()
    }
  }, [user?.uid, Boolean(userDoc)])

  return (
    <BrowserRouter>
      {splashActive && (
        <SplashScreen
          minDurationMs={600}
          isReady={!loading}
          onFinish={() => {
            try {
              sessionStorage.setItem('actdrive_booted', '1')
            } catch {
              // ignore
            }
            setSplashActive(false)
          }}
        />
      )}
      <AppErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
          <AppRoutes />
        </Suspense>
      </AppErrorBoundary>
      <InstallPrompt />
    </BrowserRouter>
  )
}
