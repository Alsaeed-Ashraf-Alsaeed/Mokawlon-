// منصة مقاولون — H1, the public marketplace board.
//
// 623 rows in production, the largest body of real content in the migration,
// and the surface with the most to gain from leaving Firestore. The three
// defences are argued in `contractors.ts`; the view/response split is argued in
// `properties.ts` and applies unchanged — `listings_live` carries what H3, the
// detail page, needs, and this response names a card's worth of it.
//
// WHAT THIS BOARD DOES NOT PUBLISH: `contact_phone`, `location`, `location_url`,
// `specs`, `owner_id`, and the `legacy_*` columns the app role cannot read at
// all since `f0a8b4f`. `migrated`, `status`, `is_active`, `expires_at` and
// `deleted_at` are the view's own predicate showing through and say nothing a
// caller needs.
//
// ## Price needs none of what properties needed, and that is not luck
//
// `listings.price` is NULLABLE with no default, so "no price stated" is already
// an absence rather than a zero. Both indexes exist and have since `7828099`:
//
//     listings_board_price        (offer_group, price, id DESC)
//     listings_board_price_desc   (offer_group, price DESC NULLS LAST, id DESC)
//
// whose commit message is "Unpriced is not free, and the number cannot
// contradict the words", and whose comment says the index "matches the order it
// serves". `0030` says the same thing again for `rating_score DESC NULLS LAST`.
// (Its price did; its tiebreak ran ascending until `0321`, so the unpriced tail,
// ordered by the id alone, was sorted whole on every page of it.)
//
// So this board reads the raw column, sorts on it in both directions, and skips
// the six commits `properties` spent on a sentinel and a missing descending
// index — because the answer was written down in this file, twice, before either
// of us went looking. (`mokawlon-2f`, who checked here BEFORE this route was
// written rather than reviewing it afterwards, which is the only reason the
// saving exists.)
//
// `price_text` rides along because it is what the site renders: the words
// «السعر بعد المعاينة» are the answer when `price` is null, and a card that
// carried only the number would have nothing to show.
//
// ## Quantity is the sentinel here, and the schema says so out loud
//
//     quantity  numeric NOT NULL DEFAULT 0
//     min_order numeric NOT NULL DEFAULT 0
//     CHECK (min_order <= quantity OR quantity = 0)
//
// That CHECK is the schema stating that `quantity = 0` means unspecified — more
// than `properties.price` ever said about itself. And it is manufactured at the
// boundary the same way: `load/listings.mjs` states an absent quantity as the
// column's `DEFAULT 0` (`modeAsSent`, `data.quantity ?? 0`, since goods B12c;
// before it, `insert.mjs` dropped the null and the default filled it), so the
// absence becomes a number.
//
// So the three readers get one answer, as they did for properties: the FILTER
// asks about the stated value, the RESPONSE sends `null`, and there is no sort.
// A `qtyMin` on the raw column would match every listing whose quantity nobody
// gave — which on a marketplace is the answer to a question nobody asked.
//
// The one place this is cheaper than properties: there is NO index on `quantity`
// or `min_order`, so a sentinel-aware filter defeats nothing. The plan question
// that dominated three of the properties commits does not arrive with the
// semantic one, and hesitating over a cost that is not there would be the wrong
// lesson to carry across.
import {
  encodeCursor as encode, decodeOrder, cursorFor, BadCursorError, type OrderKey,
} from './cursor.ts';

export { BadCursorError };

export interface Queryer { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }

/**
 * A GOOD THAT CLOSED BY ITS DEAL is still the good it was: approved, «تم البيع» (`deal_status = 'sold'`: a sale sold out, a rental
 * taken, a wish met, 0568), not deleted (a withdrawal or a moderator's takedown). SQL over a `listings l`. A pause and the clock are
 * not read: they move nothing a party already agreed on, as a closed property's CLOSED_AD reads neither (goods P1b, the owner,
 * 9 Dec 2026: «4-a», a sold, rented or met good still opens for its owner and its taker, as a closed property does since 25 Nov).
 */
export const CLOSED_GOOD = `l.status = 'approved' AND l.deal_status = 'sold' AND l.deleted_at IS NULL`;

