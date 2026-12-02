import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthInit, useAuth } from '@/hooks/useAuth'
import { T } from '@/constants/text'
import { InstallPrompt } from '@/components/layout/InstallPrompt'
import { SplashScreen } from '@/components/common/SplashScreen'
import { setupForegroundNotifications, requestNotificationPermission } from '@/lib/fcm'

// Auth pages
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'))
const RegisterOwnerPage = lazy(() => import('@/pages/auth/RegisterOwnerPage'))
const RegisterDriverPage = lazy(() => import('@/pages/auth/RegisterDriverPage'))
const SignInPage = lazy(() => import('@/pages/auth/SignInPage'))
const OTPPage = lazy(() => import('@/pages/auth/OTPPage'))
const RoleSelectPage = lazy(() => import('@/pages/auth/RoleSelectPage'))

// Owner pages
const TripTypePage = lazy(() => import('@/pages/owner/TripTypePage'))
const CreateBookingPage = lazy(() => import('@/pages/owner/CreateBookingPage'))
const OwnerMyBookingsPage = lazy(() => import('@/pages/owner/OwnerMyBookingsPage'))
const OwnerBookingDetailPage = lazy(() => import('@/pages/owner/OwnerBookingDetailPage'))

// Driver pages
const DriverOnboardingPage = lazy(() => import('@/pages/driver/DriverOnboardingPage'))
const DriverPendingPage = lazy(() => import('@/pages/driver/DriverPendingPage'))
const OpenBookingsPage = lazy(() => import('@/pages/driver/OpenBookingsPage'))
const DriverMyBookingsPage = lazy(() => import('@/pages/driver/DriverMyBookingsPage'))
const DriverBookingDetailPage = lazy(() => import('@/pages/driver/DriverBookingDetailPage'))
const EarningsPage = lazy(() => import('@/pages/driver/EarningsPage'))

// Admin pages
const AdminDashboardPage = lazy(() => import('@/pages/admin/AdminDashboardPage'))
const PendingDriversPage = lazy(() => import('@/pages/admin/PendingDriversPage'))
const AdminDriverDetailPage = lazy(() => import('@/pages/admin/AdminDriverDetailPage'))
const AllBookingsPage = lazy(() => import('@/pages/admin/AllBookingsPage'))
const FeesAndTaxesPage = lazy(() => import('@/pages/admin/FeesAndTaxesPage'))
const EscalatedCancellationsPage = lazy(() => import('@/pages/admin/EscalatedCancellationsPage'))

// Shared pages
const ProfilePage = lazy(() => import('@/pages/shared/ProfilePage'))
const SettingsPage = lazy(() => import('@/pages/shared/SettingsPage'))
const RatesAndTermsPage = lazy(() => import('@/pages/shared/RatesAndTermsPage'))
const PrivacyPolicyPage = lazy(() => import('@/pages/shared/PrivacyPolicyPage'))
const TermsOfServicePage = lazy(() => import('@/pages/shared/TermsOfServicePage'))
const SupportPage = lazy(() => import('@/pages/shared/SupportPage'))

function RouteFallback() {
  return (
    <div className="min-h-svh flex items-center justify-center">
      <div className="w-8 h-8 rounded-full border-2 border-[#15220f]/25 border-t-[#15220f] animate-spin" />
    </div>
  )
}

const sharedRoutes = (
  <>
    <Route path="/profile" element={<ProfilePage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="/rates" element={<RatesAndTermsPage />} />
    <Route path="/rates-and-terms" element={<RatesAndTermsPage />} />
    <Route path="/privacy" element={<PrivacyPolicyPage />} />
    <Route path="/terms" element={<TermsOfServicePage />} />
    <Route path="/support" element={<SupportPage />} />
  </>
)

function AppRoutes() {
  const { user, userDoc, driverDoc, loading } = useAuth()

  if (loading) {
    return <SplashScreen isReady={false} minDurationMs={3000} />
  }

  // Not logged in
  if (!user) {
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
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  // Logged in but no user doc yet → role selection / initial profile
  if (!userDoc) {
    return (
      <Routes>
        <Route path="/role" element={<RoleSelectPage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="*" element={<Navigate to="/role" replace />} />
      </Routes>
    )
  }

  // Admin Role Guard
  if (userDoc.role === 'admin') {
    return (
      <Routes>
        <Route path="/admin" element={<AdminDashboardPage />} />
        <Route path="/admin/drivers" element={<PendingDriversPage />} />
        <Route path="/admin/driver/:uid" element={<AdminDriverDetailPage />} />
        <Route path="/admin/bookings" element={<AllBookingsPage />} />
        <Route path="/admin/fees" element={<FeesAndTaxesPage />} />
        <Route path="/admin/cancellations" element={<EscalatedCancellationsPage />} />
        {sharedRoutes}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    )
  }

  // Driver Role Guard
  if (userDoc.role === 'driver') {
    // If onboarding not completed or draft
    if (!driverDoc || driverDoc.status === 'draft') {
      return (
        <Routes>
          <Route path="/onboarding" element={<DriverOnboardingPage />} />
          {sharedRoutes}
          <Route path="*" element={<Navigate to="/onboarding" replace />} />
        </Routes>
      )
    }

    // If submitted, under review, or rejected
    if (!driverDoc.approved) {
      return (
        <Routes>
          <Route path="/pending" element={<DriverPendingPage />} />
          <Route path="/onboarding" element={<DriverOnboardingPage />} />
          {sharedRoutes}
          <Route path="*" element={<Navigate to="/pending" replace />} />
        </Routes>
      )
    }

    // Approved Driver Dashboard & Rides
    return (
      <Routes>
        <Route path="/" element={<OpenBookingsPage />} />
        <Route path="/my-rides" element={<DriverMyBookingsPage />} />
        <Route path="/ride/:id" element={<DriverBookingDetailPage />} />
        <Route path="/earnings" element={<EarningsPage />} />
        {sharedRoutes}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    )
  }

  // Owner Role Guard
  return (
    <Routes>
      {/* Book page is visible first right after login */}
      <Route path="/" element={<TripTypePage />} />
      <Route path="/trip-type" element={<TripTypePage />} />
      <Route path="/book" element={<CreateBookingPage />} />
      {/* Bookings page is on the right */}
      <Route path="/bookings" element={<OwnerMyBookingsPage />} />
      <Route path="/my-bookings" element={<Navigate to="/bookings" replace />} />
      <Route path="/booking/:id" element={<OwnerBookingDetailPage />} />
      {sharedRoutes}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  useAuthInit()
  const { user, userDoc, loading } = useAuth()
  const [splashActive, setSplashActive] = useState(true)

  useEffect(() => {
    const unsub = setupForegroundNotifications()
    return () => {
      unsub.then((fn) => fn && fn())
    }
  }, [])

  useEffect(() => {
    if (
      user?.uid &&
      userDoc &&
      !userDoc.fcmToken &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      requestNotificationPermission(user.uid)
    }
  }, [user?.uid, userDoc])

  return (
    <BrowserRouter>
      {splashActive && (
        <SplashScreen
          minDurationMs={3000}
          isReady={!loading}
          onFinish={() => setSplashActive(false)}
        />
      )}
      <Suspense fallback={<RouteFallback />}>
        <AppRoutes />
      </Suspense>
      <InstallPrompt />
    </BrowserRouter>
  )
}
