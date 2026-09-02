# Goods marketplace — behavioural specification

Reverse-engineered from the production Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`.
Every statement below is traceable to source; anything not verified is listed in
§ Open questions at the end of § 10.

The app is **Arabic, RTL, single-locale**. `MaterialApp` declares
`locale: const Locale('ar')` and `supportedLocales: [Locale('ar')]`
(`lib/main.dart:194-196`), so `Directionality.of(context)` is `rtl` app-wide.
Layout is written in *logical* order (start = right).

Sizing uses `flutter_screenutil` with `designSize: Size(400, 800)`
(`lib/main.dart:149`). `.w` scales by width ratio, `.h` by height ratio, `.r`
by the smaller of the two. On the web rebuild, treat the design as a 400 × 800
logical canvas: numbers below are given as written (`118.w`, `300.h`, …) and,
where useful, as their design-width pixel value.

Brand palette (`lib/styles/my_style.dart`):

| Token | Value | Hex |
| --- | --- | --- |
| `MyStyles.c1` (tint) | `rgb(187, 222, 192)` | `#BBDEC0` |
| `MyStyles.c2` (accent / brand green) | `rgb(48, 101, 67)` | `#306543` |
| `AppTheme.surface`, `AppTheme.card` | `Colors.white` | `#FFFFFF` |
| `AppTheme.border` | `Colors.grey.shade300` | `#E0E0E0` |
| `AppTheme.divider` | `Colors.black12` | `rgba(0,0,0,0.12)` |
| `AppTheme.textPrimary` | `Colors.black87` | `rgba(0,0,0,0.87)` |
| `AppTheme.textSecondary` | `Colors.black54` | `rgba(0,0,0,0.54)` |
| `AppTheme.textFaint` | `Colors.black38` | `rgba(0,0,0,0.38)` |
| Sold badge text / icon | `Color(0xFFB07A05)` | `#B07A05` |
| Sold badge background | `Color(0x14B07A05)` | `#B07A05` at 8% alpha |
| Saved-heart filled | `Color(0xFFD1435B)` | `#D1435B` |
| `goodInterest` notification accent | `Color(0xFFC1612B)` | `#C1612B` |

`AppTheme.cardDecoration` (`lib/styles/app_theme.dart:58-64`): white fill,
`BorderRadius.circular(16.r)`, `1px` border `rgba(0,0,0,0.07)`, and a two-stop
shadow — `0 1px 2px rgba(0,0,0,0.05)` plus `0 5px 14px rgba(0,0,0,0.07)`.
`AppTheme.outlinedCard` is the same radius and fill with a `AppTheme.border`
hairline and **no** shadow.

---

## 1. Screens and entry points

### 1.1 `GoodsPage` — «جميع المعروضات» (the public marketplace feed)

`lib/ui/pages/goodes_page.dart`. A `StatefulWidget` with **no AppBar**; the
whole body is inside `SafeArea` and the heading is drawn by hand.

Pushed from exactly three places, always wrapped in the existing `UsersCubit`
so the pushed route shares the same list and cursor:

| Entry point | Code |
| --- | --- |
| Browse tab shortcut card «معرض المنتجات» | `lib/ui/pages/browse_page.dart:148` → `_push(const GoodsPage())`, and `_push` wraps in `BlocProvider.value` (`browse_page.dart:67-74`) |
| Home feed section header «معرض المنتجات» → "see more" | `lib/ui/widgets/home/home_feed.dart:185` |
| — | (no deep link, no bottom-nav tab of its own) |

Chrome, top to bottom (`goodes_page.dart:156-485`), inside a
`Container(width: 400.w, height: 800.h, color: Colors.white)`:

1. Heading row, `padding: fromLTRB(16.w, 14.h, 16.w, 6.h)` — a `3.w × 18.h`
   accent bar in `AppTheme.accent`, 8.w, «جميع المعروضات» in
   `AppTheme.sectionTitle` (16.r bold, accent), then a `Spacer`.
2. Equipment row — 10.w, the label «هل تبحث عن معدات ثقيلة للتأجير ؟»
   (13.r bold, `Colors.black`, `fontFamily: ''` i.e. the platform default),
   the `Switch` in a `SizedBox(height: 30.h)`, and a `20 × 20` spinner while
   `wasLargeEquipmentFiltering`.
3. City row — 10.w, the city pill, 10.w, and a `20 × 20` spinner while
   `wasLocationFiltering`.
4. `_searchField()`, padding `fromLTRB(14.w, 6.h, 14.w, 2.h)`.
5. `_sortBar()`, same padding, hidden while `goods2.length < 2`.
6. `AppEmptyState` when `_sorted.isEmpty` (a sibling, not a replacement).
7. `Expanded(ListView.builder(...))` — `AlwaysScrollableScrollPhysics`,
   `primary: false`, `padding: horizontal 14.w`,
   `itemCount: _sorted.length + 1`, `12.h` bottom gap under each card, and the
   `ListEndFooter` as the last item.

### 1.2 `FullGoodPage` — one listing in full

`lib/ui/pages/full_good_page.dart`. A `StatelessWidget`, **no AppBar**; back /
share / moderation controls float on the photo. Reached from:

| Entry point | Code |
| --- | --- |
| Tapping a `GoodCard` in the feed | `goodes_page.dart:315-320` |
| Tapping a `GoodCard` in the home carousel | `lib/ui/widgets/home/goods_carousel.dart:82-84` |
| Tapping a `goodInterest` notification in the inbox | `lib/ui/pages/notifications_page.dart:167-169` |

It is constructed from a `GoodModel` the caller already holds — **no read on
open** — except the notification path, which spends exactly one document read
first (§ 4.6).

### 1.3 `MyGoodsPage` — «منتجاتي» (the seller's own listings)

`lib/ui/pages/my_goods_page.dart`. Has an AppBar (`AppTheme.appBar(context,
'منتجاتي')`), wraps its whole body in `Directionality(textDirection: rtl)`, and
sits on `AppTheme.surface`. One entry point: the profile tab tile «منتجاتي /
أدر منتجاتك وضع علامة مباع» (`lib/ui/pages/profile_page.dart:410-421`), hidden
entirely for guests (`if (!isGuestUser)`).

### 1.4 `_AddGoodSheet` — «إضافه سلعة للبيع» (create)

`lib/ui/widgets/profile/profile_sheets.dart:1127-1301`, opened by
`showAddGoodSheet` (`profile_sheets.dart:163-172`) as a
`showModalBottomSheet(isScrollControlled: true, backgroundColor: transparent)`
(`openProfileSheet`, `lib/ui/widgets/profile/profile_shell.dart:742-753`).
One entry point: profile tile «إضافه سلعة للبيع / أضف سلعة أو معدات للتأجير»
(`profile_page.dart:423-428` → `_openAddGood`, `profile_page.dart:778-793`).
The tile is shown to everyone including guests, but `_openAddGood` bounces
guests with a toast (§ 8).

### 1.5 `GoodsCarousel` — home feed row «معرض المنتجات»

`lib/ui/widgets/home/goods_carousel.dart`. A horizontal `ListView.separated`
of `GoodCard`s at `width: 260.w`, `height: 138.w`, `separator: 12.w`, padding
`horizontal: 16.w`. `buildWhen: (previous, current) => current is
UserGoodsStates`. Renders `states.goods` **unsorted and unfiltered** — it does
*not* go through `sortGoods`, unlike the feed page.

### 1.6 `GoodCard` anatomy

`lib/ui/widgets/good_card.dart`. Shared by the feed and the carousel; the feed
gives it full width, the carousel `260.w`.

* Root: `PressableCard` (§ 7, A3) wrapping a `Container` with
  `clipBehavior: antiAlias`, `AppTheme.cardDecoration`, and a **fixed
  `height: 138.w`** (see § 9, G-16).
* A `Row(crossAxisAlignment: start)`:
  * left/leading: `SizedBox(118.w × 138.w)` holding a `RemoteImage`
    (`BoxFit.cover` by default, placeholder `Colors.grey.shade200` —
    deliberately neutral, not the page green);
  * `Expanded` with `padding: symmetric(horizontal: 12.w, vertical: 10.w)`
    (`.w` on both axes) and a `Column(crossAxisAlignment: start,
    mainAxisAlignment: spaceBetween)`:
    1. a `Row`: the name (`Expanded`, 14.r bold black87, right/RTL,
       `maxLines: 2`, ellipsis) → the «مباع» pill **only when sold**
       (5.w gap, `padding 6.w × 2.h`, radius 20.r, `#14B07A05` fill, 9.r bold
       `#B07A05`) → `SaveGoodButton(size: 17.r)` → the caller's optional
       `trailing` (unused: the feed's delete ✕ is a `Positioned` in the row's
       own `Stack`, not this slot);
    2. `SizedBox(6.w)`, the price line (§ 6.4), `SizedBox(6.w)`;
    3. a `Row(mainAxisAlignment: start)`: `person_outline` 13.r `black38`,
       4.w, `good.user` (`Flexible`, 11.r `black54`, `maxLines: 1`, ellipsis,
       right/RTL); then, when `location` is non-empty, 10.w,
       `place_outlined` 13.r `black38`, 3.w, the city (11.r `black54`, RTL).

The card shows **no phone number and no contact button** — that is deliberate,
so sellers' numbers stay off an infinitely scrollable list
(`good_card.dart:11-18`).

### 1.7 Surfaces that touch goods but are not screens

* `SaveGoodButton` (`lib/ui/widgets/request/save_good_button.dart`) — the heart
  on every `GoodCard`. There is **no screen anywhere in the app that lists
  saved goods** (verified: `grep -rn "SavedGoods" lib/` yields only
  `main.dart`, `otp_page.dart` and `save_good_button.dart`; `saved_contractors_page.dart`
  and `saved_requests_page.dart` exist, a saved-goods page does not).
* `ModerationMenu` (report / block) on `FullGoodPage`.
* `reports_admin_page.dart` shows reports of kind `سلعة` but deliberately does
  not delete content — "Every reported surface already carries the moderator's
  delete control in place" (`reports_admin_page.dart:23-24`).

---

## 2. User journeys (numbered, step by step, including every branch)

### Journey 1 — Browsing the marketplace feed

1. User opens Browse tab or the home feed and taps «معرض المنتجات».
   `GoodsPage` is pushed inside the shared `UsersCubit`.
2. `initState` (`goodes_page.dart:126-132`):
   a. registers `_onScroll` on a `ScrollController`;
   b. grabs `usersCubit` from the provider;
   c. calls `usersCubit.emitWorkerGoodsStates()`, which **re-emits whatever is
      already in memory** — `UserGoodsStates(goods: goods, completed: false)`
      — with **no Firestore read**. The page never issues a paginate call from
      `initState`.
3. First build:
   * If the current cubit state is a `UserGoodsStates` → render the list.
   * Otherwise → render the full-screen loading placeholder: a `400.w × 800.h`
     box filled `MyStyles.c1` (`#BBDEC0`) containing a `40 × 40`
     `CircularProgressIndicator` in `MyStyles.c2` (`goodes_page.dart:489-505`).
     Because step 2c emits synchronously, this branch is normally skipped on
     first paint; it re-appears if another screen's state is emitted later
     (§ 9, race G-1).
4. `_autoFillIfStarved(_sorted.length)` runs **inside `build`**
   (`goodes_page.dart:155`). If fewer than `_minVisibleRows = 7` rows are
   visible, and no fetch is in flight, and the list is neither `completed` nor
   in error, and fewer than `_maxAutoFillRounds = 3` auto-fills have been spent
   on the current shortfall, it schedules `_loadMore()` in a post-frame
   callback. **This is what bootstraps an empty page** — a user who reaches
   the marketplace without the home feed having preloaded gets page 1 here.
