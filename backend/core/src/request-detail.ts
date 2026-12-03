// منصة مقاولون — D2, one request's page.
//
// The click-through from D1. What is different from the board is not the row —
// it is the same row, from `request_shown`, the view of every project a visitor may
// open (0317): open, closed, under way or finished, so the closed tab's card leads
// somewhere — but WHAT MAY BE PUBLISHED, and here the answer is narrower than G5's
// rather than wider.
//
// ## A REQUEST'S LOCATION IS A PERSON'S, NOT A PRODUCT'S
//
// G5 publishes `location_url` because a maps link is what a seller chose to
// publish about a property they are selling, and a buyer cannot evaluate a villa
// without knowing where it stands. G3 publishes the coordinate itself for the
// same reason: the location IS the advert.
//
// A request inverts that. «أحتاج سباك» is somebody asking a stranger to come to
// where they live, and the pin they dropped is their home rather than a thing
// for sale. So this page carries the city and the district and stops there — no
// point, no maps URL — and that is not an oversight to be corrected when
// somebody wants a map of open requests.
//
// The product-versus-person test is the same one that makes C6 aggregate
// contractors to a city and publish no point at all, and it is the reason the
// same column type gets opposite answers on three surfaces. `requests` carries
// `location`, `location_url` and `location_raw`; `request_board` and `request_shown`
// exclude all three, and this endpoint keeps that.
//
// `customer_id` is out for D1's reason: a stable per-customer handle lets anyone
// group every request by the same household, and nothing on this page needs one.
//
// ## WHETHER THE CALLER BLOCKED THE CUSTOMER: ONE BOOLEAN, NOT A HANDLE (W-8g)
//
// `customerBlockedByCaller` is true when the caller has blocked the project's customer. The app's
// saved projects screen asks it: on Firebase that screen skipped a saved request by its customer's
// number, which this page does not send, and a saved project is opened by its id, past D1's filter.
// It tells the caller nothing D1 does not. D1 leaves a customer the caller blocked out of both of its
// tabs — the open board is `request_board`, `request_shown`'s open rows, and the closed tab is
// `request_shown`'s other three states — so over the set this page reads, a caller comparing their
// board with a guest's learns the same bit, about an account they blocked themselves. ONE DIRECTION,
// as D1: whether the customer blocked the caller is never asked, so the customer's own page says
// nothing of who blocked them. A guest's is false: `app_account_id()` is NULL, which no block names.
// The page still opens; what to do with it is the screen's.
//
// THE DESCRIPTION AND THE FREE-TEXT ANSWERS ARE PUBLIC (0316; the owner, 29 September 2026,
// reversing AM). Every reader gets the text and every answer the catalogue declares for the
// project's type; `filterRequestSpecs` still drops what the catalogue does not declare.
// The phone is out because there is no phone here to publish — reaching the
// customer is D-phase's problem and is gated on an approved application.
//
// ## The specs are the same problem as G5's, one size worse
//
// `spec-filter.ts` carries the shared argument. What is local is the
// composition, and the project catalogue's is bigger than the property one:
//
//     property   fieldsFor(type, offer)   own + BUILT? + COMMON + RENT?
//     project    sectionsFor(type, scope) own + COMMON + SITE + TIMELINE
//                                             + exactly one contract block
//
// Three unconditional pseudo-groups instead of one, and a fourth chosen by the
// SCOPE's group rather than the type's — which is the part that would be easy to
// get wrong, because every other conditional in this codebase keys off the type.
// 33 of the catalogue's 93 keys are declared under no real type at all, so a
// naive read by `owner_key` would drop a third of every request's answers and
// fail closed while doing it.
//
// IN PRODUCTION THERE ARE NO SPECS AT ALL, ONE LAYER EARLIER THAN G5's ANSWER.
// `mokawlon-e6` dumped all six `askedServices` documents: none carries a `specs`
// field, none carries a spec-shaped blob, and the request loader has no specs
// handling. So zero of the 93 keys is populated today and none of the 33 is
// reachable-but-empty — there is nothing to be reachable. G5's properties at
// least HAD specs with the free-text keys empty; requests have no specs object.
//
// That makes this filter entirely forward-looking, which is worth saying because
// a reader measuring its effect today would find it filters nothing and could
// reasonably conclude it is dead code. It is not: the form asks these questions
// and the write path lands in Phase D, at which point the composition is what
// decides whether a request shows two thirds of its answers or all of them.
import { type Queryer } from './properties.ts';
import {
  type Catalogue, type SpecField, type SpecKind, readCatalogue, compose, filterValues,
} from './spec-filter.ts';
import { shownState } from './requests.ts';
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';

