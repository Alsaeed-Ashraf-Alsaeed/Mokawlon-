# Reviews and ratings

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/`, the Cloud Functions at
`backend/functions/index.js`, the migration tooling at `backend/tools/migrate_reviews.js`, the
rules at `firestore.rules` / `firestore.rules.next`, the index manifest at
`firestore.indexes.json`, and the runbook at `REVIEWS_MIGRATION.md`. Every claim
below is traceable to a file and line quoted in place. Anything not verified is
listed under *Open questions* at the end of section 10.

**Scope.** Everything a star rating touches: the review composer, the review
list on a contractor's profile, the per-criterion summary bars, the contractor's
right of reply, the eligibility gate (the hire index), the server-owned
aggregates (`commulativeRating`, `ratingCount`, `criteriaAvg`, `ratingScore`),
the directory ordering those aggregates drive, reporting a review, and the
moderator-only delete. The reciprocal customer-rating leg that the payment plan
files is in scope because it writes the same documents.

**Vocabulary.**

| UI (Arabic) | Code | Database |
| --- | --- | --- |
| تقييم (a review) | `RateModel` | `users/{subject}/reviews/{raterPhone}\|{projectDate}` |
| المقاول (the reviewed contractor) | `subjectPhone` | the `users/{phone}` doc the subcollection hangs off |
| العميل (the reviewer) | `rateAdderPhone` in memory, `raterPhone` on the wire | half of the document id |
| مشروع / طلب (project / request) | `AskedService` | `users/{customer}/askedServices/{date}` |
| عرض (offer) | `ServiceApplication` | `.../applications/{contractorPhone}` |
| — (hire proof, never shown by name) | `HireRecord` | `users/{customer}/hires/{contractor}` |

A "project date" is not a formatted date — it is the **document id** of the
`askedServices` document, which happens to be a `DateTime.now().toString()`
stamp such as `2026-08-01 10:00:00.000`. It is used verbatim as a path segment
and as half of the review id.

The whole app is RTL and Arabic-only (`locale: const Locale('ar')`,
`mobile-app/lib/main.dart`).

**Palette used by this area** (`mobile-app/lib/styles/my_style.dart:6-7`,
`mobile-app/lib/styles/app_theme.dart:13-86`,
`mobile-app/lib/ui/widgets/reviews/review_widgets.dart:11`):

| Token | Value | Used for |
| --- | --- | --- |
| `kStarGold` | `#E8A33D` | every star glyph and the criteria bar fill |
| `AppTheme.accent` / `MyStyles.c2` | `rgb(48,101,67)` = `#306543` | buttons, "رد المقاول" chrome, verified chip text |
| `AppTheme.tint` / `MyStyles.c1` | `rgb(187,222,192)` = `#BBDEC0` | criteria card ground (22% alpha), reply ground (35%), verified chip (55%) |
| `AppTheme.surface`, `AppTheme.card` | `#FFFFFF` | page and sheet ground |
| `AppTheme.border` | `Colors.grey.shade300` = `#E0E0E0` | empty stars, criterion chip outline |
| `AppTheme.divider` | `Colors.black12` = `rgba(0,0,0,0.12)` | stat divider |
| `AppTheme.textPrimary` | `Colors.black87` = `rgba(0,0,0,0.87)` | review body, names |
| `AppTheme.textSecondary` | `Colors.black54` = `rgba(0,0,0,0.54)` | criterion labels, score text |
| `AppTheme.textFaint` | `Colors.black38` = `rgba(0,0,0,0.38)` | dates, the standing rule under the list |
| review tile ground | `Colors.grey.shade50` = `#FAFAFA` with a `rgba(0,0,0,0.05)` hairline | one review row |
| rating stat icon | `#B26A00` | the star in the profile header stat block |

---

## 1. Screens and entry points

There is **no dedicated reviews screen**. Reviews are a card on the contractor
profile plus two modal bottom sheets, and the composer is reachable from three
different places.

### 1.1 `EachWorkerPage` — "ملف المقاول" (`mobile-app/lib/ui/pages/each_worker_page.dart`)

The contractor profile. A `Scaffold` with `AppTheme.appBar(context, 'ملف المقاول')`
and a `ListView` of five sections, in order:

1. `_profileHeader()` — avatar, name, verified badge, city, response badge, and
   a three-figure stat row: **التقييم** (the average, or the literal word
   `جديد`), **أعمال منجزة**, **سعر الساعة** (`each_worker_page.dart:437-541`).
2. `_aboutCard()` — "نبذة".
3. `_servicesCard()` — "الخدمات".
4. **`_reviewsCard()`** — "التقييمات (N)" — the whole of this spec's UI
   (`each_worker_page.dart:686-731`).
5. `_projectsSection()` — "الأعمال السابقة".

Entry points into `EachWorkerPage` itself (every one of them lands on the same
reviews card):

| From | File |
| --- | --- |
| Directory list "المقاولون" | `workers_page.dart:305` |
| "الأفضل تقييماً" full page | `workers_by_ratings_oage.dart:193` |
| Home "الأفضل تَقْيِيمَا" carousel | `rated_workers_carousel.dart:167` |
| Saved contractors | `saved_contractors_page.dart:177` |
| ~~Recently viewed~~ | removed (owner, 3 Nov 2026; API-ONLY f4894927) |
| An offer on your own request | `applications_section.dart:603` |
| A gallery photo's author | `idea_photo_page.dart:95` |
| A sponsored ad's publisher | `sponsored_ad_page.dart:105` |
| A notification tap | `notifications_page.dart:165`, `push_service.dart:414` |
| The moderator reports queue | `reports_admin_page.dart:195` |
| Your own profile | `profile_page.dart:623` |

Some of those re-read the user document first
(`usersCubit.getEachWorkerDataFromCubit(phone)`); others hand over the
`UserModel` the list already had. **The profile never re-reads the user document
on open**, so the aggregates it renders are as fresh as whichever list produced
the model.

The reviews card has four parts:

* **Heading** — `'التقييمات ($total)'` where
  `total = eachWorker.reviewCount + comments.length`
  (`each_worker_page.dart:690`). `UserModel.reviewCount` is
  `ratingCount ?? assessments.length` (`company_model.dart:75`) — the *served*
  count, not the page in hand.
* **Action slot** — `_reviewAction()`, one of four states (§2.2).
* **Body** — `ReviewCriteriaSummary`, then up to **six** `ReviewTile`s
  (`reviews.take(6)`), then up to six legacy `_commentTile`s
  (`comments.take(6)`). If `total == 0` the body is the single line
  `لا توجد تقييمات بعد` in `#00000061` at `13.r`.
* **Footer** — `_reviewRule()`, a standing note shown to everyone
  (`each_worker_page.dart:795-819`).

There is **no "show all reviews" affordance anywhere**. `fetchReviews` supports a
`startAfter` cursor but no caller ever passes one (grep: the only call is
`user_cubit.dart:1834`), and the card hard-truncates to six.

### 1.2 `ReviewComposerSheet` — "قيّم {name}" (`review_widgets.dart:519-822`)

A modal bottom sheet (`showModalBottomSheet(isScrollControlled: true,
backgroundColor: Colors.transparent)`), wrapped in
`Directionality(TextDirection.rtl)`, padded by `MediaQuery.viewInsets.bottom` so
the keyboard cannot cover the text field. Content, top to bottom:

1. Drag handle: `38.w × 4.h`, `AppTheme.border`, radius `4.r`.
2. Title `'قيّم ${contractorName}'`, `AppTheme.title` (16.r bold), centred.
3. Subtitle `'تقييمك يساعد غيرك على اختيار المقاول المناسب'`, `AppTheme.caption`.
4. **Project chip** (only when `projectSummary.trim()` is non-empty): a tinted
   pill (`AppTheme.tint` @35%, radius `10.r`) with `Icons.work_outline` and the
   summary, `maxLines: 2`, ellipsised.
5. `StarInput` — five tappable stars, `30.r`, centred.
6. `labelForScore(_overall)` in `AppTheme.accent`, 13.r bold.
7. Section label `'تقييم تفصيلي (اختياري)'`.
8. Four criterion rows, each a label + a `20.r` `StarInput`.
9. Section label `'اكتب تجربتك (اختياري)'`.
10. `TextField`, `maxLines: 5`, `maxLength: 400`, RTL, hint
    `'ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟'`.
11. A `CheckboxListTile` (leading control, `activeColor: AppTheme.accent`) with
    the oath `'أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.'`
12. Submit: `ElevatedButton.icon`, `46.h`, `AppTheme.accent`, radius `12.r`,
    `Icons.send`, label `'أرسل التقييم'`.

It **pops with a `RateModel` or with `null`**; it never writes. The caller owns
the write (`review_widgets.dart:576-590`).

Callers:

| Caller | File:line | `projectDate` passed | `projectSummary` passed |
| --- | --- | --- | --- |
| Profile "اكتب تقييمًا" | `each_worker_page.dart:846-856` | `hire.latestProject` | `hire.projectSummary` |
| Completed-project card | `applications_section.dart:774-785` | `askedService.date` | `_projectLabel` (first 80 chars of `serviceDetails`) |

### 1.3 `ReviewReplySheet` — "رد على التقييم" (`review_widgets.dart:824-946`)

Also a transparent modal bottom sheet, RTL, keyboard-inset padded. Content:

1. Title `'ردك على تقييم ${review.displayName}'` (`AppTheme.title`).
2. Subtitle `'يظهر ردك تحت التقييم لكل من يزور ملفك، ولا يمكن تعديله بعد الإرسال.'`
   (`AppTheme.caption` with `height: 1.6`).
3. If the review has a body, a grey-100 quote box (radius `10.r`,
   `maxLines: 4`, ellipsised).
4. `TextField`, `maxLines: 4`, `maxLength: 300`, `autofocus: true`, hint
   `'اشرح وجهة نظرك بهدوء — الردود الهادئة تُقنع.'`
5. `ElevatedButton` `46.h`, accent, `'نشر الرد'`.

Pops with the **trimmed reply string**, or `null`. Pressing the button with an
empty/whitespace field does nothing at all (`review_widgets.dart:919-921`) — no
error, no pop.

Reached only from `ReviewTile.onReply`, which the profile passes only when
`isViewingSelf && !review.hasReply` (`each_worker_page.dart:710-715`).

### 1.4 `ApplicationsSection` completion card (`applications_section.dart:617-712`)

On the customer's own request page, below the offers. Two states:

* **Not completed** — heading `إنجاز المشروع`, body
  `'عندما ينتهي {contractor} من العمل، أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة ويمكنك تقييمه.'`,
  and a filled accent button `'تم إنجاز المشروع'` (42.h) that runs
  `_confirmComplete()`.
* **Completed** — heading `اكتمل المشروع`; body is
  `'شكرًا، تم تسجيل تقييمك لـ {contractor}.'` when `_reviewedThisProject`, else
  `'كيف كان أداء {contractor}؟ تقييمك يساعد غيرك على الاختيار.'`; and, when not
  yet reviewed, an **outlined** accent button `'قيّم المقاول'` opening the same
  composer.

The card only renders when there is an approved application
(`applications_section.dart:1164-1165`).

### 1.5 `PlanCompletionCard` (`mobile-app/lib/ui/widgets/project_plan/plan_widgets.dart:545-645`)

On "مراحل المشروع والدفعات". Renders nothing unless `plan.isComplete` (every
stage `paid`). Heading `اكتمل المشروع` on an `AppTheme.tint` ground, radius
`14.r`. If the viewer still owes a rating it shows **five `IconButton`s with
`Icons.star_border`, 28.r, ascending 1→5**, each calling `onRate(star)`. There
is no text field, no criteria and no oath on this path — it files a bare star
score. While the write is in flight the stars are replaced by a `20.r`
`CircularProgressIndicator(strokeWidth: 2)`.

Subtitles (`plan_widgets.dart:637-651`):

