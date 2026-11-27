// منصة مقاولون — I1 and I2: the sponsored strip, and one sponsored advert.
//
// A paid placement, and unlike every other board on this site the order is not
// "newest first". Since 0372 (AD-STRIP, owner 6 Nov) it is every live advert in
// turn: the set numbered by id — `sponsored_ads_strip`'s key, partial on the same
// four liveness columns the view filters, so the numbering walks the index and
// does not sort — and an hour's window of it (adStrip's own note). It was
// `priority DESC, posted_at DESC, id`, and no door sets a priority.
//
// ## I1 TAKES A CITY AND THE OTHER TWO STRIPS DO NOT, deliberately
//
// G2 and H2 are "the newest N", and a filter on either would make them a worse
// version of their own board. A sponsored placement is different: an advertiser
// buys a city, and a Riyadh reader shown a Jeddah advertiser has been served
// neither. `sponsored_ads_strip_city` exists for precisely this and carries the
// same partial predicate, so the filtered path is indexed as well as the
// unfiltered one.
//
// ## I1 ANSWERS AS THE CALLER (W-8f)
//
// The ads of a publisher the caller blocked are left out, as the app's strip left them out on the device on
// Firebase, by the publisher's number, which I1 does not send — the rule G1 and G2 follow (W-8a). One direction: the
// blocked publisher's strip is untouched, and row security lets a caller read only the blocks they wrote, so a query
// run as the blocked person cannot see the block at all. A guest's app_account_id() is NULL, which no block names, so
// a guest's strip, and the website's, read as nobody, are as they were. Read as the caller, the row policy's own and
// moderator arms admit nothing more here: sponsored_ads_live itself asks every liveness column, owner_visible among
// them. I2, one advert by its address, is not filtered, as G5 is not: a link followed opens its page.
//
// ## PRIORITY IS NOT PUBLISHED
//
// It is what the platform sold, and the ORDER is the answer a client needs. The
// number behind it is a commercial fact about what an advertiser paid, and
// publishing it would let anyone read the rate card off the API. Withheld on the
// strip and on the detail page alike.
//
// ## THE PHONE IS PUBLISHED NOWHERE — NOT ON THE STRIP, NOT ON THE DETAIL PAGE (owner, 10 Nov)
//
// "The contact should be through the app only", everywhere a user contacts another
// user. Until 10 Nov the detail page carried `contact_phone`, the number the
// advertiser typed into the advertisement so that people would ring it (G5/H3,
// against the strip's G1/G2/H1/H2); that decision is SUPERSEDED. A reader who wants
// the advertiser opens a chat through `POST /api/v1/chats { sponsoredAdId }`, where
// the SERVER finds the owner (chat.ts), so the page needs no number and the
// advertiser's account id is not published either.
//
// `contact_phone` is therefore not selected here, not copied into the body and not
// declared in the response schema: three places, and the last is a net rather than a
// decision (fast-json-stringify drops a property the schema does not declare, so a
// number that crept back into the object would still not be serialised). The tests
// hold the first two at this layer and the whole of it by value at the route. The
// advertiser's OWN read of their advert (ad-write.ts, the edit form) keeps the
// number: it is theirs.
//
// ## THE PUBLISHER'S NAME IS PUBLISHED, AND ONLY THE NAME (owner, 25 Nov 2026, pathwalk item 37: «1-a»)
//
// «The advertiser's real display name everywhere»: the card and the page carry `publisherName`, what `ad_publisher_name`
// (0518) answers for a LIVE advert, '' for an account that set none. This overrides the owner's answer BC («no publisher card»)
// for the name alone. The account id, the phone, the picture and the city of the publisher stay out, as everything above
// says; the name is read through the definer and not by selecting `publisher_id`, so the account id is still selected
// nowhere (ads.test.ts holds it by the statement and by value).
//
// `legacy_contact_phone` is NOT in `sponsored_ads_live` at all, so it cannot be
// reached from here even by a mistake in this file. That is the view doing the
// work, and it is worth naming: the base table has both columns and only one is
// a decision anybody made.
//
// `location_url` IS carried on the detail page, for G5's reason — a maps link is
// what the advertiser chose to publish about where they are, and an advert's
// location is a business's, not a person's home. D2 withholds it because a
// REQUEST's location is the customer's, which is the distinction that decides it.
import { type Queryer } from './properties.ts';

export const STRIP_LIMIT = 4;
// THIRTY, for the boards (the owner, 27 Nov 2026, first-hand: «ads should be with every listing page (projects, properties, goods)
// with every 5 listings you have to show an ad, there will be a lot of ads … displaying one ad of them after another»). The app
// no longer draws a strip at the top of home: it reads one group of adverts here and places one after every fifth listing on
// the property, goods and project boards, the next advert each time. Twelve was a carousel's handful; a board of 150 listings
// has 30 places for an advert before it starts the group again. The hourly window below moves on by the number asked for, so a
// larger group is also a faster turn through a large live set. The cost is 30 card rows instead of 12 over the same window.
export const STRIP_MAX = 30;

