// منصة مقاولون — C7 and C8: the ideas gallery, and one idea.
//
// Every photo a contractor has published of finished work, browsable by trade
// and city. It is the one surface where a visitor arrives wanting the WORK and
// finds the contractor second.
//
// ## It is a table now, and that is the whole change
//
// There was never an `ideas` collection. A photo was derived from a
// contractor's `projects` array, so the gallery swept up to 600 user documents
// and unpacked their arrays in JS on every load, and a photo's id had to be
// COMPUTED by percent-encoding its image URL — which is why `/ideas/{id}`
// currently embeds the Firebase Storage host in the path and breaks the day
// storage moves. `contractor_portfolio` is that array, normalised, with a real
// id; `legacy_photo_id` keeps the derived one so the old links still redirect.
//
// ## THE PHONE COMES OFF
//
// Today's `IdeaPhoto` carries `contractorPhone` — a contractor's number on a
// public grid of photographs, with no action attached to it. This publishes the
// contractor's SLUG and NAME instead, which is what a reader needs to click
// through, and the slug is the address the migration created precisely so a
// phone would stop being one. Strictly narrower than what ships.
//
// `contractor_directory` is the join target rather than `accounts`, and it
// carries no phone column at all — so this cannot regress by someone adding a
// field later. The account's own row is not reachable from here.
//
// ## A PHOTO HAS NO TRADE AND NO CITY OF ITS OWN — the filters join instead
//
// `contractor_portfolio` carries `trade_ids` and `city_id`, and an earlier draft
// of this file filtered on them. That was wrong twice over, and the second half
// is why it matters:
//
//  1. NOTHING WRITES THEM. The loader's INSERT
//     (`backend/etl/src/load/contractors.mjs`) names eight columns —
//     `account_id, ordinal, title, note, image_url, legacy_date_text,
//     created_at, legacy_photo_id` — and neither of these two is among
//     them, and no other statement in the ETL touches them.
//
//     SAY EIGHT, NOT SEVEN: `legacy_photo_id` IS written, by the same
//     change that added C8, and it is the sole non-uuid path in
//     `ideaByAddress` below. A reader who takes "nothing writes it" too
//     broadly and tidies the column away kills the 301 for every old
//     `/ideas/{url}` link. `mokawlon-3a` nearly filed the opposite finding
//     here, by reading a multi-line INSERT through a line-oriented filter
//     — the column sits on a continuation line, and only the first line
//     carries the table name.
//
//     AND FOR THE TWO THAT ARE DEAD, CONSTRUCTION BEATS MEASUREMENT:
//     `trade_ids` is `NOT NULL DEFAULT '{}'` with no writer, so
//     `p.trade_ids @> ARRAY[n]` is false for EVERY row anyone will ever
//     insert, not merely for the rows I measured. `city_id` is nullable
//     with no writer, so it is always NULL. Every
//     row in existence has `trade_ids = '{}'` and `city_id IS NULL`.
//
//     THAT SENTENCE IS LOAD-BEARING, so it is established three ways and not
//     one, because a single grep proves only that a grep found nothing. In the
//     migrations both columns appear ONLY inside `CREATE TABLE` and in two index
//     definitions — no UPDATE, no backfill. In the live catalogue neither is
//     GENERATED and neither carries a computing DEFAULT (`trade_ids` defaults to
//     `'{}'`, which is the claim itself). And `contractor_portfolio` has no
//     triggers at all. The INSERT is therefore the only writer there has ever
//     been, and it named neither column.
//  2. THE SOURCE HAS NO SUCH FIELD EITHER. In `photosFromContractor`
//     (`webapp/src/lib/models/idea.ts`) a photo's `trades` is
//     `user.services` — the CONTRACTOR's trade list, copied onto every photo of
//     theirs — and its location is `contractorLocation`. A Firestore project
//     entry is `{name, date, comment, imageUrl}`; it has never carried a trade
//     or a city. So the two columns are a denormalisation of the account, not a
//     property of the photograph, and a copy that would go stale the moment a
//     contractor edits their trades or moves city.
//
// Measured, 20,000 photos over 2,000 contractors, as `mokawlon_app` over its own
// connection with RLS active (`EXPLAIN (ANALYZE, BUFFERS)`, LIMIT 25):
//
//   gallery, no filter                              221 buffers   (index scan)
//   city   via d.city_id      = 7                   840 buffers   25 of 556 walked
//   trade  via contractor_trades EXISTS           2,295 buffers   25 of 186 walked
//   trade  via p.trade_ids @> ARRAY[7]           20,106 buffers   AND ZERO ROWS
//
// THE FIRST LINE HELD ONLY FOR DISTINCT TIMESTAMPS, and the loader does not write those:
// every undated migrated photograph shares one instant, the load's now() when this was
// measured and the loader's stand-in, 1 January 2000, since BD. With the index's tiebreak
// ascending against this query's descending, an Incremental Sort read the whole tie group
// per page (mokawlon-47, 10 audit: 30,365 buffers at a 6,666-row tie). 0218 makes the
// indexes `id DESC`; re-measured as the app role over a 5,000-row tie: an Index Scan of 51
// rows, 4 buffers on this table, no sort. mokawlon-47, at a 6,666-row tie: page one 30,987
// → 404 buffers, page two inside the tie 30,138 → 402.
//
// 0218 is DROP + CREATE, which locks the table briefly; with no production database yet
// that is fine. A later change to these indexes on a live database wants CREATE INDEX
// CONCURRENTLY, outside a transaction.
//
// THE CITY FILTER WAS A SCAN until 0335: `coalesce(p.city_id, d.city_id) = $n` was over the
// directory's city, which no portfolio index can serve (mokawlon-47: 39,050 buffers, 218 ms with
// 1,000 contractors in the city). The app's gallery filters by city, so before it moved to the API
// the owner chose to fix this (25 October 2026): the same coalesce is now STORED on the photograph,
// as `effective_city_id`, kept by triggers on the portfolio and on the account's city, and served by
// `contractor_portfolio_effective_city`. The item still SHOWS the coalesce read live; the two agree
// because the triggers keep them agreeing. Measured on 0335 (the phone lane, 25 October): 2,000
// contractors and 20,000 photographs, as `mokawlon_app` over its own connection with RLS active,
// EXPLAIN (ANALYZE, BUFFERS), the first page of 25:
//
//   a city holding half the photographs    before 36,611 buffers 22.4 ms (Seq Scan, then sort)
//                                          after     255 buffers  0.37 ms (Index Scan, effective_city)
//   a city of the forty small ones         before  7,336 buffers 14.5 ms (Seq Scan, then sort)
//                                          after     233 buffers  0.34 ms (Index Scan, effective_city)
//
// THE REGION FILTER (0546, pathwalk, 7 December 2026) is the same move one level up. A region's own
// entry («الرياض») names the province and its seat (0334), and every other board filters it as its
// region, so C7 takes `region=`, and the region of the effective city is stored beside it, by the
// same trigger, and served by `contractor_portfolio_effective_region`. Measured on 0546: 1,000
// contractors and 20,000 photographs (region 1 holding 9,323, region 13 holding 73), as
// `mokawlon_app` with RLS active, EXPLAIN (ANALYZE, BUFFERS), a page of 25, against the unstored
// alternative, `effective_city_id = ANY(the region's cities)`:
//
//   the big region, page 1 and row 4,600   stored   288 / 278 buffers  1.5 / 1.8 ms (Index Scan, effective_region)
//                                          any-of   325 / 309 buffers  0.8 / 0.8 ms (Index Scan, gallery, filtered)
//   the smallest region, page 1            stored   278 buffers        1.3 ms       (Index Scan, effective_region)
//                                          any-of 7,201 buffers        7.5 ms       (the whole gallery walked)
//
// The any-of plan walks the gallery's order until a page matches, so its cost is the gallery's size
// over the region's share of it: fine for the big region, and unbounded for a small one as the
// gallery grows. The stored region is one index range for every region.
//
// The last line is the finding, and it is a correctness one before it is a cost
// one: the draft's filter walked all 20,000 rows, removed all 20,000, and
// answered an empty gallery for a trade that 186 photos match. A filter over a
// column with no writer does not return "not many". It returns nothing, with a
// 200.
//
// ## THE 20,106 IS A PLAN CHOICE, NOT A PROHIBITION — I had this backwards
//
// This header said, in two successive versions, that `@>` could never reach
// `contractor_portfolio_trades`, because under RLS a user qual is pushed beneath
// the security qual only if it is LEAKPROOF and `arraycontains` is not. That
// rule is real and it governs the property board's numeric ranges and G3's
// bbox. IT DOES NOT BIND HERE, and `mokawlon-2f` caught it.
//
// `contractor_portfolio` HAD two PERMISSIVE policies —
// `contractor_portfolio_read USING (true)` and
// `contractor_portfolio_own USING (account_id = app_account_id())`. Permissive
// policies are OR'd, so the security qual WAS `true OR …`: constant true, no
// barrier for a user qual to sink beneath, and leakproofness with nothing to
// bind on. Reproduced at the time on 5,000 photos as `mokawlon_app`, RLS active,
// with no ORDER BY:
//
//   Bitmap Heap Scan on contractor_portfolio p
//     Recheck Cond: (trade_ids @> '{8}'::smallint[])
//     ->  Bitmap Index Scan on contractor_portfolio_trades
//           Index Cond: (trade_ids @> '{8}'::smallint[])
//
// A non-leakproof operator AS AN INDEX CONDITION, on this table, under RLS. So
// the honest account of the 20,106 was that the planner preferred to satisfy
// `ORDER BY created_at DESC … LIMIT 25` from an ordered path and apply `@>` as a
// filter — a plan chosen, not a plan forbidden.
//
// ## THAT STOPPED BEING TRUE ON 14 SEPTEMBER 2026, and it was made untrue
//
// `0201_contractor_visibility_policies.sql` (owner decision AO) narrowed the read
// arm to `USING (NOT is_hidden)`, because that visibility rule lived only in
// whichever query remembered it and the contractor detail page had already
// forgotten — publishing photographs their owner had hidden, with nothing in the
// database able to stop it. So this table now HAS a real barrier and the
// leakproofness rule binds on it. Re-measured after the migration, same shape:
//
//   Seq Scan on contractor_portfolio
//     Filter: ((NOT is_hidden) OR account_id = …) AND (trade_ids @> '{8}')
//
// The `@>` is no longer an index condition. So `contractor_portfolio_trades` is
// now unreachable AND useless — the second because nothing writes the column,
// which was always the real reason to abandon that filter.
//
// C7'S OWN SHAPE IS UNAFFECTED, checked rather than assumed: with the barrier in
// place, `NOT p.is_hidden` ordered by `created_at DESC, id DESC` still plans as
// an Index Scan on `contractor_portfolio_gallery` under an Incremental Sort. A
// bare boolean has no operator function to be non-leakproof, and the gallery
// index is PARTIAL on that same predicate — an index predicate is a plan-time
// implication proof, never a qual, so leakproofness has no say in it.
//
// THE MORAL OF THE PAIR, which is why both halves are kept rather than the
// second replacing the first: this header asserted that a rule did not apply to a
// table, and a later decision made it apply. A claim about a POLICY is a claim
// about something somebody may deliberately change, so it dates.
// `0190_rls.test.mjs` pins which tables are which and is the thing to read.
//
// AND THE PART I RETRACTED WAS THE TRUE PART. An earlier version blamed the cost
// on `contractor_portfolio_read` being `USING (true)`, and I withdrew that in
// favour of leakproofness — backwards in a single move, because `USING (true)`
// is exactly what makes the leakproofness argument inapplicable to this table.
// It is not "still worth the owner's attention" as a separate matter; it was the
// reason the mechanism I named was switched off here — and the owner has since
// attended to it, which is what the section above records.
//
// THE RULE STILL HOLDS WHERE IT HOLDS, and the boundary is pinned rather than
// described. One permissive `USING (true)` beside other permissive policies makes
// RLS pushdown-transparent, and the rule then explains nothing about that table.
// Which tables those are is asserted in `backend/db/test/0190_rls.test.mjs` —
// "exactly these tables have no read barrier, and no others" — because a list in
// a comment cannot red when a policy changes. At the time of writing: 19 of the
// 65 tables with RLS collapse, 46 keep a barrier, and `properties`, `listings`,
// `accounts`, `requests` and `reviews` are all in the second group, so G2, G3 and
// H1 are untouched.
//
// THIS SENTENCE PREVIOUSLY NAMED THREE COLLAPSING TABLES AND READ AS EXHAUSTIVE.
// The sweep behind it covered eight tables I had picked by hand, and I wrote the
// result without its scope. `mokawlon-2f` swept properly: nineteen, five of which
// `backend/api/src` reads — the three named here plus `contractor_jobs_done` and
// `contractor_service_areas`. A reader looking up either of those found them on
// neither list and was back to guessing, which is what the sweep was for. The
// same error one level up from the one this section already documents: there a
// number invited a mechanism, here a correct query invited a summary, and the
// summary is what shipped. Write the scope beside the result, and where the
// result is a catalogue fact, pin it instead of describing it.
//
// NONE OF THIS CHANGES THE FILTER, because the reason to abandon
// `p.trade_ids @>` was never its cost. The column is empty, so it returns
// nothing however it is planned. What survives of the leakproof argument is a
// reason to prefer the join-side predicate on a table that DOES have a barrier —
// `int2eq` and `uuid_eq` are leakproof — and, measured on the 20,000-row
// fixture, a trade held by 3 of 2,000 contractors drives
// `contractor_trades_by_trade` at 45 buffers where the dense case walks the date
// index at 2,295.
//
// TWO INDEXES WERE CALLED DEAD, which `mokawlon-3a` put most sharply:
// `contractor_portfolio_trades` a GIN index over arrays that are always `'{}'`
// and `contractor_portfolio_city` leading on a column that is always NULL.
// NEITHER COLUMN IS ALWAYS EMPTY ANY MORE, and the paragraphs above that say a
// column has no writer, is empty, or that the table has no triggers are dated by
// this one. `portfolio_add` (0237) writes both on every photograph it adds — the
// account's trades, and the city the caller names or else the account's, as
// copies — so `'{}'` and NULL are left on the loaded rows and on photographs
// added while their account had none. The table has had triggers since 0296
// (`uploads_hold`) and 0335 (`contractor_portfolio_effective_city`).
//
// So each index has its own reason now. `contractor_portfolio_city` is
// SUPERSEDED: nothing filters `p.city_id` alone, and since 0335 C7's city filter
// reads `effective_city_id` through `contractor_portfolio_effective_city`.
// `contractor_portfolio_trades` is the index the 14 September section above
// found unreachable once the read barrier came in, `@>` not being leakproof; that
// was measured on rows the door had not yet written, and is not re-measured here.
// Both are still write amplification on every portfolio insert. Whether to drop
// either is the owner's decision (AP in `docs/YOUR-STEPS.md`); it is raised, not
// taken here.
//
// `completed_on` and `project_value` have no writer either. `project_value` is
// withheld for the reason C3 withholds it. `completed_on` is simply not
// published: a field that is null for every row that exists is a promise to
// clients about a shape the data has never had. `created_at` already carries
// the project's own date — the loader parses it there — and `legacy_date_text`
// keeps the raw string. Adding `completedOn` back the day something fills the
// column is an addition, not a break.
import { type Queryer } from './properties.ts';
import { BadCursorError, encodeCursor, decodeCursor } from './cursor.ts';
import { projectPhotos, projectPhotosSql } from './portfolio-photos.ts';

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 24;

