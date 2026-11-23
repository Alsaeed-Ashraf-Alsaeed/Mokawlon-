// منصة مقاولون — a project's payment plan on the new backend (W-2p), as the app's API build sends it (plans_api.dart's
// ApiPlanStore): E2 drafts it, E4 moves one milestone. Each answers by the API's error model; its words are the
// engine's (planMessages.ts).
import { apiPost, apiRequest, type ApiResult } from "./client";
import { MAX_RATING_BODY, MAX_REFUSE_REASON } from "@/lib/models/projectPlan";
import type { ReviewCriteria } from "@/lib/models/reviewCompose";

const plan = (project: string) => `/requests/${encodeURIComponent(project)}/plan`;
/** The first `n` characters of `s` by code point, as the API counts a text's length. */
const upTo = (s: string, n: number): string => Array.from(s).slice(0, n).join("");

/** The date part of a stored due date, as E2 takes it — the app's `_day`: anything that is no day is sent as it is, for
 *  the server to refuse by name (dropping a date would change the milestone). */
export function dueDay(raw: string): string {
  const head = raw.length >= 10 ? raw.slice(0, 10) : raw;
  return /^\d{4}-\d{2}-\d{2}$/.test(head) ? head : raw;
}

/** The milestones as E2 takes them (the app's stagesToApi): each by its key, its title trimmed, its amount, and its due
 *  date as a day when it has one. */
export function stagesBody(stages: { id: string; title: string; amount: number; dueAt: string }[]): Record<string, unknown>[] {
  return stages.map((s) => ({
    id: s.id,
    title: s.title.trim(),
    amount: s.amount,
    ...(s.dueAt.trim() ? { dueAt: dueDay(s.dueAt.trim()) } : {}),
  }));
}

/** PUT /requests/:id/plan (E2): the customer's draft, the schedule as the store now holds it in answer. */
export function savePlan(project: string, stages: Record<string, unknown>[], fetcher?: typeof fetch): Promise<ApiResult<Record<string, unknown>>> {
  return apiRequest<Record<string, unknown>>("PUT", plan(project), { stages }, fetcher);
}

/** DELETE /requests/:id/plan (E6, plan_close): the customer's schedule dropped, before the contractor accepts it and
 *  while every milestone is pending; the door tells the contractor itself. 204 with no body. */
export function closePlan(project: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", plan(project), undefined, fetcher);
}

/** POST /requests/:id/plan/closing (E7, plan_close_ask): the customer asks to delete a schedule the contractor agreed
 *  to; the door tells the contractor itself. A second ask is the first one. */
export function askPlanClose(project: string, fetcher?: typeof fetch): Promise<ApiResult<{ closeAskedAt: string }>> {
  return apiPost<{ closeAskedAt: string }>(`${plan(project)}/closing`, {}, fetcher);
}

/** DELETE /requests/:id/plan/closing (E7, plan_close_withdraw): the customer takes the ask back. 204, also when nothing
 *  was asked. */
export function withdrawPlanClose(project: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest("DELETE", `${plan(project)}/closing`, undefined, fetcher);
}

/** POST /requests/:id/plan/accept (E3, plan_accept): the contractor accepts the schedule AT the version they were shown;
 *  one redrafted since is refused (`changed`). */
export function acceptPlan(project: string, structureVersion: string, fetcher?: typeof fetch): Promise<ApiResult<{ acceptedAt: string }>> {
  return apiPost<{ acceptedAt: string }>(`${plan(project)}/accept`, { structureVersion }, fetcher);
}

/** POST /requests/:id/plan/closing/answer (E7, plan_close_answer): the contractor's answer to the customer's ask — `agree`
 *  deletes the schedule, a refusal leaves it exactly as it is; the door tells the customer either way. A refusal's reason,
 *  when there is one, goes with it and into the customer's notice (0386); an agreement sends none — the door refuses one. */
export function answerPlanClose(project: string, agree: boolean, reason = "", fetcher?: typeof fetch): Promise<ApiResult<{ closed: boolean }>> {
  const why = agree ? "" : upTo(reason.trim(), MAX_REFUSE_REASON);
  return apiPost<{ closed: boolean }>(`${plan(project)}/closing/answer`, why ? { agree, reason: why } : { agree }, fetcher);
}

/** PUT …/stages/:stageId/photos (E5): the milestone's photographs, the whole set, as `stage_evidence` upload ids. */
export function setStagePhotos(project: string, stageId: string, uploadIds: string[], fetcher?: typeof fetch): Promise<ApiResult<{ photos: number }>> {
  return apiRequest<{ photos: number }>("PUT", `${plan(project)}/stages/${encodeURIComponent(stageId)}/photos`, { uploadIds }, fetcher);
}

/** POST …/stages/:stageId/move (E4): one move, and its note — always sent, empty included: E4 keeps the milestone's
 *  previous note when it gets none, which carried the last party's words into this move (the app's finder E-1 L2). */
export function moveStage(project: string, stageId: string, next: string, note: string, fetcher?: typeof fetch): Promise<ApiResult<{ status: string }>> {
  return apiPost<{ status: string }>(`${plan(project)}/stages/${encodeURIComponent(stageId)}/move`, { next, note: note.trim() }, fetcher);
}

/** POST /requests/:id/reviews (F4): the caller rates the OTHER party of their hire on this project, unnamed — the door
 *  reads who from the caller's own side, and tells them itself (0271). The stars; what the reader wrote when they wrote
 *  anything (F4's `body`, 400 at most); and the detailed scores when any was given (F4's `criteria`, each by name — the app's
 *  ApiPlanStore.rate: the rated side's four alone, which the caller has kept, `ratingCriteriaFor`). 409 `already_reviewed`
 *  once one is on record; F1's refusals otherwise (`not_hired`, `validation_failed`). */
export function rateOtherParty(
  project: string,
  rate: number,
  body = "",
  criteria: ReviewCriteria = {},
  fetcher?: typeof fetch,
): Promise<ApiResult<{ id: string }>> {
  const text = upTo(body.trim(), MAX_RATING_BODY);
  const scored = Object.keys(criteria).length > 0;
  return apiPost<{ id: string }>(
    `/requests/${encodeURIComponent(project)}/reviews`,
    { rate, ...(text ? { body: text } : {}), ...(scored ? { criteria } : {}) },
    fetcher,
  );
}
