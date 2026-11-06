# Design system: colour, type, space, motion and the ScreenUtil frame

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter source at `mobile-app/` (build `1.2.2+24`,
`pubspec.yaml:20`; `pubspec.lock` pins `flutter: ">=3.44.0"`, `dart: ">=3.12.0"`,
`flutter_screenutil: 5.9.3`, `flutter_styled_toast: 2.2.1`). Every statement
below comes from code read in full; anything unverified is in §11.

This area has **no screens of its own** in the routing sense and **no Firestore
or Cloud Function traffic**. It is the token layer plus the shared widget
vocabulary every other spec in this directory leans on. When `requests.md` says
"a card", it means `AppTheme.cardDecoration`; when `notifications.md` says "the
amber", it means `#B8860B`. This document is the dictionary.

Files this area is made of:

| File | Role |
|---|---|
| `mobile-app/lib/styles/my_style.dart` | the two brand colours + three legacy text styles |
| `mobile-app/lib/styles/app_theme.dart` | the real token set: surfaces, text, radius, shadow, card, `AppBar` factory, `AppChip`, `AppSectionTitle` |
| `mobile-app/lib/styles/motion.dart` | duration/curve tokens, page transitions, reduced-motion gate |
| `mobile-app/lib/main.dart` | `ScreenUtilInit(400×800)`, `locale: ar`, `ThemeData`, seeded `ColorScheme` |
| `mobile-app/lib/ui/widgets/home/home_style.dart` | second, older token set (radii, page padding, shadows) still used by the home/profile surfaces |
| `mobile-app/lib/ui/widgets/home/animations.dart` | `EntranceAnimation`, `PressableCard`, `ShimmerScope`/`SkeletonBox`, `AnimatedCount`, `FadeSlideIn` |
| `mobile-app/lib/ui/widgets/custom_button.dart` | `CustomButton` (legacy) |
| `mobile-app/lib/ui/widgets/custom_textformfield.dart` | `CustomField` (legacy) |
| `mobile-app/lib/ui/widgets/auth/auth_widgets.dart` | the *current* form furniture: `AuthScaffold`, `AuthField`, `AuthPhoneField`, `AuthFieldShell`, `AuthPrimaryButton`, `AuthTermsRow` |
| `mobile-app/lib/ui/widgets/empty_state.dart` | `AppEmptyState` + `EmptyStateTone` |
| `mobile-app/lib/ui/widgets/city_picker.dart` | `showCityPicker` sheet + `CityField` |
| `mobile-app/lib/ui/widgets/country_code_picker.dart` | `CountryCodePicker` trigger + country sheet |
| `mobile-app/lib/ui/widgets/service_icons.dart` | Arabic-trade → `IconData` map (80 entries) |
| `mobile-app/lib/ui/widgets/list_footer.dart` | `ListEndFooter` (four-state list tail) |
| `mobile-app/lib/ui/widgets/pagination_footer.dart` | `PaginationFooter` (three-state list tail) |
| `mobile-app/lib/ui/widgets/support_sheet.dart` | `showSupportSheet` — "تواصل معنا" |
| `mobile-app/lib/ui/widgets/contractor_card.dart` | `ContractorCard` |
| `mobile-app/lib/ui/widgets/good_card.dart` | `GoodCard` |
| `mobile-app/lib/ui/widgets/project_card.dart` | `ProjectCard` + `_UrgentChip` |
| `mobile-app/lib/ui/widgets/home/section_header.dart` | `SectionHeader`, `SectionDivider`, `SectionPlaceholder` |
| `mobile-app/lib/ui/widgets/home/remote_image.dart` | `RemoteImage`, `RemoteAvatar` |
| `mobile-app/lib/shared.dart` | toasts, snackbar, `showAlertDialog`, external-URI launcher |
| `mobile-app/assets/fonts/font.ttf`, `font1.ttf` | Reem Kufi, Katibeh — declared, **never referenced** (§10.4) |

Supporting reads, for the semantic colour maps quoted in §10.2:
`asked_service_status.dart`, `notifications/notification_tile.dart`,
`request/verified_badge.dart`, `request/budget_chip.dart`,
`request/response_badge.dart`, `request/reputation_badge.dart`,
`request/save_contractor_button.dart`, `request/trade_picker.dart`,
`reviews/review_widgets.dart`, `sponsored/sponsored_card.dart`,
`project_plan/plan_widgets.dart`, `home/home_header.dart`,
`home/home_dialogs.dart`, `home/rated_workers_carousel.dart`,
`profile/profile_shell.dart`, `pages/home_page.dart`, `pages/browse_page.dart`,
`pages/otp_page.dart`, `pages/splash_page.dart`, `lib/data.dart`,
`lib/data/arabic_text.dart`.

---

## 1. Screens and entry points

### 1.1 The two runtime entry points

Everything in this document is installed by two statements in `main.dart`.

**1. The measurement frame** (`main.dart:148-149`):

```dart
ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (context, widget) { ... })
```

`ScreenUtilInit`'s other parameters are all left at their package defaults
(`flutter_screenutil-5.9.3/lib/src/screenutil_init.dart:67-82`), which matters:

| Parameter | Default in 5.9.3 | Consequence |
|---|---|---|
| `splitScreenMode` | `false` | `scaleHeight` uses the raw window height, never `max(h, 700)` |
| `minTextAdapt` | `false` | `scaleText == scaleWidth` |
| `fontSizeResolver` | `FontSizeResolvers.width` | `.sp` resolves through `setWidth`, i.e. the **width** ratio |
| `rebuildFactor` | `RebuildFactors.size` | the tree rebuilds only when `MediaQueryData.size` changes |
| `useInheritedMediaQuery` | `false` | the frame reads `MediaQueryData.fromView(View.of(context))` — the **whole window**, status bar and home indicator included, not the `Scaffold` body |
| `ensureScreenSize` | `false` | first frame renders `SizedBox.shrink()` until `_mediaQueryData` is non-null |

**2. The theme and the locale** (`main.dart:194-223`):

```dart
locale: const Locale('ar'),
supportedLocales: const <Locale>[Locale('ar')],
localizationsDelegates: [GlobalMaterialLocalizations.delegate,
                         GlobalWidgetsLocalizations.delegate,
                         GlobalCupertinoLocalizations.delegate],
theme: ThemeData(
  colorScheme: ColorScheme.fromSeed(seedColor: MyStyles.c2, primary: MyStyles.c2),
  scaffoldBackgroundColor: Colors.white,
  pageTransitionsTheme: PageTransitionsTheme(builders: {
    TargetPlatform.android: AppPageTransitionsBuilder(),
    TargetPlatform.iOS:     CupertinoPageTransitionsBuilder(),
  }),
),
```

`useMaterial3` is not set; with the locked Flutter (≥ 3.44) it defaults to
**true**. `Locale('ar')` is what makes `Directionality.of(context)` return
`TextDirection.rtl` app-wide — see §1.6 and `main.dart:174-193` for the
comment describing what was broken before it was added.

`MaterialApp.title` is `'مقاولون'` (`main.dart:172`).

### 1.2 Token files, and the fact that there are three of them

There is no single source of truth. Three overlapping token sets are live at
once, and a rebuild has to keep all three because ~150 call sites read the
older ones directly.

1. **`MyStyles`** (`my_style.dart`) — the original. Two colours and three text
   styles. `MyStyles.c1`/`c2` are read at **164 + 23 = 187** sites.
2. **`AppTheme`** (`app_theme.dart`) — the current system, written to replace
   the "light-green page carrying dark-green cards with white text" look
   (`app_theme.dart:6-12`). Delegates its two colours back to `MyStyles`
   (`app_theme.dart:21`, `:24`).
3. **`HomeStyle`** (`home/home_style.dart`) — geometry for the home/profile
   surfaces. `HomeStyle.pagePaddingH` alone is read at 48 sites.

Measured usage (grep over `lib/`):

| Token | Sites | Token | Sites |
|---|---|---|---|
| `AppTheme.accent` | 292 | `MyStyles.c2` | 164 |
| `AppTheme.textSecondary` | 92 | `MyStyles.textsmall` | 123 |
| `AppTheme.tint` | 98 | `MyStyles.c1` | 23 |
| `AppTheme.textPrimary` | 83 | `MyStyles.textMedium` | 16 |
| `AppTheme.textFaint` | 78 | `MyStyles.textLarge` | **0 (dead)** |
| `AppTheme.border` | 42 | `HomeStyle.pagePaddingH` | 48 |
| `AppTheme.caption` | 45 | `HomeStyle.cardRadius` | 15 |
| `AppTheme.surface` | 40 | `HomeStyle.softShadow` | 14 |
| `AppTheme.title` | 23 | `HomeStyle.chipRadius` | 2 |
| `AppTheme.cardDecoration` | 18 | `HomeStyle.sectionTitle` | 2 |
| `AppTheme.body` | 17 | `HomeStyle.pagePadding` | 1 |
| `AppTheme.card` | 16 | `HomeStyle.seeMore` | 1 |
| `AppTheme.radius` | 9 | `HomeStyle.emptyState` | 1 |
| `AppTheme.outlinedCard` | 8 | `HomeStyle.cardShadow` | 1 |
| `AppTheme.divider` | 8 | `HomeStyle.card()` | **0 (dead)** |
| `AppTheme.sectionTitle` | 4 | `HomeStyle.texture` | **0 (dead)** |
| `AppTheme.shadow` | 2 | `AppChip` | 23 |
| `AppTheme.appBar(…)` | 31 (30 files) | `AppSectionTitle` | **0 (dead)** |

Dead code to **not** port: `MyStyles.textLarge` (`my_style.dart:8-11`),
`HomeStyle.card()` (`home_style.dart:44-55`), `HomeStyle.texture`
(`home_style.dart:39-42`, the only reference to `assets/images/back.jpg`), and
`AppSectionTitle` (`app_theme.dart:160-199`). `AppSectionTitle`'s *layout* was
copied inline into `goodes_page.dart:170-176` before the widget was written, so
the pattern is live even though the class is not.

### 1.3 The component catalogue

| Widget | File:line | Shape |
|---|---|---|
| `AppChip` | `app_theme.dart:118` | pill: `8.w`/`4.h` padding, radius `20.r`, optional `13.r` icon + `4.w` gap, label `11.r` bold |
| `AppSectionTitle` | `app_theme.dart:160` | dead; `16.w`/`10.h` padding, right-aligned title + `3.w × 18.h` accent rule |
| `AppTheme.appBar()` | `app_theme.dart:90` | white bar, `elevation: 0`, centred `17.r` bold black87 title, `22.r` back arrow shown only when `Navigator.canPop()` |
| `CustomButton` | `custom_button.dart:6` | legacy: `135.w × 40.h`, radius `7.r`, `2.r` `#BBDEC0` border, square-cornered `ElevatedButton` inside |
| `CustomField` | `custom_textformfield.dart:5` | legacy: `340.w × 60.h`, radius `3.r` outline, `17.r` text, `12.r` hint, RTL default |
| `AuthScaffold` | `auth_widgets.dart:20` | white page, `20.w/4.h/20.w/28.h` scroll padding, subtitle `14.r` black54, `22.h` gap |
| `AuthFieldShell` | `auth_widgets.dart:239` | label `13.r` w600 + `8.h` + `54.h` box radius `14.r` + animated error line `12.r` |
| `AuthField` | `auth_widgets.dart:85` | shell + RTL row, optional `20.r` black38 icon, `15.r` text |
| `AuthPhoneField` | `auth_widgets.dart:160` | shell + **LTR** row: picker, `1 × 24.h` grey divider, digits-only field |
| `AuthPrimaryButton` | `auth_widgets.dart:331` | `54.h`, radius `14.r`, `#306543`, `16.r` bold white, spinner `20.r`/stroke 2.4 |
| `AuthTermsRow` | `auth_widgets.dart:378` | RTL rich text `13.r` + Material `Checkbox` |
| `AppEmptyState` | `empty_state.dart:20` | `84.r` tinted disc, `38.r` icon, title `16.r` bold, message `13.r` line-height 1.5, optional button |
| `CityField` | `city_picker.dart:208` | label `13.r` w600 black54 + `54.h` box radius `14.r` on `#FAFAFA` |
| `CountryCodePicker` | `country_code_picker.dart:12` | flag `18.r` + LTR dial code + `18.r` caret, tap radius `8.r` |
| `ListEndFooter` | `list_footer.dart:11` | error / spinner / "no more" rule / "عرض المزيد" |
| `PaginationFooter` | `pagination_footer.dart:15` | error+retry / spinner `26.r` / nothing |
| `ContractorCard` | `contractor_card.dart:27` | `PressableCard` → `14.r` padded `cardDecoration` |
| `GoodCard` | `good_card.dart:19` | fixed `138.w` tall row: `118.w` image + text column |
| `ProjectCard` | `project_card.dart:42` | `InkWell` → `14.r` padded `cardDecoration` |
| `SectionHeader` | `section_header.dart:14` | icon chip + title `16.r` + subtitle `11.r` + "الكل" pill |
| `SectionDivider` | `section_header.dart:141` | `4.h` tinted band with 10 %-accent hairlines |
| `SectionPlaceholder` | `section_header.dart:165` | tinted rounded box with white disc, `12.5.r` message |
| `RemoteImage` / `RemoteAvatar` | `remote_image.dart:17` / `:270` | variant-aware `<img>` with skeleton placeholder |
| `PressableCard` | `animations.dart:71` | scale `0.97` + opacity `0.92` on press, `140 ms` |
| `SkeletonBox` / `SkeletonCarousel` / `SkeletonList` | `animations.dart:176` / `:264` / `:299` | shimmer placeholders |

