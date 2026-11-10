# Service requests and offers

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/`, the Cloud Functions at
`backend/functions/index.js`, and `firestore.rules` / `firestore.rules.next` /
`firestore.indexes.json` at the repo root. Every claim below is traceable to a
file:line quoted inline. Anything not verified is in §11 (open questions), not
asserted here.

Vocabulary used throughout, matching the code:

| Code term | Arabic in UI | Meaning |
|---|---|---|
| `AskedService` | طلب / مشروع | a customer's published service request |
| `ServiceApplication` | عرض / عرض سعر | one contractor's offer on one request |
| `MyOffer` | عروضي | an application plus the path it was found at |
| `HireRecord` | — | the index that entitles a customer to review |
| `wasCustomer` | — | `true` = customer account, `false` = contractor account |

Two colour constants underpin everything (`lib/styles/my_style.dart:6-7`):

```
MyStyles.c1 = rgb(187, 222, 192)  = #BBDEC0   → AppTheme.tint
MyStyles.c2 = rgb(48, 101, 67)    = #306543   → AppTheme.accent
```

`AppTheme` (`lib/styles/app_theme.dart:14-90`): `surface`/`card` = `#FFFFFF`,
`textPrimary` = `rgba(0,0,0,.87)`, `textSecondary` = `rgba(0,0,0,.54)`,
`textFaint` = `rgba(0,0,0,.38)`, `border` = `#E0E0E0`, `divider` =
`rgba(0,0,0,.12)`, `radius` = 16px, card = white + 1px `rgba(0,0,0,.07)` hairline
+ two shadows (`0 1px 2px rgba(0,0,0,.05)`, `0 5px 14px rgba(0,0,0,.07)`).

The whole app is RTL. `flutter_screenutil` scales against a 400×800 design; every
`.r`/`.w`/`.h` number below is at that reference size, so treat them as px at a
400px-wide viewport.

---

## 1. Screens and entry points

### 1.1 `MyRequestsPage` — the requests tab
`lib/ui/pages/my_requests_page.dart` (654 lines). Not a `Scaffold`; it is a tab
body inside `HomePage`'s bottom nav (`lib/ui/pages/home_page.dart:175-184`).

Two modes behind one widget, driven by the `onlyMine` prop:

* `onlyMine: true` (customer, `wasCustomer == true`) — tab label **طلباتي**,
  header **طلباتي**, reads `users/{me}/askedServices`.
* `onlyMine: false` (contractor) — tab label **الطلبات**, header
  **المشاريع المعروضة**, reads `collectionGroup('askedServices')`.

The tab does not exist for guests at all (`home_page.dart:175 if (!isGuestUser)`).
`onCreateRequest` is passed only for customers, and opens the publish sheet.

### 1.2 `AskedServicesPage` — the full browse list
`lib/ui/pages/asked_services_page.dart` (539 lines). A pushed route with its own
`Scaffold` and app bar **المشاريع المعروضة**. Reached only from the home feed's
"عرض المزيد" on the projects carousel (`lib/ui/widgets/home/home_feed.dart:175`).
Renders the same `CustomersAskedServices` state as the contractor mode of §1.1
but with its own filter chips and owner delete/edit affordances under each card.

### 1.3 `FullAskedServcePoge` — the request detail page
`lib/ui/pages/full_asked_service_page.dart` (857 lines). App bar
**تفاصيل المشروع**. Pushed with an `AskedService` **object**, never an id — five
entry points, each already holding a hydrated model:

| From | File:line |
|---|---|
| requests tab card | `my_requests_page.dart:632` |
| browse list card | `asked_services_page.dart:255` |
| home carousel card | `ui/widgets/home/asked_services_carousel.dart:93` |
| saved-requests card | `ui/pages/saved_requests_page.dart:121` |
| "عروضي" row (one read first) | `ui/pages/my_offers_page.dart:179` |
| notification deep link (one read first) | `ui/pages/notifications_page.dart:175` |

### 1.4 `ApplicationsSection` — the apply/review/approve loop
`lib/ui/widgets/applications_section.dart` (1410 lines). Mounted as the last
child of the detail page (`full_asked_service_page.dart:204-211`). It renders one
of three things depending on who is looking: the owner's offer list
(`_ownerView`, :1103), the contractor's own offer + apply button
(`_contractorView`, :922), or nothing at all.

### 1.5 `MyOffersPage` — "عروضي"
`lib/ui/pages/my_offers_page.dart` (645 lines). Own `Scaffold`, app bar
**عروضي**, forced `Directionality.rtl`. Reached only from the profile tab
(`profile_page.dart:394`, row title **عروضي**, subtitle
**كل العروض التي قدمتها ونتائجها**). The row is drawn only when
`!_isCustomer && !isGuestUser`.

### 1.6 `SavedRequestsPage` — "الطلبات المحفوظة"
`lib/ui/pages/saved_requests_page.dart`. Own `Scaffold`, app bar
**الطلبات المحفوظة**. Reached from the profile tab
(`profile_page.dart:328`). The row is hidden for a customer with an empty
bookmark list, always shown to a contractor.

### 1.7 The publish sheet — `_AskServiceSheet`
`lib/ui/widgets/profile/profile_sheets.dart:510-1120`. A bottom sheet, title
**ماذا تريد ؟ (أطلب تنفيذ خدمة أو مشروع)**, subtitle **سيظهر طلبك للمقاولين**.
Opened from: the requests tab empty state's action, the home feed's
`onRequestService`, the profile tab's "اطلب خدمة" row, and a دفتر أفكار hand-off (`initialInspiration` + `inspirationSource`).

### 1.8 `InviteToBidSheet`
`lib/ui/widgets/request/invite_to_bid_sheet.dart`. Bottom sheet opened from a
contractor's profile page; lists the customer's **open** requests and sends one
invite notification per (project, contractor).

---

## 2. User journeys

### Journey 1 — Customer publishes a request

1. Customer opens the sheet (§1.7). `initState`
   (`profile_sheets.dart:600-618`) seeds `details`, `services`, `inspiration`,
   `budgetMin/Max` from the constructor args (the ideabook hand-off; the budget came only from
   the cost estimator, removed 10 Nov 2026),
   **then** attaches the draft-save listeners, so seeding is not itself recorded
   as a draft.
2. `_restoreDraft()` runs. It reads `SharedPreferences` key
   `askServiceDraft|{phone}` (`profile_sheets.dart:464`). Branches:
   * no draft, or draft older than 7 days (`_RequestDraftStore.maxAge`,
     `:462`) → nothing restored; a stale draft is deleted;
   * sheet is not pristine (any of details / budgets / services / images /
     inspiration already set) → **draft is not restored**, deliberately
     (`:660-666`);
   * otherwise → fields repopulated, `services` filtered to entries still in
     `jobs`, `_restoredDraft = true`, and the banner **استعدنا مسودة طلبك غير
     المنشور** appears with a **تجاهل** action that clears both screen and disk.
3. Customer fills in the form. Fields, in the order the sheet lays them out:
   * **تفاصيل الخدمة** — `maxLength: 1000` (`_Limits.serviceDetails`), 6 lines.
   * **التخصصات المطلوبة** (label hint: *اختياري — يصل طلبك للمقاولين المناسبين*)
     — `TradePicker`, max 5 selections.
   * **صور مرجعية — الشكل المطلوب** — only rendered when `inspiration` is
     non-empty; each thumbnail removable; hint names the source book/contractor.
   * **صور الموقع** (*اختياري — العروض المسعّرة تأتي من المقاولين الذين رأوا
     الموقع*) — `SitePhotoPicker`, max 6.
   * **الميزانية التقريبية** (*اختياري — بالريال السعودي*) — two numeric fields
     labelled `من` / `إلى`, suffix `ريال`, `maxLength: 9`.
   * **موقع المشروع** (*اختياري — الصق رابط الموقع من خرائط قوقل ليقدّر المقاول
     المسافة*) — LTR text field, `maxLength: 500`, placeholder
     `https://maps.app.goo.gl/…`.
   * **هذا الطلب عاجل** — a tappable row + `Switch`, subtitle *يظهر بعلامة «عاجل»
     ليصل إليك المقاولون الأسرع*. Red `#C62828` when on.
   * Action button **أنشر طلبك** (icon `share`).
4. Every keystroke on details/budgets/locationUrl schedules a **600 ms debounced**
   draft save (`_scheduleDraftSave`, `:643`). A finished photo upload saves the
   draft **undebounced** (`:1063`). `dispose()` flushes a pending debounce before
   disposing the controllers.
5. `_publish()` (`profile_sheets.dart:722-825`) validates in this exact order and
   returns on the first failure (see §6 for the messages):
   1. word count of details < 3 → error;
   2. `ContentFilter.rejectionReason(details) != null` → error;
   3. both budgets > 0 and `budgetMin > budgetMax` → error;
   4. a non-empty `locationUrl` that fails `AskedService.mapsUrlOrEmpty` → error;
   5. `cubit.hasSimilarOpenRequest(details)` → a **confirm dialog**, not an
      error. Cancel aborts; **نشر** continues.
6. `busy = true`, an `AskedService` is constructed with
   `date: DateTime.now().toString()` (this string **is** the document id) and
   `uploadAskedService` runs.
7. Success: draft timer cancelled, draft cleared, `Navigator.pop(true)`, and the
   cubit itself shows the green toast **تم نشر الطلب**
   (`user_cubit.dart:2073`). Failure: sheet stays open, `busy = false`, banner
   shows the generic failure copy.
8. Server-side, `onAskedServiceCreated` fans out to matching contractors — see
   §5.1.

### Journey 2 — Contractor browses the work feed

1. Contractor opens the **الطلبات** tab. `initState`
   (`my_requests_page.dart:147-159`) reads the persisted filter off the cubit
   (`askedServicesFilter`, default `open`) and calls `_loadMore(reset: true)`.
2. `_matchMyTrades` defaults to **true** (`:101`). `_myTrades` is the signed-in
   contractor's `services` array; it is empty for customers, guests, and while
   `currentUserModel` is still null.
3. `_loadMore` → `cubit.paginateAllAskedServices(filter, trades, reset)`.
4. The list renders. Above it, in order: `SectionHeader('المشاريع المعروضة')`,
   the filter chips row, the search box, the trade-match toggle.
5. Client-side narrowing applied to whatever is loaded, in this order
   (`my_requests_page.dart:282-292`):
   1. `matchesQuery(_query)` when the search box is non-empty;
   2. `isUrgent && isOpen` when the العاجلة toggle is on (browse mode only).
6. `_autoFillIfStarved(visibleCount)` runs from `build`. If fewer than
   `_minVisibleRows = 7` rows survive and the list is neither paginating,
   completed nor errored, it schedules another `_loadMore()` in a post-frame
   callback — up to `_maxAutoFillRounds = 3` per shortfall. Typing a new query
   or tapping the footer's **عرض المزيد** resets the budget to 0.
7. Scrolling within one viewport-height of the bottom fires `_onScroll` →
   `_loadMore()`. The listener no-ops while `_paginating || _completed ||
   _error != null`.
8. Tapping a card pushes the detail page. Contractors are never blocked here;
   only `AskedServicesPage` and the home carousel gate guests.

Branch: **a contractor whose profile lists no services** gets `_myTrades == []`,
so the toggle is not rendered at all and the feed is unfiltered.

Branch: **`didUpdateWidget`** (`:166-189`). The shell rebuilds this page when the
signed-in user document lands. If `onlyMine` flipped, everything resets and
refetches. If the trades became known after the first fetch
(`!_sameTrades(_activeTrades, _loadedTrades)`), the feed is refetched with them.

### Journey 3 — Contractor files an offer

1. From the detail page, `ApplicationsSection._contractorView` renders. Three
   mutually exclusive states in order of precedence
   (`applications_section.dart:1036-1085`):
   1. `_mine != null && _mine!.isApproved` → **nothing** (no edit, no re-apply);
   2. `!askedService.isOpen` → a grey locked box reading
      **اكتمل هذا المشروع ولم يعد يستقبل عروضًا** when completed, otherwise
      **لم يعد هذا الطلب يستقبل عروضًا**;
   3. otherwise → a full-width 48px green button, **تقديم عرض سعر** (icon `send`)
      when `_mine == null`, **تعديل عرضك** (icon `edit`) when it exists.
2. `_openApplySheet` (`:228`) pre-fills the controllers:
   * editing → message/price/duration/validity/materials from the stored offer;
   * new → message and validity and materials from `BidDefaults.instance`
     (device-local `SharedPreferences`, keys `bidDefaultMessage`,
     `bidDefaultValidDays`, `bidDefaultMaterials`).
   Price and duration are **never** pre-filled from defaults.
