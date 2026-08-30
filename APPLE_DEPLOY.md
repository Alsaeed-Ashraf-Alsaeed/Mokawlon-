# Apple deploy — the remaining runbook

Start-to-finish instructions for getting **مقاولون** onto the App Store from
where the project stands today. Work top to bottom; the order matters in two
places and both are called out.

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
| Demo account | `+201555767011` — no password; tap تأكيد on the code screen without typing |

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
* **App Review Information** — demo number `+201555767011`, no password, and
  paste section 1 of [`APP_STORE_REVIEW_NOTES.md`](APP_STORE_REVIEW_NOTES.md)
  **verbatim**. Re-read the sign-in steps against the running app first: they
  have gone stale once already.

---

## 4. Archive and upload

**Rebuild immediately before archiving.** More than one session has been
writing to this repository and the tree moves; an archive from a stale checkout
is the easiest avoidable mistake here.

```sh
cd /Users/elsaid/me/Mokawlon-
flutter clean
flutter pub get
(cd ios && pod install)
flutter analyze && flutter test
flutter build ipa --release
```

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

* **Close the reviewer bypass.** `reviewerTestPhone` in
  `lib/logic/auth_cubit/auth_cubit.dart` is checked on the client, so the
  shipped binary lets anyone entering `+201555767011` sign in with no code.
  Correct for review, a standing backdoor afterwards — delete it in the next
  release, or move the decision into `verifyOtp` so it can be switched off
  without shipping an update.
* **Upgrade `firebase_messaging`** (pinned at 14.7.10). It predates Flutter's
  UIScene lifecycle, so `getInitialMessage()` never completes and a notification
  tap that launches the app from cold does not deep-link. `main.dart` bounds it
  with a 5-second timeout so launches are unaffected. The fix needs Dart 3,
  which this package is not on.
* **Rotate the appsenders keys.** They shipped inside the Android APK for
  months and must be treated as public, even though they now live only in
  Secret Manager.