### 1.4 The three modal surfaces this area owns

**City sheet** — `showCityPicker(context, {selected, includeAll})`,
`city_picker.dart:21`. `showModalBottomSheet(isScrollControlled: true,
backgroundColor: Colors.transparent)`; the sheet paints its own white body,
`height: 560.h + MediaQuery.paddingOf(context).bottom`, top corners `22.r`.
Contents, top to bottom: `10.h` gap, a `40.w × 4.h` grey-300 grab handle with
radius `4.r`, `14.h`, title `'اختر المدينة'` at `17.r` bold black87, `12.h`,
a `46.h` grey-100 search box (radius `12.r`, `12.w` inset, `20.r` black38
magnifier, RTL field at `15.r`, hint `'ابحث عن مدينة'` at `14.r` grey-400),
`8.h`, then the list. Rows are `18.w × 14.h` padded, `MainAxisAlignment.end`,
separated by `Divider(height: 1.h, color: Colors.black12)`.

**Country sheet** — `country_code_picker.dart:65`. Same modal mechanics but
`padding: EdgeInsets.only(top: 80.h)` instead of a fixed height, body painted
`MyStyles.c1` (`#BBDEC0`), top corners `20.r`, a `40.w × 4.h` **black26** grab
handle, a `12.r`-inset white search field (radius `10.r`, no border, `20.r`
magnifier, hint `'ابحث عن الدولة'`), then a `ListView.builder` with
`16.h` bottom padding. Unsearched it renders `preferred.length +
Countries.all.length + 2` rows: header `'الأكثر استخداماً'`, the preferred
block, header `'كل الدول'`, then everything. Headers are `MyStyles.textsmall`
(15.r) recoloured `#306543` bold, aligned `centerStart`. Rows are `dense`
`ListTile`s: flag `22.r` leading, `nameAr` at 15.r black87, dial code trailing
inside a forced-LTR `Directionality`, `#306543` bold when selected else
black54.

**Support sheet** — `showSupportSheet(context)`, `support_sheet.dart:19`.
`showModalBottomSheet(backgroundColor: Colors.white, isScrollControlled: true,
shape: top corners 18.r)`. `SafeArea` → `16.w/16.h` padding. Title
`'تواصل معنا'` at `18.r` bold `#306543`, `6.h`, subtitle
`'فريق الدعم متاح على الأرقام التالية'` at `13.r` black54, `14.h`, then one
row per entry of `Moderators.phones` (`data.dart:531-534`:
`+966559020008`, `+966539783865`). Each row: `10.h` bottom margin,
`12.w/10.h` padding, `#F6F7F9` ground, radius `12.r`, three `IconButton`s
(`20.r`, `#306543`, `40.w × 40.h` min constraints, zero padding) followed by
an `Expanded` phone number at `15.r` bold black87, `textAlign: left`,
`textDirection: ltr`.

### 1.5 App-level chrome

**AppBar.** `AppTheme.appBar(context, title, {actions, showBack = true})` is the
only bar factory, used at 31 sites across 30 files. White background *and*
`surfaceTintColor: Colors.white` (M3 would otherwise tint it on scroll),
`elevation: 0`, `centerTitle: true`, `automaticallyImplyLeading: false`, and a
leading back button that is drawn **only** when `showBack && Navigator.of(context).canPop()`
(`app_theme.dart:98`). Title `17.r` bold `Colors.black87`; icon `22.r` black87.

**Bottom navigation.** `home_page.dart:361-398`. A `NavigationBarTheme` wrapping
a Material 3 `NavigationBar`:

* `height: 64.h`, `backgroundColor: Colors.white`,
  `surfaceTintColor: Colors.transparent`,
  `indicatorColor: Colors.white.withValues(alpha: 0.6)`,
* labels always shown (`NavigationDestinationLabelBehavior.alwaysShow`),
* `labelTextStyle`: `MyStyles.textsmall` recoloured `#306543`, `11.r`, bold,
* `iconTheme`: `#306543` at `22.r`.

The selected glyph is wrapped in `_LiftedIcon` (`home_page.dart:414-441`):
`TweenAnimationBuilder` 0→1 over `AppMotion.medium` (260 ms) on
`Curves.easeOutBack`, translating `-2 · v` px and scaling `1 + 0.08 · v`. The
publish destination uses `_ActionIcon` (`home_page.dart:457`) — always filled, never selected.

**Dialogs.** Two patterns. `shared.dart:76-86` (`showAlertDialog`) is a
`MyStyles.c2`-backed `AlertDialog` with `10.r` content padding and
`top: 30.h, bottom: 30, left: 20.w, right: 20.w` inset — note the raw,
unscaled `30` on the bottom. The other is `showConfirmDialog` in
`home_dialogs.dart`: a white `AlertDialog`, radius `20.r`, a `MyStyles.c2`
title over a `black87` body, the confirm button `Colors.redAccent` unless the
caller passes `confirmColor`, the cancel button `MyStyles.c2`, both radius
`10.r`. The commission dialog that stood here — a transparent `AlertDialog`
over a white container with one shadow — went with the pledge (owner,
24 Oct 2026; P-3 f496bf8a); the same file's other shape is the exit sheet,
`showExitConfirmSheet`, a bottom sheet (shell.md §6.5).

**Toasts.** `shared.dart:100-116`. `flutter_styled_toast` is used **without a
`StyledToast` ancestor anywhere in the tree**, so every default in
`styled_toast.dart:70-96` applies: text `16.0` white, padding `17 × 10`,
radius `5.0`, `textDirection: TextDirection.ltr`, `textAlign: center`,
fade animation over `400 ms`. The app overrides only:

* `showAlertToast` → `backgroundColor: Colors.redAccent` (`#FF5252`),
* `showDoneToast`  → `backgroundColor: Colors.green` (`#4CAF50`),
* both: `duration: 4 s`, `position: StyledToastPosition.top` (aligned
  `topCenter`, offset `10.0`), `toastHorizontalMargin: 20.w`.

**Snackbars.** `shared.dart:88-98` uses the stock M3 `SnackBar` with
`MyStyles.textsmall` (15.r white) forced RTL. Save buttons raise their own
2-second snackbars (`save_contractor_button.dart:57-65`).

### 1.6 Right-to-left: how the app establishes it

Before `locale: const Locale('ar')` was added, `MaterialApp` fell back to
`en_US` and `Directionality.of` returned LTR everywhere. Roughly twenty screens
had papered over that individually — **20 page files under `lib/ui/pages/`
still wrap their own body in `Directionality(textDirection: TextDirection.rtl)`**,
which is now a no-op (`main.dart:174-193`). (Three further pages —
`welcome_screen.dart`, `otp_page.dart`, `cost_estimator_page.dart` — use
`Directionality` only to force *LTR* islands.) Counted over `lib/`:

| Primitive | Occurrences |
|---|---|
| `TextAlign.right` | 163 |
| `textDirection: TextDirection.rtl` | 115 |
| `TextAlign.center` | 89 |
| `CrossAxisAlignment.start` | 58 |
| `Directionality(` | 51 |
| `EdgeInsetsDirectional` | 44 |
| `TextAlign.start` | 18 |
| `AlignmentDirectional` | 17 |
| `TextAlign.end` | 14 |
| `MainAxisAlignment.start` | 11 |
| `MainAxisAlignment.end` | 8 |
| `CrossAxisAlignment.end` | 6 |
| `TextAlign.left` | 5 |
| `reverse: true` (scrollables) | 4 |

Islands of LTR, all deliberate:

| Site | Why |
|---|---|
| `auth_widgets.dart:191-192` | the whole phone **row**: dial code is the first component of a number |
| `auth_widgets.dart:218-219` | the digits themselves (`textDirection: ltr`, `textAlign: left`) |
| `country_code_picker.dart:47-48`, `:186-187` | dial-code runs |
| `support_sheet.dart:120-122` | the published support number |
| `chat_room_page.dart:481-490` | `_directionOf(text)`: first strong character wins — U+0600–U+06FF ⇒ RTL, A–Z/a–z ⇒ LTR, otherwise RTL |
| `notifications_bell.dart:93`, `reviews/review_widgets.dart:175,321,497`, `rated_workers_carousel.dart:345,404,496,507`, `cost_estimator_page.dart:106,290,357,427`, `otp_page.dart:200,405`, `bid_defaults_page.dart:102`, `verification_page.dart:139`, `sponsored_ad_form_page.dart:351`, `project_plan_editor_page.dart:293`, `quote_form.dart:280`, `blocked_accounts_page.dart:180`, `chats_page.dart:349`, `welcome_screen.dart:219,247`, `profile_sheets.dart:1105` | numerals, counts, money and timestamps |

`reverse: true` scrollables are the chat log (`chat_room_page.dart:289`, `:564`)
and the two admin queues (`sponsored_admin_page.dart:321`,
`reports_admin_page.dart:234`) — vertical reversal, unrelated to direction.

Two mirroring notes worth carrying over:

* `Icons.arrow_forward_ios` is used for "more" in `SectionHeader`
  (`section_header.dart:117-121`) **because Material auto-mirrors it under RTL**
  and it therefore points left. A web port must flip it manually.
* `AppSectionTitle` and `goodes_page.dart:170-176` put the accent rule *last* in
  the `Row` so RTL lands it at the right edge.

Arabic search folding lives in `data/arabic_text.dart:13-45` (`normalizeArabic`):
drops U+0640 tatweel and U+064B–U+0652 harakat, then folds
أ/إ/آ/ٱ/ء→ا, ة→ه, ى→ي, ئ→ي, ؤ→و. Used by `TradePicker`
(`trade_picker.dart:56-60`) and the contractor directory. The city sheet
deliberately does **not** fold — it uses a raw `String.contains`
(`city_picker.dart:70`).

---

## 2. User journeys (numbered, step by step, including every branch)

### 2.1 Choosing a city

1. A `CityField` renders (`city_picker.dart:226-301`): a `13.r` w600 black54
   label, `8.h`, then a `54.h` box — `Colors.grey.shade50` (`#FAFAFA`), radius
   `14.r`, `1 px` border `Colors.grey.shade300` (`#E0E0E0`).
2. `empty = value.trim().isEmpty`.
   * **Empty** → the box shows `hint` (default `'اختر المدينة'`) in
     `Colors.grey.shade400` (`#BDBDBD`) at `15.r`.
   * **Filled** → shows `value` in black87 at `15.r`.
3. The row is force-RTL (`:266-267`): `place_outlined` `20.r` black38, `10.w`,
   `Expanded` text, `keyboard_arrow_down` `22.r` black38.
4. `enabled == false` → `onTap: null`, the whole `InkWell` is inert. Nothing
   else changes visually — there is no disabled styling.
5. Tap → `FocusScope.of(context).unfocus()`, then `showCityPicker(context,
   selected: empty ? null : value)`.
6. The sheet builds `_all` (`city_picker.dart:49-57`): every entry of
   `AllCities.cities` (`data.dart:13`, **139 entries** including the sentinel)
   with `'الكل'` removed, then re-inserted **at the top** when
   `includeAll == true`. `CityField` never passes `includeAll`, so a residence
   picker cannot select "الكل"; filter screens must pass it or the user can
   never clear the filter (`city_picker.dart:16-20`).
7. Typing calls `_onQueryChanged` (`:67-72`): `q = query.trim()`; empty ⇒ all,
   otherwise `_all.where((c) => c.contains(q))`. Raw substring, no folding, no
   case work (Arabic has no case).
8. Branch — no matches: a centred `'لا توجد نتائج'` at `14.r` `Colors.black45`.
9. Branch — matches: `ListView.separated`. Per row:
   * `isSelected = city == widget.selected` ⇒ a `18.r` `#306543` check plus
     `8.w` before the label; the label goes `#306543` bold.
   * `isAll = city == 'الكل'` ⇒ label text is replaced by `'كل المناطق'`,
     coloured `#306543` bold, and an `Icons.public` `17.r` `#306543` is added
     **after** `8.w` of space (so, under RTL, at the left).
   * Neither ⇒ black87, `FontWeight.normal`.
