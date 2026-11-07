// منصة مقاولون — the complaints register, the complainant's side (Q1–Q5). Batch 43,
// migration 0275.
//
// Every door is 0130's, keyed on the CREDENTIAL PAIR (case number + phone): a wrong pair
// reads nothing and changes nothing, and "no such case" and "not your case" are one
// answer, `null`, on every call — telling them apart would say which numbers exist. The
// refusals are named (0275) and this file maps names to outcomes; the names are the codes
// the two clients already switch on.
//
// Identity: NONE. A complainant is not signed in — a complaints channel never refuses a
// complainant — so the caller's address is the only thing metered, by the ceilings the
// register publishes (`complaint_intake_quota`, `complaint_track_quota`).
import type { Queryer } from './properties.ts';

export type ComplaintCategory = 'ad' | 'advertiser' | 'service' | 'payment' | 'privacy' | 'other';

export interface ComplaintDraft {
  name: string; phone: string; email?: string | null;
  /** Already SEALED by the API (AES-GCM under NID_ENC_KEY); the database takes ciphertext only (0130). */
  nationalIdEnc?: Buffer | null;
  category: ComplaintCategory; subject: string; details: string;
  againstPhone?: string | null; reference?: string | null; source: 'web' | 'app';
}

export interface Registered { caseNumber: string; registeredAt: string; dueAt: string }

export interface TrackedComplaint {
  caseNumber: string; registeredAt: string; dueAt: string; closedAt: string | null;
  status: string; statusLabel: string; category: string; categoryLabel: string;
  subject: string; details: string; reference: string;
  lastAction: string; actionLabel: string; resolutionNote: string; resolvedAt: string | null;
  appealCount: number; processingLabel: string; processingMinutes: number;
  overdue: boolean; paused: boolean; metSla: boolean | null;
  canRespond: boolean; canWithdraw: boolean; canAppeal: boolean;
  /** «الإجراءات التي تمت بشأنها», in order — never who signed a stage. */
  timeline: { status: string; statusLabel: string; action: string; actionLabel: string; actor: string; at: string; note: string }[];
  evidence: { name: string; at: string }[];
  /** What is left of the five, by the set the door caps: every file listed or still able to finish (0353). An
   *  upload whose signature died unfinished does not count, since the next signature frees its place.
   *  THE DIRECTION IT ERRS IN (rev11, the post-push of FR13, WP2): while the store refuses to remove a dead file's
   *  object, Q6a keeps its row (the sweep's order), the door still counts that row (0278 takes the lowest free ordinal
   *  of five) and this does not, so it says one MORE than the door takes, per such row, until a later Q6a's delete
   *  lands or the hourly sweep frees it. That is the lesser error: counting dead rows here would draw no uploader at 0
   *  exactly when the next signature would free a place. Said here, not above the function in 0353: an applied
   *  migration is held to its sha256 (0170's migration_files), so its comments do not move. */
  slotsLeft: number;
}

const iso = (v: unknown): string => new Date(v as string).toISOString();
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));

/** The published ceilings, then the meter: false when this address has had its share. */
async function addressAllows(tx: Queryer, scope: 'complaint_intake' | 'complaint_track', ip: string | null | undefined): Promise<boolean> {
  if (!ip) return true;
  const fn = scope === 'complaint_intake' ? 'complaint_intake_quota' : 'complaint_track_quota';
  const { rows: [q] } = await tx.query(`SELECT per_hour, per_day FROM ${fn}()`);
  const { rows } = await tx.query(
    `SELECT rate_limit_take($1, $2, $3, interval '1 hour', $4) AS ok`, [scope, ip, Number(q.per_hour), Number(q.per_day)]);
  return rows[0]?.ok === true;
}

export type RegisterOutcome =
  | { outcome: 'registered'; registered: Registered }
  | { outcome: 'invalid'; code: 'invalid_name' | 'invalid_phone' | 'invalid_email' | 'invalid_subject' | 'invalid_details' }
  | { outcome: 'rate_limited' };