5. Each auto-fill round increments `_autoFillRounds`. It resets to 0 when
   `visibleCount >= 7`, when the search query changes, and when the user taps
   «عرض المزيد» in the footer.
6. Scrolling: `_onScroll` fires on every scroll event and returns early unless
   `position.pixels >= position.maxScrollExtent - position.viewportDimension`
   — i.e. one viewport of lookahead (`goodes_page.dart:104-107`). It then
   calls `_loadMore()`.
7. `_loadMore({reset})` is guarded by the plain field `wasPaginating`, set true
   before and false in a `finally` (`goodes_page.dart:112-124`). It calls
   `usersCubit.paginateAllGoods(wasLargeEquipment: wasLargeEquipments,
   location: dropDownValue, reset: reset)`.
8. On each emit the builder assigns `goods2 = states.goods`,
   `_completed = states.completed`, `_hasError = states.error != null`.

### Journey 2 — Filtering by heavy equipment («هل تبحث عن معدات ثقيلة للتأجير ؟»)

1. Row label «هل تبحث عن معدات ثقيلة للتأجير ؟» (13.r, bold, black) followed by
   a Material `Switch` with `activeThumbColor: MyStyles.c2`, inside a
   `SizedBox(height: 30.h)`.
2. `onChanged(val)` (`goodes_page.dart:203-225`):
   a. `wasLargeEquipmentFiltering = true; wasLargeEquipments = val; setState`
      → a `20 × 20` `CircularProgressIndicator` in `MyStyles.c2` appears beside
      the switch;
   b. `await usersCubit.paginateAllGoods(wasLargeEquipment: val, location:
      dropDownValue, reset: true)`;
   c. `if (!mounted) return;` — the page can be popped mid-flight;
   d. `wasLargeEquipmentFiltering = false; setState`;
   e. if the controller still has clients, `scrollController.animateTo(
      minScrollExtent, duration: 300 ms, curve: Curves.easeOut)`.
3. **The switch is not a tri-state.** `paginateAllGoods` normalises
   `wasLargeEquipment == false` to `null` (`user_cubit.dart:205-206`), so OFF
   means "no filter", not "only non-equipment". A non-null value always
   filters on `true` (`users_firestore.dart:333-337`).

### Journey 3 — Filtering by city

1. The city control is a custom `InkWell` pill (`buildDropdownButtonCities`,
   `goodes_page.dart:609-643`): `padding 14.w × 9.h`, radius `12.r`.
   * No filter: fill `Colors.grey.shade100`, border `AppTheme.border`, label
     «كل المناطق».
   * Filtered: fill `AppTheme.tint` (`#BBDEC0`), border `AppTheme.accent`,
     label = the city name.
   * Contents in logical order: `place_outlined` icon (15.r, accent), 4.w gap,
     label (13.r bold accent), 4.w gap, `keyboard_arrow_down` (18.r accent).
   * `onTap` is `null` while `wasLocationFiltering` — the pill is inert during
     a filter fetch.
2. Tap opens `showCityPicker(context, selected: dropDownValue ?? 'الكل',
   includeAll: true)` (`lib/ui/widgets/city_picker.dart:21-31`) — a
   scroll-controlled bottom sheet, height `560.h + bottom safe-area`, white,
   `22.r` top corners, with:
   * a `40.w × 4.h` grab handle (`grey.shade300`, radius 4.r);
   * the title «اختر المدينة» (17.r bold, black87);
   * a search box, `46.h`, `grey.shade100`, radius 12.r, hint «ابحث عن مدينة»,
     substring match (raw `contains`, **not** normalised — unlike the goods
     search);
   * a `ListView.separated` of `AllCities.cities` with `'الكل'` removed and, when
     `includeAll`, re-pinned to the top and rendered as «كل المناطق» with a
     `public` icon; selected rows get a check and bold accent text;
   * empty result → «لا توجد نتائج».
3. `_pickCity` (`goodes_page.dart:645-671`):
   a. `if (picked == null || !mounted) return;`
   b. `setState`: `dropDownValue = picked == 'الكل' ? null : picked;
      wasLocationFiltering = true; _completed = false; _hasError = false;`
   c. `await usersCubit.paginateAllGoods(reset: true, location: dropDownValue,
      wasLargeEquipment: wasLargeEquipments)`
   d. `if (!mounted) return; setState(() => wasLocationFiltering = false);`
   e. `scrollController.jumpTo(minScrollExtent)` (no animation — unlike the
      equipment switch).
4. `AllCities.cities` (`lib/data.dart:12+`) is **append-only**: entry 0 is the
   sentinel `'الكل'`, entries 1–13 are the launch regions (two with historical
   tatweel spellings: `'مكـة المكرمة'`, `'الجـوف'`), then every city grouped by
   region. Filters compare by exact equality, so respelling an entry orphans
   every document carrying it.

### Journey 4 — Searching loaded listings

1. `_searchField()` (`goodes_page.dart:530-571`): a `TextField`,
   `textAlign: right`, 13.r, `isDense`, white fill, `10.r` radius,
   `AppTheme.border` outline both enabled and default, hint
   «ابحث في المنتجات المحمّلة» (12.r, `textFaint`), leading `search` icon
   (18.r, accent). When the query is non-empty a trailing `IconButton` appears
   with tooltip «مسح البحث» and a 16.r `close` icon in `textFaint`.
2. `onChanged` sets `_query` and resets `_autoFillRounds = 0` — a new needle
   gets a fresh fetch budget of 3 auto-fill rounds.
3. Matching is **entirely client-side over already-fetched pages** and runs
   through `GoodPrice.matchesQuery` (`good_model.dart:88-99`): the query and
   each of `name`, `comment`, `location` are folded with `normalizeArabic`, then
   `contains`. An empty/whitespace query matches everything.
   `normalizeArabic` (`lib/data/arabic_text.dart`) strips tatweel `U+0640`,
   strips harakat `U+064B..U+0652` (shadda included), and folds
   أ/إ/آ/ٱ→ا, ة→ه, ى→ي, ئ→ي, ؤ→و, ء→ا. So «حفاره» finds «حفارة».
4. Because the search shrinks the loaded pages, the auto-fill loop (§ Journey 1
   step 4) keeps fetching more pages while fewer than 7 rows survive, up to 3
   rounds; then it stops and the footer offers «عرض المزيد» to re-arm it.

### Journey 5 — Sorting

1. `_sortBar()` (`goodes_page.dart:573-607`) is **hidden entirely while
   `goods2.length < 2`** — note it tests the raw loaded list, not the filtered
   one.
2. Three `ChoiceChip`s in a horizontal scroller, each with
   `padding: EdgeInsets.only(left: 8.w)`, `showCheckmark: false`,
   `side: BorderSide.none`, `backgroundColor: AppTheme.tint`,
   `selectedColor: AppTheme.accent`, label 11.r bold, white when selected and
   `AppTheme.accent` otherwise. Labels come from `GoodSort.label`
   (`good_model.dart:110-124`): «الأحدث» / «الأقل سعرًا» / «الأعلى سعرًا».
3. `onSelected` is a pure `setState` — no fetch, no query change.
4. `sortGoods(list, sort)` (`good_model.dart:136-160`) copies the list and
   sorts by, in order:
   a. **availability first** — `isAvailable == false` sinks below every
      available listing, in *all three* sorts;
   b. for the two price sorts, listings with **no numeric price sink below**
      those that have one (`pa == null ? 1 : -1`), then ascending
      (`cheapest`) or descending (`dearest`) by `numericPrice`;
   c. tie-break, and the whole of `newest`: `b.date.compareTo(a.date)` — a
      **lexicographic string compare** of `DateTime.now().toString()` values,
      which is order-preserving for that format and cannot throw.
5. `numericPrice` is `parseLoosePrice(price)`
   (`lib/data/models/json_parsing.dart:105-144`): folds Arabic-Indic `٠-٩`
   (`U+0660..U+0669`) and Eastern Arabic `۰-۹` (`U+06F0..U+06F9`) to ASCII,
   `U+066B`→`.`, `U+066C` and `'`→`,`; takes the **first** `\d+(?:[.,]\d+)*`
   match (so a range sorts by its lower bound); treats `^\d{1,3}(?:,\d{3})+`
   as thousands and any other comma as a decimal comma; treats
   `^\d{1,3}(?:\.\d{3})+$` as European thousands and rejects other multi-dot
   strings; returns `null` for non-finite or `<= 0`.

### Journey 6 — Opening a listing

1. Tap on a `GoodCard` → `Navigator.push(MaterialPageRoute(builder: (ctx) =>
   FullGoodPage(good: _sorted[idx])))`. Note the route is a bare
   `MaterialPageRoute`, so the app-wide `AppPageTransitionsBuilder` supplies
   the transition on Android and Cupertino's does on iOS (§ 7).
2. `FullGoodPage` layout, top to bottom:
   a. `_header` — a `Stack` `300.h` tall over a `400.w`-wide `RemoteImage`
      (`fit: BoxFit.cover`, placeholder `Colors.grey.shade300`); a
      `96.h` top scrim `linear-gradient(rgba(0,0,0,0.32) → transparent)` inside
      an `IgnorePointer`; a back button (`CircleAvatar` r=20.r,
      `rgba(0,0,0,0.45)`, white `arrow_back` 22.r) at `top: 10.h, start: 12.w`;
      a share button (same disc, `share_outlined` 18.r) at
      `top: 14.h, end: 60.w`; a `ModerationMenu` inside a `CircleAvatar`
      **r = 24.r** (a `PopupMenuButton` carries a 48 pt minimum tap target) at
      `top: 10.h, end: 8.w`; and, when `wasLargeEquipment`, a pill at
      `top: 58.h, end: 14.w` reading «متاح للتأجير» — `MyStyles.c2` fill,
      radius 20.r, white bold 12.r.
   b. `FadeSlideIn(_titleAndPrice())` — a card in `AppTheme.cardDecoration`,
      `margin 14.w` horizontal, `padding 16.r`, translated **up by 22.h** with
      `Matrix4.translationValues(0, -22.h, 0)` so it rides over the photo. It
      holds the name (18.r bold black87, right-aligned, RTL) and the price.
   c. `FadeSlideIn(delay: 80 ms, _detailsCard())` — a second
      `AppTheme.cardDecoration` card, `Transform.translate(offset: (0, -10.h))`
      to close the gap the paint-only shift above leaves in layout. Header row:
      a `6.r`-padded tinted square (`AppTheme.tint` at 55% alpha, radius 9.r)
      holding `info_outline` 15.r accent, 8.w gap, «التفاصيل» 14.r bold.
      Then `14.h`, then fact rows.
3. `_price()` (`full_good_page.dart:244-274`) uses **strict** `double.tryParse`
   on the trimmed string. If it is `null` or `<= 0` it renders
   «السعر عند الطلب» (14.r, `black45`). Otherwise: the raw string at 26.r bold
   `MyStyles.c2`, a 4.w gap, and « ريال سعودي» at 13.r `MyStyles.c2`.
4. Fact rows (`_detailRow`, icon 17.r `black38`, 6.w, label 13.r `black45`,
   10.w, value expanded 14.r black87 right-aligned RTL `maxLines: 2` ellipsis,
   `bottom: 10.h`):
   * `person_outline` «البائع» → `good.user` (always shown);
   * `place_outlined` «المكان» → `good.location` (only when non-empty);
   * `event_outlined` «التاريخ» → `good.date.substring(0, 16)` when the string
     is ≥ 16 chars, else the whole string — i.e. `YYYY-MM-DD HH:MM`.
