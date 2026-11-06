# App shell, splash, routing and version gate

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter source at `mobile-app/` (build `1.2.2+24`,
`pubspec.yaml:20`). Every statement below is taken from code that was read in
full; anything unverified is listed in §11 (open questions) rather than
asserted.

Files this area is made of:

| File | Role |
|---|---|
| `mobile-app/lib/main.dart` | bootstrap, providers, theme, locale, route table, `restartApp` |
| `mobile-app/lib/ui/pages/splash_page.dart` | branded splash, destination choice, launch-push hand-off |
| `mobile-app/lib/ui/pages/home_page.dart` | the shell: bottom nav + `IndexedStack` |
| `mobile-app/lib/ui/pages/browse_page.dart` | "الخدمات" tab |
| `mobile-app/lib/ui/pages/update_required_page.dart` | the version wall |
| `mobile-app/lib/data/web_services/users_firestore/app_version_gate.dart` | the gate decision |
| `mobile-app/lib/styles/app_theme.dart`, `my_style.dart`, `motion.dart` | design tokens, page transitions |
| `mobile-app/lib/ui/widgets/home/animations.dart`, `home_style.dart`, `home_dialogs.dart` | shared motion + shell dialogs |
| `mobile-app/lib/logic/push/push_service.dart` | deep links from notifications |
| `mobile-app/lib/data/web_services/users_firestore/session.dart` | Firebase session / re-auth migration |

---

## 1. Screens and entry points

### 1.1 The route table

`MaterialApp` has **no `routes:` map and no `home:`**. Everything goes through
`onGenerateRoute` (`main.dart:224`, function at `main.dart:231-257`):

| Route name | Builds | Notes |
|---|---|---|
| `'/'` | `UpdateRequiredPage(status: appVersionStatus)` **if** `appVersionStatus.mustUpdate`, otherwise `SplashPage()` | the initial route; `main.dart:233-245` |
| `'customer_login_page'` | `CustomerLoginPage()` | customer ("طالب خدمة") registration form |
| `'constructor_login_page'` | `ConstructorLoginPage()` | contractor ("مقدم خدمة") registration form |
| anything else | `WelcomePage()` | catch-all default, `main.dart:254-255` |

All four are `MaterialPageRoute`s, so they pick up the app-wide page
transition (§7.4). Only two named pushes exist in the whole app —
`Navigator.pushNamed('constructor_login_page')` and
`Navigator.pushNamed('customer_login_page')`, both from the account-type sheet
on the welcome screen (`welcome_screen.dart:382`, `:392`). Everything else is
pushed with an inline `MaterialPageRoute` builder. There is **no URL/deep-link
router**: no `<intent-filter>` for `VIEW`/`https` in
`android/app/src/main/AndroidManifest.xml`, no `CFBundleURLTypes` and no
associated-domains entitlement in `ios/Runner/`. The only deep links are FCM
payloads (§1.4).

### 1.2 Screens owned by this area

1. **Native launch screen** — `flutter_native_splash`, ground `#0D854D`,
   `assets/images/splash.png` drawn 160 logical px square, centred
   (`pubspec.yaml:90-98`). Not a Flutter route; it is torn down when Flutter
   paints frame 0.
2. **`SplashPage`** (`splash_page.dart:64`) — the first Flutter route on every
   launch, signed in or not. Reproduces the launch image at frame 0 and
   animates for 1850 ms, then `pushReplacement`s the destination.
3. **`UpdateRequiredPage`** (`update_required_page.dart:14`) — a dead end with
   no back affordance, shown *instead of* the splash when the gate blocks.
4. **`WelcomePage`** (`welcome_screen.dart:23`) — phone sign-in, "الدخول
   كزائر" guest entry, and the account-type sheet leading to the two
   registration routes.
5. **`HomePage`** (`home_page.dart:31`) — the shell. A `Scaffold` with a
   Material 3 `NavigationBar` and an `IndexedStack` body. Takes one required
   parameter, `phone` (the literal string `'guest'` for guests).
6. **`BrowsePage`** (`browse_page.dart:25`) — the "الخدمات" tab: 80 trade
   categories with a search box and a grid/list switch, plus three shortcut
   cards.

Tabs hosted by the shell but specified elsewhere: `HomeFeedView`
(`ui/widgets/home/home_feed.dart`), `MyRequestsPage`, `ChatsPage`,
`ProfilePage`, `AdminHubPage`.

### 1.3 Ways into the shell

| Entry | Code | Result |
|---|---|---|
| Cold launch, stored phone present | `splash_page.dart:230` | `HomePage(phone: userPhone!)` |
| Cold launch, no stored phone | `splash_page.dart:230` | `WelcomePage()` |
| Guest button | `welcome_screen.dart:323-330` | sets `isGuestUser = true`, `pushReplacement` → `HomePage(phone: 'guest')` |
| OTP success | `otp_page.dart:266-272` (`_goHome`) | `pushAndRemoveUntil(HomePage(phone: widget.phone), (r) => false)` after writing `SharedPreferences['phone']` (`otp_page.dart:345`) |
| Sign-out / delete account / guest→sign-in | `main.dart:282-288` (`restartApp`) | `Phoenix.rebirth` + `pushNamedAndRemoveUntil('/')` → back through the gate and the splash |

### 1.4 Deep-link entry points (push notifications only)

`PushService` (`push_service.dart:50`) owns `MaterialApp.navigatorKey`
(`main.dart:170`), so a tap can navigate with no screen of ours mounted. Three
delivery paths:

* **App launched by the tap** — `FirebaseMessaging.getInitialMessage()` is read
  during `initialize()` *before* `runApp` and parked in `_launchMessage`
  (`push_service.dart:145-149`). `SplashPage._leave` spends it exactly once,
  `AppMotion.slow` (340 ms) after the destination route is pushed
  (`splash_page.dart:244-247` → `PushService.routeLaunchTap(phone: userPhone)`).
  A `null`/empty phone discards it (`push_service.dart:166`).
* **App backgrounded** — `FirebaseMessaging.onMessageOpenedApp` →
  `_handleTap` (`push_service.dart:132-135`).
* **App foregrounded** — `onMessage` → `_handleForeground`
  (`push_service.dart:127-131`): calls the optional `onForegroundMessage` hook,
  returns early on iOS (the OS draws its own banner,
  `push_service.dart:106`), honours `NotificationPrefs.allows(type)`
  (`:311`), refuses to draw anything when `AppVersionGate.current.mustUpdate`
  (`:324`), then shows the in-app `PushBanner` whose tap calls `_handleTap`.

`_handleTap` routing table (`push_service.dart:344-386`), reading
`message.data`:

| `data['targetType']` | Extra data read | Destination |
|---|---|---|
| `'chat'` with non-empty `targetId` | `senderPhone`, `senderName` | `ChatRoomPage(chatId: targetId, myPhone: _phone, otherPhone: senderPhone, otherName: senderName or senderPhone)`; falls back to the inbox if either phone is empty |
| `'report'` | `reportedPhone` | one document read via `NotificationsCubit.loadTargetWorker(phone)` → `EachWorkerPage`, or the inbox if the account is gone (`:400-417`) |
| anything else, or empty | — | `openNotificationsPage(context)` — a `MaterialPageRoute` named `'notifications'` that is a **no-op if the inbox is already the top route** (`notifications_bell.dart:126-142`) |

Other `targetType` values that exist in documents and are resolved *inside* the
inbox rather than here: `worker`, `good`, `request`, `sponsoredAd`
(`data/models/notification_model.dart:117-141`). `good` and `request` ids are
`'{ownerPhone}/{date}'`.

---

## 2. User journeys

### Journey 1 — cold launch bootstrap (`main.dart:38-141`)

Strictly ordered; each step `await`s unless stated:

1. `isGuestUser = false` (module global, `main.dart:39`).
2. `WidgetsFlutterBinding.ensureInitialized()`.
3. `Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform)` —
   project `mokawlon-2c4da`, sender `381966654879`, bucket
   `mokawlon-2c4da.appspot.com` (`firebase_options.dart`).
4. `FirebaseFirestore.instance.settings = Settings(persistenceEnabled: true,
   cacheSizeBytes: CACHE_SIZE_UNLIMITED)` (`main.dart:53-56`). Reads are the
   product's main running cost; the cache is deliberately uncapped.
