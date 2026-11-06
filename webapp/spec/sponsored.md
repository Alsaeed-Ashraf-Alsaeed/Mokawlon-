# الإعلانات الممولة — Sponsored ads

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`,
the Cloud Functions at `/Users/elsaid/me/Mokawlon-/functions`, and the rulesets at
the repo root. Every statement below was read out of the Dart / JS / rules source.
Anything not verified is listed in §11.

Primary sources, all read in full:

- `lib/data/models/sponsored_ad_model.dart` (500) — `SponsoredAd`, `SponsoredAdKind`, `SponsoredAdStatus`, `SponsoredAdFilter`
- `lib/data/web_services/users_firestore/sponsored_ads_firestore.dart` (268) — every query and write
- `lib/logic/sponsored_cubit/sponsored_cubit.dart` (745) — the one cubit behind all three surfaces
- `lib/logic/sponsored_cubit/sponsored_states.dart` (133)
- `lib/ui/pages/sponsored_ad_page.dart` (721) — detail page + `_AdGallery`
- `lib/ui/pages/sponsored_ad_form_page.dart` (676) — publish / edit form
- `lib/ui/pages/my_sponsored_ads_page.dart` (418) — إعلاناتي
- `lib/ui/pages/sponsored_admin_page.dart` (504) — إدارة الإعلانات
- `lib/ui/widgets/sponsored/sponsored_card.dart` (372) — `SponsoredPalette`, `SponsoredBadge`, `SponsoredKindChip`, `SponsoredAdCard`
- `lib/ui/widgets/sponsored/sponsored_strip.dart` (334) — `SponsoredStrip`, `SponsoredAdListTile`, `SponsoredEmptyState`
- `lib/ui/widgets/request/site_photos.dart` (627) — `SitePhotoPicker`, `SitePhotoViewer` (reused by the ad form)
- `lib/ui/widgets/request/trade_picker.dart` (253), `lib/ui/widgets/city_picker.dart` (302), `lib/ui/widgets/custom_textformfield.dart` (106), `lib/ui/widgets/list_footer.dart` (143)
- `lib/ui/widgets/moderation/moderation_menu.dart` (154), `lib/logic/moderation/content_filter.dart` (152), `lib/logic/moderation/blocked_users.dart` (140)
- `lib/data/web_services/users_firestore/session.dart` (159), `lib/shared.dart` (116), `lib/ui/pages/admin_hub_page.dart` (131), `lib/styles/motion.dart` (~200)
- `test/sponsored_ads_test.dart` (279), `test/sponsored_screens_test.dart` (431), `test/sponsored_widgets_test.dart` (334), `backend/rules-tests/sponsored-ads-live.test.js` (273)

Read in the relevant part: `firestore.rules` (`match /sponsoredAds` at 681–755 plus its
helpers at 56–237), `firestore.rules.next` (923–988), `firestore.indexes.json` (213–250),
`backend/functions/index.js` (`onNotificationCreated` 693–735, `onContentReportCreated` 1404–1466,
`deleteAccount` 2267–2390, `KIND_LABELS` 91–100), `lib/main.dart`,
`lib/ui/pages/home_page.dart`, `lib/ui/widgets/home/home_feed.dart`,
`lib/ui/pages/profile_page.dart`, `lib/ui/pages/notifications_page.dart`,
`lib/data/notifications/notification_events.dart`, `lib/data/models/notification_model.dart`,
`lib/data/web_services/users_firestore/notifications_firestore.dart`,
`lib/data/models/content_report_model.dart`, `lib/data/models/json_parsing.dart`,
`lib/data/arabic_text.dart`, `lib/data/images/image_variants.dart`,
`lib/data/web_services/users_firestore/firebase_storage.dart`,
`lib/ui/widgets/home/remote_image.dart`, `lib/styles/app_theme.dart`,
`lib/styles/my_style.dart`, `lib/data.dart`.

### Palette used throughout this feature

| Token | Value | Where it comes from |
|---|---|---|
| `SponsoredPalette.ink` | `#B8860B` | `sponsored_card.dart:23` — badge text/icon, pending status pill, active dot |
| `SponsoredPalette.deepInk` | `#7A5A05` | `sponsored_card.dart:26` — strip heading, disclosure paragraph, form intro text |
| `SponsoredPalette.wash` | `#FFF8E6` | `sponsored_card.dart:29` — badge fill, disclosure fill, no-photo cover fill |
| `SponsoredPalette.edge` | `#E8C86A` | `sponsored_card.dart:32` — badge/disclosure hairline, card border at 80% alpha, inactive dot at 60% alpha |
| `AppTheme.accent` (`MyStyles.c2`) | `rgb(48,101,67)` = `#306543` | `my_style.dart:7` — brand green |
| `AppTheme.tint` (`MyStyles.c1`) | `rgb(187,222,192)` = `#BBDEC0` | `my_style.dart:6` — chip fills, avatar placeholders |
| `AppTheme.surface` / `AppTheme.card` | `#FFFFFF` | `app_theme.dart:15,18` |
| `AppTheme.border` | `Colors.grey.shade300` = `#E0E0E0` | `app_theme.dart:26` |
| `AppTheme.textPrimary` / `textSecondary` / `textFaint` | `rgba(0,0,0,.87)` / `.54` / `.38` | `app_theme.dart:29-31` |
| green "live" | `#2F8F5B` | `my_sponsored_ads_page.dart:392`, `sponsored_admin_page.dart:451` |
| red "rejected" | `#B4442F` | `my_sponsored_ads_page.dart:364,389`, `sponsored_admin_page.dart:381,453` |
| WhatsApp button | `#25D366` | `sponsored_ad_page.dart:501` |
| error banner | fill `#FDECEA`, border `#F5C6C2`, text `#A1281C` | `sponsored_ad_form_page.dart:588-594` |
| form intro | fill `#FFF8E6`, border `#E8C86A`, icon `#B8860B`, text `#7A5A05` | `sponsored_ad_form_page.dart:418-448` |

Sizing note: the whole app runs under `ScreenUtilInit(designSize: Size(400, 800))`
(`main.dart:149`). `.w` scales by `viewportWidth/400`, `.h` by `viewportHeight/800`,
`.r` by the smaller ratio. **For the web build, read every `.w`/`.h`/`.r` number in this
document as a CSS pixel at a 400 px-wide design baseline.** The app is
`locale: Locale('ar')`, `supportedLocales: [ar]` (`main.dart:194-195`), so the entire tree
is RTL; every "start/leading" below means *right*.

---

## 1. Screens and entry points

There are four screens plus one embedded widget. All five are driven by one app-wide
`SponsoredCubit`, created in `main.dart:163` inside the `MultiBlocProvider` that wraps
`MaterialApp` — so any pushed route can `context.read<SponsoredCubit>()` without an
explicit provider.

### 1.1 `SponsoredStrip` — the home-page carousel (embedded)

`lib/ui/widgets/sponsored/sponsored_strip.dart:30`.

Rendered as the **first** child of the home feed's `ListView`, above
`RecentlyViewedRow` and every section (`home_feed.dart:138`). It is not a page; it has no
route.

- Draws **nothing at all** (`SizedBox.shrink()`, measured size `Size.zero` in
  `sponsored_widgets_test.dart:172`) when the state is not `SponsoredStripState`,
  or when `state.ads.isEmpty` — which covers loading, error, and genuinely-empty
  (`sponsored_strip.dart:42-44`).
- When non-empty: a heading row, a `PageView` of full-width cards at `height: 245.h`,
  and a dot row when there is more than one ad.

Data is loaded by `HomePage.initState` (`home_page.dart:80-82`):

```dart
final SponsoredCubit sponsored = context.read<SponsoredCubit>();
sponsored.bind(isGuestUser ? '' : widget.phone);
sponsored.loadStrip();
```

and re-loaded by the home feed's pull-to-refresh
(`home_feed.dart:72`: `context.read<SponsoredCubit>().loadStrip(reset: true)`).
Nothing polls.

### 1.2 `SponsoredAdPage` — one ad in full

`lib/ui/pages/sponsored_ad_page.dart:32`. AppBar title **`إعلان ممول`**.

Reached from four places, each pushing a `MaterialPageRoute` that re-provides both
`SponsoredCubit` and `UsersCubit` by value:

1. Tapping a card in the strip (`sponsored_strip.dart`, `_open`). On the API build an I1 card is not the whole advert
   (`SponsoredCubit.cardsAreWhole` false: no contact number, one photograph), so the page is read first through I2
   (`SponsoredCubit.loadById` → `SponsoredAdsApi.fetchById`, `GET /ads/{id}`); when that read fails or finds nothing the
   tap toasts `تعذر فتح الإعلان الآن، برجاء المحاولة لاحقا` and opens nothing.
2. Tapping a row in إعلاناتي (`my_sponsored_ads_page.dart:167-181`).
3. Tapping a row in the admin queue (`sponsored_admin_page.dart:208-222`).
4. Tapping a `sponsoredAdUpdate` notification in the inbox
   (`notifications_page.dart`) — this one first resolves the document by id through
   `SponsoredCubit.loadNotified`, and returns `null` (the tap does nothing) when the ad has
   been deleted. It reads Firestore on BOTH builds (`SponsoredAdsFirestore.fetchById`): the
   inbox is still Firestore's, so its id is a Firestore document's in any state, and I2 serves
   live adverts only. It moves with the notifications port.

Layout, top to bottom (`sponsored_ad_page.dart:219-267`), inside a `ListView` with
`padding: EdgeInsets.only(bottom: 24.h)`:

| # | Element | Condition |
|---|---|---|
| 1 | Publisher card (avatar 48.r, name, "عرض حساب المعلن", chevron) | `ad.publisherPhone` or `ad.publisherName.trim()` non-empty — so never on the API build, whose adverts name no publisher (I1 and I2; the owner's decision BC) |
| 2 | Amber disclosure strip | always |
| 3 | `_AdGallery` — full-width paged photos, `height: 220.h` | `ad.hasImages` |
| 4 | Title, `19.r` bold, `height: 1.4` | always |
| 5 | Fact chips (`_facts`) | always (the kind chip always renders) |
| 6 | `تفاصيل الإعلان` card | `ad.details.trim().isNotEmpty` |
| 7 | Trade chips | `ad.services.isNotEmpty` |
| 8 | Owner status note | `_isMine` |

AppBar actions, in logical order (`sponsored_ad_page.dart:183-209`):
share (`Icons.share_outlined`, 20.r, tooltip `مشاركة الإعلان`), delete
(`Icons.delete_outline`, 22.r, `Colors.redAccent`, tooltip `حذف`, only when `_canDelete`),
and `ModerationMenu` (⋮, hides itself on your own content).

`bottomNavigationBar` is the two-button contact bar (`واتساب`, `اتصال`) — **`null` when
`_isMine`, or when `ad.callablePhone.trim()` is empty** (`SponsoredAdPage.build`). On the API
build an advert without a typed number has no contact bar.

### 1.3 `SponsoredAdFormPage` — publish or edit

`lib/ui/pages/sponsored_ad_form_page.dart:80`. AppBar title
**`إعلان ممول`** when composing, **`تعديل الإعلان`** when `existing != null`
(`:263-266`).

Two entry points:

1. **The "أعلن" bottom-bar destination.** `home_page.dart:218-224` splices a
   non-page destination (`_TabId.publish`, label `أعلن`, `Icons.campaign_outlined` /
   `Icons.campaign`) into the middle of the tab list at index `content.length ~/ 2`.
   Selecting it runs `openPublishAd()` (`home_page.dart:250-269`) rather than switching
   tabs. Because the bar length varies by role, so does the splice point:
   guest `[home, publish, services, profile]`, signed-in
   `[home, services, publish, requests, chats, profile]`, moderator
   `[home, services, requests, publish, chats, profile, admin]`.
2. **إعلاناتي → the `+` app-bar button, or a row's `تعديل` button**
   (`my_sponsored_ads_page.dart:67-82, 191-196, 298-303`).

`openPublishAd` has two pre-checks before pushing:
- `isGuestUser` → toast `سجّل الدخول أولًا حتى تتمكن من نشر إعلان`, no navigation.
- `usersCubit.currentUserModel == null` → toast `جارٍ تحميل بياناتك، حاول بعد لحظة`.
  The form copies the author's name and photo onto the ad, so it must not open without
  a loaded account.

### 1.4 `MySponsoredAdsPage` — إعلاناتي

`lib/ui/pages/my_sponsored_ads_page.dart:30`. AppBar title **`إعلاناتي`**, with one
action: `+` (`Icons.add`, 24.r, `AppTheme.accent`, tooltip `إعلان جديد`).

Reached from حسابي → نشاطي → the tile titled `إعلاناتي` / subtitle
`الإعلانات الممولة التي نشرتها` / icon `Icons.campaign_outlined`
(`profile_page.dart:290-296`). The tile is rendered only when `!isGuestUser`.
`_openMySponsoredAds` (`profile_page.dart:511-525`) refuses with
`جارٍ تحميل بياناتك، حاول بعد لحظة` if `currentUserModel` is still null.

Shows **every** status, including rejected and expired — deliberately, because the
rejection reason is shown nowhere else.

### 1.5 `SponsoredAdminPage` — إدارة الإعلانات

`lib/ui/pages/sponsored_admin_page.dart:40`. AppBar title **`إدارة الإعلانات`**.

Reached from the `الإدارة` tab (rendered only when
`!isGuestUser && Moderators.contains(widget.phone)`, `home_page.dart:141, 205-212`)
→ `AdminHubPage` → the first "door": icon `Icons.campaign_outlined`, title
`الإعلانات الممولة`, subtitle `مراجعة واعتماد الإعلانات قبل ظهورها`
(`admin_hub_page.dart:54-60`).

Opens on the `قيد المراجعة` filter (`sponsored_admin_page.dart:63`).

### 1.6 Related surfaces that mention an ad

- **Inbox row.** `NotificationType.sponsoredAdUpdate` renders with
  `Icons.campaign_outlined` and colour `#B8860B` (`notification_tile.dart:31, 62`) —
  the same amber as the badge, deliberately.
- **Report sheet.** `ReportedContentKind.sponsoredAd`, label `إعلان ممول`
  (`content_report_model.dart:96, 118`); the Cloud Function's push label is the same
  string (`backend/functions/index.js:99`).

---

## 2. User journeys (numbered, step by step, including every branch)

### J1 — A visitor sees the strip on the home page

1. `HomePage.initState` runs `sponsored.bind(isGuestUser ? '' : phone)` then
   `sponsored.loadStrip()` (`HomePage.initState`). `bind` also attaches, once, a listener to
   the `BlockedUsers` singleton and one to its `serverListChanged` (`SponsoredCubit.bind`; the
   second fires on the API build only, J2).
2. `loadStrip()` (`SponsoredCubit.loadStrip`):
   - **Branch A — a fetch is already in flight** (`_loadingStrip`): returns immediately,
     emitting nothing.
   - **Branch B — cache is fresh** (`_stripLoadedAt != null` and less than
     `cacheTtl = 5 minutes` old, `:51, :108-111`): emits
     `SponsoredStripState(ads: visibleStrip)` from memory, **no query**.
   - **Branch C — cold or stale**: if `_stripLoadedAt == null` it first emits
     `SponsoredStripState(ads: [], loading: true)`, then reads `SponsoredAdsReads.fetchStrip()`,
     by build:
     - Firebase: `SponsoredAdsFirestore.fetchStrip` → `fetchPage(status: approved, limit: 15)`
       (`pageSize`), the headroom step 5 explains;
     - API: `SponsoredAdsApi.fetchStrip` → I1, `GET /ads/strip?limit=6` (`stripLimit`, which is
       `stripSize`), signed when somebody is (`authIfSignedIn`). I1 answers only what is live,
       and for a signed caller leaves out the adverts of a publisher they blocked (W-8f).
3. On success: `_stripRaw = page.ads`, `_stripLoadedAt = now`, emit
   `SponsoredStripState(ads: visibleStrip)`.
4. On failure: logs, sets `_stripLoadedAt = null` (**a failure is never cached**,
   `:190`), emits `SponsoredStripState(ads: visibleStrip, error: <code>)`.
5. `visibleStrip` (`SponsoredCubit.visibleStrip`) filters `_stripRaw` to
   `ad.isLive && !BlockedUsers.instance.contains(ad.publisherPhone)` — on the API build the
   cards carry no publisher's phone, so this hides nothing there — and then truncates
   to **6** (`SponsoredAdsFirestore.stripSize`). The fetch deliberately asks for 15 and
   the display cap is applied *after* the liveness filter — reading exactly 6 starved
   the strip when the six newest approved ads were all expired or paused (`:171-179`).
6. The widget: empty list → zero-height box; non-empty → heading + pager + dots.
7. **Auto-advance.** With ≥2 ads a `Timer` fires every **6 s**
   (`sponsored_strip.dart:86, 118-143`). On tick:
   - if `reduceMotion(context)` (i.e. `MediaQuery.disableAnimationsOf`) → re-arm the
     timer and do nothing else;
   - else `next = (page + 1) % ads.length`; if `next == 0` → `jumpToPage(0)` (no reverse
     scroll through every card), otherwise `animateToPage(next, 450 ms, Curves.easeOutCubic)`.
   - `onPageChanged` (from a swipe *or* the timer) calls `setState` and re-arms the timer,
     so a manual swipe resets the dwell.
8. **The list can change underneath the pager.** `didUpdateWidget`
   (`sponsored_strip.dart:100-109`) fires only when `ads.length` changed; if the current
   page index is now past the end it clamps and `jumpToPage`s, then re-arms the timer.
9. Tapping a card → J3.

### J2 — Blocking an advertiser while the strip is on screen

1. `BlockedUsers.instance.block(phone)` updates the local set, persists to
   `SharedPreferences['blockedPhones']`, mirrors to
   `users/{owner}/blocked/{blocked}` (best-effort), and calls `notifyListeners`.
2. `SponsoredCubit._onBlocksChanged` runs. If `_stripLoadedAt == null`
   (nothing ever loaded) it returns; otherwise it re-emits
   `SponsoredStripState(ads: visibleStrip)` — recomputed from the raw page in memory,
   **with no new query**.
3. The card disappears from the strip on the next frame.
4. On the API build step 2 hides nothing (the cards carry no phone). There the block reaches
   the server (M2), and when the server's list moves `BlockedUsers.serverListChanged` fires
   `SponsoredCubit._onServerListChanged`: the strip is read again (`loadStrip(reset: true)`)
   if it was read, or is still showing cards after a failed read; a read already in flight is
   followed by another when it lands (`_stripAgain`). I1 then leaves the publisher out
   (W-8f).

### J3 — Reading one ad

1. `SponsoredAdPage.initState` fires `registerAdView(ad)` **unawaited**
   (`sponsored_ad_page.dart:66`).
2. `registerAdView` (`sponsored_cubit.dart:696-712`):
   - returns immediately if `phone.isEmpty` (guest) or `ad.id.isEmpty`;
   - returns if `ad.publisherPhone == phone` (the author's own visit never counts);
   - on the API build (`SponsoredAdsReads.countsViews` false) returns here: nothing is sent and
     nothing is marked, so a later build that counts starts clean. The new backend HAS a counter
     for an advert (I7, `POST /api/v1/ads/:id/views`), and the site's new-backend build posts to it
     from the advert's page (`BumpAdvertViews`; rev11's FEATURE REVIEW 27, F-1); the app's half,
     `countsViews` true, is the phone lane's;
   - reads `SharedPreferences` key `'adViewed|{ad.id}'`; if `true`, returns;
   - `await incrementViews(ad.id)` → `FieldValue.increment(1)` on `views`;
   - **only then** `prefs.setBool(key, true)` and `ad.views++` in memory. A failed write
     is therefore retried on the next visit rather than silently swallowed.
   - Any throw is caught and logged only.
3. The reader (not the author) gets the pinned contact bar.
   - **`واتساب`** → `whatsAppUri(phone: ad.callablePhone, message: 'السلام عليكم، بخصوص إعلانكم في مقاولون: {ad.title}')`,
     i.e. `whatsapp://send?phone=<enc>&text=<enc>`. On launch failure:
     toast `تعذر فتح واتساب، تأكد من تثبيته`.
   - **`اتصال`** → `tel:{ad.callablePhone}`. On failure: toast `تعذر فتح تطبيق الاتصال`.
   - `callablePhone` = `contactPhone.trim()` when non-empty, else `publisherPhone`
     (`SponsoredAd.callablePhone`). That fallback is Firebase's. On the API build the advert is
     I2's, which names no publisher, so `callablePhone` is the number typed or nothing (none is
     NULL; the API serves no login number: 0100's note, the owner's decision BC) — and with
     nothing the page draws no contact bar (above), as the site's own /ads/[id] draws no call
     button.
