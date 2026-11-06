# Security rules, roles and the authorisation model

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

**Area owner:** the Firestore/Storage rulesets and everything a web client must
assume about them.

**Source files read in full for this spec**

| File | Lines | Role |
|---|---|---|
| `/Users/elsaid/me/Mokawlon-/firestore.rules` | 929 | **DEPLOYED TODAY** (`firebase.json:31` names it) |
| `/Users/elsaid/me/Mokawlon-/firestore.rules.next` | 1149 | Staged, strict, **not deployed** |
| `/Users/elsaid/me/Mokawlon-/storage.rules` | 76 | Deployed (`firebase.json:46`) |
| `/Users/elsaid/me/Mokawlon-/backend/rules-tests/*.js` | 13 suites | Executable statement of intent |
| `/Users/elsaid/me/Mokawlon-/firestore.indexes.json` | 466 | Index shapes the rules' queries need |
| `/Users/elsaid/me/Mokawlon-/backend/functions/index.js` | 2392 | The Admin-SDK side of every server-owned field |
| `/Users/elsaid/me/Mokawlon-/REVIEWS_MIGRATION.md` | — | The cutover runbook `.next` is gated behind |

Supporting Dart read for call sites: `mobile-app/lib/data.dart`,
`.../users_firestore/{session,admin_firestore,reviews_firestore,sponsored_ads_firestore,moderation_firestore,users_firestore,chat_firestore,notifications_firestore,app_version_gate}.dart`,
`mobile-app/lib/ui/pages/{home_page,admin_hub_page,sponsored_ad_form_page}.dart`,
`mobile-app/lib/data/models/{content_report_model,verification,sponsored_ad_model}.dart`.

---

## 0. THE ONE THING TO GET RIGHT

**Two rulesets exist and they are not equivalent. `firestore.rules` is what is
live. `firestore.rules.next` is what the app's Dart comments describe as if it
were live, and it is NOT deployed** (`REVIEWS_MIGRATION.md:39` — "**Nothing
deployed.** Run the ordered steps below.", and `firebase.json:31` points at
`firestore.rules`).

Under the **deployed** ruleset, with three narrow exceptions, **every write in
this database is unauthenticated and unauthorised**. `firestore.rules:7-22`
says so in its own header: *"treat the data here as publicly writable and keep
backups."* The rules are shape validation and blast-radius limiting, not access
control.

The three collections where the deployed file *does* check identity:

1. `sponsoredAds` — full owner/moderator model (`firestore.rules:681-755`).
2. `verificationRequests` — read is moderator-only; the moderator verdict
   branch is identity-checked (`firestore.rules:805-842`).
3. `reports` — read is moderator-only; the resolve branch is identity-checked
   (`firestore.rules:845-874`).

Everything else — user profiles, projects, offers, goods, chats, notifications,
payment plans, block lists, device tokens — is `allow read: if true` and
`allow write: if <shape checks only>` to any anonymous caller on the internet.

**Consequence for a web client:** you cannot build the web app assuming the
rules protect anything. Any rule you rely on must either (a) be one of the
three above, (b) be a `serverOwned*` field lock, or (c) be listed here as
already-enforced-by-shape. Everything else is a convention the client honours,
and a hostile browser tab will not.

---

## 1. Screens and entry points

Authorisation is not a screen, but three surfaces exist purely because of it,
and three more change shape based on the caller's role.

### 1.1 Moderator-only surfaces

| Screen | File | Reached from | Gate that draws it | Gate that makes it work |
|---|---|---|---|---|
| **الإدارة** hub | `mobile-app/lib/ui/pages/admin_hub_page.dart` | 6th bottom-nav tab | `home_page.dart:141` `isAdmin => !isGuestUser && Moderators.contains(widget.phone)` | none — it is only a menu |
| **الإعلانات الممولة** (ad review queue) | `sponsored_admin_page.dart` | hub door 1 (`admin_hub_page.dart:59`) | same | `isModerator()` on `sponsoredAds` update/delete |
| **البلاغات** (reports queue) | `reports_admin_page.dart` | hub door 2 (`admin_hub_page.dart:66`) | same | `allow read: if isModerator()` on `reports` |
| **طلبات التوثيق** (verification queue) | `verification_admin_page.dart` | hub door 3 (`admin_hub_page.dart:73`) | same | `allow read: if isModerator()` on `verificationRequests` **and** `storage.rules:62-63` for the document image |

Hub door subtitles, verbatim (`admin_hub_page.dart:56-74`):
- `'الإعلانات الممولة'` / `'مراجعة واعتماد الإعلانات قبل ظهورها'`
- `'البلاغات'` / `'بلاغات المستخدمين عن المحتوى المخالف'`
- `'طلبات التوثيق'` / `'الطلبات التي تحتاج مراجعة بشرية'`

App bar title: `'الإدارة'`, `showBack: false` (`admin_hub_page.dart:49`).

### 1.2 Role-dependent affordances on ordinary screens

| Control | File:line | Drawn when |
|---|---|---|
| Delete a project request | `asked_services_page.dart:239` | `isMine \|\| (!isGuestUser && Moderators.contains(userPhone))` |
| Delete a goods listing | `goodes_page.dart:325` | `Moderators.contains(userPhone)` (plus owner) |
| Delete a sponsored ad | `sponsored_ad_page.dart:58` | `_isMine \|\| (!isGuestUser && Moderators.contains(userPhone))` |
| Support contact list | `support_sheet.dart:62` | iterates `Moderators.phones` |

### 1.3 Tab count is a function of role

`home_page.dart:150-222`: a **guest** gets 3 content tabs (الرئيسية، الخدمات،
حسابي), a **signed-in user** gets 5 (+ الطلبات/طلباتي, المحادثات), an **admin**
gets 6 (+ الإدارة). The "أعلن" publish action is spliced into the middle of
whichever list results (`home_page.dart:214-222`), so its index is not stable
across roles.

---

## 2. User journeys (numbered, step by step, including every branch)

### Journey 1 — Guest browsing (no identity at all)

1. `main()` sets `isGuestUser = false` (`main.dart:39`).
2. `welcome_screen.dart:324-327` sets `isGuestUser = true` and pushes
   `HomePage(phone: 'guest')`. **The literal string `'guest'` is the phone for
   a guest**, and it is never written anywhere.
3. `Session.needsReauth` returns `false` for the literal `'guest'`
   (`session.dart:121`), so a guest is never bounced to login.
4. Firestore calls are made with **no Firebase session** (`request.auth == null`).
5. **Deployed rules:** every read succeeds except `fcmTokens` (`if false`),
   `reports` (moderator-only), `verificationRequests` (moderator-only),
   `serverConfig` (`if false`), and the catch-all. Every write except
   `sponsoredAds` also succeeds.
6. **Under `.next`:** every read still succeeds *except* `users/{p}/hires/*`
   which becomes two-party-only. Every write fails. A guest can browse and
   cannot act — which is the intended product shape.

**Branch:** a guest tapping any action that writes (save, apply, chat, report)
must be routed to sign-in by the client. Under the deployed rules nothing stops
the write from landing, so this is a client-side obligation, not a rule.

### Journey 2 — Sign-in mints the identity

1. Client POSTs to `requestOtp` (`backend/functions/index.js:327`), a WhatsApp code goes
   out, `otp_requests/{digits}` holds `{codeHash, expiresAt, attempts, lastSentAt, verified}`
   (`otp-idempotency.test.js:66-72`). Note the doc id is **digits only, no `+`**
   (`backend/functions/index.js:482-483` — `normalizePhone` strips the `+`).
2. Client POSTs `verifyOtp`. The handler compares
   `HMAC-SHA256(pepper, "{phone}:{code}")` in constant time
   (`backend/functions/index.js:434`, `otp-idempotency.test.js:40-42`).
3. On match it does **not** burn the hash — it sets
   `{verified:true, verifiedAt, attempts:0}` (`backend/functions/index.js:461`) so a
   dropped response can be retried. Replay window = the original 5 minutes
   (`otp-idempotency.test.js:104-111`).
4. **The uid is minted as `` `+${phone}` `` (`backend/functions/index.js:484`)** —
   `+` then digits, byte-identical to the Firestore document key
   (`users/+966500000185`, never `966500000185`). A one-character disagreement
   would deny every write for every user once `.next` lands
   (`backend/functions/index.js:478-483`).
5. `createCustomToken(uid, {phone: uid})` (`backend/functions/index.js:488`). Mint
   failure is swallowed and `token: null` is returned — a correct code must
   never read as wrong (`backend/functions/index.js:490-494`).
6. Client exchanges it: `Session.signIn` →
   `FirebaseAuth.signInWithCustomToken` (`session.dart:60`).
7. **`AuthCubit.verifyCode` now FAILS THE LOGIN when no session comes back**
   (`auth_cubit.dart:126-131` → returns `OtpResult.networkError`). This is the
   change that lets `firestore.rules` use `isOwner()` on `sponsoredAds` at all
   (`firestore.rules:37-54`).
8. `Session.phone` is `FirebaseAuth.instance.currentUser?.uid` — **the same
   value a rule sees as `request.auth.uid`** (`session.dart:41`).

**Branch — the Pigeon TypeError recovery** (`session.dart:66-96`): the native
SDK can throw *after* sign-in succeeded. `Session.signIn` then asks
`_auth.currentUser` directly, and only accepts it if
`_digits(user.uid) == _digits(expectedUid)` — comparing by digits because the
caller may hold the number without the `+`.

**Branch — stale legacy session** (`session.dart:119-143`): a user who signed
in before custom tokens existed has a phone in `SharedPreferences` and no
Firebase session. `Session.needsReauth(storedPhone)` returns `true`, and
`Session.migrationRequired = true` forces them to the login screen. This is
turned on **deliberately ahead of the rules**, so the re-login spreads across
the rollout while writes are still permissive.

### Journey 3 — Becoming a moderator

There is no journey. Moderators are **two hardcoded phone numbers**, in
**four** places that must stay identical:

| Location | Value |
|---|---|
| `mobile-app/lib/data.dart:531-534` `Moderators.phones` | `['+966559020008', '+966539783865']` |
| `firestore.rules:68-70` `isModerator()` | same two, against `request.auth.uid` |
| `firestore.rules.next:129-131` `isModerator()` | same two |
| `backend/functions/index.js:99` `MODERATOR_PHONES` | same two |
| `storage.rules:63` (inline, not a function) | same two |

That is **five** lists in practice. Two rules tests assert the rules list is a
subset of the Dart list (`sponsored-ads.test.js:250-267`,
`sponsored-ads-live.test.js:216-228`) — **both of those tests read
`../lib/data.dart`, which no longer exists** (the Flutter app moved to
`mobile-app/`). They will throw `ENOENT` rather than fail informatively. See
open questions.

### Journey 4 — Filing a content report (Guideline 1.2)

1. Any surface's report sheet builds a `ContentReport` and calls
   `ModerationFirestore.submitReport` → `reports.add(report.toJson())`
   (`moderation_firestore.dart:50`) — **auto-generated document id**.