/**
 * THE TAKER OF A CLOSED GOOD, written once: a party to a CONFIRMED deal on it that was never reopened (`listing_deals.reopened_at`,
 * 0447's twin of 0424), the caller its taker. A good is taken in parts (0553), so a sold-out good has as many takers as confirmed
 * deals; on a wanted post the taker is the supplier who met it (0568). SQL over a `listings l`; `listing_deals_party` (row security)
 * bounds it again underneath, and the owner-role tests hold THIS predicate itself. Used by the closed page's gate
 * (listing-detail.ts CLOSED_GOOD_PARTY_GATE), the page's `takenByYou` and the taker's chat (chat.ts openTakenGoodThread): three
 * readers of one fact, as TAKER_OF_THE_CLOSING is a property's.
 */
export const TAKER_OF_A_GOOD = `EXISTS (SELECT 1 FROM listing_deals d
         WHERE d.listing_id = l.id AND d.taker_id = app_account_id() AND d.state = 'confirmed' AND d.reopened_at IS NULL)`;

export interface ListingCard {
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
  coverImage: string | null;
  postedAt: string;
  /** The operator answer as stored (goods B3c): a hire's `withOperator`, a wish to rent's `requestScope`; null for a sale, a wish to buy,
   *  or none given. The app says it as «مع مشغّل» / «بدون مشغّل» (`Listing.operatorWord`), the words in one place. OPTIONAL in the type
   *  only: `card()` always sets it (card-operator.db.test.ts holds the wire), and the paused site builds cards of its own by hand
   *  (queueTile.ts, listingDetail.ts), which a required key would break while nobody may edit them (CATCH-UP, goods B3c). */
  rentOperator?: string | null;
}

/**
 * The orderings, and each has an index in its own direction — which `0090` had
 * before this route existed. `properties` needed a twin added; this did not.
 * `oldest` (owner, 17 Nov 2026: «الأقدم أولًا» in the goods board's drawer) is `newest` read backwards, as G1's.
 */
export const SORTS = ['newest', 'oldest', 'priceAsc', 'priceDesc'] as const;

/**
 * The words a listing's three vocabularies take — the column enums (0015), spelled here
 * once so the write door's schema refuses on them and nothing else. Pinned against
 * `enum_range` in listing-write.db.test.ts (53a): before, the route declared its own
 * lists — `new`/`good`/`fair`, `perSquareMetre` — which the schema accepted and the
 * `::enum` cast then refused with a 500, while the enum's own words got a 400.
 * server.ts re-exports `LISTING_CONDITIONS` for the board's filter and the tests that pin it.
 */
export const LISTING_CONDITIONS = ['isNew', 'likeNew', 'used', 'refurbished', 'scrap', 'unstated'] as const;
export const PRICE_UNITS = ['total', 'perUnit', 'perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear', 'unstated'] as const;
export const DELIVERY_SCOPES = ['none', 'city', 'region', 'kingdom', 'unstated'] as const;
/**
 * A hire's period, the board's «مدة الإيجار» (goods B9): the six time units of PRICE_UNITS, and the OLD offer keys that meant each one
 * before 0517 made `rent` an offer of its own. A hire whose `price_unit` is not a time unit reads as its old key's period, as the app's
 * `Listing.period` does: a «إيجار يومي» or «إيجار مع مشغّل» is a day, a «إيجار أسبوعي» a week, a «إيجار شهري» a month. A plain
 * `price_unit = $p` would leave those out (one «إيجار شهري» on the shared server is stored per unit, 7 Dec 2026).
 */
export const RENT_PERIODS = ['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear'] as const;
export type RentPeriod = (typeof RENT_PERIODS)[number];
export const OLD_RENT_KEYS: Record<RentPeriod, readonly string[]> = {
  perHour: [], perDay: ['dailyRent', 'withOperator'], perWeek: ['weeklyRent'], perMonth: ['monthlyRent'], perSixMonths: [], perYear: [],
};
/** `moderation_status`, whole — the admin queue filters on it — and the DECISIONS, a deliberate
 * proper subset: `pending` is the state an edit returns a listing to, never a verdict. Both
 * pinned (53a fix): equality for the first, subset-with-count for the second. */
export const MODERATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const MODERATION_DECISIONS = ['approved', 'rejected'] as const;
export const DEAL_STATUSES = ['available', 'reserved', 'sold'] as const;  // listing_deal_status: no 'closed' — that was the route's invention
export type Sort = (typeof SORTS)[number];