5. **Version gate**: `appVersionStatus = AppVersionGate.current =
   await AppVersionGate.check()` (`main.dart:69`). One Firestore document read
   with a 5 s timeout; every failure path returns "ok" (§5.1, §4.1).
6. `setUserPhone()` (`main.dart:295-316`): reads
   `SharedPreferences['phone']` into the global `userPhone`; if
   `Session.migrationRequired` (hard-coded `true`, `session.dart:143`) **and**
   `Session.needsReauth(userPhone)` (stored phone non-empty, not `'guest'`, and
   `FirebaseAuth.instance.currentUser == null`) it deletes the stored phone and
   leaves `userPhone == null` — a forced one-time re-login.
7. Device-local stores, all awaited **before the first frame** because feeds
   filter synchronously while scrolling:
   `BlockedUsers.instance.load()` → `SavedContractors` → `SavedGoods` →
   `SavedRequests` → `NotificationPrefs` → `BidDefaults` → `Ideabooks`
   (`main.dart:76-93`). All are `SharedPreferences` reads and none throws.
8. If `userPhone != null`, five **un-awaited** server merges are kicked off:
   `BlockedUsers`, `SavedContractors`, `SavedGoods`, `SavedRequests`,
   `Ideabooks` `.syncFromServer(userPhone!)` (`main.dart:94-102`).
9. `PushService.instance.initialize()` with a **5 second timeout**
   (`main.dart:127-136`). The timeout is load-bearing: on iOS 26 with
   `firebase_messaging 14.7.10` `getInitialMessage()` can never complete, and
   the app hung on the launch image forever (comment at `main.dart:111-126`).
   A timeout only forfeits routing a launch tap.
10. `runApp(Phoenix(child: const MyApp()))`.

`MyApp.build` (`main.dart:147-228`): `ScreenUtilInit(designSize: Size(400,
800))` → `MultiBlocProvider` (§3.2) → `MaterialApp` with `navigatorKey`,
`title: 'مقاولون'`, `locale: Locale('ar')`, the three global localization
delegates, the theme (§7.5) and `onGenerateRoute`.

Initial route is `'/'`.

### Journey 2 — splash to destination (`splash_page.dart`)

1. Frame 0 is pixel-identical to the native launch screen: `Scaffold`
   background `#0D854D`, artwork rebuilt from two transparent halves
   (`splash_mark.png`, `splash_wordmark.png`) placed inside a 160×160 box at
   the measured fractions (`splash_page.dart:88-89`). Every animated quantity
   starts at its identity value.
2. `didChangeDependencies` runs once (`_started` guard, `:169-190`):
   * **Reduced motion** (`MediaQuery.disableAnimationsOf` true): the timeline
     is jumped to `value = 1` — the *finished* composition, not a bare logo —
     and `_leave` is scheduled after `_reducedDwell` = **700 ms**.
   * Otherwise: `_pulse.repeat()` (2400 ms free-running), a status listener is
     attached, `_timeline.forward()` over `_dwell` = **1850 ms**.
3. Tapping anywhere calls `_skip` (`:208-212`): if the timeline is still
   animating, its duration is replaced with **220 ms** and `forward()` is
   called again, so the composition still lands where the next frame expects
   it. A status listener is used instead of `forward().whenComplete` precisely
   because restarting the controller cancels the previous `TickerFuture`
   (comment at `:184-187`).
4. On `AnimationStatus.completed` → `_leave` (`:214-248`):
   * returns if already leaving or unmounted;
   * **returns if `ModalRoute.of(context)?.isCurrent != true`** — something
     else (a notification tap) is already on top and `pushReplacement` would
     destroy it;
   * `Navigator.pushReplacement` of a `PageRouteBuilder` with
     `transitionDuration: AppMotion.slow` (340 ms), `reverseTransitionDuration:
     Duration.zero`, a plain `FadeTransition` (deliberately *not* the app's
     shared-axis slide);
   * page = `userPhone == null ? WelcomePage() : HomePage(phone: userPhone!)`;
   * 340 ms later, `PushService.routeLaunchTap(phone: userPhone)`.

### Journey 3 — the version wall

1. `main()` has already stored the verdict. Route `'/'` checks
   `appVersionStatus.mustUpdate` (`main.dart:236`) and returns
   `UpdateRequiredPage` instead of the splash. There is no back button, no
   `AppBar` and nothing else on the route stack.
2. The page is wrapped in `Directionality(rtl)` (it predates the app-level
   locale) on `AppTheme.surface` (white). Icon
   `Icons.system_update_alt_rounded` 72.r in `AppTheme.accent`, then the two
   Arabic paragraphs (§6.1).
3. If `status.updateUrl != null` a full-width `ElevatedButton` "تحديث الآن"
   calls `openExternalUri(context, Uri.parse(url), failureMessage: 'تعذر فتح
   المتجر، برجاء التحديث يدويا')` (`shared.dart:23-37`) — `launchUrl(…,
   LaunchMode.externalApplication)` with no `canLaunchUrl` pre-check, and a red
   toast on failure.
4. If `updateUrl` is null the button is replaced with plain text "برجاء تحديث
   التطبيق من المتجر" — no dead button.
5. While the wall is up, a **foreground** push is dropped rather than banner'd
   (`push_service.dart:324`), and `routeLaunchTap` can never fire because the
   splash is never built.

### Journey 4 — guest entry

1. "الدخول كزائر" on the welcome screen sets the module global
   `isGuestUser = true` and `pushReplacement`es `HomePage(phone: 'guest')`
   (`welcome_screen.dart:323-330`). Nothing is written to
   `SharedPreferences`, so a relaunch returns to the welcome screen.
2. In the shell: `SponsoredCubit.bind('')` (the supported guest form) but
   `loadStrip()` still runs — a guest sees sponsored ads and can open one;
   `NotificationsCubit.start` and `PushService.bind` are **skipped**
   (`home_page.dart:80-90`).
3. The bar loses the "الطلبات" and "المحادثات" destinations (§2.5), `isAdmin`
   is forced false (`home_page.dart:141`), and the publish action shows a toast
   instead of the composer (`:251-253`).
4. `HomeFeedView.onBrowseRequests` re-targets the services tab for a guest
   (`home_page.dart:163-165`).

### Journey 5 — the bottom bar

`tabs` is a **computed getter** (`home_page.dart:150-228`), rebuilt on every
`build`, so its shape follows `isGuestUser`, `isAdmin` and (for labels only)
`isCustomer`. Content destinations first, then the publish action spliced at
`content.length ~/ 2`.

Resulting destination order and indices:

| Audience | Destinations (index → id/label) |
|---|---|
| Guest (3 content) | 0 `home` الرئيسية · 1 **`publish` أعلن** · 2 `services` الخدمات · 3 `profile` حسابي |
| Signed-in, not a moderator (5 content) | 0 `home` · 1 `services` · 2 **`publish`** · 3 `requests` (طلباتي if customer, else الطلبات) · 4 `chats` المحادثات · 5 `profile` |
| Moderator (6 content) | 0 `home` · 1 `services` · 2 `requests` · 3 **`publish`** · 4 `chats` · 5 `profile` · 6 `admin` الإدارة |

Icons: home `home_outlined`/`home`; services `grid_view_outlined`/
`grid_view_rounded`; requests `assignment_outlined`/`assignment`; chats
`chat_bubble_outline`/`chat_bubble`; profile `person_outline`/`person`; admin
`shield_outlined`/`shield`; publish `campaign_outlined` drawn always-filled in
a 34.r green disc (`_ActionIcon`, `home_page.dart:457-474`).

`selectTab(index)` (`:272-292`):
1. out-of-range → return;
2. if the destination carries `onSelected` (only `publish`), run it and **leave
   the selection where it was**;
3. otherwise `setState`: `currentIndex = index`, `visitedTabs.add(index)`;
4. if the index actually changed and motion is not reduced,
   `tabFade.forward(from: 0.35)`.

The body is `IndexedStack(index: currentIndex, children: …)`
(`home_page.dart:344-359`): a destination with no builder renders
`SizedBox.shrink()` (keeps indices aligned), and an unvisited tab renders
`SizedBox.shrink()` too — **tabs are built lazily on first visit and then kept
alive forever**, so scroll position and loaded pages survive tab switches and
launch does not fire every page's queries.

