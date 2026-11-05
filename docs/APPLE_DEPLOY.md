# Apple deploy — the remaining runbook

Start-to-finish instructions for getting **مقاولون** onto the App Store from
where the project stands today. Work top to bottom; the order matters in two
places and both are called out.

---

# Do this next — 1, 2, 3, 4

The whole thing in plain terms. Everything in the app itself is finished.
Steps 1–3 happen on Apple's website, not in the code, and are what stand
between this and being in front of users. Step 4 is not a blocker and can
happen any time after.

## 1. Turn on push notifications — about 20 minutes

* Open <https://developer.apple.com/account/resources/identifiers/list>, click
  `com.mokawlon78.mokawlon`, tick **Push Notifications**, Save.
* Open <https://developer.apple.com/account/resources/authkeys/list>, press
  **+**, tick **Apple Push Notifications service (APNs)**, Register, then
  **download the `.p8` file** — Apple only lets you download it once — and copy
  the **Key ID** next to it.
* Firebase console → Project settings → **Cloud Messaging** → upload that `.p8`,
  with its Key ID and Team ID `93R4RNFHX5`.

**Do this first.** Ticking that box breaks the app's signing profiles, so doing
it later means building the app twice.

## 2. Take screenshots — the long job

Open the app on an iPhone, sign in, and capture 3–10 screens: the home feed,
معرض الأفكار, a project request, the quote comparison, a contractor profile.

**Not the login screen.** Apple rejects that automatically — it is the single
most common reason screenshots are refused.

## 3. Fill in App Store Connect and upload

Open [`APP_STORE_CONNECT.md`](APP_STORE_CONNECT.md) and work down it; every
field has the value to type. Then rebuild and upload:

```sh
cd /Users/elsaid/me/Mokawlon-/mobile-app
flutter clean && flutter pub get && (cd ios && pod install)
flutter build ipa --release \
  --dart-define=API_URL="$MOKAWLON_API_URL" \
  --dart-define=APP_BUILD="$(sed -n 's/^version: .*+//p' pubspec.yaml)"
```

`MOKAWLON_API_URL` is the API's base address, ending in `/api/v1`. The app is
API-only and takes it at build time (`lib/data/api/api_config.dart`): a build
without `API_URL` opens on «هذه النسخة غير مهيأة للاتصال بالخادم» and sends
nothing, and one without `APP_BUILD` reports itself as build 0.

## 4. Send the Wathq key — whenever you have it

**Not a blocker.** The app ships and works without it; this only decides
whether contractor verification approves people automatically or by hand.

Get an API key from <https://developer.wathq.sa> (register, create an
application, subscribe to the Commercial Registration service — the Ministry
has stated the free plan covers it). Then set it and redeploy:

```sh
firebase functions:secrets:set WATHQ_API_KEY
firebase deploy --only functions:onVerificationRequestCreated
```