2. Wire shape (`content_report_model.dart:216-226`): `reporterPhone`,
   `reportedPhone`, `kind`, `reason`, `details`, `contentId`, `contentSummary`,
   `createdAt` (**ISO-8601 string**, not a Timestamp), `status: 'pending'`.
3. **Deployed rules accept it from anyone** including a guest
   (`firestore.rules:850-862`). `reporterPhone` is documented as *"Empty for a
   guest — guests can browse, so they can report"* (`content_report_model.dart:175`).
4. **`.next` requires `signedIn()`** (`firestore.rules.next:1058`). **A guest
   can no longer file a report after the cutover.** This is a real behavioural
   regression the migration doc does not list — see §9.
5. `onContentReportCreated` (`backend/functions/index.js:1430`) pushes an inbox row to
   every phone in `MODERATOR_PHONES` (`backend/functions/index.js:1460`).
6. The reporter can **never** read the report back
   (`rules.test.js:464-473`), and **nobody can delete one, moderators included**
   (`allow delete: if false`, `admin-triage.test.js:138-140`).

### Journey 5 — Moderator triages a report

1. `AdminFirestore.fetchReports` (`admin_firestore.dart:34-52`):
   `reports` → optional `.where('status','==',<name>)` →
   `.orderBy('createdAt', descending: true)` → `.limit(30)` →
   optional `.startAfterDocument(cursor)`. Needs the composite index
   `(status ASC, createdAt DESC)` declared at `firestore.indexes.json:251-264`.
2. Read is allowed **only** by `isModerator()` (both files). Any other caller
   gets `permission-denied` and the screen shows
   `'تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف'` (`reports_admin_page.dart:72`).
3. `AdminFirestore.resolveReport` (`admin_firestore.dart:63-78`) writes exactly
   four keys: `status` (`.name`), `resolvedBy: Session.phone`,
   `resolvedAt: DateTime.now().toString()`, `resolutionNote: note.trim()`.
4. The rule (`firestore.rules:864-873`) demands:
   - `isModerator()`
   - `status in ['pending','resolved','dismissed']` — reopening is legal
   - **`resolvedBy == request.auth.uid`** — the verdict is self-signed;
     signing with somebody else's phone is refused (`admin-triage.test.js:110-117`)
   - `isString('resolutionNote', 300)`
   - `diff().affectedKeys().hasOnly(['status','resolvedBy','resolvedAt','resolutionNote'])`
     — a moderator **cannot rewrite what the reporter said**
     (`admin-triage.test.js:119-127`)
5. Failure toast: `'تعذر حفظ القرار، حاول مرة أخرى'` (`reports_admin_page.dart:117`).

### Journey 6 — Contractor asks for verification, moderator decides

1. Contractor uploads the certificate to
   `verificationDocs/{contractorPhone}/{objectId}` (`storage.rules:55`).
   Write is allowed to **anyone**, bounded to <8 MB and `image/*`.
2. Client stores the **storage path, never a download URL**
   (`storage.rules:52-54`) — a download URL carries a token that survives any
   rule change.
3. `verificationRequests/{contractorPhone}` is written with exactly
   `{contractorPhone, contractorName, document, documentNumber, submittedAt,
   documentPath, status:'pending'}` (`verification.dart:182-192`).
4. Deployed create/update rule (`firestore.rules:810-828`):
   `sizeOk()`, `looksLikePhone(contractorPhone)` (the **id**),
   `data.contractorPhone == contractorPhone`,
   `isString('contractorName',120)`, `isString('documentNumber',40)`,
   `isString('documentPath',400)`,
   `document in ['commercialRegistration','freelanceCertificate']`,
   **`status == 'pending'`** — a client may only ever *ask*.
   Deployed rules do **not** check who submits. `.next` adds
   `isOwner(contractorPhone)` (`firestore.rules.next:1018`,
   `auth-rules.test.js:154-166`).
5. `onVerificationRequestCreated` (`backend/functions/index.js:896`) decides format,
   optionally calls Wathq, and writes `verificationStatus` on the **user**
   document through the Admin SDK. It **never** grants `verified` without a
   registry confirmation (`verification-trigger.test.js:119-126`).
6. Moderator queue read: `.where('status','==','pending').orderBy('submittedAt').limit(100)`
   (`admin_firestore.dart:94-98`), index at `firestore.indexes.json:265-278`.
7. `AdminFirestore.decideVerification` (`admin_firestore.dart:113-130`) writes
   `status` (`verified`|`rejected`), `decidedBy: Session.phone`, `decidedAt`,
   and `note` **only when non-empty**.
8. Rule (`firestore.rules:831-841`): `isModerator()`,
   `status in ['verified','rejected']`,
   **`decidedBy == request.auth.uid`**, `isString('note',500)`,
   `affectedKeys().hasOnly(['status','decidedBy','decidedAt','note'])`.
   A moderator therefore **cannot touch `documentNumber`**
   (`admin-triage.test.js:173-181`) and cannot use a verdict outside the two
   (`admin-triage.test.js:183-190`).
9. `onVerificationRequestDecided` (`backend/functions/index.js:1085`) re-checks
   `MODERATOR_PHONES.includes(decidedBy)` server-side —
   *"rules can be redeployed wrong and this function is the last line in front
   of the trust badge"* (`backend/functions/index.js:1076-1078`) — then merges
   `{verificationStatus, verificationNote, verifiedAt}` onto `users/{phone}`.
10. Notification id is deterministic: `` `verifDecision|${phone}|${decidedAt || status}` ``
    with `.create()` so an Eventarc replay is absorbed
    (`backend/functions/index.js:1134-1153`).

### Journey 7 — Sponsored ad, the one fully-modelled authorisation flow

The only collection where the **deployed** rules express a real three-party
model. `firestore.rules:681-755`, and the identical block at
`firestore.rules.next:923-988`.

1. **Author publishes.** `SponsoredAdsFirestore.publish` forces
   `data['status'] = 'pending'` regardless of the model
   (`sponsored_ads_firestore.dart:106`) then `_ads.add(data)`.
   Rule requires `isOwner(request.resource.data.publisherPhone)` — so a
   **signed-in** caller whose uid equals the `publisherPhone` in the payload.
   Also: `status == 'pending'` and `views`/`reviewNote`/`reviewedAt`/`reviewedBy`
   must be **absent**.
2. **Author edits.** `updateContent` re-sends the whole `toJson()` plus
   `status:'pending', reviewNote:'', reviewedAt:'', reviewedBy:''`
   (`sponsored_ads_firestore.dart:209-216`). Passes the author branch because
   `request.resource.data.status == 'pending'`.
   **An edit always returns an approved ad to review.** That single clause is
   what stops "publish something innocuous, wait for the badge, swap the text"
   (`sponsored-ads.test.js:142-154`).
3. **Author pauses.** `setActive` writes only `isActive`
   (`sponsored_ads_firestore.dart:198-200`) → matches the
   `affectedKeys().hasOnly(['isActive'])` sub-branch, which is the *only* way
   to change anything on an ad without sending it back to pending.
4. **Admin decides.** `decide` writes exactly
   `{status, reviewNote, reviewedAt, reviewedBy}`
   (`sponsored_ads_firestore.dart:187-192`) →
   `isModerator() && affectedKeys().hasOnly([those four])`.
   An admin **cannot** edit the copy (`sponsored-ads.test.js:173-179`) nor
   reassign the ad (`serverOwnedOnUpdate('publisherPhone')`,
   `sponsored-ads.test.js:181-185`).
5. **Reader counts a view.** `incrementViews` → `FieldValue.increment(1)`
   (`sponsored_ads_firestore.dart:229-238`) → the
   `affectedKeys().hasOnly(['views'])` branch, **gated by the top-level
   `signedIn()`**, so a guest cannot count a view
   (`sponsored-ads-live.test.js:207-214`). Bounded by `counterMovesForward`.
6. **Delete.** `isOwner(resource.data.publisherPhone) || isModerator()`.

Failure toasts (`sponsored_admin_page.dart:98,125,146`):
`'تعذر اعتماد الإعلان'`, `'تعذر رفض الإعلان'`, `'تعذر حذف الإعلان'`.

### Journey 8 — Writing a review (**`.next` only; denied entirely today**)

`firestore.rules` has **no `reviews` block**. `users/{phone}/reviews/{id}`
therefore falls through to `match /{document=**} { allow read, write: if false; }`
(`firestore.rules:925-927`) and is **denied in both directions today**. This is
the single largest behavioural gap between the two files.

Under `.next` (`firestore.rules.next:476-528`):

1. Document id is `` `${raterPhone}|${projectDate}` ``
   (`reviews_firestore.dart:58-62`, mirrored by `reviewIdIsMine` at
   `firestore.rules.next:226-229`). The rule **rebuilds** the id from
   `request.auth.uid + '|' + request.resource.data.projectDate` and compares —
   no `split()` anywhere in the file.
2. `projectDateOk()` (`firestore.rules.next:234-240`) refuses a `/` in
   `projectDate`, because the id is concatenated into a path.
3. `hiredTogether(subject)` does up to **two `get()`s**:
   `users/{uid}/hires/{subject}` then `users/{subject}/hires/{uid}`
   (`firestore.rules.next:271-274`). `hireCovers` requires
   `hire.data.serviceDates is list && projectDate in hire.data.serviceDates`
   (`firestore.rules.next:256-261`). A missing document reads as `null` → fails
   closed.
4. Create also demands: `request.auth.uid != phone` (no self-review),
   `raterPhone == request.auth.uid`, `subjectPhone == phone`,
   `rate is number && rate >= 1 && rate <= 5`, `criteria is map` with
   `size() <= 8`, and **`reply`/`replyDate` absent** — a reviewer may not
   pre-fill the contractor's answer (`reviews.test.js:234-242`).
5. **Uniqueness is the id.** `allow create` only evaluates when the document is
   absent, so a second review of the same project is an *update*, which the
   update rule refuses. `ReviewsFirestore.createReview` translates that
   `permission-denied` into `AlreadyReviewedException`
   (`reviews_firestore.dart:100-103`) — but **only because it knows the caller
   held a hire**; the SDK cannot distinguish the two refusals.
6. Update = right of reply only: `isOwner(phone)`,
   `!('reply' in resource.data)` (**once, ever**),
   `affectedKeys().hasOnly(['reply','replyDate'])`,
   `reply is string`, `size() > 0`, `size() <= 300`.
7. **`allow delete: if false` for everyone — author, subject, and moderator**
   (`reviews.test.js:282-294`). Removal goes through the `deleteReview`
   callable (`backend/functions/index.js:2138`).

---

## 3. State model

### 3.1 What `request.auth` holds

| Field | Value | Where set |
|---|---|---|
| `request.auth` | `null` for guests and for every pre-sign-in build | — |
| `request.auth.uid` | **the phone number, `+` then digits**, e.g. `+966500000001` | `backend/functions/index.js:484` |
| `request.auth.token.phone` | the same string, as a custom claim | `backend/functions/index.js:488` |
| `request.auth.token.*` | nothing else app-specific. **There is no `moderator` claim.** | — |

`Session.phone` in the client is exactly `request.auth.uid` (`session.dart:41`).
`ReviewsFirestore` is explicit that identity must come from `Session.phone` and
**never** from the phone `UsersCubit` keeps in `SharedPreferences` — they differ
whenever a session is stale (`reviews_firestore.dart:35-39`).

