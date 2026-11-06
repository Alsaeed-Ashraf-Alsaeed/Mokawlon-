# Contractor verification and Wathq

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/`, the Cloud Functions at
`backend/functions/index.js` and `backend/functions/wathq.js`, and `firestore.rules` /
`firestore.rules.next` / `firestore.indexes.json` / `storage.rules` at the repo
root. Every claim below is traceable to a file and line quoted in place.
Anything not verified is listed under *Open questions* at the end of section 10.

**Scope.** The contractor's own submission screen ("توثيق الحساب"); the CR /
freelance number format rules; the optional document photo and where it is
stored; the server-side decision pipeline (format check → OCR → Wathq registry);
the moderators' triage queue ("طلبات التوثيق"); the badge (`VerifiedBadge`) and
the contractor's own status card (`VerificationStatusCard`); every place a badge
is drawn; and the notifications that carry the outcome.

**Out of scope but adjacent:** the reports queue and the sponsored-ads queue,
which share the admin hub; the notifications inbox itself; account deletion
(covered here only where it fails to clean verification data).

**The one-sentence security model.** The app has no Firebase-Auth-issued
identity beyond a custom token whose `uid` *is* the phone number, so
`firestore.rules` treats `verificationStatus` on `users/{phone}` as the single
field in the whole database that **no client SDK may ever write**. A contractor
can file a claim (`verificationRequests/{phone}`) and nothing more; only the
Admin SDK — i.e. the two Cloud Function triggers, or a human in the Firebase
console — can move the badge. `mobile-app/lib/data/models/verification.dart:94-110`
states this in prose; `firestore.rules:295-297,307-309` enforces it;
`backend/rules-tests/verification.test.js:62-161` pins it.

**Vocabulary.**

| Arabic | Meaning in this doc |
| --- | --- |
| توثيق الحساب | account verification (the whole feature) |
| موثق | verified (the public badge) |
| قيد المراجعة | pending / under review |
| غير موثق | unverified |
| مرفوض | rejected |
| السجل التجاري | commercial registration (CR), a Saudi company registration |
| وثيقة العمل الحر | freelance certificate, for an individual |
| واثق (Wathq) | the Saudi Ministry of Commerce business-information API |
| طلبات التوثيق | the moderators' verification queue |

**Palette** (`mobile-app/lib/styles/my_style.dart:6-7`,
`mobile-app/lib/styles/app_theme.dart:13-62`):

| Token | Value | Used for |
| --- | --- | --- |
| `MyStyles.c1` / `AppTheme.tint` | `rgb(187,222,192)` = `#BBDEC0` | chip backgrounds, status-card fill, honesty note fill |
| `MyStyles.c2` / `AppTheme.accent` | `rgb(48,101,67)` = `#306543` | the badge tick, primary buttons, the "موثق" pill text |
| `AppTheme.surface` / `AppTheme.card` | `#FFFFFF` | page and card ground |
| `AppTheme.border` | Material `grey.shade300` = `#E0E0E0` | |
| `AppTheme.textPrimary` | `rgba(0,0,0,0.87)` | |
| `AppTheme.textSecondary` | `rgba(0,0,0,0.54)` | |
| `AppTheme.textFaint` | `rgba(0,0,0,0.38)` | neutral triage signal, empty-state icon |
| `Color(0xFF2F8F5B)` | `#2F8F5B` | "good" triage signal line (`verification_admin_page.dart:334`) |
| `Color(0xFFB07A05)` | `#B07A05` | status card, `pending` (`verified_badge.dart:105`) |
| `Color(0xFFC0392B)` | `#C0392B` | status card, `rejected` (`verified_badge.dart:109`) |
| `Colors.redAccent` | `#FF5252` | reject button, "bad" triage signal, the reject-reason dialog's confirm button, the approve dialog's confirm button |
| `Colors.red.shade700` | `#D32F2F` | the inline form error on the submission page (`verification_page.dart:160`) |
| `Colors.green` | `#4CAF50` | success toast background |
| `Colors.grey.shade100` | `#F5F5F5` | document-image placeholder |

`AppTheme.cardDecoration` (`app_theme.dart:57-62`) = white fill, 16r radius, 1px
border `rgba(0,0,0,0.07)`, shadows `0 1px 2px rgba(0,0,0,0.05)` +
`0 5px 14px rgba(0,0,0,0.07)`.

**Units.** All sizes are `flutter_screenutil` units against a design size of
**400 × 800** (`mobile-app/lib/main.dart:149`). On a 400px-wide viewport
`12.r == 12px`. `.r` scales off the diagonal-ish shorter side, `.w` off width,
`.h` off height; for a web port treat them all as px at a 400px reference width.

**Direction.** The whole app is `locale: const Locale('ar')` with the three
Global*Localizations delegates (`main.dart:194-201`), so `Directionality` is RTL
everywhere. `VerificationPage` additionally wraps its own body in
`Directionality(textDirection: TextDirection.rtl)` (`verification_page.dart:70-71`),
which is a no-op inside the already-RTL app.

---

## 1. Screens and entry points

### 1.1 `VerificationPage` — "توثيق الحساب" (the contractor's submission form)
`mobile-app/lib/ui/pages/verification_page.dart` (303 lines).

**The only entry point in the app** is the button inside `VerificationStatusCard`
on the contractor's own profile:

```dart
// mobile-app/lib/ui/pages/profile_page.dart:165-168
VerificationStatusCard(
  user: user,
  onSubmit: _openVerification,
),
```

```dart
// mobile-app/lib/ui/pages/profile_page.dart:686-697
Future<void> _openVerification() async {
  await Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => BlocProvider<UsersCubit>.value(
        value: usersCubit,
        child: const VerificationPage(),
      ),
    ),
  );
  if (!mounted) return;
  setState(() {});
}
```

Note the `setState(() {})` after the pop: the profile has no live listener on
the user document, so this repaint is the only thing that shows the optimistic
"قيد المراجعة" state (section 3.3).

There is **no route name** and **no deep link** to this page.
`grep -rn "VerificationPage" mobile-app/lib` returns five lines, four of them
inside `verification_page.dart` itself and one construction site:
`profile_page.dart:692`. The app's `onRouteGenerate`
(`mobile-app/lib/main.dart:231`) does not know about it.

Chrome: `AppTheme.appBar(context, 'توثيق الحساب')` — white background, no
elevation, centred bold 17r `rgba(0,0,0,0.87)` title, back `IconButton` with
`Icons.arrow_back` 22r drawn only when `Navigator.canPop()`
(`app_theme.dart:87-113`). Body is a `ListView` with padding
`EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h)`, inside `SafeArea(top: false)`.

Layout, top to bottom (`verification_page.dart:79-193`):

1. Explanatory paragraph, `AppTheme.caption` (12r, `rgba(0,0,0,0.54)`) with
   `height: 1.7`, right-aligned:
   `التوثيق يعني أننا تحققنا من وثائق نشاطك. يظهر للعملاء كعلامة بجوار اسمك، ويزيد فرص اختيارك.`
2. `SizedBox(height: 18.h)`
3. Label **نوع الوثيقة** — `AppTheme.body` (14r) bold, right-aligned.
4. `SizedBox(height: 8.h)`; a `Row` of one `Expanded` segment per
   `VerificationDocument` value, each padded `EdgeInsets.only(left: 6.w)`:
   a 44h-tall `Container`, radius 10r, `alignment: center`,
   `padding: EdgeInsets.symmetric(horizontal: 6.w)`. Selected → fill
   `AppTheme.accent` `#306543`, text white; unselected → fill `AppTheme.tint`
   `#BBDEC0`, text `AppTheme.textSecondary`. Text is 11r bold, centred.
   Labels: **السجل التجاري**, **وثيقة العمل الحر**.
5. `SizedBox(height: 16.h)`; label **رقم الوثيقة**; `SizedBox(height: 8.h)`.
6. A `TextField`: `keyboardType: TextInputType.number`,
   `inputFormatters: [FilteringTextInputFormatter.digitsOnly]`,
   `textDirection: TextDirection.ltr`, `textAlign: TextAlign.right`,
   `maxLength: 20` with `counterText: ''` (so the counter is hidden but the
   hard cap still applies), `style: AppTheme.body`, `OutlineInputBorder` radius
   10r. Hint text depends on the selected document (section 6.1).
   `onChanged` clears the error banner if one is showing.
7. If `_error != null`: `SizedBox(height: 8.h)` then the message, 12r,
   `Colors.red.shade700` `#D32F2F`, right-aligned.
8. `SizedBox(height: 16.h)`; label **صورة الوثيقة**; `SizedBox(height: 8.h)`;
   the photo section (1.1.1).
9. `SizedBox(height: 20.h)`; the submit button: 46h tall, full width,
   `ElevatedButton` `backgroundColor: AppTheme.accent`, `elevation: 0`, radius
   12r. Label **إرسال الطلب** 14r white. While `_sending` it is disabled
   (`onPressed: null`) and its child is an 18r `CircularProgressIndicator`
   (`strokeWidth: 2`, white).
10. `SizedBox(height: 16.h)`; the honesty note: `AppTheme.tint` fill, radius
    12r, padding 12r, a `Row` of `Icons.info_outline` 16r `AppTheme.accent`,
    `SizedBox(width: 8.w)`, and the text
    `إرسال الطلب لا يعني التوثيق. تتم مراجعة الوثائق أولًا، وسيصلك إشعار بالنتيجة. بياناتك لا تظهر لأي مستخدم آخر.`
    in `AppTheme.caption` with `height: 1.6`, right-aligned.

#### 1.1.1 The photo section (`verification_page.dart:206-247`)

- If a photo is chosen: a `ClipRRect` radius 10r wrapping `Image.file`,
  `height: 160.h`, full width, `BoxFit.cover`; then `SizedBox(height: 8.h)`.
- An `OutlinedButton.icon`, 42h tall, full width, side `AppTheme.accent`,
  radius 10r, icon `Icons.photo_camera_outlined` 17r accent. Label is
  **إرفاق صورة الوثيقة (مستحسن)** when no photo is attached and **تغيير الصورة**
  when one is. Disabled while `_sending`.
- `SizedBox(height: 6.h)` then a 10r caption:
  `الصورة لا تظهر لأي مستخدم آخر، وتُستخدم للتحقق من مطابقة الرقم فقط.`

The photo is **optional by design** — the doc comment at
`verification_page.dart:200-205` says the scan "can never approve anyone on its
own, so demanding it would block honest submissions for no gain".

### 1.2 `VerificationStatusCard` — the contractor's own view
`mobile-app/lib/ui/widgets/request/verified_badge.dart:80-206`.

Rendered on the profile tab only, above `ProfileCompletenessCard`
(`profile_page.dart:163-172`). Returns `SizedBox.shrink()` for a customer
(`user.wasCustomer == true`, line 92) — no markup at all, pinned by
`mobile-app/test/verified_badge_widget_test.dart:106-112`.

Container: margin `EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0)`, padding 14r, fill
`AppTheme.tint`, radius 14r. Contents:

- Row: status icon 18r in the status colour, `SizedBox(width: 8.w)`, then
  `'توثيق الحساب: ${status.label}'` in `AppTheme.title.copyWith(fontSize: 14.r)`,
  right-aligned, `Expanded`.
- `SizedBox(height: 6.h)`, then the per-status message (section 6.4) in
  `AppTheme.caption` with `height: 1.6`, right-aligned.
- **Only when `rejected` and `user.verificationNote.trim()` is non-empty**: a
  white box, radius 10r, padding `symmetric(horizontal: 10.w, vertical: 8.h)`,
  containing `user.verificationNote` in `AppTheme.caption` coloured `#C0392B`.
- **Only when `status.canSubmit`** (i.e. `unverified` or `rejected`): a 42h
  `ElevatedButton.icon`, accent fill, `elevation: 0`, radius 10r, icon
  `Icons.upload_file` 17r white, label **وثّق حسابك** (unverified) or
  **إعادة إرسال الطلب** (rejected), 13r white.

Icon / colour per status (`verified_badge.dart:99-116`):

| Status | Icon | Colour |
| --- | --- | --- |
| `verified` | `Icons.verified` | `AppTheme.accent` `#306543` |
| `pending` | `Icons.hourglass_top` | `#B07A05` |
| `rejected` | `Icons.error_outline` | `#C0392B` |
| `unverified` | `Icons.verified_outlined` | `AppTheme.textSecondary` |

### 1.3 `VerifiedBadge` — the mark other people see
`mobile-app/lib/ui/widgets/request/verified_badge.dart:21-73`.

`if (!user.isVerified) return const SizedBox.shrink();` (line 37).
`isVerified` is `verificationStatus.isPublicBadge`
(`company_model.dart:45`), which is `status == verified` and nothing else
(`verification.dart:40`). **`pending` deliberately renders nothing** — see the
doc comment at `verified_badge.dart:18-20` and the widget test at
`verified_badge_widget_test.dart:53-60`.

Two forms:

- `showLabel: false` (the default, and the only form used in production code —
  `grep -rn "showLabel" mobile-app/lib` returns only the declaration): an
  `Icon(Icons.verified, size: size ?? 18.r, color: AppTheme.accent)` wrapped in
  a `Tooltip(message: 'موثق — تم التحقق من وثائق هذا المقاول')`.
