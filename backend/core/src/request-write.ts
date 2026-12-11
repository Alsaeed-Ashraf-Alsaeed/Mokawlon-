// منصة مقاولون — a customer posts a project (D3), edits it (D4), and sees their own (D9/D10).
//
// The READ side is `requests.ts` and `request-detail.ts`. This module writes, and it is the
// first thing in the codebase that does: until now only the ETL ever made a `requests` row.
//
// It is the fourth write surface of this shape and the LEAST like the other three, in ways
// that are all deliberate and all enforced by the schema rather than by this file:
//
//   * NOBODY EDITS A PROJECT (0511; the owner, 23 Nov 2026). A project a moderator refused or took down on a report is REPLACED:
//     D4 creates a NEW pending project from the edited form and deletes the old one, in one transaction (`request_replace`),
//     and every other project — open, closed by hand, waiting for its first review — is refused `edit_locked`. `status` carries
//     NO UPDATE GRANT for the app role, so this module cannot change it however it is written: the lifecycle belongs
//     entirely to `request_review` (D21) and `request_complete` (D6), and a customer's own edit never moves one.
//   * THERE IS NO PUBLISH TRIGGER. `requests` has three triggers — touch, row arrival, slug —
//     and none of them guards status. A project is born `pending` by the column's DEFAULT,
//     and a moderator opens it.
//   * TWO GALLERIES, not one: `site` and `inspiration`, six each, ordinals restarting per
//     kind. That is why `request_photos_set` takes two arrays (0254).
//   * AND A DUPLICATE CHECK NOTHING ELSE HAS. See `createRequest`.

import type { Queryer } from './properties.ts';
import {
  filterRequestSpecs, loadProjectCatalogue, loadScopeGroups,
} from './request-detail.ts';
import { slugFor } from './auth.ts';
import { requireNafath } from './nafath.ts';
import { BadCursorError, afterNewest, cursorFor } from './cursor.ts';
import {
  photoList, keeps, uploadIdsOf, putJson, repeatsAPhoto, type DraftPhoto, type KeepRefusal,
} from './photo-list.ts';
export { BadCursorError };

/** A page of the owner's own list: its rows, and the cursor for the next page, null after the last. */
export interface Page<T> { items: T[]; nextCursor: string | null }

/** What a client may send. Anything else is the database's or a trigger's to decide. */
export interface RequestDraft {
  details: string;
  cityId?: number | null;
  districtId?: number | null;
  lat?: number | null;
  lng?: number | null;
  locationUrl?: string;
  projectTypeKey?: string | null;
  contractScope?: string | null;
  budgetMin?: number;
  budgetMax?: number;
  isUrgent?: boolean;
  specs?: Record<string, unknown>;
  /** At most five — `ordinal BETWEEN 1 AND 5` (0040). */
  tradeIds?: number[];
  /** Six each, and the two galleries are one save (0254). Each gallery is named exactly one way:
   *  its uploads, or (H4i, 0302) one ordered list of uploads and kept addresses. */
  siteUploadIds?: string[];
  inspirationUploadIds?: string[];
  sitePhotos?: DraftPhoto[];
  inspirationPhotos?: DraftPhoto[];
}

/** Both galleries as ordered lists, whichever way each was named. */
const galleries = (draft: RequestDraft): { site: DraftPhoto[]; inspiration: DraftPhoto[] } => ({
  site: photoList({ uploadIds: draft.siteUploadIds, photos: draft.sitePhotos }),
  inspiration: photoList({ uploadIds: draft.inspirationUploadIds, photos: draft.inspirationPhotos }),
});

export type Refusal =
  | 'unknown_city' | 'unknown_trade' | 'too_many_trades' | 'duplicate_trade' | 'trade_retired'
  | 'unknown_project_type' | 'project_type_retired' | 'unknown_scope' | 'budget_backwards'
  | 'unknown_photo' | 'too_many_photos' | 'duplicate_photo' | 'duplicate_request' | KeepRefusal;

export type CreateOutcome = { outcome: 'created'; id: string; slug: string } | { outcome: Refusal | 'not_a_customer' };
/** D4's answer: the NEW project's id and status (0511), or a refusal. `edit_locked` and `replace_limit` are 0511's. */
export type EditOutcome =
  | { outcome: 'replaced'; id: string; status: string }
  | { outcome: Refusal | 'unknown' | 'edit_hired' | 'edit_locked' | 'replace_limit' | 'not_a_customer' };

const SLUG_ATTEMPTS = 3;
const MAX_TRADES = 5;
/** The plan's D3 rule: same customer, same trades, and details this alike within a day. */
const DUPLICATE_SIMILARITY = 0.85;

interface Checked {
  cityId: number | null;
  regionId: number | null;
  tradeIds: number[];
  specs: Record<string, unknown>;
}

