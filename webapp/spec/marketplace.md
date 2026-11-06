# سوق المواد والمعدات — construction marketplace

> **Paths into the app's Dart below may name its Firebase build,** which left the app with Firebase in API-ONLY
> (f4894927, owner 2 Nov 2026): such a path is the history this specification was written from, not a file to
> keep in step with. The app's live code is its API build (`mobile-app/lib/data/api/`).

The moderated marketplace for what a site is built out of and with: materials,
equipment, tools and spare parts, offered for sale, for hire, or wanted. Any
signed-in account publishes; a moderator approves or refuses with a reason;
approved listings appear on the home feed, on the `/marketplace` board and on a
detail page. Sellers are individuals and merchants alike, treated identically.

Source of truth for the catalogue (families → groups → types → questions):
`mobile-app/lib/data/marketplace/listing_schema.dart` — **146 types in 27
groups across 5 families**, of which 27 types and 5 groups are the «أخرى»
escape hatches: one per group, one group per family, and an `other` family for
what fits none of the four. Every list of choices in the catalogue offers
«أخرى» too, except «الحالة» and «نطاق التوصيل» — those two fold onto indexed
board enums, where an unfoldable answer is stored as `''` and disappears from
the filter that asked it. Mirrored to
`webapp/src/lib/generated/listingSchema.ts` by
`node backend/tools/generate_listing_schema.mjs` and pinned by the drift test in
`webapp/src/lib/__tests__/listing.test.ts`. The Dart-parsing half of that
generator is shared with the property catalogue's in `backend/tools/lib/dart_catalogue.mjs`.

Two ceilings govern the shape, and neither errors when crossed — they just
lose listings quietly, so both are pinned by tests:

* **Ten types per group.** A group is never stored; a group filter expands to
  an `in` over its leaf keys, sliced at ten in `listings_firestore.dart` and in
  `categoryKeys`. An eleventh type is simply never returned by its own group's
  filter. `heavyEquipment` hit ten, which is why `plantEquipment` was split out
  of it — safe, because only the type key is stored.
* **Sixty spec entries per form**, the `specs` cap in `firestore.rules`. The
  worst composition today is `towerCrane` under a monthly hire, at 39.

## 0. What this replaces, and why the whole thing was rebuilt

The previous feature was `users/{sellerPhone}/goods/{date}`: **ten fields, one
image, no category beyond a `wasLargeEquipment` boolean, no quantity, no unit,
no condition, no brand, no delivery, no availability — and no moderation of any
kind.** Two measurements from the production data, taken by
`backend/tools/migrate_goods.mjs --phase audit` over all 624 documents:

* **623 of 624 carry the literal string `comment` as their description**,
  because the app's publish sheet hardcoded `comment: 'comment'`.
* **60% of the titles are contractor service adverts rather than goods** — one
  account posted the same fence advert 43 times. 21% name no city; 29% no
  price. Nothing could have stopped any of it, because nothing looked.

`price` was free text, so the board could not sort by it. The document id was a
raw `DateTime.now().toString()`, and the site's slug embedded it together with
the seller's phone number — so **every marketplace URL on the site carried a
Saudi mobile number.**

## 1. Screens and entry points

App:
* Home feed — `ListingsCarousel` (header «سوق المواد والمعدات» + horizontal
  strip of `ListingCard`s) in `lib/ui/widgets/home/home_feed.dart`; «الكل»
  opens the board.
* الخدمات tab → shortcut card «سوق المواد» → `MarketplacePage` (the board:
  offer tabs, one counted filter toggle over city/category/condition/since/
  sort/more, search box, FAB «أضف عرضك»).
* `ListingPage` — detail: gallery, offer chip, price, meta line, the facts
  grid, every answered spec, description, seller, views, mediation note,
  message/call/WhatsApp bar, share, save heart, report via `ModerationMenu`
  (kind `good` — the stored kind, unchanged so existing reports are not
  orphaned).
* `ListingFormPage` — the five-step composer, with a 7-day
  `SharedPreferences` draft under `listingDraft|{phone}`.
* Profile → tile «عروضي» → `MyListingsPage` (status pills, refusal reason,
  expiry warning, pause/deal/delete/edit).
* Admin tab → door «سوق المواد والمعدات» → `ListingsAdminPage` (status filter
  chips, a per-row box naming what is thin, approve-for-a-run /
  refuse-with-reason / delete).

Site (route parity): `/marketplace`, `/marketplace/[slug]`, `/me/goods`,
`/me/goods/new` (`?edit=` resubmits), `/admin/listings`, the home section, and
the «السوق» section of `/me/saved`.

## 2. User journeys