- `showLabel: true`: a pill — `AppTheme.tint` fill, radius 20r, padding
  `symmetric(horizontal: 8.w, vertical: 3.h)`, containing
  `Icon(Icons.verified, size: dimension * 0.75, accent)`, `SizedBox(width: 4.w)`,
  and the word **موثق** at 10r bold accent.

Call sites (all four verified by grep):

| Where | File:line | Size |
| --- | --- | --- |
| Contractor profile page, next to the name | `mobile-app/lib/ui/pages/each_worker_page.dart:479-482` | `19.r` |
| Directory / list card | `mobile-app/lib/ui/widgets/contractor_card.dart:129-132` | `14.r` |
| Home "top rated" carousel, as a `WidgetSpan` inside the name `Text.rich` | `mobile-app/lib/ui/widgets/home/rated_workers_carousel.dart:445-452` | `12.r` |

There are three *further* verified marks that do **not** go through
`VerifiedBadge` — they read a denormalised boolean snapshotted onto an idea
photo (section 9.9):

| Where | File:line | Rendering |
| --- | --- | --- |
| Idea tile overlay | `mobile-app/lib/ui/widgets/ideas/idea_tile.dart:117-120` | `Icon(Icons.verified, 11.r, Colors.white)` |
| Idea photo detail | `mobile-app/lib/ui/pages/idea_photo_page.dart:311-315` | `Icon(Icons.verified, 15.r, AppTheme.accent)` |
| Ideabook row | `mobile-app/lib/ui/pages/ideabook_page.dart:418-421` | `Icon(Icons.verified, 12.r, AppTheme.accent)` |

### 1.4 `VerificationAdminPage` — "طلبات التوثيق" (the moderators' queue)
`mobile-app/lib/ui/pages/verification_admin_page.dart` (430 lines).

Entry point: the third door of the admin hub.

```dart
// mobile-app/lib/ui/pages/admin_hub_page.dart:68-74
_door(
  context,
  icon: Icons.verified_user_outlined,
  title: 'طلبات التوثيق',
  subtitle: 'الطلبات التي تحتاج مراجعة بشرية',
  page: const VerificationAdminPage(),
),
```

The hub itself is the **الإدارة** tab, drawn only when
`!isGuestUser && Moderators.contains(widget.phone)`
(`mobile-app/lib/ui/pages/home_page.dart:141`, tab at `home_page.dart:204-211`,
icon `Icons.shield_outlined` / `Icons.shield`). `Moderators.phones` is
`['+966559020008', '+966539783865']` (`mobile-app/lib/data.dart:530-538`).

The hub pushes with a plain `MaterialPageRoute` wrapped in a `MultiBlocProvider`
re-providing `SponsoredCubit` and `UsersCubit`
(`admin_hub_page.dart:27-43`) — `VerificationAdminPage` uses neither, but the
hub pushes all three doors the same way.

Chrome: `AppTheme.appBar(context, 'طلبات التوثيق')`, `SafeArea`.

Three body states (`verification_admin_page.dart:168-200`):

- `_loading` → centred `CircularProgressIndicator`.
- `_error != null` → `_errorView()`: centred column, padding 24r, the message
  13r `AppTheme.textSecondary` centred, `SizedBox(height: 10.h)`, a `TextButton`
  **إعادة المحاولة** calling `_load`.
- otherwise → a `RefreshIndicator(color: AppTheme.accent, onRefresh: _load)`
  wrapping either:
  - the empty state (`ListView` with `AlwaysScrollableScrollPhysics` so the pull
    still works): `SizedBox(height: 120.h)`, `Icon(Icons.verified_user_outlined,
    44.r, AppTheme.textFaint)`, `SizedBox(height: 10.h)`, the text
    **لا توجد طلبات توثيق بانتظار المراجعة** 13r `AppTheme.textSecondary`
    centred; or
  - `ListView.builder` with `AlwaysScrollableScrollPhysics`, padding
    `EdgeInsets.fromLTRB(12.w, 12.h, 12.w, 24.h)`, one `_requestCard` per queue
    entry.

#### 1.4.1 The request card (`verification_admin_page.dart:224-330`)

`Container`, `margin: EdgeInsets.only(bottom: 10.h)`, padding 14r,
`AppTheme.cardDecoration`. Contents:

1. Row: an `AppChip(label: request.document.label, icon: Icons.badge_outlined,
   color: AppTheme.accent, background: AppTheme.tint)` — a pill, radius 20r,
   padding `symmetric(horizontal: 8.w, vertical: 4.h)`, icon 13r, text 11r bold
   (`app_theme.dart:118-157`); then a `Spacer`; then the contractor's name,
   `Flexible`, one line, ellipsised, right-aligned, 14r bold `textPrimary`.
2. `SizedBox(height: 6.h)`; a two-line block, 12r `height: 1.6`
   `AppTheme.textSecondary`, right-aligned:
   `"{contractorPhone}\nرقم الوثيقة: {documentNumber}"`.
3. `SizedBox(height: 8.h)`; the **scan signal line** (section 6.6).
4. Conditionally, the **registry signal line** — drawn only when
   `registryOutcome` is non-empty **and** not `'notChecked'`
   (`verification_admin_page.dart:279-288`).
5. If `documentPath` is non-empty: `SizedBox(height: 10.h)` then
   `_DocumentImage(path: ...)` (1.4.2).
6. `SizedBox(height: 12.h)`; the action row: an `OutlinedButton.icon`
   **رفض** (`Icons.close` 15r, `Colors.redAccent`, side `redAccent`, text 12r
   redAccent) on the leading side, a `Spacer`, then an `ElevatedButton.icon`
   **توثيق الحساب** (accent fill, text 12r bold white, icon
   `Icons.verified_outlined` 16r white — replaced by a 14r white
   `CircularProgressIndicator(strokeWidth: 2)` while that phone is busy). Both
   are disabled while busy.

A signal line (`verification_admin_page.dart:332-363`) is a right-aligned `Row`
— text first (`Flexible`, 11.5r, right-aligned), `SizedBox(width: 5.w)`, then a
14r icon — with `padding: EdgeInsets.only(top: 4.h)`. Colour and icon:
`good` → `#2F8F5B` + `Icons.check_circle_outline`; `bad` → `Colors.redAccent`
`#FF5252` + `Icons.error_outline`; neither → `AppTheme.textFaint` +
`Icons.remove_circle_outline`.

#### 1.4.2 `_DocumentImage` (`verification_admin_page.dart:374-430`)

A `FutureBuilder<Uint8List?>` over
`FirebaseStorage.instance.ref(widget.path).getData(8 * 1024 * 1024)`
(line 384-385) — **bytes, by storage path, not a download URL**. The doc comment
at lines 366-373 explains why: a Firebase download URL is a bearer token that
works regardless of `storage.rules`, so the system never mints one for these.

- In flight → a 160h `Container`, `Colors.grey.shade100`, radius 12r, centred
  `CircularProgressIndicator(strokeWidth: 2)`.
- `data == null` → a 60h `Container`, same fill and radius, containing
  **تعذر تحميل صورة الوثيقة** 12r `AppTheme.textFaint`.
- Otherwise → `ClipRRect` radius 12r wrapping `Image.memory(data, height: 220.h,
  width: double.infinity, fit: BoxFit.cover)`.

### 1.5 What is *not* a screen

There is no verification screen for customers, no admin filter (the queue is
always `status == 'pending'`), no per-request detail page, no history of past
decisions, and no way for a contractor to see their own submitted document or
withdraw the request from the UI (the rules allow a delete — `firestore.rules:842`
— but nothing in `mobile-app/lib` calls it).

---

## 2. User journeys (numbered, step by step, including every branch)

### Journey 1 — a contractor submits for the first time

1. The contractor opens the **حسابي** tab. `ProfilePage` reads
   `usersCubit.currentUserModel` (`profile_page.dart:97`), which was populated by
   a one-shot `getCurrentUserData(phone)` →
   `users/{phone}` `.get()` (`user_cubit.dart:187-197`,
   `users_firestore.dart:193-200`). There is **no snapshot listener**.
2. `VerificationStatusCard` renders. Branches:
   - `user.wasCustomer == true` → nothing renders at all. **Journey ends.**
   - `status == unverified` → heading `توثيق الحساب: غير موثق`, grey
     `Icons.verified_outlined`, message
     `أضف رقم سجلك التجاري أو وثيقة العمل الحر ليظهر لعملائك أنك مقاول موثق.`,
     button **وثّق حسابك**.
   - `status == rejected` → heading `توثيق الحساب: مرفوض`, `#C0392B`
     `Icons.error_outline`, message
     `لم يتم قبول الطلب. راجع السبب أدناه وأعد الإرسال.`, then the white note box
     with `verificationNote` if non-empty, then button **إعادة إرسال الطلب**.
   - `status == pending` → heading `توثيق الحساب: قيد المراجعة`, `#B07A05`
     `Icons.hourglass_top`, message
     `استلمنا طلبك وهو قيد المراجعة. سنخطرك فور صدور القرار.` **No button.**
     **Journey ends** until the decision arrives.
   - `status == verified` → heading `توثيق الحساب: موثق`, accent `Icons.verified`,
     message `يظهر لعملائك أنك مقاول موثق. هذا يزيد فرص اختيارك.` **No button.**
     **Journey ends.**
3. Tap the button → `_openVerification()` pushes `VerificationPage` inside a
   `BlocProvider<UsersCubit>.value` (`profile_page.dart:686-697`).
4. The form opens with `_document = VerificationDocument.commercialRegistration`
   (`verification_page.dart:29`), an empty number field, no photo, no error,
   `_sending == false`.
5. The contractor may switch the document type. Tapping a segment sets
   `_document` **and clears `_error`** (`verification_page.dart:97-100`). The
   number field's hint changes with it; **the typed number is not cleared.**
6. The contractor types the number. The field accepts digits only
   (`FilteringTextInputFormatter.digitsOnly`) and caps at 20 characters, so
   Arabic-Indic numerals, spaces and dashes typed on the device are silently
   dropped at the keystroke. `onChanged` clears any visible error.
7. Optionally, tap **إرفاق صورة الوثيقة (مستحسن)** →
   `ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2000)`
   (`verification_page.dart:251-256`).
   - Cancelled (`picked == null`) → nothing changes.
   - Success → `_photo` set, `_error` cleared, the 160h preview appears and the
     button relabels to **تغيير الصورة**.
   - Throws → `_error = 'تعذر اختيار الصورة'` (line 264). **Camera is never
     offered — gallery only.**
8. Tap **إرسال الطلب** → `_submit()` (`verification_page.dart:44-66`):
   `_sending = true`, `_error = null`, then
   `context.read<UsersCubit>().submitVerificationFromCubit(document:, documentNumber:, documentPhoto:)`.
9. Inside the cubit (`user_cubit.dart:1934-1983`), in order:
   1. `currentUserModel == null || wasCustomer` → return
      `'التوثيق متاح للمقاولين فقط'`. **(Unreachable from this UI, because the
      card renders nothing for a customer — but it is the last client guard.)**
   2. `VerificationRules.describeProblem(documentNumber, document)` — if
      non-null, return it. No network call is made.
   3. If a photo was attached, upload it (journey 2). On any exception, log and
      return `'تعذر رفع صورة الوثيقة، حاول مرة أخرى'`. **The Firestore write is
      not attempted** — a failed upload never files a claim with no evidence
      behind it (`user_cubit.dart:1946-1948`).
   4. Write `verificationRequests/{phone}` with `.set(request.toJson())` — a
      **full replace**, not a merge (`users_firestore.dart:483-492`). On
      exception, return `'تعذر إرسال الطلب، حاول مرة أخرى'`.
   5. Optimistically set `me.verificationStatus = pending` and
      `me.verificationNote = 'تم استلام طلبك وهو قيد المراجعة'` on the in-memory
      model and `emit(UserDataStates(userModel: me))`. These are **never sent
      back to Firestore** — `UserModel.toJson` omits all three server-owned
      fields (`company_model.dart:180-190`).
   6. Return `null`.
10. Back in the page: `if (!mounted) return;` then `_sending = false`,
    `_error = problem`.
    - `problem != null` → the red message renders under the field, the page
      stays open. **Journey returns to step 5.**
    - `problem == null` → `Navigator.of(context).maybePop()` then
      `showDoneToast('تم إرسال طلب التوثيق', context)` — a green toast, top of
      screen, 4 seconds, 20w horizontal margin (`shared.dart:109-116`).
      Note the ordering: the pop happens **first**, so the toast is raised
      against the profile page's context, not the form's.
11. The profile's `_openVerification` awaits the pop, then `setState(() {})`.
    The card now reads `قيد المراجعة` from the optimistic local model.

### Journey 2 — the document photo upload

1. `Storage.uploadVerificationDocument(file:, contractorPhone:)`
   (`mobile-app/lib/data/web_services/users_firestore/firebase_storage.dart:47-78`).
