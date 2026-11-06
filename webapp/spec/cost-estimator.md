# حاسبة تكلفة البناء — the build-cost estimator

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`,
the Cloud Functions at `/Users/elsaid/me/Mokawlon-/functions`, and the rules at the
repo root. Every statement below was read out of the Dart / JS / rules source.
Anything not verified in code is in §11, not asserted above it.

Primary sources, read in full:

- `lib/data/build_cost.dart` (254 lines) — the entire model: enums, rate table, calculator, formatter
- `lib/ui/pages/cost_estimator_page.dart` (493) — the screen
- `test/build_cost_test.dart` (240) — the behavioural contract on the arithmetic
- `lib/styles/motion.dart` (203) — `AppMotion` durations and curves
- `lib/styles/my_style.dart` (21) — `c1` / `c2` and the three text styles
- `lib/styles/app_theme.dart` (199) — `appBar`, `tint`, `accent`, `textSecondary`
- `lib/ui/widgets/home/home_style.dart` (70) — `softShadow`, `cardShadow`
- `lib/ui/widgets/home/animations.dart` (406) — `AnimatedCount`, `reduceMotion`

Read in part: `lib/ui/pages/profile_page.dart` (the only entry point, and the
quote hand-off), `lib/ui/widgets/profile/profile_sheets.dart` (the sheet the
hand-off opens), `lib/ui/widgets/profile/profile_shell.dart` (`ProfileTile`),
`lib/main.dart` (ScreenUtil design size, `locale: ar`, theme),
`lib/logic/users_cubit/user_cubit.dart` (`uploadAskedService`),
`lib/data/web_services/users_firestore/users_firestore.dart` (`addAskedService`),
`lib/data/models/asked_service_model.dart` (`budgetMin` / `budgetMax`),
`pubspec.yaml`, `firestore.rules`, `firestore.rules.next`, `backend/functions/`.

Framework sources consulted to pin exact runtime behaviour (Flutter 3.47.2 /
Dart 3.13.2, `flutter_screenutil` 5.9.3): `widgets/animated_switcher.dart`,
`widgets/animated_size.dart`, `material/text_field.dart`,
`material/input_decorator.dart`, `material/colors.dart`, `dart:ui painting.dart`
(`Color.lerp`), `screen_util.dart` / `size_extension.dart`.

---

## 0. The one-paragraph model

The estimator is **pure arithmetic on the device**. It performs **zero Firestore
reads, zero Firestore writes, zero Storage calls and zero Cloud Function calls**
— the file's own doc comment says so explicitly and calls it "the one screen in
the app that works perfectly while the project's Firebase billing account is
closed" (`cost_estimator_page.dart:12-16`, `build_cost.dart:11-15`). Four inputs
— footprint per floor, number of storeys, construction stage, city — index a
hard-coded rate table and produce a **range**, never a point estimate:

```
totalArea = areaPerFloor × floors
rateLow   = stageBand.low  × regionMultiplier      // SAR per m²
rateHigh  = stageBand.high × regionMultiplier      // SAR per m²
low       = rateLow  × totalArea                   // SAR
high      = rateHigh × totalArea                   // SAR
mid       = (low + high) / 2                       // computed, never displayed
```

All five outputs are IEEE-754 `double`s carried at full precision; **rounding is
display-only** and happens at the last possible moment. There is no server
component to this area at all, which makes it the one page in the whole app that
a Next.js rebuild can render fully static.

---

## 1. Screens and entry points

### 1.1 `CostEstimatorPage` — the whole feature

`lib/ui/pages/cost_estimator_page.dart:17-26`. A `StatefulWidget` with one
optional callback parameter:

```dart
const CostEstimatorPage({Key? key, this.onRequestQuote});
final void Function(BuildCostEstimate estimate, BuildStage stage)? onRequestQuote;
```

Its imports are the complete dependency list: `flutter/material.dart`,
`flutter/services.dart` (for `FilteringTextInputFormatter`),
`flutter_screenutil`, `../../data/build_cost.dart`, `../../styles/app_theme.dart`,
`../../styles/motion.dart`, `../../styles/my_style.dart`,
`../widgets/home/animations.dart`, `../widgets/home/home_style.dart`. **No
Firestore, no Firebase, no cubit, no analytics, no `shared_preferences`.**

Scaffold (`:88-92`):

- `backgroundColor: Colors.white`
- `appBar: AppTheme.appBar(context, 'حاسبة تكلفة البناء')` — white bar,
  `surfaceTintColor` white, `elevation: 0`, `centerTitle: true`,
  `automaticallyImplyLeading: false`, title 17.r bold `rgba(0,0,0,0.867)`, and a
  leading `Icons.arrow_back` (22.r, same colour) drawn only when
  `Navigator.of(context).canPop()` (`app_theme.dart:90-114`)
- `body: SafeArea(top: false, child: ListView(padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 32.h), children: [...]))`

The page does **not** wrap itself in a `Directionality`. It inherits RTL from
`MaterialApp(locale: const Locale('ar'), supportedLocales: [Locale('ar')])`
(`main.dart:194-200`).

Body children, in order:

1. `_card(title: 'مساحة المشروع')` — the area `TextField` + the floor stepper
2. `_card(title: 'مستوى التنفيذ')` — five stage radio tiles
3. `_card(title: 'المدينة')` — six city chips in a `Wrap`
4. `SizedBox(height: 6.h)`
5. `AnimatedSize` → `AnimatedSwitcher` → either `_awaitingInput()` or `_result(estimate)`
6. `SizedBox(height: 14.h)`
7. `_disclaimer()`

### 1.2 The single entry point

`grep -rn 'CostEstimatorPage' lib` returns exactly the page itself and **one**
push. It is a `ProfileTile` in the **نشاطي** group of حسابي
(`profile_page.dart:404-409`):

```dart
ProfileTile(
  title: 'حاسبة تكلفة البناء',
  value: 'اعرف التكلفة التقريبية قبل أن تطلب',
  icon: Icons.calculate_outlined,
  onTap: _openCostEstimator,
)
```

The comment above it records the history: the estimator "was built, then
orphaned: the home-feed banner that opened it was removed and nothing replaced
it, so a finished screen with a researched rate table became unreachable code"
(`profile_page.dart:399-403`). There is **no home-feed entry, no bottom-nav
entry, no deep link and no named route** for it — `onGenerateRoute`
(`main.dart:232-256`) knows only `/`, `customer_login_page`,
`constructor_login_page` and a `WelcomePage` default.

`_openCostEstimator` (`profile_page.dart:754-775`) pushes a plain
`MaterialPageRoute<void>` — so on Android it gets
`AppPageTransitionsBuilder`'s shared-axis slide and on iOS the Cupertino
transition (`main.dart:216-222`).

### 1.3 The exit: "اطلب عرض سعر من المقاولين"

`onRequestQuote` is non-null only on that one push, so the button in the result
panel exists in production. Its handler (`profile_page.dart:758-772`):

1. `Navigator.of(ctx).pop()` — leaves the estimator **first**, deliberately, so
   returning from the request sheet lands on the profile.
2. Calls `_openAskService(details:, budgetMin:, budgetMax:)` with:

```dart
details: 'مشروع ${stage.labelAr} بمساحة ${estimate.totalArea.round()} م². '
         'التكلفة التقديرية من حاسبة مقاولون: '
         '${BuildCostCalculator.formatSar(estimate.low)} '
         'إلى ${BuildCostCalculator.formatSar(estimate.high)} ريال.',
