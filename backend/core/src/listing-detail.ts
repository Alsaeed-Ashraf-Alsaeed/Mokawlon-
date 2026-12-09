// منصة مقاولون — H3, one listing's page.
//
// The click-through from H1, and the listings analogue of G5. Same split: the
// board carries what a grid tile needs, the detail page carries what a buyer
// needs to act — the seller's maps link, the full image set and the specs.
//
// ## NO PHONE IS PUBLISHED HERE ANY MORE (owner, 10 November 2026)
//
// This endpoint used to serve `contact_phone`, the number a buyer rang. «So that the
// contact should be through the app only», asked where it applies and answered «Everywhere
// a user contacts another user»: the call and WhatsApp buttons are gone, so the number is
// not selected, not carried and not declared. A buyer reaches the seller by the chat the
// app opens FROM the advert (`POST /api/v1/chats` {listingId}). `contact_phone` stays in
// `listings` for the owner's own edit form (`myListing`) and nobody else. The rule that
// the number never falls back to the login number is therefore moot here, and the test
// that pinned it now pins the opposite: `no-contact-numbers-published.db.test.ts`
// looks for the VALUE, in every body.
//
// ## THE ADDRESS ITSELF CAN BE A PHONE NUMBER, which is new
//
// H3 resolves two legacy forms, and one of them embeds the seller's number:
//
//     /marketplace/{ownerPhone}__{date}    624 sitemap URLs
//     /marketplace/{sha1-20}
//
// So for this endpoint the phone is in the REQUEST PATH, somewhere no response
// schema reaches. `mokawlon-e6` traced the whole path before this file existed
// and the answer is that the hazard is real and is NOT here:
//
//     the API           does not log request paths at all — `server.ts` sets
//                       `logger: false`, and the error handler takes `_req`
//                       unused, so not even an error carries the url
//     Caddy             fronts only the MinIO store, no `log` directive
//     the Referer       `Referrer-Policy: strict-origin-when-cross-origin`
//                       (next.config.ts), so the redirect's next request and any
//                       third-party subresource get the origin only
//     Vercel            YES. `proxy.ts` resolves `{phone}__{date}` in the Next
//                       middleware, so the phone-URL is a WEBAPP request and
//                       Vercel's platform log records the path. That is a layer
//                       no pino redact list touches, because it is the platform
//                       logging a URL rather than a named field.
//
// So the plan's §3 mitigation — pino redacting phone/code/refreshToken — is moot
// for this endpoint and would have read as coverage. The live seam is retention
// rather than disclosure: the 624 phone-URLs are already-public sitemap
// addresses, so the phone in the path is nothing new, but a request LOG RETAINS
// it, and a deleted account's phone-URL persists in access logs after the
// deletion that was supposed to erase the number. That is a PDPL question in
// Vercel's configuration, one layer out from this schema, and it is with the
// owner.
//
// What this file can do is answer a legacy address with a 301 to the canonical
// slug and never echo the address back in a body. It does both.
//
// `listings_live` does NOT carry `legacy_slug`, so the phone-bearing form cannot
// reach a response by inheritance — that hazard is already closed at the view,
// and this endpoint inherits the closure rather than re-implementing it.
//
// ## The specs are the third catalogue and the largest
//
//     property   48 owners = 45 types + 3 pseudo-groups   139 keys
//     project    21 owners = 15 types + 6                  93 keys
//     listing   150 owners = 144 types + 6                 221 keys
//
// (Counts as measured when this was written. Types are added to the
// catalogues and nothing keeps these numbers in step: the shape is the point,
// not the counts.)
//
// And its composition is the only one with TWO axes. `fieldsFor` in
// `listingSchema.ts` reads:
//
//     spec.fields + COMMON
//                 + (family === 'equipment' ? MACHINE : UNIT)
//                 + (group !== 'wanted' ? SUPPLY : [])
//                 + (group === 'rent'    ? RENT   : [])
//                 + (group === 'wanted'  ? WANTED : [])
//
// The first conditional keys off the TYPE's family, the rest off the OFFER's
// group — and `family` is two hops from the type: `listing_types.group_key` then
// `listing_groups.family_key`. 33 of the 221 keys are declared under no real
// type, so a read by `owner_key` alone drops them exactly as it would elsewhere.
import { type Queryer } from './properties.ts';
import { CLOSED_GOOD, TAKER_OF_A_GOOD } from './listings.ts';
import { RATING_SUMMARY_SCHEMA, ratingSummaryColumns, ratingSummaryFrom, type RatingSummary } from './ratings.ts';
import {
  type Catalogue, readCatalogue, compose, filterValues,
} from './spec-filter.ts';

