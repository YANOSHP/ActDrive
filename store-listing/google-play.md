# Google Play listing — ActDrive

Replace `<your-domain>` with the production web address (the Vercel domain).

## Store listing

| Field | Value |
|---|---|
| App name (30) | ActDrive: Book a Driver |
| Short description (80) | Hire a verified professional driver for your own car, or drive and earn. |
| Category | Travel & Local |
| Tags | Ride, Travel, Transportation |
| Contact email | (your support email; shown publicly) |
| Website | https://`<your-domain>` |
| Privacy policy | https://`<your-domain>`/privacy |
| App icon | `store-listing/graphics/play-icon-512.png` |
| Feature graphic | `store-listing/graphics/play-feature-graphic-1024x500.png` |
| Phone screenshots | 2–8 portrait screenshots (1080×1920 or larger). Suggested: login, owner booking form with map, booking detail with driver live location, driver open-rides list, driver ride screen with OTP, earnings. |

### Full description (4000)

ActDrive connects car owners with verified professional drivers who drive *your* car.

FOR CAR OWNERS
• Book a driver for a one-way trip, round trip or a full day, now or scheduled.
• Pick the exact pickup point on the map or search any address or PIN code in India.
• See the fare breakdown before you book: driver fare, platform fee and taxes.
• Track your car live on the map once the trip starts.
• Start and end every trip with a one-time code, so only your assigned driver can drive.
• Get notified when a driver accepts, arrives and completes the trip.

FOR DRIVERS
• Sign up with your licence and ID; our team verifies every driver.
• Get alerts for new ride requests in your city and accept the ones that suit you.
• Navigate to the pickup, start the ride with the owner's code, and share your location during the trip.
• Track your earnings and platform-fee wallet in the app.

SAFE AND PRIVATE
• Exact addresses and phone numbers are shared only with the driver assigned to your booking.
• Drivers' location is shared only during an active ride.
• Delete your account any time from Settings.

## App content declarations

**Privacy policy:** https://`<your-domain>`/privacy

**Ads:** No, the app contains no ads.

**App access:** "All or some functionality is restricted". Add two sets of credentials:
- Car owner: phone `<owner test number>`, OTP `<fixed code>`. Steps: open the app, enter the number, enter the code.
- Driver (already approved): phone `<driver test number>`, OTP `<fixed code>`. Open rides appear under "Open rides" (keep one test booking open in production).

**Content rating (IARC questionnaire):** Category "Utility, productivity, communication or other". Answer No to violence, sexual content, language, controlled substances and gambling. Users interact and share location: **Yes** (owners and drivers exchange contact details and live location for a booked trip). Expected rating: 3+ / Everyone, with "Users interact" and "Shares location".

**Target audience:** 18 and over only. The app is not designed for children.

**News app:** No. **COVID-19 contact tracing:** No. **Government app:** No. **Financial features:** None of the listed ones; the app does not offer loans, payments processing or banking.

**Health:** No.

### Foreground service declaration (Play Console → App content → Foreground service permissions)

- Permission: `FOREGROUND_SERVICE_LOCATION`
- Task type: **Location sharing / navigation**: user-initiated, user-visible.
- Description: *"While a driver has an active, accepted ride, the app shares the driver's location with the car owner so the owner can follow the trip, and so pickup arrival and drop-off can be verified. The driver starts this by accepting and starting the ride in the app. A persistent notification ("ActDrive ride in progress") is shown the whole time, and tracking stops automatically when the ride ends or is cancelled."*
- Video: a 30-second screen recording of a driver starting a ride, pressing Home (notification visible), then completing the ride (notification disappears). Upload it unlisted to YouTube and paste the link.

The app does **not** request `ACCESS_BACKGROUND_LOCATION`, so the separate background-location declaration does not apply.

### Data safety form

Data is encrypted in transit: **Yes**. Users can request deletion: **Yes**, in the app (Settings → Privacy) and at https://`<your-domain>`/delete-account.
No data is sold or used for advertising. Nothing is "shared" with third parties in Play's sense: service providers (Supabase, SMS provider, Firebase/Apple push) process data on our behalf, and the driver/owner exchange is user-initiated and expected.

| Data type | Collected | Required? | Purposes |
|---|---|---|---|
| Location → Precise location | Yes | Required for drivers, optional for owners | App functionality, Fraud prevention/security |
| Location → Approximate location | Yes | Same | App functionality |
| Personal info → Name | Yes | Required | App functionality, Account management |
| Personal info → Phone number | Yes | Required | App functionality, Account management |
| Personal info → Address | Yes | Required (owners' pickup/drop) | App functionality |
| Personal info → Email address | Yes | Optional | Account management |
| Personal info → Other info (GST no., licence and ID numbers) | Yes | Required for drivers | App functionality, Fraud prevention |
| Photos and videos → Photos | Yes | Required for drivers | App functionality, Fraud prevention (identity verification) |
| Financial info → Purchase history | Yes | Required | App functionality (fares, fees, wallet) |
| Financial info → Other financial info (driver UPI ID) | Yes | Optional | App functionality |
| App activity → Other user-generated content (support tickets) | Yes | Optional | Customer support |
| Device or other IDs (push notification token) | Yes | Optional | App functionality |

Everything is "processed ephemerally: No", "Collected: Yes", "Shared: No".

### Account deletion (Data safety → Data deletion)
- Delete account URL: https://`<your-domain>`/delete-account
- In-app path: Settings → Privacy & DPDP Act → Delete Account & Erase Personal Data.

## Release steps

1. Play Console → Create app (name ActDrive, default language English (India), App, Free).
2. Complete every "App content" item above, plus Store listing and Store settings.
3. Setup → App signing: keep **Play App Signing** (default). Upload the first AAB; Play keeps the app signing key. The upload key is in `D:\ActDriveKeys` (back it up).
4. Testing → Internal testing → Create release → upload `app-release.aab` → add testers → test on real phones.
5. **Personal developer accounts created after Nov 2023:** run a Closed test with at least 12 testers for 14 days before you can apply for Production. Organisation accounts skip this.
6. Production → Create release → countries: India → Review and roll out. First review usually takes 1–7 days.