budgetMin: estimate.low.round(),   // int
budgetMax: estimate.high.round(),  // int
```

Worked example (250 m², 3 floors, تسليم مفتاح, جدة):

> `مشروع تسليم مفتاح بمساحة 750 م². التكلفة التقديرية من حاسبة مقاولون: 923,790 إلى 1,801,470 ريال.`

### 1.4 Geometry units

Every dimension in the page is a `flutter_screenutil` extension against
`designSize: Size(400, 800)` (`main.dart:148-149`), with `minTextAdapt` left at
its default `false`:

| suffix | formula (verified in `screen_util.dart:216-258`) |
| --- | --- |
| `.w` | `value × screenWidth / 400` |
| `.h` | `value × screenHeight / 800` |
| `.r` | `value × min(screenWidth/400, screenHeight/800)` |
| `.sp` | `value × screenWidth / 400` |
| `.spMin` | `min(value, value × screenWidth / 400)` |

On a 400 dp-wide device every number below is literal px. **Do not port this
scaling to the web** — see §10.3.

### 1.5 The model module

`lib/data/build_cost.dart` is a standalone `library;` with no imports at all —
not even `flutter/material.dart`. It exports `BuildStage`, `RateBand`,
`BuildStageInfo`, `CostRegion`, `CostRegionInfo`, `BuildCostEstimate` and
`BuildCostCalculator`. It is imported by exactly two files: the estimator page
and `profile_page.dart` (for the hand-off strings). This maps 1:1 onto a
single dependency-free TypeScript module.

---

## 2. User journeys (numbered, step by step, including every branch)

### 2.1 Reaching the calculator

1. User opens **حسابي** (the profile tab).
2. **Branch — guest.** `profile_page.dart:147-149`: if `isGuestUser`, the body
   renders `ProfileGuestCard` and the نشاطي group is **not built at all**. The
   estimator tile does not exist. → dead end.
3. **Branch — signed in but profile document not loaded** (`user == null`,
   cold-start read still in flight or failed): `_ProfileLoadingCard` renders
   instead of the groups. The tile does not exist. → dead end until the retry
   succeeds.
4. Otherwise (signed in, document loaded, customer **or** contractor): the نشاطي
   group renders and contains **حاسبة تكلفة البناء / اعرف التكلفة التقريبية قبل أن تطلب**.
5. Tap → `MaterialPageRoute` push of `CostEstimatorPage(onRequestQuote: …)`.

> Note the mismatch: the doc comment on `_openCostEstimator`
> (`profile_page.dart:748-753`) states the estimator "stays open to guests and
> contractors too". The *page* is indeed open to anyone, but the *only route to
> it* is gated behind `!isGuestUser && user != null` by
> `profile_page.dart:147-176`. A guest cannot reach it today.

### 2.2 First render (nothing typed)

1. `initState` registers `_areaController.addListener(_recalculate)` (`:40`).
2. Defaults: `_floors = 1`, `_stage = BuildStage.turnkey`,
   `_region = CostRegion.riyadh`, `_estimate = null`, `_areaError = null`
   (`:31-35`).
3. The three form cards render. **تسليم مفتاح** is the selected stage tile and
   **الرياض** the selected city chip.
4. The result slot renders `_awaitingInput()`: a tinted box with
   `Icons.calculate_outlined` and the line
   **«أدخل مساحة الدور لعرض التكلفة التقديرية»**.
5. The disclaimer renders below it.

### 2.3 Typing an area

Every keystroke fires `_recalculate()` (`:53-84`). Three branches, evaluated in
this order:

1. **Empty after trim** → `_areaError = null`, `_estimate = null`. The
   placeholder returns. No error text.
2. **Unparseable, `< 20`, or `> 5000`** → `_areaError = 'أدخل مساحة بين 20 و 5000 م²'`,
   `_estimate = null`. The field shows the red error line **and** the
   placeholder box is shown in the result slot.
3. **Valid** → `_areaError = null`, `_estimate = BuildCostCalculator.estimate(...)`.
   The result panel replaces the placeholder; the numbers count up from 0.

The field is `keyboardType: TextInputType.number` with
`inputFormatters: [FilteringTextInputFormatter.digitsOnly]` (`:104-105`), so the
value is always a string of ASCII `0-9`. Consequences: no decimal point, no
minus sign, no Arabic-Indic digits (`٠١٢٣…` are silently swallowed — see §9.8),
and `double.tryParse` can never return `NaN` or an infinity from this screen.

### 2.4 Changing the number of storeys

1. Tap **−** (`Icons.remove`): enabled only while `_floors > 1` (`:206`).
   `setState(() => _floors--)` then `_recalculate()`.
2. Tap **+** (`Icons.add`): enabled only while `_floors < 10`
   (`BuildCostCalculator.maxFloors`, `:218`).
3. Disabled buttons render with `Colors.black12` fill and `Colors.black26` icon
   and have `onTap: null`, so they are not tappable at all (`:226-240`).
4. If an area is already valid, the estimate recomputes and the headline **rolls**
   from the old figure to the new one over 520 ms (§7).
5. If the area box is empty or in error, changing floors changes nothing visible
   — `_recalculate` re-enters branch 1 or 2.

### 2.5 Changing the stage

1. Tap any of the five tiles (`:242-303`): `setState(() => _stage = stage)` then
   `_recalculate()`.
2. The tapped tile becomes selected: fill `#BBDEC0`, border `#306543` at 1.4 px,
   `Icons.radio_button_checked`, label bold. The previous one reverts to
   transparent fill, `Colors.black12` 1 px border, `Icons.radio_button_off`,
   label regular.
3. Each tile always shows its own indicative band as
   `'${band.low} - ${band.high} SAR / m²'` in a forced-LTR `Text`
   (`:289-295`) — e.g. `480 - 700 SAR / m²`. **This is the raw band, before the
   city multiplier.**

### 2.6 Changing the city

1. Tap any of the six chips (`:305-329`): `setState(() => _region = region)`
   then `_recalculate()`.
2. Selected chip: fill `#306543`, border `#306543`, white 12.r label. Unselected:
   white fill, `Colors.black12` border, `rgba(0,0,0,0.867)` label.
3. The headline rolls to the new figure; the tile bands do **not** change.

### 2.7 Reading the result

The result panel (`:331-417`) shows, top to bottom:

1. **التكلفة التقديرية** (15.r, `rgba(255,255,255,0.702)`).
2. The range, forced LTR, inside a `FittedBox`:
   `'{formatSar(low × fraction)} - {formatSar(high)}'` at 26.r bold white.
3. **ريال سعودي** (11.r, `rgba(255,255,255,0.702)`).
4. A 1 px `rgba(255,255,255,0.239)` divider.
5. A `spaceAround` row of two stats (RTL → first on the right):
   - **المساحة الإجمالية** → `'${totalArea.round()} م²'`
   - **سعر المتر** → `'${perSquareMetreLow.round()} - ${perSquareMetreHigh.round()}'`
   Both values are wrapped in `Directionality(ltr)`.
6. The quote button, only when `onRequestQuote != null`.

### 2.8 Requesting a quote

1. Tap **اطلب عرض سعر من المقاولين**.
2. `widget.onRequestQuote!(estimate, _stage)` fires with the **settled**
   estimate object — never the mid-animation value (§9.12).
3. The estimator pops.
4. `_openAskService` (`profile_page.dart:627-646`) branches:
   - **`user == null || isGuestUser`** → `showAlertToast('سجل الدخول لاستخدام حسابك', context)`
     and nothing else. The estimator is already gone, so the estimate is lost.
     (Unreachable via the profile route today — see §2.1.)
   - otherwise → `showAskServiceSheet(...)` with the pre-filled details and
     budget bounds.
5. The sheet seeds its controllers only when the bound is `> 0`
   (`profile_sheets.dart:601-606`), which is always true here — the smallest
   possible `low` is 2,208 SAR.
6. The sheet's draft restore is **suppressed** because the sheet did not open
   pristine (`profile_sheets.dart:672-690`): "A sheet pre-filled from the cost
   estimator … is the user acting *now*, and overwriting that with last week's
   draft would replace what they just asked for with what they once abandoned."
7. The user may edit everything, then تنشر. Validation and the write belong to
   the requests area — see `webapp/spec/requests.md`. The two constraints that
   matter to this area are in §6.6 and §9.13.

### 2.9 Leaving and coming back

No state is persisted anywhere. Popping the page disposes the controller
(`:43-49`); pushing it again starts from 1 floor / تسليم مفتاح / الرياض / empty
area. There is no `SharedPreferences` key, no draft, no URL, no restoration id.

---

## 3. State model

### 3.1 `_CostEstimatorPageState` (`cost_estimator_page.dart:28-35`)

| field | type | initial | mutated by |
| --- | --- | --- | --- |
| `_areaController` | `TextEditingController` | empty | the `TextField`; listener → `_recalculate` |
| `_floors` | `int` | `1` | `_floorStepper` (± 1, clamped 1…10) |
| `_stage` | `BuildStage` | `BuildStage.turnkey` | `_stageTile` |
| `_region` | `CostRegion` | `CostRegion.riyadh` | `_regionChip` |
| `_estimate` | `BuildCostEstimate?` | `null` | `_recalculate` only |
| `_areaError` | `String?` | `null` | `_recalculate` only |

`_estimate` and `_areaError` are **strictly derived**: no code path sets one
without setting the other in the same `setState`, and they are mutually
exclusive in the sense that a non-null `_estimate` always comes with a null
`_areaError`.

Lifecycle: `initState` adds the listener; `dispose` **removes the listener
before disposing the controller** (`:45-47`) so a late notification cannot call
`setState` on an unmounted state.

### 3.2 `BuildCostEstimate` (`build_cost.dart:171-189`)

```dart
class BuildCostEstimate {
  final double totalArea;          // m², all floors
  final double low;                // SAR
  final double high;               // SAR
  final double perSquareMetreLow;  // SAR/m², after the city multiplier
  final double perSquareMetreHigh; // SAR/m², after the city multiplier
  double get mid => (low + high) / 2;
}
```

`mid` is computed and unit-tested (`build_cost_test.dart:133-142`) but **is not
rendered anywhere in the app**. `grep -rn '\.mid' lib` finds no UI call site.

### 3.3 The formula, exactly

`BuildCostCalculator.estimate` (`build_cost.dart:203-234`):

```dart
if (!areaPerFloor.isFinite) return null;                          // :217
if (areaPerFloor < 20 || areaPerFloor > 5000) return null;        // :218  (inclusive bounds)
if (floors < 1 || floors > 10) return null;                       // :219

final double totalArea = areaPerFloor * floors;                   // :221
final RateBand band = stage.rateBand;                             // :222
final double rateLow  = band.low  * region.multiplier;            // :224
final double rateHigh = band.high * region.multiplier;            // :225

return BuildCostEstimate(
  totalArea: totalArea,
  low:  rateLow  * totalArea,
  high: rateHigh * totalArea,
  perSquareMetreLow:  rateLow,
  perSquareMetreHigh: rateHigh,
);
```

**Order of operations is load-bearing.** The multiplier is applied to the *rate*
and then multiplied by the area — not applied to the total. The unit test
"the regional multiplier scales the rate, not the area"
(`build_cost_test.dart:120-131`) locks this in. With IEEE-754 doubles the two
orderings do not always agree bit-for-bit, so reproduce this order literally.

### 3.4 Constants (`build_cost.dart:191-195`)

```dart
static const double minArea  = 20;    // m² per floor, inclusive
static const double maxArea  = 5000;  // m² per floor, inclusive
static const int    maxFloors = 10;   // inclusive
```

Minimum floors is not a named constant; it is the literal `1` in `:219` and in
the stepper's `_floors > 1` guard.

### 3.5 Stage table — `BuildStage` (`build_cost.dart:55-126`)

Enum declaration order is the render order of the radio tiles.

| # | enum | `labelAr` | `descriptionAr` | band (SAR/m²) |
| --- | --- | --- | --- | --- |
| 0 | `structuralWithMaterials` | `عظم بالمواد` | `الهيكل الخرساني والبناء مع توريد المواد` | 480 – 700 |
| 1 | `structuralLabourOnly` | `عظم بدون مواد` | `الهيكل الخرساني والبناء، المواد على المالك` | 120 – 230 |
| 2 | `standardFinishing` | `تشطيب عادي` | `الدهانات والأرضيات والأبواب والكهرباء والسباكة بمستوى عادي` | 700 – 1300 |
| 3 | `luxuryFinishing` | `تشطيب فاخر` | `تشطيب بمواد ومستوى عالٍ من الجودة` | 1400 – 2500 |
| 4 | `turnkey` | `تسليم مفتاح` | `من العظم حتى التسليم جاهزاً للسكن` | 1162 – 2266 |

`RateBand.low` and `.high` are `int` (`build_cost.dart:73-78`). Two invariants
are unit-tested (`build_cost_test.dart:173-195`): every band has
`0 < low < high`, and `structuralLabourOnly.low` is the global minimum while
`luxuryFinishing.high` is the global maximum. Keep both as tests in the port.