The redeploy is needed only because a function pins its secret version at
deploy time. See [Contractor verification](#contractor-verification--how-to-run-it)
below for what changes when it is on.

**Start with 1.** It is quick, and everything else waits on it.

The rest of this file is the detail behind those steps — the exact values
to paste, what is already done, and how to check the build before uploading.

The other three documents are references you dip into from here:

| Document | What it is |
|---|---|
| [`APNS_SETUP.md`](APNS_SETUP.md) | How push works and every APNs step in detail |
| [`APP_STORE_CONNECT.md`](APP_STORE_CONNECT.md) | Every App Store Connect field, screenshot rules, archive procedure |
| [`APP_STORE_REVIEW_NOTES.md`](APP_STORE_REVIEW_NOTES.md) | The text to paste into App Review Information, and the full audit trail |

---

## Paste-ready values

Everything App Store Connect asks for that is already decided:

| Field | Value |
|---|---|
| App name | `مقاولون` |
| Bundle ID | `com.mokawlon78.mokawlon` |
| Apple Team ID | `93R4RNFHX5` |
| Version / build | `1.0.0` (19) |
| Devices | iPhone only |
| **Support URL** | `https://mokawlon-2c4da.web.app/support` |
| **Privacy Policy URL** | `https://mokawlon-2c4da.web.app/privacy` |
| **Contact email** | `alsaidbedir@gmail.com` |
| Support phones | `+966559020008`, `+966539783865` |
| Demo contractor | `+201555767011`, code `<<DEMO CODE>>` |
| Demo customer | `+201555767012`, code `<<DEMO CODE>>` |
| | ↑ the live value is in `backend/functions/.env` (`DEMO_ACCOUNTS`), which is gitignored. **Never write it into a tracked file** — it is a working password to two real accounts. |

---

## Already done — do not redo

Listed so nothing here gets repeated by mistake, and so the audit trail is in
one place if App Review asks.

**Live infrastructure**

* Firestore rules deployed (83/83 emulator tests). App reads answer 200;
  `otpCodes` and `reports` answer 403.
* Storage rules deployed (12/12 tests). `images/` publicly readable — verified
  the tokenless variant ladder still resolves — `verificationDocs/` and every
  unmatched prefix denied.
* `requestOtp` / `verifyOtp` deployed. Sign-up confirmed end to end: a real
  handset received a code.
* `onContentReportCreated` deployed. A filed report pushes to the moderators.
* Support and privacy pages hosted (this file's URLs above).
* Contractor verification deployed: `onVerificationRequestCreated`, plus the
  rules that make it mean anything. `verificationStatus` is refused to every
  client SDK, so the badge can only be set by a Cloud Function or by a human in
  the console — see below.
* `onAskedServiceCreated` deployed. Publishing a project notifies contractors in
  the matching trades. This used to run on the customer's phone (up to five
  queries and twenty-five writes before they could put it down); it is now
  server-side and off the critical path.
* Firestore indexes deployed, including the collection-group index `عروضي`
  depends on. A missing one of those fails silently and empties a whole screen.
* Android push confirmed working end to end. iOS waits on step 1 only.

**In the binary**

* Built against the iOS 26.5 SDK with Xcode 26.6 — meets Apple's April 2026
  minimum-SDK rule.
* No IDFA. `ASIdentifierManager`, `advertisingIdentifier` and
  `ATTrackingManager` are all absent from the shipped binary and `AdSupport` is
  unlinked, so the "no tracking" privacy answers are true at the binary level.
* No credentials ship in the app. The WhatsApp gateway keys that used to be
  compiled in are gone; sending happens server-side from Secret Manager.
* Privacy manifest present; every SDK on Apple's required list carries one.
* Guideline 1.2 complete: filtering, reporting, blocking, EULA, published
  contact information.
* In-app account deletion, privacy policy and terms, all reachable from حسابي.

---

## 1. APNs — first, because it invalidates provisioning profiles

Enabling the capability breaks existing profiles. Xcode regenerates them on the
next build, so doing this *after* archiving means archiving twice.

Full detail in [`APNS_SETUP.md`](APNS_SETUP.md); the three steps are:

1. <https://developer.apple.com/account/resources/identifiers/list> → open
   `com.mokawlon78.mokawlon` → tick **Push Notifications** → Save.
2. <https://developer.apple.com/account/resources/authkeys/list> → **+** → tick
   **Apple Push Notifications service (APNs)** → Register → **download the
   `.p8`** (Apple allows this exactly once) and note the **Key ID**.
3. Firebase console → Project settings → **Cloud Messaging** → under the iOS
   app, upload the `.p8` with its Key ID and Team ID `93R4RNFHX5`.

Verify after archiving:

```sh
codesign -d --entitlements - build/ios/iphoneos/Runner.app 2>&1 | grep aps-environment
```

Nothing there means push will never arrive, silently — including the moderator
report alerts.

---

## 2. Screenshots — the longest remaining job

The most commonly rejected item, and the only one that takes real time.
Guideline 2.3.3 refuses screenshots showing "title art, log-in page, or splash
screen", so the sign-in screen is an automatic rejection.

**Format:** 3–10 portrait images, **6.9-inch iPhone only** — `1320×2868`,
`1290×2796` or `1260×2736`. Pick one size and use it throughout. Apple scales
down for smaller iPhones, and because this app is iPhone-only there is no iPad
set to produce.

**Capture, in Arabic, signed in, with real content on screen:**

1. Home feed — listings and the idea gallery visible
2. معرض الأفكار — the idea gallery
3. A project request with details and budget
4. Quote comparison with more than one offer
5. A contractor profile with portfolio work and a rating
6. A chat conversation *(optional; it evidences the messaging the age rating
   declares)*

**Never include:** the sign-in or splash screen, empty states, Android UI, or
any pricing or ranking claim.

---

## 3. Fill in App Store Connect

Field by field in [`APP_STORE_CONNECT.md`](APP_STORE_CONNECT.md). The five that
sink submissions:

* **Age rating** — declare user-generated content **yes** and messaging
  **yes**. Expect 17+. Understating this is itself a rejection.
* **App Privacy** — must match `ios/Runner/PrivacyInfo.xcprivacy` exactly; the
  table is in the review notes. Tracking is **No** for every type.
* **EU trader status** — App Store Connect → Business → Trader Status. Without
  it the app is removed from EU storefronts.
* **URLs** — the two at the top of this file.
* **App Review Information** — demo number `+201555767011` with the password
  from `backend/functions/.env` (`DEMO_ACCOUNTS`), and paste section 1 of
  [`APP_STORE_REVIEW_NOTES.md`](APP_STORE_REVIEW_NOTES.md) **verbatim**; the
  second demo account, the customer one, exists only in those notes because the
  form has room for one. Re-read the sign-in steps against the running app
  first: they have gone stale once already, and a stale set cost this app a
  2.1(a) rejection.
* **Deploy the OTP functions before submitting.** The demo accounts are
  server-side now, so a build uploaded against the old `requestOtp` /
  `verifyOtp` cannot sign them in:

  ```bash
  firebase deploy --only functions:requestOtp,functions:verifyOtp \
      --project mokawlon-2c4da
  node backend/tools/seed_demo_accounts.js check
  ```

---

## 4. Archive and upload

**Rebuild immediately before archiving.** More than one session has been
writing to this repository and the tree moves; an archive from a stale checkout
is the easiest avoidable mistake here.

```sh
cd /Users/elsaid/me/Mokawlon-/mobile-app
flutter clean
flutter pub get
(cd ios && pod install)
flutter analyze && flutter test
flutter build ipa --release \
  --dart-define=API_URL="$MOKAWLON_API_URL" \
  --dart-define=APP_BUILD="$(sed -n 's/^version: .*+//p' pubspec.yaml)"
```

`MOKAWLON_API_URL` is the API's base address, ending in `/api/v1`. The app is
API-only and takes it at build time (`lib/data/api/api_config.dart`): a build
without `API_URL` opens on «هذه النسخة غير مهيأة للاتصال بالخادم» and sends
nothing, and one without `APP_BUILD` reports itself as build 0.

Then check the archive is what you think it is:

```sh
A=build/ios/iphoneos/Runner.app
plutil -extract DTSDKName raw $A/Info.plist                    # iphoneos26.x
plutil -extract CFBundleShortVersionString raw $A/Info.plist   # 1.0.0
plutil -extract CFBundleVersion raw $A/Info.plist              # 19
codesign -d --entitlements - $A 2>&1 | grep aps-environment    # push present
strings -a $A/Frameworks/App.framework/App | grep -c advertisingIdentifier   # 0
```

The last two catch silent regressions: no `aps-environment` means push is dead,
and a non-zero IDFA count means a dependency change reintroduced the
advertising identifier and the privacy answers just became false.

Upload with Xcode Organizer or Transporter. **Build numbers are never reusable**
— if anything in the binary changes after uploading build 19, bump `+19` in
`pubspec.yaml` to `+20`.

---

## 5. Two loose ends

* **The second moderator has no push token.** `onContentReportCreated` logged
  `delivered: 1`, not 2 — one of `+966559020008` / `+966539783865` has never
  signed in and allowed notifications, so half the report alerts land nowhere.
* **Delete the test report** `bcBj1S77AOgIMnWzG6IO` from the Firebase console.
  `firestore.rules` denies client deletes, so the console is the only route.

---

## Contractor verification — how to run it

The badge next to a contractor's name is the app's only trust signal, so it is
worth knowing exactly what it promises and who has to do what.

**What it means.** `verificationStatus` is the one field in this database that
no client SDK may write — `firestore.rules` refuses it on create and on every
update. Only the Admin SDK can set it: the Cloud Function, or you in the
console. A contractor can submit a claim and nothing more.

This replaced a checkmark that was drawn for anyone whose commercial
registration field was merely non-empty at signup. Typing `1` earned it.

**What happens on its own, today, with no Wathq key:**

| Submission | Outcome |
|---|---|
| number the wrong length | rejected instantly, with the reason |
| photo does not contain the typed number | rejected (OCR) |
| anything well-formed | **pending** — waits for you |

**To approve someone by hand.** Open `verificationRequests` in the Firebase
console, check the number against the registry, then set
`verificationStatus: "verified"` on their document in `users`. Console writes
use the Admin SDK, so the rules allow it. Set `verifiedAt` to today while you
are there.

**What changes once the Wathq key is set (step 4):**

| Registry says | Outcome |
|---|---|
| exists, active, name matches | **verified automatically** |
| no such registration | rejected |
| exists but not active | rejected |
| name does not match | pending — you decide |
| registry down, or key wrong | pending — never a rejection |

**Two things stay manual forever.** A name that does not match the registry, and
**every freelance certificate** — Wathq's commercial-registration endpoint knows
nothing about وثيقة العمل الحر. If most of your contractors are individuals
rather than companies, automatic approval covers less of your base than it
sounds like. Decide who watches that queue.

**Correcting the integration without a deploy.** The endpoint path and the
response field names were written without access to a Wathq account, so they are
guesses. They live in the Firestore document `serverConfig/wathq`, not in code.
The function logs the first real response **structurally, with values redacted**
(`wathq response shape` in the logs) — read that line and fix `namePaths` /
`statusPaths` / `crPath` in the console. `enabled: false` in the same document
turns registry checking off immediately, without touching the secret.

**Do your own CR first.** Submit one real registration and read the logs before
letting this run on other people's accounts.

## 6. Before pressing Submit

- [ ] APNs capability enabled, key uploaded, **and the archive rebuilt after**
- [ ] Screenshots show the app in use — not the sign-in screen
- [ ] Both URLs open and are correct
- [ ] App Privacy answers match `PrivacyInfo.xcprivacy`
- [ ] EU trader status declared
- [ ] Age rating declares UGC and messaging
- [ ] Review notes pasted verbatim, sign-in steps re-read against the app
- [ ] Demo account signs in **on a device that has never run the app**
- [ ] Both moderators receive report notifications
- [ ] Test report deleted

That second-to-last check catches more rejections than anything else here. Do it
the day before you submit.

---

## After approval

* **The reviewer bypass is already closed.** It moved into `verifyOtp` — see
  `DEFAULT_DEMO_ACCOUNTS` in `backend/functions/index.js`. Nothing in the shipped binary
  treats any number specially any more, and the demo accounts can be turned off
  or re-coded with a `DEMO_ACCOUNTS=` line and a redeploy of the two OTP
  functions, without an app update.
* **Upgrade `firebase_messaging`** (pinned at 14.7.10). It predates Flutter's
  UIScene lifecycle, so `getInitialMessage()` never completes and a notification
  tap that launches the app from cold does not deep-link. `main.dart` bounds it
  with a 5-second timeout so launches are unaffected. The fix needs Dart 3,
  which this package is not on.
* **Verification badges never expire.** A contractor verified today keeps the
  badge even if their commercial registration is cancelled next year — nothing
  re-checks. For a signal customers hire on, this degrades quietly rather than
  failing loudly, and it gets worse the longer the app runs. The fix is a
  scheduled function re-running the registry check on verified accounts and
  dropping the badge when a registration goes inactive; it reuses everything
  already deployed and needs no credentials beyond the same Wathq key.
* **Revisit the verification rules once sessions land.** They are built around
  "there is no auth, so *nobody* using a client may write this" — the strongest
  thing expressible today. `firestore.rules.next` stages rules that require a
  Firebase session; when those ship, this can become the narrower and more
  correct "only this user may write their own request".
* **Rotate the appsenders keys.** They shipped inside the Android APK for
  months and must be treated as public, even though they now live only in
  Secret Manager.