export interface ListingQuery {
  offerGroup?: string;
  category?: string;
  /**
   * Several category keys at once — a whole `listing_groups` group, as the website's
   * board offers (6a), the way G1's `types` carries a `PropertyGroup`. On H1's querystring
   * as `categories` since 53b (the phone cannot call in-process as the website does). Empty
   * matches nothing, never everything: a group whose types all left the catalogue is not a
   * request for every category.
   */
  categories?: readonly string[];
  city?: number;
  region?: number;
  district?: number;
  condition?: string;
  brand?: string;
  deliveryOnly?: boolean;
  qtyMin?: number;
  priceMin?: number;
  priceMax?: number;
  postedAfter?: string;
  /** A hire's period (goods B9): the rent group only. With it the price sorts and the price range compare prices of one period. */
  period?: RentPeriod;
  /** A sale's unit (goods B9): the sale group with ONE category only. With it the price sorts compare prices of one unit. */
  unit?: string;
  sort?: Sort;
  limit?: number;
  cursor?: string;
}

export interface ListingPage { items: ListingCard[]; nextCursor: string | null }

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 15;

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

/**
 * `nullif(col, 0)` for the two columns whose zero means "not stated". One
 * definition, used by the filter and — through `statedNum` — by the response,
 * because a sentinel understood in one reader of three is the shape that cost
 * `properties` two rounds.
 *
 * `price` is deliberately absent from this: it is genuinely nullable.
 */
const stated = (col: string) => `nullif(l.${col}, 0)`;

const statedNum = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return n === 0 ? null : n;
};

/** `pg` gives a `Date`; `String(date)` would serialise the server's timezone. */
function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/**
 * Every column a card carries, shared by H1's board, H2's strip and the saved list's read by id (`saved-cards.ts`, W-2w).
 *
 * ONE DEFINITION BECAUSE THEY BUILD THE SAME OBJECT. `card()` below maps this
 * list, and a strip that selected its own subset would hand the same mapper a
 * row with columns missing — every absent one arriving as `null` or `''` rather
 * than as an error, so the strip would render a listing with no condition and no
 * delivery scope and nothing would say why.
 */
export const CARD_COLUMNS = `l.id, l.slug, l.title, l.description, l.category_key,
            l.offer_type, l.offer_group, l.condition, l.brand, l.model,
            l.quantity, l.min_order, l.unit_key, l.unit_raw, l.price,
            l.price_text, l.price_unit, l.price_negotiable, l.vat_included,
            l.city_id, l.region_id, l.district_id, l.district_raw,
            l.delivery_scope, l.delivery_available, l.deal_status, l.posted_at,
            -- The operator answer as stored (goods B3c), for the card's «مع مشغّل» / «بدون مشغّل»: a hire's «التأجير مع مشغّل», a wish
            -- to rent's «نطاق الطلب»; NULL for a sale and a wish to buy. A column of the row already read: no subquery, no index.
            CASE WHEN l.offer_group = 'rent' THEN l.specs->>'withOperator'
                 WHEN l.offer_type = 'wantedRent' THEN l.specs->>'requestScope' END AS rent_operator,
            -- LATERAL, not a JOIN: a listing has many photos and a join would
            -- return the row once per photo, so a page would carry duplicates
            -- and the keyset would step over rows it had already shown.
            (SELECT i.url FROM listing_images i
              WHERE i.listing_id = l.id ORDER BY i.ordinal LIMIT 1) AS cover_image`;

export function card(r: Record<string, unknown>): ListingCard {
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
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
    // `statedNum`, because zero is "nobody said". `price` uses `num`: it is
    // nullable, and since 0216 a zero is not storable at all — absence is NULL, a
    // price is positive — so there is no sentinel to decode here.
    quantity: statedNum(r.quantity),
    minOrder: statedNum(r.min_order),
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
    coverImage: str(r.cover_image),
    postedAt: iso(r.posted_at),
    rentOperator: str(r.rent_operator),
  };
}

/**
 * H1. Keyset paged, four orderings: newest, oldest (newest reversed), and by price either way.
 *
 * `price` is nullable, so the price sorts carry the three-term NULLS LAST
 * predicate — term 1 walks the keyed rows, term 2 breaks ties on id, term 3 is
 * the unpriced tail. Same machinery `properties` needed and `contractors` needed
 * before it; here the tail is real without any `nullif`, because the column says
 * absent when it means absent.
 */
