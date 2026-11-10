// منصة مقاولون — a review is written, read back by its author, and answered (F1–F3).
// Batch 39, migration 0271.
//
// The entitlement is 0070's foreign key and the doors are 0271's; this file maps names to
// outcomes. What a review LOOKS like on the wire is C3's `Review` (contractor-reviews.ts),
// reused here so the author reads back exactly what the public sees, plus what only they
// see: nothing — a review is public from the moment it is written.
import type { Queryer } from './properties.ts';
import { CRITERIA, type Review } from './contractor-reviews.ts';

export type Criterion = typeof CRITERIA[number];

export interface ReviewDraft {
  rate: number;
  body?: string | null;
  criteria?: Partial<Record<Criterion, number>> | null;
}

export type WriteOutcome =
  | { outcome: 'written'; id: string }
  | { outcome: 'not_hired' | 'job_not_ended' | 'already_reviewed' | 'self' | 'bad_rate' | 'bad_criteria' };

/**
 * F1. The caller reviews `subject` for the job `requestId`. `not_hired` is ONE answer for
 * "no such project" and "not hired with them there": the door cannot be asked who hired whom.
 * A hire is rated once it has ended, done or cancelled (0389, owner 9 Nov): before that,
 * `job_not_ended`, which only a party to the hire can be told. The subject is told by the door.
 */
export async function writeReview(
  tx: Queryer, subjectId: string, requestId: string, draft: ReviewDraft,
): Promise<WriteOutcome> {
  await tx.query('SAVEPOINT review_write');
  try {
    const { rows: [r] } = await tx.query(
      'SELECT review_write($1, $2, $3, $4, $5::jsonb) AS id',
      [subjectId, requestId, draft.rate, draft.body ?? '', draft.criteria ? JSON.stringify(draft.criteria) : null]);
    await tx.query('RELEASE SAVEPOINT review_write');
    return { outcome: 'written', id: String(r.id) };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT review_write');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'not_hired': return { outcome: 'not_hired' };
      case 'job_not_ended': return { outcome: 'job_not_ended' };
      case 'already_reviewed': return { outcome: 'already_reviewed' };
      // The race (rev, H6-1 B): two sends for one job pass the door's check before either commits,
      // and the partial unique index that IS the once-per-job rule refuses the second when the
      // first commits. The same answer as the door's own refusal.
      case 'reviews_once_per_job': return { outcome: 'already_reviewed' };
      case 'review_self': return { outcome: 'self' };
      case 'review_rate': return { outcome: 'bad_rate' };
      case 'criteria_unknown': return { outcome: 'bad_criteria' };
      default: throw err;
    }
  }
}

/**
 * F4. The caller reviews THE OTHER PARTY of their hire on `requestId` — the contractor they
 * hired, or the customer who hired them — without naming them: the subject is read from the
 * caller's own party row (0050), so a contractor rates the customer they worked for without the
 * customer's account id ever reaching them (the H5-1d fix keeps it off every contractor-facing
 * read). The caller's latest hire on the project, in any state: a customer who un-hired one
 * contractor and hired another rates the second, and a hire that stands is always the latest —
 * a re-hire restamps `hired_at` (0324). No hire at all is F1's one answer, `not_hired`; the door
 * decides everything else, by name, as for F1 — `job_not_ended` included (0389).
 */
export async function writeCounterpartyReview(tx: Queryer, requestId: string, draft: ReviewDraft): Promise<WriteOutcome> {
  const subject = await counterpartyOf(tx, requestId);
  if (subject === null) return { outcome: 'not_hired' };
  return writeReview(tx, subject, requestId, draft);
}

/**
 * The other party of the caller's latest hire on `requestId`, from the caller's own party row (0050), or null when the
 * caller is party to no hire there. F4 writes to it and F5 reads by it, so the two name the same person; it never
 * leaves core.
 */
async function counterpartyOf(tx: Queryer, requestId: string): Promise<string | null> {
  const { rows: [p] } = await tx.query(
    `SELECT ep.counterparty_id
       FROM engagement_parties ep JOIN engagements e ON e.id = ep.engagement_id
      WHERE ep.account_id = app_account_id() AND e.request_id = $1
      ORDER BY e.hired_at DESC, e.id DESC LIMIT 1`, [requestId]);
  return p ? String(p.counterparty_id) : null;
}

