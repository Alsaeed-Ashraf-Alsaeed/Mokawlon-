// منصة مقاولون — D2, one request's page.
//
// The click-through from D1. What is different from the board is not the row —
// it is the same row from the same view — but WHAT MAY BE PUBLISHED, and here
// the answer is narrower than G5's rather than wider.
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
// `location`, `location_url` and `location_raw`; `request_board` already
// excludes all three, and this endpoint keeps that.
//
// `customer_id` is out for D1's reason: a stable per-customer handle lets anyone
// group every request by the same household, and nothing on this page needs one.
//
// THE DESCRIPTION AND THE FREE-TEXT ANSWERS ARE THE VIEW'S TO GIVE (0305, the owner's
// answer AM): a contractor and the project's own customer read them; everybody else
// reads `details: null` and only the answers the catalogue declares as something other
// than text. `request_board` decides from the caller its transaction names, so this
// function reads the same columns for everyone and answers as whoever is asking.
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
  type Catalogue, readCatalogue, compose, filterValues,
} from './spec-filter.ts';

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
): Record<string, unknown> {
  if (projectType === null) return {};
  const owners: string[] = [...ALWAYS];
  const group = contractScope === null ? undefined : groups.get(contractScope);
  const block = group === undefined ? undefined : CONTRACT_BLOCK[group];
  if (block !== undefined) owners.push(block);

  const allowed = compose(cat, projectType, owners);
  if (allowed === null) return {};
  return filterValues(allowed, specs);
}

/**
 * Resolve an address to a request the public may see.
 *
 * Mirrors `resolveProperty`, including the second look at the view after
 * `slug_resolve` answers: the redirect table records where an address WENT, and
 * whether the destination may be shown is the view's question. A request that
 * has since been closed, completed, rejected or deleted resolves to an id
 * `request_board` declines, and the answer must be 404 rather than a redirect to
 * a page that would itself 404.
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
      'SELECT id, slug FROM request_board WHERE id = $1::uuid', [address]);
    return rows.length > 0 ? seen(rows[0], 'id') : null;
  }

  const { rows } = await db.query(
    'SELECT id, slug FROM request_board WHERE slug = $1', [address]);
  if (rows.length > 0) return seen(rows[0], 'slug');

  const legacy = await db.query(
    "SELECT slug_resolve('request'::notification_target, $1) AS id", [address]);
  const id = legacy.rows[0]?.id;
  if (id === null || id === undefined) return null;

  const live = await db.query(
    'SELECT id, slug FROM request_board WHERE id = $1::uuid', [String(id)]);
  return live.rows.length > 0 ? seen(live.rows[0], 'legacy') : null;
}

export interface RequestDetail {
  id: string;
  slug: string | null;
  /** The description, or `null` when the caller may not read it (0305) — never `''` for withheld. */
  details: string | null;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  projectTypeKey: string | null;
  contractScope: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  isUrgent: boolean;
  /** `open` on the board; `closed`, `inProgress` or `completed` when a party reads it after (H5-1b-2). */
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
 */
export async function requestById(
  db: Queryer, id: string,
): Promise<RequestDetail | null> {
  const { rows } = await db.query(
    `SELECT r.id, r.slug, r.details, r.city_id, r.region_id, r.district_id,
            r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
            r.is_urgent, 'open' AS status, r.applications_count, r.views, r.published_at, r.specs,
            ${CHILDREN}
       FROM request_board r
      WHERE r.id = $1::uuid`, [id]);
  return rows.length === 0 ? null : detailFrom(db, rows[0]);
}