4. **Share** (app bar, always available, `sponsored_ad_page.dart:134-152`) composes:
   ```
   إعلان من تطبيق مقاولون:
   <blank line>
   {title}
   المنطقة: {location}      ← only if location non-blank
   السعر: {price}           ← only if hasPrice
   للتواصل: {callablePhone} ← only if non-blank
   ```
   and opens `whatsapp://send?text=<enc>` (no recipient — WhatsApp's own contact picker).
   No read, no write.
5. **Publisher card tap** (`:78-109`):
   - guarded by `_openingProfile` so it cannot be tapped twice; the chevron is replaced
     by an 18.r `CircularProgressIndicator` while in flight;
   - returns early if `ad.publisherPhone.isEmpty`;
   - `usersCubit.getEachWorkerDataFromCubit(phone)` → one read of `users/{phone}`;
   - `null` or a model with an empty phone (deleted account, or a *customer* — customers
     have no profile page) → toast `حساب المعلن غير متاح`, stay put;
   - otherwise push `EachWorkerPage(worker: publisher)`.
6. **Gallery** (`_AdGallery`, `:608-721`): a `PageView` at `height: 220.h` inside a
   `ClipRRect(16.r)`. A `x / n` counter chip (`Colors.black54`, radius 12.r) sits
   bottom-start when there is more than one photo; a `Icons.fullscreen` badge
   (`Colors.black38`, circular, 5.r padding) sits top-end always. Tapping a photo opens
   `SitePhotoViewer` — a full-screen black `Scaffold` with `InteractiveViewer`
   (`minScale: 1, maxScale: 4`), a close button, and a `x / n` pill; the route fades in
   over `AppMotion.medium` (260 ms) and out over `AppMotion.fast` (140 ms)
   (`site_photos.dart:447-467`).
7. **⋮ ModerationMenu** (`moderation_menu.dart`): renders nothing when
   `authorPhone.isEmpty` or `authorPhone == userPhone`. Two items:
   `الإبلاغ عن إعلان ممول` and `حظر هذا الحساب`.
   - Report → bottom sheet → writes to `reports` → toast
     `تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة` → *then offers* a block dialog
     (`حظر {name}` / body `لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من صفحة "الحسابات المحظورة" داخل حسابي.`).
   - Block confirmed → `BlockedUsers.block`, `usersCubit.purgeBlockedFromLoadedLists()`,
     toast `تم حظر {name}`, then `onBlocked` fires
     `Navigator.of(context).maybePop()` — the ad page pops, because the ad behind it has
     just vanished from every feed (`sponsored_ad_page.dart:204-207`).
8. **The author's view instead of the contact bar** (`_ownerNote`, `:555-599`), one line
   of `12.r` `textSecondary` text in an outlined card:
   - pending → `هذا إعلانك، وهو قيد المراجعة. سيظهر للمستخدمين بعد اعتماده.`
   - rejected with no note → `لم يتم اعتماد هذا الإعلان. يمكنك تعديله وإعادة إرساله.`
   - rejected with a note → `لم يتم اعتماد هذا الإعلان: {reviewNote}`
   - approved & expired → `انتهت مدة عرض هذا الإعلان.` — read before the pause: the new
     backend's sweep (`retire_expired_ads`, 0100) switches every ended run off
   - approved & `!isActive` → `هذا إعلانك، وهو متوقف مؤقتًا ولا يظهر للمستخدمين.`
   - approved, live, `daysRemaining == null` → `هذا إعلانك، وهو معروض الآن في الصفحة الرئيسية.`
   - approved, live, `daysRemaining = n` → `هذا إعلانك، وهو معروض الآن. متبقٍ {n} يومًا.`
9. **Delete** (`_canDelete` = author **or** a moderator, `:57-58`; `:154-172`):
   confirm dialog title `حذف الإعلان`, message
   `سيتم حذف هذا الإعلان نهائيًا. لا يمكن التراجع عن هذا الإجراء.`, confirm `حذف`
   (red), cancel `إلغاء` (green). On confirm → `deleteAd`; success → toast
   `تم حذف الإعلان` + pop; failure → toast `تعذر حذف الإعلان`, stay.

### J4 — Publishing a new ad

1. Enter via "أعلن" or إعلاناتي `+`. Guest/loading branches as in §1.3.
2. The form initialises (`sponsored_ad_form_page.dart:118-138`): all controllers empty,
   `_kind = offering`, `_trades = []`, `_images = []`,
   **`_location = widget.user.location`** (the author's own city — the default that is
   right most of the time). Listeners on title/price/details call `setState` so the live
   preview redraws on every keystroke.
3. The user fills in, in screen order:
   `نوع الإعلان` (two tiles) → `عنوان الإعلان` → `تفاصيل الإعلان` → `التخصصات` →
   `المدينة` → `السعر أو الميزانية` → `رقم التواصل` → `صور الإعلان` → `معاينة الإعلان`
   (+ cover picker) → submit button + terms line.
4. Tap `إرسال للمراجعة`. `_submit` (`:181-255`):
   1. `FocusScope.unfocus()`.
   2. `_validate()` — see §6. If it returns a message: `setState(_error = msg)`, the
      red banner (§6.4) appears at the top of the list and nothing is written.
   3. `Session.phone` (the Firebase `currentUser.uid`) is read. If null/empty →
      `_error = 'انتهت جلسة الدخول. سجّل الدخول مرة أخرى لنشر إعلانك'`, stop.
      **This uid, not `widget.user.phone`, becomes `publisherPhone`** — the rules match
      `request.auth.uid == publisherPhone` and "meant to be equal" is not a guarantee
      (`:190-208`).
   4. `_busy = true`, `_error = null` — every field and the picker go disabled.
   5. Build the model:
      `id: existing?.id ?? ''`, trimmed title/details/price/contact,
      `publisherName: user.name`, `publisherImageUrl: user.imageUrl`,
      `location: _location.trim()`, `services: _trades`, `images: _images`,
      `date: existing?.date ?? now.toString()` (**an edit keeps its original date**),
      `expiresAt: (now + 30 days).toString()`, `status: pending`.
   6. New ad → `cubit.publish(ad)`; edit → `cubit.resubmit(ad)`.
5. `publish` (`sponsored_cubit.dart:415-450`):
   - `SponsoredAdsFirestore.publish` → `sponsoredAds.add(toJson() with status forced to 'pending')`,
     returns the new id;
   - prepends a copy into `mine` (`SponsoredAd.fromJson(ad.toJson(), id: id)..status = pending`)
     and emits `SponsoredMineState`;
   - fires `_notifyAdmins` **unawaited** — an ad that saved but failed to notify is still
     an ad;
   - emits `SponsoredActionSuccessState(operation: 'publish', message: 'تم إرسال إعلانك للمراجعة، وسيظهر بعد اعتماده')`;
   - on throw: emits `SponsoredActionFailureState(operation: 'publish', error: code)` and
     returns `null`.
6. Back in `_submit`: `_busy = false`. If the write failed →
   `_error = 'تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى'`, the page **stays open** so
   the user does not lose what they typed. If it succeeded → toast
   `تم إرسال إعلانك للمراجعة` and `Navigator.pop(true)`.
7. In parallel, `_notifyAdmins` (`:499-515`) writes one inbox document per moderator
   (excluding the author) — see §5.2.

### J5 — Uploading photos

1. `SitePhotoPicker(maxImages: kMaxAdImages = 4)` (`sponsored_ad_form_page.dart:367-374`).
2. Tap `أضف صورة` (a 78.r bordered tile) → `ImagePicker().pickMultiImage()`.
   - Picker throws → inline red `تعذر فتح معرض الصور`.
   - Empty selection → nothing.
3. The selection is trimmed to the remaining slots. If it was trimmed:
   `يمكن إضافة 4 صور كحد أقصى — تم رفع أول {n} منها`.
4. Each file uploads sequentially through `UsersCubit.uploadImage` → `Storage.uploadImage`:
   - a `.gif` goes up **as-is** to `images/{uniqueId}.gif` with no resolution ladder, and
     is rejected client-side with `StateError` if `>= 8 MB`
     (`firebase_storage.dart:94-107`);
   - anything else is compressed to WebP (falling back to JPEG) at three rungs —
     `small` (short edge 240, q78, suffix `_s`), `medium` (480, q80, `_m`),
     `full` (1280 short / 1920 long, q82, no suffix) — and the object id gets the
     `t2_` scheme marker only when all three rungs uploaded
     (`image_variants.dart:82-135`, `firebase_storage.dart:110-168`);
   - metadata `cacheControl: public, max-age=31536000, immutable`.
5. A placeholder thumb with a spinner is shown per in-flight upload; each finished URL is
   appended one at a time (`site_photos.dart:143-152`), accumulated into a local list so
   two uploads finishing in the same frame cannot clobber each other.
6. Failures: all failed → `تعذر رفع الصور، تحقق من الاتصال وحاول مرة أخرى`;
   some failed → `تعذر رفع {n} من الصور`.
7. With more than one image the form shows `_coverPicker`
   (`sponsored_ad_form_page.dart:507-580`): the caption
   `اضغط على صورة لجعلها صورة الغلاف`, a 56.r horizontal thumbnail row, the first
   thumbnail bordered 2 px in `AppTheme.accent` with a `الغلاف` ribbon. Tapping any other
   thumbnail moves it to index 0 and the live preview redraws with the new crop.

### J6 — An admin works the queue

1. `الإدارة` tab → `الإعلانات الممولة` door → `SponsoredAdminPage`.
2. `initState` → `loadAdmin(filter: pending)` (`sponsored_admin_page.dart:63`).
3. `loadAdmin` (`sponsored_cubit.dart:302-378`):
   - **not admin** → emits `SponsoredAdminState(ads: [], filter, completed: true)` and
     issues no query. (Asserted by `sponsored_screens_test.dart:175-189`.)
   - `filterChanged` or `reset` → clears `adminAds`, `_adminCursor`, `adminCompleted`.
   - `!reset && !filterChanged && (adminCompleted || !more) && adminAds.isNotEmpty` →
     re-emits the in-memory list, **no query** (re-opening the panel must not walk the
     collection).
   - otherwise → `fetchPage(status: _statusForFilter(filter), startAfter: _adminCursor)`
     with the default limit 15.
4. Filter chips (`الكل` / `قيد المراجعة` / `المنشورة` / `المرفوضة`) sit in a 52.h
   horizontal `ListView` with `reverse: true`; tapping one calls `loadAdmin(filter: …)`.
   `SponsoredAdFilter.all` maps to `status: null` — no `where` clause — which is
   deliberately kept nullable so a future filter cannot silently narrow the audit view
   (`sponsored_cubit.dart:380-401`).
5. Scrolling within 400.h of the bottom calls `loadAdmin(more: true)`
   (`sponsored_admin_page.dart:76-83`).
6. Each row is a `SponsoredAdListTile`: the real `SponsoredAdCard`, then a trailing block
   with the publisher name, a status pill, the refusal reason if any, and buttons.
   Button set (`:357-398`):
   - `حذف` (outlined, `Colors.redAccent`) — always;
   - `رفض` (outlined, `#B4442F`) — unless already rejected;
   - `اعتماد ونشر` (filled, `AppTheme.accent`) — unless already approved.
   All three are disabled while that ad's id is in `_busyIds` (a **set**, so a second row
   stays usable while the first is writing).
7. **Approve**: `decide(ad, approved)` → toast `تم اعتماد الإعلان` or
   `تعذر اعتماد الإعلان`.
8. **Reject**: opens an `AlertDialog` titled `سبب الرفض`, a 3-line `maxLength: 300` RTL
   `TextField` with hint `يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله`, actions
   `رفض الإعلان` (red, pops `controller.text.trim()`) and `إلغاء` (pops `null`).
   **`null` aborts; an empty string is a deliberate refusal with no reason** — only the
   first branch returns early (`:110-112`). Then `decide(ad, rejected, note)` → toast
   `تم رفض الإعلان وإبلاغ صاحبه` or `تعذر رفض الإعلان`.
9. **Delete**: confirm dialog `حذف الإعلان` /
   `سيتم حذف الإعلان نهائيًا من قاعدة البيانات. استخدم «رفض» بدلًا من ذلك إذا أردت إبلاغ صاحبه بالسبب.`
   / confirm `حذف نهائي`. Then `deleteAd` → toast `تم حذف الإعلان` or `تعذر حذف الإعلان`.
10. `decide` (`sponsored_cubit.dart:524-585`):
    - **client-side admin guard**: not an admin → emits
      `SponsoredActionFailureState(operation: 'decide', error: 'not-admin')`, returns
      `false`, no write, no notification;
    - writes only the four review fields;
    - mirrors the decision onto the in-memory model (`ad.status`, `ad.reviewNote`
      cleared on approval, `ad.reviewedAt = now`, `ad.reviewedBy = adminPhone`);
    - `_applyFilterToAdminList()` drops rows that no longer match the current filter —
      so approving from the `قيد المراجعة` tab makes the row leave;
    - `_stripLoadedAt = null` — the cached strip is now wrong either way;
    - fires `_notifyAuthor` unawaited;
    - emits `SponsoredAdminState` then `SponsoredActionSuccessState(operation: 'decide',
      message: approved ? 'تم اعتماد الإعلان ونشره' : 'تم رفض الإعلان')`.
11. Empty queue copy by filter (`sponsored_admin_page.dart:303-314`):
    - pending → `لا توجد إعلانات بانتظار المراجعة.\nكل شيء تمت مراجعته.` (icon `Icons.inbox_outlined`)
    - approved → `لا توجد إعلانات منشورة حاليًا.`
    - rejected → `لم يتم رفض أي إعلان.`
    - all → `لا توجد إعلانات بعد.` (icon `Icons.campaign_outlined` for the last three)

### J7 — The author manages their ads (إعلاناتي)

1. `initState` → `loadMine()` (no args).
2. `loadMine` (`sponsored_cubit.dart:216-290`):
   - a fetch in flight and `!reset` → return (scroll spam is dropped); a fetch in flight
     and `reset` → **await** the in-flight `Completer` and then proceed, so pull-to-refresh
     is never a silent no-op (`:219-225`);
   - `phone.isEmpty` (guest) → emit `SponsoredMineState(ads: [], completed: true)`, no
     query;
   - `reset` → clear `mine`, `_mineCursor`, `mineCompleted`, `_mineFetched`;
   - `!reset && (mineCompleted || !more) && _mineFetched` → re-emit from memory;
     the `_mineFetched` flag (not `mine.isNotEmpty`) is what stops a publish-seeded list
     being mistaken for a fetched one (`:80-87`);
   - fetch `fetchByPublisher(phone, startAfter: _mineCursor)`, dedupe by `id` before
     `addAll` (a locally-prepended new ad comes back on page one), advance the cursor,
     set `mineCompleted = page.exhausted`, `_mineFetched = true`.
3. Empty list → a `SponsoredEmptyState` with
   `لم تنشر أي إعلان بعد.\nالإعلان الممول يظهر أعلى الصفحة الرئيسية لكل المستخدمين.`
   plus a green `أنشئ إعلانك الأول` button.
4. Non-empty → `RefreshIndicator` (`onRefresh: loadMine(reset: true)`) over a
   `ListView.builder` of `ads.length + 1` items; the last is a `ListEndFooter`
   with `endLabel: 'لا توجد إعلانات أخرى'`. Scroll within 400.h of the bottom calls
   `loadMine(more: true)`.
5. Per row (`_ownerControls`): status pill + optional `{n} مشاهدة` +
   optional `سبب الرفض: {note}`, then a button row. The pill (`_statusLabel`): a status
   other than approved is its own word; approved reads the run's end FIRST — `انتهت المدة` —
   then the pause — `متوقف مؤقتًا` — then `معروض الآن` / `معروض · متبقٍ {n} يوم`. The end
   comes first because the new backend's sweep (`retire_expired_ads`, 0100) switches every
   ended run off, and read the other way round every ended ad said `متوقف مؤقتًا` beside
   `إعادة النشر`. The buttons:
   - `حذف` (`Colors.redAccent`) and `تعديل` (`AppTheme.textSecondary`) — always;
   - **if approved AND expired** → `إعادة النشر` (`Icons.replay_circle_filled_outlined`);
   - **else if approved** → `إيقاف مؤقت` / `تشغيل` (pause/play icons);
   - **pending or rejected** → neither pause nor renew. Pausing an ad that is not running
     would be a switch with nothing behind it (`:307-324`).
   Every button is disabled while that ad's id is in `_busyIds`.
6. **Pause / resume** (`_togglePause`, `:84-92`): `setActive(ad, !ad.isActive)` →
   the cubit writes only `{isActive}`, mutates the model, invalidates
   `_stripLoadedAt`, emits `SponsoredMineState` + success with message
   `تم تشغيل الإعلان` or `تم إيقاف الإعلان مؤقتًا`. On failure the page shows
   `تعذر تنفيذ الإجراء`. **Status is untouched** — resuming must not require a second
   approval.
