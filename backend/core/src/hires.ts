// منصة مقاولون — B7: have we worked together, on which projects, and which have I rated.
// Batch 49; no migration. Symmetric since the 49 fix (mokawlon-c8): the caller may be either
// party — a customer asking about a contractor, or a contractor asking about their customer —
// because everything beneath is already two-sided: 0050 writes both `engagement_parties` rows,
// `can_review` answers for either rater, and 0272 lets a customer be rated. A read that hard-
// coded the customer side was the one layer answering `hired:false` to a contractor.
//
// An engagement is readable by its two parties only (0050's `engagements_party`), so the
// answer for anybody else is the same as for nobody: `hired: false` and an empty list. What
// the app's review button needs per project is `canReview` (0070's `can_review`, the same
// door F2 asks) and whether a review already stands.
import type { Queryer } from './properties.ts';

export interface HireRecord {
  engagementId: string; requestId: string; hiredAt: string; completedAt: string | null; cancelledAt: string | null;
  /** My side of it: 'customer' when I hired them, 'contractor' when they hired me. */
  role: 'customer' | 'contractor';
  /** Whether a review of the other party for this project may be written now (0070's rule). */
  canReview: boolean;
  /** The review I already wrote for it, if any. */
  reviewId: string | null;
  /** The first 200 characters of the project's description — what the review composer names
   *  the project by. '' once the customer has deleted the project: its text is withdrawn, the
   *  engagement is not. Both parties could read it on the project itself (D2, D10, D18). */
  projectSummary: string;
}

const iso = (v: unknown): string => new Date(v as string).toISOString();
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));

export async function myHires(tx: Queryer, otherId: string): Promise<{ hired: boolean; hires: HireRecord[] }> {
  // Through the party rows: mine, with them as the counterparty — whichever side I was on.
  const { rows } = await tx.query(
    `SELECT e.id, e.request_id, e.hired_at, e.completed_at, e.cancelled_at, p.role,
            can_review(app_account_id(), p.counterparty_id, e.request_id) AS can_review,
            (SELECT r.id FROM reviews r WHERE r.rater_id = app_account_id() AND r.engagement_id = e.id AND r.deleted_at IS NULL LIMIT 1) AS review_id,
            -- A scalar read, not a join: a project the caller cannot read (or one deleted) must
            -- blank its summary, never drop the engagement from the answer.
            (SELECT left(q.details, 200) FROM requests q WHERE q.id = e.request_id AND q.deleted_at IS NULL) AS project_summary
       FROM engagement_parties p
       JOIN engagements e ON e.id = p.engagement_id
      WHERE p.account_id = app_account_id() AND p.counterparty_id = $1
      ORDER BY e.hired_at DESC, e.id DESC`, [otherId]);
  return {
    hired: rows.length > 0,
    hires: rows.map((r) => ({
      engagementId: String(r.id), requestId: String(r.request_id), hiredAt: iso(r.hired_at), completedAt: isoOrNull(r.completed_at), cancelledAt: isoOrNull(r.cancelled_at),
      role: String(r.role) === 'contractor' ? 'contractor' : 'customer',
      canReview: r.can_review === true, reviewId: r.review_id === null || r.review_id === undefined ? null : String(r.review_id),
      projectSummary: r.project_summary === null || r.project_summary === undefined ? '' : String(r.project_summary),
    })),
  };
}
