# Contractor discovery and profiles

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/`, the Cloud Functions at
`backend/functions/index.js` and the rulesets at the repo root. Everything below was read
from source. Anything that could not be verified in code is flagged inline as an
open question rather than asserted.

**Scale reference.** The app renders through `flutter_screenutil` with
`designSize: const Size(400, 800)` (`mobile-app/lib/main.dart:149`). At a 400px-wide
viewport `1.w == 1.h == 1.r == 1 logical px`, so every number quoted from the Dart
(`14.r`, `10.h`, …) can be read as **px at a 400px design width** and scaled from there.

**Palette** (`mobile-app/lib/styles/my_style.dart:6-7`, `styles/app_theme.dart`):

| token | value |
|---|---|
| `MyStyles.c1` / `AppTheme.tint` | `rgb(187,222,192)` = `#BBDEC0` |
| `MyStyles.c2` / `AppTheme.accent` | `rgb(48,101,67)` = `#306543` |
| `AppTheme.surface` / `AppTheme.card` | `#FFFFFF` |
| `AppTheme.border` | Material `grey.shade300` = `#E0E0E0` |
| `AppTheme.divider` | `rgba(0,0,0,0.12)` |
| `AppTheme.textPrimary` | `rgba(0,0,0,0.87)` |
| `AppTheme.textSecondary` | `rgba(0,0,0,0.54)` |
| `AppTheme.textFaint` | `rgba(0,0,0,0.38)` |
| rating pill fg / bg | `#B26A00` on `#FFF3E0` |
| star gold (`kStarGold`, carousel `_gold`) | `#E8A33D` |
| "غير متاح حاليًا" amber | `#B07A05`, background `rgba(176,122,5,0.10)` |
| saved-heart filled | `#D1435B` |
| rank 1 / 2 / 3 badge fg | `#7A5300` / `#525C67` / `#7E4517` |
| rank 1 / 2 / 3 badge bg | `#FFE49B` / `#E6EBF1` / `#F2D6BC` |
| rank 1 / 2 / 3 border+ring | `#E9C05A` / `#C3CCD6` / `#D9AA80` |
| error empty-state accent | `#C62828` |

`AppTheme.cardDecoration` = white, `border-radius: 16px`, `1px solid rgba(0,0,0,0.07)`,
`box-shadow: 0 1px 2px rgba(0,0,0,0.05), 0 5px 14px rgba(0,0,0,0.07)`
(`styles/app_theme.dart:42-62`). `AppTheme.outlinedCard` = same radius, `1px solid #E0E0E0`,
no shadow.

The whole app is RTL: `locale: const Locale('ar')`, `supportedLocales: [Locale('ar')]`
(`main.dart:194-200`). Layout order in the Dart is *logical* (leading→trailing), so a
`Row` whose first child is the avatar puts the avatar on the **right** in the browser.

---

## 1. Screens and entry points

### 1.1 `WorkersPage` — the trade directory
`mobile-app/lib/ui/pages/workers_page.dart` (448 lines).

Constructor: `WorkersPage({String? job, String? location})`. Both nullable; `job` is
a trade string from `jobs` in `lib/data.dart:400-485` (80 entries), `location` a region/city
string from `AllCities.cities` in `lib/data.dart:13-166` (139 entries: the `'الكل'` sentinel
first, then 13 regions, then their cities grouped by region).

App bar title = `widget.job ?? 'المقاولون'` (`workers_page.dart:196`), so the page is
titled with the trade itself ("كهربائي", "سباك", …).

**Entry points** (only one in the shipped app):
* `browse_page.dart:341` (grid tile) and `browse_page.dart:362` (list row) →
  `WorkersPage(job: results[idx])`. `location` is never passed by any caller — it always
  starts `null` ("كل المناطق"). Grep across `mobile-app/lib` finds no other construction site.

The browse tab (`BrowsePage`) itself renders all **80** entries of `jobs` (43 original at
`data.dart:401-443` plus 37 appended at `:448-484`; the list is append-only — see the
comment at `:444-447`). Several doc comments in the app still say "44 categories"
(`browse_page.dart:21`, `saved_contractors.dart:8`); the list itself is the truth. Rendered as a
2-column grid (`childAspectRatio: 1.45`) or a list, with a client-side search folded
through `normalizeArabic` (`browse_page.dart:76-84`), and a remembered grid/list
preference in `SharedPreferences` under `services_view_is_grid`.

Suggested web route: `/contractors/[trade]?city=…`.

### 1.2 `WorkersByRatingPage` — "الأفضل تقييماً"
`mobile-app/lib/ui/pages/workers_by_ratings_oage.dart` (223 lines). No parameters.
App bar title `'الأفضل تقييماً'` (line 112).

**Entry points:**
* `browse_page.dart:140` — the "الأفضل تَقْيِيمَا" shortcut card on the services tab.
* `home_feed.dart:195` — the "الكل" chevron on the `RatedWorkersSection` header.

Suggested web route: `/contractors/top-rated`.

### 1.3 `EachWorkerPage` — the contractor profile
`mobile-app/lib/ui/pages/each_worker_page.dart` (1379 lines).
Constructor takes a **whole `UserModel`**, not a phone: `EachWorkerPage({required UserModel worker})`.

**Entry points** (9 distinct):

| from | file:line | model source |
|---|---|---|
| directory row | `workers_page.dart:305` | cached list item |
| ratings row | `workers_by_ratings_oage.dart:193` | cached list item |
| home "الأفضل تقييماً" card | `rated_workers_carousel.dart:167` | cached list item |
| "المفضلة" shortlist | `saved_contractors_page.dart:177` | fresh `getEachWorkerData(phone)` |
| ~~"شوهد مؤخرًا" avatar~~ | removed (owner, 3 Nov 2026; API-ONLY f4894927) | — |
| idea gallery photo | `idea_photo_page.dart:95` | fresh read |
| offer card on a request | `applications_section.dart:603` | fresh read |
| sponsored ad publisher | `sponsored_ad_page.dart:105` | fresh read |
| notification deep link (`targetType: 'worker'`) | `push_service.dart:414` | fresh read via `loadTargetWorker` |
| moderator's reports queue | `reports_admin_page.dart:195` | fresh read |
| own profile "preview public page" | `profile_page.dart:623` | `currentUserModel` |

Suggested web route: `/contractor/[phone]` (URL-encode the `+966…` id).

### 1.4 Supporting surfaces in this area
* `ContractorCard` (`ui/widgets/contractor_card.dart`, 259 lines) — the shared list row,
  used by the directory, the ratings page and المفضلة.
* `RatedWorkersSection` + `RatedWorkersCarousel` + `_RatedWorkerCard`
  (`ui/widgets/home/rated_workers_carousel.dart`, 667 lines) — the home-feed poster row.
* `SavedContractorsPage` (`ui/pages/saved_contractors_page.dart`) — "المفضلة".
* ~~`RecentlyViewedRow` — "شوهد مؤخرًا".~~ Removed from the app with its store (owner, 3 Nov 2026: its
  `record()` was never called, so the row was always empty; API-ONLY f4894927). The site has none.
* `showCityPicker` (`ui/widgets/city_picker.dart`) — the searchable city sheet.
* `ListEndFooter` (`ui/widgets/list_footer.dart`), `AppEmptyState` (`ui/widgets/empty_state.dart`),
  `SkeletonList` / `SkeletonCarousel` / `EntranceAnimation` / `PressableCard` / `AnimatedCount`
  (`ui/widgets/home/animations.dart`).
* Badges: `VerifiedBadge`, `ResponseBadge`, `ReputationBadge`, `SaveContractorButton`
  (`ui/widgets/request/*.dart`).

### 1.5 Shared app-bar chrome
`AppTheme.appBar` (`styles/app_theme.dart:90-114`): white background and surface tint,
`elevation: 0`, `centerTitle: true`, `automaticallyImplyLeading: false`. The back button is
a 22px `arrow_back` in `textPrimary`, rendered **only when `Navigator.canPop()`**. Title:
`17.r`, bold, `textPrimary`. Actions are passed per page.

### 1.6 Card anatomy

**`ContractorCard`** — the list row (`ui/widgets/contractor_card.dart:79-212`).
`PressableCard` → `Container(padding: 14, decoration: AppTheme.cardDecoration)` →
`Column(crossAxisAlignment: stretch, mainAxisSize: min)`:

1. **Row** (logical order; RTL puts the avatar on the right):
   `RemoteAvatar(radius: 24, background: tint, fallbackAsset: 'assets/images/const.png')`
   → 10px gap → `Expanded(flex: 5)` holding
   `[ name 14px bold, 1 line, ellipsis | VerifiedBadge(14px) if verified | 5px |
     business_center_outlined 14px textFaint + tooltip 'حساب منشأة' if serial non-empty ]`
   then a 2px gap and `[ place_outlined 12px textFaint | 3px | location 11px textSecondary ]`
   → `Spacer()` → the busy pill (only when `!isAvailable`) + 6px → the rating pill →
   `SaveContractorButton(size: 18)`.
2. **Trades** — only when `services` is non-empty: 10px gap, then a `Wrap`
   (`alignment: start`, `spacing: 5`, `runSpacing: 5`) of up to 3 `AppChip`s plus a
   `+{n}` chip in `textSecondary` on `grey.shade100`.
3. **Footer** — only when `jobsDone` is non-empty **or** `responseLabel != null`: 8px gap,
   then `[ done_all 13px accent | 4px | '{n} عمل منجز' 11px textSecondary | 10px ]`
   (only when `jobsDone` is non-empty) followed by `ResponseBadge(compact: true)`.

`AppChip` (`app_theme.dart:118-157`): padding `8×4`, radius 20, background `tint` (or an
override), optional 13px leading icon + 4px gap, label `11px bold` in `accent` (or an override).
The busy pill: padding `8×3`, radius 20, `rgba(176,122,5,0.10)` background,
`event_busy_outlined` 11px + 3px gap + `'غير متاح حاليًا'` 9px bold, all `#B07A05`.
The rating pill: `AppChip(label: rating.toStringAsFixed(1), icon: star, color: #B26A00,
background: #FFF3E0)`, or `AppChip(label: 'جديد', icon: fiber_new_outlined,
color: textSecondary, background: grey.shade100)`.

**`_RatedWorkerCard`** — the home poster card
(`ui/widgets/home/rated_workers_carousel.dart:145-615`). 170×200px, `Stack`:

* `PressableCard` → clipped `Container(decoration: AppTheme.cardDecoration)` → `Column(stretch)`:
  1. **Strip**, 62px, full-bleed. With portfolio photos: up to 3 `Expanded` tiles separated by
     1.5px of card; each tile is the photo + a 3-stop scrim
     (`rgba(0,0,0,0.26) → rgba(0,0,0,0.03) → rgba(0,0,0,0.24)` at stops 0 / 0.5 / 1), and the
     **last** tile carries a `rgba(0,0,0,0.45)` overlay with `+{n}` in 13px white bold when
     there are more. Each tile asks the image ladder for `cardWidth / shown.length` — three
     tiles at ~56px pull the thumbnail rung, not three card-width images. With no portfolio:
     a vertical `tint` gradient from 85% to 30% alpha with a 24px `engineering_outlined` in
     `accent` at 35%. Either way, `PositionedDirectional(top: 6, start: 6)` carries the rank badge.
  2. `Padding(10, 7, 10, 0)` → identity row: the ringed avatar (32px, white 2px pad, circle,
     `1.6px` border in the podium colour, `0 2px 6px rgba(0,0,0,0.14)`) + 7px + a
     **fixed 31px-tall** two-line name block (12.5px bold, `line-height: 1.25`, ellipsis) with
     the verified badge inline as a 12px `WidgetSpan`. The fixed height is what lines the rows
     below up across cards. The avatar deliberately does **not** overlap the strip.
  3. 5px gap → stars: five 11px glyphs (`star` when `rating >= i+0.75`, `star_half` when
     `>= i+0.25`, else `star_border`; gold `#E8A33D` when `>= i+0.25`, else `AppTheme.border`),
     4px, the average `toStringAsFixed(1)` at 11px bold LTR, 3px, `({count})` at 9.5px faint
     when `count > 0`. Unrated → `'لا يوجد تقييم بعد'` at 10.5px faint.
  4. 4px gap → place row (11px `place_outlined` faint + 3px + 10.5px `textSecondary`,
     1 line), only when `location.trim()` is non-empty.
  5. `Spacer()` — all slack lands here, so the footer sits on the same line across every card.
  6. `Padding(10, 0, 10, 10)` → footer: the `'غير متاح حاليًا'` chip when unavailable
     (it outranks the trades entirely), else `trades.first` + a `+{n}` chip, else nothing.
     These chips ellipsise, which `AppChip` does not — a trade like
     `'أعمال الكهرباء والتمديدات'` is wider than the card.