3. `QuoteFormSheet` (`lib/ui/widgets/quotes/quote_form.dart`) renders, RTL,
   background `#BBDEC0`, top corners 20px. Title **تقديم عرض سعر** or
   **تعديل عرضك**; subtitle *العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة
   للمقارنة.* Fields:
   * **السعر الإجمالي** — digits only, suffix `ريال`, `maxLength: 9`, placeholder
     *اتركه فارغًا إذا كان السعر بعد المعاينة*. Above it, when
     `BidHistory.of(cubit.myOffers).isUseful` (≥2 priced offers already loaded
     into "عروضي"), a white hint card: *عروضك السابقة: من {low} إلى {high} ريال*
     and, when any were won, *المقبولة منها: …*.
   * **مدة التنفيذ** — digits only, suffix `يوم`, `maxLength: 4`, hint *اختياري*.
   * **السعر ساري لمدة** — digits only, suffix `يوم`, `maxLength: 4`, hint
     *اختياري — اتركه فارغًا لسعر غير محدد المدة*.
   * **المواد** — three exclusive full-width buttons: **لم يحدد** / **شامل
     المواد** / **مصنعية فقط**.
   * **رسالتك للعميل** — 4 lines, `maxLength: 500`, hint *خبرتك، وكيف ستنفذ
     المشروع، وما يشمله السعر*.
   * Submit **إرسال العرض**, 46px, `#306543`, spinner while `sending`.
4. `onSubmit` validates in the sheet (`applications_section.dart:262-303`), see
   §6. Empty price/duration/validity are **legal** and mean "not stated";
   unparseable ones are not.
5. `cubit.applyToAskedServiceFromCubit` runs. It:
   1. throws if `currentUserModel == null`;
   2. throws `StateError('لم يعد هذا الطلب يستقبل عروضًا')` on the cached
      `isOpen`;
   3. re-reads the live request document (§4.6). `null` → `StateError('لم يعد
      هذا المشروع متاحًا')`. Not open → syncs `askedService.status` from the
      live copy, then throws. **A read failure is swallowed and the write
      proceeds** (`user_cubit.dart:1013-1016`);
   4. clamps price to `[0, 100000000]` and duration/validity to `[0, 3650]`;
   5. builds the application with `date: DateTime.now().toString()`, and
      denormalises `projectSummary` (details excerpted to 120 chars + `...`),
      `projectLocation`, `customerName`;
   6. writes via `applyToAskedService` (§4.7), which returns `isNew`.
6. When `isNew`: local `applicationsCount++` mirrored onto every loaded copy of
   the same request, `CustomersAskedServices` re-emitted, response-time recorded
   (fire and forget), and the customer is notified. When it is a re-file:
   **nothing** is incremented and **no notification is sent**
   (`user_cubit.dart:1074-1090`).
7. The sheet pops on success; back in the section, `_load()` re-runs and, only if
   `submitted == true`, a `SnackBar` **تم إرسال عرضك للعميل** appears. A
   swipe-dismissed edit sheet shows nothing.
8. `StateError` from the cubit is shown **verbatim** in the sheet's error slot
   (its message is already user-facing Arabic). Any other throwable becomes
   *تعذر إرسال عرضك، حاول مرة أخرى*.

### Journey 4 — Customer reviews and compares offers

1. Owner opens their own request. `ApplicationsSection._load` takes the owner
   branch (`:167-200`): fetches all applications (§4.8), and — **only when the
   request is `completed` and an approved offer exists** — makes one extra read
   to answer `hasReviewed`.
2. `_ownerView` renders:
   * heading `العروض المقدمة ({count})` with a 3×16px `#306543` bar;
   * when empty: **لا توجد عروض بعد** plus one of two hints —
     *أضف تخصصات لطلبك ليصل للمقاولين المناسبين، أو تصفح المقاولين وادعُ من يناسبك
     للتقديم.* when `services.isEmpty`, otherwise *تصفح المقاولين في تخصصك وادعُ
     من يناسبك لتقديم عرض.*;
   * otherwise `QuoteSummaryBar`, `QuoteSortBar`, then one tile per offer in
     `sortApplications(_applications, _sort)` order.
3. `QuoteSummaryBar` (`quotes/quote_summary_bar.dart`) hides itself unless
   `quotedCount >= 2`. It shows **مقارنة العروض**, `{n} عرض بسعر`, three figures
   **أقل عرض** / **المتوسط** / **أعلى عرض**, then
   `الفرق بين أقل وأعلى عرض {spread} ريال` when the spread is positive, then
   `عرض واحد بسعر بعد المعاينة` / `{n} عروض بسعر بعد المعاينة`.
4. `QuoteSortBar` also hides itself below two priced offers. Chips: **الأحدث**
   (default), **الأقل سعرًا**, **الأسرع تنفيذًا**.
5. Each tile (`_applicationTile`, `:1180`) shows: avatar, contractor name, the
   moderation ⋮ menu, an outcome pill when not pending (**مقبول** / **لم يُقبل** /
   **سحب المقاول عرضه**), `QuoteLine`, the owner-only `BudgetVerdict` when a
   budget was stated, the pitch text, `SiteVisitCard` when
   `isActionableAt(now)`, `CommissionNote` when approved and priced, and a button
   row.
6. Button row logic (`:1290-1345`):
   * **عرض الملف** — always. One read of the contractor's user document, then
     pushes `EachWorkerPage`.
   * **مراسلة** — only when `!isApproved`. Opens the chat **without** approving.
   * **قبول** — only when `_approvedApplication == null && application
     .isActionableAt(now)`. So: no accept button on a withdrawn, rejected or
     lapsed offer, and none on any offer once somebody is hired.
   * **فتح المحادثة** — replaces قبول on the approved offer, and *only* opens the
     chat (a previous build re-ran the whole approval on every tap).

### Journey 5 — Customer accepts an offer

1. Tap **قبول** → `_approve` (`applications_section.dart:431`).
2. Guard: if `_approvedApplication != null`, a SnackBar **سبق أن قبلت عرضًا على
   هذا الطلب** and nothing else happens.
3. `rivals` = other applications that are `pending`.
4. RTL confirm dialog, title **قبول المقاول**, body assembled from up to three
   sentences joined by spaces:
   * priced: `سيتم قبول عرض {name} بمبلغ {price} ريال، وفتح محادثة بينكما.`
   * unpriced: `سيتم قبول عرض {name} وفتح محادثة بينكما.`
   * when `rivals > 0`: `سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال
     عروض جديدة.`
   * always: `هل تريد المتابعة؟`
   Actions: **إلغاء** / **قبول**.
5. `approveApplicationFromCubit` runs one atomic `WriteBatch` (§4.10): chosen →
   `approved`, each rival → `rejected`, request → `status: 'inProgress',
   isOpen: false`. On throw: SnackBar **تعذر قبول الطلب، حاول مرة أخرى**, nothing
   local changes.
6. On success the local models are mutated to match the batch,
   `_mirrorAskedServiceStatus` copies the new status onto every loaded copy and
   re-emits both request states, and `onLifecycleChanged` repaints the detail
   page's status badge (مفتوح → قيد التنفيذ).
7. `_recordHire` is **awaited** (`user_cubit.dart:1585`) — a missing hire record
   is a review the customer would later be refused.
8. Notifications: winner gets **تم قبول عرضك**; losers get **لم يتم قبول عرضك**
   via one batched `createEventForMany`. A failure to notify losers is logged and
   swallowed.
9. `ChatFirestore().openThread` creates (or finds) the deterministic thread and
   the app pushes `ChatRoomPage`. If **that** throws, the SnackBar says
   **تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات** — never
   "تعذر قبول الطلب", because the hire has already landed.

### Journey 6 — Site visit negotiation

Shown on both sides through the same `SiteVisitCard`
(`lib/ui/widgets/quotes/site_visit_card.dart`), rendered only while the offer
`isActionableAt(DateTime.now())`.

1. No visit yet (`visitStatus == none`): headline **معاينة الموقع**, body
   *معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. حدد موعدًا يبقى
   مكتوبًا عند الطرفين.*, single outlined button **اقترح موعد معاينة**.
2. `pickSiteVisit` runs a date picker (help **اختر يوم المعاينة**, cancel
   **إلغاء**, confirm **التالي**; `firstDate` = today, `lastDate` = now + 120
   days, initial = tomorrow 10:00 or the existing visit if it is in the future)
   then a time picker (help **اختر وقت المعاينة**, confirm **تأكيد**). Cancelling
   either aborts.
3. `_proposeVisit` → `_writeVisit(status: proposed, visitAt: iso8601)`. The
   proposer's phone is recorded as `visitProposedBy` (`user_cubit.dart:1382-1384`
   — confirm/decline deliberately leave that field alone).
4. The card now branches on `visitProposedBy == myPhone`:
   * **proposer** sees headline `formatVisitMoment(at)`, body *بانتظار رد الطرف
     الآخر على الموعد المقترح.*, and one button **اقترح موعدًا آخر**;
   * **other side** sees the same headline, body *الطرف الآخر يقترح هذا الموعد —
     هل يناسبك؟*, and a pair: filled **يناسبني** / outlined **لا يناسبني**. The
     card also gets an accent-tinted border while an answer is owed.
5. **يناسبني** → status `confirmed`, toast **تم تأكيد الموعد**. Headline becomes
   `معاينة الموقع: {moment}`, body *الموعد مؤكد من الطرفين.* (or *انتهى موعد
   المعاينة المتفق عليه.* once it is past), button becomes **تغيير الموعد**.
6. **لا يناسبني** → status `declined`, toast **تم إبلاغ الطرف الآخر**. The date is
   **kept** on the document deliberately, so the other side can see which time
   failed. Body becomes *لم يناسب الموعد السابق. اقترح موعدًا جديدًا.*
7. Each write pushes a notification to the *other* party (§5.3). A `none`
   transition sends nothing.
8. While the write is in flight, only the affected card shows a spinner
   (`_visitBusyFor == application.contractorPhone`). On failure: SnackBar
   **تعذر حفظ موعد المعاينة، حاول مرة أخرى**.

`formatVisitMoment` (`site_visit_card.dart:22-28`) produces
`"الأحد 25 مايو، 4:30 م"` — weekday, day, Arabic month name, `، `, 12-hour clock,
`ص`/`م`. Weekday array is Monday-first because `DateTime.weekday` is 1 = Monday.

### Journey 7 — Customer completes the project

1. Once `_approvedApplication != null`, `_ownerView` appends `_completionCard`
   and `PlanEntryCard`.
2. Not yet completed: title **إنجاز المشروع** (flag icon), body
   `عندما ينتهي {name} من العمل، أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة
   ويمكنك تقييمه.`, and a 42px green button **تم إنجاز المشروع**.
3. Tap → RTL dialog **إنجاز المشروع** / `هل انتهى {name} من العمل؟ سيُسجل المشروع
   كمنجز ويُضاف إلى أعماله، ولا يمكن التراجع عن ذلك.` Actions **ليس بعد** /
   **نعم، اكتمل**.
4. `completeAskedServiceFromCubit`:
   * writes `status: 'completed'`, `isOpen: false`, `completedAt: <now string>`
     (§4.5). A throw here returns `false` and the SnackBar is **تعذر تأكيد
     الإنجاز، حاول مرة أخرى** — nothing local moves;
   * mirrors the status locally and re-emits both request states;
   * `recordCompletedJob` on the contractor's user document, id
     `"{customerPhone}|{serviceDate}"`, title = details excerpted to 60 chars.
     Best-effort; a failure is logged only;
   * notifies the contractor (**تم إنجاز المشروع**).
5. The card flips to **اكتمل المشروع** (verified icon) with body `كيف كان أداء
   {name}؟ تقييمك يساعد غيرك على الاختيار.` and an outlined **قيّم المقاول**
   button, and `_openReviewComposer` is invoked immediately.
6. `_openReviewComposer` no-ops when `currentUserModel == null` or
   `_reviewedThisProject`. It opens `ReviewComposerSheet` carrying
   `projectDate: askedService.date` and the 80-char project label. On return:
   * `AlreadyReviewedException` → `_reviewedThisProject = true` and SnackBar
     **سبق أن قيّمت هذا المقاول على هذا المشروع**;
   * other failure → **تعذر إضافة التقييم، حاول مرة أخرى**;
   * success → `_reviewedThisProject = true` and **شكرًا على تقييمك**. The card
     body becomes `شكرًا، تم تسجيل تقييمك لـ {name}.` and the button disappears.

### Journey 8 — Customer closes / reopens without hiring

`AskedServiceStatusToggle` (`lib/ui/widgets/asked_service_status.dart:95-266`).

1. **Renders nothing** when the request is `inProgress` or `completed` (`:215`) —
   those transitions belong to the accept/complete flows.
2. Open request → button `تم العثور على مقاول` on `Colors.black38` with a
   `rgba(255,255,255,.35)` border, check-circle icon.
   Closed request → `إعادة فتح الطلب` on `#306543`, refresh icon.