export interface AdCard {
  id: string;
  slug: string | null;
  title: string;
  details: string;
  kind: string | null;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  districtRaw: string;
  price: number | null;
  priceText: string;
  postedAt: string;
  expiresAt: string | null;
  coverImage: string | null;
  tradeIds: number[];
  /** The advertiser's display name (0518), '' when the account set none; never an id, a phone or a picture. */
  publisherName: string;
}

/** I2 adds the two fields an advert exists to deliver. */
export interface AdDetail extends AdCard {
  /** No number: contact is through the app only (owner, 10 Nov). See the header. */
  locationUrl: string;
  images: string[];
}

export type MatchedBy = 'id' | 'slug' | 'legacy';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const iso = (v: unknown): string =>
  v instanceof Date ? v.toISOString() : (v === null || v === undefined ? '' : String(v));
const isoOrNull = (v: unknown): string | null =>
  v === null || v === undefined ? null : iso(v);
const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);
const str = (v: unknown): string | null =>
  v === null || v === undefined ? null : String(v);

/**
 * The card's columns, and `publisher_id` is not among them.
 *
 * The view carries it and nothing here needs it: an advertiser is identified to
 * a reader by the advert, not by an account. Publishing the id would let anyone
 * group every advert one account has ever paid for, which is a commercial
 * relationship rather than a public fact — the same argument C3 makes about
 * `rater_id`.
 */
const CARD_COLUMNS = `a.id, a.slug, a.title, a.details, a.kind, a.city_id,
            a.region_id, a.district_id, a.district_raw, a.price, a.price_text,
            a.posted_at, a.expires_at,
            -- A subquery and not a join: an advert has up to four images and a
            -- join would return the row once per image, so a four-card strip
            -- could carry one advert.
            (SELECT i.url FROM sponsored_ad_images i
              WHERE i.ad_id = a.id ORDER BY i.ordinal LIMIT 1) AS cover_image,
            (SELECT coalesce(array_agg(t.trade_id ORDER BY t.ordinal), '{}')
               FROM sponsored_ad_trades t WHERE t.ad_id = a.id) AS trade_ids,
            -- The advertiser's display name and nothing else of them (0518): a definer that takes the ADVERT, so no account id
            -- is selected here. At most STRIP_MAX calls a strip, each two primary-key lookups.
            coalesce(ad_publisher_name(a.id), '') AS publisher_name`;

function cardOf(r: Record<string, unknown>): AdCard {
  return {
    id: String(r.id),
    slug: str(r.slug),
    title: String(r.title ?? ''),
    details: String(r.details ?? ''),
    kind: str(r.kind),
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    districtId: num(r.district_id),
    districtRaw: String(r.district_raw ?? ''),
    price: num(r.price),
    priceText: String(r.price_text ?? ''),
    postedAt: iso(r.posted_at),
    expiresAt: isoOrNull(r.expires_at),
    coverImage: str(r.cover_image),
    tradeIds: Array.isArray(r.trade_ids) ? r.trade_ids.map((t) => Number(t)) : [],
    publisherName: String(r.publisher_name ?? ''),
  };
}

/** How long one window of the strip stands (AD-STRIP, owner 6 Nov: "Shift every hour"). */
export const STRIP_SLOT_SECONDS = 3600;

/**
 * I1. The sponsored strip.
 *
 * `city` narrows to one city's advertisers. An advert with NO city is served to
 * everybody — it is a national placement, and dropping it from every city's
 * strip would mean an advertiser who bought the Kingdom appearing nowhere.
 *
 * EVERY LIVE ADVERT IN TURN (AD-STRIP, owner 6 Nov: "Rotate all live ads", "Shift every hour"). The strip was the
 * four of the highest `priority`, and no door sets one: every advert approved on the new backend was 0 and was never
 * shown while the migrated ones held 3–10. Now the strip's set is numbered in a fixed order (by id), and each clock
 * hour (`STRIP_SLOT_SECONDS`, the database's clock) the window moves on by `limit`, wrapping, so every advert of the
 * set is shown in turn and everyone sees the same ones within an hour. `priority` decides nothing here any more.
 *
 * THE COST: the window is taken over the whole live set the caller may see (blocks and city applied first), one row
 * per live advert per strip — a set of dozens to hundreds, bounded by what moderators approve. `at` is for tests: an
 * epoch second to stand in for now().
 */