/**
 * F5. F2 for F4 (C2, agreed with the app's lane, 9 Nov): the caller's own review of THE OTHER PARTY of their hire on
 * `requestId`, and whether one may be written now, without naming that party — the subject is F4's, read from the
 * caller's own party row. So the contractor's view of a project asks «قيّم العميل» without the customer's account id
 * ever reaching it. `null` when the caller is party to no hire on the project: no such project, never hired there,
 * or somebody else's, one answer.
 */
export async function myCounterpartyReview(tx: Queryer, requestId: string): Promise<MyReviewAnswer | null> {
  const subject = await counterpartyOf(tx, requestId);
  return subject === null ? null : myReview(tx, subject, requestId);
}

export interface MyReviewAnswer {
  /** The caller's own review of this subject for this job, or null. */
  review: Review | null;
  /** Whether the caller may write one now — the button's question, `can_review`. */
  canReview: boolean;
}

const REVIEW_COLUMNS = `r.id, r.rate, r.body, r.reply, r.replied_at, r.written_at, r.legacy,
        a.name AS rater_name,
        coalesce((SELECT jsonb_object_agg(c.criterion::text, c.score)
                    FROM review_criteria_scores c WHERE c.review_id = r.id), '{}'::jsonb) AS criteria`;

const shape = (r: Record<string, unknown>): Review => ({
  id: String(r.id),
  rate: Number(r.rate),
  body: String(r.body ?? ''),
  reply: r.reply === null || r.reply === undefined ? null : String(r.reply),
  repliedAt: r.replied_at ? new Date(r.replied_at as string).toISOString() : null,
  writtenAt: new Date(r.written_at as string).toISOString(),
  raterName: String(r.rater_name ?? ''),
  legacy: r.legacy === true,
  criteria: Object.fromEntries(
    Object.entries((r.criteria ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v)])),
});

/** F2. The caller's own review of `subject` for `requestId`, and whether one may be written. */
export async function myReview(tx: Queryer, subjectId: string, requestId: string): Promise<MyReviewAnswer> {
  const { rows: [r] } = await tx.query(
    `SELECT ${REVIEW_COLUMNS}
       FROM reviews r JOIN accounts a ON a.id = r.rater_id
       JOIN engagements e ON e.id = r.engagement_id
      WHERE r.rater_id = app_account_id() AND r.subject_id = $1 AND e.request_id = $2
        AND r.deleted_at IS NULL AND NOT r.legacy`, [subjectId, requestId]);
  const { rows: [c] } = await tx.query(
    'SELECT can_review(app_account_id(), $1, $2) AS v', [subjectId, requestId]);
  return { review: r ? shape(r) : null, canReview: c?.v === true };
}

export type ReplyOutcome =
  | { outcome: 'replied'; repliedAt: string }
  | { outcome: 'unknown' | 'not_the_subject' | 'already_replied' | 'blank' };

/** F3. The reviewed party answers, once. The rater is told by the door. */
export async function replyToReview(tx: Queryer, reviewId: string, reply: string): Promise<ReplyOutcome> {
  await tx.query('SAVEPOINT review_reply');
  try {
    const { rows: [r] } = await tx.query('SELECT review_reply($1, $2) AS at', [reviewId, reply]);
    await tx.query('RELEASE SAVEPOINT review_reply');
    return { outcome: 'replied', repliedAt: new Date(r.at as string).toISOString() };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT review_reply');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'review_missing': return { outcome: 'unknown' };
      case 'reply_subject': return { outcome: 'not_the_subject' };
      case 'reply_once': return { outcome: 'already_replied' };
      // Nothing left once trimmed by the set either client trims (0339): the wire's minLength counts the spaces, the
      // door does not, so a reply of three spaces reaches here, and was a 500 before it was named.
      case 'reply_required': return { outcome: 'blank' };
      default: throw err;
    }
  }
}