### 3.2 Client-side identity states

| State | `isGuestUser` | stored phone | Firebase session | Effect |
|---|---|---|---|---|
| Guest | `true` | literal `'guest'` | none | reads only (see §4) |
| Signed in (current build) | `false` | `+966…` | yes, uid == phone | full |
| **Stale legacy** | `false` | `+966…` | **none** | works today, breaks silently under `.next`; `Session.needsReauth` → forced re-login (`session.dart:119-123`, `migrationRequired = true` at `:143`) |
| Moderator | `false` | one of two literals | yes | + الإدارة tab |

### 3.3 Rule-level helper vocabulary (deployed file)

| Helper | `firestore.rules` | Semantics |
|---|---|---|
| `signedIn()` | :56-58 | `request.auth != null` |
| `isOwner(phone)` | :60-62 | `signedIn() && request.auth.uid == phone` |
| `isModerator()` | :68-70 | `signedIn() && uid in [two literals]` |
| `sizeOk()` | :73-75 | `request.resource.data.size() < 60` **top-level keys**, not bytes |
| `isString(f,max)` | :77-81 | **optional**: absent passes; else `is string && size() <= max` |
| `looksLikePhone(v)` | :84-86 | `v.matches('^\\+[0-9]{6,15}$')` |
| `isNumberInRange(f,min,max)` | :90-95 | optional; inclusive both ends |
| `isOneOf(f,allowed)` | :98-101 | optional; **an explicit `null` FAILS** |
| `isStringOrNull(f,max)` | :105-111 | optional; explicit `null` passes |
| `isOneOfOrNull(f,allowed)` | :118-122 | optional; explicit `null` passes |
| `isPhoneOrNull(f)` | :125-129 | optional; explicit `null` passes |
| `isServerTime(f)` | :140-143 | **required**: `f in data && data[f] == request.time` |
| `serverOwnedOnCreate(f,init)` | :156-159 | absent **or** exactly `init`. **An explicit `null` fails.** |
| `serverOwnedOnUpdate(f)` | :161-166 | absent-both, or present-both-and-equal. Compares the **post-write** document, so a merge passes untouched and only a non-merging `set()` that drops the field is refused. |
| `isBool(f)` | :170-173 | optional |
| `respondsStatsBounded()` | :178-181 | `quoteResponses ∈ [0, 1_000_000]`, `quoteResponseMinutes ∈ [0, 20_160_000_000]` |
| `assessmentsNeverShrink()` | :195-213 | unchanged, **or** a list `size() <= 2000` that grows by at most 1 |
| `isBoundedList(f,max)` | :222-226 | optional; **size only — rules cannot inspect elements** |
| `counterMovesForward(f)` | :231-237 | absent either side passes; else `is int && new >= old && new <= old + 1` |

`.next` adds `reviewIdIsMine`, `projectDateOk`, `hireCovers`, `hiredTogether`
(`firestore.rules.next:226-275`) and drops nothing.

### 3.4 Server-owned field inventory

Fields **no client SDK may ever write**, in either ruleset. The Admin SDK
bypasses rules and is the only writer.

| Document | Field | Locked by | Written by |
|---|---|---|---|
| `users/{p}` | `verificationStatus` | `serverOwnedOnCreate(…,'unverified')` + `serverOwnedOnUpdate` (`firestore.rules:295-297` create, `:307-309` update) | `onVerificationRequestCreated`, `onVerificationRequestDecided` |
| `users/{p}` | `verifiedAt` | same, initial `''` | same |
| `users/{p}` | `verificationNote` | same, initial `''` | same |
| `users/{p}` | `commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`, `ratingUpdatedAt` | **`.next` ONLY** (`firestore.rules.next:340-346, 366-377`) | `onReviewWritten` |
| `users/{p}` | `assessments`, `comments` | **`.next` ONLY** — frozen, not deleted (`firestore.rules.next:386-387`) | migration tooling |
| `users/{p}/hires/*` | whole document | **`.next` ONLY** (`allow write: if false`, `firestore.rules.next:458`) | `onApplicationApproved` |
| `sponsoredAds/*` | `publisherPhone`, `date` | `serverOwnedOnUpdate` (`firestore.rules:726-727`) | nobody may move them |
| `sponsoredAds/*` | `views`, `reviewNote`, `reviewedAt`, `reviewedBy` | absent-on-create (`firestore.rules:703-707`) | admin branch / increment |

`verification.test.js` is the suite that pins all of the `verificationStatus`
locks (`:62-161`), including the subtle one: **a full `set()` that drops the
status is refused** (`verification.test.js:136-143`), because
`UserModel.toJson` omits the server-owned fields and a non-merging write would
silently erase a badge.

---

## 4. Firestore reads and writes (exact paths, filters, orderBy, limits, cursors)

**The complete authorisation matrix.**

Legend: **A** = anyone including anonymous · **S** = any signed-in uid ·
**O** = `isOwner(...)` of the named path segment · **M** = `isModerator()` ·
**✗** = denied to every client SDK · **—** = the collection is not matched, so
the catch-all denies it.

### 4.1 Collection-group rules (both files, identical)

Collection-group queries are **not** authorised by nested `match` blocks. Three
recursive-wildcard blocks exist purely to make three screens work:

| Path | Read | Write | Why |
|---|---|---|---|
| `/{path=**}/askedServices/{serviceDate}` | **A** | ✗ | home feed `collectionGroup('askedServices')` (`firestore.rules:257-259`) |
| `/{path=**}/goods/{goodDate}` | **A** | ✗ | materials marketplace (`firestore.rules:261-263`) |
| `/{path=**}/applications/{contractorPhone}` | **A** | ✗ | «عروضي» filtered on `contractorPhone` (`firestore.rules:275-277`) |

`rules.test.js:361-373` calls the third *"THE ONE THAT SILENTLY EMPTIES A
SCREEN"*. Dropping any of these makes the corresponding screen render empty for
every user, signed in or not, with no error.

Index required for «عروضي»: `applications` COLLECTION_GROUP
`(contractorPhone ASC, date DESC)` — `firestore.indexes.json:152-170`.

### 4.2 `users/{phone}`

| Op | Deployed | `.next` | Conditions (deployed) |
|---|---|---|---|
| read | **A** | **A** | unconditional (`firestore.rules:284`) |
| create | **A** | **O(phone)** | `sizeOk()`, `looksLikePhone(phone)`, `data.phone == phone`, `serverOwnedOnCreate` × 3, `isBool('isAvailable')`, `isString('name',120)`, `('location',60)`, `('imageUrl',800)`, `('aboutMe',2000)`, `respondsStatsBounded()` |
| update | **A** | **O(phone)** ∪ jobsDone-branch | `sizeOk()`, **`data.phone == resource.data.phone`**, `serverOwnedOnUpdate` × 3, same string/bool caps, `respondsStatsBounded()`, `assessmentsNeverShrink()` |
| delete | **A** | **O(phone)** | unconditional today (`firestore.rules:320`) |

`.next` create additionally pins the reputation to zero:
`serverOwnedOnCreate('commulativeRating', 0)`, `('ratingCount', 0)`,
`('ratingScore', 0)`, `('criteriaAvg', {})`, `('ratingUpdatedAt', '')`,
`('assessments', [])`, `('comments', [])` (`firestore.rules.next:340-346`).
**These deny an explicit `null`**, and `UserModel.toJson` sends
`commulativeRating: null` today — so the key must leave `toJson` before `.next`
lands (`reviews.test.js:151-158`).

`.next`'s second update branch exists solely for `recordCompletedJob`, which
writes the **contractor's** document from the **customer's** session
(`firestore.rules.next:387-419`): `signedIn()`, `sizeOk()`,
`affectedKeys().hasOnly(['jobsDone'])`, `jobsDone is list`, `size() <= 2000`,
and either (absent before **and** exactly 1 now) or
(`hasAll(old) && size() == old.size() + 1`). The absent-field arm is not
redundant — reading `resource.data.jobsDone` on a document lacking it is an
evaluation error that denies, which would break every contractor's *first*
completed job (`reviews.test.js:169-176`).

Queries the directory runs (all `A`): `where('wasCustomer','==',false)` +
`orderBy('date' | 'ratingScore', desc)` + optional `location` + optional
`array-contains services`, indexes at `firestore.indexes.json:83-212`.

### 4.3 `users/{phone}/hires/{contractorPhone}` — **the biggest divergence**

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **`isOwner(phone) \|\| isOwner(contractorPhone)`** |
| create/update | **A**, shape-checked | **✗ — `allow write: if false`** |
| delete | **A** | **✗** |

Deployed conditions: `sizeOk()`, `looksLikePhone(contractorPhone)` (the id),
`data.contractorPhone == contractorPhone`, `isString('serviceDate',40)`,
`('contractorName',120)`, `('projectSummary',400)`, `('hiredAt',40)`
(`firestore.rules:336-343`).

**Why `.next` forbids all client writes** (`firestore.rules.next:437-455`): a
hire record is what entitles somebody to write a review. Under `isOwner(phone)`
the customer owns this subtree, so a client-written hire would be *"a customer
forging their own entitlement to review anyone in the directory, unlimited
times, by inventing project dates."* `onApplicationApproved` writes it instead.

`reviews.test.js:186-200` pins both halves: the two parties can read, a third
cannot; and **not even the customer who owns the subtree may write one**.

Note `serviceDates` is a **list**, and that is load-bearing
(`firestore.rules.next:243-254`): a customer who hires the same contractor
twice must be able to review both jobs. `serviceDate` (singular) is the display
pointer, only ever advanced (`backend/functions/index.js:2044-2058`).

### 4.4 `users/{phone}/reviews/{reviewId}` — **absent from the deployed file**

| Op | Deployed | `.next` |
|---|---|---|
| read | **— (denied by catch-all)** | **A** |
| create | **—** | signed-in, not self, id-proved, hire-proved (§2 J8) |
| update | **—** | **O(phone)**, reply-once only |
| delete | **—** | **✗ for everyone**, incl. moderators |

A web client built against the **live** database must therefore read reviews
from the legacy `assessments` / `comments` arrays on `users/{phone}`, not from
this subcollection. `assessmentsNeverShrink()` (`firestore.rules:195-213`) is
the only protection those arrays have: they may not shrink, may not exceed
2000, and may grow by at most 1 per write. That stops mass deletion and bulk
insertion; it does **not** stop a rewrite that preserves the length.

### 4.5 `users/{phone}/saved/{contractorPhone}` · `savedGoods/{itemId}` · `savedRequests/{itemId}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create/update | **A** + `sizeOk()` (+ `looksLikePhone(id)` for `saved` only) | **O(phone)** + same |
| delete | **A** | **O(phone)** |

`saved` keys by the contractor's bare phone so saving twice is idempotent;
`savedGoods` and `savedRequests` key by `'{ownerPhone}|{date}'` and therefore
**cannot** use `looksLikePhone` on the id (`firestore.rules:352-374`,
`rules.test.js:136-150`).

### 4.6 `users/{phone}/ideabooks/{bookId}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create/update | **A** | **O(phone)** |
| delete | **A** | **O(phone)** |