7. **Edit** → the form with `existing: ad` → `resubmit` (§J8).
8. **Renew** (`_renew` → `SponsoredCubit.renew`): confirm dialog `إعادة نشر الإعلان` /
   `سيُرسل إعلانك للمراجعة من جديد، وبعد اعتماده يُعرض 30 يومًا أخرى.` / confirm
   `إعادة النشر`. Success toast `أُرسل إعلانك للمراجعة، وسيُعرض بعد اعتماده`.
   - **Firebase build**: it rebuilds the ad **unchanged except** `isActive: true` (a
     leftover pause must not carry over), `expiresAt = now + 30 days`, `date: ad.date`
     (keeps its place in the ordering), `views: ad.views` (`_renewedByEdit`), then the same
     `resubmit`. Failure `تعذر إعادة النشر، حاول مرة أخرى`.
   - **API build**: I12, `POST /ads/:id/renew` with `{}` — nothing else is sent. The server
     puts the ad back in review switched on with no run; its thirty days start at the
     approval (owner, 30 Oct 2026); the copy in memory is set the same (pending, on, no
     expiry, no note). Refused, by cause, as the site words them: 409 `not_renewable` →
     `هذا الإعلان أُرسل للمراجعة أو لم تنتهِ مدته بعد` and the list read again; 404 →
     `لم يعد هذا الإعلان موجودًا` and the list read again; the session's four and the 503
     in `apiMessage`'s words; anything else `تعذر إعادة النشر، حاول مرة أخرى`.
9. **Delete**: confirm dialog `حذف الإعلان` / `سيتم حذف هذا الإعلان نهائيًا.` /
   confirm `حذف`. Then `deleteAd` → `تم حذف الإعلان` or `تعذر حذف الإعلان`.
10. `deleteAd` (`sponsored_cubit.dart:656-686`) removes the id from `mine`, `adminAds`
    **and** `_stripRaw`, then emits `SponsoredStripState`, `SponsoredMineState`,
    `SponsoredAdminState` and a success state — one delete refreshes all three surfaces
    with no further reads.

### J8 — Editing an approved ad sends it back to review

1. `resubmit` (`sponsored_cubit.dart:460-496`) refuses outright if `ad.id.isEmpty`.
2. `updateContent` (`sponsored_ads_firestore.dart:209-216`) writes `toJson()` **plus**
   `status: 'pending'`, `reviewNote: ''`, `reviewedAt: ''`, `reviewedBy: ''`.
   This is the whole reason it is not a plain field update: an approved ad whose text can
   be rewritten in place is an unreviewed ad on the home screen.
3. The cubit replaces `mine[index]` with the new model, sets `_stripLoadedAt = null`,
   fires `_notifyAdmins` unawaited, and emits `SponsoredMineState` +
   `SponsoredActionSuccessState(operation: 'resubmit', message: 'تم إرسال التعديل للمراجعة')`.
   That is every edit on Firestore, whose `updateContent` answers `pending`. On the app's API
   build `updateContent` answers the status I4 left the ad in, and since 0347 an edit that
   changed nothing keeps its approval or its refusal: then the row in «إعلاناتي» is left as it
   was and the message is `لم يتغيّر شيء في الإعلان، فبقي كما كان` (the phone lane's R22-W13-1).
4. The form toasts the success's message on an edit — `تم إرسال إعلانك للمراجعة` stays the
   publish's toast — and pops with `true` (R22-W13-1; it showed `تم إرسال إعلانك للمراجعة` for
   both before).

### J9 — The author is told the outcome

1. `_notifyAuthor` (`sponsored_cubit.dart:587-611`) is skipped when
   `ad.publisherPhone.isEmpty` or `ad.publisherPhone == phone` (an admin deciding on
   their own ad).
2. It writes one document to `users/{authorPhone}/notifications/{autoId}`:
   - approved → title `تم نشر إعلانك`, body
     `إعلانك "{title≤40}" ظاهر الآن في أعلى الصفحة الرئيسية`
   - rejected with no reason → title `لم يتم نشر إعلانك`, body
     `إعلانك "{title≤40}" لم يُقبل. يمكنك تعديله وإعادة إرساله`
   - rejected with a reason → title `لم يتم نشر إعلانك`, body
     `إعلانك "{title≤30}": {reason≤80}`
   All with `type: 'sponsoredAdUpdate'`, `targetType: 'sponsoredAd'`, `targetId: adId`,
   `actorPhone: null`.
3. `onNotificationCreated` (Cloud Function) fans that document out as an FCM push.
4. Tapping the inbox row → `SponsoredCubit.loadById(targetId)` → one document read →
   `SponsoredAdPage`, or nothing when the ad is gone.

### J10 — A guest tries to act

- Sees the strip and can open any ad (reads are open to everyone).
- Cannot publish: `openPublishAd` shows
  `سجّل الدخول أولًا حتى تتمكن من نشر إعلان`.
- Has no إعلاناتي tile on حسابي.
- `registerAdView` returns before writing, so a guest never counts a view — and
  `firestore.rules` would refuse the write anyway (`allow update: if signedIn() && …`).
- Can still report and block: the report sheet accepts an empty `reporterPhone`, and
  `BlockedUsers` is device-local.

---

## 3. State model (cubit/bloc states and every transition)

One cubit, `SponsoredCubit extends Cubit<SponsoredStates>`, created once per app
(`main.dart:163`). Initial state `SponsoredInitialState`.

### 3.1 State classes (`sponsored_states.dart`)

| Class | Fields | Consumed by |
|---|---|---|
| `SponsoredInitialState` | — | nobody; every builder narrows past it |
| `SponsoredStripState` | `List<SponsoredAd> ads` (already filtered to live+unblocked, capped at 6), `bool loading = false`, `String? error`; getter `isEmpty` | `SponsoredStrip` (`buildWhen: current is SponsoredStripState`) |
| `SponsoredMineState` | `ads`, `bool completed`, `bool loadingMore = false`, `String? error`; getters `isEmpty`, `hasError` | `MySponsoredAdsPage` |
| `SponsoredAdminState` | `ads`, `SponsoredAdFilter filter`, `completed`, `loadingMore`, `error` | `SponsoredAdminPage` |
| `SponsoredActionSuccessState` | `String operation`, `String? message` | nobody listens today (see §11) |
| `SponsoredActionFailureState` | `String operation`, `String error` | nobody listens today |

`error` carries `FirebaseException.code` when the throw was a Firebase one, otherwise
`error.toString()` (`sponsored_cubit.dart:725-728`).

Each surface narrows hard with `buildWhen`, because one cubit emits for three lists
(`sponsored_strip.dart:39-40`, `my_sponsored_ads_page.dart:200-201`,
`sponsored_admin_page.dart:235-236`).

### 3.2 Mutable cubit fields (not part of the state objects)

```
String phone = ''                       // '' for a guest
List<SponsoredAd> _stripRaw = []        // the unfiltered page as fetched
List<SponsoredAd> mine = []
List<SponsoredAd> adminAds = []
SponsoredAdFilter adminFilter = pending
DocumentSnapshot? _mineCursor, _adminCursor
bool mineCompleted = false, adminCompleted = false
bool _mineFetched = false               // has `mine` ever been filled by a real fetch?
DateTime? _stripLoadedAt                // null = cold or failed
bool _loadingStrip, _loadingMine, _loadingAdmin
Completer<void>? _mineLoad
bool _watchingBlocks
```

`isAdmin => Moderators.contains(phone.isEmpty ? null : phone)` (`:106`).
`_stripIsFresh => _stripLoadedAt != null && now - _stripLoadedAt < 5 min` (`:108-111`).

### 3.3 Transition table