export interface IdeaPhoto {
  id: string;
  imageUrl: string;
  title: string;
  note: string;
  /** The CONTRACTOR's trades and city — the same fields the filters select on. */
  tradeIds: number[];
  cityId: number | null;
  createdAt: string;
  /** When the work finished, when the photograph says. A date, not an instant. */
  completedOn: string | null;
  /** Who made it — by slug and name, never by id and never by phone. */
  contractorSlug: string | null;
  contractorName: string;
  contractorImageUrl: string;
  contractorVerified: boolean;
}

/**
 * `region` is a whole region: the photograph's city, else its contractor's, in that region (0546). The app
 * sends it for a region's own entry («الرياض» names the province and its seat: 0334), as it does to the
 * directory. It composes with `city` and `trade` (AND), as C1's does.
 */
export interface IdeaQuery { trade?: number; city?: number; region?: number; limit?: number; cursor?: string }
export interface IdeaPage { items: IdeaPhoto[]; nextCursor: string | null }

const iso = (v: unknown): string =>
  v instanceof Date ? v.toISOString() : (v === null || v === undefined ? '' : String(v));

/**
 * The columns every idea row carries.
 *
 * `trade_ids` is a scalar subquery rather than `p.trade_ids`, so what is shown
 * and what is filtered are the same fact about the same account.
 *
 * IT RUNS ONCE PER RETURNED ROW, NOT ONCE PER ROW EXAMINED — measured, because
 * asserting it would have been the cheaper and less trustworthy thing to do.
 * On the 20,000-row fixture at LIMIT 25, as `mokawlon_app` with RLS active:
 *
 *     SubPlan 1
 *       ->  Aggregate (actual rows=1.00 loops=25)
 *             Buffers: shared hit=76
 *
 * 25 loops for 25 rows, on a `Result` node ABOVE the sort, while the index scan
 * beneath it examined 26. If a future plan ever hoists this below the LIMIT the
 * loop count is where that shows, and the cost stops being bounded by the page.
 */
