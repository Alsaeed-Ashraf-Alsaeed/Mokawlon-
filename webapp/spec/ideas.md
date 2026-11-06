# Ideas gallery and ideabooks — معرض الأفكار و دفاتر أفكاري

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter source at `mobile-app/` (build `1.2.2+24`,
`pubspec.yaml:20`) and the shared backend at the repo root. Every statement
below comes from code read in full; anything not verified is in §11 (open
questions) rather than asserted here.

The feature is one loop: contractors publish photographs of finished work onto
their own user document (`projects`), the gallery flattens every contractor's
`projects` array into one photo feed, a viewer saves photos into named,
device-local **ideabooks** (دفاتر أفكار), and a book — or a single photo — is
then turned into a project request that carries the pictures as *reference*
images. There is no `ideas` collection and no `photos` collection anywhere in
the database. `IdeaPhoto` is a **projection**, never a stored document
(`idea_model.dart:48-53`).

That is the Firebase build. The app's build for the new backend (P-16) reads the
gallery from C7, `GET /ideas`: a page of `IdeasApi.pageSize = 24` (C7's own
default), the server's `nextCursor` carried opaquely per filter shape, each item
mapped by `ideaPhotoFromApi` (`ideas_api.dart`). There the photo carries the
maker's slug (`contractorSlug`) and its own id (`portfolioId`), and no phone.

Files this area is made of:

| File | Role |
|---|---|
| `mobile-app/lib/data/models/idea_model.dart` | `IdeaPhoto`, `IdeaItem`, `Ideabook`, all the caps |
| `mobile-app/lib/data/models/comment_model.dart` | `CommentModel` — legacy profile comments (read-only, §2.28) |
| `mobile-app/lib/data/models/project.dart` | `ProjectModel` — the portfolio entry a photo is projected from |
| `mobile-app/lib/logic/ideas/ideabooks_store.dart` | `IdeabooksStore` singleton (`ChangeNotifier`), local-first shelf |
| `mobile-app/lib/data/web_services/users_firestore/ideabooks_firestore.dart` | the server mirror of the shelf |
| `mobile-app/lib/data/web_services/users_firestore/users_firestore.dart` | `paginateIdeaContractors`, `_paginate`, `getEachWorkerData` |
| `mobile-app/lib/logic/users_cubit/user_cubit.dart` | `paginateIdeas`, `emitIdeasStates`, `purgeBlockedFromLoadedLists` |
| `mobile-app/lib/logic/users_cubit/users_states.dart` | `IdeasStates` |
| `mobile-app/lib/ui/pages/idea_gallery_page.dart` | معرض الأفكار — the grid |
| `mobile-app/lib/ui/pages/idea_photo_page.dart` | full-screen photo viewer |
| `mobile-app/lib/ui/pages/ideabooks_page.dart` | دفاتر أفكاري — the shelf, plus both text dialogs |
| `mobile-app/lib/ui/pages/ideabook_page.dart` | one book |
| `mobile-app/lib/ui/widgets/ideas/idea_tile.dart` | `IdeaTile`, `IdeaSaveButton` |
| `mobile-app/lib/ui/widgets/ideas/save_to_ideabook_sheet.dart` | "احفظ في دفتر أفكار" bottom sheet |
| `mobile-app/lib/ui/widgets/home/ideas_carousel.dart` | the home feed's window onto the gallery |
| `mobile-app/lib/ui/pages/each_worker_page.dart` | contractor profile: portfolio strip + legacy comments |
| `mobile-app/lib/ui/widgets/home/rated_workers_carousel.dart` | a second consumer of `IdeaPhoto.fromContractor` |
| `mobile-app/lib/ui/widgets/profile/profile_sheets.dart` | `showAskServiceSheet` — where a book becomes a request |
| `firestore.rules` / `firestore.rules.next` | `users/{phone}/ideabooks/{bookId}` |
| `backend/functions/index.js` | `deleteAccount` purge, `onContentReportCreated` |

---

## 1. Screens and entry points

### 1.1 The five surfaces

1. **`IdeaGalleryPage`** (`idea_gallery_page.dart:39`) — "معرض الأفكار". A
   two-column photo grid over every contractor on the platform, with a search
   box, a city button, a horizontal trade rail, pull-to-refresh, infinite
   scroll and a badged shelf icon in the app bar. Takes one optional argument,
   `initialTrade` (`:43`), which opens it pre-filtered. **Open to guests.**
2. **`IdeaPhotoPage`** (`idea_photo_page.dart:29`) — one photo, full screen, on
   a black ground, pinch-to-zoom, with the contractor beneath it and the
   "اطلب عرض سعر لعمل مثل هذا" button. Takes an `IdeaPhoto` by value; it never
   re-reads it. **Open to guests** to *view*; the two actions on it are gated.
3. **`IdeabooksPage`** (`ideabooks_page.dart:23`) — "دفاتر أفكاري", the shelf: a
   two-column grid of book cards, each with a cover, a title and a count. Also
   the home of `showIdeabookTitleDialog` and `showIdeaTextPrompt`
   (`:204`, `:231`), which the book page reuses. **Open to guests.**
4. **`IdeabookPage`** (`ideabook_page.dart:30`) — one book, by `bookId`
   (a `String`, not the object — see §9.4). A vertical list of item cards, a
   `⋮` menu (rename / delete) and a bottom bar that publishes a request from
   the whole book. **Open to guests** to view; publishing is gated.
5. **`_SaveSheet`** (`save_to_ideabook_sheet.dart:35`) — a modal bottom sheet,
   not a route. Ticks the books this photo is in, and creates-and-saves in one
   tap when the shelf is empty.

Two non-route surfaces belong to the same feature:

6. **`IdeasCarousel`** (`ideas_carousel.dart:24`) — the home feed's row, first
   section under the sponsored strip (the "شوهد مؤخرًا" row that followed it was removed, owner, 3 Nov 2026).
7. **The portfolio strip on `EachWorkerPage`** (`each_worker_page.dart:1010`) —
   "الأعمال السابقة (n)", whose tiles carry the same save bookmark and open the
   same viewer.

### 1.2 Entry points

| From | Control | Destination | Code |
|---|---|---|---|
| Home tab | `SectionHeader(title: 'أفكار من أعمال المقاولين' \| 'أفكار في {trade}', subtitle: 'تصفح الأعمال المنفذة واحفظ ما يعجبك')` → the "الكل" chip | `IdeaGalleryPage()` | `home_feed.dart:150-156` |
| Home tab | tapping a carousel tile | `IdeaPhotoPage` | `ideas_carousel.dart:96-104` |
| Home tab | the carousel tile's bookmark | toggle save / `_SaveSheet` | `ideas_carousel.dart:105-119` |
| Services tab ("الخدمات") | `_GalleryBanner` — full-width accent card, title 'معرض الأفكار', subtitle 'تصفح أعمالا منفذة، احفظ ما يعجبك، واطلب مثله' | `IdeaGalleryPage()` | `browse_page.dart:132`, `:535-592` |
| Gallery app bar | badged `collections_bookmark_outlined`, tooltip 'دفاتر أفكاري' | `IdeabooksPage()` | `idea_gallery_page.dart:284-332` |
| Profile tab → "نشاطي" | `ProfileTile(title: 'دفاتر أفكاري', value: 'احفظ صور الأعمال التي تعجبك' \| '{bookCount} دفتر · {photoCount} صورة')` | `IdeabooksPage()` | `profile_page.dart:344-355`, `:700-709` |
| Shelf empty state | 'تصفح معرض الأفكار' | `IdeaGalleryPage()` | `ideabooks_page.dart:100-101`, `:60-69` |
| Book empty state | 'تصفح معرض الأفكار' | `IdeaGalleryPage()` | `ideabook_page.dart:273-282` |
| Contractor profile | portfolio tile | `IdeaPhotoPage` | `each_worker_page.dart:1069-1080` |
| Contractor profile | portfolio tile bookmark (26.r) | toggle save / `_SaveSheet` | `each_worker_page.dart:1089-1098` |
| Gallery grid tile | tap | `IdeaPhotoPage` | `idea_gallery_page.dart:182-191` |
| Photo viewer | contractor row | `EachWorkerPage` | `idea_photo_page.dart:74-104` |
| Photo viewer | "اطلب عرض سعر لعمل مثل هذا" | `showAskServiceSheet` | `idea_photo_page.dart:114-153` |
| Book page | "اطلب عروض أسعار من هذا الدفتر" | `showAskServiceSheet` | `ideabook_page.dart:147-188` |
| Shelf card | tap | `IdeabookPage(bookId:)` | `ideabooks_page.dart:49-58` |

**The profile row is not the guest's way in.** The whole "نشاطي" group on the
profile tab sits behind `_isSignedIn`; a guest reaches the shelf from the
gallery app bar or the services-tab banner. This is stated explicitly at
`profile_page.dart:337-343`.

Every push is a plain `MaterialPageRoute` wrapped in
`BlocProvider<UsersCubit>.value(value: _cubit, ...)` so the pushed page keeps
the same cubit instance and therefore the same loaded list and Firestore
cursor.

### 1.3 Design tokens used by this area

Derived from `styles/my_style.dart` and `styles/app_theme.dart`:

| Token | Value |
|---|---|
| `MyStyles.c1` / `AppTheme.tint` | `rgb(187, 222, 192)` = **#BBDEC0** |
| `MyStyles.c2` / `AppTheme.accent` | `rgb(48, 101, 67)` = **#306543** |
| `AppTheme.surface` / `card` | `#FFFFFF` |
| `AppTheme.textPrimary` | `rgba(0,0,0,0.87)` |
| `AppTheme.textSecondary` | `rgba(0,0,0,0.54)` |
| `AppTheme.textFaint` | `rgba(0,0,0,0.38)` |
| `AppTheme.border` | `#E0E0E0` (grey 300) |
| `AppTheme.divider` | `rgba(0,0,0,0.12)` |
| destructive | `#C62828` (delete menu item, delete dialog, error empty state) |
| `AppTheme.radius` | `16.r` |
| `AppTheme.outlinedCard` | white, radius `16.r`, 1px `#E0E0E0` border, no shadow |
| tile scrim | `linear-gradient(to top, #000000B3 0%, #00000000 50%)` (`idea_tile.dart:84-94`) |
| `HomeStyle.pagePaddingH` | `16.w` |
| alert toast | background `Colors.redAccent` = `#FF5252`, top, 4 s (`shared.dart:100-107`) |
| success toast | background `Colors.green` = `#4CAF50`, top, 4 s (`shared.dart:109-116`) |

Sizes carry `flutter_screenutil` suffixes against a **400 × 800** design
(`main.dart:149`). `.w` scales by `screenWidth/400`, `.h` by
`screenHeight/800`, `.r` by the smaller of the two. The whole app runs
`locale: Locale('ar')` with `supportedLocales: [Locale('ar')]`
(`main.dart:194-195`), so **the ambient direction is RTL everywhere**; the
photo viewer, the shelf, the book page and the save sheet additionally wrap
themselves in an explicit `Directionality(rtl)`, the gallery page does not.

---

## 2. User journeys

### 2.1 Cold start — the home carousel

1. `main()` runs `await Ideabooks.instance.load()` **before the first frame**
   (`main.dart:93`). It reads `SharedPreferences` key `'ideabooks'`, a
   `List<String>` of JSON-encoded books, decoding each with `Ideabook.decode`
   and skipping any that fail (`ideabooks_store.dart:77-92`). The reason it is
   awaited rather than deferred: `isSaved()` must be synchronous because every
   grid tile decides whether to draw a filled bookmark while scrolling.
2. If a phone is stored, `unawaited(Ideabooks.instance.syncFromServer(userPhone!))`
   (`main.dart:101`) — never awaited, so a slow network cannot delay frame 0.
3. `HomePage.initState` fires `usersCubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos)`
   — `minPhotos: 3` (`HomePage.initState` in `home_page.dart`; the constant `homeIdeasMinPhotos` in `user_cubit.dart`).
4. `IdeasCarousel` rebuilds on `IdeasStates` only (`buildWhen: current is IdeasStates`).
   * before any `IdeasStates` → `SkeletonCarousel(height: 170.w, itemWidth: 140.w)`;
   * `ideas.isEmpty && state.error != null` → `SectionPlaceholder('تعذر تحميل المعرض — اسحب لأسفل لإعادة المحاولة', icon: wifi_off_outlined)`;
   * `ideas.isEmpty && error == null && onAddProject == null` (customer/guest) → `'لا توجد أعمال منشورة حاليا'`;
   * `ideas.isEmpty && onAddProject != null` (signed-in contractor) →
     `'انشر صور أعمالك السابقة لتظهر هنا لكل العملاء'` with an action
     `'أضف عملا سابقا'` that opens the profile tab
     (`ideas_carousel.dart:47-71`, `home_feed.dart:158-160`);
   * otherwise a horizontal `ListView.separated`, **capped at 12 items**
     (`ideas_carousel.dart:86`) whatever the loaded list length.