Cross-tab navigation helpers: `indexOf(_TabId)` returns `0` when the id is
absent (`:237-240`, deliberately falling back to home rather than throwing);
`profileTabIndex`; `openRequestService()` bumps `requestServiceSignal` then
selects the profile tab, which opens the "طلب خدمة" sheet from
`ProfilePage.didUpdateWidget` (`profile_page.dart:78-97`).

### Journey 6 — publish ("أعلن")

`openPublishAd` (`home_page.dart:250-270`):
1. guest → red toast "سجّل الدخول أولًا حتى تتمكن من نشر إعلان", return;
2. `usersCubit.currentUserModel == null` (profile still loading) → red toast
   "جارٍ تحميل بياناتك، حاول بعد لحظة", return;
3. otherwise `Navigator.push(MaterialPageRoute<bool>(… SponsoredAdFormPage(user:
   me, cubit: usersCubit)))` — a pushed route, never a tab, because publishing
   is something you finish and come back from.

### Journey 7 — Android back / exit

`PopScope(canPop: false, onPopInvokedWithResult: …)` wraps the shell
(`home_page.dart:311-323`):
1. if `currentIndex != 0` → `selectTab(0)` (back goes home first);
2. else `showExitConfirmSheet(context)` — a modal bottom sheet, white, 20.r top
   corners, `200.h + bottom inset` tall, title "هل تود بالفعل الخروج ؟" and two
   green buttons "نعم" / "لا" (`showExitConfirmSheet`, `home_dialogs.dart`); dismissing it
   returns `false`;
3. `true` → `SystemNavigator.pop()` (quits the app).

### Journey 8 — identity changes (`restartApp`)

Called from sign-out (`profile_page.dart:855`), account deletion (`:906`) and
the guest "تسجيل الدخول" chip (`home_header.dart:185-187`).

1. The caller **must** clear the in-memory globals first —
   `userPhone = null; isGuestUser = false;` — because `Phoenix.rebirth` does
   not re-run `main()` and the route table reads `userPhone`
   (`profile_page.dart:846-852`).
2. `restartApp` (`main.dart:282-288`): `Phoenix.rebirth(context)` rebuilds the
   widget tree (fresh `MultiBlocProvider` ⇒ fresh cubits ⇒ the previous user's
   data leaves memory), then in a **post-frame callback**
   `PushService.instance.navigatorKey.currentState?.pushNamedAndRemoveUntil('/',
   (route) => false)`.
3. The navigator reset is not optional: `navigatorKey` is a `GlobalKey` owned
   by a singleton that outlives the rebirth, so the rebuilt `MaterialApp`
   *adopts the same Navigator with its entire stack intact*. Without step 2 the
   user stayed on `HomePage` while everything under it was swapped — it read as
   the app freezing on sign-out (`main.dart:259-281`).
