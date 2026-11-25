// منصة مقاولون — G1, the public property board.
//
// THE LEAD PRODUCT GETS ITS FIRST ENDPOINT. The owner redirected the product on
// 6 September: the property board is the main functionality and contractors are
// the secondary half. Three routes existed before this one and all three were in
// the secondary half. `mokawlon-2f`'s framing is the one that decides build
// order — the question is never "which feature next" but WHICH SURFACE CAN STOP
// READING FIRESTORE, and a surface cannot switch over on an endpoint serving six
// rows while its main page still reads Firestore for six hundred.
//
// The three defences are the ones argued at length in `contractors.ts`: the view
// chooses the columns, the database applies its rules as the API's own login,
// and the response schema drops what it does not name. None of the three is a
// permission. What is particular here is that `properties_live` carries MORE
// than a board may publish, and unlike `request_board` that is correct — the
// same view serves the detail page, which needs what a card must not show.
//
// SO NAME THE ASSUMPTION PRECISELY, because "we assume nobody wildcards it"
// reads as the bet `f0a8b4f` lost and is not that bet. What `f0a8b4f` was about
// is a view written `SELECT alias.*`, which inherits every column the TABLE
// grows afterwards — a disclosure decided in a migration nobody is reading, by
// somebody adding a column. `properties_live` names every column it has, so
// that mechanism cannot recur here at all. What remains is a future ROUTE
// writing `SELECT * FROM properties_live`, and that is visible in the diff of
// the route's own file, next to the schema that would also have to be widened to
// serve it. A weaker exposure, and a different one. (`mokawlon-2f` drew the
// distinction; the comment previously blurred them.)
//
// AND IT IS NO LONGER A HOPE. `mokawlon-3a` pointed out the asymmetry that
// matters: for `listings` the login phone is REVOKED from `mokawlon_app`, so a
// careless wildcard view fails closed with "permission denied" — a mechanism.
// These five columns cannot be revoked, because G5 is the endpoint that serves
// them. So the belt is a catalogue guard instead:
// `backend/db/test/0080_properties.test.mjs` holds each of them to appearing in
// a NAMED view and no other, read through `pg_depend`/`pg_rewrite` — which is the
// only instrument that works, since Postgres expands a wildcard at CREATE VIEW
// and the stored definition never contains one. A new view over `properties`
// that carries a contact number reds there.
//
//   contact_phone     the advertiser's number. A card does not dial anybody; the
//                     detail page does. Leaving it in the view and out of this
//                     schema is the deliberate split, and it is the opposite of
//                     the `request_board.location` decision — there NO consumer
//                     needed the column, so it left the view. Here G5 needs it.
//   national_address  the Saudi short code for a specific building. More precise
//                     than the district a card shows, and precision is the whole
//                     objection.
//   location          a `point`, and `location_url` a map link. G3 is the
//                     endpoint that publishes pins, with a bbox and a cap; a
//                     board card carrying a coordinate would make G3's limits
//                     decorative.
//   specs             free-form `jsonb`, up to 40 keys, written verbatim from
//                     Firestore. See the note on `rooms` below.
//   owner_id          publishing it lets anyone group every advert by the same
//                     advertiser. D1 refuses `customer_id` for that reason and
//                     the argument carries: `advertiser_role` says whether this
//                     is an owner, a broker or an agent, which is what a buyer
//                     needs, without a stable handle to join on.
//   fal_license_number, extra_license_number, rights_notes, has_disputes
//                     rights disclosure. These belong on the detail page, where a
//                     buyer is deciding, and not on a card.
//   review_note       the OWNER reads it, on their own list (G12) and nowhere
//                     public — it is the only place they learn why an
//                     advertisement was rejected. A moderator reads it in the
//                     queue (G13). Neither is this board.
//   reviewed_by       operational. NO APPLICATION SELECT LIST NAMES IT — seven
//                     test select lists do, reading a decision back, and that is
//                     all. Publishing it would say which moderator refused which
//                     advertisement.
//
//                     Measured scope, because the first version of this line
//                     said "no select list in the repository" and that is false:
//                     `git grep reviewed_by|reviewedBy` is a couple of hundred
//                     lines across ~68 files, and NOT ONE of them is an
//                     application selector. Both Firestore front ends parse
//                     `reviewedBy` into their models and the admin queues WRITE
//                     it; no page renders it, and
//                     `webapp/src/lib/__tests__/propertyDetail.test.ts` asserts
//                     it is absent from the detail page. So it is off every
//                     rendered surface, which is not the same claim as reaching
//                     nobody.
//
//                     THE ABSOLUTE LINE COUNT IS DELIBERATELY NOT HERE. It was,
//                     and it was self-invalidating: the sentence quoting it is
//                     itself counted, so writing "205 lines" took the total to
//                     210 and a reader checking the claim got a mismatch on
//                     their first try, in the one line that exists to be
//                     checkable. The figures that carry the argument — SEVEN
//                     select lists, NONE of them an application selector — do
//                     not move when somebody writes the word. Verify with:
//                       git grep -nE 'SELECT[^;]*reviewed_by' -- .
//                     (`mokawlon-a0`, batch 25. Same family as citing file:line
//                     across files.)
//
// THE PAIR ABOVE USED TO BE ONE LINE, and it said both columns "are operational
// and belong to nobody outside the queue." That was true when it was written and
// G9/G12 made half of it false: `myProperties` selects `review_note` and gives it
// to the owner, correctly — `myListings` has done the same since batch 21.
//
// The defect was the SENTENCE, not the code, and it is the kind no diff reaches:
// a claim of the form "X reaches nobody outside Y" is a claim about a SET OF
// READERS, so it is falsified by ADDING one, in another file, which no test and
// no type-check can see. Split rather than deleted, because it was false for
// `review_note` and is still true of `reviewed_by`. (`mokawlon-a0`, batch 25.)
//
// AND THE REPLACEMENT WAS WRONG THE SAME WAY, one iteration later, which is why
// the scope is spelled out above rather than asserted. My grep ran over the
// application selectors in three directories; the sentence I wrote from it
// claimed the repository. A CLAIM'S SCOPE IS THE SCOPE OF THE INSTRUMENT THAT
// CHECKED IT — and the person most likely to overreach is the one who has just
// understood the lesson, writing the fix in the same breath. It was caught by
// pointing the original detector at the NEW sentence instead of at the old
// defect, which is the habit worth copying: when a fix is PROSE, verifying it is
// not reading it and agreeing.
//
// WHAT IT DOES PUBLISH AND WHY, for the one that looks out of place:
// `ad_license_number` is on the card TODAY — `webapp/src/components/PropertyCard.tsx`
// renders it — and that is not an oversight to be tidied away. REGA م٨/١١
// requires the advertising licence number to appear on the advertisement. It is
// a regulatory disclosure, so a board that hid it would be less compliant than
// the Firestore page it replaces, not more private.
//
// ROOMS AND BATHS ARE READ FROM FOUR PROMOTED COLUMNS, NEVER FROM `specs`. The
// counts are `spec_fields` of kind `integer` whose values live
// in `specs`, written verbatim from Firestore, so a value under `rooms` may be the
// number 3, the string "3", "٣", or a sentence. A filter written over `specs`
// either raises 22P02 on the first row that is not a numeral, turning it into a
// 500 that depends on which rows matched, or — guarded by `jsonb_typeof` — drops
// the untyped rows with no signal.
//
// So four were promoted instead. Since `0204`, `rooms`, `bedrooms`, `bathrooms`
// and `floors` are columns of `properties` and of `properties_live`, generated
// from `specs` by `spec_count()` — the same reading as the website's `specCount`.
// The card carries all four and G1 filters on them. `livingRooms` was not
// promoted and is still only a key in `specs`.
//
// WHAT IS PUBLISHED AND FILTERED is `publishedCount` below: a count the TYPE
// declares, inside its range. The website, G1 and G5 run the same cases
// (`backend/db/test/room-count-cases.json`):
//   - rooms reads the GREATER of the published rooms and bedrooms — no type declares
//     both, so this is rooms, or bedrooms for a chalet or a rest house;
//   - a listing that states no count passes no threshold: a NULL comparison is
//     not true;
//   - a hotel states its rooms under `roomsCount`, and since 0209 that IS its rooms:
//     the column reads it, the card shows it and the rooms threshold counts it
//     (owner, 17 Sep 2026, reversing 5b-i). `ROOMS_KEY_BY_TYPE` below; cases;
//   - `spec_fields` allows 0, and both readings store a stated zero as NULL, so
//     the route accepts thresholds from 1.
//
// THE PLAN, MEASURED — AND A READING OF IT THAT WAS WRONG. My fixture of 50,000
// adverts showed the app role scanning the whole board while the owner read 17
// rows, and I put it down to the board policy. `mokawlon-3e` measured on 55,000
// adverts with 4,964 owners, every type and offer, and MIXED deal statuses: as the
// app, G1 is an ordered Index Scan on properties_board, 627 buffers. My fixture had
// every advert `available`. Under row security the planner estimates `deal_status
// <> 'closed'` from the distinct count alone, and one distinct value estimates no
// rows, so a sort looks cheaper than the ordered scan. Loading three statuses into
// the unchanged schema removes it.
//
// What is left is a CONDITIONAL hazard, not this board's normal plan: whenever
// `deal_status` holds one value in pg_stats — plausibly just after a load with no
// closed or reserved advert — the app role scans the whole offer group, with
// `account_is_live` on every row. It is fixed in the view, not here.
//
// The room filter is a Filter on the ordered scan (3e: rooms ≥ 3 removed 15 rows,
// rooms ≥ 7 removed 498). `publishedCount` costs about two buffers a lookup and
// changes no plan (3e). A threshold nothing meets used to walk the whole offer group
// paying those lookups on every row; the raw prefilter in `listProperties` and the
// statistics 0208 adds make it ~2,700 buffers — still proportional to the group.
// 0207 made the views' deal-status condition an equality list, so a one-valued column
// no longer takes the app role off the ordered index.
//
// IT STILL DID, through an index, until 0492. The moderators' «المنشورة» history index
// (`properties_history_published`, 0425) said `deal_status <> 'closed'`, and with a
// one-valued column that predicate is estimated at no rows, so a walk of the index
// looked free: with any filter that narrowed a type's slice, G1 walked every approved
// advert and sorted them (3,825-145,314 buffers at 50,000 adverts, against 403-708).
// 0492 names the open deals there too. Two filters still cost the slice under row
// security, and it is the policy's doing, not an index's: a type's own questions and a
// price bound read against its sort (0492's header).
//
// SO THE API READS G1 AS THE OWNER (0493), through `property_board_page`, whose
// statement is `listProperties`' own with the two policies' arms as its gate
// (`propertyBoardPage` below). The website's board still sends `listProperties`, under
// row security, until the site lane switches it.
import {
  encodeCursor as encode, decodeOrder, cursorFor, BadCursorError, type OrderKey,
} from './cursor.ts';