async function check(tx: Queryer, draft: RequestDraft): Promise<Checked | { refusal: Refusal }> {
  // A place is a city of the catalogue, a region's own entry included (the owner, 22 October 2026: it is
  // the region's seat, as both apps' pickers offer it), and a district of that city.
  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1', [draft.cityId]);
    if (!city) return { refusal: 'unknown_city' };
    cityId = draft.cityId; regionId = Number(city.region_id);
  }
  if (draft.districtId !== undefined && draft.districtId !== null) {
    if (cityId === null) return { refusal: 'unknown_city' };
    const { rows: [d] } = await tx.query(
      'SELECT 1 AS ok FROM districts WHERE id = $1 AND city_id = $2', [draft.districtId, cityId]);
    if (!d) return { refusal: 'unknown_city' };
  }

  if (draft.projectTypeKey) {
    const { rows: [t] } = await tx.query(
      'SELECT retired FROM project_types WHERE key = $1', [draft.projectTypeKey]);
    if (!t) return { refusal: 'unknown_project_type' };
    // A type the app no longer offers (0575, legal issue 19: «توفير عمالة»): kept for the projects that hold it, never asked
    // for again, by a create or an edit (an edit is a new project, 0511). The trigger under it says the same.
    if (t.retired === true) return { refusal: 'project_type_retired' };
  }
  if (draft.contractScope) {
    const { rows: [s] } = await tx.query(
      'SELECT 1 AS ok FROM project_scopes WHERE key = $1', [draft.contractScope]);
    if (!s) return { refusal: 'unknown_scope' };
  }

  // THE TRADES. A repeat is refused rather than collapsed — the composite primary key would
  // make it a 23505, and a client sending one trade twice meant to send it once. Same rule
  // and same reason as `ad-write.ts`, where the two doors were found disagreeing about it.
  const tradeIds = draft.tradeIds ?? [];
  if (new Set(tradeIds).size !== tradeIds.length) return { refusal: 'duplicate_trade' };
  if (tradeIds.length > MAX_TRADES) return { refusal: 'too_many_trades' };
  if (tradeIds.length > 0) {
    const { rows } = await tx.query(
      'SELECT id, retired FROM trades WHERE id = ANY($1::smallint[])', [tradeIds]);
    if (rows.length !== tradeIds.length) return { refusal: 'unknown_trade' };
    // A trade the app no longer offers (0575, legal issue 19: «عامل»), asked after `unknown_trade`, as the trigger is.
    if (rows.some((r) => r.retired === true)) return { refusal: 'trade_retired' };
  }

  // `requests_check1`: a maximum below a minimum, unless one of them is zero (which means
  // "not said"). Asked here so it is an answer with a name rather than a 23514.
  const lo = draft.budgetMin ?? 0, hi = draft.budgetMax ?? 0;
  if (lo > 0 && hi > 0 && hi < lo) return { refusal: 'budget_backwards' };

  const { site, inspiration } = galleries(draft);
  if (site.length > 6 || inspiration.length > 6) {
    return { refusal: 'too_many_photos' };
  }
  // One photograph in both galleries is a repeat too — the rule both project doors keep (0254, 0302).
  // BOTH DOORS REFUSE IT THEMSELVES, so this line changes no answer, over HTTP or in process — removing
  // it is an equivalent mutant, measured (H4i). It is here so the four boards ask the one question in
  // the one place, before anything is written; do not count it as tested by the answer it gives.
  if (repeatsAPhoto([...site, ...inspiration])) return { refusal: 'duplicate_photo' };

  // THE SPECS GO THROUGH THE READ SIDE'S OWN FILTER, the one the project page uses to decide
  // which keys this project type and contract scope may carry.
  // A WRITE DOOR for the create AND the edit, which both come through here: a fraction in a whole-number question is
  // refused by name (`SpecNotWhole`, answered 400 `spec_not_whole` by the API's error handler, before anything is written).
  const specs = filterRequestSpecs(
    await loadProjectCatalogue(tx), await loadScopeGroups(tx),
    draft.projectTypeKey ?? null, draft.contractScope ?? null, draft.specs ?? {}, { wholeIntegers: true });
  return { cityId, regionId, tradeIds, specs };
}

const values = (draft: RequestDraft, c: Checked): unknown[] => [
  draft.details, c.cityId, c.regionId, draft.districtId ?? null,
  draft.lat ?? null, draft.lng ?? null, draft.locationUrl ?? '',
  draft.projectTypeKey ?? null, draft.contractScope ?? null,
  draft.budgetMin ?? 0, draft.budgetMax ?? 0, draft.isUrgent ?? false,
  JSON.stringify(c.specs),
];

/** The trades, replaced wholesale — the same rule the pictures follow. */
async function setTrades(tx: Queryer, id: string, tradeIds: number[]): Promise<void> {
  await tx.query('DELETE FROM request_trades WHERE request_id = $1', [id]);
  if (tradeIds.length === 0) return;
  await tx.query(
    `INSERT INTO request_trades (request_id, trade_id, ordinal)
     SELECT $1, t.id, t.n::smallint FROM unnest($2::smallint[]) WITH ORDINALITY AS t(id, n)`,
    [id, tradeIds]);
}

/**
 * Both galleries, through the door: `request_photos_set` (0254) for uploads alone, and
 * `request_photos_put` (0302) when EITHER gallery keeps a migrated photograph's address — one
 * door for both, because they are one save. Returns the refusal, or null when they are set.
 */
async function setPhotos(tx: Queryer, id: string, draft: RequestDraft): Promise<Refusal | null> {
  const { site, inspiration } = galleries(draft);
  const { rows: [set] } = keeps(site) || keeps(inspiration)
    ? await tx.query('SELECT outcome, photos FROM request_photos_put($1, $2::jsonb, $3::jsonb)',
      [id, putJson(site), putJson(inspiration)])
    : await tx.query('SELECT outcome, photos FROM request_photos_set($1, $2::uuid[], $3::uuid[])',
      [id, uploadIdsOf(site), uploadIdsOf(inspiration)]);
  switch (set?.outcome) {
    case 'set': return null;
    case 'unknown_photo': return 'unknown_photo';
    case 'too_many_photos': return 'too_many_photos';
    case 'duplicate_photo': return 'duplicate_photo';
    // Only `request_photos_put` answers these (see `property-write.ts`).
    case 'photo_gone': return 'photo_gone';
    case 'photo_has_upload': return 'photo_has_upload';
    // Not reachable through either route — the project was made or read by this same
    // transaction — but handled, because the door may answer it.
    case 'unknown': return 'unknown_photo';
    default: throw new Error(`the project photo door answered '${String(set?.outcome)}'`);
  }
}

/**
 * D3. One transaction: the row, its trades, then both galleries.
 *
 * THE DUPLICATE CHECK IS THE THING NO OTHER BOARD HAS. A customer who taps «post» twice, or
 * re-describes the same job an hour later, floods every matching contractor's inbox — the
 * fan-out on approval reaches every contractor (D21, 0392). So a project is refused when the SAME
 * customer already has one, posted within a day, asking for the SAME set of trades, whose
 * details read the same: `similarity(...) > 0.85`, which is `pg_trgm` over the raw text.
 *
 * Three deliberate narrowings, because a duplicate check that is too eager blocks legitimate
 * work — a customer really may want two bathrooms done by the same trades in one afternoon:
 *   * the window is 24 hours, not for ever;
 *   * the trade sets must match exactly, so «plumbing» and «plumbing + tiling» are different
 *     projects however similar the words;
 *   * withdrawn projects are excluded, so deleting one and reposting is always allowed.
 */