/** Q1. File a complaint: a case number, or a named refusal. The meter is taken FIRST, so a refused form still spends the address's share. */
export async function registerComplaint(tx: Queryer, draft: ComplaintDraft, ip: string | null | undefined): Promise<RegisterOutcome> {
  if (!(await addressAllows(tx, 'complaint_intake', ip))) return { outcome: 'rate_limited' };
  await tx.query('SAVEPOINT complaint_register');
  try {
    const { rows: [r] } = await tx.query(
      'SELECT case_number, registered_at, due_at FROM complaint_register($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
      [draft.name, draft.phone, draft.category, draft.subject, draft.details, draft.email ?? '', draft.nationalIdEnc ?? null,
       draft.againstPhone ?? null, draft.reference ?? '', draft.source, ip ?? null]);
    await tx.query('RELEASE SAVEPOINT complaint_register');
    return { outcome: 'registered', registered: { caseNumber: String(r.case_number), registeredAt: iso(r.registered_at), dueAt: iso(r.due_at) } };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT complaint_register');
    const c = (err as { constraint?: string } | null)?.constraint;
    if (c === 'invalid_name' || c === 'invalid_phone' || c === 'invalid_email' || c === 'invalid_subject' || c === 'invalid_details') return { outcome: 'invalid', code: c };
    throw err;
  }
}

/** Q2. The case, for the pair that filed it; `null` for any other pair. */
export async function trackComplaint(tx: Queryer, caseNumber: string, phone: string): Promise<TrackedComplaint | null> {
  const { rows: [c] } = await tx.query('SELECT * FROM complaint_track($1, $2)', [caseNumber, phone]);
  if (!c) return null;
  const [{ rows: timeline }, { rows: evidence }, { rows: [slots] }] = await Promise.all([
    tx.query('SELECT status, status_label, action, action_label, actor, at, note FROM complaint_track_timeline($1, $2)', [caseNumber, phone]),
    tx.query('SELECT name, at FROM complaint_track_evidence($1, $2)', [caseNumber, phone]),
    tx.query('SELECT complaint_evidence_slots_left($1, $2) AS n', [caseNumber, phone]),
  ]);
  return {
    caseNumber: String(c.case_number), registeredAt: iso(c.registered_at), dueAt: iso(c.due_at), closedAt: isoOrNull(c.closed_at),
    status: String(c.status), statusLabel: String(c.status_label ?? ''), category: String(c.category), categoryLabel: String(c.category_label ?? ''),
    subject: String(c.subject ?? ''), details: String(c.details ?? ''), reference: String(c.reference ?? ''),
    lastAction: String(c.last_action ?? 'none'), actionLabel: String(c.action_label ?? ''), resolutionNote: String(c.resolution_note ?? ''), resolvedAt: isoOrNull(c.resolved_at),
    appealCount: Number(c.appeal_count ?? 0), processingLabel: String(c.processing_label ?? ''), processingMinutes: Number(c.processing_minutes ?? 0),
    overdue: c.overdue === true, paused: c.paused === true, metSla: c.met_sla === null || c.met_sla === undefined ? null : c.met_sla === true,
    canRespond: c.can_respond === true, canWithdraw: c.can_withdraw === true, canAppeal: c.can_appeal === true,
    timeline: timeline.map((t) => ({ status: String(t.status), statusLabel: String(t.status_label ?? ''), action: String(t.action), actionLabel: String(t.action_label ?? ''), actor: String(t.actor), at: iso(t.at), note: String(t.note ?? '') })),
    evidence: evidence.map((e) => ({ name: String(e.name ?? ''), at: iso(e.at) })),
    slotsLeft: Number(slots?.n ?? 0),
  };
}

/** Q2's meter, taken by the route before the lookup: a tracking page is the guessing surface. */
export async function trackAllowed(tx: Queryer, ip: string | null | undefined): Promise<boolean> {
  return addressAllows(tx, 'complaint_track', ip);
}

export type ActionOutcome =
  | { outcome: 'done'; complaint: TrackedComplaint }
  | { outcome: 'unknown' }
  | { outcome: 'refused'; code: 'invalid_message' | 'invalid_reason' | 'case_closed' | 'appeal_closed' };

async function caseAction(tx: Queryer, sql: string, params: unknown[], caseNumber: string, phone: string): Promise<ActionOutcome> {
  await tx.query('SAVEPOINT complaint_action');
  try {
    const { rows: [r] } = await tx.query(sql, params);
    await tx.query('RELEASE SAVEPOINT complaint_action');
    if (r.ok !== true) return { outcome: 'unknown' };
    const complaint = await trackComplaint(tx, caseNumber, phone);
    if (!complaint) return { outcome: 'unknown' };
    return { outcome: 'done', complaint };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT complaint_action');
    const c = (err as { constraint?: string } | null)?.constraint;
    if (c === 'invalid_message' || c === 'invalid_reason' || c === 'case_closed' || c === 'appeal_closed') return { outcome: 'refused', code: c };
    throw err;
  }
}