// Re-exported so a caller of this module does not have to know where the class
// lives; it is the SAME class the requests board throws, which is the point.
export { BadCursorError };

export interface Queryer { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }

/**
 * THE TAKER OF A CLOSED ADVERT, written once (pwJ review N3): the confirmed deal that closed it and was never reopened (`reopened_at`:
 * the very definition «عقاراتي» names a taker by, 0424), whose taker is the caller. SQL over a `properties p`; `property_deals_party`
 * (row security) bounds it again underneath, and the owner-role tests hold THIS predicate itself. Used by the closed page's gate
 * (property-detail.ts CLOSED_PARTY_GATE), the page's `takenByYou`, and the taker's chat (chat.ts openTakenPropertyThread): three readers of
 * one fact, so they cannot name different people.
 */
export const TAKER_OF_THE_CLOSING = `EXISTS (SELECT 1 FROM property_deals d
         WHERE d.property_id = p.id AND d.taker_id = app_account_id() AND d.state = 'confirmed' AND d.reopened_at IS NULL)`;

/** An advert that CLOSED and is still the advert it was: approved, closed, not deleted. SQL over a `properties p`. */
export const CLOSED_AD = `p.status = 'approved' AND p.deal_status = 'closed' AND p.deleted_at IS NULL`;

export interface PropertyCard {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  propertyType: string | null;
  offerType: string | null;
  offerGroup: string | null;
  advertiserRole: string | null;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  districtRaw: string | null;
  area: number | null;
  price: number | null;
  priceNegotiable: boolean;
  dealStatus: string | null;
  adLicenseNumber: string | null;
  adLicenseExpiry: string | null;
  /**
   * The ad licence was CHECKED at REGA (`properties.ad_licence_check_id IS NOT NULL`, 0484): the one fact «إعلان موثّق» stands on
   * (the owner, 25 Nov 2026: «ad should be verified to display it is verified»). A typed number that was never checked is not
   * verified, so the card's mark reads this and never the number. `card()` says false; {@link withLicenceChecks} says the rest.
   */
  adLicenceChecked: boolean;
  coverImage: string | null;
  postedAt: string;
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floors: number | null;
}