* `PositionedDirectional(top: 0, end: 0)` → `SaveContractorButton(size: 16,
  onDark: portfolio.isNotEmpty)`, **outside** the card's tap target so saving does not also
  open the profile.

Rank badge: padding `7×3`, radius 20, podium background + 1px podium border; a 10px
`emoji_events` icon + 3px gap for ranks 1–3 only, then the rank number at 10px bold LTR.
Ranks 4+ use `accent` foreground, `tint` at 65% background, `accent` at 22% border, and a
white avatar ring.

---

## 2. User journeys

### Journey 1 — Browse a trade, filter by city, search by name, open a profile

1. User taps a trade tile on the services tab. `browse_page.dart:341` pushes
   `WorkersPage(job: 'كهربائي')` wrapped in `BlocProvider.value(value: usersCubit)`.
2. `initState` (`workers_page.dart:161-171`): captures the cubit, sets
   `_location = widget.location` (null), fires
   `usersCubit.paginateAllWorkersByServiceAndLocation(service: job, location: null, reset: true)`,
   and attaches the scroll listener.
3. The `BlocBuilder` has `buildWhen: (p, c) => c is WorkersStates`. Until a `WorkersStates`
   lands the builder renders `SkeletonList()` — 5 shimmering boxes, `92.h` tall,
   `16.w`/`8.h` padding, `10.h` gaps.
4. **Branch — page arrives with rows.** `workers = states.workers`,
   `_completed = states.completed`, `_hasError = states.error != null`. The name filter
   (`_applyNameQuery`, empty at this point) passes everything through. A
   `ListView.separated` renders `visible.length + 1` items: N `ContractorCard`s plus a
   `ListEndFooter`. Padding `EdgeInsets.fromLTRB(14, 6, 14, 20)`, separators `10.h`.
   Note: the directory list does **not** wrap rows in `EntranceAnimation` (the ratings
   page does).
5. **Branch — page arrives empty and finished** (`visible.isEmpty && !wasPaginating &&
   _completed && !_hasError`, `workers_page.dart:238-268`):
   * with an active name query → `AppEmptyState(icon: person_search_outlined,
     title: 'لا يوجد مقاول بهذا الاسم في القائمة المحمّلة',
     message: 'جرّب اسمًا آخر، أو حمّل المزيد من المقاولين.',
     actionLabel: 'مسح البحث')`;
   * with no name query and no city filter → `AppEmptyState(icon: engineering_outlined,
     title: 'لا يوجد مقاولون لهذه الخدمة حالياً',
     message: 'جرب خدمة أخرى، أو عد لاحقاً — يسجل مقاولون جدد باستمرار.')`, no action;
   * with a city filter → same title, message
     `'لا يوجد مقاولون لهذه الخدمة في ${_location}. جرب اختيار كل المناطق.'`,
     action `'كل المناطق'` calling `_clearCityFilter()`.
6. **Branch — page failed.** The cubit emits `WorkersStates(workers, true, code)`.
   `_hasError` is true, so the empty-state branch is skipped and the `ListView` stays
   mounted: `ListEndFooter(error: 'تعذر تحميل المزيد من المقاولين', onRetry: _loadMore)`.
   This is deliberate — an error must not read as "no contractors".
7. **Scrolling.** `_onScroll` (`workers_page.dart:120-137`) is synchronous. It returns
   early if `wasPaginating || _completed || _hasError`, or if there is no client, or if
   `position.pixels < position.maxScrollExtent - position.viewportDimension`
   (one viewport of lookahead). Otherwise `_loadMore()`.
8. `_loadMore` (`:139-153`) sets `wasPaginating = true`, `setState`, awaits
   `paginateAllWorkersByServiceAndLocation(service: job, location: _location)` (no reset),
   then clears the flag in `finally` and `setState`s again.
9. **City filter.** Tapping the chip calls `_pickCity` (`:427-450`) →
   `showCityPicker(context, selected: _location ?? 'الكل', includeAll: true)`.
   The sheet is 560px tall + bottom inset, white, top radius 22, with a 40×4 grab
   handle, the title `'اختر المدينة'`, a search field (`'ابحث عن مدينة'`, plain
   `String.contains` on the raw query, **not** `normalizeArabic`), and a divided list.
   `'الكل'` is pinned first and rendered as `'كل المناطق'` with a `public` icon.
   `'لا توجد نتائج'` when the filter empties the list.
   On pick: `_location = picked == 'الكل' ? null : picked`,
   `wasPaginatingAccordingToLocation = true`, `_completed = false`, `_hasError = false`,
   then `paginate(…, reset: true)`, then clear the spinner and
   `scrollController.jumpTo(minScrollExtent)`.
10. **Name search.** The `TextField` under the filter bar (`_nameSearchField`, `:344-393`)
    writes `_nameQuery` on every keystroke and resets `_autoFillRounds = 0`.
    `_applyNameQuery` (`:65-72`) filters the **already-loaded** list:
    `normalizeArabic(w.name).contains(normalizeArabic(query.trim()))`.
    No Firestore query is issued for a name.
11. **Auto-fill.** `_autoFillIfStarved(visible.length)` is called *inside* the builder
    (`:230`). If fewer than `_minVisibleRows = 7` rows are visible and the list is neither
    paginating, complete nor errored, and `_autoFillRounds < _maxAutoFillRounds = 3`,
    it schedules a post-frame `_loadMore()` and increments the counter. `visible.length >= 7`
    resets the counter to 0. The footer's "عرض المزيد" also resets it before loading.
12. **Opening a profile.** `ContractorCard.onTap` (`:290-311`): if `isGuestUser`, a plain
    toast `'الرجاء تسجيل الدخول للوصول إلى هذه الصفحة'` and **no navigation**; otherwise
    `Navigator.push(MaterialPageRoute(EachWorkerPage(worker: visible[idx])))` — note the
    cached model is passed straight through, no re-read.
13. **Leaving.** `dispose` (`:174-182`) disposes controllers and calls
    `usersCubit.resetWorkersWhenDisposeWorkersPage()`, which sets `cubit.workers = []`
    (`user_cubit.dart:281-283`). It does **not** clear `_workersKey`, `_loadedAt` or the
    Firestore cursor — the next `initState` passes `reset: true`, which resets the cursor.

### Journey 2 — "الأفضل تقييماً"

1. Entered from the browse shortcut or the home header. No parameters.
2. `initState` (`workers_by_ratings_oage.dart:76-92`): attaches the scroll listener, calls
   `usersCubit.emitWorkersByRatingStates()` (re-emits the in-memory list with
   `completed: false`, no Firestore call), and — **only if `usersCubit.workersByRating.isEmpty`** —
   schedules a post-frame `_loadMore()`.
3. `_loadMore` awaits `usersCubit.paginateAllWorkersByRatings(null)`.
4. The single `BlocBuilder` (`buildWhen: current is WorkersByRatingStates`) renders an
   `Expanded(ListView.separated)` with `padding: EdgeInsets.zero`, separators `15.h`, and
   `itemCount = list.isEmpty ? 1 : list.length + 1`:
   * non-empty rows → `EntranceAnimation(index: idx, horizontal: false, child: ContractorCard(...))`;
   * index == length → `ListEndFooter(endLabel: 'لا يوجد مقاولون آخرون')`;
   * empty + `wasPaginating` → `Padding(top: 24, child: SkeletonList())`;
   * empty + `_hasError` → `AppEmptyState(icon: wifi_off, title: 'تعذر تحميل المقاولين',
     message: 'تحقق من اتصالك بالإنترنت ثم أعد المحاولة.', actionLabel: 'إعادة المحاولة',
     tone: EmptyStateTone.error)`;
   * empty, no error → `AppEmptyState(icon: star_outline, title: 'لا يوجد مقاولون مقيّمون بعد',
     message: 'بمجرد أن يقيّم العملاء المقاولين سيظهر هنا أفضلهم تقييماً.')`, no action.
5. Tapping a row: identical guest gate and navigation as Journey 1 step 12.
6. `dispose` removes the listener and disposes the controller. It does **not** clear
   `cubit.workersByRating` — that list is shared with the home carousel and survives.

### Journey 3 — The home feed's "الأفضل تَقْيِيمَا" carousel

1. `HomePage.initState` fires `usersCubit.paginateAllWorkersByRatings(true)`
   (`home_page.dart:69`) at app launch, alongside goods, requests, ideas and the
   sponsored strip.
2. `RatedWorkersSection` (`rated_workers_carousel.dart:39-72`) renders **nothing at all**
   (`SizedBox.shrink()`) when the state is not `WorkersByRatingStates` **or** when the list
   is empty. It hides the divider and heading too, deliberately — an empty ranking must not
   appear as a titled empty shelf (pinned by `test/rated_section_visibility_test.dart`).
3. When non-empty it renders `SectionDivider` + `SectionHeader(title: 'الأفضل تَقْيِيمَا',
   subtitle: 'مقاولون حصلوا على أعلى التقييمات', icon: workspace_premium_outlined,
   onSeeMore: → WorkersByRatingPage)` + the carousel.
4. `RatedWorkersCarousel` is a horizontal `ListView.separated`, height `200.h`, item width
   `170.w`, gaps `12.w`, `padding: horizontal 16.w`. **Not reversed** — RTL lays it out from
   the right. Each item is `EntranceAnimation(index: idx, child: _RatedWorkerCard(worker, rank: idx + 1))`.
   The rank printed on the card *is* its index in the ordered query result.
5. Pull-to-refresh on the home feed calls `paginateAllWorkersByRatings(true)` among five
   parallel resets (`home_feed.dart:66-89`).

### Journey 4 — Reading a contractor profile

1. `initState` (`each_worker_page.dart:311-326`), in this order:
   `eachWorker = widget.worker` → `setReviews()` (parses the legacy `assessments` array,
   sorts newest first) → `setComments()` (parses `comments`, sorts newest first) →
   `loadReviews()` (async, subcollection page) → `loadHire()` (async) → `setProjects()`
   (maps `projects` to `ProjectModel` and projects them into `IdeaPhoto.fromContractor`) →
   `currentUser = isGuestUser ? null : usersCubit.currentUserModel`.
   `build` re-reads `currentUser ??= …` each frame because the signed-in model arrives async.
2. The body is a `ListView` with `padding: EdgeInsets.only(bottom: 24.h)` holding five
   sections in order: `_profileHeader`, `_aboutCard`, `_servicesCard`, `_reviewsCard`,
   `_projectsSection`. Index 0 is *not* animated; indices 1–4 are wrapped in
   `EntranceAnimation(index: e.key, horizontal: false)` (`:424-439`).