/** Q3. Answer a request for clarification; the SLA clock resumes. */
export const respondToComplaint = (tx: Queryer, caseNumber: string, phone: string, message: string) =>
  caseAction(tx, 'SELECT complaint_respond($1, $2, $3) AS ok', [caseNumber, phone, message], caseNumber, phone);
/** Q4. A grievance on a closed case, inside the published window; a fresh clock. */
export const appealComplaint = (tx: Queryer, caseNumber: string, phone: string, reason: string) =>
  caseAction(tx, 'SELECT complaint_appeal($1, $2, $3) AS ok', [caseNumber, phone, reason], caseNumber, phone);
/** Q5. Withdraw: a closure, not a deletion. */
export const withdrawComplaint = (tx: Queryer, caseNumber: string, phone: string, reason?: string | null) =>
  caseAction(tx, 'SELECT complaint_withdraw($1, $2, $3) AS ok', [caseNumber, phone, reason ?? null], caseNumber, phone);

// ---------------------------------------------------------------------------------------
// Q6 — evidence, as a checked upload (batch 44, 0277). The API never takes the bytes: the
// door mints the row and its key for a size and a type, the route signs a PUT for exactly
// those, and the row completes only once the store has confirmed what arrived.
// ---------------------------------------------------------------------------------------

export const EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
/** The register's own ceiling (0130's CHECK): 4 MB a file, five files a case. */
export const EVIDENCE_MAX_BYTES = 4 * 1024 * 1024;

export type SignEvidenceOutcome =
  | { outcome: 'signed'; ordinal: number; objectKey: string }
  | { outcome: 'unknown' }
  | { outcome: 'rate_limited' }
  | { outcome: 'refused'; code: 'case_closed' | 'too_many_files' | 'unsupported_type' };

/**
 * Q6a, before the door (0353, rev11's SI-a): this pair's files whose signature died unfinished, each with the object it
 * was signed for. The route removes each object from the store and only then releases its row, the sweep's order.
 * `null` for any other pair.
 */
export async function deadEvidence(tx: Queryer, caseNumber: string, phone: string): Promise<{ ordinal: number; objectKey: string }[] | null> {
  // The pair's own check: what is left answers NULL for any pair but the one that filed the case.
  const { rows: [o] } = await tx.query('SELECT complaint_evidence_slots_left($1, $2) AS n', [caseNumber, phone]);
  if (!o || o.n === null || o.n === undefined) return null;
  const { rows } = await tx.query('SELECT ordinal, object_path FROM complaint_evidence_dead($1, $2)', [caseNumber, phone]);
  return rows.map((r) => ({ ordinal: Number(r.ordinal), objectKey: String(r.object_path) }));
}

/** And once its object is gone, the row: true when it was forgotten (still pending, still past its life). */
export async function releaseEvidence(tx: Queryer, caseNumber: string, phone: string, ordinal: number): Promise<boolean> {
  const { rows: [r] } = await tx.query('SELECT complaint_evidence_release($1, $2, $3) AS done', [caseNumber, phone, ordinal]);
  return r?.done === true;
}

/** The sign path's own ceiling, keyed on the CASE (c8): five slots bound what is outstanding, this bounds the churn. */
export const EVIDENCE_SIGNS = { perHour: 8, perDay: 20 } as const;

/** Q6a's case share: false when the case has minted its signatures for the hour or the day. Taken once a request. */
export async function evidenceSignAllowed(tx: Queryer, caseNumber: string): Promise<boolean> {
  // Keyed on the case number as the register spells it, not on the address: a stranger with a
  // valid pair could otherwise mint signatures in a loop from many addresses (the slots cap
  // what is OUTSTANDING at five; this caps how often they are re-minted once swept, or freed
  // at the next signature, 0353).
  const { rows: [m] } = await tx.query(`SELECT rate_limit_take('complaint_evidence', upper(btrim($1)), $2, interval '1 hour', $3) AS ok`,
    [caseNumber, EVIDENCE_SIGNS.perHour, EVIDENCE_SIGNS.perDay]);
  return m?.ok === true;
}