* customer, not yet rated: `'تم سداد كل المراحل. كيف كان أداء المقاول؟ تقييمك يساعد غيرك على الاختيار.'`
* customer, rated: `'شكرًا، تم تسجيل تقييمك لهذا المقاول.'`
* contractor, not yet rated: `'تم سداد كل المراحل. كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.'`
* contractor, rated: `'شكرًا، تم تسجيل تقييمك لهذا العميل.'`
* onlooker/guest: `'تم اعتماد كل المراحل وسدادها.'`

### 1.6 Read-only rating surfaces (no composer, no list)

| Surface | File | What it draws |
| --- | --- | --- |
| `ContractorCard` (directory rows) | `contractor_card.dart:37-48` | `commulativeRating`, falling back to `stars`; unrated is labelled, never `0.0` |
| `RatedWorkersCarousel` card | `rated_workers_carousel.dart:474-513` | five half-star glyphs at `11.r`, the average to 1dp, and `(count)` where count is `assessments.length` |
| `RatedWorkersSection` heading | `rated_workers_carousel.dart:39-71` | `'الأفضل تَقْيِيمَا'` / `'مقاولون حصلوا على أعلى التقييمات'`; **renders nothing at all** while `workersByRating` is empty |
| `WorkersByRatingPage` | `workers_by_ratings_oage.dart` | app bar `'الأفضل تقييماً'`; empty state `'لا يوجد مقاولون مقيّمون بعد'` / `'بمجرد أن يقيّم العملاء المقاولين سيظهر هنا أفضلهم تقييماً.'` |
| `ReputationBadge` | `request/reputation_badge.dart` | pill: `'لا يوجد تقييم بعد'` or `'{avg} · {n} تقييم'` — shown to a contractor weighing up a customer |
| `ProfileHeaderCard` ("حسابي") | `profile/profile_shell.dart:238-251` | own average, or the word `جديد`; deliberately reads the aggregate, not `assessments` |

### 1.7 Moderation entry points

* **Report a review** — `ModerationMenu` (`⋮`) on every `ReviewTile` where
  `reportable && review.rateAdderPhone.isNotEmpty`
  (`review_widgets.dart:199-208`), with
  `kind: ReportedContentKind.review` (label `'تقييم'`),
  `contentId: review.id`, `contentSummary: review.body`. The menu hides itself
  when `authorPhone == userPhone` (`moderation_menu.dart:51,55`).
* **Delete a review** — `deleteReview` callable, moderators only. **No Dart code
  calls it.** Grep for `deleteReview` across `mobile-app/lib` returns exactly one
  hit, a doc comment (`content_report_model.dart:81`). The moderator reports
  queue (`reports_admin_page.dart`) offers only "عرض الحساب", "صرف النظر" and
  "تمت المعالجة" — it navigates to the profile and has no per-review control.

---

## 2. User journeys (numbered, step by step, including every branch)

### 2.1 Anyone opens a contractor profile and reads the reviews

1. `initState` (`each_worker_page.dart:308-323`) runs, in order:
   `setReviews()` (parse the legacy `assessments` array), `setComments()`,
   `loadReviews()` (async), `loadHire()` (async), `setProjects()`, then
   `currentUser = isGuestUser ? null : usersCubit.currentUserModel`.
2. First frame draws with `reviews = _legacyReviews` — the `assessments` array
   parsed and sorted by `date` descending (`each_worker_page.dart:258-265`).
3. `loadReviews()` reads one page of 15 from the subcollection. On success it
   picks a winner (`each_worker_page.dart:291-301`):

   ```
   servedIsMigrated = served.length >= legacy.length
                   || served.length >= ReviewsFirestore.pageSize   // 15
   reviews = servedIsMigrated ? served : legacy
   ```

   The second clause exists because a full page can never "beat" a longer frozen
   array on length alone, which used to hide every subcollection review and
   every contractor reply on busy profiles.
4. On a thrown read (`permission-denied`, offline) it logs
   `each_worker_page: reviews unreadable, using the array: …` and keeps the
   legacy list (`each_worker_page.dart:283-285`). **The user is told nothing.**
5. `ReviewCriteriaSummary` renders. It prefers `eachWorker.criteriaAvg` (served)
   and only averages the page in hand when the served map yields no usable key
   (`review_widgets.dart:406-434`).
6. Each `ReviewTile` draws: avatar (15.r), reviewer name (or `'عميل'` when
   `raterName` is blank — `rate__model.dart:142-143`), `ReviewStars` at 12.r,
   the score to 1dp, the date's first 10 characters, a `عن مشروع منفَّذ` chip
   when `projectDate` is non-empty, the `⋮` menu, then the body, the criterion
   chips, and either the contractor's reply or (for the contractor) a
   `رد على التقييم` button.

### 2.2 The profile decides whether to offer a review — `loadHire()`

`loadHire()` (`each_worker_page.dart:172-204`) is the gate, and its result drives
all four states of the action slot.

1. **Guest** → `hireChecked = true`, `hire = null`. `canAssess` is false, so
   `_reviewAction()` returns `null` (nothing drawn).
2. Otherwise `usersCubit.loadHire(contractorPhone)` reads **one document** at
   `users/{me}/hires/{contractor}`. It returns `null` immediately when
   `me.isEmpty`, the contractor phone is empty, or `contractor == me`
   (`user_cubit.dart:1500-1512`), and swallows every throw as `null`.
3. If a hire came back and `hire.latestProject` is non-empty, a **second**
   read: `usersCubit.hasReviewed(subjectPhone, projectDate)` — a
   `get()` on `users/{contractor}/reviews/{me}|{projectDate}`.
4. If **not** already reviewed, a **third** read:
   `usersCubit.loadHireProject(hire)` → `users/{me}/askedServices/{projectDate}`.
   Any failure returns `null`, and `null` means *do not block*.
5. `setState` commits `hire`, `hireProject`, `hasReviewedThisProject`,
   `hireChecked = true`.

Then `_reviewAction()` (`each_worker_page.dart:733-793`) branches:

| Condition | Rendered |
| --- | --- |
| `!canAssess \|\| !hireChecked` | **nothing** (the slot is `null`) |
| `canReview` | `TextButton.icon` `Icons.rate_review_outlined` 16.r + `'اكتب تقييمًا'`, accent, 13.r bold |
| `hasReviewedThisProject` | `Icons.check_circle_outline` 14.r + `'قيّمت هذا المقاول'`, accent, 12.r |
| `hire != null && hireAwaitingCompletion` | `Icons.hourglass_top` 14.r + `'يمكنك التقييم بعد تأكيد إنجاز المشروع'`, `textFaint`, 12.r |
| hired-but-nothing-else / never hired | **nothing** |

with

```dart
canAssess  = !isGuestUser && me != null && me.wasCustomer && !isViewingSelf   // :101-104
canReview  = canAssess
          && hire != null
          && hire.latestProject.isNotEmpty
          && !hasReviewedThisProject
          && !hireAwaitingCompletion                                          // :119-124
hireAwaitingCompletion = hireProject != null && hireProject.isInProgress      // :140-141
```

Note `hireAwaitingCompletion` blocks **only** on an explicit `قيد التنفيذ`
status. A completed project passes, a legacy project that predates the lifecycle
passes, and a project that could not be read passes — "cannot check" never takes
away a right the customer already holds (`each_worker_page.dart:132-138`).

The standing footer is shown to **everyone**, whatever the state
(`each_worker_page.dart:795-819`):

> لا يمكن التقييم إلا لعميل قَبِل عرض هذا المقاول على مشروعه واكتمل تنفيذه، ومرة واحدة لكل مشروع.

### 2.3 Customer writes a review from the profile

1. Tap `'اكتب تقييمًا'` → `_openReviewComposer()` (`each_worker_page.dart:822-895`).
2. Four re-checks before the sheet opens, each with its own toast:
   * `!canAssess || me == null` → `'التقييم متاح للعملاء فقط'`
   * `hire == null || hire.latestProject.isEmpty` →
     `'التقييم متاح بعد قبولك عرض هذا المقاول على أحد مشاريعك'`
   * `hasReviewedThisProject` → `'سبق أن قيّمت هذا المقاول على هذا المشروع'`
   * `hireAwaitingCompletion` → `'التقييم متاح بعد تأكيد إنجاز المشروع من صفحة الطلب'`
3. Sheet opens. The user picks stars, optionally criteria, optionally text, and
   must tick the oath.
4. `_submit()` (`review_widgets.dart:560-592`) validates (§6) and pops a
   `RateModel` with `date = DateTime.now().toString()`,
   `rate = _overall`, `criteria = copy of _criteria`,
   `projectDate = widget.projectDate`, `rateAdderPhone = widget.raterPhone`.
5. `usersCubit.addRatingsFromCubit(workerPhone, rateModel)` →
   `ReviewsFirestore.createReview` (`reviews_firestore.dart:70-106`):
   * `Session.phone` (the Firebase uid) must exist, else `StateError`.
   * `review.projectDate` must be non-empty, else `StateError`.
   * id = `'{uid}|{projectDate}'`.
   * A plain `set()` of `stored.toJson()`. **The stored `rateAdderPhone` is the
     uid, not the phone the sheet was handed** — identity comes from the session.
   * `FirebaseException(code: 'permission-denied')` → `AlreadyReviewedException`.
6. Branches back on the page:
   * `AlreadyReviewedException` → `setState(hasReviewedThisProject = true)` and
     the toast `'سبق أن قيّمت هذا المقاول على هذا المشروع'`.
   * Any other throw → `'تعذر إضافة التقييم، حاول مرة أخرى'`, nothing changes.
   * Success → `reviews = [stored, ...reviews]`, `hasReviewedThisProject = true`,
     `eachWorker.ratingCount = (ratingCount ?? 0) + 1`, and the green toast
     `'شكرًا على تقييمك'`.
7. **The average is deliberately not touched on the client**
   (`each_worker_page.dart:880-889`). `onReviewWritten` recomputes it a second
   later; the profile keeps showing the old number until it is re-fetched.
8. **No notification is sent from the client.** The comment at
   `each_worker_page.dart:891-895` is explicit: the trigger writes the inbox row
   at a deterministic id, and a client that also wrote one would double every
   push.

### 2.4 Customer writes a review from a completed project

1. On the request page, `_load()` reads the applications; if the request
   `isCompleted` **and** an approved application exists, it also runs
   `hasReviewed(subject: approved.contractorPhone, projectDate: askedService.date)`
   (`applications_section.dart:174-186`). That single extra read decides between
   "قيّم المقاول" and the thank-you line.
2. Tap `'قيّم المقاول'` → `_openReviewComposer(approved)`
   (`applications_section.dart:769-813`). Guard: returns silently if
   `currentUserModel == null` or `_reviewedThisProject`.
3. Same sheet, same write. Failure paths use **`SnackBar`s**, not toasts:
   * `AlreadyReviewedException` → `setState(_reviewedThisProject = true)` +
     `'سبق أن قيّمت هذا المقاول على هذا المشروع'`
   * other → `'تعذر إضافة التقييم، حاول مرة أخرى'`
   * success → `setState(_reviewedThisProject = true)` + `'شكرًا على تقييمك'`

### 2.5 Customer confirms completion, then is asked to review

1. Tap `'تم إنجاز المشروع'` → `_confirmComplete()`
   (`applications_section.dart:714-762`).
2. `AlertDialog` (RTL): title `'إنجاز المشروع'`, body
   `'هل انتهى {contractor} من العمل؟ سيُسجل المشروع كمنجز ويُضاف إلى أعماله، ولا يمكن التراجع عن ذلك.'`,
   actions `'ليس بعد'` / `'نعم، اكتمل'`.
3. On confirm: `_completing = true` (button disabled, spinner in the icon slot),
   then `completeAskedServiceFromCubit` (`user_cubit.dart:1613-1660`):
   request → `completed` + `completedAt`; then best-effort
   `recordCompletedJob(jobId: '{customerPhone}|{serviceDate}')`; then a
   `projectCompleted` notification.
