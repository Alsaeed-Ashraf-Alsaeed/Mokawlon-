// منصة مقاولون — S-R: the ratings an account received, every kind on one page (owner, 12 Nov 2026).
//
// «when one party accepts and rates, the other party gets a notification; when the party that got rated presses it, it redirects them
// to a ratings page that has everything, all the rating types: projects, properties and goods; this should also open when the user
// presses the rating card in their profile page», and «the rating card in any profile should be a combination of the three rating
// types … the combination or the average of the three, and when pressed it shows the details of each type with everything».
//
// TWO READS, both the CALLER's own (no account id is taken from the request: `app_account_id()`, as /me):
//   * the SUMMARY — {overall, project, property, good}, each {count, avg}. From `account_ratings` (0402), the counters kept by delta,
//     never counted: ONE primary-key read. `overall` is THE AVERAGE OF THE THREE (owner, 14 Nov 2026; count-weighted before): the mean of
//     the kinds' rounded averages over the kinds that have a rating, so forty project ratings at 4 and one property rating at 1 are a
//     2.5. Its `count` is still every rating of every kind.
//     `avg` is rounded to one decimal half away from zero (Postgres's `round(numeric, 1)`: 4.25 is 4.3) and is null when the count is
//     0, so a client never divides and never shows «0.0» for «no ratings yet». `good` counts goods ratings (S-G2, 0413).
//     GET /me carries the same object (readMe), and S-C's public profile will too.
//   * the LIST — the ratings themselves, newest first, 20 a page, keyset on (written_at, id): the project half from `reviews`
//     (`reviews_subject`, 0325), the property half from `property_reviews` (`property_reviews_subject`, 0410) and the goods half from
//     `listing_reviews` (`listing_reviews_subject`, 0426), each branch bounded to a page and one more before they are merged, so a page
//     reads at most 3 × 21 index rows whatever the account's history.
//
// WHAT IS COUNTED AND WHAT IS LISTED ARE THE SAME SET: the live ratings (`deleted_at IS NULL`) the account RECEIVED, every kind, both
// sides of a project (a customer is rated by the contractors it hired too, 0272). A rating a moderator took down is in neither. A
// rating whose writer has since deleted their account stays in both, listed under the server's generic name «أحد المستخدمين» with no
// picture. The same person rating two things is two ratings (owner: «a person who publishes two projects, two properties and two goods
// can get 6 ratings»).
//
// WHAT AN ITEM CARRIES, and what it does not. `thingId` is what the rating is ABOUT — the property's id, the project's (request's) id —
// and null for a project rating migrated from the old app with no hire behind it (`legacy`); the caller's own things, so nothing new is
// disclosed. A good's rating on a WANTED post (0568, goods B10, the wanted half) is about the customer's post, which its subject, the
// supplier, met and dealt on in the chat: nothing new to them either. `title` is never empty: the ad's title as it was at the deal (`property_deals.property_title`, the ad may since be
// closed), the project type's Arabic label for a project, and a fallback word where neither is readable. The WRITER's id is withheld on
// purpose (contractor-reviews.ts says why: a uuid is a perfect grouping key); the name and the picture are what a reader needs.
//
// A PROJECT rating also carries its CRITERIA (owner, 14 Nov 2026: «the outter ratings has details that are not in the rating in the
// ratings page liek the time compliance and so on, move these to the ratings page»): the scores of `review_criteria_scores`, as
// the contractor page drew them — a contractor's four, or, on a customer's rating, the customer's four (0505; the owner, 22 Nov 2026:
// «14-fix it») — `{}` for a rating with none and for every property and goods rating. They are read for the page's
// project ratings in ONE query by its primary key (attachCriteria), so a page is still a bounded read. `review_criteria_read` (0190)
// admits a score exactly when its review is readable, the set this list is already drawn from.
import type { Queryer } from './properties.ts';
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';
import { CRITERIA } from './contractor-reviews.ts';

export type Criterion = typeof CRITERIA[number];

/** The three things a rating is about, in the order the page draws them. */
export const RATING_KINDS = ['project', 'property', 'good'] as const;
export type RatingKind = typeof RATING_KINDS[number];

