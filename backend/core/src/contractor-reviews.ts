// منصة مقاولون — C3 and C4: one contractor's reviews, and one contractor's work.
//
// Both are the paged forms of things C2 already shows a preview of. C2 returns
// the first few portfolio items and a total; a visitor who wants the rest asks
// here. Neither is a new disclosure — they are the same rows, further down.
//
// ## The reviewer is named and not identified
//
// Today's page shows `raterName`, a denormalised string the Firestore model
// carried. `review_feed` exposes `rater_id` instead, and publishing that would
// be strictly worse than what ships: a uuid is a perfect grouping key, so anyone
// could collect every review one person has written across every contractor.
// A name is what the reader needs and is a poor handle — many people share one.
//
// So C3 joins for the name and withholds the id, which is the same trade D1 and
// G1 make for `owner_id`.
//
// AND THE POLICY ALREADY ANTICIPATED THIS. `accounts_read`'s third arm is
//
//     OR EXISTS (SELECT 1 FROM reviews r
//                 WHERE r.rater_id = accounts.id AND r.deleted_at IS NULL)
//
// — an account becomes visible by having written a review. It does not mention
// the reader, which reads like a leak until you find the surface it exists for;
// this is that surface. A reviewer is usually a CUSTOMER, and no other arm of
// that policy would admit a customer's row to a stranger, so without this arm
// the join would return null and every review would display anonymously.
//
// ## `criteria` is jsonb and is NOT the `specs` problem
//
// The three catalogues needed `filterSpecs` because their keys are client-chosen
// from a 139/93/221-key space. `criteria` is built by the view from
// `review_criteria_scores`, whose `criterion` column is an ENUM of exactly eight
// labels — the contractor's four (workmanship, punctuality, cleanliness,
// priceAccuracy) and, since 0505, the customer's four (requirementsClarity,
// paymentCommitment, responsiveness, agreementCommitment). A closed set the
// database enforces, so the response schema DECLARES all eight rather than
// falling back to `additionalProperties: true`, and a ninth label added to the
// enum without being added here is dropped by the serialiser and caught by the
// db suite rather than silently published.
import { type Queryer } from './properties.ts';
import { BadCursorError, encodeCursor, decodeCursor } from './cursor.ts';
import { projectPhotos, projectPhotosSql } from './portfolio-photos.ts';

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 15;

/**
 * The eight `review_criterion` declares, in its order: the contractor's four, then the customer's four (0505).
 *
 * HAND-COPIED OUT OF NECESSITY: `backend/db/schema.ts` cannot be imported from
 * this package in either direction — TS1294 under `erasableSyntaxOnly` for its
 * runtime enums, TS2307 for its kysely and postgres-interval imports, both
 * documented in `contractors.ts`. So this is a third copy of a list that also
 * lives in Postgres and in the Dart catalogue, and the only guard available is a
 * catalogue assertion.
 *
 * It is pinned in `contractor-reviews.db.test.ts`. That sentence was in this
 * comment before the pin existed (`mokawlon-2f`), and the gap it described is
 * the failure the pin now prevents: a fifth label would be dropped BOTH by the
 * filter below and by the response schema, so a score that exists in the
 * database would show as four of five on a public page — and adding the label to
 * Postgres and Dart together, which `0015_enums.test.mjs` does check, leaves
 * every suite green.
 */
export const CRITERIA = [
  'workmanship', 'punctuality', 'cleanliness', 'priceAccuracy',
  'requirementsClarity', 'paymentCommitment', 'responsiveness', 'agreementCommitment',
] as const;

/** What a customer scores a contractor on (0015): the first four. `review_write` takes only these from the hire's customer. */
export const CONTRACTOR_CRITERIA = CRITERIA.slice(0, 4);
/**
 * What a contractor scores the customer he worked for on (0505; the owner, 22 Nov 2026: «14-fix it»): the last four, «وضوح
 * المتطلبات»، «الالتزام بالدفعات»، «سرعة التجاوب»، «الالتزام بالاتفاق». `review_write` takes only these from the hire's contractor.
 */
export const CUSTOMER_CRITERIA = CRITERIA.slice(4);

export interface Review {
  id: string;
  rate: number;
  body: string;
  reply: string | null;
  repliedAt: string | null;
  writtenAt: string;
  /** The reviewer's display name. Never their id. */
  raterName: string;
  /** True for a review migrated without an engagement behind it. */
  legacy: boolean;
  criteria: Record<string, number>;
}

export interface PortfolioItem {
  id: string;
  title: string;
  note: string;
  imageUrl: string;
  /** Every picture of the project in order, the cover first (0365); `[imageUrl]` for a one-picture project. */
  photos: string[];
  /**
   * The photograph's own trades and city, falling back to the contractor's.
   * See `contractorPhotos`.
   */
  tradeIds: number[];
  cityId: number | null;
  /** When the work finished, when the photograph says. */
  completedOn: string | null;
  createdAt: string;
}

export interface Page<T> { items: T[]; nextCursor: string | null }