5. If `good.comment.trim()` is non-empty: a `Divider(height: 22.h,
   color: AppTheme.divider)`, then the label «وصف البائع» (12.r bold,
   `textSecondary`, right/RTL), 6.h, then the description (14.r black87,
   `height: 1.6`, right/RTL).
   **In practice every listing created by the current app has
   `comment == 'comment'`** — the add sheet hard-codes it
   (`profile_sheets.dart:1213`), so this block always renders with the literal
   string `comment`.
6. `_GoodContactBar` is appended below the scroll area **only when
   `!isGuestUser`** (`full_good_page.dart:58`). A guest sees the page with no
   contact bar at all.

### Journey 7 — Contacting the seller

1. The bar (`full_good_page.dart:478-567`) is a white `Container` with
   `padding: (14.w, 10.h, 14.w, 10.h + bottom safe-area)` and a single shadow
   `0 -2px 8px rgba(0,0,0,0.08)`.
2. **If `good.isAvailable == false`** it shows `_soldNotice` instead of the
   buttons: `remove_shopping_cart_outlined` 20.r in `#FFB07A05`, 10.w, the
   sentence «تم بيع هذا المنتج ولم يعد متاحًا» (13.r bold, `#B07A05`,
   right-aligned), and a `TextButton` «تصفح غيره» (13.r, `MyStyles.c2`) that
   calls `Navigator.maybePop()`.
3. Otherwise two equal-width `48.h` buttons separated by `10.w`:
   * «اتصال» — `OutlinedButton.icon`, `phone` 18.r `MyStyles.c2`, label 14.r
     bold `MyStyles.c2`, border `MyStyles.c2`, radius 12.r. Opens
     `Uri.parse('tel:${good.phone}')`. Failure toast:
     «تعذر فتح تطبيق الهاتف على هذا الجهاز».
   * «واتساب» — `ElevatedButton.icon`, `elevation: 0`, background
     `MyStyles.c2`, `chat` 18.r white, label 14.r bold white, radius 12.r.
     Opens `whatsAppUri(phone: good.phone, message: 'مرحبا، أتواصل معك بخصوص
     ${good.name} عبر منصة مقاولون')`. Failure toast:
     «تعذر فتح الواتساب على هذا الجهاز».
4. Both go through `_contact(uri, failureMessage)`, which calls
   `_announceInterest()` **first** and then `openExternalUri`
   (`full_good_page.dart:441-444`). The notification write is fire-and-forget —
   the dialler must not wait on Firestore.
5. `_announceInterest()` (`full_good_page.dart:417-438`) is a no-op when any of:
   * `_announced` is already true — **once per page visit**, so tapping call
     then WhatsApp pings the seller once;
   * `isGuestUser`;
   * `usersCubit.currentUserModel == null`;
   * `good.phone.isEmpty`;
   * `good.phone == me.phone` — a seller browsing their own listing is not a
     lead.
   Otherwise it sets `_announced = true` and calls
   `NotificationsCubit.sendEvent(recipientPhone: good.phone, event:
   NotificationEvents.goodInterest(...))` (§ 4.5).
6. `openExternalUri` (`lib/shared.dart:23-36`) calls `launchUrl(uri,
   mode: LaunchMode.externalApplication)` in a try/catch and, on failure and
   only if `context.mounted`, shows `showAlertToast(failureMessage, context)`.
   It deliberately does **not** consult `canLaunchUrl` first.

### Journey 8 — Sharing a listing

1. The floating share disc calls `_share(context)`
   (`full_good_page.dart:185-204`).
2. Message lines, joined with `\n`:
   ```
   معروض من تطبيق مقاولون:
   <blank line>
   <good.name>
   السعر: <price.trim()> ريال        (only if price.trim() is non-empty)
   المنطقة: <location.trim()>        (only if non-empty and != 'الكل')
   للتواصل: <phone.trim()>            (only if non-empty)
   ```
3. Opened with `whatsAppShareUri(message:)` — `whatsapp://send?text=<encoded>`
   with **no recipient**, so WhatsApp opens its own contact picker
   (`lib/shared.dart:60-64`). Failure toast:
   «تعذر فتح واتساب، تأكد من تثبيته».
4. Composed from the model alone: no read, no write.

### Journey 9 — Saving / un-saving a listing (the heart)

1. `SaveGoodButton` renders `SizedBox.shrink()` when `good.phone.isEmpty ||
   good.date.isEmpty`.
2. Id = `SavedGoods.idFor(ownerPhone: good.phone, date: good.date)` =
   `'{phone}|{date}'` (`lib/logic/favourites/saved_contractors.dart:183-184`).
   A listing's date is unique only inside its own seller's subcollection, hence
   the composite id.
3. The button is an `AnimatedBuilder` on the `SavedGoods` singleton
   (`ChangeNotifier`), so every copy of the card on screen updates at once.
   Icon `favorite` / `favorite_border` at `size ?? 20.r` (the card passes
   `17.r`), coloured `#D1435B` when saved, otherwise `Colors.white70` on dark
   or `AppTheme.textFaint` on light. Tooltip: «إزالة من المفضلة» /
   «حفظ في المفضلة». `visualDensity: compact`, `padding: zero`,
   `constraints: minWidth/minHeight = dimension * 2`.
4. `onPressed` → `SavedGoods.instance.toggle(id, ownerPhone: isGuestUser ? '' :
   (userPhone ?? ''))`, then a `SnackBar` for 2 s with «تمت الإضافة إلى
   المفضلة» or «تمت الإزالة من المفضلة», `textAlign: right`.
5. `SavedIdStore` (`saved_contractors.dart:26-151`) is **local-first**:
   `SharedPreferences` key `savedGoods`, mutated and `notifyListeners()`
   *before* the remote mirror, and a failed mirror is logged and swallowed.
   `contains()` is synchronous by design.
6. Works for guests (`ownerPhone: ''` skips the mirror entirely).
7. `syncFromServer` is a **union, never a replace** — an unsave on another
   device does not propagate.

### Journey 10 — Creating a listing

1. Profile → «إضافه سلعة للبيع». `_openAddGood` (`profile_page.dart:778-793`):
   * if `_user == null || isGuestUser` → `_requireSignIn()` → alert toast
     «سجل الدخول لاستخدام حسابك»; nothing opens.
   * otherwise `showAddGoodSheet(context, cubit: usersCubit, user: user)`.
2. Sheet chrome (`ProfileSheet`, `profile_shell.dart:637+`): white, top corners
   `22.r`, padding `(16.w, 10.h, 16.w, 18.h)`, keyboard-aware via
   `MediaQuery.viewInsetsOf(context).bottom`, a `42.w × 4.h` grab handle at
   `rgba(0,0,0,0.15)`, then a heading row — a `7.r`-padded `MyStyles.c1` square
   (radius 10.r) holding the icon `Icons.sell` 18.r in `MyStyles.c2`, 8.w, and
   the title «إضافه سلعة للبيع» (15.r, `MyStyles.c2`).
3. Body, in order (`profile_sheets.dart:1238-1298`):
   a. `ProfileErrorBanner` when `error != null` — full-width, `bottom: 10.h`,
      `padding 10.w × 8.h`, fill `rgba(255,0,0,0.08)`, border
      `rgba(255,0,0,0.35)`, radius 10.r, message 12.r `red.shade700`
      right/RTL with a trailing `error_outline` 18.r.
   b. Name field — `CustomField`, `height: 46.h`, `maxLength: 100`
      (`_Limits.goodName`), hint «إسم السلعة هنا بأختصار...»; RTL,
      right-aligned, 17.r text, white fill, `3.r` radius, counter suppressed
      because it is single-line.
   c. `SizedBox(height: 10.h)`.
   d. Price field — `CustomField`, `height: 46.h`,
      `keyType: TextInputType.numberWithOptions(decimal: true)`,
      `inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))]`,
      `maxLength: 9` (`_Limits.price`), hint «سعر السلعه».
   e. `SizedBox(height: 12.h)`.
   f. `ProfileImagePicker` (`profile_shell.dart:756-826`): a `40.h`
      `OutlinedButton` (`MyStyles.c2` border, radius 10.r) labelled
      «أرفق صوره للسلعه» — or «تغيير الصورة» once a URL exists — with a
      trailing `add_a_photo` 16.r, showing an `18.r` spinner while busy; and a
      `46.r` square preview (`ClipRRect` radius 10.r) whose fallback icon is
      `Icons.sell_outlined`.
   g. `SizedBox(height: 8.h)`.
   h. A `Row(mainAxisAlignment: end)` with a `Switch`
      (`activeThumbColor: MyStyles.c2`, disabled while `busy`), 8.w, and the
      label «هل السلعة هي معدات ثقيلة للتأجير ؟» (12.r, black87, right/RTL).
   i. `SizedBox(height: 14.h)`.
   j. `ProfileActionButton(text: 'إضافه ...', icon:
      Icons.add_business_outlined, busy: busy, onTap: _save)` — `38.h`,
      background `MyStyles.c2`, disabled background at 60% alpha, radius 10.r,
      label 12.r white with a trailing 16.r icon in `white70`; shows an
      `18.r` white spinner while busy.
4. `_pickImage()` (`profile_sheets.dart:1154-1180`):
   a. `setState(uploadingImage = true; error = null)`;
   b. `ImagePicker().pickImage(source: ImageSource.gallery)`;
   c. if the user cancelled (`xFile == null`) it silently falls through to
      `uploadingImage = false` and keeps any previous URL;
   d. otherwise `cubit.uploadImage(File(xFile.path), xFile.path.split('/').last)`
      — the *name* argument is ignored by the uploader (§ 4.7);
   e. any throw → `uploadingImage = false; error = 'تعذر رفع الصورة, برجاء
      المحاولة مرة أخرى'` and return;
   f. `if (!mounted) return;` before both assignments.
5. `_save()` (`profile_sheets.dart:1182-1231`), in exact order:
   a. **`imageUrl.isEmpty || name.trim().isEmpty`** → error
      «يجب إضافه صوره للسلعه وعدم ترك أي الحقول فارغه»; return.
   b. `_priceError(priceController.text)` → if non-null, error
      `'سعر السلعة: $goodPriceError'`. `_priceError`
      (`profile_sheets.dart:79-86`) returns «الحقل مطلوب» when empty,
      «أدخل رقماً صحيحاً» when `double.tryParse` fails, and
      «يجب أن يكون الرقم أكبر من صفر» when `<= 0`.
   c. `ContentFilter.rejectionReason(name.trim())` → if non-null, error is that
      message; return. (**Only the name is filtered** — there is no description
      field to filter, and the price cannot contain letters.)
   d. `setState(busy = true; error = null)`.
   e. Build the model:
      ```dart
      GoodModel(
        wasLargeEquipment: wasLargeEquipment,
        location: widget.user.location,   // the seller's own city, not chosen here
        name: nameController.text.trim(),
        date: DateTime.now().toString(),  // also the document id
        phone: widget.user.phone,
        comment: 'comment',               // hard-coded literal
        user: widget.user.name,
        price: priceController.text.trim(),
        imagesUrl: imageUrl,
      )   // isAvailable defaults to true
      ```
   f. `await cubit.addNewGoodFromCubit2(goodModel, context)`; any throw →
      `busy = false; error = 'تعذر إتمام العملية, برجاء المحاولة مرة أخرى'`
      and the sheet stays open.
   g. `if (!mounted) return; Navigator.pop(true)`.
6. `addNewGoodFromCubit2` (`user_cubit.dart:1747-1755`):
   a. writes the document (§ 4.3);
   b. `goods.add(goodModel)` and re-sorts the **whole in-memory public feed**
      by `date` descending;
   c. `if (context.mounted) showDoneToast('تم إضافة منتج جديد', context)`;
   d. `emit(UserGoodsStates(goods: goods, completed: false))`.
   Note (c) fires *before* the sheet pops, so the toast appears over the sheet.
