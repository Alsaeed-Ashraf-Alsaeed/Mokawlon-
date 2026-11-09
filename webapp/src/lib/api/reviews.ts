// منصة مقاولون — a customer's review of a contractor on the new backend (W-6a), as the app's API build asks and files
// it (mobile-app/lib/data/api/reviews_api.dart, ReviewsApi.standingWith and reviewContractor): B7 names every hire
// between the caller and the account, from either side, newest first, each saying whether a review may be written now;
// F1 files one for a job. Signed, by the API's own ids. Each answers by the API's error model; what a refusal means is
// the engine's.
import { apiGet, apiPost, type ApiResult } from "./client";

/** One engagement between the caller and the account B7 was asked of (core's HireRecord, hires.ts). */
export interface Hire {
  engagementId: string;
  /** The project, as F1 takes it (`projectId`). */
  requestId: string;
  hiredAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  /** What the CALLER was on it. */
  role: "customer" | "contractor";
  /** Hired for it, not cancelled, nothing written yet: the database's can_review (0070). */
  canReview: boolean;
  reviewId: string | null;
  /** The project's first 200 characters; '' once the project is deleted. */
  projectSummary: string;
}

/** GET /me/hires/:account (B7): every engagement between the caller and the account, newest first; 401 for nobody. */
export function hiresWith(account: string, fetcher?: typeof fetch): Promise<ApiResult<{ hired: boolean; hires: Hire[] }>> {
  return apiGet(`/me/hires/${encodeURIComponent(account)}`, fetcher);
}

/** F1's body: the project, the stars, the text when there is any. */
export interface ReviewDraft { projectId: string; rate: number; body?: string; criteria?: Partial<Record<string, number>> }

/** POST /contractors/:account/reviews (F1): the review's id. 403 `not_hired` (no hire for that job, whatever the
 *  reason), 409 `already_reviewed`, 409 `conflict` (reason `self`), 400 `validation_failed`. */
export function fileReview(account: string, draft: ReviewDraft, fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiPost(`/contractors/${encodeURIComponent(account)}/reviews`, draft, fetcher);
}