export async function listListings(
  db: Queryer, q: ListingQuery = {},
): Promise<ListingPage> {
  // From a constant in this file, never interpolated from the query: `sort`
  // reaches SQL as a column name and a direction.
  const sort: Sort = SORTS.includes(q.sort as Sort) ? (q.sort as Sort) : 'newest';
  const byPrice = sort === 'priceAsc' || sort === 'priceDesc';
  const keyCol = byPrice ? 'l.price' : 'l.posted_at';
  const dir = sort === 'priceAsc' || sort === 'oldest' ? 'ASC' : 'DESC';
  const cmp = sort === 'priceAsc' ? '>' : '<';
  // «الأقدم أولًا» is `newest` reversed WHOLE — the date AND the id tiebreak ascending — so it is `listings_board`
  // (offer_group, posted_at DESC, id DESC) or `listings_strip` read backwards, with no index of its own, as G1's.
  // Reversing only the date would ask (posted_at ASC, id DESC), which no scan direction of either gives: a sort of
  // the whole offer group on every page. Every other order keeps the id descending, as it was.
  const idDir = sort === 'oldest' ? 'ASC' : 'DESC';

  const where: string[] = [];
  const params: unknown[] = [];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };

  if (q.offerGroup !== undefined) where.push(`l.offer_group = ${push(q.offerGroup)}`);
  if (q.category !== undefined) where.push(`l.category_key = ${push(q.category)}`);
  if (q.categories !== undefined) {
    where.push(q.categories.length === 0 ? 'false' : `l.category_key = ANY(${push([...q.categories])}::text[])`);
  }
  if (q.city !== undefined) where.push(`l.city_id = ${push(q.city)}`);
  if (q.region !== undefined) where.push(`l.region_id = ${push(q.region)}`);
  if (q.district !== undefined) where.push(`l.district_id = ${push(q.district)}`);
  if (q.condition !== undefined) where.push(`l.condition = ${push(q.condition)}`);
  // Trade names are typed by hand and matched by hand: fold both sides with the
  // schema's own normaliser rather than comparing raw text, which is what makes
  // «سامسونج» and «سامسونغ» the same brand.
  //
  // THE FOLD IS ON THE COLUMN'S STORED COPY, NOT ON THE COLUMN, and the whole
  // reason is row-level security. This filter used to read
  //
  //     ar_fold(l.brand) = ar_fold($n)
  //
  // matching `listings_brand_trgm`, a GIN index on exactly that expression — and
  // it worked, for `mokawlon_owner`. For `mokawlon_app`, the role the API
  // connects as, the index was unreachable and every branded search was a full
  // scan. Measured at 20,000 live listings across 200 brands:
  //
  //     mokawlon_owner   Bitmap Index Scan on listings_brand_trgm      75 buffers
  //     mokawlon_app     Seq Scan                                   5,111 buffers
  //     mokawlon_app, after `0198`                                     43 buffers
  //
  // Under RLS a user qual sinks below the security qual only if it is LEAKPROOF,
  // and `ar_fold` is not. Applied to the COLUMN that is fatal — the function
  // touches every row, so the qual can never reach the index. Applied to the
  // PARAMETER it is harmless: Postgres constant-folds `ar_fold('…')` at plan
  // time and what remains is `col = 'literal'`, whose operator is leakproof.
  //
  // So `0198` stores the fold in a generated column and this compares against
  // it. `ar_fold` stays on the parameter deliberately — folding in TypeScript
  // instead would put a second definition of the fold in a second language, and
  // make a silent mismatch the failure mode. One definition, in SQL, one value.
  //
  // WHAT IS LEFT IN THE PLAN IS NOT THE INDEX, and it is worth naming so the
  // next reader does not price it as one. `mokawlon-2f` broke the app role's
  // 21 ms down: the index scan is 0.255 ms and the rest is the Bitmap Heap Scan
  // evaluating the RLS policy per surviving row — `account_is_live(owner_id)` is
  // a SECURITY DEFINER call inside the disjunction, and it runs for each row
  // that reaches the heap. The same 100 rows cost the owner 0.7 ms.
  //
  // The SHAPE is what the fix changed. That cost used to scale with the TABLE,
  // because every row was filtered; it now scales with ROWS RETURNED, which the
  // page size bounds — about 3.5 ms at a 21-row page, and it stays there as the
  // table grows. Not chased, and named so it is not mistaken for index cost.
  //
  // `l.brand <> ''` IS STILL NOT REDUNDANT, and it is still the whole reason
  // this filter has an index: `listings_brand_prefix` (0478; `listings_brand_folded` before it) is PARTIAL on it. The
  // equality implies a non-empty brand — an empty one cannot equal a non-empty
  // search term — but that is an inference Postgres will not make, so without
  // the clause it cannot prove the index covers the rows.
  //
  // AND THE INFERENCE POSTGRES *WILL* MAKE IS THE INTERESTING HALF, because it
  // is why this is the only filter that needs it. `properties_board_dist` is
  // partial on `district_id IS NOT NULL`, and `district_id = $1` reaches it
  // unaided — `=` is strict, so the planner proves non-nullness from the operator
  // alone. It cannot prove the brand equality implies `brand <> ''`, because that
  // needs reasoning about what `ar_fold` does to an empty string.
  // Strictness is inferred; a value predicate has to be written.
  //
  // (`mokawlon-2f` found it after I flagged this as unchecked and guessed the
  // wrong way — I assumed no index, they assumed `gin_trgm_ops` could not serve
  // `=`. Both wrong, and only the plan settled it.)
  //
  // FROM ITS FIRST LETTERS SINCE 0478 (owner, 17 Nov 2026: the goods drawer's brand field searches the server): «سامس»
  // finds «سامسونج» and «سامسونغ», the whole name still finds itself. A prefix and not «anywhere in the name», and RLS
  // is again the reason: `~~` (LIKE) is not leakproof, so no LIKE is ever an index condition for `mokawlon_app` and an
  // infix search walks every branded row with the policy on each (1,227 buffers against 3 at 100,000 rows); `^@`
  // (starts_with) IS leakproof, and `listings_brand_prefix`, SP-GiST on the stored fold, serves it. No escaping:
  // `^@` reads its right side as text, so a typed % or _ is a letter. A brand that folds to nothing is no filter —
  // `^@ ''` would be «has any brand», which nobody typed (trimmed here; ar_fold trims the same blanks).
  if (q.brand !== undefined && q.brand.trim() !== '') {
    where.push(`l.brand <> '' AND l.brand_folded ^@ ar_fold(${push(q.brand)})`);
  }
  // `=== true`, so `false` adds NOTHING. An unticked box is "do not filter", not
  // a request for the complement — and here the schema settles what the
  // complement would even mean. `delivery_available` is GENERATED:
  //
  //     delivery_scope IS NOT NULL AND delivery_scope <> ALL ('{none,unstated}')
  //
  // so its negation is "the seller said none, or said nothing" — two different
  // answers folded into one, and nobody is shopping for that. The generated
  // column is also why the route's clause and `listings_board_deliv`'s predicate
  // line up exactly: both name the same derived boolean. (`mokawlon-2f`, who
  // pointed out this argues FOR the behaviour rather than against it.)
  if (q.deliveryOnly === true) where.push('l.delivery_available');
  // THROUGH `stated`: a listing whose quantity nobody gave is in no quantity
  // range. The raw column would put every one of them in every range that
  // includes zero, which is most of them.
  if (q.qtyMin !== undefined) where.push(`${stated('quantity')} >= ${push(q.qtyMin)}`);
  // NOT through `stated`: `price` is nullable, so a null is already absent from
  // every comparison, and 0216 makes a zero unstorable.
  if (q.priceMin !== undefined) where.push(`l.price >= ${push(q.priceMin)}`);
  if (q.priceMax !== undefined) where.push(`l.price <= ${push(q.priceMax)}`);
  if (q.postedAfter !== undefined) where.push(`l.posted_at > ${push(q.postedAfter)}`);
  // The period as the app reads it (RENT_PERIODS): the stored time unit, else the old key's. The route refuses `period` off the rent tab
  // and `unit` off a sale of one type; core takes them as given, as it does every other filter.
  if (q.period !== undefined) {
    where.push(`(l.price_unit = ${push(q.period)}
                 OR ((l.price_unit IS NULL OR l.price_unit::text <> ALL(${push([...RENT_PERIODS])}::text[]))
                     AND l.offer_type = ANY(${push([...OLD_RENT_KEYS[q.period]])}::text[])))`);
  }
  if (q.unit !== undefined) where.push(`l.unit_key = ${push(q.unit)}`);

  // THE VIEWER'S OWN BLOCKS (W-8a), as G1 (properties.ts): a seller the caller blocked is off their market board, as
  // the app's market promises (ListingsStripState: "not published by somebody this user has blocked"). The API sends
  // no owner, so the phone cannot: the filter is here or it is lost. ONE DIRECTION, so a seller cannot learn they were
  // blocked by comparing their board with a visitor's; NULL for a guest (`app_account_id()`), so a guest's board, and
  // the website's shared one, is untouched. `owner_id` is read here and never selected: the card still leaves it out.
  where.push(`NOT EXISTS (SELECT 1 FROM blocks bl
                           WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = l.owner_id)`);

  const cursor = q.cursor === undefined ? null : decodeCursor(q.cursor, sort);
  if (q.cursor !== undefined && cursor === null) throw new BadCursorError();
  if (cursor) {
    if (!byPrice) {
      // Two terms: `posted_at` is NOT NULL DEFAULT now(), so this key cannot be
      // null. Row comparison is lexicographic and matches the index order.
      // `oldest` walks the other way, both terms with it.
      where.push(`(l.posted_at, l.id) ${sort === 'oldest' ? '>' : '<'} (${push(cursor.key)}::timestamptz, ${push(cursor.id)}::uuid)`);
    } else if (cursor.key === null) {
      // ALREADY IN THE UNPRICED TAIL. The id must move in the SAME direction as
      // the ORDER BY or the tail re-serves itself for ever.
      where.push(`l.price IS NULL AND l.id < ${push(cursor.id)}::uuid`);
    } else {
      const k = push(cursor.key);
      const i = push(cursor.id);
      where.push(`(l.price ${cmp} ${k}::numeric
                   OR (l.price = ${k}::numeric AND l.id < ${i}::uuid)
                   OR l.price IS NULL)`);
    }
  }

  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const over = push(limit + 1);

  const { rows } = await db.query(
    `SELECT ${CARD_COLUMNS}
       -- ::text, and see cursor.ts. pg parses timestamptz into a JS Date, which
       -- holds milliseconds, so a cursor minted from the display value asks for
       -- rows below every tied row and page two comes back empty.
       , ${keyCol}::text AS sort_key
       FROM listings_live l
       ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY ${keyCol} ${dir} ${byPrice ? 'NULLS LAST' : ''}, l.id ${idDir}
      LIMIT ${over}`,
    params);

  const kept = rows.slice(0, limit);
  const lastRow = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: kept.map(card),
    nextCursor: rows.length > limit && lastRow !== null ? cursorFor(lastRow, sort) : null,
  };
}