4. `false` → `SnackBar('تعذر تأكيد الإنجاز، حاول مرة أخرى')` and stop.
5. `true` → `widget.onLifecycleChanged?.call()`, then **the composer opens
   immediately** — "the one moment a rating is most likely to actually get
   written" (`applications_section.dart:759-761`).

### 2.6 Both sides rate from a finished payment plan

1. `PlanCompletionCard` shows five stars once `plan.isComplete`.
2. Tap → `ProjectPlanCubit.submitRating(rate)` → `rateContractor` (customer) or
   `rateCustomer` (contractor) → `_submitRating(rate, asCustomer:)`
   (`project_plan_cubit.dart:363-444`).
3. Guards, all silent `false`:
   * state is not `ProjectPlanReady`, or `plan == null`;
   * the viewer's role does not match `asCustomer` (**re-derived, never trusted
     from the caller**);
   * `!plan.shouldRequestRatingFrom(asCustomer:)`;
   * `!rate.isFinite || rate <= 0 || rate > 5`;
   * `subject.isEmpty || subject == viewerPhone`.
4. `emit(copyWith(saving: true, clearActionError: true))`.
5. `_rate(subject, RateModel(rateAdderPhone: viewerPhone, date: now,
   rate: rate, raterName: viewerName, projectDate: serviceDate))` — the default
   implementation is `ReviewsFirestore().createReview`
   (`project_plan_cubit.dart:63-66`). **No body, no criteria, no oath.**
6. `AlreadyReviewedException` is **caught and swallowed** — the same person
   already reviewed this project through the profile composer, which is the
   dedupe working (`project_plan_cubit.dart:395-400`).
7. `_firestore.markRated(customerPhone, serviceDate, byCustomer:)` sets
   `ratedByCustomer` / `ratedByContractor` on the plan document. **Order
   matters**: the review is written first, so a flag can never suppress a prompt
   for a rating that never landed.
8. `plan.ratedByX = true`, `emit(ProjectPlanReady(plan: plan))` (which clears
   `saving`), then a fire-and-forget `projectRating` notification whose
   `raterName` is `'العميل'` when the rater is the customer and
   `contractorName` when it is the contractor.
9. Page shows `showDoneToast('شكرا على تقييمك')` — note this string has **no
   comma**, unlike the profile path's `'شكرًا على تقييمك'`.
10. Any throw → `emit(copyWith(saving: false, actionError: describeError(e)))`
    and `false`; the page shows no toast.

### 2.7 Contractor replies to a review

1. Only on your own profile (`isViewingSelf`) and only on a review with no reply
   (`each_worker_page.dart:710-715`).
2. Tap `'رد على التقييم'` → `ReviewReplySheet`.
3. Sheet pops the trimmed text (empty text does nothing at all).
4. `usersCubit.replyToRatingFromCubit(reviewId: review.id, reply:)` →
   `ReviewsFirestore.replyToReview` (`reviews_firestore.dart:112-124`):
   `update()` on `users/{Session.phone}/reviews/{reviewId}` writing
   `{reply: trimmed, replyDate: DateTime.now().toString()}`.
   **The id used is the one the document was read under**, never a derived one —
   migrated rows are `{rater}|legacy-{date}` and collisions get a `|2` suffix
   (`rate__model.dart:76-93`).
5. Failure → `'تعذر نشر الرد، حاول مرة أخرى'` and nothing changes.
6. Success → the `RateModel` is mutated **in place** (`review.reply`,
   `review.replyDate`), a `reviewReplied` notification goes to the reviewer
   (fire-and-forget, skipped if the reviewer phone is empty or equals the
   contractor), `setState(() {})`, and `showDoneToast('تم نشر ردك')`.

### 2.8 Anyone reports a review

1. Tap `⋮` on a review tile → `PopupMenuButton` with two items:
   `'الإبلاغ عن تقييم'` (flag icon, black87) and `'حظر هذا الحساب'` (block icon,
   red) — `moderation_menu.dart:61-90`.
2. Report → `showReportSheet(reportedPhone: review.rateAdderPhone,
   kind: review, contentId: review.id, contentSummary: review.body)`.
3. The sheet writes one document to the top-level `reports` collection via
   `ModerationFirestore.submitReport` (`moderation_firestore.dart:49-51`):
   `{reporterPhone, reportedPhone, kind: 'review', reason, details, contentId,
   contentSummary, createdAt: ISO-8601, status: 'pending'}`.
4. Success → `showDoneToast('تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة')`, then an
   **optional** block confirmation (`'حظر {name}'` …) which is offered, never
   forced.
5. Failure → the sheet stays open with `'تعذر إرسال البلاغ, برجاء المحاولة مرة أخرى'`.

### 2.9 A moderator removes a review

Not reachable from the app. A moderator calls the `deleteReview` callable
directly (`backend/functions/index.js:2112-2155`) with
`{subjectPhone, reviewId}`. The function checks `request.auth.uid` against the
hardcoded `MODERATOR_PHONES`, rejects a `/` in either id, deletes the one
document, and returns `{deleted: true}`. The delete fires `onReviewWritten`,
which recomputes the subject's aggregates.

### 2.10 The aggregates recompute (server)

Any write under `users/{phone}/reviews/{reviewId}` fires `onReviewWritten`
(`backend/functions/index.js:1702-1937`). Full walk-through in §5.1. The short version:

1. **Early exit** when `before && after && before.rate === after.rate` — a
   reply-only edit costs nothing.
2. Read `users/{phone}`; if it is gone, log and return (this is normal during
   `deleteAccount`).
3. Aggregation query over `reviews` where `rate >= 1 && rate <= 5`, returning
   `count()` and `average('rate')` from **the same filtered basis**.
4. If `count > 0`, page the newest 500 reviews by `date` descending in pages of
   200 and average each of the four known criteria over the rows that carry it.
5. Write, merged, inside a transaction that re-checks the user document exists:

   ```
   commulativeRating : count > 0 ? finiteAverage : 0
   ratingCount       : count
   ratingUpdatedAt   : new Date().toISOString()
   ratingScore       : count > 0 ? ratingScoreFor(avg, count) : FieldValue.delete()
   criteriaAvg       : the map — OMITTED ENTIRELY if the criteria scan threw
   ```

6. Only for a brand-new review (no `before`, an `after` exists), and only when
   `raterPhone` is present, is not the subject, and `rate` is finite: `create()`
   an inbox row at `users/{phone}/notifications/review|{reviewId}`.
   `ALREADY_EXISTS` (gRPC code 6) is treated as success.

### 2.11 A hire is created or withdrawn (the entitlement)

`onApplicationApproved` (`backend/functions/index.js:1956-2098`) watches
`users/{phone}/askedServices/{serviceDate}/applications/{contractorPhone}` and
acts **only when `status === 'approved'` crosses the boundary**:

* **Approved** → read the request for a `serviceDetails` excerpt (failure is
  tolerated), then in a transaction `set(merge)` the hire with
  `serviceDates: arrayUnion(serviceDate)`, `hiredAt`, optional `contractorName`
  and `projectSummary`, and `serviceDate` **only when it advances**
  (`typeof stored !== 'string' || serviceDate > stored`) — so accepting an older
  project after a newer one never drags the display pointer backwards.
* **Un-approved** → in a transaction, remove that date from `serviceDates`
  (falling back to `[serviceDate]` for pre-migration records that carry no
  list); if nothing is left, **delete the hire document**; otherwise
  `arrayRemove` and move `serviceDate` to `remaining.sort().last`.

The client **also** writes a hire on approval
(`UsersCubit._recordHire`, `user_cubit.dart:1460-1477`, awaited inside
`approveApplicationFromCubit` at `:1584`) and re-writes them on every open of a
project the viewer owns (`_backfillHires`, `:1487-1496`). Both paths are
idempotent merges with `serviceDates: arrayUnion([serviceDate])`
(`users_firestore.dart:1039-1054`) — the overlap is deliberate for the migration
window.

### 2.12 An account is deleted

`deleteAccount` (`backend/functions/index.js:2263-2392`) purges the account's own
subtree including `reviews` (reviews **about** them) and `hires`, then runs two
collection-group sweeps:

* `collectionGroup('reviews').where('raterPhone','==',phone)` — the reviews this
  account **wrote** on other people's profiles;
* `collectionGroup('hires').where('contractorPhone','==',phone)` — other
  customers' entitlements naming this account.

Each of those deletes fires `onReviewWritten` on the *other* person's document,
so their averages self-heal. Both sweeps need `COLLECTION_GROUP`-scoped indexes,
declared in `firestore.indexes.json` (`reviews.raterPhone`,
`hires.contractorPhone`), and a failure there returns a **partial** result rather
than throwing, because the subtree is already gone by then.

### 2.13 The directory ordering

`paginateAllWorkers(byRating: true)` (`users_firestore.dart:231-276`) builds

```
users
  .where('wasCustomer', '==', false)
  .orderBy('ratingScore', 'desc')
  .limit(15)
```

with a `startAfterDocument` cursor keyed `'workers|rating|null|null'`. Because
Firestore's `orderBy` excludes documents that lack the field, and
`onReviewWritten` **deletes** `ratingScore` when the count reaches zero, unrated
contractors fall out of the feed for free — no `isNull` clause, no extra index.
This is the reason the zero-review shape writes a delete, not a `0`
(`backend/functions/index.js:1820-1846`).

### 2.14 Guests, contractors, self-view

| Viewer | Reviews list | Composer | Reply | Report |
| --- | --- | --- | --- | --- |
| Guest | visible | never (`canAssess` false; `loadHire` short-circuits) | no | yes (reporter phone is empty) |
| Contractor viewing another contractor | visible | never (`me.wasCustomer` false) | no | yes |
| Customer, never hired | visible | never | no | yes |
| Customer, hired, project `قيد التنفيذ` | visible | "يمكنك التقييم بعد تأكيد إنجاز المشروع" | no | yes |
| Customer, hired, already reviewed | visible | "قيّمت هذا المقاول" | no | yes |
| Customer, hired, eligible | visible | **yes** | no | yes |
| The contractor on their own profile | visible | never (`isViewingSelf`) | **yes**, once per review | menu hides itself |

---

## 3. State model (cubit/bloc states and every transition)

There is **no reviews cubit**. The area is driven by widget state plus two
existing cubits.

### 3.1 `_EachWorkerPageState` (`each_worker_page.dart:47-148`)

| Field | Type | Initial | Written by |
| --- | --- | --- | --- |
| `eachWorker` | `UserModel?` | `widget.worker` | `initState` |
| `reviews` | `List<RateModel>` | `[]` → `_legacyReviews` in `initState` | `setReviews`, `loadReviews`, `_openReviewComposer` (prepend) |
| `comments` | `List<CommentModel>` | `[]` | `setComments` |
| `hire` | `HireRecord?` | `null` | `loadHire` |
| `hireChecked` | `bool` | `false` | `loadHire` (always true at the end, guests included) |
| `hireProject` | `AskedService?` | `null` | `loadHire` |
| `hasReviewedThisProject` | `bool` | `false` | `loadHire`, `_openReviewComposer` (both on success and on `AlreadyReviewedException`) |
| `currentUser` | `UserModel?` | `usersCubit.currentUserModel` or `null` | `initState` and re-latched at the top of every `build` (`:367`) |
| `workerRate` | `double?` | `null` | **nothing** — dead field |

Derived getters: `isViewingSelf`, `canAssess`, `canReview`,
`hireAwaitingCompletion`, `_parsedRating`, `_legacyReviews`.

Transitions:

```
initState ──► reviews = legacy ; hireChecked = false
   │
   ├─ loadReviews() ──► setState: reviews = served|legacy      (no error surface)
   │
   └─ loadHire()   ──► setState: hire, hireProject,
                                 hasReviewedThisProject, hireChecked = true

compose  ──► success  ──► setState: reviews = [new, ...reviews],
                                    hasReviewedThisProject = true,
                                    eachWorker.ratingCount += 1
         ──► AlreadyReviewed ──► setState: hasReviewedThisProject = true
         ──► other error ──► (no state change)

reply    ──► success ──► review.reply/replyDate mutated in place; setState(){}
         ──► error   ──► (no state change)
```