* **Publish** (five steps, each gated, swipe disabled): family → group → type →
  offer (a type only offers what makes sense — a bag of cement is never hired,
  a tower crane is rarely sold by an individual) → the generated questions →
  sale unit + quantity + minimum order + price + price unit + negotiable →
  city (from `AllCities` only) + district + contact → title, description,
  brand, model, ≥1 photo → submit ⇒ `pending`, moderators get a doorbell.
  A «مطلوب» post is exempt from photos, quantity and price: it advertises a
  need, not a thing.
* **Review**: the moderator opens the queue (default filter pending), sees the
  box naming what is missing (no city / no price / thin description / no
  photos), approves **for a chosen run** counted from the decision rather than
  the submission, or refuses with a preset reason from `kListingRejectReasons`
  plus free text, or deletes.
* **Act on a refusal**: عروضي shows the reason in a red box → edit → resubmit
  ⇒ back to `pending`.
* **Owner lifecycle without review**: pause/resume (`isActive`), mark the deal
  (`dealStatus`: متاح/محجوز/تم البيع — sold drops it from public surfaces,
  reserved stays visible), delete. Marking a load of cement sold must not need
  a moderator, and the rules allow that pair of fields on its own.
* Guests browse everything; publishing and hearts (Firestore mirror) need a
  session. A guest tapping the FAB gets «سجّل الدخول لنشر عرض في السوق».

## 3. State model

`ListingsCubit` (app-wide, bound in `HomePage.initState` beside the sponsored
and property cubits): four lists, three cursors — strip (`_stripRaw`, 5-min
TTL), board (`board`, server filters offerGroup/city/category/since/sort), mine,
admin — plus `ListingsActionSuccess/FailureState`. Each surface re-narrows with
`buildWhen`. `myPendingCount` enforces the soft cap of **10** pending listings
per seller (client-side; the queue is the real control — counting per-seller in
rules would cost a billed read on the hot path).

Two orderings in that file are load-bearing and are pinned by tests:

* **The filter is recorded BEFORE the in-flight guard.** With the guard first, a
  chip tapped while a page was loading returned before the field was assigned:
  the chip did not take, the list did not change, and nothing said why.
* **The cursor advances on the last row the SERVER returned, not the last one
  kept.** Condition and the price window narrow the fetched page; cursoring on
  the last row kept would re-read everything they dropped, on every page.

## 4. Firestore reads and writes

Top-level `listings/{autoId}` (queryable facts top-level, per-type answers in
the `specs` map ≤ `kMaxSpecEntries` 60 — worst case asked is 39). Shortlist
reuses `users/{phone}/savedGoods/{listingId}`, whose ids the migration rewrote
onto the new listing ids so a pre-rebuild shortlist survives.

**The index budget is the design constraint.** `status` and `offerGroup` are
always in the query, because the offer group is a TAB that changes the page
rather than a filter on it — that alone is what holds this collection at
**15 composite indexes instead of 45**:

```
status, offerGroup,                       date DESC | price ASC | price DESC
status, offerGroup, category,             date DESC | price ASC | price DESC
status, offerGroup, placeTags CONTAINS,   date DESC | price ASC | price DESC
status, offerGroup, placeTags, category,  date DESC | price ASC | price DESC
status, date DESC                    (home strip + review queue)
ownerPhone, date DESC                (عروضي, across all tabs)
status, isActive, expiresAt          (the expiry sweep)
```

2 (place) × 2 (category) × 3 (sorts) = 12, + 3 maintenance = 15.

Server-side: `status`, `offerGroup`, `category` (one leaf key, or a group
expanded to ≤10 leaf keys via `whereIn`), `placeTags` (`array-contains`, one
clause answering both a city and its region), the `date` window (free — `date`
is already the ordering), and the price window **under a price sort only**
(Firestore allows one range field and the ordering owns it).

Post-fetch: liveness, condition, the price window under the date sort, brand,
delivery, the quantity floor, free text. Adding any of these to the query means
adding indexes first — the third optional server filter doubles the family from
12 to 24.

Writes: create at `pending` (`views` and the review fields absent — the rule
refuses the write if any is present); owner `isActive`/`dealStatus`; owner edit
= full body + `status: pending` + cleared review fields; moderator decide =
exactly `status/reviewNote/reviewedAt/reviewedBy/expiresAt`; any session
`views: increment(1)` (deduped per device, seller excluded); delete by owner or
moderator. Read budget: home strip 6, board page 15 (+15 on each scroll to the
bottom), detail 0 (the listing travels with the tap) + 1 write for the view
bump, queue 15/page (app) or 100 capped (site).

## 5. Cloud Function calls