/** How many listings the website's sitemap names at most — the property sitemap's cap. */
export const SITEMAP_MAX = 5000;

/**
 * The live listings' addresses for the website's sitemap (6c). Core-only: no route serves
 * it. The SLUG, never the uuid or a legacy address — a sitemap of redirects is crawled as
 * one, and the old `{phone}__{date}` form would put a seller's number back in it — and
 * only rows `listings_live` shows, so the sitemap never lists a 404. Newest first, so the
 * cap drops the oldest, served by `listings_strip` (0217: 21,195 buffers as a Seq Scan,
 * 15,022 with the index, since it still reads 5000 rows). `propertySitemap` is the twin.
 * `updated_at` is the last change a crawler is told, not `posted_at`: an edited listing
 * changed after it was posted.
 */
export async function listingSitemap(
  db: Queryer, limit: number = SITEMAP_MAX,
): Promise<{ slug: string; updatedAt: string }[]> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, SITEMAP_MAX) : SITEMAP_MAX;
  const { rows } = await db.query(
    `SELECT l.slug, l.updated_at
       FROM listings_live l
      WHERE l.slug IS NOT NULL
      ORDER BY l.posted_at DESC, l.id DESC
      LIMIT $1`, [n]);
  return rows.map((r) => ({
    slug: String(r.slug),
    updatedAt: iso(r.updated_at),
  }));
}