export async function createRequest(
  tx: Queryer, draft: RequestDraft, mint: () => string = () => crypto.randomUUID(),
): Promise<CreateOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  // A CONTRACTOR'S ACCOUNT POSTS NO REQUEST (NOT-A-CUSTOMER, owner 6 Nov; 0369 is the floor under this). Asked first,
  // before anything else is read or written: a contractor is an account with a contractor profile, as /me reads it.
  const { rows: [who] } = await tx.query(
    'SELECT EXISTS (SELECT 1 FROM contractor_profiles WHERE account_id = app_account_id()) AS contractor');
  if (who?.contractor === true) return { outcome: 'not_a_customer' };
  const c = await check(tx, draft);
  if ('refusal' in c) return { outcome: c.refusal };

  const { rows: [dupe] } = await tx.query(
    `SELECT r.id FROM requests r
      WHERE r.customer_id = app_account_id()
        AND r.deleted_at IS NULL
        AND r.posted_at > now() - interval '24 hours'
        AND similarity(r.details, $1) > $2
        AND coalesce((SELECT array_agg(t.trade_id ORDER BY t.trade_id)
                        FROM request_trades t WHERE t.request_id = r.id), '{}')
            = coalesce($3::smallint[], '{}')
      LIMIT 1`,
    [draft.details, DUPLICATE_SIMILARITY, [...c.tradeIds].sort((a, b) => a - b)]);
  if (dupe) return { outcome: 'duplicate_request' };

  // THE ADDRESS IS MINTED FROM THE FIRST TRADE AND THE PLACE, NEVER FROM THE WORDS (rev, H5-0a
  // F1). It was `slugFor(draft.details, …)` — the brief's opening five words — so the one field
  // 0305 then withheld from visitors and search engines was in every address: on the card's link,
  // the page's canonical, and the sitemap a crawler reads. The description is public since 0316,
  // and the rule stays: an address made of whatever was typed changes when the text is edited and
  // can spell out a phone number, where a trade and a place cannot. The ETL mints the same way (`[firstTrade, place]`,
  // load/requests.mjs), and the edit door never re-mints, so what an address says is what the
  // project was filed under — «سباك الرياض», never «اتصل على …».
  const { rows: [named] } = await tx.query(
    `SELECT (SELECT label FROM trades WHERE id = $1) AS trade,
            (SELECT name_ar FROM cities WHERE id = $2) AS city`,
    [c.tradeIds[0] ?? null, c.cityId]);
  const addressWords = [named?.trade, named?.city]
    .filter((w): w is string => typeof w === 'string' && w !== '').join(' ') || 'مشروع';

  // EVERYTHING FROM HERE IS ONE UNIT.
  await tx.query('SAVEPOINT request_write');
  let made: { id: string; slug: string } | null = null;
  for (let attempt = 1; made === null; attempt++) {
    await tx.query('SAVEPOINT request_address');
    try {
      const slug = slugFor(addressWords, mint());
      const { rows: [row] } = await tx.query(
        `INSERT INTO requests (customer_id, slug, details, city_id, region_id, district_id,
                               location, location_url, project_type_key, contract_scope,
                               budget_min, budget_max, is_urgent, specs)
         VALUES (app_account_id(), $1, $2, $3, $4, $5,
                 CASE WHEN $6::float8 IS NULL OR $7::float8 IS NULL THEN NULL
                      ELSE point($7::float8, $6::float8) END,
                 $8, $9, $10, $11, $12, $13, $14)
         RETURNING id, slug`,
        [slug, ...values(draft, c)]);
      made = { id: String(row.id), slug: String(row.slug) };
      await tx.query('RELEASE SAVEPOINT request_address');
    } catch (err) {
      await tx.query('ROLLBACK TO SAVEPOINT request_address');
      const message = err instanceof Error ? err.message : '';
      const taken = /requests_slug_key|legacy_slugs_reserved/.test(message);
      if (attempt >= SLUG_ATTEMPTS || !taken) throw err;
    }
  }

  await setTrades(tx, made.id, c.tradeIds);
  if (galleries(draft).site.length > 0 || galleries(draft).inspiration.length > 0) {
    const refusal = await setPhotos(tx, made.id, draft);
    if (refusal) {
      await tx.query('ROLLBACK TO SAVEPOINT request_write');
      return { outcome: refusal };
    }
  }
  await tx.query('RELEASE SAVEPOINT request_write');
  return { outcome: 'created', ...made };
}

/**
 * D4. «عدّل وأعد الإرسال»: a project a moderator refused or took down is REPLACED by a new one (0511; the owner, 23 Nov 2026,
 * first-hand: «a user can't edit a project unless a moderator took it down … you will creae a fresh new project and delete the
 * only one»). The answer is the NEW project's id and its status, `pending`: the old id is deleted and answers 404 from here on.
 *
 * NOBODY ELSE EDITS ANYTHING. A project that is open, closed by hand, or waiting for its first review is refused `edit_locked`
 * before any write, and tells nobody; one hired (in progress, completed, or cancelled) is `edit_hired`, asked first so it keeps
 * its own sentence; not yours and not there are one answer, `unknown`. (0532: the three are `request_replace_refusal`'s, the one place the
 * order lives; a project a moderator's takedown cancelled is replaceable unless its hire was cancelled with it.) The refusal is asked here by a read with no lock, so a
 * locked project never reads the catalogue, and asked AGAIN by `request_replace` under the old project's lock, which is the one
 * that counts (a moderator's put-back and this call take the same row, and the first commit wins).
 *
 * THE DOOR IS ONE DEFINER, and atomic by itself: lock the old, meter, insert the new, trades, photographs, tell and end the
 * old project's offers, delete the old (0511 2). It answers `already_replaced` with the first call's id when the project has a
 * successor, so a double tap or a retry after a timeout is one new project and the same answer (200, the new id).
 *
 * WHAT STAYS HERE: `requireNafath` (0498) first, `check()` (every catalogue refusal by name), the address (minted from the first
 * trade and the place as createRequest does, and tried again when taken), and the contractor-account refusal that a trigger
 * (0369) would otherwise raise. The photographs reach the definer as D4 always sent them, one ordered list per gallery, an upload
 * or a kept address each (H4i); the definer copies the kept migrated addresses across before the existing door lays the lists.
 *
 * `request_resubmit` and `request_edit_tells_applicants` have no caller any more: nothing moves a refused project back in place,
 * and a quote needs an open project, so an edit has nobody to tell (a test pins that no source here calls either).
 */