**Dead code worth not porting:** `setWorkerRating()`
(`each_worker_page.dart:1294-1308`) recomputes `commulativeRating` from the
legacy array on the client. Nothing calls it, and `workerRate` is never
assigned, so `_profileHeader`'s `workerRate ?? _parsedRating` always takes the
right-hand side.

### 3.2 `_ReviewComposerSheetState` (`review_widgets.dart:547-790`)

| Field | Type | Initial |
| --- | --- | --- |
| `_body` | `TextEditingController` | empty |
| `_criteria` | `Map<ReviewCriterion,double>` | `{}` |
| `_overall` | `double` | `0` |
| `_sworn` | `bool` | `false` |

* `StarInput.onChanged(i)` → `setState(_overall = i)` — whole stars only, and
  there is **no way to clear the overall score once set** (tapping the same star
  re-sets the same value).
* Criterion star tap: `setState { if (_criteria[c] == picked) remove(c) else _criteria[c] = picked }`
  (`review_widgets.dart:800-810`) — tapping the selected star **clears** that
  criterion, which is the only route back to "not scored".
* Checkbox → `setState(_sworn = value ?? false)`.
* `_submit()` never mutates state; it either shows a local `SnackBar` or pops.

### 3.3 `_ReviewReplySheetState` (`review_widgets.dart:833-946`)

One `TextEditingController`. No booleans, no busy state, no double-submit guard
inside the sheet — the sheet pops on the first successful tap, which is what
closes it.

### 3.4 `_ApplicationsSectionState` — the review slice (`applications_section.dart:80-200`)

| Field | Meaning |
| --- | --- |
| `_completing` | the completion write is in flight; disables the button |
| `_reviewedThisProject` | set from the extra `hasReviewed` read at load, and by the composer's success / already-reviewed paths |
| `_approvedApplication` | derived: the first `isApproved` application in `_applications` |

`_reviewedThisProject` is only ever **loaded** when
`askedService.isCompleted && hired != null` — on a not-yet-completed project it
stays `false` regardless of the truth.

### 3.5 `ProjectPlanCubit` — the rating slice

States (`project_plan_states.dart`): `ProjectPlanInitial`, `ProjectPlanReady
{plan, busyStageId, saving, actionError}`, `ProjectPlanFailure`.

```
ProjectPlanReady(saving:false)
   ── submitRating ──► guards fail ──► (no emit, returns false)
                    └─ guards pass ──► emit(copyWith(saving:true, clearActionError:true))
                          ├─ write ok  ──► emit(ProjectPlanReady(plan))      // saving back to false
                          └─ throws    ──► emit(copyWith(saving:false, actionError:…))
```

`AlreadyReviewedException` is **not** a failure here — it is caught inside the
try and execution continues to `markRated`.

### 3.6 `UsersCubit` — the top-rated slice

`WorkersByRatingStates {workersByRating, completed, error}`
(`users_states.dart:57-69`). `paginateAllWorkersByRatings(reset)`
(`user_cubit.dart:356-395`):

* `_awaitInFlight(key)` de-duplicates concurrent calls;
* first page is re-emitted from cache when `_isFresh(key)` and `reset != true`
  (TTL is `UsersCubit.cacheTtl = 5 minutes`);
* results are filtered through `BlockedUsers.instance.contains(phone)`;
* on error it emits `completed: true` plus an `error` string, so the list stops
  re-requesting.

`RatedWorkersSection` renders **nothing at all** — heading and divider included —
while the state is not `WorkersByRatingStates` or the list is empty
(`rated_workers_carousel.dart:50-55`).

### 3.7 Pure models

`RateModel` (`mobile-app/lib/data/models/rate__model.dart:57-213`)

| Field | Type | Wire key(s) | Notes |
| --- | --- | --- | --- |
| `_id` / `id` | `String?` / `String` | the document id | `id` falls back to `'{rateAdderPhone}\|{projectDate}'`; **only correct for reviews this build composed** (`:76-93`) |
| `rateAdderPhone` | `String` | reads `raterPhone` then `rateAdderPhone`; writes **both** | `:158`, `:182-183` |
| `subjectPhone` | `String` | `subjectPhone` | empty on legacy array rows |
| `date` | `String` | `date` | `DateTime.now().toString()` — `YYYY-MM-DD HH:MM:SS.mmmuuu` |
| `rate` | `double` | `rate` | parsed with `asDouble`, because Firestore collapses `4.0` to an int (`:186-188`) |
| `raterName`, `raterImageUrl` | `String` | same | denormalised; blank name renders as `'عميل'` |
| `body` | `String` | `body` | ≤ 400 chars |
| `projectDate` | `String` | `projectDate` | non-empty ⇒ `isVerified` ⇒ the `عن مشروع منفَّذ` chip |
| `criteria` | `Map<ReviewCriterion,double>` | `criteria` | absent key = unscored, never zero |
| `reply`, `replyDate` | `String` (mutable) | same | contractor's single answer |

`toJson` (`:145-173`) omits every empty field, so a stars-only review is four
keys. It always emits **both** `rateAdderPhone` and `raterPhone`; the rules check
`raterPhone`.

`_criteriaFrom` (`:202-212`) walks the **known enum values**, drops unknown keys
silently, ignores anything ≤ 0, and clamps to 1..5.

`ReviewCriterion` (`:14-32`) — wire value is the enum `.name`:

| `.name` | `label` |
| --- | --- |
| `workmanship` | جودة التنفيذ |
| `punctuality` | الالتزام بالمواعيد |
| `cleanliness` | نظافة الموقع |
| `priceAccuracy` | مطابقة السعر للعرض |

`canReviewContractor` (`:235-252`) — a pure function, tested at
`mobile-app/test/reviews_and_visits_test.dart:10-109`:

```dart
if (customerPhone.trim().isEmpty) return false;
final project = (hiredForProject ?? '').trim();
if (project.isEmpty) return false;
for (r in existingReviews)
  if (r.rateAdderPhone == customerPhone && r.projectDate == project) return false;
return true;
```

Note the profile does **not** call it — `canReview` uses the one-document
`hasReviewed` read instead, precisely because the list paginates
(`each_worker_page.dart:143-148`). The function survives as the tested statement
of the rule.

`HireRecord` (`mobile-app/lib/data/models/hire_record.dart`)

| Field | Notes |
| --- | --- |
| `contractorPhone` | also the document id |
| `serviceDate` | the **most recent** hire; display only |
| `serviceDates` | **every** project; what the rules match `projectDate` against |
| `covers(projectDate)` | `serviceDates.contains(x)` if the list is non-empty, else `serviceDate == x` |
| `latestProject` | `serviceDate` if non-empty, else `serviceDates.last` |
| `contractorName`, `projectSummary`, `hiredAt` | display |

`UserModel` reputation fields (`mobile-app/lib/data/models/company_model.dart:48-75`)

| Field | Type | Written by |
| --- | --- | --- |
| `commulativeRating` | `num?` | server only (misspelling kept on purpose) |
| `ratingCount` | `int?` | server only |
| `ratingScore` | `num?` | server only; the directory sort key; **never displayed** |
| `criteriaAvg` | `Map<String,dynamic>` | server only |
| `assessments` | `List` | legacy array, frozen |
| `stars` | `String` | very old free-text rating, still a display fallback |
| `reviewCount` (getter) | `int` | `ratingCount ?? assessments.length` |

`UserModel.toJson()` deliberately emits **none** of them
(`company_model.dart:185-189`): it used to send `commulativeRating: null`, and
the create rule denies an explicit null on a server-owned field, which would have
failed signup outright.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

### 4.1 Document shape — `users/{subjectPhone}/reviews/{raterPhone}|{projectDate}`

```jsonc
{
  "raterPhone":     "+966500000001",   // == request.auth.uid, and the first half of the id
  "rateAdderPhone": "+966500000001",   // the same value under the legacy name
  "subjectPhone":   "+966500000002",   // == the parent user document id
  "projectDate":    "2026-08-01 10:00:00.000",  // == the second half of the id
  "date":           "2026-08-20 14:31:02.114233",
  "rate":           5,                  // number, 1..5; Firestore may store 5 as an int
  "raterName":      "سعيد",             // omitted when empty
  "raterImageUrl":  "https://…",        // omitted when empty
  "body":           "عمل ممتاز",        // omitted when empty, ≤ 400 chars
  "criteria":       { "workmanship": 5, "punctuality": 4 },   // omitted when empty
  "reply":          "شكرًا لك",          // written ONLY by the subject, later
  "replyDate":      "2026-08-22 09:10:00.000"
}
```

Migration-created ids do **not** follow the composite shape: legacy rows are
`{rater}|legacy-{date}` and duplicates get `|2`, `|3`
(`backend/tools/migrate_reviews.js:1300-1307`). This is why `RateModel` carries the id
from the snapshot instead of deriving it.

### 4.2 Document shape — `users/{customerPhone}/hires/{contractorPhone}`

```jsonc
{
  "contractorPhone": "+966500000002",
  "serviceDate":     "2026-09-15 08:00:00.000",       // most recent, display only
  "serviceDates":    ["2026-08-01 10:00:00.000", "2026-09-15 08:00:00.000"],
  "contractorName":  "مقاول",
  "projectSummary":  "تأسيس…",                        // ≤ 120 chars + "..."
  "hiredAt":         "2026-09-15T08:03:11.000Z"
}
```

### 4.3 Aggregates on `users/{phone}`

`commulativeRating` (number), `ratingCount` (int), `ratingScore` (number, or
**absent**), `criteriaAvg` (map keyed by `ReviewCriterion.name`),
`ratingUpdatedAt` (ISO-8601 string).

### 4.4 Read — one page of a contractor's reviews

`ReviewsFirestore.fetchReviews` (`reviews_firestore.dart:150-164`)

```
users/{subjectPhone}/reviews
  .orderBy('date', descending: true)
  .limit(15)                                   // ReviewsFirestore.pageSize
  [.startAfterDocument(startAfter)]            // supported, NEVER USED
```

Served by the automatic single-field index; no composite index. `date` is a
string, so the ordering is lexicographic — which is chronological because
`DateTime.toString()` is zero-padded `YYYY-MM-DD HH:MM:SS.…`. **A review with no
`date` field is silently excluded by `orderBy`.**

Each doc maps through `RateModel.fromJson(doc.data(), id: doc.id)`.

### 4.5 Read — "have I already reviewed this project?"

`ReviewsFirestore.hasReviewed` (`reviews_firestore.dart:133-143`)

```
get users/{subjectPhone}/reviews/{Session.phone}|{projectDate}
```

Returns `false` without reading when there is no session or `projectDate` is
blank. One document, by known path — deliberately not a scan of the page on
screen.

### 4.6 Read — the hire

`UsersFirestore.fetchHire` (`users_firestore.dart:1057-1071`)

```
get users/{customerPhone}/hires/{contractorPhone}
```

Returns `null` when either phone is empty or the document does not exist.

### 4.7 Read — the hire's project

`UsersFirestore.fetchAskedService` (`users_firestore.dart:951-…`)

```
get users/{customerPhone}/askedServices/{serviceDate}
```

Read from the **signed-in customer's own** subtree. `null` on any failure.

### 4.8 Read — the top-rated directory

```
users
  .where('wasCustomer', '==', false)
  .orderBy('ratingScore', descending: true)
  .limit(15)
  [.startAfterDocument(cursor)]
```

Cursor key `'workers\|rating\|{service}\|{location}'` — for this query
`service` and `location` are always `null`, so the literal key is
`workers|rating|null|null` (`users_firestore.dart:236-238`). Cursor state lives
in memory on `UsersFirestore` and is reset by `reset: true`.

Composite index required and declared: `users` COLLECTION,
`wasCustomer ASC, ratingScore DESC, __name__ DESC`
(`firestore.indexes.json`).

### 4.9 Write — file a review

`ReviewsFirestore.createReview` (`reviews_firestore.dart:70-106`)