/**
 * How many listings the market shows — the homepage's «عرض في سوق المواد» (6c) and C5's
 * `listings`. One definition, so the two cannot count different things: LIVE listings,
 * which is `listings_live`'s whole definition, not the approved ones Firestore's count
 * took (it included the sold, the paused and the expired).
 */
export async function liveListingCount(db: Queryer): Promise<number> {
  const { rows } = await db.query('SELECT count(*) AS n FROM listings_live');
  const n = rows[0]?.n;
  return n === null || n === undefined ? 0 : Number(n);
}

/** The response schema. Fastify drops every property this does not name. */
export const STRIP_LIMIT = 6;
export const STRIP_MAX = 24;

/**
 * H2. The newest listings, for a strip on a page that is about something else.
 *
 * The market's counterpart to G2, and deliberately the same shape: a bare limit,
 * no cursor, no filters, newest first. A strip is a glance at what is new, and a
 * caller who wants to filter or page wants H1.
 *
 * NO FILTER MEANS NO BOARD INDEX, and this note used to say that was NOT measured
 * here. It is now: every `listings_board*` index leads with `offer_group`, which
 * the strip does not bind, and `mokawlon-47` measured it as `mokawlon_app` at
 * 20,000 live listings (6c audit) — a Seq Scan of 41,255 buffers, 83.7 ms. `0217`
 * adds `listings_strip (posted_at DESC, id)`, partial on the board's four
 * conditions, and the same read became 83 buffers, 0.2 ms, as the app role.
 * (`0321` turned its tiebreak to `id DESC`, the order this reads.)
 * `listingSitemap` below orders the same way and rides it too.
 *
 * WHAT THE STRIP DOES NOT DO IS RE-DECIDE LIVENESS. `listings_live` carries
 * approved, active, unexpired and the licence rule; a strip that added a
 * liveness test of its own would be a second definition of what the market
 * shows, and the two would drift in the direction nobody watches — the strip is
 * on the homepage and the board is not. Its one `WHERE` is not about liveness:
 *
 * As the caller, like H1 and G2 (W-8a): a seller the caller blocked is left out,
 * in one direction, and a guest's strip, and the website's shared one, is
 * untouched.
 */