export async function editRequest(
  tx: Queryer, id: string, draft: RequestDraft, mint: () => string = () => crypto.randomUUID(),
): Promise<EditOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);

  // THE PROJECT AS ITS CUSTOMER READS IT, a deleted one included (a takedown is one), and its successor if it has one. No lock:
  // `request_replace` asks it all again under the row's lock.
  const { rows: [now] } = await tx.query(
    `SELECT request_replace_refusal(r.id) AS refusal, s.id AS successor, s.status::text AS successor_status
       FROM requests r LEFT JOIN requests s ON s.replaces = r.id
      WHERE r.id = $1 AND r.customer_id = app_account_id()`,
    [id]);
  if (!now) return { outcome: 'unknown' };
  // Replaced already: the first call's answer again, whatever else is true of the old project now.
  if (now.successor) return { outcome: 'replaced', id: String(now.successor), status: String(now.successor_status) };
  // 0532: THE REST IS `request_replace_refusal`'S, the one place the order lives (deleted by its owner with no takedown standing is `unknown`; hired, or cancelled after a hire, is
  // `edit_hired`; a project nobody took down or refused is `edit_locked`). `already_replaced` is the successor above and cannot reach here (one statement, one snapshot).
  if (now.refusal === 'unknown' || now.refusal === 'edit_hired' || now.refusal === 'edit_locked') return { outcome: now.refusal };

  const c = await check(tx, draft);
  if ('refusal' in c) return { outcome: c.refusal };
  // A CONTRACTOR'S ACCOUNT POSTS NO PROJECT, and the replacement is a post (0369): asked before the door, as createRequest asks it.
  const { rows: [who] } = await tx.query(
    'SELECT EXISTS (SELECT 1 FROM contractor_profiles WHERE account_id = app_account_id()) AS contractor');
  if (who?.contractor === true) return { outcome: 'not_a_customer' };

  // The address, as createRequest mints it (the first trade and the place, never the words), and the same retry when it is taken.
  const { rows: [named] } = await tx.query(
    `SELECT (SELECT label FROM trades WHERE id = $1) AS trade,
            (SELECT name_ar FROM cities WHERE id = $2) AS city`,
    [c.tradeIds[0] ?? null, c.cityId]);
  const addressWords = [named?.trade, named?.city]
    .filter((w): w is string => typeof w === 'string' && w !== '').join(' ') || 'مشروع';
  const { site, inspiration } = galleries(draft);
  const body = {
    details: draft.details, cityId: c.cityId, regionId: c.regionId, districtId: draft.districtId ?? null,
    lat: draft.lat ?? null, lng: draft.lng ?? null, locationUrl: draft.locationUrl ?? '',
    projectTypeKey: draft.projectTypeKey ?? null, contractScope: draft.contractScope ?? null,
    budgetMin: draft.budgetMin ?? 0, budgetMax: draft.budgetMax ?? 0, isUrgent: draft.isUrgent ?? false, specs: c.specs,
  };

  for (let attempt = 1; ; attempt++) {
    await tx.query('SAVEPOINT request_replace_address');
    try {
      const { rows: [r] } = await tx.query(
        `SELECT outcome, new_id FROM request_replace($1, $2, $3::jsonb, $4::smallint[], $5::jsonb, $6::jsonb)`,
        [id, slugFor(addressWords, mint()), JSON.stringify(body), c.tradeIds, putJson(site), putJson(inspiration)]);
      await tx.query('RELEASE SAVEPOINT request_replace_address');
      switch (r?.outcome) {
        case 'replaced': return { outcome: 'replaced', id: String(r.new_id), status: 'pending' };
        case 'already_replaced': {
          // The first call's row, read as it stands: it may have been approved since.
          const { rows: [s] } = await tx.query('SELECT status::text AS status FROM requests WHERE id = $1', [r.new_id]);
          return { outcome: 'replaced', id: String(r.new_id), status: String(s?.status ?? 'pending') };
        }
        case 'unknown': case 'edit_hired': case 'edit_locked': case 'replace_limit': case 'duplicate_request':
        case 'unknown_photo': case 'too_many_photos': case 'duplicate_photo': case 'photo_gone': case 'photo_has_upload':
          return { outcome: r.outcome };
        default: throw new Error(`request_replace answered '${String(r?.outcome)}'`);
      }
    } catch (err) {
      await tx.query('ROLLBACK TO SAVEPOINT request_replace_address');
      const e = err as { message?: string; constraint?: string } | null;
      if (e?.constraint === 'not_a_customer') return { outcome: 'not_a_customer' };
      const taken = /requests_slug_key|legacy_slugs_reserved/.test(e?.message ?? '');
      if (attempt >= SLUG_ATTEMPTS || !taken) throw err;
    }
  }
}