7. Back in `profile_page._openAddGood`, `if (!mounted || !added) return;` then
   `await maybeShowCommissionPledge(context, user: user, force: true)`
   (`lib/ui/widgets/home/home_dialogs.dart:17-30`). `force: true` bypasses the
   `showAgain` SharedPreferences flag, so **the pledge dialog is shown on every
   successful listing creation** — but only to contractors
   (`if (user == null || user.wasCustomer) return`). It is a
   `barrierDismissible: false` `PopScope(canPop: false)` dialog with a
   mandatory checkbox; pressing «إستخدام التطبيق» without ticking shows the
   alert toast «برجاء الموافقة علي قسم المعاهدة ». On dismissal it writes
   `showAgain = false`.

### Journey 11 — Marking a listing sold / relisting it («منتجاتي»)

1. Profile → «منتجاتي» pushes `MyGoodsPage` inside
   `BlocProvider<UsersCubit>.value` (`profile_page.dart:415-420`).
2. `initState`: registers `_onScroll`, then `_loadMore(reset: true)` — so this
   screen **always re-reads page 1 on open** (`my_goods_page.dart:39-45`).
3. `_loadMore({reset})` sets `_paginating` and calls `setState` around the
   await (unlike `GoodsPage`), so the footer spinner is really visible here.
4. `BlocBuilder` uses `buildWhen: (previous, current) => current is MyGoods`.
   Default data is `_usersCubit.myGoods`; a `MyGoods` state overrides `goods`,
   `_completed`, `_error`.
5. Empty state, shown only when `goods.isEmpty && !_paginating && _completed &&
   _error == null` (`my_goods_page.dart:116-142`): a centred column, padding
   `24.r` — `Icons.sell_outlined` 46.r in `textFaint`, 12.h, «لم تضف أي منتج
   بعد» in `AppTheme.title` (16.r bold `textPrimary`), 8.h, and «أضف سلعة أو
   معدات للتأجير من صفحة حسابي، وستظهر هنا لإدارتها.» in `AppTheme.caption`
   (12.r `textSecondary`) with `height: 1.7`. All centre-aligned.
6. Otherwise a `ListView.separated`, padding `(16.w, 16.h, 16.w, 24.h)`,
   separator `10.h`, `itemCount: goods.length + 1` with a `ListEndFooter` last.
7. Each row (`_row`, `my_goods_page.dart:172-256`) is an
   `AppTheme.outlinedCard` with `padding: 13.r`:
   * top row — a «مباع» pill **only when `!isAvailable`**
     (`padding 8.w × 3.h`, radius 20.r, fill `#14B07A05`, text 10.r bold
     `#B07A05`), then `Spacer`, then the name (`AppTheme.title` at 14.r,
     `maxLines: 1`, ellipsis, `textAlign: end`);
   * 6.h, then the price: `good.price` or, when it trims to empty,
     «السعر غير محدد» — 13.r bold `AppTheme.accent`, right/RTL;
   * 10.h, then a `38.h` `OutlinedButton.icon` (border `AppTheme.border`,
     radius 10.r) whose label is «وضع علامة مباع» when available and
     «إعادة العرض للبيع» when sold (12.r `AppTheme.accent`), with icon
     `check_circle_outline` / `refresh` at 16.r accent. While this row is busy
     (`_busyDate == good.date`) the icon is replaced by a `14.r`
     `CircularProgressIndicator(strokeWidth: 2)` and `onPressed` is `null`.
8. `_toggle(good)` (`my_goods_page.dart:79-95`):
   a. `setState(_busyDate = good.date)` — busy is tracked **by `date`**, so
      exactly one row spins;
   b. `await cubit.setGoodAvailabilityFromCubit(good: good, isAvailable:
      !good.isAvailable)`;
   c. `if (!mounted) return; setState(_busyDate = null);`
   d. on failure → alert toast «تعذر تحديث حالة المنتج، حاول مرة أخرى» and
      return;
   e. on success → done toast, reading the **already-mutated** flag:
      `good.isAvailable ? 'تم عرض المنتج للبيع مرة أخرى' : 'تم وضع علامة مباع'`.
9. `setGoodAvailabilityFromCubit` (`user_cubit.dart:1898-1926`):
   * returns `false` immediately when `phone.isEmpty || good.phone != phone`
     — a client-side ownership gate;
   * returns `true` without any write when the flag already equals the target;
   * writes (§ 4.4), returning `false` on any throw **before** mutating
     anything;
   * on success mutates `good.isAvailable` and mirrors onto **every copy in
     both `goods` and `myGoods`** matched on `phone` *and* `date`;
   * emits `MyGoods(myGoods, _completedFor('myGoods'))` **and**
     `emitWorkerGoodsStates()` (`UserGoodsStates(goods, completed: false)`), so
     the public feed behind it updates without refetching.

### Journey 12 — Deleting a listing (owner or moderator)

1. The ✕ appears **only in `GoodsPage`**, positioned `top: 5.h, left: 15.w`
   inside the row's `Stack`, as an `InkWell` wrapping `Icons.close` at 25.r in
   `Colors.red` (`goodes_page.dart:323-479`). It is drawn when:
   ```dart
   if (!isGuestUser)
     if (_sorted[idx].phone == usersCubit.phone || Moderators.contains(userPhone))
   ```
   `Moderators.phones` = `['+966559020008', '+966539783865']`
   (`lib/data.dart:530-538`).
2. On tap it **pins the target first**: `final GoodModel target = _sorted[idx];`
   — because auto-fill pagination can append and the price sort can reorder
   `_sorted` while the sheet is open, so `_sorted[idx]` at confirm time can
   resolve to a different listing (`goodes_page.dart:331-338`).
3. `showModalBottomSheet` with `backgroundColor: Colors.white54.withValues(alpha: 0)`
   (i.e. transparent), containing a `Colors.black54` container with top corners
   `20.r`, `height: 170.h + bottom safe-area`, `clipBehavior:
   antiAliasWithSaveLayer`:
   * 40.h spacer, the question «هل تريد مسح السلعة ؟» (15.r white), 20.h,
   * a centred row of two `ElevatedButton`s both with background `MyStyles.c2`,
     separated by `50.w`: «نعم» (white label) and «لا» (default `textsmall`,
     i.e. white).
4. «نعم» → `await usersCubit.deleteGood(target)`, then
   `if (!mounted || !context.mounted) return;` (both lifetimes checked), then
   `Navigator.pop()`, then on failure `showAlertToast('تعذر حذف المنتج، حاول
   مرة أخرى', context)`.
5. `deleteGood` (`user_cubit.dart:2144-2155`) deletes the document (§ 4.4),
   removes every local row matching `phone` **and** `date`, emits
   `UserGoodsStates(goods, completed: false)`, and returns `true`; on throw it
   logs and returns `false` with the list untouched.
   It deliberately does **not** paginate afterwards.
   It does **not** touch `myGoods` — a delete performed from the public feed
   leaves the stale row in «منتجاتي» until that screen's next open (which is a
   `reset: true`, so it self-heals).

### Journey 13 — Reporting / blocking a seller

1. `ModerationMenu` on `FullGoodPage` with `authorPhone: good.phone`,
   `authorName: good.user`, `kind: ReportedContentKind.good`,
   `contentId: good.date`, `contentSummary: '${good.name} — ${good.comment}'`,
   `onBlocked: () => Navigator.maybePop()` (`full_good_page.dart:147-154`).
2. It renders `SizedBox.shrink()` when `authorPhone.isEmpty` or
   `authorPhone == userPhone` — no report-your-own-listing.
3. `PopupMenuButton` (icon `more_vert` 22.r white, tooltip «خيارات») with two
   items: «الإبلاغ عن سلعة» (`flag_outlined` 18.r black87 — the label comes
   from `ReportedContentKind.good.label == 'سلعة'`) and «حظر هذا الحساب»
   (`block` 18.r red).
4. Report → `showReportSheet` (bottom sheet, RTL, white, top radius 20.r).
   Reasons and their Arabic labels (`content_report_model.dart:26-43`):
   `spam` «محتوى مكرر أو إعلان مزعج», `offensive` «محتوى مسيء أو غير لائق»
   (the default), `scam` «محاولة نصب أو احتيال», `prohibitedGoods` «سلعة أو
   خدمة ممنوعة», `impersonation` «انتحال شخصية أو حساب مزيف», `other`
   «سبب آخر». Free-text details capped at 500 chars. The published SLA line is
   «نراجع كل بلاغ خلال ٢٤ ساعة، ونحذف المحتوى المخالف ونوقف الحساب المسؤول
   عنه.». On failure the sheet stays open with «تعذر إرسال البلاغ, برجاء
   المحاولة مرة أخرى».
5. After a successful report: done toast «تم إرسال البلاغ, سنراجعه خلال ٢٤
   ساعة», then the block is **offered, never forced** — `confirmBlock` shows an
   `AlertDialog` titled «حظر {name}» with the body «لن تظهر لك إعلاناته أو
   طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من صفحة "الحسابات
   المحظورة" داخل حسابي.» and actions «إلغاء» / «حظر» (red).
6. `_applyBlock` reads the cubit *before* the await, calls
   `BlockedUsers.instance.block(authorPhone, ownerPhone: userPhone ?? '')`,
   then `usersCubit.purgeBlockedFromLoadedLists()`, then done toast
   «تم حظر {name}», then `onBlocked()` → the good page pops.

### Journey 14 — Arriving from a push / inbox notification

1. A `goodInterest` inbox row is tapped in `NotificationsPage`.
   `openNotification` claims `openingId` before the first await (double-tap
   guard), marks it read, and calls `resolveTarget`.
2. `resolveTarget` for `NotificationTarget.good` calls
   `notificationsCubit.loadTargetGood(targetId)`; a `null` result yields the
   alert toast «لم يعد هذا العنصر متاحا» and no navigation.
3. `loadTargetGood` splits `'{ownerPhone}/{date}'` on the **last** `/`
   (`notification_model.dart:144-152`) and reads exactly one document (§ 4.6).

---

## 3. State model (cubit/bloc states and every transition)

The marketplace has **no dedicated bloc**. It rides on the app-wide
`UsersCubit extends Cubit<UserStates>` (`lib/logic/users_cubit/user_cubit.dart`),
which is created once in `main.dart` and is a shared, mutable, long-lived store.

### 3.1 States (`lib/logic/users_cubit/users_states.dart`)

```dart
mixin PaginationErrorState {
  String? get error;              // null on real end-of-data
  bool get hasError => error != null;
}

class UserGoodsStates extends UserStates with PaginationErrorState {
  List<GoodModel> goods;          // the public marketplace feed
  bool completed;                 // no further page exists
  final String? error;            // FirebaseException.code, or e.toString()
}

class MyGoods extends UserStates with PaginationErrorState {
  final List<GoodModel> goods;    // the signed-in seller's own listings
  final bool completed;
  final String? error;
}
```

Crucially the *same* `List<GoodModel>` instance held on the cubit is handed to
every state — `emit(UserGoodsStates(goods: goods, ...))` passes the live list,
not a copy. React must therefore treat every emit as a new snapshot and clone.

Other `UserStates` subclasses (`UserDataStates`, `WorkersStates`,
`WorkersLoadingStates`, `WorkersByRatingStates`, `CustomersAskedServices`,
`MyAskedServices`, `MyOffers`, `IdeasStates`, `UserUpdated`,
`UserInitialStates`) travel on the same stream and are what make the
`buildWhen`/`is` checks load-bearing (§ 9 race G-1).