| From | Trigger | Emits | Side effects |
|---|---|---|---|
| any | `bind(phone)` | — | sets `phone`; attaches, once, the `BlockedUsers` listener and the `serverListChanged` one |
| any | `BlockedUsers` notifies, `_stripLoadedAt != null` | `SponsoredStripState(visibleStrip)` | none (pure recompute) |
| any | `BlockedUsers` notifies, `_stripLoadedAt == null` | — | none |
| any | `loadStrip()` while `_loadingStrip` | — | none |
| any | `loadStrip()` and fresh | `SponsoredStripState(visibleStrip)` | none |
| any | `loadStrip()` cold | `SponsoredStripState([], loading: true)` → `SponsoredStripState(visibleStrip)` | one read: a Firestore query (limit 15), or I1 (limit 6) on the API build |
| any | `loadStrip()` throws | `SponsoredStripState(visibleStrip, error: code)` | `_stripLoadedAt = null` |
| any | `loadMine()` guest | `SponsoredMineState([], completed: true)` | none |
| any | `loadMine()` cached | `SponsoredMineState(mine, mineCompleted)` | none |
| any | `loadMine(more: true)` with rows already rendered | `SponsoredMineState(mine, …, loadingMore: true)` → `SponsoredMineState(mine, completed)` | one query |
| any | `loadMine` throws | `SponsoredMineState(mine, completed: **true**, error)` | note: `completed` is forced true on error |
| any | `loadAdmin()` non-admin | `SponsoredAdminState([], adminFilter, completed: true)` | none |
| any | `loadAdmin(filter: X)` where X ≠ current | clears lists, then `SponsoredAdminState(page1, X, completed)` | one query |
| any | `loadAdmin` throws | `SponsoredAdminState(adminAds, filter, completed: true, error)` | |
| any | `publish(ad)` ok | `SponsoredMineState(mine, mineCompleted)` → `SponsoredActionSuccessState('publish', …)` | one `add`; unawaited admin fan-out |
| any | `publish(ad)` throws | `SponsoredActionFailureState('publish', code)` | returns `null` |
| any | `resubmit(ad)` ok, sent back — every Firestore edit; an API edit that changed something | `SponsoredMineState` → `SponsoredActionSuccessState('resubmit', 'تم إرسال التعديل للمراجعة')` | one `update` (I4's `PUT` on the API); `_stripLoadedAt = null`; unawaited fan-out where the store does not tell the moderators itself (Firestore) |
| any | `resubmit(ad)` ok, kept — an API edit that changed nothing, I4 answering the status it had (0347, R22-W13-1) | `SponsoredActionSuccessState('resubmit', 'لم يتغيّر شيء في الإعلان، فبقي كما كان')` | one `PUT`; `mine` and the strip's cache left as they were; nobody rung |
| any | `resubmit` with empty id | — | returns `false` immediately |
| any | `decide(...)` non-admin | `SponsoredActionFailureState('decide', 'not-admin')` | no write |
| any | `decide(...)` ok | `SponsoredAdminState(adminAds, filter, completed)` → `SponsoredActionSuccessState('decide', …)` | one `update`; list re-filtered; `_stripLoadedAt = null`; unawaited author notice |
| any | `setActive(...)` ok | `SponsoredMineState` → `SponsoredActionSuccessState('setActive', …)` | one `update`; `_stripLoadedAt = null` |
| any | `deleteAd(...)` ok | `SponsoredStripState` → `SponsoredMineState` → `SponsoredAdminState` → `SponsoredActionSuccessState('delete', 'تم حذف الإعلان')` | one `delete`; removed from all three lists |
| any | `registerAdView(ad)` | — | at most one `update` ever, per device per ad; none on the API build (`countsViews` false) |
| any | `loadById(id)` | — | one read — a Firestore document, or I2 on the API build; returns `SponsoredAd?` |
| any | `loadNotified(id)` | — | one Firestore document read on both builds (the inbox's ids are Firestore's); returns `SponsoredAd?` |
| any | `serverListChanged` fires (API build), strip read or showing cards | — | `loadStrip(reset: true)`; while a read is in flight, one more after it |
| any | `close()` | — | detaches both `BlockedUsers` listeners |

Every emit is guarded by `if (!isClosed)`.

### 3.4 Local widget state

- `SponsoredAdPage._openingProfile` — disables the publisher row while resolving.
- `_AdGalleryState._page` — current photo index.
- `_StripState._page` + `Timer? _autoAdvance`.
- `MySponsoredAdsPage._busyIds` / `SponsoredAdminPage._busyIds` — `Set<String>` of ad ids
  currently being written, so one in-flight write does not grey out the whole screen.
- `_SponsoredAdFormPageState`: four `TextEditingController`s, `_kind`, `_trades`,
  `_images`, `_location`, `_busy`, `_error`.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

All ad documents live in the **top-level** collection `sponsoredAds/{autoId}`
(`sponsored_ads_firestore.dart:91-92`). The id is Firestore-generated (`.add`) and is
never stored inside the document (`sponsored_ad_model.dart:192-195`).

### 4.1 Document shape

Written by the client (`SponsoredAd.toJson`, `:393-411`):

| Field | Type | Notes |
|---|---|---|
| `title` | string | ≤ 80 |
| `details` | string | ≤ 1500 |
| `kind` | string | `'offering'` \| `'seeking'` |
| `publisherPhone` | string | `+` then 6–15 digits; **must equal `request.auth.uid`** on create |
| `publisherName` | string | ≤ 120; a snapshot at publish time |
| `publisherImageUrl` | string | ≤ 800; may be `''` |
| `contactPhone` | string | ≤ 20; `''` means "use `publisherPhone`" on Firebase's app page; on the new backend none is NULL and means no number to call |
| `location` | string | ≤ 60; one of `AllCities.cities` (139 entries incl. the `الكل` sentinel, which is never offered here) |
| `services` | string[] | ≤ 3, drawn from `jobs` (81 entries in `data.dart:400`) |
| `price` | string | ≤ 40; free text (`'5000'`, `'حسب الاتفاق'`) |
| `images` | string[] | ≤ 4 full-size Storage download URLs |
| `date` | string | `DateTime.now().toString()` → `'2026-08-31 10:00:00.000000'`; lexicographically sortable |
| `expiresAt` | string | same format, `date + 30 days`; `''` reads as never expiring |
| `status` | string | `'pending'` \| `'approved'` \| `'rejected'` |
| `isActive` | bool | absent reads as `true` |

Never written by the publishing client, only by an admin or `FieldValue.increment`:
`views` (int), `reviewNote` (string ≤ 300), `reviewedAt` (string), `reviewedBy` (string).

Deserialisation (`fromJson`, `:420-452`) runs every field through the tolerant helpers in
`json_parsing.dart` — `asString` stringifies numbers and bools, `asList` returns a fresh
growable list, `asBool` accepts `0/1` and `'true'/'false'`, `asNum(...).toInt()` for
`views`. Empty strings are dropped from `services` and `images`, and `images` is capped at
4 **in the constructor**, so no construction path can exceed the layout.

Degradation directions matter and are opposite for the two enums:
- unknown/missing `status` → **`pending`** (fail closed; `:127-133`, asserted in
  `sponsored_ads_test.dart:106-120`);
- unknown `kind` → **`offering`** (cosmetic; `:76-82`).

### 4.2 Reads

**R1 — the home strip.** `SponsoredCubit.loadStrip` → `SponsoredAdsReads.fetchStrip()`. On the API build that is I1,
`GET /ads/strip?limit=6`, signed when somebody is (J1). On the Firebase build it is
`fetchPage(status: approved, limit: 15)`:

```
collection('sponsoredAds')
  .where('status', isEqualTo: 'approved')
  .orderBy('date', descending: true)
  .limit(15)
```

No `startAfter` — the strip has no "load more". Expiry and `isActive` are **not** in the
query: Firestore allows a range filter on only one field per query and `date` is already
the sort key, so `expiresAt > now` cannot be added without giving up the ordering
(`sponsored_ads_firestore.dart:115-120`). Both are filtered client-side by
`SponsoredAd.isLive`.

**R2 — the admin queue.** `fetchPage(status: <mapped>, startAfter: _adminCursor, limit: 15)`:

```
collection('sponsoredAds')
  [.where('status', isEqualTo: 'pending'|'approved'|'rejected')]   // omitted for الكل
  .orderBy('date', descending: true)
  .limit(15)
  [.startAfterDocument(_adminCursor)]
```

**R3 — إعلاناتي.** `fetchByPublisher(phone, startAfter: _mineCursor, limit: 15)`:

```
collection('sponsoredAds')
  .where('publisherPhone', isEqualTo: phone)
  .orderBy('date', descending: true)
  .limit(15)
  [.startAfterDocument(_mineCursor)]
```

Returns `SponsoredAdsPage.end` without issuing a query when `phone.trim().isEmpty`
(`:147-149`).

**R4 — one ad by id.** `fetchById(id)` → `doc('sponsoredAds/{id}').get()`. Returns `null`
for a blank id (no query) and for a non-existent document.

**Pagination mechanics** (`_run`, `:246-267`): `limit(n)`, optional
`startAfterDocument(cursor)`, and:
- `docs.isEmpty` → `SponsoredAdsPage.end` (`ads: []`, `cursor: null`, `exhausted: true`);
- otherwise `cursor = docs.last`, `exhausted = docs.length < limit`.
There is **no `count()` aggregation** anywhere — a short page proves the end.

The cursor is returned to the caller rather than cached on the service, because the strip
and the admin panel walk the same collection at different speeds and a shared position
would skip or duplicate pages (`:5-13`). The cubit keeps `_mineCursor` and `_adminCursor`
separately and never advances one from the other's page; changing the admin filter resets
`_adminCursor` to `null`.

**Indexes** (`firestore.indexes.json:213-250`), both `COLLECTION` scope, `SPARSE_ALL`:
- `sponsoredAds`: `status ASC, date DESC, __name__ DESC`
- `sponsoredAds`: `publisherPhone ASC, date DESC, __name__ DESC`

(The `الكل` shape — `orderBy('date')` with no `where` — needs only the automatic
single-field index.)

### 4.3 Writes

| # | Call | Firestore operation |
|---|---|---|
| W1 | `publish(ad)` | `collection('sponsoredAds').add({...toJson(), status: 'pending'})` — `status` is force-overwritten after `toJson`, belt and braces (`:100-109`) |
| W2 | `decide(id, status, adminPhone, note)` | `doc(id).update({status: <name>, reviewNote: status==rejected ? note.trim() : '', reviewedAt: DateTime.now().toString(), reviewedBy: adminPhone})` — **exactly four keys**; a note is cleared on approval so last month's refusal text does not stay attached to a live ad |
| W3 | `setActive(id, isActive)` | `doc(id).update({isActive})` — one key, `status` untouched |
| W4 | `updateContent(ad)` | `doc(ad.id).update({...toJson(), status: 'pending', reviewNote: '', reviewedAt: '', reviewedBy: ''})` |
| W5 | `delete(id)` | `doc(id).delete()` |
| W6 | `incrementViews(id)` | `doc(id).update({views: FieldValue.increment(1)})`, wrapped in `try/catch` that swallows everything (`:229-238`) |

### 4.4 Adjacent writes this feature makes

| Path | When | Shape |
|---|---|---|
| `users/{moderatorPhone}/notifications/{autoId}` | on publish and on resubmit, one per moderator except the author, in a `WriteBatch` chunked at 400 | `{type:'sponsoredAdUpdate', title, body, read:false, createdAt: serverTimestamp(), targetId: adId, targetType:'sponsoredAd', actorPhone: publisherPhone}` |
| `users/{authorPhone}/notifications/{autoId}` | on an admin decision | same shape, `actorPhone: null` |
| `reports/{autoId}` | when a reader reports an ad | `ContentReport.toJson()` with `kind:'sponsoredAd'`, `contentId: ad.id`, `contentSummary: ad.title` |
| `users/{ownerPhone}/blocked/{blockedPhone}` | when a reader blocks the advertiser | `{phone, createdAt: <ISO8601>}` |
| `images/{objectId}.{ext}` (Cloud Storage) | photo upload | plus `images/{objectId}_s.*` and `_m.*` when the full ladder succeeded |
| `SharedPreferences['adViewed|{adId}']` | after a view increment lands | `true` |
| `SharedPreferences['blockedPhones']` | on block/unblock | `String[]` |

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

**This feature calls no callable Cloud Function directly.** There is no
`httpsCallable` anywhere in the sponsored code path — every operation is a direct
Firestore read/write. Three functions nonetheless participate.

### 5.1 `onNotificationCreated` — Firestore trigger

`backend/functions/index.js:693-735`.

- Trigger: `onDocumentCreated('users/{phone}/notifications/{notificationId}')`,
  region `TRIGGER_REGION`.
- Behaviour: returns early if both `title` and `body` are empty; returns early (push
  suppressed, **document left in place**) if `hasBlocked(phone, notification.actorPhone)`;
  otherwise pushes to every FCM token under `users/{phone}/fcmTokens` with
  `{title: title || 'مقاولون', body, data: {type, targetId, targetType, notificationId}}`.
- Dead tokens (per `DEAD_TOKEN_CODES`) are pruned; failures are logged and never thrown.
- **Consequence for this feature**: an admin who has blocked an advertiser gets no push
  about that advertiser's new ad, but the queue row and the inbox row still exist.

### 5.2 `onContentReportCreated` — Firestore trigger

`backend/functions/index.js:1404-1466`.

- Trigger: `onDocumentCreated('reports/{reportId}')`.
- Pushes to **both** hard-coded moderator phones
  (`MODERATOR_PHONES = ['+966559020008', '+966539783865']`, `index.js:73`):
  title `بلاغ جديد`, body `{REASON_LABEL} — {contentSummary≤90}…` or, with no summary,
  `{REASON_LABEL} — إعلان ممول` (`KIND_LABELS.sponsoredAd = 'إعلان ممول'`, `index.js:99`).
- `data: {type:'contentReport', targetType:'report', targetId: reportId, reportedPhone, kind, reason}`.
- One moderator's dead token cannot stop the other being told; `delivered: 0` is logged
  as the signal that the doorbell is broken.

### 5.3 `deleteAccount` — callable, and what it does **not** do

`backend/functions/index.js:2267-2390`. Request `{}` (the uid is the only input, taken from
`request.auth.uid`); response `{done: boolean, deleted: number}`; throws
`HttpsError('unauthenticated')` with no session and `HttpsError('internal', 'purge failed')`
on a subtree failure.

`ACCOUNT_SUBCOLLECTIONS` (`index.js:2164-2176`) is
`['goods','notifications','fcmTokens','blocked','saved','savedGoods','savedRequests','ideabooks','hires','reviews']`,
plus collection-group sweeps of `reviews` (by `raterPhone`) and `hires`
(by `contractorPhone`).

**`sponsoredAds` is not in any of those lists and is not swept by phone.** Deleting an
account therefore leaves that account's sponsored ads in the collection — see §9.

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Hard field ceilings

Declared once in `sponsored_ad_form_page.dart:29-57` (`_Limits`) and mirrored in **both**
rulesets. `backend/rules-tests/sponsored-ads-live.test.js:232-273` asserts all three copies agree.

| Field | Client cap | Enforced by | Rules cap |
|---|---|---|---|
| title | 80 | `CustomField.maxLength` | `isString('title', 80)` |
| details | 1500 | `CustomField.maxLength`, `maxLines: 7` | `isString('details', 1500)` |
| price | 40 | `CustomField.maxLength` | `isString('price', 40)` |
| contactPhone | 20 | `CustomField.maxLength` + `FilteringTextInputFormatter.allow(RegExp(r'[0-9+]'))` | `isString('contactPhone', 20)` |
| location | — (never typed; picked from `AllCities`) | `CityField` | `isString('location', 60)` |
| services | 3 | `TradePicker(maxSelection: 3)` | `isBoundedList('services', 3)` |
| images | 4 (`kMaxAdImages`) | `SitePhotoPicker(maxImages: 4)` + the model constructor | `isBoundedList('images', 4)` |
| publisherName | — | — | `isString('publisherName', 120)` |
| publisherImageUrl | — | — | `isString('publisherImageUrl', 800)` |
| date / expiresAt | — | — | `isString(..., 40)` |
| reviewNote | 300 | the reject dialog's `maxLength: 300` | `isString('reviewNote', 300)` |
| whole document | — | — | `sizeOk()` = fewer than 60 keys |

The counter under a `CustomField` is suppressed unless `maxLines > 1`
(`custom_textformfield.dart:83`) — so only the details box shows `n/1500`.

### 6.2 Submit-time validation (`_validate`, `sponsored_ad_form_page.dart:160-179`)

Returns **the first** problem only — an ad is one post from the author's point of view.

| Condition | Message |
|---|---|
| `title.trim().length < 5` | `اكتب عنوانًا واضحًا للإعلان` |
| `details.trim().length < 20` | `اكتب تفاصيل الإعلان — 20 حرفًا على الأقل` |
| `ContentFilter.rejectionReasonForAll([title, details, price])` hits | `تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.` |

There is **no** validation on kind (always set), city (may be blank), price (optional),
contact phone (optional) or images (optional).

`ContentFilter` (`content_filter.dart`) folds Arabic through `normalizeArabic`
(أ/إ/آ/ٱ→ا, ة→ه, ى→ي, ئ→ي, ؤ→و, strips tatweel U+0640 and harakat U+064B–U+0652),
lowercases Latin, undoes leet substitutions (`0→o 1→i 3→e 4→a 5→s 7→t @→a $→s`),
splits on `[^؀-ۿa-z0-9]+`, and matches **whole tokens** against a fixed list — also
retrying after stripping the Arabic proclitics
`['وال','فال','بال','كال','لل','ال','و','ف','ب','ل','ك']` (longest first). Substring
matching is deliberately avoided so "الكسارة", "assessment" and "class" post fine.

### 6.3 Session guard

`Session.phone` (= `FirebaseAuth.instance.currentUser?.uid`) null or empty →
`انتهت جلسة الدخول. سجّل الدخول مرة أخرى لنشر إعلانك` (`:205-206`). No write is
attempted.

### 6.4 The error banner

`_errorBanner` (`:582-597`): full-width, `12.r` padding, radius `12.r`, fill `#FDECEA`,
border `#F5C6C2`, text `12.r` `#A1281C`, `textAlign: right`. It renders between the intro
panel and the first field, and is cleared on the next submit attempt.

### 6.5 Every other user-visible string

**Form**
- app bar: `إعلان ممول` / `تعديل الإعلان`
- intro heading: `إعلانك يظهر أعلى الصفحة الرئيسية`
- intro body: `تتم مراجعة كل إعلان قبل ظهوره في الصفحة الرئيسية.`
- `نوع الإعلان`; tiles `أقدم خدمة أو منتج` (`Icons.handyman_outlined`) and
  `أبحث عن خدمة أو منتج` (`Icons.search`)
- `عنوان الإعلان` / hint `سطر واحد يوضح ما تعرضه أو تبحث عنه`;
  placeholder switches with the kind: `مثال: مقاول تشطيبات — تنفيذ فلل بالرياض`
  (offering) or `مثال: مطلوب نجار مسلح لمشروع بجدة` (seeking)
- `تفاصيل الإعلان`, placeholder `اشرح ما تقدمه أو ما تحتاجه، ومدة التنفيذ، وأي شروط…`
- `التخصصات` / `اختياري — حتى 3 تخصصات`; picker search hint `ابحث عن تخصص`,
  no-results `لا يوجد تخصص بهذا الاسم`, over-cap snackbar
  `يمكنك اختيار 3 تخصصات على الأكثر`
- `المدينة`, field placeholder `اختر المدينة`; sheet title `اختر المدينة`, search
  `ابحث عن مدينة`, empty `لا توجد نتائج`
- `السعر أو الميزانية` / `اختياري`; prefix `ريال`; placeholder
  `مثال: 5000 أو «حسب الاتفاق»`
- `رقم التواصل`, by build (`SponsoredCubit.showsAccountPhoneWithoutContact`): where the
  account's number stands in for an empty field (the Firebase build, whose ad page dials it)
  `اختياري — اتركه فارغًا لاستخدام {user.phone}`, and the placeholder is the user's own phone;
  on the API build, where an advert shows only the number typed (BC),
  `اختياري — بدونه لا تظهر أزرار التواصل في الإعلان` and no placeholder — the sentence the site's
  ad form shows on the same build (`CONTACT_HINT_NEW_BACKEND`, `webapp/src/lib/contactHint.ts`;
  its property form says «مراسلة» is left, `CONTACT_HINT_PROPERTY_NEW_BACKEND`). Both:
  `TextDirection.ltr`, `TextAlign.left`, `keyboardType: phone`
- `صور الإعلان` / `اختياري — حتى 4 صور، ويمكن إضافة صور GIF متحركة (حتى 8 ميجا). الصور العريضة (بالعرض) تظهر أفضل في الغلاف`
- picker tile `أضف صورة`
- `معاينة الإعلان` / `هكذا سيظهر إعلانك في الصفحة الرئيسية`
- cover picker: `اضغط على صورة لجعلها صورة الغلاف`, ribbon `الغلاف`
- submit: `إرسال للمراجعة` / `إعادة الإرسال للمراجعة` (`Icons.campaign_outlined`)
- terms line: `بإرسال الإعلان فإنك توافق على شروط الاستخدام. الإعلانات المخالفة تُرفض ويتم إيقاف الحساب المتكرر.`
- submit failure: `تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى`
- submit success toast: `تم إرسال إعلانك للمراجعة`

**Card / strip**
- badge `مُموّل`; strip heading `إعلانات ممولة`; CTA `عرض التفاصيل`
- kind labels `يقدم خدمة` / `يبحث عن`; subtitle joins them as `{kind} · {city}`
- unnamed publisher → `أحد المستخدمين`

**Detail page**
- app bar `إعلان ممول`; disclosure
  `إعلان ممول — المحتوى من نشر المعلن وليس توصية من مقاولون`
- `تفاصيل الإعلان`, `عرض حساب المعلن`, `{n} مشاهدة`
- buttons `واتساب`, `اتصال`; tooltips `مشاركة الإعلان`, `حذف`, `خيارات`
- failures `تعذر فتح تطبيق الاتصال`, `تعذر فتح واتساب، تأكد من تثبيته`,
  `حساب المعلن غير متاح`, `تعذر حذف الإعلان`

**إعلاناتي**
- app bar `إعلاناتي`, tooltip `إعلان جديد`
- status pills: `قيد المراجعة`, `مرفوض`, `متوقف مؤقتًا`, `انتهت المدة`, `معروض الآن`,
  `معروض · متبقٍ {n} يوم`
- `سبب الرفض: {note}`
- buttons `حذف`, `تعديل`, `إيقاف مؤقت`, `تشغيل`, `إعادة النشر`
- toasts `تعذر تنفيذ الإجراء`, `تم حذف الإعلان`, `تعذر حذف الإعلان`,
  `أُرسل إعلانك للمراجعة، وسيُعرض بعد اعتماده`, `تعذر إعادة النشر، حاول مرة أخرى`
- footer `لا توجد إعلانات أخرى`; footer retry `إعادة المحاولة`; footer manual
  `عرض المزيد`
- empty `لم تنشر أي إعلان بعد.\nالإعلان الممول يظهر أعلى الصفحة الرئيسية لكل المستخدمين.`
  + button `أنشئ إعلانك الأول`

**Admin**
- app bar `إدارة الإعلانات`; filters `الكل` / `قيد المراجعة` / `المنشورة` / `المرفوضة`
- status pills `قيد المراجعة` / `منشور` / `مرفوض`; `السبب: {note}`
- buttons `اعتماد ونشر`, `رفض`, `حذف`
- reject dialog `سبب الرفض`, hint `يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله`,
  actions `رفض الإعلان` / `إلغاء`
- delete dialog `حذف الإعلان` /
  `سيتم حذف الإعلان نهائيًا من قاعدة البيانات. استخدم «رفض» بدلًا من ذلك إذا أردت إبلاغ صاحبه بالسبب.`
  / `حذف نهائي`
- toasts `تم اعتماد الإعلان`, `تعذر اعتماد الإعلان`, `تم رفض الإعلان وإبلاغ صاحبه`,
  `تعذر رفض الإعلان`, `تم حذف الإعلان`, `تعذر حذف الإعلان`

**Notifications**
- `إعلان جديد بانتظار المراجعة` / `{publisherName أو أحد المستخدمين}: "{title≤40}"`
- `تم نشر إعلانك` / `إعلانك "{title≤40}" ظاهر الآن في أعلى الصفحة الرئيسية`
- `لم يتم نشر إعلانك` / `إعلانك "{title≤40}" لم يُقبل. يمكنك تعديله وإعادة إرساله`
- `لم يتم نشر إعلانك` / `إعلانك "{title≤30}": {reason≤80}`

**Toast styling** (`shared.dart:100-116`): 4 s, top position, 20.w horizontal margin;
`showAlertToast` background `Colors.redAccent`, `showDoneToast` background
`Colors.green`.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

| # | Where | Trigger | Duration | Curve | Property |
|---|---|---|---|---|---|
| A1 | `_StripState._scheduleAdvance` (`sponsored_strip.dart:118-143`) | 6000 ms dwell timer, ≥2 ads, re-armed on every page change | **450 ms** | `Curves.easeOutCubic` | `PageController` page offset. Wrapping to page 0 uses `jumpToPage` (0 ms) instead |
| A2 | Strip dot row (`:216-227`) | `_page` changes | **200 ms** | `Curves.linear` (`AnimatedContainer` default) | `width` 6.w ↔ 18.w and `color` `#E8C86A@60%` ↔ `#B8860B` |
| A3 | Detail gallery dots (`sponsored_ad_page.dart:703-714`) | page swipe | **200 ms** | `Curves.linear` | `width` 6.w ↔ 16.w, `color` `AppTheme.border` ↔ `AppTheme.accent` |
| A4 | `SitePhotoViewer.open` (`site_photos.dart:454-465`) | tapping a gallery photo | in **260 ms** (`AppMotion.medium`), out **140 ms** (`AppMotion.fast`) | linear opacity | `FadeTransition` over a black barrier |
| A5 | Page pushes (`motion.dart:73-165`, registered at `main.dart:217-222`) | any `Navigator.push(MaterialPageRoute(...))` **on Android** | Material default (300 ms in, 300 ms out) | `AppMotion.emphasized` = `Cubic(0.2, 0, 0, 1)` forward, `Curves.easeInCubic` reverse | incoming: `translateX((1-t) * 40 * -sign)` + opacity `t`; outgoing: `translateX(-t * 24 * sign)` + opacity `1 - 0.35t`. `sign = +1` under RTL. **iOS keeps `CupertinoPageTransitionsBuilder`** so the edge-swipe back gesture survives |
| A6 | `RemoteImage` placeholder (`remote_image.dart`) | image not yet decoded | one shimmer sweep = **1250 ms** (`AppMotion.shimmer`) | — | `SkeletonBox` gradient sweep |
| A7 | Publisher-row spinner (`sponsored_ad_page.dart:462-470`) | `_openingProfile` | indeterminate | — | 18.r `CircularProgressIndicator(strokeWidth: 2)` replaces the chevron |
| A8 | Submit button (`profile_section.dart:123-131`) | `_busy` | indeterminate | — | the label is replaced by an 18.r white spinner; the button disables and dims to 60% alpha |
| A9 | `RefreshIndicator` on إعلاناتي and the admin queue | pull-to-refresh | Material default | — | `color: AppTheme.accent` |

**Reduced motion.** `reduceMotion(context)` = `MediaQuery.disableAnimationsOf(context)`
(`motion.dart:54-55`). A1 checks it **on every tick, not once**
(`sponsored_strip.dart:123-127`) — the setting can change while the home page is alive —
and when it is on, the timer keeps re-arming but the pager never moves. A5 degrades to a
plain cross-fade. A2/A3 are not gated.

**Static styling worth carrying over** (not animated, but part of the look):
- `SponsoredAdCard`: `AppTheme.radius` = 16.r, border `#E8C86A` at 80% alpha,
  `AppTheme.shadow` = two stops — `rgba(0,0,0,.05) 0 1px 2px` and
  `rgba(0,0,0,.07) 0 5px 14px` — and `clipBehavior: Clip.antiAlias`.
- Card internals: header padding `12/8/12/6`, avatar 34.r circle, name `12.5.r` bold,
  subtitle `11.r` secondary; cover **exactly `110.h`** (a `#FFF8E6` block with a 34.r
  `Icons.campaign_outlined` in `#E8C86A` when there is no photo — always drawn, so every
  card is the same height and the pager needs one number); body padding `12/8/12/8`,
  title `14.r` bold `height: 1.3` **1 line**, details `11.r` `height: 1.4` **1 line**,
  price pill `AppTheme.tint` bg + `AppTheme.accent` bold `12.r`, CTA `عرض التفاصيل`
  `12.r` bold + `Icons.chevron_left` 18.r.
- Strip: `SizedBox(height: 12.h)`, header, `SizedBox(height: 8.h)`, pager at
  `height: 245.h` with `EdgeInsets.symmetric(horizontal: 10.w)` per page,
  `SizedBox(height: 10.h)` then dots.
- `SponsoredAdListTile` padding `EdgeInsets.fromLTRB(16.w, 0, 6.w, 12.h)`, with the
  trailing block inset a further `left: 10.w`.
- `SponsoredEmptyState`: 44.r `textFaint` icon, 12.h gap, `13.r` `height: 1.6` centred
  `textSecondary` text, padding `32.w / 60.h`.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 The identity model

`verifyOtp` mints a Firebase **custom token whose uid is the phone number**
(`session.dart:15-19`). `Session.phone` is `FirebaseAuth.instance.currentUser?.uid`.
`Session.migrationRequired = true` (`session.dart:143`), so a stored login with no
Firebase session is dropped at startup and the user is sent back to the login screen
(`main.dart:311-315`).

`sponsoredAds` is **the one collection in the deployed `firestore.rules` that checks
`request.auth`** — it has no back catalogue (no shipped build predates it), so requiring a
session there breaks nobody (`firestore.rules:42-58`). Everything else in the live ruleset
is still unauthenticated. For this feature that means the deployed rules and the staged
`firestore.rules.next` are **byte-for-byte equivalent** in this block
(`firestore.rules:681-755` vs `firestore.rules.next:923-988`).

Moderators are two hard-coded phone numbers, duplicated in three places that must stay in
sync — `Moderators.phones` in `lib/data.dart:531-534`, `isModerator()` in
`firestore.rules:68-71`, and `MODERATOR_PHONES` in `backend/functions/index.js:73`:

```
+966559020008
+966539783865
```

`backend/rules-tests/sponsored-ads-live.test.js:216-228` fails the build if the rules list drifts
from the Dart one.

### 8.2 What each role may do

| Actor | Read strip / open an ad | Publish | Edit own | Pause own | Delete own | Count a view | Approve / reject | Delete anybody's |
|---|---|---|---|---|---|---|---|---|
| Guest (no session) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Signed-in user | ✅ | ✅ | ✅ (back to pending) | ✅ | ✅ | ✅ | ❌ | ❌ |
| Moderator | ✅ | ✅ | ✅ own only | ✅ own only | ✅ | ✅ | ✅ | ✅ |

### 8.3 The rules, clause by clause (`firestore.rules:681-755`)

```
match /sponsoredAds/{adId} {
  allow read: if true;
```
Reads are **open to everybody, unauthenticated included**, and have to be: the strip
renders on the first screen of a fresh install before any sign-in. A pending ad is
therefore readable by anyone who guesses a document id — accepted, because it holds
nothing its author is not asking to broadcast (`:657-664`).

**Create** requires all of:
- `isOwner(request.resource.data.publisherPhone)` — `request.auth != null && request.auth.uid == publisherPhone`;
- `sizeOk()` — fewer than 60 keys;
- every `isString` / `isOneOf` / `isBool` / `isBoundedList` ceiling from §6.1;
- `request.resource.data.status == 'pending'` — **an ad cannot be born approved**;
- `!('views' in …) && !('reviewNote' in …) && !('reviewedAt' in …) && !('reviewedBy' in …)`.

**Update** requires `signedIn()`, `sizeOk()`, every ceiling, plus
`counterMovesForward('views')` (an int, `>= old` and `<= old + 1`),
`serverOwnedOnUpdate('publisherPhone')` and `serverOwnedOnUpdate('date')`
(nobody may reassign an ad or backdate it to jump the queue) — **and then exactly one of
three branches**:

1. **A view count.** `diff(resource.data).affectedKeys().hasOnly(['views'])` — any
   signed-in reader.
2. **The author.** `isOwner(resource.data.publisherPhone)` **and** either
   `affectedKeys().hasOnly(['isActive'])` (pause/resume, leaving `status` alone) **or**
   `request.resource.data.status == 'pending'` (an edit, which must land back in review).
   The author may therefore never move `status` to anything but `pending` — which is what
   stops "publish something innocuous, wait for the badge, swap the text".
3. **A moderator.** `isModerator()` **and**
   `affectedKeys().hasOnly(['status','reviewNote','reviewedAt','reviewedBy'])`.
   A moderator may decide but **may not rewrite** somebody else's ad — a moderator who can
   rewrite an ad and then approve their own rewrite is not a moderator.

**Delete**: `isOwner(resource.data.publisherPhone) || isModerator()`.

`backend/rules-tests/sponsored-ads-live.test.js` proves each of: an ad cannot be born approved,
born with a view count or a verdict; oversize title/details/price refused; >3 trades or
>4 photos refused; unknown `kind` or `status` refused; `views` can only step forward by
one; an author cannot approve their own ad; a stranger cannot approve; an author cannot
stay approved by editing in place; an admin cannot rewrite somebody else's ad; a stranger
cannot delete or pause; a guest can read but cannot publish or count a view.

### 8.4 Client-side gates (convenience, not boundaries)

- The `الإدارة` tab is drawn only for `Moderators.contains(phone)` (`home_page.dart:141`).
- `SponsoredCubit.loadAdmin` returns an empty list for a non-admin without querying.
- `SponsoredCubit.decide` refuses with `'not-admin'` before issuing any write — which
  also stops a notification being written about a decision that never landed.
- `SponsoredAdPage._canDelete = _isMine || (!isGuestUser && Moderators.contains(userPhone))`.
- `ModerationMenu` hides itself when `authorPhone == userPhone`, so the author sees
  delete-and-no-⋮ and a reader sees ⋮-and-no-delete
  (`sponsored_screens_test.dart:275-297`).
- `registerAdView` skips guests and the author.

### 8.5 Storage

Photos go to `images/` under `storage.rules`, which grants `allow read: if true` — that
open read is exactly what lets `ImageVariants.urlFor` derive sibling rung URLs by string
manipulation with no token and no extra round trip (`image_variants.dart:53-76`).
Uploads are capped at 8 MB for GIFs client-side to match the rules.

---

## 9. Edge cases, races and guards

1. **Expiry cannot be a query filter.** `date` already occupies the single range-filter
   slot as the sort key, so `expiresAt > now` would cost the ordering. Expiry is applied
   client-side by `isExpired`, which does a **string** comparison
   (`until.compareTo(DateTime.now().toString()) <= 0`) rather than parsing — a malformed
   stored value degrades instead of throwing inside `.map()` and taking down the whole
   strip (`sponsored_ad_model.dart:314-318`). An **empty** `expiresAt` never expires,
   deliberately erring towards *not* emptying the strip.
2. **The strip over-fetches on purpose.** Reading exactly `stripSize = 6` starved it: the
   six newest approved ads can all be expired or paused (a renewed ad keeps its original
   `date` by design) while live ones sit just past the limit. `loadStrip` reads
   `pageSize = 15` and `visibleStrip` caps the display at 6 after filtering
   (`sponsored_cubit.dart:171-183`).
3. **`_mineFetched` vs `mine.isNotEmpty`.** `publish` prepends locally; without the
   separate flag that seeded list looked "loaded", so إعلاناتي showed the advertiser
   *only* their newest ad and the first load-more then fetched page one from a null cursor
   and listed it twice (`sponsored_cubit.dart:80-87`). Page merges also dedupe by id
   (`:266-269`).
4. **`more:` is load-bearing.** Without it, re-entering إعلاناتي with a full page in
   memory advanced the cursor and fetched page *two*, so simply visiting the screen walked
   the collection and billed a page each time while the top rows never refreshed
   (`:207-215`). The same reasoning applies to `loadAdmin`.
5. **Refresh vs in-flight fetch.** `loadMine` drops concurrent scroll-driven calls but
   **awaits** the in-flight `Completer` when `reset: true`, so pull-to-refresh is never a
   silent no-op (`:219-225`). `loadAdmin` has **no** such carve-out — `if (_loadingAdmin) return;`
   at `:307` returns unconditionally, so a pull-to-refresh on the admin queue landing
   during an in-flight page fetch is silently dropped.
6. **`loadMine` sets `completed: true` on error** (`:281`). The list then stops
   auto-paginating; the footer shows the error plus `إعادة المحاولة`, which calls
   `loadMine(more: true)` — and that path is reachable because `_mineFetched` may still be
   false. `loadAdmin` does the same.
7. **A failed strip fetch is never cached.** `_stripLoadedAt = null` on error so the next
   attempt reaches the network instead of serving a 5-minute-old failure (`:189-190`).
8. **Every write that changes what is live invalidates the strip cache** by setting
   `_stripLoadedAt = null`: `resubmit`, `decide`, `setActive`. `deleteAd` goes further and
   removes the row from `_stripRaw` directly, then re-emits — so a delete is reflected with
   no read at all.
9. **`decide` mutates the passed model in place** (`ad.status = status`, etc.,
   `:548-551`). That model is the same object held by `adminAds` and, if the page was
   pushed from the queue, by the open `SponsoredAdPage`. It is what makes the panel, the
   strip and the author's list agree without another read — but it also means the object
   is shared mutable state.
10. **`_applyFilterToAdminList`** (`:618-622`) drops rows that no longer match after a
    decision, so approving from the `قيد المراجعة` tab removes the row. It runs even when
    the filter is `all`, where `matches` returns true for everything and nothing is
    dropped.
11. **Per-row busy sets, not a single flag.** Both admin and author screens keep
    `Set<String> _busyIds` so an admin working a backlog can tap the next row while the
    previous write is still in flight (`sponsored_admin_page.dart:48-56`).
12. **The reject dialog distinguishes `null` from `''`.** Cancelling returns `null` and
    aborts; pressing `رفض الإعلان` with an empty box returns `''` and refuses with no
    reason (`sponsored_admin_page.dart:110-112`). The stored `reviewNote` is then `''` and
    the author sees the no-note variant of the message.
13. **Approval clears the note.** `decide` writes `reviewNote: ''` on approval so last
    month's refusal text is not still attached to a live ad
    (`sponsored_ads_firestore.dart:176-180`).
14. **View counting is at most one write per user per ad, ever.** The preferences flag is
    set only *after* the increment lands, so a failed write is retried next visit; the
    author's own opening never counts; guests never count, because there is no per-account
    key to deduplicate them by and one guest refreshing could otherwise inflate the number
    without limit (`sponsored_cubit.dart:688-712`).
15. **`incrementViews` swallows everything** — a missing document (deleted between the tap
    and the write) and a denied write both land in the same empty catch. A view counter
    must not cost the reader the page they were opening.
16. **Editing renews the window — on the Firebase build only.** The form's draft
    (`_submit` in `sponsored_ad_form_page.dart`) always sets `expiresAt = now + 30 days`,
    including on an edit, while keeping the original `date`; Firestore writes it, so there
    an edit both resets the clock and keeps the ad's place in the ordering. On the API build
    the draft's expiry is never sent (`adDraftToApi` names none, and I4 takes none): an edit
    goes back to review, and its approval keeps the end the ad had (0349's `ad_review`,
    `coalesce(expires_at, …)`), so an ended ad stays ended (the owner, 30 Oct 2026) — the
    renewal, I12 (J7), is what runs it again.
17. **Editing loses the locally-displayed view count.** The form constructs a fresh
    `SponsoredAd` with no `views:` argument (default `0`) and `resubmit` writes that object
    into `mine[index]` (`sponsored_cubit.dart:468-470`). The **server** value is untouched
    (`toJson` omits `views`), but إعلاناتي will show `0 مشاهدة` — i.e. hide the count —
    until the list is re-fetched. Firestore's renewal avoids this by passing
    `views: ad.views` explicitly (`SponsoredCubit._renewedByEdit`).
18. **`publisherPhone` on an edit comes from `Session.phone`, not from the existing
    document.** If the two ever diverged, `serverOwnedOnUpdate('publisherPhone')` would
    refuse the update. Under a healthy login they are the same string.
19. **`_Strip.didUpdateWidget` only reacts to a length change** (`sponsored_strip.dart:103`).
    A refresh that swaps the ads while keeping the count leaves `_page` where it is; a
    shrink clamps the index and jumps, and re-arms the timer — which is also what starts
    the timer for a strip first built with one ad that later grows to two.
20. **A blocked advertiser's inbox row survives.** `onNotificationCreated` suppresses only
    the push and deliberately leaves the document, because the client-side block list is
    local-first and works offline and for guests, and deleting the record would destroy it
    if the user later unblocks (`backend/functions/index.js:709-718`).
21. **The admin fan-out is never awaited into the publish result.** An ad that saved but
    failed to notify anybody is still an ad and will be found in the queue next time
    (`sponsored_cubit.dart:411-414`). `_notifyAdmins` and `_notifyAuthor` both catch and
    log everything.
22. **An admin publishing their own ad is not notified about it**
    (`excludePhone: ad.publisherPhone`), and an admin deciding on their own ad does not
    notify themselves (`:593`).
23. **`deleteAccount` does not remove `sponsoredAds`.** The subtree walk covers
    `users/{phone}/…` and the two collection-group sweeps cover `reviews` and `hires` only
    (`backend/functions/index.js:2164-2176, 2325-2352`). A deleted account's ads stay in the
    collection with a `publisherPhone` that no longer resolves; the strip keeps showing
    them until they expire, and tapping the publisher row gives
    `حساب المعلن غير متاح`. Nobody can then delete them except a moderator, because
    `isOwner` can never again be satisfied.
24. **Guest `bind('')`.** `phone` is a plain `String`, not `late`, precisely so a
    guest-triggered call is a no-op rather than a `LateInitializationError`
    (`sponsored_cubit.dart:53-58`). `loadMine` for a guest emits an empty completed list
    without issuing `where('publisherPhone', isEqualTo: '')`.
25. **The `BlockedUsers` listener is removed in `close()`** — the singleton is
    app-lifetime and a leaked listener would keep the cubit alive and fire into it after
    close (`:735-744`).
26. **The empty-state list in both vertical screens has no scroll controller**, so
    `_onScroll` cannot fire against it and an empty filter tab cannot loop on page-one
    fetches.
27. **`SponsoredAdsPage.end` costs no query.** It is a `const` returned before any
    Firestore call for a blank publisher phone, and `_run` also returns it for an empty
    result set instead of calling `.last` on an empty list.

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Things with no browser equivalent

| Flutter | Browser reality |
|---|---|
| `whatsapp://send?phone=…&text=…` | Use `https://wa.me/{digits}?text={enc}` (strip the leading `+`). The custom scheme will not resolve on desktop. Keep the same Arabic message bodies. |
| `whatsapp://send?text=…` (share with no recipient) | There is no "open WhatsApp's contact picker" on the web. Use `navigator.share({text})` where available (mobile Safari/Chrome), and fall back to `https://wa.me/?text={enc}` plus a copy-to-clipboard button. |
| `tel:{phone}` | Works on mobile browsers, is inert on most desktops. Render the number as text beside the button so desktop users can still dial it. |
| `launchUrl(mode: externalApplication)` + `openExternalUri`'s "did it launch?" boolean | The browser cannot tell you whether a scheme handler existed. The failure toasts (`تعذر فتح تطبيق الاتصال`, `تعذر فتح واتساب، تأكد من تثبيته`) have no reliable trigger — drop them, or show the fallback UI unconditionally. |
| `ImagePicker().pickMultiImage()` | `<input type="file" accept="image/*" multiple>`. There is no OS-level "picked more than the remaining slots" signal difference, but the same trimming and the same message (`يمكن إضافة 4 صور كحد أقصى — تم رفع أول {n} منها`) still apply. |
| `flutter_image_compress` (WebP/JPEG ladder at 240/480/1280) | Rebuild with `createImageBitmap` + `OffscreenCanvas.convertToBlob({type:'image/webp', quality})`. The **naming scheme must be preserved exactly** — `images/{t2_}{id}.{ext}` for full, `_s` and `_m` suffixes for the rungs — because `RemoteImage`'s URL derivation and the mobile app both depend on it, and the `t2_` marker must only be applied when all three rungs uploaded. GIFs must bypass the ladder entirely and be size-checked at 8 MB. |
| `SharedPreferences['adViewed|{id}']` | `localStorage`. Same key format so a user is not re-counted; accept that a browser profile is a weaker "device" than an install. |
| `SharedPreferences['blockedPhones']` | `localStorage`, with the same `users/{owner}/blocked` mirror on sign-in. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)` / `matchMedia('(prefers-reduced-motion: reduce)')`. Re-read it per tick, as the Flutter code does, not once at mount. |
| `flutter_styled_toast` top toasts | Any toast library; keep 4 s, top placement, green success / red failure. |
| Push notifications (`onNotificationCreated` → FCM) | FCM web push needs a service worker and an explicit permission prompt; the **inbox documents are written regardless**, so the in-app bell keeps working even if you ship no web push at all. |

### 10.2 Things that must be rebuilt differently

1. **The pager.** `PageView` snapping to whole cards is the mechanism that stops a reader
   ever seeing two half-ads. In CSS use a scroll-snap track
   (`scroll-snap-type: x mandatory` + `scroll-snap-align: center` on each card,
   `overflow-x: auto`, hidden scrollbar) and drive the auto-advance with
   `scrollTo({left, behavior:'smooth'})`. Note that `behavior:'smooth'` gives you no
   control over duration or curve — to keep the 450 ms `easeOutCubic` you need a
   `requestAnimationFrame` tween writing `scrollLeft`. **Under RTL the scroll axis is
   inverted**; use `scrollIntoView({inline:'center'})` or logical `scroll-padding` rather
   than arithmetic on `scrollLeft`.
2. **Fixed card height.** The Flutter card is height-stable only because `_cover` always
   draws — an amber `#FFF8E6` block with a `campaign` glyph when there is no photo — and
   because title and details are hard-clamped to **one line each**. Reproduce with
   `aspect-ratio`/fixed `height: 110px` on the cover and
   `-webkit-line-clamp: 1; display: -webkit-box; overflow: hidden` on both text rows.
   Without this the 245 px track height is wrong for half the cards.