3. **Closing asks first** — a modal bottom sheet, 200px tall, `Colors.black54`,
   20px top corners: **هل تم العثور على مقاول ؟** and *سيتم إغلاق الطلب وإخفاؤه
   عن المقاولين، ويمكنك إعادة فتحه في أي وقت*, buttons **نعم** / **لا** (both
   green, 50px apart). Reopening asks nothing.
4. `setAskedServiceOpenFromCubit` emits a `CustomersAskedServices` carrying
   `statusUpdatingDate` first (so exactly one card can spin), writes, then
   mutates the local models **only after the write lands**, mirrors onto both
   lists, re-emits, and notifies every applicant.
5. Toasts: **تم إغلاق الطلب** / **تم إعادة فتح الطلب** on success,
   **تعذر تحديث حالة الطلب، حاول مرة أخرى** on failure. The failed state also
   carries `statusError` on the emitted state.
6. The request is **not** dropped from the loaded list when it stops matching the
   active filter — the owner watches it go grey in place.

Where the toggle appears: the detail page under the poster card
(`full_asked_service_page.dart:171-176`, owner only), and under each card on the
requests tab in `compact` form (`my_requests_page.dart:643-650`, owner only and
only while neither `isInProgress` nor `isCompleted`).

### Journey 9 — Owner edits a published request

Two different editors exist for the same field, with **different validation**:

**A. Detail page (`_EditRequestSheet`, `full_asked_service_page.dart:715-857`).**
Title **تعديل الطلب**, subtitle *سيصل إشعار للمقاولين الذين قدموا عروضًا*, icon
`edit_note`. Edits the description (150px, 5–8 lines, `maxLength: 1000`) and the
site photos (`SitePhotoPicker`, label **صور الموقع**, hint *اختياري — تساعد
المقاول على تسعير العمل بدقة*). Button **حفظ التعديل**.
`_save` validates: word count ≥ 3, then `ContentFilter`; then a `_dirty` check —
**an unchanged save pops with `false` and writes nothing**, because a no-op write
would still push "تم تعديل الطلب" to every applicant. On success the page beneath
repaints and shows the green toast **تم تعديل الطلب**.
This sheet deliberately does **not** edit trades or budget (see the class doc at
`:711-714`).

**B. Browse list (`_EditDetailsDialog`, `asked_services_page.dart:463-539`).**
A plain `AlertDialog`, title **تعديل تفاصيل المشروع**, one 5–9 line field with a
live `{n}/1000` counter, and an inline `errorText`: **التفاصيل مطلوبة** when
empty, **التفاصيل قصيرة جداً** when under 10 characters. **نشر** is disabled
until `10 ≤ length ≤ 1000`. No content filter, no photo editing, no dirty check.
Toasts **تم تعديل الطلب** / **تعذر تعديل الطلب، حاول مرة أخرى**.

Both call `editAskedSeriveDetails`, which writes to `users/{me.phone}/…` — so a
moderator can never edit somebody else's request through this path even though
the delete button is offered to them.

### Journey 10 — Owner or moderator deletes a request

* From the detail page (`_confirmDelete`, `full_asked_service_page.dart:655`):
  RTL dialog **حذف المشروع** / *هل تريد حذف هذا المشروع؟ لا يمكن التراجع عن ذلك.*,
  actions **إلغاء** / **حذف** (red). Success pops the page; failure toasts
  **تعذر حذف الطلب، حاول مرة أخرى**.
* From the browse list (`asked_services_page.dart:352`): a centred dialog reading
  only **هل تريد حذف المشروع ؟** with **لا** / **نعم** (red). Failure toasts
  **تعذر حذف المشروع، حاول مرة أخرى**; success is silent.
* `deleteAskedService` reads the applicants **before** deleting (there is nothing
  to read afterwards), deletes the request document, removes it from both
  in-memory lists, re-emits, then notifies the captured applicants
  (**تم حذف الطلب**, deliberately with no deep link).
* The delete affordance in the browse list is drawn for
  `isMine || (!isGuestUser && Moderators.contains(userPhone))`
  (`asked_services_page.dart:238-239`). The guest check matters because
  `userPhone` keeps its last signed-in value after sign-out.

### Journey 11 — Contractor reviews and withdraws their own offers

1. Open **عروضي** from the profile tab. `initState` reads
   `cubit.myOffersFilter` and loads page 1.
2. `_OffersSummaryBar` renders when `total > 0`: title **ملخص عروضك**,
   `{total} عرض`, then two figures split by a 1px white rule — **أعمال مقبولة**
   (`approvedValue` + `{approved} عرض`) and **قيد المراجعة** (`pendingValue` +
   `{pending} عرض`). Below, when `approvedValue > 0`:
   `عمولة مقاولون ١٪ على الأعمال المقبولة: {x} ريال`. When `unpricedCount > 0`:
   `عرض واحد بدون سعر غير محتسب في المبالغ` or
   `{n} عروض بدون سعر غير محتسبة في المبالغ`.
3. Filter chips: **الكل** / **قيد المراجعة** / **مقبولة**.
4. Each `_OfferCard`: status pill, chevron (or spinner while opening), the title
   (`projectSummary`, or the fallback `مشروع بتاريخ {yyyy-MM-dd}`), a
   customer/location row, a divider, `QuoteLine`, a visit line when
   `application.hasVisit`, and a **سحب العرض** text button when
   `application.canWithdraw` (i.e. `status == pending`).
5. Withdrawing shows an RTL dialog **سحب العرض** with body *سيظهر للعميل أنك
   سحبت عرضك، ولن يعود ضمن العروض المتاحة له. يمكنك تقديم عرض جديد لاحقًا ما دام
   الطلب مفتوحًا.* Actions **إلغاء** / **سحب العرض** (red). Success toasts
   **تم سحب عرضك**; failure toasts **تعذر سحب العرض، حاول مرة أخرى**.
6. `withdrawOfferFromCubit` throws `StateError('Only a pending offer can be
   withdrawn.')` before touching the network if the guard is bypassed. The
   status is a **flip, never a delete** — `applicationsCount` may only ever step
   forward under the rules, so nothing could decrement it honestly.
7. Tapping a row calls `loadOfferProject` (one read). `null` → toast
   **لم يعد هذا المشروع متاحا**. Otherwise the detail page is pushed, and on
   return the list is fully refetched (`reset: true`) because the customer may
   have accepted this very offer while it was open.

### Journey 12 — Bookmarking a request

`SaveRequestButton` (`lib/ui/widgets/request/save_request_button.dart`), shown in
the detail page app bar for non-owners (21px) and on every non-compact
`ProjectCard` header (18px). It renders nothing when `customerPhone` or `date` is
empty.

* Id = `"{customerPhone}|{date}"` (`SavedRequests.idFor`).
* Stored device-locally in `SharedPreferences` under key `savedRequests`, and
  mirrored to `users/{ownerPhone}/savedRequests/{id}` with `{savedAt: <string>}`.
  Guests may bookmark (`ownerPhone` passes as `''` and the mirror is skipped).
* Toggling shows a 2-second `SnackBar`:
  **حُفظ الطلب — تجده في «الطلبات المحفوظة»** / **أُزيل الطلب من المحفوظة**.
* Icon: `bookmark` filled `#306543` when saved, `bookmark_border`
  `rgba(0,0,0,.38)` when not. Tooltips **إزالة من الطلبات المحفوظة** / **حفظ
  الطلب**.
* `SavedRequestsPage` reads one document per saved id, drops requests whose
  author is blocked, and **unsaves** any id whose document no longer exists so
  the miss is not paid for again. A transient read failure keeps the bookmark and
  simply omits the row this time.

### Journey 13 — Inviting a contractor to bid

`InviteToBidSheet`. Loads "طلباتي" if it is empty, filters to `isOpen`, and asks
`hasInvited` (a `SharedPreferences` lookup) per project.

* Empty state: *ليس لديك مشاريع مفتوحة حاليًا. انشر مشروعًا أولًا ثم ادعُ
  المقاولين للتقديم عليه.*
* Each row: details (2 lines), `BudgetChip` + `TradeChips(max: 2)`, and a 38px
  button **ادعُ للتقديم** — or **تمت الدعوة**, tinted and disabled, when already
  invited.
* `inviteContractorToBid` returns `false` (and writes nothing) when the phone is
  empty, when it equals the customer's own, or when
  `SharedPreferences['invited|{serviceDate}|{contractorPhone}'] == true`.
  Otherwise it writes one notification and **then** sets the flag, so a failed
  send can be retried.
* Toasts: **تم إرسال الدعوة** / **سبق أن دعوت هذا المقاول لهذا المشروع** /
  **تعذر إرسال الدعوة، حاول مرة أخرى**.

---

## 3. State model

There is no bloc-per-screen. One `UsersCubit` (`lib/logic/users_cubit/`) emits
`UserStates` for every list in the app, and each screen filters with `buildWhen`.

### 3.1 States relevant to this area
`lib/logic/users_cubit/users_states.dart`:

```
CustomersAskedServices(askedServices, completed, {error, filter, statusUpdatingDate, statusError})
MyAskedServices        (askedServices, completed, {error, filter})     // filter default: all
MyOffers               (offers,        completed, {error, filter})     // filter default: all
```

All three mix in `PaginationErrorState`, which exists because `completed == true`
used to mean both "end of data" and "the fetch blew up". `error` is `null` on a
genuine end of data and otherwise carries a `FirebaseException.code`
(`permission-denied`, `unavailable`, `unauthenticated`, …) or the exception text
(`_describeError`, `user_cubit.dart:172-177`).

`CustomersAskedServices` carries two *separate* error channels on purpose:
`error` drives the retry row at the bottom of the list; `statusError` reports a
failed open/close write and must not be confused with it.

### 3.2 Cubit fields that back them

| Field | Default | Notes |
|---|---|---|
| `askedServices` | `[]` | browse feed, appended per page |
| `askedServicesFilter` | `AskedServiceFilter.open` | |
| `askedServicesTrades` | `[]` | empty = everything |
| `myAskedServices` | `[]` | own requests |
| `myAskedServicesFilter` | `AskedServiceFilter.all` | |
| `myOffers` | `[]` | |
| `myOffersFilter` | `OfferFilter.all` | |

### 3.3 Caching, freshness and mutual exclusion

* `cacheTtl = 5 minutes` (`user_cubit.dart:90`). `_loadedAt[key]` + `_isFresh`.
* Cache keys:
  * browse: `askedServices|{filter.name}|{tradesKey}` where `tradesKey` is the
    sorted trades joined by `,`, or `all` when empty;
  * own: `myAskedServices|{phone}|{filter.name}`;
  * offers: `myOffers|{filter.name}`.
* `_inFlight` is keyed by list **family** (`'askedServices'`,
  `'myAskedServices'`, `'myOffers'`), not by cache key — every filter of a family
  appends into one shared list, so two filters loading concurrently is exactly
  the corruption the map exists to stop (`user_cubit.dart:105-117`).
  `_awaitInFlight` loops rather than awaiting once, because two callers can be
  parked on the same completer.
* A failure removes the key from `_loadedAt` so the retry hits the network again.

### 3.4 Transitions

**Browse feed** — `paginateAllAskedServices({filter, trades, reset})`
(`user_cubit.dart:655-741`):

1. await any in-flight load of the family;
2. `wantsFirstPage = reset || filterChanged || askedServices.isEmpty`;
3. fresh + same filter + not a reset → re-emit the cached list and **return
   without querying**;
4. `wantsFirstPage` → clear the list (the Firestore cursor is reset in the same
   call, because paging on with a stale cursor would skip the newest matching
   requests);
5. up to `_askedServicesMaxRoundsPerCall = 4` rounds while
   `added < minRowsPerFetch = 7`. Each round fetches one page, maps it, and drops
   rows whose author is blocked or whose trades do not match. `added` counts rows
   **after** filtering. `page.exhausted` breaks the loop and sets `completed`;
6. `_markLoaded(key, completed)` then `emit(CustomersAskedServices(...))`;
7. on throw: log, drop the freshness entry, emit with `completed: true` and
   `error: <code>`.