const IDEA_COLUMNS = `p.id, p.title, p.note, p.image_url, p.created_at,
            -- ::text, AND THE GUARD FOR IT IS A TYPE AND NOT A VALUE — see
            -- ideas.db.test.ts. The bug below is invisible under UTC, which is
            -- what a CI runner defaults to, so an assertion on the date itself
            -- cannot distinguish this cast from its absence where it matters.
            --
            -- THE REASON IS A MEASURED OFF-BY-ONE DAY. node-postgres
            -- parses a DATE into a JS Date at LOCAL midnight, so
            -- toISOString().slice(0,10) returns the PREVIOUS day anywhere east
            -- of UTC: measured in Africa/Cairo, the date 2026-02-01 came back as
            -- 2026-01-31T22:00:00Z and published as 2026-01-31. Riyadh is UTC+3,
            -- so in production every completion date would have been a day
            -- early. Rendering it in SQL removes the JS timezone from the path
            -- entirely — the same move sort_key::text makes two lines from
            -- here, for the same family of reason.
            p.completed_on::text AS completed_on,
            -- THE PHOTOGRAPH'S OWN, FALLING BACK TO THE ACCOUNT'S. Owner
            -- decision AP: these columns had no writer and no meaning, and are
            -- now an OVERRIDE — a Riyadh contractor showing a job in Jeddah, a
            -- plumber showing the tiling they also do. Empty array and NULL mean
            -- "this photograph does not say", so the account answers. See 0203.
            CASE WHEN p.trade_ids <> '{}' THEN p.trade_ids
                 ELSE (SELECT coalesce(array_agg(ct.trade_id ORDER BY ct.ordinal), '{}')
                         FROM contractor_trades ct
                        WHERE ct.account_id = p.account_id) END AS trade_ids,
            coalesce(p.city_id, d.city_id) AS city_id,
            d.slug AS contractor_slug, d.name AS contractor_name,
            d.image_url AS contractor_image_url,
            d.verification_status = 'verified' AS contractor_verified`;

