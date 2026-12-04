import { Capacitor } from '@capacitor/core'

/** True inside the Google Play / App Store app (Capacitor), false in a browser or the PWA. */
export const isNativeApp: boolean = Capacitor.isNativePlatform()

/** 'android' | 'ios' inside the native app, 'web' otherwise. */
export const nativePlatform = Capacitor.getPlatform() as 'android' | 'ios' | 'web'