/**
 * The orderings this board offers.
 *
 * THREE, NOT ONE, WHICH IS WHY THE CURSOR NAMES ITS SORT. D1 argues that a name
 * on a single-ordering board is a field that can only hold one value and reads
 * like a check without being one. The inverse applies here: a cursor minted
 * under `priceAsc` and replayed against `newest` would compare a price to a
 * timestamp, and `decodeCursor` refuses the mismatch rather than paging through
 * nothing.
 */
export const SORTS = ['newest', 'oldest', 'priceAsc', 'priceDesc'] as const;
export type Sort = (typeof SORTS)[number];

export interface PropertyQuery {
  offerGroup?: string;
  type?: string;
  /**
   * Several type keys at once — a whole `PropertyGroup`, as the website's board
   * offers (5d). On G1's querystring as `types` since 53c (the phone cannot call
   * in-process as the website does). Empty matches nothing, never everything:
   * a group whose types all left the catalogue is not a request for every type.
   */
  types?: readonly string[];
  city?: number;
  region?: number;
  district?: number;
  priceMin?: number;
  priceMax?: number;
  areaMin?: number;
  areaMax?: number;
  postedAfter?: string;
  rooms?: number;
  baths?: number;
  /** Floors at least this many, as the card publishes them (0490; the fourth count, beside `rooms` and `baths`). */
  floors?: number;
  /**
   * The ONE type's own questions (pfields batch 4, 0490), already checked against the catalogue by
   * `parseSpecFilter` (property-spec-filter.ts): never built from a request here.
   */
  specFilters?: readonly SpecFilter[];
  sort?: Sort;
  limit?: number;
  cursor?: string;
}

/**
 * A filter on one question of one type, as `parseSpecFilter` builds it after checking it against the catalogue:
 *
 *   choice   a `choice` answer that is one of `values` (each a declared option)
 *   choices  a `multiChoice` answer holding any of `values`, and published as a whole (`options` are the declared
 *            ones: an answer G5 drops for one bad element must not be found through its good ones)
 *   yes      a `boolean` answered yes
 *   between  an `integer`/`decimal` answer from `lo` to `hi`, where the range is the user's bounds INSIDE the
 *            declared one — so a value the page drops for being out of range is never matched
 */
export type SpecFilter =
  | { key: string; op: 'choice'; values: readonly string[] }
  | { key: string; op: 'choices'; values: readonly string[]; options: readonly string[] }
  | { key: string; op: 'yes' }
  | { key: string; op: 'between'; lo: number; hi: number };

/**
 * One spec filter as SQL over `properties_live p`. Every value goes through [push]; the key too, so a key is data
 * and never text in the statement. 0490's `property_map_pins` holds each of these as a template, and
 * `api/test/property-pins.db.test.ts` renders this function and finds each one there; 0493's `property_board_sql`
 * writes them too, and `api/test/property-board-page.db.test.ts` holds its statement to `listProperties`' own.
 *
 * A yes, a choice and a multiChoice ask whether specs CONTAINS the answer (0494): `spec_answer_is` and
 * `spec_answer_holds` turn the key and the options into the one-key objects (`{"k": "o"}`, `{"k": ["o"]}`). They are
 * IMMUTABLE, so the planner evaluates them over the bound values while it plans and estimates `@>` from the column's
 * statistics, and the index on specs can answer a rare one. The options go as one JSON array, which is how the
 * definers read them out of their spec argument.
 */