function idea(r: Record<string, unknown>): IdeaPhoto {
  return {
    id: String(r.id),
    imageUrl: String(r.image_url ?? ''),
    title: String(r.title ?? ''),
    note: String(r.note ?? ''),
    tradeIds: Array.isArray(r.trade_ids) ? r.trade_ids.map((t) => Number(t)) : [],
    cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
    createdAt: iso(r.created_at),
    // Already 'YYYY-MM-DD' from the database; nothing to reformat and no
    // timezone to get wrong.
    completedOn: r.completed_on === null || r.completed_on === undefined
      ? null : String(r.completed_on),
    contractorSlug: r.contractor_slug === null || r.contractor_slug === undefined
      ? null : String(r.contractor_slug),
    contractorName: String(r.contractor_name ?? ''),
    contractorImageUrl: String(r.contractor_image_url ?? ''),
    contractorVerified: r.contractor_verified === true,
  };
}

/**
 * C7. The gallery, newest first.
 *
 * The join is INNER, and unlike C3's it should be: a photo whose contractor the
 * directory does not carry belongs to a suspended, deleted or non-contractor
 * account, and showing that work with no maker is worse than not showing it. C3
 * joins LEFT because a review is a rating that must still count; a photo is only
 * ever an advertisement for the person who made it.
 */