const iso = (v: unknown): string =>
  v instanceof Date ? v.toISOString() : (v === null || v === undefined ? '' : String(v));
const isoOrNull = (v: unknown): string | null =>
  v === null || v === undefined ? null : iso(v);

/**
 * C3. One contractor's reviews, newest first.
 *
 * `reviews_subject (subject_id, written_at DESC, id DESC) WHERE deleted_at IS NULL`
 * leads with the column this always binds and carries the sort and the tiebreak,
 * both in the direction this reads them (0325; the id ran ascending before, and a
 * run of equal times was sorted whole), so the keyset walks it. `written_at` is
 * `timestamptz` and `id` is `uuid`, both
 * of whose comparison operators are LEAKPROOF — so unlike the property board's
 * numeric ranges, this predicate can sink beneath the RLS qual and actually
 * reach the index.
 */
export async function contractorReviews(
  db: Queryer, subjectId: string, q: { limit?: number; cursor?: string } = {},
): Promise<Page<Review>> {
  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const params: unknown[] = [subjectId];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const where = ['r.subject_id = $1::uuid'];

  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, 'newest', 'instant');
    if (c === null || c.key === null) throw new BadCursorError();
    where.push(`(r.written_at, r.id) < (${push(c.key)}::timestamptz, ${push(c.id)}::uuid)`);
  }

  const over = push(limit + 1);
  const { rows } = await db.query(
    `SELECT r.id, r.rate, r.body, r.reply, r.replied_at, r.written_at, r.legacy,
            r.criteria,
            -- A deleted reviewer's name is kept in the account (0210) and not shown:
            -- the review stays, unnamed, as the blanked row used to leave it.
            CASE WHEN a.deleted_at IS NULL THEN a.name END AS rater_name,
            r.written_at::text AS sort_key
       FROM review_feed r
       -- LEFT, not INNER. A reviewer whose account was deleted still leaves a
       -- review. reviews.rater_id is ON DELETE CASCADE, so that cannot happen
       -- today, but a row the RLS policy declines would silently DROP the review
       -- under an inner join rather than show it unnamed. A missing name is a
       -- display problem; a missing review is a rating the page does not account
       -- for.
       LEFT JOIN accounts a ON a.id = r.rater_id
      WHERE ${where.join(' AND ')}
      ORDER BY r.written_at DESC, r.id DESC
      LIMIT ${over}`, params);

  const kept = rows.slice(0, limit);
  const last = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: kept.map((r) => ({
      id: String(r.id),
      rate: Number(r.rate),
      body: String(r.body ?? ''),
      reply: r.reply === null || r.reply === undefined ? null : String(r.reply),
      repliedAt: isoOrNull(r.replied_at),
      writtenAt: iso(r.written_at),
      raterName: String(r.rater_name ?? ''),
      legacy: r.legacy === true,
      // The view aggregates it; only the eight declared labels survive the
      // serialiser, and a numeric score arrives from `pg` as a string.
      criteria: Object.fromEntries(
        Object.entries((r.criteria ?? {}) as Record<string, unknown>)
          .filter(([k]) => (CRITERIA as readonly string[]).includes(k))
          .map(([k, v]) => [k, Number(v)])),
    })),
    nextCursor: rows.length > limit && last !== null
      ? encodeCursor('newest', String(last.sort_key), String(last.id)) : null,
  };
}

/**
 * C4. One contractor's completed work, newest first.
 *
 * `is_hidden` is the owner's own switch and this is a public surface, so the
 * clause is not optional — and it is written out because
 * `contractor_portfolio_city` and `_gallery` are both PARTIAL on `NOT is_hidden`
 * and the planner will not infer it.
 *
 * TRADES AND CITY ARE THE PHOTOGRAPH'S OWN, FALLING BACK TO THE ACCOUNT'S, and
 * that is the second answer this surface has given.
 *
 * It shipped reading `p.trade_ids` and `p.city_id` as if they were the
 * photograph's — they were a denormalisation nothing wrote, so both fields were
 * `[]` and `null` for every row in existence. Harmless here, where they were
 * decoration; NOT harmless in C7, where the same columns were a FILTER and
 * served an empty gallery for a trade 186 photos matched. Both surfaces were
 * moved onto the account.
 *
 * YOUR-STEPS AP then answered "make them useful", and `0203` gave the columns a
 * meaning they had never had: an OVERRIDE. A Riyadh contractor showing a job in
 * Jeddah; a plumber showing the tiling they also do. `'{}'` and NULL mean "this
 * photograph does not say", so the account answers — which a stale COPY of the
 * account could not express, and is what makes the column carry something.
 *
 * `completedOn` returns for the same reason. It was dropped as null for every
 * row in existence, which was true of a column with no writer and is not true of
 * one with a defined meaning and a reader.
 *
 * `projectValue` does NOT return. `0203` settled its unit as halalas with a
 * ceiling, and that is a SCHEMA answer; whether a contractor's client wants the
 * value of their villa on a public page is a product question nobody has asked.
 */