```
set users/{subjectPhone}/reviews/{uid}|{projectDate}   <- stored.toJson()
```

A plain `set`, no transaction, no read-modify-write, no dedupe loop. The id **is**
the dedupe. `permission-denied` is re-thrown as `AlreadyReviewedException`.

### 4.10 Write — the contractor's reply

`ReviewsFirestore.replyToReview` (`reviews_firestore.dart:112-124`)

```
update users/{Session.phone}/reviews/{reviewId}
  { reply: <trimmed>, replyDate: DateTime.now().toString() }
```

Note the path is built from the **session**, so a contractor can only ever reply
inside their own subtree.

### 4.11 Write — the hire index (client half)

`UsersFirestore.recordHire` (`users_firestore.dart:1039-1054`)

```
set(merge) users/{customerPhone}/hires/{contractorPhone}
  { ...hire.toJson(), serviceDates: FieldValue.arrayUnion([hire.serviceDate]) }
```

Called from `UsersCubit._recordHire`, itself called by
`approveApplicationFromCubit` (awaited) and `_backfillHires` (fire-and-forget,
owner only). **`firestore.rules.next` denies this write** (`allow write: if
false`) — it is live only while the permissive rules are deployed.

### 4.12 Write — legacy paths that no longer exist

`UsersFirestore.addRating` / `replyToRating` were **deleted**
(`users_firestore.dart:602-609`). Nothing writes `assessments` any more.
`addCommentToWorkerFromCubit` was deleted too (`user_cubit.dart:1790-1793`),
although `UsersFirestore.addCommentToWorker` (`:451-455`) still exists with no
callers. Legacy `comments` are read and rendered but never written.

### 4.13 Write — the report

```
add reports/{autoId}   { reporterPhone, reportedPhone, kind: 'review',
                         reason, details, contentId, contentSummary,
                         createdAt: ISO-8601, status: 'pending' }
```

### 4.14 Server-side reads and writes

| Where | Operation |
| --- | --- |
| `onReviewWritten` | `get users/{phone}`; aggregation `count()`+`average('rate')` over `users/{phone}/reviews` filtered `rate >= 1 && rate <= 5`; paged `orderBy('date','desc').limit(200)` up to 500 docs; transactional `set(merge)` on `users/{phone}`; `create` on `users/{phone}/notifications/review\|{reviewId}` |
| `onApplicationApproved` | `get users/{customer}/askedServices/{date}`; transactional `set(merge)` / `delete` on `users/{customer}/hires/{contractor}` |
| `deleteReview` | `delete users/{subjectPhone}/reviews/{reviewId}` |
| `deleteAccount` | paged deletes of `users/{phone}/reviews` and `users/{phone}/hires` (300/batch), then `collectionGroup('reviews').where('raterPhone','==',phone)` and `collectionGroup('hires').where('contractorPhone','==',phone)` |

`firestore.indexes.json` declares COLLECTION_GROUP single-field overrides for
`reviews.raterPhone` and `hires.contractorPhone` precisely for those two sweeps —
automatic single-field indexes are collection-scoped only.


---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

All functions are pinned to `TRIGGER_REGION = 'us-central1'`
(`backend/functions/index.js:504`); the client mirrors it as `FunctionsApi.region`
(`mobile-app/lib/data/web_services/functions_api.dart:12`) because a callable
invoked in the wrong region returns `not-found`.

### 5.1 `onReviewWritten` — Firestore trigger (`backend/functions/index.js:1702-1937`)

**Trigger:** `onDocumentWritten('users/{phone}/reviews/{reviewId}')`.
Fires on create, update **and** delete. Not callable from the client.

**Constants** it depends on (all must stay in lockstep with
`backend/tools/migrate_reviews.js`, which the file says repeatedly):

```js
RATING_PRIOR_MEAN         = 4.0    // :1498
RATING_PRIOR_WEIGHT       = 5      // :1518   (was 0 during the migration)
REVIEW_CRITERIA_SCAN_LIMIT= 500    // :1541
REVIEW_CRITERIA_PAGE      = 200    // :1542
RATE_MIN = 1, RATE_MAX = 5         // :1548-1549
REVIEW_CRITERIA = ['workmanship','punctuality','cleanliness','priceAccuracy']  // :1560
```

**The maths.**

```js
isValidScore(v)          = Number.isFinite(v) && v >= 1 && v <= 5     // :1576-1578
ratingScoreFor(avg, n)   = (avg*n + 4.0*5) / (n + 5)                  // :1581-1585
```

Worked examples straight out of the doc comment (`:1526-1531`):

| Reviews | Average | `ratingScore` |
| --- | --- | --- |
| 1 | 5.0 | 4.17 |
| 1 | 3.0 | 3.83 |
| 20 | 4.8 | 4.64 |

At weight 0 the formula reduces to the plain average bit for bit, which is why
turning the prior on is a one-number change. **`commulativeRating` — the number
the UI shows — is always the plain average; only `ratingScore` is shrunk.**

**Flow, in order:**

1. `if (!before && !after) return;`
2. `if (before && after && before.get('rate') === after.get('rate')) return;`
   — a reply-only update costs no aggregation (`:1722`). This is safe because
   the update rule confines an update to `reply`/`replyDate`.
3. `userRef.get()`. On throw: `console.error('onReviewWritten: user read failed')`
   and **return** (aggregates left stale by one review). On `!exists`:
   `console.warn('onReviewWritten: no such user')` and return — normal during
   `deleteAccount`, and writing here would `set(merge)` a deleted account back
   into existence.
4. Aggregation query:

   ```js
   reviewsRef.where('rate','>=',1).where('rate','<=',5)
             .aggregate({count: AggregateField.count(),
                         average: AggregateField.average('rate')})
   ```

   The range is `isValidScore` written as a query, and both aggregates read the
   **same filtered basis** — counting from the raw collection while averaging
   only rows that carry a numeric `rate` would divide by the wrong denominator
   (`:1745-1768`). A range on a single field needs no composite index. A numeric
   **string** would sort outside the range and be skipped by both; nothing
   writes one, because the create rule requires `rate is number`.
   On throw: log and **return** — a guessed number is worse than a stale one.
5. `finiteAverage = Number.isFinite(average) ? average : 0`. `count > 0` with a
   non-finite average logs `onReviewWritten: non-finite average, writing 0`.
6. If `count > 0`, `criteriaAveragesFor(reviewsRef, {phone, reviewId})`
   (`:1616-1683`):
   * pages `orderBy('date','desc').limit(min(200, 500-scanned))` with a
     `startAfter` cursor until 500 rows or an empty/short page;
   * for each doc, reads `criteria`; collects **unknown keys by name** into a set
     for one deduplicated `console.warn`;
   * accumulates only the four whitelisted names, skipping anything failing
     `isValidScore` — an unscored criterion is absent, never zero;
   * the row's own `rate` is **deliberately not a gate** here, to match
     `criteriaWindow` in the migration tool;
   * returns `{averages, scanned}`.
   On throw: `criteriaScanFailed = true`, log, and **fall through** — but the
   field is then **omitted from the write** rather than written as `{}`, because
   the write is a merge and `{}` would erase correct bars (`:1793-1815`).
7. The write, inside `db.runTransaction`:

   ```js
   const fresh = await tx.get(userRef);
   if (!fresh.exists) { warn('user vanished mid-recompute'); return; }
   tx.set(userRef, {
     commulativeRating: count > 0 ? finiteAverage : 0,
     ratingCount:       count,
     ratingUpdatedAt:   new Date().toISOString(),
     ratingScore:       count > 0 ? ratingScoreFor(finiteAverage, count)
                                  : FieldValue.delete(),
     ...(criteriaScanFailed ? {} : {criteriaAvg}),
   }, {merge: true});
   ```

   The existence re-check inside the transaction is what stops a recompute racing
   `deleteAccount` from resurrecting a ghost account carrying nothing but a
   rating in a world-readable directory (`:1848-1866`).
   On throw: log and return.
8. `console.log('onReviewWritten', {phone, reviewId, count, average, criteriaScanned})`.
9. Notification, only when `!before && after` (a brand-new review), and only when
   `raterPhone` is a non-empty string, `raterPhone !== phone`, and
   `Number.isFinite(rate)`:

   ```js
   users/{phone}/notifications/review|{reviewId}.create({
     type: 'newRating',
     title: 'تقييم جديد',
     body: `${actorName(review.raterName)} قام بتقييمك بـ ${rate.toFixed(1)} من 5`,
     read: false,
     createdAt: FieldValue.serverTimestamp(),   // a Timestamp, NOT an ISO string
     targetId: phone,
     targetType: 'worker',
     actorPhone: raterPhone,
   })
   ```

   `actorName` falls back to `'أحد المستخدمين'` (`:1600-1603`), mirroring
   `NotificationEvents._name`. The id is deterministic and the call is `create()`
   rather than `set()`, so an Eventarc redelivery is refused; gRPC code `6`
   (`ALREADY_EXISTS`) is logged as a success and returned on. The `createdAt`
   type matters: the inbox is `orderBy('createdAt','desc')`, Firestore orders
   across types before within one, and a string would sort above every real
   notification forever (`:1912-1923`).

**Response shape:** none — it is a trigger. Nothing the client does waits on it.

### 5.2 `onApplicationApproved` — Firestore trigger (`backend/functions/index.js:1956-2098`)

**Trigger:**
`onDocumentWritten('users/{phone}/askedServices/{serviceDate}/applications/{contractorPhone}')`.

**Guard:** `wasApproved === isApproved` → return. Only crossing the `approved`
boundary does anything, which makes every redelivery free.

**Approved branch:**

1. `get users/{customerPhone}/askedServices/{serviceDate}` for
   `excerptOf(serviceDetails)` (max 120 chars + `...`, whitespace collapsed —
   deliberately identical to `UsersCubit._excerpt`). A read failure is logged and
   tolerated: display text is worth less than the entitlement.
2. Transaction on `users/{customerPhone}/hires/{contractorPhone}`:
   * always merges `{contractorPhone, serviceDates: arrayUnion(serviceDate),
     hiredAt: ISO}` plus `contractorName`/`projectSummary` **only when non-empty**
     (an empty string would blank a summary the client already wrote);
   * adds `serviceDate: serviceDate` **only when it advances** —
     `typeof stored !== 'string' || serviceDate > stored`. Project ids are
     timestamps, so string comparison is chronological.
   * The payload is rebuilt per attempt, because a transaction retries.
3. On throw: `console.error('onApplicationApproved: hire write failed')` and
   return.

**Withdrawn branch** (transaction):

1. `if (!snap.exists) return;`
2. `dates = Array.isArray(serviceDates) ? serviceDates : (serviceDate ? [serviceDate] : [])`
   — so a client-written pre-migration record can still be withdrawn.
3. `remaining = dates.filter(d => d !== serviceDate)`; unchanged length → return.
4. `remaining.length === 0` → `tx.delete(hireRef)` (outcome `deleted`). An empty
   `serviceDates` is not the same as no hire: the profile would still find a
   document and offer a review for a job that no longer exists.
5. Otherwise `set(merge)` `{serviceDates: arrayRemove(serviceDate),
   serviceDate: remaining.slice().sort()[remaining.length-1]}` (outcome
   `removed`).

### 5.3 `deleteReview` — callable (`backend/functions/index.js:2112-2155`)

**Request:** `{ subjectPhone: string, reviewId: string }`.

**Auth and validation, in order:**

| Check | Error thrown |
| --- | --- |
| `request.auth.uid` present | `HttpsError('unauthenticated', 'sign-in required')` |
| `MODERATOR_PHONES.includes(uid)` | `HttpsError('permission-denied', 'moderators only')` + `console.warn('deleteReview: refused')` |
| both ids non-empty after trim | `HttpsError('invalid-argument', 'subjectPhone and reviewId are required')` |
| neither contains `/` | `HttpsError('invalid-argument', 'ids may not contain a slash')` |
| the delete itself | `HttpsError('internal', 'delete failed')` |

