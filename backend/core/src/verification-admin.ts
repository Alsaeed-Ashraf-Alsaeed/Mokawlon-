// منصة مقاولون — verification, the moderator's side (P4, P5, P6). Batch 46b, migration 0284.
//
// The queue is 0110's `verification_queue` view under the own-or-moderator policies: a caller
// who is not elevated reads nothing, and the route's `elevated` guard has answered 403 first.
// The moderator sees what the contractor is not shown: the registry's answer, the scan's
// verdict on the document, who decided, and the phone — and NOT the registry's answer until a
// worker writes one (below). A document is reached through the
// door that records the look and answers the key — never by the key itself.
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

export interface QueuedVerification {
  accountId: string; contractorName: string; accountName: string; contractorPhone: string;
  document: string; documentNumber: string; numberWellFormed: boolean; submissions: number;
  status: string; note: string; submittedAt: string; decidedAt: string | null; decidedBy: string | null;
  /** The document the request points at, when there is one (its ordinal, for P6). */
  documentOrdinal: number | null;
  documentScanned: boolean; documentMatches: boolean | null; documentScanNote: string;
  /**
   * This request is the CALLER's own: a moderator who is also a contractor and asked for his badge. `verification_decide` refuses him
   * (`verification_party`, 0524: a moderator decides any badge but his own), so the queue says so and offers him no verdict. The caller is
   * the actor of the transaction (`withActor`), which is who `app_account_id()` names; it is the caller's fact about the row and nobody else's.
   */
  own: boolean;
  /**
   * ONLY on the caller's own row (null on every other): whether ANOTHER live moderator exists, so that «another moderator decides it» is true. His own card says
   * it only then; alone, the promise is false (0524, L-2). It is `verification_another_moderator()`, read in the SELECT list inside a CASE that is true only for the
   * caller's own row, so it runs at most once per read (a request is one row per account) and not at all for a page without his request: one call, which is
   * `app_is_moderator()`'s join and two small EXISTS over the handful of rows in `moderators`. A caller who is not an elevated moderator reads false from
   * the function, and does not reach this route.
   */
  anotherModerator: boolean | null;
  /**
   * pwR5-A5c (the owner, 1 Dec 2026: «Yes»): on a WAITING request (null on every other), the latest time a moderator took this account's badge away
   * (0531), and the reason he wrote, null when he wrote none (the API's caller only: the app always sends one). A re-request wipes the request row's
   * own note (0110), so this is read from `account_moderation`, the append-only record `verification_remove` writes, whose reason is the sentence the
   * person was told; the moderator is shown the reason alone. That table is readable to a moderator only (0190), so a person reading his own row reads
   * null. Who removed it is not said.
   */
  lastRemoval: { at: string; reason: string | null } | null;
  // The registry's answer (registry_outcome/name/detail, registry_decision) is WITHHELD until a
  // worker writes it (c8, batch 46a): today every value is NULL, and NULL on a verification
  // screen reads as "the registry returned nothing" where the truth is "we never asked" — two
  // opposite meanings, identical on the wire, in front of a moderator about to decide. When
  // the worker lands, publish them with the third state explicit (an `asked_at`, or a
  // `notChecked` label), never as an absence.
}

export interface Page<T> { items: T[]; nextCursor: string | null }

const iso = (v: unknown): string => new Date(v as string).toISOString();
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/**
 * What 0531's `verification_remove` records as the reason of a removal before the moderator's own words: `note_` there is this sentence, then
 * `. السبب: «<his words>»` when he wrote any. The waiting card is shown his words alone. The index `account_moderation_subject` (account_id, at DESC, id)
 * serves the lookup in that order, and it runs for the rows of the page only (the SELECT list is computed after the LIMIT).
 */
const REMOVAL_SAID = 'تمت إزالة توثيق حسابك بعد المراجعة';
const lastRemoval = (v: unknown): QueuedVerification['lastRemoval'] => {
  if (v === null || v === undefined || typeof v !== 'object') return null;
  const o = v as { at?: unknown; reason?: unknown };
  return typeof o.at === 'string' ? { at: iso(o.at), reason: typeof o.reason === 'string' && o.reason.trim() !== '' ? o.reason : null } : null;
};