3. **Auto-advance and accessibility.** A 6-second auto-rotating carousel needs a pause
   control and must stop on hover/focus — WCAG 2.2.2. The Flutter version has neither;
   add `pause on hover`, `pause on focus-within`, and honour `prefers-reduced-motion`
   (which the Flutter version already does).
4. **The live preview.** `_preview()` renders the *real* `SponsoredAdCard` inside an
   `AbsorbPointer`. Do the same on the web — render the actual card component with
   `pointer-events: none` — rather than a lookalike, or the crop, the one-line truncation
   and the price pill will drift from what the home page shows, which is the exact bug the
   preview exists to prevent.
5. **`ScreenUtil` scaling.** Every `.w`/`.h`/`.r` is relative to a 400×800 design. Do not
   port them as fixed px on desktop — the card would be a 400 px sliver on a 1440 px
   screen. Either clamp the strip to a max content width (~480 px) and centre it, or
   re-derive a fluid scale. The strip is explicitly designed as *one full-width card at a
   time*; a desktop layout showing three cards side by side changes the product decision
   documented at `sponsored_card.dart:118-144`.
6. **Cursor pagination.** `startAfterDocument(snapshot)` needs the `DocumentSnapshot`, not
   a field value. With the Firebase Web SDK, keep the `QueryDocumentSnapshot` from the
   previous page and pass it to `startAfter(...)`. If you move to a REST/server layer
   instead, replace it with `startAfter(lastDate, lastDocId)` and add `__name__` to the
   `orderBy` — the declared indexes already carry `__name__ DESC`.
