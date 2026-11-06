# Authentication, OTP and session — behavioural specification

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/` and the Cloud Functions
at `backend/functions/index.js`, at commit `24345d3` (`version: 1.2.2+24`).

Everything below was read from source. Anything not verified is in
§ Open questions at the end, not asserted in the body.

Scope: the welcome/sign-in screen, the two registration screens, the OTP screen,
`AuthCubit` + `OtpChallenge`, `OtpApi`, `Session`, the `requestOtp` / `verifyOtp`
HTTPS functions, the splash-time session restore in `main.dart`, guest mode, and
sign-out / account deletion as they affect session state.

Primary sources:

| File | Lines |
| --- | --- |
| `mobile-app/lib/ui/pages/welcome_screen.dart` | 533 |
| `mobile-app/lib/ui/pages/customer_login_page.dart` | 260 |
| `mobile-app/lib/ui/pages/constructor_login_page.dart` | 464 |
| `mobile-app/lib/ui/pages/otp_page.dart` | 551 |
| `mobile-app/lib/ui/widgets/auth/auth_widgets.dart` | 431 |
| `mobile-app/lib/logic/auth_cubit/auth_cubit.dart` | 265 |
| `mobile-app/lib/logic/auth_cubit/auth_states.dart` | 5 |
| `mobile-app/lib/logic/auth_cubit/otp_challenge.dart` | 205 |
| `mobile-app/lib/data/web_services/users_firestore/session.dart` | 159 |
| `mobile-app/lib/data/web_services/users_firestore/otp_api.dart` | 85 |
| `mobile-app/lib/data/countries.dart` | 198 |
| `mobile-app/lib/ui/widgets/country_code_picker.dart` | 200 |
| `mobile-app/lib/ui/widgets/city_picker.dart` | 302 |
| `mobile-app/lib/main.dart` | 316 |
| `mobile-app/lib/ui/pages/splash_page.dart` | 527 |
| `backend/functions/index.js` | 1–472 (the OTP half) |

---

## 1. Screens and entry points

The app is **Arabic-first and RTL globally** — `MaterialApp(locale: Locale('ar'), supportedLocales: [Locale('ar')])`
(`main.dart:194-200`). Every screen in this area inherits `direction: rtl`, and
individual sub-trees flip back to LTR where a phone number or a code is drawn
(noted per component below).

Design frame: `ScreenUtilInit(designSize: Size(400, 800))` (`main.dart:149`).
Sizes written `12.w` / `12.h` / `12.r` in Dart are logical px against that
400×800 frame. On the web, treat the raw number as CSS px at a 400px-wide
viewport and scale from there (see §10).

### 1.1 Route table

`main.dart:231-257`, `onGenerateRoute`:

| Route name | Screen | Notes |
| --- | --- | --- |
| `'/'` | `UpdateRequiredPage` **if** `appVersionStatus.mustUpdate`, else `SplashPage` | The launch route. The update wall is a dead end with no back affordance. |
| `'customer_login_page'` | `CustomerLoginPage` | Customer ("طالب خدمة") registration. |
| `'constructor_login_page'` | `ConstructorLoginPage` | Contractor ("مقدم خدمة") registration. |
| anything else (default) | `WelcomePage` | So an unknown route silently lands on sign-in. |

There is **no named route for the OTP screen**. `OtpPage` is only ever reached
by an imperative `Navigator.push` from inside `AuthCubit.verifyPhoneNumber2`
(`auth_cubit.dart:209-220` for the reviewer branch, `:249-263` for the normal
branch), wrapped in `BlocProvider<AuthCubit>.value(value: this)` so the pushed
page shares the *same* cubit instance and therefore the same cooldown state.

### 1.2 SplashPage — `lib/ui/pages/splash_page.dart`

First Flutter route on every launch, signed in or not. Purely a brand beat; it
performs no auth work. After its timeline it does:

```dart
pushReplacement(  // splash_page.dart:225-234
  pageBuilder: (_,__,___) =>
      userPhone == null ? const WelcomePage() : HomePage(phone: userPhone!),
)
```

So the **session decision is made from the in-memory global `userPhone`**, which
`setUserPhone()` populated before `runApp` (§ 1.3).

Full motion spec in §7.

### 1.3 Startup session restore — `main.dart:295-316`

```dart
Future setUserPhone() async {
  SharedPreferences pref1 = await SharedPreferences.getInstance();
  userPhone = pref1.getString('phone');

  if (Session.migrationRequired && Session.needsReauth(userPhone)) {
    await pref1.remove('phone');
    userPhone = null;
  }
}
```

* `Session.migrationRequired` is a compile-time `const bool = true`
  (`session.dart:143`).
* `Session.needsReauth(stored)` returns `false` for `null`/empty, `false` for the
  literal `'guest'`, and otherwise `!FirebaseAuth.instance.currentUser != null`
  — i.e. **true whenever a phone is stored but no Firebase session exists**
  (`session.dart:119-123`).

Net effect: a device holding a phone from the pre-session era, or whose Firebase
session was dropped, is silently signed out at launch and sent to `WelcomePage`.

### 1.4 WelcomePage — `lib/ui/pages/welcome_screen.dart`

The sign-in screen. `Scaffold(backgroundColor: Colors.white)`, `SafeArea`,
tap-anywhere-to-dismiss-keyboard (`GestureDetector` with
`HitTestBehavior.opaque` → `FocusScope.unfocus()`), a `SingleChildScrollView`
padded `EdgeInsets.fromLTRB(24.w, 0, 24.w, 24.h)` wrapping an `IntrinsicHeight`
column with `minHeight: constraints.maxHeight`.

Contents, top to bottom:

1. `SizedBox(height: 32.h)`
2. Logo: `assets/images/splash_mark.png`, `height: 76.h`, `fit: contain`,
   **tinted** `color: MyStyles.c2` (Flutter's `Image.color` uses
   `BlendMode.srcIn`, so the white-on-transparent mark is filled solid green).
   Wrapped in `FadeSlideIn` (delay 0).
3. `SizedBox(height: 28.h)`
4. `'أهلاً بك'` — 26.r, bold, `Colors.black87`, `textAlign: right`. `FadeSlideIn(delay: 60ms)`.
5. `SizedBox(height: 6.h)`
6. `'سجّل دخولك بالجوال للمتابعة'` — 14.r, `Colors.black54`, right. `FadeSlideIn(delay: 110ms)`.
7. `SizedBox(height: 30.h)`
8. Label `'رقم الجوال'` — 13.r, `black54`, `w600`, right.
9. `SizedBox(height: 8.h)` then the phone field (§1.4.1).
10. An `AnimatedSize` error slot (§7).
11. `SizedBox(height: 24.h)`, primary button `'تسجيل الدخول'` (§1.4.2).
12. `SizedBox(height: 12.h)`, `TextButton` `'الدخول كزائر'` — 15.r, `MyStyles.c2`,
    `w600`, inside `SizedBox(height: 52.h)`. Disabled while `wasLoggingIn`.
13. `SizedBox(height: 20.h)`, `Expanded(SizedBox())` spacer.
14. Sign-up line, centred `Row`: `'ليس لديك حساب؟ '` (14.r, `black54`) +
    tappable `'إنشاء حساب'` (14.r, `MyStyles.c2`, bold). Tap opens the
    account-type sheet; disabled while `wasLoggingIn`.

#### 1.4.1 The phone field (`welcome_screen.dart:198-266`)

`Container(height: 56.h)`, `color: Colors.grey.shade50` (#FAFAFA),
`borderRadius: 14.r`, border:

| condition | colour | width |
| --- | --- | --- |
| `_phoneError != null` | `Colors.red.shade300` (#E57373) | 1 |
| focused, no error | `MyStyles.c2` (#306543) | 1.6 |
| otherwise | `Colors.grey.shade300` (#E0E0E0) | 1 |

Wrapped in `Directionality(TextDirection.ltr)` — deliberate: under `Locale('ar')`
the `Row` would otherwise put the dial code to the **right** of the digits
(`welcome_screen.dart:214-217`; pinned by
`mobile-app/test/phone_field_direction_test.dart:47-61`). Layout, left to right:

* `CountryCodePicker` (§1.4.3), disabled while `wasLoggingIn`
* 1px × 24.h grey divider (`Colors.grey.shade300`)
* `Expanded(TextField)`:
  * `keyboardType: phone`
  * `inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(15)]`
    — non-digits are rejected **as they are typed**. `digitsOnly` matches ASCII
    `[0-9]` only, so Arabic-Indic `٢` is *dropped*, not folded. Verified:
    typing `+966 5a1٢2b` leaves `966512`
    (`test/phone_field_direction_test.dart:72-86`).
  * `textDirection: ltr`, `textAlign: left`, 16.r, `black87`
  * `hintText: '5XXXXXXXX'`, hint 15.r `Colors.grey.shade400`
  * `onChanged` → re-runs `_validatePhone` on every keystroke and sets `_phoneError`
  * `onSubmitted` → `_login()`

#### 1.4.2 Primary button

`SizedBox(height: 54.h)` → `ElevatedButton`, `elevation: 0`,
`backgroundColor: MyStyles.c2`, `disabledBackgroundColor: MyStyles.c2` at
`alpha 0.5`, `borderRadius: 14.r`. Label `'تسجيل الدخول'` 16.r white bold.
While `wasLoggingIn` the label is replaced by a
`CircularProgressIndicator(strokeWidth: 2.4, color: white)` sized `20.r × 20.r`,
and `onPressed` is null.

#### 1.4.3 CountryCodePicker — `lib/ui/widgets/country_code_picker.dart`

Trigger: `InkWell` (radius 8.r), padding `start: 8.w, end: 4.w`, a `Row` of
[emoji flag 18.r] + 4.w gap + [dial code, forced LTR, `black87` bold, 15.r] +
`Icons.arrow_drop_down` 18.r `black54`.

Tapping opens `showModalBottomSheet(isScrollControlled: true, backgroundColor: transparent)`
containing `_CountrySheet`:

* Outer `Padding(top: 80.h)`, container `color: MyStyles.c1` (#BBDEC0),
  top corners 20.r, bottom padded by the safe-area inset.
* 10.h gap, then a 40.w × 4.h `Colors.black26` grab handle, radius 4.r.
* Search `TextField` padded 12.r: RTL, `hintText: 'ابحث عن الدولة'`,
  `prefixIcon: Icons.search` 20.r, `filled` white, radius 10.r, no border.
* List:
  * **while searching** (`_search.text.trim().isNotEmpty`): flat
    `Countries.search(query)` results.
  * **not searching**: header `'الأكثر استخداماً'`, then `Countries.preferred`
    (29 entries, see below), then header `'كل الدول'`, then the whole
    `Countries.all` list again (**90** entries) — so the preferred countries appear
    twice, by design of the index arithmetic at `country_code_picker.dart:140-153`.
  * Headers: `EdgeInsetsDirectional(start: 16.w, end: 16.w, top: 12.h, bottom: 4.h)`,
    start-aligned, `MyStyles.c2` bold 15.r.
  * Rows: `ListTile(dense: true)`, leading = flag 22.r, title = `nameAr` 15.r
    `black87`, trailing = dial code forced LTR, `MyStyles.c2` bold when it is
    the selected ISO else `black54` normal. Tap pops the sheet with the country.

`Countries.search(q)` (`countries.dart:94-104`) matches on: Arabic name
`contains(q)`, lowercased ISO `contains(q)`, or — when `q` contains digits —
`dialDigits.contains(digits)`.

`Countries.preferredIso` order (`countries.dart:60-65`):
`SA, AE, KW, QA, BH, OM, YE, EG, JO, SY, LB, IQ, PS, SD, LY, TN, DZ, MA, MR, SO, DJ, KM, PK, IN, BD, PH, ID, NP, LK`.

Default selection everywhere: `Countries.saudiArabia` = `Country('SA', '+966', 'السعودية', '🇸🇦')`.

Full country table: `countries.dart:106-197`, **90** entries, Arabic names, emoji
flags. Note two ISO codes share `+7` (`KZ`, `RU`) and two share `+1` (`US`, `CA`);
`byDialCode` resolves by **longest prefix** and returns the first of equal length
(`countries.dart:81-91`).

#### 1.4.4 Account-type sheet (`welcome_screen.dart:334-400`)

`showModalBottomSheet(backgroundColor: white, top corners 22.r)`, `SafeArea`,
padding `fromLTRB(20.w, 18.h, 20.w, 20.h)`, `mainAxisSize: min`:

* 40.w × 4.h `Colors.grey.shade300` grab handle, radius 4.r
* 18.h gap, `'نوع الحساب'` 18.r bold `black87` centred
* 4.h gap, `'اختر كيف تريد استخدام التطبيق'` 13.r `black54` centred
* 18.h gap, tile → **مقدم خدمة (مقاول)** / `'أعرض خدماتي وأتقدم على المشاريع'` /
  `assets/images/const.png` → pops the sheet, `pushNamed('constructor_login_page')`
* 12.h gap, tile → **طالب خدمة** / `'أنشر مشروعي وأختار المقاول المناسب'` /
  `assets/images/owner1.png` → pops the sheet, `pushNamed('customer_login_page')`

Tile chrome (`_AccountTypeTile`, `welcome_screen.dart:467-533`): `InkWell`
radius 14.r, `Container` padding 14.r, radius 14.r, border `Colors.grey.shade300`;
inside a `Row`: 48.r square with `color: MyStyles.c1`, radius 12.r, padding 6.r,
holding the asset; 12.w gap; title 15.r bold `black87` + 2.h + subtitle 12.r
`black54`; trailing `Icons.chevron_right` 22.r `black38` (Material mirrors
`chevron_right` under RTL, so it points left).

### 1.5 CustomerLoginPage — `lib/ui/pages/customer_login_page.dart`

Wrapped in `BlocListener<AuthCubit, AuthStates>` that shows a `SnackBar` on
`AuthValidationStates` — **dead code**: `AuthCubit` never calls `emit`
(verified: no `emit(` anywhere in `logic/auth_cubit/`).

Chrome is `AuthScaffold` (§1.7) with `title: 'إنشاء حساب'`,
`subtitle: 'حساب طالب خدمة — انشر مشروعك واختر المقاول المناسب'`.

Fields, in order (all disabled while `wasSignig`):

1. `AuthField` — label `'الاسم'`, hint `'الاسم بالكامل'`, `Icons.person_outline`,
   `maxLength: 60`.
2. 18.h — `CityField` — label `'المدينة'` (default), hint `'اختر مكان الإقامة'`.
3. 18.h — `AuthPhoneField` — label `'رقم الجوال'`.
4. 20.h — `AuthTermsRow`.
5. 22.h — `AuthPrimaryButton(label: 'إنشاء حساب')`.

### 1.6 ConstructorLoginPage — `lib/ui/pages/constructor_login_page.dart`

`AuthScaffold(title: 'إنشاء حساب', subtitle: 'حساب مقدم خدمة — اعرض خدماتك وتقدّم على المشاريع')`.

1. **Account-type segmented switch** (`_buildAccountTypeSwitch`, lines 202-255).
   `Container(padding: 4.r, color: Colors.grey.shade100, radius: 14.r)`, forced
   `Directionality.rtl` so the default reads first (rightmost). Two `Expanded`
   tabs: `'حساب شخصي'` → `personAccount = 1`, `'حساب شركات'` → `personAccount = 2`.
   Selected tab: `AnimatedContainer(duration: 200ms)`, `color: MyStyles.c2`,
   radius 11.r, label white bold 14.r; unselected: transparent, `black54`.
   Switching **clears `_nameError`, `_serialError`, `_jobsError`** (they were
   computed for the other shape) but leaves `_cityError` and `_phoneError`.
2. 20.h — `AuthField` — label/hint swap on account type:
   personal → `'الاسم'` / `'الاسم بالكامل'`; company → `'اسم المؤسسة'` / `'الاسم التجاري'`.
   `Icons.person_outline`, `maxLength: 60`.
3. 18.h — `CityField` — hint `'اختر مكان العمل'`.
4. 18.h — `AuthPhoneField`.
5. **Company only** — 18.h — `AuthField` label `'السجل التجاري'`,
   hint `'رقم السجل التجاري'`, `Icons.numbers`, `maxLength: 20`,
   `keyboardType: number`.
6. 22.h — services block (`_buildServices`, lines 257-350):
   * Label `'الخدمات التي تقدمها'` 13.r `black54` `w600` right.
   * 8.h, a `Container(padding: 10.r, color: Colors.grey.shade50, radius: 14.r,
     border: red.shade300 when `_jobsError != null` else grey.shade300)` wrapping
     a `TradePicker(selected: userJobs, maxSelection: 10)`.
   * `TradePicker` (`lib/ui/widgets/request/trade_picker.dart`) = a search field
     (`hintText: 'ابحث عن تخصص'`, `prefixIcon: search` 18.r accent, filled white,
     radius 10.r, no border) over the global `jobs` list, matched with
     `normalizeArabic` folding; results are chips in a `Wrap(spacing: 6.w,
     runSpacing: 6.h)` inside `ConstrainedBox(maxHeight: 190.h)` +
     `SingleChildScrollView`. Empty search → `'لا يوجد تخصص بهذا الاسم'`.
     Exceeding `maxSelection` shows a `SnackBar`:
     `'يمكنك اختيار 10 تخصصات على الأكثر'`.
   * 10.h — selected chips echoed in a right-aligned `Wrap`: pill
     `padding(10.w, 6.h)`, `color: MyStyles.c1`, radius 20.r, containing
     `Icons.close` 15.r `black45` (removes the trade) + 6.w + the trade name RTL,
     13.r `MyStyles.c2` bold.
   * `_jobsError`, when set, renders 8.h below in 12.r `Colors.red.shade700`.
7. 20.h — `AuthTermsRow`.
8. 22.h — `AuthPrimaryButton(label: 'إنشاء حساب')`.

### 1.7 Shared auth furniture — `lib/ui/widgets/auth/auth_widgets.dart`

**`AuthScaffold`** — white `Scaffold`; `AppBar` white, `elevation: 0`,
`surfaceTintColor: white`, leading `IconButton(Icons.arrow_back, black87, 22.r)`
→ `Navigator.maybePop()`, `centerTitle: true`, title 17.r `black87` bold.
Body: `SafeArea` → tap-to-unfocus `GestureDetector` → `SingleChildScrollView`
padded `fromLTRB(20.w, 4.h, 20.w, 28.h)` → column of
`FadeSlideIn(subtitle 14.r black54 right)`, 22.h, `FadeSlideIn(delay: 80ms, child)`.

**`AuthFieldShell`** — the label/box/error frame. Label 13.r `w600`, right,
coloured `MyStyles.c2` when focused-and-no-error else `black54`. 8.h gap.
A `Focus(canRequestFocus: false)` wrapper reports descendant focus, driving an
`AnimatedContainer(duration: 140ms, curve: easeOutCubic, height: 54.h)`:

| state | fill | border colour | border width |
| --- | --- | --- | --- |
| error | `Colors.red.shade50` @ alpha 0.5 | `Colors.red.shade300` | 1 |
| focused | `Colors.grey.shade50` | `MyStyles.c2` | 1.6 |
| idle | `Colors.grey.shade50` | `Colors.grey.shade300` | 1 |

Radius 14.r throughout. Below it an `AnimatedSize(duration: 140ms,
curve: Cubic(0.2,0,0,1), alignment: topCenter)` holding either the error text
(6.h top padding, 12.r, `Colors.red.shade700`, right-aligned) or a
zero-height full-width spacer.

**`AuthField`** — `AuthFieldShell` around `Directionality(rtl)` → `Row`:
optional 12.w + leading `Icon(size 20.r, black38)`, then `Expanded(TextField)`
with `textDirection: rtl`, `textAlign: right`, 15.r `black87`,
`contentPadding: horizontal 12.w`, `counterText: ''` (so `maxLength` bounds the
value without drawing a counter), hint 14.r `Colors.grey.shade400` RTL.

**`AuthPhoneField`** — `AuthFieldShell(label: 'رقم الجوال')` around
`Directionality(ltr)` → `Row`: `CountryCodePicker`, 1px × 24.h `grey.shade300`
divider, `Expanded(TextField)` identical to §1.4.1 except font 15.r and hint 14.r.

**`AuthPrimaryButton`** — identical geometry/colours to §1.4.2.

**`AuthTermsRow`** — `Row(mainAxisAlignment: end)`: an `Expanded`
`GestureDetector` over `Text.rich` (RTL, right-aligned) reading
`'أوافق على '` (13.r `black87`) + `'الشروط والأحكام'` (13.r `MyStyles.c2`, bold,
underlined) — tapping **anywhere on the text** opens the terms dialog; then a
`Checkbox(side: grey.shade400, activeColor: MyStyles.c2)`.

**`CityField`** (`lib/ui/widgets/city_picker.dart:208-302`) — a read-only,
tap-to-open field, *not* a text input. Label 13.r `black54` `w600` right, 8.h,
`InkWell(radius 14.r)` over `Container(height: 54.h, padding: horizontal 12.w,
color: grey.shade50, radius 14.r, border: red.shade300 on error else grey.shade300)`
containing `Directionality(rtl)` → `Row`: `Icons.place_outlined` 20.r `black38`,
10.w, `Expanded(Text)` (hint when empty in `grey.shade400`, else value in
`black87`, 15.r, RTL right), `Icons.keyboard_arrow_down` 22.r `black38`.
Error line 6.h below, 12.r `red.shade700`.

Tapping unfocuses, then opens `showCityPicker(context, selected: value.isEmpty ? null : value)`
— note **`includeAll` is left at its default `false`**, so the filter sentinel
`'الكل'` is *not* offered during registration (`city_picker.dart:16-20, 49-57`).

**City sheet** — `showModalBottomSheet(isScrollControlled: true,
backgroundColor: transparent)`; container `height: 560.h + safeAreaBottom`,
white, top corners 22.r; padded up by the keyboard inset
(`MediaQuery.viewInsets.bottom`). 10.h, a 40.w × 4.h `grey.shade300` handle
(radius 4.r), 14.h, title `'اختر المدينة'` 17.r bold `black87`, 12.h, a search box
(`height: 46.h`, `grey.shade100`, radius 12.r, RTL row: 12.w +
`Icons.search` 20.r `black38` + `TextField` RTL right 15.r,
hint `'ابحث عن مدينة'` 14.r `grey.shade400`), 8.h, then a
`ListView.separated` (`Divider(height: 1.h, color: black12)`) of rows
`InkWell` → `padding(horizontal 18.w, vertical 14.h)` → `Row(mainAxisAlignment: end)`
with an optional `Icons.check` 18.r `MyStyles.c2` + 8.w before the city name
(15.r, `MyStyles.c2` bold when selected else `black87`, RTL). No matches →
centred `'لا توجد نتائج'` 14.r `black45`.

Search is a plain substring match on the trimmed query (`city_picker.dart:67-72`)
— no Arabic folding here, unlike `TradePicker`.

**Terms dialog** — `showAlertDialog` (`shared.dart:76-86`): a Material
`AlertDialog` with `backgroundColor: MyStyles.c2` (dark green),
`contentPadding: 10.r`, `insetPadding: top 30.h, bottom 30, left/right 20.w`,
content in a `SingleChildScrollView`. Contents (identical on both registration
screens, `customer_login_page.dart:155-195` / `constructor_login_page.dart:352-392`):
`'اتفاقية الاستخدام'` in `Colors.orangeAccent` at 24.r; `'مقدمة'`; the whole
`conditions` string from `lib/data.dart:181-399` (a ~220-line Arabic terms
document, all white 15.r centred); 10.h; then a
`SizedBox(height: 34.h, width: 240.w)` `ElevatedButton`
(`backgroundColor: Colors.orangeAccent`, radius 10.r) labelled
`'الموافقة على الشروط'` in black — pressing it sets `acceptConditions = true`
and pops the dialog. Dismissing without pressing it leaves the checkbox as it was.

### 1.8 OtpPage — `lib/ui/pages/otp_page.dart`

Constructor: `OtpPage({UserModel? userModel, required String phone, required bool wasExisted})`.

* `phone` — already normalised to `+<dialcode><subscriber>`.
* `wasExisted` — `true` for sign-in, `false` for registration.
* `userModel` — the unsaved account, present only when `wasExisted == false`.

White `Scaffold`. `AppBar` white, `elevation: 0`, `surfaceTintColor: white`,
back `IconButton(Icons.arrow_back, black87, 22.r)` → `maybePop()`,
`centerTitle: true`, title `'التحقق من الرقم'` 17.r `black87` bold.

Body: `SafeArea` → tap-to-unfocus → `SingleChildScrollView` padded
`fromLTRB(20.w, 20.h, 20.w, 28.h)`:

1. `FadeSlideIn` → 64.r circle, `color: MyStyles.c1`, `Icons.sms_outlined` 30.r `MyStyles.c2`.
2. 20.h — `FadeSlideIn(delay: 70ms)` → `'أدخل رمز التحقق'` 20.r bold `black87` centred.
3. 8.h — `'أرسلنا رمزاً عبر واتساب إلى'` 14.r `black54` centred.
4. 2.h — the phone, forced `Directionality.ltr`, 15.r `MyStyles.c2` bold centred.
5. 28.h — `_CodeBoxes` (§1.8.1).
6. 24.h — confirm button: `SizedBox(height: 54.h)` `ElevatedButton`, same style
   as §1.4.2, label `'تأكيد'`; spinner while `wasConfirming`.
7. 14.h — `_ResendRow` (§1.8.2).

#### 1.8.1 `_CodeBoxes` (lines 376-449)

Six boxes (`_codeLength = OtpChallenge.codeLength = 6`) laid out in a
`Directionality(ltr)` `Row(mainAxisAlignment: center)` — the first digit lands
in the **leftmost** box even on this RTL screen.

Each `_Box`: `AnimatedContainer(duration: 140ms, curve: easeOutCubic)`,
`44.w × 56.h`, radius 12.r, centred glyph 22.r bold `AppTheme.textPrimary`
(`black87`).

| box state | fill | border | width |
| --- | --- | --- | --- |
| active (enabled ∧ focused ∧ `i == value.length`) | see below | `MyStyles.c2` | 2 |
| filled (`i < value.length`) | `AppTheme.tint` (#BBDEC0) @ alpha 0.45 | `MyStyles.c2` @ alpha 0.4 | 1 |
| empty | `Colors.grey.shade50` | `Colors.grey.shade300` | 1 |

(Fill is decided by `filled` alone; `active` only changes the border.)

Behind them, a **real `TextField` at `Opacity(0)`** inside `SizedBox(height: 56.h)`
— zero opacity rather than zero size, so it can hold focus and raise the
keyboard. `autofocus: true`, `keyboardType: number`,
`textInputAction: done`, `maxLength: 6`, `inputFormatters: [digitsOnly]`,
`counterText: ''`, no border. `onSubmitted` → `_confirm()`. A `GestureDetector`
(`HitTestBehavior.opaque`) over the whole stack requests focus on the hidden field.

#### 1.8.2 `_ResendRow` (lines 493-551)

Column:

* `'لم يصلك الرمز؟'` 12.r `AppTheme.textSecondary` (`black54`) centred.
* 4.h, then an `AnimatedSwitcher(duration: 260ms)` between three keyed children:
  * `busy` → `CircularProgressIndicator(strokeWidth: 2, color: MyStyles.c2)` 18.r.
  * `secondsLeft > 0` → `'يمكنك طلب رمز جديد بعد $secondsLeft ثانية'`,
    12.r `AppTheme.textFaint` (`black38`), centred.
  * otherwise → `TextButton('إعادة إرسال الرمز')`, 13.r bold `MyStyles.c2`.

---

## 2. User journeys (numbered, step by step, including every branch)

### Journey 1 — Cold launch, returning signed-in user

1. `main()` runs: `Firebase.initializeApp`, Firestore settings
   (`persistenceEnabled: true`, `cacheSizeBytes: CACHE_SIZE_UNLIMITED`).
2. `AppVersionGate.check()` reads the minimum — `config/appVersion` on the
   Firestore build, S1 (`GET /api/v1/config/app-version`, unsigned) on the app's
   API build (`AppVersionGate.chooseSource`; P-4) — with a 5s timeout and
   **fails open** on every error path (`AppVersionGate.check`).
3. `setUserPhone()` reads `SharedPreferences['phone']`.
   * **Branch A** — no stored phone → `userPhone = null`.
   * **Branch B** — stored phone and `FirebaseAuth.currentUser != null` →
     `userPhone` kept.
   * **Branch C** — stored phone but **no** Firebase session → the pref is
     removed and `userPhone = null` (`main.dart:311-315`). The user is silently
     signed out.
4. Device-local stores load for the stored account (`loadDeviceStores(owner:)`, awaited:
   `BlockedUsers`, `SavedContractors`, `SavedGoods`, `SavedRequests`, `SavedProperties`,
   `NotificationPrefs`, `Ideabooks`); if `userPhone != null`, one un-awaited
   `syncDeviceStores(userPhone!)` pulls six of them in a `Future.wait` (every one but
   `NotificationPrefs`), not forced, so each skips its query inside its own sync window.
5. `PushService.initialize()` with a 5s timeout; failure is swallowed.
6. `runApp` → route `'/'`.
   * If `appVersionStatus.mustUpdate` → `UpdateRequiredPage`, dead end
     (`'يلزم تحديث التطبيق'`, `'هذه النسخة لم تعد مدعومة. حدّث التطبيق للمتابعة — بياناتك ومشاريعك كما هي ولن يضيع منها شيء.'`).
   * Else → `SplashPage`, ~1850 ms (700 ms under reduced motion).
7. `SplashPage._leave()` → `pushReplacement` to
   `HomePage(phone: userPhone!)` (branch B) or `WelcomePage` (branches A/C).

### Journey 2 — Sign in with an existing account

1. `WelcomePage`, user picks a country (default 🇸🇦 +966) and types digits.
   Non-digits are rejected as typed; max 15 digits.
2. Every keystroke re-runs `_validatePhone` and updates the inline error slot.
3. Tap `'تسجيل الدخول'` (or press Enter) → `_login()` (`welcome_screen.dart:413-463`):
   1. `_validatePhone(phoneController.text)` — non-null → set `_phoneError`, stop.
   2. `phone = selectedCountry.composePhone(text)` (§6.1).
   3. Unfocus, `setState(wasLoggingIn = true)` (button + field + picker +
      guest button + sign-up link all disable).
   4. `await cubit.checkUserExistanceFromCubit(phone)` — a Firestore query (§4.1).
   5. `if (!mounted) return;`
   6. **Exists** → `await cubit.verifyPhoneNumber2(wasExisted: true, phone, userModel: null)`
      (Journey 4), then `await Future.delayed(3s)` — a hard 3-second wait that
      runs *after* the OTP page has been pushed and keeps `wasLoggingIn` true
      underneath it.
   7. **Does not exist** → a top toast, red, 5 s,
      `toastHorizontalMargin: 20`:
      `'لا يوجد حساب على هذا الرقم، برجاء إنشاء حساب جديد'`.
   8. `finally` → `if (mounted) setState(wasLoggingIn = false)`.

   There is **no reviewer short-circuit** here any more. One used to run ahead
   of both validation and the existence check, matching `'+201555767011'` in
   four shapes; it was removed when the demo accounts moved server-side, and
   nothing in the client now treats any number specially.

### Journey 3 — Register (customer or contractor)

1. `WelcomePage` → `'إنشاء حساب'` → account-type sheet → one of the two forms.
2. User fills the form. Each field re-validates on change and shows its own
   inline error.
3. Tap `'إنشاء حساب'` → `_submit()`:

   **Customer** (`customer_login_page.dart:199-259`):
   1. Unfocus.
   2. `_validateAll()` fills `_nameError`, `_cityError`, `_phoneError` at once.
      Any failure → red top toast `'برجاء ملء جميع الحقول'` and stop.
   3. `!acceptConditions` → alert toast `'برجاء الموافقة على الشروط والأحكام'`, stop.
   4. Build `UserModel` (§4.3) with `wasCustomer: true`, `services: []`,
      `serial: ''`, `date: DateTime.now().toUtc().toString()`.
   5. `setState(wasSignig = true)`.
   6. `await cubit.checkUserExistanceFromCubit(userModel.phone)`.
      * exists → red top toast `'هذا الرقم مستخدم مسبقاً'`, stop (finally clears busy).
      * not exists → `await cubit.verifyPhoneNumber2(wasExisted: false, phone, userModel)`,
        then `await Future.delayed(3s)`.
   7. `finally` → clear `wasSignig` if still mounted.

   **Contractor** (`constructor_login_page.dart:396-463`) — same shape, four
   differences:
   1. `_validateAll()` also fills `_serialError` (company only) and `_jobsError`.
   2. **`_jobsError` is checked first and reported on its own**: if set, an
      alert toast carrying the jobs message is shown and the generic
      "fill everything" toast never appears (lines 401-404).
   3. The model carries `services: userJobs`, `wasCustomer: false`, and
      `serial: _isCompany ? seriallController.text.trim() : ''`.
   4. `verifyPhoneNumber2` is wrapped in
      `.timeout(Duration(seconds: 7), onTimeout: () { if (mounted) showAlertToast('تحقق من قوة شبكة الإنترنت', context); })`
      — the timeout only *reports*; the underlying future keeps running and may
      still push the OTP page afterwards.

### Journey 4 — `verifyPhoneNumber2`: send the code and open the OTP screen

`auth_cubit.dart:191-264`. Called by all three screens.

1. **Local cooldown gate** — `if (secondsUntilResend() > 0 && _otp.pendingPhone == phone)`
   → alert toast `'برجاء الانتظار $wait ثانية قبل طلب كود جديد'` and return.
   Note the `&&`: a cooldown against a *different* number does not block.
2. **Reviewer branch** — `phone == reviewerTestPhone` → push `OtpPage`
   immediately. No HTTP call, no toast, no `noteSent`, so the resend button on
   the OTP page is live from the first frame.
3. `await OtpApi.requestOtp(phone)` (§5.1).
4. `if (!context.mounted) return;` — guards against the screen being popped
   during the call (the contractor form races it against a 7s timeout).
5. **Failure** → `showAlertToast(result.message, context)` and return.
   **The OTP page is not pushed on a failed send.**
6. `_otp.noteSent(phone: phone)` — starts the 60 s local cooldown, clears any
   locally armed code, resets attempts. Only after the server confirms.
7. Green top toast, 4 s:
   `'جاري إرسالة كود التحقق علي رقم الهاتف برجاء إدخال الكود في الأسفل فور وصوله'`.
8. `Navigator.push(MaterialPageRoute(BlocProvider<AuthCubit>.value(value: this, child: OtpPage(...))))`.

### Journey 5 — Enter the code

`otp_page.dart`.

1. `initState`: listen to the controller, listen to focus, `_startCooldown()`
   — reads `AuthCubit.secondsUntilResend()` once and, when > 0, starts a
   `Timer.periodic(1s)` that decrements `_resendIn` and cancels itself at 0.
   The hidden field autofocuses.
2. Typing: `_onCodeChanged` runs `setState` on every change, and when
   `controller.text.length == 6 && !wasConfirming` it unfocuses and calls
   `_confirm()` — **auto-submit on the sixth digit**.
3. `_confirm()` → `wasConfirming = true` → `await checkSmsCode()` →
   `if (!mounted) return` → `wasConfirming = false`.
4. `checkSmsCode()` (lines 275-367):
   1. Capture `NavigatorState` and `AuthCubit` **before** the first await.
   2. `isReviewer = widget.phone == reviewerTestPhone`.
   3. **If not reviewer:**
      * `input = controller.text.trim()`; empty → alert toast `'برجاء إدخال الكود'`, return.
      * `outcome = await authCubit.verifyCode(input, phone: widget.phone)`.
      * `if (!context.mounted) return;`
      * switch on `outcome` — see the table in §6.4. Anything but `success`
        shows a toast and returns; the code stays in the boxes.
   4. **If registering** (`wasExisted == false && userModel != null`):
      `await authCubit.storeUserDataFromCubit(userModel!)` inside a try/catch.
      Any throw → alert toast `'تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى'`
      and return **without** navigating and **without** storing the phone.
      This ordering is deliberate (comment at lines 329-332): the account
      document must exist before the route is torn down.
   5. `await rememberSignedIn(signedInPhone)`: `SharedPreferences.setString('phone', …)` and the
      in-memory `userPhone`, which the API build's forms and the ended-session listener read.
   6. `await loadDeviceStores(owner: signedInPhone)` switches every store to this account's
      lists (awaited: one preferences read each, and the home feeds filter on them
      synchronously), then `unawaited(syncDeviceStores(signedInPhone, force: true))` pulls the
      server copies, forced past each store's sync window (a new sign-in on this device) and
      not awaited, so a slow network cannot sit between "تأكيد" and the home screen.
   7. `if (!mounted) return;` then
      `_goHome(navigator, signedInPhone)`: `navigator.pushAndRemoveUntil(HomePage(phone: signedInPhone), (_) => false)`
      — the whole stack is discarded, so there is no way back to the auth flow.

### Journey 6 — Resend

`otp_page.dart:104-125` → `auth_cubit.dart:173-188`.

1. Guard: `if (_resending || _resendIn > 0) return;` (the button is only rendered
   when `_resendIn == 0`, so this is belt-and-braces).
2. `_resending = true` → the row swaps to a spinner.
3. `await AuthCubit.resendCodeTo(phone)`:
   * `phone == reviewerTestPhone` → return `null` immediately (success, no-op).
     Checked **before** the cooldown, so the reviewer is never locked out
     (`test/auth_resend_test.dart:48-55`).
   * `wait = secondsUntilResend()`; `> 0` → return
     `'برجاء الانتظار $wait ثانية قبل طلب كود جديد'`. A refused resend does
     **not** restart the cooldown (`test/auth_resend_test.dart:76-86`).
   * `await OtpApi.requestOtp(phone)`; on failure return `result.message` (§5.3).
   * `_otp.noteSent(phone: phone)`; return `null`.
4. `if (!mounted) return;` `_resending = false`.
5. **Error** → `showAlertToast(error)` then `_startCooldown()` (resync from the
   cubit, which is the authority).
6. **Success** → `controller.clear()`, green toast `'تم إرسال كود جديد'`,
   `_startCooldown()`.

### Journey 7 — Continue as guest

`welcome_screen.dart:323-330`:

```dart
isGuestUser = true;
Navigator.of(context).pushReplacement(
  MaterialPageRoute(builder: (ctx) => const HomePage(phone: 'guest')),
);
```

* `isGuestUser` is a **top-level mutable global** in `main.dart:36`, reset to
  `false` at the top of `main()` (line 39).
* Nothing is written to `SharedPreferences`, so **guest mode does not survive a
  cold start**: the next launch has `userPhone == null` and lands back on
  `WelcomePage`. (The `storedPhone == 'guest'` branch in
  `Session.needsReauth`, `session.dart:121`, is therefore unreachable in
  practice — nothing ever stores `'guest'`.)
* `HomePage` is handed the literal string `'guest'` as its `phone`.
  `UsersCubit.getCurrentUserData` short-circuits on `isGuestUser` and returns
  `null` without any Firestore read (`user_cubit.dart:188-199`), so no
  `users/guest` document is ever requested.
* Guests get the sponsored strip (`sponsored.bind('')`) but **no** notifications
  stream and **no** push token binding (`home_page.dart:77-90`).
* Guest-gated actions across the app show
  `'سجّل الدخول أولًا حتى تتمكن من نشر إعلان'` and similar; the pattern is
  `if (isGuestUser) { showAlertToast(...); return; }`.

### Journey 8 — Guest converts to a real account

Two entry points, both identical in mechanism:

* the `_SignInChip` in the home header (`home_header.dart:181-188`)
* the profile row, which renders as `'تسجيل الدخول'` when `isGuestUser`
  (`profile_page.dart:468-474`, calling the same `_signOut`)

```dart
isGuestUser = false;
userPhone = null;
restartApp(context);
```

`restartApp` (`main.dart:282-288`) = `Phoenix.rebirth(context)` **plus** a
post-frame `navigatorKey.currentState.pushNamedAndRemoveUntil('/', (_) => false)`.
The second half is load-bearing: `MaterialApp.navigatorKey` is a `GlobalKey`
owned by the `PushService` singleton, which outlives the rebirth, so the rebuilt
`MaterialApp` *adopts the same Navigator with its route stack intact*. Without
the explicit reset the user stays parked on `HomePage`.

Note `main()` does **not** re-run, so `setUserPhone()` is not re-executed; the
in-memory globals must be cleared by hand, which is exactly what these two lines
do.

### Journey 9 — Sign out

`profile_page.dart:829-856`:

1. `isSigningOut = true`.
2. `await PushService.instance.unbind()` — retire this device's FCM token first,
   so the next user on the phone does not inherit notifications.
3. `await Session.signOut()` → `FirebaseAuth.signOut()`, wrapped so it never
   throws (`session.dart:152-158`).
4. `SharedPreferences.remove('phone')`.
5. `userPhone = null; isGuestUser = false;`
6. `restartApp(context)`.

### Journey 10 — Delete account

`profile_page.dart:858-907`:

1. Confirm dialog — title `'حذف الحساب'`, message
   `'هل أنت متأكد من حذف حسابك نهائيا ؟ سيتم حذف بياناتك وخدماتك ومشاريعك ولا يمكن التراجع عن هذه الخطوة.'`,
   confirm `'حذف الحساب'`. Cancel → nothing.
2. `isDeletingAccount = true`, `await PushService.instance.unbind()`.
3. `await FunctionsApi().deleteAccount()` — the `deleteAccount` **callable** in
   region `us-central1`, 2-minute timeout, looped up to **25 rounds** until the
   response is `{done: true}`; 25 rounds without `done` throws
   `StateError('deleteAccount never finished after 25 rounds')`
   (`functions_api.dart:32-44`).
4. Any throw → `isDeletingAccount = false`, alert toast
   `'تعذر حذف الحساب, برجاء المحاولة مرة أخرى'`, stop.
5. `Session.signOut()`, `prefs.remove('phone')`, `userPhone = null`,
   `isGuestUser = false`, `restartApp(context)`.

### Journey 11 — Store-review demo accounts

There is no client-side journey any more. `+201555767011` (contractor) and
`+201555767012` (customer) are ordinary numbers as far as this app is concerned,
and signing into one is Journey 2, unmodified. The only difference is on the
server: `DEFAULT_DEMO_ACCOUNTS` in `backend/functions/index.js` maps both to the fixed
code held in `backend/functions/.env` (`DEMO_ACCOUNTS`), which `requestOtp` arms
without sending a WhatsApp message and
`verifyOtp` accepts without consulting the `otp_requests` record — still minting
the same custom token as any real verification.

**Why it moved.** The old journey ran entirely on the client: the welcome screen
matched the number in four shapes and skipped validation and the existence
check, `verifyPhoneNumber2` pushed the OTP page without contacting the gateway,
and `checkSmsCode()` skipped the code check. That last skip is the one that
mattered, because `Session.signIn` is only reached through `verifyCode` — so no
Firebase session was ever minted. Under the permissive rules that was invisible;
under the strict ones it meant every write was refused, and the next cold start
hit `Session.needsReauth` and signed the reviewer out again (see §9). Apple
rejected the submission for exactly that, twice, under 2.1(a) and 4.2.2.

---

## 3. State model (cubit/bloc states and every transition)

`AuthCubit` is a `Cubit<AuthStates>` that, in practice, **never changes state**.

```dart
abstract class AuthStates {}
class AuthInitialStates extends AuthStates {}
class AuthValidationStates extends AuthStates { String validator; }
```

`auth_states.dart` in full. `AuthCubit` calls `super(AuthInitialStates())`
(`auth_cubit.dart:36`) and there is **no `emit(` anywhere** in
`lib/logic/auth_cubit/`. So:

* the only state the cubit is ever in is `AuthInitialStates`;
* `AuthValidationStates` is never constructed;
* the `BlocListener<AuthCubit, AuthStates>` in `CustomerLoginPage`
  (`customer_login_page.dart:92-97`), which would `showSnackBar(state.validator)`,
  never fires.

**Do not port a bloc for this.** All real state lives in three places:

### 3.1 Widget-local state

| Screen | Field | Transitions |
| --- | --- | --- |
| `WelcomePage` | `selectedCountry: Country` | init `Countries.saudiArabia`; set by the picker sheet. |
| | `phoneController.text` | keystrokes, digit-filtered, ≤15. |
| | `_phoneError: String?` | recomputed on every keystroke and on failed submit. |
| | `wasLoggingIn: bool` | `false` → `true` before the existence check → `false` in `finally`. Never set on the reviewer path. |
| `CustomerLoginPage` | `nameController`, `locationController`, `phoneController`, `selectedCountry`, `acceptConditions`, `wasSignig`, `_nameError`, `_cityError`, `_phoneError` | as above; `acceptConditions` also forced true by the terms dialog's accept button. |
| `ConstructorLoginPage` | the above plus `seriallController`, `userJobs: List<String>`, `personAccount: int` (1 = شخصي, 2 = شركات), `_serialError`, `_jobsError` | switching `personAccount` clears `_nameError`, `_serialError`, `_jobsError`. Changing `userJobs` clears `_jobsError`. |
| `OtpPage` | `controller.text` | digit-filtered, ≤6; auto-submits at 6. |
| | `wasConfirming: bool` | `true` for the duration of `checkSmsCode`. Disables the button and the hidden field. |
| | `_resending: bool` | `true` for the duration of `resendCodeTo`. |
| | `_resendIn: int` | seeded from `AuthCubit.secondsUntilResend()`, decremented by a 1 s `Timer.periodic`, cancelled at 0 and in `dispose`. |

### 3.2 `OtpChallenge` — the cooldown/attempt state machine

`lib/logic/auth_cubit/otp_challenge.dart`. Owned privately by `AuthCubit`
(`final OtpChallenge _otp`). Constants:

```dart
static const int codeLength = 6;
static const Duration lifetime = Duration(minutes: 5);
static const Duration resendCooldown = Duration(seconds: 60);
static const int maxAttempts = 5;
```

Private fields: `_code`, `_phone`, `_issuedAt`, `_lastSentAt`, `_attempts`,
`_attemptsExhausted`.

Two mutators:

* **`noteSent({phone})`** — the only one used in production today.
  Sets `_code = null`, `_phone = phone`, `_issuedAt = null`,
  `_lastSentAt = now`, `_attempts = 0`, `_attemptsExhausted = false`.
  Deliberately arms nothing: the code lives only on the server, so
  `hasPendingCode` stays `false` and `verify()` answers `noPendingCode`
  (`test/auth_resend_test.dart:110-135`).
* **`arm({phone, code})`** — legacy client-side path, now used only by tests.
  Same as `noteSent` but sets `_code` and `_issuedAt = now`.

Readers:

* `pendingPhone` → `_phone`. Survives the code being consumed
  (`test/otp_challenge_test.dart:213-220`).
* `hasPendingCode` → `_code != null && _issuedAt != null && now - _issuedAt <= 5min`.
* `secondsUntilResend()` → `0` when `_lastSentAt == null`; otherwise
  `ceil((60s - (now - _lastSentAt)).inMilliseconds / 1000)`, floored at 0.
  Rounds a part-second **up**: at 59.5 s elapsed it returns `1`, never `0`
  (`test/otp_challenge_test.dart:197-205`).

`verify(input)` (legacy, still used by tests) transitions:

```
_attemptsExhausted           -> tooManyAttempts        (no state change)
_code == null                -> noPendingCode
now - _issuedAt > 5min       -> expired, clear code
_attempts++ ; wrong && _attempts >= 5
                             -> tooManyAttempts, exhausted = true, clear code
_attempts++ ; wrong          -> wrongCode
correct                      -> success, clear code (single use)
```

Input is folded by `OtpChallenge.normalizeDigits` (`otp_challenge.dart:190-204`):
keeps ASCII `0-9`, maps Arabic-Indic `U+0660–U+0669` and extended Arabic-Indic
`U+06F0–U+06F9` to ASCII, and **drops everything else** (spaces, hyphens).
So `' 123-456 '`, `'١٢٣٤٥٦'` and `'۱۲۳۴۵۶'` all verify against `123456`.

> Note: on the live server path `normalizeDigits` is **never applied** —
> `AuthCubit.verifyCode` posts `controller.text.trim()` straight to `verifyOtp`.
> The OTP field's `digitsOnly` formatter already blocks non-ASCII digits from
> being entered, so this only matters for pasted input. See §9.

### 3.3 Process-global session state

| Global | Declared | Written by | Read by |
| --- | --- | --- | --- |
| `String? userPhone` | `main.dart:290` | `setUserPhone()` at launch; `null`-ed by sign-out (`profile_page.dart:851, 902`) and by the guest→sign-in chip (`home_header.dart:186`) | `SplashPage` routing, moderation checks, save buttons, `PushService.routeLaunchTap` |
| `bool isGuestUser` | `main.dart:36` | `false` at the top of `main()`; `true` by "الدخول كزائر"; `false` by sign-out / delete / sign-in chip | ~40 call sites gating actions |
| `AppVersionStatus appVersionStatus` | `main.dart:293` | once, in `main()` | the `'/'` route and `PushService` |
| `FirebaseAuth.instance.currentUser` | SDK | `Session.signIn` / `Session.signOut` | `Session.phone`, `UsersCubit.phone`, `ReviewsFirestore`, `AdminFirestore`, `SponsoredAdFormPage` |
| `SharedPreferences['phone']` | — | `otp_page.dart:345`; removed by `setUserPhone` migration, sign-out, delete | `setUserPhone()` |

**Known inconsistency, verified:** `userPhone` is **never assigned after a
successful login within the same process**. `otp_page.dart:344-345` writes only
the `SharedPreferences` key. So for the remainder of that app session
`userPhone` stays `null` and every `userPhone ?? ''` fallback
(`save_contractor_button.dart:54`, `save_good_button.dart:53`,
`save_request_button.dart:62`, `plan_entry_card.dart:63`,
`applications_section.dart:513…1268`, `moderation_menu.dart:51,143`,
`blocked_accounts_page.dart`'s `_unblock`) sees the empty string. It corrects itself on
the next cold start. A web rebuild must not reproduce this.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

Project: `mokawlon-2c4da`. Deployed rules: **`firestore.rules`**
(`firebase.json` → `"firestore": {"rules": "firestore.rules"}`).
`firestore.rules.next` is staged but not deployed.

### 4.1 Existence check — read

`UsersFirestore.checkUserExistance` (`users_firestore.dart:166-174`):

```dart
await dB.collection('users')
        .where('phone', isEqualTo: phone)   // phone == '+<dial><subscriber>'
        .limit(1)
        .get();
return querySnapshot.docs.isNotEmpty;
```

* Collection: `users`
* Filter: `phone == <normalised phone>` (a single equality, no composite index needed)
* No `orderBy`, `limit(1)`, no cursor.
* The document id **is** the same phone string (`users/{phone}`), so a
  `doc(phone).get()` would be equivalent and cheaper; the app queries anyway.

Called from three places: `welcome_screen.dart:439`,
`customer_login_page.dart:239`, `constructor_login_page.dart:439`.

### 4.2 Account creation — write

`UsersFirestore.storeUserData` (`users_firestore.dart:186-191`):

```dart
await dB.collection('users').doc(userModel.phone)
        .set(userModel.toJson(), SetOptions(merge: true));
```

* Path: `users/{phone}` where `{phone}` is `+<digits>`, e.g. `users/+966500000185`.
* **Merging**, deliberately: a non-merging `set` would erase the server-owned
  fields (`verificationStatus`, reputation aggregates, frozen legacy arrays).

### 4.3 The document written at signup

`UserModel.toJson()` (`company_model.dart:161-193`) emits exactly:

| field | type | value at signup |
| --- | --- | --- |
| `name` | string | trimmed, ≤60 chars |
| `location` | string | one of `AllCities.cities`, trimmed |
| `date` | string | `DateTime.now().toUtc().toString()` — e.g. `"2026-09-02 11:04:22.123456Z"` |
| `serial` | string | commercial-register number for a company account, else `''` |
| `services` | array\<string\> | contractor's chosen trades (≤10); `[]` for a customer |
| `phone` | string | `+<dial><subscriber>` — must equal the doc id |
| `stars` | string | `''` |
| `wasCustomer` | bool | `true` customer / `false` contractor |
| `jobsDone` | array | `[]` |
| `imageUrl` | string | `''` |
| `hourlyRate` | string | `''` |
| `goods` | array | `[]` |
| `aboutMe` | string | `''` (model default) |
| `projects` | array | `[]` |
| `isAvailable` | bool | `true` (model default) |
| `quoteResponses` | number | `0` |
| `quoteResponseMinutes` | number | `0` |

Deliberately **absent** (comment at `company_model.dart:180-190`):
`verificationStatus`, `verifiedAt`, `verificationNote`, `commulativeRating`,
`ratingCount`, `ratingScore`, `criteriaAvg`, `assessments`, `comments`.
Emitting `commulativeRating: null` is specifically called out as something that
would make `firestore.rules.next`'s `serverOwnedOnCreate` deny the create
outright.

### 4.4 Welcome notification — write

`AuthCubit.storeUserDataFromCubit` (`auth_cubit.dart:68-83`), after the account
write, best-effort inside a try/catch:

`NotificationsFirestore.createEvent` → `create` (`notifications_firestore.dart:248-277`):

* Path: `users/{phone}/notifications/{autoId}` — `_inbox(phone).doc()` with an
  auto-generated id (`notifications_firestore.dart:106-114`; throws
  `ArgumentError` on an empty phone).
* Document: `NotificationModel.toJson()` with `id` = the auto id, `read: false`,
  `createdAt` overwritten with `FieldValue.serverTimestamp()`.
* Content (`notification_events.dart:662-673`):
  * `type: NotificationType.system`
  * `title: 'أهلًا بك في مقاولون، ${_name(name)}'`, where
    `_name(raw)` = `raw.trim()`, or the literal `'أحد المستخدمين'` when that is
    empty (`notification_events.dart:54-59`)
  * `body` — customer: `'انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم'`;
    contractor: `'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك'`
* No push is sent for this one: `PushService.bind` has not run yet, so there is
  no device token on file. It lands as an inbox row and an unread badge.
* A failure here is logged and swallowed — it must not turn a created account
  into a failed sign-up.

### 4.5 Ideabooks sync — read (fired from the OTP success path)

`Ideabooks.instance.syncFromServer(phone)`, un-awaited from the OTP success path, merged into
the local store by book id keeping the newer stamp (compared parsed, `Ideabook.timeOf`; ideas.md
§3.6). The read is the build's mirror's:

* Firebase (`IdeabooksFirestore.fetchAll`): `users/{ownerPhone}/ideabooks`, `limit(kMaxIdeabooks)`,
  no `where`, no `orderBy`, no cursor.
* The API build (`IdeabooksApi`, P-18): N1 under the bearer for the shelf's heads (each book's id,
  stamp and `legacyKey`, the Firestore id it was migrated from), then N2 for each book new or newer
  than this device's copy. A book still held under its Firestore id takes its migrated id; one the
  server never had takes a v4 id minted on the phone; then every book marked `pending` (an edit the
  server has not taken) is sent by N3.

### 4.6 Launch-time version gate — read

On the Firestore build, `config/appVersion`, a single `doc().get()`
(`FirestoreAppVersionSource`). On the app's API build, S1 instead —
`GET /api/v1/config/app-version`, unsigned even when a session is stored, which
serves the same keys (`ApiAppVersionSource`; `backend/core/src/app-version.ts`;
P-4) and answers 503 `not_configured`, never a fabricated zero, when it has no
database. Either is read once, with a 5 s timeout (`AppVersionGate.check`), and a
failure — S1's 503 among them — lets the build through. Fields read: `minBuildAndroid` / `minBuildIos`
(int, or a string that parses), `updateUrlAndroid` / `updateUrlIos`, falling
back to `updateUrl`.

`AppVersionGate.decide`, the same on both builds, returns
`AppVersionStatus.ok` (`mustUpdate: false`) when the config is absent, the
minimum is missing / unparseable / `<= 0`, or `build >= minimum`. Otherwise it
returns `AppVersionStatus.outdated(currentBuild, minimumBuild, updateUrl)` with
`mustUpdate: true`; `updateUrl` is `null` when the config omits it, in which
case `UpdateRequiredPage` explains without offering a dead button.

### 4.7 Server-side collections (Admin SDK only — no rules cover them)

Written by `backend/functions/index.js` through the Admin SDK, which bypasses rules.
Neither collection appears in `firestore.rules` or `firestore.rules.next`, so
the catch-all `match /{document=**} { allow read, write: if false; }`
(`firestore.rules:925-926`) denies **all client access** to both.

**`otp_requests/{digits}`** — doc id is the phone **without** the `+`
(`COLLECTION = 'otp_requests'`, `index.js:51`; id from `normalizePhone`):

| field | type | meaning |
| --- | --- | --- |
| `codeHash` | string | `HMAC-SHA256(OTP_PEPPER, "<digits>:<code>")` hex |
| `expiresAt` | number (ms epoch) | `now + 5*60*1000` |
| `attempts` | number | wrong guesses since issue; reset to 0 on a successful verify |
| `lastSentAt` | number (ms epoch) | drives the 60 s server cooldown |
| `sendsToday` | number | incremented per successful send |
| `dayStamp` | string | `new Date().toISOString().slice(0,10)` → `"2026-09-02"` |
| `verified` | bool | set true on a successful verify |
| `verifiedAt` | number | set on a successful verify |

Written with `{merge: true}` after a successful gateway send (`index.js:367-375`).

**`otp_ip_limits/{base64url(ip).slice(0,200)}`** (`IP_COLLECTION`, `index.js:61`):

| field | type |
| --- | --- |
| `dayStamp` | string |
| `sentToday` | number |
| `windowStart` | number (ms epoch) |
| `sentThisHour` | number |
| `lastSeenAt` | number |
| `ip` | string |

Updated inside a `db.runTransaction` (`index.js:266-294`). The whole transaction
is wrapped in a try/catch that **allows the request on any failure** — a
throttle that failed closed would take login down whenever Firestore hiccuped.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

Base URL, hard-coded in `otp_api.dart:52-53`:

```
https://us-central1-mokawlon-2c4da.cloudfunctions.net
```

Transport: `package:http` `POST`, `Content-Type: application/json`,
`.timeout(Duration(seconds: 30))` (`otp_api.dart:55-78`). Any throw — including
the timeout and any non-JSON body — is converted to
`OtpApiResult(false, 'network')`.

Response parsing (`otp_api.dart:65-74`):

```dart
final payload = jsonDecode(response.body) as Map<String, dynamic>;
if (response.statusCode == 200 && payload['success'] == true) {
  final token = payload['token'];
  return OtpApiResult(true, null, token is String && token.isNotEmpty ? token : null);
}
return OtpApiResult(false, payload['error'] as String?);
```

Note this **requires** a JSON body on every response; an HTML error page from
the load balancer decodes as a throw → `'network'`.

### 5.1 `requestOtp`

`POST /requestOtp` — `index.js:301-380`. `onRequest({secrets: [...], cors: false})`.

**Request**

```json
{"phone": "+966500000185"}
```

`phone` is sent in whatever shape the client holds (with `+`); the server
normalises.

**Server pipeline**

1. `req.method !== 'POST'` → `405 {success:false, error:'method_not_allowed'}`.
2. `normalizePhone(body.phone)` (`index.js:103-108`): strips every non-digit
   (`/\D/g`), rejects (`null`) anything shorter than 8 or longer than 15 digits.
   `null` → `400 {success:false, error:'invalid_phone'}`.
3. `db.collection('otp_requests').doc(digits).get()`.
4. **Cooldown** — `prev.lastSentAt && now - prev.lastSentAt < 60_000` →
   `429 {success:false, error:'cooldown', retryAfterSeconds:<ceil>}`.
5. **Daily cap** — `sendsToday >= 10` (same `dayStamp` only) →
   `429 {success:false, error:'daily_limit'}`.
6. **IP quota** — `checkIpQuota(callerIp(req), now)`:
   * caller IP = first entry of `x-forwarded-for`, else `req.ip`, else `'unknown'`
     (`index.js:119-125`). `'unknown'` skips the check entirely.
   * `> 40 sends/day` → `429 {error:'ip_daily_limit'}`;
     `> 12 sends/hour` → `429 {error:'ip_hourly_limit'}`.
   * Any Firestore failure → **allowed**.
7. `code = String(crypto.randomInt(0, 1000000)).padStart(6, '0')`.
8. `sendOtpMessage(digits, code)` — routes on the `OTP_PROVIDER` param
   (default `'appsenders'`):
   * **appsenders** (`index.js:143-183`): form-encoded POST to
     `APPSENDER_URL` (default `https://appsenders.com/api/create-message`) with
     `appkey`, `authkey`, `to`, `message`. Message body:
     ```
     رمز التحقق الخاص بك في مقاولون هو: 123456
     ينتهي خلال 5 دقائق. لا تشاركه مع أحد.
     ```
     A 200 with `message_status`/`status` outside
     `['success','sent','queued','true','ok']` is treated as a failure.
   * **meta** (`index.js:193-240`): WhatsApp Cloud API template send to
     `graph.facebook.com/{GRAPH_VERSION}/{PHONE_NUMBER_ID}/messages`, template
     `otp_verification`, lang `ar`, with a `body` parameter and — when
     `WHATSAPP_TEMPLATE_HAS_BUTTON == 'true'` — a `button`/`url` parameter
     repeating the code.
   * A secret still holding a `PLACEHOLDER` value throws with
     `err.meta.unconfigured` (`assertConfigured`, `index.js:130-138`).
9. Send failure → `500 {success:false, error:'not_configured', detail}` when
   unconfigured, else `502 {success:false, error:'send_failed', detail}`.
   Nothing is written to Firestore on this path — the challenge is not armed.
10. Success → `otp_requests/{digits}.set({...}, {merge:true})` (§4.7), then
    `200 {success: true, expiresInSeconds: 300}`.

**Client handling** — `AuthCubit.verifyPhoneNumber2` / `resendCodeTo`:
`result.success == false` → show `result.message` (§6.3) and **do not navigate**.
`result.success == true` → `_otp.noteSent(...)`, toast, push `OtpPage`.
`expiresInSeconds` is parsed but ignored; the client uses its own 5-minute
constant for nothing at all (the OTP page shows no expiry countdown).

### 5.2 `verifyOtp`

`POST /verifyOtp` — `index.js:381-472`. `onRequest({secrets: [OTP_PEPPER], cors: false})`.

**Request**

```json
{"phone": "+966500000185", "code": "123456"}
```

`code` must be a string; it is `.trim()`ed server-side.

**Server pipeline**

1. Non-POST → `405 {error:'method_not_allowed'}`.
2. Missing/invalid phone or code → `400 {error:'invalid_request'}`.
3. `otp_requests/{digits}` missing → `400 {error:'no_pending_code'}`.
4. `Date.now() > data.expiresAt` → `400 {error:'expired'}`.
5. `data.attempts >= 5` → `429 {error:'too_many_attempts'}`.
6. `constantTimeEquals(hashCode(pepper, digits, code), data.codeHash)`.
   Mismatch → `attempts` incremented via `FieldValue.increment(1)`, then
   `400 {error:'wrong_code', attemptsRemaining: 5 - (attempts + 1)}`.
7. Match → `ref.update({verified: true, verifiedAt: Date.now(), attempts: 0})`.
   **The hash and expiry are deliberately left intact** so a retry after a lost
   response still succeeds — the replay window is exactly the five minutes the
   code was already valid for (`index.js:436-455`; pinned by
   `backend/rules-tests/otp-idempotency.test.js`).
8. `uid = '+' + digits`; `token = await admin.auth().createCustomToken(uid, {phone: uid})`.
   A mint failure is logged and `token` stays `null` — the verification still
   reports success.
9. `200 {success: true, token: <string|null>}`.

**Client handling** — `AuthCubit.verifyCode` (`auth_cubit.dart:102-157`):

```dart
final OtpApiResult result = await OtpApi.verifyOtp(phone, input);
if (result.success) {
  final bool signedIn = await Session.signIn(result.sessionToken, expectedUid: phone);
  if (!signedIn) return OtpResult.networkError;   // a failed exchange is a failed login
  return OtpResult.success;
}
switch (result.errorCode) {
  case 'wrong_code':        return OtpResult.wrongCode;
  case 'expired':           return OtpResult.expired;
  case 'too_many_attempts': return OtpResult.tooManyAttempts;
  case 'no_pending_code':   return OtpResult.noPendingCode;
  case 'network':           return OtpResult.networkError;
  default:                  return OtpResult.serverError;   // incl. method_not_allowed, invalid_request
}
```

An unrecognised server error maps to `serverError`, **not** `wrongCode` and
**not** `networkError` — telling the user their correct code is wrong burns the
attempt cap, and telling them to check their connection points at the one thing
demonstrably working (comment, `auth_cubit.dart:146-155`).

### 5.3 `Session.signIn` — the token exchange

`session.dart:53-97`:

1. `sessionToken == null || isEmpty` → log, return `false`.
2. `await FirebaseAuth.instance.signInWithCustomToken(token)`;
   return `credential.user != null`.
3. `on FirebaseAuthException` → log `e.code` only, return `false`.
4. **`catch (e)` — the interesting branch.** `firebase_auth`'s Pigeon layer can
   throw a `TypeError` decoding `PigeonUserDetails` *after Firebase has already
   signed the user in* (observed on a Pixel: `verifyOtp` returned 200 with a
   token, the exchange succeeded, and the login still failed). So the credential
   is not the only evidence of a session; `_auth.currentUser` is. If
   `currentUser != null` **and** its uid matches `expectedUid` by digits only
   (`_digits(a) == _digits(b)`, `session.dart:99-102` — so `+966…` and `966…`
   compare equal), the session is treated as recovered and `true` is returned.
   Otherwise `false`.

`expectedUid` is always passed as the phone the user just proved
(`auth_cubit.dart:127`), which stops a leftover session from a previous user
satisfying "someone is signed in".

### 5.4 `deleteAccount` (callable)

Not part of the sign-in flow but it is what ends a session. See Journey 10.
`FirebaseFunctions.instanceFor(region: 'us-central1').httpsCallable('deleteAccount')`,
`HttpsCallableOptions(timeout: 2 minutes)`, looped while the response is not
`{done: true}`, capped at 25 rounds.

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Phone normalisation — `Country.composePhone` (`countries.dart:38-49`)

This is the single most important function to port exactly.

```dart
String composePhone(String subscriber) {
  String digits = subscriber.trim().replaceAll(RegExp(r'[\s\-]'), '');
  if (digits.startsWith('+')) digits = digits.substring(1);
  if (digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 6) {
    digits = digits.substring(dialDigits.length);
  }
  while (digits.startsWith('0')) {
    digits = digits.substring(1);
  }
  return '$dialCode$digits';
}
```

Steps, in order:

1. trim, strip spaces and hyphens;
2. drop a leading `+`;
3. if what remains starts with the selected country's dial digits **and** at
   least 6 characters would survive the removal, strip the dial digits — this
   is the "user pasted `96650…` into the field" case;
4. strip **all** leading zeros (a `while`, not an `if`) — the trunk prefix;
5. prepend the dial code **with** its `+`.

Worked examples with `SA` / `+966` / `dialDigits = '966'`:

| typed | result |
| --- | --- |
| `500000185` | `+966500000185` |
| `0500000185` | `+966500000185` |
| `00500000185` | `+966500000185` |
| `966500000185` | `+966500000185` |
| `+966500000185` | `+966500000185` |
| `966555` (only 3 left after stripping) | `+966966555` — the dial-code strip is skipped because `6 < 3 + 6` |

Server-side, `normalizePhone` (`index.js:103-108`) then reduces this to bare
digits (`/\D/g`) and requires 8–15 of them. The `otp_requests` doc id is the
bare digits; the minted Firebase uid is `'+' + digits`. So the uid is **exactly**
the `users/{phone}` document key, which is what lets a rule say
`request.auth.uid == phone` (`index.js:449-455`).

### 6.2 Field validators (Arabic, exact)

**Phone** — identical function in all three screens
(`welcome_screen.dart:61-67`, `customer_login_page.dart:70-76`,
`constructor_login_page.dart:82-88`), applied to the **subscriber part only**,
before `composePhone`:

| condition | message |
| --- | --- |
| trimmed value empty | `برجاء إدخال رقم الجوال` |
| not `^[0-9]+$` | `برجاء إدخال أرقام فقط` |
| length < 6 or > 15 | `رقم الجوال غير صحيح` |

(The second can only fire from a pasted value that the `digitsOnly` formatter
somehow let through; in practice the field is already digit-only.)

**Name** (`customer_login_page.dart:54-59`):

| condition | message |
| --- | --- |
| empty | `برجاء إدخال الاسم` |
| length < 3 | `الاسم قصير جداً` |

Contractor variant (`constructor_login_page.dart:64-71`): the empty message is
`برجاء إدخال اسم المؤسسة` when `personAccount == 2`, else `برجاء إدخال الاسم`.
The short message is the same either way.

**City** (both screens, identical):

| condition | message |
| --- | --- |
| empty | `برجاء اختيار المدينة` |
| not in `AllCities.cities` | `برجاء اختيار المدينة من القائمة` |

`AllCities.cities` (`lib/data.dart:12+`) holds **139** entries and is
**append-only** — accounts and listings store one of these strings verbatim and
every filter compares by equality, so removing or respelling an entry orphans
every document carrying it. Its **first element is the filter sentinel `'الكل'`**;
entries 2–14 are the 13 launch *regions* (two with historical tatweel spellings:
`'مكـة المكرمة'`, `'الجـوف'`), and the cities of each region follow, grouped by
region. The registration picker excludes the sentinel (`includeAll: false`), but
the validator does not — so a value of `'الكل'` would pass validation if it ever
reached the field. It cannot, through the UI.

**Commercial register** (`constructor_login_page.dart:90-94`) — company only:

| condition | message |
| --- | --- |
| not a company | *(null — not validated)* |
| trimmed empty | `برجاء إدخال رقم السجل التجاري` |

No format check, no length check beyond `maxLength: 20` on the input.

**Services** (`constructor_login_page.dart:99-106`):

| condition | message |
| --- | --- |
| `userJobs.isEmpty` OR none of them is in the global `jobs` list | company: `برجاء إضافة خدمة أو أكثر من الخدمات الأساسية`<br>personal: `برجاء اختيار خدمة أو أكثر من الخدمات الأساسية` |

Since `TradePicker` only offers entries from `jobs`, the second half of the
condition is effectively "at least one selected". Cap: 10, enforced by
`TradePicker` with a `SnackBar` `'يمكنك اختيار 10 تخصصات على الأكثر'`.

`jobs` (`lib/data.dart:400+`) holds **80** trades, **append-only** for the same
reason as the cities, with `'أخرى'` kept last as the catch-all. Registration
stores the selected strings verbatim into `users/{phone}.services`, and every
trade filter in the app compares them by equality — which is why the free-text
"خدمة أخرى" field this form used to have was removed: anything typed by hand
stored a value no filter ever matched, making that contractor invisible to
exactly the customers looking for them (`constructor_login_page.dart:271-276`).

### 6.3 Submit-time messages

| trigger | message | presentation |
| --- | --- | --- |
| any field invalid (customer, and contractor when jobs are OK) | `برجاء ملء جميع الحقول` | `showToast`, top, `Colors.red`, default duration |
| contractor with a jobs error | *(the jobs message above)* | `showAlertToast` |
| terms unchecked | `برجاء الموافقة على الشروط والأحكام` | `showAlertToast` |
| number already registered (both signup screens) | `هذا الرقم مستخدم مسبقاً` | `showToast`, top, `Colors.red` |
| sign-in on an unknown number | `لا يوجد حساب على هذا الرقم، برجاء إنشاء حساب جديد` | `showToast`, top, `Colors.red`, **5 s**, `toastHorizontalMargin: 20` |
| local resend cooldown (from `verifyPhoneNumber2`) | `برجاء الانتظار $wait ثانية قبل طلب كود جديد` | `showAlertToast` |
| code sent OK | `جاري إرسالة كود التحقق علي رقم الهاتف برجاء إدخال الكود في الأسفل فور وصوله` | `showDoneToast` |
| contractor `verifyPhoneNumber2` exceeded 7 s | `تحقق من قوة شبكة الإنترنت` | `showAlertToast` |

**`OtpApiResult.message`** (`otp_api.dart:24-47`) — the Arabic for a failed
`requestOtp`/`verifyOtp`, keyed on the server's `error` string:

| `errorCode` | message |
| --- | --- |
| `invalid_phone` | `رقم الهاتف غير صحيح` |
| `cooldown` | `برجاء الانتظار قليلا قبل طلب كود جديد` |
| `daily_limit` | `لقد تجاوزت الحد المسموح لطلب الكود اليوم` |
| `send_failed` | `تعذر إرسال الكود عبر واتساب، برجاء المحاولة لاحقا` |
| `expired` | `انتهت صلاحية الكود، برجاء طلب كود جديد` |
| `wrong_code` | `الكود الذي أدخلته خاطئ` |
| `too_many_attempts` | `لقد تجاوزت عدد المحاولات المسموح بها` |
| `no_pending_code` | `برجاء طلب كود جديد` |
| `network` | `تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت` |
| anything else (`not_configured`, `ip_daily_limit`, `ip_hourly_limit`, `method_not_allowed`, `invalid_request`, `null`) | `حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى` |

Note `not_configured`, `ip_daily_limit` and `ip_hourly_limit` have **no
dedicated copy** and all surface as the generic message.

### 6.4 OTP screen messages

`otp_page.dart:288-326`. Note these are *not* `OtpApiResult.message` — the OTP
page has its own, slightly longer copy:

| condition | message |
| --- | --- |
| empty input on تأكيد | `برجاء إدخال الكود` |
| `OtpResult.wrongCode` | `الكود الذي أدخلته خاطئ` |
| `OtpResult.networkError` | `تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى` |
| `OtpResult.serverError` | `تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل` |
| `OtpResult.expired` | `انتهت صلاحية الكود, برجاء طلب كود جديد` |
| `OtpResult.tooManyAttempts` | `تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد` |
| `OtpResult.noPendingCode` | `لا يوجد كود فعال, برجاء طلب كود جديد` |
| account write threw | `تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى` |
| resend succeeded | `تم إرسال كود جديد` (green) |
| resend refused | the string returned by `resendCodeTo` (red) |

All are `showAlertToast` (red) except the resend success, which is
`showDoneToast` (green).

### 6.5 Toast presentation — `shared.dart:100-115`

```dart
showAlertToast: showToast(message, duration: 4s, position: top,
                          backgroundColor: Colors.redAccent, toastHorizontalMargin: 20.w)
showDoneToast:  showToast(message, duration: 4s, position: top,
                          backgroundColor: Colors.green,     toastHorizontalMargin: 20.w)
```

`Colors.redAccent` = `#FF5252`, `Colors.green` = `#4CAF50`, `Colors.red` = `#F44336`.
Library is `flutter_styled_toast`; the toast is a top-anchored, rounded,
auto-dismissing banner with white text.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Vocabulary from `lib/styles/motion.dart`:

| token | value | CSS equivalent |
| --- | --- | --- |
| `AppMotion.fast` | 140 ms | |
| `AppMotion.medium` | 260 ms | |
| `AppMotion.slow` | 340 ms | |
| `AppMotion.deliberate` | 520 ms | |
| `AppMotion.shimmer` | 1250 ms | |
| `AppMotion.enter` | `Curves.easeOutCubic` | `cubic-bezier(0.215, 0.61, 0.355, 1)` |
| `AppMotion.exit` | `Curves.easeInCubic` | `cubic-bezier(0.55, 0.055, 0.675, 0.19)` |
| `AppMotion.emphasized` | `Cubic(0.2, 0, 0, 1)` | `cubic-bezier(0.2, 0, 0, 1)` |
| `AppMotion.pop` | `Curves.easeOutBack` | `cubic-bezier(0.175, 0.885, 0.32, 1.275)` |
| `AppMotion.stagger` | 55 ms | |
| `AppMotion.maxStaggerIndex` | 6 | |

**Every animation degrades to a static frame** when
`MediaQuery.disableAnimationsOf(context)` is true — the web equivalent is
`@media (prefers-reduced-motion: reduce)`.

### 7.1 `FadeSlideIn` (`animations.dart:369-406`)

Used for: the welcome logo/title/subtitle, the `AuthScaffold` subtitle and body,
the OTP icon and heading.

* Trigger: first build of the widget.
* Total duration = `520 + delay` ms.
* Curve: `Interval(delay / total, 1, curve: easeOutCubic)` on a 0→1 tween.
* Animated properties: `opacity` 0→1, and `translateY` from `offset` (default
  **12 px**) down to 0.
* Under reduced motion the child is returned unwrapped.

CSS equivalent: `animation: 520ms cubic-bezier(0.215,0.61,0.355,1) <delay>ms both`
with `from { opacity: 0; transform: translateY(12px) }`.

Delays actually used:

| where | delay |
| --- | --- |
| welcome logo | 0 |
| welcome `'أهلاً بك'` | 60 ms |
| welcome `'سجّل دخولك بالجوال للمتابعة'` | 110 ms |
| `AuthScaffold` subtitle | 0 |
| `AuthScaffold` body | 80 ms |
| OTP circle icon | 0 |
| OTP `'أدخل رمز التحقق'` | 70 ms |

### 7.2 Inline error slots

`AnimatedSize(duration: 140ms, curve: Cubic(0.2,0,0,1), alignment: topCenter)`
around either the error text (top padding 6.h) or a zero-height spacer. Used in
`AuthFieldShell` (`auth_widgets.dart:309-324`) and on the welcome phone field
(`welcome_screen.dart:152-167`). Animated property: height. It grows the message
in rather than shunting the form down instantly.

### 7.3 Field focus/error box

`AnimatedContainer(duration: 140ms, curve: easeOutCubic)` on the
`AuthFieldShell` box — animates `border-color`, `border-width` (1 ↔ 1.6) and
`background-color`. The welcome screen's own phone field is a **plain
`Container`**, so its border change is instantaneous (`welcome_screen.dart:200`).

### 7.4 OTP digit box

`AnimatedContainer(duration: 140ms, curve: easeOutCubic)` per box
(`otp_page.dart:462-489`) — animates fill, border colour and border width
(1 ↔ 2) as the caret moves and digits land.

### 7.5 Resend row

`AnimatedSwitcher(duration: 260ms)` between the spinner / countdown text /
resend button, keyed `'busy'`, `'waiting'`, `'resend'`
(`otp_page.dart:516-547`). Default `AnimatedSwitcher` transition is a
cross-fade.

### 7.6 Contractor account-type tabs

`AnimatedContainer(duration: 200ms)` — a **bare 200 ms with the default linear
`Curves.linear`**, the one place in this area that does not use the motion
vocabulary (`constructor_login_page.dart:236-242`). Animates the pill background
between `MyStyles.c2` and transparent.

### 7.7 Page transitions

`ThemeData.pageTransitionsTheme` (`main.dart:217-222`):
Android → `AppPageTransitionsBuilder`, iOS → `CupertinoPageTransitionsBuilder`
(kept so the interactive edge-swipe back gesture survives).

`AppPageRoute._transition` (`motion.dart:94-142`), which is what every
`Navigator.push(MaterialPageRoute(...))` in the auth flow gets on Android:

* `transitionDuration: 340ms`, `reverseTransitionDuration: 260ms`.
* Direction follows `Directionality`: `sign = rtl ? 1 : -1`. Under RTL the
  incoming page enters from the **left**.
* Incoming: `CurvedAnimation(curve: emphasized, reverseCurve: exit)`;
  `translateX((1 - t) * 40 * -sign)`, `opacity: t`.
* Outgoing: same curve on the secondary animation;
  `translateX(-t * 40 * 0.6 * sign)`, `opacity: 1 - t*0.35`.
* Under reduced motion: a plain `FadeTransition`.

**Splash → next screen** is different: an explicit `PageRouteBuilder` with
`transitionDuration: AppMotion.slow` (340 ms), `reverseTransitionDuration: zero`,
and a pure `FadeTransition` — a slide would undo the launch-image continuity
(`splash_page.dart:225-234`).

### 7.8 SplashPage timeline (`lib/ui/pages/splash_page.dart`)

Ground colour `#0D854D`, matching the native launch image. Two controllers:

* `_timeline` — duration **1850 ms**, runs once. Every visual reads it through
  an `Interval`.
* `_pulse` — duration **2400 ms**, `repeat()`, free-running and independent.

Under reduced motion: `_timeline.value = 1` (everything at rest) and it leaves
after **700 ms**.

| animation | interval (of 1850 ms) | curve | property |
| --- | --- | --- | --- |
| `_depth` | 0.06 – 0.46 (111–851 ms) | `easeOutCubic` | opacity of the radial-gradient overlay and the aura |
| `_rise` | 0.06 – 0.52 (111–962 ms) | `Cubic(0.2,0,0,1)` | lockup `translateY` 0 → **−44 px**; also drives the mark bloom |
| `_tagline` | 0.34 – 0.68 (629–1258 ms) | `easeOutCubic` | tagline opacity and `translateY` `30 + 10*(1-t)` px |
| `_trackFade` | 0.38 – 0.58 (703–1073 ms) | `easeOutCubic` | progress-track opacity |
| `_trackFill` | 0.40 – 0.97 (740–1795 ms) | `Curves.easeInOutCubic` | progress-bar `widthFactor` 0 → 1 |

Details:

* Artwork: `assets/images/splash_mark.png` + `assets/images/splash_wordmark.png`
  positioned inside a 160×160 logical-px box at the measured fractions
  `Rect.fromLTWH(0.34844, 0.24844, 0.30312, 0.27031)` (mark) and
  `Rect.fromLTWH(0.25312, 0.54688, 0.48438, 0.16094)` (wordmark). Sizes are raw
  logical px, **not** ScreenUtil-scaled, so the handoff from the native launch
  image is pixel-exact.
* Wordmark lags the mark by `9 * rise` px, so the lockup opens slightly as it rises.
* Mark bloom: a copy of the bitmap at `scale: 1 + 0.22*rise`,
  `opacity: 0.34*rise`, `blur: 9*rise` sigma, behind the sharp copy.
* Gradient overlay: `RadialGradient(center: Alignment(0, -0.28), radius: 1.05,
  colors: [#17A863, #0D854D, #07603A, #044527], stops: [0, 0.42, 0.78, 1])`,
  painted at `_depth` opacity over the flat ground.
* Aura (`_AuraPainter`): a static radial bloom of radius 140 from
  `#2EFFFFFF` → `#00FFFFFF`, plus **3** stroked rings, `strokeWidth: 1.2`,
  radius `52 → 190`, eased `1 - (1-t)^2.4`, alpha
  `clamp(t < 0.2 ? t/0.2 : (1-t)/0.8, 0, 1) * 0.16`, phases offset by `i/3`
  through the 2400 ms cycle.
* Tagline: `'عقاريون & مقاولون'`, RTL, 15 px, `height: 1.4`,
  `letterSpacing: 0.2`, colour `#E6FFFFFF`.
* Progress track: 108 × 3 px, radius 3, `bottom: 44 + safeAreaBottom`,
  background `#33FFFFFF`, fill white with `BoxShadow(#66FFFFFF, blur 6)`,
  `FractionallySizedBox(alignment: centerRight)`.
* Status bar forced light-on-dark; system nav bar painted `#0D854D`.
* **Tap to skip**: `_skip()` sets `_timeline.duration = 220ms` and calls
  `forward()` again, so the sequence runs out at speed rather than cutting.
  Guarded by `_leaving` and `_timeline.isAnimating`.
* `_leave()` refuses to navigate if `ModalRoute.of(context)?.isCurrent != true`
  — something else (a push notification tap) already navigated on top.
* 340 ms after the cross-fade starts, `PushService.routeLaunchTap(phone: userPhone)`
  spends any notification that launched the app.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 What identity is

The Firebase **uid is the phone number in `+<digits>` form** — the same string
used as the `users/{phone}` document key (`index.js:449-455`,
`session.dart:37-43`). `verifyOtp` is the only place in the system that can mint
one, and only after a code has matched a peppered HMAC held server-side.

`Session.phone` returns `FirebaseAuth.currentUser?.uid`, and
`UsersCubit.phone` prefers it over the phone the cubit was handed
(`user_cubit.dart:72-76`) precisely so a stale `SharedPreferences` value cannot
be used where a rule will check `request.auth.uid`.

### 8.2 Who can see the auth screens

* `WelcomePage`, both registration screens and `OtpPage` are reachable by
  anyone, signed in or not. There is no guard on the routes.
* A signed-in user never sees them unless they sign out — `SplashPage` routes
  straight to `HomePage` when `userPhone != null`.
* `UpdateRequiredPage` pre-empts everything when the build is below the
  configured minimum.

### 8.3 What the deployed rules enforce (`firestore.rules`)

`users/{phone}`:

```
allow read:   if true;                                    // the directory is public
allow create: if sizeOk() && looksLikePhone(phone)
              && request.resource.data.phone == phone
              && serverOwnedOnCreate('verificationStatus', 'unverified')
              && serverOwnedOnCreate('verifiedAt', '')
              && serverOwnedOnCreate('verificationNote', '')
              && isBool('isAvailable')
              && isString('name', 120) && isString('location', 60)
              && isString('imageUrl', 800) && isString('aboutMe', 2000)
              && respondsStatsBounded();
allow update: if sizeOk() && request.resource.data.phone == resource.data.phone
              && serverOwnedOnUpdate('verificationStatus'|'verifiedAt'|'verificationNote')
              && …same shape checks… && assessmentsNeverShrink();
allow delete: if true;
```

`looksLikePhone(value)` = `value is string && value.matches('^\\+[0-9]{6,15}$')`
(`firestore.rules:84-86`) — so the document key must be `+` followed by 6–15
digits, which is exactly what `composePhone` produces.

**Today, account creation does not require a session.** The deployed rules have
no `isOwner` on `users/{phone}`.

`otp_requests` and `otp_ip_limits` are **not matched by any rule**, so the
catch-all `match /{document=**} { allow read, write: if false; }`
(`firestore.rules:925-926`) denies every client read and write. Only the Admin
SDK inside the functions touches them.

### 8.4 What the staged rules will enforce (`firestore.rules.next`)

`isOwner(phone) = signedIn() && request.auth.uid == phone`
(`firestore.rules.next:111-113`). The `users/{phone}` create and update branches
both gain `isOwner(phone)`, plus `serverOwnedOnCreate` guards on
`commulativeRating`, `ratingCount`, `ratingScore`, `criteriaAvg`,
`ratingUpdatedAt`, `assessments`, `comments`.

Pinned by `backend/rules-tests/auth-rules.test.js`:

* an anonymous caller can still **read** a user document (guest browsing is the product);
* an anonymous caller can **no longer create** an account;
* the owner can create and edit their own;
* a signed-in stranger can neither edit nor delete someone else's.

This is why the OTP page's ordering matters: `verifyCode` (which signs in) runs
**before** `storeUserDataFromCubit` (which creates the document), so the create
already carries `request.auth.uid == phone` today.

### 8.5 The rollout ordering, and why the app logs people out early

`Session.migrationRequired = true` (`session.dart:143`) is switched on
**deliberately ahead of** the `.next` rules, not alongside them. Rules reach
every client the instant they deploy; an app update arrives over days. Turning
the forced re-login on first spreads it across the rollout while unauthenticated
access still works, so by the time the rules land everyone holding the new app
already has a session. `AppVersionGate` covers the tail that never updates.

### 8.6 Moderators

`Moderators.phones = ['+966559020008', '+966539783865']` (`lib/data.dart:531-534`),
mirrored server-side as `MODERATOR_PHONES` (`index.js:73`) and, in the staged
rules, in a hardcoded list. Membership is decided by `Moderators.contains(userPhone)`
— which, given the `userPhone` gap in §3.3, is `false` for the whole session
immediately after signing in.

That is the Firebase build. **On the API build the list is the server's** (V4):
the tab is drawn from B1's `isListedModerator` — the caller on the database's
moderators list (`app_is_listed_moderator()`, 0346) — through
`Moderators.drawsTab`, and the phone list is not asked. B1's `isModerator` is
this sign-in's step-up, set at every profile load (V2, `ModeratorSession`). And
`Moderators.canModerate` is false there, so no control that writes Firestore is
drawn for a moderator; the hub opens «طلبات التوثيق» alone, on P4–P6 (V3).

---

## 9. Edge cases, races and guards

1. **`userPhone` is not refreshed after login.** `otp_page.dart:344-345` writes
   `SharedPreferences['phone']` but never the in-memory `userPhone`, and
   `main()` does not re-run. For the rest of that session `userPhone == null`,
   so `Moderators.contains(userPhone)` is false, save-buttons record an empty
   `ownerPhone`, and `moderation_menu._isMine` is false. Corrects on the next
   cold start. **A web rebuild must set the equivalent state on login.**

2. **Reviewer sign-in leaves no Firebase session.** The reviewer path skips
   `verifyCode`, so `Session.signIn` never runs. The phone is stored, the user
   reaches home — and the next launch's `Session.needsReauth` check drops the
   stored phone and returns them to the welcome screen. Under
   `firestore.rules.next` the reviewer could also never *create* an account
   (no `request.auth.uid`), though `wasExisted` is hard-coded `true` on that
   path so no create is attempted.

3. **The `_login` reviewer branch never sets `wasLoggingIn`.** The button shows
   no spinner and stays enabled during the reviewer's push; double-tapping
   would push two `OtpPage`s.

4. **The 3-second `Future.delayed` after `verifyPhoneNumber2`.** All three
   screens `await Future.delayed(3s)` after the OTP page is pushed
   (`welcome_screen.dart:449`, `customer_login_page.dart:255`,
   `constructor_login_page.dart:459`). It keeps the underlying screen's busy
   flag set for three seconds after navigation, which is invisible unless the
   user pops straight back. It has no functional effect.

5. **The contractor's 7 s timeout only reports.** `.timeout(7s, onTimeout: () {…})`
   returns a *new* future; the original `verifyPhoneNumber2` keeps running and
   may still push `OtpPage` after the "check your connection" toast has been
   shown (`constructor_login_page.dart:448-457`).

6. **`context.mounted` guards across every await.** `verifyPhoneNumber2` checks
   `context.mounted` after `requestOtp` (`auth_cubit.dart:229`) because the
   caller may have been popped; `checkSmsCode` captures `NavigatorState` and
   `AuthCubit` **before** the first await (`otp_page.dart:278-279`) because the
   route it sits on is removed on success.

7. **Auto-submit re-entrancy.** `_onCodeChanged` fires `_confirm()` when the
   text hits 6 characters, guarded by `!wasConfirming`. But `_confirm` sets
   `wasConfirming` inside an async `setState`, and the hidden field is disabled
   (`enabled: !wasConfirming`) once it lands, so further keystrokes are blocked.
   Pressing تأكيد at the same moment is guarded by `onPressed: wasConfirming ? null : _confirm`.

8. **A failed send never opens the OTP screen.** Before the current code the
   send result was discarded and the user waited for a message that never came
   (`auth_cubit.dart:231-238`).

9. **The cooldown starts only after the server confirms.** `_otp.noteSent` runs
   *after* a successful `requestOtp` (`auth_cubit.dart:240-243`), so a failed
   send does not leave the user with a live cooldown blocking their retry.

10. **A refused resend does not restart the cooldown** — `resendCodeTo` returns
    before `noteSent` (`auth_cubit.dart:178-179`), verified by
    `test/auth_resend_test.dart:76-86`. Otherwise an impatient double-tap would
    push the countdown back to 60 forever.

11. **Two cooldowns, and they can disagree.** The client's 60 s is presentational
    only; the server keeps its own `lastSentAt` per phone in `otp_requests`.
    Restarting the app or navigating back and re-entering the flow builds a
    fresh `OtpChallenge` with `_lastSentAt == null`, so the client thinks a
    resend is allowed and the server answers `cooldown` →
    `'برجاء الانتظار قليلا قبل طلب كود جديد'`.

12. **`verifyPhoneNumber2`'s cooldown gate is phone-scoped.**
    `if (wait > 0 && _otp.pendingPhone == phone)` — requesting a code for a
    *different* number bypasses the local gate entirely, and only the server's
    per-phone and per-IP limits apply.

13. **`verifyOtp` is idempotent inside the 5-minute window.** The hash is not
    destroyed on success, so a retry after a lost response succeeds and mints a
    fresh token. `attempts` is reset to 0 on success, so a correct code
    effectively refreshes the guess budget. Verified end to end by
    `backend/rules-tests/otp-idempotency.test.js` — including that the window is still
    the original five minutes, that a wrong code is still wrong after a success,
    and that guessing is still capped at 5.

14. **`Session.signIn`'s `PigeonUserDetails` recovery.** A `TypeError` from the
    plugin's decode layer after a successful native sign-in is treated as
    success **if and only if** `FirebaseAuth.currentUser` exists and its uid
    matches `expectedUid` compared by digits only. This is the reason
    `expectedUid` is threaded through from `AuthCubit.verifyCode`
    (`session.dart:62-96`).

15. **A failed token exchange is a failed login.** `verifyCode` returns
    `OtpResult.networkError` when `Session.signIn` returns false, even though
    the code was correct — chosen over "log them in anyway", because a session-less
    user hits `permission-denied` one screen at a time
    (`auth_cubit.dart:126-131`).

16. **`createCustomToken` failure does not fail the verification.** The server
    logs it and answers `{success: true, token: null}` (`index.js:461-467`); the
    client then treats it as `networkError` because
    `Session.signIn(null)` returns false. So a mint outage presents to the user
    as "could not reach the server".

17. **Account creation before navigation.** `storeUserDataFromCubit` is awaited
    *before* `pushAndRemoveUntil`; the previous ordering pushed home first and
    then awaited a write on a torn-down route, so a new user could land on a
    home page backed by no document (`otp_page.dart:329-342`).

18. **The welcome notification is best-effort.** Any throw is caught and logged;
    a failed welcome must not turn a created account into a failed sign-up
    (`auth_cubit.dart:71-82`).

19. **Existence check vs. creation is not atomic.** Two devices submitting the
    same number simultaneously both pass `checkUserExistance`, both send an OTP,
    and both `set(..., merge: true)` on the same `users/{phone}` document. The
    merge means the later write wins field-by-field rather than duplicating.

20. **`AuthCubit` is app-wide and long-lived** (`BlocProvider<AuthCubit>` in the
    root `MultiBlocProvider`, `main.dart:153`). Its `OtpChallenge` therefore
    survives navigation between the welcome and registration screens, which is
    what makes the cooldown meaningful across them — and what
    `BlocProvider.value(value: this)` on the OTP push preserves. A fresh
    `AuthCubit()` there would hold no cooldown at all
    (comment, `auth_cubit.dart:251-253`).

21. **Server-side normalisation collapses shapes.** `+966 500 000 185`,
    `966500000185` and `00966500000185` all normalise to the same
    `otp_requests` doc id — but only the last two also normalise identically on
    the *client*, because `composePhone` prepends the selected dial code. A user
    on the wrong country selection can therefore request a code for a number
    that does not match their account document.

22. **The `wasExisted` flag is trusted, not re-derived.** If the account is
    deleted between the existence check and the OTP confirmation,
    `wasExisted: true` means no document is written and the user lands on a home
    page backed by nothing.

23. **The `digitsOnly` formatter drops Arabic-Indic digits rather than folding
    them.** `OtpChallenge.normalizeDigits` folds, but it is not on the live
    path — `verifyCode` sends `controller.text.trim()` raw. In practice the
    formatter prevents non-ASCII digits from reaching the controller at all, so
    a user typing on an Arabic numeric keypad sees nothing appear.

24. **`AppVersionGate` fails open on every path** — a bad config document, a
    timeout, an offline start, an unparseable build number all resolve to
    `AppVersionStatus.ok`, on either build. It blocks only on an unambiguous
    instruction (`AppVersionGate.decide`, and `check`'s catch).

25. **Guest state is process-global and non-persistent.** Nothing writes
    `'guest'` to `SharedPreferences`, so the `storedPhone == 'guest'` branch in
    `Session.needsReauth` is unreachable, and a guest is always back at the
    welcome screen after a cold start.

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Hard blocker: CORS

Both `requestOtp` and `verifyOtp` are declared `{cors: false}`
(`index.js:301-311`, `index.js:381-382`). A browser `fetch` from
`https://<the webapp domain>` to
`https://us-central1-mokawlon-2c4da.cloudfunctions.net/requestOtp` will be
blocked by the preflight/origin check. **This must be fixed before any web
sign-in can work.** Options, in order of preference:

1. Set `cors: ['https://<webapp domain>']` on both functions and handle the
   `OPTIONS` preflight (v2 `onRequest` does this when `cors` is configured).
   Both handlers currently answer `405 method_not_allowed` to anything that is
   not `POST`, including `OPTIONS`.
2. Proxy through a Next.js route handler (`app/api/otp/request/route.ts`) so the
   call is server-to-server. This also lets the browser never see the base URL
   and gives a natural place for extra rate limiting.

Option 2 is recommended anyway: see §10.2.

### 10.2 IP throttling breaks behind a proxy

`callerIp(req)` takes the first entry of `x-forwarded-for` (`index.js:119-125`).
Behind a Next.js/Vercel proxy every request arrives with the *proxy's* address
first unless the header is forwarded carefully — so all web users would share
one bucket and hit `ip_hourly_limit` (12/hour) almost immediately. Either
forward the real client IP explicitly, or raise/replace the IP limits for the
web origin.

Also note `ip_daily_limit` and `ip_hourly_limit` have **no Arabic copy**
(§6.3) — they fall through to `حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى`.
Web is far more likely to hit them than mobile, so add copy.

### 10.3 Session storage

`FirebaseAuth.signInWithCustomToken` exists in the Firebase JS SDK
(`signInWithCustomToken(auth, token)`), so the token exchange ports directly.
Differences:

* Persistence must be chosen explicitly (`browserLocalPersistence` is the
  default for the web SDK; `inMemoryPersistence` if you want tab-scoped sessions).
* The `PigeonUserDetails` recovery branch in `Session.signIn`
  (`session.dart:62-96`) is a `firebase_auth` Flutter-plugin artefact and has
  **no web equivalent** — drop it. Keep the `expectedUid` digit comparison
  anyway as a cheap sanity check that the minted uid matches the number that
  was just verified.
* `SharedPreferences['phone']` becomes redundant on the web: `auth.currentUser.uid`
  *is* the phone. Prefer deriving from the session and using
  `onAuthStateChanged` / `onIdTokenChanged` instead of a parallel stored key.
  If you keep a stored key for SSR, the whole `Session.needsReauth` migration
  dance (§1.3) is unnecessary on a fresh web build — there is no legacy
  population to migrate.

### 10.4 Routing model

The Flutter flow is an imperative stack with `pushAndRemoveUntil` on success.
For Next.js App Router:

| Flutter | suggested web route |
| --- | --- |
| `SplashPage` | none — do the session check in middleware / a server component and redirect. There is no launch-image handoff to preserve. |
| `WelcomePage` | `/login` |
| account-type sheet | a modal or `/signup` picker |
| `CustomerLoginPage` | `/signup/customer` |
| `ConstructorLoginPage` | `/signup/contractor` |
| `OtpPage` | `/verify` — **but it needs `phone`, `wasExisted` and the whole unsaved `UserModel`**, which the Flutter app passes as constructor arguments. On the web, hold this in a client-side store (context/zustand) or in `sessionStorage`; do **not** put the model in the URL. |
| success | `/` (home), with history replaced |

Deep-linking `/verify` directly must be handled: with no pending phone in the
store, redirect to `/login`.

### 10.5 Things that do not port as-is

| Flutter thing | Web reality |
| --- | --- |
| `ScreenUtil` `.w/.h/.r` against a 400×800 frame | There is no equivalent. Pick a fixed mobile-first type/space scale and let it be responsive; the numbers in this document are px at a 400px-wide viewport. Do not linearly scale a desktop layout from a 400px design. |
| `flutter_native_splash` → `SplashPage` continuity | No native launch image on the web. Either drop the splash entirely (recommended — it costs 1850 ms of nothing) or render a much shorter branded frame. The whole "frame zero must equal the launch image" constraint (`splash_page.dart:24-56`) evaporates. |
| `Phoenix.rebirth` + `pushNamedAndRemoveUntil('/')` for sign-out | `router.replace('/')` after clearing state, or a full `location.assign('/')`. The `GlobalKey`-adopts-the-Navigator problem (`main.dart:264-281`) does not exist. |
| Process-global `isGuestUser` / `userPhone` mutated from anywhere | Use a real store. Also fix the bug in §9.1 while porting. |
| `SharedPreferences` | `localStorage`, but see §10.3 — prefer the auth session. |
| `flutter_styled_toast` top toasts | Any toast library, anchored top, 4 s, `#FF5252` / `#4CAF50` grounds, white text, 20 px horizontal margin. |
| Hidden `Opacity(0)` `TextField` behind six boxes | On the web, use six real `<input inputmode="numeric" maxlength="1">` with `autocomplete="one-time-code"`, or one input with `letter-spacing`. The single-hidden-field trick works but loses per-box caret placement and paste-splitting that browsers give for free. `autocomplete="one-time-code"` is what enables iOS Safari's SMS autofill — but the code arrives by **WhatsApp**, not SMS, so no browser autofill will ever trigger. Plan for manual entry and a paste affordance. |
| `FilteringTextInputFormatter.digitsOnly` | `inputMode="numeric"` + an `onChange` that strips `/\D/g`. Note that this **drops** Arabic-Indic digits, matching the app (§9.23). Consider folding them instead — it is strictly better behaviour and the server would accept it. |
| `Directionality(ltr)` islands inside an RTL page | `dir="ltr"` on the phone-field row, the dial code, the phone readout on the OTP page, and the code-box row. The page root is `dir="rtl"`. |
| Emoji country flags | Windows renders no flag glyphs for regional-indicator pairs. Use an SVG flag sprite or a `twemoji` fallback. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)`. |
| Material curves | See the table in §7. |
| `showModalBottomSheet` (country picker, city picker, account type) | Bottom sheets on mobile widths; consider a centred dialog or a combobox on desktop. The country sheet's duplicate-preferred-block quirk (§1.4.3) is a bug worth *not* reproducing. |
| `WhatsApp` OTP delivery | Unchanged, but state it in the UI as the app does: `'أرسلنا رمزاً عبر واتساب إلى'`. |

### 10.6 Things to rebuild differently on purpose

* **Drop the `AuthCubit`/`AuthStates` bloc entirely.** It emits nothing (§3).
  What is actually needed is: a phone-normaliser, an API client, a
  resend-cooldown timer, and a session object.
* **Move the cooldown clock to the server's answer.** `requestOtp` already
  returns `retryAfterSeconds` on a `cooldown` 429, and `expiresInSeconds: 300`
  on success — neither is used today. On the web, seed the countdown from the
  server so a page refresh does not reset it (§9.11). Persist the deadline in
  `sessionStorage` so a reload keeps counting.
* **Show a code-expiry countdown.** The 5-minute lifetime is enforced but never
  surfaced; the user only learns about it via `'انتهت صلاحية الكود, برجاء طلب كود جديد'`.
* **Surface `attemptsRemaining`.** `verifyOtp` returns it on `wrong_code`
  (`index.js:414`) and the client throws it away.
* **Do not port the reviewer bypass.** `reviewerTestPhone` exists for App
  Store / Play review of a mobile binary. On the web it is a hard-coded
  credential-free login for a known phone number. If a demo account is needed,
  give it a real OTP path with a fixed test number configured server-side.
* **Fix `userPhone` on login** (§9.1).
* **Consider replacing the existence check** with a single
  `getDoc(doc(db, 'users', phone))` — the document id already *is* the phone, so
  the `where('phone', '==', …)` query is a needless index lookup. Behaviour is
  identical.
* **Guest mode should probably persist on the web.** Today it is lost on every
  reload (§9.25), which on a website is a reload away rather than an app
  relaunch away. A `localStorage` flag, or simply "no session = guest", is
  friendlier.
* **Rate-limit `checkUserExistance`.** It is an unauthenticated read that
  reveals whether a phone number has an account, callable at will. The mobile
  app has the same exposure; the web makes it trivially scriptable.

### 10.7 Environment / config the web build needs

| name | value / source |
| --- | --- |
| Firebase project | `mokawlon-2c4da` |
| Functions region | `us-central1` |
| OTP base URL | `https://us-central1-mokawlon-2c4da.cloudfunctions.net` |
| Web app id | `1:381966654879:web:e80244e7faecb043beb1aa` (`firebase.json`) |
| Deployed rules | `firestore.rules` (not `.next`) |
| Code length / TTL / cooldown / attempts / daily cap | 6 / 300 s / 60 s / 5 / 10 — all server-side constants in `index.js:47-50` |
| Per-IP caps | 40/day, 12/hour (`index.js:62-63`) |

---

## Open questions

Things not verified from source, and therefore not asserted above:

1. **`flutter_styled_toast` default duration** for the two `showToast` calls that
   do not pass one (`'برجاء ملء جميع الحقول'`, `'هذا الرقم مستخدم مسبقاً'`).
   The library default was not read.
2. **`PushService.bind` / `unbind` internals** — read only at their call sites.
   Whether `unbind` can leave a token behind on failure is not established here.
3. **Exactly which environment `OTP_PROVIDER` is set to in production.** The
   default is `appsenders`; `backend/functions/.env` was not read.
4. **Whether `assets/images/const.png` and `owner1.png` exist and what they
   depict** — only their paths were read.
5. **`NotificationModel.toJson()` field names** — only that `createdAt` is
   overwritten with a server timestamp and that `id`, `type`, `title`, `body`,
   `read`, `targetId`, `targetType`, `actorPhone` are passed to the constructor.
6. **Whether `firestore.rules.next` is scheduled for deployment**, and on what
   date. `Session.migrationRequired` being `true` says the app is ready; nothing
   in the repo says when the rules land.
7. **The `deleteAccount` callable's server implementation** — only its client
   wrapper (`functions_api.dart`) was read, so the `{done, deleted}` contract is
   taken from that file's comments rather than from `index.js`.
8. **`normalizeArabic`** (`lib/data/arabic_text.dart`) — used by `TradePicker`'s
   search; its exact folding rules were not read.
9. **Whether any web-specific Firebase Auth config already exists** in
   `mobile-app/web/` — the directory was listed but not inspected.