Conditions both files: `sizeOk()`, `isString('title',60)`,
`isString('createdAt',40)`, `isString('updatedAt',40)`,
**`isBoundedList('items', 60)`** — matched to `kMaxIdeabookItems = 60`
(`mobile-app/lib/data/models/idea_model.dart:19`). The cap is what keeps a book
— read as one document per open — clear of Firestore's 1 MB ceiling
(`rules.test.js:188-195`).

### 4.7 `users/{phone}/askedServices/{serviceDate}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create | **A** | **O(phone)** |
| update | **A** | **S** + `(isOwner(phone) \|\| affectedKeys ⊆ {applicationsCount, views})` |
| delete | **A** | **`isOwner(phone) \|\| isModerator()`** |

**Create** conditions (`firestore.rules:438-448`): `sizeOk()`,
`isString('serviceDetails',4000)`, `('customerName',120)`, `('location',60)`,
`isBool('isUrgent')`, `isString('locationUrl',500)`,
`isBoundedList('services',5)`, `('images',6)`, `('inspirationImages',6)`,
`isNumberInRange('budgetMin',0,100000000)`, `('budgetMax',0,100000000)`.

**Update** conditions (`firestore.rules:454-465`): the same **minus
`customerName` and `location`** (deliberate: they are not editable), plus
`counterMovesForward('applicationsCount')` and `counterMovesForward('views')`.

Caps that must not drift: `services` = 5 (picker), `images` /
`inspirationImages` = 6 = `kMaxRequestImages`
(`mobile-app/lib/data/models/asked_service_model.dart:89`).

`locationUrl` is validated only for length. **The client refuses any
`locationUrl` that is not a known maps host before rendering it** —
`AskedService.mapsUrlOrEmpty` (`firestore.rules:430-437`). **A web client must
reimplement this allowlist**: the field is writable by anyone and the value is a
link other people's browsers are offered to open.

Why `.next`'s update degrades to `signedIn()` for the counter branch: 
`applyToAskedService` puts the application document and the
`applicationsCount` increment in **one atomic `WriteBatch`**
(`users_firestore.dart:851-866`). A batch is all-or-nothing, so an owner-only
rule on the parent does not merely drop the counter — **no contractor could
file an offer at all** (`firestore.rules.next:631-646`,
`reviews.test.js:298-312`).

`counterMovesForward` was verified against a real `FieldValue.increment(1)` —
rules **do** see the computed transform result, and the stored value really
moves 3 → 4 (`counters-and-paths.test.js:70-87`). Refused: `increment(50)`,
`increment(-1)`, a literal `0`, a literal `1000000`, and `2.5`
(`counters-and-paths.test.js:104-127`).

### 4.8 `users/{phone}/askedServices/{date}/applications/{contractorPhone}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create | **A** (merged with update) | **`isOwner(contractorPhone) \|\| isOwner(phone)`** |
| update | **A** | same pair, **plus a status gate** |
| delete | **A** | **`isOwner(contractorPhone) \|\| isOwner(phone)`** |

Shared shape (`firestore.rules:490-506`): `sizeOk()`,
`looksLikePhone(contractorPhone)` (the id), `isString('message',1000)`,
`isString('contractorName',120)`,
`isNumberInRange('price',0,100000000)`,
`isNumberInRange('durationDays',0,3650)`,
`isNumberInRange('validDays',0,3650)`,
`isOneOf('materials',['unspecified','included','excluded'])`,
`isString('visitAt',40)`, `isString('visitProposedBy',20)`,
`isOneOf('visitStatus',['none','proposed','confirmed','declined'])`,
and **`status in ['pending','approved','rejected','withdrawn']` — required, not
optional** (`firestore.rules:504-506`).

**`.next` splits create from update, and that split is the integrity of the
whole review gate** (`firestore.rules.next:683-694`): create pins
`status == 'pending'`; update allows the four states but adds
```
isOwner(phone)
  || request.resource.data.status == resource.data.status
  || (resource.data.status != 'approved'
      && request.resource.data.status in ['pending','withdrawn'])
```
So: **only the project owner may approve or reject.** A contractor may edit,
arrange a visit, and withdraw — and may never approve themselves, which would
manufacture a hire record and therefore a forged review
(`reviews.test.js:321-330`).

The `!= 'approved'` clause is not decoration: `applyToAskedService` re-files
with a merging `set` carrying `status:'pending'`, so a flat "status may not
change" rule would deny a contractor re-quoting after a rejection
(`firestore.rules.next:735-742`). The client mirrors this by stripping
`status`, `visitAt`, `visitStatus`, `visitProposedBy` from a re-file over an
approved offer (`users_firestore.dart:837-847`).

### 4.9 `users/{phone}/askedServices/{date}/plan/{planId}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create/update | **A** | **S** |
| delete | **A** | **S** |

Conditions both files: `sizeOk()`, **`planId == 'agreement'`** (a fixed id),
`stages is list`, `stages.size() <= 30`, `isString('contractorPhone',20)`,
`isString('contractorName',120)` (`firestore.rules:533-538`).

Neither file can check the pair: *"the contractor is not named anywhere in this
path — so the pair cannot be checked without a `get()` on the parent, a billed
read on every plan write. Requiring a session is the floor"*
(`firestore.rules.next:768-772`). **Any signed-in user can rewrite any project's
payment plan under `.next`, and any anonymous caller can today.** The protection
is social: both parties read the same document.

Per-stage `note` cannot be bounded by rules (no list introspection); the cap
that holds is `ProjectStage.fromJson`, which **truncates on read**
(`firestore.rules:525-529`). **A web client must apply the same truncation.**

Error copy: `'لا تملك صلاحية هذا الإجراء'` on `permission-denied`
(`project_plan_cubit.dart:145-146`).

### 4.10 `users/{phone}/goods/{goodDate}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create/update | **A** | **O(phone)** |
| delete | **A** | **`isOwner(phone) \|\| isModerator()`** |

Conditions: `sizeOk()`, `isString('name',200)`, `('comment',4000)`,
`('price',40)`, `('location',60)`, `('imagesUrl',800)`, `isBool('isAvailable')`
(`firestore.rules:548-556`).

`isAvailable` typing is the bug the suite caught: it *"was validated on neither
create nor update … Anyone could have stored `isAvailable: "sold"` on any
account"* (`backend/rules-tests/README.md:90-94`).

### 4.11 `users/{phone}/notifications/{notificationId}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create | **A** | **S** |
| update | **A** | **O(phone)** |
| delete | **A** | **O(phone)** |

Create conditions, **identical in both files** (`firestore.rules:585-608`):
- `sizeOk()`, `isString('title',200)`, `isString('body',1000)`
- **`isServerTime('createdAt')`** — required, and must equal `request.time`.
  A string `createdAt` is refused because Firestore orders **across types
  before within one**: in a `orderBy('createdAt', desc)` inbox a string pins
  itself above every genuine Timestamp entry, permanently. Two Cloud Functions
  did exactly that for months (`counters-and-paths.test.js:175-183`,
  `fanout.test.js:186-198`). Backdating and post-dating are also refused
  (`counters-and-paths.test.js:185-193`).
- **`read == false`** — required literal. A pre-read notification skips the
  badge and is never noticed (`counters-and-paths.test.js:195-197`).
- `type in ['newRating','newComment','serviceRequested','matchingProject','goodInterest','applicationUpdate','requestUpdate','contactRequest','newMessage','sponsoredAdUpdate','system']`
  — **KEEP IN SYNC with `NotificationTypeWire.wire`**. Both directions are
  tested: unknown refused (`counters-and-paths.test.js:202-206`) *and* every
  known one accepted (`:216-228`).
- `isOneOfOrNull('targetType', ['worker','good','request','sponsoredAd'])`
- `isStringOrNull('targetId', 200)`, `isPhoneOrNull('actorPhone')`

The `*OrNull` variants exist because **the Dart models serialise absent
optionals as explicit `null` rather than omitting the key**
(`firestore.rules:112-117`). A plain `isOneOf` would reject every notification
that legitimately has no deep link.

`targetId` for a request is `` `${ownerPhone}/${date}` `` and is split with
`lastIndexOf('/')` — a `'|'` there resolves to nothing and the tap answers
`'لم يعد هذا العنصر متاحا'` (`fanout.test.js:164-184`).

**The deployed read rule is the most uncomfortable in the file
(`firestore.rules:560-567`): anyone who knows a phone number can read that
user's entire inbox.** `.next` does not fix it either — only the writes.

Inbox queries: `orderBy('createdAt', desc).limit(15)`
(`notifications_firestore.dart:128`); unread badge
`where('read','==',false).limit(20)` (`:176`).
Error copy: `'لا تملك صلاحية عرض الإشعارات'` (`notifications_page.dart:389-390`).

### 4.12 `users/{phone}/fcmTokens/{tokenId}`

| Op | Deployed | `.next` |
|---|---|---|
| **read** | **✗ — `allow read: if false`** | **✗** |
| create/update | **A** | **O(phone)** |
| delete | **A** | **O(phone)** |

Conditions: `sizeOk()`, `token is string`, `token.size() <= 4096`,
`isString('platform',20)` (`firestore.rules:632-636`).

The **only** collection with read denied outright, and it costs nothing: no
client ever needs to read one. *"Leaving them readable would hand anyone who
knows a phone number the tokens needed to target that user's devices directly"*
(`firestore.rules:618-625`). Pinned for both `get` and `list`
(`counters-and-paths.test.js:263-269`).

Under the **deployed** rules, anyone can still *plant* a token on any account.
`.next` closes it (`auth-rules.test.js:87-90`, `reviews.test.js:363-368`).

### 4.13 `users/{phone}/blocked/{blockedPhone}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** | **A** |
| create/update | **A** + `sizeOk()` + `looksLikePhone(blockedPhone)` | **O(phone)** + same |
| delete | **A** | **O(phone)** |

Read stays open in both — the client must read its own list back at sign-in and
there is no way to scope that read to the owner (`firestore.rules:640-650`).
The authoritative copy for feed filtering is **local**, because a feed must be
filterable synchronously while scrolling and a block must work offline
(`moderation_firestore.dart:13-17`).

### 4.14 `sponsoredAds/{adId}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **A** (guests are the audience) | **A** |
| create | **`isOwner(data.publisherPhone)`** | identical |
| update | **S** + one of three disjoint branches | identical |
| delete | **`isOwner(resource.data.publisherPhone) \|\| isModerator()`** | identical |

**The two files are equivalent here, and that is the point**
(`sponsored-ads-live.test.js:5-16`): the collection has no back catalogue — no
shipped build older than the one that created it — so the real boundary could be
applied without waiting for the cutover.

Field ceilings, which **three** places must agree on (rules, `.next`, and
`_Limits` in `sponsored_ad_form_page.dart:29-56`), asserted by a drift test at
`sponsored-ads-live.test.js:232-273`:

| Field | Cap | Form constant |
|---|---|---|
| `title` | 80 | `_Limits.title = 80` |
| `details` | 1500 | `_Limits.details = 1500` |
| `price` | 40 | `_Limits.price = 40` |
| `location` | 60 | *(no form constant — city is picked, never typed)* |
| `contactPhone` | 20 | `_Limits.contact = 20` |
| `publisherName` | 120 | — |
| `publisherImageUrl` | 800 | — |
| `date`, `expiresAt` | 40 each | — |
| `reviewNote` | 300 (update only) | — |
| `services` | `isBoundedList(…, 3)` | `_Limits.trades = 3` |
| `images` | `isBoundedList(…, 4)` | `kMaxAdImages = 4` |
| `kind` | `isOneOf(['offering','seeking'])` | — |
| `status` | create: `== 'pending'`; update: `isOneOf(['pending','approved','rejected'])` | — |

Create additionally: `!('views' in data)`, `!('reviewNote' in data)`,
`!('reviewedAt' in data)`, `!('reviewedBy' in data)`
(`firestore.rules:703-707`).

Update, top-level AND: `signedIn() && sizeOk() && <all caps> &&
counterMovesForward('views') && serverOwnedOnUpdate('publisherPhone') &&
serverOwnedOnUpdate('date')`, **then exactly one of**:

```
  affectedKeys().hasOnly(['views'])                                     // any signed-in reader
| isOwner(resource.data.publisherPhone)
    && ( affectedKeys().hasOnly(['isActive'])                           // pause/resume
       | request.resource.data.status == 'pending' )                    // edit → back to review
| isModerator()
    && affectedKeys().hasOnly(['status','reviewNote','reviewedAt','reviewedBy'])
```

The view branch is deliberately narrow: *"`views` is the one field a stranger
may move. If that branch let anything else ride along, it would be the way
around every rule above"* (`sponsored-ads.test.js:220-226`).

Queries: `where('status','==',<name>).orderBy('date', desc).limit(15|6)`
(`sponsored_ads_firestore.dart:126-135`), and
`where('publisherPhone','==',phone).orderBy('date', desc)` (`:150-157`).
Indexes at `firestore.indexes.json:213-250`. **Expiry is not filtered
server-side** — Firestore allows one range field per query and `date` holds the
ordering, so the caller drops expired ads via `SponsoredAd.isExpired`
(`sponsored_ads_firestore.dart:117-120`).

### 4.15 `reports/{reportId}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **M** | **M** |
| create | **A** | **S** |
| update | **M** + signed verdict | identical |
| delete | **✗ for everyone** | **✗** |

Create conditions (`firestore.rules:850-862`): `sizeOk()`,
**`looksLikePhone(data.reportedPhone)`** — the *reported* phone must be a real
phone, `isString('reporterPhone',20)` (may be **empty** for a guest),
`isString('kind',40)`, `isString('reason',40)`, `isString('details',500)`,
`isString('contentId',200)`, `isString('contentSummary',1000)`,
`status == 'pending'`.

`createdAt` is **not validated at all** in either file, and the client sends an
ISO-8601 string (`content_report_model.dart:224`). The moderator query orders on
it (`admin_firestore.dart:43`), so a hostile caller can pin a junk report to the
top of the queue forever — the same class of bug the notification `createdAt`
rule was written to close. **Not fixed in `.next` either.**

`allow delete: if false` because *"a report that can vanish is a moderation log
that cannot be audited"* (`firestore.rules:867-871`).

### 4.16 `verificationRequests/{contractorPhone}`

| Op | Deployed | `.next` |
|---|---|---|
| read | **M** | **M** |
| create/update (submission) | **A** | **O(contractorPhone)** |
| update (verdict) | **M** + signed | identical |
| delete | **A** | **O(contractorPhone)** |

Two `allow update` statements coexist and Firestore **ORs** them, so a
submission-shaped update and a verdict-shaped update are both legal by different
routes (`firestore.rules:810-841`).

The document holds **commercial registration numbers**. A readable collection
here would be *"a world-readable list of every registered contractor's CR
number, indexed by phone"* (`firestore.rules:795-803`). The contractor reads
their **outcome** from the public `verificationStatus` on their user document;
the **evidence** stays private.

### 4.17 `chats/{chatId}` and `chats/{chatId}/messages/{messageId}`

| Path | Op | Deployed | `.next` |
|---|---|---|---|
| `chats/{id}` | read | **A** | **A** |
| `chats/{id}` | create/update | **A** | **S** + `request.auth.uid in request.resource.data.participants` |
| `chats/{id}` | delete | **✗** | **✗** |
| `…/messages/{id}` | read | **A** | **A** |
| `…/messages/{id}` | create | **A** | **S** + `data.senderPhone == request.auth.uid` |
| `…/messages/{id}` | update/delete | **✗** | **✗** |

Thread conditions: `sizeOk()`, `participants is list`,
**`participants.size() == 2`**, `isString('projectSummary',200)`
(`firestore.rules:885-889`).
Message conditions: `sizeOk()`, `isString('text',4000)`,
`isString('imageUrl',2048)` (`firestore.rules:900-902`).

**A thread id is the two participants' phones sorted and joined, so it is
guessable by anyone who knows both numbers, and the read is open in both
files.** Under the deployed rules that means **every private conversation in the
app is readable by anyone who can guess two phone numbers.**

Messages are immutable once sent, in both files
(`counters-and-paths.test.js:305-311`) — *"what makes the chat usable as a
record of what was agreed before the plan existed."*

`.next` closes forgery: you cannot send under another person's name
(`auth-rules.test.js:127-136`) and cannot open a thread between two people you
are not (`:138-141`).

Thread list query: `where('participants', array-contains, myPhone)
.orderBy('lastMessageAt', desc)` (`chat_firestore.dart:97-98`), index at
`firestore.indexes.json:3-21`. **A missing composite index here already emptied
the chat tab for every user once** (`backend/rules-tests/README.md:16`).

Error copy: `'لا تملك صلاحية للوصول إلى هذه المحادثة'` (`ChatCubit._describe`).

Sending a message is a `WriteBatch` of two writes (`chat_firestore.dart:203-231`):
the message document **and** a merge on the parent thread carrying
`lastMessageText`, `lastMessageAt` (serverTimestamp), `lastMessageSender`, and
`unread.{recipientPhone}: increment(1)`. Under `.next` the parent write is a
`chats/{id}` update, so **the sender must be in `participants`** or the whole
batch fails.

### 4.18 `config/{docId}` — the version gate

| Op | Both files |
|---|---|
| read | **A**, unconditional |
| write | **✗** — console only |

`firestore.rules:917-919`. *"An app too old to satisfy the rest of this file
must still be able to learn that it is too old."* `AppVersionGate` reads
`config/appVersion` with a **5-second timeout** and **fails open on every
error path** (`AppVersionGate.check`, `AppVersionGate.decide`). Fields:
`minBuildAndroid`, `minBuildIos`, `updateUrlAndroid`, `updateUrlIos`,
legacy `updateUrl` (the field constants in `AppVersionGate`). A minimum stored as a
**string** is accepted, because a value typed into the console lands as one
(`AppVersionGate.decide`). That is the Firestore build's read: the app's API
build reads S1 instead, `GET /api/v1/config/app-version`, unsigned, and fails
open the same way, S1's 503 included (`AppVersionGate.chooseSource`; P-4).

### 4.19 `serverConfig/{document}` — closed both ways

`allow read, write: if false` in both files (`firestore.rules:787-788`,
`firestore.rules.next:1123-1124`). Holds `serverConfig/wathq` (registry base
URL, field mapping, `enabled` switch) and the OTP pepper's neighbours.

**Deliberately in `serverConfig/`, not `config/`** — `config/` is
world-readable for the version-gate document, and **Firestore ORs overlapping
matches**, so a closed rule placed under `config/` would be silently overridden
(`firestore.rules:783-786`, `verification.test.js:229-245`).

**The API key is not in Firestore at all** — it is in Secret Manager, *"because
parts of this database are world-readable by design and a key stored in one is a
published key."* A test asserts no field named `apiKey`/`secret`/`token` exists
in `DEFAULT_CONFIG` (`verification.test.js:260-269`).

### 4.20 `otp_requests/{digits}` — server-only

Never matched by either rules file, so the catch-all denies it in both
directions. Written only by `requestOtp`/`verifyOtp` through the Admin SDK
(`backend/functions/index.js:77`). **Note the id is digits without the `+`** — the one
place in the system where the phone is not in `+` form.

### 4.21 The catch-all

```
match /{document=**} { allow read, write: if false; }
```
Both files (`firestore.rules:925-927`). *"A future collection added by a typo
fails closed."* Pinned at `counters-and-paths.test.js:321-333`, including an
unexpected subcollection under a user.

### 4.22 Cloud Storage (`storage.rules`)

| Prefix | Read | Write |
|---|---|---|
| `images/{objectId}` | **A** | **A**, if `request.resource == null` **or** (`size < 8 MiB` **and** `contentType.matches('image/.*')`) |
| `verificationDocs/{contractorPhone}/{objectId}` | **`request.auth != null && request.auth.uid in ['+966559020008','+966539783865']`** | same as above — **anyone may upload** |
| `{allPaths=**}` | ✗ | ✗ |

The `request.resource == null` arm permits **deletes** (a delete has no incoming
resource). So **anyone can delete any image in the bucket.** That is not called
out in the file's comments.

`verificationDocs` read is the one place the moderator list is inlined rather
than factored into a function (`storage.rules:62-63`), and it is a **fourth**
copy of the two literals.

*"Object names are enumerable by anyone who can list a bucket"* is why this
prefix is read-denied rather than merely obscure (`storage.rules:46-48`).

Storage suite: `storage.test.js` — public images readable by a guest (`:63-68`),
a `text/html` upload refused (`:75-78`), 9 MB refused (`:80-84`), and
*"THE ONE THAT MATTERS: nobody can read one back"* for verification docs
(`:94-99`). Note that suite runs `unauthenticatedContext()`, so it asserts the
**denied** side of the moderator read, never the allowed side.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

### 5.1 Callables (client-invocable, region `us-central1`)

**`deleteAccount`** — `backend/functions/index.js:2293`

- Request: `{}` — **no parameters at all**. *"There is no 'delete somebody
  else's account' parameter to get wrong"* (`:2296-2299`). The target is
  `request.auth.uid`.
- Response: `{done: boolean, deleted: number}`.
- `unauthenticated` if no session (`:2277`).
- Resumable: returns `{done:false}` when the 45 s budget
  (`PURGE_TIME_BUDGET_MS`) runs out; the client calls again.
  Page size 300 (`PURGE_PAGE`).
- Order: `askedServices` subtree first, then `ACCOUNT_SUBCOLLECTIONS =
  ['goods','notifications','fcmTokens','blocked','saved','savedGoods',
  'savedRequests','ideabooks','hires','reviews']` (`:2189-2204`), then two
  **collection-group sweeps** (`reviews where raterPhone == uid`,
  `hires where contractorPhone == uid`), then the user document, then
  `admin.auth().deleteUser(phone)` **last**.
- **Why the Auth record goes last** (`:2400-2405`): *"a session outlives the
  document it names, and `firestore.rules.next` grants `create` on
  `users/{phone}` to whoever holds a uid equal to that phone — so a live token
  from the deleted account can re-create it."* `auth/user-not-found` is normal.
