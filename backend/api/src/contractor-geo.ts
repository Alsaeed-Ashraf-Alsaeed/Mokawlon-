// منصة مقاولون — C6: which cities hold contractors, and which trades in each.
//
// This is two `GROUP BY`s. `geoIndex.ts` could not be: Firestore has no
// aggregate, so it swept up to 5,000 user documents with a `select()`
// projection, tallied them in JS, and cached the result behind two layers — a
// per-process variable AND `unstable_cache`, because the first is per lambda
// instance and every cold instance rendering any of ~1,600 ISR pages otherwise
// paid the full sweep. It also needed an `EmptyIndex` sentinel so a failed read
// would not be cached for an hour and 404 every city page. None of that is here.
//
// ## It feeds the landing pages, and the floor is the caller's
//
// 292 pages today: one per city, one per city×trade. `MIN_FOR_PAGE` is a product
// rule — a page listing one contractor is a thin page competing with the
// directory that has them, and a directory full of those reads as doorway pages.
// It is exported so the two consumers share one number and deliberately NOT
// applied, exactly as G4 does it: the sitemap wants the pairs above the floor,
// the directory wants every pair that exists because that is its filter list,
// and an endpoint that filtered could serve only one of them.
//
// ## THREE OF THE FIRESTORE VERSION'S SAFEGUARDS ARE NOW STRUCTURAL
//
// Each was a loop-body guard against a shape the schema now forbids, so each is
// absent here rather than reimplemented — and absent for a reason worth writing
// down, because "the old code checked this and the new code does not" is
// otherwise the shape of a regression.
//
//  1. THE CITY FOLD. `canonicalCity()` ran per document because 192 accounts are
//     filed under «جده» and 95 under «جدة», and counting them apart builds two
//     city pages each showing a third of the inventory.
//
//     THIS IS A SCHEMA PROPERTY, NOT A PROMISE ABOUT THE ETL, which is how it
//     was first written here and is a weaker claim than the one available.
//     `mokawlon-3a` gave the proof and `mokawlon-2f` measured its first step:
//
//       ar_fold('جده') = ar_fold('جدة')      the two spellings collapse BEFORE
//                                            the alias table is consulted
//       place_aliases.alias_folded is the PK  the alias -> city map is a FUNCTION;
//                                            one alias cannot reach two cities
//       cities.name_ar is UNIQUE              the taxonomy holds no duplicate city
//                                            for two aliases to split across
//       accounts.city_id is smallint REFERENCES cities
//                                            the grouped column is an INTEGER, so
//                                            no spelling can reach the GROUP BY
//
//     Together there is no pair of rows the old loop would have folded that this
//     GROUP BY leaves apart, for every row anyone inserts later — the same
//     construction-over-measurement move as `trade_ids` in `ideas.ts`. The db
//     test exercises the GROUP BY, which was never the doubtful part.
//
//     WHAT NO CONSTRAINT COVERS is whether `place_aliases` maps each alias to the
//     RIGHT city. That is content correctness, invisible to any schema rule — and
//     the loop-body guard never covered it either, so removing the guard gave up
//     nothing. A wrong alias produced a wrong city in both implementations.
//
//  2. FREETEXT CANNOT ENTER. `services` mixed taxonomy labels with free text —
//     one account stores its whole company bio, with a phone number in it, as a
//     "service" — so the sweep filtered against a `KNOWN_TRADES` set. Its comment
//     records that a pair page per typo is at best a doorway page and at worst a
//     build failure, when the string is long enough to exceed the path limit of
//     the filesystem the prerender writes to. `contractor_trades.trade_id` is a
//     FK to `trades`; freetext lives in `contractor_profiles.services_freetext`
//     and cannot reach this query at all.
//
//  3. ONE CONTRACTOR COUNTS ONCE PER PAIR. The sweep kept a `seen` Set because a
//     contractor can list the same trade twice. `contractor_trades`' PRIMARY KEY
//     is `(account_id, trade_id)`, so a duplicate cannot be stored and `count(*)`
//     equals `count(DISTINCT account_id)` by construction. Written as `count(*)`
//     and pinned in the db suite, because the two agreeing is a property of the
//     key rather than of the data.
//
// ## The population is NARROWER than the Firestore one, deliberately
//
// The sweep asked `wasCustomer == false`. This reads `contractor_directory`,
// which additionally excludes suspended, soft-deleted and canary accounts — so a
// suspended contractor stops being counted toward a city page they can no longer
// be found on. It also excludes the five documents the ETL found that answered
// neither `true` nor `false` to `wasCustomer`, since an absent field satisfies
// neither and they carry no `contractor_profiles` row.
//
// ## IT IS O(TABLE) PER REQUEST, WITH NO CACHE — the same ceiling as G4
//
// No index answers "count by city, and by city and trade" without visiting the
// rows. At today's ~2,500 contractors it is free. The Firestore version's
// hour-long TTL is now a caller-side concern — Next's cache around the core
// call, or an hourly materialised view as C5 uses — and neither is worth
// building before the number says so.
import { type Queryer } from './properties.ts';

