# App Store Connect — review notes and submission checklist

Everything in this file is submission metadata, not code. Paste the fenced
blocks into App Store Connect as marked; work the checklist at the bottom
before pressing "Submit for Review".

App: **مقاولون (Mokawlon)** · bundle id `com.mokawlon78.mokawlon` · team `93R4RNFHX5`

---

## 1. App Review Information → Notes

Paste verbatim into the "Notes" field:

```
The app is in Arabic (right-to-left) and serves the Saudi construction market.
It connects two roles: customers who post construction projects, and
contractors who apply to them. Browsing works without an account; posting,
applying and messaging require sign-in.

HOW TO SIGN IN (no SMS or email is involved)

Sign-in is a phone number plus a one-time code delivered over WhatsApp, so a
reviewer cannot receive a real code. Use the review bypass account below, which
skips code verification entirely:

  Phone number: +201555767011

  1. Launch the app and choose either role on the welcome screen
     ("عميل" = customer, or "مقاول" = contractor).
  2. Enter +201555767011 in the phone field.
  3. Tap تسجيل الدخول (Sign in).
  4. On the code screen, tap تأكيد (Confirm) WITHOUT typing anything.
     The code field is ignored for this number.

You are now signed in and every feature is reachable.

WHERE TO FIND THE MODERATION FEATURES (Guideline 1.2)

  - Report / block: the ⋮ button in the top-right of any contractor profile
    ("ملف المقاول") and of any chat conversation. It offers
    "الإبلاغ عن..." (report) and "حظر هذا الحساب" (block).
  - Reports are reviewed within 24 hours; offending content is removed and the
    responsible account is suspended. This commitment is shown to the user
    inside the report form itself.
  - Blocked accounts are managed under حسابي (Profile) → "الحسابات المحظورة",
    where any block can be undone.
  - The usage agreement (EULA) must be accepted with a checkbox before an
    account can be created; its full text is shown in-app on the sign-up screen.

ACCOUNT DELETION (Guideline 5.1.1(v))

  حسابي (Profile) → "حذف الحساب" → confirm. No support contact is required.
  This deletes the account document and all of its data.

KNOWN ISSUES THAT ARE NOT APP DEFECTS

  - Images may not load. The Firebase Storage billing account for this project
    is currently closed and Storage returns HTTP 402 for every object. The app
    handles this gracefully (placeholder art); it is a billing state, not a
    client bug.
  - New sign-ups may fail to receive a WhatsApp code. The third-party OTP
    gateway is currently returning errors. The bypass account above is
    unaffected — it never contacts the gateway.
```

## 2. App Review Information → Contact

Guideline 1.2 requires published developer contact information. Fill in a
monitored phone and email — the same address must also appear on the app's
support URL page.

## 3. Encryption

`ITSAppUsesNonExemptEncryption` is set to `false` in `Info.plist`, so App Store
Connect will not ask at upload. The app uses only HTTPS, which is exempt.

## 4. App Privacy questionnaire

Apple cross-checks these answers against `ios/Runner/PrivacyInfo.xcprivacy`.
Answer exactly this, or the two will disagree:

| Data type | Collected | Linked to user | Used for tracking | Purpose |
|---|---|---|---|---|
| Phone Number | Yes | Yes | No | App Functionality |
| Name | Yes | Yes | No | App Functionality |
| Coarse Location (city) | Yes | Yes | No | App Functionality |
| Photos or Videos | Yes | Yes | No | App Functionality |
| Other User Content | Yes | Yes | No | App Functionality |
| Device ID | Yes | Yes | No | App Functionality, Analytics |
| Crash Data | Yes | Yes | No | Analytics |
| Performance Data | Yes | Yes | No | Analytics |
| Product Interaction | Yes | Yes | No | Analytics |

"Coarse Location" is the city users type into their profile and listings — the
app requests no location permission and never reads Core Location. "Device ID"
is the FCM push token and the Firebase Analytics app instance id.

## 5. Age rating

The app carries user-generated content and one-to-one chat. Answer the
questionnaire honestly on the "user-generated content" question; expect 17+
unless the moderation answers move it.

---

## Pre-submission checklist

These cannot be done from the repository and must be done by a human with
access to the Apple Developer account and the Firebase console.

- [ ] **Upgrade `firebase_messaging` (currently 14.7.10) — it does not support
      Flutter's UIScene lifecycle.** `getInitialMessage()` never completes on
      iOS: the plugin only sets its `_initialNotificationGathered` flag from a
      `UIApplicationDidFinishLaunchingNotification` observer, and Flutter now
      registers plugins from `didInitializeImplicitFlutterEngine`, which runs
      after that notification has already fired. Unfixed, this hung the app on
      the launch image forever — it never reached `runApp`. `main.dart` now
      bounds the call with a 5-second timeout so the app always starts, but
      that trades away handling a notification *tap that launched the app*.
      A version of the plugin with UIScene support restores it properly.
- [ ] **Enable Push Notifications on the App ID.** `Runner.entitlements` now
      declares `aps-environment`, but the capability must also be switched on
      for `com.mokawlon78.mokawlon` in the developer portal, and an APNs key
      uploaded to Firebase (Project settings → Cloud Messaging). Without both,
      the entitlement signs fine and no push is ever delivered.
- [ ] **Re-enable Firebase Storage billing**, or every image in the app stays
      broken for reviewers and users alike.
- [ ] **Fix or replace the WhatsApp OTP gateway.** Nobody but the bypass
      account can currently create an account.
- [ ] **Deploy `firestore.rules`.** The database is currently world-writable.
      `firebase deploy --only firestore:rules`. This is the single largest
      risk in the project and is unrelated to iOS.
- [ ] **Rotate the FCM server key** committed at `lib/data.dart:298`. It is a
      legacy Cloud Messaging credential shipped inside the app binary; anyone
      who extracts it can push notifications to every user. Delete it from the
      client and send only from the Cloud Function.
- [ ] **Set up moderator triage for the `reports` collection.** The app writes
      reports; nothing reads them yet. The 24-hour commitment stated in the
      report form and in the review notes above has to be real — Apple has
      rejected apps for promising a response time with no process behind it.
- [ ] **Publish a support page** carrying developer contact information, and
      set it as the app's Support URL.
- [ ] Upload a signed archive and confirm the build validates.