/// A photograph beside the upload behind it (H4g-1): D4 replaces both galleries, so the edit form
/// needs both. `uploadId` null is one the migration carried over as an address, which an edit keeps
/// as `{keep: url}` in its gallery's ordered list (H4i, 0302) — the shape H4a, H4e-1 and H4f-1 set.
export interface MyRequestPhoto { uploadId: string | null; url: string }
export interface MyRequest {
  id: string;
  slug: string;
  details: string;
  status: string;
  reviewNote: string;
  cityId: number | null;
  districtId: number | null;
  projectTypeKey: string | null;
  contractScope: string | null;
  budgetMin: number;
  budgetMax: number;
  isUrgent: boolean;
  applicationsCount: number;
  /** VIEW-COUNTS: D8's counter (`content_view_counts`, as the boards read it, 0340), 0 when nobody has counted one. */
  views: number;
  tradeIds: number[];
  sitePhotos: MyRequestPhoto[];
  inspirationPhotos: MyRequestPhoto[];
  /// The rest of what D4 takes (H4g-1b): the edit REPLACES the row, so a form built from a
  /// detail missing any of these would save a wipe of it. `specs` as STORED, after the read
  /// side's own filter; `lat`/`lng` null when no pin was set.
  locationUrl: string;
  lat: number | null;
  lng: number | null;
  specs: Record<string, unknown>;
  postedAt: string;
  publishedAt: string | null;
  completedAt: string | null;
  /** «إلغاء المشروع» (0390; owner, 9 Nov, item 14): when the customer cancelled this hired project, null otherwise. Its
   *  status is then `closed`, which every reader handles; this says why, so the customer's own views say «ملغى» and
   *  offer no reopen (request_set_open refuses it). The customer's own reads carry it, and so does D2, to the project's
   *  parties alone (the customer, and the contractor whose hire this cancel ended); a stranger's page says «مغلق». */
  cancelledAt: string | null;
  /** TAKEDOWN-RO (0384): hidden by a report's takedown — kept in its owner's list, read-only («أُخفي بعد مراجعة بلاغ»).
   *  Only the list reads it; the one-row read takes no hidden row, so there it is always false. */
  takenDown: boolean;
  /** 0532 (MOD-CANCEL; the owner, 30 Nov 2026): a MODERATOR'S takedown CANCELLED this project (`cancelled_by_moderator_at`): it is `closed` with a `cancelledAt` and hidden, so a client draws «ملغي» and not «أُخفي بعد مراجعة بلاغ».
   *  False for every project the customer cancelled and for every one a takedown only hid. Every row of D9 and D10 carries it. */
  cancelledByModerator: boolean;
  /** 0532: the customer may REPLACE this project (D4, «عدّل وأعد الإرسال») — `request_replace_refusal(id) IS NULL`, the one answer `request_replace` and `editRequest` give too. Asked only of a row that is hidden or `rejected` (every other row is `edit_locked` or `edit_hired`
   *  by construction, so it is false without the call). The app asks it only for a CANCELLED row (a client before this field reads it as false and keeps today's button on every other). */
  replaceable: boolean;
  /** 0318's stored first name of the customer, the one the boards and D2 show everyone else (W8-3; pathwalk, 9 Dec 2026): the customer's own
   *  page headed its poster row with the trades, because this read carried no name. The stored column, not the account's name: it is what a
   *  contractor reads, and its triggers keep it current through a rename. '' when the name gives none. */
  posterFirstName: string;
}

/** The app role cannot SELECT `legacy_key`, `legacy_date_text` or `location_raw` (0040). */
const MY_COLUMNS = `r.id, r.slug, r.details, r.status::text AS status, r.review_note,
        r.city_id, r.district_id, r.project_type_key, r.contract_scope, r.budget_min,
        r.budget_max, r.is_urgent, r.applications_count, r.poster_first_name,
        COALESCE((SELECT v.views FROM content_view_counts v WHERE v.target = 'request' AND v.content_id = r.id), 0) AS views,
        r.posted_at, r.published_at,
        r.completed_at, r.cancelled_at, r.cancelled_by_moderator_at IS NOT NULL AS cancelled_by_moderator,
        CASE WHEN r.deleted_at IS NOT NULL OR r.status = 'rejected' THEN request_replace_refusal(r.id) IS NULL ELSE false END AS replaceable,
        r.location_url, r.specs, (r.location)[0] AS lng, (r.location)[1] AS lat,
        coalesce((SELECT array_agg(t.trade_id ORDER BY t.ordinal)
                    FROM request_trades t WHERE t.request_id = r.id), '{}') AS trade_ids,
        coalesce((SELECT json_agg(json_build_object('uploadId', p.upload_id, 'url', p.url) ORDER BY p.ordinal)
                    FROM request_photos p WHERE p.request_id = r.id AND p.kind = 'site'), '[]'::json) AS site_photos,
        coalesce((SELECT json_agg(json_build_object('uploadId', p.upload_id, 'url', p.url) ORDER BY p.ordinal)
                    FROM request_photos p WHERE p.request_id = r.id AND p.kind = 'inspiration'), '[]'::json) AS inspiration_photos`;

const photosOf = (v: unknown): MyRequestPhoto[] =>
  ((v as { uploadId: string | null; url: string }[] | null) ?? [])
    .map((p) => ({ uploadId: p.uploadId === null ? null : String(p.uploadId), url: String(p.url) }));

const myRequest = (r: Record<string, unknown>): MyRequest => ({
  id: String(r.id),
  slug: String(r.slug),
  details: String(r.details ?? ''),
  status: String(r.status),
  reviewNote: String(r.review_note ?? ''),
  cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
  districtId: r.district_id === null || r.district_id === undefined ? null : Number(r.district_id),
  projectTypeKey: r.project_type_key === null || r.project_type_key === undefined
    ? null : String(r.project_type_key),
  contractScope: r.contract_scope === null || r.contract_scope === undefined
    ? null : String(r.contract_scope),
  budgetMin: Number(r.budget_min ?? 0),
  budgetMax: Number(r.budget_max ?? 0),
  isUrgent: r.is_urgent === true,
  applicationsCount: Number(r.applications_count ?? 0),
  views: Number(r.views ?? 0),
  tradeIds: ((r.trade_ids as number[] | null) ?? []).map(Number),
  sitePhotos: photosOf(r.site_photos),
  inspirationPhotos: photosOf(r.inspiration_photos),
  locationUrl: String(r.location_url ?? ''),
  lat: r.lat === null || r.lat === undefined ? null : Number(r.lat),
  lng: r.lng === null || r.lng === undefined ? null : Number(r.lng),
  specs: (r.specs as Record<string, unknown> | null) ?? {},
  postedAt: new Date(r.posted_at as string).toISOString(),
  publishedAt: r.published_at === null || r.published_at === undefined
    ? null : new Date(r.published_at as string).toISOString(),
  completedAt: r.completed_at === null || r.completed_at === undefined
    ? null : new Date(r.completed_at as string).toISOString(),
  cancelledAt: r.cancelled_at === null || r.cancelled_at === undefined
    ? null : new Date(r.cancelled_at as string).toISOString(),
  takenDown: r.taken_down === true,
  cancelledByModerator: r.cancelled_by_moderator === true,
  replaceable: r.replaceable === true,
  posterFirstName: String(r.poster_first_name ?? ''),
});

