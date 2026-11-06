# المفضلة / الطلبات المحفوظة — saved contractors, saved requests, saved listings

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

Reverse-engineered from the Flutter app at `/Users/elsaid/me/Mokawlon-/mobile-app`,
the Cloud Functions at `/Users/elsaid/me/Mokawlon-/functions`, and the rules at the
repo root. Every statement below was read out of the Dart / JS / rules source.
Anything not verified in code is in §11, not asserted above it.

Primary sources, read in full:

- `lib/logic/favourites/saved_contractors.dart` (207 lines) — `SavedIdStore` and the three singletons
- `lib/logic/favourites/bid_defaults.dart` (109) — the fourth store in this folder (see §1.6)
- `lib/data/web_services/users_firestore/favourites_firestore.dart` (62) — the Firestore mirror
- `lib/ui/pages/saved_contractors_page.dart` (185) — المفضلة
- `lib/ui/pages/saved_requests_page.dart` (174) — الطلبات المحفوظة
- `lib/ui/widgets/request/save_contractor_button.dart` (78)
- `lib/ui/widgets/request/save_request_button.dart` (86)
- `lib/ui/widgets/request/save_good_button.dart` (79)
- `lib/ui/widgets/contractor_card.dart` (259) — the row المفضلة renders
- `lib/ui/widgets/project_card.dart` (335) — the card الطلبات المحفوظة renders
- `lib/ui/widgets/empty_state.dart` (160), `lib/ui/widgets/home/animations.dart` (406)
- `lib/styles/motion.dart` (203), `lib/styles/app_theme.dart` (199), `lib/styles/my_style.dart` (21)
- `lib/logic/moderation/blocked_users.dart` (140) — the sibling store, and the filter both pages apply
- `test/saved_contractors_test.dart`, `test/saved_goods_test.dart` — the behavioural contract

Read in part: `lib/main.dart`, `lib/ui/pages/profile_page.dart`,
`lib/data/web_services/users_firestore/users_firestore.dart`,
`lib/logic/users_cubit/user_cubit.dart`,
`lib/data/web_services/users_firestore/session.dart`,
`lib/data/web_services/functions_api.dart`,
`lib/data/models/asked_service_model.dart`, `lib/data/models/company_model.dart`,
`lib/ui/pages/each_worker_page.dart`, `lib/ui/pages/full_asked_service_page.dart`,
`lib/ui/pages/otp_page.dart`, `lib/ui/widgets/good_card.dart`,
`lib/ui/widgets/home/rated_workers_carousel.dart`,
`lib/ui/widgets/profile/profile_shell.dart`, `backend/functions/index.js`,
`firestore.rules`, `firestore.rules.next`, `firestore.indexes.json`,
`backend/rules-tests/rules.test.js`, `backend/rules-tests/auth-rules.test.js`.

---

## 0. The one-paragraph model

There is **one generic class**, `SavedIdStore`, instantiated **three times** as
module-level singletons. Each instance is a `Set<String>` of opaque item ids held
in memory, persisted to `SharedPreferences` under its own key, and *mirrored* —
one document per id, body `{savedAt}` — into a Firestore subcollection under the
signed-in user's own user document. **The device copy is authoritative for
rendering.** The Firestore copy exists only so a shortlist follows the user to a
new device, and it is merged in exactly once per app launch, as a union.

```
SavedIdStore(prefsKey: 'savedContractors', remoteCollection: 'saved')       -> SavedContractors.instance
SavedIdStore(prefsKey: 'savedGoods',       remoteCollection: 'savedGoods')  -> SavedGoods.instance
SavedIdStore(prefsKey: 'savedRequests',    remoteCollection: 'savedRequests')-> SavedRequests.instance
```

Id schemes (`saved_contractors.dart:153-207`):

| Store | Id | Example |
| --- | --- | --- |
| contractors | the contractor's phone, bare | `+966500000001` |
| goods | `ownerPhone` + `'\|'` + `date` | `+966500000001\|2026-08-20 10:00:00.000` |
| requests | `customerPhone` + `'\|'` + `date` | `+966500000001\|2026-08-20 10:00:00.000` |

`date` is the app-wide `DateTime.now().toString()` string, which is also the
Firestore **document id** of the listing / request it names — so a composite id is
a full path to the document, and the two shortlist screens re-fetch live documents
from it rather than storing denormalised copies. That is deliberate: a contractor
who changes their rate, or a request that gains offers, renders current rather
than frozen (`saved_contractors_page.dart:13-22`, `saved_requests_page.dart:15-25`).

---

## 1. Screens and entry points

### 1.1 المفضلة — `SavedContractorsPage`

`lib/ui/pages/saved_contractors_page.dart`. A `StatefulWidget` wrapped in
`Directionality(textDirection: TextDirection.rtl)` around a `Scaffold`:

- `backgroundColor: AppTheme.surface` = `#FFFFFF`
- `appBar: AppTheme.appBar(context, 'المفضلة')` — white bar, no elevation,
  `centerTitle: true`, title 17.r bold `rgba(0,0,0,0.87)`, and a leading
  `Icons.arrow_back` (22.r, `rgba(0,0,0,0.87)`) drawn only when
  `Navigator.of(context).canPop()` (`app_theme.dart:90-114`)
- `body: SafeArea(top: false, child: _body())`

**The only entry point in the entire app** is the حسابي (profile) tab
(`profile_page.dart:310-315` -> `_openSaved` at `profile_page.dart:712-720`).
`grep -rn 'SavedContractorsPage' lib` returns exactly the page itself and that one
push. The push is a plain `MaterialPageRoute` carrying a
`BlocProvider<UsersCubit>.value` of the profile's own cubit.

The tile:

```
ProfileTile(
  title: 'المفضلة',
  value: 'المقاولون الذين حفظتهم',
  icon: Icons.favorite_border,
  onTap: _openSaved,
)
```

It sits in the **نشاطي** `ProfileGroup`. That group is only built in the
`else` arm of `if (isGuestUser) ... else if (user == null) ... else ...`
(`profile_page.dart:147-175`), so:

> **A guest cannot reach المفضلة at all**, even though guests can save and the
> code comment at `profile_page.dart:307-309` says the row is "Open to everyone,
> including guests". The comment at `profile_page.dart:336-344` acknowledges the
> contradiction: *"the whole «نشاطي» group sits behind `_isSignedIn` in `build`,
> which is a decision that predates this feature."* A signed-in user whose profile
> document has not loaded (`user == null`) also cannot reach it — they get
> `_ProfileLoadingCard` instead.

### 1.2 الطلبات المحفوظة — `SavedRequestsPage`

`lib/ui/pages/saved_requests_page.dart`. Same chrome: RTL `Directionality`,
`Scaffold(backgroundColor: AppTheme.surface)`,
`AppTheme.appBar(context, 'الطلبات المحفوظة')`, `SafeArea(top: false)`.

Only entry point: `profile_page.dart:320-334` -> `_openSavedRequests`
(`profile_page.dart:722-731`). The tile is wrapped in an `AnimatedBuilder`
listening to `SavedRequests.instance`, so its subtitle and its very existence
track the store live:

```
AnimatedBuilder(
  animation: SavedRequests.instance,
  builder: (context, child) {
    if (_isCustomer && SavedRequests.instance.isEmpty) return const SizedBox.shrink();
    return ProfileTile(
      title: 'الطلبات المحفوظة',
      value: SavedRequests.instance.isEmpty
          ? 'احفظ المشاريع لتقدّم عروضك لاحقًا'
          : '${SavedRequests.instance.count} مشروع محفوظ',
      icon: Icons.bookmark_border,
      onTap: _openSavedRequests,
    );
  },
)
```

