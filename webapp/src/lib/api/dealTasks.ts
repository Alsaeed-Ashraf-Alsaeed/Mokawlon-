// منصة مقاولون — the deals that wait on the visitor (S-H), on the new backend, as the app's API build asks them
// (mobile-app/lib/data/api/deal_tasks.dart `DealTasks.api`, and deals_api.dart `answer`/`review` for the two calls):
//   GET  /me/deal-tasks          {toAnswer, toRate}   at most ten of each, newest first (deal-task-routes.ts)
//   POST /deals/:id/answer       {accept}             the person named says yes (closes the ad) or no (deal-routes.ts)
//   POST /deals/:id/review       {rate, body?}        the person who took it rates its publisher (property-review-routes.ts)
// Signed, or not sent at all. What a refusal says is the model's (`@/lib/models/dealTasks`, dealFailureText).
import { apiRequest, type ApiResult } from "./client";
import { cutReviewWords, type DealTasksDoors } from "@/lib/models/dealTasks";

/** Past the browser's HTTP cache: the list is read again to be current. */
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

export function readDealTasks(fetcher: typeof fetch = fresh): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("GET", "/me/deal-tasks", undefined, fetcher, { signedOnly: true });
}

export function answerDeal(dealId: string, accept: boolean, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("POST", `/deals/${encodeURIComponent(dealId)}/answer`, { accept }, fetcher, { signedOnly: true });
}

/** The words trimmed and cut to the route's 400 code points, and left out when there are none (deals_api.dart `review`). */
export function reviewDeal(dealId: string, rate: number, body: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  const words = cutReviewWords(body.trim());
  return apiRequest<unknown>(
    "POST", `/deals/${encodeURIComponent(dealId)}/review`, words === "" ? { rate } : { rate, body: words }, fetcher, { signedOnly: true },
  );
}

/** The doors the banner's store uses. */
export const dealTasksDoors: DealTasksDoors = {
  read: () => readDealTasks(),
  answer: (dealId, accept) => answerDeal(dealId, accept),
  review: (dealId, rate, body) => reviewDeal(dealId, rate, body),
};
