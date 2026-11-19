// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT'S MILESTONES over the API (backend/api/src/milestone-routes.ts; migrations 0481, 0482 and 0487), as the app's
// mobile-app/lib/data/api/milestones_api.dart sends them. The server holds every rule; these are the browser's calls of its
// seven routes, each of which answers the PAGE as it now stands, which the screens draw:
//   GET   /chats/:id/milestones          the page of the project chat's hire
//   POST  /chats/:id/milestones          «إضافة مرحلة» {title, details, startsOn, endsOn, amount}: a proposal the other side answers
//   PATCH /milestones/:id                the edit sheet, the same body: a proposal of mine revised in place, an agreed one asked
//   POST  /milestones/:id/asks           {kind: done | remove}: «تم الإنجاز» or «حذف المرحلة», which the other side confirms
//   POST  /chats/:id/close               «إغلاق المشروع»: the project closes when the other side accepts
//   POST  /project-asks/:id/answer       {accept, reason, revision}: yes, or no with a reason, to the version of the ask that was
//                                        shown (0487: one revised since is refused `stale`, never agreed to unseen)
//   POST  /project-asks/:id/withdraw     whoever asked takes it back
// Every route is signed-in and party-only. Each answers `ApiResult<MilestonesPage>`: the page, read field by field
// (`milestonesPage`), or the refusal by the API's error model, whose sentence is `milestoneFailureText` (./milestoneMessages).
// A 200 that does not carry a page is not an answer a person can act on: it is answered as the network failing, as the app's
// `_page` throws it, so the screen says so and reads the page again instead of drawing a state nobody sent.
import { apiGet, apiPost, apiRequest, type ApiResult } from "./client";
import { milestoneBody, milestonesPage, type MilestonesPage, type MilestoneValues } from "@/lib/models/projectMilestones";

/** What every one of the seven answers. */
export type MilestonesAnswer = ApiResult<MilestonesPage>;

const seg = (id: string) => encodeURIComponent(id);

/** A route's answer as the page it carries, or the refusal it is. */
async function paged(sent: Promise<ApiResult<unknown>>): Promise<MilestonesAnswer> {
  const r = await sent;
  if (!r.ok) return r;
  const page = milestonesPage(r.data);
  return page ? { ok: true, status: r.status, data: page } : { ok: false, status: r.status, error: { code: "network" } };
}

/** GET /chats/:id/milestones: the page of `chatId`'s hire. 404 for a stranger, a chat a block closed, a chat that is not a
 *  project's, and a pair with no hire on it. */
export function readMilestones(chatId: string, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  return paged(apiGet(`/chats/${seg(chatId)}/milestones`, fetcher));
}

/** POST /chats/:id/milestones: a new milestone, proposed to the other side. */
export function proposeMilestone(chatId: string, values: MilestoneValues, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  return paged(apiPost(`/chats/${seg(chatId)}/milestones`, milestoneBody(values), fetcher));
}

/** PATCH /milestones/:id: `milestoneId` with `values` — a proposal of mine revised in place, an agreed milestone's change
 *  asked (it keeps its values until the other side accepts). */
export function changeMilestone(milestoneId: string, values: MilestoneValues, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  return paged(apiRequest("PATCH", `/milestones/${seg(milestoneId)}`, milestoneBody(values), fetcher));
}

/** POST /milestones/:id/asks {kind: done}: «تم الإنجاز» on an agreed milestone, which the other side confirms. */
export function askMilestoneDone(milestoneId: string, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  return paged(apiPost(`/milestones/${seg(milestoneId)}/asks`, { kind: "done" }, fetcher));
}

/** POST /milestones/:id/asks {kind: remove}: «حذف المرحلة» on an agreed milestone, which the other side agrees to. */
export function askMilestoneRemove(milestoneId: string, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  return paged(apiPost(`/milestones/${seg(milestoneId)}/asks`, { kind: "remove" }, fetcher));
}

/** POST /chats/:id/close: «إغلاق المشروع», which the other side accepts (milestones not done are allowed). */
export function askProjectClose(chatId: string, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  return paged(apiPost(`/chats/${seg(chatId)}/close`, {}, fetcher));
}

/** How the other side answers an ask: yes, or no with a reason; and the version of the ask that was shown. */
export interface ProjectAskAnswer {
  accept: boolean;
  /** A no's reason (1–280 code points once trimmed; the reason sheet checks it). A yes carries none: the door reads a reason
   *  only with a no. */
  reason?: string;
  /** The ask's revision as the page or the card read it (0487), so an answer to what the asker has changed since is refused
   *  (`stale`). Null or none names none: it is sent only when the server sent one, as a server before 0487 refuses a field it
   *  does not know. */
  revision?: number | null;
}

/** POST /project-asks/:id/answer: the other side's answer to `askId`. */
export function answerProjectAsk(askId: string, answer: ProjectAskAnswer, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  const body: Record<string, unknown> = { accept: answer.accept };
  if (!answer.accept) body.reason = (answer.reason ?? "").trim();
  if (typeof answer.revision === "number") body.revision = answer.revision;
  return paged(apiPost(`/project-asks/${seg(askId)}/answer`, body, fetcher));
}

/** POST /project-asks/:id/withdraw: whoever asked `askId` takes it back (a proposal taken back drops its milestone). */
export function withdrawProjectAsk(askId: string, fetcher?: typeof fetch): Promise<MilestonesAnswer> {
  return paged(apiPost(`/project-asks/${seg(askId)}/withdraw`, {}, fetcher));
}