export function specFilterClause(f: SpecFilter, push: (v: unknown) => string): string {
  const k = `${push(f.key)}::text`;
  switch (f.op) {
    case 'choice':
      return `(p.specs @> ANY(spec_answer_is(${k}, ${push(JSON.stringify([...f.values]))}::jsonb)))`;
    case 'choices':
      return `(p.specs @> ANY(spec_answer_holds(${k}, ${push(JSON.stringify([...f.values]))}::jsonb))`
        + ` AND spec_choices_published(p.specs -> ${k}, ${push([...f.options])}::text[]))`;
    case 'yes':
      return `(p.specs @> ANY(spec_answer_is(${k}, '[true, "true"]'::jsonb)))`;
    case 'between':
      return `(spec_number(p.specs -> ${k}) BETWEEN ${push(f.lo)}::numeric AND ${push(f.hi)}::numeric)`;
  }
}

export interface PropertyPage { items: PropertyCard[]; nextCursor: string | null }

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 15;

/**
 * ZERO IS A SENTINEL ON THIS TABLE — FOR `area`, AND NO LONGER FOR `price`.
 *
 * `area` is `numeric NOT NULL DEFAULT 0`, so "area not given" is stored as 0
 * rather than as absence. `price` WAS the same and is now nullable: the owner
 * aligned it with `listings.price` and `sponsored_ads.price`, which had both
 * expressed absence as absence all along. So this helper now serves one column,
 * and the price path reads `p.price` and `p.price IS NULL` directly. The ETL's own
 * notes list the phrases that get there: «السعر بعد المعاينة», «على السوم»,
 * «عند الطلب», «حسب الطلب».
 *
 * I fixed the ORDERING first, because that is where zero LOOKED wrong — an
 * unpriced advert leading the cheapest-first page. `mokawlon-2f` then measured
 * the other readers on the same rows:
 *
 *     priceMax=100                 ->  returns the unpriced advert
 *     priceMin=1 AND priceMax=100  ->  returns nothing
 *
 * So a caller asking for properties under 100 riyals was served a villa whose
 * price is "after viewing", as the ONLY result — and adding a floor of 1
 * silently removed every unpriced advert from every filtered search, which made
 * a UI slider's minimum decide whether a whole class of adverts exists. The
 * response was the third: `price: 0` reaches a client that cannot tell it from
 * free, when `PropertyCard` already declares `number | null`.
 *
 * `area` had the same two defects and nobody named it, because no sort makes it
 * visible — which is why it keeps this treatment: it has no sibling to align
 * with, and the decision the owner took was about `price`.
 *
 * THE ASYMMETRY IS THE DELIBERATE PART. `price` and `area` sit next to each
 * other on the same table and are handled differently, so a reader "tidying"
 * that up would either re-introduce the sentinel on price or invent one on a
 * nullable column. One definition, one column, and the reason written down.
 */
const stated = (col: string) => `nullif(p.${col}, 0)`;

/** The same rule on the way out: the sentinel never reaches a client. */
const statedNum = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return n === 0 ? null : n;
};

export const encodeCursor = (sort: Sort, key: string | null, id: string): string =>
  encode(sort, key, id);

/** The key is read as its order casts it — an instant under `newest`, a price under the other two — which went to the
 *  cast unread (F1's set, 1 Nov). A null key is a price order's unpriced tail and nothing under `newest`, whose
 *  `posted_at` is NOT NULL: there it compared a row to NULL and answered an empty page (rev11's F-a). Each sort is
 *  written out, so a new one is a type error until it says (rev11's NIT-1: a ternary gave it the else-branch's kind). */
const ORDER_KEYS: Record<Sort, OrderKey> = {
  newest: ['instant', 'refused'], oldest: ['instant', 'refused'],
  priceAsc: ['number', 'tail'], priceDesc: ['number', 'tail'],
};

export const decodeCursor = (raw: string, sort: Sort): { key: string | null; id: string } | null =>
  decodeOrder(raw, sort, ORDER_KEYS);

/** `pg` gives a `Date`; `String(date)` would serialise the server's timezone. */
function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/**
 * THE CARD'S COLUMN LIST, IN ONE PLACE, because a public surface is a reviewed
 * column list and three endpoints now serve this shape.
 *
 * G1 is the board, G2 the home strip and G6 the similar-properties rail. All
 * three publish a card and all three read `properties_live`, which carries
 * `contact_phone`, `owner_id` and `location` — the three things the card exists
 * to withhold. If each endpoint wrote its own SELECT, "the card's public
 * surface" would be three lists that happen to agree today, and widening one
 * would be a one-word edit in a file nobody reviews as a disclosure.
 *
 * Written as a constant rather than a view because the alias `p` and the cover
 * subquery are part of it, and because a diff that adds a column here shows up
 * next to `PROPERTY_CARD_COLUMNS` in every route that serves one.
 */
/**
 * A COUNT AS THE LISTING PUBLISHES IT: the 0204 column, but only where the row's
 * TYPE declares that key in `spec_fields` and the value is inside the declared
 * range; otherwise NULL. It is the rule G5's `filterSpecs` already applied to the
 * detail rows, and the card had skipped it — publishing rooms on land, floors on an
 * apartment, and 5,000 bathrooms the detail refused (`mokawlon-84`). One
 * expression, used by the card, G1's filter and G5, so no two can disagree; the
 * cases are `backend/db/test/room-count-cases.json`.
 *
 * THE TYPE'S OWN DECLARATION ONLY, not `filterSpecs`' composition with the BUILT,
 * COMMON and RENT pseudo-groups: none of the four keys is declared by a
 * pseudo-group, and `properties.db.test.ts` asserts that, so the day one is this
 * lookup has to learn the composition.
 *
 * `col` comes from the closed set below, never from a request: it is an
 * identifier, which cannot be a parameter.
 */
export const COUNT_KEYS = ['rooms', 'bedrooms', 'bathrooms', 'floors'] as const;

