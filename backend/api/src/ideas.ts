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
//     (`backend/etl/src/load/contractors.mjs`) names seven columns —
//     `account_id, ordinal, title, note, image_url, legacy_date_text,
//     created_at` — and no other statement in the ETL touches these two. Every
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
// The last line is the finding, and it is a correctness one before it is a cost
// one: the draft's filter walked all 20,000 rows, removed all 20,000, and
// answered an empty gallery for a trade that 186 photos match. A filter over a
// column with no writer does not return "not many". It returns nothing, with a
// 200.
//
// ## AND THE JOIN-SIDE FILTER CAN REACH AN INDEX, WHICH `@>` NEVER CAN
//
// Under RLS a user qual is pushed beneath the security qual only if it is
// LEAKPROOF, so a non-leakproof operator can never become an index condition —
// the rule that also governs the property board's numeric ranges and G3's bbox.
// `arraycontains` (`@>`) is not leakproof and `arrayoverlap` (`&&`) is not
// either, so `contractor_portfolio_trades` is a GIN index no caller can use.
// `int2eq` and `uuid_eq` both ARE, so the `contractor_trades` predicate is free
// to become one, and the planner takes it when that pays — measured on the same
// fixture with a trade held by 3 of the 2,000 contractors:
//
//   trade 61 (rare)   45 buffers   Index Only Scan using contractor_trades_by_trade
//
// Dense trade: drive the date index and filter. Rare trade: drive
// `contractor_trades_by_trade` and sort 30 rows. Both are right, and the
// planner picks. That choice is the thing leakproofness buys; `@>` would have
// been 20,106 buffers either way.
//
// This makes an earlier note in this header WRONG, and it is retracted: it said
// the trade filter's cost was imposed by `contractor_portfolio_read` being
// `USING (true)` — a policy that grants nothing and charges for it. The policy
// is still `USING (true)` and that is still worth the owner's attention, but it
// is not what made the trade filter expensive here. The operator was, and the
// fix was to stop using that operator, not to change the policy.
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
  /** Who made it — by slug and name, never by id and never by phone. */
  contractorSlug: string | null;
  contractorName: string;
  contractorImageUrl: string;
  contractorVerified: boolean;
}

export interface IdeaQuery { trade?: number; city?: number; limit?: number; cursor?: string }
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
            (SELECT coalesce(array_agg(ct.trade_id ORDER BY ct.ordinal), '{}')
               FROM contractor_trades ct WHERE ct.account_id = p.account_id) AS trade_ids,
            d.city_id,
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

  if (q.city !== undefined) where.push(`d.city_id = ${push(q.city)}::smallint`);
  if (q.trade !== undefined) {
    where.push(`EXISTS (SELECT 1 FROM contractor_trades ct
                         WHERE ct.account_id = p.account_id
                           AND ct.trade_id = ${push(q.trade)}::smallint)`);
  }
  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, 'newest');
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
): Promise<{ item: IdeaPhoto; matchedBy: MatchedBy } | null> {
  const run = async (clause: string, values: unknown[]) => {
    const { rows } = await db.query(
      `SELECT ${IDEA_COLUMNS}
         FROM contractor_portfolio p
         JOIN contractor_directory d ON d.id = p.account_id
        WHERE NOT p.is_hidden AND ${clause}
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 1`, values);
    return rows.length > 0 ? idea(rows[0]) : null;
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

export const IDEA_ITEM_SCHEMA = IDEA_ITEM;