Visibility truth table (`_isCustomer == _isSignedIn && user.wasCustomer`,
`profile_page.dart:101-105`):

| Viewer | Store empty | Row shown? |
| --- | --- | --- |
| guest | either | no (whole group hidden) |
| signed-in, profile doc still loading | either | no (whole group hidden) |
| contractor (`wasCustomer == false`) | yes | **yes**, subtitle `احفظ المشاريع لتقدّم عروضك لاحقًا` |
| contractor | no | yes, subtitle `N مشروع محفوظ` |
| customer (`wasCustomer == true`) | yes | **no** |
| customer | no | yes, subtitle `N مشروع محفوظ` |

### 1.3 The listings shortlist has no screen

`SavedGoods` is written by `SaveGoodButton` and read by nothing but that button's
own filled/hollow state. There is **no "المفضلة من السلع" page**, no profile row,
and no other reader — verified by `grep -rn 'SavedGoods' lib`, which returns only
`saved_contractors.dart` (the declaration), `save_good_button.dart`, and
`main.dart` (load + sync). The user can therefore heart a listing and never find
it again except by scrolling the marketplace until the filled heart appears.

### 1.4 Where the save controls appear

| Control | File:line of the widget | Rendered at |
| --- | --- | --- |
| `SaveContractorButton` | `save_contractor_button.dart:18` | `contractor_card.dart:178` (every contractor list row, incl. المفضلة itself, `size: 18.r`); `each_worker_page.dart:404` (contractor profile app-bar action, default `size: 20.r`, hidden when `isViewingSelf`); `rated_workers_carousel.dart:225` (home "الأفضل تقييمًا" poster, `size: 16.r`, `onDark: portfolio.isNotEmpty`, positioned `PositionedDirectional(top: 0, end: 0)` *outside* the card's tap target) |
| `SaveRequestButton` | `save_request_button.dart:24` | `project_card.dart:220` (`size: 18.r`, only when `!compact` — the home carousel card has no room); `full_asked_service_page.dart:132` (project detail app-bar action, `size: 21.r`, hidden when `_isOwner`) |
| `SaveGoodButton` | `save_good_button.dart:19` | `good_card.dart:132` (`size: 17.r`) |

Note المفضلة renders `ContractorCard`, which itself contains a
`SaveContractorButton` — so the shortlist screen carries the control that removes
rows from itself (§2.3).

### 1.5 App startup wiring

`lib/main.dart:76-101`, before `runApp`:

```
await BlockedUsers.instance.load();
await SavedContractors.instance.load();   // main.dart:80
await SavedGoods.instance.load();         // main.dart:81
await SavedRequests.instance.load();      // main.dart:82
...
if (userPhone != null) {
  unawaited(BlockedUsers.instance.syncFromServer(userPhone!));
  unawaited(SavedContractors.instance.syncFromServer(userPhone!));  // main.dart:98
  unawaited(SavedGoods.instance.syncFromServer(userPhone!));        // main.dart:99
  unawaited(SavedRequests.instance.syncFromServer(userPhone!));     // main.dart:100
}
```

The three `load()` calls are **awaited before the first frame** because
`contains()` must answer synchronously while a list scrolls
(`main.dart:77-79`, `saved_contractors.dart:15-17`). The three `syncFromServer`
calls are deliberately **not** awaited — a slow network must not delay first
paint. `userPhone` is `SharedPreferences['phone']`, read in `setUserPhone()`
(`main.dart:295-315`), and can be dropped there if the stored login predates
Firebase sessions.

**Sign-in does not sync.** `otp_page.dart:359-362` states this explicitly:

> *"The three other device-local stores — `BlockedUsers`, `SavedContractors` and
> `SavedGoods` — have exactly this gap and are deliberately left alone here."*

Only `Ideabooks.instance.syncFromServer` is called after OTP verification
(`otp_page.dart:363`). So a user signing in on a **new device** does not get their
shortlists until the app is **restarted**.

### 1.6 `bid_defaults.dart` — in this folder, not this feature

`lib/logic/favourites/bid_defaults.dart` also lives under `logic/favourites/` but is
unrelated to shortlists: it is the contractor's standing offer text
(`bidDefaultMessage`, max 500 chars), validity window (`bidDefaultValidDays`,
clamped to `kMaxQuoteDurationDays`) and materials answer (`bidDefaultMaterials`,
a `QuoteMaterials.name`). Device-only, **never mirrored to Firestore**
(`bid_defaults.dart:14-17`), loaded in `main.dart:89`, edited on
`lib/ui/pages/bid_defaults_page.dart`. Belongs to the quotes spec; recorded here
only so nobody looks for it there and concludes it is missing.

---

## 2. User journeys

### Journey 1 — Save a contractor from a list row (customer, signed in)

1. User scrolls a contractor list (browse, ratings, or المفضلة). Each
   `ContractorCard` builds a `SaveContractorButton(contractorPhone: worker.phone, size: 18.r)`.
2. `SaveContractorButton.build` returns `SizedBox.shrink()` immediately if
   `contractorPhone.isEmpty` (`save_contractor_button.dart:34`) — no button at all.
3. Otherwise it wraps an `AnimatedBuilder(animation: SavedContractors.instance)`,
   so the glyph is derived from the store on **every** notification, not from local
   widget state (`save_contractor_button.dart:36-39`).
4. Glyph: `saved ? Icons.favorite : Icons.favorite_border`, tint
   `saved ? #D1435B : (onDark ? rgba(255,255,255,0.70) : rgba(0,0,0,0.38))`.
   Tooltip: `saved ? 'إزالة من المفضلة' : 'حفظ في المفضلة'`.
   Hit target: `BoxConstraints(minWidth: dimension*2, minHeight: dimension*2)`,
   `padding: EdgeInsets.zero`, `visualDensity: VisualDensity.compact`.
5. Tap -> `await SavedContractors.instance.toggle(phone, ownerPhone: isGuestUser ? '' : (userPhone ?? ''))`.
6. Not currently saved -> `save()`:
   a. `_saved.add(phone)` (returns false and aborts if already present, or if
      `phone.isEmpty`);
   b. `await _persist()` — writes the whole set to `SharedPreferences['savedContractors']`;
   c. `notifyListeners()` — **every heart on screen for that phone repaints at once**;
   d. if `ownerPhone` is non-empty, `await _remote.save(...)` writes
      `users/{ownerPhone}/saved/{phone}` = `{savedAt: <now>}` with `merge: true`.
      Any throw is caught, `debugPrint`ed, and swallowed
      (`saved_contractors.dart:110-115`) — **the local save is never rolled back**.
7. `toggle` returns `true`; the button checks `context.mounted` and shows a
   `SnackBar` for 2000 ms with `Text('تمت الإضافة إلى المفضلة', textAlign: TextAlign.right)`.
8. Branch — already saved: `unsave()` runs the mirror image (`_saved.remove` ->
   persist -> notify -> `delete` the mirror doc), `toggle` returns `false`, snackbar
   reads `تمت الإزالة من المفضلة`.
9. Branch — guest (`isGuestUser == true`): identical, except `ownerPhone` is `''`
   so step 6d is skipped entirely. Guests get a working device-local shortlist
   (`save_contractor_button.dart:52-54`, and the test
   `test/saved_contractors_test.dart:58-63`).
10. Branch — signed in but `userPhone == null` (possible: `setUserPhone` cleared
    it during the session migration): `ownerPhone` is `''`, same as a guest — local
    only, no mirror.

### Journey 2 — Save a project (contractor)

Identical machinery, different store and glyphs
(`save_request_button.dart`):

1. `SaveRequestButton` returns `SizedBox.shrink()` if
   `askedService.customerPhone.isEmpty || askedService.date.isEmpty` (`:36-38`).
2. Id is computed once outside the builder:
   `SavedRequests.idFor(customerPhone:, date:)` = `'$customerPhone|$date'` (`:40-43`).
3. Glyph `saved ? Icons.bookmark : Icons.bookmark_border`, tint
   `saved ? #306543 (AppTheme.accent) : rgba(0,0,0,0.38)`. Tooltip
   `saved ? 'إزالة من الطلبات المحفوظة' : 'حفظ الطلب'`.
4. Snackbar copy differs: saved -> `حُفظ الطلب — تجده في «الطلبات المحفوظة»`,
   unsaved -> `أُزيل الطلب من المحفوظة`. Both 2000 ms, right-aligned.
5. On the detail page the control is hidden for the request's owner
   (`full_asked_service_page.dart:130-132`: *"Bookmarking your own request is
   nonsense — you already have «طلباتي»"*). It is **not** hidden on the card in the
   feed, so an owner scrolling past their own request in the projects list can
   bookmark it there.
6. Saving flips the profile tile: because `_buildActivityGroup` wraps the row in
   an `AnimatedBuilder` on the same store, the row appears for a customer the
   moment their first bookmark lands, and its `N مشروع محفوظ` count updates live.

### Journey 3 — Save a listing

`SaveGoodButton`, `SavedGoods.idFor(ownerPhone: good.phone, date: good.date)`.
Same hearts and same two snackbar strings as the contractor button
(`تمت الإضافة إلى المفضلة` / `تمت الإزالة من المفضلة`). Guard:
`good.phone.isEmpty || good.date.isEmpty` -> render nothing. There is nowhere to
go and look at the result (§1.3).

### Journey 4 — Open المفضلة

1. `initState` (`saved_contractors_page.dart:37-43`):
   `_usersCubit = BlocProvider.of<UsersCubit>(context)`, then `_load()` (not
   awaited), then `SavedContractors.instance.addListener(_onSavedChanged)`.
   Initial state: `_contractors = []`, `_loading = true`, `_error = null`.
2. `_load()` reads `SavedContractors.instance.all` — a **synchronous** snapshot
   of the id set, in insertion order.
3. Branch A — empty: `setState(_contractors = [], _loading = false, _error = null)`
   and return. No Firestore traffic at all.
4. Branch B — non-empty: iterate the phones **sequentially**:
   - `if (BlockedUsers.instance.contains(phone)) continue;` — a blocked contractor
     is skipped but stays in the shortlist;
   - `final worker = await _usersCubit.getEachWorkerDataFromCubit(phone);` — one
     `users/{phone}` document read;
   - `if (worker.phone.trim().isEmpty) continue;` — a malformed document is dropped;
   - any throw (including the `StateError('No user document found for $phone.')`
     that `getEachWorkerData` raises for a deleted account,
     `users_firestore.dart:415-424`) -> `catch (_) { continue; }`.
5. `if (!mounted) return;` then
   `setState(_contractors = loaded, _loading = false, _error = null)`.
6. Branch C — the outer `catch` sets
   `_error = 'تعذر تحميل المفضلة، حاول مرة أخرى'` and `_loading = false`. In
   practice the inner per-phone `catch` swallows everything a network can throw,
   so this arm is close to unreachable (§9.7).
7. Render:
   - `_loading` -> centred `CircularProgressIndicator(color: #306543)`.
   - `_error != null` -> centred column: `Text(_error!, style: AppTheme.body)` (14.r,
     `rgba(0,0,0,0.87)`) over a `TextButton('إعادة المحاولة')` in `#306543`, whose
     `onPressed` does `setState(() => _loading = true); _load();`.
   - `_contractors.isEmpty` -> the hand-built empty state (§6.3).
   - otherwise `ListView.separated`, `padding: LTRB(16.w, 16.h, 16.w, 24.h)`,
     `separatorBuilder: SizedBox(height: 12.h)`, item = `ContractorCard`.
     **No `EntranceAnimation` here** — unlike the requests page.
8. Tapping a row pushes `EachWorkerPage(worker: worker)` inside a
   `BlocProvider<UsersCubit>.value` of the same cubit
   (`saved_contractors_page.dart:173-180`).

### Journey 5 — Open الطلبات المحفوظة

1. `initState` mirrors Journey 4 but on `SavedRequests.instance`. Initial state:
   `_requests = []`, `_loading = true`. **There is no `_error` field on this page.**
2. `_load()` reads `SavedRequests.instance.all`; empty -> `setState([], false)`, return.
3. Per id (`saved_requests_page.dart:78-107`):
   - `final separator = id.indexOf('|'); if (separator <= 0 || separator == id.length - 1) continue;`
     — an id with no pipe, a leading pipe, or a trailing pipe is skipped, not fatal
     (`:79-82`);
   - `customerPhone = id.substring(0, separator)`, `date = id.substring(separator + 1)`
     — split on the **first** pipe, so a `date` containing a pipe would survive;
   - `if (BlockedUsers.instance.contains(customerPhone)) continue;`
   - `final request = await _usersCubit.usersFirestore.fetchAskedService(customerPhone:, serviceDate:)`
     — one `users/{customerPhone}/askedServices/{date}` document read;
   - **`request == null` (owner withdrew it) -> `await SavedRequests.instance.unsave(id, ownerPhone: _usersCubit.phone)` and `continue`.**
     This is the one place in the whole feature where a page mutates the store as a
     side effect of loading (`saved_requests_page.dart:93-99`);
   - any throw -> `catch (_) { continue; }` — *"A transient failure keeps the
     bookmark; the request is simply not shown this time."*
4. `if (!mounted) return; setState(_requests = loaded, _loading = false)`.
5. Render:
   - `_loading` -> `SkeletonList(count: 4, itemHeight: 150.h, padding: symmetric(horizontal: 14.w, vertical: 12.h))`
     (shimmering placeholders, §7).
   - `_requests.isEmpty` -> `AppEmptyState(icon: Icons.bookmark_border, title: 'لا توجد طلبات محفوظة', message: 'اضغط على علامة الحفظ في أي مشروع لتعود إليه لاحقًا وتقدّم عرضك.')`.
   - otherwise `ListView.separated`, `padding: LTRB(14.w, 12.h, 14.w, 24.h)`,
     separator `12.h`, each item wrapped in
     `EntranceAnimation(index: idx, horizontal: false)` around a `ProjectCard`.
6. Tapping opens `FullAskedServcePoge(askedService: request)` (sic — the class name
   is misspelled in the source) inside a `BlocProvider<UsersCubit>.value`.

### Journey 6 — Un-save from inside a shortlist screen

1. On المفضلة, each row's own heart is filled. Tapping it runs Journey 1's unsave
   path, which ends in `notifyListeners()`.
2. The page's `_onSavedChanged` listener fires
   (`saved_contractors_page.dart:52-59`):
   `setState(_contractors = _contractors.where((c) => SavedContractors.instance.contains(c.phone)).toList())`.
   The row disappears **with no re-read**. Same on the requests page
   (`saved_requests_page.dart:54-65`), recomputing the composite id per row.
3. This filter is **subtractive only** — it can drop rows, never add them. A save
   made while the screen is open (impossible for contractors, since every visible
   card is already saved; possible in principle) would not appear until the page is
   rebuilt from scratch.
4. `dispose()` removes the listener on both pages.

### Journey 7 — Cross-device sync (cold launch, signed in)

1. `main()` awaits `load()` for all three stores from `SharedPreferences`.
2. `syncFromServer(userPhone)` fires unawaited for each
   (`saved_contractors.dart:72-87`):
   - `if (ownerPhone.isEmpty) return;`
   - `final remote = await _remote.fetchSaved(ownerPhone)` — one query,
     `users/{ownerPhone}/{collection}` `.limit(200).get()`, mapped to `doc.id`;
   - `if (remote.isEmpty) return;` — an empty server list is a no-op, never a wipe;
   - `_saved.addAll(remote)` — a **union**;
   - only if the set actually grew: `await _persist(); notifyListeners();`
   - any throw is caught and swallowed.
3. Consequence, documented at `saved_contractors.dart:66-71`:
   > *"A union, not a replace… The cost of that choice is that **an unsave made on
   > another device does not propagate here** — the right trade for a shortlist,
   > where losing an entry is the worse failure."*

   So: saves converge across devices; unsaves do not. Device A can un-save,
   device B re-mirrors it on its next launch (device B still holds the id, so its
   own later save/unsave writes re-create it), and the entry effectively resurrects.

### Journey 8 — Sign out

`profile_page.dart:829-856`: unbind the push token, `Session.signOut()`,
`SharedPreferences.remove('phone')`, `userPhone = null`, `isGuestUser = false`,
`restartApp(context)` (`Phoenix.rebirth` + `pushNamedAndRemoveUntil('/')`,
`main.dart:282-288`).

**`SavedIdStore.clearInMemory()` is never called anywhere in `lib/`** — verified by
`grep -rn 'clearInMemory' lib`, which returns only the three definitions
(`saved_contractors.dart:137`, `blocked_users.dart:126`, `ideabooks_store.dart:258`).
Its docstring says *"Drops the in-memory list on sign-out"* — that is aspirational.
And `Phoenix.rebirth` does **not** re-run `main()` (`main.dart:263-281`), so after a
sign-out the three singletons keep both their in-memory contents and their
`SharedPreferences` rows. The next person to sign in on that device inherits the
previous user's shortlist, and — because `save()`/`unsave()` mirror to whatever
`userPhone` currently is — can mirror it into their own account.

### Journey 9 — Delete account

`FunctionsApi().deleteAccount()` (§5) purges `saved`, `savedGoods` and
`savedRequests` server-side. The **device** copies are untouched: nothing clears
`SharedPreferences`, so the shortlists survive the account they belonged to.

---

## 3. State model

There is **no cubit and no bloc in this feature.** The unit of state is
`SavedIdStore extends ChangeNotifier` (`saved_contractors.dart:26`), chosen over a
cubit for two stated reasons (`:22-25`): `contains` must be synchronous, and the
directory, the carousels and the contractor profile all consult it — *"some of
them from widgets with no provider in scope."*

### 3.1 `SavedIdStore`

| Member | Type | Notes |
| --- | --- | --- |
| `_prefsKey` | `String` | final, ctor |
| `_remote` | `FavouritesFirestore` | built in the ctor from `remoteCollection` |
| `_saved` | `Set<String>` | a `{}` literal, i.e. `LinkedHashSet` — **insertion order is preserved** |
| `_prefs` | `SharedPreferences?` | lazily bound |
| `all` | `List<String>` | `List.unmodifiable(_saved)`, insertion order |
| `isEmpty` / `count` | `bool` / `int` | |
| `contains(String?)` | `bool` | null-tolerant: `phone != null && _saved.contains(phone)` |

Insertion order is: whatever `SharedPreferences.getStringList` returned at
`load()`, then anything saved during this session appended, then anything
`syncFromServer` added appended. Both list screens render in that order, i.e.
**oldest-saved first**, and there is no sort anywhere. The docstring at
`saved_contractors.dart:40-42` concedes *"Saved phones, newest first is not
preserved."*

### 3.2 Transitions

| Method | Guard | Effects, in order | Notifies? |
| --- | --- | --- | --- |
| `load()` | — | `_prefs = await SharedPreferences.getInstance()`; `_saved..clear()..addAll(prefs.getStringList(key) ?? [])`. Whole body in try/catch; on failure the set stays as it was. | **no** |
| `syncFromServer(ownerPhone)` | `ownerPhone.isEmpty` -> return; `remote.isEmpty` -> return | `_saved.addAll(remote)`; if length changed: `_persist()` then `notifyListeners()` | only if the set grew |
| `save(id, ownerPhone:)` | `id.isEmpty` -> return; `!_saved.add(id)` (already present) -> return | `_persist()`; `notifyListeners()`; then, if `ownerPhone` non-empty, mirror `set(merge)`. Mirror failure is caught. | yes, exactly once |
| `unsave(id, ownerPhone:)` | `!_saved.remove(id)` (not present) -> return | `_persist()`; `notifyListeners()`; then mirror `delete()`. Failure caught. | yes, exactly once |
| `toggle(id, ownerPhone:)` | `id.isEmpty` -> return `false` **without saving** | delegates to `unsave` (returns `false`) or `save` (returns `true`) | via the delegate |
| `clearInMemory()` | — | `_saved.clear(); notifyListeners();` — **persisted copy deliberately kept** (`:133-140`). Unreferenced in `lib/`. | yes |
| `_persist()` | — | `prefs.setStringList(key, _saved.toList())`. try/catch, swallowed. | no |

The notification contract is pinned by
`test/saved_contractors_test.dart:85-98`: save + unsave + a no-op unsave produce
exactly **2** notifications. A no-op must not notify *"or every card rebuilds for
nothing."*

Note the ordering choice at `saved_contractors.dart:104-107`: *"Persisted and
announced first, so the heart fills immediately and the save survives a failed
mirror."* There is no optimistic-rollback path anywhere.

### 3.3 `SavedContractorsPage` state machine

Fields: `_contractors: List<UserModel>`, `_loading: bool`, `_error: String?`.

```
                     ┌──────────────── retry (TextButton) ───────────────┐
                     ▼                                                   │
 init ──▶ LOADING (_loading=true) ──┬─▶ EMPTY   (_loading=false, list==[]) │
                                    ├─▶ LIST    (_loading=false, list!=[]) │
                                    └─▶ ERROR   (_loading=false, _error!=null) ─┘

 LIST ──(store notifies, row filtered out)──▶ LIST | EMPTY
```

`_onSavedChanged` can move LIST -> EMPTY but never EMPTY -> LIST. `_load` is only
called from `initState` and from the retry button; **there is no refresh on
resume, no pull-to-refresh, and no re-sync on open.**

### 3.4 `SavedRequestsPage` state machine

Fields: `_requests: List<AskedService>`, `_loading: bool`. No error state at all —
a total network failure yields the empty state with the *"press the bookmark on any
project"* copy, which is indistinguishable from having saved nothing.

```
 init ──▶ SKELETON ──┬─▶ EMPTY (AppEmptyState)
                     └─▶ LIST
 LIST ──(store notifies)──▶ LIST | EMPTY
```

---

## 4. Firestore reads and writes

### 4.1 The mirror — `FavouritesFirestore`

`lib/data/web_services/users_firestore/favourites_firestore.dart`. One class,
parameterised by `collection` (default `'saved'`).

```
CollectionReference _saved(String ownerPhone) =>
    dB.collection('users').doc(ownerPhone).collection(collection);
```

| Operation | Path | Query | Body |
| --- | --- | --- | --- |
| `fetchSaved(ownerPhone)` | `users/{ownerPhone}/{collection}` | `.limit(200).get()` — **no `where`, no `orderBy`, no cursor, no pagination** | returns `snapshot.docs.map((d) => d.id).toList()` — only ids are read; document bodies are discarded |
| `save({ownerPhone, itemId})` | `users/{ownerPhone}/{collection}/{itemId}` | — | `set({'savedAt': DateTime.now().toString()}, SetOptions(merge: true))` |
| `unsave({ownerPhone, itemId})` | `users/{ownerPhone}/{collection}/{itemId}` | — | `delete()` |

`fetchSaved` short-circuits to `const []` when `ownerPhone.isEmpty`
(`favourites_firestore.dart:40`).

Concrete collection paths in production:

- `users/{ownerPhone}/saved/{contractorPhone}`
- `users/{ownerPhone}/savedGoods/{ownerPhone2}|{date}`
- `users/{ownerPhone}/savedRequests/{customerPhone}|{date}`

`savedAt` is written but **never read anywhere** — `grep -rn 'savedAt' lib` shows
the only readers are the ideabooks model and the request-draft cache, both
unrelated. Ordering by save time is therefore impossible today without a schema
change, even though the field exists.

**The 200 cap.** `favourites_firestore.dart:37-38`: *"Capped: a shortlist is a
shortlist. The cap bounds the read on a cold launch rather than expressing a
product rule."* Nothing enforces 200 locally: the `SharedPreferences` set and the
Firestore subcollection can both exceed it; only the sync read truncates, and
because the query has no `orderBy` the 200 it returns are the first 200 by
document id (Firestore's implicit `__name__` ascending), which for phone-keyed ids
is lexicographic by phone number.

No composite index is needed or declared — `grep 'saved' firestore.indexes.json`
returns nothing.

### 4.2 Reads made by the two screens

| Screen | Call | Path | Count |
| --- | --- | --- | --- |
| المفضلة | `UsersCubit.getEachWorkerDataFromCubit(phone)` -> `UsersFirestore.getEachWorkerData` (`users_firestore.dart:415-424`) | `users/{phone}` (single doc `get()`) | one per non-blocked saved phone, issued **sequentially** |
| الطلبات المحفوظة | `UsersFirestore.fetchAskedService(customerPhone:, serviceDate:)` (`users_firestore.dart:951-967`) | `users/{customerPhone}/askedServices/{date}` (single doc `get()`) | one per non-blocked, well-formed saved id, **sequentially** |

Both are plain `get()`s, so they answer from Firestore's local persistence layer
when it is warm. `main.dart:53-57` sets
`Settings(persistenceEnabled: true, cacheSizeBytes: Settings.CACHE_SIZE_UNLIMITED)`
precisely so a screen already visited is free to redraw.

`getEachWorkerData` **throws** `StateError('No user document found for $phone.')`
when the document is missing; `fetchAskedService` **returns null** in the same
situation (and returns null without any read at all when either argument is
empty, `users_firestore.dart:955`). That difference is why only the requests page
self-heals (§9.2).

### 4.3 Device storage

`SharedPreferences`, `setStringList` / `getStringList`:

| Key | Contents |
| --- | --- |
| `savedContractors` | contractor phones |
| `savedGoods` | `ownerPhone\|date` ids |
| `savedRequests` | `customerPhone\|date` ids |
| `blockedPhones` | (sibling store, consulted by both screens) |
| `phone` | the signed-in phone; `null`/absent for guests |

The whole set is rewritten on every mutation (`_persist`), never appended.

---

## 5. Cloud Function calls

**This feature calls no Cloud Function directly.** All three shortlists are pure
client-SDK Firestore traffic.

One function touches the data: `deleteAccount`
(`backend/functions/index.js:2261-2320+`, region `us-central1` — `TRIGGER_REGION` at
`backend/functions/index.js:504`, mirrored as `FunctionsApi.region` in
`lib/data/web_services/functions_api.dart:12`).

- **Request shape:** none. `callable.call()` with no payload; identity is
  `request.auth.uid`, which *is* the phone number (`backend/functions/index.js:2265-2272`).
- **Response shape:** `{done: boolean, deleted: number}`.
- **Client handling** (`functions_api.dart:32-44`): a 2-minute
  `HttpsCallableOptions(timeout:)`, looped up to **25 rounds** until
  `data['done'] == true`; otherwise
  `throw StateError('deleteAccount never finished after 25 rounds')`.
- **Failures:** `unauthenticated` if there is no session; `internal` if the subtree
  purge throws. `profile_page.dart:884-891` catches any throw, resets
  `isDeletingAccount`, and shows `تعذر حذف الحساب, برجاء المحاولة مرة أخرى`.
- **What it does to this feature:** `ACCOUNT_SUBCOLLECTIONS`
  (`backend/functions/index.js:2164-2176`) includes `'saved'`, `'savedGoods'` and
  `'savedRequests'`; each is walked by `purgeQuery` in pages of `PURGE_PAGE = 300`
  under a `PURGE_TIME_BUDGET_MS = 45_000` deadline, batch-deleted, and resumable
  because it re-enumerates rather than using a cursor.

---

## 6. Validation rules and error states

### 6.1 Validation

There is no user-entered text anywhere in this feature, so "validation" means id
hygiene only:

| Rule | Where | Behaviour |
| --- | --- | --- |
| empty id is never saved | `saved_contractors.dart:102`, `:92` | `save('')` is a silent no-op; `toggle('')` returns `false`. Test: `test/saved_contractors_test.dart:34-37` |
| saving twice is idempotent | `_saved.add` returns false | no second notification, no second write. Test: `:27-32` |
| unsaving something absent is a no-op | `_saved.remove` returns false | no notification. Test: `:53-56` |
| `contains(null)` is `false` | `saved_contractors.dart:49` | so a card can pass a nullable model field straight in. Test: `:23-25` |
| button hides itself on an unusable subject | `save_contractor_button.dart:34`, `save_request_button.dart:36-38`, `save_good_button.dart:29-31` | renders `SizedBox.shrink()` |
| malformed composite id is skipped | `saved_requests_page.dart:79-82` | `separator <= 0 \|\| separator == id.length - 1` -> `continue` |
| ids are scoped to their owner | `SavedGoods.idFor`, `SavedRequests.idFor` | *"two people can post at the same millisecond, and a bare date would let one person's save shadow another's"* (`saved_contractors.dart:159-163`). Test: `test/saved_goods_test.dart:65-81` |
| the three sets never cross | separate prefs keys + separate collections | tests at `test/saved_goods_test.dart:35-62` |

### 6.2 Every Arabic string in this feature

| String | Where |
| --- | --- |
| `المفضلة` | app-bar title, `saved_contractors_page.dart:108`; profile tile title `profile_page.dart:312` |
| `المقاولون الذين حفظتهم` | profile tile subtitle, `profile_page.dart:313` |
| `الطلبات المحفوظة` | app-bar title, `saved_requests_page.dart:133`; profile tile title `profile_page.dart:328` |
| `احفظ المشاريع لتقدّم عروضك لاحقًا` | profile tile subtitle when empty, `profile_page.dart:330` |
| `N مشروع محفوظ` | profile tile subtitle when non-empty, `profile_page.dart:331` |
| `تعذر تحميل المفضلة، حاول مرة أخرى` | المفضلة error text, `saved_contractors_page.dart:97` |
| `إعادة المحاولة` | المفضلة retry button, `:133` |
| `لا يوجد مقاولون في المفضلة` | empty title, `:151` |
| `اضغط على القلب في ملف أي مقاول لحفظه هنا والرجوع إليه لاحقًا.` | empty body, `:155` |
| `لا توجد طلبات محفوظة` | empty title, `saved_requests_page.dart:154` |
| `اضغط على علامة الحفظ في أي مشروع لتعود إليه لاحقًا وتقدّم عرضك.` | empty body, `:155-156` (written as two concatenated Dart literals, one space between them) |
| `حفظ في المفضلة` / `إزالة من المفضلة` | contractor + goods button tooltips, `save_contractor_button.dart:43`, `save_good_button.dart:43` |
| `تمت الإضافة إلى المفضلة` / `تمت الإزالة من المفضلة` | contractor + goods snackbars, `save_contractor_button.dart:61`, `save_good_button.dart:61-62` |
| `حفظ الطلب` / `إزالة من الطلبات المحفوظة` | request button tooltip, `save_request_button.dart:52` |
| `حُفظ الطلب — تجده في «الطلبات المحفوظة»` | request saved snackbar, `:70` (note the explicit damma on حُفظ and the Arabic guillemets) |
| `أُزيل الطلب من المحفوظة` | request unsaved snackbar, `:71` |

Snackbar content is `Text(..., textAlign: TextAlign.right)` in every case; the
`SnackBar` itself takes Material defaults with `duration: Duration(seconds: 2)`.

### 6.3 The two empty states are *not* the same widget

المفضلة hand-builds it (`saved_contractors_page.dart:141-163`):

```
Center > Padding(all: 24.r) > Column(min)
  Icon(Icons.favorite_border, size: 46.r, color: rgba(0,0,0,0.38))
  SizedBox(height: 12.h)
  Text('لا يوجد مقاولون في المفضلة', center, AppTheme.title)      // 16.r bold rgba(0,0,0,0.87)
  SizedBox(height: 8.h)
  Text('اضغط على القلب…', center, AppTheme.caption.copyWith(height: 1.7))  // 12.r rgba(0,0,0,0.54)
```

الطلبات المحفوظة uses the shared `AppEmptyState` (`empty_state.dart:20`), which is
a different composition entirely: an 84.r disc filled `#BBDEC0` holding a 38.r
`#306543` icon, then a 16.r bold title, then a 13.r `line-height 1.5`
`rgba(0,0,0,0.54)` message — each with its own staggered entrance (§7).

### 6.4 Failure modes that show nothing

- Mirror write failure (offline, rules refusal): swallowed, `debugPrint` only.
  The user sees a filled heart and a success snackbar regardless.
- `SharedPreferences` failure: swallowed in `load`, `_persist`. The shortlist
  silently reverts on next launch.
- `syncFromServer` failure: swallowed. No indication the shortlist may be stale.
- الطلبات المحفوظة with every read failing: renders the *empty* state.

---

## 7. Animations and transitions

Tokens (`lib/styles/motion.dart:13-48`). Flutter curve -> CSS equivalents:

| Token | Value |
| --- | --- |
| `AppMotion.fast` | 140 ms |
| `AppMotion.medium` | 260 ms |
| `AppMotion.slow` | 340 ms |
| `AppMotion.deliberate` | 520 ms |
| `AppMotion.shimmer` | 1250 ms |
| `AppMotion.stagger` | 55 ms |
| `AppMotion.maxStaggerIndex` | 6 |
| `AppMotion.enter` = `Curves.easeOutCubic` | `cubic-bezier(0.215, 0.61, 0.355, 1)` |
| `AppMotion.exit` = `Curves.easeInCubic` | `cubic-bezier(0.55, 0.055, 0.675, 0.19)` |
| `AppMotion.emphasized` = `Cubic(0.2, 0, 0, 1)` | `cubic-bezier(0.2, 0, 0, 1)` |
| `AppMotion.pop` = `Curves.easeOutBack` | `cubic-bezier(0.175, 0.885, 0.32, 1.275)` |

**Every animation below degrades to a static frame when
`MediaQuery.disableAnimationsOf(context)` is true** (`motion.dart:54-55`,
re-exported as `reduceMotion` in `animations.dart:12`). In a browser that is
`@media (prefers-reduced-motion: reduce)`.

| # | Trigger | Widget / file:line | Property | Duration | Curve |
| --- | --- | --- | --- | --- | --- |
| 1 | row appears in الطلبات المحفوظة | `EntranceAnimation(index, horizontal: false)`, `animations.dart:20-65` | `opacity` 0 -> 1 **and** `translateY` `(1-v) * 14 px` -> 0 | `260 + 55 * min(index, 6)` ms | `Interval(delay/total, 1, easeOutCubic)` — i.e. hold, then ease |
| 2 | contractor card pressed | `PressableCard`, `animations.dart:71-120`, `scale: 0.97` | `AnimatedScale` 1 -> 0.97 and `AnimatedOpacity` 1 -> 0.92 | 140 ms each | `easeOutCubic` (scale); opacity uses the implicit default (`linear`) |
| 3 | skeleton rows while الطلبات المحفوظة loads | `SkeletonList(count: 4, itemHeight: 150.h)` -> `ShimmerScope` + `SkeletonBox`, `animations.dart:144-326` | a `ShaderMask` linear-gradient band (`transparent -> rgba(255,255,255,0.65) -> transparent`, stops at `t-0.3`, `t`, `t+0.3`, `t = clock*2-1`) swept across the box | 1250 ms, `repeat()` | linear (raw controller value) |
| 4 | — same — | box itself | static fill `#BBDEC0` at `alpha 0.45`, `borderRadius: 16.r` | — | — |
| 5 | empty-state disc settles | `_Disc`, `empty_state.dart:123-159` | `Transform.scale` 0 -> 1 with overshoot, `Opacity` clamped to `[0,1]` | 520 ms | `easeOutBack` |
| 6 | empty-state title | `FadeSlideIn(delay: 60ms)`, `empty_state.dart:61-72` | opacity 0->1, `translateY 12 -> 0` | `520 + 60 = 580` ms total, `Interval(60/580, 1)` | `easeOutCubic` |
| 7 | empty-state message | `FadeSlideIn(delay: 110ms)`, `:75-86` | same | `630` ms total, `Interval(110/630, 1)` | `easeOutCubic` |
| 8 | pushing either page | `MaterialPageRoute` + `AppPageTransitionsBuilder` on Android only (`main.dart:217-222`); iOS keeps `CupertinoPageTransitionsBuilder` for the edge-swipe back gesture (`motion.dart:154-158`) | incoming `translateX (1-v) * 40 * -sign` + `opacity v`; outgoing `translateX -v * 24` + `opacity 1 - 0.35v`. Under RTL `sign = 1`, so the incoming page arrives from the **left** | 340 ms in, 260 ms back | `emphasized` forward, `easeInCubic` reverse; reduced motion -> plain `FadeTransition` |
| 9 | snackbar after a toggle | Material default | slide + fade | Material default in, `2000 ms` visible | Material default |
| 10 | heart / bookmark glyph swap | none — `AnimatedBuilder` rebuild | `IconData` and `color` swap instantly | 0 ms | — |

Item 10 is worth stating plainly: **there is no heart animation.** No scale pop,
no cross-fade, no colour tween. The icon and its colour change on the frame the
store notifies.

المفضلة has **no** entrance animation on its rows (`saved_contractors_page.dart:165-183`
builds `ContractorCard` directly) and **no** skeleton — it shows a bare
`CircularProgressIndicator(color: #306543)`. الطلبات المحفوظة has both. The two
screens are described in their own doc comments as "built exactly like" one
another; visually they are not.

### 7.1 Colour tokens used here

| Token | Value |
| --- | --- |
| `AppTheme.surface` / `AppTheme.card` | `#FFFFFF` |
| `AppTheme.tint` (`MyStyles.c1`) | `rgb(187, 222, 192)` = `#BBDEC0` |
| `AppTheme.accent` (`MyStyles.c2`) | `rgb(48, 101, 67)` = `#306543` |
| `AppTheme.textPrimary` | `rgba(0,0,0,0.87)` |
| `AppTheme.textSecondary` | `rgba(0,0,0,0.54)` |
| `AppTheme.textFaint` | `rgba(0,0,0,0.38)` |
| `AppTheme.divider` | `rgba(0,0,0,0.12)` |
| saved heart | `#D1435B` |
| saved bookmark | `#306543` |
| `onDark` unsaved heart | `rgba(255,255,255,0.70)` |
| card border | `1px solid rgba(0,0,0,0.07)`, radius `16.r` |
| card shadow | `0 1px 2px rgba(0,0,0,0.05), 0 5px 14px rgba(0,0,0,0.07)` |

All `.r` / `.w` / `.h` suffixes are `flutter_screenutil` against
`designSize: Size(400, 800)` (`main.dart:147`): `.w` scales by viewport width /
400, `.h` by height / 800, `.r` by the smaller of the two. At a 400 px-wide
viewport every number above is its literal px value.

---

## 8. Authorisation

### 8.1 Who can see the screens

| Actor | المفضلة | الطلبات المحفوظة | save controls |
| --- | --- | --- | --- |
| guest | no route (§1.1) | no route | **yes**, fully functional, local-only |
| signed-in, profile doc not loaded | no route | no route | yes |
| signed-in customer | yes | only once non-empty | yes |
| signed-in contractor | yes | always | yes |
| moderator | as their role | as their role | as their role |

Two self-referential hides: `each_worker_page.dart:403` omits the heart when
`isViewingSelf`, and `full_asked_service_page.dart:130-132` omits the bookmark
when `_isOwner`. Neither is a security control — the store would happily save
either id.

### 8.2 What the rules enforce — deployed `firestore.rules`

`firebase.json` points Firestore at `"rules": "firestore.rules"` (the permissive
file); `firestore.rules.next` is staged in the repo but **not wired into any
deploy**. So everything in this subsection is live today.

`firestore.rules:347-378`. This file predates Firebase Auth being required, and
its header says no rule here can tell one anonymous caller from another:

```
match /saved/{contractorPhone} {
  allow read: if true;
  allow create, update: if sizeOk() && looksLikePhone(contractorPhone);
  allow delete: if true;
}
match /savedGoods/{itemId} {
  allow read: if true;
  allow create, update: if sizeOk();
  allow delete: if true;
}
match /savedRequests/{itemId} {
  allow read: if true;
  allow create, update: if sizeOk();
  allow delete: if true;
}
```

- `sizeOk()` = `request.resource.data.size() < 60` (`firestore.rules:73-75`) — a
  bound on the number of top-level fields, nothing else. The app writes one.
- `looksLikePhone(v)` = `v is string && v.matches('^\\+[0-9]{6,15}$')`
  (`firestore.rules:84-86`), applied to the **document id** of `saved` only.
  `savedGoods`/`savedRequests` cannot use it because their ids are composite
  (`firestore.rules:360-363`).
- **Anyone can read anyone's shortlists, and today anyone can write into anyone's.**
  Covered by `backend/rules-tests/rules.test.js:114-149`, which asserts an
  unauthenticated client succeeds at exactly that.

### 8.3 What the rules will enforce — `firestore.rules.next` (staged, not deployed)

`firestore.rules.next:530-560` is the same three blocks with ownership added:

```
match /saved/{contractorPhone} {
  allow read: if true;
  allow create, update: if isOwner(phone) && sizeOk() && looksLikePhone(contractorPhone);
  allow delete: if isOwner(phone);
}
```

`isOwner(phone)` = `signedIn() && request.auth.uid == phone`
(`firestore.rules:60-62`), and the uid **is** the phone number, minted by
`verifyOtp` as a custom token (`session.dart:14-19`, `:36-40`). `savedGoods` and
`savedRequests` get `isOwner(phone) && sizeOk()` with no id check.
`backend/rules-tests/auth-rules.test.js:82-85` asserts a signed-in stranger fails to write
into someone else's `saved`.

Reads stay world-open in both files. **Shortlists are public data**: anyone who
knows a phone number can enumerate that person's saved contractors. Nothing in the
app surfaces that, but nothing prevents it either.

### 8.4 The client's own authorisation logic

`ownerPhone` is computed at the tap site as
`isGuestUser ? '' : (userPhone ?? '')` in all three buttons, and as
`_usersCubit.phone` in the requests page's self-heal. `UsersCubit.phone`
(`user_cubit.dart:72-79`) prefers `Session.phone` (the live Firebase uid) and falls
back to a stored phone, precisely so a write is attempted under the identity the
rules will check. Empty string means "do not mirror", which is the guest path.

---

## 9. Edge cases, races and guards

1. **Unsaves do not converge across devices.** By design (§Journey 7). Union-only
   sync means an entry removed on device A returns to device A's *server* copy the
   next time device B mirrors anything, and any device that still holds the id will
   never drop it.

2. **A deleted contractor is never cleaned out of المفضلة.** `getEachWorkerData`
   throws for a missing document, the per-phone `catch (_) { continue; }` swallows
   it, and nothing calls `unsave`. The id stays in `SharedPreferences` and in
   Firestore forever, costing one failed read on every open. The requests page
   *does* self-heal (`saved_requests_page.dart:93-99`) — this asymmetry is
   real, and the المفضلة doc comment does not mention it.

3. **A transient read failure is indistinguishable from a deletion on the requests
   page — except in outcome.** `fetchAskedService` returns `null` both when the
   document is absent and (via `data == null`) when the snapshot has no data. A
   permission error throws and is caught by the `catch (_)`, which preserves the
   bookmark. But an offline `get()` that resolves from an empty cache returns a
   snapshot with `data() == null`, i.e. `null` — which triggers the **permanent
   unsave**. Losing a bookmark to a cold cache is possible.

4. **`unsave` during `_load` re-enters `setState`.** `SavedRequests.instance.unsave`
   calls `notifyListeners()` synchronously, which runs `_onSavedChanged`, which
   calls `setState` on a page that is mid-load with `_loading == true`. It filters
   `_requests` (the previous list, not the `loaded` accumulator), so the effect is
   a wasted rebuild rather than a lost row. Harmless today; fragile.

5. **Blocked authors are skipped, not removed.** Both pages consult
   `BlockedUsers.instance.contains(...)` and `continue`. Unblocking makes the row
   reappear on the next open. But the blocked contractor still occupies one of the
   200 sync slots and one `SharedPreferences` entry.

6. **`_onSavedChanged` is subtractive only.** It can only shrink the rendered list;
   it never fetches. A save landing while the screen is open (e.g. from a pushed
   detail page that the user backs out of) does not add a row until the page is
   rebuilt.

7. **`_error` on المفضلة is nearly unreachable.** The outer `try` wraps a loop whose
   entire body is itself wrapped in `try { ... } catch (_) { continue; }`
   (`saved_contractors_page.dart:72-99`), so the only throws that can reach the
   outer handler come from `BlockedUsers.contains` or from list allocation. The
   error UI and its retry button exist but will essentially never render.

8. **Sequential reads.** Both pages `await` one document at a time inside a `for`
   loop. A 40-entry shortlist on a slow connection is 40 serialised round trips.
   Nothing bounds the list length on the client.

9. **The 200-item sync cap silently truncates.** With more than 200 server-side
   entries, `fetchSaved` returns the lexicographically first 200 document ids
   (no `orderBy`), so a new device restores an arbitrary subset.

10. **Sign-out leaks the shortlist to the next user** (§Journey 8):
    `clearInMemory()` is dead code, `Phoenix.rebirth` does not re-run `main()`, and
    the prefs rows are deliberately kept *"because it is this device's shortlist and
    covers guests too"* (`saved_contractors.dart:133-136`). The next account signed
    in on the device will mirror the inherited ids into its own Firestore subtree
    on the next save/unsave.

11. **Guest -> sign-in does not sync**, by explicit decision
    (`otp_page.dart:359-362`). The guest's local shortlist survives (same device,
    same prefs) and starts mirroring on the next toggle, but the account's existing
    server-side shortlist does not arrive until a cold launch.

12. **Concurrent toggles on the same id.** `toggle` is `async` but its
    read-modify-write of `_saved` is synchronous, so two taps cannot interleave into
    an inconsistent set. The two mirror writes *can* land out of order (a `set`
    resolving after a `delete`), leaving the server copy disagreeing with the device.
    The next launch's union sync would then resurrect the entry.

13. **Ids are opaque and unvalidated on the way in.** A `savedRequests` id is only
    checked for a well-placed `|` at render time. A junk id written by an older
    build, or by anyone at all under the deployed rules, is skipped by the page and
    never removed.

14. **`date` ids contain spaces, colons and dots** (`2026-08-20 10:00:00.000`) and
    the composite ids contain a `|`. These are legal Firestore document ids and
    legal `SharedPreferences` list entries, but not URL-safe.

15. **`AppTheme.appBar` hides its back button when `canPop()` is false.** Both pages
    are always pushed, so it always shows — but a web route rendered as a top-level
    URL must supply its own way back.

16. **No offline signal.** Saving offline succeeds locally and the snackbar claims
    success; the mirror is simply lost, since there is no retry queue.

---

## 10. Web conversion notes

### 10.1 What ports directly

- The Firestore document shapes, paths and the `merge: true` write. The Firebase
  JS SDK's `setDoc(ref, {savedAt}, {merge: true})` / `deleteDoc(ref)` /
  `getDocs(query(collection(...), limit(200)))` are one-for-one.
- The id schemes, including the `|` join. Keep them byte-identical or a user's
  phone and web shortlists diverge.
- All Arabic copy, verbatim, including `حُفظ` with its damma and the `«»` guillemets.
- The colour and motion tokens (§7).

### 10.2 What has no browser equivalent

| Flutter | Browser |
| --- | --- |
| `SharedPreferences.setStringList` | `localStorage.setItem(key, JSON.stringify(ids))`. **Different failure surface:** Safari private mode and storage-partitioned third-party contexts can throw on write, and the quota is per-origin. The Dart code swallows every storage error; the React port must do the same or a full disk breaks saving. |
| `ChangeNotifier` singleton read from anywhere | a React context + `useSyncExternalStore`, or a small external store (zustand/valtio). It **must** expose a synchronous `contains(id)` — the whole design rests on a card deciding its glyph during render, not in an effect. |
| singleton scoped to one app process | a browser has **many tabs**. Two tabs will diverge unless you listen for `window.addEventListener('storage', ...)` and re-hydrate. Flutter never had this problem and the Dart code has no reconciliation for it. |
| `MediaQuery.disableAnimationsOf` | `@media (prefers-reduced-motion: reduce)` |
| `ScaffoldMessenger.showSnackBar(duration: 2s)` | any toast; keep 2000 ms, right-aligned text, RTL container |
| `flutter_screenutil` 400x800 design | see `webapp/README.md`: *"on a desktop viewport it renders as a stretched phone"*. For a React rebuild, treat `.r/.w/.h` numbers as px at a 400 px column and design real breakpoints — do **not** transliterate the scaling. |
| `MaterialPageRoute` + shared-axis transition | the two screens become routes (`/saved/contractors`, `/saved/requests` — names not fixed by any code). The Android-only slide (§7 item 8) is cosmetic; a fade is an acceptable substitute, but the RTL direction matters: forward navigation arrives from the **left**. |
| `Phoenix.rebirth` on sign-out | a full reload, which in a browser *does* re-run the equivalent of `main()`. This accidentally fixes edge case §9.10 — decide deliberately whether to keep the leak (Flutter parity) or clear per-user state on sign-out (correct). |

### 10.3 Things to rebuild differently

1. **Parallelise the fan-out reads.** Replace the sequential `for (… await …)` with
   `Promise.all` over `getDoc`, or with `query(collection('users'), where(documentId(), 'in', chunk))`
   in chunks of 30. Sequential round trips are tolerable on a warm mobile cache and
   painful on a cold browser one.
2. **Firestore web persistence is opt-in and different.** `main.dart:53-57` sets
   `CACHE_SIZE_UNLIMITED` with mobile's default-on persistence. The web SDK needs
   `persistentLocalCache({ tabManager: persistentMultipleTabManager() })`, and it can
   fail (multi-tab, private browsing). Every "one read per saved item and nothing
   else" cost claim in the Dart doc comments assumes a warm cache; budget for cold.
3. **Decide the sync trigger.** Today sync happens exactly once, in `main()`, only
   if a phone was already stored. In a SPA there is no equivalent moment. Recommended:
   run the union sync on auth-state-resolved (which also closes the documented
   sign-in gap of `otp_page.dart:359-362`), and keep it a union so an offline save is
   never clobbered.
4. **Give المفضلة the requests page's loading and self-heal behaviour**, or
   deliberately keep the divergence. Right now one screen skeletons and prunes dead
   entries, the other spins and accumulates them forever.
5. **Either build the saved-listings screen or drop the store.** `savedGoods` is
   write-only in the app (§1.3). Shipping the same dead end on the web is a choice,
   not an inheritance.
6. **Reachability for guests.** The app's profile hides both screens from guests
   while letting them save. On the web, either expose the shortlist to anonymous
   visitors (the store already works for them) or hide the save control too. Do not
   reproduce the half-state by accident.
7. **URL-encode ids.** `+966500000001|2026-08-20 10:00:00.000` must be
   `encodeURIComponent`'d in any route or query string, and decoded before touching
   Firestore. Prefer keeping composite ids out of URLs entirely.
8. **Public reads are real.** Under both rule files anyone can `getDocs` any user's
   `saved`. If the web app is the first surface where that is discoverable (a
   shareable profile URL, say), treat it as a product decision rather than an
   implementation detail.
9. **Ordering.** Insertion order comes free from a `LinkedHashSet` in Dart. In JS,
   `Set` also preserves insertion order, so the same "oldest first" list falls out —
   but if you switch to an object/map keyed by id, or sort by the unused `savedAt`,
   you have changed visible behaviour.
10. **Write the mirror after the local commit, never before**, and never roll the
    local state back on a mirror failure. That ordering
    (`saved_contractors.dart:104-107`) is what makes the feature work offline and for
    guests, and it is the single most load-bearing decision in this area.

---

## 11. Open questions

1. `firebase.json` names `firestore.rules` as the deployed file, so §8.2 is live and
   §8.3 is staged — but I did not check the **actually deployed** rules in the
   Firebase console, only what the repo would deploy.
2. The exact `SnackBar` styling (background, elevation, margin, shape) is Material's
   default under `ColorScheme.fromSeed(seedColor: #306543)` — I did not resolve the
   generated container/`onSurface` colours to hex.
3. Whether `EachWorkerPage`'s app-bar heart and `ContractorCard`'s heart can be on
   screen simultaneously for the same phone (they would both repaint from the same
   notification) — plausible from the code but not observed running.
4. I did not test whether an offline Firestore `get()` with a cold cache resolves
   with `data() == null` or rejects. §9.3 states the risk as a consequence of the
   code path; the SDK's exact behaviour there is unverified.
5. No analytics or logging of save/unsave events was found; I did not search
   exhaustively for an analytics layer.
6. `savedAt` is written as a local-time `DateTime.now().toString()` with no timezone
   marker. Since nothing reads it, its format has no consumer today — but a web
   client writing ISO-8601 instead would be a silent schema divergence if a future
   feature ever sorts on it.