10. Tapping a row pops the sheet with the **raw city string** (`'الكل'`, not
    `'كل المناطق'`). Dismissing without a choice returns `null` and
    `CityField` calls nothing (`:252`).
11. If `error != null`, the box border becomes `Colors.red.shade300` (`#E57373`)
    and a `12.r` `Colors.red.shade700` (`#D32F2F`) line appears `6.h` below.

### 2.2 Choosing a dial code

1. `CountryCodePicker` sits inside `AuthPhoneField`'s LTR row
   (`auth_widgets.dart:195-199`): tap radius `8.r`, padding
   `EdgeInsetsDirectional.only(start: 8.w, end: 4.w)`, contents = flag glyph at
   `18.r`, `4.w`, the dial code in a forced-LTR `Directionality` styled
   `MyStyles.textsmall` recoloured black87 bold (so **15.r**), then
   `Icons.arrow_drop_down` `18.r` black54.
2. `enabled == false` ⇒ `onTap: null`. No visual change.
3. Tap opens the country sheet (§1.4). `_search` has a listener that calls
   `Countries.search(_search.text)` on every keystroke (`:92`).
4. Branch — `_search.text.trim()` empty: preferred block + all countries with
   two headers (`:146-152`).
5. Branch — non-empty: only `_results`, no headers.
6. Selecting pops with the `Country`; `_open` then calls `onChanged(picked)`
   only when non-null (`:31`).

### 2.3 Contacting support

1. `showSupportSheet(context)` opens the white sheet (§1.4).
2. Each number offers three actions, written **first in the row** so RTL puts
   them on the left and the number reads from the right edge
   (`support_sheet.dart:88-89`):
   1. `Icons.chat`, tooltip `'واتساب'` → `openExternalUri(context,
      whatsAppUri(phone:…, message: 'مرحبا، أحتاج مساعدة بخصوص تطبيق مقاولون'))`.
      Failure ⇒ red toast `'الواتساب غير مثبت على هذا الجهاز'`.
   2. `Icons.call`, tooltip `'اتصال'` → `tel:$phone`. Failure ⇒
      `'تعذر بدء الاتصال من هذا الجهاز'`.
   3. `Icons.copy`, tooltip `'نسخ الرقم'` → `Clipboard.setData`, then, **only if
      `context.mounted`**, green toast `'تم نسخ الرقم'`.
3. `openExternalUri` (`shared.dart:23-37`) deliberately never calls
   `canLaunchUrl` first: on Android 11+ that answers from the manifest
   `<queries>` list and can report `false` for an installed app. It attempts
   `launchUrl(uri, mode: LaunchMode.externalApplication)` inside a `try`,
   treats any throw as `launched = false`, re-checks `context.mounted`, and
   shows the failure toast.

### 2.4 Reaching the tail of a paginated list

Two footers exist; a rebuild needs both because different screens use each.

**`ListEndFooter`** (`list_footer.dart:49-142`) resolves in this order:

1. `error != null` → `18.h` vertical padding, centred message at `13.r`
   `Colors.red.shade700`; if `onRetry != null`, a `TextButton`
   `'إعادة المحاولة'` at `13.r` bold `#306543`.
2. `loading` → `18.h` padding, centred `22.r × 22.r`
   `CircularProgressIndicator(strokeWidth: 2.4, color: #306543)`.
3. `completed` → `18.h` padding, a centred row: `24.w × 1` rule at 30 %
   `#306543`, `10.w`, `endLabel` (default `'لا توجد عناصر أخرى'`) at `12.r`
   in 75 % `#306543`, `10.w`, the mirror rule.
4. `onLoadMore != null` → `10.h` padding, centred `TextButton`
   `'عرض المزيد'` at `13.r` bold `#306543`. This branch exists for the case a
   scroll listener cannot cover: a list too short to scroll while more pages
   remain (`list_footer.dart:36-43`).
5. Otherwise → `SizedBox(height: 8.h)`.

**`PaginationFooter`** (`pagination_footer.dart:48-110`):

1. `error != null` → padding `top 16.h / bottom 24.h`; message from
   `PaginationFooter.messageFor(error)` at `13.r` `Colors.redAccent`, `8.h`,
   then an `ElevatedButton` on `#306543`, radius `8.r`, `18.w` horizontal
   padding, containing `Icons.refresh` `16.r` white + `6.w` +
   `'إعادة المحاولة'` at `13.r` white.
2. `completed` → `SizedBox.shrink()` — deliberately nothing, so the list does
   not end under a spinner that never resolves.
3. Otherwise → padding `16.h/24.h`, centred `26.r × 26.r`
   `CircularProgressIndicator(strokeWidth: 2.5, color: #306543)`.

### 2.5 Landing on an empty list

1. `AppEmptyState` centres a `min`-height column inside `32.w × 32.h` padding.
2. `_Disc` (`empty_state.dart:123-159`): an `84.r` circle filled `_disc`,
   containing a `38.r` icon coloured `_accent`.
   * `tone == neutral` ⇒ `_accent = AppTheme.accent` (`#306543`),
     `_disc = AppTheme.tint` (`#BBDEC0`).
   * `tone == error` ⇒ `_accent = #C62828`, `_disc = #C62828` at 8 % alpha.
3. `reduceMotion(context)` true ⇒ the disc renders statically. Otherwise it
   scales 0→1 over `AppMotion.deliberate` (520 ms) on `Curves.easeOutBack`,
   with opacity `value.clamp(0.0, 1.0)` — the clamp exists because
   `easeOutBack` overshoots past 1 and `Opacity > 1` asserts in debug
   (`empty_state.dart:152-155`).
4. `16.h`, then the title in a `FadeSlideIn(delay: 60 ms)`: `16.r` bold
   `Colors.black87`, centred.
5. Branch — `message != null`: `6.h`, then `FadeSlideIn(delay: 110 ms)` with
   `13.r`, `height: 1.5`, `Colors.black54`, centred.
6. Branch — `actionLabel != null && onAction != null` (**both**, or nothing is
   drawn — asserted by `empty_state_test.dart:74-97`): `18.h`, then
   `FadeSlideIn(delay: 160 ms)` around an `ElevatedButton` — background
   `_accent`, foreground white, `elevation: 0`, padding `22.w × 12.h`, radius
   `12.r`, label `14.r` bold.

### 2.6 Pressing a card

1. `PressableCard` (`animations.dart:71-120`) wraps the child in a
   `GestureDetector(behavior: HitTestBehavior.opaque)`.
2. `onTapDown` ⇒ `pressed = true`; `onTapUp` and `onTapCancel` ⇒ `false`.
   `setPressed` short-circuits when the value is unchanged **or** the state is
   unmounted (`:92-95`).
3. `down = pressed && !reduceMotion(context)`.
4. `AnimatedScale(scale: down ? widget.scale : 1)` over `AppMotion.fast`
   (140 ms), `Curves.easeOutCubic`, wrapping
   `AnimatedOpacity(opacity: down ? 0.92 : 1)` over the same 140 ms (default
   linear curve).
5. Default `scale` is `0.97`; `SectionHeader`'s "الكل" pill and the avatar in
   `HomeHeader` use `0.94` and `0.93` (`section_header.dart:96`, `:233`,
   `home_header.dart:100`).
6. `ContractorCard` and `GoodCard` use `PressableCard`; `ProjectCard` uses a
   plain `InkWell(borderRadius: AppTheme.radius)` — an ink ripple, not a dip.
   That inconsistency is in the source (`project_card.dart:62-64` vs
   `contractor_card.dart:85`, `good_card.dart:37`).

### 2.7 Filling in an auth field

1. `AuthFieldShell` renders label → `8.h` → box → animated error slot.
2. `Focus(canRequestFocus: false, onFocusChange: …)` reports descendant focus
   and stores `_focused` (`auth_widgets.dart:279-285`).
3. The box is an `AnimatedContainer` over `AppMotion.fast` (140 ms) /
   `Curves.easeOutCubic`, `height: 54.h`, radius `14.r`:

   | State | Fill | Border colour | Border width |
   |---|---|---|---|
   | `hasError` | `Colors.red.shade50` at 50 % alpha | `Colors.red.shade300` `#E57373` | `1` |
   | focused, no error | `Colors.grey.shade50` `#FAFAFA` | `#306543` | `1.6` |
   | idle | `Colors.grey.shade50` `#FAFAFA` | `Colors.grey.shade300` `#E0E0E0` | `1` |

   Border widths are **raw logical pixels**, not `.r`.
4. The label recolours to `#306543` while `_focused && !hasError`, else
   `Colors.black54` (`:271`).
5. The error slot is an `AnimatedSize` (140 ms, `AppMotion.emphasized`,
   `alignment: topCenter`) so the form grows rather than jumping
   (`:309-324`). Empty state is `SizedBox(width: double.infinity)`, not
   `shrink()` — that is what keeps the column's width stable.
6. `AuthPhoneField` additionally installs
   `FilteringTextInputFormatter.digitsOnly` and
   `LengthLimitingTextInputFormatter(15)` (`:211-214`), so `'+966 5a1٢2b'`
   becomes `'966512'` — asserted by `phone_field_direction_test.dart:72-86`.

---

## 3. State model

### 3.1 Process-global

| Holder | Kind | Contents | Lifetime |
|---|---|---|---|
| `ScreenUtil()` | package singleton, `screen_util.dart:17` | `_uiSize = Size(400, 800)`, `_data` (a `MediaQueryData` built from the `FlutterView`), `_orientation`, `_minTextAdapt = false`, `_splitScreenMode = false`, `fontSizeResolver = FontSizeResolvers.width` | process |
| `MyStyles.c1`, `.c2` | **non-`const` mutable statics** (`my_style.dart:6-7`) | the brand pair | process |
| `MyStyles.textLarge/​textMedium/​textsmall` | mutable statics, **evaluated once at class-load time** | see §3.3 | process |
| `AppTheme.*` | `abstract class` with getters | recomputed per read | n/a |
| `HomeStyle.*` | static getters | recomputed per read | n/a |

`MyStyles.textLarge`, `textMedium` and `textsmall` are `static TextStyle`
*fields*, not getters. Their `50.r` / `22.spMin` / `15.r` are resolved the
first time `MyStyles` is touched and are **never recomputed**. On a phone this
never matters. On a resizable window it does — see §9.4.

### 3.2 Per-widget state

| Class | Field | Meaning |
|---|---|---|
| `_CitySheetState` | `_search` (`TextEditingController`), `_results` (`List<String>`, initialised `late … = _all`) | live filter; `_search` disposed in `dispose` |
| `_CountrySheetState` | `_search`, `_results = Countries.all` | listener added in `initState`, removed **and** disposed in `dispose` (`:85-90`) |
| `_AuthFieldShellState` | `_focused` (`bool`) | drives label colour, border colour and border width |
| `_PressableCardState` | `pressed` (`bool`) | drives scale/opacity |
| `_ShimmerScopeState` | `_controller` (`AnimationController`, `repeat()`ing at 1250 ms) | one clock for every descendant `SkeletonBox` |
| `_SkeletonBoxState` | `_own` (`AnimationController?`) | created lazily **only** when no `ShimmerScope` is above; disposed and nulled the moment one appears (`animations.dart:203-215`) |
| `_HomePageState` | `tabFade` (`AnimationController`, 260 ms, `value: 1`), `currentIndex`, `visitedTabs` | tab cross-fade + lazy tab construction |

### 3.3 Derived values

```
MyStyles.c1        = Color.fromRGBO(187, 222, 192, 1.0)   -> #BBDEC0
MyStyles.c2        = Color.fromRGBO( 48, 101,  67, 1.0)   -> #306543
MyStyles.textLarge = fontSize 50.r,      color black,  weight normal   [DEAD]
MyStyles.textMedium= fontSize 22.spMin,  color white,  weight bold
MyStyles.textsmall = fontSize 15.r,      color white,  weight normal

AppTheme.surface       = Colors.white              #FFFFFF
AppTheme.card          = Colors.white              #FFFFFF
AppTheme.tint          = MyStyles.c1               #BBDEC0
AppTheme.accent        = MyStyles.c2               #306543
AppTheme.border        = Colors.grey.shade300      #E0E0E0
AppTheme.divider       = Colors.black12            rgba(0,0,0,0.1216)
AppTheme.textPrimary   = Colors.black87            rgba(0,0,0,0.8667)
AppTheme.textSecondary = Colors.black54            rgba(0,0,0,0.5412)
AppTheme.textFaint     = Colors.black38            rgba(0,0,0,0.3804)
AppTheme.radius        = BorderRadius.circular(16.r)
AppTheme.title         = 16.r bold  textPrimary
AppTheme.body          = 14.r       textPrimary
AppTheme.caption       = 12.r       textSecondary
AppTheme.sectionTitle  = 16.r bold  accent

HomeStyle.cardRadius   = 16.r
HomeStyle.chipRadius   = 14.r
HomeStyle.pagePaddingH = 16.w
HomeStyle.pagePadding  = EdgeInsets.symmetric(horizontal: 16.w)
HomeStyle.sectionTitle = MyStyles.textMedium recoloured #306543, 18.r  (bold)
HomeStyle.seeMore      = MyStyles.textsmall recoloured #306543, 13.r, bold
HomeStyle.emptyState   = MyStyles.textsmall recoloured #306543 @75%, 13.r
```