/** How the caller's address matched. Anything but `slug` wants a 301. */
export type MatchedBy = 'id' | 'slug' | 'legacy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The three owners every project carries, and the one it picks.
 *
 * `PROJECT_SCOPE_GROUP` in the generated schema maps a scope to one of three
 * groups and `contractFieldsFor` turns that into a block. The group names and
 * the owner keys are NOT the same strings — `supply` selects `SUPPLY_SCOPE` —
 * so the mapping is written out rather than derived by upper-casing, which
 * would work for two of the three and fail silently on the third.
 */
const ALWAYS = ['COMMON', 'SITE', 'TIMELINE'] as const;
const CONTRACT_BLOCK: Record<string, string> = {
  execution: 'EXECUTION',
  supply: 'SUPPLY_SCOPE',
  professional: 'PROFESSIONAL',
};

let catalogue: Catalogue | null = null;

/**
 * Loaded once per process. Same deploy-time-snapshot caveat as the property
 * catalogue — see `property-detail.ts`, where the argument is written out: a
 * re-seed is a live data operation that restarts nothing, and what goes stale
 * is the validation rule rather than a displayed number.
 *
 * AND THERE ARE NOW TWO OF THEM, which is the part the extraction added.
 * `readCatalogue` holds no cache of its own — deliberately, since a shared one
 * would serve the PROJECT catalogue to a PROPERTY request — so each caller keeps
 * its own, and an operator re-seeding a PROJECT spec range hits the same stale
 * window `property-detail.ts` describes. There are three caches a restart has to
 * clear between them: `resetSpecCatalogue`, `resetProjectCatalogue` and
 * `resetScopeGroups`. (`mokawlon-3a`, who went looking for the shared-cache
 * collision, found it absent, and noticed the hazard had been duplicated
 * instead.)
 */
export async function loadProjectCatalogue(db: Queryer): Promise<Catalogue> {
  if (catalogue) return catalogue;
  catalogue = await readCatalogue(db, 'project', 'project_types', 'family_key');
  return catalogue;
}
export const resetProjectCatalogue = () => { catalogue = null; };

/**
 * The scope-to-owner map, read from the database rather than hardcoded.
 *
 * `requests.contract_scope` is a scope key; the composition needs its GROUP.
 * That mapping is catalogue data (`project_scopes.group_key`), so it is loaded
 * with the catalogue instead of being duplicated in TypeScript where it would
 * drift from the seed.
 */
let scopeGroups: Map<string, string> | null = null;
export async function loadScopeGroups(db: Queryer): Promise<Map<string, string>> {
  if (scopeGroups) return scopeGroups;
  const { rows } = await db.query('SELECT key, group_key FROM project_scopes');
  scopeGroups = new Map(rows.map((r) => [String(r.key), String(r.group_key)]));
  return scopeGroups;
}
export const resetScopeGroups = () => { scopeGroups = null; };

/**
 * Keep only what the catalogue says this project type may have.
 *
 * A NULL OR UNKNOWN SCOPE STILL GETS THE THREE UNCONDITIONAL BLOCKS. The
 * contract block is the only part a scope selects, so a request whose scope is
 * missing loses that block and keeps the rest — which is what the form does too,
 * since `sectionsFor` builds the first three sections before it looks at the
 * scope at all. Dropping everything would be a different and worse answer: the
 * site and timing questions were asked and answered regardless.
 */
export function filterRequestSpecs(
  cat: Catalogue, groups: Map<string, string>,
  projectType: string | null, contractScope: string | null, specs: unknown,
  opts: { wholeIntegers?: boolean } = {},
): Record<string, unknown> {
  const allowed = requestFields(cat, groups, projectType, contractScope);
  // «أخرى: …» is a good answer on a project that is on the open board or whose party is reading (owner, 10 Nov
  // 2026); see `otherAnswer` in spec-filter.ts. NOT in `publicOffBoardSpecs` below, which stays strict.
  // `wholeIntegers` is forwarded as the BOOLEAN and nothing else (`=== true`), default off: only the write door
  // (`check()`, request-write.ts) passes `true`; the project page and the owner's copy pass nothing and show a stored fraction.
  return allowed === null ? {} : filterValues(allowed, specs, { allowOther: true, wholeIntegers: opts.wholeIntegers === true });
}

