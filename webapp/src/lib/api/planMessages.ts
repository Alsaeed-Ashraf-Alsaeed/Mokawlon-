// منصة مقاولون — what a person reads when the new backend refuses a step of the payment plan (W-2p): the APP's
// sentences, word for word (mobile-app/lib/data/api/plans_api.dart's kPlanRefusals and planRefusal, and
// project_plan_model.dart's two caps). The plan's own names are worded here, as the app words them there, because
// several are words other routes could use for other things (`finished`, `changed`, `empty`), and the plan's thirty
// milestones are not an offer's twelve. planFlow.test.ts holds each to the Dart.
import type { ApiError } from "./client";
import { apiMessage } from "./messages";

export const PLAN_REFUSALS: Readonly<Record<string, string>> = {
  // E2
  no_hire: "خطة المراحل متاحة لمشروع قيد التنفيذ مع مقاول",
  finished: "اكتملت خطة هذا المشروع ولم يعد تعديلها ممكنًا",
  // G6 (0381): a completed project's draft changed a milestone of the handover.
  handover_kept: "لا يمكن تغيير مراحل ما قبل التسليم، تُضاف الأعمال الإضافية بعدها",
  stage_started_kept: "لا يمكن حذف مرحلة بدأ تنفيذها",
  stage_started_frozen: "لا يمكن تغيير مبلغ أو اسم أو موعد مرحلة بدأ تنفيذها",
  // E3
  empty: "لا توجد مراحل في الخطة للموافقة عليها",
  changed: "تغيّرت الخطة منذ فتحتها، راجعها ثم وافق عليها",
  // E4
  unaccepted: "لم يوافق المقاول على الخطة بعد",
  // E7 (0385): while the customer's ask to delete the schedule stands, no milestone moves.
  close_asked: "طلب العميل حذف الخطة، فوافق على الحذف أو ارفضه أولًا",
  // E6 (plan_close, 0376): the customer deletes a schedule alone only before the contractor accepts it, every milestone
  // pending. After that it goes by E7's ask, so `accepted` says it needs the contractor, not that it cannot go.
  accepted: "وافق المقاول على الخطة، فلا تُحذف إلا بموافقته",
  stage_started: "بدأ تنفيذ مرحلة من الخطة، فلم يعد حذفها ممكنًا",
  // E7 (plan_close_ask / plan_close_answer, 0385).
  never_accepted: "لم يوافق المقاول على الخطة بعد، فيمكنك حذفها مباشرة",
  not_asked: "لم يعد هناك طلب لحذف الخطة",
  // E5
  too_many_photos: "يمكن إرفاق ست صور بالمرحلة كحد أقصى",
  duplicate_photo: "أُرفقت الصورة نفسها مرتين",
  unknown_photo: "تعذر إرفاق إحدى الصور، أعد رفعها",
  evidence_frozen: "لا يمكن تغيير صور مرحلة بعد اعتمادها",
};

/** The plan's two caps, said before anything is sent (project_plan_model.dart). */
export const PLAN_TOO_MANY_STAGES = "يمكن تقسيم الخطة إلى 30 مرحلة كحد أقصى";
export const PLAN_STAGE_AMOUNT_TOO_LARGE = "لا يمكن أن يتجاوز مبلغ المرحلة الواحدة مئة مليون ريال";

/** The sentence for a plan refusal, as the app's planRefusal chooses it: a conflict by its reason, the plan routes' own
 *  codes by theirs, else apiMessage. */
export function planMessage(e: ApiError): string {
  if (e.code === "conflict" && typeof e.reason === "string" && Object.hasOwn(PLAN_REFUSALS, e.reason)) return PLAN_REFUSALS[e.reason];
  if (e.code === "too_many_stages") return PLAN_TOO_MANY_STAGES;
  if (e.code === "move_not_allowed") return "لا يمكنك نقل هذه المرحلة إلى هذه الحالة";
  if (e.code === "forbidden") return "لا تملك صلاحية هذا الإجراء";
  return apiMessage(e);
}