Note `turnkey` is **not** derived from the other bands — it is an independently
researched band (`build_cost.dart:35`: "تسليم مفتاح: ~930 اقتصادي to ~3,137
قصور in Riyadh terms").

### 3.6 City table — `CostRegion` (`build_cost.dart:132-168`)

Enum declaration order is the chip render order.

| # | enum | `labelAr` | multiplier |
| --- | --- | --- | --- |
| 0 | `riyadh` | `الرياض` | `1.00` |
| 1 | `jeddah` | `جدة` | `1.06` |
| 2 | `dammam` | `الدمام والخبر` | `0.98` |
| 3 | `makkah` | `مكة المكرمة` | `1.15` |
| 4 | `madinah` | `المدينة المنورة` | `1.04` |
| 5 | `other` | `مدينة أخرى` | `0.92` |

**Riyadh is the 1.00 baseline** and there is a unit test whose name says why:
"Riyadh is the 1.00 baseline, so the band passes through untouched — an earlier
version of the table wrongly treated Riyadh as a premium"
(`build_cost_test.dart:104-118`).

### 3.7 Derived per-m² rates, rounded as the UI shows them

`سعر المتر` renders `perSquareMetreLow.round()` and `perSquareMetreHigh.round()`
(`cost_estimator_page.dart:390-391`). Full 30-cell table:

| stage (raw band) | الرياض | جدة | الدمام والخبر | مكة المكرمة | المدينة المنورة | مدينة أخرى |
| --- | --- | --- | --- | --- | --- | --- |
| عظم بالمواد (480–700) | 480–700 | 509–742 | 470–686 | 552–805 | 499–728 | 442–644 |
| عظم بدون مواد (120–230) | 120–230 | 127–244 | 118–225 | 138–265 | 125–239 | 110–212 |
| تشطيب عادي (700–1300) | 700–1300 | 742–1378 | 686–1274 | 805–1495 | 728–1352 | 644–1196 |
| تشطيب فاخر (1400–2500) | 1400–2500 | 1484–2650 | 1372–2450 | 1610–2875 | 1456–2600 | 1288–2300 |
| تسليم مفتاح (1162–2266) | 1162–2266 | 1232–2402 | 1139–2221 | 1336–2606 | 1208–2357 | 1069–2085 |

The **unrounded** rates used for the money calculation differ from the table
above wherever the product is not integral. The float-exact values that matter
(all reproduced identically by JavaScript, which uses the same doubles):

```
480 × 1.15 = 552.0                 700 × 1.15 = 804.9999999999999   → .round() = 805
1400 × 1.15 = 1609.9999999999998   2500 × 1.15 = 2875.0
480 × 1.04 = 499.20000000000005    120 × 1.04 = 124.80000000000001
1162 × 1.06 = 1231.72              2266 × 1.06 = 2401.96
1162 × 0.92 = 1069.04              2266 × 0.92 = 2084.7200000000003
```

Never round the rate before multiplying by the area — the money figure is
`(band × multiplier) × totalArea` at full precision.

### 3.8 Worked examples (reproduce these to the riyal)

**A — the default state, 200 m², 1 floor, تسليم مفتاح, الرياض**

```
totalArea = 200
rateLow = 1162 × 1.00 = 1162      rateHigh = 2266 × 1.00 = 2266
low  = 232400        high = 453200
headline: "232,400 - 453,200"     المساحة الإجمالية: "200 م²"     سعر المتر: "1162 - 2266"
```

**B — 250 m², 3 floors, تسليم مفتاح, جدة**

```
totalArea = 750
rateLow = 1162 × 1.06 = 1231.72   rateHigh = 2266 × 1.06 = 2401.96
low  = 923790.0      high = 1801470.0     mid = 1362630.0
headline: "923,790 - 1,801,470"   المساحة الإجمالية: "750 م²"     سعر المتر: "1232 - 2402"
hand-off: budgetMin = 923790, budgetMax = 1801470
```

**C — the extremes of the input domain**

```
cheapest reachable:  20 m² × 1 floor, عظم بدون مواد, مدينة أخرى
  → 120 × 0.92 = 110.4 ; 230 × 0.92 = 211.60000000000002 ; total 20
  → low = 2208.0, high = 4232.0 → "2,208 - 4,232"
dearest reachable:  5000 m² × 10 floors, تشطيب فاخر, مكة المكرمة
  → 1400 × 1.15 = 1609.9999999999998 ; 2500 × 1.15 = 2875.0 ; total 50000
  → low = 80499999.99999999, high = 143750000.0 → "80,500,000 - 143,750,000"
```

---

## 4. Firestore reads and writes (exact paths, filters, orderBy, limits, cursors)

**None.** The estimator issues no Firestore operation of any kind — no `get`,
no `snapshots`, no `set`, no `update`, no transaction, no collection-group
query, no cursor, no limit. `grep -n 'Firestore\|collection(\|doc(' lib/ui/pages/cost_estimator_page.dart lib/data/build_cost.dart`
returns nothing. This is stated as a design goal in both files' headers
(`build_cost.dart:11-15`, `cost_estimator_page.dart:14-16`).

The only Firestore contact **downstream of** this area is the quote hand-off,
which is the requests area's write and is documented here only so the boundary
is unambiguous (`user_cubit.dart:2053-2055` → `users_firestore.dart`
`addAskedService`):

| op | path | shape |
| --- | --- | --- |
| `set` | `users/{customerPhone}/askedServices/{date}` | `askedService.toJson()`, where `date = DateTime.now().toString()` is both the field and the document id |

No `where`, no `orderBy`, no `limit`, no cursor — it is a single `set` on a
document whose id the client generates. Everything after that (the feed's
`collectionGroup('askedServices')` reads, the `onAskedServiceCreated` trigger)
belongs to `webapp/spec/requests.md` and `webapp/spec/notifications.md`.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

**None.** The estimator calls no callable, no HTTPS endpoint and no
`FunctionsApi` method. `grep -rn 'buildCost\|estimator\|حاسبة' functions/`
returns nothing — the backend has no knowledge that this feature exists.

Indirectly, publishing a request seeded by the estimator causes the document
write in §4, which fires the **`onAskedServiceCreated`** Firestore trigger that
fans out notifications to matching contractors (`user_cubit.dart:2055-2063`).
That call is not made by this area, is not awaited by it, and its failure is
invisible here. Failure handling for the write itself lives in
`profile_sheets.dart:817-824`: any thrown error sets `busy = false` and
`error = _genericFailure`, and the sheet stays open.

---

## 6. Validation rules and error states (exact messages, Arabic where the app shows Arabic)

### 6.1 The area field

- **Input mask:** `FilteringTextInputFormatter.digitsOnly` — ASCII `0-9` only,
  applied on every edit including paste (`cost_estimator_page.dart:105`). There
  is no `maxLength`.
- **Empty:** no error, no result. The placeholder box shows.
- **Out of range or unparseable:** the field's `errorText` is set to the
  interpolated string

  > **`أدخل مساحة بين 20 و 5000 م²`**

  built as `'أدخل مساحة بين ${BuildCostCalculator.minArea.round()} و ${BuildCostCalculator.maxArea.round()} م²'`
  (`:68-70`). The `م²` is U+0645 U+00B2.
- **Bounds are inclusive:** exactly 20 and exactly 5000 are accepted; there is a
  test for it (`build_cost_test.dart:36-52`).
- The error renders under the field in Material's error colour; the app sets no
  `errorStyle`, so it inherits from `ColorScheme.fromSeed(seedColor: #306543)`
  — the Material 3 light error tone (see §11.3).

### 6.2 The field decoration (`:108-118`)

```
hintText: 'مساحة الدور الواحد'      suffixText: 'م²'
filled: true, fillColor: Colors.white
border: OutlineInputBorder(radius 10.r, BorderSide.none)
textDirection: TextDirection.ltr, textAlign: TextAlign.end
```

`TextField.textDirection` is passed only to the `EditableText`
(`material/text_field.dart:1702`); the `InputDecorator` uses
`Directionality.of(context)` (`material/input_decorator.dart:2576`), which is
RTL. So the digits are LTR and right-aligned inside the box, while the `م²`
suffix and the hint are laid out RTL — the suffix sits at the **left** edge.

### 6.3 The floor stepper

Not a text input; it cannot be put out of range. `−` is disabled at 1, `+` is
disabled at `maxFloors = 10`, and disabled means `onTap: null` plus a greyed
fill. No message is ever shown.

### 6.4 The calculator's own guards (`build_cost.dart:217-219`)

`estimate()` returns `null` — never throws — for:

1. `!areaPerFloor.isFinite` (NaN, +∞, −∞). The comment at `:209-216` explains
   why this check is first: "NaN fails *every* comparison, so `NaN < minArea`
   and `NaN > maxArea` are both false and a NaN area would sail through the
   range check below, produce an all-NaN estimate, and then throw from
   `formatSar` … `double.tryParse('NaN')` really does return NaN, so this is one
   paste away in any caller that does not filter its input."
2. `areaPerFloor < 20 || areaPerFloor > 5000`
3. `floors < 1 || floors > 10`

The page assigns the nullable result straight into `_estimate` (`:77-82`), so a
`null` degrades to the placeholder rather than crashing.

### 6.5 `formatSar` (`build_cost.dart:240-253`)

```dart
static String formatSar(double value) {
  if (!value.isFinite) return '—';                 // U+2014 EM DASH
  final String whole = value.round().toString();
  final StringBuffer out = StringBuffer();
  for (int i = 0; i < whole.length; i++) {
    if (i > 0 && (whole.length - i) % 3 == 0) out.write(',');
    out.write(whole[i]);
  }
  return out.toString();
}
```

Contract, locked by `build_cost_test.dart:209-239`:

| input | output |
| --- | --- |
| `1234567` | `1,234,567` |
| `1000` | `1,000` |
| `0` | `0` |
| `999` | `999` |
| `10000` | `10,000` |
| `100000` | `100,000` |
| `1499.6` | `1,500` (rounds, does not truncate) |
| `-1234` | `-1,234` (sign kept, grouping still correct) |
| `NaN` / `Infinity` | `—` |

Western digits with `,` thousands separators — "the Saudi commercial convention,
and consistent with the numerals used elsewhere in the app" (`:237-239`). **No
Arabic-Indic digits anywhere in this feature.** `value.round()` is Dart's
round-half-**away-from-zero**; only the negative branch differs from JS
`Math.round`, and negatives are unreachable from the UI.

### 6.6 Constraints the hand-off inherits

The generated `details` string is 15+ words, so it clears
`_Limits.wordCount(details) < 3` → `'لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات'`
(`profile_sheets.dart:734-737`). `budgetMin ≤ budgetMax` always holds (tested at
`build_cost_test.dart:144-157`), so the sheet's
`'أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية'` (`:744-747`) can never fire
from an estimator hand-off. The budget fields carry
`maxLength: _Limits.price = 9` (`profile_sheets.dart:49-55`, `:1063-1071`) and
the largest possible seeded value is `143750000` — exactly 9 characters. See
§9.13 for the ceiling that does bite.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Token definitions (`styles/motion.dart:13-47`):

```
AppMotion.fast       140 ms      AppMotion.enter      Curves.easeOutCubic
AppMotion.medium     260 ms      AppMotion.exit       Curves.easeInCubic
AppMotion.slow       340 ms      AppMotion.emphasized Cubic(0.2, 0, 0, 1)
AppMotion.deliberate 520 ms      AppMotion.pop        Curves.easeOutBack
```

| # | trigger | widget | property | duration | curve |
| --- | --- | --- | --- | --- | --- |
| 1 | push / pop of the page | `AppPageTransitionsBuilder` (Android) / Cupertino (iOS) | x-offset ±40 px along the reading direction + opacity | 340 ms in, 260 ms out | `emphasized` in, `exit` on reverse |
| 2 | the result slot's height changes | `AnimatedSize(alignment: Alignment.topCenter)` `:152-155` | height | **260 ms** | **`Cubic(0.2, 0, 0, 1)`** |
| 3 | `_estimate` becomes non-null, or its value changes | `AnimatedCount` `:362-374` → `TweenAnimationBuilder<double>` | the numeric value driving *both* ends of the range | **520 ms** | **`easeOutCubic`** |
| 4 | tapping a stage tile / city chip / stepper | none — the fills and borders switch instantly (plain `Container`s, no `AnimatedContainer`) | — | 0 | — |
| 5 | `InkWell` taps (stepper, stage tile, chip, tile) | Material ink ripple, default theme | ripple | Material default | Material default |

### 7.1 The counter, precisely

```dart
AnimatedCount(
  value: estimate.high,
  builder: (context, double high) {
    final double fraction = estimate.high == 0 ? 1 : high / estimate.high;
    return Text('${formatSar(estimate.low * fraction)} - ${formatSar(high)}');
  },
)
```

`AnimatedCount` (`animations.dart:333-363`) is a `TweenAnimationBuilder` with
`Tween(begin: 0, end: value)`, `duration: AppMotion.deliberate` (520 ms) and
`curve: AppMotion.enter` (`easeOutCubic`). On a **value change**, Flutter's
implicit-animation machinery sets `tween.begin = tween.evaluate(currentAnimation)`
and restarts the controller from 0 for the full 520 ms — i.e. it rolls from
whatever is on screen to the new target.

The `fraction` trick means the **low end is not independently tweened**: it is
always `estimate.low × (animatedHigh / finalHigh)`. On first appearance both ends
sweep 0 → final together. On a value change the low end shows
`newLow × displayedHigh / newHigh`, which is *not* a linear interpolation between
the old and new low. Reproduce the formula, not a second tween — the comment at
`:365-367` says why: "Both ends share one animation so the range stays coherent
mid-roll instead of the two numbers crossing."

`estimate.high == 0` is unreachable (the smallest possible `high` is 4,232) —
it is a defensive divide-by-zero guard.

### 7.2 The `AnimatedSwitcher` never actually animates

`:156-162` wraps the result slot in
`AnimatedSwitcher(duration: AppMotion.medium, switchInCurve: AppMotion.enter, …)`
and the comment claims "a changed input cross-fades rather than snapping". **It
does not.** `AnimatedSwitcher.didUpdateWidget` swaps children only when
`Widget.canUpdate(newChild, oldChild)` is false, i.e. when the runtime type or
the key differs (`widgets/animated_switcher.dart:296-315`). Both branches here
return a bare `Container` with **no key** — `_awaitingInput()` at `:441` and
`_result()` at `:332` — so `canUpdate` is always true and the switcher takes the
"child has been updated" path, rebuilding in place with no fade. `switchOutCurve`
is left at its default `Curves.linear` and the default `transitionBuilder`
(`FadeTransition`) and `layoutBuilder` (`Stack(alignment: center)`) are never
exercised.

Net effect in production: swapping between the placeholder and the result is
**instantaneous**, while the box's height change animates over 260 ms
(`AnimatedSize`) and the number counts over 520 ms. If you want the intended
cross-fade on the web, that is a fix, not a port — see §10.6.

### 7.3 Reduced motion

`AnimatedCount` returns `builder(context, value)` unanimated when
`MediaQuery.disableAnimationsOf(context)` is true (`animations.dart:351`,
`motion.dart:54-55`). `AnimatedSize` has no such branch and still animates.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

- **The calculation is unauthenticated by construction.** It reads no user
  document, needs no phone number, and would work with the Firebase app
  uninitialised.
- **Reachability today** is nevertheless gated: the نشاطي group that holds the
  entry tile only renders when `!isGuestUser && _user != null`
  (`profile_page.dart:147-176`). Both customers and contractors see the tile;
  guests and users whose profile read failed do not. There is no role check on
  the tile itself and no `isGuestUser` guard on `_openCostEstimator`.
- **`firestore.rules` enforces nothing for this area** — there is no path to
  guard.
- **The hand-off's write** lands on `users/{phone}/askedServices/{serviceDate}`,
  governed by `firestore.rules:408-448`. That block has `allow read: if true;`
  and an `allow create` predicate that is **pure shape validation with no
  `request.auth` condition** — the file documents the project as running without
  Firebase Auth. The clauses that bear on the estimator are:

  ```
  isNumberInRange('budgetMin', 0, 100000000)
  isNumberInRange('budgetMax', 0, 100000000)
  isString('serviceDetails', 4000)
  ```

  (identical in `firestore.rules.next:626-627`). See §9.13 — the estimator can
  produce a `budgetMax` above that ceiling.
- **Client-side role asymmetry worth knowing:** the "أطلب تنفيذ خدمة أو مشروع"
  tile is gated by `_isCustomer` (`profile_page.dart:279-286`), but the
  estimator's hand-off calls the same `_openAskService` with **no role check**
  (`:627-646` only rejects `user == null || isGuestUser`). A signed-in
  **contractor** can therefore publish a customer request through the estimator,
  a route the profile otherwise closes to them.

---

## 9. Edge cases, races and guards

1. **No async work at all**, therefore no races, no `mounted` checks needed, no
   in-flight guard, no cancellation. Every state transition is synchronous
   inside `setState`.
2. **Listener removed before dispose** (`:45-47`). Disposing first would leave a
   controller notification able to call `setState` after unmount.
3. **Double `setState` per interaction.** The stepper, stage tile and chip each
   call `setState(...)` and then `_recalculate()`, which calls `setState` again
   (`:206-209`, `:247-250`, `:308-311`). Harmless — two rebuilds in one frame —
   but do not read it as intentional batching.
4. **NaN can't reach the calculator from this screen** because of
   `digitsOnly`, but `estimate()` guards anyway and the guard has a test
   (`build_cost_test.dart:54-74`). Keep the guard in the port; the comment at
   `build_cost.dart:213-216` is explicit that the digits-only formatter "is the
   wrong place for the invariant to live".
5. **Leading zeros** parse fine: `00020` → 20 → valid.
6. **Absurdly long input**: 30 digits parses to a finite double far above 5000 →
   the range error. There is no `maxLength`, so the field will happily hold it.
7. **Decimal areas are impossible from the UI** (`digitsOnly` excludes `.`), so
   `totalArea` is always an integer in practice — but `estimate()` accepts
   `double` and other callers could pass fractions.
8. **Arabic-Indic digits are silently swallowed.** `FilteringTextInputFormatter.digitsOnly`
   allows only `[0-9]`, so a user typing `٣٠٠` on an Arabic keyboard sees the
   field stay empty with no explanation. On an Arabic-first product this is a
   real trap.
9. **An out-of-range area shows two things at once**: the red error under the
   field *and* the "أدخل مساحة الدور لعرض التكلفة التقديرية" placeholder in the
   result slot, because `_estimate` was set to `null`. Slightly redundant, but
   it is the current behaviour.
10. **Clearing the field replays the count-up.** Emptying the box destroys the
    `AnimatedCount` element; retyping builds a fresh one whose tween starts at 0.
    Changing floors/stage/city keeps the element and rolls instead.
11. **Float artefacts are visible in the rate row.** `700 × 1.15 = 804.9999999999999`
    displays as `805` and `1400 × 1.15 = 1609.9999999999998` as `1610` — correct
    only because `.round()` is applied. Any port that truncates instead of
    rounding will print `804` and `1609`.
12. **Tapping the quote button mid-roll is safe.** The callback closes over
    `estimate`, not the animated value (`:407`), so the request always carries
    the settled figures. At rest the displayed headline and the seeded budget
    agree exactly: both are `round()` of the same doubles.
13. **The hand-off can exceed the Firestore rule ceiling.** `budgetMax` is
    capped at `100000000` by `isNumberInRange`, but the estimator's maximum is
    `143,750,000`. The breach is reachable for تشطيب فاخر and تسليم مفتاح only,
    above these built-up areas:

    | stage | الرياض | جدة | الدمام | مكة | المدينة | أخرى |
    | --- | --- | --- | --- | --- | --- | --- |
    | تشطيب فاخر | 40 000 | 37 736 | 40 816 | **34 783** | 38 462 | 43 478 |
    | تسليم مفتاح | 44 131 | 41 633 | 45 031 | 38 375 | 42 433 | 47 968 |

    (m² of total built-up area; the domain maximum is 5 000 × 10 = 50 000.)
    Above the threshold the request `set` is rejected by the rules and the sheet
    shows its generic failure with no hint of the real cause. `budgetMin` can
    never breach — its maximum is 80,500,000.
14. **The estimator pops before the sheet opens.** If `_openAskService` bails
    (guest / unloaded user), the estimate is gone and the user is on the profile
    with a toast. The ordering is deliberate (`profile_page.dart:759-761`) but
    the failure branch loses work.
15. **Nothing is persisted.** No draft, no last-used city, no restoration.
    Rotating the device keeps state (same `State` object); leaving the page does
    not.
16. **The quote button's label is white on white.** `ElevatedButton.styleFrom(backgroundColor: Colors.white, foregroundColor: MyStyles.c2)`
    sets the ambient `DefaultTextStyle` colour to `#306543`, but the child is
    `Text('اطلب عرض سعر من المقاولين', style: MyStyles.textsmall)`
    (`:409-410`) and `MyStyles.textsmall` carries an explicit
    `color: Colors.white` (`my_style.dart:17-20`). An explicit `TextStyle.color`
    wins the merge, so the label renders white on a white button — only the
    green `Icons.request_quote_outlined` is visible. Every other `textsmall` use
    on this page passes a `copyWith(color: …)`; this one does not. **Do not port
    the bug** (§10.6).

---

## 10. Web conversion notes (no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 This page should be public, static, and the SEO anchor

It has no auth dependency, no Firebase dependency and no dynamic data. Render it
as a fully static route (`export const dynamic = 'force-static'`) with no
Firebase SDK in the bundle. The app's own gating (§2.1) is an artefact of where
the tile was parked, not a product decision — the doc comment on
`_openCostEstimator` says the estimator "stays open to guests". Ship it
ungated at a stable URL such as `/حاسبة-تكلفة-البناء` (or `/cost-estimator`
with an Arabic `<h1>`).

### 10.2 Port the model verbatim, then port its tests

`lib/data/build_cost.dart` has **no imports at all**. Transcribe it into a single
`lib/build-cost.ts` with the same names (`BuildStage`, `CostRegion`, `RateBand`,
`estimate`, `formatSar`, `MIN_AREA`, `MAX_AREA`, `MAX_FLOORS`) and port all
seventeen cases from `test/build_cost_test.dart` — the rate table is "the thing
most likely to be edited year to year, and an accidental digit there changes
what the app tells people a villa costs" (`build_cost_test.dart:4-9`).

JavaScript numbers are IEEE-754 doubles, so every product in §3.7 reproduces
bit-for-bit **provided the order of operations is preserved**
(`(band × multiplier) × totalArea`). Two Dart→JS differences to handle
explicitly:

- `double.round()` rounds half away from zero; `Math.round()` rounds half up.
  Only differs for negatives, which the UI cannot produce — but `formatSar(-1234)`
  is a tested case, so implement `x < 0 ? -Math.round(-x) : Math.round(x)`.
- `(NaN).round()` throws in Dart; `Math.round(NaN)` returns `NaN`. Keep the
  `isFinite` early-out returning the em dash `'—'` (U+2014).

Do **not** substitute `Intl.NumberFormat`. It agrees for finite positives in
`en-US`, but the app's formatter is hand-rolled, returns `'—'` for non-finite
values, and must stay Western-digit even if the page locale is `ar`.

### 10.3 Drop ScreenUtil entirely

Every `.w` / `.h` / `.r` / `.spMin` scales by the viewport against a 400×800
design. Reproducing that on a 1440 px desktop would render a 3.6× page. Take the
design numbers as plain px at the mobile breakpoint and use normal responsive
CSS above it. The literal values are in §1.4 and throughout §10.5.

### 10.4 RTL and bidi

Set `dir="rtl"` on the document (the app is `Locale('ar')` app-wide). Three
places force LTR and must keep doing so with `dir="ltr"` on the element:

- the area `<input>` (digits LTR, `text-align: right` — note this is
  `TextAlign.end` under an LTR direction, so it stays right-aligned)
- the per-tile band line `480 - 700 SAR / m²` (Latin `m²`)
- the headline range and both stat values (`م²` here is the Arabic form)

`م²` is U+0645 followed by U+00B2; the Unicode bidi algorithm renders it
identically in a browser and in Flutter, so copy the code points rather than
retyping.

### 10.5 Design tokens, resolved

| token | value |
| --- | --- |
| `MyStyles.c1` (tint) | `#BBDEC0` — `rgb(187,222,192)` |
| `MyStyles.c2` (accent) | `#306543` — `rgb(48,101,67)` |
| result gradient | `linear-gradient(to bottom left, #306543, #254F34)` — end is `Color.lerp(c2, black, 0.22)`, float-exact `rgb(37.44, 78.78, 52.26)`, quantised by Flutter's rounding `_floatToInt8` to `rgb(37,79,52)`. Flutter's `AlignmentDirectional.topStart → bottomEnd` under RTL means **top-right → bottom-left**. |
| `Colors.black12` | `rgba(0,0,0,0.1216)` (`#1F000000`) |
| `Colors.black26` | `rgba(0,0,0,0.2588)` |
| `Colors.black38` | `rgba(0,0,0,0.3804)` |
| `Colors.black54` / `AppTheme.textSecondary` | `rgba(0,0,0,0.5412)` |
| `Colors.black87` / `AppTheme.textPrimary` | `rgba(0,0,0,0.8667)` |
| `Colors.white70` | `rgba(255,255,255,0.702)` |
| `Colors.white24` | `rgba(255,255,255,0.2392)` |
| `Colors.grey.shade100` | `#F5F5F5` |
| placeholder fill / border | `rgba(187,222,192,0.22)` / `rgba(48,101,67,0.20)` |
| `HomeStyle.softShadow` | `0 3px 8px rgba(0,0,0,0.10)` |
| `HomeStyle.cardShadow` | `0 5px 14px rgba(0,0,0,0.18)` |
| disclaimer border | `rgba(0,0,0,0.07)` |

Geometry (all at the 400 px design width):

```
page padding        16 / 16 / 16 / 32   (l/t/r/b)
form card           margin-bottom 14, padding 14, radius 14, 1px #1F000000 border, softShadow
card title          15px bold #306543, 10px gap to body
area input          radius 10, no border, white fill; suffix م²; hint مساحة الدور الواحد
gap to عدد الأدوار   14 ; label 12px rgba(0,0,0,0.867) ; 6px gap ; stepper centred
stepper button      circle, padding 8, icon 18 ; enabled #BBDEC0 bg + #306543 icon ; disabled #1F000000 bg + black26 icon
floor number        22px bold #306543, 24px horizontal padding each side
stage tile          margin-bottom 8, padding 10, radius 10
                    selected: bg #BBDEC0, border 1.4px #306543 ; unselected: transparent, 1px #1F000000
                    radio icon 18 ; 10px gap ; label 15px rgba(0,0,0,0.867) (bold when selected)
                    description 10px black54 (2px above) ; band line 10px #306543 (2px above)
city chips          Wrap, 8px column gap / 8px row gap
                    padding 14×8, radius 20 ; selected bg+border #306543, white 12px label
                    unselected white bg, 1px #1F000000 border, 12px rgba(0,0,0,0.867) label
gap to result slot  6
result panel        padding 16, radius 18, cardShadow, the gradient above
                    'التكلفة التقديرية' 15px white70 ; 8px gap
                    headline 26px bold white, fitted to width ; 'ريال سعودي' 11px white70
                    12px gap, 1px rgba(255,255,255,0.239) rule, 12px gap
                    stats row space-around: label 10px white70, 2px gap, value 15px white
                    14px gap, full-width button radius 12, white bg, icon 18 #306543, label 15px
placeholder         padding 26 vertical / 16 horizontal, radius 18
                    icon calculate_outlined 30 #306543 ; 10px gap ; text 12.5px black54, centred
gap to disclaimer   14
disclaimer          padding 12, radius 12, #F5F5F5, 1px rgba(0,0,0,0.07)
                    icon info_outline 16 black54, 8px gap, text 10px black54, line-height 1.6
```

### 10.6 What has no browser equivalent, and what to change on purpose

| Flutter | Web |
| --- | --- |
| `AnimatedSize(260 ms, Cubic(0.2,0,0,1))` | animate `height` via a measured wrapper or `grid-template-rows: 0fr/1fr` with `transition: 260ms cubic-bezier(0.2, 0, 0, 1)`. CSS cannot transition `height: auto`. |
| `AnimatedCount` / `TweenAnimationBuilder` | a `requestAnimationFrame` loop over 520 ms with `easeOutCubic` = `1 - (1-t)³` (CSS equivalent `cubic-bezier(0.215, 0.61, 0.355, 1)`), re-basing `from` to the currently displayed value on every change — that is exactly what Flutter's implicit animations do. Keep the shared `fraction` (§7.1). |
| `FittedBox` shrinking the headline to fit | no CSS equivalent; use `font-size: clamp(...)` or measure and scale. Do not let the range wrap — it is one line by design. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)` — and apply it to the size animation too, which the app forgets to. |
| `AnimatedSwitcher` that never fires (§7.2) | if you want the cross-fade the comment promises, key the two states distinctly. This is a **fix**, not a port; decide deliberately. |
| White-on-white button label (§9.16) | render the label in `#306543`. Do not reproduce the invisible text. |
| `FilteringTextInputFormatter.digitsOnly` dropping `٠-٩` | `inputMode="numeric"` plus a sanitiser. **Map** Arabic-Indic (U+0660–0669) and Eastern Arabic-Indic (U+06F0–06F9) digits to ASCII rather than dropping them; the Flutter behaviour is a bug on an Arabic-first product. |
| No URL state | add query params (`?area=300&floors=2&stage=turnkey&city=riyadh`) so an estimate is shareable and indexable. Parse them through the same validator; fall back to the defaults (`floors=1`, `turnkey`, `riyadh`, empty area) on anything invalid. |
| Push transition (shared axis 340 ms) | ordinary route navigation; no equivalent needed. |

