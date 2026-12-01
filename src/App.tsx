import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthInit, useAuth } from '@/hooks/useAuth'
import { T } from '@/constants/text'
import { InstallPrompt } from '@/components/layout/InstallPrompt'
import { SplashScreen } from '@/components/common/SplashScreen'
import { setupForegroundNotifications, requestNotificationPermission } from '@/lib/fcm'

// Auth pages
import LoginPage from '@/pages/auth/LoginPage'
import OTPPage from '@/pages/auth/OTPPage'
import RoleSelectPage from '@/pages/auth/RoleSelectPage'

// Owner pages
import TripTypePage from '@/pages/owner/TripTypePage'
import CreateBookingPage from '@/pages/owner/CreateBookingPage'
import OwnerMyBookingsPage from '@/pages/owner/OwnerMyBookingsPage'
import OwnerBookingDetailPage from '@/pages/owner/OwnerBookingDetailPage'

// Driver pages
import DriverOnboardingPage from '@/pages/driver/DriverOnboardingPage'
import DriverPendingPage from '@/pages/driver/DriverPendingPage'
import OpenBookingsPage from '@/pages/driver/OpenBookingsPage'
import DriverMyBookingsPage from '@/pages/driver/DriverMyBookingsPage'
import DriverBookingDetailPage from '@/pages/driver/DriverBookingDetailPage'
import EarningsPage from '@/pages/driver/EarningsPage'

// Admin pages
import AdminDashboardPage from '@/pages/admin/AdminDashboardPage'
import PendingDriversPage from '@/pages/admin/PendingDriversPage'
import AdminDriverDetailPage from '@/pages/admin/AdminDriverDetailPage'
import AllBookingsPage from '@/pages/admin/AllBookingsPage'
import FeesAndTaxesPage from '@/pages/admin/FeesAndTaxesPage'
import EscalatedCancellationsPage from '@/pages/admin/EscalatedCancellationsPage'

// Shared pages
import ProfilePage from '@/pages/shared/ProfilePage'
import SettingsPage from '@/pages/shared/SettingsPage'
import RatesAndTermsPage from '@/pages/shared/RatesAndTermsPage'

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
        <Route path="/otp" element={<OTPPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  // Logged in but no user doc yet → role selection / initial profile
  if (!userDoc) {
    return (
      <Routes>
        <Route path="/role" element={<RoleSelectPage />} />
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
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/rates" element={<RatesAndTermsPage />} />
        <Route path="/rates-and-terms" element={<RatesAndTermsPage />} />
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
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/rates" element={<RatesAndTermsPage />} />
          <Route path="/rates-and-terms" element={<RatesAndTermsPage />} />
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
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/rates" element={<RatesAndTermsPage />} />
          <Route path="/rates-and-terms" element={<RatesAndTermsPage />} />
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
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/rates" element={<RatesAndTermsPage />} />
        <Route path="/rates-and-terms" element={<RatesAndTermsPage />} />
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
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/rates" element={<RatesAndTermsPage />} />
      <Route path="/rates-and-terms" element={<RatesAndTermsPage />} />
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
      <AppRoutes />
      <InstallPrompt />
    </BrowserRouter>
  )
}
