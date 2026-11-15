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
// AND `details` IS PUBLIC (0316; the owner, 29 September 2026, reversing AM of 12 September). It
// holds up to 4,000 free characters, and customers type phone numbers into it: the schema records at
// `0040_requests.sql`, as measured fact, that the sibling free-text location field in production
// carries phone numbers and national-ID shapes. Asked about exactly that, the owner chose to publish
// every description as typed. So every reader gets it — a visitor, a search engine, a customer
// browsing — and `search`, the same words folded, with it. 0305's gate, which gave it only to
// contractors and the project's own customer, is gone with its two functions.
//
// AND THE BOARD HAS TWO TABS (0317; the owner, 29 September 2026, "add cloded tab"). The open
// board reads `request_board`, as it always did. The closed tab («المغلقة») reads `request_shown` —
// every project a visitor may open — for the three states that are no longer open: closed by the
// customer, under way, finished. Each card says which. A closed project still takes no quote: that is
// the quote door's (D13), not this read's.
//
// AND THE ADDRESS IS NOT MADE FROM IT (rev, H5-0a F1). `createRequest` mints `slug` from the first
// trade and the city, never the description's words, so a project's link does not change with its
// text.
import { type Queryer } from './contractors.ts';
import {
  encodeCursor as encode, decodeCursor as decode, cursorFor, BadCursorError,
} from './cursor.ts';

/**
 * A project's state as a route prints it: one of the four `request_shown` holds (0317). Anything
 * else — a state the view must never let through, or one this code does not know — is `closed`:
 * never itself, and never `open`, which would offer a quote on a project nobody here can name the
 * state of. A response schema shapes a body and does not validate it (fast-json-stringify passes
 * `pending` through an `enum` that lacks it), so this is the refusal at the route (rev, OC-3 LOW 4);
 * the website and the app read an unknown state the same way.
 */
export function shownState(s: unknown): 'open' | 'closed' | 'inProgress' | 'completed' {
  return s === 'open' || s === 'closed' || s === 'inProgress' || s === 'completed' ? s : 'closed';
}

export interface RequestCard {
  id: string;
  slug: string | null;
  /** The customer's description, as they typed it — `''` when they left it blank. Public (0316). */
  details: string;
  /**
   * The trade ids the customer chose, in their order — the card's HEADING (7a).
   *
   * `requestTitle` in the website's model reads the trades first and falls back to the
   * first line of the details; a board that had no trades would headline every card with
   * the customer's free text, which is the field this file's header records as carrying
   * typed phone numbers. D2 already carries them, by id for the same reason: a label is
   * the catalogue's to give.
   */
  trades: number[];
  /**
   * How many SITE photographs the request carries — the card prints the count, and shows the first as its cover
   * (`coverPhoto`, 15 Nov 2026), never the gallery.
   * The site's, not the inspiration pictures too (rev, H5-0b-2b): a Firestore card counts `images`,
   * which is the site's, and a project's page shows `sitePhotos`; counting both kinds here made one
   * project read "5" on its board card and "2" on its page and on Firestore.
   */
  photoCount: number;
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
  /**
   * Where the project stands: `open` on the open board; `closed`, `inProgress` or `completed` on the
   * closed tab (0317). The card's badge reads it — a closed project is not shown as one still taking
   * quotes.
   */
  status: string;
  /**
   * The poster's first name, and nothing else of them (0318; the owner, 29 September 2026, answer
   * a: the first name only): the first word of the account name, stored on the project and kept by trigger, or
   * '' when that word is anything but letters — a phone number, an address, a digit.
   */
  posterFirstName: string;
  /**
   * The poster's picture, the very one D2 shows (`posterImageUrl`, through `public_profile`'s request door, 0427), or
   * null when they have none (the owner, 15 Nov 2026: «add also the avatar of the publisher»). The card draws their
   * first letter instead.
   */
  posterImageUrl: string | null;
  /**
   * The project's FIRST site photograph (the lowest ordinal), as stored, or null when it has none (the owner, 15 Nov
   * 2026: the card shows a real photo of the project, «yes is should»). The site's, never an inspiration picture — the
   * same set `photoCount` counts. The original's address: the app sizes it through its image variants, as it sizes D2's.
   */
  coverPhoto: string | null;
  /**
   * «موعد البدء» (`specs.startWindow`) when it is one of the catalogue's own choices, else null. ONLY a bounded value:
   * a written «أخرى: …» is the customer's free text, which D2 shows off the board to the parties alone (owner, 4 Oct
   * 2026), and a card is everyone's on every tab. Null too when the project has no type, as D2's specs are then `{}`.
   */
  startWindow: string | null;
}