### 3.2 Cubit-held mutable data used by this area

| Field | Purpose |
| --- | --- |
| `List<GoodModel> goods` | the public feed, appended page by page |
| `List<GoodModel> myGoods` | «منتجاتي» |
| `String? _goodsKey` | last public-feed filter key, for change detection |
| `Map<String, DateTime> _loadedAt` | per-key freshness stamps |
| `Map<String, bool> _completedByKey` | per-key end-of-data |
| `Map<String, Completer<void>> _inFlight` | mutual exclusion **per list family** (`'goods'`, `'myGoods'`, `'workers'`, …), not per filter key |
| `static const Duration cacheTtl = Duration(minutes: 5)` | first-page reuse window |

### 3.3 `paginateAllGoods` — full transition table

`user_cubit.dart:201-253`.

```
equipmentFilter = (wasLargeEquipment == false) ? null : wasLargeEquipment
key             = 'goods|$equipmentFilter|$location'

1. await _awaitInFlight('goods')                 // loops until no 'goods' load runs
2. filterChanged  = _goodsKey != null && _goodsKey != key
   wantsFirstPage = reset == true || filterChanged || goods.isEmpty
3. if (wantsFirstPage && !filterChanged && reset != true && _isFresh(key)):
        emit UserGoodsStates(goods, _completedFor(key));  RETURN   // 0 reads
4. if (wantsFirstPage) goods = []
   _goodsKey = key
5. _runGuarded('goods'):
     try:
       page = usersFirestore.paginateAllGoods(equipmentFilter, location,
                                              reset: wantsFirstPage)
       goods.addAll(page.docs.map(GoodModel.fromJson)
                             .where((g) => !BlockedUsers.contains(g.phone)))
       _markLoaded(key, completed: page.exhausted)
       emit UserGoodsStates(goods, page.exhausted)          // error: null
     catch (e):
       _logError(...)
       _loadedAt.remove(key)                                 // never cache a failure
       emit UserGoodsStates(goods, completed: true, error: _describeError(e))
```

`_describeError` returns `error.code` for a `FirebaseException`
(`permission-denied`, `unavailable`, `unauthenticated`, …) and
`error.toString()` otherwise (`user_cubit.dart:176-181`).

`_awaitInFlight` is a **`while` loop**, not a single await, because two callers
can be parked on one completer and the first released may start a fresh load
(`user_cubit.dart:141-145`).

### 3.4 `paginateMyGoods` — transition table

`user_cubit.dart:1856-1891`. Key is the constant `'myGoods'`.

```
me = phone
if (me.isEmpty): emit MyGoods(myGoods, true); RETURN      // guests: instantly "complete"
await _awaitInFlight('myGoods')
wantsFirstPage = reset || myGoods.isEmpty
if (wantsFirstPage && !reset && _isFresh('myGoods')):
    emit MyGoods(myGoods, _completedFor('myGoods')); RETURN
if (wantsFirstPage) myGoods = []
_runGuarded('myGoods'):
  try:  page = usersFirestore.paginateMyGoods(ownerPhone: me, reset: wantsFirstPage)
        myGoods.addAll(page.docs.map(GoodModel.fromJson))   // NO block filter here
        _markLoaded('myGoods', completed: page.exhausted)
        emit MyGoods(myGoods, page.exhausted)
  catch: _loadedAt.remove('myGoods'); emit MyGoods(myGoods, true, error: code)
```

Note there is **no `BlockedUsers` filter** on `myGoods` — correct, since these
are your own listings.

### 3.5 Other emitters that touch `UserGoodsStates`

| Method | Emits | Notes |
| --- | --- | --- |
| `emitWorkerGoodsStates()` | `UserGoodsStates(goods, completed: false)` | free re-emit, no read; called from `GoodsPage.initState` and after an availability toggle |
| `addNewGoodFromCubit2` | `UserGoodsStates(goods, completed: false)` | after a local `add` + `sort` by date desc |
| `deleteGood` | `UserGoodsStates(goods, completed: false)` | after a local `removeWhere` |
| `setGoodAvailabilityFromCubit` | `MyGoods(...)` then `UserGoodsStates(goods, false)` | two emits, in that order |
| `purgeBlockedFromLoadedLists` | `WorkersStates`, `WorkersByRatingStates`, `UserGoodsStates`, `CustomersAskedServices`, `IdeasStates` — **in that order** | the last emit is `IdeasStates`, see § 9 race G-1 |

Note that three of these reset `completed` to `false` even when the list was
genuinely exhausted, which re-arms the footer's «عرض المزيد».

### 3.6 Per-screen local state

`_GoodsPageState` (`goodes_page.dart:30-72`):

| Field | Meaning |
| --- | --- |
| `List<GoodModel> goods2` | mirror of the last emitted list |
| `GoodSort _sort` | `newest` initially |
| `TextEditingController _searchController`, `String _query` | client-side search |
| `String? dropDownValue` | active city, `null` = «كل المناطق» |
| `bool? wasLargeEquipments` | tri-typed but used as `?? false` in the switch |
| `ScrollController scrollController` | |
| `bool wasPaginating` | re-entrancy guard, **not** setState-driven |
| `bool wasLocationFiltering`, `bool wasLargeEquipmentFiltering` | per-filter inline spinners |
| `bool _completed`, `bool _hasError` | mirrors of the last state |
| `int _autoFillRounds` | 0..3 |

Unused legacy: `List<GoodModel> allLargeEquipment` is declared and never read
(`goodes_page.dart:45`); `bulidItemColumn` (`goodes_page.dart:673-714`) is a
dead helper. Do not port either.

`_MyGoodsPageState`: `_scrollController`, `_paginating`, `_completed`,
`String? _error`, `String? _busyDate`.

`_GoodContactBarState`: a single `bool _announced`.

`_AddGoodSheetState`: `nameController`, `priceController`, `busy`,
`uploadingImage`, `wasLargeEquipment`, `imageUrl`, `String? error`.

### 3.7 `GoodModel`

`lib/data/models/good_model.dart`.

```dart
class GoodModel {
  String name, user, date, phone, comment, price, imagesUrl;
  bool wasLargeEquipment;
  String? location;      // null means "unfiltered" to the UI
  bool isAvailable;      // defaults true; absent field reads as true
}
```

`fromJson` is deliberately tolerant (`json_parsing.dart`): `asString` coerces
numbers and bools to text (production documents hold `price` as both `String`
and number, which used to throw inside `.map()` and kill the whole page);
`asBool(e['isAvailable'], fallback: true)` accepts `true/false`, `0/1` and
`'true'/'false'`; `location` stays `null` only when the field is literally
absent/null.

`toJson` writes all ten fields including `isAvailable` and a possibly-`null`
`location`.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

Firestore project: `mokawlon-2c4da` (`firebase.json`). A **web** app is already
registered on the project — `1:381966654879:web:e80244e7faecb043beb1aa` — so the
Next.js client can use the same Firebase project directly. Auth is a
Firebase custom token whose **uid IS the phone number** in `+9665XXXXXXXX`
shape, minted by the `verifyOtp` Cloud Function
(`lib/data/web_services/users_firestore/session.dart`).

### 4.1 Public feed — `paginateAllGoods`

`lib/data/web_services/users_firestore/users_firestore.dart:326-344`.

```
collectionGroup('goods')
  [ .where('wasLargeEquipment', isEqualTo: true)   // only when the filter is non-null ]
  [ .where('location',          isEqualTo: <city>) // only when a city is chosen ]
  .orderBy('date', descending: true)
  .limit(15)
  [ .startAfterDocument(<last DocumentSnapshot of the previous page>) ]
```

* Page size is `UsersFirestore.pageSize = 15` (`users_firestore.dart:88`).
* Cursor key: `'goods|$wasLargeEquipment|$location'` — **each filter
  combination owns its own `_QueryCursor`** (`users_firestore.dart:20-31`),
  which holds `DocumentSnapshot? lastDoc` and `bool exhausted`.
* `_paginate` (`users_firestore.dart:134-164`):
  * `if (reset) cursor.reset()`;
  * `if (cursor.exhausted) return QueryPage.end` — **no query is issued at
    all** once a cursor is spent;
  * an empty page sets `exhausted = true` and returns `QueryPage.end`;
  * otherwise `cursor.lastDoc = docs.last` and
    `cursor.exhausted = docs.length < 15`, both recorded on the cursor and
    returned on the page, so a short final page marks the list complete without
    one more round trip.
  * No `count()` aggregation is used anywhere.
* Composite indexes that back this (`firestore.indexes.json`), all
  `queryScope: COLLECTION_GROUP` on `goods`:
  * `location ASC, date DESC, __name__ DESC`
  * `location ASC, wasLargeEquipment ASC, date DESC, __name__ DESC`
  * `wasLargeEquipment ASC, date DESC, __name__ DESC`
  Plus single-field COLLECTION+COLLECTION_GROUP indexes on `goods.date`,
  `goods.location`, `goods.wasLargeEquipment`.

**Client-side post-filter:** every mapped model whose `phone` is in
`BlockedUsers` is dropped before it reaches the list
(`user_cubit.dart:241-242`). This shrinks a page below 15 without affecting
`exhausted`.

### 4.2 Seller's own listings — `paginateMyGoods`

`users_firestore.dart:523-539`.

```
collection('users').doc(<ownerPhone>).collection('goods')
  .orderBy('date', descending: true)
  .limit(15)
  [ .startAfterDocument(...) ]
```

Cursor key `'myGoods|$ownerPhone'`. Throws `ArgumentError` when `ownerPhone`
is empty. A plain subcollection query — **not** a collection group — so it
needs no new composite index and runs on the declared COLLECTION ordering of
`goods.date`.

### 4.3 Create — `addNewGood2`

`users_firestore.dart:426-436`.

```
users/{phone}/goods/{goodModel.date}.set(goodModel.toJson())
```

* **Not** merging — a plain `set`.
* The document id is `DateTime.now().toString()`, e.g.
  `2026-09-02 13:45:12.123456`. Two listings created in the same microsecond by
  the same seller would collide; in practice they cannot.
* Written fields: `name`, `date`, `phone`, `comment`, `price`, `imagesUrl`,
  `user`, `wasLargeEquipment`, `location`, `isAvailable`.

### 4.4 Update and delete

```
// mark sold / relist  (users_firestore.dart:497-514)
users/{ownerPhone}/goods/{goodDate}
  .set({'isAvailable': <bool>}, SetOptions(merge: true))
// throws ArgumentError when ownerPhone or goodDate is empty

// delete              (users_firestore.dart:1140-1147)
users/{goodModel.phone}/goods/{goodModel.date}.delete()
```

There is **no edit path for any other field**. A seller cannot change a
listing's name, price, photo, city or equipment flag from anywhere in the app;
the only mutations are the availability flag and delete.

### 4.5 Contact-lead notification

`_announceInterest` → `NotificationsCubit.sendEvent` →
`NotificationsFirestore.create` (`notifications_firestore.dart:248-277`):

```
users/{good.phone}/notifications/{autoId}.set({
  type:       'goodInterest',
  title:      'مهتم بمنتجك',
  body:       '{interestedName} مهتم بـ "{goodName excerpt, max 40}" وتواصل معك بشأنه',
  read:       false,
  createdAt:  FieldValue.serverTimestamp(),
  targetId:   '{good.phone}/{good.date}',
  targetType: 'good',
  actorPhone: '{buyer phone}',
})
```

Writing this document is also what triggers push delivery — the
`onNotificationCreated` Cloud Function watches the subcollection and pushes the
same title/body over FCM HTTP v1 (`notification_model.dart:163-181`). The
client never talks to FCM. `goodInterest` belongs to the mutable channel
`NotificationChannel.reputationAndLeads` («التقييمات والتعليقات والاهتمام»,
`notification_prefs.dart:80-84`). Inbox icon `shopping_bag_outlined`, accent
`#C1612B`.