const COLUMNS = `q.account_id, q.contractor_name, q.account_name, q.contractor_phone, q.document, q.document_number, q.number_well_formed,
        q.submissions, q.status, q.note, q.submitted_at, q.decided_at, q.decided_by, q.document_ordinal,
        q.document_scanned, q.document_matches, q.document_scan_note, (q.account_id = app_account_id()) AS own,
        CASE WHEN q.account_id = app_account_id() THEN verification_another_moderator() END AS another_moderator,
        CASE WHEN q.status = 'pending' THEN (
          SELECT jsonb_build_object('at', m.at, 'reason', substring(m.reason FROM '^${REMOVAL_SAID}[.] السبب: «(.*)»$'))
            FROM account_moderation m WHERE m.account_id = q.account_id AND m.action = 'unverify'
           ORDER BY m.at DESC, m.id LIMIT 1) END AS last_removal`;
const row = (r: Record<string, unknown>): QueuedVerification => ({
  accountId: String(r.account_id), contractorName: String(r.contractor_name ?? ''), accountName: String(r.account_name ?? ''),
  contractorPhone: String(r.contractor_phone ?? ''), document: String(r.document), documentNumber: String(r.document_number ?? ''),
  numberWellFormed: r.number_well_formed === true, submissions: Number(r.submissions ?? 1),
  status: String(r.status), note: String(r.note ?? ''), submittedAt: iso(r.submitted_at), decidedAt: isoOrNull(r.decided_at), decidedBy: strOrNull(r.decided_by),
  documentOrdinal: r.document_ordinal === null || r.document_ordinal === undefined ? null : Number(r.document_ordinal),
  documentScanned: r.document_scanned === true, documentMatches: r.document_matches === null || r.document_matches === undefined ? null : r.document_matches === true,
  documentScanNote: String(r.document_scan_note ?? ''),
  own: r.own === true,
  anotherModerator: r.another_moderator === null || r.another_moderator === undefined ? null : r.another_moderator === true,
  lastRemoval: lastRemoval(r.last_removal),
});

/**
 * P4. The queue by status — pending oldest first (`verification_queue_pending (submitted_at,
 * account_id)`), decided newest first, each status through its own index (`verification_verified`,
 * `verification_rejected`: (decided_at DESC, account_id DESC), 0327).
 *
 * THE VERIFIED LIST is the list of badges a moderator may take away (0531), so it lists the badges that STAND, not the requests that say verified: a
 * renamed contractor keeps a request row that still says verified while his account lost the badge (0110 decision Y, 0359's header), and a deleted
 * account shows its badge nowhere. The EXISTS reads the account by its primary key, one probe per row, after the index has already produced the page
 * in order; `'verified'` is written as a literal, not a parameter, so the partial index `verification_verified` (WHERE status = 'verified') is
 * provable from the text. The pending and rejected reads are as they were.
 */
export async function verificationQueue(tx: Queryer, opts: { status?: 'pending' | 'verified' | 'rejected'; cursor?: string | null; limit?: number } = {}): Promise<Page<QueuedVerification>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const status = opts.status ?? 'pending';
  let afterAt: string | null = null, afterId: string | null = null;
  if (opts.cursor) { const c = keys(opts.cursor); afterAt = c.at; afterId = c.id; }
  const pending = status === 'pending';
  const standing = status === 'verified';
  const { rows } = await tx.query(
    pending
      ? `SELECT ${COLUMNS}, q.submitted_at::text AS sort_key FROM verification_queue q WHERE q.status = 'pending'
           AND ($1::uuid IS NULL OR (q.submitted_at, q.account_id) > ($2::timestamptz, $1::uuid))
         ORDER BY q.submitted_at, q.account_id LIMIT $3`
      : standing
      ? `SELECT ${COLUMNS}, q.decided_at::text AS sort_key FROM verification_queue q WHERE q.status = 'verified' AND q.decided_at IS NOT NULL
           AND EXISTS (SELECT 1 FROM accounts v WHERE v.id = q.account_id AND v.verification_status = 'verified' AND v.deleted_at IS NULL)
           AND ($1::uuid IS NULL OR (q.decided_at, q.account_id) < ($2::timestamptz, $1::uuid))
         ORDER BY q.decided_at DESC, q.account_id DESC LIMIT $3`
      : `SELECT ${COLUMNS}, q.decided_at::text AS sort_key FROM verification_queue q WHERE q.status = $4::verification_status AND q.decided_at IS NOT NULL
           AND ($1::uuid IS NULL OR (q.decided_at, q.account_id) < ($2::timestamptz, $1::uuid))
         ORDER BY q.decided_at DESC, q.account_id DESC LIMIT $3`,
    pending || standing ? [afterId, afterAt, limit + 1] : [afterId, afterAt, limit + 1, status]);
  const items = rows.slice(0, limit).map(row);
  const last = rows[limit - 1];
  return { items, nextCursor: rows.length > limit && last ? cursorFor({ sort_key: last.sort_key, id: last.account_id }, null) : null };
}

