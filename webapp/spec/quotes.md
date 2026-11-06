# Quotes, bids and hiring

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/`, the Cloud Functions at
`backend/functions/index.js`, and `firestore.rules` / `firestore.rules.next` /
`firestore.indexes.json` at the repo root. Every claim below is traceable to a
file and line quoted in place. Anything not verified is listed under
*Open questions* at the end of section 10.

**Scope.** The offer (quote) a contractor files on a customer's service request;
the comparison, sorting and acceptance of those offers by the customer; the
site-visit negotiation attached to an offer; the contractor's own offer
pipeline ("عروضي"); the contractor's saved bid defaults ("عرضي الافتراضي"); and
the hire record that acceptance produces and that gates the right to review.

**Vocabulary.** In the UI an application is always called an *offer* (عرض). In
the database it is an `applications` document. "Request" / "project" (طلب /
مشروع) is an `askedServices` document. The whole app is RTL, Arabic-only
(`locale: const Locale('ar')`, `mobile-app/lib/main.dart:194`).

**Money.** Every amount is Saudi riyals, rendered by `formatRiyals`
(`mobile-app/lib/ui/widgets/project_plan/plan_widgets.dart:13-27`):

```
formatAmount(n)  -> n.round(), absolute value, comma-grouped every 3 digits
                    from the right, prefixed '-' if negative.  e.g. 420000 -> "420,000"
formatRiyals(n)  -> "${formatAmount(n)} ريال"                  e.g. "420,000 ريال"
```

Amounts are always rendered `dir="rtl"` in the Flutter code (`textDirection:
TextDirection.rtl` on the price `Text`), which puts "ريال" to the left of the
digits while the digits themselves stay LTR.

**Palette** (`mobile-app/lib/styles/my_style.dart:6-7`,
`mobile-app/lib/styles/app_theme.dart:13-62`):

| Token | Value |
| --- | --- |
| `MyStyles.c1` / `AppTheme.tint` | `rgb(187, 222, 192)` = `#BBDEC0` |
| `MyStyles.c2` / `AppTheme.accent` | `rgb(48, 101, 67)` = `#306543` |
| `AppTheme.surface`, `AppTheme.card` | `#FFFFFF` |
| `AppTheme.border` | Material `grey.shade300` = `#E0E0E0` |
| `AppTheme.divider` | `rgba(0,0,0,0.12)` |
| `AppTheme.textPrimary` | `rgba(0,0,0,0.87)` |
| `AppTheme.textSecondary` | `rgba(0,0,0,0.54)` |
| `AppTheme.textFaint` | `rgba(0,0,0,0.38)` |
| "الأسرع" badge | `#2E6FA8` |
| expired-price chip, "قيد المراجعة" pill, over-budget pill | `#B07A05` |
| "تم قبول عرضك" status | `#2E7D32` |
| "سحبت هذا العرض" status | Material `blueGrey.shade600` = `#546E7A` |
| "لم يتم قبول عرضك" status | Material `red.shade700` = `#D32F2F` |
| "عرضك قيد المراجعة" status | Material `orange.shade800` = `#EF6C00` |

`AppTheme.cardDecoration` = white fill, 16 radius, 1px border
`rgba(0,0,0,0.07)`, and two shadows: `0 1px 2px rgba(0,0,0,0.05)` +
`0 5px 14px rgba(0,0,0,0.07)` (`app_theme.dart:42-62`).

All sizes below are given in the Flutter source's `flutter_screenutil` units
against a design size of **400 × 800** (`mobile-app/lib/main.dart:149`). `.r`,
`.w` and `.h` scale linearly off that; on a 400px-wide viewport `12.r == 12px`.

---

## 1. Screens and entry points

### 1.1 `ApplicationsSection` — the offer loop on a request
`mobile-app/lib/ui/widgets/applications_section.dart` (1410 lines).

Mounted as the last block of the project detail page,
`mobile-app/lib/ui/pages/full_asked_service_page.dart:204-211`:

```dart
ApplicationsSection(
  askedService: widget.askedService,
  onLifecycleChanged: () { if (mounted) setState(() {}); },
)
```

`onLifecycleChanged` exists so the status pill drawn higher up the page
(مفتوح → قيد التنفيذ → مكتمل) repaints after an approval or a completion.

It renders one of **three** things, decided in `build`
(`applications_section.dart:882-884`):

| Viewer | Predicate | Renders |
| --- | --- | --- |
| Project owner | `!isGuestUser && askedService.customerPhone == userPhone` (`:105-106`) | `_ownerView()` — the comparison bar, sort chips, one tile per offer |
| Contractor (any signed-in non-customer who is not the owner) | `!isGuestUser && currentUserModel != null && !currentUserModel.wasCustomer` (`:108-111`) | `_contractorView()` — their own offer + apply/edit button |
| Guest, or a signed-in **customer** who does not own this request | neither | `const SizedBox.shrink()` — nothing at all |

Before either, two other states are possible: a skeleton while loading
(`:820-837`) and an error card with an "إعادة المحاولة" button (`:839-880`).

### 1.2 `QuoteFormSheet` — the offer form
`mobile-app/lib/ui/widgets/quotes/quote_form.dart`.

A modal bottom sheet (`showModalBottomSheet`, `isScrollControlled: true`,
`backgroundColor: Colors.transparent`, `applications_section.dart:249-339`),
opened by the contractor's "تقديم عرض سعر" / "تعديل عرضك" button. Purely
presentational: it owns no controllers, does no validation, and writes nothing —
`_ApplicationsSectionState` owns all four `TextEditingController`s and the
materials selection (`applications_section.dart:72-80`), and the sheet's body is
wrapped in a `StatefulBuilder` so `sending` / `formError` / the materials chip
can repaint without rebuilding the page behind it.

### 1.3 `MyOffersPage` — "عروضي"
`mobile-app/lib/ui/pages/my_offers_page.dart` (645 lines).

Entry point: profile tab → tile titled **"عروضي"**, subtitle **"كل العروض التي
قدمتها ونتائجها"**, icon `local_offer_outlined`, shown only when
`!_isCustomer && !isGuestUser` (`mobile-app/lib/ui/pages/profile_page.dart:392-398`).
A guest tapping it gets the sign-in prompt instead (`profile_page.dart:733-737`).

### 1.4 `BidDefaultsPage` — "عرضي الافتراضي"
`mobile-app/lib/ui/pages/bid_defaults_page.dart` (209 lines).

Entry point: profile tab → tile titled **"عرضي الافتراضي"**, subtitle **"وفّر
وقتك عند التقديم على المشاريع"**, icon `bolt_outlined`, shown only when
`!_isCustomer && !isGuestUser` (`profile_page.dart:356-366`). It is pushed
without a `BlocProvider` — it touches no cubit and no network.

### 1.5 `EachWorkerPage` — where a hire record is spent
`mobile-app/lib/ui/pages/each_worker_page.dart`.

Not a quotes screen, but it is the only *consumer* of `HireRecord`: the
"قيّم المقاول" action on a contractor's profile is gated on one, see §2.11.

### 1.6 Dialogs and pickers reachable from this area

| Dialog | Where | Source |
| --- | --- | --- |
| Accept confirmation ("قبول المقاول") | owner tile → "قبول" | `applications_section.dart:449-483` |
| Completion confirmation ("إنجاز المشروع") | owner completion card → "تم إنجاز المشروع" | `applications_section.dart:718-741` |
| Withdraw confirmation ("سحب العرض") | عروضي card → "سحب العرض" | `my_offers_page.dart:110-136` |
| Site-visit day picker | site visit card → propose/reschedule | `site_visit_card.dart:44-52` |
| Site-visit time picker | immediately after the day picker | `site_visit_card.dart:55-61` |
| Review composer sheet | after completion, and from the profile | `applications_section.dart:773-785` |

---

## 2. User journeys (numbered, step by step, including every branch)

Every branch is enumerated. Arabic strings are exact.

### 2.1 Contractor opens a project they have not bid on

1. `ApplicationsSection.initState` (`:148-161`) captures the `UsersCubit`, calls
   `_load()`, and — if the viewer is signed in, is not the owner, and
   `currentUserModel` has not arrived yet — subscribes to the cubit stream and
   re-runs `_load()` the moment the profile lands.
   This subscription is load-bearing: without it a contractor who cold-starts
   straight into a project took the "neither role" branch, never fetched their
   own offer, saw "تقديم عرض سعر" as if they had never applied, and submitting
   the defaults-seeded form **silently overwrote the real quote on the table**
   (the bug is documented verbatim at `applications_section.dart:136-146`).
2. `_load()` branches (`:163-214`):
   - `isGuestUser` → `_loading = false`, render nothing.
   - owner → `loadAskedServiceApplications` (§4.2) + optionally `hasReviewed`.
   - contractor → `loadMyApplication` (§4.3) → `_mine`.
   - otherwise → `_loading = false`, render nothing.
   - any throw → `_error = 'تعذر تحميل الطلبات، حاول مرة أخرى'`.
3. With `_mine == null` the section shows only the CTA button:
   `Icons.send` + **"تقديم عرض سعر"**, 48h tall, `#306543`, radius 14
   (`:1067-1089`).