The distinction between the error placeholder and the empty one is deliberate:
the section once shipped without its composite index and showed
"لا توجد أعمال منشورة حاليا", which reads as a quiet platform rather than a
refused query (`ideas_carousel.dart:48-53`).

### 2.2 Pull-to-refresh on the home tab

`_refresh` runs five paginations in `Future.wait`, including
`paginateIdeas(reset: true, minPhotos: 3)` (`home_feed.dart:83-87`). `reset:
true` bypasses the 5-minute TTL and re-reads page 1 rather than appending.

### 2.3 Opening the gallery

`IdeaGalleryPage.initState` (`idea_gallery_page.dart:96-118`):

1. `_trade = widget.initialTrade ?? _cubit.ideasTrade` — **seeded from the
   cubit, not from nothing**, because the loaded list survives the page being
   popped and chips reading "الكل" over a filtered grid would lie (`:100-105`).
2. `_city = _cubit.ideasCity ?? AllCities.cities.first` (`'الكل'`).
3. `_scroll.addListener(_onScroll)`.
4. `_cubit.paginateIdeas(trade: _trade ?? '', city: _city, keepFilters: false)`
   — stated rather than inherited, so an `initialTrade` different from what is
   loaded counts as a filter change and re-pages; when it matches, the TTL
   guard turns the call into a free re-emit (`:110-117`).

Body: `BlocBuilder<UsersCubit, UserStates>` with
`buildWhen: (_, current) => current is IdeasStates`.
* state is not `IdeasStates` → `Column[ _filters(), Expanded(SkeletonList()) ]`.
* state is `IdeasStates` → `_completed = state.completed;` and
  `_hasError = state.error != null;` are **assigned inside `build`**
  (`:234-235`), then `RefreshIndicator(color: accent, backgroundColor: white)`
  over a `CustomScrollView`:
  1. `SliverToBoxAdapter(_filters())` — search + city on one row, then the trade rail;
  2. either `SliverFillRemaining(_empty(state))` or `_grid(visible)`;
  3. `SliverToBoxAdapter(ListEndFooter(...))`;
  4. `SliverToBoxAdapter(SizedBox(height: 16.h))`.

### 2.4 Filtering by trade

The rail (`:446-473`) is `[null, if (_trade != null) _trade, ...jobs.where(job.trim() != _trade?.trim())]`
— **the selected trade is hoisted to position 1**, right after "الكل", because
with 44+ categories a chip the user has to scroll back to find is a filter they
cannot turn off (`:441-445`). Selection compares `trade?.trim() == _trade?.trim()`.

Tapping a chip calls `_applyFilters(trade: trade ?? '')` (`:153-167`), which:
1. `setState`: `_trade = trade.isEmpty ? null : trade`, `_completed = false`,
   `_hasError = false`;
2. `await _cubit.paginateIdeas(trade: _trade ?? '', city: _city, keepFilters: false)`.

Because `filterChanged` is true inside the cubit, the loaded list **and** the
Firestore cursor are both dropped (`user_cubit.dart:483-498`).

### 2.5 Filtering by city

The city button (`:397-439`) opens `showCityPicker(context, selected: _city, includeAll: true)`
— a 560.h bottom sheet titled 'اختر المدينة' with its own search field
('ابحث عن مدينة') over `AllCities.cities` with `'الكل'` pinned to the top
(`city_picker.dart:21-72`). `includeAll: true` is load-bearing: without it the
sheet has no entry that clears the filter. A `null` result (dismissed) is a
no-op; otherwise `_applyFilters(city: picked)`.

Button appearance: unfiltered → `tint@0.35` background, accent icon and the
label `'المدينة'`; filtered → accent background, white icon, and the city name
as the label.

### 2.6 Searching

The search box (`:359-395`) filters **only what has already been paged in**,
and the empty state says so. `onChanged` sets `_query` and resets
`_autoFillRounds = 0` — a new needle gets its own fetch budget (`:365-369`).
`_visible(all)` returns `all` when the trimmed query is empty, else
`all.where(photo.matchesQuery(_query))` (`:175-180`).

`IdeaPhoto.matchesQuery` (`idea_model.dart:142-153`) folds **both sides**
through `normalizeArabic` and matches a `contains` against, in order: `title`,
`note`, `contractorName`, `contractorLocation`, and each entry of `trades`.
`normalizeArabic` (`arabic_text.dart:13-45`) strips tatweel `U+0640` and every
harakat in `U+064B..U+0652` (shadda included), then folds
أ/إ/آ/ٱ→ا, ة→ه, ى→ي, ئ→ي, ؤ→و, ء→ا, and trims. Latin and digits pass through.

There is **no Firestore substring search**; this is stated as a deliberate
trade at `idea_gallery_page.dart:169-174`.

### 2.7 Paging: scroll, auto-fill, "عرض المزيد", retry

* **Scroll listener** `_onScroll` (`:130-139`) is deliberately synchronous — an
  `async` body can resume after the controller is disposed and then touch
  `.position`, which throws. It returns early if `_loadingMore || _completed ||
  _hasError` or `!_scroll.hasClients`, and otherwise fires `_loadMore()` once
  `position.pixels >= maxScrollExtent - viewportDimension` (one viewport from
  the bottom).
* **`_loadMore`** (`:141-149`) guards on `_loadingMore`, sets it true, awaits
  `_cubit.paginateIdeas()` (no arguments → `keepFilters: true`, so the cubit
  keeps its own trade/city), and clears the flag in `finally` if still mounted.
* **Auto-fill** `_autoFillIfStarved(visibleCount)` (`:81-94`) is called from
  `build`. If `visibleCount >= 7` (`_minVisibleRows`) it resets
  `_autoFillRounds` to 0 and returns. Otherwise, unless
  `_loadingMore || _completed || _hasError` or `_autoFillRounds >= 3`
  (`_maxAutoFillRounds`), it schedules a post-frame callback that re-checks
  every one of those conditions, increments `_autoFillRounds` and calls
  `_loadMore()`. This exists because the search box filters loaded pages, so a
  fetch can shrink to one or two matches on screen with nothing left to scroll.
* **Footer** `ListEndFooter` (`list_footer.dart:11`) renders, in priority order:
  * `error != null` → the message `'تعذر تحميل المزيد من الصور'` in
    `Colors.red.shade700` at 13.r, plus a `'إعادة المحاولة'` text button →
    `_loadMore`;
  * `loading` → a centred 22.r `CircularProgressIndicator`, stroke 2.4, accent;
  * `completed` → two 24.w × 1px rules at `accent@0.30` around the label
    `'لا توجد صور أخرى'` at 12.r `accent@0.75`;
  * otherwise, if `onLoadMore != null` → a `'عرض المزيد'` text button which
    **resets `_autoFillRounds = 0`** before calling `_loadMore` (`:262-265`),
    re-arming the auto-fill budget;
  * else an 8.h spacer.

### 2.8 Pull-to-refresh in the gallery

`onRefresh: _refresh` → `_cubit.paginateIdeas(reset: true)` (`:151`). Note it
passes no filters, so with `keepFilters: true` the cubit's current trade/city
are kept and only the cursor and list are dropped.

### 2.9 The empty states

`_empty(state)` (`:535-572`), first match wins:

1. `state.error != null` → `AppEmptyState(icon: wifi_off_outlined, title: 'تعذر تحميل المعرض', message: 'تحقق من اتصالك ثم أعد المحاولة.', actionLabel: 'إعادة المحاولة', onAction: _refresh, tone: error)` — the error tone repaints the disc and the button `#C62828`.
2. query non-empty → `AppEmptyState(icon: search_off, title: 'لا توجد نتائج لـ «{query}»', message: 'البحث يعمل على الصور المحمّلة — مرّر لأسفل لتحميل المزيد.')` — no action.
3. a trade or a non-'الكل' city is set → `AppEmptyState(icon: filter_alt_off_outlined, title: 'لا توجد أعمال منشورة بهذه الفلاتر', message: 'جرّب تخصصاً آخر أو أزل فلتر المدينة.', actionLabel: 'عرض الكل', onAction: () => _applyFilters(trade: '', city: 'الكل'))`.
4. otherwise → `AppEmptyState(icon: photo_library_outlined, title: 'لا توجد أعمال منشورة بعد', message: isGuestUser ? 'سيظهر هنا معرض أعمال المقاولين فور نشرها.' : 'أضف صور أعمالك السابقة من حسابي لتظهر هنا لكل العملاء.')`.

Branch 4's message keys on `isGuestUser` alone, so a signed-in **customer** is
told to add their past work (§9.14).

### 2.10 Opening a photo

`_openPhoto` pushes `IdeaPhotoPage(photo: photo)` with the cubit forwarded.
The page holds the `IdeaPhoto` **by value** and issues no read of its own.

Layout (`idea_photo_page.dart:155-176`): black `Scaffold` — the only black page
in the app, because a white ground washes out the mid-tones a construction
photo lives in (`:160-163`) — with `SafeArea` → `Column[ _topBar(),
Expanded(_viewer()), _details() ]`.

* `_topBar` — back arrow (22.r, white) → `Navigator.maybePop()`; a `Spacer`;
  `IdeaSaveButton(photoId: _photo.id, onTap: _save, size: 38.r)`;
  `ModerationMenu(kind: ideaPhoto, ...)` (§2.20); 6.w trailing gap.
* `_viewer` — `InteractiveViewer(minScale: 1, maxScale: 4)` around a
  `RemoteImage(fit: BoxFit.contain, backgroundColor: Colors.black,
  fallbackIcon: image_not_supported_outlined)` sized by a `LayoutBuilder`.
* `_details` — a white panel with a 20.r top radius:
  title (only if non-blank, `AppTheme.title`, 2 lines, ellipsis) → 4.h →
  note (only if non-blank, `AppTheme.caption`, 3 lines) → 10.h →
  contractor row → trades rail (only if `trades` non-empty) → 12.h →
  the request button.
* Contractor row: `RemoteAvatar(radius: 20.r)`, name at 14.r bold — falling
  back to the literal `'مقاول'` when blank — a 15.r accent `verified` icon when
  `contractorVerified`, the location as a caption, and on the trailing edge
  either a 16.r spinner (while `_openingProfile`) or a 13.r chevron.

### 2.11 Saving from a tile — the shelf is empty (first ever save)

1. Tap the bookmark. `_toggleSave` (`idea_gallery_page.dart:193-208`) sees
   `Ideabooks.instance.isSaved(photo.id) == false` and awaits
   `showSaveToIdeabookSheet(context, photo: photo, ownerPhone: _cubit.phone)`.
   `ownerPhone` is `''` for a guest, which the store reads as "local only".
2. `_SaveSheetState.initState` sets `_creating = Ideabooks.instance.isEmpty`
   (true) and `_title.text = Ideabook.defaultTitle` = `'أفكاري'`
   (`save_to_ideabook_sheet.dart:59-63`). So the sheet opens with **no list and
   one green button**, not an empty list plus a "create" affordance
   (`:18-21`).
3. Header: a 46.r thumbnail of the photo, `'احفظ في دفتر أفكار'` (`AppTheme.title`)
   and `'اجمع الصور التي تعجبك، ثم أرسل الدفتر كله في طلب واحد'` (caption).
4. The user edits the name (or leaves 'أفكاري') and taps
   **'أنشئ واحفظ'** → `_createAndSave`:
   * returns immediately if `_busy`;
   * if `Ideabooks.instance.isFull` → toast `'وصلت إلى الحد الأقصى 20 دفاتر'` and return;
   * `_busy = true`; `createBook(_title.text, ownerPhone:, photo: widget.photo)`, which makes the
     book already holding the photo: one write to the mirror, as the site's sheet makes it (P-20;
     until then the book was made and then saved into — two N3s on the API build, two `set()`s on
     Firestore — for one tap);
   * `setState`: `_busy = false`, `_creating = false`, `_title.text = 'أفكاري'`;
   * if the book exists: `showDoneToast('حُفظت في «{book.title}»')` then
     `Navigator.maybePop()`.
5. The bookmark on the tile behind the sheet fills without the grid being
   rebuilt by anyone, because `IdeaSaveButton` subscribes to the store directly
   (`idea_tile.dart:140-145`).

### 2.12 Saving from a tile — the shelf already has books

The sheet opens with `_creating = false` and a `ListView.separated` of book
rows, newest-touched first. Each row (`:214-278`) shows a 38.r cover (or a
tinted placeholder with `collections_bookmark_outlined`), the title at 14.r
bold, `'{count} صورة'` as a caption, and a trailing `check_circle` (accent) or
`circle_outlined` (textFaint) at 22.r. A checked row gets a `tint@0.5` fill and
a 1.4px accent border; unchecked gets a 1px `#E0E0E0` border.