2. Empty phone → `ArgumentError`.
3. `objectId = "{DateTime.now().microsecondsSinceEpoch}_{Random.secure().nextInt(1<<32).toRadixString(16)}"`
   (`firebase_storage.dart:204-208`).
4. Read the source's pixel size from its header only
   (`ui.ImageDescriptor.encoded`), returning `null` if the platform cannot decode
   it (`firebase_storage.dart:290-309`).
5. Compress **one** variant — `ImageVariants.full`: short edge 1280, long edge
   1920, quality 82 (`image_variants.dart:112-118`), bound computed by
   `ImageVariants.edgeBound` (`image_variants.dart:235-253`) so the output never
   upscales. WebP is tried first, JPEG second
   (`firebase_storage.dart:216-248`). EXIF, including camera GPS, is dropped
   (`keepExif: false`, line 271). No thumbnail ladder — nothing renders this at
   small sizes.
6. If both compressions fail, the original file is uploaded as-is with a
   content type derived from its extension, defaulting to
   `application/octet-stream` (`firebase_storage.dart:312-328`).
7. `putFile` to `verificationDocs/{contractorPhone}/{objectId}.{ext}` with
   `SettableMetadata(contentType: ...)`. **No `cacheControl`** — unlike
   `images/`, which gets `public, max-age=31536000, immutable`.
8. Returns the **object path**, which is what goes into
   `VerificationRequest.documentPath`. A download URL is deliberately never
   requested (`firebase_storage.dart:40-44`).

### Journey 3 — the server decides (`onVerificationRequestCreated`)

`backend/functions/index.js:870-1036`. Trigger: `onDocumentWritten` on
`verificationRequests/{contractorPhone}`, region `us-central1`
(`index.js:504`), with the `WATHQ_API_KEY` secret bound.

1. `if (!after || !after.exists) return;` — the request was deleted (withdrawn).
2. **Loop guard** (`index.js:885-899`):
   `if (previous && previous.submittedAt === request.submittedAt) return;`
   `submittedAt` is the discriminator because only the contractor ever sets it.
   The comment records that without this, an emulator test produced **167
   notifications from a single submission** (`index.js:891-893`).
3. `if (request.status !== 'pending') return;` — belt and braces, and it also
   covers a human pre-setting an outcome in the console.
4. `document = request.document === 'freelanceCertificate' ? 'freelanceCertificate' : 'commercialRegistration'` —
   any unknown value is coerced to CR.
5. `digits = digitsOnly(request.documentNumber)` (strip everything but `0-9`);
   `problem = describeNumberProblem(digits, document)` (section 6.2).
6. `users/{phone}` `.get()`. If it does not exist → `console.warn` and **return**.
   Nothing is written; the request document stays exactly as the client left it.
   Pinned by `backend/rules-tests/verification-trigger.test.js:175-183`.
7. `decided = problem ? 'rejected' : 'pending'`;
   `note = problem || 'تم استلام طلبك وهو قيد المراجعة'`.
8. **OCR branch** — runs only when `!problem && request.documentPath`
   (`index.js:922-937`). `scanDocument(objectPath, digits)`:
   - `gs://{defaultBucket}/{objectPath}` → Google Cloud Vision
     `textDetection`. The client is constructed lazily so a deploy that never
     scans does not require the Vision API to be enabled (`index.js:793-800`).
   - No text found → `{ok: false, matched: false, reason: 'no text found'}`.
   - Otherwise the OCR text is folded through `digitsFromOcr` (Arabic-Indic
     `٠-٩` → ASCII, everything else → a space, `index.js:770-786`), then all
     non-digits are squeezed out, then `normalised.includes(expectedDigits)`.
   - Any throw → `{ok: false, matched: false, reason: err.message}` and a
     `console.error`.
   - **Only `scan.ok && !scan.matched` changes the decision**: `decided =
     'rejected'`, `note = 'رقم الوثيقة لا يطابق الصورة المرفقة. تأكد من الرقم ومن وضوح الصورة.'`.
     A match is corroboration, never proof; a failed scan is never held against
     the contractor (`index.js:801-820`).
9. **Registry branch** — runs only when
   `decided === 'pending' && document === 'commercialRegistration' && wathq.isConfigured()`
   (`index.js:942-979`). See journey 4. Outcomes:
   | `registry.outcome` | `decided` becomes | `note` becomes |
   | --- | --- | --- |
   | `confirmed` | `verified` | `تم التحقق من السجل التجاري` |
   | `notFound` | `rejected` | `لا يوجد سجل تجاري بهذا الرقم` |
   | `inactive` | `rejected` | `السجل التجاري غير نشط` |
   | `nameMismatch` | *(unchanged: `pending`)* | `السجل التجاري قائم، وطلبك قيد المراجعة اليدوية` |
   | `unavailable` / `notConfigured` | *(unchanged: `pending`)* | *(unchanged)* |
10. Write the badge — `users/{phone}` `.set({...}, {merge: true})`:
    `verificationStatus: decided`, `verificationNote: note`,
    `verifiedAt: decided === 'verified' ? new Date().toISOString() : ''`.
11. Mirror onto the request — `after.ref.set({...}, {merge: true})` with
    `status`, `decidedAt` (ISO string), `note`, `documentScanned`,
    `documentMatches`, `documentScanNote`, `registryOutcome`, `registryName`,
    `registryDetail` (section 4.4). This write re-fires both triggers; both
    guards absorb it.
12. Notify — `users/{phone}/notifications` `.add({...})` with
    `type: 'system'`, `body: note`, `read: false`,
    `createdAt: FieldValue.serverTimestamp()` (**a Timestamp, never a string** —
    the inbox is `orderBy('createdAt', descending: true)` and Firestore orders
    across types before within, so a string would pin the row above every real
    notification forever, `index.js:1019-1023`), `targetType: 'worker'`,
    `targetId: phone`. Title:
    | `decided` | title |
    | --- | --- |
    | `verified` | `تم توثيق حسابك` |
    | `rejected` | `لم يتم قبول طلب التوثيق` |
    | `pending` | `تم استلام طلب التوثيق` |
13. `onNotificationCreated` (`index.js:696-735`) then turns that inbox row into a
    push, unless the recipient has blocked the actor. Fallback push title is
    `مقاولون`.

### Journey 4 — the Wathq lookup

`backend/functions/wathq.js:305-388`, called from `index.js:950-952`.

1. `wathq.loadConfig(db)` reads `serverConfig/wathq` **fresh on every
   submission**, deliberately uncached (`wathq.js:98-113`): `enabled` is an
   emergency switch and a five-minute cache meant turning it off took five
   minutes to bite while it might be awarding badges incorrectly.
   - Document missing → it is **self-seeded** with `DEFAULT_CONFIG` plus
     `note: 'إعدادات واثق. المفتاح نفسه في Secret Manager وليس هنا.'` and
     `seededAt` (ISO string), and the defaults are used.
   - Document present → `{...DEFAULT_CONFIG, ...snap.data()}` so a partially
     filled document cannot leave a field undefined.
   - Firestore unreachable → `console.error` and the built-in defaults. Never
     throws, never blocks a decision.