`MODERATOR_PHONES = ['+966559020008', '+966539783865']`
(`backend/functions/index.js:73`). **Three lists must stay in sync**: this one,
`Moderators.phones` (`mobile-app/lib/data.dart:531-534`), and `isModerator()` in
`firestore.rules.next`.

**Response:** `{ deleted: true }`.

**Side effect:** the delete fires `onReviewWritten`, which recomputes the
subject's aggregates. `deleteReview` never touches them itself, which is exactly
what stops the two disagreeing.

**No Dart caller exists.**

### 5.4 `deleteAccount` — callable (`backend/functions/index.js:2263-2392`)

Not a reviews feature, but it is the only route by which a review is removed
other than `deleteReview`.

**Request:** none (the uid is the only input).
**Response:** `{ done: boolean, deleted: number }` — resumable; the client loops
up to 25 rounds (`functions_api.dart:32-44`) and throws
`StateError('deleteAccount never finished after 25 rounds')` if it never
finishes.

`ACCOUNT_SUBCOLLECTIONS` includes `hires` and `reviews`
(`backend/functions/index.js:2157-2176`) — both are things no client can delete under
`firestore.rules.next`. The two collection-group sweeps run **after** the subtree
is gone and therefore return a partial result on failure instead of throwing
(`:2299-2350`).

### 5.5 The client never calls a function for reviews

`FunctionsApi` exposes exactly one method, `deleteAccount`
(`functions_api.dart:32`). Everything in the review flow is a direct Firestore
write plus a trigger. There is no `notifyRated` callable any more — the client
call was removed precisely because the trigger now writes the inbox row
(`user_cubit.dart:198-201`).

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Composer — client-side (`review_widgets.dart:560-592`)

Checked in this order; the first failure shows a **local `SnackBar`**
(`duration: 2 s`, `content` right-aligned) and returns:

| Condition | Message |
| --- | --- |
| `_overall < 1` | `اختر عدد النجوم أولًا` |
| `!_sworn` | `برجاء الموافقة على الإقرار` |
| `body.trim().length > 400` | `التقييم أطول من 400 حرف` |

The third is unreachable through the UI because the `TextField` already has
`maxLength: kMaxReviewBodyChars` (400), which hard-stops input and draws a
counter. It is kept as a paste/IME backstop.

The snack is deliberately a `ScaffoldMessenger` snack rather than the app's
global toast: the sheet is pushed above everything and the toast renders behind
it (`review_widgets.dart:594-603`).

### 6.2 Composer preconditions — profile (`each_worker_page.dart:822-845`)

Shown as **global toasts** (`showAlertToast`: red `Colors.redAccent`, top,
4 seconds, `20.w` horizontal margin — `mobile-app/lib/shared.dart:100-107`):

| Condition | Message |
| --- | --- |
| `!canAssess \|\| currentUser == null` | `التقييم متاح للعملاء فقط` |
| no hire, or `latestProject` empty | `التقييم متاح بعد قبولك عرض هذا المقاول على أحد مشاريعك` |
| `hasReviewedThisProject` | `سبق أن قيّمت هذا المقاول على هذا المشروع` |
| `hireAwaitingCompletion` | `التقييم متاح بعد تأكيد إنجاز المشروع من صفحة الطلب` |

### 6.3 Write outcomes — profile

| Outcome | Surface | Message |
| --- | --- | --- |
| `AlreadyReviewedException` | toast (red) | `سبق أن قيّمت هذا المقاول على هذا المشروع` |
| any other throw | toast (red) | `تعذر إضافة التقييم، حاول مرة أخرى` |
| success | toast (green, `showDoneToast`, 4 s, top) | `شكرًا على تقييمك` |
| reply failed | toast (red) | `تعذر نشر الرد، حاول مرة أخرى` |
| reply succeeded | toast (green) | `تم نشر ردك` |

### 6.4 Write outcomes — completed-project card (`applications_section.dart`)

Same three review messages, delivered as **`SnackBar`s** (default duration), plus
`تعذر تأكيد الإنجاز، حاول مرة أخرى` for a failed completion.

### 6.5 Write outcomes — payment plan

Success: `showDoneToast('شكرا على تقييمك')` (`project_plan_page.dart:218`) —
note the missing comma versus §6.3. Failure: no toast; the error lands in
`ProjectPlanReady.actionError` and is rendered by the page's error banner.

### 6.6 Reply sheet

Empty or whitespace-only text: **the button does nothing at all** — no message,
no pop (`review_widgets.dart:919-921`). Length is capped at 300 by `maxLength`.

### 6.7 Non-UI validation

`ReviewsFirestore.createReview` throws, not toasts, for two programmer errors:

* `StateError('Writing a review requires a Firebase session.')`
* `StateError('A review must name the project it is about.')`

Both surface to the user as the generic `تعذر إضافة التقييم، حاول مرة أخرى`.

### 6.8 Server-enforced validation (`firestore.rules.next:476-528`)

A `create` on `users/{phone}/reviews/{reviewId}` requires **all** of:

```
signedIn()
request.auth.uid != phone                       // no self-review
sizeOk()                                        // document size cap
looksLikePhone(phone)
reviewId == request.auth.uid + '|' + request.resource.data.projectDate
projectDate is string, 1..40 chars, no '/'      // projectDateOk()
raterPhone   == request.auth.uid
subjectPhone == phone
rate is number && rate >= 1 && rate <= 5
date          is string, ≤ 40
body          is string, ≤ 400
raterName     is string, ≤ 120
raterImageUrl is string, ≤ 800
criteria absent, or a map with ≤ 8 entries
'reply' NOT in the data
'replyDate' NOT in the data
hiredTogether(phone)                            // two get()s, see §8
```

An `update` requires:

```
isOwner(phone)                                  // only the reviewed party
sizeOk()
'reply' NOT already in resource.data            // singular: one answer, ever
affectedKeys().hasOnly(['reply','replyDate'])
reply is string, 1..300 chars
replyDate is string, ≤ 40
```

`allow delete: if false` — for the author, the subject, and a moderator alike.

`allow read: if true`.

### 6.9 What the *deployed* rules enforce today

`firestore.rules` (the permissive file that `firebase.json` actually names) has
**no `match /users/{phone}/reviews/{reviewId}` block at all** — see the
`match /` inventory of that file. Anything not matched falls to the terminal
`match /{document=**} { allow read, write: if false; }`
(`firestore.rules:925-927`). Taken at face value, the reviews subcollection is
denied to every client under the deployed file, which would make
`loadReviews()` fall back to the legacy array on every profile and every review
write fail as `AlreadyReviewedException`. Flagged as an open question in §10 —
the repo file may not be what is live in the project.

What the deployed file **does** enforce for this area:

* `assessmentsNeverShrink()` (`firestore.rules:195-215`) — the legacy array may
  be absent from the write, carried through unchanged, or grow by **at most one
  element**, capped at 2000 elements. It cannot shrink and cannot be replaced
  wholesale.
* `match /users/{phone}/hires/{contractorPhone}` is world-readable and
  world-writable subject to shape checks (`:334-346`) — the forgeable version
  that `.next` closes.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Motion tokens (`mobile-app/lib/styles/motion.dart:13-48`):

| Token | Value |
| --- | --- |
| `AppMotion.fast` | 140 ms |
| `AppMotion.medium` | 260 ms |
| `AppMotion.slow` | 340 ms |
| `AppMotion.deliberate` | 520 ms |
| `AppMotion.enter` | `Curves.easeOutCubic` |
| `AppMotion.exit` | `Curves.easeInCubic` |
| `AppMotion.stagger` | 55 ms |
| `AppMotion.maxStaggerIndex` | 6 |

`reduceMotion(context)` is `MediaQuery.disableAnimationsOf(context)`
(`animations.dart:12`, `motion.dart:54-55`). **Every animation below returns its
child unanimated when it is true.**

| # | Trigger | Widget | Property | Duration | Curve |
| --- | --- | --- | --- | --- | --- |
| 1 | Profile builds | `EntranceAnimation` on sections 1–4 of the `ListView` (the header, index 0, is excluded) | `opacity` 0→1 **and** `translateY` 14→0 px (`horizontal: false`) | `260 + min(index,6)*55` ms. The reviews card is index 3 → **425 ms** total with a **165 ms** delay | `Interval(delay/total, 1, easeOutCubic)` |
| 2 | Profile header builds | `AnimatedCount` on the التقييم stat | the rendered number, 0 → rating, printed to 1 dp | **520 ms** (`AppMotion.deliberate`) | `easeOutCubic` |
| 3 | Same | `AnimatedCount` on أعمال منجزة (0 dp) and on سعر الساعة **only when `double.tryParse` succeeds** | same | 520 ms | `easeOutCubic` |
| 4 | Star tapped in `StarInput` | `InkResponse` with `radius: glyph * 0.7` | Material ink ripple | Flutter default | Flutter default |
| 5 | Star tapped | icon swap `star_border_rounded` ⇄ `star_rounded` and colour `#E0E0E0` ⇄ `#E8A33D` | **not animated** — a plain rebuild | 0 | — |
| 6 | Criteria bar renders | `FractionallySizedBox(widthFactor: avg/5)` inside a `ClipRRect(radius 4.r)`, `6.h` tall, gold on white | **not animated** — a static determinate bar | 0 | — |
| 7 | Composer / reply sheet opens | `showModalBottomSheet(isScrollControlled: true, backgroundColor: transparent)` | slide up + scrim fade | Flutter framework default (not set in this repo) | framework default |
| 8 | Keyboard opens under a sheet | `Padding(bottom: MediaQuery.viewInsets.bottom)` | bottom padding | driven by the platform's keyboard animation | platform |
| 9 | Card pressed (`PressableCard`, used by the rated-workers carousel) | `AnimatedScale` + `AnimatedOpacity` | `scale` 1→0.97, `opacity` 1→0.92 | **140 ms** each | `easeOutCubic` (scale); default (opacity) |
| 10 | Toast shown | `flutter_styled_toast` `showToast` | fade/slide at the top of the screen | visible **4000 ms** | library default |
| 11 | Composer validation snack | `ScaffoldMessenger.showSnackBar` | slide up | visible **2000 ms** | framework default |
| 12 | Completion button pressed | icon slot swaps to `CircularProgressIndicator(strokeWidth: 2, 15.r)` | indeterminate spin | continuous | — |
| 13 | Plan rating in flight | stars replaced by `CircularProgressIndicator(strokeWidth: 2, 20.r)` | indeterminate spin | continuous | — |
| 14 | A review is filed | `reviews = [stored, ...reviews]` | **no insertion animation** — the list is a plain `Column`, it just rebuilds one row longer | 0 | — |
| 15 | A reply is published | the `RateModel` is mutated in place and `setState(() {})` | **no animation** — the reply block appears | 0 | — |
| 16 | Page push into `EachWorkerPage` | the app's shared-axis route (`motion.dart`), RTL-aware, falling back to a plain fade under reduced motion | slide along the reading axis + fade | see `motion.dart` | — |

**Half-star rendering is a pure function of the value, not an animation**
(`review_widgets.dart:36-45`):

```
glyph(i) = rating >= i+0.75 ? star
         : rating >= i+0.25 ? star_half
         : star_border
colour(i)= rating >= i+0.25 ? #E8A33D : (emptyColor ?? #E0E0E0)
```

Worked through: 4.6 → the fifth star has `i = 4`, `4.6 >= 4.75` is false but
`4.6 >= 4.25` is true, so it is a **gold half star**. 4.2 → `4.2 >= 4.25` is
false, so the fifth star is a **grey outline** and the display reads as four
stars. The thresholds are 0.25 and 0.75 of a star, not 0.5, so the glyph rounds
to the nearer half.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 Identity

The uid **is** the phone number, in `+9665…` form, minted by the `verifyOtp`
callable as a Firebase custom token and exchanged in `Session.signIn`
(`mobile-app/lib/data/web_services/users_firestore/session.dart:15-41`).
`Session.phone` is `FirebaseAuth.instance.currentUser?.uid`, which is the same
value a rule sees as `request.auth.uid`.