### 3.4 What is not state here

No cubit, no `ChangeNotifier`, no `SharedPreferences`, no stream. The design
system reads exactly three ambient values: `Directionality.of(context)`,
`MediaQuery.disableAnimationsOf(context)` (via `prefersReducedMotion`,
`motion.dart:54-55`) and `MediaQuery.paddingOf(context)` / `.viewInsets` for
sheet insets. `RemoteImage` additionally reads
`MediaQuery.devicePixelRatioOf(context)` (`remote_image.dart:85`).

---

## 4. Firestore reads and writes (exact paths, filters, orderBy, limits, cursors)

**Not applicable.** No file in this area opens a `CollectionReference`,
`DocumentReference`, query or snapshot listener. Two qualifications:

1. **The city list is not from Firestore.** `showCityPicker` reads
   `AllCities.cities`, a `static const` list of 139 strings compiled into the
   app at `mobile-app/lib/data.dart:13`. Likewise `Countries.all` /
   `Countries.preferred` (`lib/data/countries.dart`), `jobs` (80 trades,
   `data.dart`), and `Moderators.phones` (two numbers, `data.dart:531-534`).
   None is server-driven, so none can be changed without shipping a build.
2. **The pinned-list contract.** `city_picker.dart:8-14` records *why* the
   picker exists: registration once took the city as free text, so any typo
   stored a value the search and filter screens — which compare against
   `AllCities.cities` **by equality** — could never match. A web rebuild that
   reintroduces a free-text city field silently breaks every city filter in
   `contractors.md` and `requests.md`.

`ImageDiskCache` (used by `RemoteImage`) writes to the device's cache
directory, not Firestore.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

**Not applicable.** No `FirebaseFunctions` / `httpsCallable` in this area. The
only outbound calls are OS URI hand-offs from `support_sheet.dart` through
`shared.dart:23-37`:

| Call | URI | Success | Failure |
|---|---|---|---|
| WhatsApp | `whatsapp://send?phone=<pct-encoded>&text=<pct-encoded>` (`shared.dart:45-50`) | app opens | red toast `'الواتساب غير مثبت على هذا الجهاز'` |
| Dial | `tel:+966559020008` | dialer opens | red toast `'تعذر بدء الاتصال من هذا الجهاز'` |
| Copy | `Clipboard.setData` | green toast `'تم نسخ الرقم'` | none — the platform call is treated as infallible |

`whatsAppUri` percent-encodes both components. `shared.dart:39-44` records the
bug that motivated it: the Arabic greeting used to be interpolated raw, so any
`#` would have truncated the message into a fragment WhatsApp never sees.
`whatsAppShareUri` (`:60-64`) is the recipient-less variant used as the app's
share sheet.

---

## 6. Validation rules and error states (exact messages, Arabic where the app shows Arabic)

### 6.1 Strings this area owns

| String | Where | Style |
|---|---|---|
| `اختر المدينة` | city sheet title (`city_picker.dart:101`) and `CityField.hint` default (`:214`) | 17.r bold black87 / 15.r grey-400 |
| `المدينة` | `CityField.label` default (`:213`) | 13.r w600 black54 |
| `ابحث عن مدينة` | city search hint (`:135`) | 14.r `#BDBDBD` |
| `لا توجد نتائج` | city search, zero matches (`:152`) | 14.r `Colors.black45` |
| `كل المناطق` | label rendered for the `'الكل'` sentinel (`:177`) | 15.r bold `#306543` |
| `ابحث عن الدولة` | country search hint (`country_code_picker.dart:125`) | Material default |
| `الأكثر استخداماً` / `كل الدول` | country sheet headers (`:147`, `:151`) | 15.r bold `#306543` |
| `تواصل معنا` | support sheet title (`support_sheet.dart:46`) | 18.r bold `#306543` |
| `فريق الدعم متاح على الأرقام التالية` | support subtitle (`:56`) | 13.r black54 |
| `واتساب` / `اتصال` / `نسخ الرقم` | support tooltips (`:94`, `:104`, `:110`) | — |
| `مرحبا، أحتاج مساعدة بخصوص تطبيق مقاولون` | prefilled WhatsApp body (`:34`) | — |
| `تم نسخ الرقم` | success toast (`:113`) | green toast |
| `الواتساب غير مثبت على هذا الجهاز` | failure toast (`:96`) | red toast |
| `تعذر بدء الاتصال من هذا الجهاز` | failure toast (`:105`) | red toast |
| `لا توجد عناصر أخرى` | `ListEndFooter.endLabel` default (`list_footer.dart:19`) | 12.r `#306543` @75 % |
| `إعادة المحاولة` | both footers (`list_footer.dart:64`, `pagination_footer.dart:81`) | 13.r bold |
| `عرض المزيد` | `ListEndFooter` load-more (`list_footer.dart:129`) | 13.r bold `#306543` |
| `الكل` | `SectionHeader` see-more pill (`section_header.dart:107`) | 11.r bold `#306543` |
| `موثق` | `VerifiedBadge` label form (`verified_badge.dart:62`) | 10.r bold `#306543` |
| `موثق — تم التحقق من وثائق هذا المقاول` | `VerifiedBadge` tooltip (`:45`) | — |
| `حساب منشأة` | company tooltip on `ContractorCard` (`contractor_card.dart:145`) | — |
| `غير متاح حاليًا` | busy pill (`contractor_card.dart:68`) | 9.r bold `#B07A05` |
| `جديد` | unrated contractor chip (`contractor_card.dart:218`) | 11.r bold black54 on `#F5F5F5` |
| `مباع` | sold badge (`good_card.dart:123`) | 9.r bold `#B07A05` on `#14B07A05` |
| `السعر عند الطلب` | unusable price (`good_card.dart:196`) | 12.r `Colors.black45` |
| `ر.س` | currency prefix (`good_card.dart:214`) | 10.r `#306543` |
| `عاجل` | `_UrgentChip` (`project_card.dart:34`) | 11.r bold `#C62828` on `#14C62828` |
| `مفتوح` | open status pill (`project_card.dart:232`) | 11.r bold `#306543` on `#BBDEC0` |
| `طلب قديم` | stale ≥ 90 days (`project_card.dart:296`) | 11.r bold `#B07A05` on `#14B07A05` |
| `N متقدم` / `N مشاهدة` / `N صور` / `N عمل منجز` | card counters | 11.r |
| `إزالة من المفضلة` / `حفظ في المفضلة` | heart tooltip (`save_contractor_button.dart:43`) | — |
| `تمت الإضافة إلى المفضلة` / `تمت الإزالة من المفضلة` | 2 s snackbar (`:61`) | RTL, right-aligned |
| `مُموّل` | sponsored badge (`sponsored_card.dart:66`) | 10.r bold `#B8860B` |
| `يمكنك اختيار N تخصصات على الأكثر` | trade cap snackbar (`trade_picker.dart:75`) | right-aligned |
| `لا يوجد تخصص بهذا الاسم` | trade search empty (`trade_picker.dart:114`) | 12.r black54 |
| `ابحث عن تخصص` | trade search hint (`trade_picker.dart:98`) | 12.r black38 |
| `ابحث عن خدمة` | browse search hint (`browse_page.dart:181`) | 13.r black38 |
| `مسح البحث` / `عرض شبكي` / `عرض قائمة` | browse tooltips | — |
| `أوافق على ` + `الشروط والأحكام` | terms row (`auth_widgets.dart:402`, `:407`) | 13.r black87 + 13.r bold underlined `#306543` |
| `رقم الجوال` | phone field label (`auth_widgets.dart:181`) | 13.r w600 |
| `5XXXXXXXX` | phone hint (`auth_widgets.dart:225`) | 14.r `#BDBDBD` |

### 6.2 `PaginationFooter.messageFor(error)`

`pagination_footer.dart:34-45` — the only error-code → Arabic map in the design
system. Port it verbatim:

```
'permission-denied' | 'unauthenticated'   -> 'لا تملك صلاحية عرض هذه البيانات'
'unavailable'       | 'deadline-exceeded' -> 'تعذر الاتصال، تحقق من الإنترنت'
default                                    -> 'تعذر تحميل المزيد'
```

`ListEndFooter` does **not** map codes; its caller passes a ready string.

### 6.3 Length caps enforced at the point of entry

* `CustomField.maxLength` (`custom_textformfield.dart:48-54`) — a hard cap on
  the field itself, because "every form in the app was unbounded: whatever was
  pasted in went to Firestore verbatim", and a document over 1 MiB is rejected
  outright.
* The counter is suppressed unless the cap **and** multi-line are both set:
  `counterText: (maxLength != null && (maxLines ?? 1) > 1) ? null : ''`
  (`:83`).
* `AuthField.maxLength` (`auth_widgets.dart:110-113`) with
  `counterText: ''` always (`:143`).
* `AuthPhoneField`: digits only, max 15 (`:211-214`).
* `TradePicker.maxSelection` defaults to `5`; exceeding it shows a snackbar
  rather than silently ignoring the tap (`trade_picker.dart:70-81`).

### 6.4 Error tone

There is exactly one *design-level* error tone: `EmptyStateTone.error`
(`empty_state.dart:120`) ⇒ `#C62828` on `#C62828` @ 8 %. Everything else uses
one of `Colors.red.shade700` (`#D32F2F`, 20 sites, inline field errors),
`Colors.redAccent` (`#FF5252`, 15 sites, toasts and admin destructive
buttons), `Colors.red.shade300` (`#E57373`, 4 sites, error borders) or
`Colors.red.shade50` (`#FFEBEE`, error fills). `empty_state_test.dart:114-138`
pins the `#C62828` value.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

### 7.1 The vocabulary — `AppMotion` (`motion.dart:13-47`)

| Token | Value | Documented use |
|---|---|---|
| `fast` | **140 ms** | press feedback, chip toggles — anything that must feel instant |
| `medium` | **260 ms** | the default: card entrances, cross-fades, expanding sections |
| `slow` | **340 ms** | page transitions, anything crossing a large distance |
| `deliberate` | **520 ms** | once-per-screen moments, e.g. an empty state settling in |
| `shimmer` | **1250 ms** | one sweep of a loading shimmer |
| `stagger` | **55 ms** | delay between neighbouring items in a staggered list |
| `maxStaggerIndex` | **6** | items past this animate together |
| `enter` | `Curves.easeOutCubic` = `cubic-bezier(0.215, 0.61, 0.355, 1)` | things arriving |
| `exit` | `Curves.easeInCubic` = `cubic-bezier(0.55, 0.055, 0.675, 0.19)` | things leaving |
| `emphasized` | `Cubic(0.2, 0, 0, 1)` = `cubic-bezier(0.2, 0, 0, 1)` | movement that is itself the point |
| `pop` | `Curves.easeOutBack` = `cubic-bezier(0.175, 0.885, 0.32, 1.275)` | something appearing from nothing (overshoots past 1) |

`motion_test.dart:11-43` asserts the ordering (`fast < medium < slow <
deliberate`), that all are positive, and that the worst-case stagger
(`6 × 55 + 260 = 590 ms`) stays under 1000 ms.

### 7.2 Reduced motion

`prefersReducedMotion(context) => MediaQuery.disableAnimationsOf(context)`
(`motion.dart:54-55`), re-exported as `reduceMotion` from
`animations.dart:12` so existing call sites did not have to change. **Every**
animation in this area is required to degrade to a static frame; the ones that
do, and how:

| Widget | Reduced-motion behaviour |
|---|---|
| `_Disc` (empty state) | returns the static disc (`empty_state.dart:144`) |
| `FadeSlideIn` | returns `child` (`animations.dart:383`) |
| `EntranceAnimation` | returns `child` (`animations.dart:37`) |
| `PressableCard` | `down` forced false, so scale and opacity stay at 1 (`animations.dart:99-100`) |
| `SkeletonBox` | returns the un-swept box (`animations.dart:228`) |
| `AnimatedCount` | calls `builder(context, value)` directly (`animations.dart:351`) |
| `RemoteImage` | skips the `AnimatedSwitcher` (`remote_image.dart:240`) |
| `_LiftedIcon` | returns the plain glyph (`home_page.dart:426`) |
| `AppPageRoute` / `AppPageTransitionsBuilder` | plain `FadeTransition` (`motion.dart:100-102`) |
| `AppModalRoute` | plain `FadeTransition` (`motion.dart:185-187`) |
| `SplashPage` | dwell drops from 1850 ms to 700 ms (`splash_page.dart`) |