export async function listIdeas(db: Queryer, q: IdeaQuery = {}): Promise<IdeaPage> {
  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const params: unknown[] = [];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };
  // `NOT p.is_hidden` is the owner's own switch and is also the predicate of the
  // two partial indexes this query can reach, so it is never optional.
  const where = ['NOT p.is_hidden'];

  // THE FILTERS MATCH THE EFFECTIVE VALUE, which is what the card shows. A
  // filter that selected on the account while the card displayed the
  // photograph's own would render a result that does not match the search that
  // found it — the defect this endpoint already had once, in the other
  // direction.
  if (q.city !== undefined) {
    // The photograph's city, else its contractor's — stored, so the city's own index serves it (0335).
    where.push(`p.effective_city_id = ${push(q.city)}::smallint`);
  }
  if (q.region !== undefined) {
    // The region of that same city, stored beside it, so the region's own index serves it (0546).
    where.push(`p.effective_region_id = ${push(q.region)}::smallint`);
  }
  if (q.trade !== undefined) {
    // Two branches because the override has two cases, not because the SQL
    // wants to be clever: a photograph that names its own trades is judged on
    // those ALONE — that is what overriding means — and one that names none is
    // judged on its contractor's.
    const t = push(q.trade);
    where.push(`(CASE WHEN p.trade_ids <> '{}'
                      THEN p.trade_ids @> ARRAY[${t}::smallint]
                      ELSE EXISTS (SELECT 1 FROM contractor_trades ct
                                    WHERE ct.account_id = p.account_id
                                      AND ct.trade_id = ${t}::smallint) END)`);
  }
  // THE VIEWER'S OWN BLOCKS (W-8c): a contractor the caller blocked has no photograph in their gallery, as the app's
  // gallery skipped them on Firebase (UsersCubit, by the photograph's contractor number). The API sends no phone, so
  // the filter is here or it is lost. The rule and reasons of the request board, the property board and the directory
  // (H5-0b-1, W-8a, W-8b): ONE DIRECTION (row security keeps the block out of the blocked person's sight anyway:
  // blocks_own); NULL for a guest, so a guest's gallery, and the website's shared one, is untouched.
  where.push('NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = p.account_id)');
  // THE PUBLIC GALLERY, WHOEVER ASKS: the directory's own reason (contractors.ts, 0338). Read as the caller, the
  // profile's own arm and an elevated moderator's arm admit a contractor who is not `owner_visible`; the photograph's
  // own arm is already closed by `NOT p.is_hidden` above.
  where.push('d.owner_visible');
  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, 'newest', 'instant');
    if (c === null || c.key === null) throw new BadCursorError();
    where.push(`(p.created_at, p.id) < (${push(c.key)}::timestamptz, ${push(c.id)}::uuid)`);
  }

  const over = push(limit + 1);
  const { rows } = await db.query(
    `SELECT ${IDEA_COLUMNS}, p.created_at::text AS sort_key
       FROM contractor_portfolio p
       JOIN contractor_directory d ON d.id = p.account_id
      WHERE ${where.join(' AND ')}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${over}`, params);

  const kept = rows.slice(0, limit);
  const last = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: kept.map(idea),
    nextCursor: rows.length > limit && last !== null
      ? encodeCursor('newest', String(last.sort_key), String(last.id)) : null,
  };
}

