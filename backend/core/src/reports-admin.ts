// منصة مقاولون — reports, the moderator's side (O2, O3). Batch 47, migration 0288.
//
// The queue is 0120's `report_queue` under `reports_triage` (app_is_moderator()): nothing for
// anybody else, and the route's `elevated` guard has answered 403 first. The moderator sees
// both parties' NAMES (never a phone: pathwalk round 5, item 43), the words of the report, and what else is open against the
// reported party. A verdict is `report_resolve` (a takedown in the same statement when asked)
// and a restore is `report_restore`; both refuse by name (0288). A moderator tied to a party is refused (Decision W, `report_routed`) unless no other live
// moderator is free, when `report_resolve` lets them decide and records it (0519): each card says which, BEFORE the press (`routed`, `inConflict`). A moderator who
// is himself a party (the reported or the reporter) never decides it, deadlock or not (0519, `party`).
import type { Queryer } from './properties.ts';
import { moderationState } from './moderation-state.ts';
// The cursor is `cursor.ts`'s — the module whose header records the defect this batch earned a
// THIRD time before finding it: minting from the display value of a timestamp (milliseconds)
// where the key has microseconds. `sort_key` is selected `::text` and minted from, never from a Date.
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';
export { BadCursorError };
/** The two keys of a cursor this route minted; a refusal for any other. */
function keys(cursor: string): { at: string | null; id: string } {
  const c = decodeCursor(cursor, null, 'instant');
  if (!c) throw new BadCursorError();
  return { at: c.key, id: c.id };
}

export interface QueuedReport {
  id: string; kind: string; kindLabel: string; reason: string; reasonLabel: string; details: string;
  contentId: string | null; contentKey: string | null; contentSummary: string; filedAt: string;
  status: string; resolvedBy: string | null; resolvedAt: string | null; resolutionNote: string;
  tookDown: boolean; tookDownAt: string | null;
  reporterId: string | null;
  /** The reporter's NAME, for the card's «المُبلِّغ: …» line, and never their phone (pathwalk round 5, item 43). null = no reporter account (a guest
   *  filed it): the card draws no reporter part. '' = an account whose name is blank (`accounts.name` is NOT NULL DEFAULT ''): the card says so in its
   *  own word. A deleted account keeps its name (a soft delete only marks it), so it reads as any other. Read from `accounts` by `reporter_id`. */
  reporterName: string | null;
  /** The reported account and its name: null for a report against no account, '' for an account whose name is blank. No phone. */
  reportedId: string | null; reportedName: string | null;
  /** How many reports are still open (pending) against the same party — THIS one included while it is pending (0120's
   *  `report_queue`: two pending reports against one account each read 2). The site and the app show one fewer on a
   *  pending row, the count itself on a closed one. */
  openAgainstReported: number;
  /** Whether this kind has an automatic takedown (a table and a column to hide by). */
  takedownAvailable: boolean;
  /** The pictures a contractor dropped from the reported project while this report was open, kept for the moderator
   *  until it closes (REPORT-HOLD, 0370; read under 0371's policy, the moderator's alone): their addresses, the newest
   *  held first, at most HELD_PHOTOS_MAX. Empty for any other report, and for this one once it closes (closing lets them
   *  go). */
  heldPhotos: string[];
  /** Another moderator must decide this report: the CALLER is tied to a party of it AND a free moderator exists, so `report_resolve` would
   *  refuse them with `report_routed` (0399's `reports_routed_away`: the door's own refusal, read ahead; 0519 left out the deadlock, which the
   *  door lets through). The card says so and offers no verdict. false for a caller who is not an elevated moderator, who has no card. */
  routed: boolean;
  /** The CALLER is tied to a party of it and may decide it ANYWAY, because no other live moderator is free (0519's
   *  `reports_decidable_despite_tie`: Decision W's deadlock permit, read ahead). The card warns BEFORE the press, in the server's word: the
   *  decision will be recorded, with that note, and the owner told. Never true together with `routed`. false for a caller who is not an
   *  elevated moderator. */
  inConflict: boolean;
  /** The CALLER is himself the reported party or the reporter (0519's `reports_party_to`): a party never decides, deadlock or not, so `report_resolve`
   *  would refuse them `report_party`. The card says THAT, and not «another moderator decides» (which may be false: there may be nobody else who may).
   *  Always together with `routed` (the door refuses), which an older client reads as today's refusal. false for a caller who is not an elevated moderator. */
  party: boolean;
  /** The decision that STANDS on this report was made by a moderator tied to a party, because no other moderator was free (0519's `decided_in_conflict_at`
   *  is the moment of that decision, `resolved_at` the moment of the standing one: equal only when the tied one's decision is the one in force). The column
   *  itself is never cleared (a reopened report keeps it), but a free moderator's later decision, or a reopen, takes the line off the card: it describes
   *  the decision shown, not the history. Names nobody: neither the moderator nor the party. */
  decidedInConflict: boolean;
}

/** At most this many held pictures on one report's card: a project shows ten, and edits can drop more over time. */
export const HELD_PHOTOS_MAX = 10;

