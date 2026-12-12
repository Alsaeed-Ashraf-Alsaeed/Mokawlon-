// منصة مقاولون — the complaints register, the moderator's side (Q7, Q8, Q9). Batch 45,
// migration 0279.
//
// Every read here is a plain SELECT under the triage policies (`app_is_moderator()`), so
// what a caller who is not elevated reads is NOTHING, and the route's `elevated` guard has
// already answered 403 before that. The moderator sees what the complainant is not shown
// (0130's `complaint_queue`): the complainant's name, phone and email, the party complained
// about, the live clock, and every stage of the timeline — the internal ones and who signed.
//
// WHAT THE MODERATOR IS NOT GIVEN, decided here (batch 45): the sealed national id (no route
// opens it; if one is ever needed it is a route of its own with an audit row, P6's shape),
// the intake address, the source digest, and the evidence's object path — a file is reached
// through the route that signs a GET for it, never by its key.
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

export interface QueuedComplaint {
  caseNumber: string; status: string; statusLabel: string; isOpen: boolean;
  category: string; categoryLabel: string; subject: string;
  complainantName: string; complainantPhone: string; againstPhone: string; againstId: string | null;
  registeredAt: string; dueAt: string; closedAt: string | null;
  elapsedLabel: string; overdue: boolean; paused: boolean; metSla: boolean | null;
  lastAction: string; actionLabel: string; appealCount: number;
  evidenceCount: number; stageCount: number;
  /** True when no live moderator without a connection to it exists: the deadlock the file names. */
  stuck: boolean;
  /**
   * True when THIS moderator is tied to a party of the case and another moderator is free, so the door would refuse him
   * `complaint_routed` (0529): about the caller, not the case, so two moderators read the same page differently.
   */
  routed: boolean;
}

export interface ModeratorCase extends QueuedComplaint {
  details: string; reference: string; complainantEmail: string; source: string;
  resolutionNote: string; resolvedAt: string | null; resolvedBy: string | null;
  timeline: { ordinal: number; status: string; statusLabel: string; action: string; actionLabel: string; actor: string; at: string; note: string; public: boolean; byId: string | null }[];
  evidence: { ordinal: number; name: string; contentType: string; bytes: number; at: string; completed: boolean }[];
}

export interface Page<T> { items: T[]; nextCursor: string | null }

const iso = (v: unknown): string => new Date(v as string).toISOString();
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));

// `stuck` is asked PER ROW through `complaint_stuck` (0282), never as a whole-table join: c8
// measured the join at 4.4 s a page at 5,000 cases, evaluating `complaints_no_decider()` in
// full to decorate twenty-one rows. `routed` is asked the same way through `complaint_routed_away` (0529): the door's
// own refusal read ahead for the signed-in moderator, FALSE for anybody else, and never together with `stuck`.
const QUEUE_COLUMNS = `q.id, q.case_number, q.status, q.status_label, q.is_open, q.category, q.category_label, q.subject,
        q.complainant_name, q.complainant_phone, q.against_phone, q.against_id, q.registered_at, q.due_at, q.closed_at,
        q.elapsed_label, q.overdue, q.paused, q.met_sla, q.last_action, q.action_label, q.appeal_count,
        q.evidence_count, q.stage_count, complaint_stuck(q.id) AS stuck, complaint_routed_away(q.id) AS routed`;

const queued = (r: Record<string, unknown>): QueuedComplaint => ({
  caseNumber: String(r.case_number), status: String(r.status), statusLabel: String(r.status_label ?? ''), isOpen: r.is_open === true,
  category: String(r.category), categoryLabel: String(r.category_label ?? ''), subject: String(r.subject ?? ''),
  complainantName: String(r.complainant_name ?? ''), complainantPhone: String(r.complainant_phone ?? ''),
  againstPhone: String(r.against_phone ?? ''), againstId: r.against_id === null || r.against_id === undefined ? null : String(r.against_id),
  registeredAt: iso(r.registered_at), dueAt: iso(r.due_at), closedAt: isoOrNull(r.closed_at),
  elapsedLabel: String(r.elapsed_label ?? ''), overdue: r.overdue === true, paused: r.paused === true,
  metSla: r.met_sla === null || r.met_sla === undefined ? null : r.met_sla === true,
  lastAction: String(r.last_action ?? 'none'), actionLabel: String(r.action_label ?? ''), appealCount: Number(r.appeal_count ?? 0),
  evidenceCount: Number(r.evidence_count ?? 0), stageCount: Number(r.stage_count ?? 0), stuck: r.stuck === true, routed: r.routed === true,
});

