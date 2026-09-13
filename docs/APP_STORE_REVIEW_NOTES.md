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

Paste verbatim into the "Notes" field. The field caps at 4,000 characters
and this block is ~3,980, so it fits (barely — trim before adding) — measure again after any edit with
`awk '/^```$/{f=!f;next} f' APP_STORE_REVIEW_NOTES.md | wc -m` (first block).
The long-form rationale that used to live here is in
`APP_REVIEW_RESOLUTION_REPLY.md` and in git history.

```
Mokawlon is an Arabic (RTL) two-sided construction marketplace for Saudi Arabia: customers post building projects, contractors answer with priced quotes, and the two chat and see the job through in the app. Browsing needs no account; posting, quoting and messaging need sign-in. None of this exists on a website of ours.

LOGIN NEEDS NO OTHER APP (4.2.3(i)). Under the phone field, "طريقة استلام كود التحقق" shows واتساب selected, and directly beneath it the line "أو عبر رسالة نصية". Tap that line and the code arrives as an ordinary text message — nothing needs installing to sign in. WhatsApp leads because it is what this market uses; it is a choice, not a requirement.

DEMO ACCOUNTS. Both accounts below accept a FIXED, reusable code on either channel. No message is sent and none needs to arrive.

  Code for both accounts: <<DEMO CODE — paste from backend/functions/.env before submitting>>
  CONTRACTOR: +20 (Egypt) 1555767011
  CUSTOMER:   +20 (Egypt) 1555767012

  1. Tap the country picker, choose مصر ‎+20, type 1555767011, tap تسجيل الدخول. Either channel works — no message is sent to these numbers.
  2. Enter the code above and tap تأكيد.

Both sign in through the ordinary, fully authenticated path, verified against production. Nothing is read-only or stubbed.

WITHOUT ANY ACCOUNT — tap الدخول كزائر (Continue as guest) on the first screen:
  * احسب, centre of the bottom bar: the build-cost estimator. Enter an area (e.g. 200 m²), floors, stage and city; it returns a cost range in riyals and recomputes live as inputs change. On-device arithmetic — works in airplane mode.
  * الخدمات: the marketplace — hundreds of live listings with photos, prices, search and city/trade filters.
  * Open any contractor: portfolio photos of finished work, trades, city, availability, rating, reviews.
  * معرض الأفكار: tap any photo to reach the contractor behind it; the bookmark saves it into a دفتر أفكار (idea book) a guest can build and keep.

CONTACT HAPPENS IN THE APP (4.2.2). مراسلة on any contractor profile or product opens the app's own conversation — messages, photo attachments, unread counts. اتصال and واتساب sit beside it as optional alternatives. This works on iPad, where neither a phone app nor WhatsApp is present.

THE CORE LOOP, with the two accounts used against each other:
  * as CUSTOMER, publish a project request — trades, city, budget, site photos;
  * as CONTRACTOR, open it and send a priced quote with a delivery estimate;
  * back on the customer account the quote lands in the inbox; compare quotes side by side and accept one;
  * chat with photos; once the job is done the customer leaves a multi-criteria review that changes the contractor's rating.
Also behind sign-in: listing materials for sale, publishing portfolio work, sending an idea book as a project request, and identity verification approved in-app by a moderator.

MODERATION (Guideline 1.2):
  * Obscene text is refused at the point of posting in every public field and in chat.
  * Report and block: the ⋮ menu on any profile, chat, listing, request or gallery photo. A block hides that account everywhere — feeds, search, notifications, conversations. Reports are reviewed within 24 hours, as stated inside the report form.
  * Blocked accounts are managed under حسابي → الحسابات المحظورة. The EULA must be accepted before an account is created.

SPONSORED CONTENT: the labelled strip at the top of the home tab is eight ads in the whole database, sold to contractors. It is one row of one tab — the estimator, marketplace, directory, gallery, messaging and the whole transaction are reachable without tapping one.

THE ONE EXTERNAL LINK (3.1.1 / 3.1.5): the دفع العمولة panel pays Mokawlon's 1% commission on completed physical construction work or goods — a marketplace fee handled outside IAP, as 3.1.5(a) requires. Nothing here sells digital content or unlockable features.

ACCOUNT DELETION (5.1.1(v)): حسابي → حذف الحساب → confirm. No support contact needed; the account and its data are deleted.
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

      Two housekeeping notes. `MODERATOR_PHONES` in `backend/functions/index.js` must be
      kept in step with `Moderators.phones` in `lib/data.dart` — same list, two
      runtimes, no shared source. And the test report above is still in the
      collection: `firestore.rules` denies client deletes, so it can only be
      removed from the Firebase console.
- [x] ~~**Enable Phone sign-in in Firebase Authentication.**~~ Confirmed on
      against the live auth config: phone sign-in is enabled, no SMS region
      policy, default quota.
- [x] ~~**Confirm an SMS actually arrives on a handset.**~~ Done, 4 September
      2026: the code arrives and the login completes. Getting there took three
      defects that only a real handset could surface, all fixed — a correct
      code refused because `signInWithCredential` throws a Pigeon `TypeError`
      *after* signing the user in; a reCAPTCHA no APNs key could remove,
      because nothing registered with APNs until `PushService.bind` on the home
      screen, which is after login; and a mistyped digit spending the
      verification, so the correct code typed next was refused too.

      **Judge the reCAPTCHA on a device only.** A simulator cannot receive
      push, so the fallback fires there whatever the configuration.
- [ ] **Publish a support page** carrying developer contact information, and
      set it as the app's Support URL.
- [ ] Upload a signed archive and confirm the build validates.
- [x] **Move the reviewer bypass server-side.** Done, and it was the cause of
      the 2 September 2026 rejection rather than merely a tidiness issue. The
      client used to recognise one hard-coded number and skip verification for
      it — which also skipped the only call that mints a Firebase session, so
      the reviewer signed in with no `request.auth.uid` and had every write
      refused by `firestore.rules`. See `DEFAULT_DEMO_ACCOUNTS` in
      `backend/functions/index.js`.
- [ ] **After approval, decide what to do with the demo accounts.** They are
      configuration now, so switching them off is a `DEMO_ACCOUNTS=` line in
      `backend/functions/.env.mokawlon-2c4da` and a redeploy of `requestOtp` and
      `verifyOtp` — no app update, no submission. Leaving them on is the usual
      choice, because the next submission needs them again; rotate the code
      instead if it leaks. Keep whatever data lives on those accounts
      worthless either way.