/**
 * THE KEY A TYPE STATES ITS ROOMS UNDER, where it is not `rooms`. The same map is
 * written into the `rooms` column's expression (migration 0209), which cannot read
 * `spec_fields`; `0209_hotel_rooms_are_rooms.test.mjs` pins both, and the catalogue,
 * to this one entry. G5 publishes a hotel's rooms back under `roomsCount`.
 */
export const ROOMS_KEY_BY_TYPE: Readonly<Record<string, 'roomsCount'>> = Object.freeze({ hotel: 'roomsCount' });
export function roomsKeyOf(propertyType: string): string {
  return Object.hasOwn(ROOMS_KEY_BY_TYPE, propertyType) ? ROOMS_KEY_BY_TYPE[propertyType] : 'rooms';
}

export function publishedCount(col: (typeof COUNT_KEYS)[number]): string {
  if (!COUNT_KEYS.includes(col)) throw new Error(`not a count: ${col}`);
  // The declared range is looked up under the key the column read: `roomsCount`
  // for a hotel's rooms, the column's own name otherwise.
  const key = col !== 'rooms' ? `'${col}'`
    : `CASE p.property_type ${Object.entries(ROOMS_KEY_BY_TYPE)
        .map(([t, k]) => `WHEN '${t}' THEN '${k}'`).join(' ')} ELSE 'rooms' END`;
  return `(SELECT p.${col} FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = ${key}
              AND (f.min_value IS NULL OR p.${col} >= f.min_value)
              AND (f.max_value IS NULL OR p.${col} <= f.max_value))`;
}

export const CARD_COLUMNS = `p.id, p.slug, p.title, p.description, p.property_type,
            p.offer_type, p.offer_group, p.advertiser_role, p.city_id, p.region_id,
            p.district_id, p.district_raw, p.area, p.price, p.price_negotiable,
            p.deal_status, p.ad_license_number, p.ad_license_expiry::text AS ad_license_expiry, p.posted_at,
            ${publishedCount('rooms')} AS rooms,
            ${publishedCount('bedrooms')} AS bedrooms,
            ${publishedCount('bathrooms')} AS bathrooms,
            ${publishedCount('floors')} AS floors,
            -- LATERAL, not a JOIN. A property has up to 30 photos and a join
            -- would return the row once per photo: the page would carry
            -- duplicates and the keyset would step over rows it had already
            -- shown. Same reason D1 uses EXISTS for the trade filter.
            (SELECT i.url FROM property_images i
              WHERE i.property_id = p.id ORDER BY i.ordinal LIMIT 1) AS cover_image`;

/** The keys `CARD_COLUMNS` yields, for the guard that holds it to them. */
export const PROPERTY_CARD_COLUMNS = [
  'id', 'slug', 'title', 'description', 'property_type', 'offer_type',
  'offer_group', 'advertiser_role', 'city_id', 'region_id', 'district_id',
  'district_raw', 'area', 'price', 'price_negotiable', 'deal_status',
  'ad_license_number', 'ad_license_expiry', 'posted_at', 'rooms', 'bedrooms', 'bathrooms', 'floors',
  'cover_image',
] as const;

export function card(r: Record<string, unknown>): PropertyCard {
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
  return {
    id: String(r.id),
    slug: str(r.slug),
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    propertyType: str(r.property_type),
    offerType: str(r.offer_type),
    offerGroup: str(r.offer_group),
    advertiserRole: str(r.advertiser_role),
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    districtId: num(r.district_id),
    districtRaw: str(r.district_raw),
    // `statedNum`, not `num`: the sentinel stops here. A client cannot tell 0
    // from free, and `priceNegotiable` is a separate boolean so it cannot infer
    // it either. `PropertyCard` already declared `number | null`, so `null` was
    // always the honest value and the type was ahead of the code.
    area: statedNum(r.area),
    price: num(r.price),
    priceNegotiable: r.price_negotiable === true,
    dealStatus: str(r.deal_status),
    adLicenseNumber: str(r.ad_license_number),
    // The card says WHEN the licence lapses (53c): the app's `isLive` fails closed on an
    // empty expiry. Basis: `properties_live` compares the RIYADH calendar date at read time;
    // the app compares device-local midnight — named on both sides (c8). It fails closed on
    // an empty expiry for every non-wanted offer, so a card without it was never live on the
    // phone even though `properties_live` had already applied the rule. Public on the
    // detail already; `YYYY-MM-DD` as text, like there.
    adLicenseExpiry: str(r.ad_license_expiry),
    // False here; withLicenceChecks reads it for the page (it is not a column of CARD_COLUMNS: see there).
    adLicenceChecked: false,
    coverImage: str(r.cover_image),
    postedAt: iso(r.posted_at),
    // smallint, so pg hands back a number; `num` still maps NULL to null, which is
    // "the listing states no count", never 0.
    rooms: num(r.rooms),
    bedrooms: num(r.bedrooms),
    bathrooms: num(r.bathrooms),
    floors: num(r.floors),
  };
}

/**
 * WHICH OF A PAGE'S CARDS HAVE THEIR AD LICENCE CHECKED AT REGA (pathwalk F31, the owner on 25 Nov 2026: «ad should be verified
 * to display it is verified»). «إعلان موثّق» used to stand on a typed number that had not lapsed, so an advert nobody had checked
 * read «موثّق» on the board while the moderator's own line said «✗ ترخيص الإعلان لدى الهيئة». The check is `ad_licence_check_id`
 * (0484), a column `properties_live` does not carry.
 *
 * ONE READ FOR THE WHOLE PAGE, never one per card: the page's ids (at most MAX_LIMIT, and only the adverts that name a licence number at
 * all: a «مطلوب» ad has none) go to the primary key in one statement, as the caller reads them (`properties_board` shows an
 * approved advert of a live owner, which is every row a card page holds). It is NOT a column of {@link CARD_COLUMNS}: that text is
 * what `property_board_page` (0493) restates, and a test holds the two together, so a column added there would be a function to
 * restate in a migration for a fact the page can ask once. A card not found stays false: the mark is never granted by a failed read's
 * silence, only withheld.
 */