### 10.7 SEO content that already exists in the source

The rate table, the stage descriptions and the city multipliers are indexable
Arabic copy. `build_cost.dart:19-46` also carries the provenance — sources
"checked August 2026", the note that Riyadh is the baseline and Makkah the
outlier at ~1.15, the flagged disagreement on Dammam (0.95–1.00) and Jeddah
(1.04–1.08), and the Saudi Contractors Authority figure of rebar up
**24.9%–28.5% between January and May 2026** (Okaz, 22 June 2026). Surfacing a
"كيف نحسب" section and an "آخر تحديث" date from that comment turns an internal
note into the page's differentiator. Move the table into a versioned JSON/TS
constant so a yearly correction is one edit, as the Dart comment already
intends (`:25-26`).

### 10.8 The disclaimer is non-negotiable

Render it verbatim, visible, on the same page — never behind a toggle:

> هذا تقدير استرشادي فقط ويعتمد على متوسطات السوق. التكلفة الفعلية تختلف حسب
> التصميم، نوع التربة، المواد المختارة، وأسعار السوق وقت التنفيذ. اطلب عرض سعر
> من المقاولين للحصول على تكلفة دقيقة.

`build_cost.dart:19-23` states the rule the UI must honour: "the UI must always
present the output as تقديري and never as a price", and `:463-464` calls the
disclaimer "non-negotiable … what keeps it useful rather than a source of
disputes".