`empty_state_test.dart:141-165` asserts that after a **single** `pump` under
`disableAnimations: true`, every `Opacity` in the tree is exactly `1.0`.

### 7.3 Component animations

| Trigger | Duration | Curve | Property |
|---|---|---|---|
| Empty-state disc appears | 520 ms | `easeOutBack` | `Transform.scale` 0→1 **and** `Opacity` `clamp(0,1)` |
| Empty-state title | 520 + 60 = 580 ms total, `Interval(60/580, 1)` | `easeOutCubic` | opacity 0→1 + translateY `12 → 0` |
| Empty-state message | 520 + 110 = 630 ms, `Interval(110/630, 1)` | `easeOutCubic` | same |
| Empty-state action | 520 + 160 = 680 ms, `Interval(160/680, 1)` | `easeOutCubic` | same |
| `FadeSlideIn` generic | `520 + delay`, `Interval(delay/total, 1)` | `easeOutCubic` | opacity + translateY (`offset` default **12** raw px) |
| `EntranceAnimation` item *i* | `260 + min(i,6)·55`, `Interval(delay/total, 1)` | `easeOutCubic` | opacity + translate: horizontal ⇒ `dx = rtl ? -18 : 18` and `dy = 0`; vertical ⇒ `dx = 0`, `dy = 14` (raw px) |
| Card press down/up | 140 ms | `easeOutCubic` (scale) / linear (opacity) | `scale → 0.97` (or 0.94/0.93), `opacity → 0.92` |
| Auth field focus/blur/error | 140 ms | `easeOutCubic` | `AnimatedContainer` fill, border colour, border width |
| Auth field error appears/leaves | 140 ms | `Cubic(0.2,0,0,1)` | `AnimatedSize`, `alignment: topCenter` |
| OTP digit box fills | 140 ms | `easeOutCubic` | `AnimatedContainer` fill + border (`otp_page.dart:461-478`) |
| Skeleton shimmer | 1250 ms, `repeat()` | linear | `ShaderMask`, `BlendMode.srcATop`, `LinearGradient` transparent → `white@0.65` → transparent, stops `[t-0.3, t, t+0.3]` each clamped 0..1 with `t = clock.value·2 - 1`; begin `Alignment(rtl ? 1 : -1, -0.3)`, end `Alignment(rtl ? -1 : 1, 0.3)` |
| Image decoded/painted | 260 ms | `easeOutCubic` in | `AnimatedSwitcher` placeholder → image; skipped when `wasSynchronouslyLoaded` |
| Counter arrives / changes | 520 ms (overridable) | `easeOutCubic` | tween 0 → value, formatting owned by the caller |
| Tab switch | 260 ms | driven by `tabFade` controller | `Opacity` + `Transform.scale(0.98 + 0.02·v)` (`home_page.dart:332-342`) |
| Selected nav glyph | 260 ms | `easeOutBack` | translateY `-2·v`, scale `1 + 0.08·v` |
| Toast in/out | 400 ms (package default) | package default | fade |

### 7.4 Page transitions

`AppPageRoute` (`motion.dart:73-143`), registered on
`ThemeData.pageTransitionsTheme` for **Android only** via
`AppPageTransitionsBuilder` — so it reaches all ~37
`Navigator.push(MaterialPageRoute(...))` sites without touching them.
iOS deliberately keeps `CupertinoPageTransitionsBuilder`, because that is what
provides the interactive swipe-back gesture (`motion.dart:154-158`).

* `transitionDuration` 340 ms, `reverseTransitionDuration` 260 ms.
* `_travel = 40` **raw logical px** (`motion.dart:92`).
* `sign = rtl ? 1 : -1` (`motion.dart:107-108`).
* Incoming page: `CurvedAnimation(curve: emphasized, reverseCurve: exit)`,
  `translateX((1 - enter) · 40 · -sign)`, `opacity: enter`.
* Outgoing page: same curve on `secondaryAnimation`,
  `translateX(-leave · 40 · 0.6 · sign)`, `opacity: 1 - leave·0.35`.
* Under RTL a push therefore brings the new page in from the **left** and pushes
  the old one left too, "like a filmstrip advancing".

`AppModalRoute` (`motion.dart:175-201`): `fullscreenDialog: true`, 340 ms /
260 ms, slide from `Offset(0, 0.06)` (6 % of the page height) to zero on
`emphasized`, plus a fade.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

Design tokens are not access-controlled; nothing here reads `userPhone` or a
Firebase session. Four places where the *visual* encodes an authorisation fact:

1. **`VerifiedBadge`** (`verified_badge.dart:21-73`) is drawn **only** for
   `VerificationStatus.verified`, "a status no client SDK can write, enforced in
   `firestore.rules`. That restriction is what the badge means; without it this
   is decoration" (`:8-12`). It replaced a badge drawn for anyone whose
   commercial-registration field was merely non-empty — typing `1` earned a
   checkmark. `pending` deliberately renders nothing.
2. **The company icon** on `ContractorCard` (`contractor_card.dart:142-149`) is
   `Icons.business_center_outlined` in `AppTheme.textFaint`, explicitly **not**
   `Icons.verified`: it describes the account rather than vouching for it.
   `_isCompany` is `worker.serial.trim().isNotEmpty` (`:50`) — a self-declared
   field, which is exactly why it must not look like a trust mark.
3. **The sponsored palette** (`sponsored_card.dart:19-33`) is amber precisely
   because nothing else in the app is: "Dressing a paid placement in the brand
   colour is how an ad ends up looking like editorial content, which is the one
   thing an ad label exists to prevent." The badge also *says* `مُموّل` rather
   than relying on colour alone, so the disclosure survives a reader who cannot
   distinguish amber from green.
4. **`Moderators.phones`** (`data.dart:531-534`) is the published support list;
   `Moderators.contains(phone)` is the admin check used elsewhere. The support
   sheet exposes the numbers to **everyone**, guests included — App Store
   guideline 1.2 requires published contact details users can actually reach
   (`support_sheet.dart:10-18`).

`SaveContractorButton` works for guests: the shortlist is device-local first,
and passes `ownerPhone: isGuestUser ? '' : (userPhone ?? '')`
(`save_contractor_button.dart:52-55`).

---

## 9. Edge cases, races and guards

### 9.1 The `.w` / `.h` / `.r` mixing hazard — `GoodCard`'s fixed height

`good_card.dart:41-61` is the canonical bug report:

> This was `122.w` while the padding and gaps below were `.h`: ScreenUtil scales
> those by the display's height ratio and `.w` by its width ratio, so on
> anything taller than the 400×800 design the contents grew faster than the box
> holding them. A name that wrapped to a second line then overflowed — the
> marketplace list painted the yellow-and-black stripe over the seller row,
> "BOTTOM OVERFLOWED BY 1.7 PIXELS".

The fix was to move **everything inside the card** to `.w` as well: height
`138.w`, image `118.w × 138.w`, padding `12.w × 10.w`, gaps `6.w`, price-chip
vertical padding `3.w`. Any web port that reintroduces two different scale axes
inside one fixed-height box reproduces the overflow.

### 9.2 `easeOutBack` overshoot vs. `Opacity`

`empty_state.dart:151-156` clamps the tween value before handing it to
`Opacity`, because `Curves.easeOutBack` exceeds 1.0 and `Opacity > 1` is an
assertion failure in debug. `_LiftedIcon` uses the same curve but only for
`translate`/`scale`, so it needs no clamp.

### 9.3 `PressableCard` unmount race

`setPressed` (`animations.dart:92-95`) returns early when
`pressed == value || !mounted`. Without the `mounted` check, a tap that
navigates away (the card is disposed between `onTapDown` and `onTapUp`) would
`setState` on a dead element.

### 9.4 `MyStyles` text styles are resolved once

They are `static TextStyle` fields, not getters, so their `.r`/`.spMin` are
evaluated at first class-load and frozen. Every other token in the app is a
getter and re-resolves per read. On a phone the window never resizes so the two
agree; in a browser, or on a foldable, they diverge the instant the viewport
changes — `MyStyles.textsmall` keeps the size it had at first paint while
`AppTheme.body` follows. **A web port must make these reactive.**

### 9.5 `SkeletonBox` ticker ownership

`_clock()` (`animations.dart:203-215`) prefers an inherited `ShimmerScope`
clock and, on finding one, disposes its own controller and nulls the field. The
comment explains the design reason: "twenty independently-started controllers
produce twenty sweeps out of phase with each other, which looks like static
rather than loading."

### 9.6 `RemoteImage` with a non-finite box

`remote_image.dart:81-83` short-circuits when `width` or `height` is not
finite, because `(width * ratio).round()` throws on infinity — "a
`width: double.infinity` on the good header once took the whole page down with
`Unsupported operation: Infinity or NaN`".

### 9.7 `RemoteImage` decode axis

`_decodedAt` (`remote_image.dart:181-201`) pins **one** axis for
`cover`/`fitWidth`/`fitHeight`, because `ResizeImagePolicy.fit` is
contain-shaped and handing a contained bitmap to a `cover` paint blows it back
up. Measured case: "On a 118×138 marketplace card at 3× that came to decoding a
landscape photo at 363×272 and then stretching it to 363×426: a 57 % blow-up".
For `cover` it pins the box's **longer** axis.

### 9.8 `CustomField.enabled` dead initializer

`custom_textformfield.dart:40-46`: the field carried `= true` that could never
take effect, since the `this.enabled` initializing formal runs after it. `null`
already means enabled to `TextField`, so behaviour is unchanged — but a web
port that reads `enabled ?? false` inverts the whole app's forms.

### 9.9 The service-icon lookup trims

`serviceIcon(job) => _icons[job.trim()] ?? Icons.handyman_outlined`
(`service_icons.dart:12-13`). Verified against the source: `jobs` in
`data.dart` holds **80** trades, `_icons` holds **80** keys, every trade
resolves, and exactly one trade — `' نقل عفش'` — carries a leading space. A
lookup on the raw string would silently fall through to the default for it.

### 9.10 Sheet insets

Both pickers grow by the home-indicator inset and pad by the same amount, so
the list keeps its height and the last row stays tappable:
`height: 560.h + MediaQuery.paddingOf(context).bottom` with
`padding: EdgeInsets.only(bottom: …bottom)` (`city_picker.dart:82-83`);
country sheet pads only (`country_code_picker.dart:103`). The city sheet also
sits inside `EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom)`
so the keyboard pushes it up (`city_picker.dart:77-78`).

### 9.11 `AppTheme.appBar` and a root route

`showBack && Navigator.of(context).canPop()` (`app_theme.dart:98`) means the
back button vanishes on a first route. In a browser, "can pop" is not the same
question as "has history" — see §10.11.

### 9.12 Toasts render LTR

Because no `StyledToast` ancestor exists, `textDirection` defaults to
`TextDirection.ltr` (`styled_toast.dart:92`). Arabic still reads correctly
through the bidi algorithm, but leading/trailing punctuation and mixed
Latin/Arabic strings resolve at the wrong end. Reproduce the defect only if you
want byte-identical behaviour; otherwise set `dir="rtl"` and note the deviation.

### 9.13 `showAlertDialog`'s unscaled inset

`shared.dart:82` reads `EdgeInsets.only(top: 30.h, bottom: 30, left: 20.w,
right: 20.w)` — `bottom` is a raw `30`, not `30.h`. On a device taller than the
design frame the dialog is asymmetric. Carry it or fix it, but know it is
there.

### 9.14 `SectionDivider` was tuned down twice

`section_header.dart:145-149`: "At 9.h with an 18.h margin this was ~21dp of
nothing between every pair of sections, and on a 640dp-tall phone three of them
cost enough height to push the last carousel entirely under the bottom bar."
Now `4.h` tall with a `4.h` top margin. `SectionHeader`'s own padding was
likewise trimmed from 18/12 to `8.h`/`4.h` (`:37-45`). These are load-bearing
numbers on a short viewport.

---

## 10. Web conversion notes (no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 The ScreenUtil frame, exactly

`flutter_screenutil-5.9.3` resolves the suffixes as follows
(`lib/src/screen_util.dart:216-258`, `lib/src/size_extension.dart:7-34`), with
this app's configuration substituted in:

```
screenWidth  = the FlutterView's logical width      (whole window)
screenHeight = the FlutterView's logical height     (whole window)

scaleWidth  = screenWidth  / 400
scaleHeight = screenHeight / 800          (splitScreenMode = false)
scaleText   = scaleWidth                  (minTextAdapt = false)

n.w      = n * scaleWidth
n.h      = n * scaleHeight
n.r      = n * min(scaleWidth, scaleHeight)
n.sp     = n * scaleWidth                 (fontSizeResolver = FontSizeResolvers.width)
n.spMin  = min(n, n.sp)
n.spMax  = max(n, n.sp)
n.dm     = n * max(scaleWidth, scaleHeight)
n.dg     = n * scaleWidth * scaleHeight
n.sw     = screenWidth  * n
n.sh     = screenHeight * n
```

Measured usage across `lib/`: **`.r` 1410 sites, `.h` 972, `.w` 674, `.spMin`
1** (`MyStyles.textMedium`). `.sp`, `.spMax`, `.sw`, `.sh`, `.dm`, `.dg` are
never used. So the whole app is three ratios, and `.r` is the dominant one.

Which ratio `.r` picks depends on the aspect ratio: `min` selects **width**
whenever `screenWidth / screenHeight < 0.5`, i.e. whenever the viewport is
taller than 2:1. Most phones are; the iPhone SE is not.

| Device (logical px) | `scaleWidth` | `scaleHeight` | `min` (`.r`) | `.r` follows |
|---|---|---|---|---|
| Design frame 400 × 800 | 1.0000 | 1.0000 | 1.0000 | — |
| iPhone SE 375 × 667 | 0.9375 | 0.8337 | **0.8337** | height |
| iPhone 13 mini 375 × 812 | 0.9375 | 1.0150 | 0.9375 | width |
| iPhone 12/13/14 390 × 844 | 0.9750 | 1.0550 | 0.9750 | width |
| Pixel 5 393 × 851 | 0.9825 | 1.0637 | 0.9825 | width |
| Pixel 7 Pro 412 × 892 | 1.0300 | 1.1150 | 1.0300 | width |
| iPhone 15 Plus 430 × 932 | 1.0750 | 1.1650 | 1.0750 | width |
| iPad mini portrait 744 × 1133 | 1.8600 | 1.4163 | **1.4163** | height |

**Recommended CSS mapping.** Do not reproduce all three ratios. Reproduce the
frame as three CSS custom properties on `:root`, updated once per resize,
then express every token in terms of them:

```css
:root {
  /* set from JS on resize, or approximate in pure CSS as below */
  --su-w: 1;   /* scaleWidth  = innerWidth  / 400 */
  --su-h: 1;   /* scaleHeight = innerHeight / 800 */
  --su-r: 1;   /* min(--su-w, --su-h) */
}
.w-14 { padding-inline: calc(14px * var(--su-w)); }
.h-10 { margin-block-start: calc(10px * var(--su-h)); }
.r-16 { border-radius: calc(16px * var(--su-r)); font-size: calc(16px * var(--su-r)); }
```

A pure-CSS approximation that avoids JS on the common case:

```css
:root {
  --su-w: min(1.15, max(0.83, calc(100vw / 400)));
  --su-h: min(1.30, max(0.83, calc(100dvh / 800)));
  --su-r: min(var(--su-w), var(--su-h));
}
```

`min()`/`max()` are needed because ScreenUtil is **unbounded**: on a 1440 px
desktop `scaleWidth` is 3.6, and every padding, radius and font size would be
3.6×. The README (`webapp/README.md`) already flags this: "The UI is laid out
with `flutter_screenutil` against a 400×800 phone design, so on a desktop
viewport it renders as a stretched phone." The correct product answer is to cap
the app column — e.g. `max-width: 480px; margin-inline: auto;` on the shell —
and drive `--su-w` from the **column** width rather than the viewport, so the
phone layout stays phone-sized and desktop gets a centred column. Everything in
this spec then holds unchanged.

Two ScreenUtil facts that will bite:

* `screenHeight` is the **whole window**, including the status bar and home
  indicator, because `useInheritedMediaQuery: false` makes the frame read
  `MediaQueryData.fromView(View.of(context))`. The browser analogue is
  `window.innerHeight` (or `100dvh`), **not** the scroll container's height.
* `rebuildFactor: RebuildFactors.size` means the frame only recomputes when
  `MediaQueryData.size` changes — not on keyboard show/hide. A `ResizeObserver`
  on the app column, not on `visualViewport`, is the right web equivalent.

### 10.2 Colour tokens

Every colour in `lib/`, as a hex value.

**Brand**

| Token | Dart | Hex | Notes |
|---|---|---|---|
| `MyStyles.c1` / `AppTheme.tint` | `Color.fromRGBO(187, 222, 192, 1.0)` | `#BBDEC0` | chips, image placeholders, washes |
| `MyStyles.c2` / `AppTheme.accent` | `Color.fromRGBO(48, 101, 67, 1.0)` | `#306543` | actions, icons, emphasis; the `ColorScheme` seed |
| Splash ground | `SplashPage.ground` (`splash_page.dart:71`) | `#0D854D` | must equal `pubspec.yaml:91`'s `flutter_native_splash.color` or the hand-off flashes |
| Splash radial gradient | `splash_page.dart:303-306`, stops `[0, 0.42, 0.78, 1]`, centre `Alignment(0, -0.28)`, radius `1.05` | `#17A863` → `#0D854D` → `#07603A` → `#044527` | |
| Splash tagline | `splash_page.dart:413` | `#E6FFFFFF` (white @ 90 %) | `letterSpacing: 0.2` — the only one in the app |
| Splash progress track / glow / sheen | `:445`, `:453`, `:498-499` | `#33FFFFFF`, `#66FFFFFF`, `#2EFFFFFF` → `#00FFFFFF` | |

**Surfaces and text**

| Token | Dart | CSS |
|---|---|---|
| `AppTheme.surface`, `AppTheme.card`, `scaffoldBackgroundColor` | `Colors.white` | `#FFFFFF` |
| `AppTheme.border` | `Colors.grey.shade300` | `#E0E0E0` |
| `AppTheme.divider` | `Colors.black12` `0x1F000000` | `rgba(0,0,0,0.1216)` |
| `AppTheme.textPrimary` | `Colors.black87` `0xDD000000` | `rgba(0,0,0,0.8667)` |
| `AppTheme.textSecondary` | `Colors.black54` `0x8A000000` | `rgba(0,0,0,0.5412)` |
| `AppTheme.textFaint` | `Colors.black38` `0x61000000` | `rgba(0,0,0,0.3804)` |

**Material neutrals used directly** (exact Flutter swatch values, verified
against `packages/flutter/lib/src/material/colors.dart`)

| Dart | Hex | Where |
|---|---|---|
| `Colors.black` | `#000000` | shadows, scrims |
| `Colors.black45` `0x73000000` | `rgba(0,0,0,0.451)` | `'لا توجد نتائج'`, `'السعر عند الطلب'` |
| `Colors.black26` `0x42000000` | `rgba(0,0,0,0.259)` | country-sheet grab handle |
| `Colors.white70` `0xB3FFFFFF` | `rgba(255,255,255,0.702)` | dark-ground hearts, dialog body text |
| `Colors.grey.shade50` | `#FAFAFA` | field fills (`CityField`, `AuthFieldShell`, OTP idle) |
| `Colors.grey.shade100` | `#F5F5F5` | neutral chip grounds, search boxes, view toggle |
| `Colors.grey.shade200` | `#EEEEEE` | `GoodCard` image placeholder, avatars |
| `Colors.grey.shade300` | `#E0E0E0` | borders, grab handle, phone-field divider |
| `Colors.grey.shade400` | `#BDBDBD` | hint text |
| `Colors.grey.shade600` | `#757575` | |
| `Colors.grey.shade700` | `#616161` | `AskedServiceStatus.closed` |
| `Colors.grey` | `#9E9E9E` | one site (`goodes_page.dart:688`) |
| `Colors.red.shade50` | `#FFEBEE` | auth error fill (at 50 % alpha) |
| `Colors.red.shade200` | `#EF9A9A` | |
| `Colors.red.shade300` | `#E57373` | error borders |
| `Colors.red.shade700` | `#D32F2F` | inline field errors |
| `Colors.red.shade800` | `#C62828` | |
| `Colors.red` | `#F44336` | |
| `Colors.redAccent` | `#FF5252` | alert toast, admin destructive |
| `Colors.green` | `#4CAF50` | success toast |
| `Colors.orangeAccent` | `#FFAB40` | legacy customer-login accents |
| `Colors.orange.shade800` | `#EF6C00` | |
| `Colors.blueGrey` | `#607D8B` | |
| `Colors.blueGrey.shade600` | `#546E7A` | |

**Semantic colours**

| Meaning | Hex | Source |
|---|---|---|
| Urgent / destructive / error tone | `#C62828`, wash `#C62828` @ 8 % or literal `#14C62828` | `project_card.dart:36-37`, `empty_state.dart:45-49`, `blocked_accounts_page.dart:167` |
| Warning amber (busy, sold, stale, pending, over-budget, submitted stage) | `#B07A05`, wash `#14B07A05` | 13 sites incl. `contractor_card.dart:53`, `good_card.dart:119-126`, `project_card.dart:298-299`, `verified_badge.dart:105`, `plan_widgets.dart:41` |
| Star gold | `#E8A33D` (`kStarGold`) | `review_widgets.dart:11`, `rated_workers_carousel.dart:159` |
| Rating pill | fg `#B26A00`, bg `#FFF3E0` | `contractor_card.dart:227-228` |
| Saved heart (filled) | `#D1435B` | `save_contractor_button.dart:71`, `save_good_button.dart:72` |
| Info blue | `#2E6FA8`, wash `#E8F0F7` | `notification_tile.dart:45,59`, `sponsored_card.dart:92-109`, `budget_chip.dart:112`, `quote_widgets.dart:97` |
| Sponsored ink | `#B8860B` | `SponsoredPalette.ink` |
| Sponsored deep ink | `#7A5A05` | `SponsoredPalette.deepInk` |
| Sponsored wash | `#FFF8E6` | `SponsoredPalette.wash` |
| Sponsored edge | `#E8C86A` | `SponsoredPalette.edge` |
| WhatsApp | `#25D366` | `sponsored_ad_page.dart:501` |
| Support row ground | `#F6F7F9` | `support_sheet.dart:83` |
| Incoming chat bubble | `#F1F3F2` | `chat_room_page.dart:332` |
| Idea-tile scrim | `#B3000000` → `#00000000` | `idea_tile.dart:90` |
| Sponsored form warning panel | bg `#FFF8E6`, border `#E8C86A`, icon `#B8860B`, text `#7A5A05` | `sponsored_ad_form_page.dart:418-447` |
| Sponsored form error panel | bg `#FDECEA`, border `#F5C6C2`, text `#A1281C` | `sponsored_ad_form_page.dart:587-594` |

**Request lifecycle** (`asked_service_status.dart:16-40`)

| Status | Label | Colour | Icon |
|---|---|---|---|
| `open` | مفتوح | `#2E7D32` (green) — but `ProjectCard` overrides the *open* pill to `#306543` on `#BBDEC0` (`project_card.dart:230-237`) | `lock_open` |
| `inProgress` | قيد التنفيذ | `#1565C0` | `engineering_outlined` |
| `completed` | مكتمل | `#00695C` | `check_circle_outline` |
| `closed` | مغلق | `#616161` | `lock_outline` |

Non-open pills use `colour.withValues(alpha: 0.10)` as their background
(`project_card.dart:243`).

**Notification types** (`notification_tile.dart:38-66`)

| Type | Colour | Icon |
|---|---|---|
| `newRating` | `#E0A612` | `star_rounded` |
| `newComment` | `#2E6FA8` | `mode_comment_outlined` |
| `serviceRequested` | `#306543` | `assignment_outlined` |
| `matchingProject` | `#306543` | `work_outline` |
| `goodInterest` | `#C1612B` | `shopping_bag_outlined` |
| `applicationUpdate` | `#2F8F5B` | `how_to_reg_outlined` |
| `requestUpdate` | `#7A5AA8` | `update_outlined` |
| `contactRequest` | `#1F7A8C` | `phone_in_talk_outlined` |
| `newMessage` | `#2E6FA8` | `forum_outlined` |
| `sponsoredAdUpdate` | `#B8860B` | `campaign_outlined` |
| `system` | `#5B6B60` | `info_outline` |

**Project-plan stages** (`plan_widgets.dart:33-74`)

| Stage | Foreground | Background | Icon |
|---|---|---|---|
| `pending` | `#5B6B60` | `#EFF1F0` | `radio_button_unchecked` |
| `inProgress` | `#2E6FA8` | `#E4EEF7` | `trending_up` |
| `submitted` | `#B07A05` | `#FBF0D6` | `hourglass_top` |
| `approved` | `#306543` | `#BBDEC0` | `verified_outlined` |
| `paid` | `#FFFFFF` | `#306543` | `payments_outlined` |