/**
 * D9. The customer's own projects, in whatever state each is in — including the ones no board
 * shows: `pending` while a moderator looks, and `rejected` with the note that says why.
 *
 * PAGED (MINE-CURSOR): fifty at most to a page, newest first, and the next page by cursor.ts's keyset cursor on
 * `(posted_at, id)` (afterNewest), minted from the stored key (`sort_key`). Rows past the fiftieth were reachable
 * nowhere, on either front end.
 *
 * The status, when asked, filters the same order, so a cursor names no status: one taken under one filter resumes
 * at the same place under another.
 */
export async function myRequests(
  tx: Queryer, opts: { status?: string; cursor?: string | null; limit?: number } = {},
): Promise<Page<MyRequest>> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 50);
  const after = afterNewest(opts.cursor, 'D9');
  const { rows } = await tx.query(
    `SELECT ${MY_COLUMNS}, r.deleted_at IS NOT NULL AS taken_down, r.posted_at::text AS sort_key FROM requests r
      WHERE r.customer_id = app_account_id()
        AND (r.deleted_at IS NULL
             -- A takedown that stands stays in the list, read-only (0384), except one its customer REPLACED (0511): the
             -- replacement is in the list, and the old row is deleted for good. One probe of requests_replaces_key, only
             -- for a row a takedown hid.
             OR (my_content_taken_down('askedService', r.id, r.deleted_at)
                 AND NOT EXISTS (SELECT 1 FROM requests n WHERE n.replaces = r.id)))
        AND ($1::request_status IS NULL OR r.status = $1::request_status)
        AND ($3::uuid IS NULL OR (r.posted_at, r.id) < ($4::timestamptz, $3::uuid))
      ORDER BY r.posted_at DESC, r.id DESC
      LIMIT $2`,
    [opts.status ?? null, limit + 1, after?.id ?? null, after?.key ?? null]);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { items: page.map(myRequest), nextCursor: rows.length > limit && last ? cursorFor(last, 'D9') : null };
}

/** D10's one row: the list's, and the chat the project's close is asked in. */
export interface MyRequestDetail extends MyRequest {
  /** A-a (the owner, 19 Nov 2026, first-hand: «A-a»: «تم إنجاز المشروع» sends the close request the contractor accepts): the
   *  pair's chat about this project for its hire not cancelled, the one its close is asked in (0481's project_close_ask, by
   *  `engagement_chat`'s rule); null before a hire, once it is cancelled, and for a hire whose two people have no chat about it
   *  (approving a quote opens one, 0259, so only a hire made where none opened lacks it). D10's alone: the list does not carry it. */
  hireChatId: string | null;
}

/**
 * The hire's chat, as the caller reads it (row security: the customer is a party to both rows). WRITTEN TWICE: `engagement_chat`
 * (0481, revoked from the app) is this rule in SQL, which project_ask_tell writes the close's card by; the milestones test holds
 * the two to one fixture. One probe of `engagements_one_live` (the one hire not cancelled), then one of
 * `conversations_pair_advert` by all four of its columns.
 */
const HIRE_CHAT = `(SELECT c.id FROM engagements e
                      JOIN conversations c ON c.advert_kind = 'request' AND c.advert_id = e.request_id
                                          AND c.party_low = least(e.customer_id, e.contractor_id)
                                          AND c.party_high = greatest(e.customer_id, e.contractor_id)
                     WHERE e.request_id = r.id AND e.cancelled_at IS NULL) AS hire_chat_id`;

/** D10. One of them, by id. `null` is "not yours or not there" — one answer. A project a report's takedown hid is not read here:
 *  [myRequestOrTakedownById] reads it, for the one door that replaces it (the website's pages that stand in this statement by its text
 *  — the offers and the plan — never need a hidden project). */
export async function myRequestById(tx: Queryer, id: string): Promise<MyRequestDetail | null> {
  const { rows: [row] } = await tx.query(
    `SELECT ${MY_COLUMNS}, ${HIRE_CHAT} FROM requests r
      WHERE r.id = $1 AND r.customer_id = app_account_id() AND r.deleted_at IS NULL`, [id]);
  return row ? { ...myRequest(row), hireChatId: row.hire_chat_id === null || row.hire_chat_id === undefined ? null : String(row.hire_chat_id) } : null;
}

/**
 * D10's route, and the edit form's read (0511, M14). [myRequestById]'s answer, and ALSO one hidden by a report's takedown that still
 * stands: its customer may replace it, and the form opens prefilled from this read, so it answers its owner with `takenDown: true`
 * (the list says the same, 0384). One its customer REPLACED is not read: it answers null, and [replacementOf] says where it went.
 */
export async function myRequestOrTakedownById(tx: Queryer, id: string): Promise<MyRequestDetail | null> {
  const { rows: [row] } = await tx.query(
    `SELECT ${MY_COLUMNS}, r.deleted_at IS NOT NULL AS taken_down, ${HIRE_CHAT} FROM requests r
      WHERE r.id = $1 AND r.customer_id = app_account_id()
        AND (r.deleted_at IS NULL
             OR (my_content_taken_down('askedService', r.id, r.deleted_at)
                 AND NOT EXISTS (SELECT 1 FROM requests n WHERE n.replaces = r.id)))`, [id]);
  return row ? { ...myRequest(row), hireChatId: row.hire_chat_id === null || row.hire_chat_id === undefined ? null : String(row.hire_chat_id) } : null;
}

/**
 * Where a REPLACED project went (0511, LOW-7): the id of the customer's own live replacement of [id] — the last of a chain when
 * the replacement was itself replaced — or null. OWNER-ONLY: both rows must be the caller's, so a stranger learns nothing and a
 * contractor's old link stays a plain 404. Asked only by D10's route, after its read answered null: one more key read on a miss.
 */
