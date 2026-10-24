# قسم العقارات — property listings

The moderated listings section: any signed-in user publishes a property of
any kind — a bed space to a mall — an admin approves or rejects it with a
reason, and approved listings appear on the home screen directly below the
sponsored strip, on the `/properties` board, and on a detail page. Saudi
real-estate advertising is regulated (REGA requires a licence per
advertisement, displayed with its expiry, plus a FAL licence for brokers),
so the licence block is required data and the review queue is where it is
enforced.

Source of truth for the catalogue (types → questions):
`mobile-app/lib/data/properties/property_schema.dart`, mirrored to
`webapp/src/lib/generated/propertySchema.ts` by
`node backend/tools/generate_property_schema.mjs` and pinned by the drift test in
`webapp/src/lib/__tests__/property.test.ts`.

## 1. Screens and entry points

App:
* Home feed — `PropertiesHomeSection` (header + horizontal strip of
  `PropertyCard`s) directly after `SponsoredStrip` in
  `lib/ui/widgets/home/home_feed.dart`; «عرض الكل» opens the board.
* Bottom tab `عقارات` (`_TabId.properties`) → `PropertiesPage` (the board:
  offer tabs, city/type filters, search, local price/area/rooms filters,
  FAB «أضف عقارك»).
* `PropertyPage` — detail: gallery, price, REGA disclosure strip, specs
  table, description, similar listings, call/WhatsApp bar, share, save
  heart, report via `ModerationMenu` (kind `property`).
* `PropertyFormPage` — the five-step composer (type+offer → location →
  generated specs → price+photos → licence+review), with a 7-day
  SharedPreferences draft.
* Profile → tile «عقاراتي» → `MyPropertiesPage` (status pills, rejection
  reason, renew warning, pause/deal/delete/edit actions).
* Admin tab → door «العقارات» → `PropertiesAdminPage` (filter chips,
  compliance facts per row, approve / reject-with-reason / delete).

Site (route parity): `/properties`, `/properties/[id]`, `/me/properties`,
`/me/properties/new` (`?edit=` resubmits/renews), `/admin/properties`, the
home section below the ads, the header nav link, the tile on `/me`, and the
«العقارات» section of `/me/saved`.

## 2. User journeys

* Publish: pick group → type → offer (a type only offers what makes sense;
  `wanted` posts skip photos and licence) → city (from `AllCities` only) +
  district + optional maps link / Places search (when a key is configured)
  → answer the generated questions (required ones gate the step) → price
  («على السوم» when empty) + ≥3 photos → advertiser role, REGA licence
  number + expiry (date picker), FAL when broker/agent, per-offer extra
  licence (tourism for daily rent, وافي for off-plan), disputes disclosure
  → live preview → submit ⇒ `pending`, admins get a doorbell notification.
* Review: admin opens the queue (default filter pending), sees the
  compliance box (advertiser, licence + expiry — red when lapsed, FAL,
  disputes), approves (→ published, author notified server-side) or rejects
  (preset Art. 7 reasons as one-tap chips + free text → author notified
  with the reason in the body) or deletes.
* Act on rejection: عقاراتي shows the reason in a red box → edit →
  resubmit ⇒ back to `pending`.
* Renew after licence lapse: the listing stops showing (`isLive` false);
  عقاراتي shows the amber warning; edit starts the licence fields EMPTY
  (per-advertisement licence) and resubmits through review.
* Owner lifecycle without review: pause/resume (`isActive`), mark the deal
  (`dealStatus`: متاح/محجوز/تم البيع — closed drops it from public
  surfaces, reserved stays visible), delete.
* Guests browse everything; publishing and hearts (Firestore mirror) need a
  session. A guest tapping the FAB gets a sign-in toast.

## 3. State model

`PropertiesCubit` (app-wide, bound in `HomePage.initState` like
`SponsoredCubit`): four lists, four cursors — strip (`_stripRaw`,
5-min TTL), board (`board` + server filters offerGroup/city/typeFilter),
mine, admin — plus `PropertiesActionSuccess/FailureState`. Board consumers
re-narrow with `buildWhen`. `myPendingCount` enforces the soft cap of 5
pending listings per author (client-side; the queue is the real control).

## 4. Firestore reads and writes

Top-level `properties/{autoId}` (~35 fields; queryable facts top-level,
per-type answers in the `specs` map ≤40 keys). Shortlist:
`users/{phone}/savedProperties/{propertyId}` (timestamp only).

Queries (all `orderBy('date', desc)`, cursor returned to the caller, page
15 / strip 6 with over-fetch for client-side `isLive`):
* strip: `status == approved` — index `(status, date)`
* board: `status == approved && offerGroup == X [&& city == Y]
  [&& propertyType == Z | in <group keys ≤13>]` — indexes
  `(status, offerGroup[, city][, propertyType], date)`
* عقاراتي: `ownerPhone == me` — `(ownerPhone, date)`
* admin: `status == F` or unfiltered — `(status, date)`
* similar: widest index, limit 5, ≤5 reads.

Writes: create at `pending` (review fields absent); owner
`isActive`/`dealStatus`; owner edit = full body + `status: pending` +
cleared review fields; admin decide = exactly
`status/reviewNote/reviewedAt/reviewedBy`; any session
`views: increment(1)` (deduped per device/tab, author excluded); delete by
owner or admin. Read budget: home strip 15, board page ≤24 (over-fetch),
detail 1 + 5 similar, queue 15/page (app) or 100 capped (site).