`sendNotification` never throws — failures are logged and surface as a
`NotificationsActionFailureState`, because the action being announced has
already happened.

### 4.6 Deep-link resolution

`NotificationsFirestore.fetchGood` (`notifications_firestore.dart:359-373`):
one `users/{ownerPhone}/goods/{date}.get()`; `null` when the document is gone.

### 4.7 Cloud Storage (images)

`Storage.uploadImage(file, name)` — `lib/data/web_services/users_firestore/firebase_storage.dart`.

* The `name` argument is **ignored**; every object gets
  `'{DateTime.now().microsecondsSinceEpoch}_{Random.secure().nextInt(2^32).toRadixString(16)}'`.
* GIFs bypass compression: uploaded as-is to `images/{uniqueId}.gif` with
  `contentType: image/gif`, and rejected client-side at `>= 8 MiB`.
* Everything else is compressed into a three-rung ladder
  (`lib/data/images/image_variants.dart`), preferring WebP and falling back to
  JPEG:

  | Rung | Suffix | shortEdge | longEdge | quality |
  | --- | --- | --- | --- | --- |
  | `small` | `_s` | 240 | 360 | 78 |
  | `medium` | `_m` | 480 | 720 | 80 |
  | `full` | *(none)* | 1280 | 1920 | 82 |

* When **all** rungs uploaded, the object id is prefixed `t2_`
  (`ImageVariants.schemeMarker`), which is the promise that the siblings exist.
  Path: `images/t2_{id}.webp`, siblings `images/t2_{id}_s.webp`,
  `images/t2_{id}_m.webp`.
* Metadata on every rung: `cacheControl: 'public, max-age=31536000, immutable'`.
* EXIF (including GPS) is dropped by the compressor (`keepExif: false`).
* `imagesUrl` stores the **full-size download URL** returned by
  `fullRef.getDownloadURL()`.
* `ImageVariants.urlFor` derives a sibling URL by rewriting the `/o/…` segment
  and **replacing the query with `?alt=media`** (no token), which works only
  because `storage.rules` grants `allow read: if true` on `images/`. It returns
  `null` — meaning "use the URL you already have" — for an empty string, a
  non-Firebase URL, an object id without the `t2_` marker, or an id that
  already carries a rung suffix.

`RemoteImage` (`lib/ui/widgets/home/remote_image.dart`) picks
`ImageVariants.bestFor(boxWidth × dpr, boxHeight × dpr)` — the smallest rung
whose `shortEdge >= max(boxW, boxH)` — and, when the full size is needed, paints
the rung below underneath it as a progressive preview. A marketplace card
(118 × 138 logical at 3×) resolves to `medium` (~30 KB); the detail header
(400 × 300 at 3×) resolves to `full` with `medium` beneath.

### 4.8 Favourites mirror

`FavouritesFirestore(collection: 'savedGoods')`
(`lib/data/web_services/users_firestore/favourites_firestore.dart`):

```
users/{ownerPhone}/savedGoods/{ownerPhone|date}
  .set({'savedAt': DateTime.now().toString()}, SetOptions(merge: true))   // save
users/{ownerPhone}/savedGoods/{ownerPhone|date}.delete()                  // unsave
users/{ownerPhone}/savedGoods.limit(200).get()                            // cold-start sync
```

The document id *is* the item id, so saving twice is idempotent. Only the
signed-in owner's own subtree is written; guests skip the mirror.

### 4.9 Reports

`ModerationFirestore.submitReport` (`moderation_firestore.dart:49-51`):
`reports.add(report.toJson())` — a top-level auto-id collection carrying
`reporterPhone`, `reportedPhone`, `kind: 'good'`, `reason`, `details`,
`contentId` (= `good.date`), `contentSummary`,
`createdAt` (ISO-8601 string), `status: 'pending'`.

### 4.10 Account deletion

`ACCOUNT_SUBCOLLECTIONS` in `functions/index.js:2164-2175` includes `'goods'`
and `'savedGoods'`. The `deleteAccount` callable purges them page by page
(`PURGE_PAGE = 300`, `PURGE_TIME_BUDGET_MS = 45 000`) and is resumable —
`{done: false, deleted: n}` means "call again". The user document is deleted
last, so an interrupted purge never leaves a live account with half its data
removed.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

**No Cloud Function is called directly by any marketplace screen.** The goods
area talks only to Firestore and Cloud Storage. Functions participate
indirectly:

| Function | Trigger | Relevance to goods | Failure handling |
| --- | --- | --- | --- |
| `onNotificationCreated` | Firestore create on `users/{phone}/notifications/{id}` | delivers the `goodInterest` push | server-side; the client never learns the outcome |
| `verifyOtp` | callable, during login | mints the custom token whose uid is the phone — this is what makes `isOwner(phone)` in `firestore.rules.next` decidable | if it returns no token, `Session.signIn` returns `false` and the app runs unauthenticated (`session.dart:53-60`) |
| `deleteAccount` | callable | removes `goods` and `savedGoods` (§ 4.10) | `{done:false}` → the client calls again; `HttpsError('internal','purge failed')` on a Firestore error |
| `deleteReview` | callable, moderators only | unrelated to goods; listed only because moderator deletes on goods do **not** go through a function — they are a direct client `.delete()` | — |

So the request/response shape a web rebuild must reproduce for this area is
Firestore's, not a function's.

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Create form (`_AddGoodSheet`)

Evaluated in exactly this order; the first failure sets `error`, re-renders the
banner and returns.

| # | Condition | Message |
| --- | --- | --- |
| 1 | `imageUrl.isEmpty` **or** `name.trim().isEmpty` | `يجب إضافه صوره للسلعه وعدم ترك أي الحقول فارغه` |
| 2a | price trims to empty | `سعر السلعة: الحقل مطلوب` |
| 2b | `double.tryParse(price.trim()) == null` | `سعر السلعة: أدخل رقماً صحيحاً` |
| 2c | parsed value `<= 0` | `سعر السلعة: يجب أن يكون الرقم أكبر من صفر` |
| 3 | `ContentFilter.rejectionReason(name)` non-null | `تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.` |
| 4 | image upload threw | `تعذر رفع الصورة, برجاء المحاولة مرة أخرى` |
| 5 | the Firestore write threw | `تعذر إتمام العملية, برجاء المحاولة مرة أخرى` |

Hard input caps: name `maxLength: 100`, price `maxLength: 9` and
`FilteringTextInputFormatter.allow(RegExp(r'[0-9.]'))`.

`ContentFilter` (`lib/logic/moderation/content_filter.dart`) folds text through
`normalizeArabic`, lowercases, de-leetifies (`0→o 1→i 3→e 4→a 5→s 7→t @→a $→s`),
splits on `[^؀-ۿa-z0-9]+`, and matches **whole words only** against a blocklist,
also trying the Arabic proclitics `وال فال بال كال لل ال و ف ب ل ك` stripped
from the front (longest first). The message never quotes the matched word.

### 6.2 Server-side shape validation (`firestore.rules:544-557`)

```
match /goods/{goodDate} {
  allow read: if true;
  allow create, update: if sizeOk()                 // request.resource.data.size() < 60
                        && isString('name', 200)
                        && isString('comment', 4000)
                        && isString('price', 40)
                        && isString('location', 60)
                        && isString('imagesUrl', 800)
                        && isBool('isAvailable');
  allow delete: if true;
}
```

`isString(field, max)` and `isBool(field)` pass when the field is **absent**,
which is what lets the availability merge-write (`{isAvailable: bool}` alone)
through. Note the rules cap `name` at 200 while the form caps it at 100.

### 6.3 Runtime / list error states

| Situation | UI |
| --- | --- |
| Page fetch failed (`error != null`) | `ListEndFooter` shows the message «تعذر تحميل المزيد من المنتجات» (13.r, `red.shade700`, centred) plus a `TextButton` «إعادة المحاولة» (13.r bold `MyStyles.c2`) wired to `_loadMore()` |
| A page is in flight | `ListEndFooter` shows a centred `22.r` `CircularProgressIndicator(strokeWidth: 2.4, color: MyStyles.c2)`, `vertical: 18.h` |
| End of data | «لا توجد منتجات أخرى» (12.r, `MyStyles.c2` at 75% alpha) flanked by two `24.w × 1px` rules in `MyStyles.c2` at 30% alpha |
| More pages exist, nothing fetching | `TextButton` «عرض المزيد» (13.r bold `MyStyles.c2`), `vertical: 10.h` |
| Neither, and no `onLoadMore` | `SizedBox(height: 8.h)` |
| Feed empty, no query, no city | `AppEmptyState(icon: inventory_2_outlined, title: 'لا توجد منتجات', message: 'لم يتم العثور على أي منتج معروض حالياً.')` |
| Feed empty, no query, a city is chosen | same icon/title, message `'لا توجد منتجات في {city}. جرب كل المناطق.'` |
| Feed empty because of the search box | `AppEmptyState(icon: search_off, title: 'لا توجد نتائج لبحثك', message: 'جرّب كلمة أخرى، أو حمّل المزيد من المنتجات.')` |
| «منتجاتي» genuinely empty | «لم تضف أي منتج بعد» + «أضف سلعة أو معدات للتأجير من صفحة حسابي، وستظهر هنا لإدارتها.» |
| Availability write failed | alert toast «تعذر تحديث حالة المنتج، حاول مرة أخرى» |
| Delete failed | alert toast «تعذر حذف المنتج، حاول مرة أخرى» |
| Guest taps «إضافه سلعة للبيع» | alert toast «سجل الدخول لاستخدام حسابك» |
| `tel:` cannot open | alert toast «تعذر فتح تطبيق الهاتف على هذا الجهاز» |
| WhatsApp cannot open (contact) | alert toast «تعذر فتح الواتساب على هذا الجهاز» |
| WhatsApp cannot open (share) | alert toast «تعذر فتح واتساب، تأكد من تثبيته» |

Toast styling (`lib/shared.dart:100-115`): `flutter_styled_toast`, duration
**4 s**, `position: top`, `toastHorizontalMargin: 20.w`; background
`Colors.redAccent` (`#FF5252`) for alerts and `Colors.green` (`#4CAF50`) for
success.

`AppEmptyState` (`lib/ui/widgets/empty_state.dart`): centred, padding
`32.w × 32.h`; an `84.r` disc filled `AppTheme.tint` holding a `38.r` icon in
`AppTheme.accent`; 16.h; the title (16.r bold `textPrimary`); 6.h; the message
(13.r, `height: 1.5`, `textSecondary`); optional action button (accent fill,
white, radius 12.r, padding `22.w × 12.h`). All text centre-aligned.

### 6.4 Price rendering — three different rules, deliberately

| Surface | Rule | Fallback text |
| --- | --- | --- |
| `GoodCard._priceLine` | `raw.isNotEmpty && double.tryParse(raw) != null && double.parse(raw) > 0` | «السعر عند الطلب» (12.r `black45`) |
| `FullGoodPage._price` | `double.tryParse(raw)`, non-null and `> 0` | «السعر عند الطلب» (14.r `black45`) |
| `MyGoodsPage._row` | `good.price.trim().isEmpty` | «السعر غير محدد» |
| `sortGoods` | `parseLoosePrice` (lenient: Arabic digits, thousands marks, ranges) | sinks to the bottom of a price sort |

A listing whose price reads `"5,000"` therefore **displays as «السعر عند
الطلب» but sorts as 5000**. Reproduce this faithfully or fix it deliberately.