/** The two tabs (0317): the open board, and every published project that is no longer open. */
export type RequestTab = 'open' | 'closed';

export interface RequestQuery {
  trade?: number;
  /**
   * «تناسب خدماتي» (H5-0b-1): any of these trades — OR NONE AT ALL, since a project nobody
   * gave a trade matches every contractor's services (the Firebase board's `matchesServices`).
   * "None" is a project that named no services, not one whose every label was unknown (0310).
   * Where `trade` is exact: a project with no trade is not a plumbing job.
   */
  trades?: number[];
  city?: number;
  region?: number;
  postedAfter?: string;
  /** Which tab: `open` (the default) or `closed`. A cursor belongs to its tab and is refused on the other. */
  status?: RequestTab;
  limit?: number;
  cursor?: string;
}

export interface RequestPage { items: RequestCard[]; nextCursor: string | null }

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 15;

/** How many requests the website's sitemap names at most — the property and listing cap. */
export const SITEMAP_MAX = 5000;

/**
 * The open requests' addresses for the website's sitemap (7c). Core-only: no route serves
 * it. The SLUG, never the uuid and never the old `/requests/{date}` form — the date WAS the
 * identity, so a sitemap of those is a sitemap of redirects — and only rows `request_board`
 * shows, so a closed request never appears: a page nobody can act on spends crawl budget
 * that should reach the jobs still taking offers. Newest first, so the cap drops the oldest.
 * `propertySitemap` and `listingSitemap` are the twins.
 */
export async function requestSitemap(
  db: Queryer, limit: number = SITEMAP_MAX,
): Promise<{ slug: string; updatedAt: string }[]> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, SITEMAP_MAX) : SITEMAP_MAX;
  const { rows } = await db.query(
    `SELECT b.slug, r.updated_at
       FROM request_board b
       -- No backticks in this comment: it lives inside a template literal, as the
       -- board's own cursor note says one line further down.
       --
       -- request_board carries no updated_at, and widening a public view to carry one
       -- would publish a column for a sitemap's sake. The join is on the primary key of
       -- a row the view already admits, so it discloses nothing new — built by
       -- mokawlon-47 as mokawlon_app: an open request is visible in requests, in
       -- request_board and through the join; a CLOSED and a soft-DELETED one are visible
       -- in requests and NOT through the join; a pending one is invisible everywhere.
       --
       -- TWO THINGS THAT MEASUREMENT ALSO SHOWS, neither a defect here and both worth
       -- knowing before anybody leans on the wrong layer:
       --   * row security on requests refuses the app role only a PENDING request. A
       --     closed or soft-deleted one is served by the table, and the VIEW is the only
       --     thing hiding it — the same finding 6d recorded for listings.
       --   * customer_id is readable by the app role, from requests AND from
       --     request_board itself. So "the board must not publish customer_id" rests on
       --     D1's and D2's SELECT lists alone, not on a grant or a policy.
       JOIN requests r ON r.id = b.id
      WHERE b.slug IS NOT NULL
      ORDER BY b.published_at DESC, b.id DESC
      LIMIT $1`, [n]);
  return rows.map((r) => ({
    slug: String(r.slug),
    updatedAt: iso(r.updated_at),
  }));
}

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
// THE MECHANISM LIVES IN `cursor.ts`, and these are this route's vocabulary over
// it. `sort` is null because the board has exactly one ordering — a name would
// be a field that can only hold one value, which reads like a check and is not
// one. If a second ordering is added the name comes back and every cursor in
// flight must be refused.
//
// The uuid check is the shared module's, and so is the instant check, named here
// because only this route knows its key is a timestamp. It was `Date.parse`, which
// takes 30 February, `+99` and year 0 — each a 22008 from the cast, a 500 (F1's set).
//
// THE CLOSED TAB IS THE SECOND ORDERING (0317): the same key over different rows, so its cursors
// carry the name `closed` and the open board's carry none. A cursor from one tab is refused on the
// other — 400, never a page from the wrong set of rows.
const sortOf = (tab: RequestTab): string | null => (tab === 'closed' ? 'closed' : null);

