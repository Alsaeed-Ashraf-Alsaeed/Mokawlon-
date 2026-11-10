# Moderation, reports, blocking and the admin hub

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`,
the Cloud Functions at `/Users/elsaid/me/Mokawlon-/functions`, and the rulesets
`firestore.rules`, `firestore.rules.next`, `storage.rules`, `firestore.indexes.json`
at the repo root. Every statement below was read out of source. Anything that
could not be verified is listed in **§10 → Open questions** rather than asserted.

This area covers the four App Store Guideline 1.2 obligations the app carries —
**filter**, **report**, **block**, **published contact** — plus the moderator-only
**الإدارة** hub and every triage decision a moderator can make.

Design/units note: the app renders through `flutter_screenutil` with
`designSize: Size(400, 800)` (`lib/main.dart:149`). `.w` scales by
`viewportWidth/400`, `.h` by `viewportHeight/800`, `.r` by the smaller ratio. All
"px" numbers below are design-space px at 400×800; in a browser rebuild treat
them as `rem`/`px` against a 400px reference width, or just use them literally.

Colour tokens used throughout (`lib/styles/app_theme.dart`, `lib/styles/my_style.dart:6-7`):

| Token | Value | Notes |
|---|---|---|
| `AppTheme.surface` / `.card` | `#FFFFFF` | page and card ground |
| `AppTheme.tint` (`MyStyles.c1`) | `rgb(187,222,192)` = `#BBDEC0` | pale green wash |
| `AppTheme.accent` (`MyStyles.c2`) | `rgb(48,101,67)` = `#306543` | brand green, all primary actions |
| `AppTheme.border` | `Colors.grey.shade300` = `#E0E0E0` | |
| `AppTheme.textPrimary` | `Colors.black87` = `rgba(0,0,0,0.87)` | |
| `AppTheme.textSecondary` | `Colors.black54` = `rgba(0,0,0,0.54)` | |
| `AppTheme.textFaint` | `Colors.black38` = `rgba(0,0,0,0.38)` | |
| resolved-status chip fg | `#2F8F5B` | `reports_admin_page.dart:366` |
| dismissed-status chip fg | `Colors.blueGrey` = `#607D8B` | `reports_admin_page.dart:367` |
| status chip bg (non-pending) | `Colors.grey.shade100` = `#F5F5F5` | |
| reported-excerpt box bg | `Colors.grey.shade50` = `#FAFAFA` | |
| block / destructive red | `#C62828` | blocked-list avatar disc + icon |
| `Colors.redAccent` | `#FF5252` | alert toast, reject buttons |
| `Colors.green` | `#4CAF50` | success toast |

---

## 1. Screens and entry points

### 1.1 `AdminHubPage` — "الإدارة"
`lib/ui/pages/admin_hub_page.dart`

A **bottom-navigation tab**, not a pushed route. It is appended to the tab list
only when `isAdmin` is true (`lib/ui/pages/home_page.dart:141`, `:204-211`):

```dart
bool get isAdmin => !isGuestUser && Moderators.contains(widget.phone);
```

Tab metadata: `label: 'الإدارة'`, `icon: Icons.shield_outlined`,
`selectedIcon: Icons.shield`. The bar inserts a non-page "أعلن" publish button at
`content.length ~/ 2`, so tab counts differ: guest 3 content tabs, signed-in user
5, moderator 6 (+1 publish button in the middle).

AppBar: `AppTheme.appBar(context, 'الإدارة', showBack: false)` — white ground,
centred bold title 17px `#000000DE`, no back button.

Body is a `ListView` with `EdgeInsets.all(16)` holding three **doors**, each a
card (`AppTheme.cardDecoration`: white, radius 16, 1px `rgba(0,0,0,0.07)` hairline,
two-stop shadow — `0 1px 2px rgba(0,0,0,0.05)` + `0 5px 14px rgba(0,0,0,0.07)`),
`margin-bottom: 12`, `padding: 16`, `clipBehavior: antiAlias`, wrapping an `InkWell`:

| # | Icon (44×44 disc, `AppTheme.tint` bg, radius 12, icon 22px `#306543`) | Title (14px bold) | Subtitle (12px `#0000008A`) | Opens |
|---|---|---|---|---|
| 1 | `Icons.campaign_outlined` | `الإعلانات الممولة` | `مراجعة واعتماد الإعلانات قبل ظهورها` | `SponsoredAdminPage` |
| 2 | `Icons.flag_outlined` | `البلاغات` | `بلاغات المستخدمين عن المحتوى المخالف` | `ReportsAdminPage` |
| 3 | `Icons.verified_user_outlined` | `طلبات التوثيق` | `الطلبات التي تحتاج مراجعة بشرية` | `VerificationAdminPage` |

Trailing `Icons.chevron_left` 22px `#306543` (RTL "forward"). Row gap 12px, title→subtitle gap 3px.

`_push` (`admin_hub_page.dart:27-42`) reads `SponsoredCubit` and `UsersCubit`
**before** navigating and re-provides both to the pushed page via
`MultiBlocProvider` + `BlocProvider.value` — the sponsored queue needs its cubit,
and the reports queue resolves reported accounts through `UsersCubit`.

Deliberate design note in the file header: three separate full screens rather
than nested tabs, so the two newer queues are not buried behind the one that
already worked.

### 1.2 `ReportsAdminPage` — "البلاغات"
`lib/ui/pages/reports_admin_page.dart` — `StatefulWidget`, **no cubit**, plain
`setState`. AppBar `AppTheme.appBar(context, 'البلاغات')` (back button shown).
Layout: `Column[ _filterBar(), Expanded(_body()) ]` inside `SafeArea`.

### 1.3 `VerificationAdminPage` — "طلبات التوثيق"
`lib/ui/pages/verification_admin_page.dart` — `StatefulWidget`, plain `setState`.

### 1.4 `SponsoredAdminPage` — "إدارة الإعلانات"
`lib/ui/pages/sponsored_admin_page.dart` — `StatefulWidget` over `SponsoredCubit`
(`BlocBuilder<SponsoredCubit, SponsoredStates>` with
`buildWhen: current is SponsoredAdminState`).

### 1.5 `BlockedAccountsPage` — "الحسابات المحظورة"
`lib/ui/pages/blocked_accounts_page.dart` — `StatelessWidget` wrapped in
`Directionality(rtl)`, listening to the `BlockedUsers` singleton through
`AnimatedBuilder(animation: BlockedUsers.instance)`.

Entry point: **حسابي → الحساب group → "الحسابات المحظورة"**
(`lib/ui/pages/profile_page.dart:446-451`), tile value `إدارة من حظرتهم`,
icon `Icons.block`. **Reachable for guests too** on the Firebase build — comment at
`profile_page.dart:527-528`: "browsing is possible without an account, so the
block list has to be manageable without one." On the API build the list is the
server's, by account (P-22a), and the menu offers a guest the report alone (P-22b):
a guest's block would be kept by nobody and sent later as whoever signs in next.

### 1.6 `ModerationMenu` — the ⋮ overflow
`lib/ui/widgets/moderation/moderation_menu.dart`

A `PopupMenuButton<_ModerationAction>` with `Icons.more_vert` 22px
(`iconColor ?? AppTheme.textPrimary` since the phone lane's P-41, d787a430;
`Colors.white` until then, which four light hosts took), `tooltip: 'خيارات'`, two items:

* `الإبلاغ عن {kind.label}` — `Icons.flag_outlined` 18px, `Colors.black87`, 14px text
* `حظر هذا الحساب` — `Icons.block` 18px, `Colors.red` (`#F44336`), 14px red text