/**
 * A PROJECT OFF THE BOARD, FOR ITS PARTIES (H5-1b-2): its customer, and every contractor who filed
 * a quote on it, whatever became of the quote — the people «عروضي», «طلباتي» and a notice's tap
 * bring back to a project after it is closed, hired or finished. Nobody else: a project leaves the
 * page for everyone else when it leaves the board, and `pending` or `rejected` is never a party
 * read (the customer's own are D10's). The party is THIS predicate's to decide; the row policy
 * (`requests_board`) admits these statuses — AND, for anyone but the customer, only while the
 * customer's account is live: a deleted or suspended customer's project is no party's page, the
 * hired contractor's included, until the suspension's end is written down — by a moderator's lift
 * or the worker's sweep (0211), not at the moment its date passes, since the policy reads the
 * stored `owner_visible` (0309) (rev, H5-1b-2). That is how every read here hides a gone or
 * suspended account's content; the plan and the chat stay the working channels.
 *
 * THE DESCRIPTION IS GATED AS THE BOARD GATES IT (0305): a party is a contractor or the customer,
 * so `request_details_visible` answers yes for every party today — and it is still the function's
 * to answer, not this comment's: a party whose contractor profile is gone reads what the board
 * gives a stranger. No location, as on the board: a person's pin is not a product's.
 */
const PARTY = `r.deleted_at IS NULL AND r.status IN ('closed', 'inProgress', 'completed')
        AND (r.customer_id = app_account_id()
             OR EXISTS (SELECT 1 FROM applications a
                         WHERE a.request_id = r.id AND a.contractor_id = app_account_id()))`;

/** A party's address — the id, or the slug it carries now — for a project off the board. Never a legacy key. */
export async function resolvePartyRequest(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: MatchedBy } | null> {
  const byId = UUID.test(address);
  const { rows } = await db.query(
    `SELECT r.id, r.slug FROM requests r WHERE ${byId ? 'r.id = $1::uuid' : 'r.slug = $1'} AND ${PARTY}`, [address]);
  if (rows.length === 0) return null;
  const slug = rows[0].slug;
  return { id: String(rows[0].id), slug: slug === null || slug === undefined ? null : String(slug), matchedBy: byId ? 'id' : 'slug' };
}

/** D2's body for a party, off the board: the same fields as the board's page, and its state. */
export async function partyRequestById(
  db: Queryer, id: string,
): Promise<RequestDetail | null> {
  const { rows } = await db.query(
    `SELECT r.id, r.slug,
            CASE WHEN request_details_visible(r.customer_id) THEN r.details END AS details,
            r.city_id, r.region_id, r.district_id,
            r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
            r.is_urgent, r.status::text AS status, r.applications_count,
            COALESCE((SELECT v.views FROM content_view_counts v
                       WHERE v.target = 'request' AND v.content_id = r.id), 0) AS views,
            r.published_at,
            CASE WHEN request_details_visible(r.customer_id) THEN r.specs
                 ELSE request_specs_without_text(r.specs) END AS specs,
            ${CHILDREN}
       FROM requests r
      WHERE r.id = $1::uuid AND ${PARTY}`, [id]);
  return rows.length === 0 ? null : detailFrom(db, rows[0]);
}

/** One row of either read, as the page's shape — the specs narrowed to the project's catalogue. */
async function detailFrom(db: Queryer, r: Record<string, unknown>): Promise<RequestDetail> {
  const cat = await loadProjectCatalogue(db);
  const groups = await loadScopeGroups(db);
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
  const list = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x)) : [];

  return {
    id: String(r.id),
    slug: str(r.slug),
    details: str(r.details),
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    districtId: num(r.district_id),
    projectTypeKey: str(r.project_type_key),
    contractScope: str(r.contract_scope),
    budgetMin: num(r.budget_min),
    budgetMax: num(r.budget_max),
    isUrgent: r.is_urgent === true,
    status: String(r.status),
    applicationsCount: Number(r.applications_count ?? 0),
    views: Number(r.views ?? 0),
    publishedAt: iso(r.published_at),
    specs: filterRequestSpecs(cat, groups, str(r.project_type_key),
                              str(r.contract_scope), r.specs),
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
 * fixed list could be, and it stands between a `jsonb` column and this page — with,
 * for a caller who may not read the description, the view's own narrowing to the
 * declared non-text answers in front of it (0305).
 */
export const REQUEST_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: ['string', 'null'] },
    details: { type: ['string', 'null'] },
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
    specs: { type: 'object', additionalProperties: true },
    trades: { type: 'array', items: { type: 'integer' } },
    sitePhotos: { type: 'array', items: { type: 'string' } },
    inspirationPhotos: { type: 'array', items: { type: 'string' } },
  },
  required: ['id', 'details', 'status', 'publishedAt', 'specs', 'trades'],
} as const;