When the price is meaningful the card renders a chip: `MyStyles.c1` fill,
radius 8.r, padding `8.w × 3.w`, containing «ر.س» (10.r `MyStyles.c2`), a 3.w
gap, and the raw number (15.r bold `MyStyles.c2`).

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Motion vocabulary (`lib/styles/motion.dart`):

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

**Every animation degrades to a static frame** when
`MediaQuery.disableAnimationsOf(context)` is true (`prefersReducedMotion`).
The web equivalent is `@media (prefers-reduced-motion: reduce)`.

| # | Trigger | Widget | Property | Duration | Curve |
| --- | --- | --- | --- | --- | --- |
| A1 | A row enters the marketplace list | `EntranceAnimation(index: idx, horizontal: false)` (`goodes_page.dart:306`) | opacity 0→1 **and** `translateY` from `+14 px` to 0 | `260 + min(idx,6)*55` ms total, with the tween gated by `Interval(delay/total, 1)` so the row is still until its slot | `easeOutCubic` |
| A2 | A card enters the home carousel | `EntranceAnimation(index: idx)` (default `horizontal: true`) | opacity 0→1 **and** `translateX` from `-18 px` (RTL) to 0 | same formula | `easeOutCubic` |
| A3 | Tap-down / tap-up on any `GoodCard` | `PressableCard` (`animations.dart:66-117`) | `AnimatedScale` 1 → 0.97 and `AnimatedOpacity` 1 → 0.92 | 140 ms | scale `easeOutCubic`; opacity default (linear) |
| A4 | `FullGoodPage` first paint — title/price card | `FadeSlideIn()` | opacity 0→1, `translateY` `+12 px`→0 | 520 ms | `easeOutCubic` |
| A5 | `FullGoodPage` first paint — details card | `FadeSlideIn(delay: 80 ms)` | same | 600 ms total, gated by `Interval(80/600, 1)` | `easeOutCubic` |
| A6 | An image finishes decoding | `RemoteImage` `frameBuilder` → `AnimatedSwitcher` | cross-fade placeholder → image | 260 ms | `easeOutCubic` in |
| A7 | Image still loading | `SkeletonBox` shimmer — a `ShaderMask` band sweeping right→left in RTL, stops `t-0.3 / t / t+0.3` where `t = clock*2-1` | gradient stops | 1250 ms, `repeat()` | linear |
| A8 | Empty-state disc appears | `_Disc` `TweenAnimationBuilder` | `Transform.scale` 0→1 with `Opacity` clamped to `[0,1]` | 520 ms | `easeOutBack` (overshoots) |
| A9 | Empty-state title / message / action | `FadeSlideIn` delays 60 / 110 / 160 ms | opacity + `translateY 12→0` | 520 + delay | `easeOutCubic` |
| A10 | Equipment switch flipped, fetch done | `scrollController.animateTo(minScrollExtent)` | scroll offset | **300 ms** (a literal, not an `AppMotion` token — `goodes_page.dart:222`) | `Curves.easeOut` |
| A11 | City filter changed, fetch done | `scrollController.jumpTo(minScrollExtent)` | scroll offset | 0 ms (instant) | — |
| A12 | Push / pop of any marketplace route | `AppPageTransitionsBuilder` on Android; `CupertinoPageTransitionsBuilder` on iOS | incoming page slides `40 px` from the trailing edge (RTL: from the left, `sign = +1`) with opacity 0→1; outgoing page slides `40 × 0.6 = 24 px` and fades to 0.65 | push 340 ms, pop 260 ms | `Cubic(0.2, 0, 0, 1)` forward, `easeInCubic` reverse; reduced-motion → plain `FadeTransition` |
| A13 | Bottom sheets (city picker, add-good, delete confirm) | `showModalBottomSheet` | Material's default sheet slide-up | Flutter default (250 ms `easeOut`-family) | — |
| A14 | Save / unsave heart | `AnimatedBuilder` on the store | icon glyph swap | **no animation** — instant | — |
| A15 | Availability toggle in «منتجاتي» | icon → `CircularProgressIndicator(strokeWidth: 2, size 14.r)` | swap | none | — |

`ListEndFooter` and the inline filter spinners are indeterminate Material
`CircularProgressIndicator`s (Flutter default ~1333 ms rotation).

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 Who can see what

| Surface | Guest | Signed-in customer | Signed-in contractor | Moderator |
| --- | --- | --- | --- | --- |
| `GoodsPage` feed, search, filters, sort | yes | yes | yes | yes |
| `FullGoodPage` content | yes | yes | yes | yes |
| Contact bar (`اتصال` / `واتساب`) | **hidden** (`!isGuestUser`) | yes | yes | yes |
| Share button | yes | yes | yes | yes |
| Report / block menu | yes (report carries `reporterPhone: ''`) | yes | yes | yes |
| Save heart | yes (device-local only) | yes | yes | yes |
| Delete ✕ on a feed row | no | only own rows | only own rows | **all rows** |
| «منتجاتي» tile and page | **hidden** | yes | yes | yes |
| «إضافه سلعة للبيع» tile | shown, but bounces with a toast | yes | yes | yes |
| Commission pledge after publishing | n/a | **not shown** (`wasCustomer`) | shown, forced | shown |

`isGuestUser` is a global `bool` in `lib/main.dart:36`; `userPhone` is a global
`String?` read from `SharedPreferences['phone']` (`main.dart:290-297`).

### 8.2 Client-side gates

* Feed delete control: `!isGuestUser && (good.phone == usersCubit.phone ||
  Moderators.contains(userPhone))` (`goodes_page.dart:323-325`).
* `setGoodAvailabilityFromCubit` refuses when `phone.isEmpty || good.phone !=
  phone` (`user_cubit.dart:1903`).
* `_announceInterest` refuses for guests, for a missing profile, and when
  `good.phone == me.phone`.
* `ModerationMenu` hides itself on your own content.
* `UsersCubit.phone` reads `Session.phone` (the Firebase uid) **first** and
  falls back to the stored phone (`user_cubit.dart:72-76`) — an expired session
  otherwise leaves the client holding a phone the database will refuse.

### 8.3 What the deployed rules actually enforce (`firestore.rules`)

The **currently deployed** file has no Auth requirement at all:

```
match /{path=**}/goods/{goodDate} { allow read: if true; }     // line 261
match /goods/{goodDate} {                                       // line 545
  allow read: if true;
  allow create, update: if <shape checks only>;
  allow delete: if true;
}
```

The recursive-wildcard rule at line 261 is **load-bearing**: a
`collectionGroup('goods')` query is *not* authorised by the nested
`users/{phone}/goods/{id}` block, and without it the whole marketplace returns
`permission-denied` and renders empty for everyone
(`firestore.rules:239-262`).

### 8.4 What the staged rules enforce (`firestore.rules.next:785-801`)

```
match /goods/{goodDate} {
  allow read: if true;
  allow create, update: if isOwner(phone) && sizeOk() && <same shape checks>;
  allow delete: if isOwner(phone) || isModerator();
}

function signedIn()      { return request.auth != null; }
function isOwner(phone)  { return signedIn() && request.auth.uid == phone; }
function isModerator()   { return signedIn()
                              && request.auth.uid in ['+966559020008','+966539783865']; }
```

The moderator list is hard-coded in three places that must stay in sync:
`Moderators.phones` in `lib/data.dart`, `isModerator()` in
`firestore.rules.next`, and the `verificationDocs` read rule in
`storage.rules`.

`savedGoods` moves from `allow create, update: if sizeOk()` to
`if isOwner(phone) && sizeOk()`, and `allow delete: if isOwner(phone)`
(`firestore.rules.next:547-552`).

### 8.5 Storage

`images/` is `allow read: if true` for everyone including guests — this is what
makes the tokenless derived variant URLs work at all (§ 4.7). Writes are
bounded only by `size < 8 MiB && contentType.matches('image/.*')`; without Auth
anyone can upload. `verificationDocs/` is readable only by the two moderator
uids. Everything else fails closed.

---

## 9. Edge cases, races and guards

**G-1 — `GoodsPage` can get stuck on the loading spinner.** Its `BlocBuilder`
has **no `buildWhen`** (`goodes_page.dart:150`) and falls to the full-screen
spinner for any state that is not a `UserGoodsStates`. `UsersCubit` is
app-wide, so any other feature emitting on it while `GoodsPage` is mounted (or
sitting under a pushed route) will blank it. The concrete path:
`purgeBlockedFromLoadedLists` — called after blocking a seller from
`FullGoodPage` — emits five states ending with `IdeasStates`
(`user_cubit.dart:304-309`), so popping back to the feed lands on the spinner
with nothing left to re-emit a goods state. In React, subscribe to a
goods-specific slice, or reproduce the last-good-state semantics deliberately.
`GoodsCarousel` and `MyGoodsPage` both *do* guard with `buildWhen` and are
unaffected.

**G-2 — `_sorted[idx]` is not stable while a sheet is open.** Auto-fill
pagination appends and the price chips reorder, so the delete confirmation
pins `final GoodModel target = _sorted[idx]` at press time rather than reading
the index again in the confirm handler (`goodes_page.dart:331-338`). Any web
port must key rows by `phone|date`, never by index.

**G-3 — the footer's loading spinner is effectively dead in `GoodsPage`.**
`wasPaginating` is a plain field mutated outside `setState`
(`goodes_page.dart:113-123`), so it is only observed on a cubit-driven rebuild
— which happens on the emit, after which the `finally` clears the flag before
the next frame. `MyGoodsPage` wraps the same flag in `setState` and does show
it.

**G-4 — auto-fill can walk the collection.** `_autoFillIfStarved` is called
from `build`, and a search with no match anywhere would page forever; the
`_maxAutoFillRounds = 3` cap is what stops it. Each new query, and each tap of
«عرض المزيد», re-arms the budget. The post-frame callback re-checks
`mounted`, `wasPaginating`, `_completed`, `_hasError` and the budget **again**
before firing, because state can change between scheduling and running.

**G-5 — scroll listener must stay synchronous.** `_onScroll` is a named,
synchronous method, removed in `dispose`. It was an anonymous `async` closure,
which could neither be removed nor be prevented from resuming after the
controller was disposed and touching `.position`, which throws
(`goodes_page.dart:91-110`, mirrored in `my_goods_page.dart:54-65`).

**G-6 — every `await` is followed by a lifetime check.** The equipment switch,
`_pickCity`, `_toggle`, `_pickImage` and `_save` all check `mounted` (and, for
`context`-using code, `context.mounted`) after each await. The delete confirm
checks **both** `mounted` and `context.mounted` — the State can be alive while
the element behind the sheet's `context` is gone, and popping through a defunct
element throws (`goodes_page.dart:415-419`).

**G-7 — one lead per visit.** `_announced` lives on `_GoodContactBarState`, so
call-then-WhatsApp pings the seller once. Re-entering the page mounts a fresh
state and can ping again.

**G-8 — filter flip mid-page.** `_inFlight` is keyed by list *family*
(`'goods'`), not by filter key, precisely so a filter flip while page 2 of the
old filter is in flight cannot `addAll` the old response into the freshly
cleared list (`user_cubit.dart:111-118`).

**G-9 — a failure is never cached.** On error `paginateAllGoods` removes the
key from `_loadedAt`, so the next attempt goes to the network; it also emits
`completed: true` alongside `error`, which is what stops the scroll listener
from hammering a broken query. The retry button is the only way forward.

**G-10 — `completed` is reset by local mutations.** `addNewGoodFromCubit2`,
`deleteGood` and `emitWorkerGoodsStates` all emit `completed: false` even for
an exhausted list, so «عرض المزيد» reappears. Tapping it hits
`cursor.exhausted` and returns `QueryPage.end` with **zero reads**, then
re-emits `completed: true`.