/**
 * The dimensions this endpoint GROUPS BY, and it is a disclosure invariant.
 *
 * ## EVERY DIMENSION C6 GROUPS BY MUST BE ONE C1 CAN FILTER
 *
 * `mokawlon-e6` raised the small-cell question on this endpoint: a city×trade
 * pair with a count of 1 says there is exactly one contractor in that city
 * holding that trade. `mokawlon-2f` measured whether that discloses anything and
 * it does not — C1 already filters the public directory by those same two
 * dimensions (`contractors.ts:166,168`), so a reader who learns the count can
 * call `GET /api/v1/contractors?city=7&trade=8` and be handed that contractor's
 * name, slug, city and rating directly. The aggregate gives up nothing the
 * enumeration does not already serve, and suppressing the cell would hide a
 * landing page from a contractor who exists rather than protect anyone.
 *
 * k-anonymity binds when an aggregate is the ONLY access to a population. Here
 * the population is listable with the same predicates, so it does not bind.
 *
 * WHICH IS A CONDITION, NOT A PROPERTY OF COUNTS — and this is why the list
 * below exists rather than a paragraph. The moment this endpoint groups by a
 * dimension C1 CANNOT filter, the aggregate becomes the only access and a count
 * of 1 becomes a fact about an identifiable person that no public list will give
 * up. Verification status, a rating band, whether they hold a portfolio: any of
 * those would flip it.
 *
 * So the rule is not "watch the cell size", which is unfalsifiable prose. It is
 * "every dimension here must be filterable there", which
 * `contractor-geo.test.ts` checks by ASKING C1 — injecting each dimension as a
 * querystring parameter and requiring the route not to refuse it. Adding a
 * `GROUP BY` without the matching filter reds.
 */
export const GROUPED_BY = ['city', 'trade'] as const;

/** Below this, a pair is served by the directory's filter and gets no page. */
export const MIN_FOR_PAGE = 2;

export interface GeoCity {
  cityId: number;
  /** The canonical Arabic name. «مقاولين في الرياض» is built from it. */
  name: string;
  regionId: number | null;
  count: number;
}

export interface GeoPair {
  cityId: number;
  tradeId: number;
  tradeName: string;
  count: number;
}

export interface GeoIndex {
  cities: GeoCity[];
  pairs: GeoPair[];
  /**
   * Contractors belonging to NO city, reported rather than dropped.
   *
   * `city_id` is null for «الكل» and for every location the ETL could not fold
   * onto a canonical spelling — the transform notes expect 451 accounts in that
   * class. `geoIndex.ts` did `if (!city) continue` and the number went nowhere,
   * so the index silently described a subset of the directory and nothing said
   * how large the gap was.
   */
  unplaced: number;
}

const int = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

/**
 * C6. The city and city×trade index behind the landing pages.
 *
 * `city` narrows to one, for a city page that would otherwise be handed every
 * city in the Kingdom to find its own row.
 */
export async function contractorGeo(db: Queryer, city?: number): Promise<GeoIndex> {
  const one = Number.isInteger(city) && (city as number) > 0;
  const params: unknown[] = one ? [city] : [];
  const where = one ? 'WHERE d.city_id = $1' : '';

  // INNER to `cities` in both, and that is what excludes the unplaced from the
  // grouped rows: a null `city_id` matches no city. It is also right for a
  // non-null id that finds no city — that would be a broken reference, and
  // `accounts_city_id_fkey` says it cannot happen, so a LEFT join would add a
  // row with an empty name that renders as a link to nowhere.
  const { rows: cityRows } = await db.query(
    `SELECT d.city_id, c.name_ar, c.region_id, count(*) AS n
       FROM contractor_directory d
       JOIN cities c ON c.id = d.city_id
      ${where}
      GROUP BY d.city_id, c.name_ar, c.region_id
      -- Busiest first: the caller renders a list and the tail is what it cuts.
      -- The id breaks the tie so the order is total rather than merely sorted.
      ORDER BY count(*) DESC, d.city_id`, params);

  const { rows: pairRows } = await db.query(
    `SELECT d.city_id, ct.trade_id, t.label, count(*) AS n
       FROM contractor_directory d
       JOIN contractor_trades ct ON ct.account_id = d.id
       JOIN cities c ON c.id = d.city_id
       JOIN trades t ON t.id = ct.trade_id
      ${where}
      GROUP BY d.city_id, ct.trade_id, t.label
      ORDER BY count(*) DESC, d.city_id, ct.trade_id`, params);

  // A SECOND STATEMENT rather than a GROUPING SET, for G4's reason: the grouped
  // queries carry an inner join to `cities`, which by construction cannot see a
  // null `city_id`, so the counts come from different row sets. Skipped when one
  // city was asked for — "how many contractors have no city" is not a fact about
  // Riyadh, and returning it beside Riyadh's row invites reading it as Riyadh's.
  const unplaced = one ? 0 : int((await db.query(
    'SELECT count(*) AS n FROM contractor_directory WHERE city_id IS NULL')).rows[0]?.n);

  return {
    cities: cityRows.map((r) => ({
      cityId: int(r.city_id),
      name: String(r.name_ar ?? ''),
      regionId: r.region_id === null || r.region_id === undefined ? null : Number(r.region_id),
      count: int(r.n),
    })),
    pairs: pairRows.map((r) => ({
      cityId: int(r.city_id),
      tradeId: int(r.trade_id),
      tradeName: String(r.label ?? ''),
      count: int(r.n),
    })),
    unplaced,
  };
}

export const GEO_INDEX_SCHEMA = {
  type: 'object',
  properties: {
    cities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cityId: { type: 'integer' },
          name: { type: 'string' },
          regionId: { type: ['integer', 'null'] },
          count: { type: 'integer' },
        },
        required: ['cityId', 'name', 'count'],
      },
    },
    pairs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cityId: { type: 'integer' },
          tradeId: { type: 'integer' },
          tradeName: { type: 'string' },
          count: { type: 'integer' },
        },
        required: ['cityId', 'tradeId', 'tradeName', 'count'],
      },
    },
    unplaced: { type: 'integer' },
  },
  required: ['cities', 'pairs', 'unplaced'],
} as const;