`onListingDecided` (`onDocumentWritten listings/{id}`): guards on the status
transition rather than the event — an edit, a view bump and an owner pause all
land there too — re-checks `MODERATOR_PHONES`, ignores a moderator deciding
their own listing, and writes ONE inbox row with the deterministic id
`listingDecision|{id}|{reviewedAt}` via `create()` (ALREADY_EXISTS absorbed),
`createdAt: serverTimestamp()`, type `listingUpdate`, target `listing`. Push
rides `onNotificationCreated`. The submit doorbell to moderators is
client-written (`NotificationEvents.listingSubmitted`), like the ads and the
properties.

## 6. Validation rules and error states

One message, the first problem found; `_submit` re-runs every step, because an
edited draft can carry a stale answer behind an already-passed gate. App copy =
site copy. The load-bearing ones: «اختر القسم» / «اختر الصنف» / «اختر نوع
العرض» / `validateListingSpecs` messages, including the one no single field can
see — «أقل كمية للطلب أكبر من الكمية المتوفرة» / «اختر وحدة البيع» / «أدخل
الكمية» / «أدخل سعراً صحيحاً بالريال، أو اتركه فارغاً («السعر عند الطلب»)» /
«اختر المدينة من القائمة» / «أدخل رقم التواصل» / «اكتب عنواناً واضحاً للعرض —
5 أحرف على الأقل» / «أضف 1 صورة على الأقل توضح المعروض» / the pending cap
«لديك 10 عروض قيد المراجعة…» / «تعذر إرسال العرض، برجاء المحاولة مرة أخرى» /
«انتهت جلسة الدخول…». `ContentFilter` runs over title/description/brand/
model/district.