/** How the caller's address matched. Anything but `slug` wants a 301. */
export type MatchedBy = 'id' | 'slug' | 'legacy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The six owner keys that are not listing types, and how each is selected.
 *
 * Written out rather than derived, for the reason D2's mapping is: the group
 * names and the owner keys are not the same strings in every case, and a
 * transformation that works for five of six fails silently on the sixth.
 */
const NOT_A_TYPE = {
  common: 'COMMON', machine: 'MACHINE', unit: 'UNIT',
  supply: 'SUPPLY', rent: 'RENT', wanted: 'WANTED',
} as const;

let catalogue: Catalogue | null = null;
/** `listing_groups.key` -> `family_key`. The second hop the composition needs. */
let familyOf: Map<string, string> | null = null;

/**
 * Loaded once per process. The deploy-time-snapshot caveat is argued in
 * `property-detail.ts` and applies identically; this is the third pair of caches
 * a restart has to clear.
 */
export async function loadListingCatalogue(db: Queryer): Promise<Catalogue> {
  if (catalogue) return catalogue;
  // `groupOf` here is the type's GROUP, which is only half of what the
  // composition needs — the family is one hop further, in `listing_groups`.
  catalogue = await readCatalogue(db, 'listing', 'listing_types', 'group_key');
  return catalogue;
}
export async function loadFamilies(db: Queryer): Promise<Map<string, string>> {
  if (familyOf) return familyOf;
  const { rows } = await db.query('SELECT key, family_key FROM listing_groups');
  familyOf = new Map(rows.map((r) => [String(r.key), String(r.family_key)]));
  return familyOf;
}
export const resetListingCatalogue = () => { catalogue = null; familyOf = null; };

/**
 * The two questions of a good that never take a written «أخرى: …»: `condition` and `deliveryScope`. The board FOLDS
 * them onto stored columns (`conditionFromOption`, `deliveryScopeFromOption`), and an answer with no fold is written as
 * nothing: a good invisible to the very filter it answered. The app never offers «أخرى» on them. THE SAME SET AS THE
 * APP'S `kListingFoldedKeys` (mobile-app/lib/data/marketplace/listing_schema.dart); a pin
 * (backend/etl/test/listing-folded-keys-pin.test.mjs) reads both and fails when they differ. Both doors and both
 * readers go through `filterListingSpecs`, so a written one is dropped on the way in (create, edit) and on the way out
 * (the page, the moderator's queue).
 */
export const LISTING_FOLDED_KEYS: ReadonlySet<string> = new Set(['condition', 'deliveryScope']);

/**
 * Keep only what the catalogue says this listing type may have.
 *
 * SUPPLY AND WANTED ARE MUTUALLY EXCLUSIVE and RENT is not. `group !== 'wanted'`
 * and `group === 'wanted'` partition the space, so exactly one of those two
 * always applies; `rent` adds a third block on top of SUPPLY. Reading the
 * generated function as "one of three" would be wrong — a rental gets SUPPLY and
 * RENT both.
 *
 * AN UNKNOWN FAMILY FALLS TO UNIT, matching `groupInfo(spec.group)?.family ??
 * "materials"` in the generated code: everything that is not equipment is
 * counted in units, and a group whose family cannot be resolved is not
 * equipment. That is a fallback rather than a guess — the alternative, dropping
 * both blocks, would lose the quantity questions every non-equipment listing
 * answers.
 */
