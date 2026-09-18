// منصة مقاولون — C5: the figures on the homepage's trust strip.
//
// Three numbers under a rule, closing the hero: «مقاول مسجّل»,
// «عرض في سوق المواد», «منطقة ومدينة». They are the first factual claim the site
// makes about itself, which is why the one below matters more than its size.
//
// ## «١٣ منطقة ومدينة» WAS A LITERAL, NOT A COUNT
//
// `siteStats()` ends `return { contractors: snap.data().count, cities: 13 }`.
// The contractor figure is a real aggregate; the second is the number 13, typed
// in. It is presented beside a measured number, in the same typeface, under a
// label that names two different things — «منطقة ومدينة», region AND city.
//
// The catalogue holds 13 regions and 138 cities, so 13 is the region count and
// the label is half right by accident. Nothing in the code says which was meant.
// This endpoint returns both, measured, and lets the caller say which it is
// showing — a public claim about coverage should be a number the database can be
// asked to defend.
//
// The counts here are of things that EXIST, not of catalogue rows: `cities` is
// the cities that hold at least one live contractor, not the 138 the seed
// carries. A directory advertising 138 cities when it has contractors in 40 is
// the same defect one step along.
//
// ## IT IS 30 ms AT 2,500 CONTRACTORS, AND THE COUNTING IS NOT THE COST
//
// Measured as `mokawlon_app` over its own connection, RLS active, on a fixture
// of 2,500 contractors — roughly today's directory:
//
//   three separate scans of contractor_directory   26,122 buffers    96 ms
//   ONE scan, three aggregates                      7,636 buffers    30 ms
//   the same count over contractor_profiles            31 buffers  0.17 ms
//
// The third line is the finding. Counting 2,500 rows costs nothing; what costs
// is that every one of them is passed through `accounts_read`'s seven-way
// disjunction, and `contractor_directory` is a `security_invoker` view over
// `accounts`. 30 ms against 0.17 ms is a factor of 176, and none of it is
// arithmetic.
//
// So the query is written as ONE pass with three aggregates rather than the
// three subqueries it reads as. That is a 3.2x saving for a shape that is
// slightly harder to read, which is the only reason the obvious version is not
// here.
//
// A COLD-CACHE READING OF THE SAME QUERY SAID 235 ms, and it is recorded because
// it is the number a future reader would otherwise re-derive and believe. The
// first run of the three-scan shape hit an unwarmed buffer cache; 96 ms is the
// warm figure for the same statement. Same class as `mokawlon-2f`'s 75.7 ms on
// G4, which was an empty visibility map after a bulk INSERT.
//
// ## Why not the materialised view the plan asks for
//
// §5 lists C5 as "materialised view, hourly", and at 30 ms on an unauthenticated
// homepage that is not an unreasonable ask — a matview is OWNED, so reading it
// skips the disjunction entirely and the 0.17 ms line above is what it would
// cost. What it needs is a refresher, and the worker that would run the cron
// does not exist yet. Building the view now means either a stale number nobody
// has agreed to or a refresh triggered from a request path, which is worse than
// 30 ms.
//
// The same decision G4 and C6 took, for the same reason: report the ceiling, let
// the number ask for the fix. When the worker lands this is a good first cron —
// and unlike those two, the fix here is already named and costed.
import { type Queryer } from './properties.ts';
import { liveListingCount } from './listings.ts';

export interface SiteStats {
  /** Live contractors in the directory: not suspended, deleted or canary. */
  contractors: number;
  /** Cities holding at least one of them — not the 138 in the catalogue. */
  cities: number;
  /** Regions holding at least one of them — not the 13 in the catalogue. */
  regions: number;
  /** Approved, live listings. */
  listings: number;
  /** Approved, live properties. The lead product, and absent from today's strip. */
  properties: number;
}

const int = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

/**
 * C5. The site's own figures.
 *
 * THREE STATEMENTS, NOT ONE, and the split is where the scans are rather than
 * where the numbers go. The first pass takes everything derived from
 * `contractor_directory` at once — see the header for why one pass over that
 * view matters and three do not. The other two count different tables and would
 * gain nothing from being folded in.
 */
export async function siteStats(db: Queryer): Promise<SiteStats> {
  const c = await directoryStats(db);

  // `count(DISTINCT x)` skips nulls, so the unplaced are excluded from `cities`
  // and `regions` without a WHERE — which is the behaviour wanted here and is
  // NOT the same silent drop `geoIndex.ts` made. There the omission hid rows
  // from an index that claimed to be complete; here a contractor with no city
  // genuinely adds no city to the count, and their absence from `cities` is the
  // fact rather than a gap in it. They are still in `contractors`.
  const listings = await liveListingCount(db);
  const { rows: [p] } = await db.query('SELECT count(*) AS n FROM properties_live');

  return { ...c, listings, properties: int(p?.n) };
}

/**
 * The directory's share of C5 alone: one pass over `contractor_directory`. The website's
 * trust strip shows only these (10), and counts its listings elsewhere, so it asks for this
 * rather than paying C5's two other scans (`mokawlon-47`, 10 audit).
 */
export async function directoryStats(
  db: Queryer,
): Promise<Pick<SiteStats, 'contractors' | 'cities' | 'regions'>> {
  const { rows: [c] } = await db.query(
    `SELECT count(*) AS contractors,
            count(DISTINCT city_id)   AS cities,
            count(DISTINCT region_id) AS regions
       FROM contractor_directory`);
  return { contractors: int(c?.contractors), cities: int(c?.cities), regions: int(c?.regions) };
}

export const SITE_STATS_SCHEMA = {
  type: 'object',
  properties: {
    contractors: { type: 'integer' },
    cities: { type: 'integer' },
    regions: { type: 'integer' },
    listings: { type: 'integer' },
    properties: { type: 'integer' },
  },
  required: ['contractors', 'cities', 'regions', 'listings', 'properties'],
} as const;
