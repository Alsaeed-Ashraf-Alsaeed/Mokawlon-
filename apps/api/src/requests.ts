// منصة مقاولون — D1, the public requests board.
//
// The three defences from the contractors routes carry over and are argued at
// length in `contractors.ts`: the view chooses the columns, the database applies
// its rules as the API's own login, and the response schema drops what it does
// not name. None of the three is a permission. What is different here is WHICH
// columns the view carries, and it carries two that a public board must not
// publish and one it cannot safely publish at all.
//
// THE PRECISE LOCATION IS GONE FROM THE VIEW, not merely left out of this
// response — `request_board` used to select `location`, a `point`, and no longer
// does. The argument is in `0040_requests.sql` beside the view; the short form is
// that the view already excluded `location_url` for being too precise for a
// public board, and selecting the coordinate contradicted that. It was empty in
// every row, so nothing was disclosed, but it was loaded: the first pin-capturing
// form would have published a precise point because the column was already
// SELECT-ed rather than because anybody chose it. Removing it there rather than
// here means the next route to read the board inherits the decision.
//
// `request_board` still carries three columns this response does not:
//
//   customer_id   publishing it lets anyone group every request by the same
//                 person: how many jobs they have posted, where, over what
//                 period. That linkage is exactly what moving off phone-keyed
//                 document paths REMOVED — today `users/{phone}/askedServices`
//                 puts the customer's number in the path and their name and
//                 number in the body, world-readable, and `firestore.rules`
//                 records that the fix is "a schema change rather than a rule
//                 change". This migration is that change; serving a stable
//                 per-customer id would spend the improvement and buy nothing,
//                 since C2 answers 404 for a customer and the id dereferences to
//                 nothing. (`mokawlon-3a`, who found the rule's own comment.)
//   search        a tsvector, and it is `ar_fold(details)` — the same text in a
//                 shape nobody asked for.
//   specs         the per-type answers, free-form `jsonb` with up to 50 keys.
//                 Board cards do not show them, so they are simply not needed
//                 here — and D2, which does show them, has a real option rather
//                 than the impossibility this comment used to claim.
//
//                 I HAD THE MECHANISM BACKWARDS. This said the schema "cannot
//                 protect the inside of a JSON blob" because the serialiser only
//                 filters the top level. `mokawlon-2f` measured six spellings and
//                 it is the other way round: `fast-json-stringify` drops what a
//                 schema does not name at EVERY level, with or without
//                 `additionalProperties: false`. What passes a blob through whole
//                 is a schema that declines to DESCRIBE it.
//
//                     { type: 'object' }                     serves {} — ALL keys gone
//                     { type: 'object', addlProps: true }    every key, phone included
//                     {}                                     every key, phone included
//                     { addlProps: { type: 'string' } }      every key, phone included
//                     { properties: {…}, addlProps: false }  only the named ones
//                     { properties: {…} }                    only the named ones
//
//                 So enumerating the permitted spec keys DOES drop a phone typed
//                 into an undeclared one — and since specs are answers to a
//                 catalogue's questions, the key set is knowable per
//                 `project_type_key`. D2's problem is that the schema must vary
//                 by type or union the types' keys, which is a design question
//                 and not an impossibility.
//
//                 AND THE FIRST ROW IS A TRAP WORTH MORE THAN THE REST. A bare
//                 `{ type: 'object' }` serves `{}`: every answer silently gone,
//                 no error anywhere, and a reviewer reading the schema sees
//                 `specs` declared. Three spellings that look equivalent give
//                 pass-everything, drop-everything and drop-the-undeclared.
//
// AND `details` IS PUBLISHED, WHICH IS PARITY AND STILL WORTH KNOWING. It is up
// to 4,000 free characters and customers type phone numbers into it — the schema
// already records, as measured fact at `0040_requests.sql`, that the sibling
// free-text location field in production carries phone numbers and national-ID
// shapes, and hides it from the reporting role for that reason. That mitigation
// is analytics-scoped and does nothing for a response. Nothing in the import
// scans `details` at all. It is filed for the owner rather than fixed here,
// because scrubbing the semantics of free text is not something an API layer can
// do — deciding who sees it is.
import { type Queryer } from './contractors.ts';

