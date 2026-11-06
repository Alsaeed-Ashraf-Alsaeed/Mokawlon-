# Animations, transitions and motion — behavioural specification

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/`, at commit `24345d3`
(`pubspec.yaml` → `version: 1.2.2+24`), for a 1:1 rebuild in Next.js/React.

Everything below was read from source. Anything not verified is in
[§ Open questions](#open-questions) rather than asserted in the body.

**This is the highest-fidelity area of the spec: every duration, curve, start
value and end value below is a literal from the Dart, not an approximation.**

Primary sources:

| Concern | File | Lines |
| --- | --- | --- |
| Motion vocabulary, page routes | `mobile-app/lib/styles/motion.dart` | 203 |
| Entrance / press / shimmer / count / fade-slide primitives | `mobile-app/lib/ui/widgets/home/animations.dart` | 406 |
| Splash timeline (the app's single biggest animation) | `mobile-app/lib/ui/pages/splash_page.dart` | 527 |
| Transition registration, RTL locale, design frame | `mobile-app/lib/main.dart` | 316 |
| Tab cross-fade, selected-tab icon lift | `mobile-app/lib/ui/pages/home_page.dart` | 499 |
| Empty-state disc pop | `mobile-app/lib/ui/widgets/empty_state.dart` | 160 |
| In-app push banner slide | `mobile-app/lib/ui/widgets/notifications/push_banner.dart` | 224 |
| Image cross-fade + skeleton | `mobile-app/lib/ui/widgets/home/remote_image.dart` | ~300 |
| Sponsored strip auto-advance + dots | `mobile-app/lib/ui/widgets/sponsored/sponsored_strip.dart` | 334 |
| Bookmark scale-switch | `mobile-app/lib/ui/widgets/ideas/idea_tile.dart` | 203 |
| Full-screen photo viewer route | `mobile-app/lib/ui/widgets/request/site_photos.dart` | ~560 |
| OTP cell + resend switcher | `mobile-app/lib/ui/pages/otp_page.dart` | 551 |
| Auth field focus / error grow | `mobile-app/lib/ui/widgets/auth/auth_widgets.dart` | 431 |
| Estimator grow + cross-fade + count | `mobile-app/lib/ui/pages/cost_estimator_page.dart` | ~420 |
| Toasts / snackbars | `mobile-app/lib/shared.dart` | 116 |
| Motion contract tests | `mobile-app/test/motion_test.dart` | 226 |
| Curve constants | Flutter SDK `packages/flutter/lib/src/animation/curves.dart` | — |
| Toast defaults | `flutter_styled_toast-2.2.1/lib/src/styled_toast.dart` | — |

Global context that every number below depends on:

* **Design frame:** `ScreenUtilInit(designSize: Size(400, 800))` (`main.dart:149`).
  A value written `12.w` / `12.h` / `12.r` in Dart is `12` logical px at a
  400×800 viewport and scales linearly from there (`.w` by width ratio, `.h` by
  height ratio, `.r` by the smaller of the two). Motion *distances* below are
  given as the raw Dart number; motion *durations* are never screen-scaled.
* **Direction:** the app is globally RTL — `MaterialApp(locale: Locale('ar'), supportedLocales: [Locale('ar')])`
  (`main.dart:194-200`). Several animations mirror off `Directionality.of(context)`,
  and in this product that always resolves to `TextDirection.rtl`. The LTR
  branches are documented because the Dart contains them and the tests pin them,
  but they never run in production.
* **Brand colours:** `MyStyles.c1 = rgb(187, 222, 192)` = `#BBDEC0`,
  `MyStyles.c2 = rgb(48, 101, 67)` = `#306543` (`lib/styles/my_style.dart:6-7`).
  `SplashPage.ground = #0D854D` (`splash_page.dart:71`).

---

## 1. Screens and entry points

Motion is not a screen; it is a layer that every screen sits on. This section
lists where each animated primitive is *entered from*, so an implementer knows
which React components need which behaviour.

### 1.1 The motion vocabulary (`lib/styles/motion.dart:13-48`)

`abstract class AppMotion` — the single source of every duration and curve in
the app. The doc comment states the intent explicitly: durations and curves used
to be bare numbers (`120, 220, 300, 700, 1100 ms with four different curves`) at
every call site, and naming them is what makes transitions read as one product.

| Token | Value | Documented purpose |
| --- | --- | --- |
| `AppMotion.fast` | `140 ms` | "Press feedback, chip toggles — anything that must feel instant." |
| `AppMotion.medium` | `260 ms` | "The default. Card entrances, cross-fades, expanding sections." |
| `AppMotion.slow` | `340 ms` | "Page transitions and anything crossing a large distance." |
| `AppMotion.deliberate` | `520 ms` | "Deliberate, once-per-screen moments: an empty state settling in." |
| `AppMotion.shimmer` | `1250 ms` | "One sweep of a loading shimmer." |
| `AppMotion.stagger` | `55 ms` | "Delay between neighbouring items in a staggered list." |
| `AppMotion.maxStaggerIndex` | `6` (int) | Items past position 6 animate together. |

| Curve token | Flutter value | Exact cubic-bezier (verified against Flutter SDK `curves.dart`) |
| --- | --- | --- |
| `AppMotion.enter` | `Curves.easeOutCubic` | `cubic-bezier(0.215, 0.61, 0.355, 1.0)` (`curves.dart:1673`) |
| `AppMotion.exit` | `Curves.easeInCubic` | `cubic-bezier(0.55, 0.055, 0.675, 0.19)` (`curves.dart:1568`) |
| `AppMotion.emphasized` | `Cubic(0.2, 0, 0, 1)` — written literally in `motion.dart:37` | `cubic-bezier(0.2, 0, 0, 1)` |
| `AppMotion.pop` | `Curves.easeOutBack` | `cubic-bezier(0.175, 0.885, 0.32, 1.275)` (`curves.dart:1727`) — **overshoots past 1**, peaking at output `1.08686` at ≈79 % of the run |

Other Flutter curves referenced directly at call sites:

| Used at | Flutter curve | cubic-bezier |
| --- | --- | --- |
| `splash_page.dart:158` (`_trackFill`) | `Curves.easeInOutCubic` | `cubic-bezier(0.645, 0.045, 0.355, 1.0)` |
| `goodes_page.dart:223` (scroll to top) | `Curves.easeOut` | `cubic-bezier(0.0, 0.0, 0.58, 1.0)` |
| `sponsored_strip.dart:138`, `push_banner.dart:139` | `Curves.easeOutCubic` | `cubic-bezier(0.215, 0.61, 0.355, 1.0)` |
| Flutter implicit-animation defaults (`AnimatedContainer`, `AnimatedSize`, `AnimatedOpacity`, `AnimatedScale`, `AnimatedSwitcher` in/out) | `Curves.linear` | `linear` |

### 1.2 Reduced motion (`lib/styles/motion.dart:54-55`)

```dart
bool prefersReducedMotion(BuildContext context) =>
    MediaQuery.disableAnimationsOf(context);
```

Re-exported as `reduceMotion(context)` from `lib/ui/widgets/home/animations.dart:12`
so existing call sites did not have to change.

**Every animation in the app has a reduced-motion branch.** The contract, from
`motion.dart:10-12`: "every one of them must degrade to a static frame when the
platform asks for reduced motion." Each § 7 entry below names its branch.

### 1.3 Route-level entry points

| Entry point | File:line | What it animates |
| --- | --- | --- |
| `ThemeData.pageTransitionsTheme` → `AppPageTransitionsBuilder()` for `TargetPlatform.android` | `main.dart:217-222` | **Every** `MaterialPageRoute` in the app (71 `MaterialPageRoute` occurrences in `lib/`) |
| `CupertinoPageTransitionsBuilder()` for `TargetPlatform.iOS` | `main.dart:220` | iOS keeps the stock Cupertino slide + edge-swipe back gesture |
| `AppPageRoute<T>` (class) | `motion.dart:73-143` | Same transition as an explicit route class. **Zero call sites in `lib/`** — it exists so the transition can be tested and so a caller can opt in explicitly. |
| `AppModalRoute<T>` (class) | `motion.dart:175-203` | Bottom-sheet-style route. **Zero call sites in `lib/`** — dead code today. |
| `SplashPage._leave` → bare `PageRouteBuilder` | `splash_page.dart:225-234` | Splash → Welcome/Home cross-fade |
| `SitePhotoViewer.open` → bare `PageRouteBuilder` | `site_photos.dart:452-467` | Full-screen photo viewer cross-fade over a black barrier |

### 1.4 Primitive widgets and where they live

| Widget | File:line | Kind |
| --- | --- | --- |
| `EntranceAnimation` | `animations.dart:20-65` | Staggered list-item fade + slide |
| `PressableCard` | `animations.dart:71-120` | Press-dip scale + opacity |
| `ShimmerScope` | `animations.dart:144-169` | Shared shimmer clock (`InheritedWidget` `_ShimmerClock`) |
| `SkeletonBox` | `animations.dart:176-261` | Shimmering placeholder block |
| `SkeletonCarousel` | `animations.dart:264-296` | Row of skeleton cards |
| `SkeletonList` | `animations.dart:299-326` | Stack of skeleton rows |
| `AnimatedCount` | `animations.dart:333-363` | Number roll-up |
| `FadeSlideIn` | `animations.dart:369-406` | One-off fade + lift |
| `_LiftedIcon` | `home_page.dart:414-438` | Selected bottom-tab glyph lift |
| `_Disc` | `empty_state.dart:123-160` | Empty-state icon disc pop |
| `_AuraPainter` | `splash_page.dart:474-527` | Splash bloom + pulse rings (`CustomPainter`) |

### 1.5 What does **not** exist

Verified by grepping the whole `lib/` tree:

* **No `Hero` / shared-element transitions anywhere.** `grep -rn "Hero" lib/` → 0 hits.
* **No marquee.** `marquee: ^2.2.3` is declared in `pubspec.yaml:56` but never
  imported or used in `lib/` (`grep -rni marquee lib/` → 0 hits). Do not build one.
* **No Lottie, Rive, or vector animation library.**
* **No `AnimatedList` / `AnimatedAlign` / `AnimatedPositioned` / `AnimatedRotation` / `AnimatedPadding` / `AnimatedCrossFade` / `AnimatedDefaultTextStyle` / `RotationTransition` / `SizeTransition`.**
* **No parallax, no scroll-linked animation, no `SliverAppBar` collapse.**
* **No page-level scroll-reveal (`IntersectionObserver`-style) triggering** — the
  entrance stagger fires on *build*, not on scroll into view. See § 9.4.

Full inventory of every implicit/explicit animation widget in `lib/`:

| Widget | Count | Files |
| --- | --- | --- |
| `AnimatedBuilder` | 17 | 5 are real animations (`motion.dart` ×2, `splash_page.dart`, `home_page.dart`, `animations.dart`); the other 12 are `Listenable` rebuild plumbing over `ChangeNotifier` singletons — see § 9.7 |
| `AnimatedContainer` | 5 | `otp_page.dart:462`, `auth_widgets.dart:286`, `constructor_login_page.dart:236`, `sponsored_strip.dart:219`, `sponsored_ad_page.dart:703` |
| `AnimatedSize` | 4 | `auth_widgets.dart:309`, `welcome_screen.dart:152`, `cost_estimator_page.dart:152`, `project_plan_editor_page.dart:196` |
| `AnimatedSwitcher` | 5 | `cost_estimator_page.dart:156`, `otp_page.dart:516`, `blocked_accounts_page.dart` (`_UnblockButtonState`), `idea_tile.dart:186`, `remote_image.dart:241` |
| `AnimatedScale` | 2 | `animations.dart:108` (PressableCard), `chat_room_page.dart:458` |
| `AnimatedOpacity` | 2 | `animations.dart:112` (PressableCard), `chat_room_page.dart:462` |
| `TweenAnimationBuilder` | 5 | `animations.dart:48` (Entrance), `animations.dart:353` (Count), `animations.dart:388` (FadeSlideIn), `home_page.dart:425` (`_LiftedIcon`), `empty_state.dart:146` (`_Disc`) |
| `FadeTransition` | 5 | `motion.dart` ×3, `splash_page.dart:232`, `site_photos.dart:464` |
| `SlideTransition` | 2 | `motion.dart:188` (dead `AppModalRoute`), `push_banner.dart:134` |
| `ScaleTransition` | 1 | `idea_tile.dart:189` |
| `AnimationController` | 6 | `splash_page.dart:119` + `:126`, `home_page.dart:46`, `animations.dart:155` + `:211`, `push_banner.dart:115` |
| `CustomPainter` | 1 | `splash_page.dart:474` |
| `ShaderMask` | 1 | `animations.dart:239` |

---

## 2. User journeys (numbered, step by step, including every branch)

### 2.1 Cold launch → splash → destination

1. `main()` runs (`main.dart:38-141`): Firebase init, version gate, session
   restore, local stores, push init (5 s timeout). **No Flutter frame is painted
   yet** — the OS launch image (`assets/images/splash.png`, `#0D854D` ground,
   160 logical px square, centred) is what the user sees.
2. `runApp` → `onGenerateRoute('/')` (`main.dart:231-245`):
   * **Branch A — `appVersionStatus.mustUpdate` is true:** `MaterialPageRoute` →
     `UpdateRequiredPage`. No splash animation runs. Dead end, no back button.
   * **Branch B — otherwise:** `MaterialPageRoute` → `SplashPage`.
3. `SplashPage.didChangeDependencies` (`splash_page.dart:169-190`) runs once
   (guarded by `_started`):
   * **Branch B1 — `prefersReducedMotion(context)` is true:** `_timeline.value = 1`
     (jump straight to the finished composition — *not* to the bare logo), then
     `Future.delayed(700 ms, _leave)`. The pulse controller never starts.
   * **Branch B2 — motion allowed:** `_pulse.repeat()` (free-running, 2400 ms
     period), a status listener is attached, `_timeline.forward()` runs 0 → 1
     over 1850 ms.
4. Frame zero of B2 reproduces the OS launch image exactly: solid `#0D854D`
   ground, the mark and wordmark at their measured positions inside a 160×160
   box, every animated quantity at its identity value. The class doc
   (`splash_page.dart:24-48`) is explicit that any difference here shows as a
   flash at the handoff.