3. **Header** (`:446-544`): 88px-diameter avatar (`radius: 44.r`) with
   `assets/images/const.png` as the fallback, the name at `19.r` bold centred, the
   `VerifiedBadge` beside it when `isVerified`, then `location` + a `place_outlined` icon,
   then `ResponseBadge` if `responseLabel != null`, then a `#FAFAFA` rounded (12px) stats
   strip with three columns separated by 1×26px `#000000 12%` dividers:

   | column | value | label | icon | colour |
   |---|---|---|---|---|
   | rating | `rating.toStringAsFixed(1)` or `'جديد'` | التقييم | `star` | `#B26A00` |
   | jobs | `jobsDone.length` | أعمال منجزة | `done_all` | accent |
   | rate | `hourlyRate` or `'—'` | سعر الساعة | `payments_outlined` | accent |

   Numeric values roll up from 0 via `AnimatedCount`; `'جديد'` and `'—'` print statically.
   `hourlyRate` is animated only when `double.tryParse(hourlyRate.trim()) != null`.
4. **نبذة** (`:638-654`): `aboutMe.trim()`, or the faint placeholder
   `'لم يضف المقاول نبذة عنه بعد'`. RTL, `line-height: 1.6`, `14.r`.
5. **الخدمات** (`:656-677`): a `Wrap` of `AppChip`s over `services`, or
   `'لا توجد خدمات مضافة'`. Note the chips are built from `services.reversed`
   with `WrapAlignment.end` — unlike `ContractorCard._services`, which uses natural order
   with `WrapAlignment.start`. On the web, render natural order right-aligned.
6. **التقييمات (N)** (`:686-726`): `N = eachWorker.reviewCount + comments.length`, where
   `reviewCount = ratingCount ?? assessments.length` (`company_model.dart:75`). Body:
   * `N == 0` → `'لا توجد تقييمات بعد'`;
   * otherwise `ReviewCriteriaSummary(reviews: reviews, served: criteriaAvg)`, then
     `reviews.take(6)` as `ReviewTile`s, then `comments.take(6)` as legacy comment tiles.
   Footer (always): the rule line
   `'لا يمكن التقييم إلا لعميل قَبِل عرض هذا المقاول على مشروعه واكتمل تنفيذه، ومرة واحدة لكل مشروع.'`
   at `10.5.r`, faint, with a `verified_user_outlined` icon.
   There is **no pagination control** — the page shows at most the first 15 reviews the
   subcollection returns, truncated to 6.
7. **الأعمال السابقة (N)** (`:997-1024`): a horizontal `ListView.separated` `168.h` tall,
   tiles `150.w` wide with a `100.h` image, gaps `10.w`. Empty → `'لم يضف المقاول أعمالاً بعد'`.
   Tapping a tile whose photo resolved to an `IdeaPhoto` pushes `IdeaPhotoPage`; a tile
   with an empty `imageUrl` has `onTap: null` and no save button.
   The save-to-ideabook heart sits `PositionedDirectional(top: 5, end: 5)`.
8. **Contact bar** (`bottomNavigationBar`, `:1138-1232`): two 48px buttons, 12px radius,
   10px gap, on a white bar with `box-shadow: 0 -2px 8px rgba(0,0,0,0.06)` and bottom
   safe-area padding. Left/leading = outlined "اتصال" (accent border and text,
   `phone` icon); trailing = filled "واتساب" (accent background, white text, `chat` icon).

### Journey 5 — Contacting a contractor

1. Tap **اتصال**. If `isGuestUser` → `showAlertToast('الرجاء تسجيل الدخول للتواصل مع المقاول')`
   (red, top, 4s) and stop. Otherwise `openExternal(Uri.parse('tel:${eachWorker.phone}'),
   'تعذر فتح تطبيق الهاتف')`.
2. Tap **واتساب**. Same guest gate; otherwise
   `openExternal(whatsAppUri(phone: eachWorker.phone, message: 'مرحبا، أتواصل معك عبر منصة مقاولون'),
   'تعذر فتح واتساب')`. `whatsAppUri` (`shared.dart:45-50`) builds
   `whatsapp://send?phone={encodeComponent(phone)}&text={encodeComponent(message)}`.
3. **Both go through `openExternal` (`each_worker_page.dart:213-219`), which first calls
   `notifyContacted()`** — the lead notification — and then `openExternalUri`.
4. `notifyContacted` (`:234-250`) is fire-and-forget and guarded by:
   `_announcedContact` (once per page instance), `isGuestUser`, `isViewingSelf`,
   `currentUser != null`, `recipient.isNotEmpty`, `recipient != me.phone`.
   It sends `NotificationEvents.contractorContacted` — type `contactRequest`,
   title `'تواصل جديد'`, body `'{customerName} فتح تواصلًا معك من خلال ملفك في مقاولون'`,
   `targetId: workerPhone`, `targetType: 'worker'`, `actorPhone: customerPhone`.
   A missing name falls back to `'أحد المستخدمين'` (`NotificationEvents._name`).
5. `openExternalUri` (`shared.dart:23-37`) deliberately does **not** call `canLaunchUrl`
   first; it attempts `launchUrl(uri, mode: LaunchMode.externalApplication)`, catches
   everything, and shows the failure toast only when the launch returned false.

### Journey 6 — Sharing a profile

1. The app-bar `share_outlined` action (`:386-390`, tooltip `'مشاركة الملف'`) is shown to
   **everyone including guests**.
2. `_shareProfile` (`:340-369`) composes plain text from the model already on screen:
   ```
   مقاول ننصح به من تطبيق مقاولون:

   الاسم: {name}
   التخصص: {first 3 trades joined by '، '}      # only if any
   المنطقة: {location.trim()}                   # only if non-empty
   التقييم: {clamp(commulativeRating,0,5).toFixed(1)} من 5   # only if > 0
   للتواصل: {phone.trim()}                      # only if non-empty
   ```
3. Opens `whatsAppShareUri(message: lines.join('\n'))` =
   `whatsapp://send?text={encoded}` — no recipient, so WhatsApp opens its contact picker.
   Failure message: `'تعذر فتح واتساب، تأكد من تثبيته'`.
4. This path does **not** call `notifyContacted` (it goes straight to `openExternalUri`).

### Journey 7 — Saving to المفضلة