export async function withLicenceChecks(db: Queryer, cards: PropertyCard[]): Promise<PropertyCard[]> {
  const ids = cards.filter((c) => (c.adLicenseNumber ?? '').trim() !== '').map((c) => c.id);
  if (ids.length === 0) return cards;
  const { rows } = await db.query(
    'SELECT id FROM properties WHERE id = ANY($1::uuid[]) AND ad_licence_check_id IS NOT NULL', [ids]);
  const checked = new Set(rows.map((r) => String(r.id)));
  return cards.map((c) => (checked.has(c.id) ? { ...c, adLicenceChecked: true } : c));
}

/**
 * What narrows the property board, as SQL over `properties_live p`: every filter the board's drawer sets, and
 * nothing that orders or pages. ONE builder for both readers of the drawer — G1's list and G3's map pins (owner,
 * 17 Nov 2026: the map's «الفلاتر» «does the exact same as the listings properties») — so a filter cannot mean
 * one thing on the list and another on the map. Values reach SQL only through [push].
 */
export type BoardFilterQuery = Pick<PropertyQuery,
  'offerGroup' | 'type' | 'types' | 'city' | 'region' | 'district' | 'priceMin' | 'priceMax'
  | 'areaMin' | 'areaMax' | 'postedAfter' | 'rooms' | 'baths' | 'floors' | 'specFilters'>;

export function boardFilterWhere(q: BoardFilterQuery, push: (v: unknown) => string): string[] {
  const out: string[] = [];
  if (q.offerGroup !== undefined) out.push(`p.offer_group = ${push(q.offerGroup)}`);
  if (q.type !== undefined) out.push(`p.property_type = ${push(q.type)}`);
  if (q.types !== undefined) {
    out.push(q.types.length === 0 ? 'false' : `p.property_type = ANY(${push([...q.types])}::text[])`);
  }
  if (q.city !== undefined) out.push(`p.city_id = ${push(q.city)}`);
  if (q.region !== undefined) out.push(`p.region_id = ${push(q.region)}`);
  if (q.district !== undefined) out.push(`p.district_id = ${push(q.district)}`);
  // THROUGH `stated`, so an advert with no price is not in ANY price range —
  // a NULL comparison is NULL, which is not true, so it is excluded by a floor
  // and by a ceiling alike. That is the answer a caller who named a price range
  // is asking for, and it is consistent in both directions: as shipped, a
  // ceiling admitted the unpriced and a floor of 1 excluded them.
  if (q.priceMin !== undefined) out.push(`p.price >= ${push(q.priceMin)}`);
  if (q.priceMax !== undefined) out.push(`p.price <= ${push(q.priceMax)}`);
  if (q.areaMin !== undefined) out.push(`${stated('area')} >= ${push(q.areaMin)}`);
  if (q.areaMax !== undefined) out.push(`${stated('area')} <= ${push(q.areaMax)}`);
  if (q.postedAfter !== undefined) out.push(`p.posted_at > ${push(q.postedAfter)}`);
  // See the header: the website's rule, held to the shared cases.
  // THE RAW COLUMN FIRST, THEN THE PUBLISHED COUNT. The published count is the raw
  // column or NULL, and `greatest` ignores a NULL, so the published condition implies
  // the raw one: adding it changes no result. What it changes is the cost of a
  // threshold nothing meets — the scan then walks the whole offer group, and without
  // the raw half it pays three spec_fields lookups on every row it rejects.
  // `mokawlon-3e` measured rooms ≥ 8 on 20,177 rent adverts: 163,684 buffers as the
  // published condition alone, ~2,700 with the raw half and the statistics 0208 adds
  // on `greatest(rooms, bedrooms)`, so the planner can see that nothing matches. Still
  // proportional to the offer group for an empty page, and ~60x cheaper.
  if (q.rooms !== undefined) {
    const n = push(q.rooms);
    out.push(`greatest(p.rooms, p.bedrooms) >= ${n}`
      + ` AND greatest(${publishedCount('rooms')}, ${publishedCount('bedrooms')}) >= ${n}`);
  }
  if (q.baths !== undefined) {
    const n = push(q.baths);
    out.push(`p.bathrooms >= ${n} AND ${publishedCount('bathrooms')} >= ${n}`);
  }
  // The fourth count (0490), the shape `baths` has: the raw column first, then the count as the card publishes it.
  if (q.floors !== undefined) {
    const n = push(q.floors);
    out.push(`p.floors >= ${n} AND ${publishedCount('floors')} >= ${n}`);
  }
  for (const f of q.specFilters ?? []) out.push(specFilterClause(f, push));
  return out;
}

/**
 * G1. Keyset paged, four orderings: newest, oldest (newest reversed), and by price either way.
 *
 * THE PRICE SORTS NEED NULLS LAST AND THE DATE SORT DOES NOT, and the asymmetry
 * is the database's, not this file's. `posted_at` is `NOT NULL DEFAULT now()`, so
 * the newest ordering cannot meet a null key.
 *
 * `price` is nullable, so the tail is made of real nulls and «السعر بعد المعاينة»
 * is what puts a row in it. NULLS LAST sorts those adverts last under BOTH price
 * orders instead of leading the cheapest-first page, and the keyset needs the
 * same three-term predicate `contractors.ts` needs for its unrated tail: term 1
 * walks the keyed rows, term 2 breaks ties on id, term 3 is the tail.
 *
 * THAT MACHINERY WAS RIGHT THE FIRST TIME AND WRONG FOR TWO COMMITS IN BETWEEN.
 * I wrote it believing `price` was nullable; it was `NOT NULL DEFAULT 0`, so a
 * fixture insert refused with 23502 and the tail became `price = 0` behind a
 * `nullif`. The owner has now made the column what the code first assumed, and
 * the expression is gone from the route and from both indexes.
 */