export interface RatingTally {
  count: number;
  /** One decimal, half away from zero; null when `count` is 0. */
  avg: number | null;
}

export interface RatingSummary {
  /** The average of the kinds' averages, over the kinds that have a rating (owner, 14 Nov 2026); `count` is every rating. */
  overall: RatingTally;
  project: RatingTally;
  property: RatingTally;
  good: RatingTally;
}

export interface RatingItem {
  kind: RatingKind;
  id: string;
  /** The property's or the project's id; null for a migrated project rating with no hire behind it. */
  thingId: string | null;
  title: string;
  /** 1 to 5. Property ratings are in halves; a migrated project rating may be any value in the range. */
  rate: number;
  body: string;
  writtenAt: string;
  reply: string | null;
  repliedAt: string | null;
  /** The writer's name, or «أحد المستخدمين» when it is blank, unreadable or the account is deleted. Never their id. */
  raterName: string;
  raterImageUrl: string | null;
  /** A project rating's per-criterion scores (1 to 5, in halves); `{}` when it has none and for a property or goods rating. */
  criteria: Partial<Record<Criterion, number>>;
}

export interface RatingsPage {
  summary: RatingSummary;
  items: RatingItem[];
  nextCursor: string | null;
}

export const RATINGS_PAGE_SIZE = 20;

/** The server's generic name for a person with none to show (the notices' own fallback since 0259). */
export const NO_NAME = 'أحد المستخدمين';
/** What a project rating is titled when its project type cannot be read. */
export const NO_PROJECT_TITLE = 'مشروع';
/** What a property rating is titled when its deal's title cannot be read. */
export const NO_PROPERTY_TITLE = 'عقار';
/** A good's rating whose listing title is blank. */
export const NO_GOOD_TITLE = 'سلعة';

/**
 * The summary's columns over `account_ratings` as `alias`, for a LEFT JOIN: a missing row (an account never rated) reads as zeros.
 * Each average is computed and rounded in SQL, on `numeric`, so no float is ever divided.
 */
export function ratingSummaryColumns(alias: string): string {
  const pc = `coalesce(${alias}.project_count, 0)`, ps = `coalesce(${alias}.project_sum, 0)`;
  const yc = `coalesce(${alias}.property_count, 0)`, ys = `coalesce(${alias}.property_sum, 0)`;
  const gc = `coalesce(${alias}.good_count, 0)`, gs = `coalesce(${alias}.good_sum, 0)`;
  const pa = `round(${ps} / NULLIF(${pc}, 0), 1)`, ya = `round(${ys} / NULLIF(${yc}, 0), 1)`, ga = `round(${gs} / NULLIF(${gc}, 0), 1)`;
  // The overall is the AVERAGE OF THE THREE (owner, 14 Nov 2026: «any user should have three ratings and the over all rating is the
  // average of the three»): the mean of the kinds' own averages as the card shows them, over the kinds that HAVE a rating. A kind
  // nobody rated yet is not a zero: it is left out, so a person rated only on projects has their project average as the overall.
  const rated = `((${pc} > 0)::int + (${yc} > 0)::int + (${gc} > 0)::int)`;
  return `${pc} AS ratings_project_count, ${pa}::text AS ratings_project_avg,
          ${yc} AS ratings_property_count, ${ya}::text AS ratings_property_avg,
          ${gc} AS ratings_good_count, ${ga}::text AS ratings_good_avg,
          ${pc} + ${yc} + ${gc} AS ratings_overall_count,
          round((coalesce(${pa}, 0) + coalesce(${ya}, 0) + coalesce(${ga}, 0)) / NULLIF(${rated}, 0), 1)::text AS ratings_overall_avg`;
}

const tally = (count: unknown, avg: unknown): RatingTally => ({
  count: Number(count ?? 0),
  avg: avg === null || avg === undefined ? null : Number(avg),
});

/** One kind's count and average on the wire (one decimal; null at a count of 0). A contractor's card carries one as `overall` (0456). */
export const TALLY_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: { count: { type: 'integer' }, avg: { type: ['number', 'null'] } },
  required: ['count', 'avg'],
} as const;

