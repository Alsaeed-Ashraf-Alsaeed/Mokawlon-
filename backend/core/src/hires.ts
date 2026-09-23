// منصة مقاولون — B7: have I hired this contractor, on which projects, and which have I rated.
// Batch 49; no migration.
//
// An engagement is readable by its two parties only (0050's `engagements_party`), so the
// answer for anybody else is the same as for nobody: `hired: false` and an empty list. What
// the app's review button needs per project is `canReview` (0070's `can_review`, the same
// door F2 asks) and whether a review already stands.
import type { Queryer } from './properties.ts';

export interface HireRecord {
  engagementId: string; requestId: string; hiredAt: string; completedAt: string | null; cancelledAt: string | null;
  /** Whether a review of this contractor for this project may be written now (0070's rule). */
  canReview: boolean;
  /** The review I already wrote for it, if any. */
  reviewId: string | null;
}

const iso = (v: unknown): string => new Date(v as string).toISOString();
const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));

export async function myHires(tx: Queryer, contractorId: string): Promise<{ hired: boolean; hires: HireRecord[] }> {
  const { rows } = await tx.query(
    `SELECT e.id, e.request_id, e.hired_at, e.completed_at, e.cancelled_at,
            can_review(app_account_id(), e.contractor_id, e.request_id) AS can_review,
            (SELECT r.id FROM reviews r WHERE r.rater_id = app_account_id() AND r.engagement_id = e.id AND r.deleted_at IS NULL LIMIT 1) AS review_id
       FROM engagements e
      WHERE e.customer_id = app_account_id() AND e.contractor_id = $1
      ORDER BY e.hired_at DESC, e.id DESC`, [contractorId]);
  return {
    hired: rows.length > 0,
    hires: rows.map((r) => ({
      engagementId: String(r.id), requestId: String(r.request_id), hiredAt: iso(r.hired_at), completedAt: isoOrNull(r.completed_at), cancelledAt: isoOrNull(r.cancelled_at),
      canReview: r.can_review === true, reviewId: r.review_id === null || r.review_id === undefined ? null : String(r.review_id),
    })),
  };
}