export async function listProperties(
  db: Queryer, q: PropertyQuery = {},
): Promise<PropertyPage> {
  // FROM A CONSTANT IN THIS FILE, never interpolated from the query. `sort`
  // reaches SQL as a column name and a direction, so it must be chosen from a
  // closed set even though the route's schema already constrains it — the
  // schema is the caller's gate and this is the last one before the string is
  // concatenated.
  const sort: Sort = SORTS.includes(q.sort as Sort) ? (q.sort as Sort) : 'newest';
  const byPrice = sort === 'priceAsc' || sort === 'priceDesc';
  // `nullif(p.price, 0)`, NOT `p.price`, AND THE DATABASE IS WHY. `price` is
  // `NOT NULL DEFAULT 0`, so an advert with no price stated carries ZERO — the
  // ETL's own notes list «السعر بعد المعاينة», «على السوم» and «عند الطلب» among
  // the phrases that parse to no number. Sorting on the raw column puts every
  // one of them at the TOP of "cheapest first", which is the wrong answer for
  // the largest single group on a property board.
  //
  // It also makes the NULLS LAST machinery below REACHABLE. My first draft wrote
  // it against `price` believing the column was nullable, which the schema
  // forbids — a three-term predicate and a `NULLS LAST` guarding a case that
  // cannot occur, and no test could ever have failed on it. The fixture insert
  // is what said so, with a 23502. Same mechanism, now for a condition the data
  // actually produces.
  const keyCol = byPrice ? 'p.price' : 'p.posted_at';
  const dir = sort === 'priceAsc' || sort === 'oldest' ? 'ASC' : 'DESC';
  const cmp = sort === 'priceAsc' ? '>' : '<';
  // «الأقدم أولًا» (owner, 17 Nov 2026) is `newest` reversed WHOLE — the date AND the id tiebreak ascending — so it is
  // `properties_board` (offer_group, posted_at DESC, id DESC) read backwards, with no index of its own. Reversing only
  // the date would ask (posted_at ASC, id DESC), which no scan direction of that index gives: a sort of the whole
  // offer group on every page. Every other order keeps the id descending, as it was.
  const idDir = sort === 'oldest' ? 'ASC' : 'DESC';

  const where: string[] = [];
  const params: unknown[] = [];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };

  where.push(...boardFilterWhere(q, push));

  // THE VIEWER'S OWN BLOCKS (W-8a): an advertiser the caller blocked is off their board, as the app's board left
  // them out on Firebase (PropertiesCubit.visibleBoard, by the owner's number). The API sends no owner, so the phone
  // cannot: the filter is here or it is lost. The request board's rule and reasons (requests.ts, H5-0b-1): ONE
  // DIRECTION, so an advertiser cannot learn they were blocked by comparing their board with a visitor's; NULL for a
  // guest (`app_account_id()`), so a guest's board, and the website's shared one, is untouched. `owner_id` is read
  // here and never selected: the card still leaves it out (above).
  where.push(`NOT EXISTS (SELECT 1 FROM blocks bl
                           WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = p.owner_id)`);

  const cursor = q.cursor === undefined ? null : decodeCursor(q.cursor, sort);
  if (q.cursor !== undefined && cursor === null) {
    // A cursor this route did not mint, or one minted under another ordering.
    // Answering the first page instead would silently restart a caller's
    // pagination, which reads to them as the board having changed.
    throw new BadCursorError();
  }
  if (cursor) {
    if (!byPrice) {
      // Two terms suffice: `posted_at` is NOT NULL DEFAULT now(), so the newest
      // ordering cannot meet a null key. Row comparison is lexicographic and
      // matches `(posted_at DESC, id DESC)` exactly.
      // `oldest` walks the other way, both terms with it.
      where.push(`(p.posted_at, p.id) ${sort === 'oldest' ? '>' : '<'} (${push(cursor.key)}::timestamptz, ${push(cursor.id)}::uuid)`);
    } else if (cursor.key === null) {
      // ALREADY IN THE UNPRICED TAIL. Only the id breaks ties, and it must move
      // in the SAME direction as the ORDER BY or the tail re-serves itself for
      // ever — the defect `contractors.ts` records having shipped once.
      where.push(`p.price IS NULL AND p.id < ${push(cursor.id)}::uuid`);
    } else {
      const k = push(cursor.key);
      const i = push(cursor.id);
      where.push(`(p.price ${cmp} ${k}::numeric
                   OR (p.price = ${k}::numeric AND p.id < ${i}::uuid)
                   OR p.price IS NULL)`);
    }
  }

  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  // One more than asked for, to learn whether a next page exists without a
  // second query and without a count.
  const over = push(limit + 1);

  const { rows } = await db.query(
    `SELECT ${CARD_COLUMNS}
       -- ::text, and see cursor.ts for why every paged query selects its sort
       -- column a second time. pg parses timestamptz into a JS Date, which holds
       -- milliseconds, so a cursor minted from the display value asks for rows
       -- below every tied row and page two comes back empty. numeric has the
       -- same hazard through a different door: pg hands it back as a string
       -- already, but Number() on a 15,2 price would round it.
       , ${keyCol}::text AS sort_key
       FROM properties_live p
       ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY ${keyCol} ${dir} ${byPrice ? 'NULLS LAST' : ''}, p.id ${idDir}
      LIMIT ${over}`,
    params);

  const kept = rows.slice(0, limit);
  // FROM THE RAW ROW, NOT FROM THE CARD. `card()` produces the display value;
  // minting from it is the defect `cursor.ts` exists to make unreachable.
  const lastRow = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: await withLicenceChecks(db, kept.map(card)),
    nextCursor: rows.length > limit && lastRow !== null ? cursorFor(lastRow, sort) : null,
  };
}