### 10.9 The CTA on the web

`onRequestQuote` becomes a link into the request flow carrying the same
pre-fill: the `details` string of §1.3 and `budgetMin` / `budgetMax` as rounded
integers. Two changes are needed:

1. **Clamp `budgetMax` to 100,000,000** before handing it over, or widen the
   rules — otherwise the largest estimates produce an unpublishable request
   (§9.13).
2. A signed-out visitor must be able to *see* the CTA (it is the conversion
   path) but will hit auth. Carry the pre-fill through the sign-in round-trip
   instead of discarding it, which is what the app does today (§9.14).

---

## 11. Open questions

1. **Are the bands still current?** `build_cost.dart:28` says the sources were
   "checked August 2026" and `:42-46` warns that steel and concrete are 35–45%
   of shell cost and moved 24.9–28.5% inside five months of 2026. Nothing in the
   code dates the table at runtime. Someone needs to decide whether the web page
   shows an explicit "آخر تحديث" and who re-checks it.
2. **Should the web page reinstate a home entry?** The home-feed banner was
   removed deliberately (`profile_page.dart:399-403`) and the tile was parked in
   حسابي "beside اطلب خدمة, which is where its answer leads". Whether the SEO
   landing page also gets in-product navigation is a product call I cannot read
   out of the source.