2. `lookupCommercialRegistration(crNumber, appName, config)`:
   1. `!isConfigured()` → `{outcome: 'notConfigured', detail: 'no API key'}`.
      `isConfigured()` (`wathq.js:169-181`) is false when the secret is unset,
      equals the sentinel `'disabled'`, starts with `'PLACEHOLDER'`, or when
      `.value()` throws.
   2. `settings.enabled === false` → `{outcome: 'notConfigured', detail: 'disabled in config'}`.
      **The console kill-switch, independent of the secret.**
   3. A `GET` to `{baseUrl}{crPath}/{crNumber}` with an `AbortController`
      timeout of **8000 ms** (`wathq.js:48`) and these headers
      (`wathq.js:324-335`):

      ```js
      {
        [settings.authHeader]: `${settings.authPrefix || ''}${WATHQ_API_KEY.value()}`,
        'Accept': 'application/json',
      }
      ```

   4. `fetch` throws (network, abort/timeout) → `{outcome: 'unavailable', detail: err.message}`.
   5. HTTP 404 → `{outcome: 'notFound', detail: 'registry returned 404'}`.
   6. Any other non-2xx (401/403 included — "our key is wrong … our problem,
      not the contractor's", `wathq.js:347`) →
      `{outcome: 'unavailable', detail: 'registry returned {status}'}`.
   7. Body is not an object → `{outcome: 'unavailable', detail: 'unparseable response'}`.
   8. `console.log('wathq response shape', JSON.stringify(describeShape(body)))`
      — a **redacted structural** dump (values replaced by their types, arrays
      collapsed to their first element, depth capped at 3, at most 25 keys per
      object) so the field mapping can be corrected from a log line
      (`wathq.js:252-266`).
   9. `registryName = pick(body, namePaths)`, `status = pick(body, statusPaths)`
      — first candidate path that resolves to a value that is not `undefined`,
      `null` or `''` (`wathq.js:274-291`).
   10. `active = looksActive(status, activeWords)` (`wathq.js:293-300`):
       a boolean passes through; an empty/absent status returns **`undefined`
       (unknown), never `false`** — the distinction that decides whether someone
       is auto-rejected; otherwise it is a case-insensitive substring test
       against `activeWords`.
   11. `active === false` → `{outcome: 'inactive', registryName, detail: 'status: …'}`.
   12. No `registryName` → `{outcome: 'nameMismatch', detail: 'registry name not found in response'}`.
   13. Otherwise `{outcome: namesAgree(appName, registryName) ? 'confirmed' : 'nameMismatch', registryName, detail: 'status: …'}`.

`namesAgree` (`wathq.js:237-246`): tokenise both names with `nameTokens`, then
require that **every** token from the app-side name appears in the registry
name's token set **and** that there are at least two of them. "A single shared
common name is not identification" — `محمد` alone must never be enough
(`backend/rules-tests/wathq.test.js:86-93`).

`nameTokens` (`wathq.js:219-225`): fold Arabic (`wathq.js:205-216` — drop tatweel
`U+0640` and harakat `U+064B`–`U+0652`; map `أ إ آ ٱ ء → ا`, `ة → ه`,
`ى ئ → ي`, `ؤ → و`; kept deliberately in step with `normalizeArabic` in
`mobile-app/lib/data/arabic_text.dart:13-45`), replace every non-Arabic
non-whitespace character with a space, split on whitespace, drop tokens of
length ≤ 1, and drop the legal-form noise list (`wathq.js:198-203`):
`مؤسسه مؤسسة موسسه شركه شركة مصنع مكتب مجموعه للمقاولات المقاولات مقاولات العامه العامة التجاريه التجارية المحدوده المحدودة ذات مسؤوليه مسئوليه محدوده وشريكه واولاده ولاولاده فرع الفرعيه`.

### Journey 5 — a moderator triages

1. The moderator (one of the two phones in `Moderators.phones`) opens the
   **الإدارة** tab → **طلبات التوثيق**.
2. `initState` calls `_load()` (`verification_admin_page.dart:41-45`):
   `_loading = true`, `_error = null`, then
   `AdminFirestore.fetchVerificationRequests()`.
   - Success → `_queue = result`, `_loading = false`.
   - Any throw → `_loading = false`,
     `_error = 'تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف'`.
     This is the state a non-moderator reaches: the rules answer
     `permission-denied` (`firestore.rules:808`).
3. Pull-to-refresh re-runs `_load()`.
4. Each card shows the machine evidence first (section 6.6) so "the human starts
   from the evidence instead of from zero" (`verification_admin_page.dart:266-267`).
5. **Approve branch** — tap **توثيق الحساب**:
   1. `showConfirmDialog` (`mobile-app/lib/ui/widgets/home/home_dialogs.dart`)
      with title `توثيق الحساب`, message
      `سيظهر شعار «موثق» على حساب {contractorName} لكل العملاء. هل راجعت الوثيقة؟`,
      confirm text `نعم، وثّق الحساب`, cancel text `إلغاء` (the default).
      The dialog is white, radius 20r, `actionsAlignment: spaceBetween`, the
      **confirm button is `Colors.redAccent`** (no `confirmColor` is passed, and
      the helper's default is red — `confirmColor ?? Colors.redAccent` in
      `showConfirmDialog`) and the cancel
      button is `MyStyles.c2` green.
   2. Cancelled or unmounted → nothing happens.
   3. Confirmed → `note = ''`.
6. **Reject branch** — tap **رفض**:
   1. `_askForReason()` (`verification_admin_page.dart:116-158`) shows an RTL
      `AlertDialog`, white, title **سبب الرفض** 15r bold accent, a `TextField`
      with `autofocus: true`, `maxLines: 3`, `maxLength: 300`,
      `textAlign: right`, 13r, hint
      `يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه` 12r `AppTheme.textFaint`,
      `OutlineInputBorder`. Actions: a `TextButton` **إلغاء** 13r `black54`
      popping `null`, and an `ElevatedButton` **رفض الطلب** 13r white on
      `Colors.redAccent` popping `controller.text.trim()`.
   2. `null` (tap **إلغاء**, or dismiss by tapping the barrier — Flutter's
      `showDialog` default `barrierDismissible: true`) or unmounted → nothing
      happens. **An empty string is accepted** — the reason box may be left
      blank and the rejection still proceeds (section 9.5).
7. `_busyPhones.add(request.contractorPhone)` → that card's buttons disable and
   the approve button shows a spinner.
8. `AdminFirestore.decideVerification(request:, approve:, note:)`
   (`admin_firestore.dart:113-130`):
   - `Session.phone` (= `FirebaseAuth.instance.currentUser?.uid`, i.e. the
     moderator's phone) is null/empty → `StateError`.
   - `verificationRequests/{contractorPhone}` `.update({ status: approve ?
     'verified' : 'rejected', decidedBy: me, decidedAt: DateTime.now().toString(),
     if (note.trim().isNotEmpty) 'note': note.trim() })`.
     **It never touches the user document** — `verificationStatus` is
     server-owned and the rules would refuse it anyway.
9. Any throw → remove from `_busyPhones` and
   `showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context)` (red toast, top,
   4 s). The card stays in the queue.
10. Success → remove from `_busyPhones`, rebuild `_queue` **without** that
    contractor (optimistic local removal — there is no refetch), and
    `showDoneToast(approve ? 'تم توثيق الحساب وإبلاغ صاحبه' : 'تم رفض الطلب وإبلاغ صاحبه', context)`.

### Journey 6 — the server applies the moderator's verdict

`onVerificationRequestDecided`, `backend/functions/index.js:1059-1131`. Same trigger
path and region as journey 3; **no secrets bound**.

1. `if (!afterSnap || !afterSnap.exists) return;`
2. `decidedBy = typeof after.decidedBy === 'string' ? after.decidedBy : ''`.
   `if (!decidedBy) return;` — this is what stops the automatic path in journey 3
   from coming back through here.
3. `if (status !== 'verified' && status !== 'rejected') return;`
4. `if (before.status === status && before.decidedBy === decidedBy) return;` —
   makes an Eventarc redelivery of the same event a no-op.
5. `if (!MODERATOR_PHONES.includes(decidedBy))` → `console.error` and return.
   `MODERATOR_PHONES = ['+966559020008', '+966539783865']` (`index.js:73`). The
   rules already refuse the write from anyone else; this is "the last line in
   front of the trust badge" (`index.js:1046-1049`).
6. `note = after.note?.trim() || (status === 'verified' ? 'تم توثيق حسابك بعد المراجعة' : 'لم يتم قبول طلب التوثيق بعد المراجعة')`.
   **In practice the fallback is almost never reached** — see section 9.4.
7. `users/{phone}` `.get()`; missing → `console.warn` and return.
8. `users/{phone}` `.set({ verificationStatus: status, verificationNote: note,
   verifiedAt: status === 'verified' ? new Date().toISOString() : '' }, {merge: true})`.
9. Inbox row at the **deterministic id**
   `users/{phone}/notifications/verifDecision|{phone}|{decidedAt || status}`
   using `.create()`, so a replay is refused with `ALREADY_EXISTS` (gRPC code 6)
   and swallowed (`index.js:1105-1127`). Title is `تم توثيق حسابك` or
   `لم يتم قبول طلب التوثيق`; body is `note`; `createdAt` is a server timestamp;
   `targetType: 'worker'`, `targetId: phone`.

### Journey 7 — the contractor learns the outcome

1. The push arrives via `onNotificationCreated` → `pushToUser`, carrying
   `{type, targetId, targetType, notificationId}`.
2. Tapping it (or the inbox row) deep-links on `targetType: 'worker'` with
   `targetId` = the contractor's own phone
   (`mobile-app/lib/data/models/notification_model.dart:106-121`) — i.e. to their
   own public profile page.
3. The **badge / status card only changes after the user model is refetched**.
   Nothing in the app listens to `users/{phone}`; the value is refreshed by
   `getCurrentUserData` on sign-in, and by `_retryProfileLoad`
   (`profile_page.dart:816-824`) which is only reachable from the
   `_ProfileLoadingCard`. In practice this means an app restart. See section 9.1.

### Journey 8 — a rejected contractor re-submits

1. Status card shows `مرفوض` with the note and **إعادة إرسال الطلب**.
2. The form opens fresh — it does **not** prefill the previous number, document
   type or photo.
3. `submitVerification` does `.set()` on the same document id, replacing it
   entirely. `decidedBy`, `decidedAt`, `note`, `documentScanned`,
   `documentMatches`, `documentScanNote`, `registryOutcome`, `registryName`,
   `registryDetail` are all **erased**, and `status` returns to `pending`.
4. `onVerificationRequestCreated` sees a new `submittedAt`, passes the loop
   guard, and decides again from scratch.
5. `onVerificationRequestDecided` sees `decidedBy` absent and returns.
6. The previously uploaded document object at `verificationDocs/{phone}/…` is
   **not deleted** — it is simply orphaned.

---

## 3. State model (cubit/bloc states and every transition)

There is **no dedicated verification cubit**. The feature's state lives in three
places: a domain enum, a `StatefulWidget`'s local fields (twice), and one method
on the app-wide `UsersCubit`.

### 3.1 `VerificationStatus` — the domain state machine
`mobile-app/lib/data/models/verification.dart:8-52`.

```
unverified → pending → verified   (terminal for the client: canSubmit == false)
unverified → pending → rejected → pending → …
unverified → rejected                       (malformed number, immediate)
```

| Value | `label` | `isPublicBadge` | `canSubmit` |
| --- | --- | --- | --- |
| `unverified` | `غير موثق` | `false` | `true` |
| `pending` | `قيد المراجعة` | `false` | `false` |
| `verified` | `موثق` | `true` | `false` |
| `rejected` | `مرفوض` | `false` | `true` |

Persisted **by `.name`, never by index**. `verificationStatusFrom(value)`
(lines 46-52) trims the string, matches it against `VerificationStatus.values`
by name, and **degrades anything unrecognised to `unverified`** — the safe
direction, pinned by `mobile-app/test/verification_test.dart:22-29` and
`verified_badge_widget_test.dart:42-51`.

`VerificationDocument` (lines 55-87) is the same pattern:
`commercialRegistration` | `freelanceCertificate`, persisted by name, unknown
values degrading to `commercialRegistration`.

### 3.2 `_VerificationPageState` — the submission form
`mobile-app/lib/ui/pages/verification_page.dart:27-37`.

| Field | Type | Initial |
| --- | --- | --- |
| `_number` | `TextEditingController` | empty; disposed in `dispose()` |
| `_document` | `VerificationDocument` | `commercialRegistration` |
| `_sending` | `bool` | `false` |
| `_error` | `String?` | `null` |
| `_photo` | `File?` | `null` |

Transitions:

| Event | Effect |
| --- | --- |
| tap a document segment | `_document = option`, `_error = null` |
| `onChanged` on the number field | `if (_error != null) _error = null` |
| photo picked | `_photo = File(picked.path)`, `_error = null` |
| photo pick throws | `_error = 'تعذر اختيار الصورة'` |
| tap submit | `_sending = true`, `_error = null` |
| submit resolves | `_sending = false`, `_error = problem` (guarded by `if (!mounted) return;`) |
| `problem == null` | `Navigator.maybePop()` then the green toast |

`_sending` disables both the submit button and the photo picker; nothing else.
Note that the number field and the document segments stay **live** while a
submission is in flight (they are not gated on `_sending`).

### 3.3 `UsersCubit.submitVerificationFromCubit`
`mobile-app/lib/logic/users_cubit/user_cubit.dart:1934-1983`.

Signature: `Future<String?> submitVerificationFromCubit({required
VerificationDocument document, required String documentNumber, File?
documentPhoto})` — returns the Arabic problem string, or `null` on success.

The only cubit state it emits is `UserDataStates(userModel: me)`
(`mobile-app/lib/logic/users_cubit/users_states.dart:12-18`), after mutating the
in-memory `currentUserModel`:

```dart
me.verificationStatus = VerificationStatus.pending;
me.verificationNote = 'تم استلام طلبك وهو قيد المراجعة';
emit(UserDataStates(userModel: me));
```

This is **optimistic and local only**. `UserModel.toJson()` omits
`verificationStatus`, `verifiedAt` and `verificationNote`
(`company_model.dart:180-190`), so the mirror can never leak back to Firestore —
and if it did, `firestore.rules` would reject every subsequent profile save
(`backend/rules-tests/verification.test.js:50-62`).

`ProfilePage` subscribes with
`BlocBuilder<UsersCubit, UserStates>(buildWhen: (p, c) => c is UserDataStates)`
(`profile_page.dart:113-114`).

### 3.4 `_VerificationAdminPageState` — the triage queue
`mobile-app/lib/ui/pages/verification_admin_page.dart:33-39`.

| Field | Type | Initial |
| --- | --- | --- |
| `_admin` | `AdminFirestore` | constructed once |
| `_queue` | `List<VerificationRequest>` | `[]` |
| `_loading` | `bool` | `true` |
| `_error` | `String?` | `null` |
| `_busyPhones` | `Set<String>` | `{}` |

```
             initState
                 │
                 ▼
        _loading = true, _error = null
             ┌───┴────┐
    success  │        │  throw
             ▼        ▼
 _queue = q          _error = 'تعذر تحميل طلبات التوثيق — …'
 _loading = false    _loading = false
             │                 │
   pull-to-refresh   tap إعادة المحاولة
             └────────┬────────┘
                      ▼   (back to _load)

  per-card:  _busyPhones.add(phone)
                 ├── decideVerification throws → _busyPhones.remove(phone) + red toast
                 └── ok → _busyPhones.remove(phone), _queue -= phone, green toast
```

The queue is **never refetched after a decision** — the row is removed locally.
Every `setState` is guarded by `if (!mounted) return;`.

`_DocumentImage` holds one piece of state of its own: a `late final
Future<Uint8List?>` created on first build and never re-created, so the bytes
are fetched exactly once per card mount (`verification_admin_page.dart:384-385`).

### 3.5 `VerificationRequest` — the wire model
`mobile-app/lib/data/models/verification.dart:111-215`.

Two halves, and the split is load-bearing:

**Submission fields** (client-authored, and the only ones in `toJson`):
`contractorPhone`, `contractorName`, `document`, `documentNumber`,
`submittedAt`, `documentPath`, plus a hard-coded `status: 'pending'`.

**Triage mirrors** (read-only on the client, written by the triggers, and
deliberately **absent from `toJson`** so a re-submission cannot claim them):
`status`, `note`, `documentScanned`, `documentMatches` (`bool?` — `null` means
*unknown*, not "no"), `documentScanNote`, `registryOutcome`, `registryName`,
`decidedBy`, `decidedAt`.

`fromJson` defaults: `contractorName` falls back to `'مقاول'`, `status` to
`'pending'`, `documentScanned` to `json['documentScanned'] == true`,
`documentMatches` to `null` unless the value is literally a `bool`, everything
else to `''`. Note `registryDetail` **is written by the trigger but not parsed
by the model** — the moderator UI never sees it.

`isPendingTriage` (line 179) exists but has no call site in `mobile-app/lib`.

### 3.6 `UserModel`'s verification fields
`mobile-app/lib/data/models/company_model.dart:25-45,157-159,231-233`.

```dart
VerificationStatus verificationStatus;   // default unverified
String verifiedAt;                       // ISO string, '' unless verified
String verificationNote;                 // '' by default
bool get isVerified => verificationStatus.isPublicBadge;
```

`verifiedAt` is parsed and carried but **never rendered anywhere** in the app
(`grep -rn "verifiedAt" mobile-app/lib` returns only model code).

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

### 4.1 Client reads

| Path | Filters | Order | Limit | Cursor | Caller |
| --- | --- | --- | --- | --- | --- |
| `users/{phone}` | — (doc get) | — | — | — | `UsersFirestore.gettUserDataByPhone` (`users_firestore.dart:193-200`), via `UsersCubit.getCurrentUserData` (`user_cubit.dart:187-197`) |
| `verificationRequests` | `where('status', isEqualTo: status.name)` — always `'pending'` from the UI | `orderBy('submittedAt')` **ascending** | `limit(100)` | **none — deliberately not paginated** | `AdminFirestore.fetchVerificationRequests` (`admin_firestore.dart:91-103`) |

```dart
// mobile-app/lib/data/web_services/users_firestore/admin_firestore.dart:94-98
final QuerySnapshot<Map<String, dynamic>> snapshot = await _verifications
    .where('status', isEqualTo: status.name)
    .orderBy('submittedAt')
    .limit(100)
    .get();
```

The doc comment (lines 85-90) is explicit: "Not paginated: the backlog is
bounded by how many contractors submit documents, and a moderator triaging needs
the whole queue, not a page. Capped anyway, so a runaway collection cannot flood
the screen." `AdminFirestore.pageSize = 30` and `_reportCursor`
(`admin_firestore.dart:22,55-56`) belong to the **reports** queue, not this one.

Oldest-first is intentional: "a queue is worked in the order people joined it."

**Required composite index** (`firestore.indexes.json:265-278`):

```json
{
  "collectionGroup": "verificationRequests",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "status",      "order": "ASCENDING" },
    { "fieldPath": "submittedAt", "order": "ASCENDING" }
  ]
}
```

`submittedAt` is a **string**, `DateTime.now().toString()` →
`"2026-08-20 10:00:00.000"` (`user_cubit.dart:1968`). Lexicographic order equals
chronological order for that format.

### 4.2 Client writes

**Submission** — `verificationRequests/{contractorPhone}`, `.set()` with **no
merge**, i.e. a full document replace (`users_firestore.dart:483-492`):

```json
{
  "contractorPhone": "+9665…",
  "contractorName":  "عبدالله محمد",
  "document":        "commercialRegistration" | "freelanceCertificate",
  "documentNumber":  "1010101010",
  "submittedAt":     "2026-08-20 10:00:00.000",
  "documentPath":    "verificationDocs/+9665…/1755677000123456_9f3a1c.webp" | "",
  "status":          "pending"
}
```

`documentNumber` is `VerificationRules.normalise(documentNumber)` — digits only
(`user_cubit.dart:1967`). Guard: `contractorPhone.isEmpty` throws `ArgumentError`
before the write.

**Moderator decision** — `verificationRequests/{contractorPhone}`, `.update()`
(`admin_firestore.dart:122-129`):

```json
{
  "status":    "verified" | "rejected",
  "decidedBy": "+966559020008",
  "decidedAt": "2026-08-20 11:04:12.881",
  "note":      "…"                          // only when note.trim() is non-empty
}
```

`decidedBy` is `Session.phone`, i.e. `FirebaseAuth.instance.currentUser?.uid`
(`mobile-app/lib/data/web_services/users_firestore/session.dart:40`), which the
rules compare against `request.auth.uid`.

**No client anywhere writes `users/{phone}.verificationStatus`.** The rules
forbid it and `UserModel.toJson` omits it.

### 4.3 Server reads (Admin SDK, rules bypassed)

| Path | Purpose | File:line |
| --- | --- | --- |
| `users/{phone}` `.get()` | existence check before deciding | `index.js:912-917`, `index.js:1092-1097` |
| `serverConfig/wathq` `.get()` | registry settings, **read fresh per submission, never cached** | `wathq.js:117-118` |

### 4.4 Server writes (Admin SDK, rules bypassed)

**`users/{phone}`**, `.set({...}, {merge: true})` — from both triggers:

```js
{ verificationStatus: 'pending'|'verified'|'rejected',
  verificationNote:   '…',
  verifiedAt:         status === 'verified' ? new Date().toISOString() : '' }
```

**`verificationRequests/{contractorPhone}`**, `.set({...}, {merge: true})` — the
triage mirror, from `onVerificationRequestCreated` only (`index.js:995-1005`):

| Field | Value |
| --- | --- |
| `status` | the decision |
| `decidedAt` | `new Date().toISOString()` |
| `note` | the Arabic note |
| `documentScanned` | `scan ? scan.ok : false` |
| `documentMatches` | `scan ? scan.matched : null` |
| `documentScanNote` | `scan ? scan.reason : 'not scanned'` |
| `registryOutcome` | `registry ? registry.outcome : 'notChecked'` |
| `registryName` | `registry?.registryName \|\| ''` |
| `registryDetail` | `registry?.detail \|\| ''` |

**`users/{phone}/notifications`**:

- `onVerificationRequestCreated` → `.add({...})`, a **random id**
  (`index.js:1009-1027`).
- `onVerificationRequestDecided` → `.doc('verifDecision|{phone}|{decidedAt || status}').create({...})`,
  a **deterministic id**, so a redelivered event is refused with gRPC code 6 and
  swallowed (`index.js:1105-1127`).

Both documents:

```js
{ type: 'system', title: '…', body: note, read: false,
  createdAt: FieldValue.serverTimestamp(),   // never an ISO string
  targetType: 'worker', targetId: phone }
```

**`serverConfig/wathq`**, `.set({...})` — self-seeded on first use with
`DEFAULT_CONFIG` plus `note` and `seededAt` (`wathq.js:120-128`).

### 4.5 Cloud Storage

| Operation | Path | Who | File:line |
| --- | --- | --- | --- |
| `putFile` | `verificationDocs/{contractorPhone}/{microsSinceEpoch}_{randomHex}.{webp\|jpg\|…}` | the contractor's client | `firebase_storage.dart:70-75` |
| `ref(path).getData(8 * 1024 * 1024)` | the same path, from `documentPath` | a moderator's client | `verification_admin_page.dart:384-385` |
| Vision `textDetection('gs://{bucket}/{path}')` | the same path | the Admin SDK | `index.js:825-827` |

### 4.6 What the collection looks like after a full round trip

```json
// verificationRequests/+966500000001   (after the trigger, before a human)
{
  "contractorPhone":  "+966500000001",
  "contractorName":   "عبدالله محمد",
  "document":         "commercialRegistration",
  "documentNumber":   "1010101010",
  "submittedAt":      "2026-08-20 10:00:00.000",
  "documentPath":     "verificationDocs/+966500000001/1755677000123456_9f3a1c.webp",
  "status":           "pending",
  "decidedAt":        "2026-08-20T10:00:03.114Z",
  "note":             "تم استلام طلبك وهو قيد المراجعة",
  "documentScanned":  true,
  "documentMatches":  true,
  "documentScanNote": "match",
  "registryOutcome":  "nameMismatch",
  "registryName":     "مؤسسة عبدالله محمد للمقاولات العامة",
  "registryDetail":   "status: نشط"
}
```

```json
// users/+966500000001   (the only public half)
{ "verificationStatus": "pending",
  "verificationNote":   "تم استلام طلبك وهو قيد المراجعة",
  "verifiedAt":         "" }
```

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

**There is no callable (`onCall`) function in this area.** The client never
invokes a function directly for verification; it writes a Firestore document and
two `onDocumentWritten` triggers react. A web rebuild that keeps the same
backend inherits exactly that: submit = one Firestore write, decide = one
Firestore update, and everything else is asynchronous.

### 5.1 `onVerificationRequestCreated`
`backend/functions/index.js:870-1036`.

```js
exports.onVerificationRequestCreated = onDocumentWritten(
  {
    document: 'verificationRequests/{contractorPhone}',
    region: TRIGGER_REGION,          // 'us-central1'  (index.js:504)
    secrets: [wathq.WATHQ_API_KEY],
  },
  async (event) => { … },
);
```

- **Trigger input**: `event.data.before` / `event.data.after` document snapshots,
  `event.params.contractorPhone`.
- **Effects**: writes `users/{phone}` (merge), `verificationRequests/{phone}`
  (merge), and adds one `users/{phone}/notifications` document. See section 4.4.
- **Early returns (no effects at all)**: deleted document; unchanged
  `submittedAt`; `status !== 'pending'`; no such user.
- **Failure handling**: OCR failures and registry failures are both caught and
  degraded to "a human should look" — the trigger itself has no try/catch around
  the Firestore writes, so a Firestore failure surfaces as a function error and
  Eventarc retries (which is why the loop guard and the mirror matter).

### 5.2 `onVerificationRequestDecided`
`backend/functions/index.js:1059-1131`. Same document path and region; **no secrets**.

- **Effects**: writes `users/{phone}` (merge), and `.create()`s one inbox row at
  a deterministic id.
- **Early returns**: deleted document; `decidedBy` absent or not a string;
  `status` not in `{verified, rejected}`; `(status, decidedBy)` unchanged;
  `decidedBy` not in `MODERATOR_PHONES`; no such user.
- **Failure handling**: the inbox `create()` is wrapped in a try/catch that
  swallows gRPC code `6` (`ALREADY_EXISTS`) and logs anything else. The user
  document write is not wrapped — a failure there fails the function and is
  retried, and the merge is idempotent.

### 5.3 `wathq.lookupCommercialRegistration(crNumber, appName, config)`
`backend/functions/wathq.js:305-388`. Not a Cloud Function — a plain module function,
called only from `onVerificationRequestCreated`.

**Request** (all parts configurable from `serverConfig/wathq`):

```
GET {baseUrl}{crPath}/{crNumber}
{authHeader}: {authPrefix}{WATHQ_API_KEY}
Accept: application/json
timeout: 8000 ms via AbortController
```

Defaults (`wathq.js:72-96`): `baseUrl` `https://api.wathq.sa`, `crPath`
`/v5/commercialregistration/info`, `authHeader` `apiKey`, `authPrefix` `''`.

**Response**, always resolved, never thrown:

```ts
{ outcome: 'confirmed' | 'nameMismatch' | 'inactive' | 'notFound'
         | 'unavailable' | 'notConfigured',
  registryName?: string,
  detail: string }
```

**Response parsing is unverified against the real service.** The module header
(`wathq.js:11-25`) says outright that the endpoint path and field names "were
written **without access to a Wathq account**, so they have never executed
against the real service", and that correcting them is a config edit rather than
a code change. `namePaths` and `statusPaths` are therefore *lists* of candidate
dotted paths tried in order:

```js
namePaths:   ['crName', 'name', 'entityName',
              'data.crName', 'data.name', 'commercialRegistration.name'],
statusPaths: ['status.name', 'status', 'crStatus', 'isActive',
              'data.status.name', 'data.status'],
activeWords: ['نشط', 'قائم', 'سارية', 'ساري', 'active', 'valid'],
enabled:     true,
```

**Failure policy, stated in the module header (`wathq.js:27-33`):** "Every
uncertain outcome resolves to 'a human should look', never to a rejection… The
only automatic refusals are the two that are unambiguous: the registration does
not exist, or it exists and is not active." Verified end-to-end against a fake
registry in `backend/rules-tests/wathq-decisions.test.js:174-210`.

### 5.4 Google Cloud Vision
`backend/functions/index.js:793-800,821-841`. `ImageAnnotatorClient` is constructed
lazily on first use so a deploy that never scans does not require the API to be
enabled. Call: `.textDetection('gs://{defaultBucket}/{objectPath}')`. Result read
as `result.fullTextAnnotation.text`. Every failure mode returns
`{ok: false, matched: false, reason}` and is never held against the contractor.

### 5.5 `deleteAccount` (adjacent, and relevant)
`backend/functions/index.js:2267-2385`, an `onCall` in `us-central1`. Its
`ACCOUNT_SUBCOLLECTIONS` list (`index.js:2164-2176`) is `goods, notifications,
fcmTokens, blocked, saved, savedGoods, savedRequests, ideabooks, hires, reviews`.
It **does not delete `verificationRequests/{phone}` and does not delete anything
under `verificationDocs/{phone}/`** — see section 9.10.

### 5.6 Secret and config management

```
firebase functions:secrets:set WATHQ_API_KEY
# backend/functions/.env, only if the contract differs from the defaults:
WATHQ_BASE_URL=https://api.wathq.sa
WATHQ_CR_PATH=/v5/commercialregistration/info
```
(`wathq.js:18-21`.) The secret must exist even when the feature is off, because
"the deploy tooling refuses to ship a function that declares a secret with no
value" — hence the explicit sentinel `DISABLED = 'disabled'`
(`wathq.js:159-167`). The API key must **never** be put in Firestore: parts of
that database are world-readable by design, so a key stored there is a published
key (`wathq.js:38-44`), and there is a test that fails if a credential-shaped
field ever appears in `DEFAULT_CONFIG`
(`backend/rules-tests/verification.test.js:260-269`).

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Field hints

| Document | `hint` (`verification.dart:71-78`) |
| --- | --- |
| `commercialRegistration` (السجل التجاري) | `رقم مكوّن من 10 أرقام` |
| `freelanceCertificate` (وثيقة العمل الحر) | `رقم الوثيقة كما يظهر في منصة العمل الحر` |

### 6.2 Number format — client (`VerificationRules`)
`mobile-app/lib/data/models/verification.dart:224-263`.

Constants: `crLength = 10`, `minFreelanceLength = 6`, `maxFreelanceLength = 20`.

`normalise(raw)` = `raw.replaceAll(RegExp(r'[^0-9]'), '')` — "People paste these
with spaces and dashes, and rejecting that would be pedantry, not validation."

`describeProblem(raw, document)`:

| Condition | Message |
| --- | --- |
| `digits.isEmpty` | `أدخل رقم الوثيقة` |
| CR and `digits.length != 10` | `رقم السجل التجاري يتكون من 10 أرقام` (interpolated from `crLength`) |
| freelance and `length < 6 \|\| length > 20` | `رقم الوثيقة غير صحيح` |
| otherwise | `null` |

Explicitly and only a **format** check. The class doc (lines 217-223): "A Saudi
commercial registration is ten digits; confirming that a given ten digits belongs
to this contractor needs the national registry (Wathq)."

### 6.3 Number format — server (`describeNumberProblem`)
`backend/functions/index.js:739-767`. Same thresholds (`CR_DIGITS = 10`,
`FREELANCE_MIN = 6`, `FREELANCE_MAX = 20`), **one different string**:

| Condition | Server message | Client message |
| --- | --- | --- |
| empty | `لم يتم إدخال رقم الوثيقة` | `أدخل رقم الوثيقة` |
| CR wrong length | `رقم السجل التجاري يتكون من 10 أرقام` | identical |
| freelance out of range | `رقم الوثيقة غير صحيح` | identical |

Only the server's message can ever reach a user (as `verificationNote` after a
rejection); the client's is shown inline before any write.

### 6.4 Every user-visible Arabic string

**Submission page** (`verification_page.dart`):

| String | Where |
| --- | --- |
| `توثيق الحساب` | app bar title |
| `التوثيق يعني أننا تحققنا من وثائق نشاطك. يظهر للعملاء كعلامة بجوار اسمك، ويزيد فرص اختيارك.` | intro |
| `نوع الوثيقة` | label |
| `السجل التجاري` / `وثيقة العمل الحر` | segment labels |
| `رقم الوثيقة` | label |
| `صورة الوثيقة` | label |
| `إرفاق صورة الوثيقة (مستحسن)` / `تغيير الصورة` | photo button |
| `الصورة لا تظهر لأي مستخدم آخر، وتُستخدم للتحقق من مطابقة الرقم فقط.` | photo caption |
| `إرسال الطلب` | submit button |
| `إرسال الطلب لا يعني التوثيق. تتم مراجعة الوثائق أولًا، وسيصلك إشعار بالنتيجة. بياناتك لا تظهر لأي مستخدم آخر.` | honesty note |
| `تعذر اختيار الصورة` | inline error, image picker threw |
| `تم إرسال طلب التوثيق` | green toast on success |

**Cubit-returned errors** (`user_cubit.dart:1940,1958,1973`):

| String | Cause |
| --- | --- |
| `التوثيق متاح للمقاولين فقط` | no signed-in user, or `wasCustomer` |
| `تعذر رفع صورة الوثيقة، حاول مرة أخرى` | storage upload threw |
| `تعذر إرسال الطلب، حاول مرة أخرى` | Firestore write threw |

**Status card** (`verified_badge.dart:193-204`):

| Status | Heading | Message |
| --- | --- | --- |
| `verified` | `توثيق الحساب: موثق` | `يظهر لعملائك أنك مقاول موثق. هذا يزيد فرص اختيارك.` |
| `pending` | `توثيق الحساب: قيد المراجعة` | `استلمنا طلبك وهو قيد المراجعة. سنخطرك فور صدور القرار.` |
| `rejected` | `توثيق الحساب: مرفوض` | `لم يتم قبول الطلب. راجع السبب أدناه وأعد الإرسال.` |
| `unverified` | `توثيق الحساب: غير موثق` | `أضف رقم سجلك التجاري أو وثيقة العمل الحر ليظهر لعملائك أنك مقاول موثق.` |

Buttons: `وثّق حسابك` (unverified) / `إعادة إرسال الطلب` (rejected).
Badge tooltip: `موثق — تم التحقق من وثائق هذا المقاول`. Labelled badge text:
`موثق`.

**Admin queue** (`verification_admin_page.dart`):

| String | Where |
| --- | --- |
| `طلبات التوثيق` | app bar, and the hub door title |
| `الطلبات التي تحتاج مراجعة بشرية` | hub door subtitle |
| `تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف` | load failure |
| `إعادة المحاولة` | retry button |
| `لا توجد طلبات توثيق بانتظار المراجعة` | empty state |
| `رقم الوثيقة: {n}` | card body (second line) |
| `رفض` / `توثيق الحساب` | card actions |
| `سبب الرفض` | reject dialog title |
| `يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه` | reject dialog hint |
| `إلغاء` / `رفض الطلب` | reject dialog actions |
| `سيظهر شعار «موثق» على حساب {name} لكل العملاء. هل راجعت الوثيقة؟` | approve confirm body |
| `نعم، وثّق الحساب` | approve confirm action |
| `تعذر حفظ القرار، حاول مرة أخرى` | red toast on decision failure |
| `تم توثيق الحساب وإبلاغ صاحبه` / `تم رفض الطلب وإبلاغ صاحبه` | green toast |
| `تعذر تحميل صورة الوثيقة` | document image failed |

**Server notes** written into `verificationNote` and notification bodies:

| Situation | Note |
| --- | --- |
| accepted for review | `تم استلام طلبك وهو قيد المراجعة` |
| malformed number | one of the three format strings in 6.3 |
| OCR mismatch | `رقم الوثيقة لا يطابق الصورة المرفقة. تأكد من الرقم ومن وضوح الصورة.` |
| Wathq confirmed | `تم التحقق من السجل التجاري` |
| Wathq not found | `لا يوجد سجل تجاري بهذا الرقم` |
| Wathq inactive | `السجل التجاري غير نشط` |
| Wathq name mismatch | `السجل التجاري قائم، وطلبك قيد المراجعة اليدوية` |
| moderator approved, no note on the request | `تم توثيق حسابك بعد المراجعة` *(see 9.4 — rarely reached)* |
| moderator rejected, blank reason | `لم يتم قبول طلب التوثيق بعد المراجعة` |

**Notification titles**: `تم توثيق حسابك`, `لم يتم قبول طلب التوثيق`,
`تم استلام طلب التوثيق`. Push fallback title: `مقاولون`.

**Wathq config seed note**: `إعدادات واثق. المفتاح نفسه في Secret Manager وليس هنا.`

### 6.5 Server-side rule validation (what a malformed write gets back)

`firestore.rules:810-823` on create/update of `verificationRequests/{phone}`:

- `sizeOk()` → fewer than 60 fields (`firestore.rules:74-76`).
- `looksLikePhone(contractorPhone)` → the **document id** must match
  `^\+[0-9]{6,15}$`.
- `request.resource.data.contractorPhone == contractorPhone` — the payload's
  phone must equal the id.
- `contractorName` ≤ 120 chars, `documentNumber` ≤ 40, `documentPath` ≤ 400
  (all string-or-absent).
- `document in ['commercialRegistration', 'freelanceCertificate']`.
- `status == 'pending'` — "A client may only ever ask. The trigger decides."

Any violation is `permission-denied`, which the cubit reports as
`تعذر إرسال الطلب، حاول مرة أخرى`.

`firestore.rules:831-839` on the moderator update:

- `isModerator()`, `status in ['verified','rejected']`,
  `decidedBy == request.auth.uid`, `note` ≤ 500 chars, and
  `diff(resource.data).affectedKeys().hasOnly(['status','decidedBy','decidedAt','note'])`.

Note the mismatch worth preserving on the web: the reject dialog caps the note
at **300** characters (`verification_admin_page.dart:133`) while the rules allow
**500**.

### 6.6 The two triage signal lines (exactly how they read)

Scan line (`verification_admin_page.dart:268-278`):

```dart
_signalLine(
  request.documentScanned
      ? (request.documentMatches == true
          ? 'الرقم يطابق الصورة المرفقة'
          : request.documentMatches == false
              ? 'الرقم لا يطابق الصورة'
              : 'تعذرت قراءة الصورة')
      : 'لم تُفحص الصورة',
  good: request.documentMatches == true,
  bad: request.documentMatches == false,
)
```

Resolved against what the trigger actually writes:

| Situation | `documentScanned` | `documentMatches` | Text | Colour |
| --- | --- | --- | --- | --- |
| no photo attached (or format rejected first) | `false` | `null` | `لم تُفحص الصورة` | `#00000061` faint |
| scan ran, number found | `true` | `true` | `الرقم يطابق الصورة المرفقة` | `#2F8F5B` |
| scan ran, number absent | `true` | `false` | `الرقم لا يطابق الصورة` | `#FF5252` — but this case is auto-rejected and so never reaches the queue |
| scan failed (`ok: false`) | `false` | `false` | `لم تُفحص الصورة` | **`#FF5252` red** — see 9.6 |

`تعذرت قراءة الصورة` is **unreachable**: `documentScanned` is `scan.ok`, and when
`scan.ok` is true `scan.matched` is always a boolean.

Registry line (`verification_admin_page.dart:279-288`), drawn only when
`registryOutcome` is non-empty and `!= 'notChecked'`:

```
registryName non-empty → 'السجل: {registryName} ({registryOutcome})'
registryName empty     → 'السجل: {registryOutcome}'
good: registryOutcome == 'confirmed'
bad:  registryOutcome == 'notFound' || registryOutcome == 'inactive'
```

The outcome token is **not translated** — a moderator sees the raw
`nameMismatch` / `unavailable` / `notConfigured` string in Arabic-framed text.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

### 7.1 Page push — profile → `VerificationPage`, hub → `VerificationAdminPage`

Both use a plain `MaterialPageRoute`, and the app registers a custom builder for
it on the theme (`mobile-app/lib/main.dart:217-222`):

```dart
pageTransitionsTheme: const PageTransitionsTheme(
  builders: <TargetPlatform, PageTransitionsBuilder>{
    TargetPlatform.android: AppPageTransitionsBuilder(),
    TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
  },
),
```

`AppPageRoute._transition` (`mobile-app/lib/styles/motion.dart:92-142`):

| Property | Value |
| --- | --- |
| Trigger | route push / pop |
| Forward duration | `AppMotion.slow` = **340 ms** (`motion.dart:21`) |
| Reverse duration | `AppMotion.medium` = **260 ms** |
| Curve, entering | `AppMotion.emphasized` = `Cubic(0.2, 0, 0, 1)` (`motion.dart:37`); reverse curve `AppMotion.exit` = `Curves.easeInCubic` |
| Incoming page | `translateX` from `(1 - t) * 40 * -sign` → 0, and `opacity` 0 → 1. In RTL `sign == 1`, so the new page enters from **−40 px (the left)** and settles at 0 |
| Outgoing page | `translateX` 0 → `-40 * 0.6 * sign` = **−24 px**, and `opacity` 1 → **0.65** (`1 - leave * 0.35`) |
| Reduced motion | `MediaQuery.disableAnimationsOf(context)` → a plain `FadeTransition` and no travel (`motion.dart:101-103`, `motion.dart:54-55`) |

iOS keeps `CupertinoPageTransitionsBuilder` deliberately, because that is what
provides the interactive swipe-back gesture (`motion.dart:154-159`).

### 7.2 `VerificationStatusCard` entrance on the profile

`profile_page.dart:181-188` wraps every profile block in `EntranceAnimation`
with `horizontal: false`. The card is **index 0** of that list.

`EntranceAnimation` (`mobile-app/lib/ui/widgets/home/animations.dart:36-64`):

```
delay  = clamp(index, 0, 6) * 55 ms          // AppMotion.stagger, maxStaggerIndex
total  = 260 ms + delay                      // AppMotion.medium
curve  = Interval(delay / total, 1, curve: Curves.easeOutCubic)
opacity: 0 → 1
translateY: (1 - t) * 14 px → 0              // horizontal: false ⇒ dx = 0
```

For index 0: duration **260 ms**, `Curves.easeOutCubic` over the whole interval,
`opacity` 0→1 and `translateY` 14→0. Under reduced motion the child renders
unanimated (`animations.dart:37`).

### 7.3 Everything on the submission page

There are **no explicit animations**. The document-type segments are plain
`Container`s, so their fill and text colour change instantly on tap (no
`AnimatedContainer`, no duration). The photo preview appears without a
transition. The submit button swaps its label for a
`CircularProgressIndicator(strokeWidth: 2, color: Colors.white)` at 18r.

### 7.4 Admin queue

| Element | Behaviour |
| --- | --- |
| Initial load | centred indeterminate `CircularProgressIndicator` |
| Pull-to-refresh | Material `RefreshIndicator`, `color: AppTheme.accent` `#306543` |
| Per-card busy | a 14r `CircularProgressIndicator(strokeWidth: 2, color: Colors.white)` replaces the approve icon |
| Document image loading | a 160h `#F5F5F5` box with a centred `CircularProgressIndicator(strokeWidth: 2)`; on success it is replaced by a 220h image with no cross-fade |
| Card removal after a decision | `setState` rebuilds the list; **no removal animation** |
| Cards appearing | none — `ListView.builder` with no `EntranceAnimation` |

### 7.5 Framework defaults (not defined in this repository)

These are Flutter/Material defaults that the app inherits without configuring
them, so the exact numbers are **not verifiable from this codebase** — listed
here so a web rebuild knows they exist, and repeated under open questions:

- `showDialog`'s route transition and its `barrierDismissible: true` default,
  for the reject-reason dialog and the approve confirmation.
- Indeterminate `CircularProgressIndicator` rotation period.
- `RefreshIndicator` drag/settle animation.
- `flutter_styled_toast`'s `showToast` enter/exit animation. What **is** in this
  repo: `duration: Duration(seconds: 4)`, `position: StyledToastPosition.top`,
  `toastHorizontalMargin: 20.w`, background `Colors.green` (`showDoneToast`) or
  `Colors.redAccent` (`showAlertToast`) — `mobile-app/lib/shared.dart:100-116`.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 Identity

The app signs in with a Firebase **custom token whose `uid` is the phone
number**, minted by `verifyOtp` after a WhatsApp code matched a server-side
peppered hash (`mobile-app/lib/data/web_services/users_firestore/session.dart:1-42`).
So `request.auth.uid == '+9665…'` in every rule, and `Session.phone` on the
client is the same value.

Two rules files exist. **`firestore.rules` is the deployed one**
(`firebase.json:31`); `firestore.rules.next` is a stricter draft that adds
`isOwner(...)` / `signedIn()` to writes. The verification blocks differ in
exactly three ways:

| | `firestore.rules` (deployed) | `firestore.rules.next` |
| --- | --- | --- |
| create/update a request | anyone matching the shape checks | `isOwner(contractorPhone) &&` the same shape checks (`firestore.rules.next:1018`) |
| delete a request | `if true` (`firestore.rules:842`) | `isOwner(contractorPhone)` (`firestore.rules.next:1050`) |
| create/update `users/{phone}` | shape checks only | `isOwner(phone) &&` shape checks (`firestore.rules.next:329,357`) |

The `verificationStatus` lock and the moderator branch are **identical in both**.

### 8.2 Who sees what

| Surface | Audience |
| --- | --- |
| The `موثق` badge | **everyone, including signed-out guests** — `users/{phone}` is `allow read: if true` (`firestore.rules:284`), because "a badge has to be public to be worth anything" (`firestore.rules:803-805`) |
| `VerificationStatusCard` (all four states, including the rejection reason) | only the contractor themselves, on their own profile tab. It is rendered from `usersCubit.currentUserModel`, never from another user's document |
| `verificationRequests/*` (CR numbers, names, document paths) | **moderators only** — `allow read: if isModerator()` (`firestore.rules:808`). Rules-tested at `backend/rules-tests/verification.test.js:200-206` |
| The uploaded document image | **the two moderator uids only** — `storage.rules:62-63`. Everyone else, including the contractor who uploaded it, is denied |
| `serverConfig/wathq` | **nobody** — `allow read, write: if false` (`firestore.rules:787-789`) |

`isModerator()` (`firestore.rules:68-71`):

```
function isModerator() {
  return signedIn()
      && request.auth.uid in ['+966559020008', '+966539783865'];
}
```

The same two numbers are hard-coded in **three** places and the comments demand
they stay in sync: `firestore.rules:68-71`, `storage.rules:62-63`, and
`Moderators.phones` in `mobile-app/lib/data.dart:531-534`. A fourth copy lives
server-side as `MODERATOR_PHONES` in `backend/functions/index.js:73`.

### 8.3 Who can act

| Action | Allowed for | Enforced by |
| --- | --- | --- |
| Submit / re-submit a request | any client that can produce a payload matching the shape (deployed rules); the owner only (`.next`) | `firestore.rules:810-823` |
| Withdraw a request | anyone (deployed); the owner (`.next`) | `firestore.rules:842` — **no UI calls it** |
| Approve / reject | the two moderator uids, and only via `status`, `decidedBy`, `decidedAt`, `note` | `firestore.rules:831-840` |
| Set `verificationStatus` / `verifiedAt` / `verificationNote` | **no client, ever** — only the Admin SDK (the two triggers, or the Firebase console) | `firestore.rules:295-297` (create), `307-309` (update) |
| Read a verification document image | the two moderator uids | `storage.rules:62-63` |
| Upload a verification document | anyone, bounded to `< 8 MB` and `contentType matches 'image/.*'` | `storage.rules:65-67` |
| Change the Wathq endpoint / kill-switch | nobody through a client; Admin SDK / console only | `firestore.rules:787-789` |

### 8.4 The server-owned-field mechanism

```
// firestore.rules:156-166
function serverOwnedOnCreate(field, initial) {
  return !(field in request.resource.data)
      || request.resource.data[field] == initial;
}

function serverOwnedOnUpdate(field) {
  return (!(field in request.resource.data) && !(field in resource.data))
      || (field in resource.data
          && field in request.resource.data
          && request.resource.data[field] == resource.data[field]);
}
```

Consequences worth knowing before rebuilding the web client:

- **Create**: `verificationStatus` may be absent or exactly `'unverified'`;
  `verifiedAt` and `verificationNote` may be absent or exactly `''`. Creating an
  account as `'pending'` is refused (`backend/rules-tests/verification.test.js:68-73`).
- **Update**: the field must be present in *both* the stored document and the
  incoming one and equal, **or absent from both**. A whole-document `.set()`
  that drops the field from an already-verified account is therefore **refused**
  (`backend/rules-tests/verification.test.js:136-143`). This is why
  `UserModel.toJson()` omitting the fields works only in combination with
  `.update()`-style writes and merges — and why the test at
  `verification.test.js:126-134` exists.
- Demoting somebody else is the same class of attack as promoting yourself, and
  is blocked identically (`verification.test.js:92-98`).

### 8.5 What the moderator's client is *not* allowed to touch

`AdminFirestore.decideVerification` writes the **request** only. The doc comment
(`admin_firestore.dart:105-112`) spells out why: the badge stays server-owned,
and `onVerificationRequestDecided` carries the verdict across. If that function
is down, a moderator's approval sits on the request document and the contractor's
badge never changes — there is no client fallback and no retry.

### 8.6 Privacy commitments the code makes

`mobile-app/lib/data/privacy_policy.dart:61-62,83,88`:

- `عند طلب توثيق الحساب، تُرفع صورة السجل التجاري أو وثيقة العمل الحر ورقم الوثيقة. تُستخدم للتحقق من صفة مقدّم الخدمة فقط. تُحفظ في مسار مغلق لا يمكن لأي مستخدم قراءته، ولا تُعرض داخل التطبيق في أي شاشة.`
- `منصة واثق (وزارة التجارة السعودية): عند طلب التوثيق فقط، يُرسل رقم السجل التجاري للتحقق من صحته. لا تُرسل إليها صورة الوثيقة ولا بياناتك الأخرى.`
- `أما وثائق التوثيق فلا تظهر لأحد.`

Note the second sentence is now slightly optimistic: since the in-app triage
screen shipped, the document **is** displayed inside the app — to moderators.

---

## 9. Edge cases, races and guards

### 9.1 The badge does not update without a refetch
There is no `snapshots()` listener on `users/{phone}` anywhere
(`grep -rn "snapshots()" mobile-app/lib/logic/users_cubit/user_cubit.dart` — the
verification path uses only `.get()`). `getCurrentUserData` runs at sign-in;
`_retryProfileLoad` (`profile_page.dart:816-824`) is only reachable from the
"profile failed to load" card. So after a decision the contractor sees the push
and the inbox row immediately, but the status card and the badge keep showing
the old value until the app is restarted (or the user model is refetched by some
other flow). **On the web this should be a live subscription.**

### 9.2 The optimistic `pending` can outlive a rejection
`submitVerificationFromCubit` sets `pending` locally the moment the Firestore
write lands. If the trigger then rejects the number within milliseconds — which
it will, for a malformed one that somehow got past the client check — the local
model still reads `pending` and the card offers no re-submit button until a
refetch.

### 9.3 The trigger's own writes must not re-trigger it
Both triggers listen to `onDocumentWritten` on the same path, and
`onVerificationRequestCreated` writes back to that path. The guards:

- `onVerificationRequestCreated`: `previous.submittedAt === request.submittedAt`
  → return (`index.js:900`), plus `status !== 'pending'` → return
  (`index.js:904`). Without the first guard the emulator produced **167
  notifications from one submission** (`index.js:891-893`).
- `onVerificationRequestDecided`: `!decidedBy` → return
  (`index.js:1074`), plus `(status, decidedBy)` unchanged → return.

`submittedAt` works as the discriminator only because it is
`DateTime.now().toString()` with microsecond precision and is never rewritten by
the server.

### 9.4 A moderator's approval sends the *pending* note
`decideVerification` only includes `note` in the update when
`note.trim().isNotEmpty` (`admin_firestore.dart:128`), and the approve path
always passes `note: ''`. But the request document already carries
`note: 'تم استلام طلبك وهو قيد المراجعة'`, written by the trigger's mirror. So in
`onVerificationRequestDecided`:

```js
const note = typeof after.note === 'string' && after.note.trim()
  ? after.note.trim()
  : (status === 'verified' ? 'تم توثيق حسابك بعد المراجعة' : '…');
```

resolves to the **stale pending note**. The result: `verificationNote` on the
user document becomes `تم استلام طلبك وهو قيد المراجعة` and the push reads
*"تم توثيق حسابك"* / *"تم استلام طلبك وهو قيد المراجعة"*. The
`تم توثيق حسابك بعد المراجعة` fallback is effectively dead on the approve path.
Mostly invisible in-app (the status card renders its message from the *status*,
not the note, and only shows the note when rejected), but it is wrong in the
notification. **Fix on the web by writing an explicit note on approval.**

### 9.5 A rejection with a blank reason is accepted
`_askForReason` pops `controller.text.trim()`, and only `null` (cancel /
dismiss) aborts. An empty string proceeds: `decideVerification` omits `note`, so
the request keeps the trigger's pending note, and — per 9.4 — the contractor's
rejection reason becomes `تم استلام طلبك وهو قيد المراجعة`, which explains
nothing. The dialog's own copy promises the opposite
(`يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه`) and the code comment at
`verification_admin_page.dart:71-72` says "A refusal without a reason strands the
contractor". **Require a non-empty reason on the web.**

### 9.6 A failed OCR scan renders as a red error in triage
`documentScanned = scan.ok` and `documentMatches = scan.matched`. When a scan
throws or finds no text, `scan.ok` is `false` **and** `scan.matched` is `false`.
The signal line therefore shows the neutral text `لم تُفحص الصورة` painted in
`Colors.redAccent` with `Icons.error_outline`, because `bad` is keyed on
`documentMatches == false` alone (`verification_admin_page.dart:276-277`). A
moderator reads an operational failure as evidence against the contractor.
**On the web, key the colour on `documentScanned` as well.**

### 9.7 `onVerificationRequestCreated` is not idempotent on a redelivered create
The notification is added with `.add()` (a random id), unlike the decided
trigger's deterministic `verifDecision|…` id. On a genuine create the loop guard
cannot fire (`before` does not exist, so `previous` is `null`), so an Eventarc
redelivery of the *same create event* re-runs the whole body — including a
second Vision call, a second Wathq call, and a **second inbox row**. The
emulator test at `verification-trigger.test.js:185-202` proves the loop is
closed, not that redelivery is absorbed.

### 9.8 Concurrent decisions on the same request
Two moderators approving/rejecting the same card race on a last-write-wins
`.update()`. `onVerificationRequestDecided` fires for each distinct
`(status, decidedBy)` pair, so two *different* verdicts produce two user-document
writes and two inbox rows (different `decidedAt` → different deterministic ids).
The final badge is whichever write landed last. Locally, each moderator's own
`_queue` drops the card optimistically; the other one keeps seeing it until they
refresh.

### 9.9 A verified badge is snapshotted into ideabooks and goes stale
`IdeaPhoto.contractorVerified` is copied from `user.isVerified` at projection
time (`mobile-app/lib/data/models/idea_model.dart:246`) and persisted with the
saved item under `users/{phone}/ideabooks/{bookId}`
(`mobile-app/lib/data/web_services/users_firestore/ideabooks_firestore.dart:5,26`).
A contractor who is later un-verified keeps a tick on every already-saved idea
card, in three separate widgets (see 1.3). Nothing ever reconciles it.

### 9.10 Account deletion leaves the verification evidence behind
`deleteAccount`'s `ACCOUNT_SUBCOLLECTIONS` (`index.js:2164-2176`) does not
include `verificationRequests`, and nothing deletes
`verificationDocs/{phone}/**`. After a user deletes their account, the CR number,
the contractor name, and the certificate photo all remain, keyed by a phone whose
`users/{phone}` document is gone. Given the privacy-policy commitment quoted in
8.6, this is worth fixing rather than porting.

### 9.11 Re-submitting while `pending`
The UI hides the button (`canSubmit == false` for `pending`), but the rules allow
it and the optimistic local state is the only thing stopping it after a
successful submit. On a fresh app start with a server-side `pending`, the card is
also buttonless. A direct write would simply replace the document with a new
`submittedAt` and be re-decided.

### 9.12 A submission for a user document that does not exist
`onVerificationRequestCreated` returns after `console.warn` and writes nothing —
no user document is created, and the request keeps `status: 'pending'` with no
`decidedAt`, so it **still appears in the moderator queue** (the queue filters on
`status == 'pending'`, which it satisfies). Pinned by
`verification-trigger.test.js:175-183`.

### 9.13 The Wathq kill-switch has to be uncached to work
`loadConfig` deliberately re-reads `serverConfig/wathq` on every submission. The
comment (`wathq.js:98-113`) records that a five-minute per-instance cache meant
"turning it off in the console takes up to five minutes to bite — while the thing
being switched off may be awarding badges incorrectly. The emulator test caught
it doing exactly that."

### 9.14 An absent registry status must not read as inactive
`looksActive` returns `undefined` for `''`/`null`/absent, and the caller only
rejects on `active === false` (`wathq.js:293-300`, `wathq.js:365`). Collapsing
that distinction would auto-reject every contractor whose registry response used
an unexpected status field name. Pinned twice:
`backend/rules-tests/wathq.test.js:123-129` and
`backend/rules-tests/wathq-decisions.test.js:202-210`.

### 9.15 Freelance certificates never reach Wathq
The registry branch requires `document === 'commercialRegistration'`
(`index.js:944`), because Wathq's CR endpoint knows nothing about the freelance
platform. A freelance submission therefore **always** lands in the human queue if
its format is valid. Pinned by `wathq-decisions.test.js:235-249`.

### 9.16 A malformed number never costs a Vision or Wathq call
OCR runs only when `!problem`; the registry runs only when `decided ===
'pending'`. Pinned by `wathq-decisions.test.js:251-266`.

### 9.17 The queue's 100-row cap is silent
`fetchVerificationRequests` caps at 100 with no "load more" and no indication
that rows were dropped. A backlog above 100 leaves the oldest 100 visible (it is
ascending) and hides everything newer, invisibly.

### 9.18 `_DocumentImage` fetches up to 8 MB per card
`getData(8 * 1024 * 1024)` runs for every card with a `documentPath`, all at
once, as soon as the card is built. There is no lazy/tap-to-load. A queue of 30
cards can pull ~240 MB.

### 9.19 The moderator page shows nothing while `Session.phone` is null
`decideVerification` throws a `StateError` when there is no signed-in uid, which
the page catches as a generic failure and reports as
`تعذر حفظ القرار، حاول مرة أخرى`. The read would already have failed with
`permission-denied` in that situation, so this is a second line rather than a
distinct user-visible path.

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Direct ports — nothing changes

| Flutter | Web |
| --- | --- |
| The `VerificationStatus` enum, its labels, `isPublicBadge`, `canSubmit`, and the degrade-to-`unverified` parser | a TS union + a `parseVerificationStatus` that returns `'unverified'` for anything unrecognised. **Keep the degrade** — it is what stops a future status rendering as a badge |
| `VerificationRules` (normalise / describeProblem / isWellFormed) | pure TS, identical constants (10 / 6 / 20) and identical Arabic strings |
| `VerificationRequest.toJson` | the exact same seven keys, `status` hard-coded to `'pending'`. The rules key on all of them; the fixture test at `mobile-app/test/verification_fixture_test.dart` exists precisely to catch shape drift, and a web client should regenerate the same fixture |
| The Firestore query `where('status','==','pending').orderBy('submittedAt').limit(100)` | identical, and the composite index already exists |
| All Cloud Functions and `firestore.rules` / `storage.rules` | unchanged — the web client is just another SDK client |

### 10.2 Things with no browser equivalent

**`ImagePicker(source: gallery, maxWidth: 2000)`** → `<input type="file"
accept="image/*">`. On mobile browsers, adding `capture="environment"` offers the
camera, which the Flutter app deliberately does not. Resizing must be done in
JS (canvas / `createImageBitmap` + `OffscreenCanvas`) since there is no
`flutter_image_compress`; target the same envelope: **short edge ≤ 1280, long
edge ≤ 1920, quality 82, WebP with a JPEG fallback, never upscale**
(`ImageVariants.full`, `image_variants.dart:112-118`, `edgeBound` at 235-253).

**EXIF stripping.** Flutter gets it free via `keepExif: false`. A canvas re-encode
in the browser also drops EXIF, so this is preserved *provided* you always
re-encode — do **not** add a "skip compression for small files" shortcut, or you
will start uploading camera GPS coordinates. The privacy policy explicitly
promises EXIF removal (`privacy_policy.dart:57`).

**HEIC input.** iOS Safari can hand you a `.heic` file that `<canvas>` cannot
decode. Flutter's fallback is "upload the original as-is"; on the web the
equivalent is to upload the raw file with its own content type. `storage.rules`
requires `contentType.matches('image/.*')`, and `image/heic` satisfies it. Vision
does not document HEIC support — expect `scan.ok == false`, which is the safe
direction anyway.

**`Image.memory` from `getData()`.** The Firebase JS SDK has
`getBytes(ref, maxDownloadSizeBytes)`, so the moderator's document viewer ports
directly: `URL.createObjectURL(new Blob([bytes]))`. Do **not** switch to
`getDownloadURL()` — the whole design turns on never minting a token that
outlives `storage.rules` (`firebase_storage.dart:40-44`,
`verification_admin_page.dart:366-373`). Remember to `revokeObjectURL` on unmount.

**Toasts.** `flutter_styled_toast` at the top of the screen, 4 s, 20px side
margin, green `#4CAF50` / red `#FF5252`. Any toast library works; keep the
position, duration and colours.

**Cloud Storage CORS.** The bucket has no CORS policy today — the phone app never
needed one (`backend/infra/README.md`). Until `backend/infra/storage-cors.json` is applied to
`gs://mokawlon-2c4da.appspot.com`, a browser can neither upload the certificate
photo nor `getBytes` it in the triage screen. The committed policy allows
`http://localhost:3000` and `https://mokawlon.vercel.app` for
`GET/HEAD/PUT/POST/DELETE`, and deliberately avoids `*` because authenticated
reads pass through this bucket.

**Tooltips.** The unlabelled badge is a `Tooltip`, which on the web should be a
`title` attribute *and* an `aria-label` — a hover-only tooltip is invisible on
touch and to screen readers, and the tick is otherwise an unlabelled icon.

**Page transitions.** The 340 ms / `cubic-bezier(0.2, 0, 0, 1)` / ±40 px
shared-axis slide (section 7.1) has no free equivalent in Next.js routing. Either
implement it with the View Transitions API / Framer Motion, or drop it — but
respect `@media (prefers-reduced-motion: reduce)`, which is what
`MediaQuery.disableAnimationsOf` maps to.

### 10.3 Things that must be rebuilt differently

**Live status.** Replace the one-shot `users/{phone}` read with `onSnapshot`, so
the badge and the status card react to the trigger's write without a reload
(fixes 9.1 and 9.2). This is the single biggest UX improvement available, and it
costs one listener.

**The moderator queue should paginate or at least report truncation.** The
100-row cap is silent (9.17). Either page with `startAfter` cursors (the reports
queue already models this — `admin_firestore.dart:34-56`) or show
"عرض أول ١٠٠ طلب" when `docs.length == 100`.

**Lazy-load the document images.** Fetch bytes on intersection or on click, not
for every card at mount (9.18). 8 MB × N is unacceptable on a metered
connection.

**Require a rejection reason.** Disable the **رفض الطلب** button until the
textarea is non-empty (9.5), and pass an explicit note on **approval** too so the
contractor is not told `تم استلام طلبك وهو قيد المراجعة` after being verified
(9.4). Either fix works: send `note` from the client, or change
`onVerificationRequestDecided` to prefer its own fallback when
`before.status === 'pending'`.

**Fix the triage signal colour.** Key `bad` on
`documentScanned && documentMatches === false`, not on `documentMatches ===
false` alone (9.6).

**RTL.** The whole area is RTL and Arabic-only. Set `<html dir="rtl" lang="ar">`.
Two places need care:
- the number input is `textDirection: ltr` with `textAlign: right`
  (`verification_page.dart:139-140`) → `dir="ltr"` + `text-align: right` on that
  one field, so a CR number reads `1010101010` and not reversed;
- the admin card's phone/number block is a single `Text` with an embedded `\n`
  and `textAlign: right`; a phone beginning `+` inside RTL text needs an LRM or
  its own `dir="ltr"` span or the `+` jumps to the wrong end.

**Icons.** `Icons.verified` (the filled Material "verified" seal),
`Icons.verified_outlined`, `Icons.verified_user_outlined`,
`Icons.hourglass_top`, `Icons.error_outline`, `Icons.info_outline`,
`Icons.badge_outlined`, `Icons.photo_camera_outlined`, `Icons.upload_file`,
`Icons.close`, `Icons.check_circle_outline`, `Icons.remove_circle_outline`,
`Icons.shield_outlined` / `Icons.shield`. All exist in `material-symbols` /
`@mui/icons-material`.

**Screen-util units.** Everything is expressed against a 400 px design width.
The simplest faithful port is a CSS custom property
`--u: min(1px, calc(100vw / 400))`-style scale, or just treat the numbers as px
and let the layout be fluid — the design is a single-column form and a card list,
so nothing depends on the scaling being exact.

**Moderator gating.** `Moderators.phones` is a hard-coded two-element list read
in four places. On the web, read it from one module and keep it in sync with
`firestore.rules`, `storage.rules` and `backend/functions/index.js`. Do **not** gate on
anything softer: the rules are what actually hold the door
(`admin_firestore.dart:10-14`).

**Auth.** The web client must sign in with the same custom token so
`request.auth.uid` is the phone number; otherwise every moderator read is
`permission-denied` and every request write fails the `.next` rules. See the auth
spec.

### 10.4 What must NOT change

1. **The client never writes `verificationStatus`.** Do not add it to the user
   payload "for convenience". `firestore.rules:295-297,307-309` will refuse the
   write, and — worse — a `.set()` that *drops* the field from a verified account
   is also refused, so a careless whole-document save will break profile editing
   for exactly the users who have a badge
   (`backend/rules-tests/verification.test.js:136-143`).
2. **`pending` renders nothing to third parties.** Only `verified` draws a badge.
   A "verification in progress" chip on a public profile is exactly the
   half-badge the feature exists to remove (`verified_badge.dart:18-20`).
3. **Store the storage *path*, never a download URL.** A Firebase download URL is
   a bearer token that bypasses `storage.rules`.
4. **The client may only ever ask.** `status: 'pending'` is hard-coded in the
   submission payload and re-checked by the rules and by the trigger.
5. **Uncertain Wathq outcomes escalate, never reject.** `unavailable`,
   `notConfigured`, `nameMismatch` and an unreadable status all stay `pending`.
6. **The Wathq API key stays in Secret Manager.** Never in Firestore, never in
   an env var shipped to the browser, and obviously never in a Next.js client
   bundle — the lookup must stay server-side.

### 10.5 Suggested web route map

| Route | Screen | Guard |
| --- | --- | --- |
| `/profile` | contains `VerificationStatusCard` | signed in, `!wasCustomer` for the card to render |
| `/profile/verification` | the submission form | signed in, `!wasCustomer`; redirect to `/profile` when `!status.canSubmit` |
| `/admin` | the hub (three doors) | `Moderators.contains(uid)` |
| `/admin/verification` | the triage queue | `Moderators.contains(uid)` |

The Flutter app has no deep link to the form or the queue; adding routes is fine,
but both must be guarded, and `/admin/verification` must fail closed and show
`تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف` on `permission-denied`
rather than an empty list.

### Open questions

1. **The entire Wathq response mapping is unverified.** `wathq.js:11-25` says
   the endpoint path and every field name "were written without access to a
   Wathq account, so they have never executed against the real service". The
   `notFound` / `inactive` branches — the only two automatic rejections in the
   system — depend on that mapping being right. Nothing in this repository can
   confirm `crPath`, `namePaths`, `statusPaths` or `activeWords`.
2. **Whether `WATHQ_API_KEY` is set in the live project at all.** If it is unset
   or `'disabled'`, `isConfigured()` is false, no registry call ever happens, and
   `verified` is only ever reachable through the moderator queue or the Firebase
   console. `backend/rules-tests/wathq.test.js:166-169` asserts `isConfigured() === false`
   in the test environment, which says nothing about production.
3. **Whether `firestore.rules.next` is ever deployed.** `firebase.json:31` points
   at `firestore.rules`. If `.next` lands, submission and withdrawal become
   owner-only, which is stricter than what the client does today (the client
   already only ever writes its own phone, so it should be a no-op — but this is
   unverified).
4. **Flutter framework animation defaults** (dialog route transition, indeterminate
   progress indicator period, `RefreshIndicator` physics,
   `flutter_styled_toast`'s enter/exit). None are configured in this repository,
   so their exact durations and curves are not verifiable here.
5. **Whether `admin.storage().bucket()` resolves to
   `mokawlon-2c4da.appspot.com`.** `backend/infra/README.md` names that bucket, and
   `scanDocument` builds `gs://{admin.storage().bucket().name}/{objectPath}`
   from the runtime default — I did not find the default bucket declared
   explicitly in `backend/functions/`.
6. **Whether Cloud Vision is actually enabled on the project.** The client is
   constructed lazily so a deploy does not require it; a submission with a photo
   on a project without the API enabled would take the `scan.ok === false` path.
7. **What a moderator is expected to do with `registryOutcome: 'nameMismatch'`.**
   The UI shows the raw token; there is no guidance text and no way to see the
   registry name against the app name side by side beyond the one signal line.
8. **Whether the moderator list is ever expected to change.** It is hard-coded in
   four files, three of which are deployment artefacts.
9. **Whether the orphaned `verificationDocs/{phone}/` objects are cleaned up
   out of band.** Nothing in `backend/functions/` or `mobile-app/lib` deletes them, and
   `deleteAccount` does not (9.10). `infra/` holds only `storage-cors.json` and
   its README, so there is no lifecycle/retention rule in the repo — whether one
   exists in the console is unknown.
10. **Whether the app ever shows `verifiedAt`.** It is written by both triggers
   and parsed by `UserModel`, but has no render site in `mobile-app/lib`. Either
   it is dead, or it is intended for a surface that was never built.