/** {overall, project, property, good} on the wire: GET /me, /me/ratings, a public profile, and an ad's publisher (14 Nov 2026). */
export const RATING_SUMMARY_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: { overall: TALLY_SCHEMA, project: TALLY_SCHEMA, property: TALLY_SCHEMA, good: TALLY_SCHEMA },
  required: ['overall', 'project', 'property', 'good'],
} as const;

/** The summary out of a row that selected `ratingSummaryColumns`. */
export function ratingSummaryFrom(r: Record<string, unknown>): RatingSummary {
  return {
    overall: tally(r.ratings_overall_count, r.ratings_overall_avg),
    project: tally(r.ratings_project_count, r.ratings_project_avg),
    property: tally(r.ratings_property_count, r.ratings_property_avg),
    good: tally(r.ratings_good_count, r.ratings_good_avg),
  };
}

/** The caller's own summary: one primary-key read of `account_ratings`, zeros for an account never rated. */
export async function myRatingSummary(tx: Queryer): Promise<RatingSummary> {
  const { rows: [r] } = await tx.query(
    `SELECT ${ratingSummaryColumns('r')}
       FROM (SELECT app_account_id() AS me) x
       LEFT JOIN account_ratings r ON r.account_id = x.me`);
  return ratingSummaryFrom(r);
}

/** The name a cursor of this list carries: one per kind, so a page of one kind cannot resume another's (MC-a). */
const listName = (kind: RatingKind | undefined): string => `ratings:${kind ?? 'all'}`;

const iso = (v: unknown): string => new Date(v as string).toISOString();
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));
const textOr = (v: unknown, fallback: string): string => (typeof v === 'string' && v !== '' ? v : fallback);

/**
 * The caller's received ratings, newest first, and the summary. `kind` narrows the list to one kind (absent: every kind); the
 * summary is always every kind's. A `cursor` this list (of this kind) did not mint throws BadCursorError, which the route answers 400.
 */
export async function myRatings(
  tx: Queryer, q: { kind?: RatingKind; cursor?: string } = {},
): Promise<RatingsPage> {
  const name = listName(q.kind);
  let after: { key: string; id: string } | null = null;
  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, name, 'instant');
    if (c === null || c.key === null) throw new BadCursorError();
    after = { key: c.key, id: c.id };
  }
  const summary = await myRatingSummary(tx);
  const params: unknown[] = [];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const over = push(RATINGS_PAGE_SIZE + 1);
  const resume = (t: string) => (after === null ? '' : `AND (${t}.written_at, ${t}.id) < (${push(after.key)}::timestamptz, ${push(after.id)}::uuid)`);
  // The writer, as either half names them: the name when the account is readable and not deleted, the picture likewise.
  const rater = (t: string) => `a.id IS NOT NULL AND a.deleted_at IS NULL AS rater_live,
            nullif(app_trim(a.name), '') AS rater_name, nullif(app_trim(a.image_url), '') AS rater_image,
            ${t}.written_at::text AS sort_key`;
  const project = () => `(SELECT 'project' AS kind, r.id, e.request_id AS thing_id, nullif(app_trim(pt.label), '') AS title,
            r.rate, r.body, r.written_at, r.reply, r.replied_at, ${rater('r')}
       FROM reviews r
       LEFT JOIN engagements e ON e.id = r.engagement_id
       LEFT JOIN requests q ON q.id = e.request_id
       LEFT JOIN project_types pt ON pt.key = q.project_type_key
       LEFT JOIN accounts a ON a.id = r.rater_id
      WHERE r.subject_id = app_account_id() AND r.deleted_at IS NULL ${resume('r')}
      ORDER BY r.written_at DESC, r.id DESC
      LIMIT ${over})`;
  const property = () => `(SELECT 'property' AS kind, p.id, p.property_id AS thing_id, nullif(app_trim(d.property_title), '') AS title,
            p.rate, p.body, p.written_at, p.reply, p.replied_at, ${rater('p')}
       FROM property_reviews p
       LEFT JOIN property_deals d ON d.id = p.deal_id
       LEFT JOIN accounts a ON a.id = p.rater_id
      WHERE p.subject_id = app_account_id() AND p.deleted_at IS NULL ${resume('p')}
      ORDER BY p.written_at DESC, p.id DESC
      LIMIT ${over})`;
  // A good's rating (S-G2, 0413): its listing's title as it was proposed, served by listing_reviews_subject (0426).
  const good = () => `(SELECT 'good' AS kind, g.id, g.listing_id AS thing_id, nullif(app_trim(d.listing_title), '') AS title,
            g.rate, g.body, g.written_at, g.reply, g.replied_at, ${rater('g')}
       FROM listing_reviews g
       LEFT JOIN listing_deals d ON d.id = g.deal_id
       LEFT JOIN accounts a ON a.id = g.rater_id
      WHERE g.subject_id = app_account_id() AND g.deleted_at IS NULL ${resume('g')}
      ORDER BY g.written_at DESC, g.id DESC
      LIMIT ${over})`;
  // Built only for the kinds asked: each branch adds its own resume parameters, and one never sent is a parameter with no type.
  const branches = q.kind === 'project' ? [project()] : q.kind === 'property' ? [property()] : q.kind === 'good' ? [good()]
    : [project(), property(), good()];
  const { rows } = await tx.query(
    `SELECT * FROM (${branches.join(' UNION ALL ')}) x ORDER BY x.written_at DESC, x.id DESC LIMIT ${over}`, params);

  const kept = rows.slice(0, RATINGS_PAGE_SIZE);
  const last = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    summary,
    items: await attachCriteria(tx, kept.map(ratingItemFrom)),
    nextCursor: rows.length > RATINGS_PAGE_SIZE && last !== null ? cursorFor(last, name) : null,
  };
}