**Verification card** (`verified_badge.dart:99-116`): verified `#306543` +
`Icons.verified`; pending `#B07A05` + `hourglass_top`; rejected `#C0392B` +
`error_outline`; unverified `rgba(0,0,0,0.5412)` + `verified_outlined`.

**Sponsored / verification admin** (`sponsored_admin_page.dart:451-453`,
`my_sponsored_ads_page.dart:390-392`, `verification_admin_page.dart:334`):
approved/live `#2F8F5B`, rejected/expired `#B4442F`.

**Leaderboard tiers** (`rated_workers_carousel.dart:637-657`)

| Tier | fg | bg | border & ring |
|---|---|---|---|
| gold | `#7A5300` | `#FFE49B` | `#E9C05A` |
| silver | `#525C67` | `#E6EBF1` | `#C3CCD6` |
| bronze | `#7E4517` | `#F2D6BC` | `#D9AA80` |

**Derived `ColorScheme`.** `ColorScheme.fromSeed(seedColor: #306543, primary:
#306543)` governs every Material widget the app does *not* style by hand —
text-selection handles and the caret, dialog and date-picker accents, default
progress indicators, switches and radios. Before the seed was added these were
all `Colors.blue` inside a green product (`main.dart:202-212`). Computed on
Flutter 3.47.2, `Brightness.light`:

```
primary            #306543   onPrimary            #FFFFFF
primaryContainer   #B1F1C1   onPrimaryContainer   #11512E
secondary          #4F6353   onSecondary          #FFFFFF
secondaryContainer #D2E8D4   onSecondaryContainer #384B3C
tertiary           #3A646F   onTertiary           #FFFFFF
tertiaryContainer  #BEEAF6   onTertiaryContainer  #214C57
error              #BA1A1A   onError              #FFFFFF
errorContainer     #FFDAD6   onErrorContainer     #93000A
surface            #F6FBF3   onSurface            #181D18
surfaceContainerHighest #DFE4DD  onSurfaceVariant #414942
outline            #717971   outlineVariant       #C0C9BF
inverseSurface     #2C322D   onInverseSurface     #EDF2EB
inversePrimary     #96D5A7   surfaceTint          #2D6A44
```

`outlineVariant` (`#C0C9BF`) is the M3 default `Divider` colour, which matters
wherever a `Divider` omits `color:`.

**Alpha values in use** (`withValues(alpha: …)` across `lib/`): `0`, `0.03`,
`0.05`, `0.06`, `0.07`, `0.08`, `0.10`, `0.12`, `0.14`, `0.15`, `0.16`,
`0.18`, `0.20`, `0.22`, `0.24`, `0.26`, `0.28`, `0.30`, `0.32`, `0.35`,
`0.40`, `0.45`, `0.50`, `0.55`, `0.60`, `0.65`, `0.70`, `0.75`, `0.80`,
`0.85`, `0.90`, `0.92`. In Flutter `withValues(alpha:)` **replaces** the
alpha channel; it does not multiply it. CSS equivalent: `rgb(from X r g b /
0.35)` or a precomputed `rgba()`.

### 10.3 Typography

Every size in the app, with its call count (`grep 'fontSize: N.<suffix>'`):

| Size | Sites | Size | Sites |
|---|---|---|---|
| `8.5.r` | 1 | `13.r` | 103 |
| `9.r` | 8 | `13.5.r` | 3 |
| `9.5.r` | 1 | `14.r` | 84 |
| `10.r` | 39 | `15.r` | 33 |
| `10.5.r` | 5 | `16.r` | 21 |
| `11.r` | 70 | `17.r` | 6 |
| `11.5.r` | 6 | `18.r` | 7 |
| `12.r` | 111 | `19.r` | 4 |
| `12.5.r` | 10 | `20.r` | 3 |
| — | — | `22.r` | 4 |
| — | — | `22.spMin` | 1 |
| — | — | `24.r` | 3 |
| — | — | `26.r` | 3 |
| — | — | `50.r` | 1 (dead) |

So the working scale is **9 / 10 / 11 / 12 / 13 / 14 / 15 / 16 / 17 / 18 /
20 / 22 / 24 / 26**, with half-steps at 8.5, 9.5, 10.5, 11.5, 12.5, 13.5.
Every one of them is `.r` (scaled by `min(scaleWidth, scaleHeight)`) except the
single `22.spMin`.

