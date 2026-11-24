// منصة مقاولون — the customer's side of the offers on their project, and its negotiation, on the new backend (W-2o), as
// the app's API build sends them (mobile-app/lib/data/api/quotes_api.dart): the decision that hires one (D16), a round
// (D15) and a visit (D17), by either party; and the project confirmed done (D6, requests_writes.dart). Each answers by
// the API's error model; its words are the engine's.
import { apiGet, apiPost, apiRequest, type ApiResult } from "./client";
import { stageHasEnd, type ProposedStage } from "@/lib/models/application";

const quote = (project: string, offer: string) =>
  `/requests/${encodeURIComponent(project)}/applications/${encodeURIComponent(offer)}`;

/** POST …/decision (D16): `approved` hires it — every other undecided quote rejected and the project in progress, in
 *  one decision, the applicants told by the door (0259) — and `rejected` turns it down alone. */
export function decideOffer(project: string, offer: string, decision: "approved" | "rejected", fetcher?: typeof fetch): Promise<ApiResult<{ status: string }>> {
  return apiPost<{ status: string }>(`${quote(project, offer)}/decision`, { decision }, fetcher);
}

/** A round as D15 takes it (the app's roundToApi): a counter with the numbers it states; an acceptance and a refusal
 *  with none — an acceptance accepts the counter it answers (0263); the note with any of them. And the contractor's
 *  milestones re-split to the round's price (0489), on a counter or an acceptance only, never on a refusal: the door
 *  saves them with the round, in its savepoint. */
export function roundBody(r: {
  kind: "counter" | "accepted" | "declined"; price: number; durationDays: number; note: string;
  proposedStages?: readonly ProposedStage[];
}): Record<string, unknown> {
  return {
    kind: r.kind,
    ...(r.kind === "counter" && r.price > 0 ? { price: r.price } : {}),
    ...(r.kind === "counter" && r.durationDays > 0 ? { durationDays: r.durationDays } : {}),
    ...(r.note ? { note: r.note } : {}),
    ...(r.proposedStages && r.kind !== "declined" ? { proposedStages: stagesToApi(r.proposedStages) } : {}),
  };
}

/** Milestones as D13 takes them (`PROPOSED_STAGES_IN`): each by its `stageKey` — the app's stagesToApi. Its end date only
 *  when it has one (0501): D13 reads each milestone whole, so a re-file sends each back with its own `endsOn`, and the door
 *  refuses a dated offer's milestones sent undated (`stages_undated`, the app's a86f48bd7). D15 takes the same list as its OLD
 *  round body and, since 0512, reduces it to `{stageKey, amount}` pairs: a round's `endsOn`, title and days go on the wire as the
 *  app sends them and are never read there. */
export function stagesToApi(stages: readonly ProposedStage[]): Array<Record<string, unknown>> {
  return stages.map((s) => ({
    stageKey: s.id, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note,
    ...(stageHasEnd(s) ? { endsOn: s.endsOn } : {}),
  }));
}

/** POST …/rounds (D15): a round on the negotiation; the door tells the other party (0262). */
export function fileRound(project: string, offer: string, body: Record<string, unknown>, fetcher?: typeof fetch): Promise<ApiResult<{ negotiation: string }>> {
  return apiPost<{ negotiation: string }>(`${quote(project, offer)}/rounds`, body, fetcher);
}

/** PUT …/visit (D17): a proposal at a moment (UTC, as the app's visitToApi sends one), or an answer to the other side's;
 *  the door tells the other party (0262). */
export function setVisit(project: string, offer: string, status: "proposed" | "confirmed" | "declined", visitAt: string | null, fetcher?: typeof fetch): Promise<ApiResult<{ status: string }>> {
  return apiRequest<{ status: string }>("PUT", `${quote(project, offer)}/visit`, status === "proposed" && visitAt ? { status, visitAt } : { status }, fetcher);
}

/** POST /requests/:id/complete (D6): «تم إنجاز المشروع». The server credits the job and tells the hire (0256, 0300);
 *  the title is the name the finished job carries on the contractor's record. */
export function completeProject(project: string, title: string | null, fetcher?: typeof fetch): Promise<ApiResult<{ status: string }>> {
  return apiPost<{ status: string }>(`/requests/${encodeURIComponent(project)}/complete`, title && title.trim() ? { title: title.trim() } : {}, fetcher);
}

/** POST /requests/:id/cancel (0390): «إلغاء المشروع», the customer's alone. Every live hire ends — so both sides rate —
 *  the project closes for good, and the server tells each hired contractor. */
export function cancelProject(project: string, fetcher?: typeof fetch): Promise<ApiResult<{ status: string }>> {
  return apiPost<{ status: string }>(`/requests/${encodeURIComponent(project)}/cancel`, {}, fetcher);
}

/**
 * The contractor whose offer was accepted, for «إلغاء المشروع» asked from «مشاريعي»'s card, which carries no offers (the app's
 * `_cancel`, b061ffde3: «the project's offers are read once for it, on this tap»; a read that fails names «المقاول»). GET
 * /requests/:id/applications (D11), whose `approved` is the accepted quote on every page, wherever it sits in the list: so the
 * page asked for is the smallest (`limit=1`, one row of the app's fifty) and the answer is the same name. '' when the read
 * fails, the project is not the visitor's or nobody is hired: the warning then says «المقاول» (cancelProjectWarning). Never throws.
 */
export async function hiredContractor(project: string, fetcher?: typeof fetch): Promise<string> {
  try {
    const got = await apiGet<{ approved?: { contractor?: { name?: unknown } } | null }>(
      `/requests/${encodeURIComponent(project)}/applications?limit=1`, fetcher,
    );
    const name = got.ok ? got.data.approved?.contractor?.name : undefined;
    return typeof name === "string" ? name.trim() : "";
  } catch {
    return "";
  }
}