**Own requests** — `paginateMyAskedServices` is the same shape, but guests /
missing phone short-circuit to `MyAskedServices([], true, filter)`, and no
blocked/trade filtering is applied (they are all the caller's own documents).

**Own offers** — `paginateMyOffers` is the same shape again, with a guest
short-circuit that also `_markLoaded(key, completed: true)`, and per-row
filtering on `BlockedUsers.contains(offer.customerPhone)` and
`wanted.matches(offer.application)`.

**Free re-emits** (no network, no billing):
* `emitAskedServicesStates()` — the browse feed. `AskedServicesPage.initState`
  calls this when the list is already non-empty, because the page renders off a
  `CustomersAskedServices` and the last state emitted is usually some other
  screen's (`asked_services_page.dart:123-129`).
* `_emitMyAskedServices()` — same for "طلباتي".

**Mutation transitions**, all of which mutate local models **only after** the
server write lands:

| Action | Emits | Local effect |
|---|---|---|
| `setAskedServiceOpenFromCubit` | `CustomersAskedServices(statusUpdatingDate)` → then `CustomersAskedServices()` + `_emitMyAskedServices()`, or `CustomersAskedServices(statusError)` | `isOpen` on every loaded copy |
| `applyToAskedServiceFromCubit` | `CustomersAskedServices()` — only when `isNew` | `applicationsCount++` |
| `approveApplicationFromCubit` | via `_mirrorAskedServiceStatus` | one → `approved`, rivals → `rejected`, request → `inProgress` |
| `completeAskedServiceFromCubit` | via `_mirrorAskedServiceStatus` | request → `completed`, `completedAt` set |
| `withdrawOfferFromCubit` | `MyOffers()` | offer → `withdrawn` |
| `editAskedSeriveDetails` | `CustomersAskedServices(completed: false)` + `_emitMyAskedServices()` | details, and images when non-null |
| `deleteAskedService` | `CustomersAskedServices(completed: false)` + `_emitMyAskedServices()` | row removed from both lists |
| `uploadAskedService` | `CustomersAskedServices(completed: false)` + `_emitMyAskedServices()` | inserted into both lists and re-sorted by `date` desc |

`_mirrorAskedServiceStatus` (`user_cubit.dart:1516-1534`) exists because the
lists hold *different objects deserialized from the same document* — the detail
page is handed one, the feed another, "طلباتي" its own.

### 3.5 `ApplicationsSection` local state

`applications_section.dart:64-160`. Not a cubit; plain `State`.

| Field | Meaning |
|---|---|
| `_applications` | owner's full list |
| `_mine` | contractor's own offer, or `null` |
| `_visitBusyFor` | contractor phone whose visit write is in flight |
| `_loading` | true until `_load` resolves |
| `_error` | `'تعذر تحميل الطلبات، حاول مرة أخرى'` |
| `_completing` | completion write in flight |
| `_reviewedThisProject` | owner already reviewed the hire for **this** project |
| `_sort` | `QuoteSort.newest` |
| `_profileWait` | subscription that re-runs `_load` once the profile arrives |

`_profileWait` is load-bearing (`:135-160`). `_load` branches on `_isContractor`,
which needs `currentUserModel`; that arrives asynchronously and is routinely
still null when a contractor cold-starts straight into a project. Without the
subscription the section fell into the "neither role" branch, nothing re-ran it,
the button read "تقديم عرض سعر" as if they had never applied, and submitting the
defaults-seeded form silently overwrote their real quote. The listener is armed
only when `!isGuestUser && !_isOwner && currentUserModel == null`, cancels itself
on the first non-null model, and is cancelled in `dispose`.

`_load()` branches:
* guest → `_loading = false`, render nothing;
* owner → fetch applications; plus one extra read for `hasReviewed` when the
  project is completed and has an approved offer;
* contractor → fetch just their own application (one document read);
* neither → `_loading = false`, render nothing;
* any throw → `_error` set. It is surfaced with a retry rather than swallowed,
  because a failed load must not look like "no one applied".

### 3.6 Page-local state that mirrors the cubit

Every list screen keeps `_paginating`, `_completed` and `_error` locally and
copies them out of the emitted state inside `build`. `_completed`/`_error` gate
the scroll listener; `_paginating` gates re-entry into `_loadMore`. On
`AskedServicesPage` these were once declared and never assigned, so every scroll
tick re-requested an already-finished page (`asked_services_page.dart:166-172`).

---

## 4. Firestore reads and writes

Page size is **15** everywhere (`UsersFirestore.pageSize`,
`users_firestore.dart:88`).

### 4.0 Pagination primitive
`_paginate({cursorKey, buildQuery, reset})` (`users_firestore.dart:134-164`):

* one `_QueryCursor` per `cursorKey` — `{lastDoc, exhausted}`;
* `reset` clears both; an exhausted cursor returns `QueryPage.end` **without
  issuing a query**;
* `buildQuery().limit(15)`, plus `.startAfterDocument(lastDoc)` when there is
  one;
* empty page → `exhausted = true`, return `QueryPage.end`;
* otherwise `lastDoc = docs.last` and `exhausted = docs.length < 15`.

No `count()` aggregation anywhere: a short page already proves the end.

### 4.1 Browse feed
```
collectionGroup('askedServices').orderBy('date', desc).limit(15)
  [.startAfterDocument(cursor)]
cursorKey: 'askedServices'          // shared by all three filters
```
`users_firestore.dart:658-680`. The open/closed **filter runs client-side after
the fetch** — `where('isOpen', '==', true)` does not match documents that lack
the field, and every request written before the flag shipped lacks it, so a
server-side filter would hide the entire production backlog. `asBool(isOpen,
fallback: true)`.

Trade matching and blocked-author filtering also run client-side, in the cubit
(`user_cubit.dart:703-714`). The reasons are documented at `user_cubit.dart:620-632`:
the query already carries an `orderBy` and a cursor so an array clause would need
a new composite index; `array-contains-any` caps at 30 values; and it cannot
express "uncategorised requests match everyone".

### 4.2 Own requests ("طلباتي")
```
users/{phone}/askedServices
  .orderBy('date', desc).limit(15) [.startAfterDocument(cursor)]
cursorKey: 'myAskedServices|{phone}'   // keyed by phone so a re-login cannot inherit a cursor
```
`users_firestore.dart:702-728`. Same client-side status filter.

### 4.3 Own offers ("عروضي")
```
collectionGroup('applications')
  .where('contractorPhone', '==', me)
  .orderBy('date', desc).limit(15) [.startAfterDocument(cursor)]
cursorKey: 'myOffers|{contractorPhone}'
```
`users_firestore.dart:923-937`. Throws `ArgumentError` on an empty phone.
Two things this needs, both of which fail **silently and totally** if missing:

* the composite index `applications` (`contractorPhone` ASC, `date` DESC) at
  **COLLECTION_GROUP** scope — present in `firestore.indexes.json`;
* a `match /{path=**}/applications/{id}` read rule — a collection-group query is
  authorised only by a rule whose path starts with a recursive wildcard.

The parent path is the only place the project's identity survives:
`_offerFrom` (`user_cubit.dart:1159-1174`) reads
`doc.reference.parent.parent` → `serviceRef` (the request) and
`serviceRef.parent.parent` → `customerRef` (the customer). A document at an
unexpected depth is skipped, not guessed at.

### 4.4 Single request read
```
users/{customerPhone}/askedServices/{serviceDate}   .get()
```
`fetchAskedService`, `users_firestore.dart:951-967`. Returns `null` for empty
inputs and for a missing document — a normal outcome, since a customer may
withdraw a request that still has offers against it.

### 4.5 Request status write
```
users/{phone}/askedServices/{date}
  .set({ status: <name>, isOpen: status == 'open',
         ...(completedAt ? {completedAt} : {}) }, {merge: true})
```
`setAskedServiceStatus`, `users_firestore.dart:745-760`.
`status` and `isOpen` are written **together, always** — `status` is what this
build renders, `isOpen` is what older builds and both feed filters read, and two
writes that could land separately would let the same document say "قيد التنفيذ"
on one phone and "مفتوح" on another. `merge: true`, so a legacy document gains
the fields without losing anything; `update` would throw on a document that has
gone. `completedAt` is only ever **added**, never blanked — reopening a project
must not erase the record of when it was once finished.

`setAskedServiceOpen(isOpen)` is a thin wrapper mapping to `open` / `closed`.

### 4.6 View counter
```
users/{customerPhone}/askedServices/{serviceDate}
  .set({ views: FieldValue.increment(1) }, {merge: true})
```
`incrementAskedServiceViews`, `users_firestore.dart:782-795`. One billed write
every time it runs, so the caller must deduplicate. `registerAskedServiceView`
(`user_cubit.dart:1320-1348`) does that:

* skipped entirely for guests, for an empty phone, and for the owner's own
  request;
* `SharedPreferences` key `viewed|{customerPhone}|{date}`; the flag is set
  **only after the write lands**, so a failure is retried next visit;
* any failure is swallowed — a view counter must never block opening a request.

Called from `FullAskedServcePoge.initState` (`:67-69`), then `setState` to
repaint the counter tile.

### 4.7 Filing an offer
`applyToAskedService`, `users_firestore.dart:815-865`:

1. `applicationRef = users/{customerPhone}/askedServices/{serviceDate}/applications/{contractorPhone}`
   — **the contractor's phone is the document id**, which is what structurally
   guarantees one offer per contractor per request;
2. `.get()` → `isNew = !exists`;
3. payload = `application.toJson()`. When it is **not** new, three keys are
   stripped and one conditionally stripped:
   * `visitAt`, `visitStatus`, `visitProposedBy` — always removed, so a
     re-file never blanks an arranged visit;
   * `status` — removed **only if the stored status is `approved`**, so a re-file
     cannot silently reset an accepted offer to pending. That reset was read by
     `onApplicationApproved` as a withdrawal and answered by deleting the
     customer's hire record and their right to review. A withdrawn offer being
     re-filed genuinely is a fresh pending offer, so that one does reset;
4. one `WriteBatch`: `set(applicationRef, payload, merge: true)` plus, when
   `isNew`, `set(requestRef, {applicationsCount: FieldValue.increment(1)},
   merge: true)`. Batched so the counter can never drift from the subcollection.

Full document shape (`ServiceApplication.toJson`,
`service_application_model.dart:378-394`):

```
contractorPhone, contractorName, contractorImageUrl,
message, date,                                  // ISO-ish "DateTime.now().toString()"
status,                                         // pending | approved | rejected | withdrawn
price, durationDays, materials, validDays,
projectSummary, projectLocation, customerName,  // denormalised project context
visitAt, visitStatus, visitProposedBy
```

### 4.8 Reading offers on a request
```
users/{customerPhone}/askedServices/{serviceDate}/applications
  .orderBy('date', desc).limit(50)
```
`fetchAskedServiceApplications`, `users_firestore.dart:871-883`. **Not
paginated** — a request collects a handful of applications and the owner needs to
compare all of them at once. The same query backs `_notifyApplicants`.

### 4.9 Reading one's own offer
```
users/{customerPhone}/askedServices/{serviceDate}/applications/{contractorPhone}
  .get()
```
`fetchMyApplication`, `users_firestore.dart:888-901`. One document read, not a
listing.

### 4.10 The hire — one atomic batch
`approveApplication`, `users_firestore.dart:993-1035`:

```
batch.set(applications/{winner},  {status:'approved'},  merge)
for each rival (skipping the winner and empty ids):
  batch.set(applications/{rival}, {status:'rejected'},  merge)
batch.set(askedServices/{date},   {status:'inProgress', isOpen:false}, merge)
batch.commit()
```
These are not three decisions but three spellings of one, and as separate writes
the app shipped every combination of them landing without the others.

### 4.11 Status flip (withdraw)
```
applications/{contractorPhone}.set({ status: <name> }, {merge: true})
```
`setApplicationStatus`, `users_firestore.dart:970-980`. Only reachable from
`withdrawOfferFromCubit` in this area.

### 4.12 Site visit
```
applications/{contractorPhone}
  .set({ visitAt, visitStatus, visitProposedBy }, {merge: true})
```
`setSiteVisit`, `users_firestore.dart:1097-1112`. The visit lives on the offer
document rather than in a subcollection: the screens that need it already read
this document, so a visit costs zero extra reads and cannot get out of step with
the offer. There is at most one live visit per (project, contractor).

### 4.13 Edit
```
users/{currentUserPhone}/askedServices/{date}
  .update({ serviceDetails, ...(images != null ? {images} : {}) })
```
`editAskedServiceDetails`, `users_firestore.dart:1123-1138`. `images` is nullable
rather than defaulting to `[]` so "the caller did not touch the photos" and "the
caller removed every photo" stay distinguishable. Note this is `update`, not a
merging `set` — it throws if the document is gone.

### 4.14 Create and delete
```
users/{customerPhone}/askedServices/{date}.set(askedService.toJson())
users/{customerPhone}/askedServices/{date}.delete()
```
`addAskedService` / `removeAskedService`, `users_firestore.dart:623-631` and
`:1149-1156`. The delete removes only the request document — its `applications`
and `plan` subcollections are **orphaned** on the client path (the `deleteAccount`
callable is the only thing that walks them, `backend/functions/index.js:2179`).

Full request document shape (`AskedService.toJson`,
`asked_service_model.dart:397-420`):

```
customerName, customerImageUrl, customerPhone, serviceDetails,
date, location,
isOpen, status, completedAt,            // both spellings of the same fact
applicationsCount, views,
services[], budgetMin, budgetMax,
images[], inspirationImages[],
isUrgent, locationUrl
```

### 4.15 Hires index
```
users/{customerPhone}/hires/{contractorPhone}
  .set({...hire, serviceDates: FieldValue.arrayUnion([serviceDate])}, {merge: true})
users/{customerPhone}/hires/{contractorPhone}.get()
```
`recordHire` / `fetchHire`, `users_firestore.dart:1039-1073`. `serviceDates` is
**accumulated, never replaced** — the server trigger writes the same union, and a
plain `set` from the client would drop the projects the trigger had recorded and
with them the customer's right to review those jobs.

`_backfillHires` (`user_cubit.dart:1487-1497`) runs unawaited off every owner
load, rebuilding hire records for offers approved before the index existed. It
runs only for the project owner, only on approved offers, and costs one write the
first time — after which the merge is a no-op write of identical data.

### 4.16 Response-time counters
```
users/{contractorPhone}
  .set({ quoteResponses: increment(1), quoteResponseMinutes: increment(n) }, {merge: true})
```
`recordQuoteResponseTime`, `users_firestore.dart:1078-1090`. Called only on a
**first** offer, and only when `0 ≤ minutes ≤ 14*24*60` — a contractor quoting a
two-month-old project is not being slow, and one such entry would drag the
average past the point where the badge means anything (`user_cubit.dart:1105-1122`).
Fire and forget.

### 4.17 Completed-jobs list
```
users/{contractorPhone}   // transaction
  read jobsDone; if any entry has id == jobId → return
  set({ jobsDone: arrayUnion([{id, title, completedAt}]) }, {merge: true})
```
`recordCompletedJob`, `users_firestore.dart:555-586`. `jobId` is
`"{customerPhone}|{serviceDate}"` — the same stable id the payment plan's
completion path writes, so a project finished through both doors counts once.
Deliberately carries **no money**: `jobsDone` is on a publicly readable document.

### 4.18 Reviews
```
users/{subjectPhone}/reviews/{raterPhone}|{projectDate}   .get()   // hasReviewed
```
`reviews_firestore.dart:50-143`. The id **is** the dedupe. `hasReviewed` returns
`false` for an empty session or an empty `projectDate`.

### 4.19 Bookmarks mirror
```
users/{ownerPhone}/savedRequests/{customerPhone|date}  .set({savedAt}, merge) / .delete()
users/{ownerPhone}/savedRequests                       .limit(200).get()
```
`favourites_firestore.dart`. Sync from the server is a **union, not a replace**:
a save made offline has not reached Firestore yet and must not be undone. The
cost of that choice is that an unsave on another device does not propagate.

### 4.20 Chat thread
```
chats/{chatId}   // transaction; created only when it does not exist
chatId = ChatThreadModel.idFor(a, b) = sorted, '+'-stripped pair joined by '_'
```
`chat_firestore.dart:62-89`. Deterministic, so approving twice or messaging then
approving cannot produce two threads. `projectSummary` is set on creation only
and **never updated** on a later `openThread` for the same pair.

### 4.21 Notification inbox
```
users/{recipientPhone}/notifications/{autoId}
  { type, title, body, read:false, createdAt: serverTimestamp(),
    targetId, targetType, actorPhone }
```
`notifications_firestore.dart:283-353`. `createEventForMany` deduplicates the
recipient set, drops blanks, removes `excludePhone`, and commits in chunks of
500 (the Firestore batch cap). Writing the document is what triggers push —
`onNotificationCreated` is the single fan-out point.

### 4.22 Required indexes
From `firestore.indexes.json`:

* `applications` — COLLECTION_GROUP — `contractorPhone` ASC, `date` DESC.
* `askedServices` `date` DESC at COLLECTION scope is used by "طلباتي" (single
  field; the file's own comment at `users_firestore.dart:692-694` says it is
  declared, though the entry is not among the composite indexes in the current
  `firestore.indexes.json` — see §11).
* The collection-group `orderBy('date')` on `askedServices` is a single-field
  descending order, served automatically.

---

## 5. Cloud Function calls

**No callable in this area.** The app never invokes `httpsCallable` for requests
or offers; every write is a direct Firestore write, and the server side is three
document triggers. (`FunctionsApi` — `lib/data/web_services/functions_api.dart`,
45 lines — only carries `deleteAccount`.)

### 5.1 `onAskedServiceCreated`
`backend/functions/index.js:1160-1310`. Trigger:
`onDocumentCreated('users/{phone}/askedServices/{serviceDate}')`.

**Input:** the created request document.
**Behaviour:**
Constants (`backend/functions/index.js:510-516`): `FIRESTORE_BATCH_LIMIT = 500`,
`MAX_TRADES_PER_PROJECT = 5`, `PER_TRADE_LIMIT = 12`,
`MAX_ANNOUNCE_RECIPIENTS = 25`.

1. `services` filtered to non-empty trimmed strings, capped at 5;
2. **an uncategorised project returns immediately** — notifying every contractor
   in the country would be spam, so it stays discoverable by browsing only;
3. per trade (one query each, at most 5):
   `users.where('wasCustomer','==',false).where('services','array-contains',trade)`
   `[.where('location','==',project.location)  // skipped when '' or 'الكل']`
   `.orderBy('date','desc').limit(12)`;
4. per result: skip empty ids, skip the customer themselves, skip
   `isAvailable === false` (filtered in JS, not in the query, because Firestore
   excludes documents missing the field entirely), skip already-matched phones;
5. stops at 25 recipients. A `phone → trade` map, so a كهربائي is not told a
   project also wants a plasterer;
6. writes one inbox document per matched contractor, batched at 500:
   ```
   type: 'matchingProject'
   title: 'مشروع جديد يناسب تخصصك'
   body: announceBody({trade, location, budgetMax})
   read: false
   createdAt: serverTimestamp()
   targetId: `${customerPhone}/${serviceDate}`     // '/' separator, NOT '|'
   targetType: 'request'
   actorPhone: customerPhone
   ```
   `announceBody` (`backend/functions/index.js:534-538`) produces
   `تم نشر مشروع "{trade}"[ في {city}][ بميزانية حتى {budgetMax} ريال]. قدّم عرضك الآن`,
   using a JS reimplementation of the same manual thousands-separator
   `formatRiyals` the Dart side uses.

**Failure handling:** one trade's query failing is caught per-trade and does not
lose the others; a batch failing is logged and the loop continues. Nothing is
reported back to the client — the customer's write returned as soon as the
document landed.

Two hazards recorded in the code as having actually shipped broken:
`type` was `'serviceRequested'`, which made the `matchingProjects` switch in
notification settings unreachable; and `targetId` used `'|'`, which the client's
`lastIndexOf('/')` split returns `null` for, so every such notification resolved
to nothing and answered **لم يعد هذا العنصر متاحا**.

### 5.2 `onApplicationApproved`
`backend/functions/index.js:1956-2093`. Trigger:
`onDocumentWritten('users/{phone}/askedServices/{serviceDate}/applications/{contractorPhone}')`.

**Guard:** `if (wasApproved === isApproved) return;` — every other write on an
application (filing it, editing the price, arranging a visit, rejecting it, a
redelivered event) leaves the index alone. This also makes redelivery free.

**On becoming approved:**
* reads the parent request for `serviceDetails` (display text only; a failure is
  logged and the write continues);
* in a transaction, merges into `users/{customerPhone}/hires/{contractorPhone}`:
  ```
  contractorPhone
  serviceDates: arrayUnion([serviceDate])
  hiredAt: <ISO string>
  contractorName  // only when non-empty
  projectSummary  // only when non-empty
  serviceDate     // only when it ADVANCES the stored pointer (string compare)
  ```
  `serviceDate` is the display pointer (the most recent hire) and is only ever
  advanced, never moved back — approvals do not arrive in project order. The
  object is rebuilt per transaction attempt, so a pointer added on one attempt
  cannot survive into the next.

**On leaving approved:** a transaction removes `serviceDate` from
`serviceDates`; a pre-migration record carrying only `serviceDate` is treated as
a one-element list so it can be revoked too; if nothing remains the whole hire
document is **deleted** (an empty `serviceDates` would pass the rule's list check
but still let the profile offer a review for a job that no longer exists);
otherwise the display pointer moves to `remaining.sort().last`.

**Why it matters:** `users/{customer}/hires/{contractor}` is `allow write: if
false` to every client under `firestore.rules.next` — a client-written hire would
be a customer forging unlimited entitlements to review anyone by inventing
project dates.

### 5.3 `onNotificationCreated`
`backend/functions/index.js:693`. Watches `users/{phone}/notifications/{id}` and is the
single push fan-out point for the whole app — blocks, dead-token pruning and the
payload shape live there once. Nothing in this area pushes directly.

### 5.4 Notification events written from this area
`lib/data/notifications/notification_events.dart`. All target
`NotificationTarget.request` with `targetId = "{customerPhone}/{serviceDate}"`,
except where noted.

| Event | Type | Title | Body |
|---|---|---|---|
| `invitedToBid` | `serviceRequested` | دعوة لتقديم عرض | `دعاك {name} لتقديم عرض على مشروع[ في {city}]: {excerpt≤50}` |
| `applicationFiled` | `serviceRequested` | عرض جديد على طلبك | priced: `{name} قدّم عرضًا بـ {price} ريال على طلبك`; unpriced: `{name} قدّم عرضًا على طلبك، اطّلع عليه الآن` |
| `applicationApproved` | `applicationUpdate` | تم قبول عرضك | `{name} قبل عرضك، يمكنك الآن التواصل معه مباشرة` |
| `applicationRejected` | `applicationUpdate` | لم يتم قبول عرضك | `اعتذر {name} عن عرضك على هذا الطلب` |
| `offerWithdrawn` | `applicationUpdate` | تم سحب أحد العروض | `سحب {name} عرضه على طلبك` |
| `siteVisitProposed` | `applicationUpdate` | طلب معاينة للموقع | `{name} يقترح معاينة الموقع {whenLabel}` |
| `siteVisitConfirmed` | `applicationUpdate` | تم تأكيد موعد المعاينة | `أكد {name} معاينة الموقع {whenLabel}` |
| `siteVisitDeclined` | `applicationUpdate` | تعذر موعد المعاينة | `اعتذر {name} عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر` |
| `requestOpenChanged` | `requestUpdate` | تم إعادة فتح الطلب / تم إغلاق الطلب | `أعاد {name} فتح الطلب الذي قدّمت عليه` / `أغلق {name} الطلب الذي قدّمت عليه` |
| `projectCompleted` | `requestUpdate` | تم إنجاز المشروع | `أكد {name} إنجاز المشروع الذي عملت عليه، وأضيف إلى أعمالك المنجزة` |
| `requestEdited` | `requestUpdate` | تم تعديل تفاصيل الطلب | `عدّل {name} تفاصيل الطلب الذي قدّمت عليه، راجع العرض الذي أرسلته` |
| `requestWithdrawn` | `requestUpdate` | تم حذف الطلب | `حذف {name} الطلب الذي قدّمت عليه` — **no `targetId`**, because the document it would point at has just been deleted |

`_notify` (`user_cubit.dart:2163-2178`) skips an empty recipient and skips the
acting user, and **never throws** — the action it announces has already
committed. `_notifyApplicants` (`:2190-2216`) reads up to 50 applicants (or takes
a list the caller already paid for) and fans out with `excludePhone: me`. It is
reserved for the three things that genuinely invalidate an offer somebody already
made — the request being closed, re-scoped, or withdrawn — and is never attached
to a view or a counter bump.

---

## 6. Validation rules and error states

### 6.1 Publish form (`_publish`, `profile_sheets.dart:722`)

| Condition | Message |
|---|---|
| details word count < 3 | `لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات` |
| blocked word | `تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.` |
| `budgetMin > 0 && budgetMax > 0 && budgetMin > budgetMax` | `أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية` |
| pasted location that is not a maps host | `رابط الموقع يجب أن يكون رابطًا من خرائط قوقل أو خرائط آبل` |
| a similar open request exists | dialog **طلب مشابه منشور بالفعل** / `لديك طلب مفتوح بنفس التفاصيل. نشر طلب مكرر يوزّع العروض على طلبين ويربك المقاولين. هل تريد النشر على أي حال؟` — actions **إلغاء** / **نشر** |
| write threw | generic failure banner |
| more than 5 trades tapped | `يمكنك اختيار 5 تخصصات على الأكثر` (SnackBar from `TradePicker`) |
| more photos picked than slots | `يمكن إضافة 6 صور كحد أقصى — تم رفع أول {n} منها` |
| every upload failed | `تعذر رفع الصور، تحقق من الاتصال وحاول مرة أخرى` |
| some uploads failed | `تعذر رفع {n} من الصور` |
| gallery would not open | `تعذر فتح معرض الصور` |

`wordCount` splits on `RegExp(r'\s+')` and drops empties — a naive `split(' ')`
counted 200 newline-separated lines as one word.

`hasSimilarOpenRequest` (`user_cubit.dart:2039-2051`) compares
`normalizeArabic(details.trim().replaceAll(/\s+/g, ' '))` against every **open**
request in `myAskedServices`. It is a warning, never a block: a customer may
legitimately want two similar projects, and the app cannot tell that from a
double-tap. It costs nothing and simply does not fire when "طلباتي" has not been
opened.

`AskedService.mapsUrlOrEmpty` (`asked_service_model.dart:293-320`) is the gate,
applied at parse time *and* at render time:
* trimmed, non-empty, `length ≤ 500`;
* parses as a URI with scheme `http` or `https`;
* host in `{maps.google.com, maps.app.goo.gl, maps.apple.com, goo.gl}`, **or**
  host `google.com`/`www.google.com` with a path starting `/maps`;
* `goo.gl` additionally requires a path starting `/maps` — goo.gl serves far more
  than maps.
Anything else returns `''`, so a request carrying a rejected URL reads as having
none.

### 6.2 Offer form (`onSubmit`, `applications_section.dart:262-303`)

Evaluated in this order; the first failure wins and the error renders in red
under the message field.

| Condition | Message |
|---|---|
| `message.trim().length < 10` | `اكتب رسالة أوضح للعميل` |
| price non-empty and unparseable, or `< 0`, or `> 100000000` | `اكتب سعرًا صحيحًا بالأرقام` |
| duration non-empty and unparseable, or `< 0`, or `> 3650` | `اكتب مدة صحيحة بالأيام` |
| validity non-empty and unparseable, or `< 0`, or `> 3650` | `اكتب مدة سريان صحيحة بالأيام` |
| cubit `StateError` | its `message`, verbatim |
| anything else | `تعذر إرسال عرضك، حاول مرة أخرى` |

An **empty** price/duration/validity is a legitimate answer meaning "not stated"
and parses to `0`. A price that was typed and is nonsense must not be silently
rounded to zero, which would file the offer as the cheapest one on the project —
hence `num.tryParse(raw) ?? -1`.

The price/duration/validity fields carry
`FilteringTextInputFormatter.digitsOnly`, so they can never hold `١٢٠٠٠` or
`12,000 ريال` and be parsed into something else, and are forced LTR inside the
RTL sheet.

Cubit-level refusals (`applyToAskedServiceFromCubit`):
* `StateError('No signed-in user: applying requires an account.')` — internal;
* `StateError('لم يعد هذا الطلب يستقبل عروضًا')` — cached and live checks;
* `StateError('لم يعد هذا المشروع متاحًا')` — the request was deleted.

### 6.3 Edit forms
See Journey 9. Detail-page sheet: ≥3 words + content filter + dirty check, then
`تعذر تعديل الطلب، حاول مرة أخرى` in the banner on failure. Browse-list dialog:
`التفاصيل مطلوبة` / `التفاصيل قصيرة جداً`, `نشر` disabled outside `[10, 1000]`.

### 6.4 Loading and failure states

| Surface | Message |
|---|---|
| `ApplicationsSection` load failure | `تعذر تحميل الطلبات، حاول مرة أخرى` with a **إعادة المحاولة** button, on a `#FFEBEE` card with a `#EF9A9A` border and `#D32F2F` icon |
| browse-list footer error | `تعذر تحميل المزيد من المشاريع` |
| requests-tab footer error | `تعذر تحميل المزيد من الطلبات` |
| offers footer error | `تعذر تحميل المزيد من العروض` |
| footer retry link | `إعادة المحاولة` |
| footer "more exists, nothing fetching" | `عرض المزيد` |
| end of browse list | `لا توجد مشاريع أخرى` |
| end of requests tab | `لا توجد طلبات أخرى` |
| end of offers | `لا توجد عروض أخرى` |
| guest taps a card on the browse list | `الرجاء تسجيل الدخول لعرض المشروع` (red toast) |
| guest taps a card in the home carousel | `الرجاء تسجيل الدخول للوصول إلى هذه الصفحة` |
| maps button fails to open | `تعذر فتح الخرائط` |

### 6.5 Empty states

`AskedServicesPage._emptyState` (icon `assignment_outlined` 46px `#306543`):
* `closed` filter → `لا توجد مشاريع مغلقة`
* `open` filter → `لا توجد مشاريع مفتوحة حالياً`
* `all` → `لا توجد مشاريع معروضة بعد`

`MyRequestsPage._emptyState` (`AppEmptyState`, icon `assignment_outlined`), title
then message, resolved in this precedence:

| Condition | Title | Message |
|---|---|---|
| `onlyMine` | `لا توجد طلبات خاصة بك حتى الآن` | `انشر أول طلب لك وسيصلك إشعار فور تقديم المقاولين لعروضهم.` |
| search active | `لا توجد نتائج لبحثك` | `جرّب كلمة أخرى، أو حمّل المزيد من المشاريع.` |
| trade filter on, trades non-empty | `لا توجد مشاريع تناسب تخصصاتك حالياً` | `جرّب عرض كل المشاريع بدلاً من تخصصاتك فقط.` |
| `closed` filter | `لا توجد مشاريع مغلقة` | — |
| otherwise | `لا توجد مشاريع معروضة حالياً` | — |

Action button `أنشر طلبك` is present only when `onCreateRequest != null`.

`MyOffersPage._emptyState` (icon `local_offer_outlined` 46px, faint):
* `approved` filter → `لا توجد عروض مقبولة بعد`
* `pending` filter → `لا توجد عروض قيد المراجعة`
* `all` → `لم تقدم أي عرض حتى الآن`
Always followed by `تصفح المشاريع المعروضة وقدّم عرض سعر، وستجد كل عروضك هنا.`

`SavedRequestsPage`: `لا توجد طلبات محفوظة` /
`اضغط على علامة الحفظ في أي مشروع لتعود إليه لاحقًا وتقدّم عرضك.`

Home carousel: `لا توجد مشاريع معروضة حاليا` with an optional `أنشر طلبك`.

### 6.6 Model-level clamping

The client has no Firebase Auth on the current rules, so every document is
world-writable; the model therefore distrusts the wire.

* `AskedService.fromJson` (`asked_service_model.dart:422-451`):
  `location` falls back to `'الرياض'`; `isOpen` falls back to `true`;
  `status` falls back to `isOpen ? open : closed`; `services`/`images`/
  `inspirationImages` drop every element that is not a non-empty string, then
  the constructor caps the two image lists at `kMaxRequestImages = 6`; budgets
  below or equal to 0 read as unstated and are capped at `100000000`;
  `locationUrl` passes the maps gate on the way in as well as at render.
* `ServiceApplication.fromJson` (`:363-377`): `contractorName` falls back to
  `'مقاول'`; `price ≤ 0 → 0`, `> 1e8 → 1e8`; `durationDays`/`validDays`
  `≤ 0 → 0`, `> 3650 → 3650`; unknown `status` degrades to `pending`; unknown
  `materials` to `unspecified`; unknown `visitStatus` to `none`.
* An unrecognised `status` degrading to `pending` means an old client shows a
  withdrawn offer as still open. That is bounded — the approve write re-reads the
  document server-side before it commits.

---

## 7. Animations and transitions

All motion tokens are in `lib/styles/motion.dart`. **Every animation degrades to
a static frame when the platform asks for reduced motion**
(`MediaQuery.disableAnimationsOf`), which in a browser is
`@media (prefers-reduced-motion: reduce)`.

| Token | Value |
|---|---|
| `fast` | 140 ms |
| `medium` | 260 ms |
| `slow` | 340 ms |
| `deliberate` | 520 ms |
| `shimmer` | 1250 ms |
| `stagger` | 55 ms |
| `maxStaggerIndex` | 6 |
| `enter` | `Curves.easeOutCubic` → `cubic-bezier(0.215, 0.61, 0.355, 1)` |
| `exit` | `Curves.easeInCubic` → `cubic-bezier(0.55, 0.055, 0.675, 0.19)` |
| `emphasized` | `Cubic(0.2, 0, 0, 1)` |
| `pop` | `Curves.easeOutBack` |

### 7.1 `EntranceAnimation` — every list row
Trigger: first build of a row. Wraps every card in the browse list
(`asked_services_page.dart:216`), the requests tab (`my_requests_page.dart:345`),
"عروضي" (`my_offers_page.dart:240`), saved requests, and the home carousel.

```
delay = min(index, 6) * 55                    // ms
total = 260 + delay
duration = total
curve   = Interval(delay/total, 1, easeOutCubic)
opacity : 0 → 1
translate: vertical lists  y: 14px → 0
           horizontal (RTL) x: -18px → 0
```
Items past index 6 animate together — a list of thirty must not take two seconds
to appear.

### 7.2 `FadeSlideIn` — the detail page's blocks
`full_asked_service_page.dart:168-184`. The page arrives a block at a time, in
the order it is read.

```
duration = 520 + delay
curve    = Interval(delay/520+delay, 1, easeOutCubic)
opacity  : 0 → 1
translate: y 12px → 0
```
Delays used: poster card **0 ms**, facts row **60 ms**, description card
**120 ms**. Everything below (photo strips, add-photos prompt, scope card,
`ApplicationsSection`) is **not** animated.

`ApplicationsSection._contractorView` wraps its own offer card in a `FadeSlideIn`
with delay 0 (`applications_section.dart:930`).

`AppEmptyState` also uses it: the icon disc with `pop`, the title at 60 ms, the
message at 110 ms.

### 7.3 Skeletons
`SkeletonBox` + `ShimmerScope`. One shared `AnimationController` per scope,
repeating over 1250 ms, so twenty boxes sweep together rather than looking like
static.

```
t = clock.value * 2 - 1
ShaderMask, srcATop, LinearGradient
  begin: Alignment(rtl ? 1 : -1, -0.3)   end: Alignment(rtl ? -1 : 1, 0.3)
  colors: transparent → rgba(255,255,255,.65) → transparent
  stops:  clamp(t-0.3), clamp(t), clamp(t+0.3)
box: #BBDEC0 at 45% alpha, radius 16px (or the caller's)
```

Where they appear in this area:
* `AskedServicesPage` renders `SkeletonList()` (5 rows, 92px each) until the
  first `CustomersAskedServices` lands;
* `ApplicationsSection` renders a shaped skeleton rather than a spinner
  (`:825-840`): a 96px box, a 10px gap, a 46px box — so the page does not change
  height when the offers land and the reader does not lose their place;
* `SavedRequestsPage` renders 4 rows at 150px;
* the home carousel renders `SkeletonCarousel(height: 150, itemWidth: 250)`.

### 7.4 Page transitions
`AppPageRoute` / `AppPageTransitionsBuilder`, registered on the theme so all
~37 `Navigator.push(MaterialPageRoute(...))` calls inherit it. **Android only** —
iOS keeps `CupertinoPageTransitionsBuilder` because that is what provides the
edge-swipe back gesture.

```
transitionDuration        = 340 ms
reverseTransitionDuration = 260 ms
curve  = Cubic(0.2, 0, 0, 1)   (reverse: easeInCubic)
travel = 40 px
incoming: translateX((1 - t) * 40 * -sign), opacity t
outgoing: translateX(-t' * 40 * 0.6 * sign), opacity 1 - t' * 0.35
sign = +1 in RTL, -1 in LTR
Reduced motion: a plain cross-fade.
```

`AppModalRoute` (bottom-sheet-style, for detours): slide from `Offset(0, 0.06)`
to zero plus a fade, same durations and curve.

### 7.5 Photo viewer
`SitePhotoViewer.open` (`request/site_photos.dart:436-457`): an
`opaque: false` route with `barrierColor: Colors.black`, fade in over 260 ms,
out over 140 ms. Inside, a `PageView` of `InteractiveViewer`s with
`minScale: 1, maxScale: 4` and `BoxFit.contain` (never `cover` — the screen
exists so the whole photo can be examined).

### 7.6 Press feedback
`PressableCard`: `AnimatedScale` to 0.97 and `AnimatedOpacity` to 0.92, both over
140 ms with `easeOutCubic`, released on tap-up or tap-cancel.

### 7.7 Toasts and snackbars
* `showDoneToast` / `showAlertToast`: `flutter_styled_toast`, **4 seconds**,
  positioned at the **top**, background `Colors.green` / `Colors.redAccent`,
  20px horizontal margin.
* Bookmark snackbar: **2 seconds**, right-aligned text.
* Every other `SnackBar` in this area uses the framework default (4 s).

### 7.8 Spinners
* `ListEndFooter` loading: 22px `CircularProgressIndicator`, strokeWidth 2.4,
  `#306543`, 18px vertical padding.
* `AskedServiceStatusToggle` busy: 14px, strokeWidth 2, white, replacing the
  icon.
* Completion button busy: 15px, strokeWidth 2, white.
* `SiteVisitCard` busy: 18px, centred, `#306543`, replacing the button row.
* `_OfferCard` opening: 14px, strokeWidth 2, `#306543`, replacing the chevron.
* `SitePhotoPicker` uploading: one 78px tinted tile per in-flight file with an
  18px spinner. A **count**, not a flag — `pickMultiImage` can return four
  photos and a bool would clear on the first one that landed.

### 7.9 Filter chips
No animation. Selected = filled `#306543` with white bold text; unselected =
transparent with a 1px `#306543` border and `#306543` text. Height 34px, radius
20px, horizontal padding 16px, 5px gaps. The العاجلة toggle uses `#C62828` for
both fill and border. All chips are disabled (`onTap: null`) while `_paginating`.

---

## 8. Authorisation

### 8.1 Roles as the client computes them

| Role | Test |
|---|---|
| guest | `isGuestUser == true` (global, `main.dart:36`) |
| customer | `currentUserModel.wasCustomer == true` |
| contractor | `currentUserModel != null && !wasCustomer` |
| owner of a request | `askedService.customerPhone == <my phone>` |
| moderator | `Moderators.contains(userPhone)` — hardcoded `+966559020008`, `+966539783865` (`lib/data.dart:530-538`) |

**The two owner checks disagree, deliberately or not.**
`FullAskedServcePoge._isOwner` (`:113-116`) requires
`!isGuestUser && currentUserModel != null && customerPhone == currentUserModel.phone`.
`ApplicationsSection._isOwner` (`:105-106`) is
`!isGuestUser && customerPhone == userPhone` — the `SharedPreferences`-cached
global, which resolves during the window in which `currentUserModel` is still
null. So the offers list can identify the owner a beat before the app bar's
edit/delete buttons appear. `AskedServicesPage._myPhone` (`:146-147`) splits the
difference: `currentUserModel?.phone ?? userPhone`, guarded by `isGuestUser`.

### 8.2 What each role sees and can do

| Capability | Guest | Customer (non-owner) | Contractor | Owner | Moderator |
|---|---|---|---|---|---|
| browse the feed | ✅ (home carousel + browse page) | ✅ | ✅ (own tab) | ✅ | ✅ |
| open a request detail | ❌ blocked with a toast from the carousel and the browse list | ✅ | ✅ | ✅ | ✅ |
| see the offers on a request | ❌ | ❌ | ❌ (only their own) | ✅ | ❌ |
| file / edit an offer | ❌ | ❌ | ✅ while `isOpen` | ❌ | ❌ |
| withdraw an offer | ❌ | ❌ | ✅ while `pending` | ❌ | ❌ |
| accept an offer | ❌ | ❌ | ❌ | ✅ once, while none accepted | ❌ |
| message an applicant | ❌ | ❌ | ❌ | ✅ | ❌ |
| propose / answer a site visit | ❌ | ❌ | ✅ on their own live offer | ✅ on any live offer | ❌ |
| close / reopen | ❌ | ❌ | ❌ | ✅ while `open`/`closed` | ❌ |
| mark complete | ❌ | ❌ | ❌ | ✅ once hired | ❌ |
| edit details/photos | ❌ | ❌ | ❌ | ✅ | ❌ (button shown, write refused) |
| delete | ❌ | ❌ | ❌ | ✅ | ✅ from the browse list |
| bookmark | ✅ (device-local only) | ✅ | ✅ | hidden (`!_isOwner`) | ✅ |
| report / block | hidden on own content | ✅ | ✅ | hidden on own content | ✅ |
| count as a view | ❌ | ✅ once | ✅ once | ❌ | ✅ once |

The customer's **phone number is never surfaced** on the request card, the detail
page, or the offers list. Contact happens only through the chat that approval —
or the owner's own **مراسلة** — opens. That is stated three times in the code
(`asked_services_page.dart:26-31`, `full_asked_service_page.dart:37-39`,
`applications_section.dart:43-45`) as a rule that was once broken: every card
published the number with call and WhatsApp buttons to anyone signed in.

### 8.3 What the rules actually enforce

Two rulesets exist. **`firestore.rules` is what is deployed today and has no
identity at all** — no `request.auth` anywhere on these paths, so every check is a
shape check. `firestore.rules.next` is the auth-bearing successor.

`firestore.rules` (current) for `users/{phone}/askedServices/{serviceDate}`
(`:408-470`):
* `read: if true`
* `create` / `update`: shape only —
  `sizeOk()` (`request.resource.data.size() < 60`),
  `serviceDetails ≤ 4000`, `customerName ≤ 120`, `location ≤ 60`,
  `isUrgent` bool, `locationUrl ≤ 500`,
  `services ≤ 5`, `images ≤ 6`, `inspirationImages ≤ 6`,
  `budgetMin`/`budgetMax` numbers in `[0, 100000000]`,
  and on update `counterMovesForward('applicationsCount')` /
  `counterMovesForward('views')` — each may only be absent, or an int that is
  `≥ current` and `≤ current + 1`. So nobody can invent a million views or rewind
  a rival's applicant count.
* `delete: if true`.

`applications/{contractorPhone}` (`:483-506`): `read: if true`;
`create, update` shape-checked with `looksLikePhone(contractorPhone)`,
`message ≤ 1000`, `contractorName ≤ 120`, `price ∈ [0, 1e8]`,
`durationDays ∈ [0, 3650]`, `validDays ∈ [0, 3650]`,
`materials ∈ {unspecified, included, excluded}`, `visitAt ≤ 40`,
`visitProposedBy ≤ 20`, `visitStatus ∈ {none, proposed, confirmed, declined}`,
`status ∈ {pending, approved, rejected, withdrawn}`; `delete: if true`.

Every `isString`/`isNumberInRange`/`isOneOf`/`isBoundedList` helper is
**absent-tolerant** — a merging write that does not mention a field must still
pass, because `setApplicationStatus` merges only `status`.

`firestore.rules.next` (`:593-745`) adds identity:
* request `create`: `isOwner(phone)`;
* request `update`: `signedIn()` **plus** either `isOwner(phone)` **or** the diff
  touching only `['applicationsCount', 'views']`. That last clause is not
  decoration: `applyToAskedService` puts the application document and the counter
  increment in the **same atomic batch**, and a batch is all-or-nothing, so an
  owner-only rule here would fail the whole write and no contractor could file an
  offer at all;
* request `delete`: `isOwner(phone) || isModerator()` — the moderator list is
  hardcoded in the rules and must stay in sync with `Moderators.phones`;
* application `create` and `update` are **split**, and the split is the integrity
  of the review gate. `create` forces `status == 'pending'`, because a single
  create-or-update rule lets a contractor file their own application already
  marked `approved`, manufacture their own hire record, and review themselves.
  `update` allows `status` to change only when `isOwner(phone)` (the project's
  owner accepts/rejects), or the status is unchanged, or the *stored* status is
  not `approved` and the new one is `pending`/`withdrawn`. The `pending` escape
  exists because a re-file merges `status: 'pending'`, and a flat "status may not
  change" rule would deny a contractor re-quoting after a rejection;
* application `delete`: `isOwner(contractorPhone) || isOwner(phone)`.
* `users/{customerPhone}/hires/{contractorPhone}` is server-only.

Three collection-group read rules exist purely to authorise the three
collection-group queries, because Firestore does **not** match those against the
nested blocks (`firestore.rules:257-277`):
```
match /{path=**}/askedServices/{serviceDate} { allow read: if true; }
match /{path=**}/goods/{goodDate}            { allow read: if true; }
match /{path=**}/applications/{contractorPhone} { allow read: if true; }
```
Removing either of the first two turns the corresponding screen empty for every
user, signed in or not, with no visible error. This is the same shape of failure
a missing composite index already caused on the chat tab.

### 8.4 Business-rule authorisation enforced only in the UI

These have no rules backing at all and must be re-implemented on the web:

* **one hire per project** — `_approve` refuses when `_approvedApplication !=
  null`, and the accept button is hidden on every tile once someone is hired;
* **an approved offer cannot be edited or re-filed** — the button is replaced by
  nothing (`applications_section.dart:1036-1037`), and the data layer strips
  `status` from a re-file over an approved document;
* **only a pending offer can be withdrawn** —
  `ServiceApplication.canWithdraw`;
* **a closed/in-progress/completed request takes no new offers** — checked
  twice in the cubit (cached, then a live re-read);
* **the manual open/close toggle is hidden once the lifecycle has taken over** —
  "reopening" a completed project would quietly un-finish it with one tap.

---

## 9. Edge cases, races and guards

**Legacy documents.** Everything optional here postdates production data.
A request with no `status` derives it from `isOpen`; with no `isOpen` it reads as
open; with no `applicationsCount`/`views` it reads as 0 (and the detail page
shows an em dash for views, because a zero would say "ignored" where the truth is
"not counted"); with no `services` it is **uncategorised and matches every
contractor** (`AskedService.matchesServices` returns `true` for an empty list) —
that is the only reason the trade filter is safe to default on. Offers filed
before the project context was denormalised fall back to
`مشروع بتاريخ {yyyy-MM-dd}` and still open the real project on tap.

**Trades with stray whitespace.** `jobs` in `data.dart` has at least one entry
with a leading space (`' نقل عفش'`), so `matchesServices` compares both sides
**trimmed** — a raw comparison silently never matched it
(`asked_service_model.dart:378-388`).

**Client-side filters starve the list.** A full page of 15 can contribute zero
rows after the open/closed, trade and blocked-author filters. Three guards:
the round loop (max 4 rounds per call, stop at 7 surviving rows), the auto-fill
in `MyRequestsPage` (max 3 extra fetches per shortfall), and the footer's
**عرض المزيد** — because an empty list has nothing to scroll, the scroll listener
can never fire, and without a visible control there is no way to reach page five.
For the same reason the empty-state art replaces the list **only** when
`isEmpty && !paginating && completed && !error` — otherwise the `ListView` stays
mounted so its footer remains reachable.

**Filter flip mid-fetch.** `_inFlight` is keyed by list *family*, not by cache
key. Keyed by filter it could not see the collision: a filter flip while page 2
of the old filter was in flight let the old response `addAll` into the freshly
cleared list and render under the new filter's label.

**Stale cursor on a filter change.** All three filters share one Firestore
cursor. Changing the filter clears the list **and** resets the cursor in the same
call; keeping the old one would page straight past the newest matching requests.

**Scroll listener after dispose.** Every `_onScroll` is deliberately synchronous:
an `async` body can resume after the controller is disposed and then touch
`.position`, which throws (`my_requests_page.dart:199-201`, and the same comment
on the other two pages).

**Two objects, one document.** The feed, "طلباتي" and the detail page each hold a
different `AskedService` instance deserialized from the same document. Every
mutation walks both lists and copies the new state across
(`_mirrorAskedServiceStatus`, and the inline loops in
`setAskedServiceOpenFromCubit` and `applyToAskedServiceFromCubit`).

**`editAskedSeriveDetails` matches on `date` alone.** The local mirror loop is
`if (s.date == askedServiceDate)` (`user_cubit.dart:2108`) with **no
`customerPhone` check** — another customer's request that happens to carry the
same `DateTime.now().toString()` would be mutated in memory. The Firestore write
is correctly scoped to `me.phone`, so this is display-only, and a millisecond
collision is unlikely; it is still a divergence from every other mirror loop in
the file, which all compare both fields.

**A profile that arrives late.** See `_profileWait` in §3.5. Also
`MyRequestsPage.didUpdateWidget`, which refetches when `onlyMine` flips or when
the contractor's trades become known after the first fetch.

**Approve → chat.** The chat id is deterministic
(`sorted, '+'-stripped pair joined by '_'`), so approving twice, or messaging
first and hiring later, lands in one conversation rather than two. If the thread
open or the navigation throws, the SnackBar says the hire succeeded and the chat
did not — a previous build said "تعذر قبول الطلب", the opposite of what the
database then said.

**Double-tap guards.** `_completing` gates the completion button; `_busy` gates
the status toggle; `sending` gates the offer submit; `_openingKey` gates the
"عروضي" row tap; `_paginating` gates every `_loadMore`; the invite button
disables itself once `_alreadyInvited` contains the project.

**Success reported only after the write.** `submitted`, not `_mine != null`,
decides whether the offer toast appears — a contractor with an existing offer who
opened the edit sheet and swiped it away un-sent still has a non-null `_mine` and
was previously told "تم إرسال عرضك للعميل" about an edit that never left the
device (`applications_section.dart:345-350`).

**Notification fan-out is best-effort, always.** `_notify` and
`_notifyApplicants` never throw. A hire that has landed must not be reported as
failed because a push did not go out. The loser notifications in `_approve` are
additionally wrapped in their own try/catch.

**View counting races.** `FieldValue.increment` rather than read-then-write, so
two people opening the same request at once cannot overwrite each other's count.

**Completion counted twice.** `recordCompletedJob` runs inside a transaction that
first checks whether an entry with the same `jobId` is already in `jobsDone`, and
the id is stable across both completion doors (this card and the payment plan).

**`onApplicationApproved` redelivery.** The `wasApproved === isApproved` guard
makes a redelivered event a no-op, and the hire write is a transaction that
rebuilds its payload per attempt.

**Hire pointer moving backwards.** A customer with two open requests who accepts
on the older one after the newer would otherwise drag the displayed hire back in
time. The trigger only ever advances `serviceDate` (string compare on timestamp
ids) while still adding to `serviceDates`.

**Expired quotes.** `isActionableAt(now)` = `isLive && !isExpiredAt(now)`.
An expired offer keeps its profile link and its card, is struck through in
`QuoteLine`, is excluded from `QuoteSummary` and from the "الأقل سعرًا" badge,
sinks below every live offer in every sort, and **loses the accept button** — a
button that commits someone to a price they have withdrawn is worse than one that
is not there. `now` is threaded through as a parameter so a whole screen is
judged against one instant, but `_applicationTile` and `_contractorView` each
call `DateTime.now()` inline, so a card can in principle flip mid-frame.

**`QuoteSummary` divide-by-zero.** `averagePrice: quoted == 0 ? 0 : sum / quoted`
— an all-unpriced list must not produce `NaN`, because a stored `NaN` has already
poisoned an `orderBy` in this codebase once (`quote_comparison.dart:117-119`).

**`BidHistory` median.** Even counts take the **lower** of the two middles rather
than averaging, so every figure shown is a price this contractor actually quoted.

**Sort stability.** Ties fall through to `b.date.compareTo(a.date)` — string
comparison, because `DateTime.now().toString()` is lexicographically ordered and
comparing strings cannot throw on a malformed one the way `parse` can.

**Guest with a stale phone.** `userPhone` keeps its last signed-in value after a
sign-out, which is why every moderator/owner check pairs it with `!isGuestUser`.

**Blocked authors.** Filtered at map time in every paginator, and
`purgeBlockedFromLoadedLists` sweeps the already-loaded lists when a block
happens mid-session — the pagination filter alone would leave the person the user
just blocked sitting in the feed they came from for up to 5 minutes. On the API
build (P-22d) D1 leaves them out for a caller who signs the request, the purge
returns at once, and a projects board already read is read again from its first
page, with its filters, when `BlockedUsers.serverListChanged` moves: a block or an
unblock the server took, a sync that brings a different list, or a sign-in.

**Deleting a request orphans its subcollections** on the client path. Only
`deleteAccount` walks `ASKED_SERVICE_SUBCOLLECTIONS = ['applications', 'plan']`.

---

## 10. Web conversion notes

### 10.1 No browser equivalent — must be rebuilt differently

| Flutter | Web replacement |
|---|---|
| `SharedPreferences` — view dedupe (`viewed\|{phone}\|{date}`), invite dedupe (`invited\|{date}\|{phone}`), the publish draft, `BidDefaults`, the bookmark set | `localStorage`. All are per-device by design, so this is a faithful port; note the view counter will re-fire once per browser profile, and the publish draft becomes per-browser. Keep the exact key strings so a user who has both apps is not double-counted... except that they will be, because the two stores are separate. Accept it. |
| `ImagePicker().pickMultiImage()` + `File` + `putFile` | `<input type="file" multiple accept="image/*">` → `uploadBytes`. The repo's own README already flags that `putFile(File)` has no web implementation and `FlutterImageCompress` and `ui.ImmutableBuffer.fromFilePath` do not either. Compression must move to `canvas`/`createImageBitmap`, and Firebase Storage needs a CORS rule for the deployed origin. |
| `showDatePicker` / `showTimePicker` with Arabic help text | A custom picker. `<input type="datetime-local">` gives no control over the Arabic labels (**اختر يوم المعاينة** / **التالي** / **اختر وقت المعاينة** / **تأكيد**) and its own formatting fights `formatVisitMoment`. Build the two-step flow explicitly. |
| `showModalBottomSheet` | A bottom-anchored dialog on mobile widths, a centred modal on desktop. The apply form, the publish sheet, the edit sheet, the close-confirmation and the review composer are all sheets. Note the close-confirmation sheet is 200px tall with a `Colors.black54` ground and white text — it is the only dark surface left in this area. |
| `flutter_styled_toast` top toasts, 4 s, green/red | A top-anchored toast container. Keep 4 s, keep the green/red split, keep the 20px horizontal margin. |
| `launchUrl(mode: externalApplication)` for the maps link | `window.open(url, '_blank', 'noopener,noreferrer')`. Keep `AskedService.mapsUrlOrEmpty` as the gate — it exists because the request document is world-writable and the field is a link other people's browsers offer to open. The failure toast **تعذر فتح الخرائط** has no browser analogue (popups fail silently); consider rendering it as a real `<a>` so the browser handles it. |
| FCM push | A service worker + VAPID key. In-app notification rows still work from Firestore alone; only the OS-level push needs the worker. |
| `InteractiveViewer` pinch-zoom in the photo viewer | A lightbox with wheel/pinch zoom. `PageView` → a swipeable/arrow-keyed carousel with the `{i} / {n}` counter pill. |
| `PopupMenuButton` for the moderation ⋮ | Any menu primitive; keep the two items and their icons/colours. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)` — and honour it, because every animation in `motion.dart` currently degrades to a static frame. |

### 10.2 Changes that are unavoidable

**Layout.** `flutter_screenutil` scales a 400×800 phone design. On a desktop
viewport the app currently renders as a stretched phone. Treat the numbers in
this document as a **mobile** breakpoint and design desktop separately — in
particular the offers list, the comparison bar and the three-figure summary
rows want a wider treatment than a 400px column.

**Navigation.** The detail page is pushed with a hydrated `AskedService` object,
never an id. A web app needs real URLs. The natural route is
`/requests/{customerPhone}/{serviceDate}` — both halves are already the
notification deep-link format (`"{customerPhone}/{serviceDate}"`, joined by `/`
and split on `lastIndexOf('/')`). Phone numbers in a URL are a privacy
regression: `+966…` becomes visible in the address bar, in browser history and
in the `Referer` header. **This needs a decision** — either an opaque id map, or
accept it because the phone is already a document id readable by anyone through
the public collection-group rule. `serviceDate` is a
`DateTime.now().toString()` string containing spaces and colons and must be
percent-encoded.

**Deep-link hydration.** Every entry point except "عروضي" and notifications
currently arrives with the model in hand. On the web every route is cold, so
`/requests/:phone/:date` must do the `fetchAskedService` read itself and render
the same "لم يعد هذا المشروع متاحا" outcome on `null`.

**Cursor lifetime.** Firestore cursors here live on the `UsersFirestore`
singleton, keyed by query shape, and survive navigation. In React they must live
in a store that outlives the route (or be re-derived from the last document's
snapshot). The 5-minute `cacheTtl` and the "re-emit what is loaded rather than
fetching" behaviour of `emitAskedServicesStates` exist purely to keep read costs
down and should be ported — a naive "refetch on mount" React port multiplies the
project's Firestore bill by the number of times a user opens a tab.

**Scroll pagination.** The trigger is
`pixels >= maxScrollExtent - viewportDimension` — roughly one screen from the
bottom, deliberately not a flat pixel figure (a flat 500px was tuned when a page
held 3 items and pre-bought pages nobody scrolled to). `IntersectionObserver` on
a sentinel one viewport-height above the end is the equivalent.

**Search and filtering are client-side over loaded pages only.** The search box's
placeholder says so: **ابحث في المشاريع المحمّلة**. Firestore has no substring
search, and the alternatives are outside this project's read budget. Do not
"fix" this by adding a search service without also revisiting the read budget —
and do not silently make it look server-side, because the auto-fill rounds and
the "جرّب كلمة أخرى، أو حمّل المزيد من المشاريع" copy both depend on the user
understanding that only loaded pages are searched.

**Arabic text handling must be ported literally.** `normalizeArabic` folds
أ/إ/آ → ا, ة → ه, ى → ي and strips harakat; without it `matchesQuery`,
`hasSimilarOpenRequest`, `TradePicker`'s search and `ContentFilter` all fail on
real user input. `arabicRelativeTime` implements the four-bucket counted-noun
rule (1 / 2 / 3–10 / 11+) — `Intl.RelativeTimeFormat('ar')` produces different
strings, so port the hand-rolled version if the copy must match. Same for
`formatVisitMoment`, `formatAmount` (manual thousands separators, ASCII digits)
and `formatRiyals` (`'{n} ريال'`).

**`dir="rtl"` on the document root, then write logical CSS.** Several widgets are
written in *logical* order and rely on the ambient direction — `ProjectCard._header`
notes it was once written back-to-front because the app had no locale and every
layout resolved LTR, which produced the right picture only for as long as the
direction stayed wrong. Use `margin-inline-start`, `inset-inline-end` and friends
throughout; the numeric fields in the offer form are the one place that must be
forced LTR (`textDirection: TextDirection.ltr`).

**Dialog direction.** Every `AlertDialog` in this area is explicitly wrapped in
`Directionality(rtl)` because `MaterialApp` declares no locale and an unwrapped
dialog lays its title out from the left and puts the buttons on the wrong side.
On the web, one `dir="rtl"` at the root covers all of it.

### 10.3 Things to keep exactly

* **The write-then-mutate discipline.** Nothing in this area updates a local
  model before the server acknowledges. Optimistic UI here would let a card claim
  to be closed after a failed close, or show an offer as sent after a failed
  write. Port the pattern, not just the calls.
* **The atomic approve batch.** Three separate `updateDoc` calls will reproduce
  every partial state the batch exists to make impossible. Use `writeBatch`.
* **The re-file field stripping.** `visitAt` / `visitStatus` / `visitProposedBy`
  always removed, `status` removed when the stored value is `approved`. Getting
  this wrong silently deletes hire records and review entitlements.
* **The `applicationsCount` + application document in one batch.** Under
  `firestore.rules.next` the counter clause and the batch are load-bearing
  together: split them and either the counter drifts or (with an owner-only
  update rule) no contractor can bid at all.
* **`price == 0` means "بعد المعاينة", never "free".** It is never rendered as
  "0 ريال", never sorted as the cheapest, excluded from every aggregate, and
  counted separately in both summary bars. This single rule touches
  `QuoteLine`, `QuoteSummary`, `OffersSummary`, `BidHistory`, `sortApplications`,
  `CommissionNote`, `BudgetVerdict` and `PlanEntryCard`.
* **Unstated budget bounds do not constrain.** `budgetCovers` returns `false`
  when no budget was stated at all, and a lone `budgetMax` means "no more than
  this", not "exactly this".
* **The collection-group read rules.** Three lines of `firestore.rules` that, if
  dropped, empty three screens for everyone with no error message.
* **The `date` string is the document id.** It is `DateTime.now().toString()`
  (e.g. `2026-08-20 10:00:00.123456`), used as an id, as a sort key, as half of
  every deep link, as half of the bookmark id, as half of the completed-job id,
  and as the review dedupe key. Do not "improve" it to a `Timestamp` without
  migrating all six.

---

## 11. Open questions

1. **`askedServices` collection-scope `date` index.** `users_firestore.dart:692-694`
   asserts the index for "طلباتي" is "already declared in
   `firestore.indexes.json` (`askedServices.date`, DESCENDING, COLLECTION)". I
   read the file and found no such entry among the composite indexes — only the
   `applications` COLLECTION_GROUP one. A single-field descending order is served
   automatically by Firestore, so the query almost certainly works regardless,
   but the comment and the file disagree and I did not verify against a live
   project.
2. **Which ruleset is deployed.** `firebase.json` was not read for this area.
   `firestore.rules` (no auth) and `firestore.rules.next` (auth) differ
   materially in who may write what, and §8.3 documents both rather than picking
   one. Confirm before implementing client-side permission UI.
3. **`ContentFilter`'s full blocklist.** I read the matching algorithm
   (Arabic folding, leet de-substitution, whole-word matching with proclitic
   stripping `وال/فال/بال/كال/لل/ال/و/ف/ب/ل/ك`) and the first ~25 Arabic entries,
   not the complete set including the Latin entries.
4. **`jobs`** — the canonical 44-entry trade list in `lib/data.dart` was not
   transcribed. It is needed verbatim for `TradePicker` and for
   `serviceIcon(trade)`.
5. **Whether the two `_isOwner` definitions diverging (§8.1) is intentional.**
   `ApplicationsSection` uses the cached `userPhone`, the detail page uses
   `currentUserModel.phone`. The comments justify each locally but never
   acknowledge the pair.
6. **`ReviewComposerSheet`'s own form** (fields, star widget, validation, exact
   copy) is in `lib/ui/widgets/reviews/review_widgets.dart`, which belongs to the
   reviews area and was read only at its call site.
7. **`ProjectPlanPage` / `plan` subcollection.** `PlanEntryCard` hands over
   `quotedTotal` and the four identity fields; everything past that tap belongs
   to the payment-plan area.
8. **`RemoteImage` / `image_variants.dart` resolution ladder.** Site photos rely
   on a three-rung upload and a thumbnail pull; the exact variant naming and the
   DPR-based selection were not read.
9. **Guest gating on the requests tab.** The tab does not exist for guests, and
   `MyRequestsPage`'s own card tap has no guest check — unlike
   `AskedServicesPage` and the home carousel, which both toast. I did not find a
   path by which a guest reaches `MyRequestsPage`, but the asymmetry is
   unexplained in the code.