- **The two collection-group sweeps need COLLECTION_GROUP indexes**
  (`firestore.indexes.json:419-464`). Without them both threw
  `FAILED_PRECONDITION` *after* the subtree was already purged — Guideline
  5.1.1(v) broken on the first real call (`REVIEWS_MIGRATION.md:47-56`). The
  sweeps therefore live in their own `try/catch` that returns a **partial**
  result rather than throwing (`:2328-2339, 2381-2387`).

**`deleteReview`** — `backend/functions/index.js:2138`

- Request: `{subjectPhone: string, reviewId: string}`.
- Response: `{deleted: true}`.
- `unauthenticated` → `'sign-in required'`;
  `permission-denied` → `'moderators only'` (checked against
  `MODERATOR_PHONES`, `:2150-2154`);
  `invalid-argument` → `'subjectPhone and reviewId are required'`;
  `invalid-argument` → `'ids may not contain a slash'` (**both go into a path by
  concatenation**, `:2164-2169`);
  `internal` → `'delete failed'`.
- Exists because `.next` is `allow delete: if false` on every review for
  everybody, yet Guideline 1.2 requires removal within 24 hours
  (`:2129-2137`). *"Deliberately the narrowest possible hole: two hardcoded
  phone numbers, one document, no update path."*
- `onReviewWritten` fires on the delete and recomputes the aggregates, so this
  function never touches them.

### 5.2 HTTP endpoints

**`requestOtp`** (`:301`) and **`verifyOtp`** (`:381`) — `onRequest`, not
callables. `verifyOtp` responses:
`{success:true, token:string|null}`;
`400 {success:false, error:'expired'|'wrong_code'|'no_pending_code'}`
(with `attemptsRemaining` on `wrong_code`);
`429 {success:false, error:'too_many_attempts'}`.
Client mapping at `auth_cubit.dart:134-146`.

### 5.3 Firestore triggers relevant to authorisation

| Trigger | Document | What it writes that no client may |
|---|---|---|
| `onVerificationRequestCreated` (`:870`) | `verificationRequests/{p}` | `users/{p}.verificationStatus/verifiedAt/verificationNote` |
| `onVerificationRequestDecided` (`:1059`) | `verificationRequests/{p}` | same; re-checks `MODERATOR_PHONES` |
| `onApplicationApproved` (`:1956`) | `…/applications/{c}` | `users/{customer}/hires/{c}` — the review entitlement |
| `onReviewWritten` (`:1702`) | `users/{p}/reviews/{id}` | `commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`, `ratingUpdatedAt` |
| `onNotificationCreated` (`:693`) | `users/{p}/notifications/{id}` | reads `fcmTokens` (client-unreadable) and sends push |
| `onChatMessageCreated` (`:1324`) | `chats/{c}/messages/{m}` | same |
| `onContentReportCreated` (`:1404`) | `reports/{id}` | inbox rows to every moderator |
| `onAskedServiceCreated` (`:1160`) | `users/{p}/askedServices/{d}` | up to 25 matched-trade inbox rows |

`onApplicationApproved` fires **only when `wasApproved !== isApproved`**
(`:1973`), so redelivery and every other write on an application are free. The
withdrawal branch deletes the hire document when `serviceDates` empties, because
*"an empty `serviceDates` is not the same as no hire"* (`:2091-2095`).

---

## 6. Validation rules and error states (exact messages, Arabic where the app shows Arabic)

### 6.1 Every field-level validation the deployed rules enforce

Complete list, by document. `[opt]` = the check passes when the field is absent.

**`users/{phone}`** — create and update
| Field | Rule | Notes |
|---|---|---|
| *(document)* | `size() < 60` top-level keys | |
| `{phone}` (id) | `^\+[0-9]{6,15}$` | create only |
| `phone` | `== {phone}` on create; `== resource.data.phone` on update | **update errors if either side lacks the key** |
| `verificationStatus` | create: absent or `'unverified'`; update: byte-identical | |
| `verifiedAt` | create: absent or `''`; update: identical | |
| `verificationNote` | create: absent or `''`; update: identical | |
| `isAvailable` | `is bool` `[opt]` | |
| `name` | string ≤ 120 `[opt]` | |
| `location` | string ≤ 60 `[opt]` | |
| `imageUrl` | string ≤ 800 `[opt]` | |
| `aboutMe` | string ≤ 2000 `[opt]` | |
| `quoteResponses` | number ∈ [0, 1 000 000] `[opt]` | |
| `quoteResponseMinutes` | number ∈ [0, 20 160 000 000] `[opt]` | |
| `assessments` | update only: unchanged, or list ≤ 2000 growing by ≤ 1 | |

**`users/{phone}/hires/{c}`**: `size() < 60`; id matches `^\+[0-9]{6,15}$`;
`contractorPhone == {c}`; `serviceDate` ≤ 40; `contractorName` ≤ 120;
`projectSummary` ≤ 400; `hiredAt` ≤ 40.

**`saved/{c}`**: `size() < 60`; id matches phone.
**`savedGoods/{id}`, `savedRequests/{id}`**: `size() < 60` only.

**`ideabooks/{id}`**: `size() < 60`; `title` ≤ 60; `createdAt` ≤ 40;
`updatedAt` ≤ 40; `items` list ≤ 60.

**`askedServices/{d}`**: see §4.7. Update drops the `customerName`/`location`
checks and adds two `counterMovesForward`.

**`applications/{c}`**: see §4.8. `status` is **required**.

**`plan/agreement`**: `size() < 60`; `planId == 'agreement'`; `stages is list`
≤ 30; `contractorPhone` ≤ 20; `contractorName` ≤ 120.

**`goods/{d}`**: `size() < 60`; `name` ≤ 200; `comment` ≤ 4000; `price` ≤ 40;
`location` ≤ 60; `imagesUrl` ≤ 800; `isAvailable` bool.

**`notifications/{id}`**: see §4.11. `createdAt` and `read` are **required**.

**`fcmTokens/{id}`**: `size() < 60`; `token is string` ≤ 4096 (**required**);
`platform` ≤ 20.

**`blocked/{p}`**: `size() < 60`; id matches phone.

**`sponsoredAds/{id}`**: see §4.14.

**`reports/{id}`**: see §4.15.

**`verificationRequests/{p}`**: see Journey 6 step 4.

**`chats/{id}`** and **`messages/{id}`**: see §4.17.

### 6.2 Arabic error copy shown on an authorisation failure

| Code | Message | Source |
|---|---|---|
| `permission-denied` / `unauthenticated` (list pagination) | `لا تملك صلاحية عرض هذه البيانات` | `pagination_footer.dart:36-38` |
| `permission-denied` / `unauthenticated` (inbox) | `لا تملك صلاحية عرض الإشعارات` | `notifications_page.dart:389-390` |
| `permission-denied` (chat) | `لا تملك صلاحية للوصول إلى هذه المحادثة` | `ChatCubit._describe` |
| `permission-denied` (payment plan) | `لا تملك صلاحية هذا الإجراء` | `project_plan_cubit.dart:144-146` |
| reports queue load failure | `تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف` | `reports_admin_page.dart:72` |
| verification queue load failure | `تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف` | `verification_admin_page.dart:64` |
| verification document image unreadable | `تعذر تحميل صورة الوثيقة` / `تعذرت قراءة الصورة` | `verification_admin_page.dart:413, 274` |
| moderator decision write failed | `تعذر حفظ القرار، حاول مرة أخرى` | `reports_admin_page.dart:117`, `verification_admin_page.dart:98` |
| ad approve / reject / delete failed | `تعذر اعتماد الإعلان` / `تعذر رفض الإعلان` / `تعذر حذف الإعلان` | `sponsored_admin_page.dart:98, 125, 146` |
| offline (any surface) | `تعذر الاتصال، تحقق من الإنترنت` | `pagination_footer.dart:40-41` |
| generic | `حدث خطأ، حاول مرة أخرى` | `notifications_page.dart:395` |

Verification-decision notification bodies written by the trigger
(`backend/functions/index.js:1117-1139`):
`'تم توثيق حسابك'` / `'تم توثيق حسابك بعد المراجعة'`,
`'لم يتم قبول طلب التوثيق'` / `'لم يتم قبول طلب التوثيق بعد المراجعة'`.

Report triage labels (`content_report_model.dart:138-147`):
`'بانتظار المراجعة'`, `'تمت المعالجة'`, `'لا يستدعي إجراء'`.
Report kinds (`:99-121`): `'حساب'`, `'سلعة'`, `'طلب خدمة'`, `'محادثة'`,
`'تعليق'`, `'عرض سعر'`, `'صورة عمل'`, `'تقييم'`, `'إعلان ممول'`.
Report reasons (`:26-43`): `'محتوى مكرر أو إعلان مزعج'`,
`'محتوى مسيء أو غير لائق'`, `'محاولة نصب أو احتيال'`,
`'سلعة أو خدمة ممنوعة'`, `'انتحال شخصية أو حساب مزيف'`, `'سبب آخر'`.

### 6.3 Failures with no message at all

These are the dangerous ones. A rules refusal on a **write** the client treats
as best-effort produces silence:

- `SponsoredAdsFirestore.incrementViews` swallows every exception
  (`sponsored_ads_firestore.dart:229-238`).
- `ModerationFirestore.block` is best-effort — the local list already updated
  (`moderation_firestore.dart:53-57`).
- `Session.signOut` never throws (`session.dart:152-157`).
- A **collection-group rule that goes missing renders an entire screen empty
  with no error**, which has already shipped once (`backend/rules-tests/README.md:13-16`).

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Not applicable to the rules themselves. The only motion this area owns:

- **Admin hub doors** — plain `MaterialPageRoute` pushes
  (`admin_hub_page.dart:29-42`); no custom curve or duration is set, so the
  platform default applies.
- **Tab-count change on role** — the bottom bar is rebuilt from
  `home_page.dart:150` when `isAdmin` flips. Because the "أعلن" entry is
  spliced at `content.length ~/ 2` (`home_page.dart:214`), the selected index
  can shift under the user when the role changes. Web must recompute the active
  route rather than the active index.

Everything else about animation belongs to the feature specs.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 How a moderator is identified

**By uid equality against two hardcoded literals, and nothing else.** There is
no custom claim, no role document, no `admins` collection. `isModerator()` is
`signedIn() && request.auth.uid in ['+966559020008','+966539783865']`.

Implications for web:
- The list ships in the client bundle. `data.dart:527-529` accepts that
  explicitly: *"Hardcoding them discloses nothing: this file ships inside the
  binary and is already on every device."*
- **Revoking a moderator requires editing and deploying five artifacts**:
  `firestore.rules`, `firestore.rules.next`, `storage.rules`,
  `backend/functions/index.js`, and the client's own list.
- The client's list only decides whether a **control is drawn**. The rules
  decide whether the **write lands**. A disagreement produces a button that
  fails silently.

### 8.2 How ownership is proven

Three mechanisms, in descending order of strength:

1. **The uid is the path segment.** `isOwner(phone)` where `{phone}` is a
   wildcard in the match path — `users/{phone}/...`. This is the strong form and
   it is why the uid had to be minted as `+digits`.