/** Q6a. Mint a file's row and key; `unknown` for any other pair; `rate_limited` when the case has minted its share.
 *  `metered: false` when the caller has already taken the case's share in this request (the route, 0353). */
export async function signEvidence(tx: Queryer, caseNumber: string, phone: string, name: string, contentType: string, bytes: number,
  opts: { metered?: boolean } = {}): Promise<SignEvidenceOutcome> {
  if (opts.metered !== false && !(await evidenceSignAllowed(tx, caseNumber))) return { outcome: 'rate_limited' };
  await tx.query('SAVEPOINT evidence_sign');
  try {
    const { rows: [r] } = await tx.query('SELECT complaint_attach($1, $2, $3, $4, $5) AS key', [caseNumber, phone, name, contentType.toLowerCase(), bytes]);
    await tx.query('RELEASE SAVEPOINT evidence_sign');
    if (r.key === null || r.key === undefined) return { outcome: 'unknown' };
    const key = String(r.key);
    return { outcome: 'signed', ordinal: Number(/\/(\d)\.[a-z]+$/.exec(key)?.[1]), objectKey: key };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT evidence_sign');
    const c = (err as { constraint?: string } | null)?.constraint;
    if (c === 'case_closed' || c === 'too_many_files' || c === 'unsupported_type') return { outcome: 'refused', code: c };
    throw err;
  }
}

export type EvidenceCompleting =
  | { outcome: 'pending'; objectKey: string; bytes: number; contentType: string }
  | { outcome: 'done' | 'unknown' };

/** Q6b, first half: what was signed, so the route can ask the store about exactly that key. */
export async function evidenceCompleting(tx: Queryer, caseNumber: string, phone: string, ordinal: number): Promise<EvidenceCompleting> {
  const { rows: [r] } = await tx.query('SELECT outcome, object_path, bytes, content_type FROM complaint_evidence_completing($1, $2, $3)', [caseNumber, phone, ordinal]);
  if (!r) return { outcome: 'unknown' };
  if (r.outcome === 'done') return { outcome: 'done' };
  return { outcome: 'pending', objectKey: String(r.object_path), bytes: Number(r.bytes), contentType: String(r.content_type) };
}

/** Q6b, second half: the store's own numbers against the signature; `mismatch` leaves the row for the sweep. */
export async function completeEvidence(tx: Queryer, caseNumber: string, phone: string, ordinal: number, seenBytes: number, seenType: string): Promise<'completed' | 'done' | 'mismatch' | 'unknown'> {
  const { rows: [r] } = await tx.query('SELECT complaint_evidence_complete($1, $2, $3, $4, $5) AS outcome', [caseNumber, phone, ordinal, seenBytes, seenType]);
  return r.outcome === null || r.outcome === undefined ? 'unknown' : (String(r.outcome) as 'completed' | 'done' | 'mismatch');
}

/** A case as one of its parties sees it from a notice (TAP GAP, 0375): no name, phone, detail or file, by the door's columns. */
export interface MyComplaintCase {
  caseNumber: string;
  /** The caller's part in it: the account whose phone filed it, or the account it is against. */
  role: 'complainant' | 'respondent';
  status: string;
  /** The status in the caller's words (the respondent's two are said of the complainant). */
  statusLabel: string;
  registeredAt: string;
  dueAt: string;
  closedAt: string | null;
}

const CASE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * TAP GAP part 2 (owner, 7 Nov: every tap opens the linked page; the respondent: "The case's status only"): one case,
 * to a party to it, or null — a stranger, an id that is no case and a malformed id all answer the same.
 */
export async function myComplaintCase(tx: Queryer, id: string): Promise<MyComplaintCase | null> {
  if (!CASE_ID.test(id)) return null;
  const { rows: [r] } = await tx.query('SELECT * FROM complaint_case_for_me($1::uuid)', [id]);
  if (!r) return null;
  return {
    caseNumber: String(r.case_number), role: r.role === 'respondent' ? 'respondent' : 'complainant', status: String(r.status),
    statusLabel: String(r.status_label), registeredAt: iso(r.registered_at), dueAt: iso(r.due_at), closedAt: isoOrNull(r.closed_at),
  };
}