3. **The exact error colour.** The field's `errorText` inherits from
   `ColorScheme.fromSeed(seedColor: #306543, primary: #306543)`
   (`main.dart:201-212`); no `errorStyle` or `errorColor` is set anywhere. That
   resolves to the Material 3 light error tone (commonly `#B3261E`), but I did
   not evaluate the tonal palette to confirm the exact hex for this seed.
4. **Whether the invisible button label (§9.16) is known.** It is unambiguous in
   the code, but there is no comment or test acknowledging it, so I cannot tell
   whether the intended colour is `#306543` (the button's `foregroundColor`) or
   something else.
5. **Whether the `budgetMax` > 100 M breach (§9.13) has ever fired.** It needs a
   ≥34,783 m² built-up project, which is plausible for a real developer but rare.
   No telemetry exists to say.
6. **Basements.** `build_cost.dart:199-202` states a basement "counts as a floor
   here even though it is usually dearer per m² — deliberately not modelled".
   Whether the web version keeps that simplification or adds a basement toggle
   is undecided.
7. **No analytics anywhere.** The page imports nothing that could log an event,
   so there is no record of how often the estimator is used or how often the CTA
   converts. I could not find an analytics layer in the app to say whether that
   is an omission or a policy.
8. **`BuildCostEstimate.mid` is dead in the UI.** It is implemented and tested
   but never rendered. Port it (it is one line) or drop it — no source says which
   was intended.