**G-11 — a new listing can appear under a filter it does not match.**
`addNewGoodFromCubit2` appends to `goods` unconditionally. If the feed is
filtered to «الرياض» and the seller's city is «جدة», the new row shows anyway
until the next reset.

**G-12 — a new listing does not appear in «منتجاتي» in place.**
`addNewGoodFromCubit2` never touches `myGoods`. It self-heals because
`MyGoodsPage.initState` always calls `_loadMore(reset: true)`.

**G-13 — a delete from the feed leaves `myGoods` stale**, and a delete from
«منتجاتي» is impossible (no control there). Same self-healing.

**G-14 — blocked authors.** Pagination filters as it maps, which covers
anything fetched *after* a block. `purgeBlockedFromLoadedLists` covers the far
likelier case — blocking from a card you are looking at now and going back to a
feed loaded before the block (`user_cubit.dart:285-310`).

**G-15 — `double.infinity` in an image box throws.** `RemoteImage` turns its
box into a decode budget with `.round()`, and
`double.infinity.round()` throws `Unsupported operation: Infinity or NaN`. The
good header therefore passes an explicit `width: 400.w` under a
`width: double.infinity` `SizedBox` (`full_good_page.dart:68-80`), and
`RemoteImage` guards with `if (!width.isFinite || !height.isFinite)`.

**G-16 — the card's fixed height must be measured in one unit.** `GoodCard`
is `height: 138.w` and *all* its internal padding and gaps are `.w` too; the
mismatch (`122.w` box, `.h` gaps) previously produced
"BOTTOM OVERFLOWED BY 1.7 PIXELS" on tall displays
(`good_card.dart:49-61`). `GoodsCarousel._cardHeight` is `138.w` for the same
reason.

**G-17 — a negative `Container` margin is a build-time assertion.**
`_detailsCard` uses `Transform.translate(offset: (0, -10.h))`, not
`margin: EdgeInsets.fromLTRB(14.w, -10.h, …)`, which threw
`'margin == null || margin.isNonNegative': is not true` and put **every**
product page on the red error screen (`full_good_page.dart:276-287`).

**G-18 — no `dispose` used to exist on `GoodsPage`**, leaking the controller,
its listener, the State and its `UsersCubit` reference on every push/pop
(`goodes_page.dart:134-142`).

**G-19 — the sort bar's visibility test uses the wrong list.**
`if (goods2.length < 2) return SizedBox.shrink()` — the raw loaded list, not
`_sorted`. With 30 loaded and 1 search match the chips still render and do
nothing useful; with 1 loaded and no filter they are hidden.

**G-20 — an empty page still renders the list.** `AppEmptyState` is a sibling
*above* the `Expanded(ListView)`, not a replacement, so the empty state and the
footer are both on screen at once (`goodes_page.dart:257-285`).

**G-21 — `date` is both the sort key and the document id**, and it is
`DateTime.now().toString()` in **device-local time with no zone marker**. Two
sellers in different time zones sort against each other by wall-clock text.
Lexicographic ordering is only correct because that format is fixed-width up to
the microseconds.

**G-22 — city-picker search is unnormalised.** It uses raw `contains`
(`city_picker.dart:69`), unlike the goods search which folds Arabic. Typing
«مكة» does **not** find «مكـة المكرمة» because of the tatweel.

**G-23 — guests and `paginateMyGoods`.** With `phone.isEmpty` it emits
`MyGoods(myGoods, true)` immediately, so the page renders the empty state
rather than spinning. The tile is hidden from guests anyway.

**G-24 — `_priceError` accepts values the display then rejects.** They agree
today (both strict `double.tryParse`), but the input formatter allows multiple
dots (`1.2.3`), which `tryParse` then rejects with «أدخل رقماً صحيحاً».

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Things with no browser equivalent

| Flutter | Browser |
| --- | --- |
| `tel:` via `launchUrl(externalApplication)` | `<a href="tel:…">` works on mobile browsers; on desktop it usually does nothing. There is no "did it open?" signal, so the toast «تعذر فتح تطبيق الهاتف على هذا الجهاز» cannot be raised the same way. Show the number as selectable text as well. |
| `whatsapp://send?phone=…&text=…` | Use `https://wa.me/<digits>?text=<encoded>` (or `https://api.whatsapp.com/send?…`). Strip the leading `+`. The custom scheme will not open on desktop. |
| `whatsapp://send?text=…` (no recipient) → WhatsApp's own contact picker | No web equivalent. Either use `navigator.share({text})` where available, or fall back to a copy-to-clipboard + `wa.me/?text=` link. |
| `ImagePicker(source: gallery)` | `<input type="file" accept="image/*">` (add `capture` on mobile). |
| `flutter_image_compress` three-rung WebP ladder, EXIF stripped | Rebuild with `createImageBitmap` + `<canvas>` + `canvas.toBlob('image/webp', q)`, or move compression server-side. **The `t2_` naming contract must be preserved exactly** (`images/t2_{id}.webp`, `_s`, `_m`) or existing clients' derived URLs 404 and every image silently falls back to full size. Canvas re-encode drops EXIF for free. |
| `SharedPreferences` (`savedGoods`, `blockedPhones`, `showAgain`, `phone`) | `localStorage`. Note the mobile app persists the shortlist for guests too. |
| `flutter_styled_toast` top toasts, 4 s | Any toast library pinned top-centre; keep 4 s and the red/green backgrounds. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)` — and it must actually disable, not shorten. |
| `flutter_screenutil` `.w/.h/.r` off a 400 × 800 design | Pick one strategy and stick to it. A CSS `clamp()`/`vw` scale off a 400 px design width reproduces `.w`/`.r`; `.h` values (`300.h` header, `560.h` sheet) were height-scaled and will need judgement. The `138.w` card height exists *because* mixing the two overflowed — do not reintroduce the mix. |
| Cupertino edge-swipe back on iOS | Browser back / history. |
| `PopScope(canPop: false)` on the commission pledge | A modal that cannot be dismissed by Esc/backdrop; browser back still escapes it. |

### 10.2 Things that change shape

* **Firestore access.** The Web SDK supports `collectionGroup`,
  `startAfter(docSnapshot)` and `limit` identically, so § 4 ports 1:1 — keep
  `limit(15)`, keep the per-filter cursor map, keep "short page ⇒ exhausted".
  Do **not** substitute offset pagination; the composite indexes are built for
  cursors.
* **The cursor lives in a service singleton.** `_cursors` is a `Map<String,
  _QueryCursor>` on a long-lived `UsersFirestore`. In React put it in a module
  singleton or a `useRef` that outlives the route, not in component state, or
  every remount refetches page 1.
* **The 5-minute TTL and the family-level in-flight lock** are the app's main
  cost control. Reproduce both. React Query/SWR gives you the TTL
  (`staleTime: 300_000`) and dedup for free; the *family* lock (one loader
  across all filters of `goods`) is unusual and must be written by hand.
* **Infinite scroll** should use `IntersectionObserver` on a sentinel with one
  viewport of `rootMargin`, matching `maxScrollExtent - viewportDimension`.
* **Auto-fill** (`_minVisibleRows = 7`, `_maxAutoFillRounds = 3`) is not an
  accident of scrolling — it is what bootstraps the page and what keeps a
  client-side search from showing two rows. Port it, including the reset on
  query change and on «عرض المزيد».
* **Image rendering.** Replace `RemoteImage` with `<img srcset>`:
  `{url}_s 240w, {url}_m 480w, {url} 1280w` plus `sizes`, letting the browser
  do `bestFor`. Keep `loading="lazy"`, a `background-color` placeholder
  (`grey.shade200` on cards, `grey.shade300` on the header), and an
  `onerror` chain that steps *up* the ladder before falling back to the
  `image_not_supported_outlined` placeholder. The progressive
  preview-under-full-size stack is worth keeping for the detail header.
* **Push notifications.** The `goodInterest` inbox document is written by the
  client and the Function pushes it. On web, FCM needs a service worker and an
  explicit permission prompt; the inbox row itself works without it.
* **Moderation menu.** A `PopupMenuButton` becomes a menu/dropdown; keep the
  48 px minimum target that forced the `r = 24.r` disc.
* **Notification deep links** become real routes:
  `/goods/{encodeURIComponent(ownerPhone)}/{encodeURIComponent(date)}`. The
  `date` id contains a space and colons, so it **must** be percent-encoded in
  a URL — this is new work; the app passes the model in memory.
* **Guest mode.** The web app must reproduce "browse everything, contact
  nothing": the contact bar is absent for guests, not disabled.
* **RTL.** Set `<html dir="rtl" lang="ar">` and write layout in logical
  properties (`margin-inline-start`, `inset-inline-end`, flex order). Several
  comments in the Dart record where a previous LTR assumption was un-mirrored;
  do not re-introduce `left`/`right`.

### 10.3 Things worth fixing rather than porting

These are defects, not behaviours users depend on. Flag them to product before
reproducing:

1. **`comment: 'comment'`** is hard-coded on every created listing
   (`profile_sheets.dart:1213`), so «وصف البائع» always renders the literal
   word `comment`, and searching `comment` matches every new listing. The
   model, the Firestore rules (4000 chars) and the detail page all support a
   real description; only the form is missing the field.
2. **No edit.** A seller cannot correct a price or a photo — only mark sold or
   delete and re-post (losing the id and the date ordering).
3. **No city choice at creation.** `location` is copied from the seller's
   profile (`profile_sheets.dart:1209`), so a listing cannot be placed
   anywhere else, and a seller with a stale profile city mislabels every
   listing.
4. **The price display/sort mismatch** (§ 6.4) — `"5,000"` shows as «السعر عند
   الطلب» and sorts as 5000.
5. **`GoodsPage` blanking on a foreign state** (§ 9, G-1).
6. **The sort bar visibility test** (§ 9, G-19).
7. **No saved-goods screen** — the heart writes to `savedGoods` and to
   `localStorage`, and nothing in the app can list them back (§ 1.7). Either
   build the screen or drop the control.
8. **Search only covers loaded pages.** The hint says so («ابحث في المنتجات
   المحمّلة»), which is honest but weak. On web, consider a real search index.
9. **Unauthenticated writes.** Until `firestore.rules.next` is deployed,
   `allow delete: if true` on `goods` means anyone can delete anyone's listing
   directly against Firestore. The web client must not be the only gate.

### 10.4 Open questions (not verified in code)

* Whether `firestore.rules.next` has been hand-deployed since. `firebase.json`
  points `firestore.rules` at the **permissive** file
  (`"firestore": {"rules": "firestore.rules"}`), so a `firebase deploy` ships
  the version with `allow delete: if true` on `goods`. `.next` describes an
  adoption-gated migration (`REVIEWS_MIGRATION.md`) that I did not read, so I
  cannot say whether the console currently holds something else.
* The exact push payload `onNotificationCreated` builds for `goodInterest`
  (title/body are mirrored from the inbox document, but I did not read the
  function body).
* Whether any production `goods` document actually carries a non-`'comment'`
  description — i.e. whether the description block on the detail page ever
  shows real text from an older build.
* Whether `Colors.grey.shade200`/`shade300`/`shade100` map to exactly
  `#EEEEEE`/`#E0E0E0`/`#F5F5F5` in the shipped Material version; I read the
  token names, not Flutter's palette table.
* How `SectionHeader`'s "see more" affordance is labelled on the home feed
  (I read `onSeeMore` wiring, not the header's own text).
* Whether the app ever writes `goods` documents with `location: null`
  (`toJson` permits it, and `isString('location', 60)` passes on an absent
  field, but a null-valued field would fail `is string` — I did not test).