/**
 * The complaint statuses that are open (`open` true) or closed, as SQL literals for an IN list: read from
 * `complaint_statuses`, which defines them, and written into the SQL for the planner to match the partial
 * `complaints_open` index's predicate. Q7's filter, and the moderators' hub's count of the open (`queue-counts.ts`).
 */
export async function complaintStatusLiterals(tx: Queryer, open: boolean): Promise<string> {
  const { rows: st } = await tx.query('SELECT status::text AS s FROM complaint_statuses WHERE is_open = $1 ORDER BY 1', [open]);
  // Catalogue labels, never a caller's text: each is one of the enum's words.
  const literals = st.map((r) => String(r.s)).filter((x) => /^[a-zA-Z]+$/.test(x)).map((x) => `'${x}'`);
  // REFUSE, never strip (c8): a label that is not a bare word would otherwise vanish from
  // the filter and a class of case would quietly leave the moderator's queue.
  if (literals.length !== st.length) throw new Error('a status label is not a bare word; the queue filter would narrow silently');
  return literals.join(', ');
}

/**
 * Q7. The queue, newest registered first, keyset on (registered_at, id). PAGINATE, THEN
 * DECORATE (c8, batch 45): the page's ids come from `complaints` alone — the open half
 * through the partial `complaints_open` index, whose predicate names the open statuses as
 * literals, so the statuses are read from `complaint_statuses` and written into the SQL as
 * literals for the planner to match — and only those rows are decorated by the view.
 * MEASURED in the 45 fix commit. `open` true lists what still needs a decision; absent lists all.
 */
export async function complaintQueue(tx: Queryer, opts: { open?: boolean; cursor?: string | null; limit?: number } = {}): Promise<Page<QueuedComplaint>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  let afterAt: string | null = null, afterId: string | null = null;
  if (opts.cursor) { const c = keys(opts.cursor); afterAt = c.at; afterId = c.id; }
  const statusFilter = opts.open === undefined ? '' : `AND c.status IN (${await complaintStatusLiterals(tx, opts.open)})`;
  const { rows: page } = await tx.query(
    `SELECT c.id, c.registered_at::text AS sort_key FROM complaints c
      WHERE ($1::uuid IS NULL OR (c.registered_at, c.id) < ($2::timestamptz, $1::uuid)) ${statusFilter}
      ORDER BY c.registered_at DESC, c.id DESC LIMIT $3`, [afterId, afterAt, limit + 1]);
  const ids = page.slice(0, limit).map((r) => String(r.id));
  const { rows } = ids.length === 0 ? { rows: [] } : await tx.query(`SELECT ${QUEUE_COLUMNS} FROM complaint_queue q WHERE q.id = ANY($1::uuid[])`, [ids]);
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const items = ids.map((id) => byId.get(id)).filter((r): r is Record<string, unknown> => r !== undefined).map(queued);
  const last = page[limit - 1];
  return { items, nextCursor: page.length > limit && last ? cursorFor(last, null) : null };
}