7. **Three independent cursors.** Whatever state library replaces the cubit must keep the
   strip, إعلاناتي and the admin queue in **separate** cursor/loading/completed triples,
   for the reason spelled out at `sponsored_ads_firestore.dart:5-13`. A single shared
   query cache keyed only by collection will produce skipped pages.
8. **The action states.** `SponsoredActionSuccessState` / `SponsoredActionFailureState`
   are emitted but nothing subscribes to them today; every screen instead uses the
   `bool`/`String?` return value to decide its own toast. On the web, either wire a single
   global toast listener to those events **or** keep the return-value pattern — but do not
   do both, or every action will toast twice.
9. **RTL is global.** `<html dir="rtl" lang="ar">`. Every `PositionedDirectional`,
   `EdgeInsetsDirectional`, `TextAlign.start` and `Icons.chevron_left` in the source is
   direction-aware; use CSS logical properties (`inset-inline-start`, `padding-inline`,
   `margin-inline`) rather than left/right, and mirror the chevron.
10. **`FieldValue.increment(1)` and the `counterMovesForward` rule.** Keep using
    `increment(1)` on the web SDK; a read-then-write would race and would also fail the
    rule's `<= old + 1` clamp under concurrency.
11. **`DateTime.now().toString()` as the sort key.** `date` and `expiresAt` are strings in
    Dart's `'yyyy-MM-dd HH:mm:ss.ffffff'` shape, compared lexicographically. JavaScript's
    `Date.toISOString()` produces `'2026-08-31T10:00:00.000Z'` — **a different shape that
    sorts into a different bucket and would break both the ordering and `isExpired`.**
    Web writes must emit the Dart format exactly:
    `` `${y}-${MM}-${dd} ${HH}:${mm}:${ss}.${micro6}` `` in **local time**, and `isExpired`
    must compare against a locally-formatted "now" string, not UTC.