export async function contractorPhotos(
  db: Queryer, accountId: string, q: { limit?: number; cursor?: string } = {},
): Promise<Page<PortfolioItem>> {
  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const params: unknown[] = [accountId];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const where = ['p.account_id = $1::uuid', 'NOT p.is_hidden'];

  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, 'newest', 'instant');
    if (c === null || c.key === null) throw new BadCursorError();
    where.push(`(p.created_at, p.id) < (${push(c.key)}::timestamptz, ${push(c.id)}::uuid)`);
  }

  const over = push(limit + 1);
  const { rows } = await db.query(
    `SELECT p.id, p.title, p.note, p.image_url, p.created_at,
            -- ::text, AND THE REASON IS A MEASURED OFF-BY-ONE DAY. node-postgres
            -- parses a DATE into a JS Date at LOCAL midnight, so
            -- toISOString().slice(0,10) returns the PREVIOUS day anywhere east
            -- of UTC: measured in Africa/Cairo, the date 2026-02-01 came back as
            -- 2026-01-31T22:00:00Z and published as 2026-01-31. Riyadh is UTC+3,
            -- so in production every completion date would have been a day
            -- early. Rendering it in SQL removes the JS timezone from the path
            -- entirely — the same move sort_key::text makes two lines from
            -- here, for the same family of reason.
            p.completed_on::text AS completed_on,
            p.created_at::text AS sort_key,
            ${projectPhotosSql('p')} AS photos,
            -- The photograph's own, falling back to the account's. See 0203 and
            -- the note above: an override, not a copy.
            CASE WHEN p.trade_ids <> '{}' THEN p.trade_ids
                 ELSE (SELECT coalesce(array_agg(ct.trade_id ORDER BY ct.ordinal), '{}')
                         FROM contractor_trades ct
                        WHERE ct.account_id = p.account_id) END AS trade_ids,
            coalesce(p.city_id,
                     (SELECT a.city_id FROM contractor_directory a
                       WHERE a.id = p.account_id)) AS city_id
       FROM contractor_portfolio p
      WHERE ${where.join(' AND ')}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ${over}`, params);

  const kept = rows.slice(0, limit);
  const last = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: kept.map((p) => ({
      id: String(p.id),
      title: String(p.title ?? ''),
      note: String(p.note ?? ''),
      imageUrl: String(p.image_url ?? ''),
      // Every picture of the project, the cover first (0365).
      photos: projectPhotos(p.photos, String(p.image_url ?? '')),
      tradeIds: Array.isArray(p.trade_ids) ? p.trade_ids.map((t) => Number(t)) : [],
      cityId: p.city_id === null || p.city_id === undefined ? null : Number(p.city_id),
      // A date, not a timestamp — a contractor states a month, not an instant.
      // Already 'YYYY-MM-DD' from the database.
      completedOn: p.completed_on === null || p.completed_on === undefined
        ? null : String(p.completed_on),
      createdAt: iso(p.created_at),
    })),
    nextCursor: rows.length > limit && last !== null
      ? encodeCursor('newest', String(last.sort_key), String(last.id)) : null,
  };
}

/**
 * The response schemas.
 *
 * `criteria` names all eight labels rather than taking `additionalProperties`.
 * That is the difference between this jsonb and `specs`: the key set is an enum
 * the database enforces, so it is knowable and therefore declarable.
 *
 * `project_value` is NOT published. It is `bigint` with no unit stated anywhere
 * in the schema — `hourly_rate_minor` documents itself as halalas and this
 * column does not — so serving it would be publishing a number whose meaning
 * nobody has settled. `mokawlon-3a` measured it as having exactly one reader in
 * the tree and nothing that writes it; the ambiguity is free to fix today and
 * stops being free the moment a row exists.
 */
export const REVIEW_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          rate: { type: 'number' },
          body: { type: 'string' },
          reply: { type: ['string', 'null'] },
          repliedAt: { type: ['string', 'null'] },
          writtenAt: { type: 'string' },
          raterName: { type: 'string' },
          legacy: { type: 'boolean' },
          criteria: {
            type: 'object',
            properties: {
              workmanship: { type: 'number' }, punctuality: { type: 'number' },
              cleanliness: { type: 'number' }, priceAccuracy: { type: 'number' },
              requirementsClarity: { type: 'number' }, paymentCommitment: { type: 'number' },
              responsiveness: { type: 'number' }, agreementCommitment: { type: 'number' },
            },
          },
        },
        required: ['id', 'rate', 'writtenAt', 'raterName'],
      },
    },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items'],
} as const;

export const PHOTO_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' }, title: { type: 'string' }, note: { type: 'string' },
          imageUrl: { type: 'string' },
          // Every picture of the project, the cover first (0365).
          photos: { type: 'array', items: { type: 'string' } },
          tradeIds: { type: 'array', items: { type: 'integer' } },
          cityId: { type: ['integer', 'null'] },
          completedOn: { type: ['string', 'null'] },
          createdAt: { type: 'string' },
        },
        required: ['id', 'imageUrl', 'photos', 'createdAt'],
      },
    },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items'],
} as const;