5. The five interval-driven visuals play (see § 7.3 for the full timeline).
6. **Branch B3 — the user taps anywhere** (`GestureDetector(behavior: opaque, onTap: _skip)`,
   `splash_page.dart:266-268`): `_skip()` (`:208-212`) refuses if `_leaving` or
   if the timeline is not animating; otherwise it sets
   `_timeline.duration = 220 ms` and calls `forward()` again. Flutter's
   `AnimationController.forward()` scales the remaining travel, so the rest of
   the timeline runs in `220 × (1 − currentValue)` ms. The animation is *sped
   up*, never cut — the lockup still lands where the next frame expects it.
7. `_timeline` reaches `completed` → `_onTimelineStatus` → `_leave()`
   (`:214-248`):
   * **Guard 1:** returns if `_leaving` or `!mounted`.
   * **Guard 2:** returns if `ModalRoute.of(context)?.isCurrent != true` —
     something else navigated on top (a push-notification tap routed through
     `PushService.navigatorKey`), and `pushReplacement` would throw that screen
     away.
   * Sets `_leaving = true`, then `Navigator.pushReplacement` with a bare
     `PageRouteBuilder`: `transitionDuration: 340 ms` (`AppMotion.slow`),
     `reverseTransitionDuration: Duration.zero`, `transitionsBuilder` =
     `FadeTransition(opacity: animation)`. A cross-fade, deliberately *not* the
     app's shared-axis slide, because "nothing about a splash came from a
     direction" (`:222-224`).
   * Destination: `userPhone == null ? WelcomePage() : HomePage(phone: userPhone!)`.
   * `Future.delayed(340 ms, () => PushService.instance.routeLaunchTap(...))` —
     a launch notification is spent *after* the cross-fade so it lands on the
     destination rather than racing it.

### 2.2 Any forward navigation (push)

1. Caller runs `Navigator.push(MaterialPageRoute(builder: ...))`. `MaterialPageRoute`
   appears 71 times in `lib/`; the class doc at `motion.dart:148-152` counts
   "~37 `Navigator.push(MaterialPageRoute(...))` calls spread across the app".
2. Flutter picks the transition builder from `ThemeData.pageTransitionsTheme`:
   * **Branch A — Android:** `AppPageTransitionsBuilder()` →
     `AppPageRoute._transition` (`motion.dart:94-142`).
   * **Branch B — iOS:** `CupertinoPageTransitionsBuilder()` — stock iOS slide
     plus the interactive edge-swipe back gesture. `motion.dart:154-158`
     documents this as deliberate: overriding iOS "would take that gesture away
     from every iOS user in exchange for a slide that looks marginally more like
     the Android one, which is a bad trade."
3. Inside `_transition`:
   * **Branch A1 — `prefersReducedMotion` true:** returns
     `FadeTransition(opacity: animation, child: child)` and nothing else. No
     travel at all. Pinned by `motion_test.dart:155-172`, which asserts every
     `Transform` in the tree has `|translation.x| < 0.5`.
   * **Branch A2 — motion allowed:** the full shared-axis slide. See § 7.2.