export type MatchedBy = 'id' | 'legacy';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * C8. One idea, by its id or by the address the old site gave it.
 *
 * THE LEGACY FORM IS A PERCENT-ENCODED IMAGE URL, so it embeds the Firebase
 * Storage host and is the one legacy address that breaks by itself the day
 * storage moves — the others break only when their entity moves.
 * `legacy_photo_id` stores it verbatim and is matched as an opaque string: no
 * decoding, no host rewriting, no parsing. An address the old site minted is a
 * row in a table, not a pattern.
 *
 * THE CALLER PASSES THE ENCODED FORM, ALREADY DECODED ONCE BY ITS ROUTER, and
 * this function re-encodes rather than trusting either shape. `photoIdFor` is
 * `encodeURIComponent(imageUrl)`, and a Firebase Storage URL contains `%2F` in
 * its object path, so the stored id contains `%252F`. A router that decodes the
 * path segment hands back `%2F` — one decode short of the URL and one decode
 * past the id. Decoding it again produced a literal `/` and matched no photo,
 * which 404'd every `/ideas/[id]` page on the live site while its sibling routes
 * were fine, because a date or a phone has no `%` left to mangle. Both spellings
 * are tried here for the same reason the old page accepted both: a link built by
 * hand, or a client that did not encode, should still resolve.
 *
 * TWO CONTRACTORS CAN PUBLISH THE SAME IMAGE URL. The unique index is
 * `(account_id, image_url)`, so a shared URL is two rows with one legacy id, and
 * the old gallery's sweep took whichever it met first. The order here is the
 * gallery's own, so "first" means newest — deterministic, rather than whatever
 * the heap offers.
 */