Weights: `FontWeight.bold` **212** sites, `w600` **13**, `normal` **9**,
`w500` **1**. There is no light or medium tier; a web port needs only 400, 600
and 700 (Flutter's `bold` is 700).

Line heights (`TextStyle.height`, a **multiplier** of font size, so it maps to
CSS `line-height: <number>`): `1.6` ×13, `1.5` ×12, `1.4` ×3, `1.3` ×3,
`1.8` ×2, `1.7` ×2, `1.1` ×2, `1.25` ×1, `1.2` ×1. Everything else inherits
Flutter's default, which is the font's own metric line height — **not** a fixed
number. Set an explicit `line-height: normal` equivalent or you will get
different vertical rhythm than the app.

`letterSpacing` appears once: `0.2` on the splash tagline
(`splash_page.dart:412`). Flutter's `letterSpacing` is in logical pixels, so
CSS `letter-spacing: 0.2px`, not `em`.

Named text styles:

```
AppTheme.title        16.r / 700 / rgba(0,0,0,.8667)
AppTheme.body         14.r / 400 / rgba(0,0,0,.8667)
AppTheme.caption      12.r / 400 / rgba(0,0,0,.5412)
AppTheme.sectionTitle 16.r / 700 / #306543
AppBar title          17.r / 700 / rgba(0,0,0,.8667), centred
MyStyles.textMedium   22.spMin / 700 / #FFFFFF        (almost always .copyWith'd)
MyStyles.textsmall    15.r / 400 / #FFFFFF            (almost always .copyWith'd)
HomeStyle.sectionTitle 18.r / 700 / #306543
HomeStyle.seeMore      13.r / 700 / #306543
HomeStyle.emptyState   13.r / 400 / #306543 @75%
NavigationBar label    11.r / 700 / #306543
```

`MyStyles.textMedium` and `textsmall` default to **white** and are recoloured at
almost every call site with `.copyWith(color: …)`. A web port that maps them to
a CSS class must not bake the white in.

### 10.4 Fonts — the important finding

`pubspec.yaml:149-155` declares two families:

```yaml
fonts:
  - family: font
    fonts: [ { asset: assets/fonts/font.ttf } ]
  - family: font1
    fonts: [ { asset: assets/fonts/font1.ttf } ]
```

Parsing the `name` tables of the two TTFs:

| Family | Real font | Version | Notes |
|---|---|---|---|
| `font` | **Reem Kufi** (`ReemKufi`, Regular) | 1.6 | Copyright 2015-2022 The Reem Kufi Project Authors, `github.com/aliftype/reem-kufi` — SIL OFL, on Google Fonts |
| `font1` | **Katibeh** (`Katibeh-Regular`) | 1.000g | KB-Studio / Lasse Fister / Eduardo T… — on Google Fonts |

**Neither is ever applied.** `grep -rn fontFamily lib/` returns exactly two
hits, both `fontFamily: ''` (`goodes_page.dart:190`, `:375`) — an empty family
name that resolves to the platform default. `ThemeData` sets no
`fontFamily`, and no `TextStyle` in the app names `'font'` or `'font1'`. The
app therefore renders **entirely in the platform default face**: Roboto on
Android, San Francisco / `.SF Arabic` on iOS.

Consequences for the web build:

* Do **not** load Reem Kufi or Katibeh to "match the app" — that would change
  the app's appearance, not reproduce it. They are 295 KB of dead payload in
  the APK.
* To reproduce what users actually see, use a system Arabic stack:
  `font-family: -apple-system, "SF Arabic", "Segoe UI", Roboto, "Noto Sans Arabic", "Droid Arabic Kufi", system-ui, sans-serif;`
* If the product *wants* the brand face, that is a new decision, not a port.
  Reem Kufi is SIL OFL and available from Google Fonts (`fonts.googleapis.com`
  is on the artifact CSP allowlist), so it is easy to add — but flag it as a
  visual change.
* The two `fontFamily: ''` sites are no-ops; drop them.

### 10.5 Shadows

Flutter's `BoxShadow.blurRadius` is **not** the CSS blur radius. Flutter
converts it to a Gaussian sigma with
`sigma = radius > 0 ? radius * 0.57735 + 0.5 : 0`
(`sky_engine/lib/ui/painting.dart:8711-8713`), and CSS defines its blur radius
as **twice** the standard deviation. So:

```
css_blur ≈ 2 * (flutter_blur * 0.57735 + 0.5) = 1.1547 * flutter_blur + 1
```

Flutter's `spreadRadius` maps 1:1 to the CSS spread. Every shadow in the app,
already converted:

| Token | Dart | CSS |
|---|---|---|
| `AppTheme.shadow` (2 stops) | `rgba(0,0,0,0.05) blur 2 offset (0,1)` + `rgba(0,0,0,0.07) blur 14 offset (0,5)` | `0 1px 3.3px rgba(0,0,0,.05), 0 5px 17.2px rgba(0,0,0,.07)` |
| `HomeStyle.cardShadow` | `rgba(0,0,0,0.18) blur 14 offset (0,5)` | `0 5px 17.2px rgba(0,0,0,.18)` |
| `HomeStyle.softShadow` | `rgba(0,0,0,0.10) blur 8 offset (0,3)` | `0 3px 10.2px rgba(0,0,0,.10)` |
| Push banner (`push_banner.dart:162`) | `rgba(0,0,0,0.16) blur 16 offset (0,4)` | `0 4px 19.5px rgba(0,0,0,.16)` |
| Idea tile (`idea_tile.dart:179`), rated card (`rated_workers_carousel.dart:370`) | `rgba(0,0,0,0.18 / 0.14) blur 6 offset (0,2)` | `0 2px 7.9px rgba(0,0,0,.18 / .14)` |
| Sticky bottom bars (`each_worker_page.dart:1149`, `full_good_page.dart:490`) | `rgba(0,0,0,0.06 / 0.08) blur 8 offset (0,-2)` | `0 -2px 10.2px rgba(0,0,0,.06 / .08)` |
| Splash glow (`splash_page.dart:453`) | `#66FFFFFF blur 6, no offset` | `0 0 7.9px rgba(255,255,255,.4)` |

The commission dialog's `blur 28` shadow was the app's only one at that blur, and went with the pledge (P-3 f496bf8a).

`AppTheme.cardDecoration` (`app_theme.dart:57-62`) is
`background #FFFFFF` + `border-radius 16.r` + **`1 px solid rgba(0,0,0,0.07)`**
+ `AppTheme.shadow`. The hairline is load-bearing: "The hairline is what
actually draws the card's edge; the shadow only lifts it off the page. On
white, shadow alone is not enough at this size" (`:55-56`). The two-stop shadow
has the same rationale (`:35-41`): a single 6 % fill over a 10 px blur left the
cards with no discernible edge, so a list of them read as one continuous sheet.

`AppTheme.outlinedCard` (`:66-70`) drops the shadow entirely and uses a
`1 px solid #E0E0E0` border — for dense lists where stacked shadows would
muddy the page.

Note Flutter `Border.all(width: 1)` draws **inside** the box (its
`BoxDecoration` border is inset), so the CSS equivalent needs
`box-sizing: border-box`.

### 10.6 Radii

`BorderRadius.circular` / `Radius.circular` call counts across `lib/`:

| Radius | Sites | Radius | Sites |
|---|---|---|---|
| `10.r` | 78 | `11.r` | 5 |
| `12.r` | 67 | `4.r` | 13 |
| `20.r` | 61 | `22.r` | 4 |
| `14.r` | 49 | `3.r` | 2 |
| `9.r` | 8 | `2.r` | 1 |
| `8.r` | 7 | `6.r` | 1 |
| `16.r` | 6 | `7.r` | 1 |
| `18.r` | 6 | `24.r` | 1 |

The working scale is **4 / 8 / 10 / 11 / 12 / 14 / 16 / 18 / 20 / 22**.
`20.r` is effectively "pill" (used on every chip); `16.r` is
`AppTheme.radius`/`HomeStyle.cardRadius`; `14.r` is
`HomeStyle.chipRadius` and the auth-field/`CityField` box; `12.r` is the
mid-size control; `10.r` is the small one. `3.r` and `7.r` belong to the two
legacy widgets (`CustomField`, `CustomButton`) and should not be reused —
`auth_widgets.dart:14-16` says outright that `CustomField`'s "3px corners and
permanent outline belong to the older look".

For a chip that must stay pill-shaped at any size, `border-radius: 9999px`
matches `20.r` on every element in this app (the tallest chip is ~22 px).

### 10.7 Spacing

There is no formal spacing scale; gaps are hand-picked `SizedBox`es. Measured
frequency:

* Vertical (`SizedBox(height: N.h)`): 2 ×28, 3 ×12, 4 ×27, 5 ×5, 6 ×37,
  8 ×76, 9 ×5, 10 ×69, 12 ×50, 14 ×36, 16 ×21, 18 ×22, 20 ×13, 22 ×5,
  24 ×5, 28 ×2, 30 ×3, 32 ×2, plus outliers 1, 120, 800.
* Horizontal (`SizedBox(width: N.w)`): 2 ×3, 3 ×21, 4 ×34, 5 ×19, 6 ×29,
  7 ×2, 8 ×65, 9 ×2, 10 ×39, 11 ×2, 12 ×16, plus 40 and 50.

So the de-facto scale is **2 / 3 / 4 / 6 / 8 / 10 / 12 / 14 / 16 / 18 / 20**,
with 8 and 10 dominant. Page gutter is `HomeStyle.pagePaddingH = 16.w`.
Card padding is `EdgeInsets.all(14.r)` on `ContractorCard` and `ProjectCard`.

Icon sizes (`Icon(size: N.r)`): 9 ×3, 10 ×4, 11 ×6, 12 ×20, 13 ×12, 14 ×17,
15 ×26, 16 ×21, 17 ×16, **18 ×55**, 19 ×5, 20 ×22, 21 ×5, **22 ×31**, 24 ×2,
25 ×1, 26 ×2, 28 ×1, 30 ×3, 34 ×2, 38 ×2, 40 ×2, 44 ×4, 46 ×4, 48 ×1, 64 ×1,
72 ×1. `18.r` is the default control glyph, `22.r` the app-bar/nav glyph,
`12.r` the inline-metadata glyph.

### 10.8 Icons

Every icon is a Material icon from `uses-material-design: true`. The web
equivalent is **Material Symbols Outlined** (Google Fonts), which is on the
CSP allowlist. Mapping is mechanical: `Icons.place_outlined` → `place`,
`Icons.arrow_forward_ios` → `arrow_forward_ios`, `Icons.how_to_reg` →
`how_to_reg`, and so on. Flutter's `_outlined` suffix corresponds to the
Outlined style, not a different glyph name.

`serviceIcon()` (`service_icons.dart`) maps 80 Arabic trade names to icons;
port the map **verbatim**, keeping the `.trim()` on lookup (§9.9). Default is
`Icons.handyman_outlined`. Its purpose is stated in the file: the services
surface used to render 44 identical dark tiles that differed only by their
Arabic label, so finding a trade meant reading every tile.

Auto-mirroring: Flutter mirrors directional Material icons under RTL. The app
relies on this in `SectionHeader` (`arrow_forward_ios` renders pointing left).
The web font does **not** auto-mirror; add `transform: scaleX(-1)` (or use the
`_back` variant) for `arrow_forward_ios`, `arrow_back`, `chevron_left/right`,
`arrow_drop_down` is symmetric and needs nothing.

### 10.9 Components that must be rebuilt differently

| Flutter | Browser | Why |
|---|---|---|
| `showModalBottomSheet` | `<dialog>` or a fixed-position sheet + backdrop, with `inert` on the page behind | there is no browser bottom sheet; drag-to-dismiss, `isScrollControlled`, `MediaQuery.viewInsets` keyboard push and `Navigator.pop(value)` all have to be written |
| `Divider(height: 1.h, color: black12)` | `<div style="height: calc(1px * var(--su-h))">` containing a centred `1px` line | Flutter's `Divider.height` is the **total vertical extent**; the rule itself is `thickness` (M3 default `1.0`, `divider.dart _DividerDefaultsM3`). `height: 1.h` with a 1 px rule means the rule fills the whole box |
| `CircularProgressIndicator(strokeWidth: 2.4)` | SVG circle with `stroke-width: 2.4px` and a rotate+dash animation | no CSS spinner matches Material's indeterminate arc timing |
| `CircleAvatar` + `ClipOval` (`RemoteAvatar`) | `border-radius: 50%; overflow: hidden` on a `width/height = radius*2` box | `radius` is a **radius**, so the CSS box is `2 × radius` |
| `RemoteImage` variant ladder | `<img srcset>` / `sizes`, or keep the explicit rung logic | see `remote_image.dart:93-110`; the ladder exists to cut a list row from ~250 KB to ~30 KB |
| `SkeletonBox` `ShaderMask` | `background: linear-gradient(...)` + `background-size: 200%` + `@keyframes` translating `background-position` | `BlendMode.srcATop` over a solid fill is reproducible with `mask-image`, but a moving gradient background is simpler and identical here |
| `Tooltip` | `title=` is not equivalent (no styling, no touch) — use a popover | `ContractorCard`, `VerifiedBadge` and the support sheet all carry meaningful tooltips |
| `NavigationBar` | fixed bottom `<nav>`; keep `64.h`, white ground, `#306543` glyphs at `22.r`, always-visible `11.r` bold labels | M3's pill indicator is `Colors.white @ 60 %` on white — effectively invisible; do not spend effort reproducing it |
| `ScaffoldMessenger` snackbars | a queue-backed toast region, one at a time | Flutter queues; a naive stacking implementation will show three at once |
| `flutter_styled_toast` | `role="status"` region, top-centre, 10 px from the top, `20.w` horizontal margin, fade 400 ms, auto-dismiss 4 s | see §1.5 for the exact defaults it inherits |
| `Wrap(spacing, runSpacing)` | `display: flex; flex-wrap: wrap; gap: runSpacing spacing` | `Wrap` lays children along the ambient direction, which is what puts the first trade at the right under RTL (`contractor_card.dart:239-247`) — `flex-direction: row` under `dir="rtl"` does the same |
| `Spacer()` | `margin-inline-start: auto` on the following item | |
| `Expanded(flex: 5)` + `Spacer` | `flex: 5 1 0` + auto margin | `contractor_card.dart:107`, `project_card.dart:176` |
| `IndexedStack` + `visitedTabs` | keep every visited tab mounted and `hidden` | `home_page.dart:344-358`; switching tabs must not reset scroll position or refire queries |
| `Phoenix.rebirth` (`restartApp`) | full `location.reload()` or a keyed root remount **plus** a route reset | `main.dart:259-288` documents that the rebirth alone left the user standing on `HomePage` because the `GlobalKey` navigator reparented with its stack intact |

### 10.10 Motion in CSS

Curve equivalents (all exact):

```css
--ease-enter:      cubic-bezier(0.215, 0.610, 0.355, 1.000); /* easeOutCubic */
--ease-exit:       cubic-bezier(0.550, 0.055, 0.675, 0.190); /* easeInCubic  */
--ease-emphasized: cubic-bezier(0.2, 0, 0, 1);               /* M3 emphasized */
--ease-pop:        cubic-bezier(0.175, 0.885, 0.320, 1.275); /* easeOutBack  */
--dur-fast: 140ms; --dur-medium: 260ms; --dur-slow: 340ms;
--dur-deliberate: 520ms; --dur-shimmer: 1250ms; --dur-stagger: 55ms;
```

`Interval(begin, 1, curve: c)` — used by `FadeSlideIn` and
`EntranceAnimation` — is **not** a CSS `transition-delay`. Flutter runs the
whole `total`-length tween and holds the value at 0 until `begin`, so the
*curve* is compressed into the remaining fraction. In CSS the equivalent is
`animation-duration: (total - delay)` + `animation-delay: delay` with the same
easing, which is behaviourally identical for a 0→1 tween.

`prefersReducedMotion` maps to `@media (prefers-reduced-motion: reduce)`, and
every rule in §7.2 must be reproduced under it.

`AppPageRoute` has no browser equivalent for the *paired* incoming/outgoing
transform. The View Transitions API (`document.startViewTransition`) is the
closest; otherwise render both routes and animate them. Under RTL remember
`sign = +1`, so the incoming page starts at `translateX(-40px)` and the
outgoing one travels to `translateX(-24px)` (40 × 0.6) while fading to 0.65.

### 10.11 No browser equivalent

* **`Navigator.canPop()`** (`app_theme.dart:98`). The browser has
  `history.length`, which is not the same question and is unreliable. Decide
  per-route whether a back affordance is shown, from the router, not from
  history.
* **`MediaQuery.paddingOf(context).bottom`** — the home-indicator inset the
  sheets grow by. Use `env(safe-area-inset-bottom)` with
  `viewport-fit=cover`; it is 0 outside standalone iOS PWAs, which is
  acceptable.
* **`MediaQuery.of(context).viewInsets.bottom`** — the software keyboard. The
  web analogue is the VisualViewport API; `100dvh` covers most of it.
* **Platform launch behaviour.** `whatsapp://send` works from a browser on
  mobile but silently no-ops on desktop; there is no `canLaunchUrl` and no
  failure callback, so the toast in §2.3 cannot fire. Use
  `https://wa.me/<phone>?text=<encoded>` instead, which degrades to a web page.
  `tel:` is inert on desktop. Copy-to-clipboard needs
  `navigator.clipboard.writeText` under a user gesture, and **can** reject —
  unlike the Flutter path, which treats it as infallible.
* **`Clip.antiAliasWithSaveLayer`** (used in `goodes_page.dart` and
  `asked_service_status.dart`; the commission dialog, its user in
  `home_dialogs.dart`, is gone) — `overflow: hidden` plus `isolation: isolate`
  is the nearest thing.
* **`ShaderMask` + `BlendMode.srcATop`** — reachable with `mask-image` but not
  worth it; see §10.9.
* **`Tooltip` on touch** — Flutter shows tooltips on long-press. The browser
  has no equivalent; a long-press handler or an info affordance is needed for
  `'حساب منشأة'` and `'موثق — تم التحقق من وثائق هذا المقاول'`, both of which
  carry real meaning.
* **Native splash → Dart splash hand-off** (`pubspec.yaml:84-98`,
  `splash_page.dart:55-71`). There is no launch image in a browser. The whole
  frame-zero-equals-launch-image constraint disappears, and with it the reason
  `SplashPage` uses raw logical pixels instead of `.w`/`.h`.
* **Disk-backed image cache** (`ImageDiskCache`) — the HTTP cache plus a service
  worker is the closest analogue; there is no `cacheSizeBytes: UNLIMITED`
  equivalent to `main.dart:53-56`'s Firestore setting either.

---

## 11. Open questions

1. **The ScreenUtil cap.** Nothing in the Dart says what should happen above
   ~430 px of viewport, because the app never sees it. The `max-width` column
   in §10.1 is my recommendation, not something the source decides.
2. **`ColorScheme.fromSeed` output is version-dependent.** The table in §10.2
   was computed on the locally installed **Flutter 3.47.2**. `pubspec.lock`
   requires `>= 3.44.0`, so the shipped build is close but I did not verify it
   was built on 3.47.2 specifically. Material's tonal-palette algorithm has
   changed between minors before; if exact parity matters, recompute on the
   build machine's Flutter.
3. **Which `.r` branch a given device took.** The table in §10.1 is arithmetic
   over published logical sizes; I did not run the app on a device to confirm
   `MediaQueryData.fromView` reports those exact values (notches and display
   scaling can shift them by a point or two).
4. **The two legacy widgets' fate.** `CustomButton` and `CustomField` are still
   referenced, but `auth_widgets.dart:11-16` says the app-wide `CustomField`
   is "deliberately not used here: its 3px corners and permanent outline belong
   to the older look, and restyling it would change every screen in the app at
   once." Whether the web build should carry both looks, or unify on the auth
   styling, is a product decision the code does not make.
5. **Toast direction.** §9.12 — I verified the library default is LTR and that
   no `StyledToast` ancestor exists, but I did not confirm on-device that any
   shipped Arabic toast string actually renders wrongly. Some do not (a
   pure-Arabic string with no leading punctuation is unaffected).
6. **`showAlertDialog`'s raw `bottom: 30`** (§9.13) — I could not tell from the
   code whether this is deliberate or a typo, and it is used by enough screens
   that "fix it" is not automatically the right call.
7. **`AppTheme.tint` at full strength vs. washed.** The tint is used both raw
   (`#BBDEC0`) and at 0.14/0.18/0.40/0.45/0.55 alpha in different places
   (`home_header.dart:54-56`, `section_header.dart:53`, `:100`, `:154`,
   `:190`). Whether those are intentional steps or accumulated drift is not
   stated anywhere.
8. **Reem Kufi / Katibeh.** §10.4 establishes that neither is applied. Whether
   the *intent* was to apply them (and it regressed) or they are leftovers from
   an earlier design is not recorded in the repo.