4. Three states decide what sits in that slot, in this precedence
   (`:1038-1089`):
   1. `applied && _mine!.isApproved` → **nothing** (an accepted offer is locked;
      re-filing used to reset `status` to `pending`, which
      `onApplicationApproved` read as a withdrawal and answered by deleting the
      customer's hire record — see the comment at `:1026-1037`);
   2. `!askedService.isOpen` → a grey locked panel (`grey.shade100` fill, radius
      14, `black12` border, `lock_outline` icon) reading
      **"اكتمل هذا المشروع ولم يعد يستقبل عروضًا"** when the request is
      `completed`, otherwise **"لم يعد هذا الطلب يستقبل عروضًا"**;
   3. otherwise the apply/edit button.

### 2.2 Contractor files a new offer

1. Tap "تقديم عرض سعر" → `_openApplySheet()` (`:228-354`).
2. The form is **pre-filled from `BidDefaults.instance`** because `_mine == null`
   (`:234-243`):
   - message ← `defaults.message`
   - price ← `''` (never defaulted — price is per project)
   - duration ← `''` (never defaulted)
   - validity ← `defaults.validDays > 0 ? defaults.validDays.toString() : ''`
   - materials ← `defaults.materials`
3. The sheet renders (`quote_form.dart:62-189`), top to bottom:
   - title **"تقديم عرض سعر"** (centred, bold, `#306543`);
   - subtitle **"العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة للمقارنة."**
     (11r, `black54`);
   - label **"السعر الإجمالي"**, then — only if
     `BidHistory.of(cubit.myOffers).isUseful` — the history hint (§2.10), then a
     numeric field, hint **"اتركه فارغًا إذا كان السعر بعد المعاينة"**, suffix
     **"ريال"**, icon `payments_outlined`, `maxLength: 9`;
   - label **"مدة التنفيذ"**, numeric field, hint **"اختياري"**, suffix
     **"يوم"**, icon `schedule`, `maxLength: 4`;
   - label **"السعر ساري لمدة"**, numeric field, hint
     **"اختياري — اتركه فارغًا لسعر غير محدد المدة"**, suffix **"يوم"**, icon
     `event_available_outlined`, `maxLength: 4`;
   - label **"المواد"**, then three mutually exclusive equal-width buttons
     (38h, radius 10) in enum order: **"لم يحدد"** / **"شامل المواد"** /
     **"مصنعية فقط"**; the selected one is `#306543` with white bold text, the
     rest white with `black54` text;
   - label **"رسالتك للعميل"**, then a 4-line `TextField`, `maxLength: 500`,
     hint **"خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر"**;
   - the error line, when set (12r, `red.shade700` = `#D32F2F`, right-aligned);
   - the submit button, 46h, `#306543`, radius 12, label **"إرسال العرض"** —
     the same label whether creating or editing. While `sending` it is disabled
     and shows an 18r white `CircularProgressIndicator` (strokeWidth 2).
   All three numeric fields use `FilteringTextInputFormatter.digitsOnly` — they
   reject non-digits **at the keystroke**, so they can never hold `'١٢٠٠٠'` or
   `'12,000 ريال'` (`quote_form.dart:272-282`). They are `textDirection: ltr`
   inside the RTL sheet with `textAlign: right`.
4. Submit runs the validation ladder in `onSubmit`
   (`applications_section.dart:271-304`) — see §6.1 for the exact refusals.
5. On a clean form: `sending = true`, `formError = null`, then
   `applyToAskedServiceFromCubit(...)` (§4.4).
6. Outcomes:
   - success → `submitted = true`, the sheet pops, `_load()` re-runs, and a
     `SnackBar` reads **"تم إرسال عرضك للعميل"** (`:349-353`). The toast is gated
     on `submitted`, not on `_mine != null`, because a contractor with an
     existing offer who opened the edit sheet and swiped it away un-sent was
     otherwise told their edit had been sent (`:342-348`);
   - `StateError` from the cubit → `sending = false`, `formError = e.message`.
     Those messages are already user-facing Arabic and are shown verbatim rather
     than being dressed up as a network failure (`:321-328`);
   - any other throw → `sending = false`,
     `formError = 'تعذر إرسال عرضك، حاول مرة أخرى'`.
7. Dismissing the sheet without submitting still runs `_load()` (`:347`), so the
   card refreshes, but shows no toast.

### 2.3 Contractor edits an existing offer

Identical to §2.2 except:

1. Button reads **"تعديل عرضك"** with `Icons.edit`; sheet title reads
   **"تعديل عرضك"**.
2. Pre-fill comes from `_mine`, never from the defaults (`:234-243`):
   message ← `_mine.message`; price ← `_mine.price.round().toString()` when
   `hasPrice` else `''`; duration ← `_mine.durationDays.toString()` when
   `hasDuration` else `''`; validity ← `_mine.validDays.toString()` when `> 0`
   else `''`; materials ← `_mine.materials`.
   *A default never overwrites what was actually sent.*
3. The write is the same `applyToAskedService` call. Server-side it becomes a
   merging `set` on the same document id (the contractor's phone), with three
   keys **stripped from the payload** on a re-file
   (`users_firestore.dart:829-847`):
   `visitAt`, `visitStatus`, `visitProposedBy` — always — plus `status` when the
   stored status is already `approved`. Without those removals an edit blanked a
   confirmed site visit and reset an approved offer to `pending`.
4. `applicationsCount` is **not** incremented on a re-file, and **no** "عرض
   جديد" notification is sent (`user_cubit.dart:1060-1092`).
5. A *withdrawn* offer that is re-filed does become `pending` again — that is
   deliberate ("a withdrawn offer being re-filed genuinely is a fresh pending
   offer", `users_firestore.dart:838-839`).

### 2.4 Contractor manages bid defaults

1. Profile → "عرضي الافتراضي" → `BidDefaultsPage` (no cubit, no network).
2. `initState` seeds three controls from the in-memory singleton
   (`bid_defaults_page.dart:29-36`): message, `validDays` (blank when `0`),
   materials.
3. Body (ListView, padding `16w/16h/16w/24h`):
   - intro paragraph: **"ما تكتبه هنا يظهر جاهزًا في نموذج تقديم العروض، ويمكنك
     تعديله في كل مرة قبل الإرسال. السعر ومدة التنفيذ تبقى لكل مشروع على حدة."**
     (12r `black54`, line-height 1.7);
   - **"رسالتك الافتراضية للعميل"** → 5-line field, `maxLength: 500`, hint
     **"خبرتك، وطريقة تنفيذك، وما يشمله السعر عادة"**;
   - **"مدة سريان السعر الافتراضية"** → digits-only field, `maxLength: 4`,
     hint **"اختياري"**, suffix **"يوم"**;
   - **"المواد"** → the same three-way selector, 40h, selected `#306543` on
     white text, unselected `#BBDEC0` on `black54` text;
   - **"حفظ"** button, 46h, `#306543`, radius 12;
   - **"مسح الافتراضيات"** text button, 13r, `black54`.
4. Save: `_saving = true` → `BidDefaults.save(message, validDays: int.tryParse(text) ?? 0, materials)`
   → `_saving = false` → green toast **"تم حفظ عرضك الافتراضي"** → `maybePop()`.
5. Clear: `BidDefaults.clear()` (which is `save('', 0, unspecified)`), then the
   controllers are emptied, materials reset, and a green toast reads
   **"تم المسح"**. The page does **not** pop.
6. Storage is `SharedPreferences`, device-local, never on the server
   (`bid_defaults.dart:27-29`): keys `bidDefaultMessage` (String),
   `bidDefaultValidDays` (int), `bidDefaultMaterials` (String, the enum
   `.name`). Both `load()` and `save()` swallow every exception — a device that
   cannot read its preferences must still let the contractor bid
   (`bid_defaults.dart:52-83`).
7. Clamping (`bid_defaults.dart:91-101`): the message is trimmed then truncated
   to 500 chars; `validDays <= 0` → `0`, `> 3650` → `3650`; an unrecognised
   materials name → `unspecified`.
8. `BidDefaults.instance.load()` runs once at app boot,
   `mobile-app/lib/main.dart:89`.

### 2.5 Customer compares the offers on their project

`_ownerView()` (`applications_section.dart:1103-1178`), top to bottom:

1. Header: a 3w × 16h `#306543` bar, then **"العروض المقدمة (N)"** where `N` is
   `_applications.length` — **every** offer including withdrawn, rejected and
   lapsed ones.
2. If the list is empty: **"لا توجد عروض بعد"** (15r `black54`, centred), then a
   nudge (11r `black45`, centred) that branches on whether the request declared
   any trades (`:1137-1145`):
   - `services.isEmpty` → **"أضف تخصصات لطلبك ليصل للمقاولين المناسبين، أو تصفح
     المقاولين وادعُ من يناسبك للتقديم."**
   - otherwise → **"تصفح المقاولين في تخصصك وادعُ من يناسبك لتقديم عرض."**
3. Otherwise: `QuoteSummaryBar`, then `QuoteSortBar`, then one
   `_applicationTile` per offer in `sortApplications(_applications, _sort)`
   order.
4. Below the list, when an approved offer exists: the completion card (§2.9)
   and `PlanEntryCard` seeded with `quotedTotal: approved.price`.

**`QuoteSummaryBar`** (`mobile-app/lib/ui/widgets/quotes/quote_summary_bar.dart`):

- Renders `SizedBox.shrink()` unless `summary.isComparable`, i.e.
  `quotedCount >= 2` (`quote_comparison.dart:66`). "One price is not a range."
- Container: `#BBDEC0` fill, radius 12, padding 12, bottom margin 12.
- Row 1: `insights_outlined` icon (15r, `#306543`), **"مقارنة العروض"** (12r
  bold `#306543`), spacer, **"{quotedCount} عرض بسعر"** (10r `black54`).
- Row 2: three equal figures separated by 1px × 26h white rules —
  **"أقل عرض"** / **"المتوسط"** / **"أعلى عرض"** (10r `black54` labels; 13r bold
  `black87` values, `FittedBox`-scaled, `formatRiyals`).
- If `spread > 0`: **"الفرق بين أقل وأعلى عرض {formatRiyals(spread)}"**.
- If `total - quotedCount > 0`: **"عرض واحد بسعر بعد المعاينة"** when exactly 1,
  else **"{n} عروض بسعر بعد المعاينة"**.

**`QuoteSortBar`** — defined at the bottom of `applications_section.dart:1362-1410`,
not in the `quotes/` folder. Hidden entirely unless `summary.isComparable`. A
horizontally scrollable row of three `ChoiceChip`s, 8w gap, 11r bold labels,
`showCheckmark: false`, no border; unselected `#BBDEC0` with `#306543` text,
selected `#306543` with white text. Labels come from `QuoteSort.label`
(`quote_comparison.dart:20-29`): **"الأحدث"**, **"الأقل سعرًا"**,
**"الأسرع تنفيذًا"**. Default is `newest`; the choice is **never persisted** —
it lives as long as the widget (`quote_comparison.dart:5-6`).

**`_applicationTile`** (`applications_section.dart:1180-1341`) — one white card,
radius 12, padding 12, bottom margin 10, border `#306543` at 1.4px when the
offer is approved and `black12` at 1px otherwise:

1. Row: 20r avatar (`RemoteAvatar`, `#BBDEC0` background, fallback
   `assets/images/owner1.png`), contractor name (15r bold `black87`, 1 line,
   ellipsis), `ModerationMenu` (report/block; hides itself on your own content),
   and — only when the offer is approved, withdrawn or rejected — a `#BBDEC0`
   pill, radius 10, 10r `#306543` text reading **"مقبول"** / **"لم يُقبل"** /
   **"سحب المقاول عرضه"**.
2. `QuoteLine(application, summary: summary)` (see below).
3. `BudgetVerdict`, right-aligned, **only when the request stated a budget**
   (`askedService.hasBudget`). Owner-only by construction — a contractor seeing
   it on a rival's offer would be reading the customer's negotiating position
   (`:1246-1247`). Copy from
   `mobile-app/lib/ui/widgets/request/budget_chip.dart:92-113`:
   - inside the range → **"ضمن الميزانية"**, `check_circle_outline`, `#306543`;
   - `budgetMax > 0 && price > budgetMax` →
     **"أعلى من الميزانية بـ {formatRiyals(price - budgetMax)}"**,
     `trending_up`, `#B07A05`;
   - otherwise (under a stated floor) → **"أقل من الميزانية المحددة"**,
     `trending_down`, `#2E6FA8`;
   - nothing at all when the request has no budget or the offer has no price.
4. The contractor's message (12r `black87`).
5. `SiteVisitCard`, **only when `application.isActionableAt(DateTime.now())`**
   — asking somebody to a site over a withdrawn or lapsed offer is a wasted
   morning for both (`:1262-1264`).
6. `CommissionNote`, only when `isApproved && hasPrice`.
7. Action row:
   - **"عرض الملف"** (outlined, always) → pushes `EachWorkerPage` for that
     contractor, after one user-document read;
   - **"مراسلة"** (outlined) — hidden once this offer is approved;
   - **"قبول"** (filled `#306543`) — shown only when **no** offer on the project
     is approved yet *and* `application.isActionableAt(now)`. A withdrawn,
     rejected or lapsed offer keeps its profile link but loses the accept
     button;
   - **"فتح المحادثة"** (filled `#306543`) — replaces the accept slot on the
     approved offer, and **only** opens the chat. Tapping it used to route back
     through the whole approval, producing a fresh hire write and a duplicate
     "تم قبول عرضك" push on every tap (`:1310-1314`).

**`QuoteLine`** (`mobile-app/lib/ui/widgets/quotes/quote_widgets.dart:19-208`):

- If `hasPrice`: `formatRiyals(price)` at 18r bold. Colour `#306543` normally;
  when `isExpiredAt(now)` it becomes `AppTheme.textFaint` (`rgba(0,0,0,0.38)`)
  **with a line-through**. A lapsed price is struck through, never hidden.
- If `!hasPrice`: `location_searching` icon (15r, `black54`) + **"السعر بعد
  المعاينة"** (13r `black54`). Never "0 ريال".
- Badges, right of the price, only when a `summary` was passed **and**
  `summary.isComparable` **and** `!isExpired`:
  - **"الأقل سعرًا"** + `trending_down`, `#306543`, when
    `hasPrice && price == summary.lowestPrice`;
  - **"الأسرع"** + `bolt`, `#2E6FA8`, when
    `hasDuration && durationDays == summary.shortestDurationDays`.
  Both badge chips are 10% tint of their colour, radius 10, 10r bold text.
- A wrap of chips (6w/6h spacing), each `#BBDEC0`, radius 20, 10r `#306543`:
  - `hasDuration` → `schedule` + **"مدة التنفيذ {durationDays} يوم"**;
  - `materials != unspecified` → `inventory_2_outlined` +
    `materials.shortLabel`: **"شامل المواد"** or **"بدون مواد"**
    (`service_application_model.dart:100-109`);
  - `validUntil != null` → the validity chip:
    - expired → `event_busy_outlined`, `#B07A05` at 10% fill,
      **"انتهى سريان السعر {arabicRelativeTime(until, now)}"** (e.g.
      "انتهى سريان السعر منذ 3 أيام");
    - `daysLeft <= 0` → **"ينتهي سريان السعر اليوم"**, `#306543`;
    - otherwise → **"السعر ساري {daysLeft} يوم"**, `#306543`, where
      `daysLeft = until.difference(now).inDays`.

`arabicRelativeTime`
(`mobile-app/lib/ui/widgets/notifications/arabic_relative_time.dart:63-85`)
applies Arabic counted-noun rules — 1 and 2 drop the numeral entirely
("دقيقة", "دقيقتين"), 3–10 take the broken plural ("5 دقائق"), 11+ return to the
singular ("15 دقيقة") — across `الآن` / دقيقة / ساعة / يوم / شهر / سنة, and
clamps a negative elapsed time to zero.

**`CommissionNote`** (`quote_widgets.dart:222-252`): renders nothing without a
price. Otherwise a `#BBDEC0` box, radius 10, with `receipt_outlined` (15r
`#306543`) and 11r `black87` text:
**"عمولة مقاولون ١٪ على هذا الاتفاق: {formatRiyals(price * 0.01)}"**.
The rate is `kMokawlonCommissionRate = 0.01`
(`service_application_model.dart:126`) and is stated as an obligation under
المادة الثانية of the usage agreement, payable within ten days. **No money moves
through the app** — this is a statement, not a charge.

### 2.6 Customer accepts an offer

1. Tap "قبول" → `_approve(application)` (`:431-544`).
2. **Guard**: if `_approvedApplication != null` already, a `SnackBar` reads
   **"سبق أن قبلت عرضًا على هذا الطلب"** and nothing else happens (`:435-440`).
   This is belt-and-braces behind the button logic — one hire per project.
3. `rivals` = every *other* offer whose status is `pending` (`:442-447`).
4. A confirmation `AlertDialog`, RTL, titled **"قبول المقاول"**, whose body is
   the join of up to three sentences with a single space (`:462-470`):
   - with a price: **"سيتم قبول عرض {contractorName} بمبلغ {formatRiyals(price)}،
     وفتح محادثة بينكما."**
     without: **"سيتم قبول عرض {contractorName} وفتح محادثة بينكما."**
   - if `rivals > 0`: **"سيتم الاعتذار عن بقية العروض، وسيتوقف الطلب عن استقبال
     عروض جديدة."**
   - always: **"هل تريد المتابعة؟"**
   Actions: **"إلغاء"** → `false`, **"قبول"** → `true`.
5. On confirm → `approveApplicationFromCubit` (§4.6). On throw → `SnackBar`
   **"تعذر قبول الطلب، حاول مرة أخرى"** and the flow stops.
6. On success: `setState({})`, `onLifecycleChanged?.call()`.
7. Then `ChatFirestore().openThread(...)` with a deterministic id, and the app
   pushes `ChatRoomPage`. If **that** throws, the message is deliberately
   different — the hire has already landed:
   **"تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات"** (`:534-543`).

What the acceptance actually does, atomically (§4.6): the chosen offer →
`approved`; every rival that was `pending` → `rejected`; the request →
`status: 'inProgress'`, `isOpen: false`. Then the hire index is written, the
winner is pushed "تم قبول عرضك", and the losers are pushed "لم يتم قبول عرضك".

### 2.7 Customer messages an applicant without hiring

`_message(application)` (`:557-593`). Opens (or reuses) the same deterministic
chat thread the approval would use, so a question asked first and a hire made
later land in one conversation. Failure → `SnackBar`
**"تعذر فتح المحادثة، حاول مرة أخرى"**.

This does not reopen the cold-calling problem the app closed: the customer's
phone number is never shown on this screen, and it is the customer initiating,
on their own project (`:553-556`).

### 2.8 Contractor withdraws an offer

Only from "عروضي" (`my_offers_page.dart:109-149`). The button is drawn only when
`application.canWithdraw`, i.e. `status == pending`
(`service_application_model.dart:339`).

1. Confirmation dialog titled **"سحب العرض"**, body **"سيظهر للعميل أنك سحبت
   عرضك، ولن يعود ضمن العروض المتاحة له. يمكنك تقديم عرض جديد لاحقًا ما دام
   الطلب مفتوحًا."**, actions **"إلغاء"** (`black54`) and **"سحب العرض"**
   (`red.shade700`).
2. `withdrawOfferFromCubit(offer)` (§4.7):
   - re-checks `canWithdraw` and throws `StateError('Only a pending offer can be
     withdrawn.')` otherwise — this string is **not** user-facing;
   - writes `{status: 'withdrawn'}` merged onto the application;
   - mutates the in-memory object **only after** the write lands, re-emits
     `MyOffers`;
   - fires a notification to the customer (title **"تم سحب أحد العروض"**, body
     **"سحب {name} عرضه على طلبك"**).
3. Failure → red toast **"تعذر سحب العرض، حاول مرة أخرى"**.
   Success → green toast **"تم سحب عرضك"**.
4. It is a status change, never a delete: deleting would make the offer vanish
   from under a customer mid-comparison, and `applicationsCount` may only step
   forward under `firestore.rules`, so nothing could decrement it honestly
   (`user_cubit.dart:1266-1275`).

### 2.9 Customer completes the project, then reviews

`_completionCard(approved)` (`:617-712`) appears the moment somebody is hired.

- Heading + icon: `flag_outlined` + **"إنجاز المشروع"** while in progress;
  `verified_outlined` + **"اكتمل المشروع"** once completed.
- Body text, three branches:
  - not completed → **"عندما ينتهي {name} من العمل، أكد الإنجاز هنا ليُضاف إلى
    أعماله المنجزة ويمكنك تقييمه."**
  - completed, not yet reviewed → **"كيف كان أداء {name}؟ تقييمك يساعد غيرك على
    الاختيار."**
  - completed and reviewed → **"شكرًا، تم تسجيل تقييمك لـ {name}."**
- Action: while in progress, a filled 42h `#306543` button **"تم إنجاز المشروع"**
  with `check_circle_outline`; once completed and unreviewed, an outlined 42h
  button **"قيّم المقاول"** with `rate_review_outlined`; once reviewed, nothing.

`_confirmComplete()` (`:714-764`):

1. Dialog **"إنجاز المشروع"** / **"هل انتهى {name} من العمل؟ سيُسجل المشروع كمنجز
   ويُضاف إلى أعماله، ولا يمكن التراجع عن ذلك."** Actions **"ليس بعد"** and
   **"نعم، اكتمل"**.
2. `_completing = true` (the button is disabled and shows a 15r spinner, so it
   cannot be double-tapped into two notifications, `:91-93`).
3. `completeAskedServiceFromCubit` (§4.9) returns a bool. `false` → `SnackBar`
   **"تعذر تأكيد الإنجاز، حاول مرة أخرى"** and stop.
4. `true` → `setState({})`, `onLifecycleChanged?.call()`, then the review
   composer opens immediately — "the one moment a rating is most likely to
   actually get written" (`:761-763`).

`_openReviewComposer(approved)` (`:769-814`): refuses silently when
`currentUserModel == null` or `_reviewedThisProject`. On a returned `RateModel`
it calls `addRatingsFromCubit`:
- `AlreadyReviewedException` → `_reviewedThisProject = true`, `SnackBar`
  **"سبق أن قيّمت هذا المقاول على هذا المشروع"**;
- other throw → `SnackBar` **"تعذر إضافة التقييم، حاول مرة أخرى"**;
- success → `_reviewedThisProject = true`, `SnackBar` **"شكرًا على تقييمك"**.

### 2.10 Contractor reviews their pipeline in "عروضي"

`MyOffersPage` (`my_offers_page.dart`). App bar title **"عروضي"**.

1. `initState`: adopt the cubit's current `myOffersFilter`, attach a scroll
   listener, `_loadMore(reset: true)`.
2. Layout: `_OffersSummaryBar` → filter chips → the list.
3. **`_OffersSummaryBar`** (`:337-448`), hidden when `summary.total == 0`.
   `#BBDEC0` box, radius 12, margin `16w/12h/16w/10h`:
   - `insights_outlined` + **"ملخص عروضك"** (12r bold `#306543`), spacer,
     **"{total} عرض"** (10r `black54`);
   - two figures split by a 1px × 32h white rule: **"أعمال مقبولة"** with
     `formatRiyals(approvedValue)` and **"{approved} عرض"**; **"قيد المراجعة"**
     with `formatRiyals(pendingValue)` and **"{pending} عرض"**. Values 14r bold
     `black87` (`FittedBox`), counts 9r `black38`;
   - if `approvedValue > 0`: **"عمولة مقاولون ١٪ على الأعمال المقبولة:
     {formatRiyals(approvedValue * 0.01)}"**;
   - if `unpricedCount > 0`: **"عرض واحد بدون سعر غير محتسب في المبالغ"** when
     exactly 1, else **"{n} عروض بدون سعر غير محتسبة في المبالغ"**. This line
     exists so a contractor does not conclude the arithmetic is wrong (`:410-411`).
4. **Filter chips** (`:265-299`), centred, 36h, radius 20, 1px `#306543` border;
   selected = `#306543` fill + white bold text, unselected = transparent +
   `#306543` text. Labels from `OfferFilter.label`
   (`my_offer.dart:52-62`): **"الكل"**, **"قيد المراجعة"**, **"مقبولة"**.
   Disabled while `_paginating`. Changing filter resets the list and jumps the
   scroll position back to the top.
5. **Empty state** (`:301-333`), shown only when
   `offers.isEmpty && !_paginating && _completed && _error == null`:
   `local_offer_outlined` 46r `black38`, then a headline that names the active
   filter — **"لا توجد عروض مقبولة بعد"** / **"لا توجد عروض قيد المراجعة"** /
   **"لم تقدم أي عرض حتى الآن"** — then **"تصفح المشاريع المعروضة وقدّم عرض سعر،
   وستجد كل عروضك هنا."**
6. **`_OfferCard`** (`:450-644`), radius 16 (`AppTheme.radius`), border
   `#306543` @1.4px when approved, `#E0E0E0` @1px otherwise:
   - status pill (10% tint, radius 20, 10r bold): **"مقبول"** `#306543`,
     **"مسحوب"** `black54`, **"غير مقبول"** `black54`, **"قيد المراجعة"**
     `#B07A05`;
   - a spinner (14r) replaces the `chevron_left` while that row is opening;
   - `offer.title` — the denormalised `projectSummary`, or the fallback
     **"مشروع بتاريخ {serviceDate[0..10]}"** for offers filed before the excerpt
     existed (`my_offer.dart:34-38`);
   - a right-aligned meta row with customer name (`person_outline`) and city
     (`place_outlined`), each omitted when blank;
   - a divider, then `QuoteLine(application)` — **no summary**, so no badges;
   - when `application.hasVisit`: a one-line visit row
     **"{معاينة | visitStatus.label}: {formatVisitMoment(visitAt)}"**, bold
     `#306543` when confirmed, otherwise normal `black54` (`:583-612`);
   - when withdrawable: a left-aligned red text button `undo` + **"سحب العرض"**.
7. Tapping a card → `_open(offer)` (`:152-187`): guards on `_openingKey` so only
   one row can be opening, reads the parent project (§4.10), and either pushes
   `FullAskedServcePoge` or shows the red toast **"لم يعد هذا المشروع متاحا"**
   (note: no ة on متاحا, exactly as in source). On return it re-runs
   `_loadMore(reset: true)` because the customer may have accepted this very
   offer while the project was open.
8. **`ListEndFooter`** at the tail (`mobile-app/lib/ui/widgets/list_footer.dart`):
   error → **"تعذر تحميل المزيد من العروض"** + **"إعادة المحاولة"**; loading →
   a 22r spinner; completed → **"لا توجد عروض أخرى"** between two 24w hairlines;
   otherwise a **"عرض المزيد"** text button.

**`BidHistory`** (`my_offer.dart:172-238`) is derived from whatever `myOffers`
holds — so it is simply **absent until "عروضي" has been opened at least once**,
and costs nothing. `isUseful` requires `pricedCount >= 2`. The hint drawn above
the price field (`quote_form.dart:196-239`) reads
**"عروضك السابقة: من {formatAmount(lowest)} إلى {formatRiyals(highest)}"**, and
when `hasWon` a second line: **"المقبولة منها: {formatRiyals(wonLowest)}"** if
the won range is a single value, else
**"المقبولة منها: من {formatAmount(wonLowest)} إلى {formatRiyals(wonHighest)}"**.
`median` is the **lower** of the two middles on an even count
(`priced[(priced.length - 1) ~/ 2]`), so every figure shown is a price this
contractor actually quoted — it is computed but not currently rendered anywhere.

### 2.11 The hire record and the right to review

1. Acceptance writes `users/{customerPhone}/hires/{contractorPhone}` (§4.6,
   §5.1).
2. On a contractor's profile, `EachWorkerPage.loadHire()`
   (`each_worker_page.dart:172-204`) does one read by known path. If a record
   comes back and `latestProject` is non-empty it then asks `hasReviewed` and,
   if not, reads the project itself.
3. `canReview` (`each_worker_page.dart:119-124`) =
   `canAssess && hire != null && hire.latestProject.isNotEmpty &&
   !hasReviewedThisProject && !hireAwaitingCompletion`, where `canAssess` means
   a signed-in **customer** who is not viewing themselves, and
   `hireAwaitingCompletion` is `hireProject != null && hireProject.isInProgress`
   — only an explicit قيد التنفيذ blocks; a legacy or unreadable project passes,
   because "cannot check" must never take away a right the customer holds
   (`:133-141`).
4. The explanatory line under the disabled state reads **"لا يمكن التقييم إلا
   لعميل قَبِل عرض هذا المقاول على مشروعه واكتمل تنفيذه، ومرة واحدة لكل مشروع."**
   (`each_worker_page.dart:806-807`).
5. Refusals from `_openReviewComposer` (`:822-845`), in order:
   **"التقييم متاح للعملاء فقط"** / **"التقييم متاح بعد قبولك عرض هذا المقاول
   على أحد مشاريعك"** / **"سبق أن قيّمت هذا المقاول على هذا المشروع"** /
   **"التقييم متاح بعد تأكيد إنجاز المشروع من صفحة الطلب"**.

`HireRecord.covers(projectDate)` (`hire_record.dart:63-68`) matches against the
**`serviceDates` list** when it is non-empty and falls back to the single
`serviceDate` otherwise. `latestProject` (`:71-74`) prefers `serviceDate` and
falls back to `serviceDates.last`.

### 2.12 Site visit — propose, confirm, decline, reschedule

The card is the same widget on both sides
(`mobile-app/lib/ui/widgets/quotes/site_visit_card.dart:75-302`); which controls
it shows depends **only on who proposed**.

Shown on the customer's tile for every `isActionableAt(now)` offer
(`applications_section.dart:1265-1273`) and on the contractor's own offer card
under the same condition (`:1012-1020`).

States:

| `visitStatus` | headline | detail | control |
| --- | --- | --- | --- |
| `none` (or unparseable date) | **"معاينة الموقع"** | **"معاينة الموقع هي ما يحوّل السعر التقديري إلى سعر حقيقي. حدد موعدًا يبقى مكتوبًا عند الطرفين."** | outlined **"اقترح موعد معاينة"** |
| `proposed`, I proposed | `formatVisitMoment(at)` | **"بانتظار رد الطرف الآخر على الموعد المقترح."** | outlined **"اقترح موعدًا آخر"** |
| `proposed`, they proposed | `formatVisitMoment(at)` | **"الطرف الآخر يقترح هذا الموعد — هل يناسبك؟"** | filled **"يناسبني"** + outlined **"لا يناسبني"** |
| `confirmed` | **"معاينة الموقع: {formatVisitMoment(at)}"** | **"الموعد مؤكد من الطرفين."**, or **"انتهى موعد المعاينة المتفق عليه."** once the moment has passed | outlined **"تغيير الموعد"** |
| `declined` | **"معاينة الموقع"** | **"لم يناسب الموعد السابق. اقترح موعدًا جديدًا."** | outlined **"اقترح موعد معاينة"** (`at == null` path) or **"اقترح موعدًا آخر"** |

Styling: margin-top 10, padding 11, radius 11. Fill is `#BBDEC0` at 30% opacity
when confirmed, `grey.shade50` (`#FAFAFA`) otherwise. Border is `#306543` at 45%
opacity when this side owes an answer, `rgba(0,0,0,0.06)` otherwise. Icon is
`event_available_outlined` when confirmed, `event_outlined` otherwise, coloured
`#306543` / `black54`. Buttons are 34h, radius 9, 11.5r bold.
While `busy` (`_visitBusyFor == application.contractorPhone`) the whole control
row is replaced by a centred 18r spinner — so only the one card being written
spins.

Picking a moment (`site_visit_card.dart:35-65`):
- `base` = the existing visit if it is in the future, otherwise
  **tomorrow at 10:00**;
- date picker: `firstDate` = today, `lastDate` = now + **120 days**, helpText
  **"اختر يوم المعاينة"**, cancel **"إلغاء"**, confirm **"التالي"**;
- time picker: `initialTime` = `TimeOfDay(hour: base.hour, minute: 0)`, helpText
  **"اختر وقت المعاينة"**, cancel **"إلغاء"**, confirm **"تأكيد"**;
- cancelling either step aborts.

`formatVisitMoment(at)` (`site_visit_card.dart:21-28`) → e.g.
`"الأحد 25 مايو، 4:30 م"`. Hand-rolled: weekday from a Monday-first list
(`DateTime.weekday` is 1 = Monday), Arabic Gregorian month names, 12-hour clock
with `ص` before noon and `م` from noon, minutes zero-padded to 2.

Writes and notifications: §4.8 and §5.2. Declining **keeps the date on the
document** rather than clearing it, so the other side can see *which* time did
not work (`applications_section.dart:377-379`). Confirming and declining leave
`visitProposedBy` untouched; only a proposal reassigns it
(`user_cubit.dart:1386-1391`) — otherwise the two sides swap roles and each
waits on the other.

### 2.13 Guests and mismatched roles

- Guest on a project detail page: `_load()` sets `_loading = false` immediately
  and `build` returns `SizedBox.shrink()`. No reads, no writes.
- Signed-in **customer** viewing somebody else's project: same — nothing at all.
  They cannot bid.
- Guest tapping "عروضي" from the profile: `_requireSignIn()`, the page never
  opens (`profile_page.dart:733-737`).
- `paginateMyOffers` with an empty phone short-circuits to an empty, completed
  `MyOffers` state rather than throwing in the data layer
  (`user_cubit.dart:1197-1204`).

---

## 3. State model (cubit/bloc states and every transition)

There is **no bloc for the offers on one project**. `ApplicationsSection` is a
plain `StatefulWidget` holding its own list; only "عروضي" goes through the
cubit.

### 3.1 `_ApplicationsSectionState` (`applications_section.dart:65-103`)

| Field | Type | Meaning |
| --- | --- | --- |
| `_messageController`, `_priceController`, `_durationController`, `_validityController` | `TextEditingController` | Owned by the **State**, not the sheet. Disposing them when `showModalBottomSheet` returned killed them while the sheet was still animating out and the `TextField` still depending on them asserted `_dependents.isEmpty` (`:68-71`). |
| `_materials` | `QuoteMaterials` | Selection in the sheet; on the State for the same reason. |
| `_applications` | `List<ServiceApplication>` | Owner view only. |
| `_mine` | `ServiceApplication?` | Contractor view only. |
| `_visitBusyFor` | `String?` | Contractor phone of the offer whose visit write is in flight. |
| `_loading` | `bool` (initial `true`) | Skeleton. |
| `_error` | `String?` | Error card. |
| `_completing` | `bool` | Completion write in flight. |
| `_reviewedThisProject` | `bool` | Loaded with the applications; only for a completed project with a hire. |
| `_sort` | `QuoteSort` (initial `newest`) | View-only, never persisted. |
| `_profileWait` | `StreamSubscription<UserStates>?` | Cancelled on first non-null `currentUserModel`, and in `dispose`. |

Transitions:

```
initState
  -> _load()
  -> (if signed in, not owner, currentUserModel == null) subscribe; on first
     non-null profile: cancel + _load() again

_load()  [loading = true]
  guest        -> loading=false                                   (render nothing)
  owner        -> applications=list, reviewed=?, loading=false, error=null
  contractor   -> mine=?, loading=false, error=null
  neither      -> loading=false
  throw        -> loading=false, error='تعذر تحميل الطلبات، حاول مرة أخرى'

error card "إعادة المحاولة" -> loading=true; _load()

_openApplySheet
  sheet-local: sending=false, submitted=false, formError=null
  submit -> validate -> sending=true, formError=null
         -> ok:        submitted=true, pop
         -> StateError: sending=false, formError=e.message
         -> other:     sending=false, formError='تعذر إرسال عرضك، حاول مرة أخرى'
  after the sheet closes (either way) -> _load(); if submitted -> snackbar

_writeVisit -> _visitBusyFor = contractorPhone
            -> ok:    _visitBusyFor = null; snackbar(done)
            -> throw: _visitBusyFor = null; snackbar('تعذر حفظ موعد المعاينة، حاول مرة أخرى')

_approve -> (guard: already approved -> snackbar, stop)
         -> dialog -> cubit batch
         -> ok:    setState; onLifecycleChanged(); openThread; push ChatRoomPage
         -> throw(batch): snackbar('تعذر قبول الطلب، حاول مرة أخرى')
         -> throw(chat):  snackbar('تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات')

_confirmComplete -> dialog -> _completing=true -> cubit
                 -> false: _completing=false; snackbar('تعذر تأكيد الإنجاز، حاول مرة أخرى')
                 -> true:  _completing=false; setState; onLifecycleChanged(); open review composer
```

`_approvedApplication` is a derived getter that scans `_applications` for the
first `isApproved` (`:129-134`) — deciding whether to draw the payment-schedule
entry costs no Firestore reads.

The sheet's own state (`sending`, `submitted`, `formError`) lives in the closure
of `_openApplySheet` and is repainted through `StatefulBuilder.setSheetState`.
`submitted` outlives the sheet because the closure does.

### 3.2 `BidDefaults` (`mobile-app/lib/logic/favourites/bid_defaults.dart`)

A `ChangeNotifier` **singleton** (`BidDefaults.instance`), three fields
(`_message`, `_validDays`, `_materials`) plus a lazily-bound
`SharedPreferences`. `notifyListeners()` fires on `save` only — `load` is silent
because it runs before any listener exists.

```
boot            -> load()      (never throws)
BidDefaultsPage -> save(...)   -> clamp -> write prefs -> notifyListeners
                -> clear()     == save('', 0, unspecified)
apply sheet     -> reads instance synchronously (no await)
```

`hasAny` (`:45-48`) is `message.trim().isNotEmpty || validDays > 0 || materials != unspecified`
— defined but not read anywhere in `lib/` at the time of writing.

### 3.3 `_BidDefaultsPageState`

`_message` / `_validDays` controllers + `_materials` + `_saving`. `_saving`
disables both the save button and the clear button. The clear path checks
`mounted` for its `setState` and `context.mounted` separately for the toast,
because the toast goes through the element rather than the State
(`bid_defaults_page.dart:188-191`).

### 3.4 `UsersCubit` — the "عروضي" slice

State class `MyOffers extends UserStates with PaginationErrorState`
(`mobile-app/lib/logic/users_cubit/users_states.dart:138-155`):

```dart
MyOffers(List<MyOffer> offers, bool completed, {String? error, OfferFilter filter = OfferFilter.all})
```

It is a **separate state class on purpose**: this list is fed by a
`collectionGroup` query with its own cursor, and sharing a state with the
request feed had the two overwrite each other's `completed` flag whenever both
were on screen (`users_states.dart:132-137`).

Cubit fields (`user_cubit.dart:1144-1151`):

- `List<MyOffer> myOffers` — accumulating, cleared only on a first page;
- `OfferFilter myOffersFilter` — survives navigation away and back;
- `static const String _myOffersKey = 'myOffers'` — the *family* key;
- `OffersSummary get myOffersSummary => OffersSummary.of(myOffers)`.

Cache bookkeeping shared with every other paginated list
(`user_cubit.dart:92-169`):

- `_loadedAt: Map<String, DateTime>` and `_completedByKey: Map<String, bool>`,
  both keyed by the **full** key `'myOffers|{filter.name}'`;
- `_inFlight: Map<String, Completer<void>>` keyed by the **family** key
  `'myOffers'`, so two filters can never page concurrently into one shared list;
- `cacheTtl = Duration(minutes: 5)`; `_isFresh(key)` is true inside that window;
- `_markLoaded(key, completed:)`, `_completedFor(key)`.

`paginateMyOffers({OfferFilter? filter, bool reset = false})`
(`user_cubit.dart:1176-1253`), step by step:

```
wanted = filter ?? myOffersFilter
key    = 'myOffers|' + wanted.name
await _awaitInFlight('myOffers')                 // family-wide mutual exclusion
filterChanged  = wanted != myOffersFilter
wantsFirstPage = reset || filterChanged || myOffers.isEmpty

if (wantsFirstPage && !filterChanged && !reset && _isFresh(key))
    -> emit MyOffers(myOffers, _completedFor(key), filter: wanted); return   // free

if (wantsFirstPage) myOffers = []
myOffersFilter = wanted

if (phone.isEmpty)
    -> _markLoaded(key, completed: true); emit MyOffers([], true, filter: wanted); return

_runGuarded('myOffers'):
  for round in 0..3            while added < 7                    // 4 rounds, 7 rows
    page = usersFirestore.paginateMyOffers(contractorPhone: phone, reset: isFirstRound)
    isFirstRound = false
    visible = page.docs
        |> _offerFrom            (skip anything whose path is the wrong depth)
        |> drop BlockedUsers.instance.contains(offer.customerPhone)
        |> drop !wanted.matches(offer.application)                 // client-side filter
    myOffers.addAll(visible); added += visible.length
    if (page.exhausted) { completed = true; break }
  _markLoaded(key, completed: completed)
  emit MyOffers(myOffers, completed, filter: wanted)
on throw:
  _loadedAt.remove(key)          // never cache a failure
  emit MyOffers(myOffers, true, error: _describeError(e), filter: wanted)
```

`_askedServicesMaxRoundsPerCall = 4` and `minRowsPerFetch = 7`
(`user_cubit.dart:605, 616`). The round loop exists because the status filter
runs on the client: a whole page can contribute nothing, and the caller must not
read that as the end of the list.

`_describeError` returns `FirebaseException.code` (e.g. `permission-denied`,
`unavailable`) or `e.toString()` (`user_cubit.dart:176-181`).

`withdrawOfferFromCubit` re-emits `MyOffers(myOffers, _completedFor('myOffers|{filter}'), filter: myOffersFilter)`
after the write (`user_cubit.dart:1294-1295`).

### 3.5 `_MyOffersPageState` (`my_offers_page.dart:38-51`)

Local mirrors: `_paginating`, `_completed`, `_error`, `_filter`, `_openingKey`.
The `BlocBuilder` uses `buildWhen: (p, c) => c is MyOffers`, and **assigns
`_completed` / `_error` / `_filter` from the state inside `builder`**
(`:198-207`) — a build-phase write to State fields, which works here only
because nothing reads them before the same frame's layout.

`_onScroll` is deliberately synchronous — an `async` body can resume after the
controller is disposed and then touch `.position`, which throws (`:68-69`). It
fires `_loadMore()` once `pixels >= maxScrollExtent - viewportDimension`, i.e.
one viewport early.

### 3.6 Pure models (no state, recomputed every build)

- `QuoteSummary.of(applications, {now})` — folded fresh on every rebuild;
  "cheap enough to recompute rather than cache" (`quote_comparison.dart:83-84`).
- `sortApplications(list, sort, {now})` — copies before sorting; the caller's
  list is never mutated.
- `OffersSummary.of(offers)` and `BidHistory.of(offers)` — same, over `myOffers`.

### 3.7 Model invariants worth porting exactly

`ServiceApplication` (`mobile-app/lib/data/models/service_application_model.dart`):

| Getter | Definition |
| --- | --- |
| `hasPrice` | `price > 0` |
| `hasDuration` | `durationDays > 0` |
| `hasQuote` | `hasPrice \|\| hasDuration \|\| materials != unspecified` |
| `isLive` | `status == pending \|\| status == approved` |
| `validUntil` | `null` when `validDays <= 0` **or** `date` will not parse; else `DateTime.parse(date) + validDays days` |
| `isExpiredAt(now)` | `validUntil != null && now.isAfter(validUntil)` |
| `isActionableAt(now)` | `isLive && !isExpiredAt(now)` |
| `canWithdraw` | `status == pending` |
| `commission` | `hasPrice ? price * 0.01 : 0` |
| `hasVisit` | `visitStatus != none && visitDateTime != null` |
| `visitIsUpcoming` | `visitDateTime != null && visitDateTime.isAfter(now)` |
| `awaitingReplyFrom(phone)` | `visitStatus == proposed && visitProposedBy.isNotEmpty && visitProposedBy != phone` |

`fromJson` clamps rather than trusts (`:383-409`), because the client is
unauthenticated in the deployed rules and any document is writable:

```
price        <= 0        -> 0        > 100000000 -> 100000000
durationDays <= 0        -> 0        > 3650      -> 3650      (then .toInt())
validDays    <= 0        -> 0        > 3650      -> 3650
status       unknown     -> pending
materials    unknown     -> unspecified
visitStatus  unknown     -> none
contractorName missing   -> 'مقاول'
```

`kMaxQuotePrice = 100000000`, `kMaxQuoteDurationDays = 3650`,
`kMokawlonCommissionRate = 0.01` (`:126-132`).

`QuoteSummary.of` (`quote_comparison.dart:87-128`):

```
for each application:
  skip unless isActionableAt(now)          // withdrawn, rejected, lapsed are history
  live++
  if hasPrice: lowest = (quoted == 0 ? price : min(lowest, price));
               highest = max(highest, price); sum += price; quoted++
  if hasDuration: shortest = (shortest == 0 ? days : min(shortest, days))
average = quoted == 0 ? 0 : sum / quoted   // guarded; a stored NaN has poisoned an orderBy once
isComparable = quoted >= 2
spread = highest - lowest
```

`sortApplications` (`quote_comparison.dart:147-191`) comparator, in order:

1. `a.isApproved != b.isApproved` → the approved one first;
2. `a.isActionableAt(now) != b.isActionableAt(now)` → the live one first;
3. by the active sort:
   - `cheapest` — priced before unpriced; then `a.price.compareTo(b.price)`;
   - `fastest` — durationed before duration-less; then
     `a.durationDays.compareTo(b.durationDays)`;
   - `newest` — nothing;
4. fallback for **every** sort: `b.date.compareTo(a.date)` — a **string**
   comparison, deliberately. The dates are `DateTime.now().toString()`, which is
   lexicographically ordered, so comparing strings compares instants and cannot
   throw on a malformed one the way `parse` can (`:184-187`). This also makes
   the order total and stable across rebuilds.

`OffersSummary.of` (`my_offer.dart:121-154`): `total` counts every loaded offer;
`approved`/`pending` count only those statuses; `approvedValue`/`pendingValue`
add only priced offers; `unpricedCount` counts `!hasPrice` in **any** status;
rejected and withdrawn offers land in `total` and nowhere else.
`commissionOnWon = approvedValue * 0.01`.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

All paths are literal. `{customerPhone}` and `{contractorPhone}` are E.164-ish
phone strings used as document ids; `{serviceDate}` is the request's document
id, which **is** its timestamp (`DateTime.now().toString()`, e.g.
`2026-08-20 10:00:00.000`).

Collection helper (`mobile-app/lib/data/web_services/users_firestore/users_firestore.dart:797-804`):

```
_applications(customerPhone, serviceDate)
  = users/{customerPhone}/askedServices/{serviceDate}/applications
_hires(customerPhone)
  = users/{customerPhone}/hires
```

The application document id **is the contractor's phone**, which is what
structurally guarantees one offer per contractor per request
(`service_application_model.dart:136-139`).

### 4.1 Document shape — `applications/{contractorPhone}`

Written by `ServiceApplication.toJson()` (`:357-374`):

```json
{
  "contractorPhone":   "string",
  "contractorName":    "string",
  "contractorImageUrl":"string",
  "message":           "string (<= 500 chars from the form, <= 1000 in rules)",
  "date":              "string  DateTime.now().toString()",
  "status":            "pending | approved | rejected | withdrawn",
  "price":             0,
  "durationDays":      0,
  "materials":         "unspecified | included | excluded",
  "validDays":         0,
  "projectSummary":    "string (excerpt, <= 120 chars + '...')",
  "projectLocation":   "string (the request's city)",
  "customerName":      "string",
  "visitAt":           "string ISO-8601, or ''",
  "visitStatus":       "none | proposed | confirmed | declined",
  "visitProposedBy":   "string phone, or ''"
}
```

`projectSummary` / `projectLocation` / `customerName` are denormalised so
"عروضي" — a `collectionGroup` query that returns application documents and
nothing else — can render twenty rows without twenty extra reads of twenty
parent requests (`service_application_model.dart:219-233`). Offers filed before
that shipped carry none of it and fall back to the path.

### 4.2 Read: every offer on one request (owner)

`fetchAskedServiceApplications` (`users_firestore.dart:871-884`):

```
collection: users/{customerPhone}/askedServices/{serviceDate}/applications
orderBy:    date DESC
limit:      50
cursor:     none — not paginated
```

Deliberately unpaginated: a single request collects a handful of offers and the
owner needs to compare them all at once.

Called through `UsersCubit.loadAskedServiceApplications`
(`user_cubit.dart:1343-1354`), which also fires `_backfillHires(...)`
**unawaited** — the index catching up must not hold the screen.

### 4.3 Read: the signed-in contractor's own offer

`fetchMyApplication` (`users_firestore.dart:888-901`): one `get()` on
`users/{customerPhone}/askedServices/{serviceDate}/applications/{contractorPhone}`.
Returns `null` when the document does not exist. Guarded by
`if (phone.isEmpty) return null` in the cubit (`user_cubit.dart:1359`).

### 4.4 Write: file or re-file an offer

`UsersCubit.applyToAskedServiceFromCubit` (`user_cubit.dart:973-1093`):

1. `currentUserModel == null` → `StateError('No signed-in user: applying requires an account.')`
   (developer-facing; the sheet would display it verbatim, see §9).
2. `!askedService.isOpen` (cached) → `StateError('لم يعد هذا الطلب يستقبل عروضًا')`.
3. **Live re-check**, one document read (`fetchAskedService`, §4.10):
   - missing → `StateError('لم يعد هذا المشروع متاحًا')`;
   - not open → mirror `live.status` onto the in-hand model, then
     `StateError('لم يعد هذا الطلب يستقبل عروضًا')`;
   - any other failure → **swallowed**, proceed on the cached state. "Refusing
     to bid because a pre-check timed out would be worse" (`:998-1001`). The
     feeds hold a card for up to five minutes, so "open" on the client can be a
     project whose customer hired somebody two minutes ago.
4. Clamp again (third time, after the form and before `firestore.rules`):
   `!price.isFinite || price <= 0 → 0`, `> kMaxQuotePrice → kMaxQuotePrice`;
   same shape for duration and `validDays`.
5. Build the `ServiceApplication` with `date: DateTime.now().toString()`,
   `projectSummary: _excerpt(askedService.serviceDetails)` (trim, collapse
   whitespace, truncate at 120 + `'...'`, `user_cubit.dart:958-962`),
   `projectLocation`, `customerName`.
6. `UsersFirestore.applyToAskedService` (`users_firestore.dart:815-865`):
   - **one read** of the existing document to decide `isNew`;
   - payload = `application.toJson()`; when `!isNew`, delete
     `visitAt`, `visitStatus`, `visitProposedBy`, and delete `status` too if the
     stored status is `approved`;
   - one `WriteBatch`:
     - `set(applications/{contractorPhone}, payload, merge: true)`;
     - if `isNew`: `set(askedServices/{serviceDate}, {applicationsCount: FieldValue.increment(1)}, merge: true)`;
   - returns `isNew`.
   Both writes are in one batch so the counter cannot drift from the
   subcollection — and `firestore.rules.next` requires exactly that pairing
   (`firestore.rules.next:636`).
7. When `isNew` only:
   - bump `applicationsCount` on every in-memory copy of the request and
     re-emit `CustomersAskedServices`;
   - `unawaited(_recordResponseTime(...))` — see §4.11;
   - `await _notify(recipient: customerPhone, event: applicationFiled(...))`.
   Re-filing announces nothing: pushing "عرض جديد" every time a contractor fixes
   a typo would train the customer to ignore the notification that matters
   (`:1074-1077`).

### 4.5 Write: set one application's status

`setApplicationStatus` (`users_firestore.dart:970-980`):
`set(applications/{contractorPhone}, {status: '<name>'}, merge: true)`.
Only the withdrawal path uses it now.

### 4.6 Write: accept an offer (one atomic batch)

`UsersFirestore.approveApplication` (`users_firestore.dart:993-1029`):

```
WriteBatch:
  set applications/{winner}  {status: 'approved'}                      merge
  for each rival in rejectedContractorPhones (skipping '' and the winner):
    set applications/{rival} {status: 'rejected'}                      merge
  set askedServices/{serviceDate} {status: 'inProgress', isOpen: false} merge
commit()
```

One batch, deliberately: as three separate writes the app shipped every
combination of them landing without the others — a hired contractor on a request
still advertised as open, rivals waiting forever on offers that had already lost,
and (on a crash between writes) an approval nobody else could see (`:986-992`).

`UsersCubit.approveApplicationFromCubit` (`user_cubit.dart:1553-1611`) then, in
order:

1. computes `losers` = other applications whose status is `pending`;
2. awaits the batch (throws propagate to the UI);
3. mirrors the statuses onto the in-memory objects **only after** it lands, sets
   `askedService.status = inProgress`, and calls `_mirrorAskedServiceStatus` so
   the feed, "طلباتي" and the detail page all repaint;
4. `await _recordHire(...)` — awaited, not fired and forgotten, because "a hire
   nobody recorded is a review the customer will later be refused for no visible
   reason" (`:1582-1583`). Its own failures are swallowed inside `_recordHire`;
5. `await _notify(winner, applicationApproved)`;
6. `_notifications.createEventForMany(recipients: losers, event: applicationRejected, excludePhone: phone)`
   inside a try/catch — failing to break bad news must not report the acceptance
   as failed.

### 4.7 Write: withdraw

`UsersCubit.withdrawOfferFromCubit` (`user_cubit.dart:1279-1308`) — see §2.8.
One merged `set` of `{status: 'withdrawn'}`. No decrement of
`applicationsCount` anywhere.

### 4.8 Write: site visit

`UsersFirestore.setSiteVisit` (`users_firestore.dart:1097-1113`):

```
set applications/{contractorPhone}
    {visitAt: '<iso or previous>', visitStatus: '<name>', visitProposedBy: '<phone>'}
    merge: true
```

`UsersCubit.setSiteVisitFromCubit` (`user_cubit.dart:1373-1452`):

- `phone.isEmpty` → `StateError('Arranging a site visit requires a signed-in user.')`;
- `proposedBy = (status == proposed) ? me : application.visitProposedBy`;
- mirror `visitAt` / `visitStatus` / `visitProposedBy` onto the object **after**
  the write lands;
- `recipient` = the *other* party: `me == askedService.customerPhone
  ? application.contractorPhone : askedService.customerPhone`; skipped when
  empty or equal to `me`;
- notification per status (§5.2); `none` sends nothing ("clearing a visit is a
  correction, not news"). `unawaited` and swallowing — the visit is already
  arranged on the server.

Caller `_writeVisit` supplies `visitAt` as `at.toIso8601String()` when proposing
and as `application.visitAt` unchanged when confirming/declining
(`applications_section.dart:362-393`).

### 4.9 Write: complete the project

`setAskedServiceStatus` (`users_firestore.dart:745-761`):

```
set users/{phone}/askedServices/{date}
    {status: '<name>', isOpen: status == open, completedAt?: '<string>'}
    merge: true
```

`status` and `isOpen` are always written together — `status` is what this build
renders, `isOpen` is what every older build and both feed filters read, and two
writes that could land separately would let the same document say "قيد التنفيذ"
on one phone and "مفتوح" on another. `completedAt` is only ever added, never
blanked.

`completeAskedServiceFromCubit` (`user_cubit.dart:1621-1663`) returns `true`
only when the status write landed. Follow-ons are best-effort:
`recordCompletedJob(contractorPhone, jobId: '{customerPhone}|{serviceDate}', title: _excerpt(details, max: 60))`
— the same stable id the payment plan's completion path writes, so a project
finished through both doors counts exactly once — and the
`projectCompleted` notification.

### 4.10 Read: one request by path

`fetchAskedService` (`users_firestore.dart:951-967`): one `get()` on
`users/{customerPhone}/askedServices/{serviceDate}`; `null` when absent, which
is a normal outcome (a customer may withdraw a request that still has offers).
Used by the apply pre-check (§4.4), by "عروضي" row taps
(`loadOfferProject`, `user_cubit.dart:1259-1264`), and by the review gate
(`loadHireProject`, `:1668-1679`).

### 4.11 Write: response-time statistics

`recordQuoteResponseTime` (`users_firestore.dart:1078-1090`):

```
set users/{contractorPhone}
    {quoteResponses: FieldValue.increment(1),
     quoteResponseMinutes: FieldValue.increment(minutes)}
    merge: true
```

Called only on a **first** offer (`isNew`), only when the request parses and the
elapsed time is `0 <= minutes <= 14 * 24 * 60` (a fortnight)
(`user_cubit.dart:1106-1129`). Answers older than that are dropped rather than
counted — a contractor quoting a two-month-old project is not being slow.
Fire-and-forget, and it also mirrors onto `currentUserModel` so the contractor's
own profile shows the new average without a re-read.

### 4.12 Read: "عروضي" — the collection-group query

`paginateMyOffers` (`users_firestore.dart:923-940`):

```
collectionGroup: applications
where:           contractorPhone == '<my phone>'
orderBy:         date DESC
limit:           15                     (UsersFirestore.pageSize, :88)
cursor:          startAfterDocument(lastDoc), held in an in-memory _QueryCursor
cursorKey:       'myOffers|{contractorPhone}'
```

`ArgumentError('Listing offers requires a contractor phone.')` when the phone is
empty.

Two things this needs that a nested query would not, **both of which fail
silently and totally** when missing (`:910-919`):

1. a composite index on `applications` at `COLLECTION_GROUP` scope,
   `contractorPhone ASC, date DESC` — present in `firestore.indexes.json`:

```json
{"collectionGroup": "applications", "queryScope": "COLLECTION_GROUP",
 "fields": [{"fieldPath": "contractorPhone", "order": "ASCENDING"},
            {"fieldPath": "date", "order": "DESCENDING"},
            {"fieldPath": "__name__", "order": "DESCENDING"}],
 "density": "SPARSE_ALL"}
```

2. a `match /{path=**}/applications/{contractorPhone} { allow read: if true; }`
   rule — a collection-group query is authorised only by a rule rooted at a
   recursive wildcard, so the nested block does not cover it
   (`firestore.rules:275-277`, `firestore.rules.next:312-314`).

Pagination mechanics (`users_firestore.dart:134-164`, `_QueryCursor` at
`:20-31`, `QueryPage` at `:45-67`):

- one `_QueryCursor {lastDoc, exhausted}` per `cursorKey`, held in a `Map` on
  the `UsersFirestore` instance — **not** in Firestore, not in storage. Keying by
  phone means signing in as somebody else cannot inherit the previous
  contractor's cursor;
- `reset: true` clears the cursor;
- once `exhausted`, no query is issued at all (`QueryPage.end`);
- an **empty** page sets `exhausted = true`;
- a page **shorter than 15** sets `exhausted = true` on the cursor *and* returns
  it, so the caller can mark the list complete now rather than after one more
  round trip;
- no `count()` aggregation is used anywhere.

`_offerFrom(doc)` (`user_cubit.dart:1159-1174`) recovers the project's identity
from the document's own path — the only place it survives a collection-group
query:

```
doc.reference.parent.parent            -> askedServices/{serviceDate}
doc.reference.parent.parent.parent.parent -> users/{customerPhone}
```

A document whose path is not that depth is **skipped**, not guessed at.

### 4.13 Reads and writes: `hires`

Path: `users/{customerPhone}/hires/{contractorPhone}`. Document:

```json
{
  "contractorPhone": "string  (== the document id)",
  "serviceDate":     "string  the MOST RECENT project hired for; display pointer",
  "serviceDates":    ["string", ...],
  "contractorName":  "string",
  "projectSummary":  "string  excerpt of the request",
  "hiredAt":         "string"
}
```

`UsersFirestore.recordHire` (`users_firestore.dart:1039-1055`) writes
`hire.toJson()` **with `serviceDates` replaced by
`FieldValue.arrayUnion([hire.serviceDate])`**, merged. Accumulated, never
replaced: `onApplicationApproved` writes the same union server-side, and a plain
`set` from the client would drop the projects the trigger had already recorded
and with them the customer's right to review those jobs.

`fetchHire` (`:1060-1070`): one `get()` by known path — the entire point of the
index. `null` when absent.

`UsersCubit.loadHire(contractorPhone)` (`user_cubit.dart:1500-1514`) refuses
when the viewer's phone is empty, the target is empty, or the target **is** the
viewer, and swallows failures into `null`.

`_recordHire` (`:1460-1478`) builds
`HireRecord(contractorPhone, serviceDate: askedService.date, contractorName,
projectSummary: _excerpt(serviceDetails), hiredAt: DateTime.now().toString())`
and swallows its own failure — the approval has already landed and the entry is
rebuilt on the next owner visit by `_backfillHires`.

`_backfillHires(askedService, applications)` (`:1487-1496`) runs only when
`phone == askedService.customerPhone`, and calls `_recordHire` for every
approved application. It costs one write the first time and is a no-op merge of
identical data afterwards. Without it, every customer who hired somebody before
the index existed would be refused the review they had earned.

### 4.14 Writes: notifications

Every notification in this area is a single client write to
`users/{recipientPhone}/notifications/{autoId}` with
`createdAt: FieldValue.serverTimestamp()`
(`mobile-app/lib/data/web_services/users_firestore/notifications_firestore.dart:106-115, 248-277`).
The fan-out to devices is the `onNotificationCreated` trigger (§5.3) — no client
ever touches an FCM token.

`createEventForMany` (`:310-353`) deduplicates recipients, drops blanks, removes
`excludePhone`, and commits in batches of 400 (`_markAllBatchSize`), because
Firestore hard-caps a batch at 500 operations.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

**No `httpsCallable` is invoked anywhere in this area.** The app's only
callables are `deleteAccount` and `deleteReview`
(`backend/functions/index.js:2112, 2267`; the client wrapper is
`mobile-app/lib/data/web_services/functions_api.dart`), and neither is reachable
from a quote, a bid, a hire or a site visit. Everything server-side here is a
**Firestore trigger**, region `us-central1` (`backend/functions/index.js:504`).

### 5.1 `onApplicationApproved` — the hire index

`backend/functions/index.js:1956-2097`.

```
trigger: onDocumentWritten
document: users/{phone}/askedServices/{serviceDate}/applications/{contractorPhone}
region:   us-central1
```

**Guard.** `wasApproved = before?.status === 'approved'`,
`isApproved = after?.status === 'approved'`; if `wasApproved === isApproved` the
function **returns immediately** (`:1973`). Filing an offer, editing a price,
arranging a site visit, rejecting an offer and a replayed event carrying the
same state all leave the index alone — which is also what makes a redelivery
free.

**Becoming approved** (`:1981-2044`):

1. read `users/{phone}/askedServices/{serviceDate}` for `serviceDetails`, run it
   through `excerptOf(raw, 120)` (trim, collapse whitespace, truncate + `'...'`,
   `:1591-1596`). A read failure is logged and ignored — display text only.
2. build

```js
{
  contractorPhone,
  serviceDates: FieldValue.arrayUnion(serviceDate),
  hiredAt: new Date().toISOString(),
  contractorName?: after.contractorName.trim(),   // only when non-empty
  projectSummary?: excerpt                        // only when non-empty
}
```

   Empty values are omitted so this merge cannot blank a summary the client's
   `_recordHire` already wrote correctly (both paths run until build 20 retires
   the client one, `:2004-2007`).
3. inside a **transaction**: read the hire, and set `serviceDate` (the display
   pointer) **only when it advances** —
   `advances = typeof stored !== 'string' || serviceDate > stored` (`:2029`).
   Project ids are timestamps, so the later string is the later job. A customer
   with two open requests who accepts on the older one after the newer must not
   drag the displayed hire backwards. `serviceDates` is unaffected: the
   entitlement to review the older project is exactly what must still be added.
   The payload object is rebuilt per attempt, never mutated in place, because a
   transaction retries.
4. failure → logged, `return`.

**Leaving approved** (`:2047-2096`), a transaction because whether the document
should survive depends on what is left in it:

1. absent hire → return;
2. `dates = Array.isArray(stored.serviceDates) ? stored.serviceDates
   : (typeof stored.serviceDate === 'string' && stored.serviceDate ? [stored.serviceDate] : [])`
   — treating a pre-migration single value as the list is what lets those
   records be withdrawn too;
3. `remaining = dates.filter(d => d !== serviceDate)`; unchanged length → return
   (not in the index);
4. `remaining.length === 0` → **delete the document**. An empty `serviceDates`
   is not the same as no hire: `hireCovers` would pass the list check and fail
   on membership, but the profile would still find a document and offer to
   review a job that no longer exists (`:2069-2073`);
5. otherwise `set({serviceDates: FieldValue.arrayRemove(serviceDate),
   serviceDate: remaining.slice().sort()[remaining.length - 1]}, {merge: true})`
   — the display pointer has to move too, or the profile keeps naming the one
   project this customer is no longer approved on.

**Response shape:** none — a background trigger. The client never waits on it
and never learns whether it ran. The client's own `_recordHire` is the
belt-and-braces copy while the deployed rules still permit a client hire write.

### 5.2 `onNotificationCreated` — push fan-out

`backend/functions/index.js:693-736`.

```
trigger: onDocumentCreated
document: users/{phone}/notifications/{notificationId}
region:   us-central1
```

Reads `title` / `body` off the new inbox row, returns early when both are empty,
suppresses the push (but keeps the row) when the recipient has blocked
`actorPhone`, and otherwise calls `pushToUser(phone, {title: title || 'مقاولون',
body, data: {type, targetId, targetType, notificationId}})`. This is the single
fan-out point for every notification listed below.

Notification catalogue used by this area
(`mobile-app/lib/data/notifications/notification_events.dart`). `_name(raw)`
falls back to `'أحد المستخدمين'` on a blank name; `_riyals` is the same
comma-grouping as `formatRiyals`. Every `targetId` is
`NotificationTarget.compose(customerPhone, serviceDate)` with
`targetType: request`.

| Event | Trigger | Title | Body |
| --- | --- | --- | --- |
| `applicationFiled` | new offer only | **عرض جديد على طلبك** | with a price: **"{name} قدّم عرضًا بـ {price} ريال على طلبك"**; without: **"{name} قدّم عرضًا على طلبك، اطّلع عليه الآن"** |
| `applicationApproved` | acceptance → winner | **تم قبول عرضك** | **"{customer} قبل عرضك، يمكنك الآن التواصل معه مباشرة"** |
| `applicationRejected` | acceptance → every pending rival | **لم يتم قبول عرضك** | **"اعتذر {customer} عن عرضك على هذا الطلب"** |
| `offerWithdrawn` | contractor withdraws → customer | **تم سحب أحد العروض** | **"سحب {name} عرضه على طلبك"** |
| `siteVisitProposed` | propose → the other side | **طلب معاينة للموقع** | **"{name} يقترح معاينة الموقع {whenLabel}"** |
| `siteVisitConfirmed` | confirm → the proposer | **تم تأكيد موعد المعاينة** | **"أكد {name} معاينة الموقع {whenLabel}"** |
| `siteVisitDeclined` | decline → the proposer | **تعذر موعد المعاينة** | **"اعتذر {name} عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر"** |
| `projectCompleted` | completion → hired contractor | **تم إنجاز المشروع** | **"أكد {customer} إنجاز المشروع الذي عملت عليه، وأضيف إلى أعمالك المنجزة"** |
| `invitedToBid` | customer invites a named contractor | **دعوة لتقديم عرض** | names the customer, city and project excerpt |

`whenLabel` is `formatVisitMoment(at)` — the same Arabic string the card shows.

Adjacent, fired by the request lifecycle rather than by an offer:
`requestOpenChanged` (**تم إغلاق الطلب** / **تم إعادة فتح الطلب**) and
`requestEdited` (**تم تعديل تفاصيل الطلب**, body **"عدّل {customer} تفاصيل الطلب
الذي قدّمت عليه، راجع العرض الذي أرسلته"**) — both fan out to everyone who
applied, via `_notifyApplicants`, which reads up to 50 applications and then
writes one inbox row per applicant (`user_cubit.dart:2195-2218`).

### 5.3 Failure handling, summarised

| Operation | On failure |
| --- | --- |
| the approval batch | throws → red snackbar, nothing was written (atomic) |
| `_recordHire` after an approval | swallowed and logged; rebuilt by `_backfillHires` on the next owner visit |
| the winner's notification | `_notify` swallows its own failure (`user_cubit.dart:2170-2183`) |
| the losers' notification | try/catch, logged; the acceptance is still reported as successful |
| `recordCompletedJob` | try/catch, logged; the completion still returns `true` |
| `_recordResponseTime` | try/catch, logged; a statistic may never fail the offer it describes |
| `onApplicationApproved` | logs and returns; no retry is orchestrated by the app |
| a site-visit notification | `unawaited` + swallowed; the visit is already on the server |

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 The offer form (`applications_section.dart:271-304`)

Checked in this order; the **first** failure sets `formError` and returns.

| # | Condition | Message |
| --- | --- | --- |
| 1 | `message.trim().length < 10` | **"اكتب رسالة أوضح للعميل"** |
| 2 | price: blank → `0`; else `num.tryParse` → `-1` on garbage. `price < 0 \|\| price > 100000000` | **"اكتب سعرًا صحيحًا بالأرقام"** |
| 3 | duration: blank → `0`; else `int.tryParse` → `-1`. `duration < 0 \|\| duration > 3650` | **"اكتب مدة صحيحة بالأيام"** |
| 4 | validity: blank → `0`; else `int.tryParse` → `-1`. `validDays < 0 \|\| validDays > 3650` | **"اكتب مدة سريان صحيحة بالأيام"** |

An **empty price is legitimate** — it means "after a site visit". A price that
was typed and is nonsense is not, and must not be silently rounded to zero,
which would file the offer as the cheapest one on the project (`:278-281`).

Hard input limits: message `maxLength: 500`; price `maxLength: 9`; duration and
validity `maxLength: 4`; all three numeric fields digits-only at the keystroke.
Nine digits reach 999,999,999, which is **above** `kMaxQuotePrice`
(100,000,000), so rule 2 is genuinely reachable through the field rather than
being unreachable belt-and-braces.

Errors surfaced by the cubit into the same slot:

| Source | Message |
| --- | --- |
| request not open (cached or live) | **"لم يعد هذا الطلب يستقبل عروضًا"** |
| request deleted | **"لم يعد هذا المشروع متاحًا"** |
| no signed-in user | `'No signed-in user: applying requires an account.'` — **English, developer-facing**, and it *is* rendered in the error slot because the `on StateError` branch shows `e.message` verbatim |
| anything else | **"تعذر إرسال عرضك، حاول مرة أخرى"** |

### 6.2 Everything else in this area

| Situation | Surface | Message |
| --- | --- | --- |
| applications failed to load | error card + "إعادة المحاولة" | **"تعذر تحميل الطلبات، حاول مرة أخرى"** |
| offer sent | snackbar | **"تم إرسال عرضك للعميل"** |
| a second acceptance attempted | snackbar | **"سبق أن قبلت عرضًا على هذا الطلب"** |
| the approval batch failed | snackbar | **"تعذر قبول الطلب، حاول مرة أخرى"** |
| approval landed, chat did not | snackbar | **"تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات"** |
| "مراسلة" failed | snackbar | **"تعذر فتح المحادثة، حاول مرة أخرى"** |
| site-visit write failed | snackbar | **"تعذر حفظ موعد المعاينة، حاول مرة أخرى"** |
| visit proposed | snackbar | **"تم إرسال موعد المعاينة"** |
| visit confirmed | snackbar | **"تم تأكيد الموعد"** |
| visit declined | snackbar | **"تم إبلاغ الطرف الآخر"** |
| completion write failed | snackbar | **"تعذر تأكيد الإنجاز، حاول مرة أخرى"** |
| review already exists | snackbar / red toast | **"سبق أن قيّمت هذا المقاول على هذا المشروع"** |
| review write failed | snackbar / red toast | **"تعذر إضافة التقييم، حاول مرة أخرى"** |
| review stored | snackbar / green toast | **"شكرًا على تقييمك"** |
| withdraw failed | red toast | **"تعذر سحب العرض، حاول مرة أخرى"** |
| withdrawn | green toast | **"تم سحب عرضك"** |
| project behind an offer is gone | red toast | **"لم يعد هذا المشروع متاحا"** |
| "عروضي" page failed | list footer | **"تعذر تحميل المزيد من العروض"** + **"إعادة المحاولة"** |
| "عروضي" exhausted | list footer | **"لا توجد عروض أخرى"** |
| bid defaults saved | green toast | **"تم حفظ عرضك الافتراضي"** |
| bid defaults cleared | green toast | **"تم المسح"** |

Toasts: `showDoneToast` is green, `showAlertToast` is `Colors.redAccent`
(`#FF5252`); both 4 seconds, top of screen, 20w horizontal margin
(`mobile-app/lib/shared.dart:100-116`). Snackbars use the Material default.

### 6.3 Server-side shape checks

Deployed `firestore.rules:483-509`, on
`users/{phone}/askedServices/{date}/applications/{contractorPhone}`:

```
read:            true
create, update:  sizeOk()
                 && looksLikePhone(contractorPhone)
                 && isString('message', 1000)
                 && isString('contractorName', 120)
                 && isNumberInRange('price', 0, 100000000)
                 && isNumberInRange('durationDays', 0, 3650)
                 && isNumberInRange('validDays', 0, 3650)
                 && isOneOf('materials', ['unspecified','included','excluded'])
                 && isString('visitAt', 40)
                 && isString('visitProposedBy', 20)
                 && isOneOf('visitStatus', ['none','proposed','confirmed','declined'])
                 && request.resource.data.status in
                      ['pending','approved','rejected','withdrawn']
delete:          true
```

Every quote field stays **optional**: applications filed before quotes shipped
carry none of them, and `setApplicationStatus` merges only `status` — a write
that does not mention a field must still pass (`firestore.rules:480-482`).

The parent request's update rule caps the counters:
`counterMovesForward('applicationsCount')` and `counterMovesForward('views')`
(`firestore.rules:454-464`), which is why nothing can decrement
`applicationsCount` on a withdrawal.

`hires` under the deployed rules (`firestore.rules:334-345`):

```
read:            true
create, update:  sizeOk() && looksLikePhone(contractorPhone)
                 && request.resource.data.contractorPhone == contractorPhone
                 && isString('serviceDate', 40) && isString('contractorName', 120)
                 && isString('projectSummary', 400) && isString('hiredAt', 40)
delete:          true
```

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Tokens live in `mobile-app/lib/styles/motion.dart:13-47`. **Every animation must
degrade to a static frame when the platform asks for reduced motion**
(`MediaQuery.disableAnimationsOf(context)` → CSS `prefers-reduced-motion`).

| Token | Value |
| --- | --- |
| `AppMotion.fast` | 140 ms |
| `AppMotion.medium` | 260 ms |
| `AppMotion.slow` | 340 ms |
| `AppMotion.deliberate` | 520 ms |
| `AppMotion.shimmer` | 1250 ms |
| `AppMotion.stagger` | 55 ms |
| `AppMotion.maxStaggerIndex` | 6 |
| `AppMotion.enter` | `Curves.easeOutCubic` → `cubic-bezier(0.215, 0.61, 0.355, 1)` |
| `AppMotion.exit` | `Curves.easeInCubic` → `cubic-bezier(0.55, 0.055, 0.675, 0.19)` |
| `AppMotion.emphasized` | `Cubic(0.2, 0, 0, 1)` |
| `AppMotion.pop` | `Curves.easeOutBack` |

Animations actually used in this area:

| Where | Trigger | Property | Duration | Curve |
| --- | --- | --- | --- | --- |
| Loading skeleton (`applications_section.dart:824-836`) | `_loading == true` | shimmer sweep: a transparent → `rgba(255,255,255,0.65)` → transparent linear gradient whose three stops travel `t = clock*2 - 1`, `[t-0.3, t, t+0.3]` clamped to 0..1, running **right→left in RTL** | 1250 ms, `repeat()` | linear |
| Skeleton boxes | same | fill `#BBDEC0` at 45% opacity, radius 16; the section draws a `∞ × 96h` box, a 10h gap, then a `∞ × 46h` box — shaped like the card that replaces it so the page does not change height when the offers land | — | — |
| Contractor's own offer card (`:929-1024`) | first build after `_mine` loads | `FadeSlideIn`: opacity 0→1 **and** `translateY(12px → 0)` | 520 ms | `easeOutCubic` |
| "عروضي" rows (`my_offers_page.dart:240-252`) | first build of each row | `EntranceAnimation(index, horizontal: false)`: opacity 0→1 and `translateY(14px → 0)`, delayed `min(index, 6) * 55 ms`, total duration `260 + delay` ms with an `Interval(delay/total, 1)` | 260 ms + stagger | `easeOutCubic` |
| Sort chips | tap | Material `ChoiceChip` default selection cross-fade | Material default | Material default |
| Push into `EachWorkerPage`, `FullAskedServcePoge`, `ChatRoomPage`, `MyOffersPage`, `BidDefaultsPage` | navigation | shared-axis slide along the reading direction (`_travel = 40px`): the incoming page enters from the trailing edge (**the left in RTL**) with opacity 0→1; the outgoing page moves `-0.6 × 40px` the same way and fades to 0.65 | 340 ms in, 260 ms back | `Cubic(0.2, 0, 0, 1)` in, `easeInCubic` on reverse; a plain cross-fade under reduced motion |
| Bottom sheets (quote form, review composer) | `showModalBottomSheet` | Material default sheet slide + scrim | Material default | Material default |
| Spinners (submit, visit card, completion button, row-open, list footer) | in-flight writes | `CircularProgressIndicator`, strokeWidth 2 (2.4 in the footer) | indeterminate | — |

There are **no** bespoke animations on the summary bar, the badges, the price,
or the site-visit card — they appear and disappear on rebuild.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 Who sees what

| Actor | Project detail | Offers list | Quote form | عروضي | عرضي الافتراضي |
| --- | --- | --- | --- | --- | --- |
| Guest | yes | **nothing** | no | no | no |
| Customer, not the owner | yes | **nothing** | no | no | no |
| Customer, the owner | yes | full comparison | no | no | no |
| Contractor (`wasCustomer == false`) | yes | only their own offer | yes | yes | yes |
| Contractor viewing their own request | — | `_isOwner` wins the branch, so they get the owner view | — | — | — |

`ModerationMenu` hides itself on your own content (`authorPhone == userPhone`),
so a contractor never sees a report/block menu over their own offer
(`mobile-app/lib/ui/widgets/moderation/moderation_menu.dart:51-55`).

`BudgetVerdict` is drawn only inside `_applicationTile`, i.e. only for the
owner — a contractor seeing "أعلى من الميزانية" on a rival's offer would be
reading the customer's negotiating position.

The customer's phone number is **never** surfaced in this section
(`applications_section.dart:44-46`); contact happens through the chat that
approval — or the explicit "مراسلة" button — opens.

### 8.2 What the deployed rules actually enforce

`firestore.rules` (currently deployed) has **no Firebase Auth at all** — the app
signs in with a custom OTP flow and the rules therefore enforce *shape*, not
*identity*:

- applications: world-readable, world-writable within the shape above, world
  deletable;
- `applicationsCount` and `views` may only step forward;
- `hires`: world-readable and world-writable within its shape;
- the collection-group read rule
  (`match /{path=**}/applications/{contractorPhone} { allow read: if true; }`)
  grants nothing new — those documents are already world-readable through the
  nested block.

**Everything that stops a contractor approving their own offer today is client
code, not a rule.** The rules file itself says so: filing and accepting both go
through the nested path where only the shape is checked.

### 8.3 What `firestore.rules.next` will enforce

`firestore.rules.next` is the Auth-enabled successor. The differences that
matter here:

- **applications: create and update are split** (`:695-742`), and the split is
  described as "the whole integrity of the review gate downstream":

```
create: (isOwner(contractorPhone) || isOwner(phone))
        && ...same shape checks...
        && request.resource.data.status == 'pending'      // an offer starts as an offer

update: (isOwner(contractorPhone) || isOwner(phone))
        && ...same shape checks...
        && request.resource.data.status in ['pending','approved','rejected','withdrawn']
        && (isOwner(phone)                                 // only the project owner may accept/reject
            || request.resource.data.status == resource.data.status
            || (resource.data.status != 'approved'
                && request.resource.data.status in ['pending','withdrawn']))

delete: isOwner(contractorPhone) || isOwner(phone)
```

  The `!= 'approved'` clause is not decoration: `applyToAskedService` re-files
  with a merging `set` carrying `status: 'pending'`, so a flat "the status may
  not change" rule would deny a contractor re-quoting after a rejection
  (`:731-736`).

- **`hires` becomes server-only** (`:456-459`):

```
match /hires/{contractorPhone} {
  allow read:  if isOwner(phone) || isOwner(contractorPhone);
  allow write: if false;
}
```

  A customer owns that subtree, so a client-written hire is a customer forging
  unlimited entitlements to review anyone by inventing project dates. It is
  `onApplicationApproved` — a fact the customer cannot author — that writes it.
  Read is narrowed to the two parties: unlike everything else in the file, this
  is not browsing data, "it is the one collection whose contents say who paid
  whom" (`:453-455`).

- **Reviews are gated on the hire** (`:256-274`):

```
hireCovers(hire) = hire != null
                 && hire.data.serviceDates is list
                 && request.resource.data.projectDate in hire.data.serviceDates

hiredTogether(subject) = hireCovers(get(users/{me}/hires/{subject}))
                      || hireCovers(get(users/{subject}/hires/{me}))
```

  `get()` on a missing document returns null, so it fails closed. This is why
  `serviceDates` is a list and why `recordHire` must union rather than replace.

### 8.4 Business rules the client enforces

- One offer per contractor per request — structural (the document id is the
  contractor's phone).
- **One hire per project** — enforced three ways: the accept button is hidden
  once `_approvedApplication != null`; `_approve` re-checks and refuses with a
  snackbar; and the approval batch closes the request (`isOpen: false`).
- An **approved** offer cannot be edited (no button) and cannot be withdrawn
  (`canWithdraw` is false, and the cubit re-checks and throws).
- A **lapsed or withdrawn** offer cannot be accepted (`isActionableAt` gates the
  button) but keeps its profile link.
- A request that is not `open` takes no new offers and no edits — the button is
  replaced by a locked panel, and the cubit refuses the write anyway, including
  after a live re-read.
- Reviews require a hire whose `serviceDates` covers the project, and the
  project must not still be `inProgress`.

---

## 9. Edge cases, races and guards

1. **The profile race.** `_isContractor` depends on `currentUserModel`, which
   arrives asynchronously; the feeds do not need the user document, so they win
   the race and a contractor cold-starting into a project routinely reached
   `_load()` with a null profile. The old code took the "neither role" branch and
   nothing re-ran it: the button read "تقديم عرض سعر", and submitting the
   defaults-seeded form **silently overwrote the real quote on the table**. The
   fix is the `_profileWait` stream subscription (`applications_section.dart:136-161`).
2. **The stale "open" card.** Feeds cache a request for up to 5 minutes, so
   `askedService.isOpen` on the client can describe a project whose customer
   hired somebody two minutes ago. `applyToAskedServiceFromCubit` therefore reads
   the live document before writing — but **falls through on a read failure**, so
   an offline blip still lets the bid go out on the cached state
   (`user_cubit.dart:994-1018`).
3. **Re-filing must not undo a decision.** A fresh `ServiceApplication`
   serialises `status: 'pending'`, `visitStatus: 'none'`, `visitAt: ''`,
   `visitProposedBy: ''` at their defaults. Merging those over a stored document
   blanked a confirmed visit and reset an *approved* offer to pending, which
   `onApplicationApproved` read as a withdrawal and answered by deleting the
   customer's hire record — and with it their right to review. Hence the key
   removals in `applyToAskedService` (`users_firestore.dart:829-847`).
4. **An old client reading a new document.** Unknown `status` degrades to
   `pending`, so a build shipped before `withdrawn` existed shows a withdrawn
   offer as still open. The enum's forward-compatibility rule accepts that cost
   and bounds it: the approve action re-reads server-side before it commits
   (`service_application_model.dart:14-19`).
5. **Divide-by-zero in the average.** `QuoteSummary.of` guards
   `quoted == 0 ? 0 : sum / quoted` — "a stored NaN has already poisoned an
   `orderBy` in this codebase once" (`quote_comparison.dart:123-125`).
6. **Unpriced offers must never read as free.** `price == 0` means "after a site
   visit" and is rendered as **"السعر بعد المعاينة"**, excluded from
   `lowestPrice`, excluded from the money totals in "عروضي", and sunk to the
   bottom of the cheapest sort rather than dropped.
7. **A lapsed or withdrawn offer must not set the floor.** `isActionableAt`
   filters both out of `QuoteSummary`, and the comparator sinks them under every
   live offer in every sort — while keeping them visible, because the customer
   should see that a bid was made.
8. **Badge leak on a dead offer.** `QuoteLine._isCheapest` / `_isFastest`
   (`quote_widgets.dart:39-51`) check `summary.isComparable`, `hasPrice` and
   `!_isExpired` — but **not** `isLive`. A withdrawn or rejected offer whose
   price happens to equal the live `lowestPrice` will still render the
   **"الأقل سعرًا"** badge. Same for **"الأسرع"**. Reproduce the behaviour or fix
   it deliberately; do not fix it by accident.
9. **Two contractors, one price.** Ties in the cheapest/fastest sorts fall back
   to `b.date.compareTo(a.date)`, so the order is total and stable and two offers
   at the same price never swap places between rebuilds. Both of them will carry
   the "الأقل سعرًا" badge, since the badge is an equality test against
   `lowestPrice`.
10. **Double-tap on accept.** Guarded by the confirmation dialog plus the
    `_approvedApplication != null` re-check plus the atomic batch. Double-tap on
    complete is guarded by `_completing`. Double-tap on a "عروضي" row is guarded
    by `_openingKey`.
11. **Approval succeeded, chat failed.** Reported with its own message; saying
    "تعذر قبول الطلب" there told the customer the opposite of what the database
    said (`applications_section.dart:536-537`).
12. **Hire index lag.** `_recordHire` swallows its own failure, so a customer can
    end up hired with no hire record. `_backfillHires` repairs it the next time
    the owner opens the project — one write the first time, an identical merge
    afterwards.
13. **Re-hiring the same contractor.** The hire document is keyed by contractor,
    so a second job would overwrite the first and the review for the earlier job
    would be refused forever. `serviceDates` accumulates via `arrayUnion` on both
    the client and the trigger; the display pointer `serviceDate` only ever
    advances (string comparison of timestamp ids).
14. **Un-approving.** `onApplicationApproved` fires in both directions; removing
    the last project deletes the hire document entirely rather than leaving an
    empty `serviceDates` that `hireCovers` would half-pass.
15. **Site-visit ownership.** Confirming or declining must leave
    `visitProposedBy` alone, or the two sides swap roles and each waits on the
    other (`user_cubit.dart:1386-1391`). Declining keeps `visitAt` so the other
    side can see which time failed.
16. **A visit with an unparseable date is not a visit.** `hasVisit` requires
    `visitDateTime != null`; `SiteVisitCard` falls back to the "no visit yet"
    layout. Note `_OfferCard._visitLine` force-unwraps `visitDateTime!`, which is
    safe **only** because it is guarded by `application.hasVisit`
    (`my_offers_page.dart:556-559`).
17. **Cursor collisions.** One `_QueryCursor` per query shape, keyed
    `'myOffers|{phone}'`, so signing in as somebody else cannot resume from the
    previous contractor's cursor and page into their offers. Cursors are in
    memory only and are lost on reload.
18. **Client-side filtering vs. end-of-list.** The status filter runs on the
    client, so a whole page can contribute zero rows. The round loop (4 rounds,
    or until 7 rows survive) exists so the caller does not read an empty filtered
    page as the end of the list.
19. **Filter flip mid-page.** `_awaitInFlight` is keyed by the **family**
    (`'myOffers'`), not by the filter, precisely so a filter flip while page 2 of
    the old filter is in flight cannot `addAll` the old response into the freshly
    cleared list (`user_cubit.dart:111-118`).
20. **Never cache a failure.** On a pagination error `_loadedAt.remove(key)` runs
    so the next attempt hits the network; the emitted state still carries
    `completed: true` so the footer settles instead of spinning.
21. **A guest asking for offers.** `paginateMyOffers` short-circuits rather than
    throwing in the data layer.
22. **Build-phase writes.** `MyOffersPage`'s `builder` assigns `_completed`,
    `_error` and `_filter` from the state (`my_offers_page.dart:202-207`). It
    works in Flutter; a React port must move this into a selector or an effect.
23. **Disposal.** `_onScroll` stays synchronous because an async body can resume
    after the controller is disposed and then throw on `.position`. The four
    quote controllers are owned by the State and disposed in `dispose`, never
    when the sheet closes.
24. **`mounted` vs `context.mounted`.** The bid-defaults clear path checks them
    separately: `mounted` covers the State's `setState`, while the toast goes
    through the element, whose lifetime is separate
    (`bid_defaults_page.dart:188-191`).
25. **Nine-digit price field, eight-digit cap.** `maxLength: 9` permits
    `999999999`; `kMaxQuotePrice` is `100000000`. The typed value is rejected by
    validation rule 2, not by the field.
26. **`applicationsCount` never decreases.** Withdrawals leave it, by rule. The
    owner's header instead counts `_applications.length`, which includes
    withdrawn and rejected offers.
27. **Notification blast on a busy project.** `_notifyApplicants` reads up to 50
    applications and writes one inbox row per applicant, which is why it is
    reserved for the three events that genuinely invalidate an offer somebody
    already made — closing, re-scoping, or deleting the request
    (`user_cubit.dart:2185-2194`).

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Direct equivalents

| Flutter | Web |
| --- | --- |
| `Directionality(TextDirection.rtl)` | `<html dir="rtl" lang="ar">`; keep numeric inputs `dir="ltr"` with `text-align: right` |
| `flutter_screenutil` `.r/.w/.h` on a 400×800 design | design at 400px and use `rem`/`clamp()`; do **not** port a linear scaler |
| `showModalBottomSheet` | a bottom sheet on mobile widths, a centred dialog above ~640px |
| `SnackBar` | a toast region, `role="status"`, `aria-live="polite"` |
| `showToast` (4 s, top, red/green) | the same toast component, 4 s |
| `ChoiceChip` | radio-group of buttons, `role="radiogroup"` + `aria-checked` |
| `CircularProgressIndicator` | a spinner; keep the button disabled while it shows |
| `EntranceAnimation` / `FadeSlideIn` | CSS `@keyframes` with `animation-delay: calc(min(var(--i), 6) * 55ms)` |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce) { animation: none; transition: none; }` |
| Skeleton shimmer | a moving `linear-gradient` background; mirror the direction in RTL |

### 10.2 Things with no browser equivalent, or that must be rebuilt

1. **`SharedPreferences` for `BidDefaults`.** Replace with `localStorage` under
   the same three keys (`bidDefaultMessage`, `bidDefaultValidDays`,
   `bidDefaultMaterials`) — but note the semantics change: prefs are per-device
   *and per-install*, `localStorage` is per-origin *and per-browser profile*, and
   is cleared by "clear site data" and unavailable in some private modes. Every
   read and write must be wrapped in try/catch, exactly as `BidDefaults.load` and
   `save` already are, and a failure must still leave the form usable. The
   singleton is loaded synchronously at boot in Flutter; on the web read it
   lazily inside the form so SSR/hydration does not touch `window`.
2. **The in-memory pagination cursor.** `_QueryCursor` holds a
   `DocumentSnapshot`, which cannot be serialised into a URL, a cookie, or
   `sessionStorage`. Consequences on the web: a refresh of "عروضي" restarts at
   page 1, and the page is not deep-linkable to an offset. Either accept that
   (matching the app) or move to a value cursor — `startAfter(lastDoc.get('date'),
   lastDoc.id)`, which the existing `contractorPhone ASC, date DESC, __name__ DESC`
   index already supports.
3. **The five-minute in-memory TTL** (`cacheTtl`) and `_inFlight` mutual
   exclusion are a hand-rolled request cache. On the web this is what a query
   library gives you (`staleTime: 5 * 60_000`, one query key per
   `myOffers|{filter}`, deduped in flight). Keep the **family-wide** exclusion:
   two filters must not append into one list concurrently.
4. **Native date and time pickers.** `showDatePicker` + `showTimePicker` produce
   the two-step "اختر يوم المعاينة" → "اختر وقت المعاينة" flow with Arabic
   help/cancel/confirm labels. `<input type="datetime-local">` is one step,
   renders in the browser's own locale, and cannot carry those labels. Build a
   custom two-step picker to keep the copy and the bounds (`min` = today,
   `max` = today + 120 days), or accept a visibly different interaction. Whatever
   you build, keep the defaulting rule: **tomorrow at 10:00** unless an existing
   future visit is being rescheduled.
5. **`formatVisitMoment` and `arabicRelativeTime` are hand-rolled** because the
   project has no `intl` dependency. On the web `Intl.DateTimeFormat('ar-SA')`
   would produce *different* strings — Hijri months under some locales, different
   AM/PM markers, different weekday names. **Port the Dart functions literally**:
   the Monday-first weekday list, the Gregorian Arabic month names, the 12-hour
   clock with `ص`/`م`, and the four-bucket counted-noun rules (1 / 2 / 3–10 /
   11+). The pluralisation is testable and is already covered by
   `mobile-app/test/` — reuse those cases.
6. **`DateTime.now().toString()` as an id and as a sort key.** The `date` field
   is `"2026-08-20 10:00:00.000"` — a space, not a `T`, and **no timezone**. It
   is written from the device clock in local time, compared as a **string** in
   the sort, and used as the `askedServices` document id. In JS,
   `new Date().toISOString()` produces a different, incompatible format. A web
   client filing an offer must emit the exact Dart shape, or the comparator and
   the Firestore `orderBy('date')` will interleave web and mobile offers wrongly.
   `validUntil` parses it with `DateTime.tryParse`, which accepts that form;
   `Date.parse("2026-08-20 10:00:00.000")` is not spec-guaranteed — parse it by
   hand.
7. **No `Directionality`-aware slide route.** The app's page transition enters
   from the *left* in RTL. On the web, either use the View Transitions API with a
   direction-aware keyframe, or drop the transition — a wrong-direction slide is
   worse than none.
8. **Push notifications.** Everything in §5.2 is delivered by FCM through
   `onNotificationCreated`. On the web you get the inbox document either way
   (same Firestore write), but the push half needs a service worker and the
   Notifications permission, and Safari/iOS requires the site to be installed to
   the home screen. Treat the in-app inbox as the source of truth and pushes as
   an enhancement.
9. **`ModerationMenu`** is a `PopupMenuButton`; on the web use a menu button with
   proper keyboard support (`aria-haspopup="menu"`, Escape to close, arrow-key
   navigation). It must still hide itself on your own content.
10. **`FittedBox(fit: scaleDown)`** on the three summary figures and the two
    pipeline figures. There is no CSS equivalent. Use
    `font-size: clamp(...)` plus `min-width: 0` on the flex child, or measure and
    scale with a `ResizeObserver`. Long riyal strings (e.g. "100,000,000 ريال")
    are the case that breaks a naive layout.
11. **`RemoteAvatar` / `RemoteImage`** carry a resolution ladder and an asset
    fallback (`assets/images/owner1.png`, then a `person` icon). On the web use
    `<img loading="lazy" onerror>` with the same fallback chain.
12. **Rules and identity.** The deployed `firestore.rules` has no Auth: a browser
    client talking straight to Firestore would be able to write any application
    document, including setting `status: 'approved'` on its own. That is already
    true of the mobile client, but a web bundle makes it trivially discoverable.
    Ship the web build against `firestore.rules.next` (which requires Firebase
    Auth uids) or put the mutations behind server routes. If you go the
    server-route way, note that `firestore.rules.next` expects
    `request.auth.uid == phone`, so the server must act as the user, not as an
    admin bypass, or the review gate loses its meaning.
13. **The collection-group query is not optional infrastructure.** Without the
    `COLLECTION_GROUP` composite index *and* the recursive-wildcard read rule,
    "عروضي" returns `permission-denied` or `failed-precondition` and the tab is
    empty with no visible error. Both already exist; do not let a
    `firebase deploy --only firestore:rules` drop either.
14. **Cost.** Every design decision here is a read-budget decision, and the same
    constraints apply on the web: the contractor's name and photo are
    denormalised onto the offer; the project excerpt, city and customer name are
    denormalised onto the offer so "عروضي" reads no parents; the comparison bar
    and both summaries are computed from documents already fetched; the hire
    index exists so "did I hire them?" costs one read by known path instead of
    walking every project. Do not "simplify" any of those into joins.
15. **Amount rendering.** `formatAmount` is plain comma grouping on
    `Math.round(Math.abs(n))` with a leading `-`. `Intl.NumberFormat('ar')` would
    emit Arabic-Indic digits (`٤٢٠٬٠٠٠`) and a different group separator, which
    the app never shows. Port the loop.
16. **Focus and keyboard.** The Flutter form has none of this. On the web the
    materials selector needs to be a real radio group, the error line needs
    `aria-live="assertive"` and `aria-describedby` on the fields, the sheet needs
    a focus trap and Escape-to-close, and every 34h/38h/40h tap target should be
    at least 44px.

### 10.3 Rebuild checklist (minimum to be behaviourally identical)

- `QuoteSummary.of`, `sortApplications`, `OffersSummary.of`, `BidHistory.of`,
  and every `ServiceApplication` getter in §3.7 — port as pure functions with
  the existing Dart tests (`mobile-app/test/service_quote_test.dart`,
  `quote_validity_test.dart`, `offer_withdrawal_test.dart`, `my_offers_test.dart`,
  `invite_and_history_test.dart`, `reviews_and_visits_test.dart`) translated
  case-for-case.
- The clamp ladder must run **three** times, as it does today: in the form, in
  the client's write path, and in the rules.
- The four-step form validation order and its exact Arabic.
- The three-way precedence of the contractor's CTA slot.
- The `isActionableAt` gate on the accept button and on the site-visit card.
- The badge/summary suppression thresholds (`quotedCount >= 2`,
  `pricedCount >= 2`).
- The re-file key removals (`visitAt`, `visitStatus`, `visitProposedBy`, and
  `status` when approved).
- The `arrayUnion` on `serviceDates`, never a replace.

### Open questions

1. `BidDefaults.hasAny` is defined (`bid_defaults.dart:45-48`) but I found no
   reader in `lib/`. Whether it is dead code or is consumed by something I did
   not grep for is unresolved.
2. `BidHistory.median` is computed and tested but I found no widget rendering
   it — the form hint shows only lowest/highest and the won range. It may be
   intended for a screen not yet built.
3. `_offerStatus` on the contractor's own card is derived per-build with
   `_mine!` force-unwrapped; the getter is only called from a branch guarded by
   `applied`, but I did not exhaustively prove every call path, so a null-safety
   audit is worth doing during the port.
4. The exact Material shades behind `Colors.red.shade700`, `orange.shade800`,
   `blueGrey.shade600`, `grey.shade50/100/300/600/700` are given above from the
   standard Material palette; I read the token names in the source, not a
   generated colour table.
5. Whether `firestore.rules.next` is deployed anywhere today, or is purely a
   future file, is not answerable from the repo alone — `firebase.json` names
   `firestore.rules`, and I did not inspect any deployment state.
6. `hasReviewed` on the owner path is called with
   `projectDate: askedService.date`, while the profile path uses
   `hire.latestProject`. These agree for a single hire; I did not verify their
   behaviour for a customer who hired the same contractor on two projects and
   opens the older project's page.
7. The `Colors.redAccent` toast background and the Material default snackbar
   styling were read from `shared.dart` and the framework default respectively;
   I did not confirm any theme-level snackbar override.
