# Enabling APNs for Mokawlon (iOS push notifications)

Push is fully implemented in the app and on the server. What is missing is the
Apple-side configuration, and none of it can be done from this repository — it
needs the Apple Developer account and the Firebase console.

Until all of section 1–3 is done, **iOS push fails silently**. Nothing throws,
no error appears in the app, and `PushService` simply never files a token. That
silence is the reason this document exists: there is no failure to debug, only
an absence.

| | |
|---|---|
| Bundle ID | `com.mokawlon78.mokawlon` |
| Apple Team ID | `93R4RNFHX5` |
| Firebase project | `mokawlon-2c4da` |
| Firebase iOS app ID | `1:381966654879:ios:4fe3261742c0a8b3beb1aa` |

---

## What is already done in the repo

- `ios/Runner/Runner.entitlements` declares `aps-environment`, which is what
  makes `registerForRemoteNotifications` return a device token.
- `lib/logic/push/push_service.dart` requests permission, reads the FCM token,
  files it at `users/{phone}/fcmTokens`, and renews it on `onTokenRefresh`.
- `backend/functions/index.js` sends every push through `pushToUser()` using the Admin
  SDK. No credential ships in the app.
- Deliberately **no** `UIBackgroundModes` / `remote-notification`. Every push
  this app sends carries a `notification` block that the system draws itself,
  and declaring an unused background mode invites a Guideline 2.5.4 rejection.

---

## 1. Turn on the Push Notifications capability for the App ID

1. Go to <https://developer.apple.com/account/resources/identifiers/list>.
2. Open the identifier `com.mokawlon78.mokawlon`.
3. Tick **Push Notifications**, then **Save**.

> Saving this **invalidates every existing provisioning profile** for the App
> ID. With automatic signing, Xcode regenerates them the next time it builds —
> which is why the archive must be rebuilt after this step, not before. With
> manual signing, regenerate and download the profiles yourself.

Without this, the `aps-environment` entitlement still signs without complaint
and APNs simply never issues a token. This is the single most common reason
"push doesn't work" on a build that looks correctly configured.

## Why this also decided whether users saw a reCAPTCHA

**The live Firebase app only.** The API-only app (2 November 2026) has no
Firebase Auth: it signs in through the API's own one-time code (`/auth/otp/*`),
so the APNs key buys it push and nothing else. What follows is kept for the
live app.

Push is not the only thing the APNs key buys. Firebase Phone Auth — the SMS
channel added for Apple's Guideline 4.2.3(i) — proves the request came from
this app by sending a **silent push** and watching for it to arrive. With the
key uploaded, that happens invisibly and the user goes straight from tapping
تسجيل الدخول to typing the code.

Without it, there is no silent push to wait for, so the SDK falls back to a
reCAPTCHA challenge in a web view: "verify you are not a robot", which is
exactly what it sounds like and what users complain about. The login still
completes — nothing is broken, and Apple does not object to it — but it is an
extra screen standing between a user and their account.

**On the iOS Simulator the reCAPTCHA is unavoidable.** A simulator cannot
receive push at all, so the fallback fires every time no matter how the project
is configured. Judge this on a real device or not at all.

## 2. Create an APNs Authentication Key (`.p8`)

Use a **key**, not a certificate. A key never expires, one key covers every app
in the team, and — the part that matters here — a single key serves both the
sandbox and production APNs environments. Certificates expire annually and are
per-environment, which is how teams end up with push that works in TestFlight
and dies in the App Store.

1. Go to <https://developer.apple.com/account/resources/authkeys/list>.
2. Press **+**, name it (e.g. `Mokawlon APNs`).
3. Tick **Apple Push Notifications service (APNs)** → **Continue** →
   **Register**.
4. **Download the `.p8`.** Apple allows this exactly once — there is no second
   chance, and a lost key must be revoked and replaced.
5. Record the **Key ID** (10 characters, also in the filename
   `AuthKey_XXXXXXXXXX.p8`).

Store the `.p8` in the team password manager. It is a credential that can send
push to every user; it must never be committed to this repository.

## 3. Upload the key to Firebase

1. Firebase console → project `mokawlon-2c4da` → **Project settings** →
   **Cloud Messaging**.
2. Under **Apple app configuration**, find the iOS app
   (`com.mokawlon78.mokawlon`).
3. Under **APNs Authentication Key**, press **Upload**, and provide:
   - the `.p8` file,
   - the **Key ID** from step 2,
   - the **Team ID** `93R4RNFHX5`.

FCM now holds everything it needs to reach APNs on this app's behalf.

---

## 4. Rebuild and verify

The entitlement value does not need editing. `Runner.entitlements` says
`development`, and Xcode rewrites it to `production` when the archive is signed
with a distribution profile — so the one file is correct for both a debug run
on a device and an App Store build.

Verify in this order; each step tells you something the next one assumes.

**a. The capability reached the build.** After archiving:

```sh
codesign -d --entitlements - /path/to/Runner.app
```

Expect `aps-environment` in the output. If it is missing, step 1 did not take
or the profile predates it.

**b. A device token is issued.** Push cannot be tested on the simulator — APNs
requires real hardware. Run on a physical device, sign in, and confirm the
app filed its token: `PUT /push-tokens` (`PushTokensApi.register`), one row for
this install in the API's device tokens. (The live Firebase app filed a
document under `users/{phone}/fcmTokens` in Firestore instead.)

If it does not: on iOS, `FirebaseMessaging.getToken()` returns `null` until
APNs has handed Firebase its own token. `PushService._syncToken` treats that as
normal and returns quietly, so no token filed is the symptom of steps 1–3 being
incomplete — not of a bug in the app.

**c. Delivery works.** Easiest real path: send a chat message to that account
from a second device. On the new backend the API's worker sends it
(`backend/api/src/worker.ts`, `push_message_job`, through FCM v1); on the live
app `onChatMessageCreated` called `pushToUser`. The notification should
arrive. Firebase console → **Messaging** → **Send test message** with the token
from step b also works, and isolates Apple-side configuration from the server.

---

## Known limitation: notification taps that launch the app

`firebase_messaging` is pinned at **14.7.10**, which predates Flutter's UIScene
lifecycle. Its iOS plugin only sets `_initialNotificationGathered` from a
`UIApplicationDidFinishLaunchingNotification` observer, and Flutter now registers
plugins from `didInitializeImplicitFlutterEngine` (see `AppDelegate.swift`),
which runs *after* that notification has already been posted. The observer is
installed too late, the flag is never set, and `getInitialMessage()` never
completes.

Unfixed, this hung the app on the launch image forever — it never reached
`runApp`. `main.dart` now bounds the call with a 5-second timeout so the app
always starts.

The cost of that workaround: a notification **tap that launches the app from
cold** does not deep-link to its target. Everything else works — banners while
running, taps while the app is backgrounded (`onMessageOpenedApp`), and badges.

Upgrading `firebase_messaging` to a version with UIScene support restores it
properly. That upgrade needs Dart 3, which this package is not on (the pubspec
pins language version 2.19), so it is a larger piece of work than a version
bump — see the note in `ios/Podfile`.

---

## Cheat sheet

| Symptom | Cause |
|---|---|
| No document under `users/{phone}/fcmTokens` | Step 1 not done, or profile predates it |
| Token exists, nothing is delivered | Step 3 not done, or wrong Key ID / Team ID |
| Works on debug, dies on TestFlight | A certificate was used instead of a `.p8` key |
| Nothing at all on simulator | Expected — APNs needs real hardware |
| Cold-launch tap does not deep-link | Known `firebase_messaging` 14.7.10 limitation |