export interface RequestCard {
  id: string;
  slug: string | null;
  details: string;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  projectTypeKey: string | null;
  contractScope: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  isUrgent: boolean;
  applicationsCount: number;
  publishedAt: string;
  views: number;
}

export interface RequestQuery {
  trade?: number;
  city?: number;
  region?: number;
  postedAfter?: string;
  limit?: number;
  cursor?: string;
}

export interface RequestPage { items: RequestCard[]; nextCursor: string | null }

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 15;

/**
 * `[publishedAt, id]`, base64url. Same shape as the contractors cursor and for
 * the same reasons — opaque so the client cannot invent one, and carrying the
 * sort key so the page after it is a range and not an offset.
 *
 * NO SORT NAME IN IT, unlike C1's. That route has two orderings and a cursor
 * minted under one is meaningless under the other, so it carries the name and
 * refuses a mismatch. This board has exactly one ordering — newest first — and a
 * name would be a field that can only ever hold one value, which reads like a
 * check and is not one. If a second ordering is added, the name comes back and
 * every cursor in flight must be refused, which is the reason to write this
 * down rather than leave it as an omission.
 */
/**
 * THE KEY IS MINTED FROM `::text`, NOT FROM THE DISPLAY VALUE — see the SELECT.
 * The first version minted from the shaped ISO string and lost rows, silently,
 * exactly as C1's own comment warns.
 */
export function encodeCursor(publishedAt: string, id: string): string {
  return Buffer.from(JSON.stringify([publishedAt, id]), 'utf8').toString('base64url');
}

export function decodeCursor(raw: string): { publishedAt: string; id: string } | null {
  try {
    const v: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Array.isArray(v) || v.length !== 2) return null;
    const [publishedAt, id] = v;
    if (typeof publishedAt !== 'string' || typeof id !== 'string') return null;
    // A malformed uuid must not reach a `::uuid` cast: that is 22P02, a 500 for
    // what is a client's typo. Checked here so the query is never made.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
    if (Number.isNaN(Date.parse(publishedAt))) return null;
    return { publishedAt, id };
  } catch {
    return null;
  }
}

function card(r: Record<string, unknown>): RequestCard {
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
  return {
    id: String(r.id),
    slug: str(r.slug),
    details: String(r.details ?? ''),
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    districtId: num(r.district_id),
    projectTypeKey: str(r.project_type_key),
    contractScope: str(r.contract_scope),
    budgetMin: num(r.budget_min),
    budgetMax: num(r.budget_max),
    isUrgent: r.is_urgent === true,
    applicationsCount: Number(r.applications_count ?? 0),
    publishedAt: iso(r.published_at),
    views: Number(r.views ?? 0),
  };
}

/** `pg` gives a `Date`; `String(date)` would serialise the server's timezone. */
function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/**
 * D1. Newest first, keyset paged.
 *
 * THE SORT KEY CANNOT BE NULL HERE, which is why this has none of the
 * three-term NULLS LAST machinery the contractors' rating sort needs. It is not
 * an assumption about the data: `requests` carries
 *
 *     CHECK (status NOT IN ('open','inProgress','completed') OR published_at IS NOT NULL)
 *
 * and `request_board` is `WHERE status = 'open'`, so every row it can produce
 * has a published_at. A db test asserts it, because the guarantee is the CHECK's
 * and not this file's — widening the view to include `closed`, which carries no
 * such promise, would put NULLs into the sort key and this predicate would drop
 * rows silently rather than fail.
 */