/** The held pictures of the reports `ids`, in one query for the whole page (the primary key's leading `report_id`
 *  serves it). A picture held with no address (an upload that never had one) has nothing to draw and is left out. */
async function heldPhotosOf(tx: Queryer, ids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (ids.length === 0) return out;
  const { rows } = await tx.query(
    `SELECT s.report_id, s.image_url FROM (
       SELECT h.report_id, h.image_url, row_number() OVER (PARTITION BY h.report_id ORDER BY h.held_at DESC, h.image_url) AS n
         FROM report_held_photos h WHERE h.report_id = ANY($1::uuid[]) AND h.image_url <> '') s
      WHERE s.n <= $2 ORDER BY s.report_id, s.n`, [ids, HELD_PHOTOS_MAX]);
  for (const r of rows) {
    const k = String(r.report_id);
    const list = out.get(k) ?? [];
    list.push(String(r.image_url));
    out.set(k, list);
  }
  return out;
}

/** Which of the reports `ids` the CALLER may not decide because they are tied to a party (0399): one query for the page.
 *  The function answers ids only and at most 100 of them; a page is at most 50 (`reportQueue`'s own cap below). */
async function routedAwayOf(tx: Queryer, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { rows } = await tx.query('SELECT reports_routed_away($1::uuid[]) AS id', [ids]);
  return new Set(rows.map((r) => String(r.id)));
}

/** Which of the reports `ids` the CALLER is tied to a party of and may decide anyway, because no other live moderator is free (0519): one
 *  query for the page, ids only, at most 100 as `routedAwayOf`'s. Disjoint from it. */
async function despiteTieOf(tx: Queryer, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { rows } = await tx.query('SELECT reports_decidable_despite_tie($1::uuid[]) AS id', [ids]);
  return new Set(rows.map((r) => String(r.id)));
}

/** Which of the reports `ids` the CALLER is himself a party of (0519): one query for the page, ids only, at most 100; inside `routedAwayOf`'s. */
async function partyToOf(tx: Queryer, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { rows } = await tx.query('SELECT reports_party_to($1::uuid[]) AS id', [ids]);
  return new Set(rows.map((r) => String(r.id)));
}

export interface Page<T> { items: T[]; nextCursor: string | null }

const iso = (v: unknown): string => new Date(v as string).toISOString();
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

const COLUMNS = `q.id, q.kind, q.kind_label, q.reason, q.reason_label, q.details, q.content_id, q.content_key, q.content_summary, q.filed_at,
        q.status, q.resolved_by, q.resolved_at, q.resolution_note, q.took_down, q.took_down_at,
        q.reporter_id, w.name AS reporter_name, q.reported_id, q.reported_name, q.open_against_reported,
        EXISTS (SELECT 1 FROM report_targets t WHERE t.kind = q.kind AND num_nonnulls(t.hide_at_column, t.hide_flag_column) > 0) AS takedown_available,
        EXISTS (SELECT 1 FROM reports d WHERE d.id = q.id AND d.decided_in_conflict_at = d.resolved_at) AS decided_in_conflict`;
/** The view, and the reporter's account for the NAME (a primary-key probe per row: a page is at most 50). The view's two phone columns (0120)
 *  are never selected: a card shows names, and a phone that is not read cannot be sent (pathwalk round 5, item 43). The view itself is not replaced: it is
 *  `r.*` over `reports`, which a later column would shift. A moderator reads every account (0214's `accounts_read`), a deleted one included. */
const FROM_QUEUE = 'FROM report_queue q LEFT JOIN accounts w ON w.id = q.reporter_id';
const row = (r: Record<string, unknown>, held: ReadonlyMap<string, string[]>, routed: ReadonlySet<string>, despite: ReadonlySet<string>, party: ReadonlySet<string>): QueuedReport => ({
  id: String(r.id), kind: String(r.kind), kindLabel: String(r.kind_label ?? ''), reason: String(r.reason), reasonLabel: String(r.reason_label ?? ''),
  details: String(r.details ?? ''), contentId: strOrNull(r.content_id), contentKey: strOrNull(r.content_key), contentSummary: String(r.content_summary ?? ''),
  filedAt: iso(r.filed_at), status: String(r.status), resolvedBy: strOrNull(r.resolved_by), resolvedAt: isoOrNull(r.resolved_at), resolutionNote: String(r.resolution_note ?? ''),
  tookDown: r.took_down === true, tookDownAt: isoOrNull(r.took_down_at),
  reporterId: strOrNull(r.reporter_id), reporterName: strOrNull(r.reporter_name), reportedId: strOrNull(r.reported_id), reportedName: strOrNull(r.reported_name),
  openAgainstReported: Number(r.open_against_reported ?? 0), takedownAvailable: r.takedown_available === true,
  heldPhotos: held.get(String(r.id)) ?? [],
  routed: routed.has(String(r.id)),
  inConflict: despite.has(String(r.id)),
  party: party.has(String(r.id)),
  decidedInConflict: r.decided_in_conflict === true,
});