export const encodeCursor = (publishedAt: string, id: string, tab: RequestTab = 'open'): string =>
  encode(sortOf(tab), publishedAt, id);

export function decodeCursor(raw: string, tab: RequestTab = 'open'): { publishedAt: string; id: string } | null {
  const c = decode(raw, sortOf(tab), 'instant');
  if (c === null || c.key === null) return null;
  return { publishedAt: c.key, id: c.id };
}

export function card(r: Record<string, unknown>): RequestCard {
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
  return {
    id: String(r.id),
    slug: str(r.slug),
    details: String(r.details ?? ''),
    trades: Array.isArray(r.trades) ? r.trades.map((t) => Number(t)) : [],
    photoCount: Number(r.photo_count ?? 0),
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
    status: shownState(r.status ?? 'open'),
    posterFirstName: String(r.poster_first_name ?? ''),
    posterImageUrl: str(r.poster_image),
    coverPhoto: str(r.cover_photo),
    startWindow: str(r.start_window),
  };
}

/** `pg` gives a `Date`; `String(date)` would serialise the server's timezone. */
function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/**
 * Every column a card carries, shared by D1's two tabs and the saved list's read by id (`saved-cards.ts`, W-2w):
 * `card()` maps this list, as `listings.ts` argues for its strip. `status` is the state column's expression — the
 * open board answers `'open'` for every row it reads; the closed tab and a read by id answer the row's own.
 */
export const cardColumns = (status: string): string => `b.id, b.slug, b.details, b.city_id, b.region_id, b.district_id,
            b.project_type_key, b.contract_scope, b.budget_min, b.budget_max,
            b.is_urgent, b.applications_count, b.published_at, b.views, b.poster_first_name,
            ${status} AS status
            -- LATERAL aggregates, not joins: a request has up to five trades and twelve
            -- photos, and a join would return the row once per child — a page carrying
            -- duplicates and a keyset stepping over rows it had already shown. D2 reads
            -- the same two tables the same way.
            , COALESCE((SELECT array_agg(t.trade_id ORDER BY t.ordinal)
                          FROM request_trades t WHERE t.request_id = b.id), '{}') AS trades
            , (SELECT count(*) FROM request_photos p
                WHERE p.request_id = b.id AND p.kind = 'site') AS photo_count
            -- The card's three additions (the owner, 15 Nov 2026). MEASURED as mokawlon_app at 40,000 projects
            -- (20,000 open, 20,000 closed, 120,000 photos), a page of 50: the open board 1,383 buffers and 0.5 ms
            -- before, 3,834 and 5.2 ms after; the closed tab 159 before, 1,386 after. Each is a probe per CARD,
            -- not per project stored: the cover as much as the count beside it (both pay the photo row policy's
            -- parent probe), the picture about 21 buffers a card, the choices 3 buffers once.
            --
            -- The first SITE photo, by the lowest ordinal.
            , (SELECT p.url FROM request_photos p
                WHERE p.request_id = b.id AND p.kind = 'site'
                ORDER BY p.ordinal LIMIT 1) AS cover_photo
            -- The poster's picture through the door D2 reads it by, so the card and the page cannot show two
            -- people: the same function, the same key. No row for a miss, so a scalar subquery gives NULL.
            , (SELECT pub.image_url FROM public_profile('request', b.id::text) pub) AS poster_image
            -- «موعد البدء», a catalogue choice and nothing else (see RequestCard.startWindow). A number or a list
            -- comes out of ->> as text no choice equals. The choices are an uncorrelated subquery, hashed once a
            -- statement, never read per row.
            , CASE WHEN b.project_type_key IS NOT NULL
                    AND b.specs->>'startWindow' IN (SELECT unnest(f.options) FROM spec_fields f
                                                     WHERE f.catalogue = 'project' AND f.owner_key = 'TIMELINE'
                                                       AND f.key = 'startWindow')
                   THEN b.specs->>'startWindow' END AS start_window`;