**Self-hiding guard** (`ModerationMenu.build`): the menu draws nothing when it has
nobody to name (`_named`: a phone on the Firebase build; an API account, or a C2
lookup by the maker's address, on the API build) or when the content is the user's
own (`_isOwn`: by phone, `userPhone`, on the Firebase build; by the account B1 named
on the API build). P-22b replaced the phone-only `_isMine` with these two.

All ten mount points, with the exact props each passes (on the API build four of
them name the author by account, `authorId` — the chat room since P-37, by the
other party's account, which J1 and J3 key a conversation by — and the gallery
photo can look the maker up by slug):

| Surface | file | `kind` | `contentId` | `contentSummary` | `onBlocked` |
|---|---|---|---|---|---|
| Contractor profile | `each_worker_page.dart` | `profile` | `worker.apiId` where it has one, else `worker.phone` (`authorId: worker.apiId`) | `worker.aboutMe` | `Navigator.maybePop()` |
| Product detail | `full_good_page.dart` | `good` | `good.date` | `'${good.name} — ${good.comment}'` | `Navigator.maybePop()` |
| Project request detail | `full_asked_service_page.dart` | `askedService` | `askedService.date` | `serviceDetails` | `Navigator.maybePop()` |
| Chat room | `chat_room_page.dart` | `chatMessage` | `chatId` (`authorId`: the other party, where it is an account — the API build) | `'محادثة مع {otherName}'` (P-22b; it named both phones before, the reporter's own included) | `Navigator.maybePop()` |
| Contractor's offer/bid card | `applications_section.dart` | `offer` | `application.apiId` where it has one, else `application.contractorPhone` (`authorId: application.contractorId`) | `application.message` | `_load` (reload list) |
| Idea-gallery photo | `idea_photo_page.dart` | `ideaPhoto` | `photo.portfolioId` where it has one, else `photo.id` (`authorId: photo.contractorId`, and a C2 lookup by the slug when it has none) | `photo.title` | `Navigator.maybePop()` |
| Listing (goods) page | `listing_page.dart` | `good` | `listing.id` | `listing.title` | `Navigator.maybePop()` |
| Property page | `property_page.dart` | `property` | `property.id` | `property.title` | `Navigator.maybePop()` |
| Sponsored ad detail | `sponsored_ad_page.dart` | `sponsoredAd` | `ad.id` | `ad.title` | `Navigator.maybePop()` |
| Customer review card | `review_widgets.dart` | `review` | `review.id` | `review.body` | *(none)* |

`ReviewTile` (`review_widgets.dart`) additionally gates on
`reportable && review.rateAdderPhone.isNotEmpty`.

`ReportedContentKind.comment` exists in the model but **has no mount point** —
grep for `ReportedContentKind.` in `lib/ui` finds only the ten above.

The sponsored-ad, listing and property mounts pass `iconColor: AppTheme.textPrimary`,
and the profile `Colors.black87`, because they sit on white chrome; since P-41 that is
also the default, which the other light hosts take. The product-detail and
idea-photo mounts pass `Colors.white`, over the photograph; the product-detail mount wraps
the button in a `CircleAvatar(radius: 24, backgroundColor: rgba(0,0,0,0.45))`
over the photo (`FullGoodPage`'s floating `PositionedDirectional`, mirroring the back button; the page has no AppBar) — radius 24 not 20 because a
`PopupMenuButton` carries a 48pt minimum tap target.

### 1.7 `ReportSheet` — "الإبلاغ عن …"
`lib/ui/widgets/moderation/report_sheet.dart`, opened by
`showReportSheet(context, reportedPhone:, reportedId:, kind:, contentId:, contentSummary:, filer:)`,
which files through `filer ?? reportFilerForBuild()`: O1 (`ReportsApi`) on the API build,
which never sends a `contentKey` and sends the content as `contentId` only when it is an
id of the API's; Firestore's `reports` otherwise (P-22b). It opens
as a `showModalBottomSheet<bool>` with `isScrollControlled: true`,
`backgroundColor: Colors.transparent`. Returns `true` iff a report was written.

### 1.8 `confirmBlock` dialog
`report_sheet.dart:266-303`. `AlertDialog` inside `Directionality(rtl)`.

### 1.9 Moderator in-place delete controls (not screens, but powers)

| Surface | Gate | file:line |
|---|---|---|
| Product card in the goods feed (✕ overlay, top-left) | `!isGuestUser && (good.phone == usersCubit.phone \|\| Moderators.contains(userPhone))` | `goodes_page.dart:323-325` |
| Project-request card ("حذف" button under the card) | `isMine \|\| (!isGuestUser && Moderators.contains(userPhone))` | `asked_services_page.dart:238-239` |
| Sponsored ad detail page (trash icon in the app bar) | `_isMine \|\| (!isGuestUser && Moderators.contains(userPhone))` | `sponsored_ad_page.dart:57-58` |

The `!isGuestUser` term is load-bearing — the comment at
`asked_services_page.dart:234-236` records the bug it fixes: "`userPhone` keeps
its last signed-in value after a sign-out, so a moderator who signs out and
browses as a guest was still offered a delete button on every card."

### 1.10 `showSupportSheet` — "تواصل معنا"
`lib/ui/widgets/support_sheet.dart`. Renders one row per
`Moderators.phones` entry with WhatsApp / call / copy actions. This is the
Guideline 1.2 "published contact details" leg, and it reuses the moderator list
as the support list.

---

## 2. User journeys (numbered, step by step, including every branch)

### Journey 1 — Report a piece of content (the happy path)

1. User taps ⋮ on any of the eight surfaces in §1.6. The menu only renders if
   `authorPhone` is non-empty and is not the current `userPhone`.
2. User picks **`الإبلاغ عن {kind.label}`**. `_report()` runs
   (`moderation_menu.dart:105`).
3. `showReportSheet` opens the bottom sheet. Sheet contents, top to bottom:
   * grab handle: 44×4, `Colors.black26`, radius 4, centred; then 14px gap
   * title `الإبلاغ عن {kind.label}` — 19px bold black
   * 6px gap, then the **published SLA** (`report_sheet.dart:42`):
     `نراجع كل بلاغ خلال ٢٤ ساعة، ونحذف المحتوى المخالف ونوقف الحساب المسؤول عنه.`
     — 13px `Colors.black54`
   * 14px gap, then a `RadioGroup<ReportReason>` of six `RadioListTile`s
     (dense, `contentPadding: zero`, `activeColor: #306543`, label 15px black),
     defaulting to **`ReportReason.offensive`** (`report_sheet.dart:68`)
   * 8px gap, a `TextField` — `maxLines: 3`, `maxLength: 500`, hint
     `تفاصيل إضافية (اختياري)` in `Colors.black38` 14px, outlined border radius 10
   * error line (red 13px), only when `_error != null`
   * 12px gap, primary button 44px tall, `#306543`, radius 10, label `إرسال البلاغ`
   * 6px gap, `TextButton` `إلغاء` in `Colors.black54`
   * bottom padding = `18 + MediaQuery.paddingOf(context).bottom`, and the whole
     sheet is padded by `MediaQuery.viewInsets.bottom` so the keyboard pushes it up
4. User optionally changes the reason and/or types details. While `_sending` is
   true the radio group ignores changes and every tile renders `enabled: false`.
5. User taps **`إرسال البلاغ`**. `_submit()`:
   * re-entrancy guard `if (_sending) return;`
   * `setState(_sending = true, _error = null)`
   * builds a `ContentReport` with `reporterPhone: userPhone ?? ''`,
     `createdAt: DateTime.now()`, `status: 'pending'` (constructor default)
   * `await ModerationFirestore().submitReport(report)` → `reports.add(toJson())`
6. **Success branch:** `Navigator.of(context).pop(true)`.
7. Back in `_report()`: `showReportSentToast(context)` →
   green toast `تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة`, 4 s, top of screen.
8. **Immediately after**, `confirmBlock(context, phone: authorPhone, displayName: authorName)`
   is offered (Journey 2). Guideline 1.2 requires the two to be independent, so
   this is offered, never automatic (`moderation_menu.dart:117-118`).

**Failure branch (step 5):** any throw →
`setState(_sending = false, _error = 'تعذر إرسال البلاغ, برجاء المحاولة مرة أخرى')`
and **the sheet stays open**. The comment at `report_sheet.dart:102-104` states
why: "A report that reports nothing but still says 'تم الإرسال' is the one
failure mode worth ruling out."

**Cancel branch:** `إلغاء` pops `false`; `showReportSheet` returns `false`;
`_report()` returns without a toast and without offering a block.

### Journey 2 — Block, offered after a report

1. `confirmBlock` shows an `AlertDialog` (RTL):
   * title `حظر {displayName}` — 18px black
   * body: `لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من صفحة "الحسابات المحظورة" داخل حسابي.` — 14px `Colors.black87`
   * actions: `إلغاء` (`Colors.black54`) → pops `false`; `حظر` (`Colors.red`) → pops `true`
   * dismissing by tapping outside returns `null`, coerced to `false`
2. `true` → `_applyBlock(context)`.

### Journey 3 — Block directly from ⋮ (no report)

1. Menu item `حظر هذا الحساب` → `_block()` → same `confirmBlock` dialog → `_applyBlock`.

### Journey 4 — `_applyBlock` (`moderation_menu.dart`)

1. `final usersCubit = context.read<UsersCubit>();` — **read before the await**;
   the comment records that `context` may be gone afterwards.
2. `await BlockedUsers.instance.block(subject, ownerPhone: userPhone ?? '', name: authorName)`,
   where `subject` is the author's phone on the Firebase build and their account on the
   API build (P-22b). On the Firebase build:
   * no-op if `phone.isEmpty` or already blocked
   * adds to the in-memory `Set`, `await _persist()` (SharedPreferences
     `setStringList('blockedPhones', ...)`), `notifyListeners()`
   * if `ownerPhone` is empty (guest) → **return here**, local only
   * else best-effort `ModerationFirestore.block()` →
     `users/{ownerPhone}/blocked/{blockedPhone}.set({phone, createdAt: ISO})`,
     wrapped in try/catch that only `debugPrint`s
3. `usersCubit.purgeBlockedFromLoadedLists()` — removes the blocked author from
   `workers`, `workersByRating`, `goods`, `askedServices`, `ideas` **already in
   memory** and re-emits all five states (`UsersCubit.purgeBlockedFromLoadedLists`).
   Without this, the user goes back and finds the blocked person still in the feed
   they came from, because that page was loaded before the block.
   On the app's API build (P-22d) the purge returns at once: no row there carries a phone to match, and a
   re-emit would draw a list being read again as an empty one. The lists are read again instead, when
   `BlockedUsers.serverListChanged` moves — a block or an unblock M2 or M3 took (once per queue, after the last
   send queued has answered), a sync that brings a list differing from the device's, or a sign-in.
   The users cubit's `_onServerListChanged` reads each list it holds again from its
   first page with its filters — the directory, the top-rated row, the projects
   board and the gallery — the properties cubit its strip and board, and the sponsored
   cubit its strip (`SponsoredCubit._onServerListChanged`, which I1 answers without a
   blocked publisher's adverts, W-8f). Goods are not read again: that build still reads
   them from Firestore.
4. `showDoneToast('تم حظر $authorName', context)` — green, 4 s, top.
5. `onBlocked?.call()` — on 6 of 8 surfaces this is `Navigator.maybePop()`, so
   the screen showing the now-hidden content closes itself.

**Everything the block immediately affects** (all synchronous, all driven off
the same singleton, on the Firebase build). On the API build the contractor lists,
the project requests, the home sponsored strip and the notifications inbox and
badge are left to the server, which leaves the blocked person out for a caller who
signs the request (W-8f for the strip, 0337 for the inbox), and they change when
their re-read has answered (step 3; the inbox's is P-30's). The two saved
screens hold API ids there, whose rows carry no phone to match: the saved
contractors screen skips an API id by the account the block list is keyed by on
that build (`_isBlocked`, P-28); the saved requests screen skips an API id whose D2
answer says `customerBlockedByCaller` (W-8g, the server's half; P-29, the app's) —
D2 names no customer, only whether the caller blocked them. On the Firebase build a
block made while the saved requests screen is open drops the project at once, by
its customer's phone, without a read (`_onBlocksChanged`); on the API build the
screen holds API ids only (`SavedIdStore.load` keeps the `isApiId` ones), which
carry no phone to match, so the project goes at the next read:

| Surface | mechanism | where |
|---|---|---|
| Contractor lists (browse, by-rating) | filtered while mapping documents | `UsersCubit.paginateAllWorkersByServiceAndLocation`, `paginateAllWorkersByRatings` |
| Goods feed | `.where(!contains(good.phone))` | `UsersCubit.paginateAllGoods` |
| Project requests | `!contains(service.customerPhone)` | `UsersCubit.paginateAllAskedServices` |
| Offers on a project | `continue` on `contains(offer.customerPhone)` | `UsersCubit.paginateMyOffers` |
| Saved contractors screen | `continue` (an API id by its account, or a Firestore id by its phone) | `saved_contractors_page.dart`, `_load`, `_isBlocked` |
| Saved requests screen | `continue` — a Firestore id by its customer's phone, an API id by D2's `customerBlockedByCaller` | `saved_requests_page.dart`, `_load`, `_onBlocksChanged` |
| Home sponsored strip | `visibleStrip` re-derived on `notifyListeners` — on the API build the cards carry no phone, so it hides nothing, and the strip is read again on `serverListChanged` | `SponsoredCubit.visibleStrip`, `_onServerListChanged` |
| Chat thread list | filtered **on emit**, not on fetch, once a list has been drawn, whether the list or a room opened over the kept tab is the cubit's state (`_listShown`, P-42) — on the API build J1 leaves the pair's conversation out on the server, and the list is read again (its first page) on `serverListChanged` | `ChatCubit._emitThreads`, `_onBlockListChanged`, `_onServerListChanged` |
| Notifications inbox + unread badge | `_visible()` filters `actorPhone` — on the API build K1 and K2 leave the blocked person's rows out on the server (0337), because an API row names no actor, and the list is read again and the badge asked again on `serverListChanged` (P-30) | `NotificationsCubit._visible`, `_onServerListChanged` |
| Push notifications | server-side `hasBlocked()` — on the new backend the push worker asks `push_allowed` (0160) | `hasBlocked` in `backend/functions/index.js`; `push_allowed` |

`ChatCubit` and `NotificationsCubit` and `SponsoredCubit` each register a
listener on `BlockedUsers.instance` (`_onBlockListChanged`, `_onFilterChanged`,
`_onBlocksChanged`) and remove it on close, and so do the two saved pages,
«المفضلة» (`saved_contractors_page.dart`, P-28) and «الطلبات المحفوظة»
(`saved_requests_page.dart`, P-29), each by its `_onBlocksChanged` — so an open
list drops a blocked person's rows the moment a block lands, wherever a row names
whom to match (an API row on the saved requests page does not; see above). On the
API build `NotificationsCubit` (P-30) and `ChatCubit` (P-42) also listen to
`BlockedUsers.instance.serverListChanged`, each by its `_onServerListChanged`, as
`SponsoredCubit` does for the strip: an inbox row names no actor, so the inbox is
read again, and the badge asked again, once the server holds the block; the chat
list, once drawn, reads J1's first page again, where the server has left the
conversation out or given it back. `ChatCubit`'s block redraw runs once its list
has been drawn, whether the list or a room opened over the kept tab is its state
(`_listShown`, P-42).

### Journey 5 — Manage and undo blocks

1. حسابي → `الحسابات المحظورة` (no sign-in required).
2. Page renders inside `AnimatedBuilder(animation: BlockedUsers.instance)`.
3. **Empty branch:** `AppEmptyState`
   (`icon: Icons.shield_outlined`, title `لم تحظر أي حساب`,
   message `يمكنك حظر أي حساب من زر الخيارات على ملفه الشخصي أو على إعلاناته، وسيختفي كل ما ينشره من أمامك.`).
4. **Non-empty branch:** a `_CountBar` header then a `ListView.separated`
   (`padding: 16h/12v`, separator 10px):
   * count bar: `Icons.info_outline` 15px `#00000061`, 6px gap, then
     `حساب واحد محظور — لا يظهر لك ما ينشره.` when `count == 1`,
     else `$count حسابات محظورة — لا يظهر لك ما ينشرونه.` — 12px `#0000008A`
   * each row is a card (`AppTheme.outlinedCard`: white, radius 16, 1px `#E0E0E0`),
     `padding: 12w/10h`, containing a 38×38 circle
     (`#C62828` at 8% alpha) with `Icons.block` 19px `#C62828`, 12px gap, the
     phone number rendered **`TextDirection.ltr`, `TextAlign.right`**, 15px w600
     `#000000DE`, then the unblock button
   * each row is wrapped in `EntranceAnimation(index: index, horizontal: false)`
5. Tapping **`إلغاء الحظر`** (13px bold, `#306543`, radius 10, padding 12w/6h):
   * `_UnblockButton` sets `_busy = true`, calls `onUnblock`, then
     `await Future.delayed(AppMotion.medium /* 260ms */)` and clears `_busy`.
     This is purely a double-tap guard — the row is already gone by then.
   * `BlockedAccountsPage._unblock`: captures `ScaffoldMessenger` and
     `owner = userPhone ?? ''` **before** the await, calls
     `BlockedUsers.instance.unblock(phone, ownerPhone: owner)` →
     `_blocked.remove` (returns early if it was not there), `_persist()`,
     `notifyListeners()`, then best-effort
     `users/{owner}/blocked/{phone}.delete()`
   * then `messenger.hideCurrentSnackBar()` and shows a floating `SnackBar`:
     background `#000000DE`, radius 12, **5 seconds**, RTL content
     `تم إلغاء حظر $phone` (13px white), action `تراجع` in `AppTheme.tint`
     (`#BBDEC0`) which calls `BlockedUsers.instance.block(phone, ownerPhone: owner)`
6. The `AnimatedBuilder` rebuilds on `notifyListeners()`, so the row vanishes
   immediately and the undo re-inserts it.

### Journey 6 — Block list follows the user to a new device

1. `main()` (`lib/main.dart:76`) `await BlockedUsers.instance.load()` — before
   the first frame, because feed mapping is synchronous.
2. If `userPhone != null`, `main.dart:97` fires
   `unawaited(BlockedUsers.instance.syncFromServer(userPhone!))`.
3. `syncFromServer` reads every doc under `users/{ownerPhone}/blocked` and takes
   the **union** with the local set — never a replace (`blocked_users.dart:66-68`:
   "a block made offline on this device has not reached Firestore yet, and must
   not be undone by a sync that predates it"). It persists and notifies only if
   the set actually grew.
4. Sign-out drops the in-memory set via `clearInMemory()`, but **leaves the
   persisted copy** (`blocked_users.dart:121-129`) — the list is this *device's*,
   it covers guests, and clearing it would silently unblock everyone.
   *(Note: `clearInMemory` has no call site in `lib/` — see §10 open questions.)*

### Journey 7 — Reach the reports queue

1. A moderator (phone ∈ `Moderators.phones`, not a guest) sees the **الإدارة**
   tab. Everyone else has no such tab and no route to any of these screens.
2. Tap → `AdminHubPage` → tap `البلاغات` → `ReportsAdminPage` is pushed with
   `SponsoredCubit` + `UsersCubit` re-provided.
3. `initState` → `_load()` with `_filter = ReportStatus.pending` (the field
   initialiser, `reports_admin_page.dart:38`).

### Journey 8 — Load, filter and paginate the reports queue

1. `_load()`: `setState(_loading = true, _error = null)`, then
   `AdminFirestore.fetchReports(status: _filter)`.
2. Query (`admin_firestore.dart:34-52`):
   `collection('reports')` → `.where('status', isEqualTo: status.name)` when
   `status != null` → `.orderBy('createdAt', descending: true)` → `.limit(30)`.
   The last document of the page is stashed in `_reportCursor`
   (or `null` when the page is empty).
3. On success: `_reports = page`, `_exhausted = page.length < 30`, `_loading = false`.
4. On any throw: `_loading = false`,
   `_error = 'تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف'`. The error view is
   the message centred (13px `#0000008A`, `padding: 24`) plus a
   `TextButton('إعادة المحاولة')` that re-runs `_load`.
5. **Filter bar** (`_filterBar`, height 52): a horizontal
   `ListView(reverse: true)` (so chips read right-to-left), padding 12w/8v, each
   chip `Padding(left: 8)` around a `ChoiceChip`: label 12px bold, white when
   selected else `#0000008A`; `backgroundColor: white`,
   `selectedColor: #306543`, `showCheckmark: false`, `RoundedRectangleBorder`
   radius 20 with a `#E0E0E0` side. Order:
   `[pending, resolved, dismissed, null]` with labels
   `بانتظار المراجعة` / `تمت المعالجة` / `لا يستدعي إجراء` / `الكل`.
   `onSelected` always `setState(_filter = filter)` then `_load()` — tapping the
   already-selected chip still reloads.
6. **Empty branch:** a `RefreshIndicator(color: #306543)` over a `ListView` with
   `AlwaysScrollableScrollPhysics`, a 120px spacer, `Icons.inbox_outlined` 44px
   `#00000061`, 10px gap, then
   `لا توجد بلاغات بانتظار المراجعة` when `_filter == pending`, else
   `لا توجد بلاغات هنا` (13px `#0000008A`, centred).
7. **List branch:** `RefreshIndicator` over `ListView.builder` with
   `itemCount = _reports.length + 1`, padding `12w/12h/12w/24h`. The extra row is
   the footer: a 12px spacer when `_exhausted`, else a centred
   `CircularProgressIndicator` while `_loadingMore`, else
   `TextButton('تحميل المزيد')` calling `_loadMore()`.
8. `_loadMore()` guards on `_loadingMore || _exhausted || _admin.reportCursor == null`,
   then re-runs the same query with `.startAfterDocument(cursor)` and appends.
   Failure silently clears `_loadingMore` (no message).
9. **Pull-to-refresh** anywhere in the list calls `_load()`, which resets the
   page and the cursor.

### Journey 9 — Read one report card

`_reportCard` (`reports_admin_page.dart:342-468`) — a card
(`AppTheme.cardDecoration`, `margin-bottom: 10`, `padding: 14`):

1. **Header row:** `AppChip(label: report.kind.label, icon: Icons.flag_outlined,
   color: #306543, background: #BBDEC0)`; 6px gap; **if the status is not
   pending** a second `AppChip(label: status.label,
   color: resolved ? #2F8F5B : #607D8B, background: #F5F5F5)`; `Spacer`; then the
   relative age from `arabicRelativeTime(report.createdAt)` — 11px `#00000061`.
2. 10px gap, **reason label** — `report.reason.label`, 13.5px bold `#000000DE`, right-aligned.
3. If `details` is non-blank: 4px gap then the reporter's free text, 12px
   `#0000008A`, line-height 1.5.
4. If `contentSummary` is non-blank: 8px gap then the captured excerpt in its own
   box — `padding: 10`, bg `#FAFAFA`, radius 10, 1px `#E0E0E0` border, text 12px
   `#000000DE`, line-height 1.5, `maxLines: 4`, `TextOverflow.ellipsis`. The
   comment at `:397-399` explains why it is stored: it is captured at report time
   so it survives the author deleting the content.
5. 8px gap, the identity line, 11px `#00000061`:
   `'المُبلَّغ عنه: {reportedPhone}'` plus, when `reporterPhone` is non-empty,
   `'  ·  المُبلِّغ: {reporterPhone}'`.
6. If non-pending and `resolutionNote` is non-blank: 4px gap then
   `'القرار: {resolutionNote}'`, 11px `#00000061`.
7. 10px gap, the action row:
   * `OutlinedButton.icon` `عرض الحساب` with `Icons.person_search_outlined` 15px
     `#306543`, 12px `#306543` label — disabled while this report is busy
   * `Spacer`
   * **only when `status == pending`:** `OutlinedButton` `صرف النظر`
     (12px `#0000008A`), 8px gap, `ElevatedButton` `تمت المعالجة`
     (`#306543` fill, white 12px)

### Journey 10 — "تمت المعالجة" (resolve a report)

1. Moderator taps `تمت المعالجة`. `_close(report, ReportStatus.resolved)`.
2. Because the verdict is `resolved`, `_askForNote()` opens first — an
   `AlertDialog` (RTL, white):
   * title `ما الذي تم عمله؟` — 15px bold `#306543`
   * `TextField`: `autofocus`, `maxLines: 3`, `maxLength: 300`,
     `textAlign: right`, 13px, `OutlineInputBorder`, hint
     `مثال: تم حذف المحتوى المخالف` (12px `#00000061`)
   * `TextButton` `إلغاء` (13px `Colors.black54`) → pops `null`
   * `ElevatedButton` `إغلاق البلاغ` (`#306543` fill, white 13px) → pops
     `controller.text.trim()`
3. `null` (cancel or barrier dismiss) → abort, nothing written. An **empty
   string** is a deliberate close with no note and does proceed
   (`reports_admin_page.dart:103`: only `entered == null` aborts).
4. `setState(_busyIds.add(report.id))` — a `Set<String>` so one row's buttons grey
   out without freezing the queue (`reports_admin_page.dart:44-46`).
5. `AdminFirestore.resolveReport(reportId:, status:, note:)`:
   * `final me = Session.phone` — the **Firebase Auth uid**, which is the phone.
     If null/empty it throws `StateError('Resolving a report requires a signed-in moderator.')`
   * `reports/{reportId}.update({ 'status': 'resolved', 'resolvedBy': me,
     'resolvedAt': DateTime.now().toString(), 'resolutionNote': note.trim() })`
   * exactly those four keys, because the rules refuse anything else
6. **Failure:** remove from `_busyIds`, red toast
   `تعذر حفظ القرار، حاول مرة أخرى`, and the row stays as it was.
7. **Success:** remove from `_busyIds`; **and only when `_filter == pending`**
   the report is filtered out of `_reports` so the backlog visibly shrinks
   (`reports_admin_page.dart:124-131`). Then green toast `تم إغلاق البلاغ`.

### Journey 11 — "صرف النظر" (dismiss a report)

Identical to Journey 10 except: **no note dialog** ("A dismissal needs no
explanation" — `reports_admin_page.dart:98-99`), `note = ''`,
`status: 'dismissed'`, and the success toast is `تم صرف البلاغ`.

### Journey 12 — "عرض الحساب" (open the reported account)

1. `_openReportedAccount(report)` returns immediately if `report.reportedPhone` is empty.
2. `context.read<UsersCubit>()` is captured, then
   `users.getEachWorkerDataFromCubit(report.reportedPhone)` →
   `users/{phone}.get()`; a missing document throws
   `StateError('No user document found for $phone.')` (`users_firestore.dart:420-422`).
3. Success → push `EachWorkerPage(worker: reported)` with the `UsersCubit`
   re-provided. That page carries the profile's own ⋮ menu and (for the author or
   a moderator) the delete controls on the goods and requests underneath.
4. Failure → red toast `لم يعد هذا الحساب موجودًا`.

The screen deliberately **does not** delete content itself
(`reports_admin_page.dart:23-26`): "Every reported surface already carries the
moderator's delete control in place, where the content can be seen in context —
this screen navigates there rather than duplicating destructive actions against a
summary."

### Journey 13 — The report doorbell (push)

1. A report is filed: a `reports` row (0288).
2. `trg_reports_tell_moderators` (0288, pointed at a page by 0374) writes one
   inbox notice, «بلاغ جديد» — «وردت بلاغات جديدة بانتظار المراجعة في قائمة
   البلاغات.» — with `opens = 'reportQueue'`, to every live moderator
   (`moderators.revoked_at IS NULL`) except the reporter. Once per moderator per
   quarter hour, never per filing: a report filed inside the window rides the
   notice already sent.
3. The worker pushes that row as it pushes any notice: the push's `targetType`
   is the row's `opens` (`worker.ts`, then `fcmMessage` in `fcm-sender.ts`).
4. The moderator taps the push. `PushService._handleTap`: not a chat push, so it
   tells the inbox (`_tellTheInbox`) and opens the notifications page, and
   nothing else (the owner, 10 Nov 2026: "Notifications page only"). The
   «بلاغ جديد» row is there, and its own tap goes through the list's resolver,
   `resolveNotificationTarget`: `reportQueue` → `ReportQueueApiPage`, the report
   queue behind the second factor.
5. The site has no push. The same row in the site's notifications list links to
   `/admin/reports` (`PLACE_QUEUES` in `src/lib/models/notification.ts`).

Before 10 Nov this journey described the Firebase build's doorbell:
`onContentReportCreated` pushed `targetType: 'report'` with `reportedPhone` to
`MODERATOR_PHONES`, wrote no inbox row, and opened the reported contractor's
page. That branch had already left `push_service.dart` before then;
`_tellTheInbox` still skips the literal `'report'` type, which the API build
never receives.

### Journey 14 — Verification triage: approve

1. الإدارة → `طلبات التوثيق` → `VerificationAdminPage`, `initState` → `_load()`.
2. `AdminFirestore.fetchVerificationRequests(status: pending)`:
   `verificationRequests` → `.where('status', isEqualTo: 'pending')` →
   `.orderBy('submittedAt')` **ascending** (oldest first — "a queue is worked in
   the order people joined it") → `.limit(100)`. **Not paginated.**
3. Error → `تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف` + `إعادة المحاولة`.
4. Empty → `Icons.verified_user_outlined` 44px + `لا توجد طلبات توثيق بانتظار المراجعة`.
5. Each card shows: `AppChip(document.label)` (`السجل التجاري` /
   `وثيقة العمل الحر`) with `Icons.badge_outlined`; the contractor name (14px bold,
   ellipsised); `{contractorPhone}\nرقم الوثيقة: {documentNumber}` (12px, line-height 1.6);
   then **signal lines** summarising what the automatic checks already found:
   * scan line — `الرقم يطابق الصورة المرفقة` (green `#2F8F5B`) when
     `documentScanned && documentMatches == true`; `الرقم لا يطابق الصورة`
     (`Colors.redAccent`) when `false`; `تعذرت قراءة الصورة` when scanned but
     `null`; `لم تُفحص الصورة` when not scanned (faint `#00000061`)
   * registry line, only when `registryOutcome` is non-empty and not `'notChecked'`:
     `السجل: {registryName} ({registryOutcome})` or `السجل: {registryOutcome}`;
     green when `confirmed`, red when `notFound` or `inactive`
   * icons: `check_circle_outline` / `error_outline` / `remove_circle_outline`, 14px
   * then, if `documentPath` is non-empty, `_DocumentImage`
6. `_DocumentImage` fetches **bytes by storage path**:
   `FirebaseStorage.instance.ref(path).getData(8 * 1024 * 1024)`. While loading:
   a 160px `#F5F5F5` box radius 12 with a 2px-stroke spinner. On null:
   a 60px box with `تعذر تحميل صورة الوثيقة` (12px `#00000061`). On success:
   `Image.memory` 220px tall, full width, `BoxFit.cover`, radius 12.
   The header comment at `:366-373` states why bytes, not a download URL: "a
   download URL is a bearer token that would outlive the rules."
7. Tap **`توثيق الحساب`** (`ElevatedButton.icon`, `#306543`,
   `Icons.verified_outlined` 16px, 12px bold white label).
8. `showConfirmDialog` (`home_dialogs.dart`): white, radius 20, title
   `توثيق الحساب` (16px `#306543`, end-aligned), body
   `سيظهر شعار «موثق» على حساب {contractorName} لكل العملاء. هل راجعت الوثيقة؟`,
   confirm `نعم، وثّق الحساب` (redAccent fill by default), cancel `إلغاء`
   (`#306543` fill). Cancel/dismiss aborts.
9. `_busyPhones.add(contractorPhone)`; the approve button's icon becomes a
   14px 2px-stroke white spinner and both buttons disable.
10. `AdminFirestore.decideVerification(request:, approve: true, note: '')`:
    `verificationRequests/{contractorPhone}.update({ 'status': 'verified',
    'decidedBy': Session.phone, 'decidedAt': DateTime.now().toString() })`
    — `note` is written **only if non-blank** (`admin_firestore.dart:128`).
    Throws `StateError('Deciding a verification requires a moderator.')` when
    `Session.phone` is null/empty.
11. Failure → red toast `تعذر حفظ القرار، حاول مرة أخرى`, busy cleared.
12. Success → the row is removed from `_queue` **unconditionally** (unlike the
    reports screen, which only prunes on the pending filter), and a green toast
    `تم توثيق الحساب وإبلاغ صاحبه`.
13. Server-side, `onVerificationRequestDecided` picks the write up and moves the
    badge (§5.2).

### Journey 15 — Verification triage: reject

1. Tap `رفض` (`OutlinedButton.icon`, `Icons.close` 15px, redAccent, redAccent side).
2. `_askForReason()` opens first — "A refusal without a reason strands the
   contractor: the note is the only thing they are ever told about what to fix"
   (`verification_admin_page.dart:72-73`). Dialog: title `سبب الرفض` (15px bold
   `#306543`); `TextField` autofocus, `maxLines: 3`, `maxLength: 300`, right-aligned,
   hint `يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه`; `إلغاء` → `null`;
   `رفض الطلب` (redAccent fill, white 13px) → trimmed text.
3. `null` aborts. Empty string proceeds (a refusal with no reason).
4. Write: `status: 'rejected'`, `decidedBy`, `decidedAt`, and `note` only if non-blank.
5. Success toast `تم رفض الطلب وإبلاغ صاحبه`.

### Journey 16 — Sponsored-ad triage

1. الإدارة → `الإعلانات الممولة` → `SponsoredAdminPage`. `initState` calls
   `SponsoredCubit.loadAdmin(filter: SponsoredAdFilter.pending)` and registers a
   scroll listener that calls `loadAdmin(more: true)` when fewer than 400px
   remain (`sponsored_admin_page.dart:76-83`).
2. `loadAdmin` refuses outright when `!isAdmin`, emitting an empty completed
   `SponsoredAdminState` (`sponsored_cubit.dart:307-316`).
3. Filter chips: `الكل` / `قيد المراجعة` / `المنشورة` / `المرفوضة`
   (`SponsoredAdFilter.label`). Changing filter restarts the walk (clears
   `adminAds`, `_adminCursor`, `adminCompleted`).
4. Query: `sponsoredAds` `.where('status', ==, filter.name)` (omitted for `all`)
   `.orderBy('date', descending: true)` `.limit(15)`
   (`sponsored_ads_firestore.dart:81`), cursor-paged.
5. Each row is a `SponsoredAdListTile` with `_adminControls(ad)` as trailing:
   a status line (author name or phone, an `AppChip` of `ad.status.label`
   tinted `pending → SponsoredPalette.ink` = `#B8860B`, `approved → #2F8F5B`,
   `rejected → #B4442F` at 12% alpha background, and, for a rejected ad,
   `'السبب: {reviewNote}'` 11px faint), then a row of buttons 34px tall:
   * `حذف` — outlined, redAccent, always shown, **leftmost in RTL**
     ("the destructive action is the one furthest from where a thumb clearing a
     queue lands" — `sponsored_admin_page.dart:366-368`)
   * `رفض` — outlined `#B4442F`, hidden when already rejected
   * `اعتماد ونشر` — filled `#306543`, hidden when already approved
6. **Approve:** `_busyIds.add(ad.id)` → `SponsoredCubit.decide(ad:, status: approved)`
   → `sponsoredAds/{id}.update({status:'approved', reviewNote:'',
   reviewedAt: DateTime.now().toString(), reviewedBy: adminPhone})`; the cubit
   mirrors the change onto the in-memory ad, re-filters the admin list so the row
   leaves the "قيد المراجعة" tab, invalidates the home-strip cache
   (`_stripLoadedAt = null`) and fires `_notifyAuthor` (skipped when the ad is the
   admin's own). Toast `تم اعتماد الإعلان` / on failure `تعذر اعتماد الإعلان`.
7. **Reject:** `_askForReason` first (title `سبب الرفض`, `maxLength: 300`, hint
   `يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله`); `null` aborts, `''`
   proceeds. Write sets `reviewNote: note.trim()`. Toast
   `تم رفض الإعلان وإبلاغ صاحبه` / `تعذر رفض الإعلان`.
8. **Delete:** `showConfirmDialog` title `حذف الإعلان`, body
   `سيتم حذف الإعلان نهائيًا من قاعدة البيانات. استخدم «رفض» بدلًا من ذلك إذا أردت إبلاغ صاحبه بالسبب.`,
   confirm `حذف نهائي`. Then `SponsoredCubit.deleteAd(ad)` →
   `sponsoredAds/{id}.delete()` and removal from `mine`, `adminAds`, `_stripRaw`.
   Toast `تم حذف الإعلان` / `تعذر حذف الإعلان`.
9. Admins **cannot edit** somebody else's ad — the header comment at
   `sponsored_admin_page.dart:31-35` says why: "a moderator who can rewrite an
   advertisement and then approve their own rewrite is not a moderator."

### Journey 17 — Moderator in-place takedown

* **A product:** goods feed → red ✕ overlay (only drawn for the seller or a
  moderator, and never for a guest) → black-54 bottom sheet asking
  `هل تريد مسح السلعة ؟` → `UsersCubit.deleteGood(target)` →
  `users/{good.phone}/goods/{good.date}.delete()`. The target is **pinned at
  press time**, not at confirm time, because auto-fill pagination can reorder the
  list while the sheet is open (`goodes_page.dart:334-340`). Failure toast
  `تعذر حذف المنتج، حاول مرة أخرى`.
* **A project request:** requests list → `حذف` button → `AlertDialog`
  `هل تريد حذف المشروع ؟` (`لا` / confirm) → `UsersCubit.deleteAskedService` →
  reads applicants first, then
  `users/{customerPhone}/askedServices/{date}.delete()`, then notifies every
  applicant with `requestWithdrawn`. Failure toast `تعذر حذف المشروع، حاول مرة أخرى`.
* **A sponsored ad:** its detail page's trash icon, same `_canDelete` gate.
* **A review:** there is a moderators-only `deleteReview` callable on the server,
  but **no client call site exists** — see §10.

### Journey 18 — The posting filter (the fourth Guideline 1.2 leg)

`ContentFilter.rejectionReason(text)` returns `null` or the single Arabic message

```
تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.
```

(one string, built from two adjacent literals at `content_filter.dart:50-51`).
It deliberately never quotes the matched word back.

Pipeline (`content_filter.dart:99-117`):
1. `text.toLowerCase()`
2. `normalizeArabic(...)` (`lib/data/arabic_text.dart:13`) — drops tatweel
   `U+0640` and every harakat `U+064B..U+0652`, folds
   `أ إ آ ٱ ء → ا`, `ة → ه`, `ى ئ → ي`, `ؤ → و`
3. de-leetify: `0→o`, `1→i`, `3→e`, `4→a`, `5→s`, `7→t`, `@→a`, `$→s`
4. split on `RegExp(r'[^؀-ۿa-z0-9]+')` (Arabic block + Latin letters + digits are
   the only word characters)
5. each token is matched **whole**, never as a substring — and, if it does not
   match bare, the proclitics `['وال','فال','بال','كال','لل','ال','و','ف','ب','ل','ك']`
   (longest first) are stripped one at a time and the remainder re-checked.
   Only a prefix is ever stripped, so "الكسارة" → "كساره" ≠ "كس" and posts.

`rejectionReasonForAll(fields)` returns the first problem across several fields,
so a listing is one rejection rather than several.

Blocklist: 39 folded Arabic terms + 26 English terms, listed verbatim at
`content_filter.dart:129-148`. Ordinary insults with innocent readings
(كلب، حمار، غبي، مص، ابن) are **deliberately absent**.

Call sites (all client-side, all pre-write):

| Where | file:line |
|---|---|
| Project request details (edit) | `full_asked_service_page.dart:768` |
| Sponsored-ad form (multi-field) | `sponsored_ad_form_page.dart:171` |
| Display name | `profile_sheets.dart:219`, `:1196` |
| Profile bio (`aboutMe`) | `profile_sheets.dart:309` |
| Project request creation | `profile_sheets.dart:732` |
| Portfolio / idea project (multi-field) | `profile_sheets.dart:1370` |
| Chat message send | `ChatCubit.send` |

In chat the rejection is surfaced through the room's existing error channel and
`send()` returns `false`, so the composer keeps the text instead of clearing it
(`ChatCubit.send`).

**The report sheet's own `details` field is not filtered** — no `ContentFilter`
call exists in `report_sheet.dart`.

---

## 3. State model (cubit/bloc states and every transition)

Nothing in this area uses Bloc except the sponsored queue. Reports, verification
and the blocked list are `setState` / `ChangeNotifier`.

### 3.1 `_ReportsAdminPageState` (`reports_admin_page.dart:34-46`)

```dart
List<ContentReport> _reports = [];
ReportStatus?        _filter = ReportStatus.pending;
bool                 _loading = true;
bool                 _loadingMore = false;
bool                 _exhausted = false;
String?              _error;
final Set<String>    _busyIds = {};
```

Transitions:

| From | Event | To |
|---|---|---|
| initial (`_loading=true`) | `initState` → `_load()` | `_loading=true, _error=null` |
| loading | fetch resolves | `_reports=page, _exhausted=page.length<30, _loading=false` |
| loading | fetch throws | `_loading=false, _error='تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف'` |
| error | tap `إعادة المحاولة` | back to loading |
| any | chip tap | `_filter=x` **then** `_load()` (full reset; cursor implicitly reset by the new query) |
| loaded, `!_exhausted` | tap `تحميل المزيد` | `_loadingMore=true` → append page, recompute `_exhausted` → `_loadingMore=false` |
| loaded | `_loadMore` throws | `_loadingMore=false` (silent) |
| loaded | pull-to-refresh | `_load()` |
| loaded | tap a decision | `_busyIds += id` → write → `_busyIds -= id` (+ list prune iff `_filter==pending`) |
| loaded | write throws | `_busyIds -= id`, red toast, list unchanged |

Every `setState` is guarded by `if (!mounted) return;` after an await.

The cursor is **not** part of widget state — it lives on the `AdminFirestore`
instance as `_reportCursor`, exposed read-only as `reportCursor`, and is
overwritten by every `fetchReports` call.

### 3.2 `_VerificationAdminPageState` (`verification_admin_page.dart:36-39`)

```dart
List<VerificationRequest> _queue = [];
bool   _loading = true;
String? _error;
final Set<String> _busyPhones = {};
```

Same shape minus pagination and filters. On a successful decision the row is
always removed from `_queue`.

### 3.3 `BlockedUsers` — `ChangeNotifier` singleton
`lib/logic/moderation/blocked_users.dart`

State: `Set<String> _blocked`, `SharedPreferences? _prefs`.
Key: `'blockedPhones'` (a `StringList`).

| Method | Effect | Notifies? |
|---|---|---|
| `load()` | replaces `_blocked` from prefs; never throws | no |
| `syncFromServer(owner)` | **unions** the server list in; persists + notifies **only if the set grew**; swallows errors | conditionally |
| `block(phone, ownerPhone:)` | no-op if empty or already present; add → persist → notify → best-effort mirror | yes |
| `unblock(phone, ownerPhone:)` | no-op if `_blocked.remove` returns false; persist → notify → best-effort mirror delete | conditionally |
| `clearInMemory()` | clears memory, **keeps disk**, notifies | yes |
| `contains(String?)` | synchronous, null-tolerant | — |
| `all` | `List.unmodifiable` | — |
| `isEmpty` | | — |

Contract pinned by `test/moderation_test.dart` (18 tests): synchronous
`contains`, guest support with `ownerPhone: ''`, persistence across a simulated
cold start, idempotent block, listener notification, no-op unblock,
`clearInMemory` not touching disk, `all` unmodifiable, and that every
`Moderators.phones` entry matches `^\+[0-9]{6,15}$`.

### 3.4 `_ReportSheetState` (`report_sheet.dart:62-70`)

```dart
ReportReason _reason = ReportReason.offensive;   // the default selection
bool         _sending = false;
String?      _error;
```

`idle → sending` on submit; `sending → popped(true)` on success;
`sending → idle+error` on failure (sheet stays open). `_sending` disables the
radio group, the details field, the submit button (replaced by a 20px 2px-stroke
white spinner) and the cancel button.

### 3.5 `_UnblockButtonState` — `bool _busy`
`_busy` true → `AnimatedSwitcher` swaps the label for a 15px spinner and the
button disables; released after `AppMotion.medium` (260 ms).

### 3.6 `SponsoredAdminState` (`sponsored_states.dart:82-104`)

```dart
List<SponsoredAd> ads;
SponsoredAdFilter filter;   // carried so a late page can be spotted as stale
bool completed;
bool loadingMore = false;
String? error;
```

Plus the one-shot `SponsoredActionSuccessState{operation, message}` /
`SponsoredActionFailureState{operation, error}`. `decide` emits
`operation:'decide'` with message `تم اعتماد الإعلان ونشره` or `تم رفض الإعلان`;
`deleteAd` emits `operation:'delete'`, `تم حذف الإعلان`; a non-admin caller
emits `SponsoredActionFailureState(operation:'decide', error:'not-admin')`.
`_describeError` returns `FirebaseException.code` when it is one, else
`error.toString()`.

---

## 4. Firestore reads and writes (exact collection paths, query filters, orderBy, limits, pagination cursors)

### 4.1 `reports/{reportId}` (top-level, auto-id)

Chosen deliberately over nesting under either party
(`moderation_firestore.dart:8-12`): under the reporter, the reported user could
delete the evidence with their account; under the reported user, a client would
need write access to a stranger's subtree to report them.

**Create** — `ModerationFirestore.submitReport` → `collection('reports').add(json)`:

| Field | Type | Source |
|---|---|---|
| `reporterPhone` | string | `userPhone ?? ''` — may be `''` for a guest |
| `reportedPhone` | string | the content author's phone |
| `kind` | string | `ReportedContentKind.name` (`profile`, `good`, `askedService`, `chatMessage`, `comment`, `offer`, `ideaPhoto`, `review`, `sponsoredAd`) |
| `reason` | string | `ReportReason.name` (`spam`, `offensive`, `scam`, `prohibitedGoods`, `impersonation`, `other`) |
| `details` | string | trimmed free text, ≤ 500 |
| `contentId` | string | see the table in §1.6; `''` when the whole account is reported |
| `contentSummary` | string | excerpt captured at report time |
| `createdAt` | string | `DateTime.now().toIso8601String()` — **local time, no offset suffix** |
| `status` | string | always `'pending'` on create |

**Read** — `AdminFirestore.fetchReports`:
```
collection('reports')
  [.where('status', isEqualTo: <'pending'|'resolved'|'dismissed'>)]   // omitted for "الكل"
  .orderBy('createdAt', descending: true)
  .limit(30)                                                          // AdminFirestore.pageSize
  [.startAfterDocument(cursor)]
```
Composite index declared in `firestore.indexes.json`:
`reports` COLLECTION, `status` ASC + `createdAt` DESC.

**Update** — `AdminFirestore.resolveReport`, exactly four keys:
`status`, `resolvedBy` (= `Session.phone`, the Firebase uid),
`resolvedAt` (= `DateTime.now().toString()` — Dart's
`'yyyy-MM-dd HH:mm:ss.mmmuuu'`, **not** ISO-8601, unlike `createdAt`),
`resolutionNote` (trimmed, ≤ 300).

**Delete** — never. `allow delete: if false` in both rulesets.

**Read model** (`ContentReport.fromJson`) is tolerant of every missing/wrong-typed
field: unknown `kind` → `profile`, unknown `reason` → `other`, unknown/absent
`status` → `pending` (`reportStatusFrom`), unparseable `createdAt` →
`DateTime(2000)`. "One malformed report must never take down the whole queue."

### 4.2 `users/{ownerPhone}/blocked/{blockedPhone}`

* **Write:** `.set({ 'phone': blockedPhone, 'createdAt': DateTime.now().toIso8601String() })`
  — the doc id *is* the blocked phone, so the payload duplicates it.
* **Delete:** `.doc(blockedPhone).delete()`
* **Read:** `.get()` over the whole subcollection, mapped to `doc.id` only
  (`moderation_firestore.dart:78-83`). No query, no ordering, no limit.
* Both writes short-circuit when either phone is empty.
* Server reads one document by path: `users/{recipient}/blocked/{actor}.get()`
  (`backend/functions/index.js:596-598`) — "one document read by a known path — no query,
  no index."

### 4.3 `verificationRequests/{contractorPhone}`

Doc id **is** the contractor's phone, so re-submitting replaces rather than queues.

* **Read:** `.where('status', isEqualTo: 'pending').orderBy('submittedAt').limit(100)`
  (ascending — oldest first). Index: `verificationRequests` `status` ASC +
  `submittedAt` ASC.
* **Update (moderator):** `status` (`'verified'|'rejected'`), `decidedBy`
  (`Session.phone`), `decidedAt` (`DateTime.now().toString()`), and `note` only
  when `note.trim()` is non-empty.
* The moderator write **never touches `users/{phone}`** — the badge is
  server-owned (`admin_firestore.dart:105-112`).

### 4.4 `sponsoredAds/{id}`

* **Read (admin queue):** `.where('status', ==, name)` (omitted for `all`) +
  `.orderBy('date', descending: true)` + `.limit(15)`, cursor-paged.
  Index: `sponsoredAds` `status` ASC + `date` DESC.
* **Update (decide):** `status`, `reviewNote` (empty unless rejected),
  `reviewedAt` (`DateTime.now().toString()`), `reviewedBy`.
* **Delete:** `.doc(id).delete()`.

### 4.5 Moderator in-place deletes

* `users/{good.phone}/goods/{good.date}` — `.delete()` (`users_firestore.dart:1140`)
* `users/{askedService.customerPhone}/askedServices/{askedService.date}` — `.delete()`
  (`users_firestore.dart:1149`)
* `sponsoredAds/{id}` — `.delete()`

### 4.6 Storage

`verificationDocs/{contractorPhone}/{objectId}` — read as **bytes**
(`getData(8 * 1024 * 1024)`), never as a download URL.

---

## 5. Cloud Function calls (name, request shape, response shape, failure handling)

All functions are deployed in **`us-central1`** (`backend/functions/index.js:504`,
`TRIGGER_REGION`); the client pins the same region for callables
(`lib/data/web_services/functions_api.dart:12`).

### 5.1 `onContentReportCreated` — Firestore trigger (not callable)

`backend/functions/index.js:1404-1462`. `onDocumentCreated({document: 'reports/{reportId}', region: 'us-central1'})`.

**Input:** the created report document. All fields defensively defaulted:
`reportedPhone || ''`, `kind || 'unknown'`, `reason || 'unknown'`,
`contentSummary` trimmed only if it is a string.

**Behaviour:**
1. `shortSummary = summary.length > 90 ? summary.slice(0,90) + '...' : summary`
2. `title = 'بلاغ جديد'`
3. `body = shortSummary ? '{REASON_LABELS[reason] ?? reason} — {shortSummary}'
   : '{REASON_LABELS[reason] ?? reason} — {KIND_LABELS[kind] ?? kind}'`
4. `Promise.all(MODERATOR_PHONES.map(phone => pushToUser(phone, {title, body, data})))`,
   each wrapped in `.catch()` that logs `'report push failed'` and returns `0` —
   "one moderator's dead token must not stop the others being told."
5. `data` payload (all values stringified by `stringifyData`):
   `{ type: 'contentReport', targetType: 'report', targetId: <reportId>,
   reportedPhone, kind, reason }`
6. Logs unconditionally:
   `console.log('onContentReportCreated', {reportId, reportedPhone, kind, reason, delivered})`.
   `delivered: 0` is the documented signal that the doorbell is broken.

**It writes no inbox document** — deliberately, so reports do not bury a
moderator's personal notifications (`index.js:1398-1401`). That is why the push
tap needs the special case in §Journey 13.

**Server-side label maps** (`index.js:82-100`) — these duplicate the Dart enum
labels and **differ from them in two places**:

| wire value | Dart `ReportReason.label` | JS `REASON_LABELS` |
|---|---|---|
| `spam` | محتوى مكرر أو إعلان مزعج | محتوى مكرر أو إعلان مزعج |
| `offensive` | محتوى مسيء أو غير لائق | محتوى مسيء أو غير لائق |
| `scam` | **محاولة نصب أو احتيال** | **محاولة احتيال** |
| `prohibitedGoods` | سلعة أو خدمة ممنوعة | سلعة أو خدمة ممنوعة |
| `impersonation` | **انتحال شخصية أو حساب مزيف** | **انتحال شخصية** |
| `other` | سبب آخر | سبب آخر |

| wire value | Dart `ReportedContentKind.label` | JS `KIND_LABELS` |
|---|---|---|
| `profile` | **حساب** | **ملف شخصي** |
| `good` | سلعة | سلعة |
| `askedService` | طلب خدمة | طلب خدمة |
| `chatMessage` | **محادثة** | **رسالة** |
| `comment` | تعليق | تعليق |
| `offer` | عرض سعر | عرض سعر |
| `ideaPhoto` | صورة عمل | صورة عمل |
| `review` | تقييم | **absent — falls back to the raw string `review`** |
| `sponsoredAd` | إعلان ممول | إعلان ممول |

### 5.2 `onVerificationRequestDecided` — Firestore trigger

`backend/functions/index.js:1058-1128`. `onDocumentWritten({document: 'verificationRequests/{contractorPhone}'})`.

**Guards, in order:**
1. no `after` snapshot or it does not exist → return (the request was withdrawn)
2. `decidedBy` empty → return ("an automatic decision, already applied")
3. `status` not in `{'verified','rejected'}` → return
4. `before.status === status && before.decidedBy === decidedBy` → return (idempotent redelivery)
5. `!MODERATOR_PHONES.includes(decidedBy)` → `console.error` and return —
   "the rules already refuse the write from anyone else, but rules can be
   redeployed wrong and this function is the last line in front of the trust badge"
6. the user document must exist, else `console.warn` and return

**Effects:**
* `users/{phone}.set({ verificationStatus: status, verificationNote: note,
  verifiedAt: status === 'verified' ? new Date().toISOString() : '' }, {merge:true})`
* `note` = the moderator's trimmed note, or the default
  `تم توثيق حسابك بعد المراجعة` / `لم يتم قبول طلب التوثيق بعد المراجعة`
* one inbox row at the **deterministic** id
  `users/{phone}/notifications/verifDecision|{phone}|{decidedAt || status}`,
  created with `.create()` so a replay throws `ALREADY_EXISTS` (code 6) and is
  swallowed. Payload: `{type:'system', title: 'تم توثيق حسابك' | 'لم يتم قبول طلب التوثيق',
  body: note, read: false, createdAt: serverTimestamp(), targetType: 'worker', targetId: phone}`

### 5.3 `deleteReview` — HTTPS callable, **moderators only**

`backend/functions/index.js:2113-2154`. `onCall({region: 'us-central1'})`.

**Request:** `{ subjectPhone: string, reviewId: string }`
**Response:** `{ deleted: true }`

**Failures (all `HttpsError`):**

| condition | code | message |
|---|---|---|
| no `request.auth.uid` | `unauthenticated` | `sign-in required` |
| uid ∉ `MODERATOR_PHONES` | `permission-denied` | `moderators only` |
| either id missing/blank | `invalid-argument` | `subjectPhone and reviewId are required` |
| either id contains `/` | `invalid-argument` | `ids may not contain a slash` |
| the delete throws | `internal` | `delete failed` |

The `/` check exists because both ids are concatenated into a path; a slash would
address an arbitrary document.

Deletes `users/{subjectPhone}/reviews/{reviewId}`. Aggregates are **not** touched
here — `onReviewWritten` fires on the delete and recomputes them.

**There is no client call site.** `FunctionsApi` only exposes `deleteAccount`
(`lib/data/web_services/functions_api.dart:32`), and a repo-wide grep for
`deleteReview` in `mobile-app/lib` returns only a doc comment
(`content_report_model.dart:81`). See §10.

### 5.4 `hasBlocked` — shared server helper (no direct call, but load-bearing)

`backend/functions/index.js:593-604`. Reads `users/{recipient}/blocked/{actor}`.
Returns `false` for equal or missing phones. **Fails open** on any error: "a
Firestore blip must not silence every notification in the app."

Used by:
* `onNotificationCreated` (`index.js:713`) — the inbox row is still written; only
  the push is suppressed. Deleting the row would fight the client's own local-first
  hiding and would destroy the record if the user later unblocks.
* `onChatMessageCreated` (`index.js:1354`) — the message is still written (the
  thread is a shared record and the sender is not told they were blocked); only
  the push is suppressed.

### 5.5 `pushToUser` (`index.js:617-687`) — how any of the above is delivered

Reads every FCM token for the phone, chunks by `FCM_MULTICAST_LIMIT = 500`,
`sendEachForMulticast` with `android: {priority:'high', notification:{channelId:'mokawlon_default', sound:'default'}}`
and `apns: {payload:{aps:{sound:'default'}}}` (**no badge**, deliberately).
Tokens whose error code is in `DEAD_TOKEN_CODES` are pruned. Returns the number
of devices that accepted.

---

## 6. Validation rules and error states (exact messages, in Arabic where the app shows Arabic)

### 6.1 Arabic strings, exhaustively

**Report sheet**

| Element | String |
|---|---|
| Title | `الإبلاغ عن ` + kind label |
| Published SLA | `نراجع كل بلاغ خلال ٢٤ ساعة، ونحذف المحتوى المخالف ونوقف الحساب المسؤول عنه.` |
| Details hint | `تفاصيل إضافية (اختياري)` |
| Submit | `إرسال البلاغ` |
| Cancel | `إلغاء` |
| Send failure | `تعذر إرسال البلاغ, برجاء المحاولة مرة أخرى` |
| Success toast | `تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة` |

*(Both success/failure strings use a Latin comma `,` — reproduce them verbatim.)*

**Reason labels** (`content_report_model.dart:28-43`): `محتوى مكرر أو إعلان مزعج`,
`محتوى مسيء أو غير لائق`, `محاولة نصب أو احتيال`, `سلعة أو خدمة ممنوعة`,
`انتحال شخصية أو حساب مزيف`, `سبب آخر`.

**Kind labels** (`:100-121`): `حساب`, `سلعة`, `طلب خدمة`, `محادثة`, `تعليق`,
`عرض سعر`, `صورة عمل`, `تقييم`, `إعلان ممول`.

**Status labels** (`:138-147`): `بانتظار المراجعة`, `تمت المعالجة`, `لا يستدعي إجراء`.

**Block**

| Element | String |
|---|---|
| Menu item | `حظر هذا الحساب` |
| Dialog title | `حظر {displayName}` |
| Dialog body | `لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من صفحة "الحسابات المحظورة" داخل حسابي.` |
| Confirm / cancel | `حظر` / `إلغاء` |
| Success toast | `تم حظر {authorName}` |
| Page title | `الحسابات المحظورة` |
| Empty title | `لم تحظر أي حساب` |
| Empty message | `يمكنك حظر أي حساب من زر الخيارات على ملفه الشخصي أو على إعلاناته، وسيختفي كل ما ينشره من أمامك.` |
| Count bar (1) | `حساب واحد محظور — لا يظهر لك ما ينشره.` |
| Count bar (n) | `{n} حسابات محظورة — لا يظهر لك ما ينشرونه.` |
| Unblock button | `إلغاء الحظر` |
| Unblock snackbar | `تم إلغاء حظر {phone}` |
| Undo action | `تراجع` |
| Profile tile | `الحسابات المحظورة` / `إدارة من حظرتهم` |

**Reports queue**

| Element | String |
|---|---|
| App bar | `البلاغات` |
| Filter chips | `بانتظار المراجعة` / `تمت المعالجة` / `لا يستدعي إجراء` / `الكل` |
| Load error | `تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف` |
| Retry | `إعادة المحاولة` |
| Empty (pending) | `لا توجد بلاغات بانتظار المراجعة` |
| Empty (other) | `لا توجد بلاغات هنا` |
| Load more | `تحميل المزيد` |
| Identity line | `المُبلَّغ عنه: {phone}` + `  ·  المُبلِّغ: {phone}` |
| Decision line | `القرار: {resolutionNote}` |
| Buttons | `عرض الحساب` / `صرف النظر` / `تمت المعالجة` |
| Note dialog title | `ما الذي تم عمله؟` |
| Note hint | `مثال: تم حذف المحتوى المخالف` |
| Note confirm | `إغلاق البلاغ` |
| Write failure | `تعذر حفظ القرار، حاول مرة أخرى` |
| Resolve success | `تم إغلاق البلاغ` |
| Dismiss success | `تم صرف البلاغ` |
| Missing account | `لم يعد هذا الحساب موجودًا` |

**Verification queue**

| Element | String |
|---|---|
| App bar | `طلبات التوثيق` |
| Load error | `تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف` |
| Empty | `لا توجد طلبات توثيق بانتظار المراجعة` |
| Document number line | `رقم الوثيقة: {documentNumber}` |
| Scan signals | `الرقم يطابق الصورة المرفقة` / `الرقم لا يطابق الصورة` / `تعذرت قراءة الصورة` / `لم تُفحص الصورة` |
| Registry signal | `السجل: {registryName} ({registryOutcome})` or `السجل: {registryOutcome}` |
| Document load failure | `تعذر تحميل صورة الوثيقة` |
| Approve confirm title | `توثيق الحساب` |
| Approve confirm body | `سيظهر شعار «موثق» على حساب {contractorName} لكل العملاء. هل راجعت الوثيقة؟` |
| Approve confirm button | `نعم، وثّق الحساب` |
| Reject dialog title | `سبب الرفض` |
| Reject hint | `يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه` |
| Reject button | `رفض الطلب` |
| Buttons | `رفض` / `توثيق الحساب` |
| Write failure | `تعذر حفظ القرار، حاول مرة أخرى` |
| Approve success | `تم توثيق الحساب وإبلاغ صاحبه` |
| Reject success | `تم رفض الطلب وإبلاغ صاحبه` |

**Sponsored queue**

| Element | String |
|---|---|
| App bar | `إدارة الإعلانات` |
| Filters | `الكل` / `قيد المراجعة` / `المنشورة` / `المرفوضة` |
| Empty (pending) | `لا توجد إعلانات بانتظار المراجعة.\nكل شيء تمت مراجعته.` |
| Empty (approved) | `لا توجد إعلانات منشورة حاليًا.` |
| Empty (rejected) | `لم يتم رفض أي إعلان.` |
| Empty (all) | `لا توجد إعلانات بعد.` |
| Buttons | `حذف` / `رفض` / `اعتماد ونشر` |
| Reject hint | `يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله` |
| Delete confirm title | `حذف الإعلان` |
| Delete confirm body | `سيتم حذف الإعلان نهائيًا من قاعدة البيانات. استخدم «رفض» بدلًا من ذلك إذا أردت إبلاغ صاحبه بالسبب.` |
| Delete confirm button | `حذف نهائي` |
| Toasts | `تم اعتماد الإعلان` / `تعذر اعتماد الإعلان` / `تم رفض الإعلان وإبلاغ صاحبه` / `تعذر رفض الإعلان` / `تم حذف الإعلان` / `تعذر حذف الإعلان` |
| Rejected reason line | `السبب: {reviewNote}` |
| List end | `لا توجد إعلانات أخرى` |

**Content filter**

`تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.`

**In-place deletes**

`هل تريد مسح السلعة ؟` / `تعذر حذف المنتج، حاول مرة أخرى`;
`هل تريد حذف المشروع ؟` (`لا` / confirm) / `تعذر حذف المشروع، حاول مرة أخرى`.

**Push (server)**

Title `بلاغ جديد`; body `{reasonLabel} — {shortSummary|kindLabel}`.

### 6.2 Field limits

| Field | Client limit | Rule limit |
|---|---|---|
| Report `details` | `maxLength: 500` | `isString('details', 500)` |
| Report `contentSummary` | not limited client-side | `isString('contentSummary', 1000)` |
| Report `contentId` | not limited client-side | `isString('contentId', 200)` |
| Report `reporterPhone` | — | `isString('reporterPhone', 20)` |
| Report `kind` / `reason` | enum names | `isString(…, 40)` |
| Report `resolutionNote` | `maxLength: 300` | `isString('resolutionNote', 300)` |
| Verification `note` | `maxLength: 300` | `isString('note', 500)` |
| Ad `reviewNote` | `maxLength: 300` | *(see the sponsoredAds rules)* |
| Any report document | — | `sizeOk()` → fewer than 60 fields |
| `reportedPhone` | — | must match `^\+[0-9]{6,15}$` |
| Verification document image | — | `< 8MB`, `contentType image/*` (`storage.rules:66-67`) |

### 6.3 Validation that is *absent*

* The report sheet has **no required-field validation** — a reason is always
  preselected (`offensive`) and `details` is optional, so the submit button is
  never blocked by validation, only by `_sending`.
* `details` is **not** run through `ContentFilter`.
* Neither the resolution note nor the rejection reason may be empty-checked —
  both accept `''` (only a cancelled dialog aborts).
* Nothing prevents the same user filing the same report repeatedly.

---

## 7. Animations and transitions (trigger, duration ms, curve, animated property)

Motion tokens (`lib/styles/motion.dart`):
`fast = 140ms`, `medium = 260ms`, `slow = 340ms`, `deliberate = 520ms`,
`shimmer = 1250ms`, `stagger = 55ms`, `maxStaggerIndex = 6`;
`enter = Curves.easeOutCubic`, `exit = Curves.easeInCubic`,
`emphasized = Cubic(0.2, 0, 0, 1)`, `pop = Curves.easeOutBack`.

**Every animation degrades to a static frame when `MediaQuery.disableAnimationsOf(context)`
is true** (`prefersReducedMotion`, `motion.dart:54-55`) — in a browser, map that to
`@media (prefers-reduced-motion: reduce)`.

| # | Trigger | Property | Duration | Curve |
|---|---|---|---|---|
| 1 | Push a page (hub → any queue, report card → profile) — **Android only**, iOS keeps the Cupertino swipe transition (`main.dart:217-222`) | incoming: `translateX((1-t) * 40 * -sign)` + `opacity t`; outgoing: `translateX(-t * 40 * 0.6 * sign)` + `opacity 1 - 0.35t`, where `sign = +1` in RTL | 340 ms in, 260 ms back | `Cubic(0.2,0,0,1)` forward, `easeInCubic` reverse |
| 2 | Same, reduced motion | plain `FadeTransition` | 340/260 ms | linear |
| 3 | Blocked-account row appears | `opacity 0→1` + `translateY(14px→0)` (`horizontal:false`) | `260 + min(index,6) * 55` ms | `Interval(delay/total, 1, easeOutCubic)` |
| 4 | Unblock button pressed | `AnimatedSwitcher` label ⇄ 15px spinner | 140 ms | default |
| 5 | Unblock button lock-out | none (state only) | 260 ms hold | — |
| 6 | Empty-state disc (`لم تحظر أي حساب`) | `scale 0→1` + `opacity clamp(0,1)` on an 84px disc | 520 ms | `easeOutBack` (overshoots; opacity is clamped because >1 asserts in debug) |
| 7 | Empty-state title | fade + `translateY(12px→0)` | `520 + 60` ms | `Interval(60/580, 1, easeOutCubic)` |
| 8 | Empty-state message | same | `520 + 110` ms | `Interval(110/630, 1, easeOutCubic)` |
| 9 | Empty-state action button | same | `520 + 160` ms | `Interval(160/680, 1, easeOutCubic)` |
| 10 | Hub door press | Material `InkWell` ripple (`clipBehavior: antiAlias` on the card so the splash is clipped to the 16px radius) | Flutter default | default |
| 11 | ⋮ menu open | `PopupMenuButton` default | Flutter default | default |
| 12 | Report sheet open/close | `showModalBottomSheet` default | Flutter default (**not set in app code**) | default |
| 13 | Filter chip select | `ChoiceChip` default selection animation | Flutter default | default |
| 14 | Pull-to-refresh | `RefreshIndicator(color: #306543)` | Flutter default | default |
| 15 | Report/verification card busy | button `onPressed: null` + (verification) icon → 14px spinner; (report sheet) button label → 20px spinner | instant | — |
| 16 | Toasts (`showDoneToast`/`showAlertToast`) | `styled_toast`, top position, horizontal margin 20 | **4 seconds** visible | package default |
| 17 | Unblock snackbar | floating, radius 12 | **5 seconds** | Material default |

Reports and verification lists use a plain `ListView.builder` with **no**
entrance animation; only the blocked-accounts list staggers.

---

## 8. Authorisation (who can see this, who can act, what the rules enforce)

### 8.1 Who is a moderator

Two hardcoded phone numbers, duplicated in **four** places that must stay in sync:

| Location | Purpose |
|---|---|
| `mobile-app/lib/data.dart:530-538` — `Moderators.phones` | decides whether the app **draws** the control |
| `firestore.rules:68-71` — `isModerator()` | decides whether the write **lands** |
| `firestore.rules.next:129-132` — `isModerator()` | same, under the staged ruleset |
| `backend/functions/index.js:73` — `MODERATOR_PHONES` | who gets the report push; who may `deleteReview`; who `onVerificationRequestDecided` will honour |
| `storage.rules:62-63` | who may read `verificationDocs/**` |

```dart
class Moderators {
  static const List<String> phones = <String>[
    '+966559020008',
    '+966539783865',
  ];
  static bool contains(String? phone) => phone != null && phones.contains(phone);
}
```

There is **no role field, no custom claim, no `admins` collection.** Membership is
a literal string comparison. `Moderators.contains(null)` and
`Moderators.contains('')` are both false.

Hardcoding is defended in the class doc: the file ships inside the binary and is
already on every device, so it discloses nothing. The same two numbers are also
the app's published support numbers (`support_sheet.dart:62`).

### 8.2 What the app gates on vs. what the database gates on

`Moderators.contains(userPhone)` is checked against the **SharedPreferences**
phone (`main.dart:290`, `userPhone`), which is self-asserted. `Session.phone`
(`session.dart:41`) is the **Firebase Auth uid**, minted by `verifyOtp` against a
peppered WhatsApp-code hash, and that is what the rules compare.

So the app draws the tab from `userPhone`, and the write is signed with
`Session.phone`. They agree for a genuine moderator; for an impostor who edits
their local prefs, the tab appears and every query and write is refused with
`permission-denied` — which is exactly the `تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف`
error path.

### 8.3 What the deployed `firestore.rules` enforces (reports)

```
match /reports/{reportId} {
  allow read: if isModerator();

  allow create: if sizeOk()
                && looksLikePhone(request.resource.data.reportedPhone)
                && isString('reporterPhone', 20)
                && isString('kind', 40)
                && isString('reason', 40)
                && isString('details', 500)
                && isString('contentId', 200)
                && isString('contentSummary', 1000)
                && request.resource.data.status == 'pending';

  allow update: if isModerator()
                && request.resource.data.status in ['pending','resolved','dismissed']
                && request.resource.data.resolvedBy == request.auth.uid
                && isString('resolutionNote', 300)
                && request.resource.data.diff(resource.data).affectedKeys()
                     .hasOnly(['status','resolvedBy','resolvedAt','resolutionNote']);

  allow delete: if false;
}
```

Consequences, stated plainly:

* **Write-only to ordinary clients.** A client may file a report and may never
  read, edit or delete one — "reports are the one thing in this database an
  abusive user would most want to erase, and unlike everything else here the app
  never needs to read them back" (`firestore.rules:762-765`).
* Reporters stay **anonymous to everyone including the person they reported**,
  because the whole collection is unreadable to non-moderators.
* A moderator can **reopen** a report (`'pending'` is in the allowed set) but can
  never delete one — "a report that can vanish is a moderation log that cannot be
  audited."
* A moderator **cannot rewrite the reporter's words**: the `affectedKeys().hasOnly`
  clause pins the update to exactly four fields, which is why
  `AdminFirestore.resolveReport` is shaped to write exactly those four.
* `resolvedBy` must equal `request.auth.uid` — a moderator cannot sign another
  moderator's verdict.

### 8.4 `verificationRequests`

* `allow read: if isModerator()` — the collection holds commercial registration
  numbers, and a readable collection would be "a world-readable list of every
  registered contractor's CR number, indexed by phone."
* `allow create, update` for the contractor is shape-validated and must set
  `status == 'pending'` — "a client may only ever ask. The trigger decides."
* Moderator `allow update` requires `status in ['verified','rejected']`,
  `decidedBy == request.auth.uid`, `isString('note', 500)`, and
  `affectedKeys().hasOnly(['status','decidedBy','decidedAt','note'])`.
* `allow delete: if true` (live) / `if isOwner(contractorPhone)` (`.next`) —
  withdrawing a submission is the contractor's to make.
* The badge itself (`verificationStatus` on `users/{phone}`) is **server-owned**;
  no client write can reach it.

### 8.5 `users/{phone}/blocked/{blockedPhone}`

Live `firestore.rules:646-652`: `read: true`, `create/update: sizeOk() && looksLikePhone(blockedPhone)`,
`delete: true`.
`.next` `:878-886`: `read: true`, `create/update: isOwner(phone) && …`, `delete: isOwner(phone)`.

Read stays open in both — "it holds nothing but phone numbers this user has
hidden from their own feed, and the client needs to read its own list back at
sign-in."

### 8.6 Moderator delete powers under `.next`

`allow delete: if isOwner(phone) || isModerator()` on
`users/{phone}/goods/{goodId}` (`.next:800`) and
`users/{phone}/askedServices/{serviceDate}` (`.next:663`), and
`allow delete: if isOwner(resource.data.publisherPhone) || isModerator()` on
`sponsoredAds/{id}` (`.next:987`). Reviews are `allow delete: if false` for
everyone — hence the `deleteReview` callable.

### 8.7 Who can do what, summarised

| Actor | Report content | Block | Manage blocks | See الإدارة tab | Read `reports` | Triage | Delete others' content |
|---|---|---|---|---|---|---|---|
| Guest | ✔ under live rules; **✘ under `.next`** (create requires `signedIn()`) | ✔ (local only) | ✔ | ✘ | ✘ | ✘ | ✘ |
| Signed-in user | ✔ | ✔ (local + mirrored) | ✔ | ✘ | ✘ | ✘ | own content only |
| Moderator | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | goods, requests, ads |

The guest asymmetry is real and load-bearing: `firestore.rules:761` (live) has no
`signedIn()` on report create, while `firestore.rules.next:1059` adds it. A guest
who reports today will be refused the moment `.next` is deployed.

### 8.8 Blocking is not a security boundary

`blocked_users.dart:8-12` states the honest scope: Apple checks that the blocking
user stops seeing the blocked user, not that the block is enforced server-side —
which this app could not do anyway, because Firestore reads are open. The blocked
person can still see the blocker's content, and is never told they were blocked.
The only server-side enforcement is push suppression (§5.4).

---

## 9. Edge cases, races and guards

1. **Report sheet double-submit.** `if (_sending) return;` at the top of
   `_submit` (`report_sheet.dart:79`), plus `onPressed: _sending ? null : _submit`.
2. **Report sheet stays open on failure.** Deliberate — a failed report that says
   "sent" is the worst outcome.
3. **`RadioGroup.onChanged` is non-nullable**, so "disabled while sending" cannot
   be expressed by passing `null`; the guard moved into the callback
   (`if (_sending || picked == null) return;`) and each tile keeps
   `enabled: !_sending` only for the greyed-out look (`report_sheet.dart:167-173`).
4. **`context` used across an await in `_applyBlock`.** Solved by reading
   `UsersCubit` *before* the block write (`moderation_menu.dart:139-141`), because
   the host screen may pop itself from `onBlocked`.
5. **Stale feeds after a block.** `purgeBlockedFromLoadedLists()` re-emits five
   states so the page behind the one that was just left rebuilds. On the API build
   it returns at once and the lists held are read again when
   `BlockedUsers.serverListChanged` moves (P-22d; Journey 4, step 3).
6. **Chat threads filtered on emit, not on fetch** (`ChatCubit._emitThreads`):
   the raw page stays in `_threads` so the cursor keeps advancing over real
   documents — "dropping items before they are stored would let a run of blocked
   threads look like the end of the list" — and an unblock re-shows the
   conversation with no refetch. `NotificationsCubit._visible` does the same for
   the same reason.
7. **Guest block.** `ownerPhone: ''` short-circuits the Firestore mirror
   (`moderation_firestore.dart:62`), so the whole flow works offline and without
   an account.
8. **Failed mirror never costs the block.** Local set is written and persisted
   first; the remote write is in a try/catch that only `debugPrint`s.
9. **`syncFromServer` is a union, never a replace** — a block made offline must
   not be undone by a sync that predates it. It also returns early when the
   remote list is empty, so it can never shrink the local set.
10. **`syncFromServer` is not called after a fresh OTP sign-in.**
    `otp_page.dart:359-362` documents this explicitly: only `Ideabooks` is synced
    there; `BlockedUsers`, `SavedContractors` and `SavedGoods` "have exactly this
    gap and are deliberately left alone." A user signing in on a new phone sees an
    empty block list until the next cold start.
11. **`SharedPreferences` failures are swallowed** in `load()` and `_persist()`
    — "a device that cannot read its own preferences must still launch, and the
    cost is a block list that looks empty until next launch."
12. **Sign-out does not clear the persisted block list.** `clearInMemory()` keeps
    disk — and in fact `clearInMemory` has no production call site (§10).
13. **Moderator delete controls hidden for guests.** The `!isGuestUser` term
    exists because `userPhone` survives sign-out (`asked_services_page.dart:234-236`).
14. **Goods delete target pinned at press time, not at confirm time**
    (`goodes_page.dart:334-340`) — auto-fill pagination and price sorting can
    reorder `_sorted` while the confirmation sheet is open, so `_sorted[idx]`
    would resolve to a different listing.
15. **Per-row busy sets, not a single flag.** Both `_busyIds` (reports, ads) and
    `_busyPhones` (verification) are `Set`s so a moderator clearing a backlog can
    tap the next row while the previous write is still in flight.
16. **Resolving under the "الكل" filter leaves a stale card.** `_close` only
    prunes `_reports` when `_filter == ReportStatus.pending`
    (`reports_admin_page.dart:126`), and `ContentReport.status` is `final` — the
    in-memory object is never updated. So under `الكل` (or after re-opening a
    report) the card keeps its pending chip and its two decision buttons, and can
    be closed again. A second close is a second (allowed) write, not an error.
17. **Filter-switch race.** `_load()` does not cancel an in-flight fetch and there
    is no request-generation token. Two quick chip taps issue two queries; the one
    that resolves last wins `_reports`, and `AdminFirestore._reportCursor` is left
    pointing at whichever page finished last. `_loadMore` then pages from that
    cursor, which may belong to the *other* filter's result set.
18. **The cursor lives on the service, not the widget.** `AdminFirestore`
    instances are per-page (`_admin = AdminFirestore()` as a field), so the reports
    screen and the verification screen do not share a cursor — but two report
    loads on the same screen do.
19. **`_exhausted` is inferred from `page.length < 30`.** A page that is exactly
    30 long and happens to be the last one leaves `_exhausted == false`, so the
    "تحميل المزيد" button shows once more and returns an empty page.
20. **Empty page nulls the cursor.** `fetchReports` sets `_reportCursor = null`
    when the snapshot is empty, which is also `_loadMore`'s abort condition.
21. **`resolveReport` throws before writing when there is no session.**
    `StateError('Resolving a report requires a signed-in moderator.')` is caught by
    `_close`'s bare `catch (_)` and shown as the generic
    `تعذر حفظ القرار، حاول مرة أخرى`.
22. **`createdAt` sorts as a string.** It is `DateTime.now().toIso8601String()` on
    a **local** `DateTime`, so it carries no offset (`2026-09-02T13:50:00.000`).
    Ordering is lexicographic over local wall-clock, so reports filed from
    different timezones do not sort by true instant.
23. **`resolvedAt` / `decidedAt` / `reviewedAt` are `DateTime.now().toString()`** —
    `'yyyy-MM-dd HH:mm:ss.mmmuuu'`, a different format from `createdAt`, and not
    ISO-8601. Nothing parses them back today (they are only displayed indirectly),
    but a rebuild must not assume they are parseable as ISO.
24. **`_askForNote` / `_askForReason` never dispose their `TextEditingController`.**
    A small leak per dialog open; harmless but worth not reproducing.
25. **Verification approve/reject removes the row unconditionally**, unlike the
    reports queue, because the queue only ever holds `pending` requests.
26. **`onVerificationRequestDecided` is idempotent** via the
    `before.status === status && before.decidedBy === decidedBy` guard plus the
    deterministic notification id `verifDecision|{phone}|{decidedAt || status}`
    created with `.create()` (ALREADY_EXISTS is swallowed).
27. **`onVerificationRequestDecided` re-checks the moderator list** even though the
    rules already do — "rules can be redeployed wrong and this function is the last
    line in front of the trust badge."
28. **Report push fan-out is fault-tolerant per moderator.** Each `pushToUser` is
    individually `.catch()`-ed and contributes `0`.
29. **`hasBlocked` fails open.** A Firestore error means the push goes out; the
    alternative — a notification system that goes quiet whenever a read fails — is
    judged worse.
30. **Blocked users still get the inbox row.** Only the push is suppressed, so
    unblocking restores history rather than losing it.
31. **`KIND_LABELS` has no `review` entry**, so a reported review pushes the raw
    string `review` in the body. The fallback is explicitly designed to be "ugly
    but still actionable — it never blocks the notification."
32. **`delivered: 0`** in the function log is the documented signal that no
    moderator has a live FCM token (`APP_STORE_REVIEW_NOTES.md` records that only
    one of the two numbers currently has one).
33. **The own-content check (`_isOwn`) uses `userPhone` on the Firebase build, not
    `Session.phone`** (the API build compares B1's account instead). After a
    sign-out (which does not clear `userPhone` in memory) a guest could see the ⋮
    hidden on content they no longer own.
34. **`ContentReport.fromJson` never throws.** Wrong types map to defaults so one
    malformed document cannot break the queue.
35. **`reportStatusFrom` maps unknown values to `pending`** so a newer build's
    status can never hide a report from an older moderator build
    (`content_report_model.dart:124-126`).
36. **The idea-photo, offer, chat and review surfaces have no moderator delete.**
    A report on any of those can only be actioned by going to the account, or (for
    a review) by a server-side call that has no client caller.

---

## 10. Web conversion notes (what has no browser equivalent, what changes, what must be rebuilt differently)

### 10.1 Things with no browser equivalent

| Flutter / mobile mechanism | Web replacement |
|---|---|
| `SharedPreferences` block list | `localStorage` (`blockedPhones` as a JSON array), read **synchronously** at module init so the first render already filters. Note it becomes per-browser rather than per-device, and an incognito session starts empty. |
| `BlockedUsers` `ChangeNotifier` singleton | a Zustand/Redux store or a React context with an external store (`useSyncExternalStore`) so non-React data-mapping code can call a synchronous `contains()`. The requirement that `contains` be synchronous is the whole design — do not replace it with a hook that suspends. |
| FCM push to moderators | web push (Firebase Messaging on web needs a service worker + VAPID key) **or** an in-app moderator badge polling `reports where status == 'pending'`. The current design deliberately avoids writing an inbox document for reports, so a web build has no in-app trace of a report at all unless one is added. |
| `PushService._handleTap` deep link `targetType: 'report'` | a route like `/admin/reports?reported={phone}` or `/contractor/{phone}`; a notification click handler in the service worker. |
| `FirebaseStorage.getData(8MB)` returning `Uint8List` for the verification document | `getBytes()` from the modular Web SDK → `URL.createObjectURL(new Blob([bytes]))`. **Do not** switch to `getDownloadURL()` — the whole point (`verification_admin_page.dart:366-373`, `verification.dart:139-144`) is that a download URL is a bearer token that outlives `storage.rules`. Remember to `revokeObjectURL` on unmount. |
| `showStyledToast` (top, 4 s, red/green) | a toast library pinned to the top, `role="status"` for the success toast and `role="alert"` for the error one. |
| `SnackBar` with an `action:` (the unblock undo) | a bottom toast with an "تراجع" button, auto-dismiss at 5 s. |
| `PopupMenuButton` | a headless menu (Radix/HeadlessUI) — but keep the ⋮ affordance and the exact two labels, since the App Store notes name them. |
| `showModalBottomSheet` + `MediaQuery.viewInsets.bottom` keyboard padding | a bottom sheet / drawer; on mobile web use `visualViewport` or `dvh` units, since `viewInsets` has no direct equivalent. |
| `RefreshIndicator` pull-to-refresh | a visible "تحديث" button; pull-to-refresh is not a browser gesture. Keep the button — the queue currently has *no* refresh control other than the pull gesture and the filter chips. |
| `flutter_screenutil` `.r/.w/.h` | fixed px against a max-width container, or `clamp()`/`rem`. Do not try to reproduce viewport-proportional scaling. |
| `Colors.black87/54/38` | `rgba(0,0,0,0.87)` etc. — these are alpha over the white page ground, so on a dark theme they must be re-derived, not inverted. |
| Android-only `AppPageRoute` slide + iOS Cupertino | one transition; a 340 ms `translateX` + fade with `cubic-bezier(0.2, 0, 0, 1)`, direction following `dir="rtl"`. Or omit — a route change in a browser does not need one. |

### 10.2 Things that change semantically

1. **RTL is global.** The whole app runs under `Directionality.rtl`
   (`main.dart:194-195` sets `locale: const Locale('ar')` with `supportedLocales: [Locale('ar')]`; several widgets re-assert
   `Directionality(rtl)` locally). In the web build set `<html dir="rtl" lang="ar">`
   and use logical properties (`margin-inline-start`) rather than left/right.
   Two places deliberately break out of RTL:
   * the blocked phone number renders `TextDirection.ltr` with
     `TextAlign.right` (`blocked_accounts_page.dart:180-181`) → `dir="ltr"` on that
     span, `text-align: right`
   * the filter-chip strips are `ListView(reverse: true)` → in CSS just let
     `dir="rtl"` do it; do **not** also reverse the array.
2. **`Colors.chevron_left` is the "forward" affordance** on the hub doors because
   the layout is RTL. Use a logical chevron that flips.
3. **Firestore Web SDK** query is identical:
   `query(collection(db,'reports'), where('status','==',s), orderBy('createdAt','desc'), limit(30), startAfter(lastDocSnapshot))`.
   Keep the `DocumentSnapshot` cursor — do not switch to a value cursor on
   `createdAt`, because two reports can share a millisecond.
4. **`AdminFirestore` keeps the cursor on the service object.** In React, put it in
   a `useRef` scoped to the *current filter*, and invalidate it on filter change —
   this fixes edge case #17 for free.
5. **Guests.** Under the live rules a guest can file a report; under
   `firestore.rules.next` they cannot (`create` gains `signedIn()`). Decide which
   ruleset the web app targets and gate the report button accordingly, or the
   guest gets a `permission-denied` with a generic message.
6. **Auth.** Every moderator action needs a real Firebase Auth session whose uid
   is the `+9665…` phone, because `resolvedBy == request.auth.uid` is checked in
   the rules. The web build must exchange the same custom token
   (`verifyOtp` → `signInWithCustomToken`) and read `auth.currentUser.uid`, not a
   locally stored phone, when signing a verdict.
7. **Two identities.** `userPhone` (localStorage, drives what is *drawn*) and
   `auth.currentUser.uid` (drives what *lands*) must both exist. Reproducing only
   one produces either an invisible admin tab or writes that are refused.
8. **The 24-hour SLA string is a compliance artefact.** It is shown inside the
   report form and repeated in the App Store listing. Keep it verbatim.
9. **`ContentFilter` must be ported exactly**, including the proclitic stripping
   and the whole-word rule — a substring match would reject "assessment",
   "class", "passage" and "الأمريكنيك". The Dart splitter is
   `RegExp(r'[^؀-ۿa-z0-9]+')` — anything outside `U+0600`–`U+06FF`, `a`–`z`
   and `0`–`9` is a separator; port it as `/[^\u0600-\u06FFa-z0-9]+/g`.
   `normalizeArabic` is a straight port of the code-point folding table at
   `lib/data/arabic_text.dart:13-45`.
10. **`localStorage` failures** must be caught the way `SharedPreferences` failures
    are — a browser with site data blocked must still render the app with an empty
    block list, not crash.
11. **Server-side push suppression is unaffected** — `hasBlocked` reads the same
    mirrored subcollection, so as long as the web build keeps mirroring blocks to
    `users/{owner}/blocked/{blocked}`, notification suppression keeps working.
12. **Report cards render user-written text** (`details`, `contentSummary`).
    Escape it. Flutter's `Text` cannot inject markup; React's `dangerouslySetInnerHTML`
    can. Also keep the 4-line clamp on the excerpt (`-webkit-line-clamp: 4`).
13. **No optimistic UI on triage.** The current screens write first and only then
    mutate local state. Keep that ordering; a report that appears closed but was
    refused by the rules is a moderation-log lie.
14. **The verification image is up to 8 MB of raw bytes over the wire per card.**
    On mobile web that is expensive — consider lazy-loading it behind a
    "عرض الوثيقة" disclosure rather than fetching every card's document eagerly the
    way `_DocumentImage` does in its field initialiser
    (`verification_admin_page.dart:384-385`, which starts the fetch at
    construction, before the widget is even laid out).
15. **`deleteReview` is the only moderator power that must go through a callable.**
    Wire it up in the web build (`httpsCallable(getFunctions(app,'us-central1'),'deleteReview')`)
    — it exists on the server and is currently unreachable from any client.

### 10.3 What must be rebuilt differently

* **The admin "hub" as a tab.** On the web, `/admin` as a route with three cards
  is closer to the intent than a sixth item in a bottom bar. Keep the tab-visibility
  rule as a route guard (`Moderators.contains(userPhone)` → render; the rules do
  the real work).
* **Add an explicit refresh control** to the reports and verification queues; the
  only current refresh paths are a pull gesture and re-tapping a filter chip.
* **Fix the stale-card case (#16)** by updating the in-memory report's status
  after a successful write rather than only pruning under the pending filter —
  `ContentReport` should be a plain object with a mutable/derived `status` in TS.
* **Give the filter change a request generation id** so a slow page for filter A
  cannot land in filter B's list (#17).
* **Consider one shared `<ModerationMenu>` component** taking exactly the props in
  the §1.6 table; the ten call sites differ only in `kind`, `contentId`,
  `contentSummary`, `iconColor` and `onBlocked`.

### Open questions

1. **`BlockedUsers.clearInMemory()` has no production call site.** It is used only
   by `test/moderation_test.dart`. Whether sign-out is *meant* to clear the
   in-memory set (the doc comment describes it as "Drops the in-memory list on
   sign-out") could not be verified — grep across `lib/` finds no caller.
2. **`ReportedContentKind.comment`** is defined and labelled `تعليق` but no
   `ModerationMenu` passes it. Whether a comments surface was removed or never
   shipped could not be determined from the code read.
3. **`deleteReview`** is deployed and moderator-gated but has no client caller.
   Whether a UI for it exists elsewhere (Firebase console workflow?) is unknown.
4. Whether `firestore.rules` or `firestore.rules.next` is currently deployed to
   `mokawlon-2c4da` could not be verified from the repo; the two differ materially
   for this area (guest reporting, moderator deletes, block ownership).
5. The exact durations of Flutter's default `showModalBottomSheet`,
   `PopupMenuButton`, `ChoiceChip` and `RefreshIndicator` animations are framework
   defaults and are **not** set in app code, so they are not asserted above.
6. Whether `reports` documents are ever cleaned up (the App Store notes mention a
   test report still sitting in the collection, removable only from the Firebase
   console) — there is no retention job in `backend/functions/index.js` that was found.
7. `arabicRelativeTime` is used for report ages; whether the moderator queue is
   expected to show absolute timestamps anywhere could not be verified — only the
   relative form appears in the code.