export async function listingStrip(
  db: Queryer, limit: number = STRIP_LIMIT,
): Promise<ListingCard[]> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, STRIP_MAX) : STRIP_LIMIT;
  const { rows } = await db.query(
    `SELECT ${CARD_COLUMNS}
       FROM listings_live l
      WHERE NOT EXISTS (SELECT 1 FROM blocks bl
                       WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = l.owner_id)
      ORDER BY l.posted_at DESC, l.id DESC
      LIMIT $1`, [n]);
  return rows.map(card);
}

/**
 * One card, as the wire sees it — shared by H1's page and H2's strip.
 *
 * THE SAME ARGUMENT AS `CARD_COLUMNS`, one layer out. `fast-json-stringify` drops
 * what a schema does not name, so two schemas for one object is two chances for a
 * field to be published on the board and silently dropped from the strip, with a
 * 200 either way and nothing to read. `listings.test.ts` asserts the two are the
 * same object rather than merely alike.
 */
export const LISTING_CARD_SCHEMA = {
  type: 'object',
  properties: {
      id: { type: 'string' }, slug: { type: ['string', 'null'] },
      title: { type: 'string' }, description: { type: 'string' },
      categoryKey: { type: ['string', 'null'] },
      offerType: { type: ['string', 'null'] },
      offerGroup: { type: ['string', 'null'] },
      condition: { type: ['string', 'null'] },
      brand: { type: ['string', 'null'] },
      model: { type: ['string', 'null'] },
      quantity: { type: ['number', 'null'] },
      minOrder: { type: ['number', 'null'] },
      unitKey: { type: ['string', 'null'] },
      unitRaw: { type: ['string', 'null'] },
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
      coverImage: { type: ['string', 'null'] },
      postedAt: { type: 'string' },
      rentOperator: { type: ['string', 'null'] },
    },
  required: ['id', 'title', 'postedAt'],
} as const;

/** H2's response: a bare array, because a strip has no cursor to carry. */
export const LISTING_LIST_SCHEMA = {
  type: 'array',
  items: LISTING_CARD_SCHEMA,
} as const;

export const LISTING_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: LISTING_CARD_SCHEMA },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
} as const;
