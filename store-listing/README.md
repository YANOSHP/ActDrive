# ActDrive: store launch checklist

ActDrive is one app for car owners, drivers and admins. It is shipped to Google Play and the App Store as a Capacitor app: the same React code, packaged with native location, background ride tracking and native push.

- Listing text, Data safety and App Privacy answers: `google-play.md`, `app-store.md`
- Store graphics: `graphics/`
- App icon and splash sources: `../assets/` (made from the logo with the AI watermark cropped out and the car-badge emblem removed)

## Done in the code

- [x] In-app account deletion (server function `delete_my_account`) plus a public page at `/delete-account`
- [x] Privacy policy updated: location (including background during rides), sharing, retention, deletion, push, contact
- [x] Native shell: `android/`, `ios/`, `capacitor.config.ts`. App id `in.actdrive.app` (permanent after the first upload).
- [x] Native location (the app's own permission, Android "turn on location" dialog, "Open settings" when blocked)
- [x] Ride tracking continues in the background during an active ride:
  - Android uses a foreground service with a notification, and does not request `ACCESS_BACKGROUND_LOCATION`.
  - iOS uses the location background mode.
- [x] Native push:
  - Android via FCM, iOS via APNs.
  - Tokens are stored in the `native_push_tokens` table, and the `send-push` function sends to the web and both apps.
- [x] Permissions limited to what is used:
  - Android: location, foreground service (location), notifications.
  - iOS: location strings, camera and photo strings for driver documents.
- [x] Service worker and "Add to Home Screen" prompts are disabled inside the store app.
- [x] Release signing: upload key in `D:\ActDriveKeys\` (git-ignored). The signed `.aab` build was verified on this PC.
- [x] Cloud builds: `.github/workflows/ios-testflight.yml` (Mac build and TestFlight upload) and `android-release.yml`

## Your steps, in order

| # | Step | Cost | Time |
|---|---|---|---|
| 1 | Back up `D:\ActDriveKeys\` (upload key and passwords) to a password manager or secure drive. Losing it means a key reset with Google support. | free | 5 min |
| 2 | ~~Decide on the "Full Payment: Pay in app" option.~~ **Done:** it was removed; commissions are paid by UPI straight to your bank account (no in-app purchase, no gateway). | — | — |
| 3 | Get a **D-U-N-S number** for the company (needed for organisation accounts on both stores). | free | 1–3 weeks |
| 4 | **Google Play Console**, organisation account. Includes identity and D-U-N-S verification. | **US$25 once** | 2–7 days |
| 5 | **Apple Developer Program**, organisation. | **US$99 / year** (about ₹8,700) | 2–14 days |
| 6 | **Firebase** project → add Android app `in.actdrive.app` → download `google-services.json` into `android/app/`. Project settings → Service accounts → generate a key, then set it as the Supabase secret `FCM_SERVICE_ACCOUNT`. | free | 20 min |
| 7 | Apple: create an APNs key and enable Push for `in.actdrive.app`. Set the Supabase secrets `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID=in.actdrive.app` and `APNS_PRODUCTION=true`. | free | 20 min |
| 8 | ~~Production database migrations and `send-push`.~~ **Done 2026-12-07:** all migrations are on prod (schema matches dev) and `send-push` is current. | — | — |
| 9 | Supabase prod → Authentication → Phone → **test phone numbers**: add an owner and a driver number, each with a fixed OTP, for store reviewers. Register the driver in the app and approve them in Admin. Keep one open test booking. | free | 30 min |
| 10 | ~~Create `.env.native.local`.~~ **Done 2026-12-07** with the production values. | — | — |
| 11 | Android build (a signed `versionCode 2` bundle was built on 2026-12-07; rebuild after adding `google-services.json`): `npm run cap:sync`, then `cd android` and `gradle bundleRelease` (see "Building on this PC"). Upload `android/app/build/outputs/bundle/release/app-release.aab` to Internal testing. | free | 10 min |
| 12 | iOS build: add the GitHub secrets, then run **Actions → iOS → TestFlight**. | free (GitHub's monthly Mac minutes) | 30 min |
| 13 | Test on real phones (see test plan), then take screenshots. | — | 1–2 days |
| 14 | Fill in the listings and submit. Play review takes 1–7 days; Apple 1–3 days. | — | — |

Use a personal account instead of an organisation one only if you must. It still costs US$25, but Play then requires a **closed test with 12 testers for 14 days** before production, and the store shows your personal name as the developer.

## Building on this PC

The JDK and Android SDK are installed in `D:\dev-tools` (portable; nothing in Program Files).

```powershell
$env:JAVA_HOME="D:\dev-tools\jdk-21.0.13.1+2"; $env:GRADLE_USER_HOME="D:\dev-tools\gradle-home"
npm run cap:sync
cd android; D:\dev-tools\gradle-9.8.2\bin\gradle.bat bundleRelease -PversionCode=2
```

Every upload to Play needs a higher `versionCode`. Change `versionName` in `android/app/build.gradle` and `MARKETING_VERSION` in Xcode (via `ios/App/App.xcodeproj`) when the visible version changes.

## Test plan (real devices, before submitting)

- Owner: sign in → book with a map pin → receive notifications for accept, arrive and complete, with the app closed.
- Driver:
  - Fresh install → location prompt → deny → "Open settings" → allow → back in the app.
  - GPS off → "Turn on location" dialog.
  - Accept a ride → start the ride → press Home and lock the phone for 5 minutes. The owner's map keeps moving, and the Android notification "ActDrive ride in progress" shows.
  - End the ride → the notification disappears.
- Ride alert push with the app killed (Android and iPhone).
- Settings → Delete account, both with an upcoming ride (refused) and without one (account gone, cannot sign in with the old session).
- Back button, keyboard, and safe areas (notch and gesture bar) on every main screen.

## Approval risks and how they're handled

| Risk | Store | Status |
|---|---|---|
| "Pay ₹X in app" (Full Payment) with no payment actually taken; the driver screen says "Customer paid full amount online" | both | **Open: your decision (step 2).** Reviewers treat non-working payment as incomplete or misleading. Physical services don't need Apple/Google billing, so a gateway such as Razorpay is allowed. |
| Car brand emblem in the logo | both | The emblem is removed from the store icons. The original `public/images/actdrive-logo.jpg` (web) still shows the hood star and an AI watermark, so replace it. |
| 4.2 Minimum functionality ("just a website") | Apple | Native location, background tracking during rides, native push and native permission flows are in place. Mention them in the review notes. |
| Background location | both | Android: foreground service only, plus the foreground-service declaration and video. iOS: "While Using" plus the background mode, with purpose strings. |
| Account deletion | both | In the app, plus the web page. |
| Reviewer can't sign in (OTP) | both | Test numbers with a fixed OTP (step 9). |
| Driver documents (ID) | both | Declared in Data safety and App Privacy; private storage; deleted with the account. |
| Sign in with Apple | Apple | Not required: the app only offers phone-number sign-in, no third-party logins. |
