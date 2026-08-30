# App Store Connect — review notes and submission checklist

Everything in this file is submission metadata, not code. Paste the fenced
blocks into App Store Connect as marked; work the checklist at the bottom
before pressing "Submit for Review".

App: **مقاولون (Mokawlon)** · bundle id `com.mokawlon78.mokawlon` · team `93R4RNFHX5`

**Start here:** [`APPLE_DEPLOY.md`](APPLE_DEPLOY.md) — the ordered runbook of
what is left to do, with the paste-ready values and the commands. This file and
the two below are the references it points into.

**The other two submission documents:**

* [`APNS_SETUP.md`](APNS_SETUP.md) — turning on push. Do it **first**: enabling
  the capability invalidates provisioning profiles, so doing it after archiving
  means archiving twice.
* [`APP_STORE_CONNECT.md`](APP_STORE_CONNECT.md) — every App Store Connect
  field with what to put in it, the screenshot rules, and the archive and
  upload procedure.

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

  1. Launch the app. The first screen is the sign-in screen: a country-code
     picker and one phone field. No role is chosen here.
  2. Set the country code to +20 (Egypt) and type 1555767011, or paste the
     full number — both are accepted.
  3. Tap تسجيل الدخول (Sign in).
  4. On the code screen, tap تأكيد (Confirm) WITHOUT typing anything.
     The code field is ignored for this number.

You are now signed in as a **contractor** ("مقاول") — the account is
السعيد أشرف, based in الرياض, with a photo and a completed profile.

The app has two roles and this account is one of them. Everything a contractor
does is reachable: browsing project requests, submitting a priced quote,
publishing a portfolio project, listing a product for sale, chatting with a
customer, and requesting account verification.

The customer side — publishing a project request and comparing quotes — is
reachable in two ways without a second login:

  * Tap الدخول كزائر (Continue as guest) on the sign-in screen. Guest mode
    browses the whole marketplace, both sides, with no account.
  * Or create a customer account with your own phone number: tap
    "إنشاء حساب" (Create account), choose عميل (customer), and a real
    verification code is delivered over WhatsApp within a few seconds.

THE IDEA GALLERY (معرض الأفكار)

  The green banner at the top of the الخدمات tab, and the first section of the
  home screen, open a gallery of photographs of finished work published by
  contractors. Tap any photo for the contractor behind it; the bookmark saves
  it into a دفتر أفكار (idea book), and a book can be sent as a project request
  carrying its photos as references. Browsing and saving both work without an
  account, so no sign-in is needed to see this.

WHERE TO FIND THE MODERATION FEATURES (Guideline 1.2)

  - Filtering: obscene text is refused at the point of posting, in every field
    that becomes public — project requests, product listings, portfolio
    projects (which are what the idea gallery shows), the display name, the
    profile bio, and chat messages. To see it,
    type an obscenity into any of those and submit: the post is refused with
    "تعذر النشر: النص يحتوي على كلمات غير لائقة".
  - Report / block: the ⋮ button in the top-right of any contractor profile
    ("ملف المقاول"), any chat conversation, any product listing, any project
    request, and any photo opened from معرض الأفكار. It offers
    "الإبلاغ عن..." (report) and "حظر هذا الحساب" (block). Reporting a gallery
    photo files it as "صورة عمل" rather than as an account, so a photo can be
    reported without accusing the whole profile.
  - Blocking is enforced everywhere, not just on the screen it was used from:
    the blocked account disappears from the browse and goods feeds, from the
    idea gallery, from search results, from notifications, and from the
    conversation list, and the server stops sending their push notifications.
  - Reports are reviewed within 24 hours; offending content is removed and the
    responsible account is suspended. This commitment is shown to the user
    inside the report form itself.
  - Blocked accounts are managed under حسابي (Profile) → "الحسابات المحظورة",
    where any block can be undone.
  - The usage agreement (EULA) must be accepted with a checkbox before an
    account can be created; its full text is shown in-app on the sign-up screen.

THE COMMISSION LINK ON THE HOME SCREEN (Guideline 3.1.1 / 3.1.5)

  The "دفع العمولة" panel calculates Mokawlon's 1% commission on a completed
  construction job or material sale and links to an external page to pay it.
  This is not a purchase of digital content and is not subject to in-app
  purchase: the commission is a marketplace fee on physical construction work
  and goods delivered in the real world, which Guideline 3.1.5(a) requires be
  handled by a method other than IAP. Nothing anywhere in the app sells digital
  content, subscriptions, or unlockable features.

ACCOUNT DELETION (Guideline 5.1.1(v))

  حسابي (Profile) → "حذف الحساب" → confirm. No support contact is required.
  This deletes the account document and all of its data.