Tapping a row → `_toggle(book)` (`:71-89`): guard on `_busy`, set `_busy`,
then either `remove(photo.id, book.id)` if the book already contains it, or
`save(photo, book.id)`. If `save` returns `false` (book full) →
`showAlertToast('الدفتر ممتلئ — الحد 60 صورة')`. `_busy` is cleared in a
`setState` guarded by `mounted`. **The sheet does not close on a row tap** —
one photo can go into several books in one visit.

`'دفتر جديد'` (a `TextButton.icon` with a 18.r `add`) flips `_creating = true`
and swaps the button for the name field + "أنشئ واحفظ".

### 2.13 Unsaving from a tile

A second tap on a **filled** bookmark calls
`Ideabooks.instance.removeEverywhere(photo.id, ownerPhone: _cubit.phone)` and
returns — it does not reopen the sheet to ask which book was meant. Stated at
`idea_gallery_page.dart:194-196`: "The sheet is for choosing; the tile is for
the common case." `removeEverywhere` walks `booksContaining(photoId)` and calls
`remove` on each (`ideabooks_store.dart:228-235`), so each book is committed
and mirrored separately.

The same three lines appear verbatim in the carousel
(`ideas_carousel.dart:105-119`), the photo viewer (`idea_photo_page.dart:52-65`)
and the contractor profile (`each_worker_page.dart:1037-1049`).

### 2.14 Saving from the full-screen viewer

`_save` (`idea_photo_page.dart:52-65`) differs from the tile's version in one
respect: on the unsave path it shows `showDoneToast('أُزيلت من دفاترك')`.
The save path opens the same sheet with no toast of its own (the sheet's
`'حُفظت في «...»'` covers it).

### 2.15 Saving from the contractor profile

`EachWorkerPage.setProjects` (`each_worker_page.dart:152-160`) computes
`ideaPhotos = IdeaPhoto.fromContractor(eachWorker!)` **once**, not per tile,
because `_ideaFor` is a linear scan and doing both inside `itemBuilder` would
make drawing a portfolio quadratic in its own size. `_ideaFor(project)`
(`:1028-1035`) returns `null` for a row with no `imageUrl`; such a tile renders
but has neither a tap target nor a bookmark. The bookmark is a 26.r
`IdeaSaveButton` positioned `top: 5.h, end: 5.w`.

Note the asymmetry: a **customer** account's `projects` produce no `IdeaPhoto`s
at all (`idea_model.dart:218`), so on a customer profile every portfolio tile
is unsaveable and untappable.

### 2.16 "اطلب عرض سعر لعمل مثل هذا" (from one photo)

`_requestLikeThis` (`idea_photo_page.dart:114-153`):

1. return if `_requesting`;
2. `isGuestUser` → `showAlertToast('الرجاء تسجيل الدخول لنشر طلب')`, return;
3. `_requesting = true` (disables the button and swaps its icon for a 16.r
   white spinner);
4. `me = _cubit.currentUserModel ?? await _cubit.getCurrentUserData(_cubit.phone)`;
5. `me == null` → `showAlertToast('تعذر تحميل حسابك، حاول مرة أخرى')`;
6. `!me.wasCustomer` → `showAlertToast('نشر الطلبات متاح لحسابات العملاء فقط')`
   — said plainly rather than hidden, because a contractor tapping it has a
   reasonable question (`:133-136`);
7. otherwise `showAskServiceSheet(context, cubit:, user: me,
   initialServices: photo.trades.take(3).toList(),
   initialInspiration: [photo.imageUrl],
   inspirationSource: photo.contractorName.trim().isEmpty ? null : 'أعمال {contractorName}')`;
8. `finally`: `_requesting = false` if mounted.

The request is **deliberately not addressed to this contractor** — it goes out
to everyone in the trade so the quote can be compared (`:106-113`).

### 2.17 "اطلب عروض أسعار من هذا الدفتر" (from a whole book)

`_requestFromBook` (`ideabook_page.dart:147-188`), same shape plus one extra
guard first: `book.isEmpty` → `showAlertToast('أضف صورًا إلى الدفتر أولاً')`.
(In practice unreachable from the UI — the bottom bar is `null` when the book
is empty, `:240` — but it is there.)

What is carried over:

| Sheet argument | Value | Source |
|---|---|---|
| `initialDetails` | the customer's own notes, non-empty ones only, joined with `'\n'`; `null` when there are none | `_draftDetails`, `:199-206` |
| `initialServices` | `book.trades.take(5)` — trades of the photos' contractors, most common first | `:181`, `idea_model.dart:356-368` |
| `initialInspiration` | `book.referenceImages` — item image URLs, newest first, non-empty, `take(6)` | `:183`, `idea_model.dart:374-378` |
| `inspirationSource` | `book.title` | `:184` |

`_draftDetails` is built **only** from the customer's own notes, never from the
contractors' project titles, because a description assembled out of other
people's copy reads like something the customer did not write (`:190-198`).

Inside the sheet (`profile_sheets.dart:1055-1064`) the references get their own
labelled section, `'صور مرجعية — الشكل المطلوب'`, whose hint is
`'من «{inspirationSource}» — سيراها المقاولون مع طلبك'` (or, with no source,
`'أعمال أعجبتك، سيراها المقاولون مع طلبك'`). Each reference is removable via a
12.r white `close` on a `black@0.55` disc (`:884-900`). Site photos remain a
separate section, `'صور الموقع'` — the two say opposite things and merging them
would be worse than having neither (`asked_service_model.dart:191-199`).

The bottom bar's caption (`ideabook_page.dart:353-359`) reads
`'سيُرفق أحدث {n} صور من {count} مع طلبك'` when the book holds more than 6,
otherwise `'ستُرفق {n} صور مع طلبك ليراها المقاولون'`, where
`n = book.referenceImages.length.clamp(0, 6)`.

Nothing is committed here: the sheet opens pre-filled and the customer presses
publish themselves (`:145-146`).

### 2.18 Publishing the request (the tail of 2.16/2.17)

Validation inside `_publish` (`profile_sheets.dart:724-793`), in order:
`wordCount(details) < 3` → `'لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات'`;
`ContentFilter.rejectionReason(details)` non-null → that reason;
`budgetMin > 0 && budgetMax > 0 && budgetMin > budgetMax` →
`'أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية'`; a pasted location that is not
a maps host → `'رابط الموقع يجب أن يكون رابطًا من خرائط قوقل أو خرائط آبل'`;
then a *warning* dialog `'طلب مشابه منشور بالفعل'` when the customer already
has an open request with the same text. The `AskedService` is then constructed
with `inspirationImages: inspiration` and both `images` and `inspirationImages`
truncated to `kMaxRequestImages = 6` **in the constructor**
(`asked_service_model.dart:253-263`).

### 2.19 Opening the contractor from the viewer

`_openProfile` (`idea_photo_page.dart`, by name), on both builds:
1. return if `_openingProfile`;
2. open to guests: no sign-in is asked for (the handler's comment: the tap the
   gallery exists to invite);
3. `_openingProfile = true`, then one read via
   `_cubit.loadProfile(_photo.contractorAddress)` — the address the build's store
   answers to: the slug the API served the photo with, else the phone
   (`IdeaPhoto.contractorAddress`);
4. `worker == null`, or both `worker.phone` and `worker.apiId` blank →
   `showAlertToast('لم يعد هذا الحساب متاحا')`;
5. otherwise push `EachWorkerPage(worker: worker)`;
6. any throw → `showAlertToast('تعذر فتح ملف المقاول')`;
7. `finally`: clear the flag if mounted.

The one read only happens on tap: the tile already carries name, photo and
badge, and prefetching a whole profile per tile would bill a read for every
picture scrolled past (`:67-73`).

### 2.20 Reporting or blocking a photo

`ModerationMenu(authorPhone: photo.contractorPhone, authorName:
photo.contractorName, kind: ReportedContentKind.ideaPhoto, contentId:
photo.id, contentSummary: photo.title, onBlocked: () => Navigator.maybePop())`
(`idea_photo_page.dart:200-208`).

* The menu draws nothing at all when `authorPhone.isEmpty` or the author is the
  signed-in user (`moderation_menu.dart:55`).
* Items: `'الإبلاغ عن صورة عمل'` (the label comes from
  `ReportedContentKind.ideaPhoto.label` = `'صورة عمل'`,
  `content_report_model.dart:114-115`) and `'حظر هذا الحساب'` in red.
* Report → `showReportSheet(...)` → on success `showDoneToast('تم إرسال البلاغ, سنراجعه خلال ٢٤ ساعة')`
  then an **optional** block confirmation (Apple requires the two to be
  independent, `moderation_menu.dart:117-118`).
* Block → `confirmBlock` dialog titled `'حظر {name}'`, body
  `'لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من صفحة "الحسابات المحظورة" داخل حسابي.'`,
  actions `'إلغاء'` / `'حظر'` (red). On confirm:
  `BlockedUsers.instance.block(...)`, then
  `usersCubit.purgeBlockedFromLoadedLists()` which strips the blocked author
  from `workers`, `workersByRating`, `goods`, `askedServices` **and `ideas`**
  and re-emits all five states, then `showDoneToast('تم حظر {name}')` and
  `onBlocked()` → the viewer pops. On the API build (P-22d) the purge returns at
  once, and the gallery is read again from its first page, with its filters and
  the home carousel's floor of three, once the server has taken the block
  (`BlockedUsers.serverListChanged`).

`ideaPhoto` is its own report kind, not folded into `profile`: a photo can be
objectionable on an account that is otherwise fine (`content_report_model.dart:62-71`).

### 2.21 Opening the shelf

`IdeabooksPage` (`ideabooks_page.dart:71-137`) — app bar `'دفاتر أفكاري'` with
a 22.r accent `add` action (tooltip `'دفتر جديد'`). Body is an
`AnimatedBuilder(animation: Ideabooks.instance)` over
`Ideabooks.instance.books`:

* empty → `AppEmptyState(icon: collections_bookmark_outlined, title: 'لا توجد دفاتر بعد', message: 'احفظ صور الأعمال التي تعجبك من معرض الأفكار، ثم أرسل الدفتر كله في طلب واحد.', actionLabel: 'تصفح معرض الأفكار')`;
* otherwise a `GridView.builder`, 2 columns, `mainAxisSpacing: 12.h`,
  `crossAxisSpacing: 12.w`, `childAspectRatio: 0.82`, padding
  `16.w / 12.h / 16.w / 24.h`, each card wrapped in `EntranceAnimation(index,
  horizontal: false)`.

`_BookCard` — a `PressableCard(scale: 0.97)` over a column of: a flexible cover
(`ClipRRect` radius 14.r; when `coverUrl` is empty a `tint@0.5` block with a
30.r accent `collections_bookmark_outlined`), 6.h, the title at 13.r bold one
line, and `book.isEmpty ? 'فارغ' : '{count} صورة'` as a caption.

### 2.22 Creating a book from the shelf

`_create` (`:39-47`): if `Ideabooks.instance.isFull` →
`showAlertToast('وصلت إلى الحد الأقصى 20 دفاتر')` and return. Otherwise
`showIdeabookTitleDialog(context)` → an RTL `AlertDialog` titled `'دفتر جديد'`,
hint `'مثلا: تشطيب الدور الأرضي'`, initial text `'أفكاري'`, `maxLength: 60`,
single line, autofocus, actions `'إلغاء'` (pops `null`) and `'حفظ'` (pops the
raw text). `null` → no-op. Otherwise
`Ideabooks.instance.createBook(title, ownerPhone: _cubit.phone)`.

An empty field is **not refused** — `Ideabook.cleanTitle('')` returns
`'أفكاري'`, so a person who taps حفظ on an untouched field gets a book instead
of an error (`idea_model.dart:434-445`).

### 2.23 Inside a book

`IdeabookPage.build` (`ideabook_page.dart:208-245`) is an
`AnimatedBuilder(animation: Ideabooks.instance)` that re-resolves
`_book = Ideabooks.instance.bookById(widget.bookId)` on **every** rebuild.

* `book == null` → a scaffold titled `'دفتر أفكار'` with
  `AppEmptyState(icon: auto_delete_outlined, title: 'لم يعد هذا الدفتر موجودا')`.
  This is the guard against the book being deleted from under the page — by the
  delete action here or by a sync (`:217-220`).
* otherwise: app bar titled `book.title` with a `⋮` `PopupMenuButton`
  (`'إعادة تسمية'`, `'حذف الدفتر'` in `#C62828`), body, and
  `bottomNavigationBar: book.isEmpty ? null : _requestBar(book)`.

Body when empty: `AppEmptyState(icon: photo_library_outlined, title: 'الدفتر فارغ', message: 'احفظ فيه صور الأعمال التي تعجبك من معرض الأفكار.', actionLabel: 'تصفح معرض الأفكار')`.

Body otherwise: `ListView.separated` (12.h separators, padding
`16.w / 12.h / 16.w / 24.h`) of `EntranceAnimation` → `_ItemCard`
(`:367-488`): an outlined card, 8.r padding, holding a 92.r square `IdeaTile`
with `showAttribution: false` and **no** bookmark (inside a book every photo is
saved by definition, and the control that belongs there is "remove" —
`idea_tile.dart:31-33`), then a column with the title (or `'عمل سابق'` when
blank), a verified tick + contractor name line, and the note box; then a
trailing `IconButton(close, 18.r, textFaint, tooltip: 'إزالة من الدفتر')`.