12. **`normalizeArabic` and `parseLoosePrice`** must be ported verbatim (they are pure
    functions over runes) — the search fold (أ/إ/آ/ٱ→ا, ة→ه, ى→ي, ئ→ي, ؤ→و, strip U+0640
    and U+064B–U+0652) and the price parser's Arabic-Indic digit folding and
    thousands-vs-decimal heuristics. `String.prototype.normalize` will not do this.
13. **`ContentFilter`** is likewise pure and must be ported with the same word list,
    proclitic stripping and de-leeting. The split regex `[^؀-ۿa-z0-9]+` is written against
    the Arabic block deliberately — `\w` is ASCII-only in Dart, and in JS `\w` is too.
14. **Storage rules stay open on `images/`.** The tokenless derived-URL trick only works
    because `allow read: if true` there. If the web build proxies images through an
    authenticated endpoint, the whole `ImageVariants.urlFor` scheme has to be replaced,
    not adapted.
15. **`Session.phone` is the uid, not the profile phone.** Read it from
    `getAuth().currentUser.uid` at submit time, exactly as the Flutter form does, so the
    create rule's `request.auth.uid == publisherPhone` is true by construction rather than
    by assumption.
16. **The moderator list is hard-coded in three runtimes.** Porting the web app makes it
    four. Either read it from a shared config at build time, or replicate the
    `sponsored-ads-live.test.js:216-228` drift test in the web repo.
17. **Timers and background tabs.** The Dart `Timer` keeps running when an Android app is
    backgrounded (which is what caused the abandoned polling in the home feed); a browser
    throttles `setTimeout` in a hidden tab to ≥1 s and may suspend it entirely. Clear the
    auto-advance timer on `visibilitychange` and restart on return, rather than relying on
    the callback firing on time.
18. **The 5-minute TTL** is a plain `DateTime` comparison on a long-lived cubit. In a
    Next.js app, put the equivalent in a client-side store that survives route changes
    (the strip is on a page users navigate away from and back to). A per-mount fetch would
    re-read the collection every time the user returns home, which is exactly what the TTL
    exists to prevent.
19. **`ListEndFooter` states.** Four distinct renders: error + `إعادة المحاولة`, spinner,
    `لا توجد إعلانات أخرى` between two 24 px rules, and a `عرض المزيد` button for the case
    where a list is too short to scroll but more pages exist. All four are needed —
    especially the last, which is the only route to page two when a filter yields few rows.
20. **Notification deep links.** `targetType: 'sponsoredAd'` carries the bare document id
    (not the `{owner}/{date}` composite the goods and requests targets use), because
    `sponsoredAds` is top-level (`notification_model.dart:130-137`). A web route of
    `/ads/{id}` maps to it one-to-one.

### 10.3 Suggested route map

| Route | Flutter equivalent |
|---|---|
| `/` (home) | strip embedded at the top of the feed |
| `/ads/{id}` | `SponsoredAdPage` |
| `/ads/new` | `SponsoredAdFormPage(existing: null)` |
| `/ads/{id}/edit` | `SponsoredAdFormPage(existing: ad)` |
| `/account/ads` | `MySponsoredAdsPage` |
| `/admin/ads` | `SponsoredAdminPage` (guard: moderator) |

The form is a full page in the app rather than a bottom sheet, deliberately — seven fields
plus photos is more than a sheet can hold without the keyboard fighting it
(`sponsored_ad_form_page.dart:59-62`). Keep it a page on the web too.

---

## 11. Open questions

1. **Nobody consumes `SponsoredActionSuccessState` / `SponsoredActionFailureState`** — save
   the publish form, which reads the cubit's state after its own call: the failure's code for
   its error line (H4f-2), and the success's message after an edit (R22-W13-1).
   I grepped the whole `lib/` tree: no `BlocListener` or `BlocConsumer` narrows to either
   class. Every screen instead branches on the `bool`/`String?` return value and shows its
   own toast. So of the Arabic messages carried on those states only the edit's is drawn —
   `تم إرسال التعديل للمراجعة`, or on the API build `لم يتغيّر شيء في الإعلان، فبقي كما كان`
   for an edit that changed nothing, toasted by the publish form after an edit (R22-W13-1).
   The rest — `تم إرسال إعلانك للمراجعة، وسيظهر بعد اعتماده`, `تم اعتماد الإعلان ونشره`,
   `تم رفض الإعلان`, `تم تشغيل الإعلان`, `تم إيقاف الإعلان مؤقتًا`, `تم حذف الإعلان` — are,
   as far as I can tell, **never displayed**. I have listed them in §6 for completeness but I
   could not verify a render path for any of those.
2. **Whether the pricing/duration policy is real.** The form used to say the placement was
   free and lasted 30 days; both lines were removed "at the owner's request" and the tests
   pin the absence of `مجاني` (`sponsored_ad_form_page.dart:407-413`,
   `sponsored_widgets_test.dart:289`). `kSponsoredAdDurationDays = 30` is still enforced in
   code. Whether there is any billing behind a sponsored placement — anywhere outside this
   repo — I could not determine.
3. **The exact rendered height of `SponsoredAdCard`.** The strip pins the pager at
   `245.h` and the source says it "matches the card's own height exactly"
   (`sponsored_strip.dart:175-178`), but I derived that from the comment, not by summing
   the paddings; a web port should measure the ported card rather than trusting 245.
4. **What happens to a sponsored ad's Storage objects on delete.** `SponsoredAdsFirestore.delete`
   removes the document only; I found no code deleting the `images/` objects it referenced.
   Whether an out-of-band cleanup exists I could not verify.
5. **`admin_firestore.dart` also reads `reports`** and there is a `ReportsAdminPage` in the
   hub; I did not trace whether a moderator acting on a `sponsoredAd` report from that
   queue can reach the ad document. That belongs to the moderation area's spec.
6. **Whether the `الكل` admin filter needs a composite index.** It issues
   `orderBy('date', descending: true)` with no `where`, which a single-field index covers —
   but I did not run it against a real project to confirm Firestore does not demand the
   declared composite.
7. **Web push for `sponsoredAdUpdate`.** `NotificationPrefs` maps this type to
   `NotificationChannel.myWork` (`notification_prefs.dart:109`), and muting that channel
   suppresses the **inbox row and the in-app banner but not the delivery** — the filter is
   client-side, applied on arrival. Whether the web build should replicate that
   client-side-only semantics, or move the preference server-side, is a product decision I
   cannot answer from the code.