2. **The uid is half the document id.** Reviews: `reviewIdIsMine(reviewId)`
   rebuilds `request.auth.uid + '|' + projectDate` and compares. No `split()`
   is needed and none appears in either file (`firestore.rules.next:213-218`).
   `projectDateOk()` refuses a `/` so the id cannot address a different
   subcollection.
3. **The uid is a field value.** `isOwner(request.resource.data.publisherPhone)`
   on ad create; `isOwner(resource.data.publisherPhone)` on update/delete —
   note the create form reads the **incoming** document and the update form
   reads the **stored** one. `senderPhone == request.auth.uid` on chat messages.
   `resolvedBy == request.auth.uid` and `decidedBy == request.auth.uid` on
   moderator verdicts — a **self-signed** decision.

**Ownership that cannot be proven at all**, in either file:
- `plan/agreement` — the contractor is not in the path and checking the pair
  would cost a `get()` on every plan write. Floor: `signedIn()`.
- `users/{p}/notifications` create — delivered *by other people*, so it cannot
  be `isOwner(phone)`. Floor: `signedIn()`.
- `askedServices` counter branch — needed for the atomic batch. Floor:
  `signedIn()` + `affectedKeys ⊆ {applicationsCount, views}`.

### 8.3 Every place the deployed rules and `.next` disagree

This is the definitive list. **Anything not in this table is byte-equivalent in
intent between the two files.**

| # | Path / concern | `firestore.rules` (LIVE) | `firestore.rules.next` | Severity for a web client |
|---|---|---|---|---|
| 1 | `users/{p}` create | **anyone** | `isOwner(p)` | Anyone can create an account keyed by any phone today |
| 2 | `users/{p}` update | **anyone** | `isOwner(p)` ∪ jobsDone branch | Anyone can rewrite any profile today |
| 3 | `users/{p}` delete | **anyone** | `isOwner(p)` | **Anyone can delete any account today** |
| 4 | `users/{p}` reputation fields (`commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`, `ratingUpdatedAt`) | **unprotected** | `serverOwnedOnUpdate` each | The directory's sort key is client-writable today |
| 5 | `users/{p}` create reputation seeding | absent | `serverOwnedOnCreate(…, 0/{}/''/[])` | A new account can assert 5 stars today |
| 6 | `users/{p}.assessments` / `.comments` | `assessmentsNeverShrink()` only | frozen via `serverOwnedOnUpdate` | Length-preserving rewrite possible today |
| 7 | `users/{p}.jobsDone` | unconstrained | one-key branch, list grows by ≤ 1 | — |
| 8 | **`users/{p}/reviews/**`** | **NOT MATCHED → denied both ways** | full model (create/reply/never-delete) | **The whole reviews subcollection is unreachable today** |
| 9 | `users/{p}/hires/{c}` read | **anyone** | `isOwner(p) \|\| isOwner(c)` | Hire history (who paid whom) is public today |
| 10 | `users/{p}/hires/{c}` write | **anyone**, shape-checked | **`if false`** | A forged hire is a forged review entitlement |
| 11 | `saved` / `savedGoods` / `savedRequests` write+delete | **anyone** | `isOwner(p)` | Anyone can edit anyone's shortlist |
| 12 | `ideabooks` write+delete | **anyone** | `isOwner(p)` | — |
| 13 | `askedServices` create | **anyone** | `isOwner(p)` | Anyone can post a request as anyone |
| 14 | `askedServices` update | **anyone** | `signedIn()` + owner-or-counters-only | Anyone can rewrite any request today |
| 15 | `askedServices` delete | **anyone** | `isOwner(p) \|\| isModerator()` | **Anyone can delete any request today** |
| 16 | `applications` create/update | one merged rule, **anyone** | **split**; only the owner may approve/reject | A contractor can self-approve today |
| 17 | `applications` delete | **anyone** | either party | — |
| 18 | `plan/agreement` write+delete | **anyone** | `signedIn()` | — |
| 19 | `goods` write | **anyone** | `isOwner(p)` | — |
| 20 | `goods` delete | **anyone** | `isOwner(p) \|\| isModerator()` | — |
| 21 | `notifications` create | **anyone** | `signedIn()` | Anonymous inbox stuffing (→ push) is live |
| 22 | `notifications` update/delete | **anyone** | `isOwner(p)` | Anyone can clear anyone's inbox |
| 23 | `fcmTokens` write+delete | **anyone** | `isOwner(p)` | **Anyone can plant a push token on any account** |
| 24 | `blocked` write+delete | **anyone** | `isOwner(p)` | Anyone can unblock themselves for you |
| 25 | `verificationRequests` create/update (submission) | **anyone** | `isOwner(c)` | Anyone can submit a CR number as anyone |
| 26 | `verificationRequests` delete | **anyone** | `isOwner(c)` | Anyone can withdraw anyone's submission |
| 27 | `reports` create | **anyone incl. guests** | **`signedIn()`** | **Guests lose the ability to report at cutover** |
| 28 | `chats/{id}` create/update | **anyone** | `signedIn()` + uid ∈ participants | Anyone can open/relabel any thread |
| 29 | `chats/{id}/messages` create | **anyone** | `signedIn()` + `senderPhone == uid` | **Anyone can forge a message from anyone** |

**Identical in both files** (verified by reading both): the three
collection-group blocks; `sponsoredAds` in full; the `reports` read and
moderator-update branches; the `verificationRequests` read and moderator-update
branches; `fcmTokens` read = `false`; `serverConfig` = `false`/`false`;
`config` read = `true`, write = `false`; the catch-all; and every shape check
listed in §6.1 except where a row above says otherwise.

`admin-triage.test.js` deliberately runs the **same 15 assertions against both
files** (`:1-13`, driven by `ADMIN_RULES=deployed|next`) precisely because *"the
triage screen ships before the cutover and must keep working through it."*

### 8.4 Deploy ordering — why `.next` cannot simply be turned on

`REVIEWS_MIGRATION.md:139-176`. **Invariant: at no point may an installed build
lose a write path it depends on.** Rules reach every client the instant they are
deployed; an app update arrives over days. The ordered steps are 1→11 and the
note *"Never reorder 3 → 5 → 7"* is load-bearing: between the index deploy and
the aggregates backfill, `ratingScore` exists on zero documents and the new
directory query returns an empty feed.

Step 9 is the cutover, and it is a **file rename**, not a config change:
`git mv firestore.rules.next firestore.rules` in the same commit, because
`firebase.json` names `firestore.rules` and *"a file left named `.next` is never
deployed."*

`Session.migrationRequired = true` is turned on **ahead** of the rules
(`session.dart:125-143`) so the forced re-login spreads across the rollout while
writes are still permissive — *"the one window where getting it wrong is
harmless."*

---

## 9. Edge cases, races and guards

1. **`sizeOk()` counts top-level keys, not bytes.** `size() < 60` bounds the
   *number* of fields. It does nothing about a 900 KB string or a long array —
   which is exactly why `isBoundedList` exists separately, and why the
   `ideabooks.items` cap is the thing that keeps a book under 1 MB
   (`firestore.rules:383-389`).

2. **Rules cannot iterate a list.** Every list check is a size check. Elements
   of the wrong type survive the rules and are dropped on read:
   `AskedService.fromJson` keeps only non-empty strings
   (`firestore.rules:219-221`). **A web client must reimplement that filtering
   or it will render whatever was written.**

3. **Rules cannot bound a nested field.** `ProjectStage.note` is capped by
   `ProjectStage.fromJson`, which truncates **on read**
   (`firestore.rules:525-529`). Both parties see the truncated value whatever
   was stored. Web must truncate identically or the two clients disagree.

4. **`request.resource.data` on an update is the POST-WRITE document.** This is
   why `serverOwnedOnUpdate` lets a field-level merge through untouched and
   refuses only a non-merging `set()` that drops the field. It is also why
   `verification.test.js:126-134` is the test that proves the lock does not cost
   a verified contractor the ability to edit their own profile.

5. **`isOneOf` denies an explicit `null`; `isOneOfOrNull` does not.** The Dart
   models serialise absent optionals as `null` rather than omitting the key
   (`firestore.rules:112-117`). Using the wrong variant rejects every
   notification that legitimately has no deep link. A web client emitting
   `undefined` (which the Firestore JS SDK drops) rather than `null` will pass
   both — but a web client emitting `null` where the rule uses plain `isOneOf`
   (e.g. `materials`, `visitStatus`, `kind`) **will be refused**.

6. **Missing-key evaluation errors deny.** `resource.data.phone` on a stored
   user document that has no `phone` key is an evaluation error, so the update
   rule denies. Same class of bug as `resource.data.jobsDone` on a legacy
   account, which is why `.next` needed an explicit absent-field arm
   (`firestore.rules.next:403-419`, `reviews.test.js:169-176`).

7. **Firestore ORs overlapping matches.** A restrictive rule cannot be added
   "on top of" a permissive one at an overlapping path. This is why
   `serverConfig/` is a sibling of `config/` rather than a document inside it
   (`firestore.rules:783-786`) and why `verificationRequests` needs two separate
   `allow update` statements rather than one combined condition.

8. **`allow create` only evaluates when the document is absent.** This is the
   uniqueness mechanism for reviews. It also means a `permission-denied` on a
   `set()` is ambiguous between "you may not do this" and "it already exists" —
   `ReviewsFirestore` disambiguates by knowing the caller held a hire
   (`reviews_firestore.dart:96-103`). Web must carry the same reasoning or show
   the wrong message.

9. **Atomic batches fail as a unit.** `applyToAskedService` (application +
   counter) and `sendMessage` (message + thread preview) are both `WriteBatch`.
   A rule that denies either half denies both. `.next`'s `signedIn()` counter
   branch and its `uid in participants` thread rule exist for exactly this
   (`reviews.test.js:298-312`).

10. **`counterMovesForward` sees the computed transform.** Verified — a rule
    that passed but wrote nothing would look identical from a client, so the
    test asserts the stored value moved 3 → 4
    (`counters-and-paths.test.js:78-87`).

11. **A string in a Timestamp-ordered field sorts above everything.** Firestore
    orders across types before within one. `isServerTime` closes it for
    notifications; **`reports.createdAt` has no such guard in either file** and
    the moderator queue orders on it.

12. **Ad edit vs. admin approval race.** An admin's `decide` writes only the
    four review fields, deliberately, so a stale in-memory ad cannot overwrite
    an edit the author made in the meantime
    (`sponsored_ads_firestore.dart:171-180`). If the author edits after the
    admin loads the queue, the admin approves a **pending** ad whose text has
    changed — the rules permit it because the author's edit already reset
    `status` to `pending`, and the admin's write only moves `status`.

13. **`onApplicationApproved` withdrawal race.** Handled in a transaction rather
    than a bare `arrayRemove`, because *"a read-then-write outside one can race a
    second approval into deleting a hire that was just re-created"*
    (`backend/functions/index.js:2076-2079`). The display pointer `serviceDate` is only
    ever **advanced** (`:2041-2058`), so approvals arriving out of project order
    do not drag the profile backwards.