/**
 * D1. Newest first, keyset paged — the open board, or the closed tab (0317).
 *
 * THE SORT KEY CANNOT BE NULL HERE, on either tab, which is why this has none of the
 * three-term NULLS LAST machinery the contractors' rating sort needs. It is not
 * an assumption about the data: `requests` carries
 *
 *     CHECK (status NOT IN ('open','closed','inProgress','completed') OR published_at IS NOT NULL)
 *
 * (`requests_published_when_shown`, 0317), and each tab reads only those states, so every row
 * either can produce has a published_at. A db test asserts it, because the guarantee is the CHECK's
 * and not this file's. Until 0317 the CHECK left `closed` out, and widening the board to it would
 * have put NULLs into the sort key — this predicate dropping rows silently rather than failing — so
 * the CHECK was widened with the tab.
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
    //
    // ITS COST IS A CLIFF, NOT A CURVE (rev, H5-0b-1). `mokawlon-47` measured four points at 20,000
    // open requests (7a audit) — 2,331 buffers at 250 in the trade, 4,335 at 500, a flip at 5,250 —
    // and read them as a curve. They are points on a plan-dependent cliff: when the planner hashes
    // `request_trades`' row policy it seq-scans EVERY request ever stored, closed and withdrawn
    // included — with `account_is_live` per row until 0309, a stored flag since. Rev, as
    // `mokawlon_app`, before 0309:
    //
    //   a trade holding 1,001 of 20,001 open            42,216 buffers   159 ms
    //   a trade holding   896 of 20k open               42,766 — and after the history changed
    //                                                     the statistics, the plan flipped: 3,405
    //   500 in the trade / 250 in the trade              5,395 / 2,893
    //
    // So it grows with every project ever posted, not with the board, and which side of the
    // cliff a query lands on is the planner's choice on the day. The fix is the trades clause's
    // below — one fix for both.
    where.push(`EXISTS (SELECT 1 FROM request_trades t
                         WHERE t.request_id = b.id AND t.trade_id = ${push(q.trade)})`);
  }
  if (q.trades !== undefined) {
    // ANY OF THESE, OR NONE (H5-0b-1) — the contractor's own services, up to twenty, on the
    // app's «تناسب خدماتي». Uncategorised projects match everyone: the back catalogue carries
    // them and the Firebase board kept them visible (`AskedService.matchesServices`).
    //
    // ITS COST IS THE WHOLE REQUESTS TABLE, HISTORY INCLUDED — not the board, and not the page. The
    // first version of this comment said "the board's size"; rev measured otherwise (H5-0b-1), as
    // `mokawlon_app`, a contractor, three trades asked, 26 a page:
    //
    //   20,001 open (2,000 untraded)                     42,132 buffers   120 ms   20,275 account_is_live calls
    //   the SAME open board + 20,000 closed rows         82,711 buffers   264 ms   40,275 calls
    //
    // Doubling the history with the board unchanged doubled the cost: the planner hashes the ANY
    // arm, and `request_trades`' row policy — visible when its project is — re-enters the parent's
    // policy for the whole parent table — `account_is_live` per row until 0309 — closed and withdrawn
    // projects among it. At today's handful of projects it is invisible; it grows with every project ever
    // posted, whether the open board grows or not. (My own first reading, 42,522 at 20,000 open,
    // was the first row of that table taken for the whole of it.) The row-by-row walk (a LATERAL)
    // was 2,149 while matches are dense and 244,248 when none are, so it is not the one here.
    //
    // THE FIX, measured by rev in rolled-back transactions at 20k open + 20k closed, the page
    // asserted identical to this one in every shape:
    //
    //   as shipped                                                        83,334 buffers
    //   B  a stored visibility flag on requests (`owner_visible`, as the
    //      property, listing and ad boards keep), in the policy            5,501   (15x)
    //      — and AS BUILT (0309), rev on the same fixture, pages identical:
    //      83,707 → 2,919 buffers (about 29x), 40,394 account_is_live calls → 0
    //   A2 no schema change: `request_trades_read` as a definer pkey probe
    //      with the identical predicate                                    17,064   (5x)
    //   A  `request_trades_read USING (true)`                                 684   (120x) — NOT free:
    //      the trade rows of pending, rejected and deleted projects become readable, a disclosure
    //
    // B IS BUILT (0309): `requests_board` reads `requests.owner_visible`. A child policy that
    // re-enters the parent's RLS still pays the parent's policy for the whole parent table whenever
    // the planner hashes it — now a column test per row rather than a function call. An index on a
    // stored trade list would not help under this policy set — `&&` on arrays is not leakproof
    // (`arrayoverlap` proleakproof = f), so row security keeps it off any index.
    //
    // AND "NONE AT ALL" MEANS NO SERVICES, NOT NO TRADE ROWS (rev, H5-0b-1 F2; 0310). The ETL flags
    // an unknown label `unknown_trade` and skips it, so a project whose EVERY label was unknown
    // loads with no trade rows — and the second arm alone put it on every contractor's «تناسب
    // خدماتي», where `matchesServices` matched it only for a contractor offering that label. The
    // loader marks such a project `services_unmapped`, and the arm leaves a marked one out; the
    // customer's edit clears the mark (D4 restates the trades). The unfiltered board still shows it.
    //
    // AND THE CONTRACTOR'S SIDE OF THE SAME FLAG (rev, H5-0b-2b): `load/contractors.mjs` keeps an
    // unknown label as free text, so a contractor whose EVERY label was unknown has no trades, the
    // app has nothing to send as `trades`, and their «تناسب خدماتي» shows the whole board — where on
    // Firebase their own labels narrowed it. Declared in the app's `RequestsReads` too.
    where.push(`(EXISTS (SELECT 1 FROM request_trades t
                          WHERE t.request_id = b.id
                            AND t.trade_id = ANY(${push(q.trades)}::smallint[]))
                 OR (NOT EXISTS (SELECT 1 FROM request_trades t WHERE t.request_id = b.id)
                     AND NOT b.services_unmapped))`);
  }
  if (q.city !== undefined) where.push(`b.city_id = ${push(q.city)}`);
  if (q.region !== undefined) where.push(`b.region_id = ${push(q.region)}`);
  if (q.postedAfter !== undefined) where.push(`b.published_at > ${push(q.postedAfter)}`);

  // THE VIEWER'S OWN BLOCKS (H5-0b-1): a customer the caller blocked is off their board. The
  // Firebase board filtered them on the phone (`BlockedUsers`, by the customer's number); the
  // API sends no customer, so the phone cannot — the filter moved here or it was lost.
  //
  // ONE DIRECTION, on purpose. Hiding a customer who blocked the CALLER would let a contractor
  // learn they were blocked by comparing their board with a visitor's; their own list tells
  // them nothing they did not do. `app_account_id()` is the caller the transaction names, and
  // NULL for a guest, so a guest's board is untouched; `blocks_own` shows each caller their
  // own rows only. Measured with it at 20,000: 364 buffers a page, the clause's cost unseen.
  where.push(`NOT EXISTS (SELECT 1 FROM blocks bl
                           WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = b.customer_id)`);

  // THE TAB. The open board is `request_board`; the closed tab is `request_shown` for the three
  // states that are no longer open, each card carrying its own (0317).
  //
  // ITS FILTERS, MEASURED (rev, OC-3 LOW 3): 50,000 closed-tab rows and 20,000 open, trades and
  // regions skewed, as mokawlon_app with each value given as the route gives it (a bound value; one
  // hidden behind a subquery plans for an average trade and measures the apparatus). A trade on 0.3%
  // drives from `request_trades` (231 rows, 2,218 buffers) and one on 33% walks
  // `requests_board_closed` (51 rows, 365); a region on 1.1% walks it to 1,746 rows (2,693 buffers)
  // and one on 54% to 24 buffers; the «تناسب خدماتي» clause above costs 10,478–13,582, as it costs
  // the open board (15,186). No index is added for them: a region costs a page over its share
  // however large the tab grows, and the trades clause's cost is the open board's, argued above.
  const tab: RequestTab = q.status === 'closed' ? 'closed' : 'open';
  if (tab === 'closed') where.push(`b.status IN ('closed', 'inProgress', 'completed')`);

  const cursor = q.cursor === undefined ? null : decodeCursor(q.cursor, tab);
  if (q.cursor !== undefined && cursor === null) {
    // A cursor this route did not mint. Answering the first page instead would
    // silently restart a caller's pagination, which reads as "the list changed".
    throw new BadCursorError();
  }
  if (cursor) {
    // Two terms, not three, and see the note above for why that is sound here.
    // `(a, b) < (c, d)` is row comparison — lexicographic, and exactly the order
    // `requests_board (published_at DESC, id DESC)` stores. Until 0319 the index kept
    // the id ASCENDING, and every page inside a run of equal dates sorted the run.
    where.push(`(b.published_at, b.id) < (${push(cursor.publishedAt)}::timestamptz,
                                          ${push(cursor.id)}::uuid)`);
  }

  const limit = Math.min(Math.max(q.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  // One more than asked for, to learn whether a next page exists without a
  // second query and without a count.
  const over = push(limit + 1);

  const { rows } = await db.query(
    `SELECT ${cardColumns(tab === 'closed' ? 'b.status::text' : "'open'")}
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
       FROM ${tab === 'closed' ? 'request_shown' : 'request_board'} b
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
      ? cursorFor(lastRow, sortOf(tab)) : null,
  };
}

// `BadCursorError` MOVED TO `cursor.ts` and is re-exported here, so this
// module's public surface is unchanged. Two copies would be two distinct
// classes and `instanceof` is nominal — the server's 400 branch would match one
// and answer 500 to the other, on the only path a malformed cursor takes.
export { BadCursorError } from './cursor.ts';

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
          // Public (0316): every caller gets the text, '' for a blank description, never `null`.
          details: { type: 'string' },
          trades: { type: 'array', items: { type: 'integer' } },
          photoCount: { type: 'integer' },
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
          // `open` on the open board; `closed`, `inProgress` or `completed` on the closed tab (0317).
          status: { type: 'string', enum: ['open', 'closed', 'inProgress', 'completed'] },
          // The poster's first name or '' (0318) — the one field of the customer a card carries.
          posterFirstName: { type: 'string' },
          // The card's three additions (15 Nov 2026), each null when there is nothing to show.
          posterImageUrl: { type: ['string', 'null'] },
          coverPhoto: { type: ['string', 'null'] },
          startWindow: { type: ['string', 'null'] },
        },
        // NOT `trades`/`photoCount`: `fast-json-stringify` REFUSES a response missing a
        // required property, and a handler that answers with a hand-built item — which is
        // how the schema's own test isolates it from `card()` — would 500 rather than have
        // the field dropped. Naming them in `properties` is what keeps them; `required` is
        // a different promise and this route makes it for three fields only.
        required: ['id', 'details', 'publishedAt'],
      },
    },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
} as const;
