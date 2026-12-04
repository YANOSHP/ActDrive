# App Store listing: ActDrive (iPhone)

Replace `<your-domain>` with the production web address.

## App information

| Field | Value |
|---|---|
| Name (30) | ActDrive: Book a Driver |
| Subtitle (30) | Your car. A verified driver. |
| Bundle ID | in.actdrive.app |
| SKU | actdrive-ios-1 |
| Primary category | Travel |
| Secondary category | Navigation |
| Age rating | Complete the questionnaire: no objectionable content, no unrestricted web access, no gambling. Users can contact each other (owner ↔ driver). The app is meant for adults; say "18+ only" in the description. |
| Privacy policy URL | https://`<your-domain>`/privacy |
| Support URL | https://`<your-domain>`/support |
| Price | Free |
| Availability | India |
| Devices | iPhone only (iPad runs it in compatibility mode; no iPad screenshots needed) |
| Screenshots | 6.9" iPhone (1320×2868 or 1290×2796), 3–10 images. Same screens as the Play listing. |
| App icon | Built into the app (from `assets/icon-only.png`); `store-listing/graphics/appstore-icon-1024.png` if asked |

**Promotional text (170):** Book a professional driver for your own car in minutes: live trip tracking, OTP-secured start and end, and transparent fares.

**Keywords (100):** driver,hire driver,car driver,acting driver,chauffeur,driver on demand,outstation,valet,trip

**Description:** use the Play Store full description from `google-play.md`.

## App Privacy ("nutrition label")

Tracking: **No**. The app does not track users across other companies' apps or websites.

| Data type | Linked to user | Used for |
|---|---|---|
| Contact Info → Name | Yes | App Functionality |
| Contact Info → Phone Number | Yes | App Functionality |
| Contact Info → Email Address | Yes | App Functionality |
| Contact Info → Physical Address | Yes | App Functionality |
| Location → Precise Location | Yes | App Functionality |
| User Content → Photos or Videos | Yes | App Functionality (driver verification) |
| User Content → Customer Support | Yes | App Functionality |
| Identifiers → User ID | Yes | App Functionality |
| Identifiers → Device ID (push token) | Yes | App Functionality |
| Purchases → Purchase History | Yes | App Functionality |
| Financial Info → Other Financial Info (UPI ID) | Yes | App Functionality |
| Sensitive Info (government ID numbers on driver documents) | Yes | App Functionality |

## App Review information

**Sign-in required:** Yes. Provide:
- Car owner: phone `<owner test number>`, code `<fixed OTP>`
- Approved driver: phone `<driver test number>`, code `<fixed OTP>`

**Notes for the reviewer** (paste and adjust):

> ActDrive connects car owners with verified professional drivers who drive the owner's own car (a physical, real-world service in India).
>
> To review as a car owner: sign in with the owner number, then tap "Book a driver", pick a pickup point on the map and submit.
> To review as a driver: sign in with the driver number. Open rides are listed on the home screen; open one to see the details. Location permission is required for drivers. It shows nearby rides and verifies arrival at the pickup point.
>
> Background location: only during an active, accepted ride, so that the car owner can follow their own car live. It starts when the driver starts the ride and stops when the ride ends; iOS shows the blue location indicator throughout.
>
> Push notifications: drivers are alerted to new ride requests; owners get booking status updates.
>
> Payments: fares are for a physical service (driving) and are settled between the owner and the driver in cash or UPI outside the app, so in-app purchase does not apply (guideline 3.1.3(e)/3.1.5(a)). The app sells no digital content.
>
> Account deletion: Settings → Privacy & DPDP Act → Delete Account & Erase Personal Data.

## Release steps

1. App Store Connect → Apps → + New App (iOS, name, English (India), bundle ID `in.actdrive.app`, SKU).
2. In the Apple Developer portal → Identifiers → `in.actdrive.app`: enable **Push Notifications**. Keys → create an **APNs key** (.p8), and save its Key ID and your Team ID for the push secrets.
3. Users and Access → Integrations → App Store Connect API → generate a key (role App Manager) for the GitHub build workflow.
4. Add the GitHub secrets listed in `.github/workflows/ios-testflight.yml`, then run the workflow. The build appears in TestFlight after about 15 minutes of processing.
5. TestFlight → install on a real iPhone, test owner and driver flows (location prompt, ride in background, notifications, delete account).
6. Fill in the listing, App Privacy and App Review information above → Add the build → Submit for Review. First review usually takes 1–3 days.