/** The fields a project of this type and scope may carry: `filterRequestSpecs`'s set. */
function requestFields(
  cat: Catalogue, groups: Map<string, string>, projectType: string | null, contractScope: string | null,
): Map<string, SpecField> | null {
  if (projectType === null) return null;
  const owners: string[] = [...ALWAYS];
  const group = contractScope === null ? undefined : groups.get(contractScope);
  const block = group === undefined ? undefined : CONTRACT_BLOCK[group];
  if (block !== undefined) owners.push(block);
  return compose(cat, projectType, owners);
}

/**
 * OFF THE OPEN BOARD, THE FREE TEXT IS ITS PARTIES' (the owner, 4 October 2026). A closed, hired or
 * finished project's page is everyone's (0317), but its access notes («ملاحظات على الوصول») and a
 * moving job's from and to («النقل من» / «النقل إلى») go only to its parties — its customer, and every
 * contractor who filed a quote on it, whatever became of the quote (H5-1b-2's parties). Everyone else
 * gets what is declared here and nothing else, unread: every answer of a kind whose values the
 * catalogue bounds, and the free-text answers the owner's decision leaves public. An ALLOWLIST, so a
 * free-text field added to the catalogue later stays off these pages until it is named below
 * (rev, OC-3).
 */
const PUBLIC_OFF_BOARD_KINDS: ReadonlySet<SpecKind> = new Set<SpecKind>(['integer', 'decimal', 'boolean', 'choice', 'multiChoice']);
const PUBLIC_OFF_BOARD_TEXT: ReadonlySet<string> = new Set(['hardDeadline', 'buildingType', 'poolSize']);

export function publicOffBoardSpecs(
  cat: Catalogue, groups: Map<string, string>,
  projectType: string | null, contractScope: string | null, specs: unknown,
): Record<string, unknown> {
  const allowed = requestFields(cat, groups, projectType, contractScope);
  if (allowed === null) return {};
  // STRICT, no `allowOther`: this page's allowlist admits a `choice` because the catalogue BOUNDS its values,
  // and a written «أخرى: …» is free text, which off the board is the parties' (owner, 4 Oct 2026). A
  // non-party reads the question unanswered rather than a customer's words.
  return filterValues(new Map([...allowed].filter(([key, field]) =>
    PUBLIC_OFF_BOARD_KINDS.has(field.kind) || PUBLIC_OFF_BOARD_TEXT.has(key))), specs);
}

/**
 * Resolve an address to a request the public may see.
 *
 * Mirrors `resolveProperty`, including the second look at the view after
 * `slug_resolve` answers: the redirect table records where an address WENT, and
 * whether the destination may be shown is the view's question. A request that
 * has since been rejected or deleted resolves to an id `request_shown` declines,
 * and the answer must be 404 rather than a redirect to a page that would itself
 * 404. One that was closed, hired or finished is still shown (0317): the closed tab
 * lists it, so its page opens.
 */
export async function resolveRequest(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: MatchedBy } | null> {
  const seen = (r: Record<string, unknown>, matchedBy: MatchedBy) => ({
    id: String(r.id),
    slug: r.slug === null || r.slug === undefined ? null : String(r.slug),
    matchedBy,
  });

  // A malformed uuid must not reach a `::uuid` cast: Postgres answers 22P02 and
  // the route would turn a caller's typo into a 500.
  if (UUID.test(address)) {
    const { rows } = await db.query(
      'SELECT id, slug FROM request_shown WHERE id = $1::uuid', [address]);
    return rows.length > 0 ? seen(rows[0], 'id') : null;
  }

  const { rows } = await db.query(
    'SELECT id, slug FROM request_shown WHERE slug = $1', [address]);
  if (rows.length > 0) return seen(rows[0], 'slug');

  const legacy = await db.query(
    "SELECT slug_resolve('request'::notification_target, $1) AS id", [address]);
  const id = legacy.rows[0]?.id;
  if (id === null || id === undefined) return null;

  const live = await db.query(
    'SELECT id, slug FROM request_shown WHERE id = $1::uuid', [String(id)]);
  return live.rows.length > 0 ? seen(live.rows[0], 'legacy') : null;
}