### 2.24 Editing a note

Tapping the note box → `_editNote` → `showIdeaTextPrompt(title: 'ملاحظتك على الصورة', hint: 'مثلا: مثل هذا لكن رخام أفتح', initial: item.note, maxLength: 200, maxLines: 3)`.
`null` (dismissed) is a no-op. Otherwise
`Ideabooks.instance.setNote(item.id, book.id, note, ownerPhone:)`, which cleans
the note and **returns without writing if the cleaned value equals the current
one** (`ideabooks_store.dart:246-249`).

Empty note → the box shows `edit_note_outlined` and the placeholder
`'أضف ملاحظة — ما الذي أعجبك هنا؟'` in `textFaint` at 11.5.r. Non-empty → a
`sticky_note_2_outlined` icon and the note in `textPrimary`, 2 lines, ellipsis.

`maxLines: 3` also means the dialog's `onSubmitted` is `null` — only a
single-line field gets a submit action (`ideabooks_page.dart:303-305`).

### 2.25 Removing one item

Tapping the `×` → `Ideabooks.instance.remove(item.id, book.id, ownerPhone:)`.
No confirmation. `remove` compares the length before and after and **returns
without committing** if nothing was removed (`ideabooks_store.dart:220-223`).
The list rebuilds through the store's `notifyListeners`; when the last item
goes, the bottom bar disappears and the empty state takes over.

### 2.26 Renaming and deleting a book

* **Rename** → `showIdeabookTitleDialog(context, initial: book.title)`, whose
  title becomes `'إعادة تسمية الدفتر'` (`ideabooks_page.dart:210`), then
  `renameBook`. `renameBook` cleans the title and **no-ops if unchanged**
  (`ideabooks_store.dart:164-166`).
* **Delete** → an RTL `AlertDialog`, title `'حذف «{book.title}»؟'` (16.r bold
  accent), content `'سيُحذف الدفتر و{book.count} صورة محفوظة فيه. لا يمكن التراجع.'`
  (14.r, right-aligned), actions `'إلغاء'` → `false` and `'حذف'` in `#C62828` →
  `true`. Only `true` proceeds. Then `deleteBook(...)` followed by
  `navigator.maybePop()` — the `NavigatorState` is captured **before** the
  await (`ideabook_page.dart:95`).

### 2.27 Signing in on a new device

`OtpPage`, after a successful verification and before navigating home, runs
`unawaited(Ideabooks.instance.syncFromServer(widget.phone))`
(`otp_page.dart:363`). Not awaited: a slow network must not sit between
tapping "تأكيد" and reaching home; the merge is id-keyed and last-edit-wins, so
a sync landing after the user has started browsing cannot undo anything
(`:354-357`). Without this line, books would be missing until the app was
restarted, which reads as the books having been lost (`:350-353`).

### 2.28 Comments on a contractor profile — legacy, read-only

`CommentModel` (`comment_model.dart:3-29`) has exactly four string fields:
`body`, `date`, `commenterName`, `commenterImageUrl`. They live in the
**`comments` array on the contractor's user document**, not in a subcollection.

* Read: `EachWorkerPage.setComments` maps `eachWorker!.comments` through
  `CommentModel.fromJson` and sorts **`b.date.compareTo(a.date)`** — newest
  first (`each_worker_page.dart:303-308`).
* Rendered inside the reviews card: heading `'التقييمات ({eachWorker.reviewCount + comments.length})'`,
  then `ReviewCriteriaSummary`, then `reviews.take(6)`, then
  `comments.take(6)` as `_commentTile`s (`:690-722`).
* `_commentTile` (`:953-1006`): a `Colors.grey.shade50` card, radius 12.r,
  padding 11.r, with a 14.r `person_outline`, the commenter name at 13.r bold,
  the date **truncated to its first 10 characters** when it is at least that
  long (so `2026-08-20 10:00:00.000` renders as `2026-08-20`) at 10.r
  `textFaint`, then the body at 13.r, right-aligned, forced RTL.
* `commenterImageUrl` is parsed and **never drawn**.
* **There is no way to write one.** `UsersFirestore.addCommentToWorker`
  (`users_firestore.dart:451-455`, an `arrayUnion` on `comments`) has no
  callers, and the cubit method that used to call it was deleted — see the
  tombstone comment at `user_cubit.dart:1784-1787`: "It had no call sites, and
  the review it was a half of now carries the text itself."
* They are kept and shown because deleting somebody's account of a job because
  the schema changed under them is data loss, not a migration (`:717-719`).

### 2.29 Signing out

`_signOut` (`profile_page.dart:829-855`) unbinds push, calls `Session.signOut()`,
removes the `'phone'` preference, nulls the in-memory `userPhone`, sets
`isGuestUser = false` and calls `restartApp(context)` (a Phoenix rebirth).
It does **not** touch `Ideabooks`. `IdeabooksStore.clearInMemory()` has no
production call site at all (only tests), and `Phoenix.rebirth` does not re-run
`main()`, so the shelf simply stays in memory and on disk across a sign-out and
belongs to the *device* (`ideabooks_store.dart:252-262`). This is documented as
intentional: clearing them would mean signing out silently destroys work the
server may never have seen.

---

## 3. State model

### 3.1 `IdeasStates` — the gallery's bloc state

`users_states.dart:175-194`:

```dart
class IdeasStates extends UserStates with PaginationErrorState {
  IdeasStates(this.ideas, this.completed, {this.error, this.trade, this.city});
  final List<IdeaPhoto> ideas;   // the cubit's live list, by reference
  final bool completed;          // no further page exists
  final String? error;           // null on a real end-of-data
  final String? trade;           // slice the list represents
  final String? city;
}
```

`error` exists because `completed == true` used to mean both "nothing more to
load" and "the fetch blew up", so an offline page looked identical to the end
of the list (`users_states.dart:139-146`). It carries a `FirebaseException.code`
(`permission-denied`, `unavailable`, `unauthenticated`, `failed-precondition`, …)
or `error.toString()` otherwise (`user_cubit.dart:176-181`).

It is a **separate state class from `WorkersStates`** even though both are fed
by a query over `users`, because the two are on screen at the same time
whenever the home feed is, and sharing would have them overwrite each other's
`completed` flag (`users_states.dart:168-174`).

There is **no `IdeasLoading` state**. "Loading" is expressed two ways: the
absence of any `IdeasStates` yet (the gallery shows `SkeletonList`, the
carousel shows `SkeletonCarousel`), and the page-local `_loadingMore` boolean.

### 3.2 Cubit-owned fields

| Field | Meaning | Code |
|---|---|---|
| `List<IdeaPhoto> ideas` | the accumulated feed, mutated in place | `user_cubit.dart:411` |
| `String? ideasTrade` | trade filter, `null` = all | `:414` |
| `String? ideasCity` | city filter, `null` or `'الكل'` = everywhere | `:417` |
| `Map<String, DateTime> _loadedAt` | freshness per cache key | `:94` |
| `Map<String, bool> _completedByKey` | exhaustion per cache key | `:95` |
| `Map<String, Completer<void>> _inFlight` | mutual exclusion per list **family** | `:119` |