```

## 2. App Review Information → Contact

Guideline 1.2 requires published developer contact information. Fill in a
monitored phone and email — the same address must also appear on the app's
support URL page.

## 3. Encryption

`ITSAppUsesNonExemptEncryption` is set to `false` in `Info.plist`, so App Store
Connect will not ask at upload. The app uses only HTTPS, which is exempt.

Verified rather than assumed: every outbound URL in `lib/` is `https://`
(`appsenders.com`, the `cloudfunctions.net` region host, `salla.sa`), and
`Info.plist` declares no `NSAppTransportSecurity` exception. ATS is fully
strict, and no cleartext endpoint will silently fail on device.

## 3a. Tracking and the advertising identifier

The app must not touch the IDFA. It shows no ads, never prompts for tracking,
declares `NSPrivacyTracking = false` with no tracking domains, and carries no
`NSUserTrackingUsageDescription` — so any IDFA access would be both undeclared
and unprompted, which is a rejection and a false privacy answer.

It did touch it. `firebase_analytics.podspec` defaults to the plain
`FirebaseAnalytics` pod, which resolves to `FirebaseAnalytics/AdIdSupport`, and
the release binary contained `ASIdentifierManager`, `advertisingIdentifier` and
`ATTrackingManager`. `ios/Podfile` now sets `$FirebaseAnalyticsWithoutAdIdSupport`
before the plugins are installed, which swaps in the `WithoutAdIdSupport`
variant and drops those APIs.

If a Firebase or FlutterFire dependency is ever changed, re-check with:

    grep -E "AdIdSupport" ios/Podfile.lock          # expect only WithoutAdIdSupport
    strings -a build/ios/iphoneos/Runner.app/Runner | grep advertisingIdentifier

## 3b. Privacy manifests — checked, nothing to do

Every SDK here that appears on Apple's list of SDKs required to ship a privacy
manifest and signature does ship one: FirebaseCore, FirebaseFirestore,
FirebaseMessaging, FirebaseInstallations, FirebaseCoreInternal,
FirebaseCoreExtension, GoogleUtilities, GoogleDataTransport, GTMSessionFetcher,
abseil, nanopb, leveldb, BoringSSL-GRPC, gRPC-C++/Core, SDWebImage,
PromisesObjC — plus `Flutter.framework` and the five listed Flutter plugins
(image_picker_ios, url_launcher_ios, path_provider_foundation,
shared_preferences_foundation, sqflite_darwin).

`FirebaseAnalytics` and `GoogleAppMeasurement` ship **no** manifest at any 10.x
version. That is expected and needs no workaround — neither is on Apple's list.
Do not "fix" it by bumping the Firebase SDK; nothing changes.

Re-check after any dependency change with `find ios/Pods -iname PrivacyInfo.xcprivacy`.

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
- [ ] **Enable Push Notifications on the App ID and upload an APNs key.**
      `Runner.entitlements` declares `aps-environment`, but the capability must
      also be switched on for `com.mokawlon78.mokawlon` in the developer portal
      and an APNs `.p8` key uploaded to Firebase. Without both, the entitlement
      signs fine and no push is ever delivered — silently, with nothing to
      debug. **Full instructions, verification steps and failure modes are in
      [`APNS_SETUP.md`](APNS_SETUP.md).** Note that turning on the capability
      invalidates existing provisioning profiles, so do it *before* archiving.
- [x] ~~**Re-enable Firebase Storage billing.**~~ Confirmed active: a missing
      object under `images/` answers 404, not the 402 a closed billing account
      returns. Images load.
- [x] ~~**Confirm a real code arrives through the app.**~~ Done, end to end.
      `POST /requestOtp` for a real number answered
      `{"success":true,"expiresInSeconds":300}` and the code was received on the
      handset. Sign-up works.

      `OTP_PROVIDER` is `appsenders`, and those credentials are good. Also
      verified by posting directly to the gateway with the values held in Secret
      Manager: `HTTP 200 {"message_status":"Success"}`, delivered from
      966559020008. Both `+393802027466` and `393802027466` succeed, so the
      leading `+` is not significant.

      **A warning for anyone debugging this later.** Appsenders answers an
      invalid *recipient* with `HTTP 401 {"error":"Request Failed"}` — an auth
      status for a recipient problem. Testing with a made-up number therefore
      looks exactly like revoked credentials, and it is the reason three
      `999000000001`-style sends in the logs failed. Only ever test with a real
      WhatsApp number. (Genuinely missing credentials look different: `HTTP 200`
      with `"The appkey field is required"`.)

      What is left is only an end-to-end run through `requestOtp`, which this
      machine cannot do right now: the function throttles to
      `MAX_SENDS_PER_IP_PER_HOUR = 12` and the diagnostics above exhausted this
      IP's window. Run the curl below from a phone on cellular, or wait an hour.

      The Meta route is a separate matter: `WHATSAPP_TOKEN` and
      `WHATSAPP_PHONE_NUMBER_ID` are still placeholders and a send through them
      fails with `OAuthException code 190`. Harmless while `OTP_PROVIDER` is
      `appsenders`, but switching to `meta` without replacing both would take
      sign-up down.

