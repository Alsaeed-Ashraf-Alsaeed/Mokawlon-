// منصة مقاولون — a customer's review of a contractor on the new backend (W-6a), as the app's API build asks and files
// it (mobile-app/lib/data/api/reviews_api.dart, ReviewsApi.standingWith and reviewContractor): B7 names every hire
// between the caller and the account, from either side, newest first, each saying whether a review may be written now;
// F1 files one for a job. Signed, by the API's own ids. Each answers by the API's error model; what a refusal means is
// the engine's.
import { apiGet, apiPost, apiRequest, type ApiResult } from "./client";
import { MAX_RATING_BODY } from "@/lib/models/projectPlan";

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

/** Past the browser's HTTP cache: F5's answer changes the moment the review is filed, and one kept would follow a
 *  sign-out to the next account on the same browser. */
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/** F5's answer: the caller's own review (F2's shape, what they wrote and nothing naming the other party), or null, and
 *  whether one may be written now. */
export interface MyCounterpartyReview {
  review: Record<string, unknown> | null;
  canReview: boolean;
}

/** GET /requests/:id/reviews/mine (F5): the caller's own review of the other party of their hire on this project, and
 *  0389's can_review — the hire ended, done or cancelled, and nothing written yet. 404 `not_found`, one answer, for no
 *  such project, one the caller was never hired on, or somebody else's. Signed, or not sent at all (`signedOnly`). */
export function myCounterpartyReview(project: string, fetcher: typeof fetch = fresh): Promise<ApiResult<MyCounterpartyReview>> {
  return apiRequest<MyCounterpartyReview>("GET", `/requests/${encodeURIComponent(project)}/reviews/mine`, undefined, fetcher, { signedOnly: true });
}

/** POST /contractors/:account/reviews (F1): the review's id. 403 `not_hired` (no hire for that job, whatever the
 *  reason), 409 `already_reviewed`, 409 `conflict` (reason `self`), 400 `validation_failed`. */
export function fileReview(account: string, draft: ReviewDraft, fetcher?: typeof fetch): Promise<ApiResult<{ id: string }>> {
  return apiPost(`/contractors/${encodeURIComponent(account)}/reviews`, draft, fetcher);
}

/** POST /requests/:id/reviews (F4) as «قيّم العميل» sends it (reviews_api.dart's partyReviewToApi): the hired contractor rates the
 *  customer, unnamed (the door reads who from the caller's own side). The stars; the words when there are any, cut to 400 code
 *  points; and each criterion scored by name when any is: the CUSTOMER's four (0505), which the door takes from the hire's
 *  contractor alone. 409 `already_reviewed`; F1's refusals otherwise (`not_hired`, `validation_failed`). */
export function fileCustomerReview(
  project: string,
  draft: { rate: number; body?: string; criteria?: Partial<Record<string, number>> },
  fetcher?: typeof fetch,
): Promise<ApiResult<{ id: string }>> {
  const text = Array.from((draft.body ?? "").trim()).slice(0, MAX_RATING_BODY).join("");
  const scored = Object.keys(draft.criteria ?? {}).length > 0;
  return apiPost(
    `/requests/${encodeURIComponent(project)}/reviews`,
    { rate: draft.rate, ...(text ? { body: text } : {}), ...(scored ? { criteria: draft.criteria } : {}) },
    fetcher,
  );
}