/**
 * One rating on the wire out of a row with the list's columns (kind, id, thing_id, title, rate, body, written_at, reply, replied_at,
 * rater_live, rater_name, rater_image): the caller's own page and a public profile's page (profiles.ts, S-C1) shape it here, once.
 */
export function ratingItemFrom(r: Record<string, unknown>): RatingItem {
  const kind = String(r.kind) as RatingKind;
  const live = r.rater_live === true;
  return {
    kind,
    id: String(r.id),
    thingId: r.thing_id === null || r.thing_id === undefined ? null : String(r.thing_id),
    title: textOr(r.title, kind === 'property' ? NO_PROPERTY_TITLE : kind === 'good' ? NO_GOOD_TITLE : NO_PROJECT_TITLE),
    rate: Number(r.rate),
    body: String(r.body ?? ''),
    writtenAt: iso(r.written_at),
    reply: r.reply === null || r.reply === undefined ? null : String(r.reply),
    repliedAt: isoOrNull(r.replied_at),
    raterName: live ? textOr(r.rater_name, NO_NAME) : NO_NAME,
    raterImageUrl: live && typeof r.rater_image === 'string' ? r.rater_image : null,
    criteria: {},
  };
}

/**
 * The page's project ratings get their criteria: ONE read of `review_criteria_scores` by its primary key's leading column, for at
 * most a page of ids, and none at all for a page with no project rating. Only the eight declared labels are kept (a numeric score
 * arrives from `pg` as a string), as contractor-reviews.ts does. The items are returned in their order, changed in place.
 */
export async function attachCriteria(tx: Queryer, items: RatingItem[]): Promise<RatingItem[]> {
  const ids = items.filter((i) => i.kind === 'project').map((i) => i.id);
  if (ids.length === 0) return items;
  const { rows } = await tx.query(
    `SELECT c.review_id::text AS id, c.criterion::text AS criterion, c.score
       FROM review_criteria_scores c
      WHERE c.review_id = ANY($1::uuid[])`, [ids]);
  const byId = new Map(items.filter((i) => i.kind === 'project').map((i) => [i.id, i]));
  for (const r of rows) {
    const item = byId.get(String(r.id));
    const c = String(r.criterion);
    if (item !== undefined && (CRITERIA as readonly string[]).includes(c)) item.criteria[c as Criterion] = Number(r.score);
  }
  return items;
}