Constants, by name in `user_cubit.dart`: `cacheTtl = 5 minutes`, `_ideasKey = 'ideas'`,
`_ideasMaxRoundsPerCall = 5`, `homeIdeasMinPhotos = 3`; and the page,
`UsersFirestore.pageSize = 15` (`users_firestore.dart`) on the Firebase build,
`IdeasApi.pageSize = 24` on the build for the new backend (C7's default, `ideas_api.dart`).

Cache key: `'ideas|{trade ?? "all"}|{city ?? "all"}'` (`:451-452`, `:479`).
The in-flight guard is keyed on the **family** `'ideas'`, not the cache key,
because every filter appends into one shared list; keyed by filter it could not
see a filter flip landing while page 2 of the old filter was in flight
(`:112-118`).

### 3.3 `paginateIdeas` — the full transition table

Signature (`user_cubit.dart:463-469`):
`paginateIdeas({String? trade, String? city, bool reset = false, bool keepFilters = true, int minPhotos = 1})`.

1. **Resolve the wanted filters** (`:473-477`)
   * `wantedTrade = (keepFilters && trade == null) ? ideasTrade : _tradeOrNull(trade)`
   * `wantedCity  = (keepFilters && city  == null) ? ideasCity  : _cityOrNull(city)`
   * `_tradeOrNull` maps `''`/blank → `null` (`:585-588`).
   * `_cityOrNull` maps `null`, blank **and `'الكل'`** → `null`, so the
     sentinel and "no filter" are one key and one query (`:456-462`).
2. `key = 'ideas|{filterKey}'`.
3. `await _awaitInFlight('ideas')` — a `while` loop, not a single await,
   because two callers can be parked on the same completer and the first one
   released may start a fresh load (`:141-146`).
4. `filterChanged = wantedTrade != ideasTrade || wantedCity != ideasCity`.
5. `wantsFirstPage = reset || filterChanged || ideas.isEmpty`.
6. **TTL short-circuit** (`:486-492`): if `wantsFirstPage && !filterChanged &&
   !reset && _isFresh(key)` → `emit(IdeasStates(ideas, _completedFor(key),
   trade:, city:))` and return. **No query is issued.** `_isFresh` is
   `now - loadedAt < 5 min`.
7. If `wantsFirstPage` → `ideas = <IdeaPhoto>[]` (a new list, so the old
   `IdeasStates` keeps the old one).
8. `ideasTrade = wantedTrade; ideasCity = wantedCity;`
9. `_runGuarded('ideas', body)` — registers a completer for the duration and
   removes/completes it in `finally` (`:148-156`).
10. Inside the body:
    * `seen = ideas.map(id).toSet()` — dedupe across pages, because a cursor
      cannot rule out a contractor coming back twice when documents are being
      written underneath it (`:507-510`);
    * `shortfall = minPhotos - (wantsFirstPage ? 0 : ideas.length)`;
      `wanted = shortfall < 1 ? 1 : shortfall` — **never below one**, or a
      "load more" on a full list would fetch nothing and the gallery would stop
      scrolling (`:525-527`);
    * loop `round` from 0 while `round < 5 && added < wanted`:
      - `page = usersFirestore.paginateIdeaContractors(reset: isFirstRound,
        service: wantedTrade, location: wantedCity)`; `isFirstRound = false`
        after the first;
      - for each doc: `UserModel.fromJson(doc.data())`; `continue` if
        `BlockedUsers.instance.contains(contractor.phone)`; then for each
        `IdeaPhoto.fromContractor(contractor)`, `continue` if `!seen.add(id)`,
        else append to `ideas` and `added++`;
      - **after** consuming the rows, `if (page.exhausted) { completed = true;
        break; }` — checked after, so the last page's contents are never
        dropped on the way out (`:550-555`);
    * `_markLoaded(key, completed: completed)` then
      `emit(IdeasStates(ideas, completed, trade:, city:))`.
11. On throw: log, **`_loadedAt.remove(key)`** so a failure is not cached and
    the retry row really hits the network, then
    `emit(IdeasStates(ideas, true, error: _describeError(e), trade:, city:))`
    — note `completed: true` on the error path (`:561-567`).

The five-round loop is load-bearing here more than anywhere else in the app:
most accounts have an empty `projects` array, so a full page of 15 contractors
can contribute **zero** photos, and without the loop the gallery would open
empty and unscrollable with no way to reach the page that has the pictures
(`:421-430`).

`emitIdeasStates()` (`:576-583`) re-emits the in-memory list with no query at
all; it is called from `purgeBlockedFromLoadedLists`.

### 3.4 Gallery page state (`_IdeaGalleryPageState`)

| Field | Purpose |
|---|---|
| `_scroll`, `_search` | controllers, both disposed in `dispose` |
| `String _query` | live search needle |
| `String? _trade` | `null` = all |
| `String _city` | `'الكل'` = all |
| `bool _loadingMore` | a page is in flight from this page |
| `bool _completed`, `bool _hasError` | **mirrors of the cubit's terminal flags, assigned inside `build`** so the scroll listener stops re-requesting an exhausted or failed list — a billed read per tick otherwise (`:59-66`, `:234-235`) |
| `int _autoFillRounds` | auto-fetches spent on the current shortfall, capped at 3 |

### 3.5 `IdeabooksStore` — the shelf

A `ChangeNotifier` **singleton**, not a cubit, because the gallery, the viewer,
the contractor profile and the request sheet all consult it and some of them
from widgets with no provider in scope (`ideabooks_store.dart:24-26`).
Addressed either as `ideabooksStore` or `Ideabooks.instance` (`:317-323`).

Internal state: `List<Ideabook> _books`, `Set<String> _savedIds`,
`SharedPreferences? _prefs`, `static Random _random`.

| Member | Behaviour |
|---|---|
| `books` | unmodifiable view, newest-touched first |
| `isEmpty`, `bookCount` | over `_books` |
| `photoCount` | `_savedIds.length` — **distinct photos**, so one photo in two books counts once |
| `isFull` | `_books.length >= 20` |
| `isSaved(String?)` | **synchronous** set lookup, null-tolerant |
| `booksContaining(id)` | which books hold it — puts the ticks on the save sheet |
| `bookById(id)` | linear scan, `null` when gone |
| `load()` | reads prefs, decodes, `_reindex()`. Never throws (`:88-91`) |
| `syncFromServer(ownerPhone)` | see §3.6 |
| `createBook(title, ownerPhone:, photo:)` | `null` if `isFull`; else new id (`mintApiId()` on the API build, `_newId()` on Firebase), `cleanTitle`, `createdAt = updatedAt = DateTime.now().toString()`, holding `photo` as its one item when given (P-20: «أنشئ واحفظ» is one write), **inserted at index 0**, `_commit` |
| `renameBook(id, title, ownerPhone:)` | no-op if missing or unchanged |
| `deleteBook(id, ownerPhone:)` | removes locally → `_reindex` → `_persist` → `notifyListeners` → **then** remote delete in a try/catch |
| `save(photo, bookId, ownerPhone:)` | `false` if book missing; **`true` if already present (idempotent)**; `false` if `book.isFull`; else insert at index 0 with `savedAt = DateTime.now().toString()` and `_commit` |
| `remove(photoId, bookId, ownerPhone:)` | no-op if book missing or nothing removed |
| `removeEverywhere(photoId, ownerPhone:)` | sequential `remove` over `booksContaining` |
| `setNote(photoId, bookId, note, ownerPhone:)` | no-op if missing or unchanged; `cleanNote` first |
| `clearInMemory()` | clears `_books` and `_savedIds`, notifies, **does not persist** — no production callers |

`_commit(book, ownerPhone:)` is the single write path and its order is fixed:
`book.updatedAt = _stampAfter(_newestStamp(book))` (now, or a millisecond after the
shelf's newest stamp, the book's own included, whichever is later: a book can carry
the server's stamp, and a phone whose clock is behind would otherwise stamp the next
edit before the last one; and an edit is the shelf's most recent touch, so it is
stamped after every book's, P-25 — a book made under a millisecond before otherwise
kept the top of the sheet) → on the
API build `book.pending = true` → `_sort()` → `_reindex()` → `await _persist()` →
`notifyListeners()` → **then**, only if `ownerPhone` is non-empty, `_send(book)`:
`_remote.save(...)`, its failure swallowed. "The bookmark fills immediately and the
save survives a failed mirror" — on the API build the book stays `pending` and is
sent again at the next sync. Where the server answers with its stamp (N3), the copy
takes it and is no longer pending, unless it was edited again meanwhile. An id the
server says another account holds (`IdeabookIdTaken`: a guest shelf two accounts on
one handset both inherited) is minted afresh once and sent again.

`_sort()` orders by `Ideabook.timeOf(updatedAt)`, newest first — the stamp parsed,
because the API's stamps (ISO-8601) and the phone's (`DateTime.now().toString()`)
do not order as strings. `_reindex()` rebuilds `_savedIds` from every item of every
book. `_persist()` writes `_books.map(encode)` (each with its `pending` mark) to the
prefs key `'ideabooks'`. A new book's id is made on the device, once, for its whole
life — offline or as a guest too: on the API build `mintApiId()` (a v4 uuid,
`saved_remote.dart`), the id the server keeps; on Firebase `_newId()` =
`millisecondsSinceEpoch.toRadixString(36) + Random().nextInt(1<<20).toRadixString(36)`.

### 3.6 `syncFromServer` — the merge rule

`IdeabooksStore.syncFromServer(ownerPhone, {force})`. Returns immediately if
`ownerPhone` is empty. Unless `force`, it pulls at most once per sync window; then,
pulled or not, it sends every book still `pending` under an id of the API's (an
edit whose N3 failed would otherwise wait for the book's next edit).

The pull (`_remote.pull`, handed every local book's id and stamp: `IdeabooksApi` on
the API build — N1 for the shelf, N2 for each book new or newer than this device's
copy — and `IdeabooksFirestore` on Firebase), then, in order:

* migrated: a book still held under its Firestore id takes the id the ETL gave it
  (`pull.migrated`, by each book's `legacyKey`); edited here after the server's copy,
  it is marked pending; when its migrated copy is already here, the two are one
  book, the newer kept;
* minted: on the API build, once the server has said which old id every one of its
  books came from (`pull.mayMint`), a book the server never had (a guest's) takes a
  fresh `mintApiId()` and is marked pending; until then nothing about it is sent;
* then per remote book: not present locally → append; present → replaced **only if
  its `timeOf(updatedAt)` is after the local copy's**, keeping the local
  `createdAt` where the API serves none.

If nothing changed it returns without persisting or notifying. Otherwise
`_sort()`, `_reindex()`, `_persist()`, `notifyListeners()`.

A book present only locally is always kept — it may not have been mirrored yet.
Last-edit-wins differs from `SavedIdStore`, which unions sets and can never
remove anything: a book is *edited*, so "keep whatever is local" would undo a
rename made on another device on every sync. The comparison is over the stamps
parsed (`Ideabook.timeOf`), not as strings: until P-18 it was a string compare over
`DateTime.now().toString()` values, which the API's ISO-8601 stamps do not share.

### 3.7 `IdeaPhoto` identity

`id` = `IdeaPhoto.idFor(imageUrl)` (`idea_model.dart:110-118`), which is the
**last path segment of the Firebase Storage download URL, percent-decoded** —
so `.../o/images%2Ft2_abc.webp?alt=media&token=…` yields `t2_abc.webp`. Any `/`
left over is stripped, because the id is used as a map key and a Firestore
document id may not contain one. A URL with no `/o/` falls back to
`'u' + hashCode.toUnsigned(32).toRadixString(36)` — deterministic, and never
starting with `-` because a leading minus in an id reads as a typo (`:457-459`).

Keyed on the stored object rather than on contractor+timestamp so that two
projects published in the same millisecond — which a double-tap produces — do
not collide (`:100-106`).

### 3.8 Local widget state elsewhere

* `_IdeaPhotoPageState`: `_openingProfile`, `_requesting` — each disables its
  own control and swaps an icon for a spinner.
* `_IdeabookPageState`: `_requesting`.
* `_SaveSheetState`: `_title` controller, `_creating` (forced true while the
  shelf is empty), `_busy`.
* `_IdeaTextPromptState`: owns its `TextEditingController` and disposes it in
  its own `dispose` — see §9.10.

---

## 4. Firestore reads and writes

### 4.1 Read — the gallery feed

`UsersFirestore.paginateIdeaContractors` (`users_firestore.dart:298-323`):

```
collection('users')
  .where('wasCustomer', isEqualTo: false)
  [.where('services', arrayContains: <trade>)]      // only when trade != null
  [.where('location',  isEqualTo:     <city>)]      // only when city  != null
  .orderBy('date', descending: true)
  .limit(15)
  [.startAfterDocument(lastDoc)]                    // when a cursor exists
```

* **Cursor key**: `'ideas|{service}|{location}'` — `null` interpolates as the
  literal `"null"`, so the unfiltered feed's key is `'ideas|null|null'`. Each
  filter combination owns its own `_QueryCursor`, and none is shared with the
  contractors directory's `'workers|date|{service}|{location}'`
  (`users_firestore.dart:110-126`, `:301-303`).
* **Cursor object**: `_QueryCursor { DocumentSnapshot? lastDoc; bool exhausted; }`
  (`:20-30`). `_paginate` (`:129-160`) resets it when asked, returns
  `QueryPage.end` **without issuing a query** when `exhausted`, sets
  `exhausted = true` on an empty page, and otherwise stores `docs.last` and sets
  `exhausted = docs.length < 15` — a short page proves the end, so the caller
  can mark the list complete now rather than after one more round trip
  (`:33-45`).
* **No `count()` aggregation** anywhere in this path, deliberately (`:124-128`).
* Whole user documents are read to get at one array field. Firestore bills per
  document, not per field, and one document yields several photos, which makes
  this the *least* expensive feed in the app per item shown (`:283-291`).

**Indexes** (`firestore.indexes.json`, collection `users`, all
`queryScope: COLLECTION`):

| Fields | Serves |
|---|---|
| `wasCustomer ASC, date DESC, __name__ DESC` | no filter |
| `services CONTAINS, wasCustomer ASC, date DESC, __name__ DESC` | trade only |
| `wasCustomer ASC, location ASC, date DESC, __name__ DESC` | city only |
| `services CONTAINS, location ASC, wasCustomer ASC, date DESC, __name__ DESC` | trade + city |

These are the **same** indexes `paginateAllWorkers` uses; reusing them is why
this feed needed no new index, and a missing composite index has already taken
a whole tab of this app down for every user (`users_firestore.dart:316-322`).

### 4.2 Read — one contractor, on tap

`getEachWorkerData(phone)` (`users_firestore.dart:415-424`):
`collection('users').doc(phone).get()`. **Throws `StateError` when the document
does not exist** (`:420-422`).

### 4.3 Read — the shelf mirror

`IdeabooksFirestore.fetchAll(ownerPhone)` (`ideabooks_firestore.dart:33-42`):

```
collection('users').doc(ownerPhone).collection('ideabooks')
  .limit(20)
  .get()
```

No `orderBy`, no `where`, no cursor — so ordering is Firestore's default
`__name__` ascending. Each doc becomes
`Ideabook.fromJson({...doc.data(), 'id': doc.id})` — **the document id wins over
any stored `id` field** — and books whose id resolves empty are dropped.
Returns `const []` immediately when `ownerPhone` is empty.

### 4.4 Write — a book

`IdeabooksFirestore.save` (`:50-56`):
`collection('users').doc(ownerPhone).collection('ideabooks').doc(book.id).set(book.toJson())`
— a **whole-document `set`, not a merge and not a field update**, because every
mutation the UI offers (save, unsave, note, rename) changes the `items` array
and Firestore cannot edit one array element in place (`:44-49`). No-ops if
either `ownerPhone` or `book.id` is empty.

Document shape (`idea_model.dart:396-402`):

```json
{
  "id": "m7k3x1a9f",
  "title": "تشطيب الدور الأرضي",
  "createdAt": "2026-09-01 10:12:33.123456",
  "updatedAt": "2026-09-02 14:07:12.987654",
  "items": [
    {
      "photo": {
        "imageUrl": "https://firebasestorage.googleapis.com/v0/b/…/o/images%2Ft2_abc.webp?alt=media&token=…",
        "title": "مطبخ",
        "note": "تشطيب كامل",
        "contractorPhone": "+9665…",
        "contractorName": "مقاول",
        "contractorImageUrl": "",
        "contractorLocation": "الرياض",
        "contractorVerified": false,
        "trades": ["نجار", "مبلط"],
        "date": "2026-08-20 10:00:00.000"
      },
      "note": "مثل هذا لكن رخام أفتح",
      "savedAt": "2026-09-02 14:07:12.900000"
    }
  ]
}
```

All timestamps are `DateTime.now().toString()` strings, not Firestore
`Timestamp`s.

The photo is stored **by value**. That is the whole difference between a
shortlist and a mood board: a contractor deleting a project must not silently
empty the customer's book. The cost is that a contractor who *renames* a
project does not update a copy already saved, which is the right way round
(`idea_model.dart:260-268`).

### 4.5 Write — deleting a book

`IdeabooksFirestore.delete` (`:58-64`):
`…/ideabooks/{bookId}.delete()`. No-ops on an empty phone or id.

### 4.6 Reads and writes this area causes elsewhere

| Action | Path | Shape |
|---|---|---|
| Contractor publishes a project (the *source* of every gallery photo) | `users/{phone}` | `update({'projects': FieldValue.arrayUnion([{name, date, comment, imageUrl}])})` — `users_firestore.dart:611-615` |
| Report a photo | `reports` (top level) | `add(ContentReport.toJson())` with `kind: 'ideaPhoto'`, `contentId: photo.id`, `contentSummary: photo.title` — `moderation_firestore.dart:49-52` |
| Block the photo's author | `users/{ownerPhone}/blocked/{blockedPhone}` | `set({phone, createdAt: ISO8601})` — `moderation_firestore.dart:57-67` |
| Publish a request from a book/photo | `users/{customerPhone}/askedServices/{date}` | carries `inspirationImages: [...]` (≤6) |
| Legacy comment (no live writer) | `users/{workerPhone}` | `update({'comments': arrayUnion([...])})` — `users_firestore.dart:451-455`, **unreferenced** |

### 4.7 Pagination cursors, summarised

There is exactly one cursor in this area, `'ideas|{service}|{location}'`, held
in `UsersFirestore._cursors` — i.e. **on the data layer instance, not in the
state**. It is reset only when `paginateIdeas` computes `wantsFirstPage` and
passes `reset: true` down. It is *not* reset when the gallery page is disposed,
which is why the list and its position survive a pop.

The shelf has **no cursor at all**: `fetchAll` is a single capped `get()`.

---

## 5. Cloud Function calls

**This area calls no Cloud Function directly.** Every read and write above is a
direct Firestore operation. Four functions touch it indirectly:

1. **`deleteAccount`** (`onCall`, `backend/functions/index.js:2267`). The client wrapper
   `FunctionsApi.deleteAccount()` (`functions_api.dart:32-44`) calls it with
   **no arguments** — "there is no 'delete somebody else's account' parameter to
   get wrong" — a 2-minute timeout, and loops up to **25 rounds** until the
   response is `{done: true}`, throwing `StateError` otherwise. Response shape:
   `{done: bool, deleted: int}`. `'ideabooks'` is item 8 of
   `ACCOUNT_SUBCOLLECTIONS` (`index.js:2164-2176`), so deleting an account
   purges the server mirror of the shelf 300 documents at a time under a 45 s
   budget. **The local `SharedPreferences` copy is untouched by this** — see
   §9.16.
2. **`onContentReportCreated`** (`onDocumentCreated 'reports/{reportId}'`,
   `index.js:1404`). Fires when a photo is reported. Pushes to every moderator
   with title `'بلاغ جديد'` and body
   `'{REASON_LABEL} — {contentSummary truncated to 90 chars + "..."}'`, falling
   back to `'{REASON_LABEL} — صورة عمل'` when the summary is empty
   (`KIND_LABELS.ideaPhoto = 'صورة عمل'`, `index.js:98`). Data payload carries
   `type: 'contentReport'`, `targetType: 'report'`, `targetId: reportId`.
3. **`onAskedServiceCreated`** (`index.js:1160`) — fires on the request
   published from a book or a photo, fanning it out to contractors in the
   matching trades.
4. **`onReviewWritten`** (`index.js:1702`) — writes `ratingScore`, which the
   top-rated carousel (a second consumer of `IdeaPhoto.fromContractor`) orders
   on. Not otherwise part of this area.

Failure handling on the client for (1) is the retry loop plus the caller's
try/catch → `showAlertToast('تعذر حذف الحساب, برجاء المحاولة مرة أخرى')`.
(2)–(4) are fire-and-forget triggers with no client-visible failure path.

---

## 6. Validation rules and error states

### 6.1 Caps and cleaners

| Rule | Value | Enforced at | Behaviour on breach |
|---|---|---|---|
| Photos per book | `kMaxIdeabookItems = 60` | `idea_model.dart:19`; `Ideabook.isFull`; `store.save`; `firestore.rules:402` (`isBoundedList('items', 60)`) | `save` returns `false` → sheet toasts |
| Books per account | `kMaxIdeabooks = 20` | `idea_model.dart:25`; `store.isFull`; `fetchAll(...).limit(20)` | `createBook` returns `null`; callers toast |
| Book title length | `kMaxIdeabookTitleLength = 60` | `idea_model.dart`; `TextField maxLength`; `cleanTitle` (`cutText`); `firestore.rules` (`isString('title', 60)`) | silently truncated, between characters |
| Note length | `kMaxIdeaNoteLength = 200` | `idea_model.dart`; `TextField maxLength`; `cleanNote` (`cutText`) | silently truncated, between characters |
| References into a request | `kMaxIdeaReferenceImages = 6` | `idea_model.dart:37`; `referenceImages.take(6)`; `AskedService` constructor; rules cap `inspirationImages` at 6 | silently truncated, and the bottom bar says so |
| `createdAt` / `updatedAt` | ≤ 40 chars | `firestore.rules:400-401` | write refused |
| Document field count | `< 60` | `firestore.rules:73-75` (`sizeOk`) | write refused |

`Ideabook.cleanTitle(raw)` (`idea_model.dart`): `trim()`, collapse `\s+` to a
single space, `''` → `'أفكاري'`, then `cutText(…, 60)`.
`Ideabook.cleanNote(raw)`: same trim/collapse, then `cutText(…, 200)`.
`cutText` (`data/text_cut.dart`, P-19) keeps at most that many UTF-16 units — what
`String.length` and the rules' `size()` count — at a boundary between characters
(grapheme clusters), leaving the character across the cap out whole. Until P-19 it
was `substring(0, n)`, which could keep half of an emoji (stored as «�») or split a
flag or a letter from its marks.
An empty note is legal.

### 6.2 Every Arabic string this area shows

**Gallery**

| Where | Exact text |
|---|---|
| App bar title | `معرض الأفكار` |
| Shelf icon tooltip | `دفاتر أفكاري` |
| Search hint | `ابحث في الصور المعروضة` |
| City button, unfiltered | `المدينة` |
| First chip | `الكل` |
| Footer error | `تعذر تحميل المزيد من الصور` |
| Footer retry | `إعادة المحاولة` |
| Footer end | `لا توجد صور أخرى` |
| Footer more | `عرض المزيد` |
| Empty (error) | `تعذر تحميل المعرض` / `تحقق من اتصالك ثم أعد المحاولة.` / `إعادة المحاولة` |
| Empty (search) | `لا توجد نتائج لـ «{query}»` / `البحث يعمل على الصور المحمّلة — مرّر لأسفل لتحميل المزيد.` |
| Empty (filters) | `لا توجد أعمال منشورة بهذه الفلاتر` / `جرّب تخصصاً آخر أو أزل فلتر المدينة.` / `عرض الكل` |
| Empty (nothing at all), guest | `لا توجد أعمال منشورة بعد` / `سيظهر هنا معرض أعمال المقاولين فور نشرها.` |
| Empty (nothing at all), signed in | `لا توجد أعمال منشورة بعد` / `أضف صور أعمالك السابقة من حسابي لتظهر هنا لكل العملاء.` |

**Photo viewer**

| Where | Exact text |
|---|---|
| Contractor name fallback | `مقاول` |
| Primary button | `اطلب عرض سعر لعمل مثل هذا` |
| Guest, profile | `الرجاء تسجيل الدخول لعرض ملف المقاول` |
| Missing account | `لم يعد هذا الحساب متاحا` |
| Profile read failed | `تعذر فتح ملف المقاول` |
| Guest, request | `الرجاء تسجيل الدخول لنشر طلب` |
| Own account unreadable | `تعذر تحميل حسابك، حاول مرة أخرى` |
| Contractor tapping request | `نشر الطلبات متاح لحسابات العملاء فقط` |
| Unsaved | `أُزيلت من دفاترك` |
| Save button a11y label | `محفوظ في دفتر أفكار` / `حفظ في دفتر أفكار` |
| Moderation menu | `الإبلاغ عن صورة عمل` / `حظر هذا الحساب` / tooltip `خيارات` |

**Save sheet**

| Where | Exact text |
|---|---|
| Title | `احفظ في دفتر أفكار` |
| Subtitle | `اجمع الصور التي تعجبك، ثم أرسل الدفتر كله في طلب واحد` |
| Per-row count | `{n} صورة` |
| New book button | `دفتر جديد` |
| Name field hint | `اسم الدفتر — مثلا: تشطيب الدور الأرضي` |
| Create button | `أنشئ واحفظ` |
| Book full | `الدفتر ممتلئ — الحد 60 صورة` |
| Shelf full | `وصلت إلى الحد الأقصى 20 دفاتر` |
| Success | `حُفظت في «{title}»` |

**Shelf**

| Where | Exact text |
|---|---|
| App bar title | `دفاتر أفكاري` |
| Add tooltip | `دفتر جديد` |
| Empty | `لا توجد دفاتر بعد` / `احفظ صور الأعمال التي تعجبك من معرض الأفكار، ثم أرسل الدفتر كله في طلب واحد.` / `تصفح معرض الأفكار` |
| Card subtitle | `فارغ` or `{n} صورة` |
| Shelf full toast | `وصلت إلى الحد الأقصى 20 دفاتر` |
| Create dialog | title `دفتر جديد`, hint `مثلا: تشطيب الدور الأرضي`, initial `أفكاري`, buttons `إلغاء` / `حفظ` |
| Rename dialog | title `إعادة تسمية الدفتر` (same hint and buttons) |

**Book page**

| Where | Exact text |
|---|---|
| App bar (deleted) | `دفتر أفكار` + `لم يعد هذا الدفتر موجودا` |
| Menu | `إعادة تسمية` / `حذف الدفتر` |
| Empty | `الدفتر فارغ` / `احفظ فيه صور الأعمال التي تعجبك من معرض الأفكار.` / `تصفح معرض الأفكار` |
| Item title fallback | `عمل سابق` |
| Note placeholder | `أضف ملاحظة — ما الذي أعجبك هنا؟` |
| Note dialog | title `ملاحظتك على الصورة`, hint `مثلا: مثل هذا لكن رخام أفتح` |
| Remove tooltip | `إزالة من الدفتر` |
| Delete dialog | `حذف «{title}»؟` / `سيُحذف الدفتر و{n} صورة محفوظة فيه. لا يمكن التراجع.` / `إلغاء` / `حذف` |
| Bottom bar | `اطلب عروض أسعار من هذا الدفتر` |
| Bottom caption (>6) | `سيُرفق أحدث {n} صور من {count} مع طلبك` |
| Bottom caption (≤6) | `ستُرفق {n} صور مع طلبك ليراها المقاولون` |
| Empty-book guard | `أضف صورًا إلى الدفتر أولاً` |

**Home / services entry points**

| Where | Exact text |
|---|---|
| Section header | `أفكار من أعمال المقاولين` or `أفكار في {trade}` |
| Section subtitle | `تصفح الأعمال المنفذة واحفظ ما يعجبك` |
| See-more chip | `الكل` |
| Carousel error | `تعذر تحميل المعرض — اسحب لأسفل لإعادة المحاولة` |
| Carousel empty (viewer) | `لا توجد أعمال منشورة حاليا` |
| Carousel empty (contractor) | `انشر صور أعمالك السابقة لتظهر هنا لكل العملاء` + `أضف عملا سابقا` |
| Services banner | `معرض الأفكار` / `تصفح أعمالا منفذة، احفظ ما يعجبك، واطلب مثله` |
| Profile row | `دفاتر أفكاري` / `احفظ صور الأعمال التي تعجبك` or `{books} دفتر · {photos} صورة` |

### 6.3 What is *not* validated

* A book title may be any characters; there is **no `ContentFilter` pass** on
  titles or notes (unlike request details and project names, which do run
  `ContentFilter.rejectionReason`). Titles and notes are device-local by
  default and only become public if the account is mirrored — and even then
  only the owner's own subtree.
* A note is never required.
* Nothing validates that `imageUrl` is a Firebase URL; `idFor` degrades to a
  hash instead.

---

## 7. Animations and transitions

All durations and curves come from `styles/motion.dart`:
`fast = 140 ms`, `medium = 260 ms`, `slow = 340 ms`, `deliberate = 520 ms`,
`shimmer = 1250 ms`, `stagger = 55 ms`, `maxStaggerIndex = 6`;
`enter = Curves.easeOutCubic`, `exit = Curves.easeInCubic`,
`emphasized = Cubic(0.2, 0, 0, 1)`, `pop = Curves.easeOutBack`.

As CSS `cubic-bezier()`, taken from the Flutter SDK's own constants
(`packages/flutter/lib/src/animation/curves.dart:1568`, `:1673`, `:1727`):
`easeOutCubic = cubic-bezier(0.215, 0.61, 0.355, 1)`,
`easeInCubic  = cubic-bezier(0.55, 0.055, 0.675, 0.19)`,
`easeOutBack  = cubic-bezier(0.175, 0.885, 0.32, 1.275)`,
`emphasized   = cubic-bezier(0.2, 0, 0, 1)`.

**Every one of them degrades to a static frame** when
`MediaQuery.disableAnimationsOf(context)` is true (`motion.dart:54-55`).

| # | Trigger | Property | Duration | Curve | Code |
|---|---|---|---|---|---|
| 1 | A grid/list/carousel item is first built | opacity 0→1 **and** translate: vertical lists Y `14 → 0` px, carousels X `−18 → 0` px (RTL) | `260 + 55 × clamp(index, 0, 6)` ms, i.e. 260/315/370/425/480/535/**590 ms** and 590 for every later item | `Interval(delay/total, 1, easeOutCubic)` | `animations.dart:20-65` |
| 2 | Press down on a tile, book card, banner or see-more chip | `scale → 0.97` (tiles/books), `0.98` (services banner), `0.94` (see-more) **and** `opacity → 0.92` | 140 ms each | `easeOutCubic` (scale); default linear for opacity | `animations.dart:89-119` |
| 3 | Bookmark flips saved/unsaved | `AnimatedSwitcher` with `ScaleTransition` on the new icon (`bookmark` ↔ `bookmark_border`) | 140 ms | default (`Curves.linear` in/out of the switcher) | `idea_tile.dart:186-196` |
| 4 | A `RemoteImage` decodes a frame asynchronously | cross-fade skeleton → image | 260 ms | `switchInCurve: easeOutCubic` | `remote_image.dart:234-256` |
| 5 | Image placeholder while loading | shimmer sweep across a `tint@0.45` block: a `white@0.65` band with stops `t−0.3 / t / t+0.3` where `t = clock×2 − 1`, travelling `Alignment(1,−0.3) → (−1, 0.3)` under RTL | 1250 ms, `repeat()` | linear | `animations.dart:176-261` |
| 6 | An `AppEmptyState` appears | disc scale + opacity 0→1 (opacity clamped, because `easeOutBack` overshoots past 1 and >1 asserts) | 520 ms | `easeOutBack` | `empty_state.dart:134-159` |
| 7 | …its title / message / action | fade + Y `12 → 0` px, staggered | `520 + 60`, `520 + 110`, `520 + 160` ms with `Interval(delay/total, 1, easeOutCubic)` | `easeOutCubic` | `empty_state.dart:61-111`, `animations.dart:369-406` |
| 8 | Pushing any of these pages (**Android only**) | incoming X `−40 → 0` px + opacity `0 → 1`; outgoing X `0 → −24` px + opacity `1 → 0.65` (RTL; signs flip in LTR) | 340 ms in, 260 ms back | `Cubic(0.2, 0, 0, 1)` forward, `easeInCubic` reverse | `motion.dart:73-171` |
| 9 | Same push on **iOS** | untouched `CupertinoPageTransitionsBuilder` — deliberately, because it is what provides the edge-swipe back gesture | platform | platform | `motion.dart:154-158` |
| 10 | The save sheet / city picker opening | Flutter's stock `showModalBottomSheet` transition | Flutter default | Flutter default | `save_to_ideabook_sheet.dart:27-33` |
| 11 | Sheet lifted clear of the keyboard | `Padding(bottom: MediaQuery.viewInsets.bottom)` — reactive, not animated by us | — | — | `save_to_ideabook_sheet.dart:132-135` |
| 12 | Reduced motion | items 1, 2, 3(partly), 4, 5, 6, 7, 8 all return their static child | 0 | — | `animations.dart:37`, `:99`, `:228`, `:351`, `:383`; `motion.dart:100-102` |

`InteractiveViewer` in the photo viewer is a gesture, not a timed animation:
`minScale: 1`, `maxScale: 4`, no `boundaryMargin` override
(`idea_photo_page.dart:218-235`).

`RefreshIndicator` on the gallery uses `color: AppTheme.accent`,
`backgroundColor: Colors.white`.

---

## 8. Authorisation

### 8.1 Who can see what

| Surface | Guest | Signed-in customer | Signed-in contractor |
|---|---|---|---|
| Gallery grid, filters, search | ✅ | ✅ | ✅ |
| Photo viewer, zoom | ✅ | ✅ | ✅ |
| Save / unsave, all books | ✅ (device-local only) | ✅ (+ mirrored) | ✅ (+ mirrored) |
| Shelf and book pages | ✅ | ✅ | ✅ |
| Report / block a photo | ✅ (reporter phone recorded as `''`) | ✅ | ✅ |
| Open the contractor's profile from the viewer | ❌ toast | ✅ | ✅ |
| "اطلب عرض سعر لعمل مثل هذا" / "اطلب عروض أسعار من هذا الدفتر" | ❌ toast | ✅ | ❌ toast (`نشر الطلبات متاح لحسابات العملاء فقط`) |
| Profile-tab shortcut to the shelf | ❌ (whole "نشاطي" group hidden) | ✅ | ✅ |
| Contribute photos to the gallery | ❌ | ❌ (`wasCustomer == true` contributes nothing) | ✅ via "أعمالي و مشاريعي السابقة" |

Guest browsing is a deliberate product decision, restated in three places:
`idea_gallery_page.dart:36-38`, `ideabooks_page.dart:19-22`,
`ideabooks_store.dart:16-22` — "the book is what gives them a reason to sign
in".

### 8.2 What the database enforces

**Deployed rules** (`firebase.json` → `firestore.rules`), block at `:395-405`:

```
match /ideabooks/{bookId} {
  allow read: if true;
  allow create, update: if sizeOk()
                        && isString('title', 60)
                        && isString('createdAt', 40)
                        && isString('updatedAt', 40)
                        && isBoundedList('items', 60);
  allow delete: if true;
}
```

`sizeOk()` = fewer than 60 top-level fields (`:73-75`); `isString(f, n)` and
`isBoundedList(f, n)` both pass when the field is **absent**, so partial writes
are legal (`:77-81`, `:222-226`).

**Anyone can read anyone's ideabooks, and under the currently deployed rules
anyone can write or delete them.** That is not an oversight — the header of the
block says so (`:390-394`): without Firebase Auth no rule could tell one caller
from another, and nothing personal beyond photos already public under
`storage.rules` is stored.

**The staged rules** (`firestore.rules.next:580-590`) close it:

```
allow create, update: if isOwner(phone) && sizeOk() && …same shape checks…
allow delete: if isOwner(phone);
```

with `isOwner(phone) = signedIn() && request.auth.uid == phone`
(`rules.next:111-113`). `verifyOtp` mints custom tokens whose **uid is the
phone number** (`session.dart:14-19`), so `request.auth.uid == {phone}` in the
path is exactly "this is my own subtree". `read` stays `true`.

The rules cannot look **inside** `items`, so the cap that holds is the size one;
`Ideabook.fromJson` is what drops malformed elements on the way back out
(`idea_model.dart:409-416`).

**The gallery's own reads** need nothing: `match /users/{phone} { allow read: if
true; }` (`firestore.rules:283-284`) — the directory is public because browsing
contractors is the point of the app and happens before anyone signs in.

Rules coverage lives in `backend/rules-tests/rules.test.js:152-208`: a book is
accepted, an empty book is accepted, edit and delete round-trip, **61 items is
refused**, a 61-character title is refused, a non-list `items` is refused, and
anyone may read one.

### 8.3 Client-side gates, restated

* `isGuestUser` (a global in `main.dart:36`) gates the profile push and both
  request buttons.
* `me.wasCustomer` gates publishing a request.
* `ModerationMenu` hides itself when `authorPhone == userPhone`
  (`moderation_menu.dart:51`, `:55`), so you cannot report or block your own
  photo.
* `BlockedUsers.instance.contains(phone)` filters contractors out of every page
  as it is mapped (`paginateIdeas`) and `purgeBlockedFromLoadedLists()` strips
  them from lists already in memory. On the API build neither finds anything —
  no photo there carries a phone — so C7 leaves them out for a caller who signs
  the request, and the gallery is read again when the list moves (P-22d).
* `ownerPhone` for every store call is `_cubit.phone`, which reads
  `Session.phone` (the Firebase uid) first and only falls back to the stored
  preference (`user_cubit.dart:72-78`) — so a session that expired mirrors to
  nothing rather than to the wrong subtree.

---

## 9. Edge cases, races and guards

1. **Duplicate photos across pages.** A cursor cannot rule out a contractor
   coming back twice while documents are written underneath it, so
   `paginateIdeas` keeps a `seen` set of photo ids seeded from the list already
   loaded (`user_cubit.dart:507-510`). Within one portfolio, `fromContractor`
   dedupes the same way — the same photo twice is a duplicate publish, not two
   pieces of work (`idea_model.dart:232-236`).
2. **A page of contractors that yields zero photos.** Handled by the ≤5-round
   loop. A platform that genuinely has two photos on it costs those five pages
   and then stops; `minPhotos` is a floor on the list the caller ends up with,
   not a promise (`user_cubit.dart:519-524`).
3. **Filter flip while a page is in flight.** The in-flight guard is keyed on
   the family `'ideas'`, so the new call waits; keyed by filter, the old
   response would have `addAll`ed into the freshly-cleared list and rendered
   under the new filter's label (`user_cubit.dart:112-118`).
4. **A book deleted from under `IdeabookPage`.** The page holds a `bookId`
   string and re-resolves the object on every rebuild; `null` renders
   `'لم يعد هذا الدفتر موجودا'` instead of crashing on `book.title`
   (`ideabook_page.dart:50`, `:217-230`).
5. **The save sheet reorders itself under the user's finger.** `_commit` stamps
   the book after every book on the shelf (`_stampAfter`, P-25) and calls
   `_sort()`, and the sheet is an `AnimatedBuilder` on the store — so ticking the
   third book moves it to the top of the list mid-interaction. Intentional for the
   *next* visit ("Most recently touched first — a book you just saved into
   should be the one at the top of the save sheet next time", the store's own
   comment on `_sort`); surprising in the current one.
6. **A failed mirror.** `_commit` persists and notifies *before* mirroring, and
   swallows the remote error — the save survives. `deleteBook` deletes locally
   first and swallows too. The consequence: a delete whose remote leg failed is
   **resurrected by the next `syncFromServer`**, because the merge only ever
   adds remote-only books (`:112-118`).
7. **A book deleted on another device stays on this one.** The merge keeps every
   book present only locally (it may not have been mirrored yet), so a pull never
   removes one. (Until P-18 the pull also returned early on an empty remote list.)
8. **Clock skew still decides merges between devices.** Stamps are compared
   parsed (`Ideabook.timeOf`), and an edit is stamped no earlier than a millisecond
   after the shelf's newest stamp, the book's own included (`_stampAfter`,
   `_newestStamp`; P-25), so a phone behind the server cannot undo its own edit;
   but a device whose clock runs ahead wins every merge. And since P-25, on the
   Firebase build, whose stamps are device clocks that nothing re-stamps, one book
   stamped far ahead by a wrong clock lifts every later edit on the whole shelf:
   the order stays right, but newer-wins across devices then follows the count of
   edits rather than real time. The API build re-stamps every send with the
   server's clock, so a lifted stamp lives only while it is pending.
9. **`fetchAll` has no `orderBy`.** With more than 20 books server-side, which
   20 you get is `__name__` order — effectively arbitrary. Unreachable through
   the UI because `createBook` caps at 20 locally, but reachable across devices.
10. **The dialog controller lifecycle.** `_IdeaTextPrompt` owns its
    `TextEditingController` in its own `State`. The obvious alternative —
    creating one at the call site and hanging `.whenComplete(dispose)` off
    `showDialog` — **crashes**: that future completes the instant
    `Navigator.pop` runs, while the route is still playing its exit transition
    and the `TextField` is still mounted and listening, so the disposal trips
    `'_dependents.isEmpty': is not true` and takes the screen down. Verified on
    device, not reasoned about (`ideabooks_page.dart:217-230`). Regression
    tests: `test/idea_dialogs_test.dart` — every one of them ends in
    `pumpAndSettle` past the exit transition.
11. **`_onScroll` must stay synchronous.** An `async` body can resume after the
    controller is disposed and then touch `.position`, which throws
    (`idea_gallery_page.dart:128-130`).
12. **The terminal-flag mirrors are assigned in `build`.** `_completed` and
    `_hasError` are set from the state during `build` (`:234-235`) and read by
    `_onScroll` and `_autoFillIfStarved`. Without them the scroll listener
    would re-request an exhausted or failed list on every tick — a billed read
    each (`:61-66`).
13. **Auto-fill runaway.** Capped at 3 rounds per shortfall, re-armed by
    changing the query or tapping "عرض المزيد", so a search with no match
    anywhere cannot walk the whole `users` collection unattended (`:74-94`).
14. **Empty-state branch 4 keys on `isGuestUser`, not on the account type.** A
    signed-in *customer* who reaches an entirely empty gallery is told
    `'أضف صور أعمالك السابقة من حسابي لتظهر هنا لكل العملاء.'`, which is advice
    they cannot act on (`idea_gallery_page.dart:565-571`).
15. **A missing contractor is "no longer available", on both builds.** The
    viewer asks `loadProfile`, whose store answers a missing contractor with
    null: Firebase's `fetchProfile` catches the `StateError` `getEachWorkerData`
    raises for an absent document, and the API's answers C2's 404 with null
    (`users_firestore.dart`, `contractors_api.dart`, each `fetchProfile`). So
    the viewer shows `'لم يعد هذا الحساب متاحا'`, and `'تعذر فتح ملف المقاول'`
    only for any other failure. Until P-16 the viewer read `getEachWorkerData`
    directly, so an absent document threw and drew the second sentence.
16. **`deleteAccount` does not clear the device.** It purges
    `users/{phone}/ideabooks` server-side but nothing clears
    `SharedPreferences['ideabooks']` or `IdeabooksStore._books`, and the
    post-delete `restartApp` does not re-run `main()`. The shelf survives
    account deletion on that device.
17. **Sign-out keeps the shelf.** Same mechanism — see §2.29. Deliberate.
18. **A guest's books are never mirrored** (`ownerPhone == ''` short-circuits
    both `_commit` and `deleteBook`), so signing in later mirrors them only on
    the *next* mutation of each book — `syncFromServer` pulls, it never pushes.
19. **Blocking from the viewer pops the page**, and the feed behind it is
    already purged, so the photo cannot still be there when the pop lands
    (`idea_photo_page.dart:190-207`).
20. **`_busy` / `_requesting` / `_openingProfile`** each guard exactly one
    control against a double tap, and each is cleared under a `mounted` check.
21. **`save` is idempotent** and returns `true` when the photo is already in the
    book, so a double tap on a sheet row cannot produce two entries
    (`ideabooks_store.dart:200`).
22. **`removeEverywhere` is sequential**, one `_commit` (and one Firestore
    write) per book the photo was in. For a photo in five books that is five
    document writes.
23. **A partially-written book heals itself.** `Ideabook.fromJson` drops items
    whose `photo.imageUrl` is empty on read, so the next save writes a clean
    document (`idea_model.dart:411-416`). `Ideabook.decode` returns `null`
    rather than throwing on unparseable prefs, so one bad book does not cost
    the others (`:421-432`).
24. **`isSaved` is a set lookup, not a walk.** `_savedIds` exists so a tile does
    not scan every item of every book on every scroll frame (`:37-39`).
25. **`_createAndSave` collapses `_creating` even when `createBook` returned
    `null`.** Only reachable if the shelf became full between the guard at the
    top of the method and the call, but in that window the sheet would show a
    "دفتر جديد" button over an empty list.

---

## 10. Web conversion notes

### 10.1 What has no browser equivalent

| Flutter thing | Problem | What to do in Next.js |
|---|---|---|
| `SharedPreferences` (`'ideabooks'`, a `List<String>` of JSON) | no such API | `localStorage` under one key holding a JSON array of the same encoded strings, or `idb-keyval`. The shape must stay `Ideabook.toJson()` so a future Flutter-web build and the React build agree. **Note `localStorage` is synchronous, which actually makes the `isSaved()` design easier, not harder.** |
| `ChangeNotifier` singleton read from widgets with no provider | — | a Zustand/Jotai store, or React context + `useSyncExternalStore`. The synchronous-read requirement is real: the bookmark state must be available during render, not after an effect. |
| `flutter_bloc` `BlocBuilder(buildWhen: current is IdeasStates)` | — | one hook (`useIdeasFeed`) returning `{photos, completed, error, trade, city}`; the `buildWhen` is just "only re-render on ideas changes", i.e. a selector. |
| `InteractiveViewer` pinch-zoom | no direct equivalent | `react-zoom-pan-pinch` (min 1, max 4) or CSS `touch-action: pinch-zoom` on a wrapper; desktop needs wheel-zoom and drag-pan, which the phone app never had to offer. |
| `RemoteImage` resolution ladder | derives sibling URLs (`_s`, `_m`) from the full-size Storage URL by string surgery on the `/o/…` segment and only when the object id starts with `t2_` (`image_variants.dart:179-209`) | **Port `ImageVariants.urlFor` verbatim.** Do *not* put these through `next/image`'s optimiser — the ladder already exists in Storage and the tokenless derived URLs rely on `storage.rules` granting `allow read: if true` on `images/` (`image_variants.dart:53-76`). Pick the rung from `devicePixelRatio × CSS box`, exactly as `bestFor(boxW, boxH)` does: `small` covers ≤240, `medium` ≤480, else full. |
| Progressive preview (rung below painted under the full size) | — | two stacked `<img>`s, the lower one `filter: blur(…)`, or a `<picture>`; the phone app's reason (the smaller rung is already on disk from the grid) holds in a browser HTTP cache too. |
| `cached_network_image` disk cache | — | browser HTTP cache; make sure Storage responses carry a usable `Cache-Control`. |
| `flutter_screenutil` (400 × 800 design) | every size in this spec is phone-relative | Do **not** port the scale factor. Re-express as a fixed mobile layout plus real breakpoints: the 2-column grid should become 2/3/4/5 columns; the 170.w carousel becomes a scroll-snap row. |
| `showModalBottomSheet` | — | a bottom sheet on mobile widths, a centred dialog on desktop. Keep the "keyboard inset" behaviour only on mobile (`visualViewport` API); on desktop it is meaningless. |
| `PopupMenuButton` (⋮) | — | any menu primitive; keep `'إعادة تسمية'` / `'حذف الدفتر'` and the red delete. |
| Toasts (`showToast`, top, 4 s, red/green) | — | a toast library pinned top-centre, `#FF5252` for alerts and `#4CAF50` for success, 4000 ms, RTL text. |
| `Semantics(button: true, label:)` on the bookmark | — | `<button aria-pressed>` with `aria-label` `'محفوظ في دفتر أفكار'` / `'حفظ في دفتر أفكار'`. This is currently the only accessibility annotation in this whole area. |
| `RefreshIndicator` (pull to refresh) | not a browser gesture on desktop | keep pull-to-refresh on touch, add an explicit refresh control on desktop. |
| Android/iOS page transitions (§7.8/7.9) | — | route transitions are optional on the web; if kept, the RTL slide direction must be honoured. |
| `PressableCard` (`:active` scale + opacity) | — | CSS `:active { transform: scale(.97); opacity: .92; transition: 140ms cubic-bezier(0.215, 0.61, 0.355, 1) }`. |
| `EntranceAnimation` stagger | — | CSS keyframes with `animation-delay: calc(min(index, 6) * 55ms)`, `animation-duration: 260ms`, `cubic-bezier(0.215, 0.61, 0.355, 1)`, plus a `@media (prefers-reduced-motion: reduce)` branch that disables all of §7. |
| Shimmer | — | a CSS gradient sweep, 1250 ms linear infinite, direction reversed for RTL. |

### 10.2 What must be rebuilt differently

1. **Direction.** The whole app is `Locale('ar')` with an implicit RTL
   `Directionality`. On the web that is `<html dir="rtl" lang="ar">`, and every
   `PositionedDirectional(start:/end:)` in this area becomes
   `inset-inline-start` / `inset-inline-end`. Note the several comments saying
   "Not reversed: RTL already lays this out from the right" — a horizontal
   `ListView` in RTL starts at the right edge; a browser flex row with
   `dir="rtl"` does the same, so the carousels and the trade rail need **no**
   `flex-direction: row-reverse`.
2. **Auth.** The app has custom-token auth whose **uid is the phone number**.
   Firebase Auth works in the browser, but `verifyOtp` and the WhatsApp OTP
   path have to be reachable from the web origin, and the deployed domain must
   be added to Firebase Auth's authorised domains. Until then `ownerPhone` is
   `''` and every book is local-only — which the store already supports, so the
   gallery and the shelf are shippable on day one without auth.
3. **Firestore reads are unchanged.** The web SDK does the same
   `where`/`orderBy`/`limit`/`startAfter`. Port `_QueryCursor` as a
   module-scope `Map<string, {lastDoc, exhausted}>` keyed by
   `` `ideas|${service}|${location}` ``. **The cursor must not live in React
   state** — the phone app keeps it on the data-layer singleton precisely so
   that popping the gallery does not lose the position, and a `useState` cursor
   would be dropped on unmount.
4. **The 5-minute TTL cache and the in-flight completer map** are the app's
   main defence against read costs. Port both; they map cleanly onto
   TanStack Query (`staleTime: 5 * 60 * 1000`, dedupe by key) — but note the
   family-wide mutual exclusion (§3.2), which TanStack does *not* give you for
   free: two different filter keys must not fetch concurrently, because both
   append into one array.
5. **The multi-round page loop.** Do not replace it with a single fetch. A page
   of 15 contractors can yield 0 photos, and dropping the loop reproduces the
   bug it was written for.
6. **Firestore Storage CORS.** The gallery is entirely `<img src>` against
   `firebasestorage.googleapis.com`. `<img>` needs no CORS, but any canvas
   work, `crossOrigin` attribute, or `fetch` of an image does — configure a CORS
   rule for the deployed origin before adding either.
7. **The `id` derivation is URL string surgery** (`idFor`, §3.7). Port it
   character-for-character, including the `%2F` split, the `/`-stripping and
   the `'u' + unsigned32 base36` fallback — otherwise saved books from the phone
   will not recognise the same photo, since the id is the join key between a
   book item and a gallery tile.
8. **`hashCode`.** The fallback id uses Dart's `String.hashCode`, which is
   **not** portable — a JS implementation will produce different ids for
   non-Firebase URLs. In practice production has none (`idea_model.dart:106-109`),
   but if any exist their bookmarks will desync between platforms.
9. **Deep links.** The Flutter app has no URL router at all for this area — the
   gallery, a photo, the shelf and a book are all pushed with inline
   `MaterialPageRoute` builders. The web build gets real URLs for free, and
   should use them: `/ideas`, `/ideas?trade=…&city=…&q=…`, `/ideabooks`,
   `/ideabooks/{bookId}`. A photo has **no stable server-side address** — it is
   a projection, addressable only as `{contractorPhone}` + `{photoId}` — so
   `/ideas/{contractorPhone}/{photoId}` would need a document read of that one
   contractor and a scan of `fromContractor(...)` to rebuild the projection.
   That is a new code path the phone app does not have.
10. **SSR.** The grid is a fine candidate for server rendering (public data, no
    auth), but the bookmark state is device-local, so tiles must render
    unbookmarked on the server and hydrate from `localStorage`. Expect and
    suppress the hydration mismatch on the bookmark only, or render the
    bookmark after mount.
11. **Desktop layout of the photo viewer.** A black full-bleed column with the
    detail panel pinned to the bottom is a phone layout. On desktop, a
    two-column split (image left/right, details in a sidebar) is the obvious
    rework; keep the black ground for the image pane — the comment at
    `idea_photo_page.dart:160-163` explains why it is not decorative.
12. **The legacy comments block (§2.28)** must be ported read-only. Do not add
    a write path: the array lives on someone else's user document, and the
    reviews subcollection replaced it.
13. **Rules.** If the web build ships before `firestore.rules.next`, anyone can
    overwrite anyone's ideabooks. That is already true on mobile, but a browser
    console makes it trivially exploitable. Deploying `.next` should be a
    prerequisite for the web launch, and it requires auth to be working first
    (`isOwner` needs `request.auth.uid`).
14. **`_autoFillIfStarved` calls a fetch from inside `build`** via a post-frame
    callback. In React that is an effect keyed on the visible count — with the
    same three guards (`loading`, `completed`, `error`) and the same 3-round
    budget, or it becomes an infinite render/fetch loop.

### 10.3 What ports unchanged

* Every constant: 60 items, 20 books, 60-char titles, 200-char notes, 6
  references, 15 per page, 5 rounds, 3 home photos, 12 carousel items, 5-minute
  TTL, 7 minimum visible rows, 3 auto-fill rounds.
* `normalizeArabic` — a pure rune fold, trivially portable, and required for
  search parity.
* `cleanTitle` / `cleanNote`, `Ideabook.trades` (count-descending),
  `referenceImages`, `contractorPhones`, `coverUrl` (= `items[0]`).
* The `_commit` ordering (persist → notify → mirror) and the last-edit-wins
  merge.
* Every Arabic string in §6.2.

---

## 11. Open questions

1. **`IdeaPhoto.matchesTrade` and `matchesCity` have no production callers.**
   Both are covered by `test/ideabooks_test.dart:156-193`, but the gallery
   filters on the server (`where('services', arrayContains:)` /
   `where('location', isEqualTo:)`) and never calls them. Whether they are dead
   code or an intentional API for a future client-side filter is not stated
   anywhere I read.
2. **`IdeaItem.savedAt` is written and read but never displayed.** Nothing in
   the four pages renders it; item order comes from array position.
3. **`IdeaPhoto.contractorImageUrl` is only used in the photo viewer's
   contractor row.** Tiles do not draw an avatar. Whether that is intended for
   the web layout is a design decision, not something the code answers.
4. **`CommentModel.commenterImageUrl`** is parsed and never rendered
   (`each_worker_page.dart:953-1006` draws a generic `person_outline` instead).
   I did not find a build in which it was drawn.
5. **Whether `firestore.rules.next` is deployed.** `firebase.json` points at
   `firestore.rules` (the permissive one). Which file is live in the
   `mokawlon-2c4da` project is not answerable from the repository.
6. **Storage `Cache-Control` on the image ladder.** I read
   `image_variants.dart` and `storage.rules` but did not read the upload path's
   metadata, so I cannot state what caching headers the derived URLs serve with.
7. **Exact `showModalBottomSheet` / `AlertDialog` transition durations.** These
   are Flutter framework defaults, not values this repository sets; I did not
   read the framework to pin them.
8. **Whether the gallery grid's `childAspectRatio: 0.80` was tuned against
   real photo aspect ratios.** The comment says uploads are cropped to fill and
   a masonry layout would need every image decoded before the first row could
   lay out (`idea_gallery_page.dart:510-514`); on the web, masonry via CSS
   columns *is* cheap, so this constraint may not carry over — but changing it
   changes the look, and that is a product call.
