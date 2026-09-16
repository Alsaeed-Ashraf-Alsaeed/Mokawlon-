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
//   fal_license_number, extra_license_number, rights_notes, has_disputes,
//   review_note, reviewed_by
//                     moderation and rights disclosure. The first four belong on
//                     the detail page where a buyer is deciding; the last two are
//                     operational and belong to nobody outside the queue.
//
// WHAT IT DOES PUBLISH AND WHY, for the one that looks out of place:
// `ad_license_number` is on the card TODAY — `webapp/src/components/PropertyCard.tsx`
// renders it — and that is not an oversight to be tidied away. REGA م٨/١١
// requires the advertising licence number to appear on the advertisement. It is
// a regulatory disclosure, so a board that hid it would be less compliant than
// the Firestore page it replaces, not more private.
//
// ROOMS AND BATHS ARE NOT FILTERED HERE YET, though the plan lists them among
// G1's filters. The counts are `spec_fields` of kind `integer` whose values live
// in `specs`, written verbatim from Firestore, so a value under `rooms` may be the
// number 3, the string "3", "٣", or a sentence. A filter written over `specs`
// either raises 22P02 on the first row that is not a numeral, turning it into a
// 500 that depends on which rows matched, or — guarded by `jsonb_typeof` — drops
// the untyped rows with no signal.
//
// So four were promoted instead. Since `0204`, `rooms`, `bedrooms`, `bathrooms`
// and `floors` are columns of `properties` and of `properties_live`, generated
// from `specs` by `spec_count()`. This module neither selects nor filters on them
// yet. `livingRooms` was not promoted and is still only a key in `specs`.
//
// FOR WHOEVER ADDS THE FILTER (`mokawlon-84`, measured on the catalogue):
//   - a hotel states its rooms under `roomsCount` (1..10000), never `rooms`, so a
//     rooms filter never matches a hotel; declare that, or read the key;
//   - `spec_fields` allows 0 for rooms, bedrooms and bathrooms, and both readings
//     store a stated zero as NULL, so 0 must never be offered as a threshold;
//   - the website filters on the GREATER of rooms and bedrooms while its card shows
//     rooms, else bedrooms: `meetsRoomFilter` in `webapp/src/lib/models/property.ts`
//     is the website's rule, with cases — hold the SQL to the same cases.
import {
  encodeCursor as encode, decodeCursor as decode, cursorFor, BadCursorError,
} from './cursor.ts';

// Re-exported so a caller of this module does not have to know where the class
// lives; it is the SAME class the requests board throws, which is the point.
export { BadCursorError };

export interface Queryer { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }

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
  coverImage: string | null;
  postedAt: string;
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
export const SORTS = ['newest', 'priceAsc', 'priceDesc'] as const;
export type Sort = (typeof SORTS)[number];

export interface PropertyQuery {
  offerGroup?: string;
  type?: string;
  city?: number;
  region?: number;
  district?: number;
  priceMin?: number;
  priceMax?: number;
  areaMin?: number;
  areaMax?: number;
  postedAfter?: string;
  sort?: Sort;
  limit?: number;
  cursor?: string;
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

export const decodeCursor = (raw: string, sort: Sort): { key: string | null; id: string } | null =>
  decode(raw, sort);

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
export const CARD_COLUMNS = `p.id, p.slug, p.title, p.description, p.property_type,
            p.offer_type, p.offer_group, p.advertiser_role, p.city_id, p.region_id,
            p.district_id, p.district_raw, p.area, p.price, p.price_negotiable,
            p.deal_status, p.ad_license_number, p.posted_at,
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
  'ad_license_number', 'posted_at', 'cover_image',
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
    coverImage: str(r.cover_image),
    postedAt: iso(r.posted_at),
  };
}

/**
 * G1. Keyset paged, three orderings.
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
  const byPrice = sort !== 'newest';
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
  const dir = sort === 'priceAsc' ? 'ASC' : 'DESC';
  const cmp = sort === 'priceAsc' ? '>' : '<';

  const where: string[] = [];
  const params: unknown[] = [];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };

  if (q.offerGroup !== undefined) where.push(`p.offer_group = ${push(q.offerGroup)}`);
  if (q.type !== undefined) where.push(`p.property_type = ${push(q.type)}`);
  if (q.city !== undefined) where.push(`p.city_id = ${push(q.city)}`);
  if (q.region !== undefined) where.push(`p.region_id = ${push(q.region)}`);
  if (q.district !== undefined) where.push(`p.district_id = ${push(q.district)}`);
  // THROUGH `stated`, so an advert with no price is not in ANY price range —
  // a NULL comparison is NULL, which is not true, so it is excluded by a floor
  // and by a ceiling alike. That is the answer a caller who named a price range
  // is asking for, and it is consistent in both directions: as shipped, a
  // ceiling admitted the unpriced and a floor of 1 excluded them.
  if (q.priceMin !== undefined) where.push(`p.price >= ${push(q.priceMin)}`);
  if (q.priceMax !== undefined) where.push(`p.price <= ${push(q.priceMax)}`);
  if (q.areaMin !== undefined) where.push(`${stated('area')} >= ${push(q.areaMin)}`);
  if (q.areaMax !== undefined) where.push(`${stated('area')} <= ${push(q.areaMax)}`);
  if (q.postedAfter !== undefined) where.push(`p.posted_at > ${push(q.postedAfter)}`);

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
      where.push(`(p.posted_at, p.id) < (${push(cursor.key)}::timestamptz, ${push(cursor.id)}::uuid)`);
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
      ORDER BY ${keyCol} ${dir} ${byPrice ? 'NULLS LAST' : ''}, p.id DESC
      LIMIT ${over}`,
    params);

  const kept = rows.slice(0, limit);
  // FROM THE RAW ROW, NOT FROM THE CARD. `card()` produces the display value;
  // minting from it is the defect `cursor.ts` exists to make unreachable.
  const lastRow = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: kept.map(card),
    nextCursor: rows.length > limit && lastRow !== null ? cursorFor(lastRow, sort) : null,
  };
}

/** The response schema. Fastify drops every property this does not name. */
export const PROPERTY_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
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
          coverImage: { type: ['string', 'null'] },
          postedAt: { type: 'string' },
        },
        required: ['id', 'title', 'postedAt'],
      },
    },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
} as const;