export interface RequestDetail {
  id: string;
  slug: string | null;
  /** The description, as typed; `''` when left blank. Public (0316). */
  details: string;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  projectTypeKey: string | null;
  contractScope: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  isUrgent: boolean;
  /** `open`, or `closed`, `inProgress` or `completed` — a project off the open board is still shown (0317). */
  status: string;
  applicationsCount: number;
  views: number;
  publishedAt: string;
  specs: Record<string, unknown>;
  /** Trade ids, in the order the customer chose them. */
  trades: number[];
  /** The site as it is, and what the customer wants it to look like. */
  sitePhotos: string[];
  inspirationPhotos: string[];
  /**
   * The poster's first name, and nothing else of them (0318; the owner, 29 September 2026, answer
   * a: the first name only): the first word of the account name, stored on the project and kept by trigger, or
   * '' when that word is anything but letters — a phone number, an address, a digit.
   */
  posterFirstName: string;
  /**
   * S-C3 (owner, 12 Nov: «show the avatar of the one who published it, pressed -> their page»): the customer's picture, the
   * very one their public profile shows through this project (public_profile, 0427), or null when they have none. The page
   * names them as before, by the first name above; the profile the picture opens (`/api/v1/profiles/by-request/:id`) is
   * where the rest of them is. No id travels here.
   */
  posterImageUrl: string | null;
  /**
   * Whether the caller has blocked the project's customer (W-8g): one direction, the caller's own
   * block only, false for a guest. The customer is still not named.
   */
  customerBlockedByCaller: boolean;
  /**
   * G2 (0382; the owner, 6 Nov: shown to everyone): the stars contractors gave the project's customer AS A CUSTOMER —
   * their live reviews' average (null when there are none) and count. Computed per page (0272: a customer's reviews
   * feed no stored rating). Never who the customer is.
   */
  posterRating: { average: number | null; count: number };
  /**
   * G2's list (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"): the newest of those ratings, each its
   * stars and comment and the customer's own reply, and the cursor to the rest (`posterReviews`). Never who wrote them.
   */
  posterReviews: PosterReviewPage;
  /**
   * «ملغي» (0390; the owner, 9-10 Nov: the project and its chat say it was cancelled, on both sides): when the customer cancelled
   * this hired project — told to its PARTIES ALONE: the customer, and the contractor whose hire the cancel ended — and `null` to a
   * guest, to a stranger, to a contractor who only quoted or whose hire ended EARLIER (an un-hire), and for every project that was
   * not cancelled. The page's `status` says «مغلق» to everyone, as before: who cancelled what is the parties' to know (0390).
   */
  cancelledAt: string | null;
  /**
   * The site's pin and maps link (the owner, 16 Nov 2026: «only after the offer accepted»): to the contractor with a live hire
   * on this project alone, `null` to everyone else and where the customer gave neither. The SQL decides who.
   */
  siteLocation: { lat: number | null; lng: number | null; url: string } | null;
}

/** One of a customer's ratings as a customer, as a project's page lists it (0391). Never the reviewer, nor the review's id. */
export interface PosterReview {
  rate: number;
  /** The comment; '' when the reviewer left none. */
  body: string;
  /** The customer's answer, the one the review allows, or null. */
  reply: string | null;
  repliedAt: string | null;
  writtenAt: string;
  /** From the old app, with no hire behind it. */
  legacy: boolean;
}

export interface PosterReviewPage { items: PosterReview[]; nextCursor: string | null }

/** D2 carries the newest three; «عرض المزيد» asks for the rest a page at a time. */
export const POSTER_REVIEWS_ON_PAGE = 3;
export const POSTER_REVIEWS_PAGE = 15;
export const POSTER_REVIEWS_MAX = 50;

/** A time as pg hands it (a Date) or as jsonb renders it (a string with microseconds), as one ISO string. */
function instant(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return (v instanceof Date ? v : new Date(String(v))).toISOString();
}

/**
 * Rows of request_poster_reviews, asked for `limit + 1`, as a page: the extra row says there is more, and the cursor
 * is minted from the last row KEPT, by its `::text` key (cursor.ts). One mapper for D2's jsonb and the page's rows, so
 * the two cannot disagree about a review.
 */