export function filterListingSpecs(
  cat: Catalogue, families: Map<string, string>,
  categoryKey: string | null, offerGroup: string | null, specs: unknown,
  opts: { wholeIntegers?: boolean } = {},
): Record<string, unknown> {
  if (categoryKey === null) return {};
  const group = cat.groupOf.get(categoryKey);
  const family = group === undefined ? undefined : families.get(group);

  const owners: string[] = [NOT_A_TYPE.common];
  owners.push(family === 'equipment' ? NOT_A_TYPE.machine : NOT_A_TYPE.unit);
  if (offerGroup !== 'wanted') owners.push(NOT_A_TYPE.supply);
  if (offerGroup === 'rent') owners.push(NOT_A_TYPE.rent);
  if (offerGroup === 'wanted') owners.push(NOT_A_TYPE.wanted);

  const allowed = compose(cat, categoryKey, owners);
  if (allowed === null) return {};
  // «أخرى: …» is a good answer on a good, on the way in and on the way out (owner, 10 Nov 2026: "add other with every
  // select"; goods plan §7.4, GO 25 Nov 2026), exactly as on a property (`filterSpecs`, property-detail.ts): this
  // function is both doors' filter AND the public page's, so one flag covers the create, the edit and the page. See
  // `otherAnswer` in spec-filter.ts for the shape and what it refuses.
  // `wholeIntegers` is forwarded as the BOOLEAN and nothing else (`=== true`): a truthy non-true is off, and the default is
  // off, so the page and the queue, which pass nothing, show a fraction already stored. Only the two write doors
  // (listing-write.ts) pass `true`; a narrow option, not a spread, so no caller can override `allowOther`.
  return filterValues(allowed, specs, {
    allowOther: true, otherNotFor: LISTING_FOLDED_KEYS, wholeIntegers: opts.wholeIntegers === true,
  });
}

/**
 * Resolve an address to a listing the public may see.
 *
 * Mirrors `resolveProperty`, including the second look at the view after
 * `slug_resolve` answers. The legacy table records where an address WENT;
 * whether the destination may be shown is the view's question, and a listing
 * that has since sold, expired or whose seller was suspended resolves to an id
 * `listings_live` declines.
 */
export async function resolveListing(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: MatchedBy } | null> {
  const seen = (r: Record<string, unknown>, matchedBy: MatchedBy) => ({
    id: String(r.id),
    slug: r.slug === null || r.slug === undefined ? null : String(r.slug),
    matchedBy,
  });

  if (UUID.test(address)) {
    const { rows } = await db.query(
      'SELECT id, slug FROM listings_live WHERE id = $1::uuid', [address]);
    return rows.length > 0 ? seen(rows[0], 'id') : null;
  }

  const { rows } = await db.query(
    'SELECT id, slug FROM listings_live WHERE slug = $1', [address]);
  if (rows.length > 0) return seen(rows[0], 'slug');

  // Both legacy forms go through the same door: `slug_resolve` looks up
  // `legacy_slugs`, which the ETL filled with the `{phone}__{date}` and sha1-20
  // addresses alike. Neither shape is parsed here — an address this endpoint
  // does not recognise is a row in a table, not a pattern to match.
  const legacy = await db.query(
    "SELECT slug_resolve('listing'::notification_target, $1) AS id", [address]);
  const id = legacy.rows[0]?.id;
  if (id === null || id === undefined) return null;

  const live = await db.query(
    'SELECT id, slug FROM listings_live WHERE id = $1::uuid', [String(id)]);
  return live.rows.length > 0 ? seen(live.rows[0], 'legacy') : null;
}

/**
 * WHO MAY OPEN A CLOSED GOOD (goods P1b; the owner, 9 Dec 2026: «4-a», a sold, rented or met good still opens for its owner and its
 * taker, as a closed property does since 25 Nov, property-detail.ts CLOSED_PARTY_GATE). `listings_live` hides a good that closed by
 * its deal from everybody, so the person who TOOK it (the buyer, the renter, the supplier who met a wish) met the 404 every stranger
 * meets. A closed good is now opened by its OWNER and by its TAKERS, and by nobody else: a stranger, a guest and a person who only
 * wrote to it all meet the same miss as a good that never existed.
 *
 * ONE GATE, WRITTEN ONCE, used by the resolver and by the read, so the two cannot name different sets. `l` is the `listings` row:
 *   - approved, «تم البيع», not deleted ([CLOSED_GOOD]);
 *   - the caller is its owner, or a TAKER of a confirmed deal on it that was never reopened ([TAKER_OF_A_GOOD]): a good taken in
 *     parts has one per confirmed deal. A good closed by hand names no taker, so only its owner opens it;
 *   - for a taker, the owner is still visible (`owner_visible`): a suspended or deleted seller's good is nobody else's to read, as the
 *     live set says. The row policy (`listings_board`) is WIDER than this (it admits every approved good of a live owner), so this
 *     gate is the one refusing, and the owner-role tests hold it with no row policy at all.
 * `app_account_id()` is NULL for a guest, so a guest matches neither arm. Read as the CALLER, never on the pool.
 */
