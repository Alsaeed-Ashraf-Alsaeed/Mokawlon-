# Notifications and push — behavioural specification

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `mobile-app/` and the Cloud Functions
at `backend/functions/`, for a 1:1 rebuild in Next.js/React.

Everything below was read from source. Anything not verified is listed under
[Open questions](#open-questions) rather than asserted.

## Primary sources

| Concern | File |
| --- | --- |
| Inbox screen | `mobile-app/lib/ui/pages/notifications_page.dart` (580 lines) |
| Settings screen | `mobile-app/lib/ui/pages/notification_settings_page.dart` (132) |
| State machine | `mobile-app/lib/logic/notifications_cubit/notifications_cubit.dart` (674), `notifications_states.dart` (87) |
| Device-local mutes | `mobile-app/lib/logic/notifications_prefs/notification_prefs.dart` (200) |
| FCM lifecycle + tap routing | `mobile-app/lib/logic/push/push_service.dart` (473) |
| Inbox data access | `mobile-app/lib/data/web_services/users_firestore/notifications_firestore.dart` (400) |
| Token data access | `mobile-app/lib/data/web_services/users_firestore/push_tokens_firestore.dart` (91) |
| Model + wire enum | `mobile-app/lib/data/models/notification_model.dart` (308) |
| Copy catalogue | `mobile-app/lib/data/notifications/notification_events.dart` (674) |
| Row / icons / colours | `mobile-app/lib/ui/widgets/notifications/notification_tile.dart` (293) |
| Bell + badge + route helper | `mobile-app/lib/ui/widgets/notifications/notifications_bell.dart` (142) |
| Foreground banner | `mobile-app/lib/ui/widgets/notifications/push_banner.dart` (224) |
| Arabic date/relative time | `mobile-app/lib/ui/widgets/notifications/arabic_relative_time.dart` (123) |
| Push fan-out | `backend/functions/index.js` → `onNotificationCreated` (:693-:742), `pushToUser` (:620), `tokensFor` (:561), `hasBlocked` (:593), `stringifyData` (:607) |
| Server-written inbox rows | `backend/functions/index.js` → `onAskedServiceCreated` (:1160), `onReviewWritten` (:1899-:1935), `onVerificationRequestCreated` (:1009), `onVerificationRequestDecided` (:1107) |
| Push-only events | `backend/functions/index.js` → `onChatMessageCreated` (:1324), `onContentReportCreated` (:1404) |
| Rules | `firestore.rules` (deployed, :560-:637), `firestore.rules.next` (staged, :803-:870) |
| Rules tests | `backend/rules-tests/auth-rules.test.js` (:87-:125), `backend/rules-tests/fanout.test.js` |
| Unit tests | `mobile-app/test/notification_events_test.dart` |
| Integration points | `main.dart` (:86, :128, :156, :170), `home_page.dart` (:84, :89), `splash_page.dart` (:238-:247), `profile_page.dart` (:135, :300-:307, :835, :875) |

## Design tokens used throughout

`flutter_screenutil` is initialised with `designSize: Size(400, 800)`
(`main.dart:149`). Suffixes on numbers mean:

* `.w` → `value * viewportWidth / 400`
* `.h` → `value * viewportHeight / 800`
* `.r` → `value * min(viewportWidth/400, viewportHeight/800)`

For the web rebuild treat every number below as **CSS px at a 400px-wide
viewport**. The phone app has no breakpoints at all.

Colours (`lib/styles/my_style.dart`, `lib/styles/app_theme.dart`,
`notification_tile.dart:40-67`):

| Token | Value |
| --- | --- |
| `MyStyles.c1` / `AppTheme.tint` | `rgb(187, 222, 192)` = `#BBDEC0` |
| `MyStyles.c2` / `AppTheme.accent` | `rgb(48, 101, 67)` = `#306543` |
| `AppTheme.surface`, `AppTheme.card` | `#FFFFFF` |
| `AppTheme.textPrimary` (`Colors.black87`) | `rgba(0,0,0,0.867)` |
| `AppTheme.textSecondary` (`Colors.black54`) | `rgba(0,0,0,0.541)` |
| `AppTheme.border` (`Colors.grey.shade300`) | `#E0E0E0` |
| `Colors.black45` / `black38` (timestamps, clock icon) | `rgba(0,0,0,0.451)` / `rgba(0,0,0,0.380)` |
| `Colors.redAccent` (badge, dismiss panel, alert toast) | `#FF5252` |
| `Colors.green` (done toast) | `#4CAF50` |
| `HomeStyle.softShadow` | `0 3px 8px rgba(0,0,0,0.10)` |
| `HomeStyle.cardRadius` | `16.r` |
| `HomeStyle.pagePaddingH` | `16.w` |
| Empty-state error accent | `#C62828` |

Per-type accent colours are in §6.6.

The app is `locale: Locale('ar')` with RTL directionality on `MaterialApp`
(`main.dart:194-199`). Every screen in this area is additionally wrapped in
`Directionality(textDirection: TextDirection.rtl)`. **"start" = right, "end" =
left** throughout.

There is **no Firebase Auth on the deployed rules**: a user is identified by
their phone string (`+9665…`), read from `SharedPreferences` into the global
`userPhone`. Every collection path below is keyed on that phone.

---

## 1. Screens and entry points

There are exactly **four** user-visible surfaces in this area, plus the OS tray.

### 1.1 `NotificationsBell` — the badge, and the only route into the inbox

`lib/ui/widgets/notifications/notifications_bell.dart:19-112`.

Props: `color: Color?` (defaults `MyStyles.c2`), `iconSize: double?`
(defaults `24.r`), `onTap: VoidCallback?` (defaults to opening the inbox).

Rendering:

* `BlocBuilder<NotificationsCubit, NotificationsStates>` with
  `buildWhen: (prev, cur) => cur is NotificationsUnreadState` — list pagination
  must never rebuild the bell.
* It reads `cubit.unreadCount` and `cubit.unreadCapped` **off the cubit
  instance**, not off the state object (`:45-46`). The state is only a rebuild
  trigger.
* Icon: `Icons.notifications_active` when `count > 0`, otherwise
  `Icons.notifications_none`.
* Badge (only when `count > 0`): a `redAccent` pill positioned
  `top: -4.h, end: -6.w` (i.e. **top-left** in RTL), `minWidth: 16.r`,
  `padding: 4.w × 1.h`, `borderRadius: 10.r`, `border: 1.2px solid white`.
  Text is `count`, or the literal `"20+"` when `unreadCapped`
  (`'${NotificationsFirestore.unreadBadgeCap}+'`, `:89`).
  **The badge text is forced `TextDirection.ltr`** (`:93`) so bidi reordering
  cannot render `20+` as `+20`. Font: `9.r`, bold, `height: 1.2`, white.
* `InkWell` with `borderRadius: 24.r`, `padding: 8.r`, wrapped in its own
  `Material(color: transparent)` because the bell may be dropped anywhere.
* `Semantics(button: true, label: hasUnread ? 'الإشعارات، $count غير مقروء' : 'الإشعارات')`.

**Where the bell is mounted (both places):**

1. `profile_page.dart:129-139` — the حسابي tab, first child of the `ListView`,
   `iconSize: 22.r`, aligned `centerLeft` (top-left in RTL) with
   `padding: right 16.w, bottom 4.h`. Rendered **only when signed in**
   (`if (_isSignedIn)`); guests get no bell.
2. `home_header.dart:168` inside `_InboxButton` — a white disc with
   `HomeStyle.softShadow`, `iconSize: 21.r`. `HomeHeader` is **dead code**:
   `home_feed.dart:124` documents that the header was removed and that the bell
   now lives on the profile tab. Do not port it.

### 1.2 `openNotificationsPage(context)` — the route helper

`notifications_bell.dart:114-142`.

* Route name constant: `notificationsRouteName = 'notifications'`.
* **Idempotent guard**: if `ModalRoute.of(context)?.settings.name ==
  'notifications' && current.isCurrent`, it returns
  `Future<void>.value()` and pushes nothing (`:127-130`). This exists because
  every non-chat push tap opens the inbox — three taps from the tray used to
  stack three inboxes.
* Otherwise it reads the existing `NotificationsCubit` from context and pushes
  `MaterialPageRoute(settings: RouteSettings(name: 'notifications'), builder: … BlocProvider.value(cubit) → NotificationsPage())`.

### 1.3 `NotificationsPage` — الإشعارات (the inbox)

`lib/ui/pages/notifications_page.dart:40`. Props: `asTab: bool = false`.

**`asTab` is never `true` in production** — the only construction site is
`openNotificationsPage` with the default. The tab shape (`_InboxHeader` at
`:399-431`, no `Scaffold`) is dead code kept for a bottom-nav layout that was
removed. Port the pushed shape; the header variant is described in §1.3.2 only
for completeness.

#### 1.3.1 Pushed shape (the real one)

```
Directionality(rtl)
└── Scaffold(backgroundColor: white)
    ├── AppBar(backgroundColor: #306543, elevation: 0)
    │   ├── title: Text('الإشعارات', MyStyles.textMedium, fontSize: 17.r)   // white, bold
    │   └── actions: [_MarkAllAction(tint: null → white)]
    └── body: Container(color: white)
        └── SafeArea(top: false, bottom: false)
            └── <content>
```

`<content>` is a `BlocConsumer<NotificationsCubit, NotificationsStates>` with:

* `listenWhen: cur is NotificationsActionFailureState` →
  `showAlertToast(arabicNotificationsError(state.error), context)`.
* `buildWhen: cur is NotificationsLoadedState || NotificationsLoadingState || NotificationsErrorState`.

Four render branches (`:218-269`):

| Branch | Condition | Render |
| --- | --- | --- |
| Skeleton | `state is NotificationsLoadingState` | `SkeletonList(count: 7, itemHeight: 76.h, padding: 12.w × 8.h)` |
| Hard error | `state is NotificationsErrorState` | `_NotificationsMessage(icon: wifi_off_rounded, message: arabicNotificationsError(state.error), onRetry: onRefresh)` — **not** wrapped in a pull-to-refresh |
| Empty | list empty | `RefreshIndicator(color: #306543)` around `_NotificationsMessage(icon: notifications_off_outlined, message: pageError == null ? 'لا توجد إشعارات' : arabicNotificationsError(pageError), onRetry: pageError == null ? null : onRefresh, scrollable: true)` |
| List | otherwise | `RefreshIndicator(color: #306543)` around `_buildList(...)` |

When the state is neither `Loaded` nor one of the two above (e.g. an
`ActionFailure` slipping through), the page falls back to
`notificationsCubit.notifications` directly (`:236-239`).

**`_buildList`** (`:310-378`):

* Day grouping is computed **once per build**, not per row (`:319-329`). Items
  are already newest-first; a header is emitted whenever `dayBucket(createdAt)`
  changes. `rows` is a heterogeneous `List<Object>`: a `String` is a day header,
  a `NotificationModel` is an item.
* `hasFooter = loadingMore || pageError != null`; `itemCount = rows.length + (hasFooter ? 1 : 0)`.
* Padding: `EdgeInsets.fromLTRB(16.w, 4.h, 16.w, 24.h)`.
* `physics: AlwaysScrollableScrollPhysics()` so the refresh indicator works on a
  short list.
* Each item row is `EntranceAnimation(index: index, horizontal: false)` wrapping
  `Padding(bottom: 10.h)` wrapping a `Dismissible` wrapping a `NotificationTile`.
  **`index` is the row index including headers**, so a header consumes one
  stagger slot.
* `Dismissible` key is `ValueKey('notification-${notification.id}')`, with the
  same red panel as both `background` and `secondaryBackground` (swipe either
  way deletes).

**Scroll pagination** (`:74-82`): a `ScrollController` listener fires
`notificationsCubit.loadMore()` whenever
`position.pixels >= position.maxScrollExtent - 200`. The cubit self-guards, so
repeated fires are free.

**`_MarkAllAction`** (`:434-483`): `BlocBuilder` with
`buildWhen: cur is NotificationsUnreadState || cur is NotificationsLoadedState`.
Reads `cubit.hasUnread` for `enabled`. Renders `Opacity(enabled ? 1 : 0.45)`
around an `InkWell(borderRadius: 12.r, padding: 8.w × 6.h)` containing
`Icon(Icons.done_all, 16.r)` + `SizedBox(5.w)` +
`Text('تحديد الكل كمقروء', 12.r, bold)`. Colour is `tint ?? Colors.white`.
`onTap` is `null` when disabled.

**`_ListFooter`** (`:535-580`):
* loading → `Padding(vertical: 16.h)` + centred `CircularProgressIndicator(strokeWidth: 2, color: #306543)` in a `22.r × 22.r` box.
* error → `Padding(vertical: 12.h)`, centred error text in `HomeStyle.emptyState`, then `TextButton.icon(Icons.refresh 18.r, 'إعادة المحاولة')` calling `loadMore()` again.
* neither → `SizedBox.shrink()`.

#### 1.3.2 Tab shape (dead code)

No `Scaffold`; `SafeArea(top: true, bottom: false)` around a `Column` of
`_InboxHeader` + `Expanded(content)`. The header is a 4.w × 20.h `#306543` rail
(`borderRadius: 4.r`), `8.w` gap, `Text('الإشعارات', HomeStyle.sectionTitle)`
(18.r, `#306543`), spacer, `_MarkAllAction(tint: #306543)`; padding
`fromLTRB(16.w, 14.h, 16.w, 4.h)`.

### 1.4 `NotificationSettingsPage` — إعدادات الإشعارات

`lib/ui/pages/notification_settings_page.dart`.

Reached from `profile_page.dart:299-307`: a `ProfileTile` with
`title: 'إعدادات الإشعارات'`, `value: 'اختر ما يصلك من تنبيهات'`,
`icon: Icons.notifications_none`, pushed with a plain `MaterialPageRoute`.
**Hidden from guests** (`if (!isGuestUser)`).

```
Directionality(rtl)
└── Scaffold(backgroundColor: white)
    ├── appBar: AppTheme.appBar(context, 'إعدادات الإشعارات')
    │     // white bar, centred bold 17.r black87 title, back arrow (22.r,
    │     // black87) only when Navigator.canPop, elevation 0
    └── body: SafeArea(top: false)
        └── AnimatedBuilder(animation: NotificationPrefs.instance)
            └── ListView(padding: fromLTRB(16.w, 16.h, 16.w, 24.h))
                ├── one _row(channel) per NotificationChannel.values (4 rows)
                ├── SizedBox(18.h)
                └── _honestyNote()
```

`_row(channel)` (`:55-98`): `Container(margin-bottom: 10.h, padding: 14.r,
decoration: AppTheme.outlinedCard)` — white, `radius`, `1px solid #E0E0E0`.
Inside, a `Row`: an `Expanded` column with `Text(channel.label,
AppTheme.title @14.r, right-aligned)`, `SizedBox(3.h)`, then the description
(`AppTheme.caption`, `height: 1.5`, right-aligned); `SizedBox(8.w)`; then a
`Switch(value: isEnabled, activeThumbColor: #306543)`.

For the un-mutable channel the description becomes
`'${channel.description} — لا يمكن إيقافها، فقد ينتظر الطرف الآخر ردك'` and
`onChanged` is `null`, so the switch renders disabled-on.

`_honestyNote()` (`:108-131`): `Container(padding: 12.r, background: #BBDEC0,
borderRadius: 12.r)` with `Icon(Icons.info_outline, 16.r, #306543)`,
`SizedBox(8.w)`, and the text (right-aligned, `AppTheme.caption`, `height: 1.6`):

> الإعدادات هنا تخص هذا الجهاز، وتخفي الإشعارات من داخل التطبيق. لإيقاف تنبيهات النظام نهائيًا استخدم إعدادات الإشعارات في جهازك.

### 1.5 `PushBanner` — the in-app heads-up

`lib/ui/widgets/notifications/push_banner.dart`. Not a route: a single
`OverlayEntry` inserted into the **root** overlay
(`Overlay.maybeOf(context, rootOverlay: true)`).

* Static singleton: `PushBanner._entry` / `._timer`. `show()` calls `dismiss()`
  first, so a burst replaces rather than stacks (`:65`).
* No-op when there is no overlay, or when both title and body trim to empty
  (`:61-63`).
* Auto-retracts after `PushBanner.dwell = 5000 ms` (`:43, :82`).
* Rendered top-centre, inside `SafeArea(bottom: false)`, padding
  `fromLTRB(10.w, 8.h, 10.w, 0)`, `Dismissible(direction: up)`.
* Card: `AppTheme.card` (white), `borderRadius: 14.r`, `1px` border of the
  type accent at `alpha 0.3`, shadow `0 4px 16px rgba(0,0,0,0.16)`,
  `padding: 12.r`.
* Leading: `34.r × 34.r` tile, background accent at `alpha 0.12`,
  `borderRadius: 10.r`, `Icon(notificationTypeIcon(type), 18.r, accent)`.
* `SizedBox(10.w)`, then title (`AppTheme.title @13.r`, right, `maxLines: 1`,
  ellipsis) and, when the body is non-blank, `SizedBox(2.h)` + body
  (`AppTheme.caption`, `height: 1.45`, right, `maxLines: 2`, ellipsis).
* Tapping calls `dismiss()` then the same `_handleTap(message)` a real tray tap
  would (`push_service.dart:335`).

**Shown on Android only.** `PushService._systemDrawsForegroundBanner`
(`push_service.dart:106`) is `!kIsWeb && Platform.isIOS`; on iOS the system
draws its own banner because `initialize()` called
`setForegroundNotificationPresentationOptions(alert: true, badge: true, sound: true)`,
so drawing this one too would double every notification.

### 1.6 The OS tray, and app-launch taps

Not a screen, but an entry point with real routing logic — see §2.9-§2.11 and
`push_service.dart:344-447`.

---

## 2. User journeys

### Journey 1 — Signing in binds the inbox and the device

1. `main()` runs, in this order (`main.dart`):
   a. Firestore settings, then `AppVersionGate.check()` (`:69`).
   b. `setUserPhone()` reads `phone` from `SharedPreferences` into the global `userPhone`.
   c. `BlockedUsers.instance.load()` — must complete before the first frame; the inbox filters synchronously on it.
   d. `NotificationPrefs.instance.load()` (`:86`) — same constraint.
   e. `PushService.instance.initialize()` **with a 5-second timeout** (`:126-135`). On `TimeoutException` the app logs `'Push initialisation timed out; starting without it.'` and continues. This bound exists because `getInitialMessage()` never completes on iOS with firebase_messaging 14.7.10 under the UIScene migration — a hang, not an exception, so the app sat on the launch image forever.
   f. `runApp(Phoenix(child: MyApp()))`.
2. `MyApp` provides `NotificationsCubit` app-wide (`:156-157`) and sets
   `navigatorKey: PushService.instance.navigatorKey` (`:170`) — a tap must be
   able to navigate with no screen of ours mounted, and the key sits *inside*
   the `MultiBlocProvider` so tap handlers can still read app-wide cubits.
3. `SplashPage` animates, then `_leave()` (`splash_page.dart:214-247`)
   `pushReplacement`s to `HomePage(phone)` (or `WelcomePage`), and **after a
   delay of `AppMotion.slow` (340 ms)** calls
   `PushService.instance.routeLaunchTap(phone: userPhone)`. Branch: if
   `ModalRoute.of(context)?.isCurrent != true` (something already navigated on
   top — e.g. a push tap) `_leave()` returns without replacing.
4. `HomePage.initState` (`home_page.dart:83-90`), **only when `!isGuestUser`**:
   a. `NotificationsCubit.start(phone)` — opens the badge listener.
   b. `PushService.instance.bind(phone)` — unawaited.

### Journey 2 — `PushService.bind(phone)`

`push_service.dart:205-249`.

1. `phone.isEmpty` → return (guests are ignored).
2. `await initialize()` (idempotent, `_initialized` flag).
3. **Account switch branch**: if `_phone` is non-empty and different, `await unbind()` first — otherwise the previous user keeps receiving push on a phone somebody else now holds.
4. `_phone = phone`.
5. `await requestPermission()` → `_messaging.requestPermission(alert, badge, sound)`; returns true for `authorized` or `provisional`, false on anything else **or on a thrown error**.
6. **The permission result is deliberately not required** (`:236-240`). If refused, it logs and continues, because on Android `getToken()` succeeds regardless (the permission governs *display*, not receipt) and on iOS `getToken()` returns null quietly until APNs registers.
7. `await _syncToken()`.
8. Cancel any previous `onTokenRefresh` subscription and subscribe:
   `(token) => _syncToken(refreshed: token)`.

`_syncToken({refreshed})` (`:252-271`):
* `_phone.isEmpty` → return.
* `token = refreshed ?? await _messaging.getToken()`; null/empty → return.
* `token == _token` → return (**skips the billed write** — the common case).
* `await PushTokensFirestore().register(phone: _phone, token: token, platform: _platformName())`, then `_token = token`.
* Any throw is caught and logged only.

`_platformName()` (`:449-454`): `'web'` if `kIsWeb`, else `'android'`, `'ios'`,
or `Platform.operatingSystem`.

### Journey 3 — Sign-out / delete account / account switch

* `profile_page.dart:835` (sign-out) and `:875` (delete account) both
  `await PushService.instance.unbind()` **before** clearing the identity.
* `unbind()` (`push_service.dart:275-292`): cancels the refresh subscription,
  captures `phone`/`token`, clears both fields immediately, then — if both were
  set — `await _tokens.unregister(phone, token)`. Failures are swallowed
  ("best effort … the server prunes tokens FCM rejects anyway").
* Note: `unbind()` clears `_phone`/`_token` **before** awaiting the delete, so a
  failed delete leaves a live token row on the server that only FCM pruning will
  remove.
* Sign-out then calls `Session.signOut()`, removes `phone` from prefs, nulls
  `userPhone`/`isGuestUser`, and `restartApp(context)` (Phoenix rebirth).
* `NotificationsCubit.stop()` is **not** called on sign-out; the Phoenix rebirth
  rebuilds the provider tree instead.

### Journey 4 — Opening the inbox

1. User taps the bell in حسابي → `openNotificationsPage`.
   - Branch: already on the inbox route and it is current → nothing happens.
2. `NotificationsPage.initState`: attaches the scroll listener and calls
   `notificationsCubit.loadFirstPage()` (no `force`).
3. `loadFirstPage()` branches (`notifications_cubit.dart:285-331`):
   - `phone.isEmpty` (guest) → emit `NotificationsLoadedState(notifications: [], completed: true)` and return. The empty state renders.
   - `_loadingFirstPage` already true → return.
   - `!force && _isFresh` (loaded < **5 minutes** ago, `cacheTtl` at `:43`) → `_emitLoaded()` from memory, **zero reads**.
   - Otherwise: set `_loadingFirstPage`; if the in-memory list is empty emit `NotificationsLoadingState` (skeleton). Fetch one page.
4. Success: `notifications = _visible(page.notifications)`, `_cursor = page.cursor`,
   `completed = page.completed`, `_firstPageLoadedAt = now`, `_sort()`,
   `_emitLoaded()`.
5. Failure: log, **`_firstPageLoadedAt = null`** (never cache a failure), then
   - list empty → `NotificationsErrorState(code)` (full-page error), else
   - `NotificationsLoadedState(notifications, completed, error: code)` (keeps the list, shows the footer error).

### Journey 5 — Scrolling for more

1. Scroll within 200 px of the bottom → `loadMore()`.
2. Guards (`:335-337`): returns immediately if `phone.isEmpty`, `completed`,
   `_loadingMore`, `_loadingFirstPage`, or `_cursor == null`.
3. Emits `NotificationsLoadedState(..., loadingMore: true)` → footer spinner.
4. Fetches with `startAfter: cursor`.
5. Success: `_mergeAll(_visible(page.notifications))`;
   **`_cursor = page.cursor ?? _cursor`** (`:353`) — an empty page keeps the old
   cursor so a retry resumes rather than restarting the collection;
   `completed = page.completed`; `_emitLoaded()`.
6. Failure: `NotificationsLoadedState(..., error: code)` → footer error with
   "إعادة المحاولة", which calls `loadMore()` again.

### Journey 6 — Pull to refresh / retry

`onRefresh()` → `cubit.refresh()` → `loadFirstPage(force: true)`. Bypasses the
TTL. Same success/failure branches as Journey 4. The retry button on the
full-page error and on the empty-with-error state both call it.

### Journey 7 — Tapping a row

`openNotification(notification)` (`notifications_page.dart:129-156`):

1. **Re-entrancy guard**: `if (openingId != null) return;`.
2. `setState(() => openingId = notification.id)` — claimed **before the first
   await** (`:135`), or two quick taps both pass the guard and push the same
   route twice.
3. Capture `Navigator.of(context)` before any await.
4. `await notificationsCubit.markAsRead(notification)`.
5. `if (!mounted) return;`
6. **Branch A — no deep link** (`!notification.hasTarget`): return. The row is
   now read; nothing opens. (`hasTarget` = both `targetType` and `targetId`
   non-null and non-empty, `notification_model.dart:225-229`.)
7. `destination = await resolveTarget(notification)`; `if (!mounted) return;`
8. **Branch B — target gone** (`destination == null`):
   `showAlertToast('لم يعد هذا العنصر متاحا', context)`.
9. **Branch C** — `navigator.push(MaterialPageRoute(builder: … destination))`.
10. `finally`: `if (mounted) setState(() => openingId = null)`.

`resolveTarget` (`:160-201`), one document read each:

| `targetType` | Resolution | Destination |
| --- | --- | --- |
| `'worker'` | `cubit.loadTargetWorker(targetId)` → `users/{targetId}` | `EachWorkerPage(worker:)` |
| `'good'` | `NotificationTarget.split(targetId)` → `users/{ownerPhone}/goods/{date}` | `FullGoodPage(good:)` |
| `'request'` | `split` → `users/{customerPhone}/askedServices/{date}` | `FullAskedServcePoge(askedService:)` *(sic — the class name is misspelled in the source)* |
| `'sponsoredAd'` | `SponsoredCubit.loadById(targetId)` → `sponsoredAds/{id}` | `MultiBlocProvider([SponsoredCubit.value, UsersCubit.value]) → SponsoredAdPage(ad:)` |
| anything else (incl. `null`) | — | `null` → "لم يعد هذا العنصر متاحا" |

For `sponsoredAd`, **both cubits are read from context before the await**
(`:182-183`) — the widget can be disposed while the document is in flight.

### Journey 8 — Swipe to delete, with undo

`onDismissed(notification)` (`notifications_page.dart:93-126`):

1. `index = cubit.removeLocally(notification)` — the row leaves the list *this
   frame* (a `Dismissible` still in the tree on the next frame throws). The id
   is added to `_pendingDismissals`. **The server is not told yet.**
2. `index == -1` → return.
3. `ScaffoldMessenger.clearSnackBars()`, then show a `SnackBar`:
   - content: `Text('تم حذف الإشعار', textAlign: right)`
   - `duration: 4 seconds`, `behavior: floating`
   - action: `SnackBarAction(label: 'تراجع', onPressed: () => cubit.restoreLocally(index, notification))`
4. On `.closed`: **if the reason is not `SnackBarClosedReason.action`**, call
   `cubit.deleteFromServer(notification, restoreIndex: index)`. The cubit
   outlives the page, so the delete lands even if the user navigated away.
5. `deleteFromServer` failure → `restoreLocally(index, notification)` +
   `NotificationsActionFailureState(operation: 'dismiss')` → alert toast.

`restoreLocally` (`cubit:463-472`) removes the id from `_pendingDismissals`,
**returns early if a row with that id is already present** (guards a double
restore when an undo races the snackbar timeout), then inserts at
`index.clamp(0, notifications.length)`.

Note: ids stay in `_pendingDismissals` *after* the delete lands, so a
pre-delete unread snapshot delivered late cannot resurrect the row. Only an undo
removes an id. The set is cleared only by `stop()`.

### Journey 9 — Mark all as read

`markAllAsRead()` (`notifications_page.dart:86-91`):

1. `if (!cubit.hasUnread) return;` — the same predicate the button's enabled
   state uses, deliberately shared (`cubit:105-106`).
2. `await cubit.markAllAsRead()`.
3. `if (!mounted) return;` then `showDoneToast('تم تحديد الكل كمقروء', context)`.
   **The toast fires whether or not the write succeeded** — the failure path
   emits its own `ActionFailure` state, so both toasts can appear.

Cubit side (`:405-429`): snapshots `previous`, optimistically flips every row to
`read: true`, `_emitLoaded()`, then `notificationsFirestore.markAllAsRead(phone)`.
On failure it restores `previous` exactly, re-emits, and emits
`NotificationsActionFailureState(operation: 'markAllAsRead')`.

### Journey 10 — A push arrives while the app is in the foreground

`_handleForeground(message)` (`push_service.dart:300-337`):

1. `onForegroundMessage?.call(message)` — **this hook is declared and never
   assigned anywhere in the app** (verified: only the declaration at `:98` and
   the call at `:301` exist). Port it as a no-op extension point.
2. **iOS branch**: `if (_systemDrawsForegroundBanner) return;` — the OS draws it.
3. `type = notificationTypeFromWire(data['type'])`.
4. **Mute branch**: `if (!NotificationPrefs.instance.allows(type)) return;` —
   the same mute the inbox honours. The push itself already arrived; only the
   in-app banner is suppressed.
5. `context = navigatorKey.currentContext`; null → return.
6. **Update-wall branch**: `if (AppVersionGate.current.mustUpdate) return;` with
   a debug log. `UpdateRequiredPage` replaces the root route, and a tap would
   push a screen *on top* of the wall into an app whose every write the rules
   refuse.
7. `PushBanner.show(context, title: (alert?.title ?? '').trim().isEmpty ? 'مقاولون' : alert.title!, body: alert?.body ?? '', type: type, onTap: () => _handleTap(message))`.

### Journey 11 — Tapping a push (background → foreground)

`FirebaseMessaging.onMessageOpenedApp` → `_handleTap(message)`
(`push_service.dart:344-386`):

1. `targetType = data['targetType'] ?? ''`, `targetId = data['targetId'] ?? ''`
   (both stringified).
2. `context = navigatorKey.currentContext`; null → return (**the message is
   dropped**).
3. **Chat branch**: `targetType == 'chat' && targetId.isNotEmpty` →
   `_openChat(context, chatId: targetId, data: data)`:
   - `myPhone = _phone`, `otherPhone = data['senderPhone']`. If either is empty →
     `openNotificationsPage(context)` instead.
   - Otherwise push `ChatRoomPage(chatId, myPhone, otherPhone, otherName: data['senderName'] ?: otherPhone)` inside a `BlocProvider<ChatCubit>.value`.
4. **Report branch**: `targetType == 'report'` (constant `_reportTarget` at
   `:390`, push-only — nothing ever stores it) and `data['reportedPhone']`
   non-empty → `_openWorker(context, reported)`.
   - `_openWorker` reads `NotificationsCubit` **before** the await, calls
     `loadTargetWorker(phone)`, then `_routeToWorker`, which **re-reads
     `navigatorKey.currentContext`** after the await (the screen underneath may
     have changed) and pushes `EachWorkerPage`, or falls back to
     `openNotificationsPage` when the account is gone.
   - If `reportedPhone` is empty the branch falls through to step 6.
5. `if (targetType.isEmpty) debugPrint('Push tap without a target: …')`.
6. **Default**: `openNotificationsPage(context)`. Every non-chat, non-report tap
   opens the inbox, which already knows how to resolve every target type — one
   deep-link path instead of two that can disagree.

### Journey 12 — Tapping a push that launched a terminated app

1. `initialize()` reads `_launchMessage = await _messaging.getInitialMessage()`
   inside a try/catch (`:145-149`). FCM delivers this **exactly once** and
   never on `onMessageOpenedApp`.
2. It is **parked, not handled** — `initialize()` runs before `runApp`, so
   `navigatorKey.currentContext` is null and `_handleTap` would take its early
   return every time. That was the bug: a cold-start tap opened the app and
   threw the notification away.
3. `SplashPage._leave()` schedules `routeLaunchTap(phone: userPhone)` 340 ms
   after the cross-fade begins.
4. `routeLaunchTap` (`:163-175`):
   - Reads and **nulls `_launchMessage` unconditionally** — a launch tap is
     one-shot and a second call must not reopen the same screen.
   - Returns if the message is null, or `phone` is null/empty (guest or
     signed-out launch): there is no inbox without an account.
   - **If `_phone` is still empty, sets it from the passed phone** (`:172`) —
     `bind()` may not have finished (it awaits a permission prompt), and
     `_openChat` needs the number *now*.
   - `_handleTap(message)`.

### Journey 13 — A push arrives while the app is terminated or backgrounded

`firebaseMessagingBackgroundHandler` (`push_service.dart:33-36`), a top-level
`@pragma('vm:entry-point')` function running in a **separate isolate** with no
cubits, no navigator and no `Firebase.initializeApp` from `main`.

It does one thing: `debugPrint('Push received in background: ${message.messageId}')`.
Every push this app sends carries a `notification` block, so Android and iOS
draw the tray entry themselves without waking Dart at all. The handler exists so
a data-only or silent push has somewhere defined to land.

### Journey 14 — Muting a channel

1. حسابي → إعدادات الإشعارات.
2. Toggling a switch calls `NotificationPrefs.instance.setMuted(channel, !next)`.
3. `setMuted` (`notification_prefs.dart:172-179`):
   - `!channel.canMute` → return (only `messages` fails this).
   - `changed = muted ? _muted.add(c) : _muted.remove(c)`; `!changed` → return
     (no write, no notify).
   - `await _persist()` (writes `SharedPreferences` string-list
     `mutedNotificationChannels` of `channel.name` values), then
     `notifyListeners()`.
4. The screen's `AnimatedBuilder(animation: NotificationPrefs.instance)`
   rebuilds.
5. `NotificationsCubit._onFilterChanged` fires (registered in `start`) and:
   - `_applyUnread()` — recomputes the badge from the **unfiltered**
     `_lastUnread` against the new filter, so an *unmute* restores the count
     immediately with zero reads.
   - `notifications = _visible(notifications)` — the loaded list can only shrink.
   - **`_firstPageLoadedAt = null`** — the cache stamp is dropped, so the next
     inbox visit re-reads its first page rather than serving a list missing the
     rows just unhidden.
   - `_emitLoaded()` only if the length changed.
6. Foreground banners for that channel stop (Journey 10, step 4).
7. **Push delivery itself does not stop.** This is stated in the UI
   (`_honestyNote`) rather than hidden.

### Journey 15 — Blocking somebody

`BlockedUsers.instance` is a `ChangeNotifier` singleton the cubit also listens to
(`cubit:128`). Blocking triggers exactly the same `_onFilterChanged` path as
Journey 14, step 5 — rows whose `actorPhone` is blocked disappear and the badge
recomputes, with no read. On the server, `hasBlocked()` suppresses the *push*
(§5.1) while leaving the inbox document in place.

### Journey 16 — A new notification arrives while the inbox is open

1. The capped unread listener delivers a snapshot.
2. `_onUnreadSnapshot` (`cubit:188-198`): stores `_lastUnread`, calls
   `_applyUnread()` (which recomputes and **always emits**
   `NotificationsUnreadState`), then:
   - `if (!hasLoadedOnce || unread.isEmpty) return;`
   - `if (_mergeAll(unread)) _emitLoaded();`
3. `_mergeAll` (`:257-273`) skips ids in `_pendingDismissals`, appends unknown
   ids, replaces an existing entry **only when its `read` flag differs**, and
   sorts newest-first if anything changed.
4. The badge documents were already billed by the listener, so folding them in
   costs no extra read.

### Journey 17 — Sending a notification (any feature)

Every feature calls one of three shapes:

| Call | Where | Behaviour |
| --- | --- | --- |
| `NotificationsCubit.sendEvent(recipientPhone, event)` | UI-layer flows | wraps `sendNotification`; returns `bool`; on failure emits `NotificationsActionFailureState(operation: 'sendNotification')` and returns `false` |
| `NotificationsFirestore.createEvent(recipientPhone, event)` | cubit-layer flows | one write, throws on failure; callers wrap in try/catch and log |
| `NotificationsFirestore.createEventForMany(recipients, event, excludePhone)` | fan-outs | dedupes, drops blanks, removes `excludePhone`, batches by 400 |

`sendNotification` (`cubit:504-540`) additionally merges the created row into the
local list when `recipientPhone == phone && hasLoadedOnce` — writing into one's
own inbox is unusual but supported (the welcome notice).

`sendEventToMany` (`cubit:569-588`) defaults `excludePhone` to the cubit's own
`phone` and returns `0` on failure after emitting an `ActionFailure`.

`UsersCubit._notify` (`user_cubit.dart:2170-2183`) refuses `recipient.isEmpty ||
recipient == phone` — nobody is told about their own action, and it would be a
billed write.

`UsersCubit._notifyApplicants` (`:2195-2218`) reads the applicants (or takes a
pre-read list — the delete flow **must** pass one, since the applicants have to
be read before the request goes away) and fans out with
`excludePhone: phone`.

### Journey 18 — Welcome notice on account creation

`AuthCubit.storeUserDataFromCubit` (`auth_cubit.dart:69-83`): after
`usersFirestore.storeUserData`, it `createEvent`s `NotificationEvents.welcome`
into the *new user's own* inbox, inside a try/catch that only logs.

**It is deliberately the one notification that never arrives as a push**: no
device token is on file yet (`PushService.bind` runs when the home shell first
builds, a moment later), so it lands as an inbox row and an unread badge — the
new user's first sight of the inbox is something in it.

### Journey 19 — Inviting one contractor to bid (dedupe)

`UsersCubit.inviteContractorToBid` (`user_cubit.dart:918-946`):

1. `contractorPhone.isEmpty` → `false`.
2. `contractorPhone == askedService.customerPhone` → `false`.
3. `SharedPreferences` key `'invited|{serviceDate}|{contractorPhone}'`; already
   `true` → return `false` (caller says so rather than reporting a send that did
   not happen). One invite per project per contractor, ever, **from this device**.
4. `createEvent(invitedToBid)`.
5. **Only after the write lands**, `prefs.setBool(key, true)` — a failed send can
   be retried.

---

## 3. State model

### 3.1 `NotificationsStates` (`notifications_states.dart`)

None of these implement `==`, so **every emit is a distinct object and always
rebuilds** its listeners (Bloc's `emit` compares by identity/equality).

| Class | Fields | Meaning |
| --- | --- | --- |
| `NotificationsInitialState` | — | constructed state, before `start`/`loadFirstPage` |
| `NotificationsLoadingState` | — | first page in flight, nothing cached to show |
| `NotificationsLoadedState` | `notifications: List<NotificationModel>`, `completed: bool`, `loadingMore: bool = false`, `error: String?` | the list, in every non-empty situation. `hasError => error != null`, `isEmpty => notifications.isEmpty` |
| `NotificationsErrorState` | `error: String` | first page failed with nothing cached |
| `NotificationsUnreadState` | `unreadCount: int`, `capped: bool` | badge-only update |
| `NotificationsActionFailureState` | `operation: String`, `error: String` | a write failed |

`error` carries a `FirebaseException.code` where available
(`unavailable`, `permission-denied`, …) and otherwise `error.toString()`
(`cubit:649-654`).

`operation` is one of: `'watchUnreadCount'`, `'markAsRead'`, `'markAllAsRead'`,
`'dismiss'`, `'sendNotification'`, `'sendEventToMany'`.

### 3.2 `NotificationsCubit` instance fields

| Field | Type | Notes |
| --- | --- | --- |
| `phone` | `String` | `''` for a guest. **Not `late`** — guests never sign in, and a `late` field would make every guest-triggered call a `LateInitializationError` (`:49`) |
| `notifications` | `List<NotificationModel>` | the filtered, sorted, newest-first list |
| `unreadCount` | `int` | saturates at 20 |
| `unreadCapped` | `bool` | true only when the count is still honest as "20+" |
| `completed` | `bool` | server has nothing more |
| `_unreadSubscription` | `StreamSubscription<UnreadSnapshot>?` | the single live listener |
| `_cursor` | `DocumentSnapshot?` | pagination cursor |
| `_firstPageLoadedAt` | `DateTime?` | cache stamp; `hasLoadedOnce => != null` |
| `_lastUnread` | `UnreadSnapshot` | **kept unfiltered**, so a block/mute change can be re-derived with no read (`:65-71`) |
| `_watchingFilters` | `bool` | whether `_onFilterChanged` is attached to both singletons |
| `_loadingFirstPage`, `_loadingMore` | `bool` | concurrency guards |
| `_pendingDismissals` | `Set<String>` | ids removed locally whose delete has not been undone |

Derived:

* `hasLoadedOnce => _firstPageLoadedAt != null`
* `_isFresh => loadedAt != null && now - loadedAt < 5 minutes`
* `hasUnread => unreadCount > 0 || notifications.any((n) => !n.read)` — **two
  sources deliberately** (`:91-106`): `unreadCount` is authoritative but is
  still `0` between `start()` and the stream's first snapshot, and the list
  covers both that window and an inbox with more than 20 unread. Exposed rather
  than re-derived so the button's enabled state, the tap guard and
  `markAllAsRead`'s early return cannot disagree — they previously did, and the
  control looked live, did nothing, and showed no toast to say why.

### 3.3 Transitions

| Trigger | Guard | Emits |
| --- | --- | --- |
| `start(phone)` | `phone.isEmpty` → nothing; same phone + live subscription → nothing (idempotent) | none directly |
| badge snapshot | always | `NotificationsUnreadState`, plus `NotificationsLoadedState` if `hasLoadedOnce && merge changed something` |
| badge stream error | — | `NotificationsActionFailureState('watchUnreadCount', code)`. **The badge is never silently zeroed** |
| `loadFirstPage()` guest | — | `NotificationsLoadedState([], completed: true)` |
| `loadFirstPage()` fresh | — | `NotificationsLoadedState(cached)` |
| `loadFirstPage()` cold, empty list | — | `NotificationsLoadingState` → `NotificationsLoadedState` \| `NotificationsErrorState` |
| `loadFirstPage()` cold, non-empty list | — | (no loading state) → `NotificationsLoadedState` (with `error` on failure) |
| `loadMore()` | five guards, see §2.5 | `Loaded(loadingMore: true)` → `Loaded` (with `error` on failure) |
| `markAsRead(n)` | `n.read || phone.isEmpty` → nothing | optimistic `Loaded`; on failure rollback `Loaded` + `ActionFailure('markAsRead')` |
| `markAllAsRead()` | `phone.isEmpty \|\| !hasUnread` → nothing | optimistic `Loaded`; on failure restore `Loaded` + `ActionFailure('markAllAsRead')` |
| `removeLocally(n)` | `phone.isEmpty` or id absent → `-1` | `Loaded` |
| `restoreLocally(i, n)` | id already present → nothing | `Loaded` |
| `deleteFromServer(n)` | `phone.isEmpty` → nothing | on failure: `restoreLocally` (`Loaded`) + `ActionFailure('dismiss')` |
| `_onFilterChanged()` | `isClosed` → nothing | always `NotificationsUnreadState`; `Loaded` only if the list length changed |
| `sendNotification(...)` | `recipientPhone.isEmpty` → `false` | on self-write + loaded: `Loaded`; on failure: `ActionFailure('sendNotification')` |
| `sendEventToMany(...)` | — | on failure: `ActionFailure('sendEventToMany')` |
| `stop()` | — | none (resets every field, clears `_pendingDismissals`) |
| `close()` | — | cancels the subscription and **detaches both singleton listeners**, or the cubit would be kept alive and fired into after close (`:661-673`) |

Every emit from an async continuation or stream callback goes through
`_safeEmit`, which returns early when `isClosed` (`:643-646`).

### 3.4 `NotificationChannel` and `NotificationPrefs`

`NotificationChannel` (4 values, `notification_prefs.dart:14-66`), rendered in
declaration order:

| Value | `label` | `description` | `canMute` |
| --- | --- | --- | --- |
| `matchingProjects` | مشاريع جديدة | يصلك إشعار عند نشر أي مشروع جديد على المنصة | true |
| `myWork` | تحديثات أعمالك وعروضك | قبول عروضك، ومراحل التنفيذ والدفعات | true |
| `reputationAndLeads` | التقييمات والتعليقات والاهتمام | عند تقييمك أو التعليق على ملفك أو الاهتمام بمنتجاتك | true |
| `messages` | الرسائل | رسائل المحادثات المباشرة | **false** |

The first row's words are those of 10 Nov 2026, when publishing a project began to tell every contractor
(0392) rather than up to 25 in the matching trades; until then it read «مشاريع جديدة تناسب تخصصك» /
«يصلك إشعار عند نشر مشروع في أحد تخصصاتك». The site's `CHANNEL_LABEL` and `CHANNEL_DESCRIPTION` in
`src/lib/prefs.ts` are held to the Dart's by `notificationPrefsCopy.test.ts`.

`messages` cannot be muted, and is listed anyway with the switch fixed on, so
"why am I still getting these?" has a visible answer instead of looking like a
bug.

`channelFor(NotificationType)` — a **total** function (`:73-115`):

| Type | Channel |
| --- | --- |
| `newMessage` | `messages` |
| `newRating`, `newComment`, `goodInterest`, `contactRequest` | `reputationAndLeads` |
| `applicationUpdate`, `requestUpdate` | `myWork` |
| `matchingProject` | `matchingProjects` |
| `serviceRequested` | `myWork` |
| `sponsoredAdUpdate` | `myWork` |
| `system` | `myWork` |

`matchingProject` exists **only** so this table has exactly one type routing to
`matchingProjects`. Before it was split out, the fan-out wrote
`serviceRequested`, `matchingProjects` was reachable from no type at all, and
the first switch on the settings screen did nothing whatsoever
(`notification_model.dart:15-31`, `notification_prefs.dart:94-102`,
`backend/functions/index.js:1265-1275`).

`NotificationPrefs` (a `ChangeNotifier` singleton, `:128-200`):

* Storage: `SharedPreferences` string-list under key
  **`mutedNotificationChannels`**, values are `channel.name`
  (`matchingProjects` | `myWork` | `reputationAndLeads` | `messages`).
* `load()` never throws — a device that cannot read its own prefs must still
  launch, and the cost is that everything stays on. It also **drops any stored
  channel whose `canMute` is now false**, so a channel that stopped being
  mutable cannot stay muted from an old install (`:163-164`).
* `isMuted(c) => c.canMute && _muted.contains(c)`; `isEnabled = !isMuted`;
  `allows(type) => !isMuted(channelFor(type))`; `mutedCount => _muted.length`.
* Unknown stored names are silently dropped (`_channelFromName` returns null).

### 3.5 `PushService` state

Singleton, deliberately **not** a cubit and not in the widget tree: a token
refresh and a launch tap both arrive outside any widget's lifetime.

| Field | Meaning |
| --- | --- |
| `navigatorKey` | `GlobalKey<NavigatorState>` assigned to `MaterialApp.navigatorKey` |
| `_phone` | phone the current token is filed under, `''` when signed out |
| `_token` | last token FCM handed out (lets `_syncToken` skip a no-op write and `unbind` delete the right doc) |
| `_launchMessage` | a tap that *launched* the app, parked until `routeLaunchTap` spends it |
| `_initialized` | one-time-setup flag |
| `_refreshSub`, `_openedSub`, `_foregroundSub` | the three FCM subscriptions |
| `onForegroundMessage` | optional callback — **never assigned in this codebase** |

`FirebaseMessaging.instance` and `PushTokensFirestore()` are resolved **lazily
per use**, never held as fields: both throw `[core/no-app]` until
`Firebase.initializeApp` has run, and as eager fields they made *constructing the
singleton* depend on Firebase — so `MaterialApp`, which only wants
`navigatorKey`, could not be built without it (`:55-65`).

### 3.6 `NotificationModel`

`lib/data/models/notification_model.dart:182-276`.

| Field | Type | Source |
| --- | --- | --- |
| `id` | `String` | **the `DocumentSnapshot` id, never the body** — it cannot drift from the path writes target |
| `type` | `NotificationType` | `notificationTypeFromWire(e['type'])` |
| `title` | `String` | `asString` |
| `body` | `String` | `asString` |
| `read` | `bool` | `asBool` (accepts `true`/`false`, numbers ≠ 0, `'true'`/`'false'`) |
| `createdAt` | `DateTime` | `parseNotificationDate` |
| `targetId` | `String?` | null when absent **or blank** |
| `targetType` | `String?` | same |
| `actorPhone` | `String?` | same; null for a system notice nobody triggered |

`notificationTypeFromWire` falls back to `NotificationType.system` for any
unknown string — a document written by a newer build (or hand-edited in the
console) must never take the inbox down.

`parseNotificationDate(value, {fallback})` (`:292-308`) accepts, in order:
`Timestamp` → `.toDate()`; `DateTime`; a finite `num` (**< 1e11 is read as
seconds and multiplied by 1000**, otherwise milliseconds; `raw.abs()` is used for
the threshold test but `raw` for the value); a parseable ISO `String`; else
`fallback ?? DateTime.now()`. Falling back to *now* keeps a broken row at the
top of the newest-first list instead of dropping it into 1970.

`toJson()` writes all eight fields, `createdAt` as `Timestamp.fromDate` — but
every writer then overwrites that key with `FieldValue.serverTimestamp()`.

`copyWith` only accepts `id` and `read`.

### 3.7 `NotificationTarget` encoding

`notification_model.dart:117-161`.

| Constant | Value | `targetId` shape |
| --- | --- | --- |
| `worker` | `'worker'` | bare phone, `+9665…` |
| `good` | `'good'` | `'{ownerPhone}/{goodDate}'` |
| `request` | `'request'` | `'{customerPhone}/{askedServiceDate}'` |
| `chat` | `'chat'` | the deterministic `chats/{chatId}` id — **push payloads only, never stored** |
| `sponsoredAd` | `'sponsoredAd'` | the `sponsoredAds/{id}` doc id alone (top-level collection, so there is no owner half) |

> ### THREE OF THESE SHAPES CONTAIN A PHONE, so no URL may carry one
>
> `worker` is a bare number and `good` and `request` embed one. A `targetId` is
> therefore never safe in a URL: it would reach the address bar, browser history,
> the `Referer` header of the next navigation, and every proxy access log.
>
> **The rebuild must resolve a target, not link to one.** The API endpoint is
> `POST /api/v1/resolve` — a POST rather than the `GET /resolve?type&id` the
> migration plan specifies, precisely because a querystring is logged exactly as a
> path is. A link cannot call it, because a link is a GET.
>
> This holds today only because notifications are RESOLVED by a tap and never
> DELIVERED as a URL. A push carrying a deep link, or an email linking straight to
> a target, would put the phone back into a logged GET. **If a delivery path ever
> needs a URL, that URL must carry a phone-free token and not the raw target.**
>
> Today's webapp inbox composes every destination from the row itself, in the
> page on the server (`app/me/notifications/page.tsx`: `notificationHref` for a
> Firestore row, `apiNotificationHref` for a row of the new backend, by its id —
> W-2y). A Firestore row's address is resolved by nobody: it needs no GET. A row
> of the new backend's IS a GET the server resolves — `/requests/<uuid>` answers a
> permanent redirect to the request's slug — and the rule above still holds,
> because that URL carries the target's uuid, which is phone-free, and never the
> raw target. The list (`components/me/NotificationList.tsx`) draws the address it
> is handed. It
> is also where this went wrong once: the `request` arm passed
> the whole `{customerPhone}/{date}` where the slug is the date alone — a dead
> link on every request notification, with the customer's phone in the href. See
> `lib/models/notification.ts`.

* `compose(ownerPhone, date) => '$ownerPhone/$date'`.
* `split(targetId)` finds the **last** `'/'`; returns `null` when
  `separator <= 0` or `separator == length - 1`. A phone number and a Firestore
  document id can neither contain `/`, which is what makes the last one
  unambiguous.
* The composite form keeps deep-linking to exactly **one** document read: the
  full path is already known, so no collection-group lookup is needed.
* `onAskedServiceCreated` wrote `'|'` as the separator for months; `split`
  returns `null` for that, so the highest-volume notification in the app
  resolved to nothing and answered every tap with "لم يعد هذا العنصر متاحا".
  Asserted on both sides now (`test/notification_events_test.dart:150-186`,
  `backend/rules-tests/fanout.test.js`).

---

## 4. Firestore reads and writes

All paths are keyed by phone string. `NotificationsFirestore._inbox(phone)`
throws `ArgumentError.value(phone, 'phone', 'Notifications require a signed-in
user (a non-empty phone).')` for an empty phone; `PushTokensFirestore._tokens`
throws the analogous `'A push token belongs to a signed-in user (a non-empty
phone).'`

### 4.1 Collections

| Path | Contents |
| --- | --- |
| `users/{phone}/notifications/{autoId}` | the inbox. Fields: `type`, `title`, `body`, `read`, `createdAt`, `targetId`, `targetType`, `actorPhone` |
| `users/{phone}/fcmTokens/{tokenId}` | one document per device. Fields: `token`, `platform`, `updatedAt`. `tokenId = token.replaceAll('/', '_')` |
| `users/{phone}/blocked/{blockedPhone}` | read by `hasBlocked` in the functions (one doc, known path — no query, no index) |
| `users/{ownerPhone}/goods/{date}` | `good` deep-link target |
| `users/{customerPhone}/askedServices/{date}` | `request` deep-link target |
| `users/{phone}` | `worker` deep-link target |
| `sponsoredAds/{id}` | `sponsoredAd` deep-link target |

### 4.2 Constants

```
NotificationsFirestore.pageSize        = 20   // documents per inbox page
NotificationsFirestore.unreadBadgeCap  = 20   // badge query limit → "20+"
NotificationsFirestore._markAllBatchSize = 400 // Firestore hard-caps a batch at 500
```

### 4.3 Reads

**Inbox page** — `fetchPage({phone, startAfter})` (`:123-146`):

```
users/{phone}/notifications
  .orderBy('createdAt', descending: true)
  .limit(20)
  [.startAfterDocument(startAfter)]
  .get()
```

* Empty result → `NotificationsPageResult.empty` (`notifications: []`,
  `cursor: null`, `completed: true`). **Never `.last` on an unchecked list** — an
  empty page is end-of-data, not `Bad state: No element`.
* Otherwise `cursor = snapshot.docs.last`,
  **`completed = snapshot.docs.length < 20`**. A short page already proves the
  end of the data, so there is no `count()` aggregation (which would be a second
  billed operation per page).
* The cursor is returned to the caller rather than cached in a field, because
  "two screens holding one shared cursor is exactly what made the older list
  queries skip and duplicate pages" (`:118-122`).

**Badge listener** — `watchUnreadCount(phone)` (`:174-188`):

```
users/{phone}/notifications
  .where('read', isEqualTo: false)
  .limit(20)
  .snapshots()
```

mapped to `UnreadSnapshot(count: docs.length, capped: docs.length >= 20,
unread: docs.map(_toModel))`.

* **There is intentionally no `orderBy`** (`:167-171`): combining an equality
  filter with an order on a different field would require a composite index
  created by hand, and a missing index fails *in production only*. A badge does
  not need ordering. Confirmed: `firestore.indexes.json` contains no
  `notifications` entry.
* Rejected alternative, documented at `:148-166`: a counter document kept with
  `FieldValue.increment` — one read per launch, but every producer would have to
  maintain it transactionally and any missed decrement leaves a badge that never
  clears.
* Costs at most 20 reads on attach and then only deltas, and it carries the
  unread documents for free, which the cubit folds into the list.

**Deep links** — exactly one document read each, **on tap only**:

```
users/{ownerPhone}/goods/{date}          → GoodModel.fromJson(data)   | null
users/{customerPhone}/askedServices/{d}  → AskedService.fromJson(data)| null
users/{phone}                            → UserModel.fromJson(data)
```

`getEachWorkerData` **throws `StateError('No user document found for $phone.')`**
when the document is missing (`users_firestore.dart:415-424`);
`loadTargetWorker` catches it and returns `null`, so a deleted account and a
network failure are indistinguishable to the UI — both show "لم يعد هذا العنصر
متاحا".

**Mark-all drain query** — inside `markAllAsRead` (`:205-227`):

```
users/{phone}/notifications.where('read', isEqualTo: false).limit(400).get()
```

repeated in a loop until a short page.

**Applicant fan-out read** — `UsersCubit._notifyApplicants` calls
`usersFirestore.fetchAskedServiceApplications(customerPhone, serviceDate)`
(documented as "one query (up to 50 documents)"), reserved for the three things
that genuinely invalidate an offer somebody already made.

**Server-side reads** (Admin SDK, bypasses rules):

```
users/{phone}/fcmTokens              .get()   // tokensFor(), all docs
users/{recipient}/blocked/{actor}    .get()   // hasBlocked(), one doc
chats/{chatId}                       .get()   // onChatMessageCreated
users .where('wasCustomer','==',false)
      .where('services','array-contains',trade)
      [.where('location','==',location)]
      .orderBy('date','desc').limit(12)       // onAskedServiceCreated, ≤5 times
```

### 4.4 Writes

| Operation | Path | Payload / effect |
| --- | --- | --- |
| `create` / `createEvent` | `users/{recipient}/notifications/{autoId}` (`.doc()` then `.set(data)`) | full `toJson()` with `createdAt` replaced by `FieldValue.serverTimestamp()`. Returns the model with the **local** `DateTime.now()` for optimistic display |
| `createEventForMany` | same, batched | dedupes recipients (`Set`), trims, drops blanks, removes `excludePhone`, then `WriteBatch` chunks of 400. Returns the number of inboxes written |
| `markAsRead` | `users/{phone}/notifications/{id}` | `.update({'read': true})`. Callers must skip already-read entries — re-writing `read: true` is a billed write that changes nothing |
| `markAllAsRead` | same collection | loop: query 400 unread → `WriteBatch` of `.update({'read': true})` → commit. Returns the count. Still one billed write per document (Firestore has no bulk-update primitive), but one round trip and atomic per batch |
| `delete` | `users/{phone}/notifications/{id}` | `.delete()` |
| `register` | `users/{phone}/fcmTokens/{token.replaceAll('/','_')}` | `.set({token, platform, updatedAt: serverTimestamp()}, SetOptions(merge: true))`. Keyed by the token itself so a device re-registering overwrites its own row — which is what stops a user who reinstalls four times receiving everything four times |
| `unregister` | same doc | `.delete()`. No-op when `token.isEmpty` |

Server-side writes are in §5.

`deleteAccount` (callable) purges `notifications` and `fcmTokens` among
`ACCOUNT_SUBCOLLECTIONS` (`backend/functions/index.js:2164-2177`), 300 documents per
commit, 45 s budget, resumable.

### 4.5 Pagination cursor model, precisely

* The cursor is a **`DocumentSnapshot`**, not a value — `startAfterDocument`.
  A web rebuild using the modular SDK needs the same: keep the last
  `QueryDocumentSnapshot` of each page and pass it to `startAfter(...)`.
* First page: no cursor. Subsequent: `startAfter(lastDocOfPreviousPage)`.
* `completed` is derived from page length, never from a count.
* On an empty later page the cubit **keeps the previous cursor**
  (`_cursor = page.cursor ?? _cursor`), so a retry resumes.
* `refresh()` does **not** reset `_cursor` explicitly — `loadFirstPage` assigns
  `_cursor = page.cursor` from the fresh first page, which is correct, but if
  the refresh *fails* the old cursor survives and still points into the old
  result set.

---

## 5. Cloud Function calls

Nothing in this area is a callable the client invokes. Push is entirely
**trigger-driven off Firestore writes**, which is the whole contract: a feature
that writes one inbox document gets push for free and never touches a device
token, an API key, or the network. The client is forbidden from posting to FCM
directly — the old build shipped a hard-coded server key inside the APK and
posted to `https://fcm.googleapis.com/fcm/send`, an endpoint decommissioned in
June 2024 (`notification_model.dart:163-181`).

All triggers are v2, `region: 'us-central1'` (`TRIGGER_REGION`,
`backend/functions/index.js:504`).

### 5.1 `onNotificationCreated` — the single fan-out point

`backend/functions/index.js:693-742`. Trigger:
`onDocumentCreated('users/{phone}/notifications/{notificationId}')`.

```
1. snapshot missing            → return
2. title/body coerced to string; if both empty → return
3. hasBlocked(phone, notification.actorPhone) → log
   'onNotificationCreated suppressed by block' and return
   (the inbox row is LEFT IN PLACE — deleting it would fight the
    client's own local-first hiding and destroy the record on unblock)
4. pushToUser(phone, {title: title || 'مقاولون', body, data: {…}})
5. console.log('onNotificationCreated', {phone, delivered, type})
```

Data payload (mirrors the inbox document so a tap on the push and a tap on the
row resolve identically):

```json
{ "type": "<wire type>",
  "targetId": "<as stored>",
  "targetType": "<as stored>",
  "notificationId": "<doc id>" }
```

`stringifyData` (`:607-616`) drops `undefined`/`null` keys and `String()`s the
rest — FCM's data payload must be flat strings, and a number or null throws at
send time, failing the whole multicast rather than one field.

### 5.2 `pushToUser(phone, {title, body, data})`

`backend/functions/index.js:620-690`. Returns the number of devices that accepted.

1. `tokensFor(phone)` — reads **all** of `users/{phone}/fcmTokens`, keeping
   `{token, ref}` pairs for string, non-empty `token` fields. The refs come back
   with the tokens so a dead one can be deleted without a second lookup.
2. No tokens → return `0`.
3. `chunk(rows, 500)` (`FCM_MULTICAST_LIMIT`), and for each chunk
   `messaging.sendEachForMulticast({...})`:

```js
{
  tokens: [...],
  notification: { title, body },
  data: payload,
  android: {
    priority: 'high',
    notification: { channelId: 'mokawlon_default', sound: 'default' }
  },
  apns: { payload: { aps: { sound: 'default' } } }
}
```

* `channelId` **must** match the channel declared in `AndroidManifest.xml`
  (`android/app/src/main/AndroidManifest.xml:96`, and
  `MainActivity.kt:53 DEFAULT_CHANNEL_ID`), or Android 8+ drops the
  notification into a channel the user has never seen and cannot have allowed.
* **No `badge` key on APNs, deliberately** (`:645-655`). It used to be hardcoded
  to `1`, which is a count of nothing: iOS *sets* the icon badge to whatever
  arrives and nothing ever cleared it, so the first push an install received left
  a "1" on the icon for the life of that install. A truthful number would cost
  an aggregation read per push on the most expensive path in the app, and the
  in-app bell already carries the real count. Omitting the key leaves the badge
  untouched rather than permanently wrong.

4. A **whole-batch** throw is logged (`'pushToUser batch failed'`) and the loop
   `continue`s — it is a transport or credentials problem, never a reason to
   delete tokens.
5. Per-response: success → `delivered++`; failure whose `error.code` is in
   `DEAD_TOKEN_CODES` → queue the ref for deletion; anything else →
   `console.warn('push failed', {phone, code})`.

```js
DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);
```

6. Dead refs are deleted with `Promise.all(...).catch(() => {})` on every level —
   pruning is housekeeping and must not fail a delivery that already succeeded.

### 5.3 `hasBlocked(recipient, actor)`

`backend/functions/index.js:593-605`. `false` immediately when either is falsy or they
are equal. Otherwise reads `users/{recipient}/blocked/{actor}` and returns
`doc.exists`.

**Fails open on error**: a Firestore blip must not silence every notification in
the app. The cost of the rare wrong call is one push that should have been
suppressed; the cost of failing closed is a notification system that goes quiet
whenever a read fails.

Enforced server-side as well as client-side because a push is the one place the
client cannot filter — the notification is drawn by the OS, from the tray,
whether or not the app is running (App Store Guideline 1.2).

### 5.4 `onAskedServiceCreated` — the matching-projects fan-out

`backend/functions/index.js:1160-1310`. Trigger:
`onDocumentCreated('users/{phone}/askedServices/{serviceDate}')`.

Bounds (`:513-516`): `MAX_TRADES_PER_PROJECT = 5`, `PER_TRADE_LIMIT = 12`,
`MAX_ANNOUNCE_RECIPIENTS = 25`.

1. `trades` = `project.services` filtered to non-blank strings, trimmed, sliced
   to 5. **Empty → return** ("an uncategorised project names nobody in
   particular; notifying every contractor in the country would be spam").
2. For each trade (stopping once `matched.size >= 25`):

```js
users.where('wasCustomer','==',false)
     .where('services','array-contains',trade)
     [.where('location','==',location)]      // only if location && location !== 'الكل'
     .orderBy('date','desc').limit(12).get()
```

   A per-trade `try/catch` — one trade failing must not lose the others.
3. Per document: skip when `phone` is empty, `phone === customerPhone`,
   `contractor.isAvailable === false`, or already matched.
   **`isAvailable` is filtered in JS, not in the query**, because Firestore
   excludes documents missing a field entirely and every account predates the
   flag (`:1225-1228`; asserted in `backend/rules-tests/fanout.test.js`).
4. `matched` is a `Map<phone, trade>` — a كهربائي does not need telling that a
   project also wants a plasterer, and it deduplicates across trades.
5. Nothing matched → log and return.
6. One `WriteBatch` per 500 (`FIRESTORE_BATCH_LIMIT`), writing to
   `users/{phone}/notifications/{autoId}`:

```js
{ type: 'matchingProject',
  title: 'مشروع جديد يناسب تخصصك',
  body: announceBody({trade, location, budgetMax}),
  read: false,
  createdAt: FieldValue.serverTimestamp(),
  targetId: `${customerPhone}/${serviceDate}`,
  targetType: 'request',
  actorPhone: customerPhone }
```

7. It **writes inbox documents and stops**. Each one triggers
   `onNotificationCreated`, which is the single fan-out point — so blocks,
   dead-token pruning and the payload shape all keep working exactly once, in
   one place.

`announceBody({trade, location, budgetMax})` (`:534-538`):

```
`تم نشر مشروع "${trade}"${where}${budget}. قدّم عرضك الآن`
where  = location.trim() ? ` في ${location.trim()}` : ''
budget = budgetMax > 0 ? ` بميزانية حتى ${formatRiyals(budgetMax)}` : ''
```

`formatRiyals` (`:520-528`) rounds, groups by three with `,`, appends `' ريال'`.

**Known copy divergence**: the Dart mirror `NotificationEvents.matchingRequest`
excerpts the trade to 30 characters; `announceBody` does not. The file comments
say the two must be kept in sync by hand — this is "the only string in the app
that exists twice" (`notification_events.dart:205-215`).

### 5.5 `onChatMessageCreated` — push with **no** inbox document

`backend/functions/index.js:1324-1382`. Trigger:
`onDocumentCreated('chats/{chatId}/messages/{messageId}')`.

Chat is deliberately the one event that does not write into
`users/{phone}/notifications`: a thread already carries its own unread counter,
so an inbox row per message would double the write cost of sending a message and
bury every other kind of notification under conversation.

1. Requires `senderPhone` and either `text` or `imageUrl`.
2. Reads `chats/{chatId}`; requires `Array.isArray(chat.participants)`.
3. `recipient = participants.find(p => p !== senderPhone)` — read from
   `participants`, never parsed out of the thread id.
4. `hasBlocked(recipient, senderPhone)` → the message is still written (the
   thread is a shared record and the sender is not told they have been blocked)
   but **it does not light up the recipient's phone**.
5. `senderName = chat.participantNames?.[senderPhone] || 'رسالة جديدة'`.
6. `pushToUser(recipient, { title: senderName, body: …, data: {…} })`:
   - body: `text.length > 120 ? text.slice(0,120) + '...' : text`, or
     `'📷 صورة'` when there is no text. That string mirrors
     `ChatFirestore.imagePreviewText` and must stay in sync.
   - data: `{ type: 'newMessage', targetType: 'chat', targetId: chatId,
     senderPhone, senderName }`.

### 5.6 `onContentReportCreated` — the moderator doorbell

`backend/functions/index.js:1404-1471`. Trigger: `onDocumentCreated('reports/{reportId}')`.

Push rather than an inbox document, deliberately: a moderator's inbox is their
own notifications feed, and filing reports into it would bury the personal
notifications they are also a normal user of.

* `MODERATOR_PHONES = ['+966559020008', '+966539783865']` (`:73`) — must stay in
  step with `Moderators.phones` in `lib/data.dart` (identical list, verified).
* `summary = report.contentSummary.trim()`; `shortSummary = summary.length > 90
  ? summary.slice(0,90) + '...' : summary`.
* `title = 'بلاغ جديد'`.
* `body = shortSummary ? '{REASON_LABEL} — {shortSummary}'
  : '{REASON_LABEL} — {KIND_LABEL}'`. Unknown keys fall back to the raw wire
  value.
* Sent to **every** moderator via `Promise.all`, each with its own `.catch`
  returning 0 — one moderator's dead token must not stop the others being told.
* data: `{ type: 'contentReport', targetType: 'report', targetId: reportId,
  reportedPhone, kind, reason }`.
* **`'contentReport'` is not a `NotificationType` wire value**, so
  `notificationTypeFromWire` maps it to `system` on the client — that is what
  picks the banner's grey `#5B6B60` icon.
* `console.log('onContentReportCreated', {..., delivered})` runs unconditionally:
  if every moderator has push disabled the report still leaves a trace in the
  function log with the id needed to find it, and `delivered: 0` is the signal
  the doorbell is broken.

`REASON_LABELS` (`:82-89`) / `KIND_LABELS` (`:91-100`):

| Reason wire | Label |
| --- | --- |
| `spam` | محتوى مكرر أو إعلان مزعج |
| `offensive` | محتوى مسيء أو غير لائق |
| `scam` | محاولة احتيال |
| `prohibitedGoods` | سلعة أو خدمة ممنوعة |
| `impersonation` | انتحال شخصية |
| `other` | سبب آخر |

| Kind wire | Label |
| --- | --- |
| `profile` | ملف شخصي |
| `good` | سلعة |
| `askedService` | طلب خدمة |
| `chatMessage` | رسالة |
| `comment` | تعليق |
| `offer` | عرض سعر |
| `ideaPhoto` | صورة عمل |
| `sponsoredAd` | إعلان ممول |

### 5.7 `onReviewWritten` — the newRating row

`backend/functions/index.js:1702` onwards; the notification half is `:1882-1935`.

* Only a **brand-new** review notifies: `if (before || !after) return;` — a
  reply-only edit returned earlier, a moderator's delete is not news, and a
  replayed create must not light up the phone again.
* Skips when `raterPhone` is empty, `raterPhone === phone`, or
  `Number.isFinite(rate)` is false (a review whose `rate` did not parse gets no
  notification rather than one reading "NaN من 5").
* **Deterministic document id**: `users/{phone}/notifications/review|{reviewId}`,
  written with `.create()` (not `.set()`) so a replay is *refused outright*
  rather than rewriting a row the contractor has already read back to unread.
  Eventarc delivers at least once.
* `err.code === 6` (`ALREADY_EXISTS`) is logged as a success and swallowed.
* Payload: `type: 'newRating'`, `title: 'تقييم جديد'`,
  `body: \`${actorName(review.raterName)} قام بتقييمك بـ ${rate.toFixed(1)} من 5\``,
  `read: false`, `createdAt: serverTimestamp()`, `targetId: phone`,
  `targetType: 'worker'`, `actorPhone: raterPhone`.
  It mirrors `NotificationEvents.newRating` exactly — the row used to be written
  by the rater's client, and the copy has to be the same sentence whichever
  build wrote it during the compatibility window.
* `actorName(raw)` (`:1600-1603`) falls back to `'أحد المستخدمين'`, matching the
  Dart `_name`.

### 5.8 `onVerificationRequestCreated` / `onVerificationRequestDecided`

Both write a `system` inbox row (and therefore get push through
`onNotificationCreated`).

`onVerificationRequestCreated` (`:1009-1027`) —
`users/{phone}/notifications/{autoId}`:

```js
{ type: 'system',
  title: decided === 'verified'  ? 'تم توثيق حسابك'
       : decided === 'rejected'  ? 'لم يتم قبول طلب التوثيق'
       :                           'تم استلام طلب التوثيق',
  body: note, read: false,
  createdAt: FieldValue.serverTimestamp(),
  targetType: 'worker', targetId: phone }
```

`onVerificationRequestDecided` (`:1104-1125`) — **deterministic id**
`verifDecision|{phone}|{decidedAt || status}`, written with `.create()`;
`err.code !== 6` is logged. Title is `'تم توثيق حسابك'` or
`'لم يتم قبول طلب التوثيق'`; same shape otherwise. Requires
`MODERATOR_PHONES.includes(decidedBy)` (`:1079`).

Neither writes `actorPhone`, so neither can be block-suppressed.

### 5.9 `createdAt` must be a `Timestamp`, never an ISO string

Repeated in four places in `backend/functions/index.js` (`:1015-1020`, `:1111-1112`,
`:1281-1283`, `:1911-1921`) and asserted in `backend/rules-tests/fanout.test.js`:

> The inbox is `orderBy('createdAt', descending: true)`, and **Firestore orders
> across types before it orders within one** — strings sort *after* timestamps,
> so a string here does not land at "now", it lands above every real
> notification this user will ever receive, permanently.

`onVerificationRequestCreated` and `onAskedServiceCreated` both shipped
`new Date().toISOString()` for months. **Rows already delivered with a string
keep their wrong position** — not repairable without rewriting documents users
have already read. A web rebuild must therefore tolerate a string `createdAt`
in old rows (`parseNotificationDate` already does) and must never write one.

The deployed rules now enforce this: `isServerTime('createdAt')` requires
`request.resource.data.createdAt == request.time`.

### 5.10 `deleteAccount` (the one callable that touches this area)

`FunctionsApi.deleteAccount()` (`lib/data/web_services/functions_api.dart`),
region `us-central1`, `HttpsCallableOptions(timeout: 2 minutes)`.

* Request: no arguments.
* Response: `{done: bool, deleted: number}` (the client only reads `done`).
* The client **loops up to 25 times** until `data['done'] == true`, then throws
  `StateError('deleteAccount never finished after 25 rounds')`.
* Server side: `PURGE_PAGE = 300` documents per commit, `PURGE_TIME_BUDGET_MS =
  45 000`. It purges `notifications` and `fcmTokens` among
  `ACCOUNT_SUBCOLLECTIONS`; the account document goes last, so a resumed call
  picks up where a killed one stopped.
* Failure handling in the UI (`profile_page.dart:882-887`): any throw →
  `setState(isDeletingAccount = false)` and
  `showAlertToast('تعذر حذف الحساب, برجاء المحاولة مرة أخرى', context)`.
* `PushService.instance.unbind()` runs **before** the callable, so the device is
  not left registered against an account that no longer exists.

---

## 6. Validation rules and error states

### 6.1 `arabicNotificationsError(code)`

`notifications_page.dart:382-396`. This is the **only** error-message mapping in
the area; every failure path funnels through it.

| Input code | Message |
| --- | --- |
| `unavailable`, `deadline-exceeded`, `network-request-failed` | تعذر الاتصال بالإنترنت، حاول مرة أخرى |
| `permission-denied`, `unauthenticated` | لا تملك صلاحية عرض الإشعارات |
| `resource-exhausted` | الخدمة مشغولة حاليا، حاول بعد قليل |
| anything else (including a raw `error.toString()`) | حدث خطأ، حاول مرة أخرى |

### 6.2 Every user-visible string in this area

| String | Where |
| --- | --- |
| الإشعارات | app-bar title, tab header, bell semantics |
| تحديد الكل كمقروء | mark-all action label |
| تم تحديد الكل كمقروء | green toast after mark-all (`showDoneToast`, 4 s, top) |
| لا توجد إشعارات | empty inbox |
| إعادة المحاولة | retry button (empty-with-error, full-page error, list footer) |
| تم حذف الإشعار | snackbar after a swipe |
| تراجع | snackbar undo action |
| حذف | label on the red swipe panel |
| لم يعد هذا العنصر متاحا | red toast when a deep link resolves to nothing |
| اضغط للعرض | hint on any row with a deep link |
| إشعار غير مقروء / إشعار مقروء | row `Semantics.label` |
| الإشعارات، {n} غير مقروء | bell `Semantics.label` when unread |
| إعدادات الإشعارات | settings screen title + profile tile title |
| اختر ما يصلك من تنبيهات | profile tile subtitle |
| … — لا يمكن إيقافها، فقد ينتظر الطرف الآخر ردك | appended to the `messages` description |
| الإعدادات هنا تخص هذا الجهاز، وتخفي الإشعارات من داخل التطبيق. لإيقاف تنبيهات النظام نهائيًا استخدم إعدادات الإشعارات في جهازك. | honesty note |
| مقاولون | push title fallback (server `title \|\| 'مقاولون'`, and client banner when the title trims to empty) |

Toasts (`lib/shared.dart:100-116`, `flutter_styled_toast`): both are
`position: top`, `duration: 4 s`, `toastHorizontalMargin: 20.w`.
`showAlertToast` is `Colors.redAccent`; `showDoneToast` is `Colors.green`.

### 6.3 Firestore rules — deployed (`firestore.rules:560-637`)

`users/{phone}/notifications/{notificationId}`:

```
allow read: if true;                          // anyone who knows a phone number
allow create: if sizeOk()                     // < 60 fields
              && isString('title', 200)
              && isString('body', 1000)
              && isServerTime('createdAt')    // == request.time
              && request.resource.data.read == false
              && type in ['newRating','newComment','serviceRequested',
                          'matchingProject','goodInterest','applicationUpdate',
                          'requestUpdate','contactRequest','newMessage',
                          'sponsoredAdUpdate','system']
              && isOneOfOrNull('targetType', ['worker','good','request','sponsoredAd'])
              && isStringOrNull('targetId', 200)
              && isPhoneOrNull('actorPhone');  // '^\+[0-9]{6,15}$'
allow update, delete: if true;
```

The comment is explicit that this is **shape, not authorisation**: without
Firebase Auth these rules cannot say who is writing, so an anonymous caller can
still put a row in somebody's inbox and `onNotificationCreated` will push
whatever it says. What is enforceable — and worth enforcing — is that `type`,
`targetType` and `createdAt` cannot be junk, because each one is load-bearing
for the recipient's screen.

`isOneOfOrNull` / `isStringOrNull` / `isPhoneOrNull` all accept an **explicit
`null`**, because `NotificationModel.toJson` serialises absent optionals as
`'targetType': null` rather than omitting the key.

`users/{phone}/fcmTokens/{tokenId}`:

```
allow read: if false;                         // the only denied read in the file
allow create, update: if sizeOk()
                      && token is string && token.size() <= 4096
                      && isString('platform', 20);
allow delete: if true;
```

Read is denied because no client ever needs it — only the Admin SDK reads these
— and leaving them readable would hand anyone who knows a phone number the
tokens needed to target that user's devices directly.

### 6.4 Firestore rules — staged (`firestore.rules.next:803-870`)

Identical shape checks, plus identity:

```
notifications:  create: signedIn() && <same shape checks>
                update, delete: isOwner(phone)      // marking read and clearing
                                                    // are the owner's alone
                read: true                          // still open
fcmTokens:      create, update, delete: isOwner(phone) && <same shape checks>
```

`signedIn() => request.auth != null`; `isOwner(phone) => signedIn() &&
request.auth.uid == phone`. `create` cannot be `isOwner` because notifications
are delivered *by other people*.

Verified by `backend/rules-tests/auth-rules.test.js:87-125`:
* a push token cannot be planted on another account;
* a signed-in stranger may deliver a notification, an anonymous caller may not;
* only the owner may delete one;
* a signed-in stranger still cannot forge `createdAt: '2026-08-20'`,
  `read: true`, `type: 'somethingElse'`, `targetType: 'report'`, or
  `actorPhone: 'nobody'`.

### 6.5 Client-side validation

There is **no form validation** in this area — the inbox and the settings screen
have no inputs. The constraints that exist are producer-side, in
`NotificationEvents`:

* `_name(raw)`: trim; empty → `'أحد المستخدمين'`.
* `_excerpt(raw, {max = 60})`: trim; `length <= max` (UTF-16 units) → as-is;
  else `cutText(trimmed, max) + '...'` — at most `max` units, cut between
  characters, never inside one (`data/text_cut.dart`, P-19; until then
  `substring(0, max)`, which could end the excerpt in half an emoji).
* `_riyals(amount)`: `amount.round()`, then `abs().toString()` grouped in threes
  with `,`, then `' ريال'`. **A negative amount silently loses its sign.**
* `test/notification_events_test.dart` asserts, for every catalogue entry:
  non-empty title and body; `body.length < 200`; `actorPhone` non-null except
  for `welcome`; and `targetId == null` iff `targetType == null` (a link with a
  type but no id resolves to nothing; an id with no type cannot be routed).

### 6.6 The full notification catalogue

Icon and colour are chosen from `type` alone
(`notification_tile.dart:9-67`):

| Wire type | Icon | Accent |
| --- | --- | --- |
| `newRating` | `star_rounded` | `#E0A612` |
| `newComment` | `mode_comment_outlined` | `#2E6FA8` |
| `serviceRequested` | `assignment_outlined` | `#306543` (`MyStyles.c2`) |
| `matchingProject` | `work_outline` | `#306543` |
| `goodInterest` | `shopping_bag_outlined` | `#C1612B` |
| `applicationUpdate` | `how_to_reg_outlined` | `#2F8F5B` |
| `requestUpdate` | `update_outlined` | `#7A5AA8` |
| `contactRequest` | `phone_in_talk_outlined` | `#1F7A8C` |
| `newMessage` | `forum_outlined` | `#2E6FA8` |
| `sponsoredAdUpdate` | `campaign_outlined` | `#B8860B` |
| `system` | `info_outline` | `#5B6B60` |

Every event, with its exact copy. `{x}` are interpolations; `~n` means
`_excerpt(x, max: n)`.

| # | Factory | Type | Title | Body | Target | Actor | Recipient / trigger |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `newRating` | `newRating` | تقييم جديد | `{rater} قام بتقييمك بـ {rate:1dp} من 5` | `worker`/`{workerPhone}` | rater | contractor. **Written by `onReviewWritten` now**, not the client |
| 2 | `projectRating` | `newRating` | تقييم جديد | `{rater} قام بتقييمك بـ {rate:1dp} من 5` | `request`/`{customer}/{date}` | rater | whoever was rated on a finished project. Distinct from #1 because a customer has no profile page, so a `worker` link built from their number resolved to a contractor screen for somebody who is not one (`project_plan_cubit.dart:417-434`) |
| 3 | `reviewReplied` | `newComment` | رد على تقييمك | `{contractorName}: {reply~60}` | `worker`/`{contractorPhone}` | contractor | the reviewer (`each_worker_page.dart:936-946`) |
| 4 | `contractorContacted` | `contactRequest` | تواصل جديد | `{customerName} فتح تواصلًا معك من خلال ملفك في مقاولون` | `worker`/`{workerPhone}` | customer | contractor, when call/WhatsApp is tapped on their profile |
| 5 | `goodInterest` | `goodInterest` | مهتم بمنتجك | `{name} مهتم بـ "{goodName~40}" وتواصل معك بشأنه` | `good`/`{owner}/{goodDate}` | interested | the good's owner |
| 6 | `matchingRequest` | `matchingProject` | مشروع جديد يناسب تخصصك | `تم نشر مشروع "{trade~30}"{ في {location}}{ بميزانية حتى {riyals}}. قدّم عرضك الآن` | `request`/`{customer}/{date}` | customer | **server-only** (`onAskedServiceCreated`); the Dart factory exists so the catalogue is complete |
| 7 | `invitedToBid` | `serviceRequested` | دعوة لتقديم عرض | `دعاك {customerName} لتقديم عرض على مشروع{ في {location}}: {summary~50}` | `request` | customer | one named contractor |
| 8 | `applicationFiled` | `serviceRequested` | عرض جديد على طلبك | price > 0: `{contractor} قدّم عرضًا بـ {riyals} على طلبك`; else `{contractor} قدّم عرضًا على طلبك، اطّلع عليه الآن` | `request` | contractor | the customer. **Only when `isNew`** — re-filing edits the same document (id = contractor's phone) |
| 9 | `applicationApproved` | `applicationUpdate` | تم قبول عرضك | `{customer} قبل عرضك، يمكنك الآن التواصل معه مباشرة` | `request` | customer | the hired contractor |
| 10 | `applicationRejected` | `applicationUpdate` | لم يتم قبول عرضك | `اعتذر {customer} عن عرضك على هذا الطلب` | `request` | customer | every losing applicant, batched |
| 11 | `offerWithdrawn` | `applicationUpdate` | تم سحب أحد العروض | `سحب {contractor} عرضه على طلبك` | `request` | contractor | the customer |
| 12 | `siteVisitProposed` | `applicationUpdate` | طلب معاينة للموقع | `{proposer} يقترح معاينة الموقع {whenLabel}` | `request` | proposer | the other party |
| 13 | `siteVisitConfirmed` | `applicationUpdate` | تم تأكيد موعد المعاينة | `أكد {confirmer} معاينة الموقع {whenLabel}` | `request` | confirmer | whoever proposed |
| 14 | `siteVisitDeclined` | `applicationUpdate` | تعذر موعد المعاينة | `اعتذر {decliner} عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر` | `request` | decliner | whoever proposed |
| 15 | `requestOpenChanged` | `requestUpdate` | `تم إعادة فتح الطلب` / `تم إغلاق الطلب` | `أعاد {customer} فتح الطلب الذي قدّمت عليه` / `أغلق {customer} الطلب الذي قدّمت عليه` | `request` | customer | every applicant |
| 16 | `projectCompleted` | `requestUpdate` | تم إنجاز المشروع | `أكد {customer} إنجاز المشروع الذي عملت عليه، وأضيف إلى أعمالك المنجزة` | `request` | customer | the hired contractor |
| 17 | `requestEdited` | `requestUpdate` | تم تعديل تفاصيل الطلب | `عدّل {customer} تفاصيل الطلب الذي قدّمت عليه، راجع العرض الذي أرسلته` | `request` | customer | every applicant |
| 18 | `requestWithdrawn` | `requestUpdate` | تم حذف الطلب | `حذف {customer} الطلب الذي قدّمت عليه` | **none** | customer | every applicant. Carries no deep link on purpose — the document it would point at has just been deleted |
| 19 | `planProposed` | `serviceRequested` | خطة دفعات جديدة | first draft: `أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك`; else `تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى` | `request` | customer | the contractor |
| 20 | `planAccepted` | `serviceRequested` | تمت الموافقة على الخطة | `{contractor} وافق على خطة المراحل والدفعات` | `request` | contractor | the customer |
| 21 | `stageSubmitted` | `serviceRequested` | مرحلة بانتظار الاعتماد | `أنهى المقاول مرحلة "{stage~40}" وبانتظار اعتمادك` | `request` | contractor | the customer |
| 22 | `stageApproved` | `serviceRequested` | تم اعتماد المرحلة | `اعتمد العميل مرحلة "{stage~40}"` | `request` | customer | the contractor |
| 23 | `stagePaid` | `serviceRequested` | تم تأكيد السداد | `أكد العميل سداد دفعة مرحلة "{stage~40}"` | `request` | customer | the contractor |
| 24 | `sponsoredAdSubmitted` | `sponsoredAdUpdate` | إعلان جديد بانتظار المراجعة | `{publisher}: "{title~40}"` | `sponsoredAd`/`{adId}` | publisher | every moderator, `excludePhone: publisherPhone` |
| 25 | `sponsoredAdApproved` | `sponsoredAdUpdate` | تم نشر إعلانك | `إعلانك "{title~40}" ظاهر الآن في أعلى الصفحة الرئيسية` | `sponsoredAd` | **null** | the author |
| 26 | `sponsoredAdRejected` | `sponsoredAdUpdate` | لم يتم نشر إعلانك | no reason: `إعلانك "{title~40}" لم يُقبل. يمكنك تعديله وإعادة إرساله`; with reason: `إعلانك "{title~30}": {note~80}` | `sponsoredAd` | **null** | the author |
| 27 | `welcome` | `system` | `أهلًا بك في مقاولون، {name}` | customer: `انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم`; contractor: `أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك` | **none** | **null** | the new user, once, at account creation |
| 28 | *(server)* `onVerificationRequestCreated` | `system` | `تم توثيق حسابك` / `لم يتم قبول طلب التوثيق` / `تم استلام طلب التوثيق` | the scan/registry `note` | `worker`/`{phone}` | none | the contractor |
| 29 | *(server)* `onVerificationRequestDecided` | `system` | `تم توثيق حسابك` / `لم يتم قبول طلب التوثيق` | the moderator's `note` | `worker`/`{phone}` | none | the contractor |

**On the new backend no client writes an inbox row** (0160); each row is written by
the server door the action reaches, in the server's copy of the catalogue. Of the
four a client wrote on Firebase with no server half, the three the app's API build
reaches have their doors since W-8i:
`welcome` (#27) by A3's own transaction (0343) — once, only for the account that
transaction made, and **never pushed**, as on Firebase: the door takes its own push
job back; `contractorContacted` by C9, `POST /contractors/:id/contacted` (0344) —
once per caller and contractor a day, metered per caller, 204 whatever happened;
and `invitedToBid` by `POST /requests/:id/invitations` (0345) — once per project and
contractor for ever, kept by the server rather than the device, metered per caller.
The welcome has no actor; the other two name the account that acted, never its
phone, and K1 publishes no actor at all. The fourth, `goodInterest` (#5), has **no
writer in today's app on either build**: its only one, `full_good_page.dart`, is
opened by nothing since the marketplace moved to listings (`goodes_page.dart` and
`goods_carousel.dart`, its two openers, are imported by nothing, and a `good`
notification opens the listing by its old address), and nothing writes it on the
new backend.

Push-only, **no inbox row** (so they never appear in the list, only on the lock
screen and in the banner):

| Event | Title | Body | Data |
| --- | --- | --- | --- |
| chat message | `{senderName}` or `رسالة جديدة` | `{text~120}` or `📷 صورة` | `{type:'newMessage', targetType:'chat', targetId:chatId, senderPhone, senderName}` |
| content report | بلاغ جديد | `{REASON} — {summary~90}` or `{REASON} — {KIND}` | `{type:'contentReport', targetType:'report', targetId:reportId, reportedPhone, kind, reason}` |

`NotificationType.newMessage` exists in the enum solely so a push payload can
name its own kind and the client can route a tap on it — it is never written to
Firestore.

### 6.7 Arabic relative time and day labels

`lib/ui/widgets/notifications/arabic_relative_time.dart`. `intl` is **not** a
dependency; these are hand-built, which also keeps the grammar right — Arabic
counts nouns in four buckets (1 / 2 / 3-10 / 11+), which a naive
`'منذ {n} دقيقة'` gets wrong for every value except 11 and above.

`_counted(count, forms)`:
* `1` → `forms[0]` (**no numeral**)
* `2` → `forms[1]` (**no numeral**)
* `3..10` → `'{count} {forms[2]}'`
* else → `'{count} {forms[3]}'`

| Unit | 1 | 2 | 3-10 | 11+ |
| --- | --- | --- | --- | --- |
| minute | دقيقة | دقيقتين | دقائق | دقيقة |
| hour | ساعة | ساعتين | ساعات | ساعة |
| day | يوم | يومين | أيام | يومًا |
| month | شهر | شهرين | أشهر | شهرًا |
| year | سنة | سنتين | سنوات | سنة |

`arabicRelativeTime(moment, {now})`:
* **A negative elapsed is clamped to zero** — a device clock behind the server,
  or an unresolved `serverTimestamp`, must read as "just now", never as a
  negative age.
* `< 1 min` → `الآن`
* `< 60 min` → `منذ {counted(minutes)}`
* `< 24 h` → `منذ {counted(hours)}`
* `< 30 d` → `منذ {counted(days)}`
* `< 365 d` → `منذ {counted(days ~/ 30)}` (integer division)
* else → `منذ {counted(days ~/ 365)}`

`arabicDayLabel(moment, {now})` — group headers, computed on **whole calendar
days** (23:00 yesterday and 01:00 today are one day apart even though only two
hours passed):
* `daysAgo <= 0` → `اليوم`
* `== 1` → `أمس`
* `< 7` → the weekday name
* else → `arabicFullDate` = `'{day} {monthName} {year}'`, e.g. `12 مارس 2026`

Weekdays are indexed `DateTime.weekday - 1`, i.e. **Monday-first**:
`['الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد']`.
Months: `['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']`.

`dayBucket(m) = m.year * 10000 + m.month * 100 + m.day` — a stable grouping key
in **local** time.

---

## 7. Animations and transitions

| # | Element | Trigger | Property | Duration | Curve | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Inbox row (`EntranceAnimation`, `horizontal: false`) | first build of the row | `opacity` 0→1 **and** `translateY` +14 px→0 | `260 + min(index, 6) * 55` ms | `Interval(delay / total, 1, curve: easeOutCubic)` | `index` is the row index **including day headers**. Items past position 6 animate together — a list of thirty must not take two seconds to appear |
| 2 | Push banner | overlay insert | `SlideTransition` from `Offset(0, -1)` to `Offset.zero` (slides down from the top edge) | `AppMotion.medium` = **260 ms** | `easeOutCubic` | forward-only; there is no exit animation, the entry is simply removed |
| 3 | Push banner auto-dismiss | `Timer(PushBanner.dwell)` | removal | **5000 ms** | — | matched to Android's heads-up dwell time |
| 4 | Push banner swipe | `Dismissible(direction: up)` | Flutter default dismiss | Flutter default | Flutter default | calls `onDismiss` → `PushBanner.dismiss()` |
| 5 | Row swipe-to-delete | `Dismissible` (both directions) | Flutter default horizontal dismiss | Flutter default | Flutter default | red panel behind: `redAccent` at `alpha 0.85`, `borderRadius: 16.r`, `padding: 20.w` horizontal, `Icon(delete_outline, white, 20.r)` at one end and `Text('حذف', 13.r)` at the other, `spaceBetween` |
| 6 | Undo snackbar | `showSnackBar` | Material snackbar | visible **4000 ms**, `behavior: floating` | Material default | preceded by `clearSnackBars()` so only one is ever up |
| 7 | Skeleton shimmer | `NotificationsLoadingState` | `ShaderMask` linear-gradient sweep, `stops` at `t-0.3, t, t+0.3` where `t = clock.value * 2 - 1` | `AppMotion.shimmer` = **1250 ms**, repeating | linear (`AnimationController.repeat()`) | direction follows `Directionality` — right-to-left here. Blocks are `MyStyles.c1` at `alpha 0.45`, `borderRadius: 16.r` |
| 8 | Skeleton list layout | — | — | — | — | 7 rows of `76.h`, separated by `10.h`, padding `12.w × 8.h`, `NeverScrollableScrollPhysics` |
| 9 | Empty-state disc | first build | `scale` 0→1 with `opacity` clamped to `[0,1]` | `AppMotion.deliberate` = **520 ms** | `AppMotion.pop` = `easeOutBack` (overshoots past 1, hence the clamp) | `84.r` disc, icon `38.r` |
| 10 | Empty-state title | first build | `FadeSlideIn`, `opacity` 0→1 + `translateY` 12→0 | `520 + 60 = 580` ms with `Interval(60/580, 1)` | `easeOutCubic` | |
| 11 | Empty-state message | first build | same | `520 + 110 = 630` ms | `easeOutCubic` | only when `message != null` — the inbox never passes one |
| 12 | Empty-state action button | first build | same | `520 + 160 = 680` ms | `easeOutCubic` | |
| 13 | Mark-all enable/disable | `hasUnread` change | `Opacity` 1 ↔ 0.45 | **instant** (plain `Opacity`, not animated) | — | |
| 14 | Row busy spinner | `openingId == notification.id` | swap the unread dot for a `14.r` `CircularProgressIndicator(strokeWidth: 2)` inside a fixed `16.r` box | indefinite | — | the fixed box keeps the row from reflowing |
| 15 | Page push | `openNotificationsPage`, a row tap, a push tap | plain `MaterialPageRoute`, themed by `ThemeData.pageTransitionsTheme` (`main.dart:217-222`). **Android** gets `AppPageTransitionsBuilder` → the incoming page slides `40 px` from the trailing edge (the **left** in RTL, `sign = +1`) with `opacity 0→1`, while the page it covers travels `40 * 0.6 = 24 px` the same way and fades to `0.65`. **iOS** keeps `CupertinoPageTransitionsBuilder`, deliberately — it is what provides the interactive swipe-from-the-edge back gesture | forward `AppMotion.slow` = **340 ms**, reverse `AppMotion.medium` = **260 ms** (`AppPageRoute`'s own values; a themed `MaterialPageRoute` uses Material's 300 ms unless the route sets them) | `AppMotion.emphasized` = `cubic-bezier(0.2, 0, 0, 1)` forward, `easeInCubic` reverse | falls back to a plain `FadeTransition` under reduced motion (`motion.dart:101-103`) |
| 16 | Splash → launch-tap routing | `_leave()` | delay before `routeLaunchTap` | `AppMotion.slow` = **340 ms** | — | held back by the cross-fade length so the target lands *on* the destination instead of racing it |
| 17 | Pull-to-refresh | drag | `RefreshIndicator(color: #306543)` | Material default | — | |

**Reduced motion**: `reduceMotion(context)` = `MediaQuery.disableAnimationsOf(context)`.
`EntranceAnimation`, `FadeSlideIn`, `SkeletonBox`'s sweep and the empty-state
disc **all return their static child** when it is true. The push banner's slide
does **not** check it. In React, gate #1, #7, #9-#12 behind
`prefers-reduced-motion`.

`AppMotion` reference (`lib/styles/motion.dart`):

```
fast = 140ms   medium = 260ms   slow = 340ms   deliberate = 520ms
shimmer = 1250ms   stagger = 55ms   maxStaggerIndex = 6
enter = easeOutCubic   exit = easeInCubic
emphasized = cubic-bezier(0.2, 0, 0, 1)   pop = easeOutBack
```

---

## 8. Authorisation

### 8.1 Who sees the inbox

| Actor | Bell | Inbox | Settings | Push |
| --- | --- | --- | --- | --- |
| Guest (`isGuestUser`) | **hidden** (`profile_page.dart:132`) | reachable only via a push tap, and renders permanently empty — `loadFirstPage` short-circuits on `phone.isEmpty` | **hidden** | never bound (`home_page.dart:83`, `PushService.bind` returns on empty phone) |
| Signed-in user | yes | own inbox only, in practice | yes | yes |
| Moderator (`+966559020008`, `+966539783865`) | same as any user | same | same | **additionally** receives `onContentReportCreated` pushes and `sponsoredAdSubmitted` inbox rows |

There is no admin view of anyone else's inbox anywhere in the app.

### 8.2 What the rules actually enforce

**Deployed (`firestore.rules`)** — no Firebase Auth, so:

* `read: if true` on `users/{phone}/notifications`. The file calls this "the most
  uncomfortable rule": **anyone who knows a phone number can read that user's
  notifications**.
* `create` enforces *shape only*. An anonymous caller can put a row in anybody's
  inbox and `onNotificationCreated` will push whatever it says.
* `update, delete: if true` — anyone can mark anyone's notifications read or
  delete them.
* `fcmTokens`: `read: if false` (the only denied read in the file);
  create/update enforce shape only, so a caller can register a junk token — FCM
  rejects it and the server prunes it on the next send. `delete: if true`.

**Staged (`firestore.rules.next`)** adds `request.auth.uid == phone` identity:

* notifications `create` requires `signedIn()` — ends anonymous inbox stuffing.
* notifications `update`/`delete` require `isOwner(phone)`.
* `fcmTokens` create/update/delete all require `isOwner(phone)` — "a device token
  is a way to send push notifications to somebody's phone, and until there was a
  uid to check, anyone who knew a phone number could register one against it".
* Read on notifications **stays open** even in `.next`.

Rollout is gated on an adoption threshold documented in `REVIEWS_MIGRATION.md`;
tightening the deployed file instead would silently break every install that has
not updated.

### 8.3 What the client enforces (convention, not boundary)

* `UsersCubit._notify` and `NotificationsFirestore.createEventForMany` refuse to
  write to the acting user.
* `SponsoredCubit._notifyAuthor` returns early when
  `ad.publisherPhone == phone` — an admin deciding on their own ad already knows.
* `SponsoredCubit._notifyAdmins` passes `excludePhone: ad.publisherPhone`.
* `each_worker_page.notifyContacted` refuses when
  `isGuestUser || isViewingSelf || recipient == me.phone`, and sets
  `_announcedContact` so one page instance sends at most one lead notice.
* `full_good_page._announceInterest` refuses for guests, for a null current user,
  and when `good.phone == me.phone` ("a seller browsing their own listing is not
  a lead"); `_announced` caps it at one per page instance.
* `inviteContractorToBid` dedupes in `SharedPreferences` — per device, forever.

### 8.4 Block enforcement, both halves

| Layer | Mechanism | Effect |
| --- | --- | --- |
| Client, synchronous | `BlockedUsers.instance.contains(n.actorPhone)` in `NotificationsCubit._visible` | the row is hidden and does not count toward the badge |
| Server | `hasBlocked(recipient, actorPhone)` in `onNotificationCreated` / `onChatMessageCreated` | the **push** is suppressed; the inbox document stays |

Both halves are needed: the client cannot filter a notification the OS draws from
the tray, and the server must not delete the row or an unblock would find the
record destroyed.

Rows with **no `actorPhone`** — the welcome notice, both verification rows, the
two sponsored-ad decisions, and anything written before the field existed — are
always kept. "A notification whose origin is unknown is not evidence that it came
from someone blocked" (`notification_model.dart:206-209`).

### 8.5 Push permission

`PushService.requestPermission()` returns true only for `authorized` or
`provisional`. **The result gates nothing.** `bind()` files a token regardless
(`push_service.dart:217-241`), because on Android 13+ the system prompt is shown
once and a user who dismisses it is never asked again — the previous code
returned before filing a token *and* before subscribing to `onTokenRefresh`, so
the account simply stopped being reachable, permanently, with nothing in the app
to say so.

---

## 9. Edge cases, races and guards

Each of these is a defect the code visibly fixed; a rebuild that drops one
reintroduces it.

1. **Double-tap on a row stacks two routes.** `openingId` is claimed
   *synchronously before the first `await`* (`notifications_page.dart:135`).
   Claiming it after `markAsRead` let two taps both pass the guard.
2. **Three push taps stack three inboxes.** `openNotificationsPage` compares
   `ModalRoute.settings.name` against `'notifications'` and checks `isCurrent`.
   Compared by **name**, not widget type, because `ModalRoute.of` gives the
   route, not the widget it built.
3. **A dismissed row resurrected by a late unread snapshot.**
   `_pendingDismissals` holds the id from the moment the row leaves the list.
   Without it, any snapshot arriving during the 4-second undo window found the id
   missing and `_mergeAll` re-added it — a ghost row that survived its own
   deletion, whose tap then failed on a document that no longer existed. Ids stay
   in the set *after* the delete lands too; only an undo removes one.
4. **Double undo inserts the row twice.** `restoreLocally` returns early if the
   id is already present (an undo racing the snackbar's own timeout).
5. **`Dismissible` still in the tree next frame throws.** `removeLocally` runs
   *before* any await, so the list `BlocBuilder` rebuilds no longer contains the
   row.
6. **The delete must land after the page is gone.** The snackbar's `.closed`
   callback calls the **cubit**, which outlives the page.
7. **Muting changed nothing for the rest of the cache window.**
   `NotificationPrefs` is listened to alongside `BlockedUsers`; both feed the same
   `_visible` filter and both change locally with no server snapshot to recompute
   from. Muting used to be the half that was not listened to.
8. **An unmute could not restore the badge.** `_lastUnread` is kept
   **unfiltered**, so `_applyUnread` recomputes correctly in both directions with
   zero reads.
9. **A stale first page after an unmute.** `_onFilterChanged` sets
   `_firstPageLoadedAt = null`, so the next inbox visit re-reads rather than
   serving a list missing the rows just unhidden. The loaded list itself can only
   shrink, because entries filtered out earlier were never held.
10. **`"20+"` lying after a block.** `unreadCapped` is
    `_lastUnread.capped && unread.length == _lastUnread.count` — once anything was
    filtered out of the capped page, the count is exact and the badge shows it.
11. **The badge counted before filtering.** `_applyUnread` counts the *visible*
    unread, or blocking somebody leaves a number on the bell that nothing in the
    list accounts for.
12. **A page of entirely-blocked notifications reading as the end of the list.**
    Filtering happens in the cubit, **never** in the query layer, which must keep
    deciding `completed` from what the server returned.
13. **A failed first page cached as fresh.** `_firstPageLoadedAt = null` in the
    catch, so the next attempt hits the network.
14. **`completed` conflating "nothing more" with "the fetch blew up."**
    `NotificationsLoadedState.error` separates them; an offline page used to look
    identical to the end of a list.
15. **An empty later page restarting the collection.**
    `_cursor = page.cursor ?? _cursor`.
16. **Concurrent page requests.** `_loadingFirstPage` / `_loadingMore`; scroll
    listeners fire repeatedly while a fetch is in flight.
17. **`emit` after `close()` throws.** Every async/stream emit goes through
    `_safeEmit`, which checks `isClosed`.
18. **Listeners on app-lifetime singletons keeping the cubit alive.** `close()`
    detaches both `BlockedUsers` and `NotificationPrefs`.
19. **A second badge listener per shell rebuild.** `start()` returns early when
    the phone is unchanged *and* a subscription exists; otherwise it calls
    `stop()` first.
20. **A badge that cannot be counted, silently zeroed.** The stream's `onError`
    emits `NotificationsActionFailureState('watchUnreadCount', …)` — reported,
    never zeroed.
21. **`markAsRead` rollback landing on the wrong row.** The rollback re-checks
    `index < notifications.length && notifications[index].id == notification.id`
    before restoring `read: false`.
22. **Rewriting `read: true`.** `markAsRead` returns immediately for an
    already-read entry — a billed write that changes nothing.
23. **Mark-all disabled but the button live.** `hasUnread` is a single exposed
    predicate shared by the button, the tap handler and the cubit's early return;
    they previously disagreed and the control did nothing with no toast to say
    why.
24. **A guest triggering `LateInitializationError`.** `phone` is `''`, not
    `late`.
25. **`FirebaseFirestore.instance` / `FirebaseMessaging.instance` at
    construction.** Both are lazy getters; as eager fields they made building a
    cubit — or a `MaterialApp` that only wanted `navigatorKey` — depend on a live
    Firebase, and made the pure cubit logic untestable.
26. **`getInitialMessage()` hanging forever on iOS.** Bounded by a 5-second
    timeout in `main()`. A hang is not an exception, so the try/catch alone did
    not help and the app sat on the launch image.
27. **A cold-start tap thrown away.** `_launchMessage` is parked and spent by
    `routeLaunchTap`, which nulls it unconditionally so a second call cannot
    reopen the same screen.
28. **`_openChat` with no phone.** `routeLaunchTap` back-fills `_phone` from the
    passed phone when `bind()` has not got there yet.
29. **A tap walking past the update wall.** `_handleForeground` checks
    `AppVersionGate.current.mustUpdate` and discards the banner. (Note: the check
    is in `_handleForeground` only — see Open questions.)
30. **`BuildContext` used across an await.** `_openWorker` reads the cubit before
    the await; `_routeToWorker` re-reads `navigatorKey.currentContext` after it.
    `resolveTarget`'s `sponsoredAd` branch reads both cubits before the await.
31. **A doubled banner on iOS.** `_systemDrawsForegroundBanner` returns early.
32. **Stacked banners on a burst.** `PushBanner.show` calls `dismiss()` first;
    the newest wins and the timer restarts.
33. **A banner with nothing in it.** `show` no-ops when title and body both trim
    to empty, and when there is no `Overlay` (mid route transition) — a dropped
    banner is not worth an exception.
34. **The previous user's push on a shared phone.** `bind` calls `unbind()` on an
    account switch; sign-out and delete-account both `unbind()` first.
35. **Four reinstalls = four copies of every notification.** The token document
    is **keyed by the token itself**, so a device re-registering overwrites its
    own row.
36. **A `/` in a document id.** `_docId(token) = token.replaceAll('/', '_')`,
    applied identically on register and unregister. FCM tokens are base64url so
    it never fires in practice — but if the two sides disagreed, `unregister`
    would look for a document `register` never created.
37. **A write per launch for an unchanged token.** `_syncToken` compares against
    `_token` and returns.
38. **A dead token deleted because one send failed.** Only the three
    `DEAD_TOKEN_CODES` prune; a whole-batch failure prunes nothing.
39. **Eventarc at-least-once redelivery.** `onReviewWritten` and
    `onVerificationRequestDecided` use deterministic ids with `.create()`, so a
    replay is refused (`ALREADY_EXISTS`, gRPC code 6) instead of writing a second
    row or resetting a read row to unread.
40. **A `serverTimestamp` echoed back as `null` for one frame** to the writing
    client. `parseNotificationDate` falls back to `DateTime.now()`, keeping the
    entry at the top of the newest-first list.
41. **A negative relative time.** `arabicRelativeTime` clamps elapsed to zero.
42. **An unknown `type` from a newer build.** `notificationTypeFromWire` falls
    back to `system` — the inbox never breaks on a document it does not
    understand.
43. **A stale `mutedNotificationChannels` entry for a channel that stopped being
    mutable.** `load()` filters on `canMute`.
44. **`SharedPreferences` unreadable.** `NotificationPrefs.load` and `_persist`
    both swallow — everything stays on, which is the safe direction.
45. **A blocked actor whose push still fires because the read failed.**
    `hasBlocked` fails **open**, deliberately.
46. **`toStringAsFixed(1)` on a NaN rate.** `onReviewWritten` refuses to notify
    when `Number.isFinite(rate)` is false.
47. **`isAvailable` missing on legacy accounts.** Filtered in JS, not in the
    query, because Firestore excludes documents missing the field entirely.
48. **The customer notified about their own project.** `onAskedServiceCreated`
    skips `phone === customerPhone`; `createEventForMany` removes `excludePhone`.
49. **A contractor matching two trades notified twice.** `matched` is a `Map`
    keyed by phone.
50. **An unfiltered `services` array blowing the fan-out up.** Sliced to 5
    trades, 12 per trade, 25 recipients total.
51. **A pasted wall of text pushing the FCM payload towards the 4 KB limit.**
    Chat bodies truncate at 120 chars, report summaries at 90.
52. **A number or null in the FCM data payload.** `stringifyData` drops nullish
    values and `String()`s the rest — otherwise the whole multicast throws.
53. **The unread listener re-reading documents the inbox already has.** Unread
    docs travel inside `UnreadSnapshot` and are merged, not re-fetched.
54. **A re-filed application pushing "عرض جديد" again.** Only `isNew` notifies —
    "pushing 'عرض جديد' every time a contractor fixes a typo in their message
    would train the customer to ignore the notification that matters".
55. **Clearing a site visit, or moving an application back to pending,
    notifying.** `SiteVisitStatus.none` and `StageStatus.inProgress` /
    `pending` deliberately produce no event: "a correction, not news".

---

## 10. Web conversion notes

### 10.1 Push: what has no browser equivalent

| Flutter / FCM concept | Browser reality |
| --- | --- |
| `FirebaseMessaging.getToken()` | `getToken(messaging, {vapidKey, serviceWorkerRegistration})` — **requires a VAPID key pair** (Firebase console → Cloud Messaging → Web Push certificates). There is no VAPID key anywhere in this repo; it must be provisioned |
| `firebaseMessagingBackgroundHandler` (separate isolate) | `firebase-messaging-sw.js`, a **service worker at the site root scope**. It cannot see React state, cubits or the router — the same constraint, different mechanism |
| Tray notification drawn by the OS from the `notification` block | The service worker's `onBackgroundMessage` + `self.registration.showNotification(...)`. A `notification` block **is** auto-displayed by the SW when the page is closed, but its click routing must be written by hand (`notificationclick` → `clients.openWindow` / `client.focus`) |
| `onMessageOpenedApp` | `notificationclick` in the SW, posting to the page via `client.postMessage` or a URL query param |
| `getInitialMessage()` (cold-start tap) | No equivalent. A cold-start tap is a **navigation** — the SW opens a URL. Encode the deep link in that URL (`/notifications?targetType=…&targetId=…`) and read it from the router on mount. The whole `_launchMessage` / `routeLaunchTap` / 340 ms-delay dance disappears |
| `setForegroundNotificationPresentationOptions` | No equivalent. `onMessage` in the page **never** shows a system notification; the site must always draw its own — so `PushBanner` is required on **every** platform, and `_systemDrawsForegroundBanner` becomes a constant `false` |
| `requestPermission()` returning `provisional` | `Notification.requestPermission()` returns only `'granted' \| 'denied' \| 'default'`. Treat `'granted'` as the only success. There is no provisional tier |
| Permission survives a refusal (Android) | A browser refusal is **sticky per origin** and cannot be re-prompted; the app must show its own "notifications are blocked, here is how to re-enable them" copy |
| `onTokenRefresh` stream | **Does not exist in the web SDK.** Call `getToken()` on every load and compare against the stored value — the existing `_syncToken` "skip if unchanged" logic is exactly the right shape, it just needs a different trigger |
| `android.notification.channelId` / `apns.aps` | Ignored by web push. Keep sending them (mobile clients still exist) but expect no effect |
| iOS Safari | Web push requires the site to be **installed to the home screen** (A2HS) on iOS 16.4+. Plan for `Notification` and `PushManager` being absent |
| `Platform.isIOS` / `Platform.isAndroid` for `platform` | Write `'web'` — `_platformName()` already returns `'web'` for `kIsWeb`, so the server needs no change |

**Consequence for the token lifecycle**: keep the collection, the document id
(`token.replaceAll('/', '_')`) and the `{token, platform, updatedAt}` shape
exactly as they are. `pushToUser` is platform-agnostic and will multicast to a
web token unchanged.

### 10.2 Things that must be rebuilt differently

1. **`Dismissible` swipe-to-delete.** There is no swipe on desktop. Provide a
   hover/focus-revealed delete affordance **and** keep a touch swipe
   (`framer-motion` drag with a threshold, or `react-swipeable`). The 4-second
   undo snackbar must survive route changes — hoist it to a global toast host,
   the way the cubit outlives the page today.
2. **`ScaffoldMessenger` snackbar with `.closed` reason.** The
   "delete only if the close reason was *not* `action`" contract is the whole
   design. Implement it as a promise/timeout that the undo button cancels, not
   as an `onClose` callback that cannot tell the two apart.
3. **Pull-to-refresh.** No browser equivalent on desktop. Add an explicit refresh
   control in the header; keep a touch pull for mobile if you want it.
4. **`RefreshIndicator` wrapping the empty state.** The `scrollable: true`
   `LayoutBuilder` + `ConstrainedBox(minHeight: constraints.maxHeight)` trick
   exists purely so a pull works on an otherwise empty screen. On the web this
   is just `min-height: 100%`.
5. **Infinite scroll.** Replace the 200 px `ScrollController` threshold with an
   `IntersectionObserver` sentinel; keep all five cubit guards.
6. **The cursor.** `startAfterDocument(snapshot)` maps to the modular SDK's
   `startAfter(docSnapshot)`. Keep the `QueryDocumentSnapshot`, not the field
   value — the collection has no unique tiebreaker and `createdAt` collisions in
   a fan-out batch are likely (25 rows written in one commit share a
   `serverTimestamp`).
   **This is a real hazard**: `orderBy('createdAt', desc).limit(20)` over a batch
   of 25 identical timestamps has an undefined order between them, so
   value-based paging would skip and duplicate. Snapshot cursors are exact.
7. **The `read == false` badge listener.** `onSnapshot` on the same query works
   identically. Keep the **no `orderBy`** decision — adding one silently requires
   a composite index that only fails in production.
8. **RTL.** `dir="rtl"` on the document, and every `end`/`start` in the source
   maps to CSS logical properties (`inset-inline-end`, `padding-inline-start`).
   The badge is the one exception: it is force-LTR
   (`unicode-bidi: isolate; direction: ltr`) so `20+` cannot render as `+20`.
9. **`flutter_screenutil`.** All `.w/.h/.r` values are relative to a 400×800
   design. Either fix a `--scale` custom property, or (better) treat the numbers
   as CSS px and add breakpoints — the phone app has none, so the inbox at
   1400 px will need a `max-width` container the Dart does not specify.
10. **`MyStyles.textMedium` uses `.spMin`**, which is `min(scaleWidth,
    scaleHeight)`-based text scaling. In CSS use `clamp()` or a fixed px size.
11. **`Colors.white.withValues(alpha: 0.55)` on a read row** over a white page
    reads as *lighter grey text on white*, not translucency — replicate by
    lowering the text/icon opacity, not the card background, or the effect is
    invisible.
12. **The mute preferences are `SharedPreferences`, i.e. device-local.**
    `localStorage` under the key `mutedNotificationChannels`, value a JSON array
    of channel names, is the direct port. **Do not "improve" this into a server
    preference** without also changing `onNotificationCreated`: honouring a
    server-side preference there costs another read per recipient per
    notification, on the most expensive path in the app. That trade-off is the
    documented reason the setting is local, and the honesty note in the UI is
    what makes it defensible.
13. **`ChangeNotifier` + `AnimatedBuilder`.** Port `NotificationPrefs` and
    `BlockedUsers` as small external stores read with `useSyncExternalStore`, so
    a mute change re-renders the settings screen, re-filters the list and
    re-derives the badge in one pass, exactly as `_onFilterChanged` does.
14. **The cubit is app-wide and outlives every screen.** A React context/store
    (Zustand, or a context + reducer) at the app root; a per-page hook would lose
    the 5-minute cache, the pending-dismissal set and the pending delete.
15. **`Phoenix.rebirth` on sign-out.** On the web this is a full reload or a
    store reset. Make sure it clears `phone`, the cached list, `_pendingDismissals`
    and the badge subscription — `stop()` is the checklist.
16. **Guest handling.** Today a guest reaching the inbox sees an empty list, not
    a sign-in prompt. Preserve that, or change it deliberately.
17. **Deep links become URLs.** The four `targetType`s map naturally:
    `worker/{phone}` → `/contractors/{phone}`, `good/{owner}/{date}` →
    `/goods/{owner}/{date}`, `request/{customer}/{date}` →
    `/requests/{customer}/{date}`, `sponsoredAd/{id}` → `/ads/{id}`.
    **Keep resolving the document before navigating** so a deleted target still
    produces "لم يعد هذا العنصر متاحا" instead of a 404 page — that is the
    current behaviour and it is better.
18. **Arabic relative time and day labels.** `Intl.RelativeTimeFormat('ar')` does
    **not** reproduce this: the app deliberately drops the numeral for 1 and 2
    ("دقيقة", "دقيقتين") and switches plural form at 3 and 11. Port
    `_counted` and the five form tables verbatim.
19. **Weekday indexing.** The table is Monday-first (`weekday - 1`);
    JavaScript's `getDay()` is Sunday-first. Convert, or the header names will be
    off by one.
20. **`dayBucket` and `arabicDayLabel` are local-time.** Grouping must use the
    viewer's timezone, matching today's behaviour.
21. **The push banner is an `OverlayEntry` with a static singleton.** A portal
    into `document.body` with a module-level "current banner" ref, replaced on
    each new message, timer restarted. Do **not** use a toast library that
    stacks.
22. **iOS badge count.** No web equivalent worth using; the `Badging API`
    (`navigator.setAppBadge`) exists but the server deliberately sends no badge
    number, and the in-app bell is the real count. Leave it alone.
23. **`AppVersionGate.mustUpdate`.** There is no "old build" problem on the web —
    the browser always has the latest deploy. The `_handleForeground` guard can
    be dropped.
24. **`window.focus` vs `navigatorKey.currentContext`.** Tap routing from the
    service worker must handle "a tab is already open" (focus it and
    `postMessage` the deep link) vs "no tab" (`openWindow` the URL). The
    `openNotificationsPage` idempotence guard becomes "do not push a duplicate
    history entry when already on `/notifications`".
25. **Security.** The deployed rules leave `notifications` world-readable and
    world-writable by document path. A web client makes that trivially
    exploitable from a browser console. Ship the web app against
    `firestore.rules.next` (which requires `request.auth.uid == phone`), or the
    inbox is an open mailbox.

### 10.3 Things that port unchanged

* Every collection path, field name and wire enum value.
* Page size 20, badge cap 20, batch size 400, the `< pageSize ⇒ completed`
  rule.
* The whole copy catalogue in §6.6 and the error map in §6.1.
* `NotificationTarget.compose` / `split` (`lastIndexOf('/')`, reject
  `separator <= 0` or `separator == length - 1`).
* `parseNotificationDate`'s tolerance for `Timestamp` / number / ISO string.
* `notificationTypeFromWire`'s fallback to `system`.
* Every colour, icon choice and duration in §6.6 and §7.
* The five cubit guards, the `_pendingDismissals` set and the merge-by-id logic.
* All Cloud Functions — none of them care what client wrote the document.

---

## Open questions

Things I could not verify from the source and did not assert above.

1. **Web push VAPID key.** No `vapidKey`, no `firebase-messaging-sw.js` and no
   web Firebase config exist anywhere in the repo (`webapp/` has only the Next.js
   scaffold). Someone must provision one.
2. **`asTab: true` is dead code.** `NotificationsPage(asTab: true)` has no call
   site. I have specified it, but it may be intended for a bottom-nav layout that
   was removed (`home_feed.dart:124` says the header "lives on the profile tab
   now"). Confirm whether the web app wants a tabbed inbox.
3. **`PushService.onForegroundMessage` is never assigned.** Declared at
   `push_service.dart:98`, called at `:301`, assigned nowhere. Either it is a
   deliberate extension point or a regression — the `push_banner.dart:22-27`
   comment describes it as "the hook meant to catch that, and it was declared and
   never assigned", which reads as a fixed bug rather than a live one.
4. **The update-wall guard is only in `_handleForeground`.** `_handleTap` (the
   tray-tap path) does **not** check `AppVersionGate.current.mustUpdate`, so a
   background tap can still push a route on top of `UpdateRequiredPage`. I could
   not tell whether that is deliberate.
5. **`markAllAsRead` shows a success toast unconditionally.** The page awaits the
   cubit call, which never rethrows, then always shows "تم تحديد الكل كمقروء" —
   so on failure the user can see both the green success toast and the red
   failure toast. Intended or not, I could not tell.
6. **`refresh()` after a failure keeps the old `_cursor`.** `loadFirstPage`'s
   catch does not null it. Whether a subsequent `loadMore` can then page into a
   stale result set depends on Firestore's cursor semantics for a snapshot whose
   document may have changed; I did not test it.
7. **`NotificationsCubit.stop()` has no call site outside the cubit itself.**
   Verified with `grep -rn '\.stop()' lib/` — zero hits. It is only reached
   from `start()`'s own "different phone" branch. Sign-out relies on
   `Phoenix.rebirth` rebuilding the provider tree instead. If the web app does
   not do a full reload on sign-out, `stop()` must be wired in explicitly.
8. **The `matchingRequest` copy divergence.** The Dart factory excerpts the trade
   to 30 chars, `announceBody` in `backend/functions/index.js` does not. Since the client
   never sends this event, the server's string is what users see — but the two
   are documented as "keep in sync" and currently are not.
9. **`unbind()` clears `_phone`/`_token` before awaiting the delete.** A failed
   `unregister` therefore leaves an orphan token row with no local record of it.
   Whether that is deliberate ("the server prunes tokens FCM rejects anyway") for
   a *live* token as well as a dead one is unclear.
10. **Push `data` for the two verification rows and the two sponsored-ad
    decisions carries `actorPhone: undefined`.** `stringifyData` drops it, so the
    payload simply lacks the key. No client code reads `actorPhone` from a push
    payload, so this appears harmless — but I did not exhaustively grep every
    consumer.
11. **Whether `users/{phone}/notifications` has any TTL or retention policy.**
    Several comments say old rows "age out of the inbox", but no scheduled
    function, TTL policy or client-side purge exists in the repo that I could
    find. It may be manual.
