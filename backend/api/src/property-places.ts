// منصة مقاولون — G4: which places hold adverts, and how many.
//
// This is one `GROUP BY`. The Firestore version could not be: `propertyPlaces.ts`
// swept up to 5,000 documents with a `select()` projection, tallied them in JS,
// and cached the result for an hour behind two layers — because Firestore has no
// GROUP BY and the alternative was a counter document per city per offer group,
// maintained by a trigger, that could drift. The sweep, the 5,000 cap, the TTL,
// the `EmptyIndex` guard against caching a failed read: all of it existed to
// approximate an aggregate. None of it is here.
//
// ## What it is for
//
// The contractor directory has 292 landing pages, one per city and per
// city×trade. The property board — the lead product — had five URLs and not one
// named a city, while «عقارات للبيع في الرياض» is the highest-volume query this
// site could answer. This endpoint decides which cities get a page.
//
// Counted PER OFFER GROUP, not just per city, because «للبيع في جدة» and
// «للإيجار في جدة» are different searches and a city may deserve a page for one
// and not the other.
//
// ## It returns every city, and the page threshold is the caller's
//
// `MIN_FOR_PAGE` is a product rule — below three adverts a city is served by the
// board's own filter, since a page listing one advert is a thin result competing
// with the board that has it. It is exported here so the two consumers share one
// number, and it is deliberately NOT applied to the response.
//
// The sitemap wants the cities above the floor. The board wants every city that
// holds anything, because that is its filter list: dropping a city with two
// adverts would offer a filter that finds nothing, or worse, hide a city whose
// adverts the board will happily show when asked. One endpoint cannot serve both
// by filtering, and the honest split is that it reports and the caller decides.
//
// ## IT IS O(TABLE) PER REQUEST, WITH NO CACHE, AND THAT IS A KNOWN CEILING
//
// The aggregate reads every live row: no index answers "count by city and offer
// group" without visiting them. Measured at 40,000 live rows on a VACUUMED
// table — about 20 ms for the aggregate and 14 ms for the unplaced count, both
// Seq Scan + HashAggregate. At today's twenty properties it is free; at 400,000
// it is a few hundred milliseconds on an unauthenticated route, which is when it
// needs an answer.
//
// Deliberately not solved here. The Firestore version's hour-long TTL is the
// obvious one and it is now a caller-side concern — Next's cache around the core
// call, or an hourly materialised view as `contractors/stats` (C5) already uses.
// Both are cheap once the number says so; neither is worth building at twenty
// rows, and choosing now would bake in a staleness nobody has been asked about.
//
// `mokawlon-2f` first measured 75.7 ms here and caught it before reporting: a
// bulk INSERT leaves the visibility map empty, so every heap page needs a visit
// and the un-vacuumed figure was nearly four times the real one. The wrong
// number is recorded beside the right one because it is the one a future reader
// would otherwise re-derive.
import { type Queryer } from './properties.ts';

/** Below this a city is served by the board's filter, not by a page of its own. */
export const MIN_FOR_PAGE = 3;

/**
 * The four offer groups, written out.
 *
 * The query counts each with its own `FILTER`, so a fifth group added to
 * `property_offer_types` would be counted in `total` and appear in no bucket —
 * present in the sum, invisible in the breakdown, which is the kind of drift
 * that gets noticed a year later by someone whose numbers do not add up.
 *
 * `jsonb_object_agg` over whatever groups exist would avoid that and cost the
 * response schema its shape: the serialiser would need `additionalProperties`,
 * and this endpoint has no reason for one. So the vocabulary is pinned instead —
 * `property-places.db.test.ts` holds `property_offer_types.group_key` to exactly
 * these four, and a fifth reds there rather than vanishing here.
 */
export const OFFER_GROUPS = ['sale', 'rent', 'wanted', 'other'] as const;
export type OfferGroup = (typeof OFFER_GROUPS)[number];

export interface PlaceCount {
  cityId: number;
  /** The canonical Arabic name. The URL «عقارات للبيع في الرياض» is built from it. */
  name: string;
  regionId: number | null;
  total: number;
  byOffer: Record<OfferGroup, number>;
}

