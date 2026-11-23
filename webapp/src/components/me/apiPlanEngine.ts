// منصة مقاولون — a project's payment plan on the new backend (W-2p), as the app's API build sends it (plans_api.dart's
// ApiPlanStore.save and .move): E2 and E4, the plan by the project's address and a move by the milestone's own id. The
// doors tell the other party themselves, inside the transaction (0267), and the database completes the project when
// its last milestone is paid (0060), so nothing here rings anyone or records anything. A refusal reads as the app's
// planRefusal reads it.
import { PLAN_REFUSALS, PLAN_STAGE_AMOUNT_TOO_LARGE, PLAN_TOO_MANY_STAGES, planMessage } from "@/lib/api/planMessages";
import { acceptPlan, answerPlanClose, askPlanClose, closePlan, moveStage, rateOtherParty, savePlan, setStagePhotos, stagesBody, withdrawPlanClose } from "@/lib/api/plans";
import { PLAN_RATING_ALREADY } from "@/lib/models/projectPlan";
import { MAX_PLAN_STAGES, MAX_STAGE_AMOUNT, type PlanEngine } from "./planEngine";

/** api_client.dart's `sendMayBeTriedAgain`: no answer at all (status 0), the server's own fault, or a meter is worth another try from the
 *  box; a refusal by name (already rated, not yours, gone, not allowed) would say the same again. */
export const ratingMayBeTriedAgain = (r: { status: number; error: { code: string } }): boolean =>
  r.status === 0 || r.status >= 500 || r.error.code === "rate_limited";

export const apiPlanEngine: PlanEngine = {
  // E2's two caps are refused here too, in the plan's words, before anything is sent — as the app's save does: a draft
  // past them would otherwise meet E2's validator, whose 400 is the generic «أحد الحقول غير صحيح».
  async save(project, stages) {
    if (stages.length > MAX_PLAN_STAGES) return { ok: false, message: PLAN_TOO_MANY_STAGES };
    if (stages.some((s) => s.amount > MAX_STAGE_AMOUNT)) return { ok: false, message: PLAN_STAGE_AMOUNT_TOO_LARGE };
    const sent = await savePlan(project.id, stagesBody(stages));
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  // As the app's ApiPlanStore.move: the evidence first, then the move — a submission is a claim, and its photographs go
  // with it. E5 sets the whole set; a move with none leaves the set the milestone has. Refused there, nothing moves; the
  // move refused after it, the photographs stay on a milestone not submitted, and a retry sends the whole set again.
  // The note always goes, '' included (E4 keeps the previous note only when it gets none).
  async move(project, _plan, stage, next, step) {
    // A milestone this build did not read from the API has no address to move by: said before a byte, as the app says it.
    if (!stage.apiId) return { ok: false, message: "لم تعد هذه المرحلة موجودة" };
    const uploads = step?.uploads ?? [];
    if (uploads.length > 0) {
      const attached = await setStagePhotos(project.id, stage.apiId, uploads);
      if (!attached.ok) return { ok: false, message: planMessage(attached.error) };
    }
    const sent = await moveStage(project.id, stage.apiId, next, step?.note ?? "");
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  // The contractor's evidence goes with the submission on the new backend (`move`'s uploads, E5's checked uploads), as
  // the app sends it — never by address. The board draws Firebase's picker only where `evidence` says, which the
  // contractor's page on the new backend does not, so nothing reaches this.
  async setPhotos() {
    return { ok: false, message: "لا تملك صلاحية هذا الإجراء" };
  },

  // E6 (plan_close): a refusal is plan_close's own — the contractor accepted it (`accepted`) or a milestone started
  // (`stage_started`) — in the app's words (kPlanRefusals).
  async close(project) {
    const sent = await closePlan(project.id);
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  // E7 (plan_close_ask, 0385): a refusal is the door's — nobody agreed to it yet (`never_accepted`, E6's delete is the
  // way) or a milestone started (`stage_started`).
  async askClose(project) {
    const sent = await askPlanClose(project.id);
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  async withdrawClose(project) {
    const sent = await withdrawPlanClose(project.id);
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  // E3 (plan_accept): at the version the board drew. A plan this build did not read from the API has none to name, and
  // is refused before a byte as the door refuses a stale one (`changed`): read it again, then accept.
  async accept(project, plan) {
    if (!plan.structureVersion) return { ok: false, message: PLAN_REFUSALS.changed };
    const sent = await acceptPlan(project.id, plan.structureVersion);
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  // E7 (plan_close_answer, 0385): a refusal is the door's — the customer took the ask back meanwhile (`not_asked`). The
  // contractor's reason for refusing, when they gave one, rides with it to the customer (0386).
  async answerClose(project, agree, reason = "") {
    const sent = await answerPlanClose(project.id, agree, reason);
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  // F4, as the app's completion card files it (ApiPlanStore.rate, then the cubit; the stars, the words and the rated side's four
  // scores, whatever the app's one box composed): `already_reviewed` means the say is on record — written through the profile's
  // composer, or from a page left open — which is no success of THIS send (G1, the app's `RatingSend.already(kPlanRatingAlready)`):
  // the box closes and the page says «سبق أن قيّمت هذا المشروع» once, with no thanks, while the side is marked rated so the prompt
  // stops (`already`, and the board's `ratingCameTo`).
  // Anything else in the plan's words, as planRefusal falls through.
  async rate(project, stars, body = "", criteria = {}) {
    const sent = await rateOtherParty(project.id, stars, body, criteria);
    if (sent.ok) return { ok: true };
    if (sent.error.code === "already_reviewed") return { ok: false, message: PLAN_RATING_ALREADY, again: false, already: true };
    // A refusal by name (403, a 409 other than already_reviewed, any other 4xx) closes the box and the page says it (the app's
    // RatingRefusedException); the rest stays in the box, which says it and keeps everything written (its StateError).
    return { ok: false, message: planMessage(sent.error), again: ratingMayBeTriedAgain(sent) };
  },
};