export async function replacementOf(tx: Queryer, id: string): Promise<string | null> {
  const { rows: [row] } = await tx.query(
    `WITH RECURSIVE chain(id, depth) AS (
       SELECT n.id, 1 FROM requests n JOIN requests o ON o.id = n.replaces
        WHERE o.id = $1 AND o.customer_id = app_account_id() AND n.customer_id = app_account_id()
       UNION ALL
       SELECT n.id, c.depth + 1 FROM chain c JOIN requests n ON n.replaces = c.id
        WHERE c.depth < 10 AND n.customer_id = app_account_id())
     SELECT c.id FROM chain c JOIN requests r ON r.id = c.id AND r.deleted_at IS NULL
      ORDER BY c.depth DESC LIMIT 1`, [id]);
  return row ? String(row.id) : null;
}

// ---------------------------------------------------------------------------------------
// D6/D7 — the customer ends their project (batch 29)

export type CompleteOutcome = { outcome: 'completed' }
  | { outcome: 'unknown' | 'not_in_progress' | 'close_by_both' };

/**
 * D6. «تم إنجاز المشروع» — the customer says the work is done.
 *
 * EVERY REFUSAL IS MATCHED ON A NAME, not on its words. `request_complete` raises rather than
 * returning an outcome (0256 kept its signature deliberately), the API maps no PostgreSQL
 * error codes at all, so an unhandled raise here would be a 500 — and matching the English
 * would be a denylist over spellings. 0256 gives each refusal a `CONSTRAINT`, the way 0250
 * named the licence rule.
 *
 * WHILE THE CONTRACTOR CAN ANSWER, THE CUSTOMER DOES NOT FINISH ALONE (0491; A-a, the owner, 19 Nov 2026): the door
 * refuses `request_close_by_both`, and the project closes when both agree — the close request in the hire's chat
 * (0481). It finishes alone only once the contractor has left or is suspended.
 *
 * THE PAYMENT PLAN'S TWO REFUSALS ARE GONE (0544; the owner, 27 Nov 2026: «the payemnt plan remove it»).
 * `request_plan_unpaid` and `request_plan_unaccepted` were other sessions' findings (`mokawlon-e6`, `mokawlon-2f`)
 * while a plan could hold the money; the plan is retired, its kept rows hold up nothing, and the door raises
 * neither name any more. Three refusals are left, each matched below.
 */
export async function completeRequest(
  tx: Queryer, id: string, title?: string | null,
): Promise<CompleteOutcome> {
  await tx.query('SAVEPOINT request_finish');
  try {
    await tx.query('SELECT request_complete($1, $2)', [id, title ?? null]);
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT request_finish');
    const e = err as { code?: string; constraint?: string } | null;
    switch (e?.constraint) {
      // ONE ANSWER for "not yours" and "no such project" — 0256 collapsed them, so this
      // cannot be used to learn which ids are real.
      case 'request_is_yours': return { outcome: 'unknown' };
      case 'request_in_progress': return { outcome: 'not_in_progress' };
      case 'request_close_by_both': return { outcome: 'close_by_both' };
      default: throw err;
    }
  }
  // THE HIRE IS TOLD BY THE DOOR (0300) — after the completion, in this transaction. Firebase's
  // phone wrote `projectCompleted` to the contractor; the API's cannot. Outside the switch above
  // on purpose: that switch is a claim about the SET of refusals `request_complete` makes, pinned
  // by the closed-set test, and this door's refusals are unreachable here — the project was just
  // completed, and it is the caller's. One that fired anyway is a 500, and the transaction, the
  // completion with it, rolls back: nobody is credited without being told.
  await tx.query('SELECT request_complete_tells_contractor($1)', [id]);
  await tx.query('RELEASE SAVEPOINT request_finish');
  return { outcome: 'completed' };
}

/** D7. Off the board for good, and both galleries let go with it (0256). A hired project is not (0390; owner, 9 Nov,
 *  item 16): `hired` until the customer cancels it, and nothing is written or told. */
export async function withdrawRequest(tx: Queryer, id: string): Promise<'withdrawn' | 'unknown' | 'hired'> {
  await tx.query('SAVEPOINT request_withdraw');
  // THE APPLICANTS ARE TOLD FIRST (0300). The door tells the people with a stake in a LIVE
  // project of the caller's, and after the withdrawal there is none — the phone read them before
  // its delete for the same reason (`_applicantsOrEmpty`). Its refusal IS the withdrawal's answer:
  // not yours, not there and already withdrawn are one `unknown`, so a second DELETE is still a
  // 404 and tells nobody twice.
  try {
    await tx.query('SELECT request_withdraw_tells_applicants($1)', [id]);
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT request_withdraw');
    if ((err as { constraint?: string } | null)?.constraint === 'request_is_yours') return 'unknown';
    throw err;
  }
  const { rows: [r] } = await tx.query('SELECT request_withdraw($1) AS outcome', [id]);
  if (r?.outcome === 'withdrawn') {
    await tx.query('RELEASE SAVEPOINT request_withdraw');
    return 'withdrawn';
  }
  // A withdrawal that refused must not leave its notices standing beside a project that is still on the board: the
  // applicants were told first, and that is undone here. `hired` (0390) is the one refusal that reaches this: a project
  // under way is cancelled before it is deleted. `unknown` is unreachable — the row is locked, live and the caller's.
  await tx.query('ROLLBACK TO SAVEPOINT request_withdraw');
  if (r?.outcome === 'hired') return 'hired';
  if (r?.outcome === 'unknown') return 'unknown';
  throw new Error(`request_withdraw answered '${String(r?.outcome)}'`);
}

export type CancelOutcome = { outcome: 'cancelled'; told: number } | { outcome: 'unknown' | 'not_cancellable' };

/**
 * «إلغاء المشروع» (0390; owner, 9 Nov, items 14 and 16): the CUSTOMER ends their hired project, whatever state its work is
 * in. Every live hire on it is cancelled, so both sides may rate (0389's ENDED); the project closes, for good; each hired
 * contractor is told by the door, in the server's copy. The contractor has no such door: the owner's "the user side
 * only". "Not yours" and "not there" are ONE answer; anything but `inProgress` is `not_cancellable` — a second cancel
 * among them, since the first one closed it.
 */