Three different notions of "me" coexist in this codebase and **they are not
interchangeable**:

| Source | Value | Used by |
| --- | --- | --- |
| `Session.phone` | the Firebase uid | every write in `ReviewsFirestore` |
| `UsersCubit.phone` | `Session.phone`, falling back to the SharedPreferences phone for guests (`user_cubit.dart:72-76`) | `loadHire`, `loadHireProject` |
| `userPhone` (global, `main.dart:290-297`) | the SharedPreferences phone | `ModerationMenu._isMine` — i.e. whether the report menu hides itself |

`REVIEWS_MIGRATION.md` records that `UsersCubit.phone` used to read
SharedPreferences only, and that a stale session then produced a silent
`permission-denied` on the one action the feature exists for.

### 8.2 Read

Everything in this area is **world-readable except the hire index**:

| Path | `.next` | deployed |
| --- | --- | --- |
| `users/{phone}` (the aggregates) | `allow read: if true` | public |
| `users/{phone}/reviews/{id}` | `allow read: if true` | **no rule → denied** (see §6.9) |
| `users/{phone}/hires/{contractor}` | `isOwner(phone) \|\| isOwner(contractorPhone)` | `allow read: if true` |

Guests read reviews. That is intentional — reviews were array elements on a
world-readable user document before this, and hiding them would change what the
directory is for.

### 8.3 Act

| Action | Who | Enforced by |
| --- | --- | --- |
| Read reviews | anyone, guests included | rules `allow read: if true` |
| Write a review | a signed-in account that is **not** the subject, holds a hire covering exactly this `projectDate`, and has not already written one for it | UI: `canReview`; DB: `reviewIdIsMine` + `hiredTogether` + create-only |
| Choose the `projectDate` | nobody — it is `hire.latestProject` or `askedService.date`, never user input | UI |
| Reply to a review | only `isOwner(phone)` — the reviewed party, once | rules `allow update` |
| Edit a review | **nobody**, including its author | `affectedKeys().hasOnly(['reply','replyDate'])` + `isOwner(phone)` |
| Delete a review | **nobody from a client**; only the Admin SDK | `allow delete: if false` |
| Delete a review as a moderator | the two hardcoded phones, via `deleteReview` | `MODERATOR_PHONES` |
| Write `commulativeRating` / `ratingCount` / `ratingScore` / `criteriaAvg` / `ratingUpdatedAt` | **nobody from a client** | `serverOwnedOnCreate` / `serverOwnedOnUpdate` (`firestore.rules.next:339-386`) |
| Write a hire record | **nobody from a client** under `.next`; anybody under the deployed rules | `match /hires/{c} { allow write: if false }` |
| Report a review | anyone, guests included (`reporterPhone` is then empty) | `reports` create rule |

### 8.4 How authorship is proved without `split()`

`firestore.rules.next:226-229`:

```
function reviewIdIsMine(reviewId) {
  return reviewId == request.auth.uid + '|' + request.resource.data.projectDate;
}
```

The rule **builds** the id it expects and compares. No rule in the repo uses
`split()`. Two consequences fall out for free:

* **Authorship** is unforgeable: you cannot write a document whose id you cannot
  construct from your own uid.
* **One review per project** is enforced by the database, because `allow create`
  is only evaluated when the document does not exist. A second review of the same
  project is an *update*, and the update rule refuses everything but a reply.
  This is `canReviewContractor`, finally enforced by the database instead of by
  a button (`firestore.rules.next:218-225`).

`projectDateOk()` (`:231-238`) bounds the `projectDate` to 1..40 characters and
**refuses a `/`**, because the id is built by concatenation and a slash would
silently address a different subcollection.

### 8.5 How eligibility is proved

`firestore.rules.next:256-273`:

```
function hireCovers(hire) {
  return hire != null
      && hire.data.serviceDates is list
      && request.resource.data.projectDate in hire.data.serviceDates;
}
function hiredTogether(subject) {
  return hireCovers(get(/…/users/$(request.auth.uid)/hires/$(subject)))
      || hireCovers(get(/…/users/$(subject)/hires/$(request.auth.uid)));
}
```

Two `get()`s at worst, ordered so the common case (a customer reviewing a
contractor) short-circuits on the first. The second direction exists for the
contractor-rates-customer leg the payment plan files: the index always lives
under the *customer*, keyed by the *contractor*, so the reverse lookup is the
mirror path. `get()` on a missing document returns `null`, so this **fails
closed**.

`serviceDates` being a **list** rather than a scalar is the load-bearing
correction (`REVIEWS_MIGRATION.md`, "The hire index carries a *list*"): keyed by
contractor, a re-hire would otherwise overwrite the first project and deny that
review forever.

### 8.6 Why no client may write a hire

Under `isOwner(phone)` the customer owns `users/{customer}/hires/**`. A
client-written hire is therefore a customer **forging unlimited entitlements to
review anyone in the directory by inventing project dates** — it would defeat the
whole gate while appearing to work. `onApplicationApproved` writes it from the
approval, a fact the customer cannot author
(`firestore.rules.next:436-459`). The client's `recordHire` is live only while
the permissive rules are deployed and is scheduled for removal.

### 8.7 Rules coverage that exists as tests

`backend/rules-tests/reviews.test.js` (27 cases, run with
`npm --prefix rules-tests run test:reviews` against the emulator on
`127.0.0.1:8085`) pins, among others:

* `a customer who hired them may review, once per project` — create succeeds, a
  second `set` on the same id fails, a create for a *second* project succeeds;
* `somebody who never hired them cannot review`;
* `a review cannot be filed under another person's name`;
* `a review cannot name a project the hire does not cover`;
* `nobody reviews themselves, and nobody writes their own praise` (a `reply` in
  a create is refused);
* `a rating outside one to five is refused` (0 and 6);
* `reviews stay world-readable` (unauthenticated `get` succeeds);
* `the reviewed contractor answers once, and only the reply` (a second update
  fails);
* `a reply cannot smuggle an edit to the review itself`;
* `a review is permanent — for its author, its subject and a moderator` (all
  three deletes fail);
* `no account can write its own reputation`;
* `NO client may write a hire — not even the customer who owns the subtree`;
* `the hire index is readable only by the two parties`.

---

## 9. Edge cases, races and guards

1. **The composer is offered before the hire lookup returns.** Guarded: the
   action slot renders **nothing** until `hireChecked` is true
   (`each_worker_page.dart:734`). "A button that appears and then disappears half
   a second later reads as a bug, and one that appears and then refuses the write
   reads as a worse one."

2. **A customer's own earlier review is off-page.** The "already reviewed" check
   is a single document `get` by known path, never a scan of `reviews`
   (`reviews_firestore.dart:126-143`). Scanning the first 15 would offer a review
   the database then refuses.

3. **Criteria averaged over one page.** `ReviewCriteriaSummary` prefers the
   served `criteriaAvg`; the page-average fallback exists only for accounts the
   backfill has not reached (`review_widgets.dart:394-434`). Averaging the page
   would report the newest fifteen as if they were all of them.

4. **The heading counting the page.** `reviewCount` prefers `ratingCount`
   (`company_model.dart:75`), so a contractor with forty reviews does not read
   "التقييمات (15)".

5. **A full served page losing to a longer frozen array.** The
   `served.length >= pageSize` clause in `loadReviews`
   (`each_worker_page.dart:296-299`) exists because the length comparison alone
   picked the legacy array forever on profiles with more than 15 legacy rows —
   hiding every review filed through the completion prompt and every contractor
   reply, since both live only in the subcollection.

6. **A derived document id.** `RateModel` carries `_id` from the snapshot;
   deriving `'{rater}|{projectDate}'` would address a non-existent document for
   every migrated row (`{rater}|legacy-{date}`, `…|2`) and the reply would fail
   with `not-found` — which is not even the error the UI watches for
   (`rate__model.dart:76-93`).

7. **Two review doors writing two records.** The profile composer and the
   completion card write **the same document id**, so the second is refused as
   `AlreadyReviewedException`. The payment-plan path catches and swallows that
   exception on purpose and still sets the plan's flag, so the prompt stops
   asking (`project_plan_cubit.dart:395-400`).

8. **Double notification on a new review.** The client's `notifyRated` call was
   removed; only the trigger writes the inbox row, at
   `notifications/review|{reviewId}`, with `create()` so a replay is refused.
   A client auto-id could never have collided with it — "two rows, two pushes,
   one review" (`each_worker_page.dart:891-895`, `backend/functions/index.js:1889-1896`).

9. **Eventarc at-least-once delivery.** `onReviewWritten` **recomputes from
   scratch** every time rather than incrementing, precisely because a replay
   would double-count and a lost event would under-count, and nothing in the
   system could tell (`backend/functions/index.js:1685-1700`).

10. **A reply triggering an aggregation.** Short-circuited by
    `before.get('rate') === after.get('rate')` (`:1722`). Safe only because the
    update rule confines an update to `reply`/`replyDate`.

11. **A recompute racing account deletion.** Two guards: the pre-read
    `!userSnap.exists` return, and the transactional `tx.get(userRef)` re-check.
    Without the second, `set(merge)` would **create** the user document and
    resurrect a deleted account as a rating-only ghost row in a world-readable
    directory (`:1848-1866`).

12. **A failed criteria scan erasing the bars.** `criteriaAvg` is **omitted**
    from the merge rather than written as `{}` (`:1793-1815`).

13. **`NaN` in `commulativeRating`.** It has genuinely been in this database —
    the old client divided a sum by a count derived from the same array, and an
    empty array gave `0/0`. `NaN` reached the profile as a `RatingBar` value and
    crashed the widget. Now: `asNullableNum` maps a non-finite stored value to
    `0` while keeping `null` meaning "not rated"
    (`json_parsing.dart:51-62`), and the trigger writes
    `Number.isFinite(average) ? average : 0`.

14. **The zero-review shape.** `ratingScore` is **deleted**, not written as `0`.
    Writing `0` would put every account into the top-rated feed showing no stars,
    rather than removing them from it (`backend/functions/index.js:1817-1846`). The
    backfill writes the identical shape; the two must never drift.

15. **Count and average over different bases.** Both aggregates read
    `where('rate','>=',1).where('rate','<=',5)`. `count()` alone would count a
    row whose `rate` is missing while `average()` skipped it, and the profile
    would read low forever with nothing to show why (`:1745-1757`).

16. **Rows with no `date` field.** `orderBy('date')` excludes them, so such a row
    contributes to `ratingCount` and `commulativeRating` (no `orderBy` on the
    aggregation) but **not** to `criteriaAvg`, and it is invisible in the
    client's `fetchReviews` list too. The migration writes `date` on every row it
    creates so that set stays empty (`:1608-1615`,
    `backend/tools/migrate_reviews.js:1490-1516`).

17. **Clamping disagreements.** Nothing clamps. A stray `7` is skipped by the
    count **and** the average on both the trigger and the migration side. Clamping
    on one side while dropping on the other would move a contractor's average by
    an amount that depends on which writer touched the document last
    (`backend/functions/index.js:1568-1578`).

18. **Re-hiring the same contractor.** `serviceDates` accumulates via
    `arrayUnion` on both the client and the server path, so the right to review
    the earlier job survives being hired again.

19. **Approvals arriving out of project order.** The display pointer
    `serviceDate` is **only ever advanced** (`serviceDate > stored`), so
    accepting an offer on an older project after a newer one does not drag the
    named job backwards (`backend/functions/index.js:2013-2031`).

20. **A withdrawn approval leaving an entitlement.** `onApplicationApproved`
    handles both directions; an emptied `serviceDates` **deletes** the hire
    document, because an empty list would still leave the profile finding a
    document and offering a review for a job that no longer exists
    (`:2069-2079`).

21. **Double-tapping "تم إنجاز المشروع".** `_completing` disables the button and
    swaps the icon for a spinner (`applications_section.dart:669-676`).

22. **Double-tapping the plan's stars.** `saving` is emitted before the write and
    the card swaps the stars for a spinner (`plan_widgets.dart:602-612`). There is
    **no equivalent guard on the review composer's submit button** — see §10.