export async function listRequests(
  db: Queryer, q: RequestQuery = {},
): Promise<RequestPage> {
  const where: string[] = [];
  const params: unknown[] = [];
  const push = (v: unknown) => { params.push(v); return `$${params.length}`; };

  if (q.trade !== undefined) {
    // EXISTS rather than a JOIN: a request may want up to five trades and a
    // join would return the row once per match, so the page would carry
    // duplicates and the keyset would step over rows it had already shown.
    where.push(`EXISTS (SELECT 1 FROM request_trades t
                         WHERE t.request_id = b.id AND t.trade_id = ${push(q.trade)})`);
  }
  if (q.city !== undefined) where.push(`b.city_id = ${push(q.city)}`);
  if (q.region !== undefined) where.push(`b.region_id = ${push(q.region)}`);
  if (q.postedAfter !== undefined) where.push(`b.published_at > ${push(q.postedAfter)}`);

  const cursor = q.cursor === undefined ? null : decodeCursor(q.cursor);
  if (q.cursor !== undefined && cursor === null) {
    // A cursor this route did not mint. Answering the first page instead would
    // silently restart a caller's pagination, which reads as "the list changed".
    throw new BadCursorError();
  }
  if (cursor) {
    // Two terms, not three, and see the note above for why that is sound here.
    // `(a, b) < (c, d)` is row comparison — lexicographic, and exactly the order
    // `requests_board (published_at DESC, id)` stores.
    where.push(`(b.published_at, b.id) < (${push(cursor.publishedAt)}::timestamptz,
                                          ${push(cursor.id)}::uuid)`);
  }

  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  // One more than asked for, to learn whether a next page exists without a
  // second query and without a count.
  const over = push(limit + 1);

  const { rows } = await db.query(
    `SELECT b.id, b.slug, b.details, b.city_id, b.region_id, b.district_id,
            b.project_type_key, b.contract_scope, b.budget_min, b.budget_max,
            b.is_urgent, b.applications_count, b.published_at, b.views
       -- ::text, AND THIS IS THE WHOLE OF THE PAGING FIX. (No backticks in this
       -- comment: it lives inside a template literal, and my first draft ended
       -- the string with one.)
       --
       -- pg parses a timestamptz into a JS Date, which holds milliseconds, so a
       -- published_at of ...35.432036+00 is already ...35.432 before
       -- toISOString sees it. A cursor minted from THAT asks the next page for
       -- rows < '...432Z' — and every tied row's real key is .432036, which is
       -- greater, so the first term of the row comparison is false for all of
       -- them and the id tiebreak is never reached. Page two comes back empty,
       -- nextCursor is null, and a truncated list is indistinguishable from a
       -- finished one.
       --
       -- The text form round-trips verbatim: Postgres renders every digit and
       -- casts it back without loss. publishedAt in the RESPONSE stays
       -- millisecond ISO, because that is a display field clients parse; the
       -- sort key and the display value are different things, and C1 already
       -- keeps them apart. (mokawlon-3a measured it here, after I failed to
       -- carry across the fix I had written and commented one route earlier.)
       , b.published_at::text AS sort_key
       FROM request_board b
       ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY b.published_at DESC, b.id DESC
      LIMIT ${over}`,
    params);

  const kept = rows.slice(0, limit);
  // FROM THE RAW ROW, NOT FROM THE CARD. `card()` produces the display value;
  // minting from it is the defect above. `sort_key` never reaches a caller —
  // `card()` builds field by field and the response schema names neither.
  const lastRow = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: kept.map(card),
    nextCursor: rows.length > limit && lastRow !== null
      ? encodeCursor(String(lastRow.sort_key), String(lastRow.id)) : null,
  };
}

/** A cursor the route did not mint. The handler turns this into a 400. */
export class BadCursorError extends Error {
  // Field assigned explicitly, never a parameter property: Node runs this file
  // in strip-only mode and will not synthesise the assignment. See jwks.ts.
  readonly code: string;
  constructor() {
    super('cursor is not one this route issued');
    this.code = 'bad_cursor';
  }
}

/** The response schema. Fastify drops every property this does not name. */
export const REQUEST_PAGE_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' }, slug: { type: ['string', 'null'] },
          details: { type: 'string' },
          cityId: { type: ['integer', 'null'] },
          regionId: { type: ['integer', 'null'] },
          districtId: { type: ['integer', 'null'] },
          projectTypeKey: { type: ['string', 'null'] },
          contractScope: { type: ['string', 'null'] },
          budgetMin: { type: ['number', 'null'] },
          budgetMax: { type: ['number', 'null'] },
          isUrgent: { type: 'boolean' },
          applicationsCount: { type: 'integer' },
          publishedAt: { type: 'string' },
          views: { type: 'integer' },
        },
        required: ['id', 'details', 'publishedAt'],
      },
    },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
} as const;