A failed send is worded by whose failure it is (the phone lane's P-45,
5efea248): the app's form and «عروضي» both read it through
`ListingsCubit.failureText`. On the API build both front ends say the server's
reason or code in the app's words — the cap's refusal (409, `too_many_pending`)
as the cap's sentence above, the API's 503 as «الخدمة غير متاحة حالياً، برجاء
المحاولة لاحقا» (`kApiMessages`; the site's `composerMessage` over
`SIGN_IN_MESSAGES`), any other code those tables name in its own sentence, and
one they do not name as «تعذر إرسال العرض، برجاء المحاولة مرة أخرى» (the site's
`SEND_FAILED`, which the app's form passes as its own words). On the Firebase build the app says the rules' refusal
as «رُفض الحفظ — تأكد من اكتمال الحقول المطلوبة» and Firestore's offline as «لا
يوجد اتصال بالإنترنت، حاول مرة أخرى». The site's Firebase engine says the refusal
in the same words, with a full stop for the dash and one at the end («رُفض الحفظ.
تأكد من اكتمال الحقول المطلوبة.», `REFUSED_BY_RULES`), and says both no connection
and any failure nothing names in its general sentence («تعذّر الحفظ، حاول مرة
أخرى.», `SAVE_FAILED`), where the app's form says its own «تعذر إرسال العرض، برجاء
المحاولة مرة أخرى» for one nothing names. Those three are the exceptions to "app
copy = site copy" above — so «تعذر إرسال العرض…» in the list holds on the API build
only — on the Firebase build alone, and are left as they are because that build is
the old one. «عروضي»'s words differ as well: for a failure nothing names, the app's
`otherwise` is «تعذر تنفيذ العملية، حاول مرة أخرى» and the site says `apiMessage`'s
sentence on the API build; on Firebase the site says `RUN_FAILED` («تعذّر التنفيذ،
حاول مرة أخرى.») for every failure, the rules' refusal and no connection included,
where the app says the two sentences above (outstanding).

Ceilings live in three places that MUST NOT DRIFT: `_Limits` (Dart),
`LISTING_LIMITS` (TS), `listingFieldsOk` (rules).

Two **folds** from the catalogue's Arabic answers onto the stored enums the
board filters on — `condition` (7 options → 5 values) and `deliveryScope` —
live in the two MODELS, not in the two forms, because a fold only a form knows
is a fold nothing can test. `deliveryAvailable` is DERIVED from the scope and
never asked separately: the site's form once asked both, and a seller who
answered «بدون توصيل» and ticked «التوصيل متاح» got a listing the filter
returned and the page contradicted.

## 7. Animations and transitions

Form steps: `PageView.animateToPage` 280ms easeOutCubic, swipe disabled so
navigation cannot skip a gate. Strip rows: `EntranceAnimation` per index.
Cards: `PressableCard` dip / `rise-in` on the site. No autoplay.

## 8. Authorisation

`firestore.rules` `match /listings/{listingId}` + helpers
(`listingFieldsOk`, `listingOfferPairOk`, `listingPhotosOk`): create only as
owner, born `pending`, review fields and `views` absent, offer pair pinned,
`city in placeTags`, ≥1 photo unless `wanted`, `price` a NUMBER, specs
`is map` ≤60. Update = four disjoint branches (views +1 / owner pause+deal /
owner full edit back to pending / moderator's five fields).

`listingFieldsOk()` was cut from 66 conjuncts to 34 — identity, query keys and
abuse ceilings only — after the first draft tripped Firestore's
**1,000-expression evaluation ceiling**. Splitting into separate `allow update`
clauses did NOT help: the budget is per request, shared across every rule that
matches. Zero `get()`s.

Every enum carries `''` as an explicit "unstated" member — `condition`,
`priceUnit`, `deliveryScope`. That one list element is what lets a single
ruleset govern both the 624 migrated documents, which have nothing to say about
their condition, and new ones, with no grandfather branch.

Notifications allowlist grew `listingUpdate` + target `listing`. Tests:
`backend/rules-tests/listings.test.js` (`npm --prefix rules-tests run test:listings`,
31 cases — including that a price as a STRING is refused, that `condition: ''`
is ALLOWED, and that 42 spec entries fit).

## 9. Edge cases, races and guards

Unknown `status`/`offerType`/`condition` → safe default (fail closed on status,
closest-in-group on offer); unknown category key survives with its raw key as
the label; `expiresAt` unreadable → still live (open — the migrated stamps come
from an older build, and a malformed date must not unpublish approved content);
`price 0` = «السعر عند الطلب», and a price window EXCLUDES it rather than
letting it lead an ascending list; `priceText` holds the seller's own wording
verbatim and is never parsed, which is what made the price migration lossless;
publishing prepends locally so the seller sees it immediately; an edit keeps
`date` (no queue jumping) and restarts the run; deciding removes the row from
the queue; the view bump is deduped per device and excludes the seller; a card
with no city draws no location pin at all (21% of the migrated listings), and a
card with nothing to say in its meta line falls back to the seller's name
rather than repeating the offer chip.

**Migrated identity.** New listings get Firestore auto-ids; the 624 migrated
ones got the first 20 hex of `sha1(ownerPhone + '|' + date)` — opaque,
indistinguishable from an auto id, and idempotent by construction, which is
what lets the copy phase be resumed after a partial failure. The old identity
survives as `legacySlug`, and `/marketplace/{phone}__{date}` resolves through
it and **308s** to the canonical URL. That redirect lives in `proxy.ts`
(middleware) and not in the page. It was put there because the board's
`loading.tsx` then wrapped the listing page too and streamed the shell before
`permanentRedirect` could set a status, so the instruction ended up in the RSC
payload where crawlers do not read it. Since PRE-1 that skeleton wraps the
board alone (`marketplace/(board)/loading.tsx`), so the page's own fallback
(`listingPage.ts`) is no longer streamed; the proxy still answers first. Notification deep links written before
the rebuild carry the composed `{ownerPhone}/{date}` target and resolve through
the same field.

The collection is **not** called `goods`. A root `/goods` collection is matched
by the existing `collectionGroup("goods")` query and by the wildcard rule
`match /{path=**}/goods/{goodDate}`, so every shipped build would immediately
start rendering new listings — `pending` and `rejected` ones included —
bypassing moderation on the whole install base while looking enforced on new
clients. Old builds are walled off by the existing version gate.

## 10. Web conversion notes

Admin SDK reads via `src/lib/data/listings.ts` (`isLive` applied in the data
layer; board cached 900s; over-fetch `limit*2` with the cursor on the last row
SHOWN, and a typed cursor under the price sort), client SDK writes
(`ListingForm`, `MyListingActions`, `ListingQueue`). Detail page:
`revalidate = 900`, `cache()` memo, `robots noindex` for anything not live —
and `generateMetadata` withholds the title too, not only the body, or a
non-live listing leaks into `<title>` and `og:`. The five steps render as five
numbered sections of one form whose numbers shift so it never shows «١ ٢ ٤ ٥».
Numbers via `toLocaleString("en-US")`.

## 11. Outstanding

* `backend/tools/migrate_goods.mjs --phase purge` is held back 90 days — the legacy
  `goods` documents are the rollback. Until it runs, the three `goods` indexes
  and their `fieldOverrides` stay, and the old Flutter screens
  (`goodes_page`, `full_good_page`, `my_goods_page`, `good_card`,
  `goods_carousel`, `save_good_button`, `showAddGoodSheet`) sit unreachable but
  undeleted, as do `GoodCard.tsx` / `GoodForm.tsx` / `MyGoodActions.tsx` on the
  site.
* **142 of the migrated listings would be refused if their owner edited them**
  — 131 name no city, 13 have a title under 5 characters. They are live and
  readable; the first edit is where the seller meets the new floor.
* Deliberate asymmetries: the app's board has a free-text search box over the
  fetched page and the site's does not; the app enforces the pending cap and
  the site does not, because replicating a client-side courtesy there would
  cost a billed read on every load of the new-listing form.