function posterReviewPage(rows: Record<string, unknown>[], limit: number): PosterReviewPage {
  const kept = rows.slice(0, limit);
  const last = kept.length > 0 ? kept[kept.length - 1] : null;
  return {
    items: kept.map((r) => ({
      rate: Number(r.rate),
      body: String(r.body ?? ''),
      reply: r.reply === null || r.reply === undefined ? null : String(r.reply),
      repliedAt: instant(r.replied_at),
      writtenAt: instant(r.written_at) ?? '',
      legacy: r.legacy === true,
    })),
    nextCursor: rows.length > limit && last !== null ? cursorFor(last, 'newest') : null,
  };
}

/**
 * G2's list, a page at a time, newest first: the rest behind D2's three («عرض المزيد»). Null for a project the caller
 * may not open — the same `request_shown`, read as the caller, that D2 reads, so the definer is never asked about a
 * project the page would not show. LEFT JOIN, so a project the caller may open with nobody's ratings yet is an empty
 * page rather than a missing one. The outer ORDER BY is the function's own, restated so the order is this query's to
 * promise, not a function scan's habit.
 */
export async function posterReviews(
  db: Queryer, id: string, q: { limit?: number; cursor?: string } = {},
): Promise<PosterReviewPage | null> {
  const limit = Math.min(Math.max(q.limit ?? POSTER_REVIEWS_PAGE, 1), POSTER_REVIEWS_MAX);
  let before: { key: string; id: string } | null = null;
  if (q.cursor !== undefined) {
    const c = decodeCursor(q.cursor, 'newest', 'instant');
    if (c === null || c.key === null) throw new BadCursorError();
    before = { key: c.key, id: c.id };
  }
  const { rows } = await db.query(
    `SELECT pr.id, pr.rate, pr.body, pr.reply, pr.replied_at, pr.written_at, pr.legacy, pr.sort_key
       FROM request_shown r
       LEFT JOIN LATERAL request_poster_reviews(r.id, $2::timestamptz, $3::uuid, $4::int) pr ON true
      WHERE r.id = $1::uuid
      ORDER BY pr.written_at DESC, pr.id DESC`,
    [id, before?.key ?? null, before?.id ?? null, limit + 1]);
  if (rows.length === 0) return null;
  return posterReviewPage(rows.filter((r) => r.id !== null), limit);
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/** A project's trades and both galleries — the children D2 answers, in one statement with its row. */
const CHILDREN = `COALESCE((SELECT array_agg(t.trade_id ORDER BY t.ordinal)
                        FROM request_trades t WHERE t.request_id = r.id),
                     '{}') AS trades,
            COALESCE((SELECT array_agg(p.url ORDER BY p.ordinal)
                        FROM request_photos p
                       WHERE p.request_id = r.id AND p.kind = 'site'),
                     '{}') AS site_photos,
            COALESCE((SELECT array_agg(p.url ORDER BY p.ordinal)
                        FROM request_photos p
                       WHERE p.request_id = r.id AND p.kind = 'inspiration'),
                     '{}') AS inspiration_photos`;

/**
 * D2's body.
 *
 * ONE STATEMENT FOR THE ROW AND ITS CHILDREN, because a request has at most five
 * trades and twelve photos and a second round trip per child table would be
 * three for a page. The photo aggregates are FILTERED by kind in SQL rather than
 * split in JS: `site` and `inspiration` are different questions the form asked
 * and a client rendering them in one strip would be showing somebody's kitchen
 * next to the kitchen they want.
 *
 * ANY PROJECT A VISITOR MAY OPEN, open or not (0317). Until the closed tab, a project off the board
 * was its parties' alone — its customer's and every quoting contractor's (H5-1b-2) — through a
 * second read with its own predicate. The owner's closed tab lists every closed, hired and finished
 * project to everyone, so its page is everyone's, and that read had nothing left to answer: it is
 * gone. What it withheld still is, by the row policy both reads ran under — a deleted or suspended
 * customer's project is nobody's page but its customer's (`owner_visible`, 0309) — and by this
 * view: pending, rejected and deleted projects are never here (the customer's own are D10's).
 */
export async function requestById(
  db: Queryer, id: string,
): Promise<RequestDetail | null> {
  const { rows } = await db.query(
    `SELECT r.id, r.slug, r.details, r.city_id, r.region_id, r.district_id,
            r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
            r.is_urgent, r.status::text AS status, r.applications_count, r.views, r.published_at, r.specs,
            r.poster_first_name,
            -- Whether the caller is one of the project's parties: its customer, or a contractor with
            -- a quote on it in any state (H5-1b-2). Read as the caller, so a guest is nobody's party.
            -- Decides the free-text answers off the open board, and is never sent.
            (r.customer_id = app_account_id()
              OR EXISTS (SELECT 1 FROM applications a
                          WHERE a.request_id = r.id AND a.contractor_id = app_account_id())) AS is_party,
            -- Whether the caller blocked the customer (W-8g): the caller's own rows, as D1's clause reads them.
            EXISTS (SELECT 1 FROM blocks bl
                     WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = r.customer_id) AS customer_blocked_by_caller,
            -- «ملغي» (0390): when the customer cancelled this project, told to its PARTIES ALONE and to nobody else, whatever the
            -- project. It is not in the shown view (no migration), so it is read from the table, as the caller and under the
            -- row policy the view runs under, and ONLY for a closed project: a cancel closes it (request_cancel), so an open,
            -- hired or finished project's page pays nothing for it. The parties are the customer and a contractor whose own
            -- hire ENDED WITH IT: request_cancel stamps the project and every live hire with one now() in one transaction,
            -- so a contractor un-hired EARLIER (another stamp) and one who only quoted (no hire; and the hire table's row
            -- policy shows a caller their own hires alone) are nobody's party to it. A guest's app_account_id() is null:
            -- both comparisons are then not-true and the answer is null.
            CASE WHEN r.status = 'closed' THEN
              (SELECT q.cancelled_at FROM requests q
                WHERE q.id = r.id AND q.cancelled_at IS NOT NULL
                  AND (q.customer_id = app_account_id()
                       OR EXISTS (SELECT 1 FROM engagements e
                                   WHERE e.request_id = q.id AND e.contractor_id = app_account_id()
                                     AND e.cancelled_at = q.cancelled_at)))
            END AS cancelled_at,
            -- The site's location (the owner, 16 Nov 2026, first-hand: «the location should be available only after the offer
            -- accepted … displayed by a mapbox card»): told to the contractor with a LIVE hire on this project (accepted, not
            -- cancelled; finished included) and to NOBODY else here — not a guest, a stranger, a contractor who only quoted,
            -- one un-hired, nor the customer, who reads it on their own row (D10). The hire is read as the caller under the
            -- hire table's row policy (a caller's own hires alone), and the pin from the table as the caller, as cancelled_at
            -- is. A point is (lng, lat): location[0] is the longitude.
            CASE WHEN EXISTS (SELECT 1 FROM engagements e
                               WHERE e.request_id = r.id AND e.contractor_id = app_account_id() AND e.cancelled_at IS NULL)
              THEN (SELECT jsonb_build_object('lat', q.location[1], 'lng', q.location[0], 'url', q.location_url)
                      FROM requests q
                     WHERE q.id = r.id AND (q.location IS NOT NULL OR q.location_url <> ''))
            END AS site_location,
            ${CHILDREN},
            pr.average AS rating_average, pr.ratings AS rating_count,
            -- G2's list (0391): the newest three and one more to say whether there are others, in the same statement.
            (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.written_at DESC, x.id DESC), '[]'::jsonb)
               FROM request_poster_reviews(r.id, NULL, NULL, ${POSTER_REVIEWS_ON_PAGE + 1}) x) AS poster_reviews,
            pub.image_url AS poster_image
       FROM request_shown r
      CROSS JOIN LATERAL request_poster_rating(r.id) pr
       -- S-C3: the header the profile shows through this door (0427); no row for a miss, so a LEFT join.
       LEFT JOIN LATERAL public_profile('request', r.id::text) pub ON true
      WHERE r.id = $1::uuid`, [id]);
  return rows.length === 0 ? null : detailFrom(db, rows[0]);
}

/** The live hire's location, as the page's shape; null where the query told this caller nothing. */
function siteLocationFrom(v: unknown): RequestDetail['siteLocation'] {
  if (v === null || v === undefined || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const n = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return { lat: n(o.lat), lng: n(o.lng), url: typeof o.url === 'string' ? o.url : '' };
}

/** The row, as the page's shape — the specs narrowed to the project's catalogue. */
async function detailFrom(db: Queryer, r: Record<string, unknown>): Promise<RequestDetail> {
  const cat = await loadProjectCatalogue(db);
  const groups = await loadScopeGroups(db);
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
  const list = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x)) : [];
  const status = shownState(r.status);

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
    status,
    applicationsCount: Number(r.applications_count ?? 0),
    views: Number(r.views ?? 0),
    publishedAt: iso(r.published_at),
    posterFirstName: String(r.poster_first_name ?? ''),
    posterImageUrl: str(r.poster_image),
    customerBlockedByCaller: r.customer_blocked_by_caller === true,
    posterRating: { average: num(r.rating_average), count: Number(r.rating_count ?? 0) },
    posterReviews: posterReviewPage(
      Array.isArray(r.poster_reviews) ? r.poster_reviews as Record<string, unknown>[] : [], POSTER_REVIEWS_ON_PAGE),
    // Null unless the query told THIS caller (the SQL decides who; nothing here widens it).
    cancelledAt: r.cancelled_at === null || r.cancelled_at === undefined ? null : iso(r.cancelled_at),
    siteLocation: siteLocationFrom(r.site_location),
    specs: (status === 'open' || r.is_party === true ? filterRequestSpecs : publicOffBoardSpecs)(
      cat, groups, str(r.project_type_key), str(r.contract_scope), r.specs),
    trades: Array.isArray(r.trades) ? r.trades.map((t) => Number(t)) : [],
    sitePhotos: list(r.site_photos),
    inspirationPhotos: list(r.inspiration_photos),
  };
}