1. `SaveContractorButton` appears in three places: the `ContractorCard` row
   (`size: 18.r`), the profile app bar (default `20.r`, hidden when `isViewingSelf`), and
   the rated-carousel card (`size: 16.r`, `onDark: portfolio.isNotEmpty`, positioned
   `top: 0, end: 0` outside the card's tap target).
2. It is an `AnimatedBuilder` on the `SavedContractors.instance` `ChangeNotifier`, so every
   heart on screen flips together. Filled = `favorite` in `#D1435B`; empty =
   `favorite_border` in `#FFFFFF` at 70% (onDark) or `rgba(0,0,0,0.38)`.
   Tooltips: `'إزالة من المفضلة'` / `'حفظ في المفضلة'`.
3. Tap → `SavedContractors.instance.toggle(phone, ownerPhone: isGuestUser ? '' : (userPhone ?? ''))`.
   The store adds/removes the phone from an in-memory `Set`, persists to
   `SharedPreferences` key `savedContractors` as a string list, notifies listeners, and
   **then** mirrors to Firestore (a failed mirror never costs the local save).
4. A 2-second `SnackBar`: `'تمت الإضافة إلى المفضلة'` / `'تمت الإزالة من المفضلة'`,
   right-aligned.
5. **Guests can save.** The mirror is skipped when `ownerPhone` is empty.
6. `SavedContractorsPage` reads `SavedContractors.instance.all` and issues **one document
   read per saved phone**, skipping blocked authors and any read that throws. It listens to
   the store so unsaving a row removes it without a refetch.

### Journey 8 — Writing a review (the hire gate)

1. `loadHire()` runs in `initState` for any signed-in viewer (`:172-204`). Guests set
   `hireChecked = true` and stop.
2. It reads `users/{me}/hires/{contractorPhone}` — one document. If a record comes back with
   a non-empty `latestProject`, it then reads
   `users/{contractorPhone}/reviews/{me}|{latestProject}` via `hasReviewed`; and only if that
   returns false, it reads `users/{me}/askedServices/{latestProject}` via `loadHireProject`.
   So a stranger's profile costs **one** extra read, a hirer's up to three, and a hirer who
   has already reviewed costs two.
3. `setState({hire, hireProject, hasReviewedThisProject, hireChecked: true})`.
4. `_reviewAction()` (`:733-788`) returns:
   * `null` while `!canAssess || !hireChecked` (nothing flashes);
   * `TextButton.icon('اكتب تقييمًا', rate_review_outlined)` when `canReview`;
   * a static `check_circle_outline` + `'قيّمت هذا المقاول'` when `hasReviewedThisProject`;
   * a static `hourglass_top` + `'يمكنك التقييم بعد تأكيد إنجاز المشروع'` when
     `hire != null && hireAwaitingCompletion`;
   * `null` for a customer who never hired them.
5. Predicates (`:93-150`):
   * `isViewingSelf` = `me != null && me.phone.isNotEmpty && me.phone == eachWorker.phone`;
   * `canAssess` = `!isGuestUser && me != null && me.wasCustomer && !isViewingSelf`;
   * `hireAwaitingCompletion` = `hireProject != null && hireProject.isInProgress` —
     **only an explicit `status == inProgress` blocks**; a legacy project, a deleted one,
     or an unreadable one all pass;
   * `canReview` = `canAssess && hire != null && hire.latestProject.isNotEmpty &&
     !hasReviewedThisProject && !hireAwaitingCompletion`.
6. Tapping "اكتب تقييمًا" re-checks everything (`_openReviewComposer`, `:822-897`) and
   toasts on each failure:
   * not a customer / no model → `'التقييم متاح للعملاء فقط'`
   * no hire → `'التقييم متاح بعد قبولك عرض هذا المقاول على أحد مشاريعك'`
   * already reviewed → `'سبق أن قيّمت هذا المقاول على هذا المشروع'`
   * still in progress → `'التقييم متاح بعد تأكيد إنجاز المشروع من صفحة الطلب'`
7. `ReviewComposerSheet` (`ui/widgets/reviews/review_widgets.dart:519-821`) is a
   scroll-controlled bottom sheet, RTL, white, top radius 20, 16px padding, with:
   * a 38×4 grab handle;
   * title `'قيّم {contractorName}'`, subtitle `'تقييمك يساعد غيرك على اختيار المقاول المناسب'`;
   * an optional project chip (`work_outline` + `projectSummary`, max 2 lines) when the
     hire carries one;
   * `StarInput` (5 whole stars, 30px, `star_rounded` / `star_border_rounded`, gold `#E8A33D`)
     and the live label from `labelForScore`: 5 `ممتاز`, 4 `جيد جدًا`, 3 `جيد`,
     2 `مقبول`, 1 `سيئ`, 0 `''`;
   * `'تقييم تفصيلي (اختياري)'` — four `StarInput` rows at 20px for
     `workmanship` جودة التنفيذ, `punctuality` الالتزام بالمواعيد,
     `cleanliness` نظافة الموقع, `priceAccuracy` مطابقة السعر للعرض.
     Tapping the already-selected star **clears** that criterion (the only way back to unscored);
   * `'اكتب تجربتك (اختياري)'` — a 5-line textarea, `maxLength: kMaxReviewBodyChars = 400`,
     hint `'ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟'`;
   * a required checkbox `'أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.'`;
   * a filled accent submit button `'أرسل التقييم'` with a `send` icon.
8. `_submit` validation (local `SnackBar`, 2s — *not* the global toast, which would render
   behind the sheet):
   * `_overall < 1` → `'اختر عدد النجوم أولًا'`
   * `!_sworn` → `'برجاء الموافقة على الإقرار'`
   * `body.length > 400` → `'التقييم أطول من 400 حرف'`
   Then it pops a `RateModel` with `date: DateTime.now().toString()` and
   `projectDate: widget.projectDate`.
9. The page writes it via `usersCubit.addRatingsFromCubit` →
   `ReviewsFirestore.createReview` (§4.6).
   * `AlreadyReviewedException` → `setState(hasReviewedThisProject = true)` +
     `'سبق أن قيّمت هذا المقاول على هذا المشروع'`.
   * any other throw → `'تعذر إضافة التقييم، حاول مرة أخرى'`.
   * success → `reviews = [stored, ...reviews]`, `hasReviewedThisProject = true`,
     `eachWorker.ratingCount = (ratingCount ?? 0) + 1`, `showDoneToast('شكرًا على تقييمك')`
     (green, top, 4s). The **average is not touched locally** — `onReviewWritten` recomputes
     it server-side.
   * **No notification is sent from the client.** `onReviewWritten` writes
     `users/{phone}/notifications/review|{reviewId}` with a deterministic id
     (`each_worker_page.dart:892-896`, `backend/functions/index.js:1900`).

### Journey 9 — The contractor's right of reply

1. `ReviewTile.onReply` is non-null only when `isViewingSelf && !review.hasReply`
   (`each_worker_page.dart:713-715`). It renders a leading-aligned
   `TextButton.icon(reply, 'رد على التقييم')`.
2. `ReviewReplySheet` (RTL bottom sheet): title `'ردك على تقييم {displayName}'`, subtitle
   `'يظهر ردك تحت التقييم لكل من يزور ملفك، ولا يمكن تعديله بعد الإرسال.'`, an optional
   grey quote of the original body (max 4 lines), a 4-line autofocused textarea
   (`maxLength: kMaxReviewReplyChars = 300`, hint
   `'اشرح وجهة نظرك بهدوء — الردود الهادئة تُقنع.'`), and a `'نشر الرد'` button that pops
   the trimmed text (and does nothing on empty).
3. `usersCubit.replyToRatingFromCubit(reviewId: review.id, reply: reply)` →
   `ReviewsFirestore.replyToReview`. **`review.id` must be the id the document was READ
   under** — migrated rows are `{rater}|legacy-{date}` or `…|2`, so a derived id would
   `not-found` (`rate__model.dart:76-93`).
4. On failure: `'تعذر نشر الرد، حاول مرة أخرى'`. On success the model is mutated in place
   (`review.reply`, `review.replyDate = DateTime.now().toString()`), the reviewer is
   notified with `NotificationEvents.reviewReplied` (type `newComment`, title
   `'رد على تقييمك'`, body `'{contractorName}: {excerpt(reply)}'`, `targetId: contractorPhone`,
   `targetType: 'worker'`) — skipped if `reviewer.isEmpty || reviewer == eachWorker.phone` —
   then `showDoneToast('تم نشر ردك')`.
5. The reply renders as a distinct block: `AppTheme.tint` at 35%, 10px radius, a 2.5px
   accent **start** border, heading `storefront_outlined` + `'رد المقاول'`.

### Journey 10 — Inviting a contractor to bid

1. The app-bar `person_add_alt_1_outlined` action (tooltip `'ادعُ للتقديم على مشروع'`) is
   rendered only when `canAssess` — i.e. a signed-in customer viewing somebody else.
2. `InviteToBidSheet` (`ui/widgets/request/invite_to_bid_sheet.dart`) loads the customer's
   own **open** requests: it pages `myAskedServices` with `AskedServiceFilter.open,
   reset: true` only if that list is empty, filters to `s.isOpen`, and for each project
   checks `SharedPreferences` key `invited|{serviceDate}|{contractorPhone}`.
3. Empty state: `'ليس لديك مشاريع مفتوحة حاليًا. انشر مشروعًا أولًا ثم ادعُ المقاولين للتقديم عليه.'`
4. Each row shows the project details (2 lines), a `BudgetChip` and up to 2 `TradeChips`,
   and a 38px button: `'ادعُ للتقديم'` (accent) or, when already invited, a disabled
   `'تمت الدعوة'` (tint background, accent text).
5. `inviteContractorToBid` (`user_cubit.dart:921-946`) returns `false` immediately when
   `contractorPhone.isEmpty`, when the contractor is the customer, or when the prefs flag
   is already set; otherwise it writes a `NotificationEvents.invitedToBid` inbox row
   (type `serviceRequested`, title `'دعوة لتقديم عرض'`,
   body `'دعاك {customerName} لتقديم عرض على مشروع في {location}: {excerpt(summary, 50)}'`,
   `targetId: '{customerPhone}|{serviceDate}'`, `targetType: 'request'`) and **then** sets
   the flag, so a failed send can be retried.
6. Toasts: throw → `'تعذر إرسال الدعوة، حاول مرة أخرى'`; otherwise the sheet pops and shows
   `'تم إرسال الدعوة'` or `'سبق أن دعوت هذا المقاول لهذا المشروع'`.

### Journey 11 — Reporting / blocking from a profile

1. `ModerationMenu` sits last in the profile's app-bar actions with
   `authorPhone: worker.phone`, `authorName: worker.name`,
   `kind: ReportedContentKind.profile`, `contentId: worker.phone`,
   `contentSummary: worker.aboutMe`, `iconColor: black87`, and
   `onBlocked: () => Navigator.maybePop()`.
2. It renders nothing when `authorPhone.isEmpty` or `authorPhone == userPhone`.
3. Menu (`more_vert`, tooltip `'خيارات'`): `'الإبلاغ عن {kind.label}'` (flag icon, black87)
   and `'حظر هذا الحساب'` (block icon, red).
4. Reporting opens `showReportSheet`; on success it toasts and then *offers* a block via
   `confirmBlock` — Apple requires the two to be independent.
5. Blocking calls `BlockedUsers.instance.block(phone, ownerPhone: userPhone ?? '')`, then
   `usersCubit.purgeBlockedFromLoadedLists()` — which strips the author from
   `workers`, `workersByRating`, `goods`, `askedServices` and `ideas` and re-emits all five
   states (§3.6) — then `showDoneToast('تم حظر {name}')` and `onBlocked()` pops the
   profile. On the API build (P-22d) the purge returns at once, and the directory and the
   top-rated row are read again when the server has taken the block (§3.6).
6. `ReviewTile` carries its own `ModerationMenu` per review
   (`kind: review`, `contentId: review.id`) unless `reportable: false`.

---

## 3. State model

All three screens share one `UsersCubit` (`logic/users_cubit/user_cubit.dart`, 2270 lines),
provided app-wide in `main.dart` and carried into pushed routes with `BlocProvider.value`.

### 3.1 States (`logic/users_cubit/users_states.dart`)

```
abstract class UserStates
├── UserInitialStates                     (no data)
├── UserDataStates(userModel)             (the signed-in user changed)
├── WorkersLoadingStates                  (marker; carries nothing)
├── WorkersStates(List<UserModel> workers, bool completed, [String? error])
├── WorkersByRatingStates({workersByRating, completed, error})
├── UserGoodsStates / CustomersAskedServices / MyAskedServices / MyOffers /
    MyGoods / IdeasStates / UserUpdated    (other areas)
```

`WorkersStates` and `WorkersByRatingStates` mix in `PaginationErrorState`, whose contract
is stated at `users_states.dart:20-33`: `completed == true` used to mean both
"end of data" and "the fetch blew up"; `error` is what separates them. `error` carries a
`FirebaseException.code` (`permission-denied`, `unavailable`, `unauthenticated`, …) or
`exception.toString()` (`user_cubit.dart:176-181`).

**Note the asymmetry:** on failure the cubit emits `completed: true` *and* `error != null`
(`user_cubit.dart:351`, `:389-392`). Consumers must test `error` first.

### 3.2 In-memory cubit fields relevant here

| field | line | meaning |
|---|---|---|
| `List<UserModel> workers` | `:82` | the directory's accumulated pages |
| `List<UserModel> workersByRating` | `:83` | the ranking's accumulated pages |
| `UserModel? currentUserModel` | `:44` | the signed-in profile; async, nullable |
| `String? _workersKey` | `:122` | last directory filter key |
| `static const String _ratingsKey = 'workersByRating'` | `:123` | |
| `Map<String, DateTime> _loadedAt` | `:94` | per-key freshness stamps |
| `Map<String, bool> _completedByKey` | `:95` | per-key exhaustion |
| `Map<String, Completer<void>> _inFlight` | `:119` | mutual exclusion, keyed by **family** |
| `static const Duration cacheTtl = Duration(minutes: 5)` | `:92` | |

### 3.3 `paginateAllWorkersByServiceAndLocation({location, service, reset})`
`user_cubit.dart:312-354`

```
key = 'workers|$service|$location'
await _awaitInFlight('workers')                       # family-wide, loops until free
filterChanged  = _workersKey != null && _workersKey != key
wantsFirstPage = reset == true || filterChanged || workers.isEmpty

if (wantsFirstPage && !filterChanged && reset != true && _isFresh(key)):
    emit WorkersStates(workers, _completedFor(key))   # cache hit, no network
    return

if (wantsFirstPage) workers = []
_workersKey = key
emit WorkersLoadingStates()                            # note: NOT a WorkersStates
_runGuarded('workers'):
    try:
        page = usersFirestore.paginateAllWorkers(location:, service:, reset: wantsFirstPage)
        workers.addAll(page.docs.map(UserModel.fromJson)
                                .where(w => !BlockedUsers.contains(w.phone)))
        _markLoaded(key, completed: page.exhausted)
        emit WorkersStates(workers, page.exhausted)
    catch e:
        _loadedAt.remove(key)                          # never cache a failure
        emit WorkersStates(workers, true, _describeError(e))
```

The mutual-exclusion key is the **family** `'workers'`, not the filter key: every filter of
a family appends into one shared list, so two filters loading concurrently is exactly the
corruption the map exists to stop (`:111-118`).

### 3.4 `paginateAllWorkersByRatings(bool? reset)`
`user_cubit.dart:356-395` — same shape with `key = 'workersByRating'`,
`wantsFirstPage = reset == true || workersByRating.isEmpty`, no `filterChanged`, and
**no `WorkersLoadingStates` emit**.

### 3.5 `emitWorkersByRatingStates()`
`:259-262` — re-emits `WorkersByRatingStates(workersByRating, completed: false)` with no
Firestore call. **`completed` is hard-coded false**, so `WorkersByRatingPage` opens with a
"عرض المزيد" footer even when the underlying cursor is exhausted, until the next real page
lands. Reproduce this or fix it deliberately.

### 3.6 `purgeBlockedFromLoadedLists()`
Removes blocked phones from all five lists and re-emits all five states
(`WorkersStates`, `WorkersByRatingStates`, `UserGoodsStates`, asked services, ideas).
Emitting to unmounted pages costs nothing in Bloc.

On the API build (P-22d) it returns at once: the server leaves the people the caller
blocked out of C1, C7 and D1 for a caller who signs the request, no row carries a phone
to match, and a re-emit would draw a list being read again as an empty one. Instead
`_onServerListChanged` listens to `BlockedUsers.serverListChanged` — which moves when a
block or an unblock M2 or M3 took has answered (once per queue), when a sync brings a list
that differs from the device's, and on a sign-in — and reads again, from the first page
with its filters as they stand once any read still out has answered, each list it holds:
the directory (C1 by trade and city), the top-rated row (C1 by rating), the projects
board (D1) and the gallery (C7, with the home carousel's floor of three). Held is read
(with rows or none), still showing rows after a failed read, or being read; a directory
left is not held. Goods are not read again: that build still reads them from Firestore.

### 3.7 `setAvailabilityFromCubit(bool)`
`:1989-2012` — after a successful write it mirrors `isAvailable` onto **every loaded copy**
of that contractor in `workers` and `workersByRating` (`:2007-2009`), so the directory does
not keep showing a stale "غير متاح" badge.

### 3.8 Per-page local state

`_WorkersPageState`: `_location`, `_nameQuery`, `wasPaginating`,
`wasPaginatingAccordingToLocation`, `workers`, `_completed`, `_hasError`,
`_autoFillRounds`, plus 3 `TextEditingController`s and a `ScrollController`.

`WorkersByRatingPageState`: `wasPaginating`, `workersByRatiings`, `_completed`, `_hasError`.

`_EachWorkerPageState`: `eachWorker`, `projects`, `ideaPhotos`, `comments`, `reviews`,
`hire`, `hireProject`, `hasReviewedThisProject`, `hireChecked`, `currentUser`,
`_announcedContact`.
Dead fields, still present: `workerRate` (declared `:90`, read `:447`, **never assigned** —
always null), `openCommissionBar` (`:81`), and the unused methods `setWorkerRating` (`:1294`),
`buildCommissionRow` (`:1236`), `buildSliverAppBar` (`:1309`), `buildFirstSliverItems` (`:1341`).
`workers_page.dart:79` `paginateAccordingToServiceAndLocation()` and `:184` `setTheState()`
are likewise unreferenced. Do not port any of them.

---

## 4. Firestore reads and writes

`pageSize = 15` for both the directory and reviews
(`users_firestore.dart:88`, `reviews_firestore.dart:48`).

### 4.1 Cursor machinery — `_paginate` (`users_firestore.dart:134-164`)

One `_QueryCursor { DocumentSnapshot? lastDoc; bool exhausted; }` per **cursor key**, held
in `Map<String, _QueryCursor> _cursors`. Behaviour:

* `reset` → `cursor.reset()`;
* `cursor.exhausted` → return `QueryPage.end` (`[]`, `exhausted: true`) **with no query issued**;
* build query, `.limit(15)`, `.startAfterDocument(lastDoc)` if a cursor exists;
* empty result → `exhausted = true`, return `QueryPage.end`;
* otherwise `lastDoc = docs.last`, `exhausted = docs.length < 15`, return `QueryPage(docs, exhausted)`.

No `count()` aggregation anywhere — a short page already proves the end
(`users_firestore.dart:129-133`).

### 4.2 Directory query — `paginateAllWorkers` (`users_firestore.dart:232-278`)

Cursor key: `'workers|${sortByRating ? 'rating' : 'date'}|$service|$location'`.

**Date-ordered branch** (`byRating` falsy):
```
collection('users')
  .where('wasCustomer', isEqualTo: false)
  [.where('services', arrayContains: service)]     # only when service != null
  [.where('location', isEqualTo: location)]        # only when location != null
  .orderBy('date', descending: true)
  .limit(15)
  [.startAfterDocument(lastDoc)]
```

**Rating-ordered branch** (`byRating == true`) — note it ignores `service` and `location`:
```
collection('users')
  .where('wasCustomer', isEqualTo: false)
  .orderBy('ratingScore', descending: true)
  .limit(15)
  [.startAfterDocument(lastDoc)]
```
`ratingScore` is written only by `onReviewWritten` and **deleted** when a contractor's review
count reaches zero (`backend/functions/index.js:1845-1846`). Firestore's `orderBy` excludes documents
missing the field, so unrated accounts drop out for free — no `isNull` clause, no extra index
(`users_firestore.dart:255-260`, `backend/functions/index.js:1829-1835`).

**Composite indexes** (`firestore.indexes.json`, all COLLECTION scope on `users`):
* `wasCustomer ASC, date DESC, __name__ DESC`
* `wasCustomer ASC, location ASC, date DESC, __name__ DESC`
* `services CONTAINS, wasCustomer ASC, date DESC, __name__ DESC`
* `services CONTAINS, location ASC, wasCustomer ASC, date DESC, __name__ DESC`
* `wasCustomer ASC, ratingScore DESC, __name__ DESC`

A missing index fails these queries **silently and totally** — the screen renders empty
rather than erroring visibly. Guard for it on the web.

### 4.3 Ordering field `date`
`UserModel.date` is a `String`, written as `DateTime.now().toString()` at signup — ISO-ish,
so lexicographic descending == newest first. It is not a Firestore `Timestamp`.

### 4.4 Single contractor — `getEachWorkerData` (`users_firestore.dart:415-424`)
`doc('users/{phone}').get()`; throws `StateError('No user document found for $phone.')`
when the snapshot has no data. Wrapped by `UsersCubit.getEachWorkerDataFromCubit` (`:1743`)
with no error handling of its own.

### 4.5 Hire lookup
* `fetchHire` (`users_firestore.dart:1060-1070`) → `users/{customerPhone}/hires/{contractorPhone}`,
  one `get()`. Returns `null` on missing document or empty phones.
* `UsersCubit.loadHire` (`:1500-1513`) refuses when `me.isEmpty`, `contractorPhone.isEmpty`
  or `contractorPhone == me`, and swallows every exception to `null`.
* `fetchAskedService` (`users_firestore.dart:951-967`) → `users/{customerPhone}/askedServices/{serviceDate}`,
  used by `loadHireProject` (`user_cubit.dart:1668-1679`), also swallowing to `null`.

**Hire document shape** (`data/models/hire_record.dart`):
`{ contractorPhone, serviceDate, serviceDates: string[], contractorName, projectSummary, hiredAt }`.
`latestProject` = `serviceDate.trim()` if non-empty, else `serviceDates.last` or `''`.
`covers(projectDate)` = `serviceDates.contains(d)` when `serviceDates` is non-empty, else
`serviceDate == d`.

### 4.6 Reviews subcollection — `ReviewsFirestore` (`data/web_services/users_firestore/reviews_firestore.dart`)

Path: `users/{subjectPhone}/reviews/{reviewId}`, `reviewId = '{raterPhone}|{projectDate}'`
(`idFor`, `:58-62`). Identity comes from `Session.phone` — the **Firebase uid**, i.e.
`FirebaseAuth.instance.currentUser.uid`, which the `verifyOtp` callable mints as the phone
number — never from the `SharedPreferences` phone (`:36-40`).

* **read page**: `orderBy('date', descending: true).limit(15)`, optional
  `startAfterDocument`. Served by the automatic single-field index. Mapped with
  `RateModel.fromJson(doc.data(), id: doc.id)`.
* **create**: `doc(id).set(stored.toJson())` — a plain `set`, no transaction. Throws
  `StateError` if there is no session, or if `projectDate` is blank. Catches
  `FirebaseException` and rethrows `permission-denied` as `AlreadyReviewedException`
  (because `create` is only evaluated on an absent document).
* **hasReviewed**: `doc('{uid}|{projectDate}').get().exists` — one read, deliberately not a
  scan of the loaded page (which paginates).
* **reply**: `_reviews(uid).doc(reviewId).update({ reply: trimmed, replyDate: DateTime.now().toString() })`
  — written into the *replier's own* subtree, which is why it survives an owner-only ruleset.

**Wire shape written by `RateModel.toJson`** (`rate__model.dart:145-173`) — optional keys are
omitted entirely when empty:
```
{ rateAdderPhone, raterPhone, date, rate: number,
  subjectPhone?, raterName?, raterImageUrl?, body?, projectDate?,
  reply?, replyDate?, criteria?: { workmanship?, punctuality?, cleanliness?, priceAccuracy? } }
```
Both `rateAdderPhone` and `raterPhone` carry the same value; `raterPhone` is what the rules
check. On read, `rateAdderPhone` falls back through
`asNonEmptyString(e['raterPhone'], fallback: asString(e['rateAdderPhone']))`.

### 4.7 Legacy fallback on the profile
`loadReviews()` (`each_worker_page.dart:277-301`) fetches the subcollection page, then
compares it against the parsed legacy `assessments` array and takes **whichever source has
more** — with an extra rule: a **full** served page (`served.length >= 15`) always wins,
because on a profile with more legacy rows than one page the length comparison alone would
pick the frozen array forever (`:297-298`). Read failures fall back to the array silently.

### 4.8 Shortlist mirror — `FavouritesFirestore` (`collection: 'saved'`)
* read: `users/{ownerPhone}/saved` `.limit(200).get()`, returns `doc.id`s (the phones).
* save: `doc(phone).set({ savedAt: DateTime.now().toString() }, merge: true)`.
* unsave: `doc(phone).delete()`.
* `syncFromServer` is a **union**, never a replace (`saved_contractors.dart:72-87`), so an
  unsave on another device does not propagate here — a deliberate trade.

### 4.9 Notifications written from this area
`users/{recipientPhone}/notifications/{autoId}` via `NotificationsFirestore.create`
(`notifications_firestore.dart:248-277`), with `createdAt: FieldValue.serverTimestamp()`.
Two writes originate here: `contractorContacted` (call/WhatsApp tap) and `reviewReplied`.
Both are fire-and-forget through `NotificationsCubit.sendEvent`, which never throws
(it emits `NotificationsActionFailureState` instead).

### 4.10 Writes this area does **not** make
No client write to `commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`,
`ratingUpdatedAt`, `verificationStatus`, `verifiedAt`, `verificationNote`, or `hires`.
`UserModel.toJson` (`company_model.dart:161-193`) deliberately omits all of them — sending
`commulativeRating: null` used to fail account creation outright.
`addRating` / `replyToRating` were deleted from `UsersFirestore` (`:602-609`).

---

## 5. Cloud Function calls

### 5.1 Direct callables invoked from this area
**None.** `WorkersPage`, `WorkersByRatingPage`, `ContractorCard` and `EachWorkerPage` make
no `httpsCallable` call. `functions_api.dart` is used elsewhere (`deleteAccount`, `verifyOtp`,
Wathq verification).

### 5.2 Triggers this area depends on

**`onReviewWritten`** — `onDocumentWritten('users/{phone}/reviews/{reviewId}')`,
`backend/functions/index.js:1702-1939`.

* Early return when `before.get('rate') === after.get('rate')` on an update — so the
  contractor's reply costs no aggregation (`:1722`).
* Early return when the user document is gone (normal during `deleteAccount`), and again
  inside the transaction (`set(merge)` would resurrect a ghost row).
* Aggregation over `reviews.where('rate','>=',1).where('rate','<=',5)` with
  `AggregateField.count()` and `AggregateField.average('rate')` — both aggregates read the
  same filtered basis, deliberately (`:1747-1773`).
* Per-criterion averages over the newest `REVIEW_CRITERIA_SCAN_LIMIT = 500` reviews, paged
  at `REVIEW_CRITERIA_PAGE = 200`, ordered `date DESC`. A failed scan **omits** `criteriaAvg`
  from the merge rather than writing `{}` (`:1805-1817`).
* Writes, in one transaction, `set(merge)` onto `users/{phone}`:
  ```
  commulativeRating : count > 0 ? finiteAverage : 0
  ratingCount       : count
  ratingUpdatedAt   : new Date().toISOString()
  ratingScore       : count > 0 ? ratingScoreFor(avg, count) : FieldValue.delete()
  criteriaAvg       : {…}                        # omitted only when the scan threw
  ```
* `ratingScoreFor(avg, count) = (avg*count + 4.0*5) / (count + 5)` —
  `RATING_PRIOR_MEAN = 4.0`, `RATING_PRIOR_WEIGHT = 5` (`:1498`, `:1518`). Worked examples
  from the source comment: 1 review at 5.0 → 4.17; 1 at 3.0 → 3.83; 20 at 4.8 → 4.64.
* On a brand-new review only (`if (before || !after) return`), it `create()`s
  `users/{phone}/notifications/review|{reviewId}`:
  `{ type: 'newRating', title: 'تقييم جديد',
     body: '{raterName} قام بتقييمك بـ {rate.toFixed(1)} من 5', read: false,
     createdAt: serverTimestamp(), targetId: phone, targetType: 'worker', actorPhone: raterPhone }`.
  `create()` rather than `set()` so an Eventarc redelivery is refused (`err.code === 6` is
  treated as success). Skipped when `raterPhone` is missing, equals `phone`, or `rate` is
  not finite.

**`onApplicationApproved`** — writes `users/{customerPhone}/hires/{contractorPhone}` from
the approval, and removes the project again if the approval is withdrawn
(`backend/functions/index.js:1941+`, and `firestore.rules.next:455-458`). Under `firestore.rules.next`
this collection is `allow write: if false` to every client, because a client-written hire
would be a customer forging their own entitlement to review anyone.

**`onNotificationCreated`** — watches `users/{phone}/notifications` and fans the same title
and body out to registered devices, so a client never touches FCM
(`notifications_firestore.dart:239-242`).

### 5.3 Failure handling
There is no request/response shape to handle from this area — every dependency is a
background trigger. The observable failure modes are:
* aggregates stale by one review when the aggregation query throws (the trigger bails rather
  than writing a guessed number);
* `criteriaAvg` left at its previous value when the criteria scan throws;
* no inbox row / no push when `create()` fails for a reason other than ALREADY_EXISTS.

---

## 6. Validation rules and error states

### 6.1 Toasts (`shared.dart:100-116`)
`showAlertToast` = 4s, top, `Colors.redAccent` (`#FF5252`), 20px horizontal margin.
`showDoneToast` = 4s, top, `Colors.green` (`#4CAF50`), same margin.
Bare `showToast(...)` (the guest gate on the list rows) uses the plugin defaults.

### 6.2 Every user-visible string in this area

| context | string |
|---|---|
| directory app bar (fallback) | `المقاولون` |
| ratings app bar | `الأفضل تقييماً` |
| profile app bar | `ملف المقاول` |
| city chip, unset | `كل المناطق` |
| city sheet title / hint / empty | `اختر المدينة` / `ابحث عن مدينة` / `لا توجد نتائج` |
| city sheet reset row | `كل المناطق` |
| name search hint / clear tooltip | `ابحث باسم المقاول` / `مسح البحث` |
| card, unrated | `جديد` |
| card, unavailable | `غير متاح حاليًا` |
| card, company tooltip | `حساب منشأة` |
| card, jobs | `{n} عمل منجز` |
| footer, error | `تعذر تحميل المزيد من المقاولين` |
| footer, retry | `إعادة المحاولة` |
| footer, end | `لا يوجد مقاولون آخرون` |
| footer, load more | `عرض المزيد` |
| empty, name search | `لا يوجد مقاول بهذا الاسم في القائمة المحمّلة` / `جرّب اسمًا آخر، أو حمّل المزيد من المقاولين.` / `مسح البحث` |
| empty, no trade results | `لا يوجد مقاولون لهذه الخدمة حالياً` / `جرب خدمة أخرى، أو عد لاحقاً — يسجل مقاولون جدد باستمرار.` |
| empty, city-filtered | `لا يوجد مقاولون لهذه الخدمة في {city}. جرب اختيار كل المناطق.` / action `كل المناطق` |
| empty, ranking | `لا يوجد مقاولون مقيّمون بعد` / `بمجرد أن يقيّم العملاء المقاولين سيظهر هنا أفضلهم تقييماً.` |
| ranking load failure | `تعذر تحميل المقاولين` / `تحقق من اتصالك بالإنترنت ثم أعد المحاولة.` / `إعادة المحاولة` |
| carousel placeholder | `لا يوجد مقاولون لعرضهم حاليا` / action `تصفح الخدمات` |
| carousel, unrated | `لا يوجد تقييم بعد` |
| guest gate on a list row | `الرجاء تسجيل الدخول للوصول إلى هذه الصفحة` |
| guest gate on contact | `الرجاء تسجيل الدخول للتواصل مع المقاول` |
| guest gate opening a profile from the gallery | `الرجاء تسجيل الدخول لعرض ملف المقاول` |
| profile, no bio | `لم يضف المقاول نبذة عنه بعد` |
| profile, no services | `لا توجد خدمات مضافة` |
| profile, no reviews | `لا توجد تقييمات بعد` |
| profile, no portfolio | `لم يضف المقاول أعمالاً بعد` |
| profile stat labels | `التقييم` / `أعمال منجزة` / `سعر الساعة` |
| profile stat placeholders | `جديد` / `—` |
| review rule footer | `لا يمكن التقييم إلا لعميل قَبِل عرض هذا المقاول على مشروعه واكتمل تنفيذه، ومرة واحدة لكل مشروع.` |
| review action | `اكتب تقييمًا` |
| already reviewed | `قيّمت هذا المقاول` |
| awaiting completion | `يمكنك التقييم بعد تأكيد إنجاز المشروع` |
| composer refusals | `التقييم متاح للعملاء فقط` · `التقييم متاح بعد قبولك عرض هذا المقاول على أحد مشاريعك` · `سبق أن قيّمت هذا المقاول على هذا المشروع` · `التقييم متاح بعد تأكيد إنجاز المشروع من صفحة الطلب` |
| composer validation | `اختر عدد النجوم أولًا` · `برجاء الموافقة على الإقرار` · `التقييم أطول من 400 حرف` |
| review write failure / success | `تعذر إضافة التقييم، حاول مرة أخرى` / `شكرًا على تقييمك` |
| reply failure / success | `تعذر نشر الرد، حاول مرة أخرى` / `تم نشر ردك` |
| share failure | `تعذر فتح واتساب، تأكد من تثبيته` |
| call / WhatsApp failure | `تعذر فتح تطبيق الهاتف` / `تعذر فتح واتساب` |
| save toasts | `تمت الإضافة إلى المفضلة` / `تمت الإزالة من المفضلة` |
| save tooltips | `حفظ في المفضلة` / `إزالة من المفضلة` |
| verified badge tooltip | `موثق — تم التحقق من وثائق هذا المقاول` |
| verified badge label | `موثق` |
| response badge | `يرد عادةً {label}` (full) / `{label}` (compact) |
| response labels | `خلال ساعة` · `خلال {n} ساعات` · `خلال يوم` · `خلال يومين` · `خلال {n} أيام` |
| reputation badge | `لا يوجد تقييم بعد` / `{avg} · {n} تقييم` |
| review verified chip | `عن مشروع منفَّذ` |
| reply block heading | `رد المقاول` |
| reply action | `رد على التقييم` |
| profile app-bar tooltips | `مشاركة الملف` / `ادعُ للتقديم على مشروع` / `خيارات` |
| favourites empty | `لا يوجد مقاولون في المفضلة` / `اضغط على القلب في ملف أي مقاول لحفظه هنا والرجوع إليه لاحقًا.` |
| favourites load failure | `تعذر تحميل المفضلة، حاول مرة أخرى` |
| ~~recently-viewed heading / failure~~ | removed with the row (owner, 3 Nov 2026) |

### 6.3 Derived-value rules

* **Rating** (`ContractorCard._rating`, `EachWorkerPage._parsedRating`, `ratingOf`) — all
  three are byte-identical: prefer `commulativeRating` when non-null and `> 0`, clamped to
  0–5; else `double.tryParse(stars.trim())` when `> 0`, clamped; else `null`.
  `null` renders as `جديد` / `لا يوجد تقييم بعد` — never as `0.0`.
* **Rating count** — `ratingCountOf(user) = user.assessments.length`
  (`reputation_badge.dart:26`). Note this reads the **legacy array**, not `ratingCount`, so
  the carousel's `(n)` beside the stars can read 0 on a fully migrated profile while the
  profile heading says the right number. Verify before porting.
* **Company flag** — `_isCompany = worker.serial.trim().isNotEmpty`. Renders a
  `business_center_outlined` icon, explicitly *not* a checkmark (the comment at
  `contractor_card.dart:133-141` says the old `Icons.verified` here was a second fake trust
  badge that could show two checkmarks with only one meaning anything).
* **Verified** — `isVerified = verificationStatus == VerificationStatus.verified`.
  `pending` deliberately shows nothing to other people.
* **Availability** — `isAvailable` defaults to `true` on read
  (`asBool(e['isAvailable'], fallback: true)`), so every pre-flag account reads as available.
  The badge is drawn **only** when unavailable.
* **Response time** — `responseMinutes = quoteResponseMinutes / quoteResponses`, `null`
  when `quoteResponses < 3` or `quoteResponseMinutes <= 0`. `respondsFast` = `<= 480`
  minutes, which drives the green/grey split and the `bolt`/`schedule` icon.
  `responseLabel`: `< 90` → `خلال ساعة`; `< 1440` → `خلال {round(m/60)} ساعات`;
  else `d = round(m/1440)` → `خلال يوم` (1) / `خلال يومين` (2) / `خلال {d} أيام`.
* **Trades on a card** — `services.take(3)` plus `+{n}` when more; the carousel card shows
  only `trades.first` plus `+{n}`, and the unavailable pill outranks the trades entirely.
* **Arabic folding** — `normalizeArabic` (`data/arabic_text.dart:13-45`) strips tatweel
  (U+0640) and all harakat U+064B–U+0652, then folds
  `أ إ آ ٱ ء → ا`, `ة → ه`, `ى → ي`, `ئ → ي`, `ؤ → و`, and trims. Applied to **both sides**
  of the name search and the trade search. Not applied by the city picker's search.

---

## 7. Animations and transitions

Every animation routes through `AppMotion` (`styles/motion.dart:13-48`) and degrades to a
static frame under `MediaQuery.disableAnimationsOf(context)` — i.e. `prefers-reduced-motion`.

| token | value |
|---|---|
| `fast` | 140 ms |
| `medium` | 260 ms |
| `slow` | 340 ms |
| `deliberate` | 520 ms |
| `shimmer` | 1250 ms |
| `stagger` | 55 ms |
| `maxStaggerIndex` | 6 |
| `enter` | `Curves.easeOutCubic` → `cubic-bezier(0.215,0.61,0.355,1)` |
| `exit` | `Curves.easeInCubic` → `cubic-bezier(0.55,0.055,0.675,0.19)` |
| `emphasized` | `Cubic(0.2,0,0,1)` → `cubic-bezier(0.2,0,0,1)` |
| `pop` | `Curves.easeOutBack` → `cubic-bezier(0.175,0.885,0.32,1.275)` |

| what | trigger | duration | curve | property |
|---|---|---|---|---|
| `EntranceAnimation` (ratings rows, profile sections, carousel cards) | first build of the item | `260 + min(index,6)*55` ms, with `curve: Interval(delay/total, 1, curve: easeOutCubic)` | easeOutCubic after the interval | `opacity 0→1` **and** `translate`: vertical lists move `(1-v)*14px` on Y; carousels move `(1-v)*(-18px)` on X in RTL (`+18` in LTR) |
| `PressableCard` (every contractor card and tile) | pointer down / up / cancel | 140 ms | easeOutCubic | `scale 1→0.97` (0.95 for the browse grid tile, 0.98 for the gallery banner, 0.94 for the "الكل" chip) **and** `opacity 1→0.92` |
| `SkeletonBox` shimmer | mounted while loading | 1250 ms, repeating | linear (`AnimationController.repeat`) | a `ShaderMask` linear gradient `transparent → rgba(255,255,255,0.65) → transparent`, stops at `clamp(t-0.3)`, `clamp(t)`, `clamp(t+0.3)` where `t = 2*controller.value - 1`; the gradient runs `Alignment(1,-0.3) → Alignment(-1,0.3)` in RTL (mirrored in LTR). Base fill: `MyStyles.c1` at 45% alpha, radius 16px (0 inside `RemoteImage`) |
| `ShimmerScope` | wraps a skeleton screen | — | — | shares one controller so all boxes sweep in phase; a lone box drives its own |
| `AnimatedCount` (the three profile stats) | first build | `deliberate` = 520 ms | easeOutCubic | tween `0 → value`, formatted by the caller (`toStringAsFixed(1)` for the rating, `0` for jobs) |
| `AppEmptyState._Disc` | first build | 520 ms | easeOutBack | `scale 0→1` with the opacity clamped to `[0,1]` (easeOutBack overshoots past 1) |
| `AppEmptyState` title / message / action | first build | `520 + 60/110/160` ms | `Interval(delay/total, 1, easeOutCubic)` | `opacity 0→1`, `translateY (1-v)*12px` |
| `RemoteImage` frame swap | image decode completes asynchronously | 260 ms | easeOutCubic in | `AnimatedSwitcher` between the skeleton and the image. Short-circuits when `wasSynchronouslyLoaded` (a cache hit) so a cached carousel does not flicker on rebuild |
| Page push (Android + web) | `Navigator.push` | 340 ms in, 260 ms out | `emphasized`, reverse `exit` | incoming page `translateX (1-v) * 40 * -sign` and `opacity 0→1`; outgoing page `translateX -v*40*0.6*sign` and `opacity 1→0.65`. `sign = +1` in RTL. Under reduced motion it degrades to a plain cross-fade. iOS keeps `CupertinoPageTransitionsBuilder` for the edge-swipe gesture |
| `AppModalRoute` (filters/pickers) | push | 340 ms | emphasized | slide from `Offset(0, 0.06)` + fade |
| Home tab switch | tab tap | 260 ms | — | `AnimationController` fade over an `IndexedStack` |

The `SkeletonList` used by `WorkersPage` is 5 rows, `92.h` tall, `16.w`/`8.h` padding,
`10.h` gaps, `NeverScrollableScrollPhysics`.
`SkeletonCarousel` (used by the rated carousel while loading) is 4 items at the carousel's
own height/width with `12.w` gaps.

---

## 8. Authorisation

### 8.1 Who can see what

* **The whole directory is public.** `firestore.rules:283-284` — `match /users/{phone} { allow read: if true; }`.
  The same is true in `firestore.rules.next`. Guests browse trades, cities, cards and
  profiles with no account.
* **Reviews are public** — `firestore.rules.next:476-477`, `match /reviews/{reviewId} { allow read: if true }`.
* **`hires` visibility differs between the two rulesets.** Deployed: `allow read: if true`
  (`firestore.rules:335`). Next: `allow read: if isOwner(phone) || isOwner(contractorPhone)`
  (`firestore.rules.next:456`) — restricted because it is the one collection whose contents
  say who paid whom.
* **`saved` is world-readable** in both (`firestore.rules:353`).

### 8.2 What the client gates

| gate | who passes | what it blocks |
|---|---|---|
| `isGuestUser` (global bool, `main.dart:36`) | signed-in users | opening a profile from a list row or the rated carousel; the call and WhatsApp buttons; opening a profile from the idea gallery |
| `canAssess` | signed-in, `wasCustomer == true`, not viewing self | the invite-to-bid app-bar action; the review composer |
| `canReview` | `canAssess` + a hire + a `latestProject` + not already reviewed + not in progress | the "اكتب تقييمًا" button |
| `isViewingSelf` | the profile's owner | the save-to-favourites heart is hidden; the reply-to-review button is shown only here; `notifyContacted` is suppressed |
| `ModerationMenu._isMine` | `authorPhone == userPhone` | the report/block menu hides itself entirely |
| `Moderators.contains(phone)` (`data.dart:531-537`) | `+966559020008`, `+966539783865` | not used in this area — moderator powers are the reports queue and sponsored ads |

**Guests can still**: browse every list, read every profile, share a profile to WhatsApp,
and save contractors to the device-local shortlist.

### 8.3 What the database enforces

Deployed `firestore.rules` (`:283-320`):
* `create` requires `looksLikePhone(phone)`, `request.resource.data.phone == phone`,
  `serverOwnedOnCreate('verificationStatus','unverified')`, `serverOwnedOnCreate('verifiedAt','')`,
  `serverOwnedOnCreate('verificationNote','')`, `isBool('isAvailable')`,
  `isString('name',120)`, `isString('location',60)`, `isString('imageUrl',800)`,
  `isString('aboutMe',2000)`, `respondsStatsBounded()`.
* `update` additionally requires the phone to be unchanged, `serverOwnedOnUpdate` on the
  three verification fields, and `assessmentsNeverShrink()`.
* `delete: if true` — one document at a time.

`firestore.rules.next` (`:461-530`) tightens reviews into a real invariant:
* `create` requires a session, `request.auth.uid != phone`,
  `reviewId == request.auth.uid + '|' + projectDate` (`reviewIdIsMine`),
  `projectDateOk()` (string, 1–40 chars, **no `/`**),
  `raterPhone == request.auth.uid`, `subjectPhone == phone`,
  `rate is number && rate >= 1 && rate <= 5`,
  `isString('date',40)`, `isString('body',400)`, `isString('raterName',120)`,
  `isString('raterImageUrl',800)`, `criteria is map && size <= 8`,
  **no** `reply` / `replyDate` in the payload, and `hiredTogether(phone)`.
* `update` is `isOwner(phone)` only, forbidden when `reply` already exists, and confined to
  `['reply','replyDate']` with `reply` a 1–300-char string.
* `delete: if false` — reviews are permanent for everyone including the account owner;
  moderation and account deletion go through the Admin SDK.
* `hires` is `allow write: if false` for every client.
* The `reviewId` construction is what makes "one review per project" a database fact rather
  than a button's opinion: `create` is only evaluated when the document is absent, so a
  second review at the same id is an `update`, which the update rule refuses.

### 8.4 Session identity
`Session.phone` is `FirebaseAuth.instance.currentUser?.uid`, and the uid **is** the phone
number, minted by the `verifyOtp` callable after a WhatsApp code matched a server-side
peppered hash (`session.dart:15-19, 41`). `UsersCubit.phone` prefers `Session.phone` and
falls back to the `SharedPreferences` phone (`user_cubit.dart:72-76`) — they differ exactly
when a session expired, and every rule checks `request.auth.uid`, so the wrong one produces
a button that does nothing rather than an error.

---

## 9. Edge cases, races and guards

1. **Per-query-shape cursors.** Cursor state used to be instance fields shared by every
   screen, so the directory and the ranking trampled each other and produced skipped or
   duplicated pages — a billed read each (`users_firestore.dart:13-31`). One `_QueryCursor`
   per `cursorKey` fixes it. The gallery deliberately uses a *different* key
   (`'ideas|…'`) for the *same* query so the two feeds do not consume each other's pages.
2. **Family-wide mutual exclusion.** `_inFlight` is keyed by family (`'workers'`), not by
   filter key, because every filter appends into one shared list. Keyed by filter, a filter
   flip while page 2 of the old filter was in flight let the old response `addAll` into the
   freshly cleared list and render under the new filter's label
   (`user_cubit.dart:111-118`). `_awaitInFlight` **loops** rather than awaiting once,
   because two callers can be parked on the same completer.
3. **Freshness cache vs pull-to-refresh.** `reset != true` is load-bearing in the guard at
   `user_cubit.dart:324`/`:366`. Without it a refresh of an already-loaded list satisfied the
   guard and re-emitted the cached page, so the gesture spun and changed nothing until the
   5-minute TTL lapsed.
4. **A failure is never cached.** `catch` removes the key from `_loadedAt`
   (`:350`, `:388`), so the next attempt hits the network.
5. **Empty is a result.** The guard is deliberately *not* conditioned on `list.isNotEmpty`
   — re-querying a genuinely empty result on every visit billed a read to relearn the same
   thing (`:222-224`).
6. **Terminal-flag mirroring.** Both list pages mirror `completed` and `error` locally so
   the scroll listener stops re-requesting an exhausted or failed list. Without them every
   scroll tick past the end refetched the same finished page
   (`workers_page.dart:97-99`, `workers_by_ratings_oage.dart:37-41`).
7. **`_onScroll` must stay synchronous.** An `async` body could resume after the controller
   was disposed and then touch `.position`, which throws (`workers_page.dart:114-117`).
8. **Scroll lookahead is one viewport, not a flat 500px.** The old constant was tuned when a
   page held 3–4 rows; at `pageSize = 15` it fired long before the user was near the end and
   pre-bought pages nobody scrolled to (`workers_page.dart:127-129`).
9. **Auto-fill can walk the collection.** The name filter runs over loaded pages, so a fetch
   of 15 can leave one or two matches on screen. `_autoFillIfStarved` fetches more while
   `visible.length < 7`, capped at 3 rounds per needle so a search with no match anywhere
   cannot walk the whole collection unattended. **It is called from `build`**, deferring the
   actual load to `addPostFrameCallback` because calling the cubit mid-build would emit a
   state into the tree being built (`workers_page.dart:81-118`).
10. **The empty state only replaces the list when the list is genuinely finished.** While
    more pages may exist the `ListView` stays mounted so its footer — and the "عرض المزيد"
    fallback — remains reachable: an empty list has nothing to scroll, so the scroll listener
    can never fire (`workers_page.dart:232-237`).
11. **`WorkersLoadingStates` is not a `WorkersStates`.** `buildWhen` filters it out, so the
    directory's builder does not rerun on it; the skeleton is shown only when the *current*
    state at mount time is not a `WorkersStates`.
12. **`emitWorkersByRatingStates()` hard-codes `completed: false`** (§3.5) — a cosmetic race
    where an exhausted list briefly offers "عرض المزيد".
13. **The ranking page's cold-start fetch.** It used to lean entirely on the home screen
    having fetched the list at launch; when that failed (an offline blip) the page opened onto
    `'لا يوجد مقاولون مقيّمون بعد'` — a false claim about the marketplace — with no fetch and
    no reachable retry. One page read now buys the truth
    (`workers_by_ratings_oage.dart:81-90`).
14. **Rated customers used to leak into the ranking.** The `wasCustomer` clause was dropped
    from the rating-ordered query at some point and restored; the dead composite index is
    the fossil (`users_firestore.dart:244-252`).
15. **`ratingScore` returns nothing until the migration's aggregates phase has run**
    (`users_firestore.dart:259-260`, `REVIEWS_MIGRATION.md`). Handle an empty ranking as a
    normal state, not a fault.
16. **`hireChecked` prevents a flash.** The review action renders `null` until the hire
    lookup answers, so a button cannot appear and vanish half a second later.
17. **"Cannot check" never takes away a right.** `hireAwaitingCompletion` is true only for an
    explicit `inProgress`; a legacy project, a deleted project and an unreadable project all
    pass the gate (`each_worker_page.dart:133-141`, `user_cubit.dart:1668-1679`).
18. **`hasReviewed` must not be answered from the loaded page.** Reviews paginate, so a
    customer's own earlier review can be off-page and the button would offer a review the
    database then refuses (`each_worker_page.dart:147-150`).
19. **`AlreadyReviewedException`.** A `permission-denied` on `create` is indistinguishable at
    the SDK level from "you may not review this person"; the exception is thrown only when the
    caller held a hire, which is what tells the two apart
    (`reviews_firestore.dart:6-18, 99-104`).
20. **Reply ids must be the read id.** Migrated rows are `{rater}|legacy-{date}` and duplicate
    pairs are `…|2`, `…|3` — a derived id would `not-found`, which is not even the error the UI
    watches for (`rate__model.dart:76-93`).
21. **`_announcedContact` scopes the lead to a page instance.** Tapping call and then WhatsApp
    in the same visit is one lead; returning days later genuinely is a new approach, so it is
    deliberately not persisted (`each_worker_page.dart:221-228`).
22. **`currentUser` is populated asynchronously** and can still be null for a signed-in user
    who taps fast, which is why it is nullable and re-read in `build` (`:83-87, 375`).
23. **`loadHire` runs for contractors too**, not only customers, because `currentUserModel`
    arrives async and is routinely null in `initState` — one wasted read keeps the gate off a
    race (`:166-171`).
24. **The profile never re-reads its contractor.** `EachWorkerPage` renders `widget.worker`
    as handed in. Opened from the directory, the ranking or the home carousel, that model can
    be up to 5 minutes stale (the cubit TTL) or older if the list was cached.
25. **`purgeBlockedFromLoadedLists` exists because filtering only happens at map time.** The
    pagination methods drop blocked authors as they map documents, which covers anything
    fetched *after* a block — not the far more likely case of blocking from a card you are
    looking at right now and finding that person still in the feed you came back to
    (the method's own comment says so). On the API build neither runs: the server filters,
    and the lists held are read again when the list moves (§3.6).
26. **`RecentlyViewedStore.record` was never called, and the row is gone.** It always rendered
    `SizedBox.shrink()`; the owner chose to drop it (3 Nov 2026), and API-ONLY (f4894927) removed the
    row and its store from the app. Nothing to build on the web.
27. **`ratingCountOf` reads `assessments.length`, not `ratingCount`** (§6.3) — a live
    inconsistency with the profile heading on migrated accounts.
28. **`whatsapp://` URIs are app-scheme only.** They work on a phone and do nothing in a
    desktop browser (§10).
29. **A shortlist sync is a union.** An unsave on another device does not propagate; losing an
    entry is judged the worse failure (`saved_contractors.dart:66-71`).
30. **The city list is append-only.** Accounts store one of these strings verbatim and every
    filter compares by equality, so removing or respelling an entry silently orphans every
    document that carries it (`data.dart:1-11`). The same rule applies to `jobs`
    (`data.dart:444-447`), and `serviceIcon` looks up on the **trimmed** label because
    `' نقل عفش'` has a leading space (`service_icons.dart:9-13`).
31. **A missing composite index empties a screen silently** — the same failure shape that
    already took a whole tab of this app down (`users_firestore.dart:318-320`).
32. **`SaveContractorButton` renders nothing for an empty phone** (`:34`), which is the guard
    against a half-parsed model.
33. **`SavedContractorsPage` swallows per-phone read failures** and skips blocked authors, so
    a deleted account silently disappears from the shortlist rather than rendering an empty card.

---

## 10. Web conversion notes

### 10.1 No browser equivalent

* **`tel:` and `whatsapp://`.** `tel:` works on mobile browsers and is a no-op on most
  desktops. `whatsapp://send?phone=…&text=…` is an app scheme with no desktop handler.
  Replace with `https://wa.me/{phone-without-plus}?text={encoded}` — which opens WhatsApp Web
  on desktop and the app on mobile — and keep `tel:` behind a device check. The share flow
  (`whatsapp://send?text=…`, no recipient) has no direct https equivalent; use
  `navigator.share({ text })` where available and fall back to
  `https://wa.me/?text={encoded}` plus a copy-to-clipboard button.
  `openExternalUri`'s "attempt, then report the failure" contract cannot be reproduced —
  a browser cannot tell you whether a scheme was handled — so the
  `تعذر فتح واتساب` / `تعذر فتح تطبيق الهاتف` toasts have no trigger and should be dropped
  rather than faked.
* **`notifyContacted` fires from inside `openExternal`.** In the browser, write the
  notification on click *before* opening the link, and accept that "opened the dialler" is
  now "clicked the button" — the copy already claims no more than that
  (`notification_events.dart:159-163`).
* **`SharedPreferences`** backs three things here: the shortlist (`savedContractors`), the
  block list (`blockedPhones`) and the invite flags (`invited|{date}|{phone}`). A fourth, the
  recently-viewed list (`recentlyViewedWorkers`), went with its row (owner, 3 Nov 2026; API-ONLY
  f4894927). Map to `localStorage` — same semantics
  (per-device, survives reload, not shared across devices), same union-on-sync rule.
* **`flutter_styled_toast`** — the four-second top-anchored red/green toasts. Any toast
  library will do; keep the position (top), the duration (4000 ms) and the two colours.
* **`showModalBottomSheet`** — the city picker, the review composer, the reply sheet and the
  invite sheet. On mobile web, keep them as bottom sheets; on desktop, a centred dialog is
  the honest equivalent. All four are `isScrollControlled` with a transparent barrier
  background and a 20–22px top radius, and all four lift themselves by
  `MediaQuery.viewInsets.bottom` for the keyboard — which the browser handles itself.
* **`MediaQuery.disableAnimationsOf`** → `@media (prefers-reduced-motion: reduce)`. Every
  animation in §7 must have a static fallback; this is not optional, it is the existing
  contract.
* **Firebase Storage image ladder.** `RemoteImage` derives sibling URLs by rewriting the
  object name (`images/t2_x.webp` → `images/t2_x_s.webp` / `_m.webp`) and dropping the
  download token, relying on `storage.rules` granting `allow read: if true` on `images/`
  (`image_variants.dart:52-76`). That string rewriting ports directly to a `<picture>` /
  `srcset`: `small` = 240px short edge, `medium` = 480px, `full` = 1280px, and
  `ImageVariants.bestFor(w,h)` picks the smallest rung whose `shortEdge >= max(w,h)` in
  **device pixels** (multiply CSS px by `devicePixelRatio`). The progressive
  preview — paint the rung below while the full size downloads — maps to a low-quality
  placeholder. **Storage needs a CORS rule for the deployed origin** before any of this works.
* **Push notifications.** FCM in a browser needs a service worker and a VAPID key. The
  `targetType: 'worker'` deep link (`push_service.dart:414`) becomes a URL —
  `/contractor/{phone}` — which is strictly better than the current
  `loadTargetWorker` → `Navigator.push` dance.

### 10.2 Changes forced by the platform

* **Deep-linkable state.** Every filter in this area is ephemeral Flutter state. On the web
  they must live in the URL: `/contractors/{trade}?city={city}&q={name}` for the directory,
  `/contractors/top-rated`, `/contractor/{phone}`. The city picker's `'الكل'` sentinel maps
  to an absent `city` param, not to `city=الكل`.
* **`EachWorkerPage` takes a model, not an id.** A web route can only take the phone, so the
  page must fetch `users/{phone}` itself. This is a **strict improvement** (edge case 24) but
  it changes the loading shape: the profile now has a real loading state and a real
  not-found state, neither of which exists in the Flutter version. Copy for not-found already
  exists elsewhere: `'لم يعد هذا الحساب متاحا'` (`idea_photo_page.dart:88`).
* **Server rendering vs. the public read rule.** `users` is world-readable, so the directory
  and profiles can be rendered on the server (Firebase Admin SDK or the REST API) for SEO —
  which is most of the point of a website for a contractor directory. Reviews are public too.
  `hires` must **not** be rendered server-side under `firestore.rules.next`, where it is
  restricted to the two parties.
* **Infinite scroll → pagination or a "load more" button.** The `IntersectionObserver`
  equivalent of the one-viewport lookahead is straightforward, but SEO wants crawlable
  `?page=` URLs. Firestore cursors are not stable page numbers — `startAfterDocument` needs
  the actual snapshot. Either keep `startAfter([date, __name__])` field values in the URL, or
  accept "load more". Do not silently change the ordering to something numerable.
* **Client-side name search does not survive.** `_applyNameQuery` filters loaded pages
  because Firestore has no substring search, and the auto-fill loop (up to 3 extra pages of
  15) is a workaround for it. On the web this is the moment to add a real search index
  (Algolia/Typesense/a Cloud Function) — but if you keep the Flutter behaviour, keep the
  empty-state copy honest: `'لا يوجد مقاول بهذا الاسم في القائمة المحمّلة'` says
  *in the loaded list*, deliberately.
* **The 5-minute in-memory TTL** (`UsersCubit.cacheTtl`) is a Flutter singleton that outlives
  page pushes. In Next.js the natural equivalents are React Query / SWR `staleTime: 300_000`
  or `revalidate: 300` on a server component. Note that the Flutter cache is per-session and
  never persisted, so a hard reload starts cold — match that unless you want it faster.
* **`flutter_screenutil` against a 400×800 phone design.** On a desktop viewport the app
  renders as a stretched phone (see `webapp/_README.keep.md`). The web build should stop
  scaling and start laying out: the directory becomes a responsive grid (1 column ≤ 640px,
  2 ≤ 1024px, 3 above), the profile becomes a two-column layout (header/about/services in a
  sticky left rail, reviews and portfolio in the main column), the fixed bottom contact bar
  becomes a sticky sidebar CTA above 1024px and stays a fixed bottom bar below it. Keep the
  px values in §1–§7 as the *mobile* values.
* **The rated carousel's horizontal `ListView`** becomes an `overflow-x: auto` scroller with
  scroll-snap. Keep the "next card peeks in" width relationship (170px card in a viewport
  where more than one and less than two fit) — that peek is what tells the user it scrolls.
* **`Tooltip`** on the company icon and the verified badge → `title` attribute or a real
  tooltip component; on touch there is no hover, so surface the same text as an
  `aria-label` at minimum.
* **`IndexedStack` tab persistence.** The home shell keeps every visited tab alive so scroll
  position and loaded pages survive a tab switch. In Next.js, either keep the lists in a
  client-side cache keyed by route or accept a refetch — the 5-minute TTL makes the refetch
  free most of the time.

### 10.3 Must be rebuilt differently

* **Dead code must not be ported.** `workerRate`, `setWorkerRating`, `buildCommissionRow`,
  `buildSliverAppBar`, `buildFirstSliverItems`, `openCommissionBar`,
  `paginateAccordingToServiceAndLocation`, `WorkersPage.setTheState`. See §3.8.
* **`RecentlyViewedStore.record` needs a call site or the row needs deleting** (edge case 26).
  On the web, record on profile mount into `localStorage`.
* **`ratingCountOf` should read `ratingCount ?? assessments.length`**, matching
  `UserModel.reviewCount`, or the carousel's `(n)` will keep contradicting the profile
  heading (edge case 27).
* **`_servicesCard` reverses its chips** while `ContractorCard._services` does not (§2 step 5).
  In CSS both are just `direction: rtl` with natural order; render them the same and drop the
  reversal.
* **`emitWorkersByRatingStates()`'s hard-coded `completed: false`** — carry the real
  `_completedFor(_ratingsKey)` through instead (§3.5).
* **RTL mirroring.** Flutter's `PositionedDirectional(end:)`, `AlignmentDirectional`,
  `BorderDirectional(start:)` and the auto-mirrored `Icons.chevron_right` /
  `Icons.arrow_forward_ios` all map to CSS logical properties (`inset-inline-end`,
  `border-inline-start`, `margin-inline-*`) under `dir="rtl"`. Do not hard-code `left`/`right`.
  Icons that Material mirrors automatically must be mirrored explicitly
  (`transform: scaleX(-1)`) or swapped for their opposite glyph.
* **Numbers inside Arabic text carry `textDirection: TextDirection.ltr`** in several places
  (the rank badge, the `+N` overflow, the star average, the criterion score, the review date).
  In HTML wrap them in `<bdi>` or `<span dir="ltr">` — otherwise "4.6" beside Arabic can
  reorder.
* **`AnimatedBuilder` on a `ChangeNotifier` singleton** (`SavedContractors`) → a React context
  or a Zustand/Jotai store, so every heart on the page flips together. Keep the invariant:
  persist and notify **first**, mirror to Firestore **after**, and never let a failed mirror
  undo the local save.
* **Auth.** `Session.phone` is a Firebase custom-token session whose uid is the phone number.
  Phone sign-in in a browser needs reCAPTCHA configured and the deployed domain added to
  Firebase Auth's authorised domains — but note this app does **not** use Firebase phone auth:
  it uses a WhatsApp OTP verified by the `verifyOtp` callable, which then mints a custom token.
  That flow ports to the browser unchanged.
* **`isGuestUser` is a mutable global** (`main.dart:36`). On the web, derive it from the auth
  state, and remember that guests are a first-class audience here: they browse, they read
  profiles, they share, and they save to the local shortlist.