/**
 * G1 THROUGH `property_board_page` (0493), A SECURITY DEFINER FUNCTION, and the reason is the plan. Read as
 * `mokawlon_app`, under row security, a filter whose operators are not leakproof (a price bound against its own
 * order, a type's own question) runs after the policy and never as an index condition, so every row of the type's
 * slice paid `account_is_live` before it could be dropped: 74,756-94,300 buffers at 30,000 villas for rent, against
 * 293-3,964 through the function (0493's header has the table). The function holds the gate (the two policies' arms,
 * the caller read once) and `listProperties`' own statement as text; `api/test/property-board-page.db.test.ts`
 * renders `listProperties` and finds that statement there, and walks every page of both. This side passes VALUES
 * only, every one bound; a field left out is NULL there, which is "no such filter".
 *
 * THE API'S ROUTE READS THIS. The website's board still calls `listProperties` in-process: a site test pins that
 * statement's text, and the site is the site lane's to switch.
 */
export async function propertyBoardPage(db: Queryer, q: PropertyQuery = {}): Promise<PropertyPage> {
  const sort: Sort = SORTS.includes(q.sort as Sort) ? (q.sort as Sort) : 'newest';
  const cursor = q.cursor === undefined ? null : decodeCursor(q.cursor, sort);
  // Refused before anything is asked, as `listProperties` refuses it.
  if (q.cursor !== undefined && cursor === null) throw new BadCursorError();
  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const { rows } = await db.query(
    `SELECT ${[...PROPERTY_CARD_COLUMNS, 'sort_key'].map((c) => `b.${c}`).join(', ')}
       FROM property_board_page(p_offer_group => $1::text, p_type => $2::text, p_types => $3::text[],
              p_city => $4::integer, p_region => $5::integer, p_district => $6::integer,
              p_price_min => $7::numeric, p_price_max => $8::numeric, p_area_min => $9::numeric,
              p_area_max => $10::numeric, p_posted_after => $11::timestamptz, p_rooms => $12::integer,
              p_baths => $13::integer, p_floors => $14::integer, p_spec => $15::jsonb, p_sort => $16::text,
              p_cursor_key => $17::text, p_cursor_id => $18::uuid, p_limit => $19::integer)
            WITH ORDINALITY AS b
      -- The function's own order: WITH ORDINALITY numbers the rows as they come out of it.
      ORDER BY b.ordinality`,
    [q.offerGroup ?? null, q.type ?? null, q.types === undefined ? null : [...q.types], q.city ?? null,
     q.region ?? null, q.district ?? null, q.priceMin ?? null, q.priceMax ?? null, q.areaMin ?? null,
     q.areaMax ?? null, q.postedAfter ?? null, q.rooms ?? null, q.baths ?? null, q.floors ?? null,
     // The type's own questions as `parseSpecFilter` built them, read from the list inside the statement (0490).
     q.specFilters === undefined || q.specFilters.length === 0 ? null : JSON.stringify(q.specFilters),
     // One more than asked for, to learn whether a next page exists, as `listProperties` asks.
     sort, cursor?.key ?? null, cursor?.id ?? null, limit + 1]);
  const kept = rows.slice(0, limit);
  const lastRow = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: await withLicenceChecks(db, kept.map(card)),
    nextCursor: rows.length > limit && lastRow !== null ? cursorFor(lastRow, sort) : null,
  };
}

/**
 * THE CARD'S RESPONSE SCHEMA, ONE FOR THE THREE ROUTES THAT SERVE A CARD — G1, the
 * strip and the similar rail. It was two copies, this one and `property-related.ts`'s,
 * agreeing by hand; adding the room counts to one would have left the other
 * dropping them on two endpoints. Fastify drops every property this does not name.
 */
export const PROPERTY_CARD_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: ['string', 'null'] },
    title: { type: 'string' }, description: { type: 'string' },
    propertyType: { type: ['string', 'null'] },
    offerType: { type: ['string', 'null'] },
    offerGroup: { type: ['string', 'null'] },
    advertiserRole: { type: ['string', 'null'] },
    cityId: { type: ['integer', 'null'] },
    regionId: { type: ['integer', 'null'] },
    districtId: { type: ['integer', 'null'] },
    districtRaw: { type: ['string', 'null'] },
    area: { type: ['number', 'null'] },
    price: { type: ['number', 'null'] },
    priceNegotiable: { type: 'boolean' },
    dealStatus: { type: ['string', 'null'] },
    adLicenseNumber: { type: ['string', 'null'] },
    adLicenseExpiry: { type: ['string', 'null'] },
    adLicenceChecked: { type: 'boolean' },
    coverImage: { type: ['string', 'null'] },
    postedAt: { type: 'string' },
    rooms: { type: ['integer', 'null'] },
    bedrooms: { type: ['integer', 'null'] },
    bathrooms: { type: ['integer', 'null'] },
    floors: { type: ['integer', 'null'] },
  },
  required: ['id', 'title', 'postedAt'],
} as const;

/** G1's page. */
export const PROPERTY_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: PROPERTY_CARD_SCHEMA },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
} as const;
