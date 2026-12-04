import type { CapacitorConfig } from '@capacitor/cli'

// Native (Google Play / App Store) shell around the same React app.
// Build the web bundle with `npm run build:native` (no service worker, production backend),
// then `npx cap sync`.
const config: CapacitorConfig = {
  // Permanent store identity: cannot be changed after the first upload to either store.
  appId: 'in.actdrive.app',
  appName: 'ActDrive',
  webDir: 'dist',
  android: {
    // Release builds must not allow remote WebView debugging or mixed content.
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'never',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      launchAutoHide: true,
      backgroundColor: '#e5eee3',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
}

export default config
