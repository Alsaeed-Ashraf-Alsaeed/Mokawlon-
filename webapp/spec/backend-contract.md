# Backend contract — Cloud Functions and data models

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

**Area:** the server half of مقاولون: the twelve deployed Cloud Functions, and the
twenty Dart data models that define every document shape those functions read and
write. This is the source for the Next.js app's TypeScript type layer.

**Files read in full for this spec**

| File | Lines |
|---|---|
| `/Users/elsaid/me/Mokawlon-/backend/functions/index.js` | 2392 |
| `/Users/elsaid/me/Mokawlon-/backend/functions/wathq.js` | 406 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/web_services/functions_api.dart` | 44 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/models/json_parsing.dart` | 144 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/models/*.dart` (20 models) | 4675 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/web_services/users_firestore/otp_api.dart` | 85 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/web_services/users_firestore/session.dart` | 159 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/web_services/users_firestore/admin_firestore.dart` | 131 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/web_services/users_firestore/reviews_firestore.dart` | 165 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/web_services/users_firestore/push_tokens_firestore.dart` | 91 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/web_services/users_firestore/moderation_firestore.dart` | 84 |
| `/Users/elsaid/me/Mokawlon-/mobile-app/lib/data/arabic_text.dart` | 45 |
| partial reads: `notifications_firestore.dart`, `chat_firestore.dart`, `users_firestore.dart`, `auth_cubit.dart`, `otp_challenge.dart`, `otp_page.dart`, `profile_page.dart`, `data.dart`, `firestore.rules.next`, `firestore.indexes.json`, `firebase.json`, `backend/functions/package.json`, `backend/functions/.env.example` | — |

**Project constants that everything below depends on**

| Constant | Value | Source |
|---|---|---|
| Firebase project id | `mokawlon-2c4da` | `firebase.json` |
| Functions region (all 12) | `us-central1` | `TRIGGER_REGION`, `backend/functions/index.js:530`; `FunctionsApi.region`, `functions_api.dart:12` |
| HTTP base URL | `https://us-central1-mokawlon-2c4da.cloudfunctions.net` | `otp_api.dart:52-53` |
| Firestore database location | `nam5` (US multi-region), addressed by Eventarc as `us-central1` | `backend/functions/index.js:518-529` |
| Node runtime | 22 | `backend/functions/package.json` |
| Moderator phones | `+966559020008`, `+966539783865` | `MODERATOR_PHONES` `index.js:99`; `Moderators.phones` `lib/data.dart:530-534`; `isModerator()` `firestore.rules.next:129-132` |
| Firebase Auth uid | **is the phone number, `+` followed by digits** (`+966500000185`) | `verifyOtp`, `index.js:484` |

---

## 1. Screens and entry points

This area has no screens of its own. It is the contract that sits under every
screen. What it does have is a fixed set of **entry points** — the only ways a
client can reach the server side — and each has exactly one caller in the Flutter
app.

### 1.1 Direct client→server entry points (2 HTTP + 2 callable)

| Entry point | Kind | Client caller | Screen that triggers it |
|---|---|---|---|
| `POST /requestOtp` | `onRequest`, unauthenticated, CORS-allowlisted | `OtpApi.requestOtp` — `otp_api.dart:80-81` | login / signup phone step (`AuthCubit.verifyPhoneNumber2`, `auth_cubit.dart:181`) and the resend button (`AuthCubit.resendCodeTo`, `auth_cubit.dart:224`) |
| `POST /verifyOtp` | `onRequest`, unauthenticated, CORS-allowlisted | `OtpApi.verifyOtp` — `otp_api.dart:83-84` | OTP code screen (`AuthCubit.verifyCode`, `auth_cubit.dart:103`) |
| `deleteAccount` | `onCall`, authenticated | `FunctionsApi.deleteAccount` — `functions_api.dart:32-44` | حسابي → حذف الحساب (`profile_page.dart:884`) |
| `deleteReview` | `onCall`, authenticated, moderators only | **no caller in the Flutter app** | — (see §5.12) |

`grep -rn "deleteReview" mobile-app/lib` returns exactly one hit, a doc comment at
`content_report_model.dart:81`. The callable is deployed and reachable but has
never been wired to a UI. A moderator today deletes a review only by calling it
directly (Firebase console / `firebase functions:shell`).

### 1.2 Indirect entry points (8 Firestore triggers)

The client never invokes these. It writes a document and the trigger fires. The
"entry point" is therefore a *write path*:

| Write the client makes | Trigger it fires | Client code |
|---|---|---|
| `users/{phone}/notifications/{id}` create | `onNotificationCreated` | `NotificationsFirestore.create` — `notifications_firestore.dart:248-278` |
| `verificationRequests/{phone}` create/update | `onVerificationRequestCreated` **and** `onVerificationRequestDecided` (both `onDocumentWritten` on the same path) | `UsersFirestore.submitVerification` — `users_firestore.dart:483-491`; `AdminFirestore.decideVerification` — `admin_firestore.dart:113-130` |
| `users/{phone}/askedServices/{serviceDate}` create | `onAskedServiceCreated` | project publish |
| `chats/{chatId}/messages/{id}` create | `onChatMessageCreated` | `ChatFirestore.sendMessage` — `chat_firestore.dart:192-232` |
| `reports/{reportId}` create | `onContentReportCreated` | `ModerationFirestore.submitReport` — `moderation_firestore.dart:49-51` |
| `users/{phone}/reviews/{reviewId}` create/update/delete | `onReviewWritten` | `ReviewsFirestore.createReview` / `replyToReview` — `reviews_firestore.dart:70-124` |
| `users/{p}/askedServices/{d}/applications/{c}` any write | `onApplicationApproved` | `UsersFirestore.applyToAskedService`, `setApplicationStatus` |

### 1.3 The two fan-out laws

Everything in §2 follows from these, and the web app must preserve both:

1. **All push except chat goes through one document.** Writing
   `users/{phone}/notifications/{id}` is the *only* way to push a non-chat
   notification. `onNotificationCreated` is the single fan-out point: block
   filtering, dead-token pruning and payload shape live there and nowhere else
   (`index.js:712-760`).
2. **Chat pushes without an inbox row.** `onChatMessageCreated` pushes directly
   and writes no notification document, because the thread already carries an
   unread counter (`index.js:1344-1349`).

---

## 2. User journeys (numbered, step by step, including every branch)

### Journey 1 — Request a login code (`requestOtp`)

1. Client posts `{"phone": "<any format>"}` to
   `https://us-central1-mokawlon-2c4da.cloudfunctions.net/requestOtp`, header
   `Content-Type: application/json`, 30 s timeout (`otp_api.dart:55-63`).
2. **Branch — method.** `req.method !== 'POST'` → `405 {success:false, error:'method_not_allowed'}` (`index.js:340`).
3. **Branch — phone shape.** `normalizePhone` strips every non-digit; result must be 8–15 digits, else `400 {success:false, error:'invalid_phone'}` (`index.js:129-134, 317-320`). **The `+` is stripped**, so the OTP document is keyed `966500000185`, not `+966500000185`.
4. Reads `otp_requests/{digits}` once.
5. **Branch — resend cooldown.** `prev.lastSentAt` exists and `now - lastSentAt < 60000` → `429 {success:false, error:'cooldown', retryAfterSeconds:<ceil((60000-elapsed)/1000)>}` (`index.js:355-358`).
6. **Branch — per-phone daily cap.** `prev.dayStamp === todayUTC` and `prev.sendsToday >= 10` → `429 {success:false, error:'daily_limit'}` (`index.js:360-363`). `dayStamp()` is `new Date().toISOString().slice(0,10)` — a **UTC** day, so the counter rolls over at 03:00 Riyadh time (`index.js:147-149`).
7. **Branch — per-IP caps.** `checkIpQuota` runs a transaction on `otp_ip_limits/{base64url(ip).slice(0,200)}`. Over 40/day → `429 error:'ip_daily_limit'`; over 12/hour → `429 error:'ip_hourly_limit'` (`index.js:285-325, 341-344`). The transaction **increments before the send**, so a send that then fails still burns IP quota but *not* phone quota. Any thrown error inside `checkIpQuota` is caught and the request is **allowed** — it fails open (`index.js:322-324`).
8. Generates a code: `String(crypto.randomInt(0, 1000000)).padStart(6, '0')` — six digits, leading zeros kept (`index.js:372`).
9. **Branch — gateway.** `OTP_PROVIDER` (default `appsenders`): `meta` → `sendWhatsAppTemplate`, anything else → `sendViaAppsenders` (`index.js:213-217`).
   * **Appsenders** — `POST` form-encoded `{appkey, authkey, to:<digits>, message}` to `APPSENDER_URL` (default `https://appsenders.com/api/create-message`). Message body: `رمز التحقق الخاص بك في مقاولون هو: {code}\nينتهي خلال 5 دقائق. لا تشاركه مع أحد.` (`index.js:175-176`). A 200 is **not** proof: `payload.message_status || payload.status`, lower-cased, must be one of `success | sent | queued | true | ok` or be absent, else it throws (`index.js:201-208`).
   * **Meta** — `POST https://graph.facebook.com/{v21.0}/{PHONE_NUMBER_ID}/messages` with template `otp_verification`, lang `ar`, a body component carrying the code, plus a `button` component (`sub_type:'url'`, `index:'0'`) when `WHATSAPP_TEMPLATE_HAS_BUTTON === 'true'` (`index.js:219-265`).
10. **Branch — send failed.** `assertConfigured` throws with `err.meta.unconfigured` when a secret is empty or starts with `PLACEHOLDER` → `500 {success:false, error:'not_configured', detail}`. Any other throw → `502 {success:false, error:'send_failed', detail}` (`index.js:156-164, 348-365`). **Nothing is written to `otp_requests` on this path** — the cooldown and the daily counter are untouched, so an immediate retry is allowed.
11. On success, `set(merge:true)` on `otp_requests/{digits}`:
    `{codeHash, expiresAt: now+300000, attempts: 0, lastSentAt: now, sendsToday: prev+1, dayStamp: '<YYYY-MM-DD>', verified: false}` (`index.js:393-401`).
    `codeHash = HMAC-SHA256(OTP_PEPPER, "{digits}:{code}")` hex (`index.js:136-138`).
12. Returns `200 {success:true, expiresInSeconds:300}`.
13. Client: on `success` it calls `_otp.noteSent(phone:)` which starts a purely presentational 60 s countdown; the code itself never reaches the device (`otp_challenge.dart:131-138`). On failure it shows `OtpApiResult.message` (§6.1) and does **not** navigate to the OTP screen (`auth_cubit.dart:231-237`).

### Journey 2 — Verify the code and mint a session (`verifyOtp`)

1. Client posts `{"phone", "code"}`.
2. **Branch — method** → `405 method_not_allowed`.
3. **Branch — shape.** `normalizePhone(phone)` must succeed **and** `code` must be a string (trimmed, may be empty after trim — emptiness is not checked, only `typeof`), else `400 {error:'invalid_request'}` (`index.js:415-418`).
4. Reads `otp_requests/{digits}`. **Branch — no document** → `400 {error:'no_pending_code'}`.
5. **Branch — expired.** `Date.now() > (data.expiresAt || 0)` → `400 {error:'expired'}`.
6. **Branch — attempts burned.** `(data.attempts||0) >= 5` → `429 {error:'too_many_attempts'}`.
7. Compares `hashCode(pepper, digits, code)` against `data.codeHash` with `crypto.timingSafeEqual` after a length check (`constantTimeEquals`, `index.js:140-145`).
8. **Branch — wrong code.** `attempts` is incremented with `FieldValue.increment(1)` and the reply is `400 {success:false, error:'wrong_code', attemptsRemaining: 5 - (attempts+1)}` (`index.js:435-439`). The Dart client ignores `attemptsRemaining`.
9. **Correct code.** `update({verified:true, verifiedAt: Date.now(), attempts: 0})`. **`codeHash` and `expiresAt` are deliberately left intact** — the same code verifies again for the remainder of its 5-minute life, so a dropped response is recoverable (`index.js:441-461`, and the long comment explaining the field-report that motivated it).
10. Mints `admin.auth().createCustomToken('+' + digits, {phone: '+' + digits})`. **Branch — mint throws:** the error is logged and `token` is returned as `null`; verification still reports success (`index.js:486-496`).
11. Returns `200 {success:true, token: <string|null>}`.
12. Client (`auth_cubit.dart:103-146`):
    * `success && token` → `Session.signIn(token, expectedUid: phone)`; on `false` the login **fails** with `OtpResult.networkError` (`auth_cubit.dart:124-133`).
    * `wrong_code` → `OtpResult.wrongCode`; `expired` → `expired`; `too_many_attempts` → `tooManyAttempts`; `no_pending_code` → `noPendingCode`; `network` (a thrown fetch/JSON error) → `networkError`; **anything else, including `method_not_allowed` and `invalid_request`** → `serverError` (`auth_cubit.dart:136-155`).
13. `Session.signIn` has a recovery branch: if `signInWithCustomToken` throws something other than `FirebaseAuthException` (observed: a Pigeon `TypeError` on a real Pixel *after* the sign-in succeeded), it re-reads `FirebaseAuth.instance.currentUser` and accepts it when the uid's digits equal `expectedUid`'s digits (`session.dart:66-96`).
14. **Demo accounts are server-side, and the client has no bypass.** `DEFAULT_DEMO_ACCOUNTS` in `index.js` maps `+201555767011` (contractor) and `+201555767012` (customer) to a fixed code held in `backend/functions/.env` (`DEMO_ACCOUNTS`) — never in a tracked file, because it is a working password to two real, listed accounts. `requestOtp` arms that code without sending a WhatsApp message; `verifyOtp` accepts it without consulting the `otp_requests` record and mints a session exactly as it does for any other number. **A demo account therefore gets a real Firebase session, and the web app needs no special case for it.** Set `DEMO_ACCOUNTS=` (empty) to switch demo sign-in off. This replaces a client-side skip that never minted a session — see §9.1 note 8.

### Journey 3 — Contractor submits verification documents

The steps below are the Firebase build's. **On the API build** (V1) nothing is
written to Firestore: the document's photograph goes up as a private
`verification_doc` upload (U1 → PUT → U2) and P1 (`PUT /api/v1/me/verification`)
files the ask naming it, so a photograph is required there
(«برجاء إرفاق صورة الوثيقة»); the card shows P1's answer, and a rejection's note is
read from P2.

1. Contractor writes `verificationRequests/{contractorPhone}` with
   `VerificationRequest.toJson()` — exactly seven keys, `status` pinned to
   `'pending'` (`verification.dart:182-192`; `users_firestore.dart:483-491`).
2. `onVerificationRequestCreated` (an `onDocumentWritten`, despite the name) fires.
3. **Guard — withdrawn.** `!after.exists` → return (`index.js:906`).
4. **Guard — self-trigger loop.** `before.submittedAt === after.submittedAt` → return. This is the load-bearing guard: the function's own mirror write re-satisfies `status === 'pending'`, and without it the emulator produced **167 notifications from one submission** (`index.js:911-926`).
5. **Guard — already decided.** `request.status !== 'pending'` → return (`index.js:930`).
6. `document` is normalised: anything that is not the literal `'freelanceCertificate'` becomes `'commercialRegistration'` (`index.js:932-934`).
7. `digits = documentNumber.replace(/[^0-9]/g,'')`; `describeNumberProblem`:
   * empty → `'لم يتم إدخال رقم الوثيقة'`
   * CR and `length !== 10` → `'رقم السجل التجاري يتكون من 10 أرقام'`
   * freelance and `length < 6 || length > 20` → `'رقم الوثيقة غير صحيح'`
   * else `null` (`index.js:782-793`).
8. Reads `users/{phone}`. **Branch — no such user** → logs `console.warn` and returns; **nothing is written and the contractor is never told** (`index.js:939-943`).
9. Initial verdict: `problem ? 'rejected' : 'pending'`; note = `problem` or `'تم استلام طلبك وهو قيد المراجعة'`.
10. **Branch — OCR.** Only when there is no format problem *and* `documentPath` is non-empty. `scanDocument` calls Cloud Vision `textDetection` on `gs://{defaultBucket}/{documentPath}`, folds Arabic-Indic digits `٠-٩` to ASCII (`digitsFromOcr`, `index.js:805-814`), strips non-digits, and asks `normalised.includes(digits)`.
    * scan ok **and not matched** → `decided='rejected'`, note `'رقم الوثيقة لا يطابق الصورة المرفقة. تأكد من الرقم ومن وضوح الصورة.'`
    * scan ok **and matched** → stays `pending`. A match is corroboration, never proof.
    * scan failed (`ok:false`) → not held against the contractor (`index.js:950-962`).
11. **Branch — registry.** Only when `decided === 'pending'` **and** the document is a commercial registration **and** `wathq.isConfigured()`. `isConfigured()` is false when the secret is unset, equals `'disabled'`, or starts with `PLACEHOLDER` (`wathq.js:169-182`).
    * `loadConfig(db)` reads `serverConfig/wathq` **fresh on every submission, uncached** — `enabled` is an emergency switch and a 5-minute cache made turning it off take 5 minutes to bite (`wathq.js:105-137`). Self-seeds the document on first use with `DEFAULT_CONFIG` + `note: 'إعدادات واثق. المفتاح نفسه في Secret Manager وليس هنا.'` + `seededAt`.
    * `lookupCommercialRegistration` → `GET {baseUrl}{crPath}/{crNumber}` with header `[authHeader]: authPrefix + key` and `Accept: application/json`, 8 s `AbortController` timeout.
    * Outcome → decision (`index.js:969-1005`):

      | `Outcome` | `decided` | note |
      |---|---|---|
      | `confirmed` | `verified` | `تم التحقق من السجل التجاري` |
      | `notFound` (HTTP 404) | `rejected` | `لا يوجد سجل تجاري بهذا الرقم` |
      | `inactive` | `rejected` | `السجل التجاري غير نشط` |
      | `nameMismatch` | *unchanged* (`pending`) | `السجل التجاري قائم، وطلبك قيد المراجعة اليدوية` |
      | `unavailable` / `notConfigured` | *unchanged* | *unchanged* |
12. Writes `users/{phone}` with `set(merge:true)`:
    `{verificationStatus: decided, verificationNote: note, verifiedAt: decided==='verified' ? new Date().toISOString() : ''}` (`index.js:1008-1014`).
13. Mirrors onto `verificationRequests/{phone}` with `set(merge:true)`:
    `{status, decidedAt: ISO, note, documentScanned, documentMatches, documentScanNote, registryOutcome, registryName, registryDetail}` (`index.js:1021-1031`). **This write re-fires both verification triggers** — absorbed by the `submittedAt` guard (step 4) and by `onVerificationRequestDecided`'s `decidedBy` guard.
14. Adds an inbox row at `users/{phone}/notifications/{autoId}` with
    `type:'system'`, title `تم توثيق حسابك` / `لم يتم قبول طلب التوثيق` / `تم استلام طلب التوثيق`, `body: note`, `read:false`, `createdAt: FieldValue.serverTimestamp()`, `targetType:'worker'`, `targetId: phone` (`index.js:1035-1052`). That row fires `onNotificationCreated` → push.

### Journey 4 — Moderator decides a verification request

1. Moderator's client writes **only** `{status, decidedBy, decidedAt, note?}` onto
   `verificationRequests/{contractorPhone}` (`admin_firestore.dart:113-130`).
   `decidedAt` is Dart's `DateTime.now().toString()` — `'2026-09-02 14:30:00.000'`,
   **not** ISO-8601.
2. `onVerificationRequestDecided` fires. Guards, in order (`index.js:1098-1109`):
   * `!after.exists` → return (withdrawn);
   * `!decidedBy` → return (this is how the automatic path's own mirror write is ignored);
   * `status` not in `{verified, rejected}` → return;
   * `before.status === status && before.decidedBy === decidedBy` → return (redelivery);
   * `!MODERATOR_PHONES.includes(decidedBy)` → `console.error` and return.
3. `note` falls back to `'تم توثيق حسابك بعد المراجعة'` / `'لم يتم قبول طلب التوثيق بعد المراجعة'` when blank.
4. Reads `users/{phone}`; **branch — missing** → warn and return.
5. `set(merge:true)` `{verificationStatus, verificationNote, verifiedAt: status==='verified' ? ISO : ''}`.
6. Creates the inbox row with a **deterministic id**: `verifDecision|{phone}|{decidedAt || status}`, using `.create()` so a redelivery throws `ALREADY_EXISTS` (gRPC code `6`) and is swallowed (`index.js:1133-1147`).
7. **Note:** the same moderator write also re-enters `onVerificationRequestCreated`, which returns at the `status !== 'pending'` guard.

**On the API build** (V3) the moderator decides through P5
(`POST /api/v1/admin/verification/:account/decision`, naming the submission read),
which is `verification_decide`. Since 0351 that door writes the contractor's notice
itself, step 6's: the same titles, the note as the body, `system` aimed at the
contractor's own account, by the system and naming no moderator, once per decision
(a repeated verdict by the same moderator tells nobody, as the redelivery guard
above does).

### Journey 5 — Customer publishes a project → matched contractors are notified

1. Customer creates `users/{customerPhone}/askedServices/{serviceDate}`. The
   document id **is** the timestamp string (`DateTime.now().toString()`).
2. `onAskedServiceCreated` fires (`index.js:1186-1334`).
3. `trades` = `project.services`, filtered to non-blank strings, trimmed, `.slice(0, 5)` (`MAX_TRADES_PER_PROJECT`).
4. **Branch — no trades** → return. An uncategorised project notifies nobody and stays discoverable by browsing only (`index.js:1209`).
5. For each trade, up to 5 queries, stopping early once 25 recipients are matched:
   ```
   users
     .where('wasCustomer','==',false)
     .where('services','array-contains', trade)
     [.where('location','==', location)  // only when location is non-empty and !== 'الكل']
     .orderBy('date','desc')
     .limit(12)                          // PER_TRADE_LIMIT
   ```
   (`index.js:1224-1239`). Backed by the composite indexes
   `users(services CONTAINS, location ASC, wasCustomer ASC, date DESC)` and
   `users(services CONTAINS, wasCustomer ASC, date DESC)` in `firestore.indexes.json`.
6. Per candidate: skip if the doc id is empty or equals `customerPhone`; skip if `contractor.isAvailable === false` — **filtered in code, not in the query**, because a `where('isAvailable','==',true)` would exclude every account predating the field (`index.js:1251-1254`); skip if already matched. First trade wins for a contractor who matches several.
7. **Branch — one trade's query throws** → logged, the loop continues with the next trade (`index.js:1256-1261`).
8. **Branch — nobody matched** → log and return.
9. Writes one inbox row per recipient in batches of 500 (`FIRESTORE_BATCH_LIMIT`; in practice one batch of ≤25):
   ```
   { type: 'matchingProject',
     title: 'مشروع جديد يناسب تخصصك',
     body: announceBody({trade, location, budgetMax}),
     read: false,
     createdAt: FieldValue.serverTimestamp(),
     targetId: `${customerPhone}/${serviceDate}`,
     targetType: 'request',
     actorPhone: customerPhone }
   ```
   `announceBody` = `تم نشر مشروع "{trade}"{ في {location}}{ بميزانية حتى {formatRiyals(budgetMax)}}. قدّم عرضك الآن` — the location clause is omitted when `location` is blank and the budget clause when `budgetMax <= 0` (`index.js:560-564`). `formatRiyals` rounds and inserts a comma every three digits from the right, then appends `' ريال'` (`index.js:546-554`).
10. Two bugs fixed here that the web app must not reintroduce, both documented inline (`index.js:1288-1304`):
    * the type was `'serviceRequested'`, which made the `matchingProjects` switch in notification settings map to nothing;
    * the `targetId` separator was `'|'`, which `NotificationTarget.split` (which uses `lastIndexOf('/')`) returns `null` for — every such tap answered `'لم يعد هذا العنصر متاحا'`.
11. Each row fires `onNotificationCreated` → push.

### Journey 6 — A chat message is sent

1. `ChatFirestore.sendMessage` commits **one batch**: the message document plus a
   merge onto the thread (`chat_firestore.dart:192-232`).
2. `onChatMessageCreated` fires (`index.js:1350-1407`).
3. **Guards:** no `senderPhone`, or both `text` and `imageUrl` empty → return.
4. Reads `chats/{chatId}`; **branch** — missing, or `participants` is not an array → return.
5. `recipient = participants.find(p => p !== senderPhone)`; **branch** — none → return. The recipient is read from `participants`, never parsed out of the id.
6. **Branch — block.** `hasBlocked(recipient, senderPhone)` reads `users/{recipient}/blocked/{senderPhone}`; if it exists the push is suppressed but **the message still stands** — the thread is a shared record and the sender is not told (`index.js:1380-1383`).
7. `title = chat.participantNames[senderPhone] || 'رسالة جديدة'`.
8. `body = text ? (text.length > 120 ? text.slice(0,120) + '...' : text) : '📷 صورة'`. The photo string mirrors `ChatFirestore.imagePreviewText` (`chat_firestore.dart:181`) — **keep in sync**.
9. `data = {type:'newMessage', targetType:'chat', targetId: chatId, senderPhone, senderName}`.
10. `pushToUser(recipient, …)`.

### Journey 7 — A content report is filed

1. `ModerationFirestore.submitReport` does `reports.add(report.toJson())` — nine keys, `status:'pending'`, `createdAt` as an **ISO-8601 string** (`content_report_model.dart:216-226`).
2. `onContentReportCreated` fires (`index.js:1430-1484`).
3. `summary = contentSummary.trim()`; truncated to 90 chars + `'...'`.
4. `title = 'بلاغ جديد'`;
   `body = shortSummary ? '{REASON_LABELS[reason]} — {shortSummary}' : '{REASON_LABELS[reason]} — {KIND_LABELS[kind]}'`. Unknown keys fall back to the raw wire value (`index.js:1451-1454`).
5. Pushes to **every** moderator in parallel; one moderator's failure is caught and counted as 0 delivered (`index.js:1459-1476`).
6. Logs `{reportId, reportedPhone, kind, reason, delivered}` unconditionally — `delivered: 0` is the signal that the doorbell is broken and the console is the only route left.
7. **No inbox document is written.** A moderator's inbox is their personal feed; filing reports into it would bury their own notifications (`index.js:1426-1429`).

### Journey 8 — A review is written, replied to, or deleted

1. `ReviewsFirestore.createReview` does a plain `set` on
   `users/{subjectPhone}/reviews/{raterUid}|{projectDate}` — the id **is** the
   dedupe, enforced by the rules (`reviews_firestore.dart:70-106`).
2. `onReviewWritten` (`onDocumentWritten`) fires (`index.js:1728-1961`).
3. **Guard — nothing there.** `!before && !after` → return.
4. **Guard — reply-only edit.** `before && after && before.get('rate') === after.get('rate')` → return. An update can only reach `reply`/`replyDate` under the rules, so an unchanged `rate` proves no aggregate moved (`index.js:1748`).
5. Reads `users/{phone}`. **Branch — missing** → warn and return. Normal during `deleteAccount`; writing here would `set(merge)` a ghost account back into existence (`index.js:1760-1766`).
6. Aggregation query — **no documents billed**:
   ```
   users/{phone}/reviews
     .where('rate','>=',1).where('rate','<=',5)
     .aggregate({count: AggregateField.count(),
                 average: AggregateField.average('rate')})
   ```
   Both aggregates read the **same filtered basis** on purpose: `count()` would otherwise count a row whose `rate` is missing while `average()` skips it, dividing by the wrong denominator forever (`index.js:1773-1799`).
   **Branch — aggregate throws** → log and return, leaving the previous (stale by one) aggregates in place rather than guessing.
7. `finiteAverage = Number.isFinite(average) ? average : 0`. `commulativeRating` has held `NaN` in this database, and `NaN` reaching a `RatingBar` crashes the widget (`index.js:1817-1821`).
8. **Branch — count > 0** → `criteriaAveragesFor` pages `orderBy('date','desc')` in pages of 200 up to 500 documents (`REVIEW_CRITERIA_PAGE`, `REVIEW_CRITERIA_SCAN_LIMIT`), summing only the four whitelisted keys whose value passes `isValidScore` (finite, 1–5, **never clamped**). Unrecognised keys are collected and logged by name once (`index.js:1644-1710`).
   **Branch — scan throws** → `criteriaScanFailed = true` and `criteriaAvg` is **omitted from the write**, because the write is a merge and an empty map would erase a correct stored value (`index.js:1840-1843`).
9. Writes, inside a transaction that re-reads `users/{phone}` and aborts if it vanished mid-recompute (`index.js:1886-1893`):
   ```
   { commulativeRating: count>0 ? finiteAverage : 0,
     ratingCount:       count,
     ratingUpdatedAt:   new Date().toISOString(),
     ratingScore:       count>0 ? ratingScoreFor(finiteAverage,count)
                                : FieldValue.delete(),
     criteriaAvg:       {...}    // omitted only when the scan threw
   }
   ```
   `ratingScoreFor(avg,count) = (avg*count + 4.0*5) / (count + 5)` — a Bayesian shrink toward `RATING_PRIOR_MEAN = 4.0` with `RATING_PRIOR_WEIGHT = 5` (`index.js:1524-1544`).
   **The `FieldValue.delete()` is load-bearing:** `ratingScore` is the directory's `orderBy` field, and Firestore excludes documents lacking it, so an unrated contractor drops out of the top-rated feed with no `isNull` filter and no extra index. Writing `0` instead would put all ~1,675 accounts into that feed showing no stars (`index.js:1846-1861`).
10. **Branch — not a fresh create** (`before || !after`) → stop. A reply-only edit already returned; a delete is not something to tell the contractor twice.
11. **Branch — un-notifiable review.** No `raterPhone`, self-review, or non-finite `rate` → stop (`index.js:1919`).
12. Creates `users/{phone}/notifications/review|{reviewId}` with `.create()`:
    `type:'newRating'`, title `'تقييم جديد'`, body `'{raterName || أحد المستخدمين} قام بتقييمك بـ {rate.toFixed(1)} من 5'`, `targetType:'worker'`, `targetId: phone`, `actorPhone: raterPhone`, `createdAt: serverTimestamp()`. `ALREADY_EXISTS` (code 6) is logged as a success (`index.js:1926-1952`).

### Journey 9 — An offer is approved (or un-approved) → the hire index

1. Any write on `users/{p}/askedServices/{d}/applications/{c}` fires `onApplicationApproved` (`index.js:1982-2120`).
2. **Guard — no boundary crossed.** `wasApproved === isApproved` → return. Filing, editing the price, arranging a visit, rejecting, and every redelivery all land here (`index.js:1999`).
3. **Approved branch:**
   1. Reads the parent request for `serviceDetails` and shortens it with `excerptOf` — trim, collapse whitespace, cut at 120 chars + `'...'` (`index.js:1617-1622`). A failure is logged and the summary is left empty; the entitlement matters more than the label.
   2. Transaction on `users/{customerPhone}/hires/{contractorPhone}`:
      * always merges `{contractorPhone, serviceDates: arrayUnion(serviceDate), hiredAt: ISO}`, plus `contractorName` and `projectSummary` **only when non-empty** (an empty string would blank a correct value already written by the client path);
      * `serviceDate` (the *display pointer*) is written **only when it advances**: `typeof stored !== 'string' || serviceDate > stored`. Project ids are timestamps, so the later string is the later job. Accepting an older project after a newer one must not drag the displayed hire backwards (`index.js:2055-2060`).
4. **Withdrawn branch** — a transaction, not a bare `arrayRemove`:
   1. Missing document → return.
   2. `dates = Array.isArray(serviceDates) ? serviceDates : (serviceDate ? [serviceDate] : [])` — this fallback is what lets a pre-migration client-written hire be revoked at all.
   3. Not in the index → return (`outcome:'unchanged'`).
   4. `remaining.length === 0` → **delete the document**. An empty `serviceDates` would pass `hireCovers`'s list check and fail on membership, but the profile would still find a document and offer to review a job that no longer exists (`index.js:2100-2102`).
   5. Otherwise merge `{serviceDates: arrayRemove(serviceDate), serviceDate: remaining.slice().sort()[remaining.length-1]}` — the display pointer moves to the newest surviving project.

### Journey 10 — Delete my account

1. حسابي → حذف الحساب shows a confirm dialog: title `'حذف الحساب'`, message `'هل أنت متأكد من حذف حسابك نهائيا ؟ سيتم حذف بياناتك وخدماتك ومشاريعك ولا يمكن التراجع عن هذه الخطوة.'`, confirm `'حذف الحساب'` (`profile_page.dart:861-869`).
2. `PushService.instance.unbind()` retires this device's token **first**, so the device is not left registered against an account that no longer exists.
3. `FunctionsApi().deleteAccount()` calls the callable in a loop, up to **25 rounds**, until `data['done'] == true`; `HttpsCallableOptions(timeout: 2 minutes)` (`functions_api.dart:32-44`). Exhausting 25 rounds throws `StateError('deleteAccount never finished after 25 rounds')`.
4. Server (`index.js:2293-2416`):
   1. `phone = request.auth.uid`; **branch — no auth** → `HttpsError('unauthenticated','sign-in required')`. There is no parameter, so there is no "delete someone else's account" to get wrong.
   2. Deadline `now + 45_000` ms; page size 300.
   3. `purgeAskedServices` walks `askedServices` with `select()` (ids only, 50 at a time), and for each request purges `applications` then `plan` **before** deleting the request document — a subcollection is only reachable through its parent's path, so the reverse order would orphan other people's applications forever (`index.js:2254-2263`).
   4. Then `purgeQuery` over each of `ACCOUNT_SUBCOLLECTIONS = ['goods','notifications','fcmTokens','blocked','saved','savedGoods','savedRequests','ideabooks','hires','reviews']` (`index.js:2190-2202`).
   5. **Branch — a purge throws** → `HttpsError('internal','purge failed')`.
   6. **Branch — out of time** → `return {done:false, deleted:<n>}`; the client calls again. No cursor is used: deleted documents cannot come back, so "the first N again" always advances (`index.js:2217-2224`).
   7. Cross-path sweeps, in their own `try` because **they run after the subtree is already gone**: `collectionGroup('reviews').where('raterPhone','==',phone)` then `collectionGroup('hires').where('contractorPhone','==',phone)`. A failure here **returns a partial result rather than throwing**, because throwing would be indistinguishable from "nothing was deleted" to a client whose data is already destroyed (`index.js:2352-2385`).
      Both queries **require COLLECTION_GROUP-scoped single-field indexes**, declared under `fieldOverrides` in `firestore.indexes.json` and **which must be deployed before the function is** — Firestore's automatic single-field indexes are collection-scoped, so without them each query fails `failed-precondition` at exactly the point where the data is already gone.
   8. `userRef.delete()`; a failure → `HttpsError('internal','account delete failed')`.
   9. `admin.auth().deleteUser(phone)` **last**, because a live token from the deleted account could re-create `users/{phone}` (the rules grant `create` to whoever holds a uid equal to that phone). `auth/user-not-found` is normal — a custom token only materialises an Auth record once it has been signed in with (`index.js:2407-2412`).
   10. Returns `{done:true, deleted:<n>}`.
5. Client on any throw: `showAlertToast('تعذر حذف الحساب, برجاء المحاولة مرة أخرى')` and clears the spinner (`profile_page.dart:884-890`).
6. On success: `Session.signOut()`, `prefs.remove('phone')`, `userPhone = null`, `isGuestUser = false`, `restartApp(context)`.

### Journey 11 — Moderator deletes a review (`deleteReview`)

1. Caller must be signed in → else `HttpsError('unauthenticated','sign-in required')`.
2. `MODERATOR_PHONES.includes(request.auth.uid)` → else `console.warn('deleteReview: refused')` + `HttpsError('permission-denied','moderators only')`.
3. `data.subjectPhone` and `data.reviewId`, both trimmed strings, both required → else `HttpsError('invalid-argument','subjectPhone and reviewId are required')`.
4. Either containing `'/'` → `HttpsError('invalid-argument','ids may not contain a slash')`. Both go into a path by concatenation, so a slash would address some other document entirely.
5. `users/{subjectPhone}/reviews/{reviewId}.delete()`; a throw → `HttpsError('internal','delete failed')`.
6. Returns `{deleted:true}`.
7. The delete fires `onReviewWritten`, which recomputes the aggregates. `deleteReview` deliberately never touches them itself — that is what stops the two disagreeing (`index.js:2134-2138`).

### Journey 12 — Any inbox document becomes a push

1. `onNotificationCreated` fires on `users/{phone}/notifications/{id}` create.
2. **Guard:** both `title` and `body` empty (or non-string) → return.
3. **Branch — block.** `hasBlocked(phone, notification.actorPhone)` → the push is suppressed but **the inbox row is left in place**. The client hides the row locally (`BlockedUsers` is local-first, works offline and for guests), and deleting the document here would fight that and destroy the record on a later unblock (`index.js:739-743`).
4. `pushToUser(phone, {title: title || 'مقاولون', body, data:{type, targetId, targetType, notificationId}})`.
5. `pushToUser` (`index.js:646-709`):
   1. `tokensFor(phone)` reads **all** of `users/{phone}/fcmTokens`, keeping `{token, ref}` pairs whose `token` is a non-empty string.
   2. Zero tokens → returns `0` (no error; the row still exists in the inbox).
   3. `stringifyData` drops `undefined`/`null` and `String()`s the rest — FCM's data payload must be flat strings, and a number or `null` throws at send time and would fail the whole multicast.
   4. `sendEachForMulticast` in chunks of 500 (`FCM_MULTICAST_LIMIT`), with `notification:{title, body}`, `android:{priority:'high', notification:{channelId:'mokawlon_default', sound:'default'}}`, `apns:{payload:{aps:{sound:'default'}}}`. **No `badge` key, deliberately** — it was hardcoded to `1`, nothing ever cleared it, and the first push an install received left a permanent "1" on the icon (`index.js:671-681`).
   5. A whole-batch throw is a transport/credentials problem and **never** a reason to delete tokens.
   6. Per-response: success → `delivered++`; error code in `{messaging/registration-token-not-registered, messaging/invalid-registration-token, messaging/invalid-argument}` → the token's ref is queued for deletion; anything else → `console.warn` only.
   7. Dead tokens are deleted with individually-swallowed errors.

---

## 3. State model

This is the TypeScript type layer. **Field names and types below are exact.**
Where a Dart type and a Firestore encoding differ, both are given.

### 3.0 The tolerant-coercion layer (`json_parsing.dart`) — port this first

Production documents are not schema-checked: fields go missing, and numeric
values are stored sometimes as `String`, sometimes `int`, sometimes `double`.
Every `fromJson` in the app funnels through these, because assigning a raw value
into a non-nullable field throws inside `.map()` and takes a whole page down.
The TypeScript port must reproduce them exactly or the web app will render
differently from the app on real data.

| Helper | Behaviour | TS signature |
|---|---|---|
| `asString(v, {fallback:''})` | `null`→fallback; `String`→as-is; `num`→`v.toString()` unless non-finite→fallback; `bool`→`'true'`/`'false'`; anything else→fallback | `asString(v: unknown, fallback = ''): string` |
| `asNonEmptyString(v, {required fallback})` | `asString(v)`; if the result is `''`, return `fallback` | `asNonEmptyString(v: unknown, fallback: string): string` |
| `asNum(v, {fallback:0})` | `num`→finite ? v : fallback; `bool`→`1`/`0`; `String`→`num.tryParse(v.trim())` when finite; else fallback | `asNum(v: unknown, fallback = 0): number` |
| `asDouble(v, {fallback:0})` | `asNum(...).toDouble()` | same as `asNum` in JS |
| `asNullableNum(v, {corruptFallback:0})` | `null`→**`null`**; `num`→finite ? v : corruptFallback; blank string→`null`; else `asNum(v, fallback: corruptFallback)`. **Nullability is load-bearing**: the UI reads `commulativeRating == null` as "not rated yet" and force-unwraps it elsewhere, so a stored `NaN` must become `0`, never `null` | `asNullableNum(v: unknown, corruptFallback = 0): number \| null` |
| `asBool(v, {fallback:false})` | `bool`→v; `num`→`v !== 0`; `'true'`/`'false'` (trimmed, lower-cased)→bool; else fallback | `asBool(v: unknown, fallback = false): boolean` |
| `asList(v)` | `List`→**a fresh growable copy**; `Iterable`→`toList()`; else `[]`. Always a new array — the UI mutates `services`, `assessments` and `projects` in place | `asList(v: unknown): unknown[]` |
| `parseLoosePrice(raw)` | see below | `parseLoosePrice(raw: string): number \| null` |

`parseLoosePrice` (`json_parsing.dart:106-144`) reads the **first** number in free
text and returns `null` when there is none. Algorithm, in order:

1. trim; empty → `null`;
2. fold `٠-٩` (U+0660–0669) and `۰-۹` (U+06F0–06F9) to ASCII, `٫` (U+066B) → `.`, `٬` (U+066C) and `'` (U+0027) → `,`;
3. first match of `/\d+(?:[.,]\d+)*/`;
4. if it contains `,`: `^\d{1,3}(?:,\d{3})+(?:\.\d+)?$` → thousands, strip commas; otherwise treat the comma as a decimal point;
5. if it contains more than one `.`: must match `^\d{1,3}(?:\.\d{3})+$` (European thousands) or return `null`; then strip the dots;
6. parse; `null`, non-finite or `<= 0` → `null`.

Two real failures it exists to prevent: `"من 500 إلى 1000 ريال"` used to become
`5001000` (a fictional five-million-riyal listing at the top of الأعلى سعرًا), and
`"٥٠٠٠ ريال"` used to parse as `null` and sink to the bottom of both price sorts.

`normalizeArabic` (`lib/data/arabic_text.dart`) is the other shared primitive —
every `matchesQuery` folds both sides through it. Drop U+0640 (tatweel) and
U+064B–U+0652 (harakat incl. shadda), then map
`أ إ آ ٱ ء → ا`, `ة → ه`, `ى ئ → ي`, `ؤ → و`, then `trim()`.

### 3.1 Date encodings — there are four, and they are not interchangeable

| Encoding | Where | Notes |
|---|---|---|
| **Dart `DateTime.now().toString()`** — `'2026-09-02 14:30:00.000'` | `date` on almost everything, `askedServices`/`goods` **document ids**, `replyDate`, `resolvedAt`, `decidedAt` (moderator path), `expiresAt` on ads, `hiredAt`… | Lexicographically ordered, so a Firestore string sort on it is chronological, and comparing two of them never throws the way `DateTime.parse` can. **Contains a space, not a `T`** — `new Date(s)` in JS parses it in most engines but is not spec-guaranteed; convert explicitly. |
| **ISO-8601 string** | `createdAt` on `reports`; `verifiedAt`, `ratingUpdatedAt`, `hiredAt`, `decidedAt`/`seededAt` written by the server; `blocked.createdAt` | `new Date().toISOString()` / `DateTime.toIso8601String()` |
| **Firestore `Timestamp`** | `createdAt` on `users/{phone}/notifications/*`; `sentAt` on chat messages; `lastMessageAt` on threads; `updatedAt` on `fcmTokens` | Always written with `FieldValue.serverTimestamp()`. **Never write a string here** — the inbox is `orderBy('createdAt','desc')`, Firestore orders *across* types before it orders within one, and strings sort **after** timestamps, so a string does not land at "now", it lands above every real notification that user will ever receive, permanently (`index.js:1044-1049`, `1265-1270`, `1878-1890`). Two functions shipped with this bug and were fixed; rows already delivered with a string keep their wrong position forever. |
| **Epoch millis (number)** | `expiresAt`, `lastSentAt`, `verifiedAt` inside `otp_requests`; `windowStart`, `lastSeenAt` inside `otp_ip_limits` | Plain `Date.now()` numbers, server-only |

Two tolerant readers exist and must be ported:

* `parseNotificationDate(v, {fallback})` (`notification_model.dart:292-308`) — `Timestamp`→`toDate()`; `DateTime`→itself; finite `num`→`abs() < 1e11` treated as **seconds** (`*1000`) else millis; `String`→`DateTime.tryParse`; else `fallback ?? DateTime.now()`. Falling back to "now" keeps a `serverTimestamp` that reads back `null` for one frame at the top of the list instead of in 1970.
* `parseChatDate(v)` (`chat_message_model.dart:65-77`) — same idea, threshold `> 99999999999`, string fallback `DateTime.now()`.

---

### 3.2 `UserModel` — `users/{phone}` (`company_model.dart`)

Document id **is** the phone in `+digits` shape. World-readable.

| Field | Dart | Firestore | `fromJson` | In `toJson`? | Notes |
|---|---|---|---|---|---|
| `name` | `String` | string | `asString` | ✅ | |
| `location` | `String` | string | `asString` | ✅ | city from `AllCities` |
| `date` | `String` | string | `asString` | ✅ | `DateTime.now().toString()`; the directory's secondary sort key |
| `serial` | `String` | string | `asString` | ✅ | |
| `imageUrl` | `String` | string | `asString` | ✅ | |
| `hourlyRate` | `String` | string **or number** | `asString` | ✅ | semantically numeric, stored as text |
| `aboutMe` | `String` | string | `asString` (default `''`) | ✅ (`"aboutMe"`) | |
| `phone` | `String` | string | `asString` | ✅ | |
| `stars` | `String` | string **or number** | `asString` | ✅ | legacy |
| `services` | `List` (dynamic) | array\<string\> | `asList` | ✅ | trades; `array-contains` target |
| `jobsDone` | `List` | array | `asList` | ✅ | |
| `assessments` | `List` | array | `asList` | ❌ | legacy reviews array, **server-owned** |
| `comments` | `List` | array | `asList` | ❌ | legacy, **server-owned** |
| `projects` | `List` | array\<map\> | `asList` | ✅ | each element parses as `ProjectModel` |
| `goods` | `List` | array | `asList` | ✅ | |
| `commulativeRating` | `num?` | number | `asNullableNum` | ❌ | `null` = never rated; a stored `NaN` becomes `0`, **never** `null` |
| `wasCustomer` | `bool` | bool | `asBool` (fallback `false`) | ✅ | `false` ⇒ contractor |
| `isAvailable` | `bool` | bool | `asBool(fallback: **true**)` | ✅ | absent ⇒ available |
| `ratingCount` | `int?` | number | `e['ratingCount']==null ? null : asNum(...).toInt()` | ❌ | server-owned |
| `ratingScore` | `num?` | number | `asNullableNum` | ❌ | server-owned; **the directory's `orderBy` key**; *deleted*, not zeroed, for unrated accounts |
| `criteriaAvg` | `Map<String,dynamic>` | map | `e is Map ? Map.from(e) : {}` | ❌ | server-owned; keys are `ReviewCriterion` names |
| `quoteResponses` | `int` | number | `asNum(...).toInt()` (default 0) | ✅ | client-incremented |
| `quoteResponseMinutes` | `num` | number | `asNum` (default 0) | ✅ | client-incremented |
| `verificationStatus` | `VerificationStatus` | string enum name | `verificationStatusFrom` → `unverified` on anything unknown | ❌ | **server-owned** |
| `verifiedAt` | `String` | ISO string or `''` | `asString` | ❌ | server-owned |
| `verificationNote` | `String` | string | `asString` | ❌ | server-owned |

**`toJson` omissions are load-bearing, not tidiness** (`company_model.dart:180-191`).
The nine omitted fields are all refused to client SDKs by
`serverOwnedOnCreate`/`serverOwnedOnUpdate` in `firestore.rules.next:333-387`.
One is fatal rather than cosmetic: the map used to emit `commulativeRating: null`
on every signup, and the create rule denies an explicit null on a server-owned
field, so **account creation failed outright**.

Derived getters (pure, port as functions):

* `isVerified` = `verificationStatus === 'verified'` only. `pending` draws nothing to other people.
* `reviewCount` = `ratingCount ?? assessments.length`.
* `responseMinutes` = `quoteResponses < 3 || quoteResponseMinutes <= 0 ? null : quoteResponseMinutes / quoteResponses`. **Three is the floor** — one fast answer is luck, two is coincidence.
* `responseLabel` — `<90` → `'خلال ساعة'`; `<1440` → `'خلال {round(m/60)} ساعات'`; else `days = round(m/1440)`, `1` → `'خلال يوم'`, `2` → `'خلال يومين'`, else `'خلال {days} أيام'`.
* `respondsFast` = `responseMinutes != null && responseMinutes <= 480`.

### 3.3 `VerificationStatus`, `VerificationDocument`, `VerificationRequest`, `VerificationRules` (`verification.dart`)

```ts
type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
// labels: غير موثق | قيد المراجعة | موثق | مرفوض
// unknown/absent → 'unverified' (the safe direction)
// canSubmit: status === 'unverified' || status === 'rejected'

type VerificationDocument = 'commercialRegistration' | 'freelanceCertificate';
// labels: السجل التجاري | وثيقة العمل الحر
// hints:  رقم مكوّن من 10 أرقام | رقم الوثيقة كما يظهر في منصة العمل الحر
// unknown/absent → 'commercialRegistration'
```

`verificationRequests/{contractorPhone}` — **write-only from a client** (`allow read: if isModerator()`), because these hold commercial registration numbers.

| Field | Dart | Firestore | `fromJson` fallback | In `toJson`? |
|---|---|---|---|---|
| `contractorPhone` | `String` | string | `''` | ✅ |
| `contractorName` | `String` | string | `'مقاول'` | ✅ |
| `document` | `VerificationDocument` | enum name | `commercialRegistration` | ✅ (`.name`) |
| `documentNumber` | `String` | string, digits only | `''` | ✅ |
| `submittedAt` | `String` | string | `''` | ✅ |
| `documentPath` | `String` | **Storage object path, not a download URL** | `''` | ✅ |
| `status` | `String` | string | `'pending'` | ✅ — **always the literal `'pending'`**, never the model's own value |
| `note` | `String` | string | `''` | ❌ |
| `documentScanned` | `bool` | bool | `json['documentScanned'] === true` | ❌ |
| `documentMatches` | `bool?` | bool | `is bool ? v : null` — **`null` = unknown, not "no"** | ❌ |
| `documentScanNote` | `String` | string | `''` | ❌ |
| `registryOutcome` | `String` | string | `''` | ❌ |
| `registryName` | `String` | string | `''` | ❌ |
| `decidedBy` | `String` | string | `''` | ❌ |
| `decidedAt` | `String` | string | `''` | ❌ |

The server also writes `registryDetail` onto the request (`index.js:1030`) but the
Dart model **does not read it** — it exists only for a human triaging the console.

`documentPath` is a path and never a download URL, deliberately: a Firebase
download URL carries a token that grants access regardless of `storage.rules`
(`verification.dart:139-148`).

`VerificationRules` — client-side format check, mirrored server-side by
`describeNumberProblem`:

| Case | Client message (`verification.dart:239-259`) | Server message (`index.js:782-793`) |
|---|---|---|
| empty | `أدخل رقم الوثيقة` | `لم يتم إدخال رقم الوثيقة` |
| CR, length ≠ 10 | `رقم السجل التجاري يتكون من 10 أرقام` | identical |
| freelance, length < 6 or > 20 | `رقم الوثيقة غير صحيح` | identical |

**The empty-value message differs between the two.** Client and server are not in
sync on that one string.

### 3.4 `RateModel` + `ReviewCriterion` (`rate__model.dart`)

Document id: `{raterPhone}|{projectDate}` (`ReviewsFirestore.idFor`). Migrated rows
use `{rater}|legacy-{date}` and duplicates get `…|2`, `…|3` — which is exactly why
the id is **carried, not derived** (`rate__model.dart:76-93`).

```ts
type ReviewCriterion = 'workmanship' | 'punctuality' | 'cleanliness' | 'priceAccuracy';
// labels: جودة التنفيذ | الالتزام بالمواعيد | نظافة الموقع | مطابقة السعر للعرض
```

| Field (Dart name) | Wire name | Type | `fromJson` | Written when |
|---|---|---|---|---|
| `rateAdderPhone` | **`raterPhone`** (new) / `rateAdderPhone` (legacy) | string | `asNonEmptyString(e['raterPhone'], fallback: asString(e['rateAdderPhone']))` | **always** |
| `date` | `date` | string | `asString` | always |
| `rate` | `rate` | `double` | `asDouble` — Firestore collapses `4.0` to an int, so `as double` throws on every whole-number rating that round-tripped | always |
| `subjectPhone` | `subjectPhone` | string | `asString` | only when non-empty |
| `raterName` | `raterName` | string | `asString` | only when non-empty |
| `raterImageUrl` | `raterImageUrl` | string | `asString` | only when non-empty |
| `body` | `body` | string | `asString` | only when non-empty |
| `projectDate` | `projectDate` | string | `asString` | only when non-empty |
| `reply` | `reply` | string | `asString` | only when non-empty |
| `replyDate` | `replyDate` | string | `asString` | only when non-empty |
| `criteria` | `criteria` | `Map<ReviewCriterion,double>` ↔ `{name: number}` | `_criteriaFrom` | only when non-empty |
| `_id` | — (the doc id) | string? | passed in from the snapshot | never |

`_criteriaFrom` walks `ReviewCriterion.values` (never the stored keys), skips
`null`, and keeps only `score > 0`, stored as `score.clamp(1,5)`. Unknown keys are
dropped, so a criterion added in a later build cannot make an older one throw.

`toJson` emits **both** `raterPhone` and `rateAdderPhone`? No — it emits
`rateAdderPhone`, `date`, `rate` in the base map and then adds
`json['raterPhone'] = rateAdderPhone` unconditionally (`rate__model.dart:145-158`).
So a fresh review carries **both** spellings.

Derived: `isVerified` = `projectDate.trim().isNotEmpty`; `hasBody`; `hasReply`;
`displayName` = `raterName.trim()` or `'عميل'`.

`canReviewContractor({customerPhone, hiredForProject, existingReviews})` — pure
(`rate__model.dart:235-252`): false when `customerPhone` is blank, false when
`hiredForProject` is null/blank, false when an existing review has the same
`rateAdderPhone` **and** the same `projectDate`; otherwise true. **Not a security
boundary** — the rules are (`hiredTogether()`).

Limits: `kMaxReviewBodyChars = 400`, `kMaxReviewReplyChars = 300` — both mirrored
in `firestore.rules.next:491, 514`.

### 3.5 `HireRecord` — `users/{customerPhone}/hires/{contractorPhone}` (`hire_record.dart`)

**No client may write this** (`allow write: if false`). Only
`onApplicationApproved` (Admin SDK) does. Read is restricted to the two parties.

| Field | Dart | Firestore | `fromJson` | Notes |
|---|---|---|---|---|
| `contractorPhone` | `String` | string | `asString` | |
| `serviceDate` | `String` | string | `asString` | **display pointer** — the most recent hire. Shown, not checked. Only ever advanced |
| `serviceDates` | `List<String>` | array\<string\> | `asList(...).map(asString).where(isNotEmpty)` | **the field the review rule matches `projectDate` against.** Empty on pre-migration records |
| `contractorName` | `String` | string | `asString` | |
| `projectSummary` | `String` | string | `asString` | 120-char excerpt of `serviceDetails` |
| `hiredAt` | `String` | ISO string | `asString` | |

`covers(projectDate)` — trim; blank → false; if `serviceDates` non-empty →
`serviceDates.contains(wanted)`; else `serviceDate.trim() === wanted`.
`latestProject` — `serviceDate.trim()` if non-empty, else `serviceDates.last`, else `''`.

### 3.6 `AskedService` — `users/{customerPhone}/askedServices/{date}` (`asked_service_model.dart`)

Document id **is** `date`.

```ts
type AskedServiceStatus = 'open' | 'inProgress' | 'completed' | 'closed';
// labels: مفتوح | قيد التنفيذ | مكتمل | مغلق
type AskedServiceFilter = 'all' | 'open' | 'closed';
const kMaxRequestImages = 6;
```

| Field | Dart | Firestore | `fromJson` | In `toJson`? |
|---|---|---|---|---|
| `customerName` | `String` | string | `asString` | ✅ |
| `customerImageUrl` | `String` | string | `asString` | ✅ |
| `customerPhone` | `String` | string | `asString` | ✅ |
| `serviceDetails` | `String` | string | `asString` | ✅ |
| `date` | `String` | string | `asString` | ✅ |
| `location` | `String` | string | `asNonEmptyString(fallback: **'الرياض'**)` | ✅ |
| `isOpen` | `bool` (**getter/setter over `status`**) | bool | `asBool(fallback: **true**)` | ✅ |
| `status` | `AskedServiceStatus` | enum name | `_statusFrom(v, isOpen:)` — unknown/absent falls back to `isOpen ? open : closed` | ✅ (`.name`) |
| `completedAt` | `String` | string | `asString` | ✅ |
| `applicationsCount` | `int` | number | `asNum(...).toInt()` | ✅ |
| `views` | `int` | number | `asNum(...).toInt()` | ✅ |
| `services` | `List<String>` | array\<string\> | only `raw is String && trim().isNotEmpty`, **trimmed** — a stray number would render as a chip reading `'3'` | ✅ |
| `budgetMin` | `num` | number | `_budget` | ✅ |
| `budgetMax` | `num` | number | `_budget` | ✅ |
| `images` | `List<String>` | array\<string\> | non-blank strings, trimmed, **capped at 6 in the constructor** | ✅ |
| `inspirationImages` | `List<String>` | array\<string\> | same treatment, same cap | ✅ |
| `isUrgent` | `bool` | bool | `asBool(fallback: false)` | ✅ |
| `locationUrl` | `String` | string | **`mapsUrlOrEmpty(asString(...))`** — gated on the way in as well as at render | ✅ |

`_budget(v)`: `asNum`; `<= 0` → `0`; `> 100000000` → `100000000`. The ceiling
matches `kMaxQuotePrice` so a budget and the quotes compared against it cannot
live on different scales.

`isOpen` is a **derived property with a setter**: `get isOpen => status === 'open'`;
`set isOpen(v) => status = v ? 'open' : 'closed'`. Both spellings go on the wire so
they cannot disagree.

`mapsUrlOrEmpty(raw)` (`asked_service_model.dart:286-307`) — trim; empty or
`length > 500` → `''`; must parse and have scheme `https` or `http`; host must be
in `{maps.google.com, maps.app.goo.gl, maps.apple.com, goo.gl}` **or** be
`google.com`/`www.google.com` with a path starting `/maps`; and `goo.gl` must also
have a path starting `/maps`. Anything else → `''`. This is a phishing gate on a
world-writable field, not a formatting nicety.

`budgetCovers(amount)` — `false` when no budget or `amount <= 0`; a `0` bound does
not constrain.
`matchesQuery(q)` — folds `serviceDetails`, `location` and every trade through
`normalizeArabic`; empty query matches everything.
`matchesServices(offered)` — **`services.isEmpty` matches everyone** (uncategorised
requests stay visible); otherwise compares `.trim()`ed on both sides, because
`jobs` in `data.dart` has an entry with a leading space (`' نقل عفش'`).

### 3.7 `ServiceApplication` — `.../askedServices/{date}/applications/{contractorPhone}` (`service_application_model.dart`)

Document id **is** the contractor's phone — that is what structurally guarantees
one application per contractor per request.

```ts
type ServiceApplicationStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';
// unknown → 'pending'
type SiteVisitStatus = 'none' | 'proposed' | 'confirmed' | 'declined';
// labels: لم تُحدد معاينة | بانتظار التأكيد | موعد مؤكد | تم الاعتذار عن الموعد ; unknown → 'none'
type QuoteMaterials = 'unspecified' | 'included' | 'excluded';
// labels:      لم يحدد | شامل المواد | مصنعية فقط
// shortLabels: المواد غير محددة | شامل المواد | بدون مواد ; unknown → 'unspecified'

const kMokawlonCommissionRate = 0.01;   // 1%, المادة الثانية of the usage agreement
const kMaxQuotePrice = 100000000;
const kMaxQuoteDurationDays = 3650;
```

| Field | Dart | Firestore | `fromJson` |
|---|---|---|---|
| `contractorPhone` | `String` | string | `asString` |
| `contractorName` | `String` | string | `asString(fallback: **'مقاول'**)` |
| `contractorImageUrl` | `String` | string | `asString` |
| `message` | `String` | string | `asString` |
| `date` | `String` | string | `asString` |
| `status` | enum | enum name | `_statusFrom` |
| `price` | `num` | number | `<= 0 → 0`, `> 1e8 → 1e8`, else as-is |
| `durationDays` | `int` | number | `<= 0 → 0`, `> 3650 → 3650`, else `.toInt()` |
| `materials` | enum | enum name | `_materialsFrom` |
| `validDays` | `int` | number | `_validDays`: `<= 0 → 0`, `> 3650 → 3650` |
| `projectSummary` | `String` | string | `asString` |
| `projectLocation` | `String` | string | `asString` |
| `customerName` | `String` | string | `asString` |
| `visitAt` | `String` (mutable) | ISO string or `''` | `asString` |
| `visitStatus` | enum (mutable) | enum name | `_visitStatusFrom` |
| `visitProposedBy` | `String` (mutable) | string | `asString` |

`toJson` writes **every** field. That is why `applyToAskedService` deletes
`visitAt`/`visitStatus`/`visitProposedBy` from the payload on a re-file, and
deletes `status` when the stored status is `approved` — merging the fresh model's
defaults over the stored document blanked a confirmed visit and **silently reset an
approved offer to pending, which `onApplicationApproved` then read as a withdrawal
and answered by deleting the customer's hire record and their right to review**
(`users_firestore.dart:828-847`).

Derived: `isPending`/`isApproved`/`isRejected`/`isWithdrawn`;
`isLive` = pending ∨ approved;
`validUntil` = `validDays <= 0 ? null : DateTime.tryParse(date)?.add(validDays)`;
`isExpiredAt(now)` = `validUntil != null && now > validUntil`;
`isActionableAt(now)` = `isLive && !isExpiredAt(now)` — **the single predicate**
governing the price comparison, the "الأقل سعرًا" badge and the accept button;
`canWithdraw` = status === pending;
`hasPrice` = `price > 0` (`0` means "بعد معاينة الموقع", never "free");
`hasDuration` = `durationDays > 0`;
`hasQuote` = `hasPrice || hasDuration || materials !== 'unspecified'`;
`commission` = `hasPrice ? price * 0.01 : 0`;
`visitDateTime`, `hasVisit`, `visitIsUpcoming`;
`awaitingReplyFrom(phone)` = `visitStatus === 'proposed' && visitProposedBy !== '' && visitProposedBy !== phone`.

### 3.8 `ProjectPlan` + `ProjectStage` — `.../askedServices/{date}/plan/agreement` (`project_plan_model.dart`)

A **fixed** document id (`agreement`), so opening the plan is exactly one read and
two people opening it at once converge on one document. Stages are a list *inside*
the document, not a subcollection — a subcollection would cost one billed read per
stage.

```ts
type StageStatus = 'pending' | 'inProgress' | 'submitted' | 'approved' | 'paid';
// labels: لم تبدأ | قيد التنفيذ | بانتظار اعتماد العميل | معتمدة | تم السداد
// unknown → 'pending'. THE ORDER OF THE CONSTANTS IS THE WORKFLOW.
```

`ProjectStage`: `id` (`asNonEmptyString(json['id'], fallback: asString(json['title']))`),
`title` (`asNonEmptyString(fallback:'مرحلة')`), `amount` (`asNum`),
`status`, `updatedAt` (`asString`), `note` (**`_clampNote(asString(...))`** — trim,
collapse whitespace to single spaces, cut at `maxNoteLength = 280`, applied on the
way **in** as well as out because the document is world-writable).

`canAdvance(next)`: `false` when `next === status`; `true` for the one legal
backwards move `submitted → inProgress` (the customer saying "not done yet"); else
`next.index === status.index + 1`.

`ProjectPlan`: `contractorPhone`, `contractorName` (`asNonEmptyString(fallback:'المقاول')`),
`stages` (only elements that are Maps), `acceptedByContractor`, `ratedByCustomer`,
`ratedByContractor`, `jobRecorded` (all `asBool`), `acceptedAt`, `createdAt`,
`updatedAt` (all `asString`).

Defaults (`_defaultTitles` / `_defaultWeights`, summing to exactly 100):

| # | Title | Weight |
|---|---|---|
| s1 | تجهيز الموقع والحفر | 5 |
| s2 | الأساسات والقواعد | 15 |
| s3 | الهيكل الخرساني (العظم) | 40 |
| s4 | التشطيبات الداخلية | 30 |
| s5 | التسليم النهائي | 10 |

`stagesFromQuote(total)` — non-finite or `<= 0` → `defaultStages()`; otherwise
`round(total * weight / 100)` per stage, and **the rounding remainder
(`total.round() - assigned`) is added to the largest-weight stage** so the stages
sum to exactly `total`.

Derived: `totalAmount`; `paidAmount` (paid only); `dueAmount` (**`approved` only**,
not `approved || paid`); `approvedCount` (`approved || paid`);
`isComplete` = non-empty **and** every stage `paid` (an empty plan is not complete —
`every` on an empty list is `true`, which would declare a fresh plan finished);
`progress` = `stages.isEmpty ? 0 : approvedCount / stages.length` (guarded against NaN);
`shouldRequestRatingFrom({asCustomer})` = `isComplete && !(asCustomer ? ratedByCustomer : ratedByContractor)`.

### 3.9 `NotificationModel` — `users/{phone}/notifications/{id}` (`notification_model.dart`)

```ts
type NotificationType =
  | 'newRating' | 'newComment' | 'serviceRequested' | 'matchingProject'
  | 'goodInterest' | 'applicationUpdate' | 'requestUpdate' | 'contactRequest'
  | 'newMessage' | 'sponsoredAdUpdate' | 'system';
// unknown → 'system' (never throw; the row still renders and the tap still routes)
```

The allowlist is duplicated in `firestore.rules.next:830-836` — a value added to the
enum and not to the rules is a notification the app composes and the database refuses.

| Field | Dart | Firestore | `fromJson` |
|---|---|---|---|
| `id` | `String` | the **document id**, never stored in the body | from the snapshot |
| `type` | `NotificationType` | wire string | `notificationTypeFromWire` |
| `title` | `String` | string | `asString` |
| `body` | `String` | string | `asString` |
| `read` | `bool` | bool | `asBool` (fallback `false`) |
| `createdAt` | `DateTime` | **`Timestamp`** via `serverTimestamp()` | `parseNotificationDate` |
| `targetId` | `String?` | string | `_asNullableString` — **`''` becomes `null`** |
| `targetType` | `String?` | string | `_asNullableString` |
| `actorPhone` | `String?` | string | `_asNullableString` |

`toJson` writes `createdAt: Timestamp.fromDate(createdAt)`, but every real writer
overwrites that key with `FieldValue.serverTimestamp()` before the `set`
(`notifications_firestore.dart:273`).

`NotificationTarget` — `targetId` conventions:

| `targetType` | `targetId` | Composed? |
|---|---|---|
| `worker` | the contractor's phone, `+9665…` | no |
| `good` | `'{ownerPhone}/{goodDate}'` | **yes** |
| `request` | `'{customerPhone}/{askedServiceDate}'` | **yes** |
| `sponsoredAd` | the `sponsoredAds/{id}` document id alone | no |
| `chat` | the deterministic `chats/{chatId}` id | no — **push payload only, never an inbox document** |

`compose(owner, date)` = `` `${owner}/${date}` ``.
`split(id)` uses **`lastIndexOf('/')`** and returns `null` when the separator is at
index `<= 0` or is the last character. Neither a phone number nor a Firestore
document id may contain `/`, which is what makes the last one unambiguous.

### 3.10 `ChatThreadModel` and `ChatMessageModel` (`chat_thread_model.dart`, `chat_message_model.dart`)

`chats/{chatId}` — `chatId = idFor(a,b)`: **strip every non-digit from each number
first, then sort, then join with `_`**. Cleaning before sorting is the fix for a
real bug: `'+'` (0x2B) precedes every digit, so the same two people produced two
different thread ids depending on whether one number carried a leading `+`
(`chat_thread_model.dart:58-73`).

| `ChatThreadModel` field | Dart | Firestore | `fromJson` |
|---|---|---|---|
| `id` | `String` | document id | from the snapshot |
| `participants` | `List<String>` | array\<string\>, **exactly 2** | non-empty strings only, else `[]` |
| `participantNames` | `Map<String,String>` | map phone→name | `rawNames.forEach((k,v) => names['$k'] = asString(v))` |
| `lastMessageText` | `String` | string | `asString` |
| `lastMessageAt` | `DateTime` | **`Timestamp`** | `parseChatDate` |
| `lastMessageSender` | `String` | string | `asString` |
| `unread` | `Map<String,int>` | map phone→number | `asNum(v).toInt()` |
| `projectSummary` | `String` | string | `asString` — written once at creation, **never updated** |

| `ChatMessageModel` field | Dart | Firestore | Notes |
|---|---|---|---|
| `id` | `String` | document id | |
| `senderPhone` | `String` | string | must equal `request.auth.uid` |
| `text` | `String` | string, ≤ 4000 | |
| `sentAt` | `DateTime` | **`serverTimestamp()`** | reads back `null` for one frame on the writing client → `parseChatDate` returns "now" |
| `imageUrl` | `String` | string, ≤ 2048 | **omitted from `toJson` when empty**, not written as `''` — absence is the canonical "no image" |

`ChatFirestore.imagePreviewText = '📷 صورة'` — **duplicated verbatim in
`backend/functions/index.js:1397`**; keep in sync.

Derived: `otherParticipant(myPhone)`; `otherName(myPhone)` (falls back to the
phone); `unreadFor(myPhone)` = `unread[myPhone] ?? 0`; `hasImage`; `isMine(phone)`.

### 3.11 `GoodModel` + `GoodSort` — `users/{phone}/goods/{date}` (`good_model.dart`)

| Field | Dart | Firestore | `fromJson` |
|---|---|---|---|
| `name`, `date`, `phone`, `comment`, `imagesUrl`, `user` | `String` | string | `asString` |
| `price` | `String` | string **or number** | `asString` — semantically numeric but stored as text; a number here used to throw and kill the whole goods page |
| `wasLargeEquipment` | `bool` | bool | `asBool` |
| `location` | `String?` | string | **`e['location'] == null ? null : asString(...)`** — nullable by design, a missing location means "unfiltered" |
| `isAvailable` | `bool` | bool | `asBool(fallback: **true**)` — absent ⇒ still for sale |

`numericPrice` = `parseLoosePrice(price)`; `hasNumericPrice`.
`matchesQuery(q)` folds `name`, `comment` and `location` through `normalizeArabic`.

```ts
type GoodSort = 'newest' | 'cheapest' | 'dearest';  // الأحدث | الأقل سعرًا | الأعلى سعرًا
```

`sortGoods(goods, sort)` — copies the list, then:
1. sold sinks below available, **whatever the sort**;
2. for a price sort, an unpriced listing sinks below every priced one (`"حسب الطلب"` sorts last, never as zero);
3. ties fall back to `b.date.compareTo(a.date)` — **string comparison**, which is chronological here and cannot throw the way `parse` can.

### 3.12 `SponsoredAd` — `sponsoredAds/{id}` (`sponsored_ad_model.dart`)

A **top-level** collection, because both queries that matter cut across authors.

```ts
type SponsoredAdKind   = 'offering' | 'seeking';        // unknown → 'offering'
// labels:     يقدم خدمة | يبحث عن
// formLabels: أقدم خدمة أو منتج | أبحث عن خدمة أو منتج
type SponsoredAdStatus = 'pending' | 'approved' | 'rejected'; // unknown → 'pending'
// labels: قيد المراجعة | منشور | مرفوض
type SponsoredAdFilter = 'all' | 'pending' | 'approved' | 'rejected';
// labels: الكل | قيد المراجعة | المنشورة | المرفوضة
const kMaxAdImages = 4;
const kSponsoredAdDurationDays = 30;
```

`SponsoredAdKind` degrades to `offering`; `SponsoredAdStatus` degrades to
`pending` — **the opposite direction, deliberately**: a build that does not
recognise a status must never render it as approved.

| Field | Dart | Firestore | `fromJson` | In `toJson`? |
|---|---|---|---|---|
| `id` | `String` | **document id** | from the snapshot | ❌ |
| `title` | `String` | string ≤ 80 | `asString` | ✅ |
| `details` | `String` | string ≤ 1500 | `asString` | ✅ |
| `kind` | enum | enum name | `_kindFrom` | ✅ |
| `publisherPhone` | `String` | string | `asString` | ✅ |
| `publisherName` | `String` | string | `asString` | ✅ |
| `publisherImageUrl` | `String` | string | `asString` | ✅ |
| `contactPhone` | `String` | string | `asString` | ✅ |
| `location` | `String` | string | `asString` | ✅ |
| `services` | `List<String>` | array | non-empty strings | ✅ |
| `price` | `String` | string ≤ 40 | `asString` | ✅ |
| `images` | `List<String>` | array | non-empty strings, **capped at 4** | ✅ |
| `date` | `String` | string | `asString` | ✅ |
| `expiresAt` | `String` | string | `asString` | ✅ |
| `status` | enum | enum name | `_statusFrom` | ✅ (**create pins it to `pending`**) |
| `isActive` | `bool` | bool | `asBool(fallback: **true**)` | ✅ |
| `reviewNote` | `String` | string | `asString` | ❌ admin-owned |
| `reviewedAt` | `String` | string | `asString` | ❌ admin-owned |
| `reviewedBy` | `String` | string | `asString` | ❌ admin-owned |
| `views` | `int` | number | `asNum(...).toInt()` | ❌ `FieldValue.increment` only |

Derived: `callablePhone` = `contactPhone.trim() || publisherPhone`; `coverImage` =
`images[0] ?? null`; `isExpired` = **string comparison** `expiresAt.trim() <= DateTime.now().toString()`, empty → never expires; `isLive` = `status === 'approved' && isActive && !isExpired` — the single definition, asked by the strip, the detail page **and** the admin panel; `daysRemaining` = `null` when empty/expired/unparseable, else `left.inHours <= 0 ? 1 : ceil(hours/24)`; `numericPrice` = `parseLoosePrice(price)`; `hasPrice` = `price.trim().isNotEmpty`.

Expiry is enforced **client-side**, not by a scheduled delete: Firestore cannot
express "approved AND not expired AND newest first" without a second range filter
on a different field to the sort, so the query asks for approved-and-newest and the
model drops the stale ones (`sponsored_ad_model.dart:22-28`).

### 3.13 `ContentReport` — `reports/{autoId}` (`content_report_model.dart`)

```ts
type ReportReason = 'spam' | 'offensive' | 'scam' | 'prohibitedGoods'
                  | 'impersonation' | 'other';                    // unknown → 'other'
type ReportedContentKind = 'profile' | 'good' | 'askedService' | 'chatMessage'
                         | 'comment' | 'offer' | 'ideaPhoto' | 'review'
                         | 'sponsoredAd';                          // unknown → 'profile'
type ReportStatus = 'pending' | 'resolved' | 'dismissed';          // unknown → 'pending'
// ReportStatus labels: بانتظار المراجعة | تمت المعالجة | لا يستدعي إجراء
```

**Label drift between Dart and the server** — the push a moderator receives does
**not** say what the report sheet said:

| wire | Dart label (`content_report_model.dart:26-44, 99-122`) | Server `REASON_LABELS`/`KIND_LABELS` (`index.js:108-115`) |
|---|---|---|
| `spam` | محتوى مكرر أو إعلان مزعج | محتوى مكرر أو إعلان مزعج |
| `offensive` | محتوى مسيء أو غير لائق | محتوى مسيء أو غير لائق |
| `scam` | **محاولة نصب أو احتيال** | **محاولة احتيال** |
| `prohibitedGoods` | سلعة أو خدمة ممنوعة | سلعة أو خدمة ممنوعة |
| `impersonation` | **انتحال شخصية أو حساب مزيف** | **انتحال شخصية** |
| `other` | سبب آخر | سبب آخر |
| `profile` | **حساب** | **ملف شخصي** |
| `good` | سلعة | سلعة |
| `askedService` | طلب خدمة | طلب خدمة |
| `chatMessage` | **محادثة** | **رسالة** |
| `comment` | تعليق | تعليق |
| `offer` | عرض سعر | عرض سعر |
| `ideaPhoto` | صورة عمل | صورة عمل |
| `sponsoredAd` | إعلان ممول | إعلان ممول |
| `review` | تقييم | **absent — the push falls back to the raw string `'review'`** |

| Field | Dart | Firestore | `fromJson` | In `toJson`? |
|---|---|---|---|---|
| `reporterPhone` | `String` | string ≤ 20 | plain `is String ? v : ''` (**not** `asString`) | ✅ |
| `reportedPhone` | `String` | string | same | ✅ |
| `kind` | enum | enum name | `kindFrom` | ✅ (`.name`) |
| `reason` | enum | enum name | `reasonFrom` | ✅ (`.name`) |
| `details` | `String` | string ≤ 500 | same | ✅ |
| `contentId` | `String` | string ≤ 200 | same | ✅ |
| `contentSummary` | `String` | string ≤ 1000 | same | ✅ |
| `createdAt` | `DateTime` | **ISO-8601 string** | `DateTime.tryParse(...) ?? DateTime(2000)` | ✅ `toIso8601String()` |
| `status` | `String` | string | `'pending'` when blank | ✅ |
| `id` | `String` | document id | from the snapshot | ❌ |
| `resolvedBy` | `String` | string | `''` | ❌ moderator-owned |
| `resolvedAt` | `String` | string | `''` | ❌ moderator-owned |
| `resolutionNote` | `String` | string ≤ 300 | `''` | ❌ moderator-owned |

`ContentReport.fromJson` uses a **local `str()` helper**, not `asString` — a number
stored in `details` reads as `''` here where it would read as `'3'` elsewhere.

### 3.14 `IdeaPhoto`, `IdeaItem`, `Ideabook` (`idea_model.dart`)

```ts
const kMaxIdeabookItems = 60;      const kMaxIdeabooks = 20;
const kMaxIdeabookTitleLength = 60; const kMaxIdeaNoteLength = 200;
const kMaxIdeaReferenceImages = 6;  // matches kMaxRequestImages
const IDEABOOK_DEFAULT_TITLE = 'أفكاري';
```

`IdeaPhoto` is a **projection, never a stored document** — on the Firebase build it
is built from a contractor's `projects` array; on the build for the new backend from
C7's items (`ideaPhotoFromApi`, `ideas_api.dart`, P-16), where it also carries the
maker's slug (`contractorSlug`) and its own id (`portfolioId`), each written to its
JSON only when non-empty, so a book saved from it carries them. `fromContractor(user)`: returns `[]` for a customer;
`trades` = the user's `services`, stringified, trimmed, non-empty; skips project
entries that are not Maps or have a blank `imageUrl`; **deduplicates by
`IdeaPhoto.idFor(imageUrl)`**; sorts `b.date.compareTo(a.date)`.

`IdeaPhoto.idFor(url)` — the last path segment of a Firebase Storage download URL:
find `'/o/'`, take everything up to `'?'`, then everything after the last
case-insensitive `'%2f'`, then strip any `/`. When the URL is not a Firebase
download URL, fall back to `'u' + hashCode.toUnsigned(32).toRadixString(36)`
(unsigned so no id starts with `-`).

Fields (all `asString`/`asBool`/`asList` tolerant): `imageUrl`, `title`, `note`,
`contractorPhone`, `contractorName`, `contractorImageUrl`, `contractorLocation`,
`contractorVerified` (`asBool`), `trades` (non-blank), `date`, and on the build for the new
backend `contractorSlug`, `portfolioId` and `contractorId` (the maker's account, as a book's copy
carries it from N2; '' on a Firestore projection and for a maker since gone), each written only
when non-empty. `contractorAddress` is what the maker's profile is opened by: the slug, else the
account, else the phone (P-18).

`matchesTrade(t)` — `null`/blank matches everything; compares `normalizeArabic(mine.trim())`.
`matchesCity(c)` — `null`, blank, or `AllCities.cities.first` (`'الكل'`) matches everything.

`IdeaItem` — `{photo: IdeaPhoto, note: String, savedAt: String}`; the photo is
stored **by value**, so a contractor deleting a project does not empty a customer's
book. `id` = `photo.id`.

`Ideabook` — `users/{phone}/ideabooks/{id}` on Firebase, N1–N4 on the build for the new
backend; the id is generated on the device so a book created offline keeps its identity (a v4
uuid, `mintApiId()`, on the API build; a book held under a Firestore id takes its migrated id from
N1's `legacyKey` at the next sync, ideas.md §3.6). `{id, title, createdAt, updatedAt, items[]}`,
and on this device's copy only `pending` (an edit the API's mirror has not taken yet): `encode()`
adds it, `toJson()` — which Firestore's mirror writes — never does. Stamps are compared parsed
(`Ideabook.timeOf`): a phone writes `DateTime.toString()`, the API serves ISO 8601.
`fromJson` **drops any item whose photo has a blank `imageUrl`** — that is how a
partially written document heals itself on the next save.
Derived: `count`, `isEmpty`, `isFull` (`>= 60`), `coverUrl` (`items[0].photo.imageUrl`),
`contains(id)`, `itemFor(id)`, `trades` (every trade in the book, **most common
first**), `referenceImages` (first 6 non-empty image URLs), `contractorPhones` (in
save order, no repeats).
`cleanTitle(raw)` — trim, collapse whitespace, blank → `'أفكاري'`, cut at 60 by `cutText`.
`cleanNote(raw)` — trim, collapse whitespace, cut at 200 by `cutText` (at most that many UTF-16
units, between characters, never inside one; P-19).
`encode()`/`decode()` — JSON for `shared_preferences`; `decode` returns `null` on a
throw or an empty id, so one unreadable book does not cost the others.

### 3.15 `CommentModel`, `ProjectModel` (`comment_model.dart`, `project.dart`)

Both are array elements on `users/{phone}`, both four `String` fields, both read
through `asString`, both `toJson` every field.

* `CommentModel`: `body`, `date`, `commenterName`, `commenterImageUrl`.
* `ProjectModel`: `name`, `date`, `comment`, `imageUrl`.

### 3.16 Pure view models (no Firestore encoding)

These never touch the database. Port them as pure functions.

**`ProfileCompleteness` / `ProfileGap`** (`profile_completeness.dart`) — a customer
scores 100 with no gaps. A contractor scores:

| Weight | Present when | `label` | `why` |
|---|---|---|---|
| 35 | `services.isNotEmpty` | أضف تخصصاتك | بدون تخصصات لن تصلك إشعارات المشاريع الجديدة ولن تظهر في نتائج العملاء |
| 20 | `hourlyRate.trim()` non-empty | حدد سعر ساعة العمل | العملاء يقارنون الأسعار قبل التواصل |
| 20 | `aboutMe.trim()` non-empty | اكتب نبذة عنك | اشرح خبرتك ونوع الأعمال التي تنفذها |
| 15 | `imageUrl.trim()` non-empty | أضف صورة لملفك | الملفات التي تحمل صورة تحظى بثقة أكبر |
| 10 | `projects.isNotEmpty` | أضف أعمالًا سابقة | صور أعمالك السابقة أقوى دليل على جودة تنفيذك |

Gaps are sorted **most costly first**; `topGap` = `gaps[0]`; `shouldPrompt` =
`percent < 70` (deliberately not "anything under 100").

**`QuoteSort` / `QuoteSummary` / `sortApplications`** (`quote_comparison.dart`) —
`QuoteSort = 'newest' | 'cheapest' | 'fastest'` (الأحدث | الأقل سعرًا | الأسرع تنفيذًا).
`QuoteSummary.of(applications, {now})` counts **only** offers where
`isActionableAt(now)`; `total` is the live count, `quotedCount` counts those with
`hasPrice`; `averagePrice = quoted === 0 ? 0 : sum/quoted` (guarded — a stored NaN
has already poisoned an `orderBy` in this codebase once); `shortestDurationDays` is
`0` when nobody stated one; `isComparable` = `quotedCount >= 2`; `spread = highest - lowest`.
`sortApplications` — approved pinned first; then live above non-live; then the
sort key with missing values sinking; then `b.date.compareTo(a.date)`.

**`MyOffer` / `OfferFilter` / `OffersSummary` / `BidHistory`** (`my_offer.dart`) —
`MyOffer` recovers `customerPhone` and `serviceDate` from the document's own path
(a `collectionGroup('applications')` query returns the offer but not the request
above it). `title` = `projectSummary.trim()` or
`'مشروع بتاريخ {serviceDate.substring(0,10)}'` (guarded on length ≥ 10).
`OfferFilter = 'all' | 'pending' | 'approved'` (الكل | قيد المراجعة | مقبولة).
`OffersSummary.of` — rejected offers count in `total` **and nowhere else**;
`commissionOnWon = approvedValue * 0.01`.
`BidHistory.of` — priced offers only; `median` is `priced[(length-1) ~/ 2]`
(**the lower of the two middles**, so every figure shown is a price this contractor
actually quoted); `isUseful` = `pricedCount >= 2`.

---

## 4. Firestore reads and writes (exact paths, filters, orderBy, limits, cursors)

### 4.1 Every path this area touches

| Path | Written by | Read by |
|---|---|---|
| `otp_requests/{digits}` | `requestOtp` (`set merge`), `verifyOtp` (`update`) | `requestOtp`, `verifyOtp` — **denied to every client SDK** |
| `otp_ip_limits/{base64url(ip).slice(0,200)}` | `checkIpQuota` (transaction, `set merge`) | same |
| `serverConfig/wathq` | `wathq.loadConfig` self-seed (`set`) | `wathq.loadConfig`. Rules: `allow read, write: if false` (`firestore.rules.next:1123-1125`) |
| `users/{phone}` | `onVerificationRequestCreated`, `onVerificationRequestDecided`, `onReviewWritten` (all `set merge`), `deleteAccount` (`delete`) | all four, plus `onAskedServiceCreated`'s query |
| `users/{phone}/notifications/{id}` | `onVerificationRequestCreated` (`add`), `onVerificationRequestDecided` (`create`, deterministic id), `onAskedServiceCreated` (batched `set`), `onReviewWritten` (`create`, deterministic id) | `onNotificationCreated` (the trigger payload) |
| `users/{phone}/fcmTokens/{tokenId}` | client only (`PushTokensFirestore`) | `tokensFor` — **`allow read: if false` for every client** |
| `users/{phone}/blocked/{blockedPhone}` | client only | `hasBlocked` |
| `users/{customerPhone}/hires/{contractorPhone}` | `onApplicationApproved` **only** (`allow write: if false`) | `onApplicationApproved`, the review rule's `hiredTogether()`, the profile |
| `users/{phone}/reviews/{reviewId}` | client `create`/`update`; `deleteReview` and `deleteAccount` `delete` (`allow delete: if false` for clients) | `onReviewWritten` |
| `verificationRequests/{contractorPhone}` | client `create`/`update`; both verification triggers `set merge` | both triggers; moderators |
| `reports/{reportId}` | client `add`; moderators `update` | `onContentReportCreated`; moderators |
| `chats/{chatId}` | client | `onChatMessageCreated` |
| `chats/{chatId}/messages/{id}` | client `create` only | `onChatMessageCreated` (the payload) |

### 4.2 Every server-side query, verbatim

| Function | Query | Index needed |
|---|---|---|
| `onAskedServiceCreated` | `users.where('wasCustomer','==',false).where('services','array-contains',trade)[.where('location','==',location)].orderBy('date','desc').limit(12)` — up to 5 of these, stopping at 25 recipients | `users(services CONTAINS, location ASC, wasCustomer ASC, date DESC)` and `users(services CONTAINS, wasCustomer ASC, date DESC)` — both declared |
| `onReviewWritten` (aggregate) | `users/{p}/reviews.where('rate','>=',1).where('rate','<=',5).aggregate({count, average('rate')})` | none (single-field range) |
| `onReviewWritten` (criteria) | `users/{p}/reviews.orderBy('date','desc').limit(min(200, 500-scanned))`, cursor = `startAfter(lastDoc)`, loop until `scanned >= 500` or `page.size < pageSize` | automatic single-field on `date` |
| `deleteAccount` (per subcollection) | `<collection>.limit(300)` repeatedly — **no cursor**, because deleted documents cannot come back so "the first 300 again" always advances | none |
| `deleteAccount` (requests) | `users/{p}/askedServices.select().limit(50)` — `select()` with no fields returns ids only, and an account's requests carry the longest text in the database | none |
| `deleteAccount` (sweep 1) | `collectionGroup('reviews').where('raterPhone','==',phone)` | **`reviews.raterPhone` COLLECTION_GROUP ASC** (declared under `fieldOverrides`) |
| `deleteAccount` (sweep 2) | `collectionGroup('hires').where('contractorPhone','==',phone)` | **`hires.contractorPhone` COLLECTION_GROUP ASC** (declared) |
| `tokensFor` | `users/{phone}/fcmTokens.get()` — the whole collection, unbounded | none |

**The two collection-group indexes must be deployed before `deleteAccount` is.**
Firestore's automatic single-field indexes are collection-**scoped**, not
collection-group-scoped; without them each sweep fails `failed-precondition` at
exactly the point where the account's own data is already destroyed
(`index.js:2342-2350`).

### 4.3 Client-side queries in this area

| Class | Query | Page size / cursor |
|---|---|---|
| `NotificationsFirestore.fetchPage` | `users/{p}/notifications.orderBy('createdAt','desc').limit(20)`, `startAfterDocument(cursor)` | 20; cursor returned to the caller, never cached in a field (two screens sharing one cursor is what made older list queries skip and duplicate pages) |
| `NotificationsFirestore.watchUnreadCount` | `users/{p}/notifications.where('read','==',false).limit(20).snapshots()` — **deliberately no `orderBy`**, because an equality filter plus an order on another field needs a composite index that has to be created by hand and would fail in production only | 20; `capped` when `docs.length >= 20`, rendered `20+` |
| `ReviewsFirestore.fetchReviews` | `users/{subject}/reviews.orderBy('date','desc').limit(15)`, `startAfterDocument` | 15 |
| `AdminFirestore.fetchReports` | `reports[.where('status','==',s)].orderBy('createdAt','desc').limit(30)`, `startAfterDocument` | 30; index `reports(status ASC, createdAt DESC)` declared |
| `AdminFirestore.fetchVerificationRequests` | `verificationRequests.where('status','==',s).orderBy('submittedAt').limit(100)` | **not paginated** — a moderator triaging needs the whole queue; index `verificationRequests(status ASC, submittedAt ASC)` declared |

### 4.4 Documents the server writes that no model reads

* `otp_requests/{digits}`: `{codeHash: string, expiresAt: number, attempts: number, lastSentAt: number, sendsToday: number, dayStamp: 'YYYY-MM-DD', verified: boolean, verifiedAt?: number}`.
* `otp_ip_limits/{id}`: `{dayStamp, sentToday, windowStart, sentThisHour, lastSeenAt, ip}` — all numbers except `dayStamp` and `ip`.
* `serverConfig/wathq`: `{baseUrl, crPath, authHeader, authPrefix, namePaths[], statusPaths[], activeWords[], enabled, note, seededAt}`.
* `verificationRequests/*.registryDetail` — written, never read by Dart.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

All twelve, in file order. Region `us-central1` for every one.

### 5.1 `requestOtp` — `onRequest`, **`cors: webOrigins()`**, unauthenticated

Secrets bound: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `APPSENDER_APP_KEY`,
`APPSENDER_AUTH_KEY`, `OTP_PEPPER`.

**Request** `POST /requestOtp`, `Content-Type: application/json`, `{ "phone": string }`.

**Responses**

| HTTP | Body | Cause |
|---|---|---|
| 200 | `{success:true, expiresInSeconds:300}` | code sent |
| 405 | `{success:false, error:'method_not_allowed'}` | non-POST |
| 400 | `{success:false, error:'invalid_phone'}` | digits < 8 or > 15 |
| 429 | `{success:false, error:'cooldown', retryAfterSeconds:number}` | < 60 s since the last successful send |
| 429 | `{success:false, error:'daily_limit'}` | 10 sends to this number today (UTC) |
| 429 | `{success:false, error:'ip_daily_limit'}` | 40 sends from this IP today |
| 429 | `{success:false, error:'ip_hourly_limit'}` | 12 sends from this IP in the last hour |
| 500 | `{success:false, error:'not_configured', detail:string}` | a secret is empty or `PLACEHOLDER*` |
| 502 | `{success:false, error:'send_failed', detail:string}` | the gateway refused or was unreachable |

**Client failure handling** — `OtpApi._post` wraps everything in a try/catch and
returns `errorCode:'network'` on any throw, including a JSON parse failure on a
non-JSON body (`otp_api.dart:75-77`). Note that `_post` only reports success when
`statusCode === 200 && payload.success === true`; otherwise it reads
`payload['error']`, so a 5xx with an HTML body becomes `'network'`.

### 5.2 `verifyOtp` — `onRequest`, **`cors: webOrigins()`**, unauthenticated

Secret bound: `OTP_PEPPER`.

**Request** `POST /verifyOtp`, `{ "phone": string, "code": string }`.

**Responses**

| HTTP | Body |
|---|---|
| 200 | `{success:true, token: string \| null}` |
| 405 | `{success:false, error:'method_not_allowed'}` |
| 400 | `{success:false, error:'invalid_request'}` |
| 400 | `{success:false, error:'no_pending_code'}` |
| 400 | `{success:false, error:'expired'}` |
| 429 | `{success:false, error:'too_many_attempts'}` |
| 400 | `{success:false, error:'wrong_code', attemptsRemaining:number}` |

**Side effects:** `attempts+1` on a wrong code; `{verified:true, verifiedAt, attempts:0}`
on a correct one; a Firebase custom token minted for uid `'+' + digits` with claim
`{phone: '+' + digits}`.

**Idempotency:** a correct code **verifies repeatedly** within its 5-minute window
and mints a fresh token each time. This is deliberate (§9.1).

### 5.3 `onNotificationCreated` — `onDocumentCreated`, `users/{phone}/notifications/{notificationId}`

* **In:** the new notification document.
* **Out:** zero or more FCM messages; deletes dead token documents.
* **Guards:** both title and body empty → no-op; `hasBlocked(phone, actorPhone)` → no push, row kept.
* **Payload:** `notification:{title: title || 'مقاولون', body}`, `data:{type, targetId, targetType, notificationId}` (nulls dropped, everything `String()`ed).
* **Idempotency:** none of its own. Eventarc is at-least-once, so a redelivery pushes again. The *writers* carry the deterministic ids that prevent duplicate rows in the first place.
* **Failure:** a whole-batch throw is logged and skipped (tokens are never deleted for it); a per-token failure only deletes the token for the three `DEAD_TOKEN_CODES`.

### 5.4 `onVerificationRequestCreated` — `onDocumentWritten`, `verificationRequests/{contractorPhone}`

Secret bound: `WATHQ_API_KEY` (so `wathq.isConfigured()` can read it).

* **In:** before/after snapshots.
* **Out:** `users/{phone}` merge (`verificationStatus`, `verificationNote`, `verifiedAt`); request mirror (`status`, `decidedAt`, `note`, `documentScanned`, `documentMatches`, `documentScanNote`, `registryOutcome`, `registryName`, `registryDetail`); one inbox row (auto-id).
* **Guards:** withdrawn; `before.submittedAt === after.submittedAt` (the loop guard); `status !== 'pending'`; missing user document.
* **Idempotency:** the `submittedAt` guard makes the mirror write inert. **The inbox row uses `add()`, not a deterministic id** — an Eventarc redelivery of a *genuine* submission would produce a second row and a second push. In practice the `submittedAt` guard only compares before/after within one event, so a true redelivery of the same create event (before = non-existent) re-enters and re-notifies.
* **Failure:** a Vision throw is caught inside `scanDocument` and reported as `{ok:false}`; a Wathq throw is caught inside `lookupCommercialRegistration` and reported as `UNAVAILABLE`. Neither is ever held against the contractor.

### 5.5 `onVerificationRequestDecided` — `onDocumentWritten`, same path

* **In:** before/after.
* **Out:** `users/{phone}` merge; one inbox row at the **deterministic id** `verifDecision|{phone}|{decidedAt || status}`, created with `.create()`.
* **Guards:** withdrawn; `!decidedBy`; `status ∉ {verified, rejected}`; `before.status === status && before.decidedBy === decidedBy`; `decidedBy` not in `MODERATOR_PHONES`.
* **Idempotency:** full. The user merge is idempotent, and `ALREADY_EXISTS` (code `6`) on the inbox `create` is swallowed.

### 5.6 `onAskedServiceCreated` — `onDocumentCreated`, `users/{phone}/askedServices/{serviceDate}`

* **In:** the new request.
* **Out:** ≤ 25 inbox rows, in batches of ≤ 500.
* **Bounds:** `MAX_TRADES_PER_PROJECT = 5`, `PER_TRADE_LIMIT = 12`, `MAX_ANNOUNCE_RECIPIENTS = 25`.
* **Guards:** no trades → no-op; a per-trade query failure is caught and the other trades still run; a batch commit failure is logged and the remaining batches still run.
* **Idempotency:** **none.** The rows use `.doc()` auto-ids, so an Eventarc redelivery writes a second set of up to 25 rows and pushes again. Documented risk, not a bug report — it is a create trigger on a document written once.
* **Why it lives here:** the Flutter app carried this first and it cost the customer up to 5 queries and 25 writes on their own device, against their own connection, before they could put the phone down (`index.js:1165-1177`).

### 5.7 `onChatMessageCreated` — `onDocumentCreated`, `chats/{chatId}/messages/{messageId}`

* **In:** the new message.
* **Out:** one push to the other participant. **No inbox document.**
* **Guards:** no `senderPhone`; both `text` and `imageUrl` empty; missing chat; `participants` not an array; no other participant; recipient has blocked the sender.
* **Idempotency:** none; a redelivery re-pushes.

### 5.8 `onContentReportCreated` — `onDocumentCreated`, `reports/{reportId}`

* **In:** the new report.
* **Out:** one push per moderator (2 today), in parallel; each wrapped in `.catch(() => 0)`.
* **Idempotency:** none; a redelivery re-pushes.
* **Always logs** `{reportId, reportedPhone, kind, reason, delivered}` — `delivered: 0` is the signal that the doorbell is broken and the console is the only route left.

### 5.9 `onReviewWritten` — `onDocumentWritten`, `users/{phone}/reviews/{reviewId}`

* **In:** before/after.
* **Out:** the four aggregates (+ `ratingUpdatedAt`) on `users/{phone}`, inside a transaction; on a fresh create only, one inbox row at `review|{reviewId}` via `.create()`.
* **Recomputed in full, never incrementally** — Eventarc is at-least-once, so a replayed event would double-count and a lost one would under-count, and because the reviews are the only copy of the truth and the average is a bare number, **nothing in the system could tell that it had happened**. A full recompute costs one aggregation query and is self-healing (`index.js:1715-1728`).
* **Idempotency:** full for the aggregates (a recompute is a pure function of the collection) and full for the notification (deterministic id + `create()`).
* **Failure:** aggregate throws → return, leaving stale-by-one aggregates; criteria scan throws → `criteriaAvg` **omitted** from the merge so a stored value is not erased; the user document vanishing mid-transaction → abort.

### 5.10 `onApplicationApproved` — `onDocumentWritten`, `users/{phone}/askedServices/{serviceDate}/applications/{contractorPhone}`

* **In:** before/after.
* **Out:** `users/{customer}/hires/{contractor}` — merged on approval, `arrayRemove`d or deleted on withdrawal. Both inside transactions.
* **Guard:** `wasApproved === isApproved` → no-op. This is what makes a redelivery free.
* **Idempotency:** full. `arrayUnion`/`arrayRemove` are idempotent, and the display-pointer comparison is monotonic.
* **Failure:** a request read failure costs only the `projectSummary` label; a transaction failure is logged and the function returns.

### 5.11 `deleteAccount` — `onCall`, authenticated

**Request:** no parameters at all. The uid is the only input, and it *is* the phone
`verifyOtp` minted — so there is no "delete somebody else's account" parameter to
get wrong.

**Response:** `{done: boolean, deleted: number}`.

**Errors:** `unauthenticated` / `'sign-in required'`; `internal` / `'purge failed'`;
`internal` / `'account delete failed'`.

**Resumable:** on `{done:false}` the client calls again (up to 25 rounds, 2-minute
timeout each). Budget 45 s, page 300, request page 50. The account document is
deleted **last**, so an interrupted purge is always resumable and never leaves a
live account whose data has been half removed.

**Cross-path sweep failures return `{done:false}` instead of throwing**, because by
then the subtree is already gone and a throw would be indistinguishable from
"nothing was deleted, try again".

### 5.12 `deleteReview` — `onCall`, authenticated, **moderators only**

**Request:** `{ subjectPhone: string, reviewId: string }`.
**Response:** `{ deleted: true }`.

| Condition | `HttpsError` |
|---|---|
| no `request.auth.uid` | `unauthenticated` / `sign-in required` |
| uid not in `MODERATOR_PHONES` | `permission-denied` / `moderators only` (+ `console.warn('deleteReview: refused')`) |
| either id missing after trim | `invalid-argument` / `subjectPhone and reviewId are required` |
| either id contains `/` | `invalid-argument` / `ids may not contain a slash` |
| the delete throws | `internal` / `delete failed` |

**No Flutter caller exists.** The web app is the first place this can be wired to a
UI — see §10.

### 5.13 `backend/functions/wathq.js` — the registry module (not itself a function)

Exports `Outcome`, `DISABLED = 'disabled'`, `CONFIG_DOC = 'serverConfig/wathq'`,
`DEFAULT_CONFIG`, `loadConfig`, `isConfigured`, `lookupCommercialRegistration`, plus
`foldArabic`, `nameTokens`, `namesAgree`, `looksActive`, `pick`, `describeShape`
for tests, and the `WATHQ_API_KEY` secret handle.

`DEFAULT_CONFIG` (`wathq.js:70-99`): `baseUrl:'https://api.wathq.sa'`,
`crPath:'/v5/commercialregistration/info'`, `authHeader:'apiKey'`, `authPrefix:''`,
`namePaths:['crName','name','entityName','data.crName','data.name','commercialRegistration.name']`,
`statusPaths:['status.name','status','crStatus','isActive','data.status.name','data.status']`,
`activeWords:['نشط','قائم','سارية','ساري','active','valid']`, `enabled:true`.

**Read this before trusting it:** the endpoint path and every response field name
were written **without access to a Wathq account** and have never executed against
the real service (`wathq.js:12-27`). That is why they are configuration rather than
code, and why `describeShape()` logs a redacted structural view of the first real
response so the mapping can be corrected from a log line.

`lookupCommercialRegistration` outcome table:

| Condition | `Outcome` |
|---|---|
| `!isConfigured()` | `notConfigured` / `'no API key'` |
| `settings.enabled === false` | `notConfigured` / `'disabled in config'` |
| fetch throws (incl. the 8 s abort) | `unavailable` / `err.message` |
| HTTP 404 | `notFound` / `'registry returned 404'` |
| any other non-2xx | `unavailable` / `'registry returned {status}'` |
| body missing or not an object | `unavailable` / `'unparseable response'` |
| `looksActive(status) === false` | `inactive` |
| no `registryName` resolvable | `nameMismatch` / `'registry name not found in response'` |
| `namesAgree(appName, registryName)` | `confirmed` |
| otherwise | `nameMismatch` |

`looksActive` returns `undefined` for an **absent** status — absent is *unknown*,
never "inactive", and that distinction is what decides whether a contractor is
auto-rejected (`wathq.js:294-301`).

`namesAgree(appName, registryName)` (`wathq.js:225-234`): fold both through
`foldArabic` (the same map as `normalizeArabic`, minus the `ء → ا` entry which
`FOLD` **does** include — the two lists match), strip everything outside
`[؀-ۿ\s]`, split on whitespace, drop words of length ≤ 1 and every word
in `NOISE` (`مؤسسه مؤسسة موسسه شركه شركة مصنع مكتب مجموعه للمقاولات المقاولات
مقاولات العامه العامة التجاريه التجارية المحدوده المحدودة ذات مسؤوليه مسئوليه
محدوده وشريكه واولاده ولاولاده فرع الفرعيه`). Agreement requires **every**
distinctive word of the app name to appear in the registry name **and at least two
of them** — a single shared common name is not identification.

---

## 6. Validation rules and error states (exact messages, Arabic where the app shows Arabic)

### 6.1 `OtpApiResult.message` — the toast the login and OTP pages show (`otp_api.dart:24-47`)

| `errorCode` | Arabic |
|---|---|
| `invalid_phone` | رقم الهاتف غير صحيح |
| `cooldown` | برجاء الانتظار قليلا قبل طلب كود جديد |
| `daily_limit` | لقد تجاوزت الحد المسموح لطلب الكود اليوم |
| `send_failed` | تعذر إرسال الكود عبر واتساب، برجاء المحاولة لاحقا |
| `expired` | انتهت صلاحية الكود، برجاء طلب كود جديد |
| `wrong_code` | الكود الذي أدخلته خاطئ |
| `too_many_attempts` | لقد تجاوزت عدد المحاولات المسموح بها |
| `no_pending_code` | برجاء طلب كود جديد |
| `network` | تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت |
| anything else (incl. `not_configured`, `ip_daily_limit`, `ip_hourly_limit`, `method_not_allowed`, `invalid_request`) | حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى |

**The three IP-limit and not-configured codes have no dedicated copy** — a user
throttled by IP is told "an unexpected error occurred".

### 6.2 `OtpPage.checkSmsCode` — the OTP screen's own toasts (`otp_page.dart:288-326`)

| Condition | Arabic |
|---|---|
| empty input | برجاء إدخال الكود |
| `OtpResult.wrongCode` | الكود الذي أدخلته خاطئ |
| `OtpResult.networkError` | تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى |
| `OtpResult.serverError` | تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل |
| `OtpResult.expired` | انتهت صلاحية الكود, برجاء طلب كود جديد |
| `OtpResult.tooManyAttempts` | تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد |
| `OtpResult.noPendingCode` | لا يوجد كود فعال, برجاء طلب كود جديد |
| account creation write failed | تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى |

Resend cooldown (client-side, presentational): `برجاء الانتظار {n} ثانية قبل طلب كود جديد`
(`auth_cubit.dart:173, 191`).

### 6.3 Verification messages the server writes into `verificationNote`

| Situation | Arabic |
|---|---|
| accepted for review | تم استلام طلبك وهو قيد المراجعة |
| no number entered | لم يتم إدخال رقم الوثيقة |
| CR not 10 digits | رقم السجل التجاري يتكون من 10 أرقام |
| freelance number out of 6–20 | رقم الوثيقة غير صحيح |
| OCR ran and the number is not in the image | رقم الوثيقة لا يطابق الصورة المرفقة. تأكد من الرقم ومن وضوح الصورة. |
| registry confirmed | تم التحقق من السجل التجاري |
| registry: no such CR | لا يوجد سجل تجاري بهذا الرقم |
| registry: CR not active | السجل التجاري غير نشط |
| registry: name mismatch | السجل التجاري قائم، وطلبك قيد المراجعة اليدوية |
| moderator approved, no note | تم توثيق حسابك بعد المراجعة |
| moderator rejected, no note | لم يتم قبول طلب التوثيق بعد المراجعة |

Notification titles: `تم توثيق حسابك` / `لم يتم قبول طلب التوثيق` / `تم استلام طلب التوثيق`.

### 6.4 Other server-composed copy

| Where | Arabic |
|---|---|
| matched-project title | مشروع جديد يناسب تخصصك |
| matched-project body | `تم نشر مشروع "{trade}"[ في {location}][ بميزانية حتى {n,nnn ريال}]. قدّم عرضك الآن` |
| new-review title | تقييم جديد |
| new-review body | `{raterName} قام بتقييمك بـ {rate.toFixed(1)} من 5` |
| rater with no name | أحد المستخدمين |
| customer with no name (`onAskedServiceCreated`, logged only) | أحد العملاء |
| report push title | بلاغ جديد |
| chat push, photo with no caption | 📷 صورة |
| chat push, unknown sender name | رسالة جديدة |
| push title fallback | مقاولون |
| OTP WhatsApp body (Appsenders) | `رمز التحقق الخاص بك في مقاولون هو: {code}\nينتهي خلال 5 دقائق. لا تشاركه مع أحد.` |
| `serverConfig/wathq` seed note | إعدادات واثق. المفتاح نفسه في Secret Manager وليس هنا. |

### 6.5 Account deletion (`profile_page.dart:861-890`)

* Dialog title `حذف الحساب`, message `هل أنت متأكد من حذف حسابك نهائيا ؟ سيتم حذف بياناتك وخدماتك ومشاريعك ولا يمكن التراجع عن هذه الخطوة.`, confirm `حذف الحساب`.
* Any throw → `تعذر حذف الحساب, برجاء المحاولة مرة أخرى`.

### 6.6 Numeric limits enforced in three places (model / rules / function)

| Limit | Value | Model | Rules | Function |
|---|---|---|---|---|
| review body | 400 | `kMaxReviewBodyChars` | `isString('body',400)` | — |
| review reply | 300 | `kMaxReviewReplyChars` | `reply.size() <= 300` | — |
| review rate | 1–5 | `clamp(1,5)` on criteria | `rate >= 1 && rate <= 5` | `RATE_MIN`/`RATE_MAX` |
| criteria map | ≤ 8 keys | 4 known keys | `criteria.size() <= 8` | 4-key whitelist |
| quote price | 0–100 000 000 | `kMaxQuotePrice` | — | — |
| quote duration / validity | 0–3650 | `kMaxQuoteDurationDays` | — | — |
| budget bound | 0–100 000 000 | `_budget` | — | — |
| request images | 6 | `kMaxRequestImages` | enforced | — |
| ad images | 4 | `kMaxAdImages` | enforced | — |
| ad title / details / price | 80 / 1500 / 40 | `_Limits` | `isString(...)` | — |
| stage note | 280 | `ProjectStage.maxNoteLength` | mirrored | — |
| ideabook items / books / title / note | 60 / 20 / 60 / 200 | constants | — | — |
| chat message text / imageUrl | 4000 / 2048 | — | `isString` | — |
| report details / summary / contentId | 500 / 1000 / 200 | — | `isString` | — |
| CR digits | exactly 10 | `crLength` | — | `CR_DIGITS` |
| freelance digits | 6–20 | constants | — | `FREELANCE_MIN`/`MAX` |
| `quoteResponses` / `quoteResponseMinutes` | 0–1 000 000 / 0–20 160 000 000 | — | `respondsStatsBounded()` | — |

---

## 7. Animations and transitions

**Not applicable** — this area is server code and plain data classes; it contains
no widgets, no curves and no durations in the animation sense. The only
time-valued constants that reach a user are these, and the web app must honour
them:

| Constant | Value | Effect the user sees |
|---|---|---|
| `CODE_TTL_MS` | 300 000 ms (5 min) | the OTP is valid for five minutes; `expiresInSeconds: 300` comes back on the send |
| `RESEND_COOLDOWN_MS` / `OtpChallenge.resendCooldown` | 60 000 ms | the resend button counts down 60 s; the count is `ceil(remaining_ms / 1000)` so it shows 60 → 1, never 0 |
| `MAX_VERIFY_ATTEMPTS` | 5 | five wrong codes burn the code |
| `MAX_SENDS_PER_DAY` | 10 per number per UTC day | |
| `MAX_SENDS_PER_IP_PER_DAY` / `_HOUR` | 40 / 12 | |
| `TIMEOUT_MS` (Wathq) | 8 000 ms | a hung registry cannot hold a function open |
| `PURGE_TIME_BUDGET_MS` | 45 000 ms | the deletion spinner may run several rounds; each round is at most ~45 s plus overhead |
| `HttpsCallableOptions(timeout:)` | 2 minutes | per `deleteAccount` round |
| `http` timeout on the OTP posts | 30 s | after which the toast is `تعذر الاتصال بالخادم…` |
| `kSponsoredAdDurationDays` | 30 days | an approved ad leaves the strip |

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 The identity model

There are **two identities in this codebase and they are not the same value**:

* `Session.phone` — `FirebaseAuth.instance.currentUser?.uid`, which **is** the phone in `+digits` shape. This is what `request.auth.uid` carries in a rule (`session.dart:37-43`).
* the phone in `SharedPreferences` — the legacy, self-asserted identity that every screen still passes around.

They disagree whenever a session is stale, and **every rule compares against
`request.auth.uid`**, so using the wrong one is a silent `permission-denied` on the
one action a feature exists for (`reviews_firestore.dart:36-40`).
`Session.needsReauth(storedPhone)` returns true for a non-guest stored phone with
no Firebase session; `Session.migrationRequired = true` forces those users back
through login **ahead of** the rules deploy, deliberately, so the re-login spreads
out over the update window while unauthenticated access still works
(`session.dart:104-143`).

### 8.2 What each actor may do

| Actor | Can |
|---|---|
| **anyone, unauthenticated** | `POST /requestOtp`, `POST /verifyOtp` — both endpoints are open, have **no App Check**, and are rate-limited rather than authorised (`index.js:81-87, 242-254`) |
| **any signed-in user** | file a report; send a chat message under their own uid; create their own `sponsoredAds` document at `pending`; bump any ad's `views` by one; write reviews **only** where `hiredTogether(subject)` holds; call `deleteAccount` for themselves |
| **the owner of `users/{phone}`** | everything under their own subtree except `hires` (write: never) and `reviews` (delete: never); mark notifications read; register/retire their own FCM tokens; block/unblock |
| **a moderator** (`+966559020008`, `+966539783865`) | read `reports` and `verificationRequests`; close a report (`status`, `resolvedBy`, `resolvedAt`, `resolutionNote` only); decide a verification (`status`, `decidedBy`, `decidedAt`, `note` only); delete another user's good or request; approve/refuse/take down a sponsored ad (the four review fields only); call `deleteReview` |
| **the Admin SDK (these functions)** | everything — rules are bypassed. This is what makes the server-owned fields meaningful |

### 8.3 Server-owned fields — the strongest guarantee the rules make

`serverOwnedOnCreate(field, initial)` — the field must be **absent or equal to
`initial`** on create. `serverOwnedOnUpdate(field)` — the field must be **absent
from both sides, or present in both and byte-identical**
(`firestore.rules.next:170-181`).

Applied on `users/{phone}` to:
`verificationStatus` (`'unverified'`), `verifiedAt` (`''`), `verificationNote`
(`''`), `commulativeRating` (`0`), `ratingCount` (`0`), `ratingScore` (`0`),
`criteriaAvg` (`{}`), `ratingUpdatedAt` (`''`), `assessments` (`[]`),
`comments` (`[]`) — `firestore.rules.next:333-387`.

**`ratingUpdatedAt` is guarded alongside the other four on purpose**: it is
worthless on its own, but it is what a reconciliation run compares against to
decide whether an aggregate is stale, so an account able to author it could make a
stale rating look freshly computed (`index.js:1865-1870`).

Applied on `sponsoredAds/{id}` to `publisherPhone` and `date`.

### 8.4 The three lists that must not drift

`MODERATOR_PHONES` exists in **three** places and each decides a different half of
the same action (`index.js:2145-2149`):

1. `Moderators.phones` in `lib/data.dart:530-534` — whether the app **draws** the control (the Firebase build's; on the API build the tab follows B1's `isListedModerator` and `Moderators.canModerate` is false, V4);
2. `isModerator()` in `firestore.rules.next:129-132` — whether a client delete **lands**;
3. `MODERATOR_PHONES` in `backend/functions/index.js:99` — who gets the report push, whose verification verdict `onVerificationRequestDecided` will honour, and who may call `deleteReview`.

A disagreement produces a button that fails.

### 8.5 Collections closed in one or both directions

| Path | Read | Write |
|---|---|---|
| `users/{phone}/fcmTokens/*` | **`if false`** — a token is a way to push to somebody's phone | owner only |
| `users/{phone}/hires/*` | the two parties only | **`if false`** — a client-written hire is a customer forging unlimited entitlements to review anyone |
| `users/{phone}/reviews/*` | open | create if `hiredTogether`; update limited to `reply`+`replyDate` by the subject; **delete `if false` for everyone, the subject included** |
| `verificationRequests/*` | moderators only | owner create/update (status pinned `pending`); moderator update of 4 fields; owner delete |
| `reports/*` | moderators only | any signed-in create (status pinned `pending`); moderator update of 4 fields; **delete `if false`** — a report that can vanish is a moderation log that cannot be audited |
| `serverConfig/*` | **`if false`** | **`if false`** |
| `config/*` | open (an outdated client must be able to learn it is outdated) | **`if false`** |
| `otp_requests/*`, `otp_ip_limits/*` | not matched by any rule ⇒ denied | denied |

`serverConfig/wathq` is deliberately **not** under `config/`: that collection is
world-readable on purpose (the minimum supported build), Firestore ORs overlapping
rules, and a writable Wathq endpoint would let somebody point the verification
trigger at a server they control and have it confirm every submission
(`wathq.js:60-68`).

### 8.6 Two authorisation guarantees that only these functions can provide

* **The trust badge.** `verificationStatus` is refused to every client SDK, so the only writers are `onVerificationRequestCreated`, `onVerificationRequestDecided`, and a human in the console. The old build drew a checkmark for anyone who typed a non-empty string into a signup field — a badge the client sets is worth *less* than no badge, because customers act on it (`index.js:872-896`).
* **The directory's sort key.** `ratingScore`, `ratingCount`, `commulativeRating` and `criteriaAvg` are written from `onReviewWritten` and nowhere else. Until this existed the rater's client computed the average and wrote it onto the contractor's profile, which means every account in the directory could set the number the directory is sorted by (`index.js:1495-1508`).

---

## 9. Edge cases, races and guards

### 9.1 OTP

1. **A correct code is replayable for the rest of its 5-minute life, on purpose.** The code used to be destroyed on the first match, which meant a dropped response locked the user out — and after 10 requests, out for the day. On a construction site, patchy signal is the normal case. Leaving the hash in place makes a retry idempotent; the replay window is exactly the window the code was already valid for, and `attempts` still caps guessing (`index.js:441-461`).
2. **`normalizePhone` strips the `+`**, so `otp_requests` is keyed by bare digits while `users/` and the minted uid use `+digits`. `verifyOtp` re-adds it: `` const uid = `+${phone}` `` (`index.js:484`). A uid that disagreed with the document key by one character would make `request.auth.uid == phone` false for *every* user.
3. **`dayStamp()` is UTC.** The 10-per-day cap resets at 03:00 Riyadh time.
4. **The IP throttle fails open**, deliberately: a throttle that failed closed would take login down for everyone the moment Firestore hiccuped (`index.js:322-324`).
5. **`x-forwarded-for` is caller-supplied and spoofable.** It throttles; it does not authorise. App Check is what would make it a guarantee (`index.js:268-273`).
6. **A failed send burns IP quota but not phone quota** — `checkIpQuota` increments before the send, and `otp_requests` is only written after a success.
7. **A token-mint failure still reports success.** `token` comes back `null` and the client's `Session.signIn` returns `false`, which `AuthCubit.verifyCode` now treats as a **failed login** (`OtpResult.networkError`). The server comment describes the older "stay on the legacy unauthenticated path" behaviour; the client has since made it fatal (`index.js:486-496` vs `auth_cubit.dart:124-133`).
8. **The demo accounts take the ordinary path and do get a session.** They used to not: the client skipped both OTP calls for `+201555767011`, so `Session.phone` was `null` and every rule checking `request.auth.uid` refused it once the strict rules went live. That shipped, and Apple rejected the app for it twice — 2.1(a) ("we cannot access the company accounts") and 4.2.2, submission cc0138db, 2 September 2026. The bypass now lives in `requestOtp`/`verifyOtp` instead, which is the only place that can mint a session.
9. `verifyOtp` accepts `code: ''` past the type check (`typeof === 'string'` then `.trim()`), so an empty code reaches the hash comparison and burns an attempt rather than returning `invalid_request`.

### 9.2 Triggers

10. **The self-trigger loop.** Both verification triggers listen to the same path, and each of them writes back to it. `onVerificationRequestCreated` guards on `before.submittedAt === after.submittedAt`; guarding on `status !== 'pending'` alone is not enough, because a well-formed submission is decided *as* `pending`. The emulator produced **167 notifications from one submission** before the guard existed (`index.js:911-926`).
11. **`onVerificationRequestDecided` must ignore automatic decisions**, which it does by requiring `decidedBy` — the automatic path never sets it.
12. **Eventarc is at-least-once.** Three functions defend against it with deterministic ids + `.create()` (`review|{reviewId}`, `verifDecision|{phone}|{decidedAt}`), one with a boundary guard (`onApplicationApproved`), and one by being a pure recompute (`onReviewWritten`'s aggregates). **`onAskedServiceCreated`, `onNotificationCreated`, `onChatMessageCreated` and `onContentReportCreated` have no idempotency at all** — a redelivery re-notifies.
13. **`onReviewWritten` vs `deleteAccount`.** `set(merge)` *creates* a document that does not exist, so a recompute racing the account purge would resurrect the account as a ghost row carrying nothing but a rating, in a world-readable directory. Guarded twice: once before the aggregate query, once **inside** the transaction (`index.js:1886-1893`).
14. **`ratingScore` must be deleted, not zeroed.** Writing `0` would put all ~1,675 accounts into the top-rated feed, every one showing no stars.
15. **`criteriaAvg` must be omitted, not `{}`, when the scan fails.** The write is a merge, so an empty map does not mean "unknown" — it erases the stored bars until somebody happens to review the account again.
16. **`count()` and `average()` must read the same basis.** `count()` counts a document whose `rate` is missing; `average()` skips it. Both are filtered `rate >= 1 && rate <= 5`, which is `isValidScore` written as a query. One asymmetry is named in the code: `toFiniteNumber` in `backend/tools/migrate_reviews.js` also accepts a numeric **string**, and this range does not — a string sorts outside it. It cannot bite today because the create rule requires `rate is number` (`index.js:1789-1795`).
17. **The 500-document criteria window is mirrored, not dropped.** `criteriaWindow` in `backend/tools/migrate_reviews.js` takes the same 500 newest by `date` descending, off the same constant name, and excludes a row with no usable `date` because the `orderBy` excludes it here. Change one, change the other, in the same commit (`index.js:1560-1570`).
18. **`onAskedServiceCreated` filters `isAvailable` in code, not in the query**, because Firestore excludes documents missing a field entirely and `where('isAvailable','==',true)` would drop every account created before the flag existed.
19. **`onApplicationApproved` only moves the display pointer forwards.** A customer with two open requests who accepts on the older one after accepting on the newer would otherwise drag the displayed hire backwards in time. `serviceDates` is untouched by that comparison — the entitlement to review the older project is exactly what must still be added.
20. **A hire with an empty `serviceDates` must not survive.** `hireCovers` would pass the list check and fail on membership, but the profile would still find a document and offer to review a job that no longer exists — hence the `tx.delete(hireRef)`.
21. **The transaction body must be rebuilt per attempt.** `onApplicationApproved` constructs `{...hire, serviceDate}` inside the transaction rather than mutating `hire` in place, because a retry re-runs the body against a changed document (`index.js:2056-2058`).
22. **`applyToAskedService` re-file** must strip `visitAt`/`visitStatus`/`visitProposedBy`, and `status` when the stored status is `approved` — otherwise the fresh model's defaults reset an approved offer to pending, `onApplicationApproved` reads that as a withdrawal, and the customer's hire record **and their right to review** are deleted (`users_firestore.dart:828-847`).
23. **`hasBlocked` fails open.** A Firestore blip must not silence every notification in the app; the cost of the rare wrong call is one push that should have been suppressed (`index.js:619-629`).
24. **Blocked ≠ deleted.** The inbox row is kept and only the push is suppressed, because the client hides the row itself (local-first, works offline and for guests) and deleting here would destroy the record on a later unblock.
25. **Dead-token pruning is narrow.** Only three FCM codes delete a token; anything else (a network blip, a quota trip) is left alone, because deleting a live token because one send failed would silently stop that device receiving anything ever again.

### 9.3 Deletion

26. **Children before parents.** A Firestore subcollection is only reachable through its parent's path, so deleting a request document first leaves every contractor's application under it stored, billed, and undiscoverable by any query — other people's personal data with nothing above it to find them by (`index.js:2240-2247`).
27. **The account document goes last**, so an interrupted purge is always resumable and never leaves a live account whose data has been half removed.
28. **The Auth record goes after the document**, because `firestore.rules.next` grants `create` on `users/{phone}` to whoever holds a uid equal to that phone — a live token from the deleted account could re-create it.
29. **What `deleteAccount` does *not* remove** (verified by reading `ACCOUNT_SUBCOLLECTIONS` and the two sweeps):
    * `sponsoredAds` documents where `publisherPhone == phone`;
    * `reports` filed by (or about) the account;
    * `verificationRequests/{phone}` — which holds their commercial registration number;
    * `chats/{chatId}` and every message in them;
    * `otp_requests/{digits}` and `otp_ip_limits/*`;
    * applications this contractor filed on **other people's** projects (`collectionGroup('applications').where('contractorPhone','==',phone)` is never swept — only `reviews` and `hires` are).
    Some of these are deliberate (a chat is a shared record); `verificationRequests` and the contractor's own applications look like genuine gaps and are listed under open questions.
30. **Deleting an account withdraws the reviews it wrote**, deliberately. It costs something real — a customer can withdraw a review by deleting their account — but the alternative is leaving somebody's name, photo and words on a stranger's public profile after they asked to be erased (`index.js:2352-2365`). Each such delete fires `onReviewWritten` on the *subject's* document, which recomputes their average without `deleteAccount` knowing anything about aggregates.
31. **25 rounds is a safety net against a server bug answering `done:false` forever**, and failing loudly still leaves the account resumable on the next attempt.

### 9.4 Data shape

32. **A string in `notifications.createdAt` is permanent damage.** It sorts above every timestamp row for that user, forever, and is not repairable from the server without rewriting documents users have already read.
33. **Firestore collapses `4.0` to an int**, so `e['rate'] as double` throws on every whole-number rating that round-tripped through the server — hence `asDouble` everywhere.
34. **`commulativeRating` has held `NaN`** in this database (an old client divided a sum by a count derived from the same array; an empty array gave `0/0`). `NaN` reaching a `RatingBar` crashes the widget, so a bad average takes the screen down rather than rendering wrong.
35. **`price` and `hourlyRate` are strings that sometimes hold numbers.** Parsing them eagerly used to take the whole goods page down.
36. **Every status enum degrades rather than throwing**, and the direction is chosen per enum: `SponsoredAdStatus` → `pending` (never render unreviewed content as approved), `SponsoredAdKind` → `offering`, `VerificationStatus` → `unverified`, `ServiceApplicationStatus` → `pending`, `StageStatus` → `pending`, `SiteVisitStatus` → `none`, `QuoteMaterials` → `unspecified`, `NotificationType` → `system`, `ReportStatus` → `pending`, `ReportedContentKind` → `profile`, `ReportReason` → `other`, `AskedServiceStatus` → derived from `isOpen`.
37. **`jobs` in `data.dart` has an entry with a leading space (`' نقل عفش'`)**, which is why `matchesServices` and `matchesTrade` compare `.trim()`ed on both sides — a raw comparison silently never matches it.
38. **`asList` must return a fresh growable list**; the UI mutates `services`, `assessments` and `projects` in place after deserialization.

---

## 10. Web conversion notes

### 10.1 CORS on the OTP endpoints — already opened, but the allowlist is yours to set

`requestOtp` and `verifyOtp` were declared `{..., cors: false}` while the phone
app was the only client — a native app sends no `Origin` header, so nothing
needed opening. They now carry an **explicit origin allowlist** instead
(`index.js:39-63`, `index.js:336`, `index.js:408`):

```js
const WEB_ORIGINS = defineString('WEB_ORIGINS', {
  default: 'http://localhost:3000,https://mokawlon.vercel.app',
});
function webOrigins() {
  return WEB_ORIGINS.value().split(',').map((o) => o.trim()).filter(Boolean);
}
```

* Comma-separated, trimmed, empties dropped. Set it with
  `--set-env-vars WEB_ORIGINS="https://…,https://…"` and **redeploy both
  functions** — a `defineString` is read at deploy time.
* Deliberately a list, never `true`: these endpoints send WhatsApp messages and
  mint credentials, and are rate-limited per phone and per IP, so allowing any
  origin would let someone else's page spend a visitor's quota and burn the
  daily send cap on numbers they do not own (`index.js:43-49`).
* The default covers local development and the Vercel preview domain only. **A
  production domain must be added before launch**, or web sign-in fails at the
  preflight with no server-side error to find.
* The client sends `Content-Type: application/json`, which is not a CORS-simple
  content type, so **both endpoints preflight** — the allowlist has to answer
  `OPTIONS`, which `onRequest`'s `cors` option handles.

Calling them directly from the browser is therefore now supported. A Next.js
Route Handler proxy (`app/api/otp/request/route.ts`) is still worth considering
for a different reason — see §10.3.18, where the IP throttle behaves badly behind
a shared egress address. **Pick one:** direct-from-browser keeps the per-visitor
IP throttle honest; a proxy collapses every visitor onto one IP and needs the
throttle rethought.

### 10.2 What has no browser equivalent

| Mobile mechanism | Web replacement |
|---|---|
| **FCM device tokens in `users/{phone}/fcmTokens`** with `{token, platform, updatedAt}` | Web Push via the Firebase JS SDK `getToken(messaging, {vapidKey})` produces a token of the same shape and `sendEachForMulticast` delivers to it — **but** `android.notification.channelId` and `apns.payload` are ignored, and a web token needs a service worker (`firebase-messaging-sw.js`) at the site root. Register with `platform: 'web'`. Nothing server-side needs to change. |
| **Notification channel `mokawlon_default`** | no equivalent; the browser's own permission model replaces it |
| **The deliberate absence of an APNs badge** | irrelevant on web; do not reintroduce a badge count |
| **`Phoenix.rebirth` / `restartApp(context)`** after sign-out and account deletion | `router.refresh()` + a hard `window.location.assign('/')`, and clear every client cache — the Flutter code restarts because in-memory globals (`userPhone`, `isGuestUser`) outlive the widget tree, and a React app has the same hazard with module-level state and React Query caches |
| **`SharedPreferences`** for the stored phone, ideabooks, blocked users, saved contractors/goods, per-user view dedupe | `localStorage` (per-origin, survives reload) — but note **`views` dedupe becomes per-browser, not per-device**, so a user on two browsers counts twice |
| **`Session.signIn`'s Pigeon `TypeError` recovery** | delete it. That branch exists only because `firebase_auth`'s generated Dart decoder can throw *after* a successful native sign-in; the JS SDK has no such layer |
| **Cloud Vision `textDetection` on `gs://` paths** | unchanged — it runs inside the function, not the client |

### 10.3 What must be rebuilt differently

1. **The whole date layer.** Three of the four encodings in §3.1 are strings, and one of them — `DateTime.now().toString()`, `'2026-09-02 14:30:00.000'` — is **not ISO-8601** (space instead of `T`). `new Date('2026-09-02 14:30:00.000')` parses in V8 but is implementation-defined and will silently differ across engines and time zones. Write one `parseAppDate(s)` that replaces the space with `T` before parsing, and one `formatAppDate(d)` that reproduces the exact format, and use them everywhere. **Do not "clean up" the format** — it is a Firestore sort key on `askedServices`, `goods`, `sponsoredAds.expiresAt` and half the comparators in §3, all of which rely on it being lexicographically ordered.
2. **`Timestamp` vs `Date`.** The Firebase JS SDK returns `Timestamp` objects, not `Date`. Port `parseNotificationDate`/`parseChatDate` to accept `Timestamp | Date | number | string | null` and always return a `Date`. Keep the "`serverTimestamp()` reads back `null` for one frame on the writing client → fall back to now" behaviour, or optimistic rows will jump to 1970.
3. **`FieldValue.delete()` on `ratingScore`.** In the JS SDK this is `deleteField()`. It is not an optimisation — the directory's feed depends on the field being absent.
4. **The tolerant coercion layer is not optional.** A TypeScript `interface` plus `doc.data() as UserModel` will throw or render `undefined` on real production documents. Write explicit `fromX(raw: DocumentData)` converters that call the §3.0 helpers, exactly as the Dart does. Firestore's `withConverter()` is the natural home for them.
5. **`num` is Dart's `int | double`.** In TS everything is `number`; the places that matter are where the Dart calls `.toInt()` (`applicationsCount`, `views`, `durationDays`, `ratingCount`, `unread[phone]`) — use `Math.trunc`, matching Dart's truncation-toward-zero, not `Math.floor`.
6. **`price: 0` means "بعد معاينة الموقع", never "free".** Any TS code that does `if (!price)` will merge two distinct states. Use `hasPrice = price > 0` everywhere, exactly as the Dart does.
7. **`documentMatches: boolean | null`** — `null` is "the scan never ran or failed", not "no". Do not model it as `boolean`.
8. **`location: string | null` on `GoodModel`** is the only nullable string in the model layer, and it means "unfiltered". Every other absent string is `''`.
9. **The `deleteAccount` loop** is a `for (let i = 0; i < 25; i++)` calling `httpsCallable('deleteAccount')` on `getFunctions(app, 'us-central1')` until `data.done === true`. Keep the 2-minute per-call timeout and the 25-round cap, and keep the ordering: retire the push token → call the function → sign out → clear storage → hard reload.
10. **`deleteReview` has no UI anywhere.** The web app is the first opportunity to build the moderator surface: a route guarded by `Moderators.contains(session.uid)` that calls `httpsCallable('deleteReview')({subjectPhone, reviewId})` and handles the five `HttpsError` codes in §5.12. The Firestore rules already deny a client delete, so this callable is the only route.
11. **The three moderator lists** (§8.4) must become **one** in the web app — import a single `MODERATORS` constant — but it still has to agree with `backend/functions/index.js:99` and `firestore.rules.next:131`, which are separate runtimes. Add a test that reads all three files and asserts equality.
12. **Report labels are duplicated in JS and Dart and have already drifted** (§3.13). Define `REASON_LABELS`/`KIND_LABELS` once in TS, and **add the missing `review` entry** so a report on a review does not push the raw string `'review'` to a moderator.
13. **`'📷 صورة'` exists in two files** (`chat_firestore.dart:181`, `index.js:1397`). Same treatment: one constant in the web app, still manually synced with the function.
14. **Arabic text handling.** `normalizeArabic` and `foldArabic` iterate Dart *runes* (code points). In JS use `for (const ch of s)` or `Array.from(s)`, **never** `s[i]` — the latter iterates UTF-16 units and would split any astral character. All the folded characters are BMP, so the risk is only in text the user pastes, but the emoji in `'📷 صورة'` is astral.
15. **Client-side search stays client-side.** `matchesQuery` on goods, requests, ads and idea photos runs over the pages already fetched, because Firestore has no substring search and the alternatives are outside this project's read budget. Do not replace it with a server round-trip; do keep the "empty query matches everything" rule so clearing the box restores the feed rather than emptying it.
16. **Ad expiry stays client-side** for the reason in §3.12 — the composite query cannot express it. A Next.js Server Component fetching approved-and-newest must apply `isLive` in JS after the fetch, exactly as the Flutter model does.
17. **`otp_requests`/`otp_ip_limits`/`serverConfig` are unreadable from any client.** A web admin page cannot show OTP state; it would need its own callable.
18. **Rate limiting by IP will behave differently.** Behind Vercel/Cloudflare the `x-forwarded-for` chain is longer, and if the web app proxies OTP through its own route handler (§10.1) **every user shares the proxy's egress IP** — 40 sends/day for the entire site. Either forward the real client IP in the proxied request body/header and change `callerIp` to trust it (only safe if the endpoint is not otherwise reachable), or raise `MAX_SENDS_PER_IP_PER_DAY`, or drop the IP throttle in favour of the platform's own.
19. **`Session.migrationRequired`** — the web app has no shipped-binary rollout window, so this flag can be `true` unconditionally from day one: no session ⇒ login screen.
20. **The demo accounts need nothing from the web app.** They are `requestOtp`/`verifyOtp` behaviour now, so a web client that calls those two endpoints normally signs into `+201555767011` or `+201555767012` with the fixed code from `backend/functions/.env` and gets a real session. Do not reintroduce a client-side skip: the Flutter app had one, it never minted a session, and it is what got the iOS submission rejected.

### 10.4 Suggested TypeScript file layout

```
src/lib/firestore/
  coerce.ts        // §3.0 — asString, asNum, asBool, asList, asNullableNum,
                   //        parseLoosePrice, normalizeArabic, parseAppDate
  dates.ts         // §3.1 — parseNotificationDate, parseChatDate, formatAppDate
  models/
    user.ts  verification.ts  review.ts  hire.ts  askedService.ts
    application.ts  projectPlan.ts  notification.ts  chat.ts  good.ts
    sponsoredAd.ts  report.ts  ideabook.ts  comment.ts  project.ts
  converters.ts    // withConverter() wiring, one per collection
src/lib/functions/
  callables.ts     // deleteAccount (25-round loop), deleteReview
src/app/api/otp/
  request/route.ts // proxy for requestOtp  (§10.1)
  verify/route.ts  // proxy for verifyOtp
```

---

## Open questions

Each of these is something the code does **not** answer, stated as a question
rather than asserted anywhere above.

1. **Is `firestore.rules` or `firestore.rules.next` deployed?** `firebase.json` points `firestore.rules` at the deployed file, and `.next` is a separate 60 KB file that is not referenced by any config. Every authorisation claim in §8 describes `.next`. Under the currently-deployed `firestore.rules`, `Moderators` "is worth nothing" and only decides whether the app draws the control (`lib/data.dart:509-515`). **Which one is live decides whether §8 is a description or a plan.**
2. **Has `WATHQ_API_KEY` ever been set?** `wathq.js:12-27` states plainly that the endpoint path and every response field name were written without a Wathq account and have never run against the real service. Whether the registry branch of `onVerificationRequestCreated` has ever executed in production is unknown from the code.
3. **Which OTP gateway is live?** `.env.example` sets `OTP_PROVIDER=appsenders`, but `backend/functions/.env` (present, not read for this spec — it is untracked configuration) is what actually deploys. `index.js:151-155` notes that both WhatsApp secrets "sat at `PLACEHOLDER` for the whole of this project's life and every OTP failed that way".
4. **Should `deleteAccount` also purge `verificationRequests/{phone}`?** It holds the contractor's commercial registration number and survives the deletion today (§9.3.29). No code comment addresses it.
5. **Should `deleteAccount` sweep `collectionGroup('applications').where('contractorPhone','==',phone)`?** The offers a deleted contractor filed on other customers' projects remain, carrying their name and photo. `reviews` and `hires` are swept for exactly this reason; `applications` is not, and nothing says whether that is deliberate.
6. **Is `onAskedServiceCreated`'s lack of idempotency accepted?** It is the only fan-out with no deterministic id, and an Eventarc redelivery would produce a second set of up to 25 rows and pushes. Every other notification writer in the file carries one.
7. **Is the missing `review` entry in `KIND_LABELS` (`index.js:117-126`) a known gap?** `ReportedContentKind.review` exists in Dart and a report of that kind pushes the literal `'review'` to moderators.
8. **Are the report-label divergences in §3.13 (`scam`, `impersonation`, `profile`, `chatMessage`) intentional shortening, or drift?** No comment addresses them.
9. **Is the `'أدخل رقم الوثيقة'` / `'لم يتم إدخال رقم الوثيقة'` divergence between `VerificationRules.describeProblem` and `describeNumberProblem` intentional?** Every other message in that pair is byte-identical.
10. **What is the intended behaviour when `verifyOtp` receives `code: ''`?** It currently passes the type check, burns an attempt, and answers `wrong_code` rather than `invalid_request`.
11. **Does `onVerificationRequestCreated` need to tell a contractor whose `users/{phone}` document is missing?** It returns silently today, so a submission from an account whose document has not been created yet is never decided and never notified.
12. **Is `MAX_SENDS_PER_IP_PER_DAY = 40` viable behind a server-side proxy?** See §10.3.18 — this is a decision the web build has to make, not a fact the code settles.
13. **Should the web app register FCM web-push tokens into the same `users/{phone}/fcmTokens` collection?** The rules validate `token` (≤ 4096) and `platform` (≤ 20) and would accept `platform: 'web'` unchanged, and `sendEachForMulticast` would deliver — but no code in the repo has ever done it, so this is untested rather than verified.
14. **What is the production `WEB_ORIGINS` value?** The committed default is
    `http://localhost:3000,https://mokawlon.vercel.app` (`index.js:54-56`). Whether a
    real production domain has been set as an env var — and whether both functions
    have been redeployed since — is not answerable from the repo.
15. **Are there other callers of `requestOtp`/`verifyOtp`?** `grep` over `mobile-app/lib` finds only `OtpApi`, but the endpoints are open and unauthenticated, so nothing prevents an external caller.