4. Sign-out order (`profile_page.dart:829-856`): `PushService.unbind()` (delete
   this device's token) → `Session.signOut()` (end the Firebase session) →
   `SharedPreferences.remove('phone')` → clear globals → `restartApp`.
5. Delete-account order (`:858-906`): confirm dialog →
   `PushService.unbind()` → `FunctionsApi().deleteAccount()` (§5.2) →
   `Session.signOut()` → remove `'phone'` → clear globals → `restartApp`. A
   thrown callable shows "تعذر حذف الحساب, برجاء المحاولة مرة أخرى" and stops.

### Journey 9 — the "الخدمات" tab (`browse_page.dart`)

1. `initState` → `_restoreView()`: `SharedPreferences.getBool('services_view_is_grid')`;
   `null` or unmounted → keep the default `_isGrid = true` (`:51-58`).
2. Body is a `CustomScrollView` with `AlwaysScrollableScrollPhysics` inside
   `SafeArea(bottom: false)` on `AppTheme.surface`, slivers in order:
   shortcuts → search field → header → (empty | grid | list) → 24.h spacer.
3. Shortcuts (`:115-156`): a full-width green `_GalleryBanner` ("معرض الأفكار"
   / "تصفح أعمالا منفذة، احفظ ما يعجبك، واطلب مثله") pushing `IdeaGalleryPage`,
   then a row of two white cards — "الأفضل تَقْيِيمَا" → `WorkersByRatingPage`,
   "معرض المنتجات" → `GoodsPage`.
4. Search: a `TextField` (RTL, `textInputAction: search`) whose `onChanged`
   sets `_query`. Results = `jobs` folded through `normalizeArabic` on both
   sides and matched with `contains` (`:76-84`); an empty query returns the
   whole list unfiltered. The clear button (shown only when `_query` is
   non-empty) clears the controller, resets `_query` and unfocuses.
5. Header shows a 4.w × 20.h green rule, "الخدمات", and — only while the
   trimmed query is non-empty — "`$count` نتيجة", then the two-segment view
   toggle. `_setView(grid)` no-ops when unchanged, else `setState` then
   persists the bool.
6. Empty result → `FadeSlideIn` with `Icons.search_off` 44.r and "لا توجد خدمة
   بهذا الاسم".
7. Grid: `SliverGrid`, 2 columns, `mainAxisSpacing 12.h`, `crossAxisSpacing
   12.w`, `childAspectRatio 1.45`, each tile a `PressableCard(scale: 0.95)`
   wrapped in `EntranceAnimation(index: idx, horizontal: false)`. List: one row
   per trade, 8.h gap, same entrance animation.
8. Every tile/row pushes `WorkersPage(job: results[idx])` through `_push`,
   which re-provides the existing `UsersCubit` into the new route
   (`:67-74`) — the cubit is app-scoped, but the pushed route is rebuilt under
   the same provider explicitly.

### Journey 10 — profile load

`HomePage.loadCurrentUserData()` (`home_page.dart:100-126`), fired from
`initState` and not awaited:

1. up to **2 attempts** of `usersCubit.getCurrentUserData(widget.phone)` with a
   2-second pause between them; still failing → return quietly (the profile tab
   then shows its own retry card, `profile_page.dart:_ProfileLoadingCard`);
2. success → `setState(() {})` so the bar's labels (`طلباتي` vs `الطلبات`) and
   `MyRequestsPage(onlyMine:)` re-evaluate;
3. what followed was the commission pledge, «معاهدة مقاولون» (§6.4). Removed
   from the app (owner, 24 Oct 2026; P-3 f496bf8a): the النفاذ introduction now
   follows the profile load directly. Not to be ported.

### Journey 11 — signing in from inside the shell

`ProfilePage`'s last tile is "تسجيل الدخول" for a guest and "تسجيل الخروج"
otherwise; both call `_signOut` (`profile_page.dart:469-473`). For a guest
that is exactly the same code path — clear globals, restart, land on
`WelcomePage`. The home header's `_SignInChip` does the same without touching
`SharedPreferences` (`home_header.dart:178-190`).

---

## 3. State model

### 3.1 Module-level mutable globals (`main.dart`)

| Global | Declared | Written by | Read by |
|---|---|---|---|
| `bool isGuestUser` | `:36` | `main()` (`false`), welcome guest button (`true`), sign-out/delete/sign-in chip (`false`) | ~20 screens for capability checks |
| `String? userPhone` | `:290` | **only** `setUserPhone()` inside `main()`, and the three "clear before restart" sites | route table, splash destination, moderator checks, `ownerPhone` for the local stores |
| `AppVersionStatus appVersionStatus` | `:293` | `main()` | route `'/'` |
| `AppVersionGate.current` | `app_version_gate.dart` | `main()` | `PushService._handleForeground` |

These are plain globals, not provider state; they survive `Phoenix.rebirth`,
which is why every restart path clears them by hand.

### 3.2 Bloc providers (app-wide, `main.dart:151-164`)

`AuthCubit`, `UsersCubit`, `ChatCubit`, `NotificationsCubit`, `SponsoredCubit`
— all created fresh per `MyApp` build, i.e. per rebirth. They sit **above**
`MaterialApp`, so `PushService.navigatorKey.currentContext` (which is inside
`MaterialApp`) can still `context.read` them from outside any screen
(`push_service.dart:349-352`). `SponsoredCubit` is app-wide deliberately: the
home strip, the publish sheet and the admin panel all read it.

### 3.3 `SplashPage` state (`splash_page.dart:114-166`)

| Field | Meaning | Transitions |
|---|---|---|
| `_timeline` | `AnimationController(duration: 1850 ms)` | `forward()` on first `didChangeDependencies`; `value = 1` under reduced motion; duration→220 ms + `forward()` on tap |
| `_pulse` | `AnimationController(duration: 2400 ms)`, `repeat()` | never stopped until `dispose` |
| `_leaving` | one-shot navigation guard | `false` → `true` inside `_leave` |
| `_started` | first-build guard | `false` → `true` |

Derived animations, all `CurvedAnimation`s over `_timeline` (§7.1).

### 3.4 `HomePage` state (`home_page.dart:40-61`)

| Field | Initial | Changes |
|---|---|---|
| `currentIndex` | `0` | `selectTab` |
| `visitedTabs` | `{0}` | grows in `selectTab`, never shrinks |
| `requestServiceSignal` | `0` | `openRequestService()` increments; passed down to `ProfilePage` |
| `tabFade` | `AnimationController(duration: 260 ms, value: 1)` | `forward(from: 0.35)` on a real tab change |
| `usersCubit` | `BlocProvider.of<UsersCubit>(context)` in `initState` | — |

Derived: `isCustomer = currentUserModel?.wasCustomer ?? false`;
`isAdmin = !isGuestUser && Moderators.contains(widget.phone)`; `tabs`;
`profileTabIndex`.

### 3.5 `BrowsePage` state

`_search` (`TextEditingController`), `_query` (string), `_isGrid` (bool,
persisted under `services_view_is_grid`). No cubit, no network.

### 3.6 `UsersCubit` states seen by the shell (`logic/users_cubit/users_states.dart`)

`UserStates` is the base; the shell's launch calls emit:

* `UserInitialStates` — initial;
* `UserDataStates(userModel)` — after `getCurrentUserData`;
* `UserGoodsStates(goods, completed, error?)`;
* `WorkersByRatingStates(workersByRating, completed, error?)`;
* `CustomersAskedServices(askedServices, completed, {error, filter,
  statusUpdatingDate, statusError})`;
* `IdeasStates(ideas, completed, {error, trade, city})`.

Every paginated state mixes in `PaginationErrorState`: `completed == true` with
`error != null` means *failure*, not end-of-data (`users_states.dart:20-33`).
Errors carry a `FirebaseException.code` (`permission-denied`, `unavailable`,
`unauthenticated`, …) or the exception text
(`user_cubit.dart:_describeError`).

Cubit-internal caching that the shell depends on: a 5-minute TTL per cache key
(`UsersCubit.cacheTtl`, `user_cubit.dart:92`), an in-flight completer per list
*family* so concurrent callers wait rather than duplicate a query
(`:141-162`), and `_completedByKey`/`_loadedAt` maps. A failed load removes its
`_loadedAt` entry so the next attempt goes to the network.

`SponsoredCubit` emits `SponsoredStripState(ads, loading?, error?)`, derived
from `_stripRaw` filtered by `ad.isLive` and the block list, capped at 6
(`sponsored_cubit.dart:141-149`).

`NotificationsCubit.start(phone)` opens the unread-badge stream and is
idempotent for the same phone (`notifications_cubit.dart:117-143`); `stop()`
cancels it and clears every cached document.

### 3.7 Device-local singletons loaded before the first frame

| Singleton | `SharedPreferences` key | Server mirror |
|---|---|---|
| `BlockedUsers` | `blockedPhones` (string list) | `users/{phone}/blocked/*` (doc id = blocked phone) |
| `SavedContractors` | `savedContractors` | `users/{phone}/saved/*` |
| `SavedGoods` | `savedGoods` (ids `ownerPhone\|date`) | `users/{phone}/savedGoods/*` |
| `SavedRequests` | `savedRequests` (ids `ownerPhone\|date`) | `users/{phone}/savedRequests/*` |
| `Ideabooks` | `ideabooks` | `users/{phone}/ideabooks/*` |
| `NotificationPrefs` | `mutedNotificationChannels` | none (device-local by design) |
| `BidDefaults` | `bidDefaultMessage`, `bidDefaultValidDays`, `bidDefaultMaterials` | none |

Merge semantics: the saved-id stores and the block list **union** local and
remote (a local block made offline must not be undone); `Ideabooks` unions by
book id with newer `updatedAt` winning (`ideabooks_store.dart:105-134`).
Other bootstrap-relevant flags: `phone` (identity), `services_view_is_grid`
(browse view). `showAgain` was the commission pledge's (§6.4): a device keeps it
where it was written, and nothing reads it.

---

## 4. Firestore reads and writes

Everything the shell itself triggers. Page size for `UsersFirestore` is **15**
(`users_firestore.dart:88`); pagination is cursor-based
(`startAfterDocument(lastDoc)`), a short page marks the cursor exhausted, and
there is deliberately **no `count()` aggregation** (`:134-165`).

### 4.1 Version gate (before anything else)

```
get  config/appVersion            // .timeout(5s) — the Firestore build
GET  /api/v1/config/app-version   // .timeout(5s) — the app's API build (S1, unsigned; P-4)
```
Fields read: `minBuildAndroid` | `minBuildIos` (int, or a string that parses),
`updateUrlAndroid` | `updateUrlIos`, falling back to `updateUrl` (the field
constants and `AppVersionGate.decide`; S1 serves the same keys). Read-only; the
client never writes here.

### 4.2 Bootstrap merges (only when `userPhone != null`, un-awaited)

```
get  users/{phone}/blocked                         // all docs, ids only
get  users/{phone}/saved         .limit(200)       // ids only
get  users/{phone}/savedGoods    .limit(200)
get  users/{phone}/savedRequests .limit(200)
get  users/{phone}/ideabooks                       // full docs
```
(`moderation_firestore.dart:78-83`, `favourites_firestore.dart:39-44`,
`ideabooks_firestore.dart:26-48`.)

### 4.3 `HomePage.initState` (`home_page.dart:63-92`)

```
get  users/{phone}                                        // getCurrentUserData, ×2 attempts

// paginateAllGoods()  -> cursorKey 'goods|null|null'
collectionGroup('goods').orderBy('date', desc).limit(15)

// paginateAllAskedServices()  -> filter = AskedServiceFilter.open (default)
collectionGroup('askedServices').orderBy('date', desc).limit(15)
   // repeated up to 4 rounds until >= 7 rows survive the client-side
   // isOpen / blocked-author filters   (user_cubit.dart:605-700)

// paginateAllWorkersByRatings(true)  -> reset:true, bypasses the 5-min TTL
users.where('wasCustomer', ==, false).orderBy('ratingScore', desc).limit(15)

// paginateIdeas(minPhotos: 3)  -> cursorKey 'ideas|null|null'
users.where('wasCustomer', ==, false).orderBy('date', desc).limit(15)
   // repeated up to 5 rounds until >= 3 photos are collected from the
   // contractors' `projects` arrays   (user_cubit.dart:419-576)

// SponsoredCubit.loadStrip()
sponsoredAds.where('status', ==, 'approved').orderBy('date', desc).limit(15)
   // 15 read, at most 6 rendered: expiry/pause cannot be expressed in the
   // query because `date` owns the single range slot
   // (sponsored_ads_firestore.dart:111-134, sponsored_cubit.dart:159-200)
```

For a signed-in user, additionally:

```
// NotificationsCubit.start(phone)  -> a live listener, not a one-shot read
users/{phone}/notifications.where('read', ==, false).limit(20).snapshots()
   // count + capped flag; the badge shows "20+" at the cap
   // (notifications_firestore.dart:174-188)

// PushService.bind(phone) -> _syncToken()
set  users/{phone}/fcmTokens/{token-with-'/'->'_'}   merge:true
     { token: <fcm token>, platform: 'android'|'ios'|'web'|<os>,
       updatedAt: serverTimestamp() }
   // skipped entirely when the token is unchanged (push_service.dart:252-271)
```

### 4.4 Writes on the way out

```
delete users/{phone}/fcmTokens/{tokenId}      // PushService.unbind()
```
Nothing else in this area writes to Firestore. Account deletion is a callable
(§5.2), not a client walk.

### 4.5 Pagination cursors

Cursors live in `UsersFirestore._cursors`, keyed per filter combination, and
are **instance state on the cubit's `UsersFirestore`**, i.e. they die with the
cubit (and therefore with a `Phoenix.rebirth`). Keys used at launch:
`'goods|null|null'`, `'askedServices'` (shared by all three filters),
`'workers|rating|null|null'`, `'ideas|null|null'`. The sponsored strip pages by
`DocumentSnapshot startAfter` inside `SponsoredAdsFirestore`.

---

## 5. Cloud Function calls

### 5.1 None from the shell

The gate, the splash, the bar and the browse tab call **no** callables. The
gate is a plain Firestore read (§4.1) precisely so that an app too old to
satisfy the rules can still learn that it is too old.

### 5.2 `deleteAccount` (reached from the profile tab, ends in `restartApp`)

`FunctionsApi` (`data/web_services/functions_api.dart`), region pinned to
`us-central1` (`:12`).

* Request: `httpsCallable('deleteAccount', timeout: 2 minutes).call()` with
  **no payload** — the server reads the caller's uid.
* Response: `{done: bool, deleted: <n>}`; the callable is resumable and stops
  early rather than timing out.
* Client behaviour: loop up to **25 rounds** until `data['done'] == true`;
  after 25 rounds throw `StateError('deleteAccount never finished after 25
  rounds')` (`:32-44`).
* Failure handling in the shell path: any throw → red toast "تعذر حذف الحساب,
  برجاء المحاولة مرة أخرى", `isDeletingAccount = false`, no restart
  (`profile_page.dart:884-891`).

### 5.3 Push delivery is server-side

The client never posts to FCM. Notifications are produced by
`onNotificationCreated` (from `users/{phone}/notifications` documents) and
`onChatMessageCreated`; the client's only half of the contract is keeping a
token on file (`push_service.dart:46-49`). A legacy FCM server key that used to
be compiled into the APK has been removed and must be assumed public
(`data.dart`, comment above `Moderators`).

---

## 6. Validation rules and error states

### 6.1 `UpdateRequiredPage` (`update_required_page.dart:39-93`)

| Element | Exact string | Style |
|---|---|---|
| Title | `يلزم تحديث التطبيق` | 22.r bold, `Colors.black87` |
| Body | `هذه النسخة لم تعد مدعومة. حدّث التطبيق للمتابعة — بياناتك ومشاريعك كما هي ولن يضيع منها شيء.` | 15.r, line-height 1.7, `black54` |
| Button (only with a URL) | `تحديث الآن` | white 16.r bold on `AppTheme.accent`, radius 12.r, vertical padding 14.h |
| No-URL fallback | `برجاء تحديث التطبيق من المتجر` | 15.r `black45` |
| Launch failure toast | `تعذر فتح المتجر، برجاء التحديث يدويا` | red `showAlertToast` |

### 6.2 Gate decision rules (`AppVersionGate.decide`, the same on both builds, pinned by `test/app_version_gate_test.dart`)

Blocks **only** on an unambiguous instruction; everything else fails open:

* unreadable/absent `PackageInfo.buildNumber`, or `build <= 0` → ok;
* missing document, missing `data`, empty map → ok;
* minimum `null`, `0`, negative, non-numeric string, wrong type → ok;
* minimum written for the *other* platform only → ok;
* minimum stored as a **string** ("25") → parsed and enforced;
* `build >= minimum` → ok; `build < minimum` → `mustUpdate` with
  `currentBuild`, `minimumBuild`, and `updateUrl` chosen per platform with
  `updateUrl` as legacy fallback; empty or non-string URL → `null`;
* any exception, including the 5 s timeout → ok, logged as
  `AppVersionGate: check failed, letting the app through: …`.

### 6.3 Shell guards (`home_page.dart`)

| Condition | Message (red toast, 4 s, top, 20.w side margin) |
|---|---|
| Guest taps أعلن | `سجّل الدخول أولًا حتى تتمكن من نشر إعلان` |
| Profile not loaded yet, taps أعلن | `جارٍ تحميل بياناتك، حاول بعد لحظة` |

Profile-load failure has no toast in the shell; it surfaces on the حسابي tab
("جاري تحميل حسابك…" plus a retry, `profile_page.dart:_ProfileLoadingCard`,
whose retry toast is `تعذر تحميل حسابك، تحقق من الإنترنت`).

### 6.4 Commission pledge — removed

Removed from the app (owner, 24 Oct 2026; P-3 f496bf8a). It was a modal with no
way past it but its checkbox, shown to every account but a customer's once per
device after the profile loaded, and again after each market listing was
published: an oath by God to pay Mokawlon a commission on every job and sale.
The site never had it, and nothing here is to be ported:
`webapp/src/lib/__tests__/noCommissionPledge.test.ts` fails if a stem of its
words — عاهد, أتعهد, أقسم, the app's guard's since P-14 — appears in
`webapp/src`: any of the six strings it showed. Its words are in this file's
history.

### 6.5 Exit sheet

`هل تود بالفعل الخروج ؟` with `نعم` / `لا` (`showExitConfirmSheet`, `home_dialogs.dart`).

### 6.6 Browse tab

`ابحث عن خدمة` (hint), `مسح البحث` (clear tooltip), `الخدمات` (heading),
`{n} نتيجة` (only while searching), `عرض شبكي` / `عرض قائمة` (toggle
tooltips), `لا توجد خدمة بهذا الاسم` (empty). No validation — the search box
accepts anything and filters client-side.

### 6.7 Welcome screen validation (the shell's sibling entry point)

`_validatePhone` (`welcome_screen.dart:61-67`), run on every keystroke and on
submit:

* empty → `برجاء إدخال رقم الجوال`
* non-digits → `برجاء إدخال أرقام فقط` (unreachable in practice: the field has
  `FilteringTextInputFormatter.digitsOnly` + `LengthLimitingTextInputFormatter(15)`)
* length < 6 or > 15 → `رقم الجوال غير صحيح`
* unknown number → toast `لا يوجد حساب على هذا الرقم، برجاء إنشاء حساب جديد`
  (red, top, 5 s).

No number is exempt from either check. The store-review numbers used to bypass
both from the client; the demo accounts are server-side now (`requestOtp` /
`verifyOtp`), so they validate, exist in `users/`, and sign in like any other.

### 6.8 Toast primitives (`shared.dart:100-116`)

`showAlertToast` — `Colors.redAccent`, top, 4 s, 20.w horizontal margin.
`showDoneToast` — `Colors.green`, same geometry.

---

## 7. Animations and transitions

### 7.1 Splash timeline (`splash_page.dart`)

Master controller: **1850 ms**, linear; every element reads it through an
`Interval`. Absolute times below are `fraction × 1850`.

| Element | Interval | Absolute | Curve | Animated property |
|---|---|---|---|---|
| `_depth` — gradient + aura opacity | 0.06–0.46 | 111–851 ms | `easeOutCubic` | opacity 0→1 of the radial gradient layer and the aura painter |
| `_rise` — lockup lift | 0.06–0.52 | 111–962 ms | `Cubic(0.2, 0, 0, 1)` (M3 emphasized) | `translateY` 0 → −44 px, plus mark bloom |
| `_tagline` | 0.34–0.68 | 629–1258 ms | `easeOutCubic` | opacity 0→1 and `translateY` `30 + 10×(1−t)` px |
| `_trackFade` | 0.38–0.58 | 703–1073 ms | `easeOutCubic` | progress-track opacity 0→1 |
| `_trackFill` | 0.40–0.97 | 740–1794 ms | `easeInOutCubic` | fill `widthFactor` 0→1, anchored **centre-right** |
| `_pulse` (independent) | — | 2400 ms, `repeat()` | linear | ring phase |

Details worth reproducing exactly:

* Ground `#0D854D` painted by the `Scaffold`; the gradient is drawn **over** it
  at animated opacity rather than tweened, so frame 0 equals the launch image
  (`:287-313`). Gradient: `RadialGradient(center: Alignment(0, −0.28), radius:
  1.05, colors: [#17A863, #0D854D, #07603A, #044527], stops: [0, 0.42, 0.78,
  1])`. Flutter's `radius` is a fraction of the **shortest side**;
  `Alignment(0,−0.28)` is 50 % across, 36 % down.
* Lockup box 160×160 logical px, centred, **not** screen-scaled (deliberately
  raw px so it matches the OS launch image on every device, `:57-63`). Mark
  rect fraction `(0.34844, 0.24844, 0.30312, 0.27031)` → `left 55.75, top
  39.75, w 48.5, h 43.25` px. Wordmark `(0.25312, 0.54688, 0.48438, 0.16094)` →
  `left 40.5, top 87.5, w 77.5, h 25.75` px. The wordmark trails the mark by
  `+9 × rise` px so the lockup opens as it lifts.
* Mark bloom (`:361-384`): a second copy of the bitmap behind the sharp one at
  `scale 1 + 0.22×rise`, `opacity 0.34×rise`, Gaussian blur `σ = 9×rise` in
  both axes. Skipped entirely while `rise == 0`.
* Aura painter (`:474-527`), centred at `(w/2, h/2 + markCentreDy + (−44 ×
  rise))` where `markCentreDy = −18.62` px: one static bloom —
  `drawCircle(r = 140)` filled with a radial gradient `#2EFFFFFF → #00FFFFFF` —
  plus **3** rings evenly spaced through the pulse cycle. For ring *i*,
  `t = (phase + i/3) mod 1`, radius `52 + 138 × (1 − (1−t)^2.4)`, stroke width
  1.2, colour white at `alpha = clamp(t < 0.2 ? t/0.2 : (1−t)/0.8, 0, 1) ×
  0.16`; rings with `alpha ≤ 0.002` are skipped.
* Progress track (`:426-465`): 108×3 px, radius 3, positioned `44 px +
  safe-area-bottom` from the bottom. Track `#33FFFFFF`; fill white with
  `box-shadow: 0 0 6px #66FFFFFF`.
* Tagline: `عقاريون & مقاولون`, 15 px, line-height 1.4, letter-spacing
  0.2, colour `#E6FFFFFF`, RTL, centred.
* Status bar: transparent with **light** icons and a `#0D854D` system
  navigation bar (`:254-263`).
* Exit transition: `FadeTransition` over **340 ms** (`AppMotion.slow`), reverse
  0 ms.

Reduced motion: nothing animates; the composition is shown finished and the
route leaves after **700 ms**.

### 7.2 Shell tab change (`home_page.dart:332-359`)

`tabFade` = `AnimationController(duration: 260 ms, value: 1)`. On a real tab
change (and only when motion is not reduced) it runs `forward(from: 0.35)` —
i.e. 65 % of 260 ms ≈ **169 ms** of animation, **linear** (the raw controller
value is used, no curve). Applied to the whole `IndexedStack`:
`opacity = value`, `scale = 0.98 + 0.02 × value`.

### 7.3 Selected-tab icon lift (`home_page.dart:414-438`)

`TweenAnimationBuilder` 0→1, **260 ms**, `Curves.easeOutBack`, keyed by the
icon so it re-runs per selection: `translateY = −2 × v` px, `scale = 1 + 0.08 ×
v`. Skipped under reduced motion. The `NavigationBar` also animates its own
pill indicator (`indicatorColor: white @ 60 %`).

### 7.4 Page transitions (`styles/motion.dart`)

Registered on `ThemeData.pageTransitionsTheme` for **Android only**
(`main.dart:217-222`); iOS keeps `CupertinoPageTransitionsBuilder` because that
is what provides the interactive edge-swipe back gesture (`motion.dart:154-158`).

`AppPageRoute._transition` (`motion.dart:94-142`), duration **340 ms** forward
/ **260 ms** reverse:

* travel distance **40 px**; direction follows `Directionality` — in RTL
  `sign = 1`, so the incoming page enters from the left;
* incoming: `translateX = (1 − enter) × 40 × −sign`, `opacity = enter`, curve
  `Cubic(0.2, 0, 0, 1)` forward / `easeInCubic` reverse;
* outgoing: `translateX = −leave × 40 × 0.6 × sign`, `opacity = 1 − 0.35 ×
  leave` (a shorter travel, which reads as depth);
* reduced motion → plain `FadeTransition`.

`AppModalRoute` (`motion.dart:175-202`): `fullscreenDialog`, 340/260 ms, slide
from `Offset(0, 0.06)` (6 % of height) with the emphasized curve, plus a fade;
reduced motion → fade only.

### 7.5 Motion tokens (`motion.dart:13-47`) and shared widgets

| Token | Value |
|---|---|
| `fast` | 140 ms |
| `medium` | 260 ms |
| `slow` | 340 ms |
| `deliberate` | 520 ms |
| `shimmer` | 1250 ms |
| `stagger` | 55 ms, capped at index 6 |
| `enter` | `easeOutCubic` |
| `exit` | `easeInCubic` |
| `emphasized` | `Cubic(0.2, 0, 0, 1)` |
| `pop` | `easeOutBack` |

* `EntranceAnimation(index, horizontal)` (`animations.dart:20-65`): delay =
  `min(index, 6) × 55 ms`; total = `260 + delay`; curve
  `Interval(delay/total, 1, easeOutCubic)`; opacity 0→1 plus `translateX ±18`
  px (RTL → −18) for carousels or `translateY 14` px for stacked lists. Used by
  the browse grid/list.
* `PressableCard(scale)` (`:71-120`): on press, `AnimatedScale` to `scale`
  (default 0.97; 0.95 for browse grid tiles, 0.98 for the gallery banner) and
  `AnimatedOpacity` to 0.92, both **140 ms** `easeOutCubic`.
* `FadeSlideIn(delay, offset = 12)` (`:369-406`): total = `520 + delay` ms,
  `Interval(delay/total, 1, easeOutCubic)`, opacity + `translateY offset`.
* `SkeletonBox`/`ShimmerScope` (`:128-296`): one shared 1250 ms controller per
  screen; a `ShaderMask` sweep whose gradient stops are `[t−0.3, t, t+0.3]`
  with `t = 2×clock − 1`, direction mirrored in RTL; base fill
  `MyStyles.c1 @ 45 %`.
* All of the above return a static widget when
  `MediaQuery.disableAnimationsOf(context)` is true (`motion.dart:54-55`).

### 7.6 Theme tokens

`ThemeData` (`main.dart:201-223`): `ColorScheme.fromSeed(seedColor:
MyStyles.c2, primary: MyStyles.c2)`, `scaffoldBackgroundColor: white`.

| Token | Value |
|---|---|
| `MyStyles.c1` (tint) | `rgb(187, 222, 192)` = `#BBDEC0` |
| `MyStyles.c2` (brand green) | `rgb(48, 101, 67)` = `#306543` |
| `SplashPage.ground` | `#0D854D` (a *different* green — it is the launch image's, kept in sync with `pubspec.yaml` and `values-v31/styles.xml`) |
| `AppTheme.surface` / `card` | `#FFFFFF` |
| `AppTheme.border` | `Colors.grey.shade300` = `#E0E0E0` |
| `AppTheme.divider` | `rgba(0,0,0,0.12)` |
| `AppTheme.textPrimary/Secondary/Faint` | `rgba(0,0,0,0.87)` / `0.54` / `0.38` |
| `AppTheme.radius` | 16.r |
| `AppTheme.shadow` | `0 1px 2px rgba(0,0,0,0.05)`, `0 5px 14px rgba(0,0,0,0.07)` |
| `HomeStyle.softShadow` | `0 3px 8px rgba(0,0,0,0.10)` |
| `HomeStyle.cardShadow` | `0 5px 14px rgba(0,0,0,0.18)` |
| `HomeStyle.pagePaddingH` | 16.w |
| `HomeStyle.cardRadius` / `chipRadius` | 16.r / 14.r |

Bottom bar: height `64.h`, white background, `surfaceTintColor` transparent,
`indicatorColor: white @ 60 %`, labels always shown, label style 11.r bold in
`c2`, icons 22.r in `c2`.

Sizing: everything except the splash lockup is scaled by `flutter_screenutil`
against a **400 × 800** design frame (`main.dart:149`). `.w`/`.h` scale by
width/height ratio; `.r` scales by the smaller of the two; `.spMin` clamps font
scaling.

### 7.7 System UI

Splash sets light status-bar icons; the shell sets **dark** ones
(`home_page.dart:305-310`) because an `AnnotatedRegion` style persists into the
next route and the white shell inherited invisible white icons.

---

## 8. Authorisation

### 8.1 Who sees what

| Capability | Guest | Signed-in | Moderator |
|---|---|---|---|
| Splash, home feed, services tab, sponsored strip, profile tab | ✅ | ✅ | ✅ |
| الطلبات / المحادثات tabs | ❌ (not drawn) | ✅ | ✅ |
| أعلن (publish) | drawn, blocked by toast | ✅ | ✅ |
| الإدارة tab | ❌ | ❌ | ✅ |
| Notification badge / push token | ❌ (`start`/`bind` skipped) | ✅ | ✅ |

`isAdmin = !isGuestUser && Moderators.contains(widget.phone)` where
`Moderators.phones = ['+966559020008', '+966539783865']`
(`data.dart:530-538`). The comment there is explicit: **this list only decides
whether the control is drawn.** Under the deployed `firestore.rules` every
request is unauthenticated, so anyone who edits the binary or their own
`SharedPreferences` gains the same rights; under `firestore.rules.next`
`isModerator()` checks `request.auth.uid` against the same two literals, and
the two lists must stay in sync.

### 8.2 Rules that touch this area

* `config/{docId}`: `allow read: if true; allow write: if false` — in **both**
  `firestore.rules:917-920` and `firestore.rules.next:1137-1140`. The read is
  intentionally open and unauthenticated so that an app too old for every other
  rule can still learn it is too old. A `serverConfig/` collection exists
  separately and is closed in both directions, precisely because a rule under
  `config/` would be ORed with the world-readable match
  (`firestore.rules:783-789`).
* `firestore.rules.next` must not be deployed until the gate has retired every
  build that writes cross-document (`firestore.rules.next:22-27`).

### 8.3 Identity

`Session.phone` is `FirebaseAuth.instance.currentUser?.uid`, and the uid **is**
the phone number, minted by `verifyOtp` as a custom token after a WhatsApp code
matched a server-side peppered hash (`session.dart:1-43`). `UsersCubit.phone`
prefers that uid and falls back to the stored phone
(`user_cubit.dart:70-78`), because a stale stored phone is a button that
silently does nothing once rules check `request.auth.uid`.

`Session.migrationRequired = true` is deliberately live **ahead** of the strict
rules: it forces one re-login while unauthenticated access still works, so the
cost is spread across the rollout rather than landing the day the rules do
(`session.dart:125-143`).

---

## 9. Edge cases, races and guards

1. **`userPhone` is stale for the rest of a session after an in-session
   sign-in.** It is assigned only by `setUserPhone()` inside `main()`
   (`main.dart:297`) and cleared by the three restart paths. `otp_page.dart`
   writes `SharedPreferences['phone']` and pushes `HomePage` directly
   (`:345`, `:266-272`) without touching the global — so a moderator who signs
   in without relaunching gets `Moderators.contains(null) == false` and no
   moderation controls (`asked_services_page.dart:239`,
   `sponsored_ad_page.dart:58`), and `ownerPhone: userPhone ?? ''` on the
   save/block buttons mirrors nothing to the server for that session. Existing
   code works around it (`asked_services_page.dart:144-147` falls back to
   `currentUserModel?.phone`), which confirms the gap rather than fixing it.
   **The web rebuild should derive identity from one reactive source.**
2. **`Phoenix.rebirth` alone does not reset the route** — the `GlobalKey`
   navigator is reparented with its stack intact; the post-frame
   `pushNamedAndRemoveUntil('/')` is what actually navigates
   (`main.dart:259-288`). And the rebirth does not re-run `main()`, so the
   globals must be cleared by the caller and the version gate is **not**
   re-checked on a restart (the stored `appVersionStatus` is reused).
3. **Splash skip vs. completion.** Restarting the controller cancels the
   previous `TickerFuture`; a canceled future never completes, so
   `forward().whenComplete` would drop the navigation and the splash would sit
   forever. Hence the status listener (`splash_page.dart:184-193`).
4. **Splash vs. a notification tap.** `_leave` refuses to `pushReplacement`
   when its route is no longer current (`:219`), otherwise it would throw away
   the screen a tap had just opened.
5. **Launch push is one-shot.** `routeLaunchTap` nulls `_launchMessage` before
   doing anything, so a second call cannot reopen the same screen; a guest or
   signed-out launch discards it rather than firing it later
   (`push_service.dart:163-175`). If `bind` has not run yet, `_phone` is
   back-filled from the argument so `_openChat` has a `myPhone`.
6. **`getInitialMessage` can hang forever on iOS** (UIScene plugin-registration
   ordering with `firebase_messaging 14.7.10`); the 5 s timeout in `main()` is
   the only thing that makes the app launch at all in that state
   (`main.dart:111-136`).
7. **The version wall is not airtight for background taps.** The
   `AppVersionGate.current.mustUpdate` check lives in `_handleForeground`
   (`push_service.dart:324`), not in `_handleTap`. A tap on a tray notification
   (`onMessageOpenedApp`) while `UpdateRequiredPage` is displayed still pushes
   a live screen on top of the wall.
8. **The gate fails open on every path**, including a failed read (Firestore's,
   or on the API build S1's, its 503 among them), an offline start, a malformed
   document and the timeout — a gate that blocked on those would be an outage
   nobody could ship a fix for (the class comment's «Failing open is the point»).
9. **`paginateAllWorkersByRatings(true)` is called with `reset: true` on every
   `HomePage` mount** (`home_page.dart:69`), which deliberately bypasses the
   5-minute TTL — so the top-rated query is re-read on every shell build, unlike
   the other three launch queries.
10. **Blocked/saved stores must be loaded before the first frame**, because
    feeds filter blocked authors and draw filled hearts **synchronously** while
    scrolling (`main.dart:73-93`). The server merges are un-awaited so a slow
    network cannot delay the first frame; the trade-off is that blocks made on
    another device may land a moment after the first list renders (handled by
    `UsersCubit.purgeBlockedFromLoadedLists()` + `ChangeNotifier` listeners).
11. **`indexOf` returns 0 for a missing tab** rather than −1, because every
    caller feeds the result straight into `selectTab` and a negative index would
    throw out of the `IndexedStack` (`home_page.dart:232-240`).
12. **The bar's shape changes after the profile loads** — but only labels
    (`طلباتي`/`الطلبات`) and `MyRequestsPage(onlyMine:)`, never the destination
    count, so `visitedTabs` (an index set) stays correct. `selectedIndex` is
    additionally `clamp`ed to the destination range (`:379`).
13. **The publish destination keeps an `IndexedStack` slot** (rendering
    `SizedBox.shrink()`) so every other tab's index still matches its bar
    position; `selectTab` refuses to make it current.
14. **`BrowsePage._restoreView` can resolve after the page is disposed** —
    guarded with `if (saved == null || !mounted) return`
    (`browse_page.dart:56`).
15. **Guest phone is the literal `'guest'`.** `Session.needsReauth` explicitly
    exempts it (`session.dart:121`), and `SponsoredCubit.bind('')` is the
    supported guest form (`home_page.dart:81`).
16. *The commission pledge's flag, `showAgain`, went with the pledge (§6.4).*
17. **The shell carries no `SafeArea`.** Each tab provides its own (chats and
    browse explicitly, the home feed with a manual
    `MediaQuery.paddingOf(context).top + 8.h` spacer), because the outer one
    stopped the feed's header from reaching the status bar
    (`home_page.dart:326-331`, `home_feed.dart:132`).
18. **`phone` and `services_view_is_grid` are the only shell-owned preference
    keys read**; everything else belongs to a store in §3.7. (`showAgain` went
    with the commission pledge, §6.4.)
19. **`UsersCubit` in-flight guard is per list family, not per cache key** — a
    filter flip while page 2 of the old filter is in flight would otherwise
    `addAll` the old response into the freshly cleared list
    (`user_cubit.dart:103-121`).
20. **`jobs` has 80 entries, not 44** as `browse_page.dart:21` claims, and it is
    **append-only**: accounts and listings store these strings verbatim and every
    filter compares by equality (`data.dart:400-487`). `AllCities.cities` has
    139 entries with `'الكل'` as the reset sentinel at index 0.

---

## 10. Web conversion notes

### 10.1 Routing

* There is no URL scheme to preserve — the phone app has no deep-link routes at
  all. The web build gets to **invent** the URL space: `/` (splash/shell),
  `/login`, `/register/customer`, `/register/contractor`, `/update-required`,
  plus per-tab paths (`/`, `/services`, `/requests`, `/chats`, `/account`,
  `/admin`) so a browser's back button and refresh behave.
* `IndexedStack` has no browser equivalent that also gives real URLs. Either
  keep all tabs mounted and hidden (matching Flutter's keep-alive semantics —
  scroll position and loaded pages survive a tab switch) **or** move to routed
  pages plus a cache layer; the current UX depends on tabs *not* remounting, so
  a naive route-per-tab rebuild will re-fire queries and lose scroll position.
* `restartApp` maps to "reset every store and `router.replace('/')`". The
  `Phoenix` + `GlobalKey` reparenting problem does not exist in React; the
  requirement it encodes does: after an identity change, every provider must be
  discarded and the stack reset to one entry.
* Android back / `PopScope` has no counterpart. The "back goes to the home tab,
  then confirm exit" behaviour should be dropped, or reduced to
  `history.back()` semantics; `SystemNavigator.pop()` cannot close a tab.

### 10.2 Version gate

* `package_info_plus` does not exist in a browser. Substitute a build constant
  injected at build time (e.g. `NEXT_PUBLIC_BUILD_NUMBER`) and add a third
  minimum field, e.g. `minBuildWeb` / `updateUrlWeb`, to `config/appVersion`.
  Do **not** reuse `minBuildAndroid` — the whole point of the per-platform
  fields is that stores ship independently, and the web deploys instantly.
  This bullet predates two things: security.md's web row, which says a web
  client is always the latest deploy and is not to be gated, and the new
  backend, where the minimum is a row per platform of `app_version` (0170),
  read by the app's API build through S1 (`GET /api/v1/config/app-version`),
  not Firestore's `config/appVersion`. The site gates on neither.
* A web app that is out of date is fixed by a reload, not a store visit, so the
  wall's copy and button need rewording ("تحديث الآن" → reload) — the current
  strings promise a store.
* Keep the "fail open on every error path" rule verbatim; it is the single most
  important property of this component.
* The 5 s timeout must be re-implemented explicitly (`AbortController`/
  `Promise.race`) — the web Firestore SDK has no `.timeout()`.

### 10.3 Splash

* The native-launch-screen hand-off does not exist on the web. There is no OS
  image to match, so the whole "frame 0 must equal the launch image" constraint
  disappears — but the *visual* is still the brand moment and should be kept.
  Paint the same `#0D854D` ground as the HTML background so there is no white
  flash before hydration.
* A 1850 ms splash on every navigation is hostile on the web. Recommended:
  show it once per session (`sessionStorage`), and skip it entirely on a direct
  deep link.
* All of it is reproducible in CSS/SVG: the radial gradient, the two artwork
  halves as absolutely-positioned images inside a 160×160 box, the blurred
  bloom (`filter: blur()` on a duplicated `<img>`), the three pulse rings
  (three absolutely-positioned circles with a `@keyframes` on
  `transform: scale()` + `opacity`, 2400 ms, `animation-delay: 0 / −800 / −1600
  ms`), and the progress bar (`transform: scaleX()` with
  `transform-origin: right`). Respect `prefers-reduced-motion` exactly as
  `MediaQuery.disableAnimations` is respected: jump to the finished frame and
  wait 700 ms.
* `AnnotatedRegion` status-bar colours have no browser equivalent; the closest
  is `<meta name="theme-color">` on Android Chrome.

### 10.4 Layout, direction and typography

* `dir="rtl"` on `<html>` plus `lang="ar"` replaces `locale: Locale('ar')`.
  Flutter's `Directionality` drives real code paths here (the page transition
  direction, `EntranceAnimation`'s sign, the shimmer sweep, `PositionedDirectional`
  on the badge, `chevron_right` being mirrored) — in CSS use logical properties
  (`margin-inline-start`, `inset-inline-end`) and remember that
  `Alignment.centerRight` in the splash progress bar is **absolute**, not
  directional.
* The phone-number field is deliberately forced **LTR** inside the RTL page
  (`welcome_screen.dart:218`) so the dial code sits left of the digits.
* `flutter_screenutil` against a 400×800 frame means every dimension in this
  spec is a *phone* dimension. On a desktop viewport the app currently renders
  as a stretched phone (`webapp/_README.keep.md`). For a real website: treat
  the numbers as a mobile baseline, cap the shell at a readable column, and
  design breakpoints — a bottom `NavigationBar` should become a top nav or a
  sidebar above ~768 px, and the 2-column browse grid should expand.
* Material icons must be replaced (Material Symbols web font or an icon set);
  the exact glyph names are listed in §2.5 and `ui/widgets/service_icons.dart`
  (80 trade→icon pairs, default `handyman_outlined`).

### 10.5 Persistence and identity

* `SharedPreferences` → `localStorage` with the same keys (§3.7). Note that
  every value is a JSON-serialisable string list, so this is a direct port. But
  `localStorage` is per-origin and unencrypted — the same as
  `SharedPreferences` — and `phone` there is **not** an identity; the Firebase
  session is.
* Prefer `onAuthStateChanged` as the single source of truth for identity, which
  fixes edge case §9.1 by construction. `Session.phone`
  (`currentUser.uid` = the phone number) ports unchanged.
* Firestore offline persistence: the mobile app runs with
  `CACHE_SIZE_UNLIMITED`; the web SDK needs
  `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` and
  cannot promise the same size. Read cost is this project's main expense, so the
  5-minute TTL and cursor caching in `UsersCubit` must be ported, not dropped.

### 10.6 Push and deep links

* FCM in a browser needs a service worker (`firebase-messaging-sw.js`), a VAPID
  key, and `Notification.requestPermission()`; there is no background isolate
  and no `getInitialMessage()`. The "a tap launched the app" path — and with it
  `routeLaunchTap`, `_launchMessage` and the splash's 340 ms hand-off —
  disappears: a web notification click carries `event.notification.data` to the
  service worker, which opens/focuses a URL. So on the web, the deep-link
  payload (`targetType`/`targetId`/`senderPhone`/`senderName`) should be encoded
  **into that URL**, which is a strictly better design than the current one.
* `PushService._platformName()` already returns `'web'` for `kIsWeb`, so
  `users/{phone}/fcmTokens/*` needs no schema change.
* The foreground banner (`PushBanner`) has to be rebuilt as an in-page toast;
  the iOS "the system draws it" branch has no equivalent.

### 10.7 Things with no browser equivalent

| Flutter | Web |
|---|---|
| `SystemNavigator.pop()` (exit confirm sheet) | nothing — remove the flow |
| `AnnotatedRegion<SystemUiOverlayStyle>` | `<meta name="theme-color">` at best |
| `flutter_native_splash` | HTML shell background + a skeleton |
| `Phoenix.rebirth` | provider teardown + `router.replace('/')` |
| `package_info_plus` build number | build-time constant |
| `MaterialPageRoute` shared-axis transitions | `framer-motion`/View Transitions API; the Cupertino edge-swipe back gesture is gone |
| `MediaQuery.disableAnimations` | `prefers-reduced-motion` |
| `url_launcher` with `whatsapp://` scheme | `https://wa.me/…`; a `whatsapp://` href silently does nothing on desktop |
| `flutter_styled_toast` | any toast library, matching red `#FF5252`-ish `redAccent` / `Colors.green`, top, 4 s, 20 px side margin |

---

## 11. Open questions (not verified in code)

1. Whether `config/appVersion` currently exists in production and what values
   it holds — the gate's comments say it "has never fired", but the document's
   live contents were not inspected.
2. The exact contents of `assets/images/splash_mark.png` /
   `splash_wordmark.png` (I read only their placement constants), and whether
   the 160 px lockup is a 2× or 3× asset.
3. `values-v31/styles.xml` is referenced by `splash_page.dart:70` as the
   Android 12 splash config; I did not open it, so the claim that its colour
   matches `#0D854D` is the source comment's, not mine.
4. Whether any Cloud Function reads `users/{phone}/fcmTokens` in a shape the
   shell would have to match beyond `{token, platform, updatedAt}` — I read the
   client writer only.
5. `NotificationsCubit.loadTargetWorker` and `NotificationsPage.resolveTarget`
   (the other half of deep-link resolution) belong to the notifications area and
   were not read in full.
6. Whether the `HomePage` shell is ever rebuilt with a different `phone` (e.g.
   account switch without a restart); every path found goes through
   `restartApp` or `pushAndRemoveUntil`, but I did not exhaustively prove it.
7. The `firestore.indexes.json` entries backing the four launch queries were
   not inspected; the source comments claim they exist and are shared between
   the directory and the ideas feed.