export async function ideaByAddress(
  db: Queryer, address: string,
): Promise<{ item: IdeaPhoto & { photos: string[] }; matchedBy: MatchedBy } | null> {
  const run = async (clause: string, values: unknown[]) => {
    const { rows } = await db.query(
      `SELECT ${IDEA_COLUMNS}, ${projectPhotosSql('p')} AS photos
         FROM contractor_portfolio p
         JOIN contractor_directory d ON d.id = p.account_id
        WHERE NOT p.is_hidden AND ${clause}
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 1`, values);
    // The detail opens the project's album (0365); the grid (C7) shows covers and reads none of it.
    return rows.length > 0 ? { ...idea(rows[0]), photos: projectPhotos(rows[0].photos, String(rows[0].image_url ?? '')) } : null;
  };

  if (UUID.test(address)) {
    const hit = await run('p.id = $1::uuid', [address]);
    return hit === null ? null : { item: hit, matchedBy: 'id' };
  }
  // Verbatim, or re-encoded — one index scan over both spellings.
  const spellings = [...new Set([address, encodeURIComponent(address)])];
  const hit = await run('p.legacy_photo_id = ANY($1::text[])', [spellings]);
  return hit === null ? null : { item: hit, matchedBy: 'legacy' };
}

const IDEA_ITEM = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    imageUrl: { type: 'string' },
    title: { type: 'string' },
    note: { type: 'string' },
    tradeIds: { type: 'array', items: { type: 'integer' } },
    cityId: { type: ['integer', 'null'] },
    createdAt: { type: 'string' },
    completedOn: { type: ['string', 'null'] },
    contractorSlug: { type: ['string', 'null'] },
    contractorName: { type: 'string' },
    contractorImageUrl: { type: 'string' },
    contractorVerified: { type: 'boolean' },
  },
  required: ['id', 'imageUrl', 'createdAt', 'contractorName'],
} as const;

export const IDEA_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: IDEA_ITEM },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items'],
} as const;

/** C8, one idea: the grid's item and the project's every picture, the cover first (0365). The grid's items carry none. */
export const IDEA_ITEM_SCHEMA = {
  ...IDEA_ITEM,
  properties: { ...IDEA_ITEM.properties, photos: { type: 'array', items: { type: 'string' } } },
  required: [...IDEA_ITEM.required, 'photos'],
} as const;
