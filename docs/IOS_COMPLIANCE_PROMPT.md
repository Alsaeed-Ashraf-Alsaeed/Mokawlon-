# Prompt: iOS build + App Store compliance for Mokawlon

Paste everything below the line into the AI tool, with the repo open.

> **Out of date in part (5 November 2026).** Written for the Firebase build. The
> app is API-only now (owner, 2 November 2026): no `cloud_firestore`,
> `firebase_storage`, `firebase_auth` or App Check. It signs in through the API's
> own one-time code (`backend/api`, `/auth/otp/*`), keeps its session in
> `flutter_secure_storage`, and keeps Firebase for push alone (`firebase_core`,
> `firebase_messaging`). A release build must name the API
> (docs/APPLE_DEPLOY.md). The Firebase bullets below, and section 7's notes on
> Storage and on Firestore's rules, describe that older build.

---

You are working on an existing Flutter app that has shipped on Google Play and
has **never been built for iOS**. Your job is to get it building on a Mac and
through App Store review. Work through the checklist, make the changes, and
tell me exactly what you could not verify.

## The project

- Flutter app, Dart package name `real_state`. Android app id / iOS bundle id:
  `com.mokawlon78.real_state`. Version `1.0.0+19`.
- Arabic, right-to-left, Saudi market. Two roles: customers post construction
  projects, contractors apply to them.
- **The pubspec pins `sdk: '>=2.19.0 <3.0.0'`, so the language version is 2.19.
  Dart 3 features — records, switch expressions, patterns, sealed classes — do
  NOT compile, even though a newer SDK is installed. `flutter analyze` will not
  catch this; only a real build will. Verify with a build, never with analyze.**
- Firebase: `cloud_firestore`, `firebase_core`, `firebase_storage`,
  `firebase_analytics`. **There is no `firebase_auth`.** Identity is a phone
  number kept in `SharedPreferences`; every Firestore request is
  unauthenticated. Do not "fix" this as part of iOS work — it is a separate
  architectural decision.
- Other native-touching plugins: `url_launcher` (`tel:` and `whatsapp://`),
  `image_picker`, `flutter_image_compress`, `shared_preferences`,
  `flutter_phoenix`.
- Sign-in is a phone number plus a one-time code delivered over WhatsApp by a
  third-party HTTP gateway. There is no email, no password, no social login.
- Guest mode exists: the app is browsable without an account.

## What is already in the repo (present, but never compiled or run)

- `ios/Runner/GoogleService-Info.plist`
- `ios/Runner/PrivacyInfo.xcprivacy`
- `ios/Runner/ar.lproj/` and `ios/Runner/en.lproj/`
- `IPHONEOS_DEPLOYMENT_TARGET = 15.0` in `ios/Runner.xcodeproj/project.pbxproj`

Treat all of it as unverified. Check it is correct and actually wired into the
Xcode target, not just sitting on disk.

## Do this

### 1. Make it build
- `flutter clean && flutter pub get && cd ios && pod install`
- `flutter build ios --release --no-codesign`, then a real signed archive.
- Fix whatever breaks: pod versions, deployment target mismatches, missing
  files not added to the Runner target, bitcode/architecture settings.
- Run it on a simulator **and** a physical device. Report anything that renders
  differently from Android, especially RTL layout and Arabic fonts.

### 2. Info.plist — these will get the build rejected or crash on first use
- `NSPhotoLibraryUsageDescription` and `NSCameraUsageDescription` — required by
  `image_picker`. Write them in **Arabic and English**, and say specifically why
  the app needs the photo (to attach photos of a project or product). Generic
  strings get rejected.
- `LSApplicationQueriesSchemes` must list `whatsapp` and `tel`, or
  `canLaunchUrl` silently returns false on iOS and the contact buttons look
  broken.
- `ITSAppUsesNonExemptEncryption` — set it so the upload stops asking.
- `CFBundleDisplayName` in Arabic; confirm `CFBundleLocalizations` /
  `InfoPlist.strings` in `ar.lproj` actually apply.
- Confirm the app is portrait-only if that is the intent, and that the launch
  screen is not the default Flutter one.

### 3. Privacy manifest (`PrivacyInfo.xcprivacy`)
Verify it declares every required-reason API actually used:
- `NSPrivacyAccessedAPICategoryUserDefaults` — `shared_preferences` uses it.
  Reason code `CA92.1`.
- `NSPrivacyAccessedAPICategoryFileTimestamp` and `...DiskSpace` if any plugin
  touches them.
- Declare data collection honestly: phone number, name, city, photos,
  approximate usage analytics. Match this to the App Store privacy questionnaire
  answers, because Apple cross-checks them.
- Confirm the Firebase and other pods ship their own privacy manifests and
  signatures at the versions pinned here.

### 4. Guideline 1.2 — user-generated content. **This is the most likely
rejection.** The app has UGC: project posts, product listings, profile text,
comments and ratings, and one-to-one chat. Apple requires all four of:
  1. A method to **filter objectionable content** before it appears.
  2. A way for users to **report** content, with a documented response time.
  3. A way to **block abusive users**.
  4. Published contact information for the developer.
None of these exist today. Implement report and block at minimum, plus an
in-app EULA/terms acceptance. Do not skip this — it is the standard reason
marketplace apps with chat get rejected.

### 5. Guideline 5.1.1(v) — account deletion
The app already deletes accounts from the profile page. Verify it fully removes
the user's data, is reachable without contacting support, and works on iOS.

### 6. Review notes and demo accounts
Reviewers cannot receive a WhatsApp code. Two demo accounts accept the fixed
a fixed code instead — `+201555767011` (contractor) and `+201555767012`
(customer) — one for each account type the app has. Put both in the App Store
Connect review notes with exact steps: choose +20 (Egypt), type the subscriber
number, tap تسجيل الدخول, type the fixed code, tap تأكيد. The code itself lives
in `backend/functions/.env` (`DEMO_ACCOUNTS`) and must not be written into a tracked
file. Also state that the app is
Arabic and serves the Saudi construction market.

Both accounts sign in through the ordinary authenticated path — the fixed code
is honoured by `verifyOtp`, which still mints the Firebase session. Do **not**
reintroduce a client-side skip of the code screen: that is what caused the
2 September 2026 rejection, because skipping verification also skips the session
and leaves the reviewer with an app that can read everything and write nothing.

### 7. Things you will notice that are NOT iOS bugs — do not chase them
- **Every image is broken.** Firebase Storage returns HTTP 402 because the
  project's billing account is closed. Nothing in the app causes this.
- **Sign-up may fail.** The WhatsApp OTP gateway is currently returning an HTTP
  200 with a PHP stack trace (`BulkController.php` line 117). Third-party fault.
- Firestore has no security rules deployed yet; `firestore.rules` exists in the
  repo but has deliberately not been deployed.

## What to report back
1. Does it build and run on device — yes or no, with the actual errors.
2. Every Info.plist / privacy manifest key you added, and why.
3. What you implemented for Guideline 1.2, and what still needs a human.
4. Anything you changed in shared Dart code, and confirmation it still builds
   for Android (`flutter build apk --debug`) — do not break the shipping
   Android app to fix iOS.
