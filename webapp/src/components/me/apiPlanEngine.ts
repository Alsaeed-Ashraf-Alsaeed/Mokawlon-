// منصة مقاولون — a project's payment plan on the new backend (W-2p), as the app's API build sends it (plans_api.dart's
// ApiPlanStore.save and .move): E2 and E4, the plan by the project's address and a move by the milestone's own id. The
// doors tell the other party themselves, inside the transaction (0267), and the database completes the project when
// its last milestone is paid (0060), so nothing here rings anyone or records anything. A refusal reads as the app's
// planRefusal reads it.
import { PLAN_REFUSALS, PLAN_STAGE_AMOUNT_TOO_LARGE, PLAN_TOO_MANY_STAGES, planMessage } from "@/lib/api/planMessages";
import { acceptPlan, answerPlanClose, askPlanClose, closePlan, moveStage, savePlan, stagesBody, withdrawPlanClose } from "@/lib/api/plans";
import { MAX_PLAN_STAGES, MAX_STAGE_AMOUNT, type PlanEngine } from "./planEngine";

export const apiPlanEngine: PlanEngine = {
  // E2's two caps are refused here too, in the plan's words, before anything is sent — as the app's save does: a draft
  // past them would otherwise meet E2's validator, whose 400 is the generic «أحد الحقول غير صحيح».
  async save(project, stages) {
    if (stages.length > MAX_PLAN_STAGES) return { ok: false, message: PLAN_TOO_MANY_STAGES };
    if (stages.some((s) => s.amount > MAX_STAGE_AMOUNT)) return { ok: false, message: PLAN_STAGE_AMOUNT_TOO_LARGE };
    const sent = await savePlan(project.id, stagesBody(stages));
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  async move(project, _plan, stage, next) {
    // A milestone this build did not read from the API has no address to move by: said before a byte, as the app says it.
    if (!stage.apiId) return { ok: false, message: "لم تعد هذه المرحلة موجودة" };
    const sent = await moveStage(project.id, stage.apiId, next, "");
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },

  // The contractor's evidence goes through E5 as checked uploads of their own (`stage_evidence`) — a later batch. Until
  // then the contractor's page on the new backend draws no picker (the board's `evidence`), so nothing reaches this.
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

  // E7 (plan_close_answer, 0385): a refusal is the door's — the customer took the ask back meanwhile (`not_asked`).
  async answerClose(project, agree) {
    const sent = await answerPlanClose(project.id, agree);
    return sent.ok ? { ok: true } : { ok: false, message: planMessage(sent.error) };
  },
};