export async function cancelRequest(tx: Queryer, id: string): Promise<CancelOutcome> {
  await tx.query('SAVEPOINT request_cancel');
  try {
    const { rows: [r] } = await tx.query('SELECT request_cancel($1) AS told', [id]);
    await tx.query('RELEASE SAVEPOINT request_cancel');
    return { outcome: 'cancelled', told: Number(r.told) };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT request_cancel');
    switch ((err as { constraint?: string } | null)?.constraint) {
      case 'request_is_yours': return { outcome: 'unknown' };
      case 'request_cancellable': return { outcome: 'not_cancellable' };
      default: throw err;
    }
  }
}

export type OpenOutcome = { outcome: 'set'; status: string }
  | { outcome: 'unknown' | 'not_toggleable' | 'too_many_flips' | 'cancelled' };

/**
 * D5. The customer closes their open project, or reopens a closed one — nothing else:
 * `inProgress` is the decision's, `completed` is D6's, `pending`/`rejected` the moderator's.
 * The applicants with a stake are told by the door (0264). "Not yours" and "not there" are
 * ONE answer.
 */
export async function setRequestOpen(tx: Queryer, id: string, open: boolean): Promise<OpenOutcome> {
  // 0498: a reopen puts the project back before the public, so it asks for Nafath first; closing it never does.
  if (open) await requireNafath(tx);
  await tx.query('SAVEPOINT request_open');
  try {
    const { rows: [r] } = await tx.query('SELECT request_set_open($1, $2) AS status', [id, open]);
    await tx.query('RELEASE SAVEPOINT request_open');
    return { outcome: 'set', status: String(r.status) };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT request_open');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'request_is_yours': return { outcome: 'unknown' };
      case 'request_toggleable': return { outcome: 'not_toggleable' };
      // A cancelled project stays closed (0390): asked before the flip budget, so a spent budget does not answer for it.
      case 'request_cancelled': return { outcome: 'cancelled' };
      // The flip budget (0301): four an hour, twelve a day per project — a flip that happens is
      // always told, so the flips are what is bounded.
      case 'toggle_limit': return { outcome: 'too_many_flips' };
      default: throw err;
    }
  }
}

export type InviteOutcome = 'invited' | 'already' | 'unknown_request' | 'not_open' | 'self' | 'unknown_contractor' | 'too_many'
  | 'quote_refused' | 'quote_withdrawn'
  // 0526 (the block batch): a block between the two takes no invitation, each side its own name for the sheet to say: the customer blocked the contractor (`invitation_blocked`), the contractor blocked the customer
  // (`invitation_blocked_them`); an offer the customer's block ENDED stays closed when the block is lifted (`invitation_quote_blocked`, S9). The route says each as it is, 409 `conflict`; never `quote_blocked` (S21: the contractor's sentence).
  | 'invitation_blocked' | 'invitation_blocked_them' | 'invitation_quote_blocked';

/**
 * W-8i. The customer invites a named contractor to quote on their open project: «دعوة لتقديم عرض» in the
 * contractor's inbox, the server's copy, once per project and contractor for ever (0345). `already` is the app's
 * «سبق أن دعوت هذا المقاول لهذا المشروع». "Not yours" and "not there" are ONE answer; a contractor the directory does
 * not show is `unknown_contractor`, which tells the caller only what the directory tells everybody. A block between
 * the two (0526) is an answer by its own name: `invitation_blocked` or `invitation_blocked_them`, and an offer a block ended
 * `invitation_quote_blocked`; nothing is written, metered or told. The route's schema holds both ids to the uuid pattern.
 * 0510: a contractor whose quote on this project the customer refused (or a hire turned out) is `quote_refused`,
 * one who withdrew it `quote_withdrawn`: neither is invited to it again (the owner, 23 Nov 2026), and nothing is
 * written, metered or told.
 */
export async function inviteContractor(tx: Queryer, requestId: string, contractorId: string): Promise<InviteOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  await tx.query('SAVEPOINT request_invite');
  try {
    const { rows: [r] } = await tx.query('SELECT request_invite($1::uuid, $2::uuid) AS invited', [requestId, contractorId]);
    await tx.query('RELEASE SAVEPOINT request_invite');
    return r.invited === true ? 'invited' : 'already';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT request_invite');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'invitation_request_yours': return 'unknown_request';
      case 'invitation_request_open': return 'not_open';
      case 'invitation_not_self': return 'self';
      case 'invitation_contractor_shown': return 'unknown_contractor';
      case 'invitation_quote_refused': return 'quote_refused';
      case 'invitation_quote_withdrawn': return 'quote_withdrawn';
      // 0526: a block between the two, in each direction, and the offer a block ended (asked before the refused one).
      case 'invitation_blocked': return 'invitation_blocked';
      case 'invitation_blocked_them': return 'invitation_blocked_them';
      case 'invitation_quote_blocked': return 'invitation_quote_blocked';
      // The caller's own meter (0345): ten an hour, thirty a day.
      case 'invitation_metered': return 'too_many';
      default: throw err;
    }
  }
}

/**
 * D8. One view of a PUBLIC project, deduplicated per viewer per day by `content_view`
 * (0224): the account when there is one, else the client's own key. `null` is "no such
 * project shown" — open, or closed, under way or finished on the closed tab (0317), every
 * page a visitor may open — the counter table has no foreign key to what it counts, so the
 * existence check is here, and a key cannot be spent on ids that are not published.
 * Returns whether this view counted.
 *
 * The project's OWN customer is not its audience, and their view is answered `false` — not
 * counted, never "not there". The app has always skipped the owner, by comparing phones; a row
 * the API's board answered carries no phone (YOUR-STEPS, 27 Sep), so only the server can tell
 * (rev, H5-0b-2c). The website's Firestore counter counted the owner; this settles the two
 * clients on the app's rule. Anonymous is never the owner: `app_account_id()` is NULL there.
 */
export async function recordRequestView(
  tx: Queryer, id: string, viewerKey?: string | null,
): Promise<boolean | null> {
  const { rows: [on] } = await tx.query(
    'SELECT customer_id = app_account_id() AS own FROM request_shown WHERE id = $1', [id]);
  if (!on) return null;
  if (on.own === true) return false;
  const { rows: [r] } = await tx.query(
    "SELECT content_view('request', $1, $2) AS counted", [id, viewerKey ?? null]);
  return r.counted === true;
}