23. **A stale `currentUserModel`.** `EachWorkerPage` re-latches it at the top of
    every `build` (`each_worker_page.dart:367`), because it arrives
    asynchronously after sign-in and the old code left it null for the life of the
    page. `ApplicationsSection` goes further and subscribes to the cubit's stream
    until it arrives (`applications_section.dart:139-161`).

24. **`loadHire` runs for contractors too.** Deliberately: whether this account is
    a customer is decided by `currentUserModel`, which is routinely still null at
    that moment. Reading it costs one miss and keeps the gate off a race
    (`each_worker_page.dart:166-171`).

25. **A `/` in an id.** Both `projectDateOk()` in the rules and `deleteReview` in
    the functions refuse it, because both build a path by concatenation.

26. **Blocked users are not filtered out of the review list.** Named as a known
    hole in `REVIEWS_MIGRATION.md` ("Still open"): `BlockedUsers` filters the
    directory feeds but nothing filters `reviews`.

27. **The plan's star row used to be reversed.** Under an RTL `Directionality`,
    `child[0]` is already the rightmost slot; a descending loop double-reversed
    it, so "one tap on the *best* end filed a permanent, unretractable 1★"
    (`plan_widgets.dart:617-624`). The loop is now ascending, exactly like
    `StarInput`.

28. **`_recordHire` is awaited, `_backfillHires` is not.** "A hire nobody
    recorded is a review the customer will later be refused for no visible
    reason" (`user_cubit.dart:1582-1584`).

29. **The reply notification.** Skipped when the reviewer phone is empty (a
    legacy row) or equals the contractor's own phone, and fire-and-forget: the
    reply is already published and a failed notice must not report the reply as
    failed (`each_worker_page.dart:929-947`).

30. **Reporting your own review.** `ModerationMenu` hides itself when
    `authorPhone == userPhone`. Because `userPhone` is the SharedPreferences
    phone rather than `Session.phone`, a signed-out-but-cached device would show
    the menu on its own content — cosmetic only.

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Direct ports (no change in behaviour)

* **The document model.** `users/{subject}/reviews/{rater}|{projectDate}` and the
  aggregates on `users/{phone}` port verbatim. The Firebase Web SDK (v9 modular)
  supports `getCountFromServer` / `getAggregateFromServer` with `average()`, so
  even a hypothetical browser-side recompute is expressible — but do **not** move
  the recompute client-side; the whole security model is that only the Admin SDK
  writes those four fields.
* **The maths.** `ratingScoreFor(avg, n) = (avg*n + 20) / (n + 5)` and the
  1..5 validity window are pure functions; port them as shared TypeScript and
  keep them in one module that both the Next.js code and any future function
  import, so the Dart/Node duplication this repo warns about repeatedly does not
  reappear as a JS/TS duplication.
* **The star glyph function.** The 0.25/0.75 thresholds are a five-line pure
  function.
* **Arabic copy.** Every string in §6 is UTF-8 and ports as-is.

### 10.2 Things with no browser equivalent

| Flutter | Browser |
| --- | --- |
| `showModalBottomSheet(isScrollControlled: true)` | there is no OS sheet. Build a bottom sheet component: fixed-position panel, `transform: translateY(100%) → 0`, `border-radius: 20px 20px 0 0`, a scrim, focus trap, `Escape` to dismiss, and `aria-modal="true"`. On desktop widths a centred dialog reads better than a sheet glued to the bottom of a 1440px viewport. |
| `MediaQuery.viewInsets.bottom` (keyboard inset) | no equivalent. Mobile browsers scroll the focused input into view themselves; use `dvh` units and `scroll-margin-block-end` instead. The desktop case does not exist. |
| `flutter_styled_toast` top toasts, 4 s | a toast/snackbar component; put it top-centre with `role="status"` (green) / `role="alert"` (red) so screen readers announce it. |
| `ScaffoldMessenger` snack inside a sheet | the reason the composer uses a *local* snack is that the global toast renders **behind** the sheet. In the DOM this is a `z-index` question, so one toast system can serve both — but keep the validation message inside the sheet's own layout, next to the control that failed, which is better than either. |
| `ScreenUtil` `.r` / `.w` / `.h` units | these are "design-pixel × device scale". Treat `13.r` as ~13 px at the 1× design width and use `rem`/`clamp()`. Do not port them literally. |
| `InkResponse` ripple | a `:active`/`:focus-visible` state. |
| `AnimatedCount` | `requestAnimationFrame` or a spring library; honour `prefers-reduced-motion`. |
| `EntranceAnimation` stagger | CSS `animation-delay: calc(min(var(--i), 6) * 55ms)` on an opacity+translateY keyframe, wrapped in `@media (prefers-reduced-motion: no-preference)`. |

### 10.3 Things that must be rebuilt differently

1. **The review list must paginate.** Today the profile fetches 15 and renders 6,
   with no route to the rest. On the web this is indefensible on a page whose
   whole job is "what did people say?". `fetchReviews` already accepts a
   `startAfter` cursor; wire a "عرض المزيد" button (or infinite scroll) to it and
   keep `orderBy('date','desc').limit(15)`. Nothing in the rules or the indexes
   has to change.

2. **The three-read hire lookup should become one server call.** The profile
   currently issues up to three sequential round trips before it can decide
   whether to draw a button (`hires` → `reviews/{id}` → `askedServices/{id}`).
   In a Next.js server component, resolve all three server-side in one pass and
   ship the page with the button already in its final state — which also removes
   edge case #1 (the flash) entirely.

3. **Server components change who reads what.** Reviews are world-readable, so a
   contractor profile can be fully server-rendered and cached. The **hire index
   is not** — under `.next` it is readable only by the two parties — so the
   eligibility decision must run either in the user's own authenticated context
   or behind an authenticated route handler with the Admin SDK. Do not attempt to
   read `hires` from an unauthenticated server render.

4. **`getEachWorkerDataFromCubit` inconsistency.** Half the mobile entry points
   hand `EachWorkerPage` a stale `UserModel` from a list. On the web, a profile
   route (`/contractor/[phone]`) always fetches the document, so the aggregates
   are always current. This silently fixes a mobile bug where a just-filed review
   left the header showing the old average.

5. **The optimistic `ratingCount += 1`.** Keep it (it is the only immediate
   feedback), but on the web prefer a revalidation: after the write, revalidate
   the profile route so the server-computed `commulativeRating` catches up within
   a second or two instead of "next time you open the page".

6. **Dead code not to port:** `setWorkerRating()` and the `workerRate` field
   (§3.1); `UsersFirestore.addCommentToWorker` (no callers);
   `canReviewContractor` as a runtime gate (keep it as a shared predicate/test,
   but the real check is the `hasReviewed` document read).

7. **Double-submit on the composer.** The submit button has no busy state — the
   sheet pops immediately and the write happens on the page behind it, so a fast
   double tap cannot fire twice in practice. In a web form the button and the
   request live in the same component, so **add an explicit `pending` state**;
   without it, two identical `setDoc` calls race and the second silently
   overwrites the first (both are `set`, not `create`, on the client).

8. **`Session.phone` vs the cached phone.** In a browser, use exactly one source
   of truth — the Firebase Auth user — for every review write, every path
   segment, and the "is this mine?" test in the report menu. The three-way split
   in §8.1 is a mobile accident, not a design.

9. **`DateTime.now().toString()` as a stored string.** Dart's format is
   `2026-09-02 14:31:02.114233` (space-separated, microseconds). The list sorts
   on it lexicographically. JavaScript's `new Date().toISOString()` produces
   `2026-09-02T14:31:02.114Z`, which sorts **above** every Dart-written string
   (`T` > ` `), so a web-written review would jump to the top of every profile
   regardless of age. **Write `date` in exactly the Dart shape**, or migrate every
   existing row — the first is far cheaper. The same applies to `replyDate` and
   `hiredAt` if you keep writing them from the client.

10. **The `|` in the document id** is legal in a Firestore path segment but must
    be percent-encoded if it ever appears in a URL. Never expose the review id in
    a route.

11. **RTL.** Everything here is RTL. Use logical CSS properties
    (`padding-inline-start`, `border-inline-start`) so the reply block's 2.5px
    accent bar lands on the correct side, and set `dir="ltr"` on the numeric
    score spans exactly where the Flutter code sets `textDirection:
    TextDirection.ltr` (`review_widgets.dart:173`, `:322`, `:492`) — otherwise
    "4.5" renders as "5.4" beside Arabic text.

12. **The report flow's optional block.** Two sequential modals (report sheet →
    "also block?" confirm) is a mobile pattern. On the web, a single dialog with a
    "و احظر هذا الحساب أيضًا" checkbox is fewer steps and keeps Apple's
    requirement that the two be independent.

13. **No moderator UI for deleting a review exists to port.** If the web app is to
    honour the 24-hour removal commitment in `APP_STORE_REVIEW_NOTES.md`, a
    moderator surface must be **built**: a route that calls the `deleteReview`
    callable with `{subjectPhone, reviewId}`, gated on the caller's uid being in
    the moderator list. The reports queue already carries `contentId` (the review
    id) and `reportedPhone` (the rater) — but note that **`reportedPhone` is the
    rater, not the subject**, so the queue does not currently carry the
    `subjectPhone` the callable needs. Either add it to the report payload or
    resolve it from the review id's prefix. This is a real gap, not a port.

14. **Push notifications.** The `newRating` and `reviewReplied` inbox rows are
    written server-side and fanned out to FCM. On the web, FCM works through a
    service worker with the Notifications API and requires an explicit permission
    prompt; the in-app inbox row is the part that must keep working regardless.

15. **Offline/cache.** The mobile app leans hard on Firestore's local persistence.
    The web SDK's `persistentLocalCache` exists but is single-tab by default;
    with server rendering you generally want the opposite — fetch on the server,
    cache at the CDN, and skip client persistence for read-only surfaces.

### 10.4 Open questions

1. **Are the reviews rules actually deployed?** `firestore.rules` — the file
   `firebase.json` names — has no `match /users/{phone}/reviews/{reviewId}` block,
   and ends in a deny-all `match /{document=**}`. Read literally, every review
   read and write from a client is denied today. `REVIEWS_MIGRATION.md` says step
   9 (`git mv firestore.rules.next firestore.rules`) has not been done. I could
   not verify what is live in the Firebase project. **Resolve this before
   building anything against the subcollection.**
2. **Which build is live.** The runbook's status table says "Nothing deployed"
   for steps 2-11 while the 2026-08-31 addendum describes steps 1-9 as having been
   executed. The two disagree; I did not resolve which is current.
3. **`stars`** (the free-text legacy rating on `UserModel`) is still a display
   fallback in `ContractorCard`, `ReputationBadge` and `_parsedRating`. I did not
   find where it is written, or whether any live document still carries it.
4. **Legacy `comments`.** They are read and rendered under the same heading as
   reviews, and `UsersFirestore.addCommentToWorker` still exists — but no caller
   does. I did not verify whether any live document still has a non-empty
   `comments` array.
5. **`ReviewsFirestore.hasReviewed` under `.next`.** It reads a document by known
   path in another user's subtree; `allow read: if true` covers it. Confirmed in
   the rules text, not against a live project.
6. **Modal bottom sheet timings.** Flutter's default enter/exit durations for
   `showModalBottomSheet` are framework constants and are **not** set anywhere in
   this repo, so I have not asserted numbers for them in §7.
7. **`toast` library internals.** `flutter_styled_toast`'s own fade/slide
   durations are library defaults; only the 4-second visible duration is set in
   `shared.dart`.
8. **Whether `criteriaAvg` is ever non-empty in production.** The 2026-08-31
   addendum says every pre-gate review was deleted and every subject's aggregates
   recomputed to zero, so at that moment `criteriaAvg` was `{}` everywhere. I did
   not check the live database.
9. **Blocked-user filtering of reviews** is listed as open in the runbook; there
   is no code for it to port, and whether the web app should add it is a product
   decision.