/** Q8. One case, whole: every stage (internal ones and who signed) and every file's row; null when there is none. */
export async function complaintCase(tx: Queryer, caseNumber: string): Promise<ModeratorCase | null> {
  const { rows: [q] } = await tx.query(
    `SELECT ${QUEUE_COLUMNS}, q.details, q.reference, q.complainant_email, q.source, q.resolution_note, q.resolved_at, q.resolved_by
       FROM complaint_queue q WHERE q.case_number = upper(btrim($1))`, [caseNumber]);
  if (!q) return null;
  const [{ rows: timeline }, { rows: evidence }] = await Promise.all([
    tx.query(`SELECT t.ordinal, t.status, s.label_ar AS status_label, t.action, a.label_ar AS action_label, t.actor, t.at, t.note, t.public, t.by_id
                FROM complaint_timeline t JOIN complaint_statuses s ON s.status = t.status JOIN complaint_actions a ON a.action = t.action
               WHERE t.complaint_id = $1 ORDER BY t.ordinal`, [q.id]),
    tx.query('SELECT ordinal, name, content_type, bytes, at, completed_at FROM complaint_evidence WHERE complaint_id = $1 ORDER BY ordinal', [q.id]),
  ]);
  return {
    ...queued(q), details: String(q.details ?? ''), reference: String(q.reference ?? ''), complainantEmail: String(q.complainant_email ?? ''),
    source: String(q.source ?? 'web'), resolutionNote: String(q.resolution_note ?? ''), resolvedAt: isoOrNull(q.resolved_at),
    resolvedBy: q.resolved_by === null || q.resolved_by === undefined ? null : String(q.resolved_by),
    timeline: timeline.map((t) => ({ ordinal: Number(t.ordinal), status: String(t.status), statusLabel: String(t.status_label ?? ''), action: String(t.action), actionLabel: String(t.action_label ?? ''),
      actor: String(t.actor), at: iso(t.at), note: String(t.note ?? ''), public: t.public === true, byId: t.by_id === null || t.by_id === undefined ? null : String(t.by_id) })),
    evidence: evidence.map((e) => ({ ordinal: Number(e.ordinal), name: String(e.name ?? ''), contentType: String(e.content_type), bytes: Number(e.bytes), at: iso(e.at), completed: e.completed_at !== null && e.completed_at !== undefined })),
  };
}

/** Q8's file: the object key of a COMPLETED file on this case, for the route to sign a GET; null otherwise (one answer). */
export async function complaintEvidenceKey(tx: Queryer, caseNumber: string, ordinal: number): Promise<string | null> {
  const { rows: [r] } = await tx.query(
    `SELECT e.object_path FROM complaint_evidence e JOIN complaints c ON c.id = e.complaint_id
      WHERE c.case_number = upper(btrim($1)) AND e.ordinal = $2 AND e.completed_at IS NOT NULL`, [caseNumber, ordinal]);
  return r ? String(r.object_path) : null;
}

export type ModeratorStatus = 'received' | 'inReview' | 'awaitingComplainant' | 'resolved' | 'rejected';
export type DecideComplaintOutcome =
  | { outcome: 'decided'; complaint: ModeratorCase }
  | { outcome: 'unknown' }
  | { outcome: 'state_changed' }
  | { outcome: 'refused'; code: 'complaint_routed' | 'status_complainants' | 'decision_required' | 'action_unfit' | 'moderator_elevated' | 'case_closed' };

/**
 * Q9. The decision: the door's, with its clock, its stage and — in conflict — its internal admission. A case closed
 * since the page was read (resolved, rejected, or withdrawn by its complainant) takes none: `case_closed` (0352).
 */
export async function decideComplaint(tx: Queryer, caseNumber: string, status: string, action: string, note?: string | null, seen?: string): Promise<DecideComplaintOutcome> {
  await tx.query('SAVEPOINT complaint_decision');
  try {
    // pwR5-Q3a: asked FIRST, before the door's `complaint_routed` (an open case that moved is `state_changed`, and the register read again shows the tie); a CLOSED case
    // passes through, so the door's own `case_closed` and its quiet no-op keep their order. `same`: his own move landed (the door's «same decision twice» test, and he made it).
    const held = seen === undefined ? 'holds' : await moderationState(tx, 'complaint', caseNumber, seen, { status, action, note });
    if (held === 'changed') { await tx.query('RELEASE SAVEPOINT complaint_decision'); return { outcome: 'state_changed' }; }
    if (held !== 'same') await tx.query('SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)', [caseNumber, status, action, note ?? null]);
    await tx.query('RELEASE SAVEPOINT complaint_decision');
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT complaint_decision');
    const c = (err as { constraint?: string } | null)?.constraint;
    if (c === 'case_missing') return { outcome: 'unknown' };
    if (c === 'complaint_routed' || c === 'status_complainants' || c === 'decision_required' || c === 'action_unfit' || c === 'moderator_elevated' || c === 'case_closed') return { outcome: 'refused', code: c };
    throw err;
  }
  const complaint = await complaintCase(tx, caseNumber);
  return complaint ? { outcome: 'decided', complaint } : { outcome: 'unknown' };
}