export const CLOSED_GOOD_PARTY_GATE = `${CLOSED_GOOD}
   AND (l.owner_id = app_account_id() OR (l.owner_visible AND ${TAKER_OF_A_GOOD}))`;

/**
 * The closed good `address` names, when the caller may open it ([CLOSED_GOOD_PARTY_GATE]): by id or by its canonical slug. A legacy
 * address is not resolved here: it answers a redirect only for a live good, and a closed one has no old link worth keeping. Call it
 * only AFTER {@link resolveListing} found nothing, and as the caller.
 */
export async function resolveClosedListing(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: 'id' | 'slug' } | null> {
  const byId = UUID.test(address);
  const { rows } = await db.query(
    `SELECT l.id, l.slug FROM listings l WHERE ${byId ? 'l.id = $1::uuid' : 'l.slug = $1'} AND ${CLOSED_GOOD_PARTY_GATE}`, [address]);
  if (rows.length === 0) return null;
  const r = rows[0];
  return { id: String(r.id), slug: r.slug === null || r.slug === undefined ? null : String(r.slug), matchedBy: byId ? 'id' : 'slug' };
}

/**
 * Whether Postgres holds ANY listing at a legacy address — live or not.
 *
 * `resolveListing` answers null both for an address nobody's listing ever had and for one
 * whose listing Postgres holds and hides, and until the write flip the website needs the
 * difference (6b, `mokawlon-47`): a listing approved on Firestore after the last load has
 * no row here at all, and its seller following «عروضي» should see it with a note that it
 * has not moved yet — whereas a row Postgres holds and hides (a suspended or deleted
 * seller) stays hidden from everyone.
 *
 * DISCLOSES NOTHING `resolveListing` DOES NOT: `slug_resolve` already returns the id of a
 * hidden listing's legacy address to the app role, and this answers only yes or no. It
 * knows legacy addresses only — the ETL writes one for every loaded listing's Firestore id
 * and every `{phone}__{date}` — so a uuid or a current slug answers false.
 */
export async function listingAddressHeld(db: Queryer, address: string): Promise<boolean> {
  const { rows } = await db.query(
    "SELECT slug_resolve('listing'::notification_target, $1) IS NOT NULL AS held", [address]);
  return rows[0]?.held === true;
}