14. **`applyToAskedService` re-file used to destroy an approval.** A fresh model
    serialises `status: pending` and a blank visit; merging that over an
    approved offer reset it, which `onApplicationApproved` read as a withdrawal
    and answered by **deleting the customer's hire record and with it their
    right to review**. The client now strips `visitAt`/`visitStatus`/
    `visitProposedBy` always, and `status` when the stored value is `approved`
    (`users_firestore.dart:837-847`). **Web must reproduce this exactly.**

15. **`verifyOtp` is idempotent by design.** The hash is not burned on success,
    so a dropped response can be retried and mints a fresh session. Replay
    window equals the original five minutes; `attempts` still caps guessing at
    5 (`backend/functions/index.js:443-461`, `otp-idempotency.test.js:86-123`).

16. **`AppVersionGate` fails open on every path** — offline, timeout, malformed
    document, unparseable build number, zero minimum, wrong platform field
    (`AppVersionGate.decide`, and `check`'s catch, which on the API build takes
    S1's 503 too). *"Locking a user out is the one outcome
    that cannot be undone remotely."* And `AppVersionGate.current` is a static
    consulted by `PushService`, because a notification tap could otherwise push
    a live screen **over** the update wall (`AppVersionGate.current`'s comment).

17. **A guest loses the report affordance at cutover.** `reports` create becomes
    `signedIn()` in `.next` while `ContentReport` still documents
    `reporterPhone` as *"Empty for a guest"*. Either the web client must require
    sign-in to report, or the rule must be relaxed. Not listed in the migration
    runbook.

18. **`request.resource == null` in `storage.rules` permits deletes.** Both
    prefixes therefore allow **anyone to delete any object**, including another
    contractor's verification certificate. Not commented in the file.

19. **Two rules tests read a path that no longer exists.**
    `sponsored-ads.test.js:253-254` and `sponsored-ads-live.test.js:217-218`
    both `fs.readFileSync(path.resolve(__dirname, '../lib/data.dart'))`. The
    Flutter app now lives at `mobile-app/lib/data.dart`, so both moderator-list
    drift tests throw `ENOENT`. Same for
    `sponsored-ads-live.test.js:242-243` (`../lib/ui/pages/sponsored_ad_form_page.dart`).
    **The drift guard on the moderator list is currently inoperative.**

20. **`verification.test.js:281-282` depends on a generated fixture** at
    `../build/fixtures/verification_request.json`, produced by
    `flutter test test/verification_fixture_test.dart`. The path resolves to
    repo-root `build/`, not `mobile-app/build/`.

---

## 10. Web conversion notes (no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 What carries over unchanged

- **The uid contract.** Firebase Auth Web's `signInWithCustomToken` produces the
  same uid, so `request.auth.uid == '+9665…'` holds identically. `Session.phone`
  becomes `getAuth().currentUser?.uid`.
- **Every shape check in §6.1.** Rules are transport-agnostic.
- **Collection-group queries** work the same in the JS SDK; the same three
  recursive-wildcard rules authorise them.
- **`FieldValue.increment` / `serverTimestamp`** map to `increment()` /
  `serverTimestamp()` from `firebase/firestore` and satisfy
  `counterMovesForward` / `isServerTime` identically.

### 10.2 What has no browser equivalent

| Mobile mechanism | Browser reality | Rebuild as |
|---|---|---|
| `FirebaseAuth` session in platform secure storage (`session.dart:29-31`) | IndexedDB, readable by any script on the origin | Keep the same "exchange the token and drop it" discipline; never persist the custom token. Set `browserLocalPersistence` explicitly. |
| `SharedPreferences` phone as the legacy identity | `localStorage` | **Do not build the legacy path at all.** Require a Firebase session for every write from day one — the web client has no back catalogue, exactly like `sponsoredAds`. |
| `PushService` / FCM device tokens in `fcmTokens` | Web Push via a service worker; `getToken()` needs a VAPID key and a `firebase-messaging-sw.js` at the origin root | The `fcmTokens` document shape (`{token, platform}`) still applies; write `platform: 'web'`. Read is `if false` in both rulesets, so the client must never try to list them. |
| `PackageInfo.buildNumber` for the version gate | no build number in a browser | The `config/appVersion` gate, and S1 (`GET /api/v1/config/app-version`) that the app's API build reads in its place, are **meaningless on web** — a web client is always the latest deploy. Read the document if you want the store URLs; do not gate on it. |
| `Platform.isIOS` branch in `AppVersionGate.check` | `kIsWeb` is true, so `Platform` throws | N/A once the gate is dropped. |
| `Moderators` list compiled into a binary | list compiled into a JS bundle, trivially readable | Same threat model — the comment at `data.dart:527-529` still holds. But **never** use it as an access decision; draw the control from it and let the rules refuse. |

### 10.3 What must be rebuilt differently

1. **Build the web client against `.next`, not the deployed file.**
   Every write path in §8.3 that the live rules leave open is a path the web
   client should voluntarily close. Concretely: require a session for every
   write; never write another user's document except the three legitimate
   cross-user paths (`notifications` create, `askedServices` counters, `jobsDone`);
   never write `hires`.

2. **Reviews: pick one model and say which.** `users/{p}/reviews` is **denied
   today**. Either (a) ship the web client reading the legacy `assessments` /
   `comments` arrays with an `assessmentsNeverShrink`-compatible write path, or
   (b) do not ship reviews on web until step 9 of the runbook completes. Do not
   write code that reads the subcollection and silently renders empty — that is
   the exact failure mode the whole rules-test suite exists to prevent.

3. **Reimplement `AskedService.mapsUrlOrEmpty` before rendering `locationUrl`.**
   The field is a 500-character string writable by anyone and the value becomes
   an `<a href>` in someone else's browser. On mobile a bad value opens the
   wrong app; **in a browser a `javascript:` or `data:` URL is script execution
   on your origin.** This is strictly more dangerous on web than on mobile.
   Validate scheme (`https:` only) and host against the same maps allowlist, and
   add `rel="noopener noreferrer"`.

4. **Treat every string field as untrusted HTML.** `serviceDetails` (4000),
   `aboutMe` (2000), `comment` (4000), `details` (1500), chat `text` (4000) and
   `contentSummary` (1000) are all attacker-controlled under the live rules.
   React escapes by default; **never** use `dangerouslySetInnerHTML` on any of
   them, and never build a markdown renderer over them without sanitising.

5. **`imageUrl` / `imagesUrl` / `images[]` / `publisherImageUrl` are
   attacker-controlled URLs.** Rules bound only the length (800 / 800 / list of
   6 / 800). On web these become `<img src>` — set a strict `img-src` CSP
   (Firebase Storage + your own origin) so a hostile URL cannot be a tracking
   pixel or an SSRF vector through a proxy.

6. **The moderator queues need a real "not a moderator" state.** The read is
   `permission-denied`, not an empty list. Render
   `'تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف'` (and the verification
   equivalent) rather than "no reports".

7. **Verification document images cannot be shown to a non-moderator, and the
   Storage rule checks `request.auth.uid`** — which means the web client must
   fetch them through the Firebase Storage SDK with a live session, **not** via
   a plain `<img src="https://firebasestorage…">`. A download URL would carry a
   token that bypasses the rule entirely, which is exactly why the app stores
   the **path** and not the URL (`storage.rules:50-54`).

8. **Do not build a "delete my reviews" or "delete my account subtree" client
   walk.** `deleteAccount` (callable) is the only correct path; it is resumable
   and returns `{done:false}` when it needs another call. Loop until `done`.

9. **The `saved` / `savedGoods` / `savedRequests` id shapes are load-bearing.**
   `saved` must be keyed by a bare `+9665…` (the rule enforces it); the other two
   must be `'{ownerPhone}|{date}'` and **cannot** be phone-shaped. Getting these
   backwards is a `permission-denied` on a bookmark.

10. **`plan` must be at the fixed id `agreement`.** Any other `planId` is
    refused in both files.

11. **Web has no `WriteBatch` size problem but the same atomicity requirement.**
    Use `writeBatch()` for application+counter and message+thread, or the
    `.next` rules will not cover a two-request sequence the way they cover a
    batch.

12. **Firestore Web SDK drops `undefined` by default.** The Dart models send
    explicit `null` for absent optionals, which is what `isOneOfOrNull` /
    `isStringOrNull` / `isPhoneOrNull` were written for. If the web client sends
    `undefined` instead, the key is omitted and the same rules pass — **but the
    Dart clients reading the same documents expect the key to exist**. Send
    `null` explicitly to keep the two clients interoperable, and remember that
    plain `isOneOf` fields (`materials`, `visitStatus`, `kind`, `status`) must
    **not** be `null`.

13. **Never write `verificationStatus`, `verifiedAt`, `verificationNote`,
    `commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`,
    `ratingUpdatedAt`, or any `sponsoredAds` review field from the web client.**
    A non-merging `setDoc()` on a user document drops the first three and is
    refused (`verification.test.js:136-143`). **Always use `setDoc(…, {merge:
    true})` or `updateDoc()` on `users/{phone}`.**

---

## Open questions

1. **Is `firestore.rules.next` intended to ship before or after the web
   client?** The whole matrix in §8.3 changes depending on the answer, and
   `REVIEWS_MIGRATION.md:39` says nothing is deployed. If web ships first it
   becomes the first client with no back catalogue — which is the argument
   `firestore.rules:37-54` uses to justify tightening `sponsoredAds` alone.
   Unverified either way.

2. **Guest reporting after the cutover.** `.next` requires `signedIn()` on
   `reports` create while `content_report_model.dart:175` documents an empty
   `reporterPhone` for guests. I could not find a decision record. This is
   either an intentional tightening or an unnoticed regression against a
   Guideline 1.2 commitment.

3. **`reports.createdAt` is unvalidated in both files** and the moderator queue
   orders on it. I found no test and no comment acknowledging this; it may be
   deliberate (the queue is small and human-read) or an oversight of the same
   class the notification `isServerTime` rule fixed.

4. **`storage.rules` allows anyone to delete any object** via the
   `request.resource == null` arm. I found no comment or test addressing
   deletion, so I cannot tell whether the arm exists for deletes, for metadata
   updates, or by accident.

5. **The five copies of the moderator list.** I verified all five hold the same
   two numbers today, but the two drift tests that were supposed to guard them
   read `../lib/data.dart`, which no longer exists. Whether those tests are
   expected to be fixed or the guard has been consciously abandoned is not
   recorded anywhere I read.

6. **`users/{phone}` update requires `phone` on both sides.** I did not find a
   test for a stored user document lacking a `phone` key. If any exist in
   production they are permanently unwritable, including by their owner under
   `.next`. Unverified against real data.

7. **`plan` deletion under `.next` is `signedIn()`** — any signed-in user can
   delete any project's payment agreement. I found no test and no comment
   justifying delete specifically (the create/update comment covers only the
   floor argument). Possibly intended, possibly an oversight.

8. **Whether `firestore.rules.next`'s `hiredTogether` `get()` cost was
   budgeted.** Two document reads per review write, billed. The comment says it
   is *"a cost this file declines to pay on the payment plan and pays here
   without hesitation"* (`firestore.rules.next:263-270`) — so it is a deliberate
   choice, but I found no measured figure.