export interface PlaceIndex {
  items: PlaceCount[];
  /**
   * Live adverts belonging to NO city, reported rather than dropped.
   *
   * `city_id` is null for «الكل» and for every city the ETL could not fold onto a
   * canonical spelling — the transform notes expect 451 accounts and 189 listings
   * in that class. The Firestore version did `if (!city) continue` and the number
   * went nowhere, so the index silently described a subset of the board and
   * nothing said how large the gap was. Counting it costs one scalar and turns a
   * silent omission into a figure somebody can act on.
   */
  unplaced: number;
}

const int = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

/**
 * G4. Every city holding a live advert, with its per-offer breakdown.
 *
 * `city` narrows to one, for the city page — which needs one row and would
 * otherwise be handed every city in the Kingdom to find it.
 */
export async function propertyPlaces(
  db: Queryer, city?: number,
): Promise<PlaceIndex> {
  const one = Number.isInteger(city) && (city as number) > 0;
  const params: unknown[] = one ? [city] : [];

  // The name and region come from `cities`, which is reference data with public
  // read — no RLS, no owner. An INNER join is right rather than LEFT: `city_id`
  // is a FK, so a non-null value that finds no city would be a broken reference
  // and belongs in the unplaced count's problem space, not in a row with a null
  // name that renders as an empty link.
  const { rows } = await db.query(
    `SELECT p.city_id, c.name_ar, c.region_id,
            count(*) AS total,
            count(*) FILTER (WHERE p.offer_group = 'sale')   AS sale,
            count(*) FILTER (WHERE p.offer_group = 'rent')   AS rent,
            count(*) FILTER (WHERE p.offer_group = 'wanted') AS wanted,
            count(*) FILTER (WHERE p.offer_group = 'other')  AS other
       FROM properties_live p
       JOIN cities c ON c.id = p.city_id
      ${one ? 'WHERE p.city_id = $1' : ''}
      GROUP BY p.city_id, c.name_ar, c.region_id
      -- Busiest first, because the caller renders a list and the tail is the
      -- part it truncates. The city id breaks the tie so the order is total.
      ORDER BY count(*) DESC, p.city_id`, params);

  // A SECOND STATEMENT FOR THE UNPLACED, and not a `GROUPING SETS` on the first.
  // The first has an inner join to `cities`, which by construction cannot see a
  // row whose `city_id` is null — so the two counts come from different row
  // sets and folding them into one query would mean an outer join and a
  // `HAVING` that reads worse than two plain statements.
  //
  // WHAT MAKES THE SPLIT EXHAUSTIVE IS A FOREIGN KEY, not the seed being tidy,
  // and a reader weighing `GROUPING SETS` later needs to know which fact is
  // load-bearing. `properties_city_id_fkey` guarantees that a non-null `city_id`
  // names a real city, so every live row lands in exactly one of the two counts.
  // Without it a dangling id would be dropped by the inner join AND excluded
  // from the null count — present in neither, invisible in both. `mokawlon-2f`
  // measured the identity at 40,000 live rows: 36,364 grouped + 3,636 unplaced
  // = 40,000 exactly, zero orphans, and it cannot be otherwise while the FK
  // stands.
  //
  // Skipped when a single city was asked for: "how many adverts have no city" is
  // not a fact about city 3, and returning the global figure beside one city's
  // row would invite reading it as that city's.
  const unplaced = one ? 0 : int((await db.query(
    'SELECT count(*) AS n FROM properties_live WHERE city_id IS NULL')).rows[0]?.n);

  return {
    items: rows.map((r) => ({
      cityId: int(r.city_id),
      name: String(r.name_ar ?? ''),
      regionId: r.region_id === null || r.region_id === undefined ? null : Number(r.region_id),
      total: int(r.total),
      byOffer: {
        sale: int(r.sale), rent: int(r.rent),
        wanted: int(r.wanted), other: int(r.other),
      },
    })),
    unplaced,
  };
}

/** The response schema. */
export const PLACE_INDEX_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cityId: { type: 'integer' },
          name: { type: 'string' },
          regionId: { type: ['integer', 'null'] },
          total: { type: 'integer' },
          byOffer: {
            type: 'object',
            properties: {
              sale: { type: 'integer' }, rent: { type: 'integer' },
              wanted: { type: 'integer' }, other: { type: 'integer' },
            },
            required: ['sale', 'rent', 'wanted', 'other'],
          },
        },
        required: ['cityId', 'name', 'total', 'byOffer'],
      },
    },
    unplaced: { type: 'integer' },
  },
  required: ['items', 'unplaced'],
} as const;