/**
 * The response schema.
 *
 * `specs` is `additionalProperties: true` for G5's reason, argued at length in
 * `property-detail.ts`: the serialiser cannot vary its shape per project type,
 * so a static declaration would either admit all 93 keys to every request or
 * drop legitimate answers. `filterRequestSpecs` is strictly narrower than any
 * fixed list could be, and it stands between a `jsonb` column and this page.
 */
const POSTER_REVIEW_PAGE_SCHEMA_INLINE = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rate: { type: 'number' },
          body: { type: 'string' },
          reply: { type: ['string', 'null'] },
          repliedAt: { type: ['string', 'null'] },
          writtenAt: { type: 'string' },
          legacy: { type: 'boolean' },
        },
        required: ['rate', 'body', 'reply', 'repliedAt', 'writtenAt', 'legacy'],
        additionalProperties: false,
      },
    },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
  additionalProperties: false,
} as const;

/** G2's list as its own page (`GET /requests/:slugOrId/poster-reviews`): D2's `posterReviews`, further down. */
export const POSTER_REVIEW_PAGE_SCHEMA = POSTER_REVIEW_PAGE_SCHEMA_INLINE;

export const REQUEST_DETAIL_SCHEMA = {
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
    status: { type: 'string' },
    applicationsCount: { type: 'integer' },
    views: { type: 'integer' },
    publishedAt: { type: 'string' },
    // The poster's first name or '' (0318), on the board's page and off it.
    posterFirstName: { type: 'string' },
    // S-C3: the customer's picture, as their public profile shows it through this project (0427); null when none.
    posterImageUrl: { type: ['string', 'null'] },
    // Whether the caller blocked the customer (W-8g); false for a guest.
    customerBlockedByCaller: { type: 'boolean' },
    // G2 (0382): the customer's stars as a customer, for everyone; never who they are.
    posterRating: {
      type: 'object',
      properties: { average: { type: ['number', 'null'] }, count: { type: 'integer' } },
      required: ['average', 'count'],
      additionalProperties: false,
    },
    // G2's list (0391): the newest three, and the cursor to the rest. Never the reviewer.
    posterReviews: POSTER_REVIEW_PAGE_SCHEMA_INLINE,
    // «ملغي» (0390): when the customer cancelled this project, to its parties alone; null to everyone else and on every
    // project not cancelled. Declared, because a response schema strips what it does not name.
    cancelledAt: { type: ['string', 'null'] },
    // The site's location, to the contractor with a live hire alone (16 Nov 2026); null to everyone else.
    siteLocation: {
      type: ['object', 'null'],
      properties: { lat: { type: ['number', 'null'] }, lng: { type: ['number', 'null'] }, url: { type: 'string' } },
      required: ['lat', 'lng', 'url'],
      additionalProperties: false,
    },
    specs: { type: 'object', additionalProperties: true },
    trades: { type: 'array', items: { type: 'integer' } },
    sitePhotos: { type: 'array', items: { type: 'string' } },
    inspirationPhotos: { type: 'array', items: { type: 'string' } },
  },
  required: ['id', 'details', 'status', 'publishedAt', 'specs', 'trades', 'posterRating', 'posterReviews'],
} as const;