4. Duration: 340 ms forward. Reverse (pop): 260 ms
   (`transitionDuration: AppMotion.slow`, `reverseTransitionDuration: AppMotion.medium`
   on `AppPageRoute`; for a plain `MaterialPageRoute` driven by the theme
   builder, Flutter's own `MaterialPageRoute` durations apply — see
   [§ Open questions](#open-questions)).

### 2.3 Entering a list (the staggered entrance)

1. A list/grid builds its items. Each `itemBuilder` wraps its child in
   `EntranceAnimation(index: idx, horizontal: <axis>)`.
2. **Branch A — `reduceMotion(context)`:** `build` returns `child` unmodified
   (`animations.dart:37`). No wrapper, no opacity, no transform.
3. **Branch B — motion allowed:** a `TweenAnimationBuilder<double>` 0 → 1 runs
   with `duration = 260 + min(index, 6) × 55` ms and
   `curve = Interval(delay / total, 1, curve: easeOutCubic)`.
4. Because a `TweenAnimationBuilder` fires when the widget is *first built*, and
   because `ListView.builder` only builds items inside (plus a cache extent
   around) the viewport, items entering from off-screen animate as they are
   built — but the index used for the delay is the *absolute list index*, not
   the position on screen. An item at index 40 uses the clamped index 6 and so
   always waits the maximum 330 ms. See § 9.4.

### 2.4 Pressing a card

1. `GestureDetector(behavior: HitTestBehavior.opaque)` wraps the card
   (`animations.dart:102-107`).
2. `onTapDown` → `setPressed(true)`; `onTapUp` and `onTapCancel` →
   `setPressed(false)`. `setPressed` is a no-op if the value is unchanged or the
   State is unmounted (`animations.dart:92-95`).
3. `down = pressed && !reduceMotion(context)` (`animations.dart:99-100`) — under
   reduced motion the card is *never* considered pressed, so both the scale and
   the opacity stay at their rest values and nothing moves. The tap still fires.
4. `onTap` → the caller's callback. Ordering is Flutter's: `onTapUp` fires before
   `onTap`, so the release animation starts before navigation.

### 2.5 Loading a list (skeleton → content)

1. The screen's `BlocBuilder` sees a non-loaded state and returns a
   `SkeletonList` / `SkeletonCarousel` (see § 7.6 for every call site and its
   parameters).
2. `ShimmerScope` creates **one** `AnimationController(duration: 1250 ms)..repeat()`
   and publishes it through `_ShimmerClock` (`InheritedWidget`). The class doc
   (`animations.dart:122-127`) states why: "twenty independently-started
   controllers produce twenty sweeps out of phase with each other, which looks
   like static rather than loading."
3. Each `SkeletonBox` calls `_clock(context)` (`animations.dart:203-215`):
   * **Branch A — a `ShimmerScope` is above:** it uses the shared animation and
     disposes any controller it had created for itself.
   * **Branch B — no scope:** it lazily creates its own
     `AnimationController(duration: 1250 ms)..repeat()`.
4. **Branch C — `reduceMotion(context)`:** `SkeletonBox.build` returns the static
   `Container` before touching a clock (`animations.dart:228`). No shader, no
   ticker.
5. When data lands the skeleton is replaced by the real list. **There is no
   cross-fade between skeleton and content** — the swap is a plain widget
   replacement. The list's own `EntranceAnimation` stagger then plays.

### 2.6 Loading a remote image

1. `RemoteImage` picks the smallest usable variant URL and builds a Flutter
   `Image` with a `frameBuilder` (`remote_image.dart:229-256`).
2. **Branch A — `wasSynchronouslyLoaded || reduceMotion(context)`:** the child is
   returned raw (`remote_image.dart:240`). The comment is explicit: fading in
   from nothing on a cache hit "would make a cached carousel flicker on every
   rebuild."
3. **Branch B — otherwise:** an `AnimatedSwitcher(duration: 260 ms, switchInCurve: easeOutCubic)`
   swaps between two keyed children:
   * `ValueKey('placeholder')` — a `SizedBox(width, height)` containing
     `SkeletonBox(width, height, radius: 0)` when `showPlaceholder`, else nothing.
   * `ValueKey('image')` — the decoded frame.
4. `loadingBuilder` additionally returns the skeleton whenever
   `ImageChunkEvent` progress is non-null.
5. On a detail page, `_fullSizeWithPreview` paints the already-cached smaller
   rung underneath the full-size fetch, so the picture "sharpens into place"
   rather than fading up from a skeleton.

### 2.7 Switching a bottom-navigation tab

1. `NavigationBar.onDestinationSelected` → `_HomePageState.selectTab(index)`
   (`home_page.dart:272-292`).
2. **Branch A — out-of-range index:** returns.
3. **Branch B — the destination is an action** (the middle "أعلن" entry, which
   has `onSelected` and no `builder`): the action runs and the selection does
   **not** move. No fade.
4. **Branch C — a real tab:** `changed = currentIndex != index`;
   `setState` updates `currentIndex` and adds to `visitedTabs`.
   * **C1 — `changed && !reduceMotion(context)`:** `tabFade.forward(from: 0.35)`.
     The controller jumps to 0.35 and runs linearly to 1 over
     `260 × (1 − 0.35) = 169 ms`.
   * **C2 — unchanged, or reduced motion:** nothing animates; `tabFade` stays at
     its resting value 1.
5. The `AnimatedBuilder` (`home_page.dart:332-343`) applies
   `Opacity(tabFade.value)` and `Transform.scale(0.98 + 0.02 × tabFade.value)` to
   the whole `IndexedStack`. So a tab change reads as: opacity 0.35 → 1 and
   scale 0.987 → 1.0, linearly, over 169 ms.
6. Independently, the newly-selected destination's `selectedIcon` is rebuilt as
   `_LiftedIcon(active: true)`, which replays its own 260 ms `easeOutBack`
   lift — see § 7.8.

### 2.8 A push arriving while the app is in the foreground (Android only)

1. `PushBanner.show(context, ...)` (`push_banner.dart:54-83`).
2. **Branch A — no root `Overlay`:** returns silently. A dropped banner is not
   worth an exception.
3. **Branch B — title and body are both blank after trimming:** returns.
4. **Branch C — otherwise:** `dismiss()` first (so only one banner ever exists),
   insert an `OverlayEntry`, and start a `Timer(5 s, dismiss)`.
5. `_PushBannerViewState` creates `AnimationController(duration: 260 ms)..forward()`
   in its initialiser and drives a `SlideTransition` from `Offset(0, -1)` (fully
   above its own height) to `Offset.zero`, curved with `Curves.easeOutCubic`.
6. **There is no reduced-motion branch on the banner and no exit animation** —
   `dismiss()` calls `OverlayEntry.remove()`, which is instantaneous. See § 9.8.
7. Swiping up (`Dismissible(direction: DismissDirection.up)`) removes it with
   Flutter's stock dismiss animation.

### 2.9 The sponsored strip rotating

1. `_StripState.initState` → `_scheduleAdvance()` (`sponsored_strip.dart:118-143`).
2. **Branch A — fewer than 2 ads:** the timer is cancelled and never rescheduled.
3. **Branch B — 2+ ads:** `Timer(6 s, ...)`. On fire:
   * **B1 — unmounted or the controller has no clients:** returns, killing the loop.
   * **B2 — `reduceMotion(context)`:** re-schedules another 6 s dwell and
     advances nothing. Re-checked per tick "rather than once: the setting can
     change while the home page is alive."
   * **B3 — `next = (page + 1) % ads.length == 0`** (wrapping to the first card):
     `jumpToPage(0)` — instantaneous, so it does not animate backwards past
     every card.
   * **B4 — otherwise:** `animateToPage(next, duration: 450 ms, curve: Curves.easeOutCubic)`.
4. `onPageChanged` fires from a manual swipe *and* from B3/B4, calls
   `setState(_page = page)` and re-schedules the 6 s dwell — so a reader who
   swipes is not yanked off the ad they are reading.
5. `didUpdateWidget` (`sponsored_strip.dart:100-109`): when the ads list length
   changes, if `_page` is now past the end it is clamped and `jumpToPage`d, and
   `_scheduleAdvance()` re-runs (which is what starts the timer on a strip that
   was first built with one ad and then grew).

### 2.10 An estimate appearing on the cost estimator

1. The user edits area / storeys / stage / region. `_estimate` recomputes.
2. `AnimatedSize(duration: 260 ms, curve: emphasized, alignment: topCenter)`
   grows or shrinks the card's box (`cost_estimator_page.dart:152-155`).
3. Inside it, `AnimatedSwitcher(duration: 260 ms, switchInCurve: easeOutCubic)`
   cross-fades between `_awaitingInput()` and `_result(...)`.
4. Inside `_result`, `AnimatedCount(value: estimate.high)` rolls the number from
   0 to `estimate.high` over 520 ms with `easeOutCubic`. The **low** end is
   derived from the same animation so the two ends of the range cannot cross
   mid-roll: `fraction = high / estimate.high; low = estimate.low × fraction`
   (`cost_estimator_page.dart:366-372`).

### 2.11 A validation error appearing under a field

1. `AuthFieldShell` sets `error` (`auth_widgets.dart:309-322`).
2. `AnimatedSize(duration: 140 ms, curve: emphasized, alignment: Alignment.topCenter)`
   grows the error slot from `SizedBox(width: double.infinity)` (zero height) to
   the padded `Text`. "Grows in rather than shunting the rest of the form down
   the instant a validation message appears under a field."
3. Simultaneously the field's `AnimatedContainer` (140 ms, `easeOutCubic`)
   recolours to the error palette and its border swaps to `Colors.red.shade300`
   at width 1.

### 2.12 Saving a photo to an ideabook (bookmark toggle)

1. `IdeaSaveButton` (`idea_tile.dart:146-203`) rebuilds off
   `AnimatedBuilder(animation: Ideabooks.instance)`.
2. Tapping calls the caller's `onTap`; `Ideabooks` notifies; the builder re-runs
   with a new `saved` value.
3. `AnimatedSwitcher(duration: 140 ms, transitionBuilder: (child, anim) => ScaleTransition(scale: anim, child: child))`
   swaps `Icons.bookmark` ↔ `Icons.bookmark_border`, keyed by `ValueKey<bool>(saved)`.
   The outgoing icon scales down 1 → 0 while the incoming scales up 0 → 1, both
   over 140 ms, both `Curves.linear` (no `switchInCurve`/`switchOutCurve` given).
4. **No reduced-motion branch.** See § 9.8.

---

## 3. State model

Motion in this app is driven by five kinds of state.

### 3.1 Implicit-animation state (no explicit variable)

`AnimatedContainer`, `AnimatedSize`, `AnimatedSwitcher`, `AnimatedScale`,
`AnimatedOpacity` all animate *from the previous build's value to the new one*.
The "state" is whatever boolean or value the widget was last built with. In
React these become CSS transitions on the corresponding property.

| Component | Driving state | File:line |
| --- | --- | --- |
| OTP digit cell | `digit != null` (filled), `active` (is the cursor here) | `otp_page.dart:451-490` |
| Auth field shell | `_focused` (from a `Focus` widget's `onFocusChange`), `error != null` | `auth_widgets.dart:260-322` |
| Register account-type tab | `personAccount == value` | `constructor_login_page.dart:222-254` |
| Sponsored strip dot | `i == _page` | `sponsored_strip.dart:214-233` |
| Sponsored-ad-page dot | `i == _page` | `sponsored_ad_page.dart:697-714` |
| Chat send button | `_canSend` | `chat_room_page.dart:457-472` |
| Bookmark | `Ideabooks.instance.isSaved(photoId)` | `idea_tile.dart:165` |
| Estimator card | `_estimate == null` | `cost_estimator_page.dart:159-161` |
| Resend row | `busy`, `secondsLeft > 0` | `otp_page.dart:516-546` |
| Unblock button | `_busy` | `blocked_accounts_page.dart` (`_UnblockButton`) |

### 3.2 `TweenAnimationBuilder` — fire-on-build, no controller

`EntranceAnimation`, `FadeSlideIn`, `AnimatedCount`, `_LiftedIcon`, `_Disc`.
These run once when the widget is first built, from the tween's `begin` to its
`end`. If `end` changes later they animate to the new value from wherever they
are (this is what makes `AnimatedCount` "roll to each new one after that",
`animations.dart:328-330`).

`_LiftedIcon` carries `key: ValueKey<IconData>(icon)` (`home_page.dart:426`) so
changing the selected tab produces a *new element* and the tween restarts from 0.

`EntranceAnimation` in the plan editor carries `key: ValueKey<Object>(_drafts[i])`
(`project_plan_editor_page.dart:171`) — keyed by identity, not position, because
without it "deleting a middle stage re-runs the entrance on every row below it."

### 3.3 Explicit `AnimationController` state

| Controller | Owner | Duration | Mode | Disposal |
| --- | --- | --- | --- | --- |
| `_timeline` | `_SplashPageState` | 1850 ms (mutated to 220 ms by `_skip`) | one-shot `forward()`, status-listener driven | `removeStatusListener` then `dispose` (`splash_page.dart:196-203`) |
| `_pulse` | `_SplashPageState` | 2400 ms | `repeat()` — free-running, independent of `_timeline` | `dispose` |
| `tabFade` | `_HomePageState` | 260 ms, `value: 1` initially | `forward(from: 0.35)` per tab change | `dispose` (`home_page.dart:95-98`) |
| `_controller` | `_ShimmerScopeState` | 1250 ms | `repeat()` | `dispose` |
| `_own` | `_SkeletonBoxState` | 1250 ms | `repeat()`, lazily created only when no scope is above | `dispose`; also disposed and nulled the moment a scope appears (`animations.dart:206-209`) |
| `controller` | `_PushBannerViewState` | 260 ms | `forward()` on construction | `dispose` |

`_SplashPageState` uses `TickerProviderStateMixin` (two controllers);
everything else uses `SingleTickerProviderStateMixin`.

### 3.4 Local widget state that gates motion

| Field | Type | Owner | Purpose |
| --- | --- | --- | --- |
| `pressed` | `bool` | `_PressableCardState` | Is the finger down |
| `_leaving` | `bool` | `_SplashPageState` | Guards against tap-skip and timeline both navigating |
| `_started` | `bool` | `_SplashPageState` | `didChangeDependencies` can fire more than once; the timeline must start exactly once |
| `_page` | `int` | `_StripState` | Which sponsored ad is showing |
| `_autoAdvance` | `Timer?` | `_StripState` | The 6 s rotation timer |
| `currentIndex` | `int` | `_HomePageState` | Selected tab |
| `visitedTabs` | `Set<int>` | `_HomePageState` | Tabs are built on first visit and kept alive after |
| `_busy` | `bool` | `_UnblockButtonState` | Double-tap guard, held for exactly `AppMotion.medium` (260 ms) — `blocked_accounts_page.dart` (`_UnblockButtonState._run`) |

### 3.5 Ambient state read by motion

* `MediaQuery.disableAnimationsOf(context)` — the reduced-motion flag. Read at
  *build* time by every primitive, so a change to the OS setting takes effect on
  the next rebuild.
* `Directionality.of(context)` — always `rtl` in this app. Read by
  `AppPageRoute._transition` (`motion.dart:107`), `EntranceAnimation`
  (`animations.dart:45`) and `SkeletonBox` (`animations.dart:230`).
* `MediaQuery.devicePixelRatioOf(context)` — used by `RemoteImage` to pick a
  variant, not by motion directly.
* `MediaQuery.paddingOf(context).bottom` — positions the splash progress track
  above the gesture bar (`splash_page.dart:433`).

---

## 4. Firestore reads and writes (exact paths, filters, orderBy, limits, cursors)

**Not applicable.** No animation code in this area reads or writes Firestore.

Motion is triggered *by* data arriving, never the other way round. Three
indirect couplings are worth naming so the web build wires them the same way:

1. **Skeleton visibility** is a function of cubit state, not of a query. Each
   screen's `BlocBuilder` shows a skeleton when the state is not yet the loaded
   variant (e.g. `if (state is! ChatThreadsState || (state.loading && state.threads.isEmpty))`,
   `chats_page.dart:91-92`). The exact predicates are in each feature's own spec.
2. **`EntranceAnimation.index`** is the item's index in the list the query
   produced. Nothing about the animation depends on document contents.
3. **`AnimatedCount.value`** is fed by model fields — `estimate.high`
   (computed locally, `cost_estimator_page.dart:362`), `_total` (sum of local
   drafts, `project_plan_editor_page.dart:337`), `commulativeRating` /
   `jobsDone.length` / `hourlyRate` on a `UserModel` (`each_worker_page.dart:519-537`).

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

**Not applicable.** No animation code in this area calls a Cloud Function.

The only ordering relationship worth recording: `SplashPage._leave` schedules
`PushService.instance.routeLaunchTap(phone: userPhone)` behind
`Future.delayed(AppMotion.slow /* 340 ms */)` (`splash_page.dart:244-247`) so the
deep-link navigation happens *after* the splash cross-fade finishes, not during it.

---

## 6. Validation rules and error states (exact messages, Arabic where the app shows Arabic)

Motion has no validation of its own. It *presents* error states produced
elsewhere, and those presentations are animated. Every animated error surface,
with the exact Arabic:

| Surface | Animation | Arabic string(s) | File:line |
| --- | --- | --- | --- |
| Auth field error line | `AnimatedSize` 140 ms `emphasized`, `alignment: topCenter`, growing from a zero-height `SizedBox(width: double.infinity)` | caller-supplied; style `fontSize: 12.r, color: Colors.red.shade700` | `auth_widgets.dart:307-322` |
| Welcome-screen phone error | `AnimatedSize` 140 ms `emphasized`, `topCenter` | `_phoneError` (caller-supplied), `fontSize: 12.r, color: Colors.red[700]` | `welcome_screen.dart:152-167` |
| Plan-editor error | `AnimatedSize` 260 ms `emphasized`, `topCenter`, wrapping a `FadeSlideIn` (520 ms, no delay) | `_error`, `fontSize: 13.r, color: Colors.red.shade700` | `project_plan_editor_page.dart:194-212` |
| Empty state, error tone | `_Disc` pop 520 ms `easeOutBack` + three `FadeSlideIn` at 60/110/160 ms | title/message/action supplied by caller; accent `#C62828`, disc `#C62828` @ 8 % alpha | `empty_state.dart:44-49`, `:59-111` |
| Browse "no results" | `FadeSlideIn` (520 ms, no delay, offset 12) | `'لا توجد خدمة بهذا الاسم'` | `browse_page.dart:305-320` |
| Ideas carousel load failure | `SectionPlaceholder` → `FadeSlideIn` (520 ms, no delay) | `'تعذر تحميل المعرض — اسحب لأسفل لإعادة المحاولة'` | `ideas_carousel.dart:31-35`, `section_header.dart:200` |
| Toast, failure | `flutter_styled_toast` size-in/size-out, 400 ms, `Curves.linear`, top-centre with 10 px offset, `Colors.redAccent` (`#FF5252`), 4 s dwell, 20.w horizontal margin | caller-supplied, e.g. `'تعذر فتح صفحة المقاول'` | `shared.dart:100-107` |
| Toast, success | Same animation, `Colors.green` (`#4CAF50`), 4 s | e.g. `'تم تحديد الكل كمقروء'` | `shared.dart:109-116` |
| Notification delete snackbar | Material `SnackBar`, `behavior: floating`, 4 s, action `'تراجع'` | `'تم حذف الإشعار'` | `notifications_page.dart:104-125` |
| Save-contractor snackbar | Material `SnackBar`, 2 s | `'تمت الإضافة إلى المفضلة'` / `'تمت الإزالة من المفضلة'` | `save_contractor_button.dart:57-65` |
| Splash tagline | `_tagline` interval | `'عقاريون & مقاولون'` — `fontSize: 15, height: 1.4, letterSpacing: 0.2, color: 0xE6FFFFFF` | `splash_page.dart:405-415` |
| Sponsored strip heading | static | `'إعلانات ممولة'` | `sponsored_strip.dart:245` |
| Section header "see more" pill (animated by `PressableCard` scale 0.94) | 140 ms `easeOutCubic` | `'الكل'` | `section_header.dart:94-125` |
| Bookmark semantics label (swapped under the `ScaleTransition`) | 140 ms | `'محفوظ في دفتر أفكار'` / `'حفظ في دفتر أفكار'` | `idea_tile.dart:168` |
| Blocked-accounts unblock button | `AnimatedSwitcher` 140 ms fade between spinner and label | `'إلغاء الحظر'` | `blocked_accounts_page.dart` (`_UnblockButtonState`, its `AnimatedSwitcher`) |
| OTP resend row | `AnimatedSwitcher` 260 ms fade between three keyed children | `'لم يصلك الرمز؟'` (static header), `'يمكنك طلب رمز جديد بعد $secondsLeft ثانية'`, `'إعادة إرسال الرمز'` | `otp_page.dart:505-546` |
| Chat send button | `AnimatedScale` + `AnimatedOpacity`, both 140 ms | placeholder `'اكتب رسالتك'` | `chat_room_page.dart:443-472` |
| Chat empty state | `AppEmptyState` (disc pop + 3 fade-slides) | `'ابدأ المحادثة برسالة'` / `'اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.'` | `chat_room_page.dart:271-275` |
| Blocked-accounts empty state | same | `'لم تحظر أي حساب'` / `'يمكنك حظر أي حساب من زر الخيارات على ملفه الشخصي أو على إعلاناته، وسيختفي كل ما ينشره من أمامك.'` | `blocked_accounts_page.dart` (its `AppEmptyState`) |

Note the two clamps that exist purely to stop an overshooting curve from
producing an illegal value:

* `empty_state.dart:151-156` — `easeOutBack` overshoots past 1, and
  `Opacity(opacity: > 1)` is an assertion failure in debug, so the opacity is
  `value.clamp(0.0, 1.0)` while the *scale* is allowed to overshoot.
* `splash_page.dart:448` — `widthFactor: _trackFill.value.clamp(0.0, 1.0)`.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

This is the normative section. Every entry gives: trigger, duration in ms,
curve, the exact property animated, and start/end values.

### 7.1 Reduced motion — the global gate

| Item | Value |
| --- | --- |
| Source | `MediaQuery.disableAnimationsOf(context)` (`motion.dart:54-55`) |
| Web equivalent | `window.matchMedia('(prefers-reduced-motion: reduce)')` |
| Behaviour | Each primitive returns a static frame. **Never "no output"** — a page transition still cross-fades, and the splash still shows its finished composition (`_timeline.value = 1`, not 0). |

Which surfaces honour it (verified by grep for `reduceMotion` / `prefersReducedMotion`):

| Honours it | Does **not** honour it |
| --- | --- |
| `AppPageRoute._transition` / `AppPageTransitionsBuilder` (`motion.dart:100`) | `AnimatedContainer` ×5 (OTP cell, auth field, register tab, both dot rows) |
| `AppModalRoute` (`motion.dart:185`) — dead code | `AnimatedSize` ×4 |
| `EntranceAnimation` (`animations.dart:37`) | `AnimatedSwitcher` ×4 (all but `remote_image`) |
| `PressableCard` (`animations.dart:99`) | `ScaleTransition` bookmark (`idea_tile.dart:189`) |
| `SkeletonBox` (`animations.dart:228`) | `PushBanner` slide-in (`push_banner.dart:134`) |
| `AnimatedCount` (`animations.dart:351`) | `SitePhotoViewer` fade route (`site_photos.dart:464`) |
| `FadeSlideIn` (`animations.dart:383`) | Splash exit cross-fade (`splash_page.dart:231`) — but under reduced motion the whole splash is already static |
| `SplashPage` (`splash_page.dart:174`) | `goodes_page.dart:219` `animateTo` scroll |
| `HomePage.selectTab` tab fade (`home_page.dart:289`) | Flutter's own `NavigationBar` indicator, `RefreshIndicator`, `CircularProgressIndicator`, `SnackBar`, `Dismissible`, `showModalBottomSheet`, `showDialog` |
| `_LiftedIcon` (`home_page.dart:423`) | `flutter_styled_toast` |
| `_Disc` (`empty_state.dart:144`) | |
| `RemoteImage` frame cross-fade (`remote_image.dart:240`) | |
| `SponsoredStrip` auto-advance (`sponsored_strip.dart:123`) | |

### 7.2 The app-wide page transition — shared-axis slide + fade

`AppPageRoute._transition` (`motion.dart:94-142`), reached by every
`MaterialPageRoute` through `AppPageTransitionsBuilder` (`main.dart:217-222`).

| Property | Value |
| --- | --- |
| **Trigger** | Any `Navigator.push` / `pop`. |
| **Forward duration** | `340 ms` (`AppMotion.slow`) |
| **Reverse duration** | `260 ms` (`AppMotion.medium`) |
| **Travel distance** | `_travel = 40` logical px (`motion.dart:92`). "Deliberately small: a full-width slide reads as sluggish next to a short, fast one." |
| **Direction sign** | `rtl ? 1 : -1` (`motion.dart:107-108`). Production is always RTL → `sign = 1`. |
| **Primary curve** | `AppMotion.emphasized` = `cubic-bezier(0.2, 0, 0, 1)` |
| **Reverse curve** | `AppMotion.exit` = `cubic-bezier(0.55, 0.055, 0.675, 0.19)` |

Two `CurvedAnimation`s are built (`motion.dart:110-119`):

```
enter = CurvedAnimation(parent: animation,          curve: emphasized, reverseCurve: exit)
leave = CurvedAnimation(parent: secondaryAnimation, curve: emphasized, reverseCurve: exit)
```

The widget tree is `AnimatedBuilder(leave) → Transform.translate → Opacity → AnimatedBuilder(enter) → Transform.translate → Opacity → child`,
i.e. **the outgoing transform wraps the incoming one**.

| Layer | Property | Formula | RTL (`sign = 1`) start → end |
| --- | --- | --- | --- |
| Outgoing (this page is being covered; `leave` 0 → 1) | `translateX` | `-leave × 40 × 0.6 × sign` | `0px → -24px` |
| Outgoing | `opacity` | `1 − (leave × 0.35)` | `1 → 0.65` |
| Incoming (this page is arriving; `enter` 0 → 1) | `translateX` | `(1 − enter) × 40 × -sign` | `-40px → 0px` |
| Incoming | `opacity` | `enter` | `0 → 1` |

Read together: in RTL the new page slides in from the **left** (negative x) and
the page it covers also moves left, a shorter 24 px, at 65 % opacity — "like a
filmstrip advancing" (`motion.dart:104-106`). The outgoing page travelling less
far than the incoming one "reads as depth rather than as two sheets swapping"
(`motion.dart:124-125`).

Pinned by `test/motion_test.dart:139-153`: in RTL the first meaningful
horizontal shift has sign `-1`; in LTR it is `+1`.

**Reduced-motion branch** (`motion.dart:100-102`): `FadeTransition(opacity: animation)`
only. Same 340/260 ms, Flutter's `FadeTransition` applies the raw animation value
with no curve, so it is a linear cross-fade.

**iOS**: not this transition at all. `CupertinoPageTransitionsBuilder` keeps the
edge-swipe-back gesture (`motion.dart:154-158`).

### 7.3 The splash timeline

`SplashPage` (`splash_page.dart`). Two controllers.

| Controller | Duration | Mode |
| --- | --- | --- |
| `_timeline` | `1850 ms` (`_dwell`, `:108`) | `forward()` once |
| `_pulse` | `2400 ms` (`:128`) | `repeat()`, free-running |

Reduced motion: `_timeline.value = 1`, `_pulse` never starts,
`Future.delayed(700 ms /* _reducedDwell, :112 */, _leave)`.

Five `CurvedAnimation`s read from `_timeline` through `Interval`s. A Flutter
`Interval(begin, end, curve)` returns `0` for `t < begin`, `1` for `t > end`, and
`curve((t − begin) / (end − begin))` in between.

| Animation | Interval | Curve | Absolute window (of 1850 ms) | What it drives |
| --- | --- | --- | --- | --- |
| `_depth` (`:134-137`) | `0.06 → 0.46` | `easeOutCubic` | `111 ms → 851 ms` | Opacity of the gradient atmosphere **and** of the aura painter |
| `_rise` (`:139-142`) | `0.06 → 0.52` | `emphasized` `cubic-bezier(0.2,0,0,1)` | `111 ms → 962 ms` | Lockup lift, wordmark lag, mark bloom, aura centre |
| `_tagline` (`:144-147`) | `0.34 → 0.68` | `easeOutCubic` | `629 ms → 1258 ms` | Tagline opacity + 10 px settle |
| `_trackFade` (`:149-152`) | `0.38 → 0.58` | `easeOutCubic` | `703 ms → 1073 ms` | Progress-track opacity |
| `_trackFill` (`:156-159`) | `0.40 → 0.97` | `easeInOutCubic` | `740 ms → 1794.5 ms` | Progress-bar `widthFactor` |

#### 7.3.1 Layer 1 — atmosphere (`_atmosphere`, `:292-313`)

* Painted **over** the scaffold's solid `#0D854D` at animated opacity, *not* as
  a gradient tween — that is what keeps frame zero identical to the launch image.
* `opacity = _depth.value` (0 → 1)
* `RadialGradient(center: Alignment(0, -0.28), radius: 1.05, colors: [#17A863, #0D854D, #07603A, #044527], stops: [0, 0.42, 0.78, 1])`
* CSS: `radial-gradient(circle 105% at 50% 36%, #17A863 0%, #0D854D 42%, #07603A 78%, #044527 100%)`.
  (Flutter `Alignment(0, -0.28)` maps to `50% 36%`; `radius: 1.05` is 1.05 ×
  half the shortest side — see § 10.6.)

#### 7.3.2 Layer 2 — aura (`_aura`, `:316-327` + `_AuraPainter`, `:474-527`)

* `opacity = _depth.value`
* `centreDy = _markCentreDy + (-44) × _rise.value` where
  `_markCentreDy = (0.24844 + 0.27031/2 − 0.5) × 160 = −18.6248 px`
  (`:94-95`). The light stays attached to the mark as it rises.
* `phase = _pulse.value` — 0 → 1 every 2400 ms, linear, forever.
* **Static bloom:** one `drawCircle(centre, 140)` filled with
  `ui.Gradient.radial(centre, 140, [#2EFFFFFF, #00FFFFFF])` — white at 18 %
  alpha fading to transparent over 140 px.
* **Three pulse rings** (`_ringCount = 3`, `_ringStart = 52`, `_ringEnd = 190`),
  for `i` in 0..2:
  * `t = (phase + i / 3) % 1.0` — evenly spaced, "one leaves as the previous is halfway out."
  * `eased = 1 − (1 − t)^2.4` — decelerating; "a ring that expands linearly reads as mechanical."
  * `radius = 52 + 138 × eased`
  * `alpha = clamp(t < 0.2 ? t / 0.2 : (1 − t) / 0.8, 0, 1) × 0.16` — fades in
    over the first fifth, then linearly out.
  * Skipped entirely when `alpha <= 0.002`.
  * Stroke: white, `strokeWidth = 1.2`, `PaintingStyle.stroke`.
* `shouldRepaint` when `phase` or `centreDy` changed.

#### 7.3.3 Layer 3 — the lockup (`_lockup`, `:331-354`)

Geometry, all in raw logical px (deliberately **not** `flutter_screenutil`-scaled
— `:56-63`: the native launch image is 160 dp on every device):

| Quantity | Value |
| --- | --- |
| `_lockupBox` | `160` (edge of the square the launch image is drawn into) |
| `_markRect` | `Rect.fromLTWH(0.34844, 0.24844, 0.30312, 0.27031)` → **left 55.75, top 39.75, w 48.50, h 43.25** px |
| `_wordmarkRect` | `Rect.fromLTWH(0.25312, 0.54688, 0.48438, 0.16094)` → **left 40.50, top 87.50, w 77.50, h 25.75** px |
| `_lift` | `-44` px |
| `_wordmarkLag` | `9` px |

* Whole lockup: `Center` → `Transform.translate(0, -44 × rise)` → `SizedBox(160, 160)` → `Stack`.
  So it travels **0 → −44 px** (upward) over the `_rise` window.
* Wordmark additionally: `Transform.translate(0, +9 × rise)` — **0 → +9 px**, so
  the lockup "opens up slightly as it rises instead of moving as one rigid block."
  Net wordmark travel: −44 + 9 = −35 px.
* Assets: `assets/images/splash_mark.png`, `assets/images/splash_wordmark.png` —
  the two halves of `splash.png` with the green keyed out to alpha, so they can
  sit on a gradient without a hard square edge.

#### 7.3.4 Layer 3b — the mark bloom (`_mark`, `:361-384`)

* **Branch — `rise == 0`:** returns the sharp bitmap only. No blur, no stack.
* **Otherwise:** a `Stack` of a blurred copy behind the sharp one:
  * `Transform.scale(1 + 0.22 × rise)` → **1.0 → 1.22**
  * `Opacity(0.34 × rise)` → **0 → 0.34**
  * `ImageFiltered(ImageFilter.blur(sigmaX: 9 × rise, sigmaY: 9 × rise))` → **0 → 9 σ**
* Rationale (`:356-360`): "a white-on-white sheen would be invisible, so the logo
  'lighting up' is done as bloom."

#### 7.3.5 Layer 4 — the tagline (`_taglineText`, `:396-419`)

* `t = _tagline.value`
* `Align()` (centre) → `Transform.translate(0, 30 + 10 × (1 − t))` → **y 40 px → 30 px**
* `Opacity(t)` → **0 → 1**
* Text `'عقاريون & مقاولون'`, `textDirection: rtl`, `textAlign: center`,
  `fontSize: 15`, `height: 1.4`, `letterSpacing: 0.2`, `color: 0xE6FFFFFF`
  (white at 90 % alpha).

#### 7.3.6 Layer 5 — the progress track (`_progress`, `:426-465`)

* Position: `Positioned(left: 0, right: 0, bottom: 44 + MediaQuery.paddingOf(context).bottom)`
  — above the gesture bar, not a fixed distance from the physical edge.
* `Opacity(_trackFade.value)` → **0 → 1** over 703–1073 ms
* Track: `SizedBox(108, 3)`, `ClipRRect(borderRadius: 3)`
* Background: `ColoredBox(#33FFFFFF)` — white at 20 % alpha
* Fill: `FractionallySizedBox(alignment: Alignment.centerRight, widthFactor: clamp(_trackFill, 0, 1))`
  → **width 0 % → 100 %**, growing from the **right** edge, over 740–1794.5 ms
* Fill decoration: `color: Colors.white`, `boxShadow: [BoxShadow(color: #66FFFFFF, blurRadius: 6)]`
* Determinate on purpose (`:421-425`): "a bar that visibly completes reads as the
  app being ready, where an indeterminate spinner reads as it being stuck."

#### 7.3.7 Splash exit

`Navigator.pushReplacement(PageRouteBuilder(transitionDuration: 340 ms, reverseTransitionDuration: Duration.zero, transitionsBuilder: FadeTransition(opacity: animation)))`
(`:225-234`). A linear cross-fade, no travel.

`AnnotatedRegion<SystemUiOverlayStyle>` for the whole page (`:254-263`):
transparent status bar, **light** icons, `systemNavigationBarColor: #0D854D`,
light nav-bar icons. `HomePage` then sets **dark** icons (`home_page.dart:305-310`)
because an `AnnotatedRegion` style persists into the next route.

### 7.4 `EntranceAnimation` — staggered list entrance

`animations.dart:20-65`.

| Property | Value |
| --- | --- |
| **Trigger** | First build of the item. |
| **Delay** | `min(index, 6) × 55 ms` |
| **Tween duration** | `260 + delay` ms |
| **Curve** | `Interval(delay / total, 1, curve: easeOutCubic)` |
| **Opacity** | `0 → 1` |
| **translateX** | `(1 − v) × dx` where `dx = horizontal ? (rtl ? -18 : 18) : 0` |
| **translateY** | `horizontal ? 0 : (1 − v) × 14` |
| **Reduced motion** | returns `child` unmodified |

Because `Interval(delay/total, 1)` over `total` ms is exactly equivalent to a
`delay`-ms wait followed by a 260 ms curved run, the CSS equivalent is simply
`animation-delay: <delay>ms; animation-duration: 260ms; animation-timing-function: cubic-bezier(0.215,0.61,0.355,1)`.

| index | delay (ms) | tween total (ms) | `Interval` begin |
| --- | --- | --- | --- |
| 0 | 0 | 260 | 0.0000 |
| 1 | 55 | 315 | 0.1746 |
| 2 | 110 | 370 | 0.2973 |
| 3 | 165 | 425 | 0.3882 |
| 4 | 220 | 480 | 0.4583 |
| 5 | 275 | 535 | 0.5140 |
| ≥ 6 | 330 | 590 | 0.5593 |

Worst case is `6 × 55 + 260 = 590 ms`, and `motion_test.dart:34-42` asserts it
stays under 1000 ms.

**Horizontal variant** (`horizontal: true`, the default): x travel only. In RTL
`dx = -18`, so the item starts **18 px to the left** and slides right to 0 —
"a carousel item should arrive from the trailing edge it scrolls in from, which
is the left" (`animations.dart:43-46`).

**Vertical variant** (`horizontal: false`): y travel only, `14 px → 0`, no x.

Every call site, with axis:

| File:line | Container | Axis |
| --- | --- | --- |
| `goods_carousel.dart:60` | horizontal `ListView.separated`, item width `260.w` | horizontal |
| `ideas_carousel.dart:90` | horizontal `ListView.separated`, item width `140.w`, capped at 12 items | horizontal |
| `asked_services_carousel.dart:59` | horizontal `ListView.separated`, item width `250.w` | horizontal |
| `rated_workers_carousel.dart:131` | horizontal `ListView.separated`, item width `170.w` | horizontal |
| `recently_viewed.dart:153` | horizontal `ListView.separated`, avatar width `64.w` | horizontal |
| `notifications_page.dart:357` | vertical `ListView.builder`, wraps a `Dismissible` | vertical |
| `project_plan_editor_page.dart:165` | `ListView` children, `key: ValueKey<Object>(_drafts[i])` | vertical |
| `blocked_accounts_page.dart` (the list, `ListView.separated`) | `ListView.separated` | vertical |
| `idea_gallery_page.dart:519` | `SliverGrid`, 2 columns, `childAspectRatio: 0.80` | vertical |
| `chats_page.dart:218` | `ListView` | vertical |
| `workers_by_ratings_oage.dart:179` | `ListView` | vertical |
| `my_offers_page.dart:240` | `ListView` | vertical |
| `saved_requests_page.dart:164` | `ListView` | vertical |
| `each_worker_page.dart:434` | `Column` of profile sections, index = section index | vertical |
| `my_requests_page.dart:345` | `ListView` | vertical |
| `ideabook_page.dart:296` | `ListView.separated` | vertical |
| `goodes_page.dart:306` | `ListView` | vertical |
| `asked_services_page.dart:216` | `ListView` | vertical |
| `profile_page.dart:180` | `Column` of profile groups, index = group index | vertical |
| `ideabooks_page.dart:123` | `GridView`, 2 columns, `childAspectRatio: 0.82` | vertical |
| `browse_page.dart:336` | `SliverGrid`, 2 columns | vertical |
| `browse_page.dart:355` | `SliverList` | vertical |

Note that in a 2-column grid the stagger runs by *linear index*, so the two tiles
in a row are 55 ms apart, not simultaneous.

### 7.5 `PressableCard` — the press dip

`animations.dart:71-120`.

| Property | Value |
| --- | --- |
| **Trigger** | `onTapDown` → pressed; `onTapUp` / `onTapCancel` → released |
| **Duration** | `140 ms` both directions, both properties |
| **Scale curve** | `easeOutCubic` (`cubic-bezier(0.215, 0.61, 0.355, 1)`) |
| **Opacity curve** | none given → Flutter default `Curves.linear` |
| **Scale** | `1 → widget.scale` on press, back on release |
| **Opacity** | `1 → 0.92` on press, back on release |
| **Hit test** | `HitTestBehavior.opaque` — the whole box is tappable |
| **Reduced motion** | `down` is forced `false`, so scale stays 1 and opacity stays 1; the tap still fires |

Nesting order: `AnimatedScale` **wraps** `AnimatedOpacity` wraps the child.

The doc (`animations.dart:67-70`) explains the intent: "A card that dips and
lifts while pressed, instead of a flat ripple. The shadow softens as the card
scales down, so the press reads as the card being pushed into the page rather
than merely shrinking." (The shadow softening is a consequence of the opacity
drop applying to the whole decorated container, not a separate animation.)

Every call site and its `scale`:

| File:line | Component | `scale` |
| --- | --- | --- |
| `good_card.dart:37` | Marketplace good card | `0.97` (default) |
| `contractor_card.dart:85` | Contractor list row | `0.97` (default) |
| `idea_tile.dart:39` | Idea gallery tile | `0.97` |
| `ideabooks_page.dart:148` | Ideabook cover card | `0.97` |
| `recently_viewed.dart:200` | Recently-viewed avatar | `0.97` (default) |
| `rated_workers_carousel.dart:183` | Top-rated contractor card | `0.97` (default) |
| `browse_page.dart:440` | Services list row | `0.97` (default) |
| `chats_page.dart:223` | Chat thread row | `0.98` |
| `browse_page.dart:542` | Gallery banner | `0.98` |
| `browse_page.dart:385` | Services grid tile | `0.95` — "on a small tile a 3 % scale is hard to see" |
| `section_header.dart:94` | "الكل" pill | `0.94` |
| `section_header.dart:231` | Section-placeholder action pill | `0.94` |
| `home_header.dart:183` | "تسجيل الدخول" chip | `0.94` |
| `home_header.dart:99` | Home avatar | `0.93` |

### 7.6 Shimmer / skeletons

#### 7.6.1 The clock

`ShimmerScope` (`animations.dart:144-169`) →
`AnimationController(duration: 1250 ms)..repeat()` published via
`_ShimmerClock` `InheritedWidget`. Linear, 0 → 1, forever, no reverse.

`SkeletonBox` without a scope above creates its own identical controller lazily
(`animations.dart:211-214`) and disposes it the moment a scope appears
(`:206-209`).

#### 7.6.2 The sweep (`SkeletonBox`, `animations.dart:176-261`)

| Property | Value |
| --- | --- |
| **Base box** | `Container(width, height)` with `color: MyStyles.c1.withValues(alpha: 0.45)` = `rgba(187, 222, 192, 0.45)` (≈ `#E0F0E3` composited on white) and `borderRadius: radius ?? 16.r` |
| **Sweep driver** | `t = clock.value × 2 − 1` → **−1 → 1** over 1250 ms, linear |
| **Mask** | `ShaderMask(blendMode: BlendMode.srcATop)` |
| **Gradient begin** | `Alignment(rtl ? 1.0 : -1.0, -0.3)` — RTL: top-right |
| **Gradient end** | `Alignment(rtl ? -1.0 : 1.0, 0.3)` — RTL: bottom-left |
| **Gradient colours** | `[transparent, Colors.white @ 0.65 alpha, transparent]` |
| **Gradient stops** | `[clamp(t − 0.3, 0, 1), clamp(t, 0, 1), clamp(t + 0.3, 0, 1)]` |
| **Reduced motion** | the plain `Container` is returned before any clock is touched |

The band is 0.6 of the gradient wide (±0.3 around `t`), and because the stops are
clamped rather than the geometry translated, the band enters and leaves by
compressing against the edges. In RTL the sweep runs **right → left**.

#### 7.6.3 `SkeletonCarousel` (`animations.dart:264-296`)

`ShimmerScope` → `SizedBox(height)` → horizontal `ListView.separated` with
`NeverScrollableScrollPhysics`, `padding: EdgeInsets.symmetric(horizontal: 16.w)`,
`separatorBuilder: SizedBox(width: 12.w)`, `count` items (default 4), each a
`SkeletonBox(width: itemWidth, height: height)` (radius 16.r).

Not `reverse:` — RTL already lays it out from the right.

| Call site | `height` | `itemWidth` |
| --- | --- | --- |
| `goods_carousel.dart:38` | `138.w` | `260.w` |
| `ideas_carousel.dart:43` | `170.w` | `140.w` |
| `asked_services_carousel.dart:37` | `150.h` | `250.w` |
| `rated_workers_carousel.dart:109` | `200.h` | `170.w` |

#### 7.6.4 `SkeletonList` (`animations.dart:299-326`)

`ShimmerScope` → `ListView.separated` with `NeverScrollableScrollPhysics`,
`padding: padding ?? EdgeInsets.symmetric(horizontal: 16.w, vertical: 8.h)`,
`separatorBuilder: SizedBox(height: 10.h)`, `count` items (default 5), each
`SkeletonBox(width: double.infinity, height: itemHeight ?? 92.h)`.

| Call site | `count` | `itemHeight` | `padding` |
| --- | --- | --- | --- |
| `workers_page.dart:229` | 5 | `92.h` | default |
| `asked_services_page.dart:162` | 5 | `92.h` | default |
| `workers_by_ratings_oage.dart:156` | 5 | `92.h` | default, inside `Padding(top: 24)` |
| `workers_by_ratings_oage.dart:215` | 5 | `92.h` | default, inside `Expanded` |
| `idea_gallery_page.dart:229` | 5 | `92.h` | default, inside `Expanded` |
| `chats_page.dart:93` | 6 | `84.h` | `symmetric(h: 12.w, v: 8.h)` |
| `notifications_page.dart:222` | 7 | `76.h` | `symmetric(h: 12.w, v: 8.h)` |
| `project_plan_page.dart:289` | 4 | `76.h` | default |
| `saved_requests_page.dart:144` | 4 | `150.h` | `symmetric(h: 14.w, v: 12.h)` |

#### 7.6.5 Bespoke skeletons

* **Offer card skeleton** (`applications_section.dart:824-836`): `ShimmerScope`
  containing `SkeletonBox(∞ × 96.h, radius 16.r)`, `SizedBox(height: 10.h)`,
  `SkeletonBox(∞ × 46.h, radius 14.r)`, all inside
  `Padding(fromLTRB(16.w, 12.h, 16.w, 0))`.
* **Chat message skeleton** (`chat_room_page.dart:552-586`): `ShimmerScope` →
  `ListView.builder(reverse: true, physics: NeverScrollable, padding: symmetric(h: 14.w, v: 12.h))`
  with **5 bubbles**:

  | index | side (`true` = end/right in RTL) | width factor of screen | height | radius |
  | --- | --- | --- | --- | --- |
  | 0 | `false` (start) | `0.55` | `40.h` | `14.r` |
  | 1 | `true` (end) | `0.40` | `40.h` | `14.r` |
  | 2 | `false` | `0.70` | `40.h` | `14.r` |
  | 3 | `false` | `0.35` | `40.h` | `14.r` |
  | 4 | `true` | `0.60` | `40.h` | `14.r` |

  Each wrapped in `Padding(symmetric(vertical: 5.h))`. "Alternating sides and
  widths so it reads as a conversation arriving rather than as a list of
  identical grey bars."
* **Image placeholder** (`remote_image.dart:60-68`): `SkeletonBox(width, height, radius: 0)`.

### 7.7 `RemoteImage` frame cross-fade

`remote_image.dart:229-256`.

| Property | Value |
| --- | --- |
| **Trigger** | Flutter `Image.frameBuilder` — the first decoded frame arrives |
| **Short-circuit** | `wasSynchronouslyLoaded || reduceMotion(context)` → child returned raw |
| **Widget** | `AnimatedSwitcher(duration: 260 ms, switchInCurve: easeOutCubic)` |
| **switchOutCurve** | not given → `Curves.linear` |
| **Transition** | default → `FadeTransition` |
| **Children** | `ValueKey('placeholder')` = `SizedBox(width, height)` containing `SkeletonBox(width, height, radius: 0)` (or nothing when `showPlaceholder == false`); `ValueKey('image')` = `KeyedSubtree(child)` |
| **Layout** | `AnimatedSwitcher`'s default `Stack(alignment: center)` with the previous child still laid out during the swap |

### 7.8 `_LiftedIcon` — the selected bottom-tab glyph

`home_page.dart:414-438`.

| Property | Value |
| --- | --- |
| **Trigger** | A destination becomes the selected one; `key: ValueKey<IconData>(icon)` forces a fresh element each time |
| **Guard** | `if (!active \|\| reduceMotion(context)) return Icon(icon);` |
| **Duration** | `260 ms` |
| **Curve** | `easeOutBack` = `cubic-bezier(0.175, 0.885, 0.32, 1.275)` — overshoots |
| **translateY** | `-2 × value` → **0 → −2 px**, overshooting to −2.174 px at ≈79 % of the run |
| **scale** | `1 + 0.08 × value` → **1 → 1.08**, overshooting to 1.0869 at ≈79 % of the run |

Rationale (`:407-413`): the Material `NavigationBar` "animates its own pill
indicator but leaves the glyph static, so on a bar of five near-identical outline
icons the selection is easy to lose."

### 7.9 `HomePage` tab cross-fade

`home_page.dart:46-50`, `:289-291`, `:332-343`.

| Property | Value |
| --- | --- |
| **Controller** | `AnimationController(duration: 260 ms, value: 1)` |
| **Trigger** | `selectTab` with a *different* index and `!reduceMotion(context)` → `tabFade.forward(from: 0.35)` |
| **Effective duration** | `260 × (1 − 0.35) = 169 ms` |
| **Curve** | none — a bare `AnimationController.forward()` is **linear** |
| **Opacity** | `0.35 → 1` |
| **Scale** | `0.98 + 0.02 × value` → **0.987 → 1.0** |
| **Subject** | the whole `IndexedStack` (all tabs), not just the incoming one |
| **Reduced motion** | no call, `tabFade` stays at 1 |

The `IndexedStack` is never rebuilt from scratch, so tab state (scroll position,
loaded pages) survives; tabs are built on first visit and kept alive
(`visitedTabs`, `home_page.dart:61`, `:354-356`).

### 7.10 `AnimatedCount` — the number roll

`animations.dart:333-363`.

| Property | Value |
| --- | --- |
| **Trigger** | First build, and every subsequent change of `value` |
| **Tween** | `Tween<double>(begin: 0, end: value)` — **always from 0 on first build** |
| **Duration** | `duration ?? 520 ms` (`AppMotion.deliberate`) |
| **Curve** | `easeOutCubic` |
| **Property** | the numeric value handed to the caller's `builder`; the caller owns formatting |
| **Reduced motion** | `builder(context, value)` called directly |

| Call site | `value` | `duration` | Formatting |
| --- | --- | --- | --- |
| `cost_estimator_page.dart:362` | `estimate.high` | `520 ms` | `'${formatSar(estimate.low × fraction)} - ${formatSar(high)}'` where `fraction = high / estimate.high` (guard: `estimate.high == 0 → fraction = 1`); style `MyStyles.textMedium` at `26.r`, inside `Directionality(ltr)` and a `FittedBox` |
| `project_plan_editor_page.dart:336-338` | `_total.toDouble()` | `260 ms` (`AppMotion.medium`) | `formatRiyals(value)`, `fontSize: 16.r`, bold |
| `each_worker_page.dart:519` | `rating` (null when the contractor is new — then the static word `'جديد'` is shown instead) | `520 ms` | `v.toStringAsFixed(1)` |
| `each_worker_page.dart:525` | `jobsDone.length.toDouble()` | `520 ms` | `v.toStringAsFixed(0)` |
| `each_worker_page.dart:536` | `double.tryParse(hourlyRate.trim())` — null when the free-text field is not a number, then static | `520 ms` | `v.toStringAsFixed(0)` |

### 7.11 `FadeSlideIn` — one-off entrance

`animations.dart:369-406`.

| Property | Value |
| --- | --- |
| **Trigger** | First build |
| **Tween duration** | `520 + delay` ms |
| **Curve** | `Interval(delay / total, 1, curve: easeOutCubic)` |
| **Opacity** | `0 → 1` |
| **translateY** | `(1 − v) × offset` where `offset` defaults to `12` → **12 px → 0** |
| **Reduced motion** | returns `child` |

Equivalent CSS: `animation-delay: <delay>ms; animation-duration: 520ms; animation-timing-function: cubic-bezier(0.215,0.61,0.355,1)`.

| delay | total | `Interval` begin |
| --- | --- | --- |
| 0 | 520 | 0.0000 |
| 60 | 580 | 0.1034 |
| 70 | 590 | 0.1186 |
| 80 | 600 | 0.1333 |
| 110 | 630 | 0.1746 |
| 120 | 640 | 0.1875 |
| 160 | 680 | 0.2353 |

Every call site (no site overrides `offset`):

| File:line | Content | delay |
| --- | --- | --- |
| `welcome_screen.dart:97` | Tinted `splash_mark.png`, `height: 76.h`, `color: MyStyles.c2` | 0 |
| `welcome_screen.dart:119` | `'أهلاً بك'` heading | 60 ms |
| `welcome_screen.dart:132` | `'سجّل دخولك بالجوال للمتابعة'` | 110 ms |
| `otp_page.dart:165` | 64.r SMS-icon disc | 0 |
| `otp_page.dart:179` | `'أدخل رمز التحقق'` | 70 ms |
| `auth_widgets.dart:63` | Registration subtitle | 0 |
| `auth_widgets.dart:71` | Registration form body | 80 ms |
| `empty_state.dart:61` | Empty-state title | 60 ms |
| `empty_state.dart:75` | Empty-state message | 110 ms |
| `empty_state.dart:90` | Empty-state action button | 160 ms |
| `full_good_page.dart:49` | Good title + price | 0 |
| `full_good_page.dart:50` | Good details card | 80 ms |
| `full_asked_service_page.dart:168` | Poster card | 0 |
| `full_asked_service_page.dart:177` | next section | 60 ms |
| `full_asked_service_page.dart:181` | next section | 120 ms |
| `browse_page.dart:305` | "no results" block | 0 |
| `section_header.dart:200` | `SectionPlaceholder` body (non-loading branch) | 0 |
| `applications_section.dart:930` | Contractor's own-offer card | 0 |
| `project_plan_editor_page.dart:202` | Validation error (inside the `AnimatedSize`) | 0 |

### 7.12 `_Disc` — the empty-state icon pop

`empty_state.dart:123-160`.

| Property | Value |
| --- | --- |
| **Trigger** | First build of `AppEmptyState` |
| **Duration** | `520 ms` (`AppMotion.deliberate`) |
| **Curve** | `easeOutBack` = `cubic-bezier(0.175, 0.885, 0.32, 1.275)` |
| **scale** | `value` → **0 → 1** with overshoot to **1.0869** at ≈79 % of the run |
| **opacity** | `value.clamp(0, 1)` → **0 → 1** (clamped, because `easeOutBack` exceeds 1 and `Opacity > 1` is a debug assertion failure) |
| **Reduced motion** | returns the static disc |
| **Disc geometry** | `84.r × 84.r` circle; `Icon(size: 38.r)`; background `AppTheme.tint` (`#BBDEC0`) or, in error tone, `#C62828` @ 8 % alpha; icon colour `AppTheme.accent` (`#306543`) or `#C62828` |

The whole empty state therefore plays as: disc pops (0 ms, 520 ms, `easeOutBack`),
title fades up (60 ms, 520 ms, `easeOutCubic`), message (110 ms), action (160 ms).

### 7.13 The five `AnimatedContainer`s

| # | File:line | Trigger | Duration | Curve | Animated properties |
| --- | --- | --- | --- | --- | --- |
| 1 | `otp_page.dart:462-490` (`_Box`, one OTP digit cell) | `digit` fills/clears, `active` moves | `140 ms` | `easeOutCubic` | `color`: `Colors.grey.shade50` (`#FAFAFA`) → `AppTheme.tint @ 0.45` (`rgba(187,222,192,0.45)`) when filled; `border.color`: `Colors.grey.shade300` (`#E0E0E0`) → `MyStyles.c2 @ 0.4` when filled → `MyStyles.c2` when active; `border.width`: `1 → 2` when active. Box is a fixed `44.w × 56.h`, `borderRadius: 12.r`. |
| 2 | `auth_widgets.dart:286-303` (`AuthFieldShell`) | focus gained/lost (via a `Focus` widget's `onFocusChange`), or `error` set/cleared | `140 ms` | `easeOutCubic` | `color`: `Colors.grey.shade50` → `Colors.red.shade50 @ 0.5` on error; `border.color`: `Colors.grey.shade300` → `MyStyles.c2` on focus → `Colors.red.shade300` on error; `border.width`: `1 → 1.6` when focused and not in error. Height fixed `54.h`, `borderRadius: 14.r`. |
| 3 | `constructor_login_page.dart:236-254` (`_typeTab`) | Account-type tab tapped | `200 ms` | none → `Curves.linear` | `color`: `Colors.transparent → MyStyles.c2`. `borderRadius: 11.r`, `padding: symmetric(vertical: 11.h)`. The label colour (`Colors.black54 → Colors.white`) is **not** animated — it is a plain `TextStyle` that snaps. |
| 4 | `sponsored_strip.dart:219-230` (page dots) | `_page` changes (swipe or auto-advance) | `200 ms` | `Curves.linear` | `width`: `6.w → 18.w` for the active dot; `color`: `SponsoredPalette.edge @ 0.6` (`rgba(232,200,106,0.6)`) → `SponsoredPalette.ink` (`#B8860B`). `height: 6.h`, `margin: symmetric(horizontal: 3.w)`, `borderRadius: 4.r`. |
| 5 | `sponsored_ad_page.dart:703-712` (ad photo dots) | `_page` changes | `200 ms` | `Curves.linear` | `width`: `6.w → 16.w`; `color`: `AppTheme.border` (`Colors.grey.shade300`) → `AppTheme.accent` (`#306543`). `height: 6.h`, `margin: symmetric(horizontal: 2.5.w)`, `borderRadius: 4.r`. |

### 7.14 The four `AnimatedSize`s

All grow/shrink their box to fit a child that appears or disappears. Flutter's
`AnimatedSize` clips (`clipBehavior: Clip.hardEdge` by default) and aligns.

| # | File:line | Trigger | Duration | Curve | `alignment` | Between |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `auth_widgets.dart:309-322` | `error` set/cleared | `140 ms` | `emphasized` `cubic-bezier(0.2,0,0,1)` | `Alignment.topCenter` | `SizedBox(width: double.infinity)` (zero height) ↔ `Padding(top: 6.h)` + error `Text` |
| 2 | `welcome_screen.dart:152-167` | `_phoneError` set/cleared | `140 ms` | `emphasized` | `Alignment.topCenter` | same shape |
| 3 | `cost_estimator_page.dart:152-163` | `_estimate` becomes non-null / changes shape | `260 ms` | `emphasized` | `Alignment.topCenter` | `_awaitingInput()` ↔ `_result(...)` (wraps the `AnimatedSwitcher` below) |
| 4 | `project_plan_editor_page.dart:196-212` | `_error` set/cleared | `260 ms` | `emphasized` | `Alignment.topCenter` | `SizedBox(width: double.infinity)` ↔ `FadeSlideIn(Padding(fromLTRB(16.w, 14.h, 16.w, 0), Text))` |

### 7.15 The five `AnimatedSwitcher`s

Flutter's default transition is `FadeTransition` and the default layout is a
centred `Stack` holding the outgoing and incoming children together.

| # | File:line | Trigger | Duration | `switchInCurve` | `switchOutCurve` | Transition | Keys |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `cost_estimator_page.dart:156-162` | `_estimate == null` flips | `260 ms` | `easeOutCubic` | default `linear` | fade | implicit (different widget types) |
| 2 | `otp_page.dart:516-546` | `busy` / `secondsLeft > 0` change | `260 ms` | default `linear` | default `linear` | fade | `'busy'` (spinner, `18.r`, `strokeWidth: 2`, `MyStyles.c2`), `'waiting'` (`'يمكنك طلب رمز جديد بعد $secondsLeft ثانية'`), `'resend'` (`TextButton` `'إعادة إرسال الرمز'`) |
| 3 | `blocked_accounts_page.dart` (`_UnblockButtonState`, its `AnimatedSwitcher`) | `_busy` flips | `140 ms` | default `linear` | default `linear` | fade | `'busy'` (spinner `15.r`, `strokeWidth: 2`), `'label'` (`'إلغاء الحظر'`) |
| 4 | `idea_tile.dart:186-196` | `Ideabooks.instance.isSaved(photoId)` flips | `140 ms` | default `linear` | default `linear` | **`ScaleTransition(scale: anim)`** — outgoing `1 → 0`, incoming `0 → 1` | `ValueKey<bool>(saved)`; icon `Icons.bookmark` ↔ `Icons.bookmark_border`, `size: dimension × 0.58`, `color: AppTheme.accent` |
| 5 | `remote_image.dart:241-255` | first decoded image frame | `260 ms` | `easeOutCubic` | default `linear` | fade | `'placeholder'` / `'image'` |

Because the `secondsLeft` counter is inside the `'waiting'` child but the key is
constant, the countdown text updates **without** re-running the switcher — only
`waiting ↔ resend ↔ busy` transitions animate.

### 7.16 Chat send button

`chat_room_page.dart:457-472`.

| Property | Value |
| --- | --- |
| **Trigger** | `_canSend` flips (composer text non-empty / send in flight) |
| **`AnimatedScale`** | `140 ms`, `easeOutCubic`, `scale: _canSend ? 1 : 0.9` |
| **`AnimatedOpacity`** | `140 ms`, no curve → `Curves.linear`, `opacity: _canSend ? 1 : 0.45` |
| **Subject** | `CircleAvatar(radius: 20.r, backgroundColor: MyStyles.c2)` containing `IconButton(Icons.send, size: 18.r, color: white)` |
| **Reduced motion** | none |

### 7.17 In-app push banner

`push_banner.dart`.

| Property | Value |
| --- | --- |
| **Trigger** | `PushBanner.show(...)` from `PushService.onForegroundMessage` (Android only; iOS draws its own system banner) |
| **Controller** | `AnimationController(duration: 260 ms)..forward()` — created in the field initialiser, so it starts on the first build |
| **Widget** | `SlideTransition(position: Tween<Offset>(begin: Offset(0, -1), end: Offset.zero).animate(CurvedAnimation(parent: controller, curve: Curves.easeOutCubic)))` |
| **Travel** | `Offset(0, -1)` in Flutter is one **child height** upward → the banner slides down from fully off its own top edge to rest |
| **Dwell** | `PushBanner.dwell = 5 s` (`push_banner.dart:43`) — "matched to the Android heads-up dwell time" |
| **Exit** | none — `OverlayEntry.remove()` is instantaneous |
| **Manual dismiss** | `Dismissible(direction: DismissDirection.up, key: ValueKey('push-banner'))` — Flutter's stock dismiss animation |
| **Replacement** | `show()` calls `dismiss()` first, so a burst of pushes replaces rather than stacks; the 5 s timer restarts |
| **Reduced motion** | none |
| **Chrome** | `Align(topCenter)` → `SafeArea(bottom: false)` → `Padding(fromLTRB(10.w, 8.h, 10.w, 0))`; card `AppTheme.card` (white), `borderRadius: 14.r`, `border: accent @ 0.3`, `boxShadow: [BoxShadow(rgba(0,0,0,0.16), blur 16, offset (0,4))]`; icon tile `34.r` square, `accent @ 0.12`, `borderRadius: 10.r`; title 1 line, body 2 lines, both `textAlign: right` inside a forced `Directionality(rtl)` |

### 7.18 Full-screen photo viewer route

`site_photos.dart:452-467` (`SitePhotoViewer.open`).

| Property | Value |
| --- | --- |
| **Route** | `PageRouteBuilder(opaque: false, barrierColor: Colors.black)` |
| **Forward duration** | `260 ms` (`AppMotion.medium`) |
| **Reverse duration** | `140 ms` (`AppMotion.fast`) |
| **Transition** | `FadeTransition(opacity: animation)` — linear, no travel |
| **Guard** | `if (urls.isEmpty) return Future.value();` — no route pushed |
| **Content** | `PageView.builder` over the URLs; each page an `InteractiveViewer(minScale: 1, maxScale: 4)` around a `RemoteImage(fit: BoxFit.contain, backgroundColor: Colors.black)` |
| **Reduced motion** | none |

`idea_photo_page.dart:219-232` uses the same `InteractiveViewer(minScale: 1, maxScale: 4)` inside an ordinary route.

### 7.19 Sponsored strip auto-advance

`sponsored_strip.dart:118-143` — see § 2.9 for the full branch list.

| Property | Value |
| --- | --- |
| **Dwell** | `6 s` (`_dwell`, `:86`) |
| **Advance** | `PageController.animateToPage(next, duration: 450 ms, curve: Curves.easeOutCubic)` |
| **Wrap to first** | `jumpToPage(0)` — instantaneous |
| **Reduced motion** | the tick reschedules and advances nothing |
| **Restart** | every `onPageChanged` (manual swipe included) reschedules the 6 s dwell |
| **Guard** | fewer than 2 ads → timer cancelled and not rescheduled |
| **Pager height** | `(kSponsoredCardHeight + 2).h` = `129.h` (fixed, because every `SponsoredAdCard` is the same height) |
| **Page padding** | `symmetric(horizontal: 10.w)` |

### 7.20 Scroll animations

| File:line | Trigger | Behaviour |
| --- | --- | --- |
| `goodes_page.dart:219-223` | "large equipment" filter switch toggled, after the Firestore round-trip and a `mounted` check | `scrollController.animateTo(position.minScrollExtent, duration: 300 ms, curve: Curves.easeOut)` — the **only** animated scroll in the app |
| `workers_page.dart:445` | filter/search reset | `jumpTo(minScrollExtent)` — instant |
| `my_offers_page.dart:104` | list reset | `jumpTo` |
| `my_requests_page.dart:248`, `:573` | filter change | `jumpTo` |
| `asked_services_page.dart:110` | filter change | `jumpTo` |
| `goodes_page.dart:669` | list reset | `jumpTo` |

### 7.21 Framework animations the app inherits (not authored here)

These are Flutter defaults with app-level parameters set. The web rebuild must
recreate them by hand.

| Surface | Where configured | Notes |
| --- | --- | --- |
| `NavigationBar` selection indicator | `home_page.dart:361-400` | `height: 64.h`, `backgroundColor: white`, `surfaceTintColor: transparent`, `indicatorColor: Colors.white.withValues(alpha: 0.6)`, `labelBehavior: alwaysShow`. The pill's own expand/fade animation is Flutter-internal and **version-dependent** (in the SDK on disk: 500 ms, `Curves.easeInOutCubicEmphasized`) — see [§ Open questions](#open-questions). Note `indicatorColor` is white at 60 % on a white bar, so the pill is effectively invisible; the visible selection cue is `_LiftedIcon` (§ 7.8) plus the filled `selectedIcon`. |
| `RefreshIndicator` | `home_feed.dart:112-118` (`color: AppTheme.accent`, `backgroundColor: white`, `edgeOffset: 8.h`), `notifications_page.dart:246`/`:260` and `chats_page.dart:156` (`color: MyStyles.c2`), plus `my_sponsored_ads_page.dart:245`, `sponsored_admin_page.dart:248`, `project_plan_page.dart:418`, `idea_gallery_page.dart:240`, `verification_admin_page.dart:172`, `reports_admin_page.dart:293`/`:314` | Stock Material pull-to-refresh |
| `CircularProgressIndicator` | 51 sites | Stock indeterminate Material spinner. Common parameters: `strokeWidth: 2`, `color: MyStyles.c2` or `AppTheme.accent`, sizes `15.r` / `18.r` / `20.r` / `22.r` / `26.r` |
| `LinearProgressIndicator` | `completeness_card.dart:63-68` (`value: percent/100`, `minHeight: 6.h`, `backgroundColor: white`, `valueColor: accent`, clipped to `borderRadius: 10.r`); `plan_widgets.dart:113-120` (`value: plan.progress`, `minHeight: 8.h`, `backgroundColor: #EFF1F0`, `valueColor: accent`, clipped to `borderRadius: 6.r`) | **Determinate** — Flutter does not implicitly animate a value change, so these snap |
| `Dismissible` | `notifications_page.dart:362-372` (both `background` and `secondaryBackground` = `NotificationDismissBackground`, key `'notification-<id>'`); `push_banner.dart:146-149` (`direction: up`) | Stock swipe-to-dismiss |
| `showModalBottomSheet` | 17 call sites | Stock Material bottom-sheet slide-up |
| `showDialog` | 18 call sites | Stock Material dialog fade + scale |
| `SnackBar` | `shared.dart:88-98`, `notifications_page.dart:104-125`, `save_contractor_button.dart:57-65`, `applications_section.dart:921-923` | Stock slide-up |
| `flutter_styled_toast` 2.2.1 | `shared.dart:100-116` and 8 direct `showToast` sites | See § 7.22 |

### 7.22 Toasts (`flutter_styled_toast` 2.2.1)

No `StyledToast` theme wrapper exists in the app (`grep -rn "StyledToast" lib/`
finds only `StyledToastPosition` uses), so **package defaults apply**:

| Default | Value | Source |
| --- | --- | --- |
| Show duration | `2300 ms` | `styled_toast.dart:15` |
| Animation duration | `400 ms` in and out | `styled_toast.dart:18` |
| In animation | `StyledToastAnimation.size` — a `CustomSizeTransition` on `sizeFactor` `0 → 1` | `styled_toast.dart:205-210`, `:809-816` |
| Out animation | `StyledToastAnimation.size` | same |
| Curve / reverseCurve | `Curves.linear` | `styled_toast.dart:201-203` |
| Background | `0x99000000` unless overridden | `styled_toast.dart:84` |
| Border radius | `5.0` | `styled_toast.dart:85` |
| `StyledToastPosition.top` | `Alignment.topCenter`, `offset: 10.0` px from the top | `styled_toast_enum.dart:22-24` |

App call sites:

| Helper / site | Duration | Position | Background | Margin |
| --- | --- | --- | --- | --- |
| `showAlertToast` (`shared.dart:100-107`) | `4 s` | top | `Colors.redAccent` `#FF5252` | `toastHorizontalMargin: 20.w` |
| `showDoneToast` (`shared.dart:109-116`) | `4 s` | top | `Colors.green` `#4CAF50` | `20.w` |
| `customer_login_page.dart:204`, `:242`; `constructor_login_page.dart:406`, `:442` | default `2300 ms` | top | `Colors.red` `#F44336` | default `50.0` |
| `welcome_screen.dart:451-455` | `5 s` | top | `Colors.red` | default |
| `user_cubit.dart:1735-1738` (`'تم إضافه خدمه جديده'`) | `2 s` | top | `Colors.green` | default |
| `asked_services_carousel.dart:85`, `rated_workers_carousel.dart:163`, `workers_page.dart:297`, `workers_by_ratings_oage.dart:186` (guest gate) | default `2300 ms` | default **bottom** | default `0x99000000` | default |

### 7.23 Dead motion code

`AppModalRoute` (`motion.dart:175-203`) has **no call sites**. Specified here so
a future implementer does not re-derive it, and so it can be deliberately
dropped from the web build:

| Property | Value |
| --- | --- |
| `fullscreenDialog` | `true` |
| Forward / reverse duration | `340 ms` / `260 ms` |
| Reduced motion | `FadeTransition(opacity: animation)` |
| Otherwise | `SlideTransition(position: Tween(begin: Offset(0, 0.06), end: Offset.zero).animate(CurvedAnimation(parent: animation, curve: emphasized, reverseCurve: exit)))` wrapping `FadeTransition(opacity: animation)` |
| Travel | `Offset(0, 0.06)` = 6 % of the child's height, upward into place |

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

**Not applicable in the security sense** — motion enforces nothing and Firestore
rules say nothing about it. Three visibility facts do change *what* animates:

1. **Guest vs signed-in changes the tab count**, and therefore how many
   `_LiftedIcon` instances exist and where the "أعلن" action sits.
   `home_page.dart:150-228`: a guest has home + services + profile (3 content
   tabs); a signed-in user adds requests + chats (5); a moderator
   (`Moderators.drawsTab`, read by `home_page.dart`'s `isAdmin`: the phone list
   on the Firebase build, B1's `isListedModerator` on the API build) adds
   admin (6). The
   publish action is inserted at `content.length ~/ 2`, so its index moves.
2. **The sponsored strip renders nothing when empty or when the query failed**
   (`sponsored_strip.dart:42-45`) — a zero-height box, so no auto-advance timer,
   no dots, no `AnimatedContainer`. It is bound for guests too
   (`home_page.dart:80-82` passes `''` as the guest phone).
3. **The top-rated carousel is hidden while loading**, not skeletoned
   (`rated_workers_carousel.dart:26-30`): "showing a skeleton first would make
   the heading appear and then vanish on every cold start for as long as there
   are no ratings, which reads as a bug." So `SkeletonCarousel` at
   `rated_workers_carousel.dart:109` is only reachable from the inner
   `RatedWorkersCarousel` when used outside `RatedWorkersSection`.

---

## 9. Edge cases, races and guards

### 9.1 Splash: the canceled `TickerFuture`

`splash_page.dart:186-189` uses `addStatusListener` rather than
`forward().whenComplete(...)`. The comment states the bug it avoids: restarting
the controller — which `_skip()` does — marks the previously returned
`TickerFuture` as **canceled**, and a canceled one never completes. With
`whenComplete` the callback would be dropped and "the splash would sit there
forever."

### 9.2 Splash: navigating on top of the splash

`_leave()` returns early when `ModalRoute.of(context)?.isCurrent != true`
(`splash_page.dart:219`). A push-notification tap routed through
`PushService.navigatorKey` can put a screen above the splash; `pushReplacement`
replaces whatever is on top, so firing would throw that screen away.

`_leaving` additionally guards against the tap-skip path and the timeline both
reaching `_leave` (`:209`, `:215`).

### 9.3 Splash: `didChangeDependencies` fires more than once

Guarded by `_started` (`splash_page.dart:171-172`). `prefersReducedMotion` needs
a `BuildContext`, which `initState` does not safely have, so the timeline has to
be started from `didChangeDependencies` — which Flutter may call repeatedly.

### 9.4 Entrance stagger and list recycling

`EntranceAnimation` fires on **build**, and `ListView.builder` rebuilds an item
whenever it re-enters the viewport after being disposed. Consequences:

* Scrolling far down and back up **replays** the entrance for rebuilt rows.
* The delay uses the absolute list index, so every row past index 6 waits the
  full 330 ms even when it is the first thing the user sees after a jump.
* In the plan editor the fix for a related problem is an explicit key:
  `key: ValueKey<Object>(_drafts[i])` (`project_plan_editor_page.dart:171`) —
  "without this Flutter reuses the element at a given index, so deleting a
  middle stage re-runs the entrance on every row below it."
* No other call site is keyed, so inserting or removing a row **does** replay the
  entrance for everything below it in those lists.

### 9.5 Shimmer clock ownership

`_SkeletonBoxState._clock` (`animations.dart:203-215`) handles a `ShimmerScope`
appearing *above* an already-built box: it disposes the box's own controller and
nulls the field before returning the shared one. The reverse (a scope
disappearing) lazily creates a new own-controller. `dispose` calls `_own?.dispose()`,
which is null-safe either way.

### 9.6 `PressableCard` unmount during a press

`setPressed` returns early if `!mounted` (`animations.dart:93`), so a card that
navigates away on `onTapUp` cannot `setState` after disposal.

### 9.7 `AnimatedBuilder` used as a rebuild mechanism, not an animation

Twelve of the seventeen `AnimatedBuilder`s in `lib/` take a `ChangeNotifier`
singleton as their `animation` and animate **nothing** — they are a compact
`ListenableBuilder`. In React these are store subscriptions, not motion:

| File:line | `animation:` |
| --- | --- |
| `blocked_accounts_page.dart` (`AnimatedBuilder` over `BlockedUsers.instance`) | `BlockedUsers.instance` |
| `notification_settings_page.dart:37` | `NotificationPrefs.instance` |
| `idea_gallery_page.dart:285` | `Ideabooks.instance` |
| `ideabook_page.dart:212` | `Ideabooks.instance` |
| `ideabooks_page.dart:90` | `Ideabooks.instance` |
| `save_to_ideabook_sheet.dart:125` | `Ideabooks.instance` |
| `idea_tile.dart:162` | `Ideabooks.instance` |
| `profile_page.dart:321` | `SavedRequests.instance` |
| `profile_page.dart:344` | `Ideabooks.instance` |
| `save_good_button.dart:36` | `SavedGoods.instance` |
| `save_contractor_button.dart:36` | `SavedContractors.instance` |
| `save_request_button.dart:45` | `SavedRequests.instance` |

The five that are genuinely animations: `motion.dart:121` + `:131` (page
transition), `splash_page.dart:269` (`Listenable.merge([_timeline, _pulse])`),
`home_page.dart:332` (`tabFade`), `animations.dart:233` (shimmer clock).

### 9.8 Animations with no reduced-motion branch

Listed in § 7.1's right-hand column. The ones that actually move pixels and so
must be gated by hand on the web:

* Bookmark `ScaleTransition` (`idea_tile.dart:189`) — icon scales 0 → 1.
* Push banner `SlideTransition` (`push_banner.dart:134`) — full-height slide.
* Photo viewer `FadeTransition` route (`site_photos.dart:464`).
* `goodes_page.dart:219` animated scroll to top.
* The five `AnimatedContainer`s, four `AnimatedSize`s and four of the five
  `AnimatedSwitcher`s (small, but non-zero, motion).

### 9.9 Overshoot clamps

`easeOutBack` produces values above 1. Two places clamp the *consumer* rather
than the curve:

* `empty_state.dart:151-156` — `Opacity(opacity: value.clamp(0.0, 1.0))` while
  `Transform.scale(scale: value)` keeps the overshoot. On the web, CSS `opacity`
  above 1 is clamped by the browser, so this is free; **`transform: scale()`
  must keep the overshoot**.
* `splash_page.dart:448` — `widthFactor: _trackFill.value.clamp(0.0, 1.0)`
  (defensive; `easeInOutCubic` does not overshoot).

### 9.10 Sponsored strip races

* A strip built with **one** ad never starts its timer, and nothing re-runs
  `_scheduleAdvance` until a page change a single card can never produce. Fixed
  by `didUpdateWidget` (`sponsored_strip.dart:100-109`).
* A **shrinking** list could leave the pager parked past the last card — "a blank
  strip with no dot lit until the user happened to swipe." Fixed by the same
  hook, which clamps `_page` and `jumpToPage`s.
* The timer checks `mounted` and `_controller.hasClients` before touching the
  controller (`:122`).

### 9.11 `_UnblockButton` double-tap window

`blocked_accounts_page.dart` (`_UnblockButtonState._run`): `_busy` is held for exactly
`AppMotion.medium` (260 ms) via `await Future.delayed(AppMotion.medium)` and
then cleared if still mounted. This is a *duration token used as a debounce*, not
an animation — but it is coupled to the motion vocabulary, so changing
`AppMotion.medium` changes this guard.

### 9.12 `RemoteImage` synchronous-load flicker

`remote_image.dart:240`: `wasSynchronouslyLoaded` short-circuits the
cross-fade. Without it "a cached carousel [would] flicker on every rebuild"
because `loadingBuilder` never reports a cache hit and the switcher would fade in
from nothing each time the widget rebuilt.

### 9.13 Non-finite image boxes

`remote_image.dart:76-81`: a non-finite `width`/`height` skips the variant
arithmetic entirely (`.round()` on infinity throws — it took the good header
down once with "Unsupported operation: Infinity or NaN"). The skeleton
placeholder inherits the same box, so an unbounded skeleton is possible; every
current call site bounds it.

### 9.14 Reduced motion can change mid-session

Read at build time everywhere, so a change applies on the next rebuild. The
sponsored strip re-checks it **per tick** rather than once
(`sponsored_strip.dart:123-127`) precisely because "the setting can change while
the home page is alive."

### 9.15 Splash under a fast device

`_trackFill` finishes at 1794.5 ms of an 1850 ms timeline — 55.5 ms of slack, so
"it never looks abandoned mid-way" (`splash_page.dart:154-155`). If the skip is
used, `_trackFill` is compressed with everything else and still completes.

### 9.16 Android 12+ splash-handoff mismatch

`splash_page.dart:42-48`: Android 12+ renders `windowSplashScreenAnimatedIcon` at
a size of its own choosing (~288 dp measured) and dissolves it out itself, so the
artwork **shrinks slightly at the handoff**. It happens under the OS's own
cross-fade and the ground colour still matches, so it reads as a soft resettle.
Not reproducible or relevant on the web.

---

## 10. Web conversion notes (no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Direct translations

| Flutter | Web |
| --- | --- |
| `Curves.easeOutCubic` | `cubic-bezier(0.215, 0.61, 0.355, 1)` |
| `Curves.easeInCubic` | `cubic-bezier(0.55, 0.055, 0.675, 0.19)` |
| `Cubic(0.2, 0, 0, 1)` (`emphasized`) | `cubic-bezier(0.2, 0, 0, 1)` |
| `Curves.easeOutBack` | `cubic-bezier(0.175, 0.885, 0.32, 1.275)` |
| `Curves.easeInOutCubic` | `cubic-bezier(0.645, 0.045, 0.355, 1)` |
| `Curves.easeOut` | `cubic-bezier(0, 0, 0.58, 1)` |
| `Curves.linear` | `linear` |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)` + a `useReducedMotion()` hook for JS-driven motion |
| `Transform.translate(Offset(x, y))` | `transform: translate(Xpx, Ypx)` |
| `Transform.scale(s)` | `transform: scale(S)` |
| `Opacity(o)` | `opacity: O` |
| `AnimatedContainer` | CSS `transition: <props> 140ms cubic-bezier(...)` |
| `AnimatedOpacity` / `AnimatedScale` | CSS `transition: opacity/transform ...` |
| `TweenAnimationBuilder` + `Interval(d/t, 1)` over `t` ms | `@keyframes` + `animation-delay: d ms; animation-duration: (t − d) ms` |

Publish the tokens as CSS custom properties so the web has the same single source
of truth the Dart does:

```css
:root {
  --motion-fast: 140ms;
  --motion-medium: 260ms;
  --motion-slow: 340ms;
  --motion-deliberate: 520ms;
  --motion-shimmer: 1250ms;
  --motion-stagger: 55ms;
  --motion-enter: cubic-bezier(0.215, 0.61, 0.355, 1);
  --motion-exit: cubic-bezier(0.55, 0.055, 0.675, 0.19);
  --motion-emphasized: cubic-bezier(0.2, 0, 0, 1);
  --motion-pop: cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
```

### 10.2 Page transitions — the biggest rebuild

Next.js App Router has no route-transition primitive that matches this. The
Flutter transition needs **both** the incoming and the outgoing page mounted and
animating simultaneously, with the outgoing one wrapped by the incoming one's
transform.

Options, in order of fidelity:

1. **A route-transition wrapper driven by the View Transitions API** where
   supported (`document.startViewTransition`), with
   `::view-transition-old(root)` and `::view-transition-new(root)` given the two
   halves of § 7.2's table. This is the only browser primitive that keeps both
   pages on screen. Not available in every browser as of writing; fall back to (2).
2. **A client-side transition layer** (Framer Motion `AnimatePresence` with
   `mode="popLayout"`, or a hand-rolled two-slot renderer) that keeps the
   previous page's DOM mounted for 340 ms. This is what actually reproduces the
   nested-transform structure.
3. **Fade only** — acceptable as the reduced-motion path, not as the default.

Numbers to hit, in RTL (which is always, in this app):

```
/* incoming page, 340ms, cubic-bezier(0.2,0,0,1) */
from { transform: translateX(-40px); opacity: 0 }
to   { transform: translateX(0);     opacity: 1 }

/* outgoing page, 340ms, cubic-bezier(0.2,0,0,1) */
from { transform: translateX(0);     opacity: 1 }
to   { transform: translateX(-24px); opacity: 0.65 }
```

Back navigation: 260 ms with `cubic-bezier(0.55, 0.055, 0.675, 0.19)` and the
values reversed.

**iOS parity is not a goal on the web.** The Dart deliberately keeps the
Cupertino builder on iOS for the edge-swipe back gesture (`motion.dart:154-158`);
a browser gives you the platform back gesture for free, so the web should use
the `AppPageTransitionsBuilder` motion universally.

### 10.3 Shimmer — rebuild as a moving gradient, not a clamped-stop mask

Flutter's `SkeletonBox` animates gradient **stops** (clamped to 0..1) under a
`ShaderMask` with `BlendMode.srcATop`. CSS cannot animate gradient stops
performantly. Rebuild it as a translating overlay:

```css
.skeleton {
  background: rgba(187, 222, 192, 0.45);
  border-radius: 16px;
  position: relative;
  overflow: hidden;
}
.skeleton::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    115deg,                      /* matches Alignment(1,-0.3) → Alignment(-1,0.3) in RTL */
    transparent 0%,
    rgba(255, 255, 255, 0.65) 50%,
    transparent 100%
  );
  animation: skeleton-sweep 1250ms linear infinite;
}
@keyframes skeleton-sweep {
  from { transform: translateX(100%) }   /* RTL: right → left */
  to   { transform: translateX(-100%) }
}
@media (prefers-reduced-motion: reduce) { .skeleton::after { display: none } }
```

The visual difference from the clamped-stop original is that the Flutter band
compresses against the edges at the ends of the cycle while the CSS band
translates cleanly through. At 1250 ms this is not perceptible; if exactness is
required, drive the stops from `requestAnimationFrame` instead.

**Preserve the shared clock.** Every skeleton under one `ShimmerScope` sweeps in
phase. A pure-CSS animation started per element is out of phase by however long
each element took to mount. Either (a) apply the animation to a single element
that spans the loading region, or (b) set `animation-delay: calc(-1 * var(--shimmer-epoch))`
computed from a shared `performance.now()` origin, or (c) drive all boxes from
one `rAF` loop in a React context — the last is the faithful port of
`_ShimmerClock`.

### 10.4 Splash — largely rebuildable, with two caveats

Everything in § 7.3 maps to CSS/`rAF`:

* The interval-based timeline is a single `rAF` clock 0 → 1 over 1850 ms with
  five derived sub-values, or five CSS animations with matching
  `animation-delay` / `animation-duration` on one shared `animation-timing-function`.
* The atmosphere gradient is a `radial-gradient` (§ 7.3.1).
* The mark bloom is a duplicated `<img>` with `filter: blur(Npx)`, `opacity` and
  `transform: scale()` — note `ui.ImageFilter.blur(sigma: N)` and CSS
  `blur(Npx)` both take a Gaussian sigma, so `9 × rise` maps directly to
  `blur(calc(9px * var(--rise)))`.
* The aura is a `<canvas>` with the same `_AuraPainter` maths, or three absolutely
  positioned circles with `border` + `transform: scale()` + `opacity` keyframes
  offset by `-800ms` and `-1600ms` of a 2400 ms loop.

Caveats:

1. **There is no native launch image on the web**, so the entire continuity
   argument (`splash_page.dart:24-55`) evaporates. The web can either drop the
   splash entirely for a returning session, or keep it as a brand beat. If kept,
   the `_lift`/`_wordmarkLag`/`_markRect` geometry only matters relative to
   itself, not to a handoff.
2. **1850 ms is a long time to block a web page.** The mobile app spends it
   waiting on Firebase init and a version check that already happened before
   `runApp`. On the web, gate the splash on real work (auth restore) with the
   1850 ms as a *maximum*, and keep the skip-on-tap behaviour (§ 2.1 step 6),
   including its speed-up-rather-than-cut semantics.

### 10.5 What has no browser equivalent

| Flutter thing | Situation on the web |
| --- | --- |
| `CupertinoPageTransitionsBuilder` + interactive edge-swipe back | No equivalent, and none needed — the browser owns back navigation. Use one transition everywhere (§ 10.2). |
| `AnnotatedRegion<SystemUiOverlayStyle>` (status-bar icon brightness on splash vs shell) | Approximated by `<meta name="theme-color">` and `apple-mobile-web-app-status-bar-style` for installed PWAs; not animatable. |
| `flutter_native_splash` (`pubspec.yaml:87-97`, `#0D854D` + `splash.png`) | A PWA manifest `background_color` + `icons` is the closest thing, and only for installed apps. In a browser tab there is no launch image at all. |
| `PushBanner` overlay (Android-only, because FCM suppresses tray notifications in the foreground) | Web Push while the tab is focused fires `onmessage` with no OS banner, so the in-app banner **is** required on the web — rebuild § 7.17 exactly. `Notification` permission gating differs; see the notifications spec. |
| `AnimatedSwitcher`'s default `Stack(alignment: center)` layout | CSS has no equivalent that sizes to the *largest* of two children mid-swap. Use `display: grid` with both children in `grid-area: 1/1` — that reproduces the overlap and the max-size behaviour. |
| `AnimatedSize` (animates to the *intrinsic* size of a changing child) | No CSS equivalent for `height: auto`. Use a `ResizeObserver` + explicit height transition, or `grid-template-rows: 0fr → 1fr` (which does animate, and matches `alignment: topCenter` when the child is `min-height: 0; overflow: hidden`). |
| `ShaderMask(BlendMode.srcATop)` | `mask-image` is close but not identical; § 10.3's overlay approach is simpler and visually equivalent here. |
| `ImageFiltered(ImageFilter.blur)` on a widget subtree | `filter: blur()` — direct equivalent. |
| `flutter_screenutil` `.w` / `.h` / `.r` | No equivalent. See § 10.7. |
| `Dismissible` | No primitive; needs a pointer-events drag implementation (or a library) for the notification-row swipe and the push-banner swipe-up. |
| `RefreshIndicator` (pull-to-refresh) | No primitive; on the web a pull gesture usually means browser refresh. Consider a manual refresh control instead of reproducing the gesture, and keep the colour tokens (`AppTheme.accent` on the feed, `MyStyles.c2` elsewhere). |
| `InteractiveViewer(minScale: 1, maxScale: 4)` | Rebuild with pointer/wheel/pinch handlers, or use the browser's own pinch-zoom inside a dedicated viewer. |
| `flutter_styled_toast`'s `StyledToastAnimation.size` | A height/scale grow. Reproduce as `transform: scaleY(0) → scaleY(1)` with `transform-origin: top`, 400 ms `linear`, matching § 7.22. |

### 10.6 Gradient coordinate conversions

Flutter `Alignment(x, y)` runs −1..1 with `(0,0)` at the centre; CSS percentages
run 0..100 % from the top-left. Conversion: `pct = (a + 1) / 2 × 100`.

| Flutter | CSS |
| --- | --- |
| Splash `RadialGradient(center: Alignment(0, -0.28), radius: 1.05)` | `radial-gradient(circle closest-side at 50% 36%, ...)` scaled by 1.05 — in practice `radial-gradient(105% 105% at 50% 36%, #17A863 0%, #0D854D 42%, #07603A 78%, #044527 100%)` |
| Skeleton `begin: Alignment(1, -0.3)`, `end: Alignment(-1, 0.3)` (RTL) | a linear gradient running from `100% 35%` to `0% 65%`, i.e. roughly `linear-gradient(115deg, ...)` |
| Idea-tile scrim `LinearGradient(begin: bottomCenter, end: center, colors: [#B3000000, #00000000])` | `linear-gradient(to top, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0) 50%)` — note `end: Alignment.center` means the gradient finishes at the tile's mid-height |

### 10.7 Sizing: `flutter_screenutil` → CSS

`designSize: Size(400, 800)`. `12.w` = `12 × (viewportWidth / 400)`,
`12.h` = `12 × (viewportHeight / 800)`, `12.r` = `12 × min(those two ratios)`.

Motion **distances** in this spec that are `screenutil`-scaled: none of the
core ones. Verify per case:

* `EntranceAnimation` 18 px / 14 px — **raw logical px**, not scaled.
* `AppPageRoute._travel` 40 px — raw.
* `FadeSlideIn` offset 12 px — raw.
* `_LiftedIcon` −2 px — raw.
* Splash `_lift` −44, `_wordmarkLag` 9, `_lockupBox` 160, ring radii 52/190,
  bloom 140, track `108 × 3`, `bottom: 44` — **all deliberately raw**
  (`splash_page.dart:56-63`).
* Skeleton *box sizes* (`92.h`, `260.w`, …) and dot widths (`6.w`, `18.w`) **are**
  scaled — treat them as CSS px at a 400 px-wide viewport and scale with a clamp
  or a root font-size strategy, matching whatever the rest of the web build does.

### 10.8 Performance notes for the port

* Only `transform` and `opacity` are animated by the core primitives — all of it
  is compositor-friendly. Keep it that way; do not port `AnimatedContainer`'s
  colour/border transitions into layout-triggering properties.
* The tab cross-fade (§ 7.9) applies `opacity` + `scale` to an entire tab
  subtree. On the web this creates a large composited layer; prefer applying it
  to the incoming tab's wrapper and use `will-change: transform, opacity` only
  for the 169 ms it runs.
* The shimmer runs `1250 ms` **infinitely** on every skeleton. Stop it when the
  page is hidden (`document.visibilityState`) and when the skeleton scrolls out
  of view; Flutter's ticker is already paused by the framework when the app is
  backgrounded.
* The splash aura repaints every frame for 1850 ms. On the web, `<canvas>` with
  a `rAF` loop is cheaper than three animated DOM circles with `box-shadow`.

### 10.9 A checklist for parity

An implementer can consider this area done when:

1. The four curve constants and five duration constants exist as CSS custom
   properties with exactly the values in § 1.1.
2. `prefers-reduced-motion: reduce` produces the branches in § 7.1's left column
   — page changes still cross-fade, the splash still shows its *finished*
   composition, lists appear with no stagger, cards do not dip, skeletons are
   static, counts print their final value.
3. Route pushes reproduce § 10.2's two keyframe blocks at 340 ms / 260 ms.
4. A list of 30 rows finishes appearing in 590 ms, not 1.7 s (§ 7.4's clamp).
5. A press dips a card to its per-site scale (§ 7.5's table) in 140 ms and
   returns in 140 ms.
6. Every skeleton on a screen sweeps **in phase** (§ 10.3).
7. The sponsored strip advances every 6 s over 450 ms, restarts its dwell on a
   manual swipe, jumps rather than reverses on wrap, and stands still under
   reduced motion.
8. Numbers roll from 0 over 520 ms on first paint (260 ms for the plan-editor
   total) and re-roll from their current value on change.
9. No `Hero`, no marquee, no scroll-linked animation is invented that the Dart
   does not have (§ 1.5).

---

## Open questions

Things that could not be settled from the source read, listed rather than asserted.

1. **`MaterialPageRoute` transition durations.** `AppPageRoute` declares
   `transitionDuration: 340 ms` / `reverseTransitionDuration: 260 ms`
   (`motion.dart:81-82`), but `AppPageRoute` has **zero call sites**. The 71
   real navigations use `MaterialPageRoute`, whose durations come from Flutter's
   own `MaterialRouteTransitionMixin`, not from `AppMotion`;
   `AppPageTransitionsBuilder` only supplies the *shape* of the transition, not
   its duration. The Flutter version this app was built against
   (`sdk: '>=2.19.0-146.2.beta <3.0.0'`, i.e. Flutter ≈ 3.7) was not available
   to inspect — the SDK on this machine is 3.47.2. **The 340/260 ms figures
   above are the values the app's own route class declares, and are what a web
   rebuild should use; whether the shipped Android build actually runs at those
   figures or at Flutter's `MaterialPageRoute` defaults was not verified.**
2. **`NavigationBar` indicator animation.** The SDK on disk gives 500 ms with
   `Curves.easeInOutCubicEmphasized` (`navigation_bar.dart:308`, `:974`). The
   Flutter version this app shipped with may differ. Since `indicatorColor` is
   `Colors.white.withValues(alpha: 0.6)` on a white bar, the pill is close to
   invisible anyway and the visible cue is `_LiftedIcon`; the web build can
   safely omit the pill.
3. **`Colors.grey.shade50` / `.shade300` / `Colors.red.shade50` / `.shade300` /
   `.shade700` exact hex.** Referenced by the OTP cell and auth field
   `AnimatedContainer`s. These are Material palette constants
   (`#FAFAFA`, `#E0E0E0`, `#FFEBEE`, `#E57373`, `#D32F2F` in the standard
   Material palette) but were not read out of the SDK during this pass.
4. **Whether the shipped Android build sees `TargetPlatform.android`.** The
   transition is registered per-platform (`main.dart:217-222`); no override of
   `ThemeData.platform` was found, so it should. Not exercised at runtime here.
5. **`flutter_styled_toast` reduced-motion behaviour.** The package has no
   reduced-motion handling that was found; toasts presumably animate regardless.
   Not verified against the running app.
6. **Exact composited colour of the skeleton base.** `rgba(187, 222, 192, 0.45)`
   over the surface it sits on. On the app's white pages that resolves to about
   `#E0F0E3`; on a tinted card it will differ. The web should keep the
   translucent value rather than baking the composite.
7. **`_MessageSkeleton` bubble alignment under RTL.** `_sides[i] == true` maps to
   `AlignmentDirectional.centerEnd`, which in RTL is the **left**. The mapping
   above says "end"; whether the intent was "the user's own messages" (which
   render at `centerEnd` elsewhere in that file) was not confirmed from the
   surrounding code.
8. **Reverse duration of the splash exit route.** Declared
   `Duration.zero` (`splash_page.dart:228`), but the route is a
   `pushReplacement` on the launch route and can never be popped, so this was not
   observed.