/**
 * O2. The queue by status, newest filed first, keyset on (filed_at, id). PAGINATE, THEN DECORATE
 * (the lesson of batch 45): the ids come from `reports` — `reports_queue` serves pending,
 * `reports_resolved` and `reports_dismissed` the two closed tabs (0327) —
 * and only the page is decorated through the view, whose per-row count is then per page.
 */
export async function reportQueue(tx: Queryer, opts: { status?: 'pending' | 'resolved' | 'dismissed'; cursor?: string | null; limit?: number } = {}): Promise<Page<QueuedReport>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const status = opts.status ?? 'pending';
  let afterAt: string | null = null, afterId: string | null = null;
  if (opts.cursor) { const c = keys(opts.cursor); afterAt = c.at; afterId = c.id; }
  const { rows: page } = await tx.query(
    `SELECT r.id, r.filed_at::text AS sort_key FROM reports r WHERE r.status = $1::report_status
       AND ($2::uuid IS NULL OR (r.filed_at, r.id) < ($3::timestamptz, $2::uuid))
     ORDER BY r.filed_at DESC, r.id DESC LIMIT $4`, [status, afterId, afterAt, limit + 1]);
  const ids = page.slice(0, limit).map((r) => String(r.id));
  const { rows } = ids.length === 0 ? { rows: [] } : await tx.query(`SELECT ${COLUMNS} ${FROM_QUEUE} WHERE q.id = ANY($1::uuid[])`, [ids]);
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const held = await heldPhotosOf(tx, ids);
  const routed = await routedAwayOf(tx, ids);
  const despite = await despiteTieOf(tx, ids);
  const party = await partyToOf(tx, ids);
  const items = ids.map((id) => byId.get(id)).filter((r): r is Record<string, unknown> => r !== undefined).map((r) => row(r, held, routed, despite, party));
  const last = page[limit - 1];
  return { items, nextCursor: page.length > limit && last ? cursorFor(last, null) : null };
}

/** O2's one row. */
export async function reportOf(tx: Queryer, id: string): Promise<QueuedReport | null> {
  const { rows: [r] } = await tx.query(`SELECT ${COLUMNS} ${FROM_QUEUE} WHERE q.id = $1`, [id]);
  return r ? row(r, await heldPhotosOf(tx, [id]), await routedAwayOf(tx, [id]), await despiteTieOf(tx, [id]), await partyToOf(tx, [id])) : null;
}

export type ResolveOutcome =
  | { outcome: 'resolved'; report: QueuedReport }
  | { outcome: 'unknown' }
  | { outcome: 'state_changed' }
  | { outcome: 'refused'; code: 'report_routed' | 'report_party' | 'takedown_unavailable' | 'takedown_target_required' | 'takedown_not_theirs' | 'restore_nothing' | 'restore_replaced' | 'restore_cancelled' | 'moderator_elevated' };

async function verdict(tx: Queryer, id: string, sql: string, params: unknown[], seen?: { value: string; status: string; action?: string }): Promise<ResolveOutcome> {
  await tx.query('SAVEPOINT report_verdict');
  try {
    // pwR5-Q3a: asked first, inside the savepoint, so `moderator_elevated` maps as the door's own does. `same`: his own press landed, so the door is not run again.
    // pwR5-Q3aN1: a press that asks a takedown says so (`action: 'takedown'`), so `same` needs THAT decision to have hidden the content (`took_down AND took_down_at = resolved_at`, 0536); a press that asks none sends no action and keeps 0535's answer.
    const held = seen === undefined ? 'holds' : await moderationState(tx, 'report', id, seen.value, { status: seen.status, action: seen.action });
    if (held === 'changed') { await tx.query('RELEASE SAVEPOINT report_verdict'); return { outcome: 'state_changed' }; }
    if (held !== 'same') await tx.query(sql, params);
    await tx.query('RELEASE SAVEPOINT report_verdict');
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT report_verdict');
    const c = (err as { constraint?: string } | null)?.constraint;
    if (c === 'report_missing') return { outcome: 'unknown' };
    if (c === 'report_routed' || c === 'report_party' || c === 'takedown_unavailable' || c === 'takedown_target_required' || c === 'takedown_not_theirs' || c === 'restore_nothing' || c === 'restore_replaced' || c === 'restore_cancelled' || c === 'moderator_elevated') return { outcome: 'refused', code: c };
    throw err;
  }
  const report = await reportOf(tx, id);
  return report ? { outcome: 'resolved', report } : { outcome: 'unknown' };
}

/** O3. Close (or reopen with `pending`), taking the content down in the same statement when asked. */
export const resolveReport = (tx: Queryer, id: string, status: 'resolved' | 'dismissed' | 'pending', note?: string | null, takedown = false, seen?: string) =>
  verdict(tx, id, 'SELECT report_resolve($1, $2::report_status, $3, $4)', [id, status, note ?? null, takedown], seen === undefined ? undefined : { value: seen, status, action: takedown ? 'takedown' : undefined });
/** O3's undo: what a report took down comes back, and the report is dismissed. */
export const restoreReport = (tx: Queryer, id: string, note?: string | null) =>
  verdict(tx, id, 'SELECT report_restore($1, $2)', [id, note ?? null]);