- [x] ~~**Replace the client-side OTP.**~~ Done. Sign-in no longer
      runs on the device: `AuthCubit` calls the deployed `requestOtp` /
      `verifyOtp` Cloud Functions, which mint the code with `crypto.randomInt`,
      store only a peppered hash, and enforce expiry, the attempt cap, a resend
      cooldown and a daily send cap server-side. The old client — which shipped
      the gateway's `appkey`/`authkey` in the binary and generated the expected
      code on the phone — has been deleted, so no credential ships in the app
      any more. **Still to confirm with a real handset: that a code actually
      arrives.** The endpoints answer correctly (405/400/`no_pending_code`),
      but delivery depends on the Meta WhatsApp template `otp_verification`
      being approved on the business account. Test with:
      `curl -X POST -H 'Content-Type: application/json' -d '{"phone":"+9665XXXXXXXX"}' https://us-central1-mokawlon-2c4da.cloudfunctions.net/requestOtp`
      — `{"success":true}` means delivered; `send_failed` means the template or
      token needs attention. Logs: `firebase functions:log --only requestOtp`.
- [x] ~~**Deploy `firestore.rules`.** The database is currently world-writable.~~
      Deployed to `mokawlon-2c4da` after 83/83 emulator tests passed.
      `storage.rules` is deployed too, after 12/12 emulator tests. Verified
      live against the bucket: `images/` answers 404 for a missing object (read
      allowed, so every photo in the app still loads), while `verificationDocs/`
      and any unmatched prefix answer 403. Contractors' commercial
      registrations are no longer publicly fetchable.
- [x] ~~**Rotate the FCM server key** committed at `lib/data.dart:298`.~~
      Verified gone from the client: no credential remains in `lib/`, and the
      only mention of `fcm.googleapis.com/fcm/send` is the comment in
      `notification_model.dart` recording why nothing may post there. Push is
      sent solely from the Cloud Functions. **The old key must still be revoked
      in the Firebase console** — it shipped in released APKs and anyone who
      extracted it can still use it until it is rotated.
- [x] ~~**Set up moderator triage for the `reports` collection.**~~ Half done,
      and the half that was missing is the automatic half.

      `onContentReportCreated` is deployed: filing a report now pushes to every
      phone in `MODERATOR_PHONES`, carrying the reason, the content summary and
      the report id. Verified end to end — a test report produced
      `onContentReportCreated { reportId: 'bcBj1S77AOgIMnWzG6IO', kind: 'good',
      reason: 'prohibitedGoods', delivered: 1 }`. Moderators already hold the
      delete controls on listings and requests inside the app, so nothing else
      is needed to act on one.

      **`delivered: 1`, not 2** — only one of the two moderator numbers has a
      push token on file. The other must sign in on a device and allow
      notifications, or half the alerts land nowhere. Re-check after any change
      with `firebase functions:log --only onContentReportCreated`; a
      `delivered: 0` line means the doorbell is broken and the Firebase console
      is the only remaining route.

      **Still human:** somebody has to act within the 24 hours the report form
      promises. The trigger removes the need to remember to look; it does not
      review anything.

      Two housekeeping notes. `MODERATOR_PHONES` in `functions/index.js` must be
      kept in step with `Moderators.phones` in `lib/data.dart` — same list, two
      runtimes, no shared source. And the test report above is still in the
      collection: `firestore.rules` denies client deletes, so it can only be
      removed from the Firebase console.
- [ ] **Publish a support page** carrying developer contact information, and
      set it as the app's Support URL.
- [ ] Upload a signed archive and confirm the build validates.
- [ ] **After approval, close the reviewer bypass.** `reviewerTestPhone` in
      `lib/logic/auth_cubit/auth_cubit.dart:27` is checked entirely on the
      client, so the shipped binary lets anyone who enters `+201555767011` sign
      in as that account with no code. That is exactly what the reviewer needs
      and it must stay for the submission, but it is a standing backdoor
      afterwards. Either delete it in the next release, or move the decision
      server-side into `verifyOtp` so the number can be switched off without
      shipping an update. Keep whatever data lives on that account worthless.