/** P4's one row, by account. */
export async function verificationOf(tx: Queryer, accountId: string): Promise<QueuedVerification | null> {
  const { rows: [r] } = await tx.query(`SELECT ${COLUMNS} FROM verification_queue q WHERE q.account_id = $1`, [accountId]);
  return r ? row(r) : null;
}

/** P6. The key of a document, and the look recorded — null for a caller or a document the door refuses to name. */
export async function openVerificationDocument(tx: Queryer, accountId: string, ordinal: number): Promise<string | null> {
  const { rows: [r] } = await tx.query('SELECT verification_document_open($1, $2) AS key', [accountId, ordinal]);
  return r?.key === null || r?.key === undefined ? null : String(r.key);
}

export type VerdictOutcome =
  | { outcome: 'decided'; verification: QueuedVerification }
  | { outcome: 'unknown' }
  | { outcome: 'state_changed' }
  | { outcome: 'refused'; code: 'verification_party' | 'verification_replaced' | 'verification_verified' | 'verdict_status' | 'verdict_submission' | 'moderator_elevated' };

/** P5. The verdict, on the submission the moderator read (`submissions`): the door refuses one that was replaced. */
export async function decideVerification(tx: Queryer, accountId: string, submissions: number, status: 'verified' | 'rejected', note?: string | null, seen?: string): Promise<VerdictOutcome> {
  await tx.query('SAVEPOINT verification_verdict');
  try {
    // pwR5-Q3a: the press says what the moderator SAW (`seen`), asked first and inside the savepoint; the door's own `submissions` test still runs after it (a request sent again returns to
    // `pending`, so `seen` still holds and `verification_replaced` stops it). `same`: his own verdict landed, so the door is not run again.
    const held = seen === undefined ? 'holds' : await moderationState(tx, 'verification', accountId, seen, { status });
    if (held === 'changed') { await tx.query('RELEASE SAVEPOINT verification_verdict'); return { outcome: 'state_changed' }; }
    if (held !== 'same') await tx.query('SELECT verification_decide($1, $2, $3::verification_status, $4)', [accountId, submissions, status, note ?? null]);
    await tx.query('RELEASE SAVEPOINT verification_verdict');
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT verification_verdict');
    const c = (err as { constraint?: string } | null)?.constraint;
    if (c === 'verification_missing') return { outcome: 'unknown' };
    if (c === 'verification_party' || c === 'verification_replaced' || c === 'verification_verified' || c === 'verdict_status' || c === 'verdict_submission' || c === 'moderator_elevated') return { outcome: 'refused', code: c };
    throw err;
  }
  const verification = await verificationOf(tx, accountId);
  return verification ? { outcome: 'decided', verification } : { outcome: 'unknown' };
}

export type RemovalOutcome =
  | { outcome: 'removed'; verification: QueuedVerification }
  | { outcome: 'unknown' }
  | { outcome: 'refused'; code: 'verification_party' | 'verification_replaced' | 'verification_not_verified' | 'verdict_submission' | 'moderator_elevated' };

/**
 * 0531. A badge already given is taken away, on the submission the moderator read. Its own door and not `decideVerification(…, 'rejected')`: «removal» means
 * «the badge stands now», so a second moderator who pressed a second late is refused `verification_not_verified` and the person is told once. The answer is the
 * request as it reads after (`rejected`, the removal's own note).
 */
export async function removeVerification(tx: Queryer, accountId: string, submissions: number, note?: string | null): Promise<RemovalOutcome> {
  await tx.query('SAVEPOINT verification_removal');
  try {
    await tx.query('SELECT verification_remove($1, $2, $3)', [accountId, submissions, note ?? null]);
    await tx.query('RELEASE SAVEPOINT verification_removal');
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT verification_removal');
    const c = (err as { constraint?: string } | null)?.constraint;
    if (c === 'verification_missing') return { outcome: 'unknown' };
    if (c === 'verification_party' || c === 'verification_replaced' || c === 'verification_not_verified' || c === 'verdict_submission' || c === 'moderator_elevated') return { outcome: 'refused', code: c };
    throw err;
  }
  const verification = await verificationOf(tx, accountId);
  return verification ? { outcome: 'removed', verification } : { outcome: 'unknown' };
}