export interface ListingDetail {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  categoryKey: string | null;
  offerType: string | null;
  offerGroup: string | null;
  condition: string | null;
  brand: string | null;
  model: string | null;
  quantity: number | null;
  minOrder: number | null;
  unitKey: string | null;
  unitRaw: string | null;
  price: number | null;
  priceText: string;
  priceUnit: string | null;
  priceNegotiable: boolean;
  vatIncluded: boolean;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  districtRaw: string | null;
  deliveryScope: string | null;
  deliveryAvailable: boolean;
  dealStatus: string | null;
  /** The seller's own maps link. The coordinate itself is published nowhere. */
  locationUrl: string;
  specs: Record<string, unknown>;
  images: string[];
  /** VIEW-COUNTS: the public counter (`content_view_counts`, H8), 0 when nobody has counted one; as G5 serves a property's. */
  views: number;
  postedAt: string;
  /**
   * S-C3 (owner, 12 Nov: «show the avatar of the one who published it, pressed -> their page»): the seller's name and picture,
   * the very ones their public profile shows through this listing (public_profile, 0427): `''` and null when they have none.
   * The app opens that profile by the listing (`/api/v1/profiles/by-listing/:id`), so no id travels here.
   */
  sellerName: string;
  sellerImageUrl: string | null;
  /**
   * The seller's ratings, the three kinds and the overall, the very card their public profile shows through this listing (owner,
   * 14 Nov 2026: «Show the publisher's stars on … the goods page»). From `public_profile`'s counters in this same read.
   */
  sellerRatings: RatingSummary;
  /**
   * Goods P1b: the caller TOOK this closed good (a confirmed deal of theirs on it, never reopened), so «مراسلة» opens THEIR chat with
   * the seller and never a new one (`openThreadByAdvert`). False for a live good, for its owner and for everyone else.
   */
  takenByYou: boolean;
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/**
 * H3's body.
 *
 * `location` — the coordinate — is absent, and unlike G5 there is no sibling
 * endpoint that publishes it. Properties have G3, which is why G5 can point at
 * it; listings have no pins endpoint at all, so a precise point here would be
 * the only place a listing's coordinate is published and nobody has asked for
 * one. `location_url` is carried for G5's reason: it is what the seller chose to
 * publish and it is what the current page shows.
 *
 * The seller's name and picture (S-C3) come from `public_profile` through this
 * listing's own door: the same values, under the same rule (none for a deleted or
 * suspended account), as the profile page the seller line opens. Never an id.
 */
export async function listingById(
  db: Queryer, id: string, closedParty = false,
): Promise<ListingDetail | null> {
  // `closedParty` reads the CLOSED good its owner or its taker may open ([CLOSED_GOOD_PARTY_GATE], re-asked HERE, so this read is
  // never the one that forgot it): from `listings` instead of the live view, and told who is asking. Fixed texts, never built from a
  // request. What the live-only definer below answers for a closed good is nothing (`public_profile` resolves a good through
  // `listings_live`, profile_subject 0460), so the ratings come back empty and the page draws none.
  const source = closedParty ? 'listings' : 'listings_live';
  const gate = closedParty ? `AND ${CLOSED_GOOD_PARTY_GATE}` : '';
  const takenByYou = closedParty
    ? `(l.owner_id <> app_account_id() AND ${TAKER_OF_A_GOOD})`
    : 'false';
  // THE SELLER'S NAME AND PICTURE. A live good reads them through the profile door the live page has always used (0427), which
  // answers only for a row `listings_live` shows. A closed good is no such row, so its party reads them from the account itself, AS
  // THEMSELVES: `accounts_read` admits the account of the person you have a conversation with (the taker has the one the deal was
  // agreed in) and your own, and nothing else, so what comes back is what the chat already shows. Only those two columns, never a
  // phone or an id (property-detail.ts reads a closed advert's publisher the same way).
  const seller = closedParty
    ? { name: `(SELECT nullif(app_trim(a.name), '') FROM accounts a WHERE a.id = l.owner_id)`,
        image: `(SELECT nullif(app_trim(a.image_url), '') FROM accounts a WHERE a.id = l.owner_id)` }
    : { name: 'pub.name', image: 'pub.image_url' };
  const { rows } = await db.query(
    `SELECT l.id, l.slug, l.title, l.description, l.category_key, l.offer_type,
            l.offer_group, l.condition, l.brand, l.model, l.quantity, l.min_order,
            l.unit_key, l.unit_raw, l.price, l.price_text, l.price_unit,
            l.price_negotiable, l.vat_included, l.city_id, l.region_id,
            l.district_id, l.district_raw, l.delivery_scope, l.delivery_available,
            l.deal_status, l.location_url, l.specs, l.posted_at,
            COALESCE((SELECT array_agg(i.url ORDER BY i.ordinal)
                        FROM listing_images i WHERE i.listing_id = l.id),
                     '{}') AS images,
            COALESCE((SELECT v.views FROM content_view_counts v
                       WHERE v.target = 'listing' AND v.content_id = l.id), 0) AS views,
            ${seller.name} AS seller_name, ${seller.image} AS seller_image, ${ratingSummaryColumns('pub')},
            ${takenByYou} AS taken_by_you
       FROM ${source} l
       -- S-C3: the header the profile shows through this door (0427); no row for a miss, so a LEFT join.
       LEFT JOIN LATERAL public_profile('listing', l.id::text) pub ON true
      WHERE l.id = $1::uuid ${gate}`, [id]);
  if (rows.length === 0) return null;
  const r = rows[0];

  const cat = await loadListingCatalogue(db);
  const families = await loadFamilies(db);
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
  // `quantity` and `min_order` are `NOT NULL DEFAULT 0`, so zero is the sentinel
  // for "not stated" — the same manufactured-absence H1 argues about at length.
  const stated = (v: unknown): number | null => {
    const n = num(v);
    return n === null || n === 0 ? null : n;
  };

  return {
    id: String(r.id),
    slug: str(r.slug),
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    categoryKey: str(r.category_key),
    offerType: str(r.offer_type),
    offerGroup: str(r.offer_group),
    condition: str(r.condition),
    brand: str(r.brand),
    model: str(r.model),
    quantity: stated(r.quantity),
    minOrder: stated(r.min_order),
    unitKey: str(r.unit_key),
    unitRaw: str(r.unit_raw),
    price: num(r.price),
    priceText: String(r.price_text ?? ''),
    priceUnit: str(r.price_unit),
    priceNegotiable: r.price_negotiable === true,
    vatIncluded: r.vat_included === true,
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    districtId: num(r.district_id),
    districtRaw: str(r.district_raw),
    deliveryScope: str(r.delivery_scope),
    deliveryAvailable: r.delivery_available === true,
    dealStatus: str(r.deal_status),
    locationUrl: String(r.location_url ?? ''),
    specs: filterListingSpecs(cat, families, str(r.category_key),
                              str(r.offer_group), r.specs),
    images: Array.isArray(r.images) ? r.images.map((u) => String(u)) : [],
    views: Number(r.views ?? 0),
    postedAt: iso(r.posted_at),
    sellerName: String(r.seller_name ?? ''),
    sellerImageUrl: str(r.seller_image),
    sellerRatings: ratingSummaryFrom(r),
    takenByYou: r.taken_by_you === true,
  };
}

/**
 * The response schema.
 *
 * `specs` is `additionalProperties: true` for the reason argued in
 * `property-detail.ts` — the serialiser cannot vary its shape per listing type,
 * and 221 keys across 144 types is the largest union of the three, so a static
 * declaration would be the emptiest possible filter.
 */
export const LISTING_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: ['string', 'null'] },
    title: { type: 'string' }, description: { type: 'string' },
    categoryKey: { type: ['string', 'null'] },
    offerType: { type: ['string', 'null'] },
    offerGroup: { type: ['string', 'null'] },
    condition: { type: ['string', 'null'] },
    brand: { type: ['string', 'null'] }, model: { type: ['string', 'null'] },
    quantity: { type: ['number', 'null'] },
    minOrder: { type: ['number', 'null'] },
    unitKey: { type: ['string', 'null'] }, unitRaw: { type: ['string', 'null'] },
    price: { type: ['number', 'null'] },
    priceText: { type: 'string' },
    priceUnit: { type: ['string', 'null'] },
    priceNegotiable: { type: 'boolean' },
    vatIncluded: { type: 'boolean' },
    cityId: { type: ['integer', 'null'] },
    regionId: { type: ['integer', 'null'] },
    districtId: { type: ['integer', 'null'] },
    districtRaw: { type: ['string', 'null'] },
    deliveryScope: { type: ['string', 'null'] },
    deliveryAvailable: { type: 'boolean' },
    dealStatus: { type: ['string', 'null'] },
    locationUrl: { type: 'string' },
    specs: { type: 'object', additionalProperties: true },
    images: { type: 'array', items: { type: 'string' } },
    views: { type: 'integer' },
    postedAt: { type: 'string' },
    sellerName: { type: 'string' },
    sellerImageUrl: { type: ['string', 'null'] },
    sellerRatings: RATING_SUMMARY_SCHEMA,
    takenByYou: { type: 'boolean' },
  },
  required: ['id', 'title', 'postedAt', 'specs', 'images', 'views'],
} as const;