export async function adStrip(
  db: Queryer, opts: { limit?: number; city?: number; at?: number } = {},
): Promise<AdCard[]> {
  const limit = Number.isInteger(opts.limit) && (opts.limit as number) > 0
    ? Math.min(opts.limit as number, STRIP_MAX) : STRIP_LIMIT;
  const params: unknown[] = [];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };
  // The caller's blocks, as G2's (W-8f), then the city — in brackets, since it is an OR: unbracketed, a national
  // advert of a blocked publisher would pass on its second arm.
  const where = [`NOT EXISTS (SELECT 1 FROM blocks bl
                       WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = a.publisher_id)`];
  if (Number.isInteger(opts.city) && (opts.city as number) > 0) {
    where.push(`(a.city_id = ${push(opts.city)}::smallint OR a.city_id IS NULL)`);
  }

  const n = push(limit);
  const slot = Number.isInteger(opts.at)
    ? `floor(${push(opts.at)}::bigint / ${STRIP_SLOT_SECONDS})`
    : `floor(extract(epoch FROM now()) / ${STRIP_SLOT_SECONDS})`;
  // k: the advert's place in the set (0..total-1); pos: its place in this hour's window, which starts at slot * n.
  // The window is chosen by id alone, and only its rows get the card's columns: CARD_COLUMNS carries two subqueries
  // a row, which over the whole set would be the strip's cost twice over for cards nobody is shown.
  const { rows } = await db.query(
    `WITH w AS (
       SELECT a.id, row_number() OVER (ORDER BY a.id) - 1 AS k, count(*) OVER () AS total
         FROM sponsored_ads_live a
        WHERE ${where.join('\n          AND ')}),
     shown AS (
       SELECT w.id, ((w.k - (${slot})::bigint * ${n}::bigint) % w.total + w.total) % w.total AS pos FROM w)
     SELECT ${CARD_COLUMNS}
       FROM shown JOIN sponsored_ads_live a ON a.id = shown.id
      WHERE shown.pos < ${n}::bigint
      ORDER BY shown.pos`, params);
  return rows.map(cardOf);
}

/**
 * I2. One advert, by id, canonical slug, or the address the old site gave it.
 *
 * Resolved in that order and the legacy arm goes through `slug_resolve`, which
 * reads `legacy_slugs` — the ETL fills it for `sponsoredAd`. No shape is parsed
 * here: an address this endpoint does not recognise is a row in a table, not a
 * pattern to match.
 */
export async function resolveAd(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: MatchedBy } | null> {
  const seen = (r: Record<string, unknown>, matchedBy: MatchedBy) => ({
    id: String(r.id), slug: str(r.slug), matchedBy,
  });

  if (UUID.test(address)) {
    const { rows } = await db.query(
      'SELECT id, slug FROM sponsored_ads_live WHERE id = $1::uuid', [address]);
    return rows.length > 0 ? seen(rows[0], 'id') : null;
  }

  const { rows } = await db.query(
    'SELECT id, slug FROM sponsored_ads_live WHERE slug = $1', [address]);
  if (rows.length > 0) return seen(rows[0], 'slug');

  const legacy = await db.query(
    "SELECT slug_resolve('sponsoredAd'::notification_target, $1) AS id", [address]);
  const id = legacy.rows[0]?.id;
  if (id === null || id === undefined) return null;

  // RESOLVED THROUGH THE LIVE VIEW AGAIN, not returned on the strength of the
  // legacy row. `legacy_slugs` outlives the advert it names — that is what it is
  // for — so a row there says an address once existed, never that it still
  // resolves to something a reader may see.
  const live = await db.query(
    'SELECT id, slug FROM sponsored_ads_live WHERE id = $1::uuid', [String(id)]);
  return live.rows.length > 0 ? seen(live.rows[0], 'legacy') : null;
}

/** I2's body, once the address is resolved. */
export async function adById(db: Queryer, id: string): Promise<AdDetail | null> {
  const { rows } = await db.query(
    `SELECT ${CARD_COLUMNS}, a.location_url,
            (SELECT coalesce(array_agg(i.url ORDER BY i.ordinal), '{}')
               FROM sponsored_ad_images i WHERE i.ad_id = a.id) AS images
       FROM sponsored_ads_live a
      WHERE a.id = $1::uuid`, [id]);
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    ...cardOf(r),
    locationUrl: String(r.location_url ?? ''),
    images: Array.isArray(r.images) ? r.images.map((u) => String(u)) : [],
  };
}

const AD_CARD_PROPS = {
  id: { type: 'string' },
  slug: { type: ['string', 'null'] },
  title: { type: 'string' },
  details: { type: 'string' },
  kind: { type: ['string', 'null'] },
  cityId: { type: ['integer', 'null'] },
  regionId: { type: ['integer', 'null'] },
  districtId: { type: ['integer', 'null'] },
  districtRaw: { type: 'string' },
  price: { type: ['number', 'null'] },
  priceText: { type: 'string' },
  postedAt: { type: 'string' },
  expiresAt: { type: ['string', 'null'] },
  coverImage: { type: ['string', 'null'] },
  tradeIds: { type: 'array', items: { type: 'integer' } },
  publisherName: { type: 'string' },
} as const;

export const AD_CARD_SCHEMA = {
  type: 'object', properties: AD_CARD_PROPS, required: ['id', 'title', 'postedAt'],
} as const;

export const AD_LIST_SCHEMA = { type: 'array', items: AD_CARD_SCHEMA } as const;

export const AD_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    ...AD_CARD_PROPS,
    locationUrl: { type: 'string' },
    images: { type: 'array', items: { type: 'string' } },
  },
  required: ['id', 'title', 'postedAt'],
} as const;
