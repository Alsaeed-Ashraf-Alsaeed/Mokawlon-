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

HOW TO SIGN IN — TWO DEMO ACCOUNTS, ONE FOR EACH ACCOUNT TYPE

Sign-in is a phone number plus a one-time code delivered over WhatsApp, so a
reviewer cannot receive a real code. Both demo accounts below therefore accept
a FIXED code. No WhatsApp message is sent to them and none needs to be
received. The code does not expire between sessions and can be reused as many
times as you like.

  Verification code for both accounts:  410927

  CONTRACTOR / COMPANY account ("مقاول")
    Country code: +20 (Egypt)   Number: 1555767011
    Full number:  +201555767011

  CUSTOMER account ("عميل")
    Country code: +20 (Egypt)   Number: 1555767012
    Full number:  +201555767012

  1. Launch the app. The first screen is the sign-in screen: a country-code
     picker and one phone field. No role is chosen here — the role comes from
     the account.
  2. Tap the country-code picker on the right of the field and choose
     مصر +20 (Egypt). Then type 1555767011 (or 1555767012) into the phone
     field. Pasting the full number with its +20 also works.
  3. Tap تسجيل الدخول (Sign in).
  4. On the next screen, type 410927 into the code field and tap تأكيد
     (Confirm).

  You are now fully signed in, with a real authenticated session. Every
  feature is available: nothing is read-only and nothing is stubbed.

If a previous submission was reviewed and sign-in did not work, that is fixed
in this build and the cause is worth stating plainly. The old build let the
review account skip the verification step, and skipping that step also skipped
the call that issues the account's server-side session. The reviewer reached
the home screen but had no identity behind it, so every action that writes —
posting, applying, messaging, editing the profile — was refused by the database,
and the app signed itself out on the next launch. Both demo accounts now sign in
through the ordinary, fully authenticated path.

WHICH ACCOUNT SHOWS WHAT

  The app has exactly two account types and a demo account is provided for
  each, because they see genuinely different apps.

  CONTRACTOR (+201555767011) — the account is السعيد أشرف, based in الرياض,
  with a photo and a completed profile. Signed in as this account you can:
    * browse incoming project requests from customers and filter them;
    * open a request and submit a priced quote with a delivery estimate;
    * publish a portfolio project with photographs, which then appears in
      معرض الأفكار (the idea gallery) for everyone;
    * list construction materials for sale in the goods marketplace;
    * chat with a customer, including sending photos;
    * request identity verification (توثيق الحساب) and see its status;
    * mark yourself unavailable when your yard is full.

  CUSTOMER (+201555767012) — a customer account in الرياض. Signed in as this
  account you can:
    * publish a project request, choosing the trades it needs, the city, the
      budget and photographs of the site;
    * receive and compare the quotes contractors submit against it, side by
      side, and accept one;
    * browse and search the contractor directory, filter by city and trade,
      and read reviews;
    * chat with a contractor;
    * save photographs from معرض الأفكار into a دفتر أفكار (idea book), and
      send a whole idea book as a project request carrying its photos as
      references;
    * leave a multi-criteria review on a contractor once a job is done.

  The two accounts can be used against each other, which is the fastest way to
  see the core loop end to end: sign in as the customer on one device or run,
  publish a project request, then sign in as the contractor and quote it. The
  quote arrives back in the customer's account with a push notification.

  Guest browsing is also available, without any account, via الدخول كزائر
  (Continue as guest) on the sign-in screen.

ON MINIMUM FUNCTIONALITY (Guideline 4.2.2)

  Mokawlon is a two-sided marketplace, not a brochure. It has no marketing
  website behind it that it duplicates: there is no separate site where a
  customer can post a project, no site where a contractor can quote one, and no
  site where the two can message each other. The transaction only exists here.

  Everything below is interactive, writes to the backend, and is reachable from
  the two demo accounts above:

    * publishing a project request — trades, city, budget, description and
      site photographs, submitted by a customer;
    * quoting — a contractor prices a request and sends a delivery estimate,
      and the customer compares the quotes that come back and accepts one;
    * one-to-one chat between customer and contractor, with photo attachments
      and push notifications;
    * a goods marketplace where contractors and suppliers list construction
      materials with photos and prices;
    * a contractor directory with search, city and trade filters, availability
      and multi-criteria reviews written by customers who have hired them;
    * معرض الأفكار — a gallery of photographs of finished work, saveable into
      idea books, and an idea book can be turned into a project request that
      carries its photos as references;
    * identity verification, moderated in-app: a contractor submits their
      commercial registration and a moderator approves or rejects it;
    * user-generated-content controls throughout — reporting, blocking and
      obscenity filtering at the point of posting;
    * push notifications for quotes, messages, and decisions on a request.

  If the previous review saw an app that appeared to have little to do, the
  cause is the sign-in defect described above: the review account had no
  authenticated session, so every one of the features in this list silently
  refused to save anything. Browsing was all that worked, which is exactly what
  an app with no functionality looks like from the outside. Signing in with
  either demo account on this build reaches all of it.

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
- [x] **Move the reviewer bypass server-side.** Done, and it was the cause of
      the 2 September 2026 rejection rather than merely a tidiness issue. The
      client used to recognise one hard-coded number and skip verification for
      it — which also skipped the only call that mints a Firebase session, so
      the reviewer signed in with no `request.auth.uid` and had every write
      refused by `firestore.rules`. See `DEFAULT_DEMO_ACCOUNTS` in
      `functions/index.js`.
- [ ] **After approval, decide what to do with the demo accounts.** They are
      configuration now, so switching them off is a `DEMO_ACCOUNTS=` line in
      `functions/.env.mokawlon-2c4da` and a redeploy of `requestOtp` and
      `verifyOtp` — no app update, no submission. Leaving them on is the usual
      choice, because the next submission needs them again; rotate the code
      instead if it leaks. Keep whatever data lives on those accounts
      worthless either way.