## 5. Cloud Function calls

`onPropertyDecided` (`onDocumentWritten properties/{id}`): guards on the
status transition, re-checks `MODERATOR_PHONES`, writes ONE inbox row with
deterministic id `propertyDecision|{id}|{reviewedAt}` via `create()`
(ALREADY_EXISTS absorbed), `createdAt: serverTimestamp()`, type
`propertyUpdate`, target `property`. Push rides `onNotificationCreated`.
The submit doorbell to admins is client-written
(`NotificationEvents.propertySubmitted`), like the ads. `deleteAccount`
sweeps `properties` by `ownerPhone` (top-level) and the `savedProperties`
subcollection.

## 6. Validation rules and error states

One message, first problem found. App copy = site copy; the load-bearing
ones: «اختر نوع العقار» / «اختر نوع العرض» / «اختر المدينة من القائمة» /
`validateSpecs` messages («أدخل عدد الغرف»، «…: أقل قيمة N»، «…: اختر من
القائمة») / «أضف 3 صور على الأقل توضح العقار» / «اكتب عنوانًا واضحًا
للإعلان — 5 أحرف على الأقل» / «اكتب وصفًا للعقار — 20 حرفًا على الأقل» /
«رقم ترخيص الإعلان العقاري مطلوب نظامًا…» / «حدد تاريخ انتهاء ترخيص
الإعلان» / «ترخيص الإعلان منتهي الصلاحية — أصدر ترخيصًا جديدًا» / «رقم
رخصة فال مطلوب للوسطاء والمفوضين» / «اذكر تفاصيل النزاع… الإفصاح مطلوب
نظامًا» / the pending cap «لديك 5 إعلانات قيد المراجعة…» / publish failure
«تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى» / session loss «انتهت جلسة
الدخول…». ContentFilter runs over title/description/district/notes.
Ceilings live in three places that MUST NOT DRIFT: `_Limits` (Dart),
`PROPERTY_LIMITS` (TS), `propertyFieldsOk` (rules).

## 7. Animations and transitions

Form steps: `PageView.animateToPage` 280ms easeOutCubic, swipe disabled.
Strip rows: `EntranceAnimation` per index. Cards: `PressableCard` dip /
`rise-in` on the site. No autoplay anywhere (the sponsored pager stays the
only mover on the home screen).

## 8. Authorisation

`firestore.rules` `match /properties/{propertyId}` + helpers
(`propertyFieldsOk`, `propertyOfferPairOk`, `propertyLicenceOk`,
`propertyPhotosOk`): create only as owner, born `pending`, review fields
absent, required fields present (title ≥5, city ≠ الكل, licence + expiry
non-empty unless `wanted`, ≥3 photos unless `wanted`, offer pair pinned,
lat/lng inside the Kingdom, specs `is map` ≤40). Update = three disjoint
branches (views +1 / owner `isActive`+`dealStatus` or full edit back to
pending / moderator's four fields, validated inline) — the heavy
validation runs only on the owner-edit branch after the first draft
tripped Firestore's 1,000-expression evaluation ceiling. Delete: owner or
moderator. Zero `get()`s. Notifications allowlist grew `propertyUpdate` +
target `property`. Tests: `backend/rules-tests/properties.test.js`
(`npm --prefix rules-tests run test:properties`, 34 cases including the
wanted-post ACCEPTANCE twin and the offer-pair denial).

## 9. Edge cases, races and guards

Unknown `status` → `pending` (fail closed); unknown type key survives with
generic label; licence expiry unreadable → treated as lapsed (closed),
listing's own `expiresAt` unreadable → still live (open — legacy shape);
`price 0` = على السوم; blocked authors filtered from strip/board
(`BlockedUsers` listener re-derives free); publish prepends locally
(`_mineFetched` guards the publish-seeded list); edit keeps `date` (no
queue jumping) and restarts the 60-day run; deciding from the pending tab
removes the row (`_applyFilterToAdminList`); view counting retries until
the write lands, author and guests excluded; `whereIn` capped ≤30; admin
queue cap stated on the site at 100.

## 10. Web conversion notes

Admin SDK reads via `src/lib/data/properties.ts` (`isLive` applied in the
data layer; board cached with `cachedListing` 900s; sitemap uses a
`select()` projection), client SDK writes (`PropertyForm`,
`MyPropertyActions`, `PropertyQueue`, and the Firebase engines of the save
heart, `save/firebaseSaveEngine.ts`, and of the view counter,
`views/firebaseViewEngine.ts`, which `SaveToggle` and `BumpPropertyViews`
load in a Firebase build). Detail page: `revalidate = 900`, `cache()` memo,
JSON-LD `RealEstateListing`, `robots noindex` for anything not live. The
five steps render as five sections of one form. Numbers via
`toLocaleString("en-US")`.

## 11. Open questions

* Maps: Places search + pin ship gated OFF (`MapsConfig` /
  `NEXT_PUBLIC` key absent). The interactive `google_maps_flutter` pin
  picker and a lite-mode detail map are the documented follow-up once the
  three restricted keys exist — an empty iOS key aborts at launch, which
  is why the plugin is not compiled in ahead of them.
* Follow-ups recorded in the plan: price sort, map-view board, wanted ↔
  listing matching fan-out, featured listings, `/properties/[city]` SEO
  pages, recently-viewed row, cost-estimator cross-links, in-app chat from
  a listing (parity decision: both ends ship call+WhatsApp only for now).
