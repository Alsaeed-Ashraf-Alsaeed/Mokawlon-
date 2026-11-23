// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The edit of a project a moderator REFUSED — the app's `RequestFormRejectedEdit` (request_form_page.dart, a27b4b633;
 * pathwalk F14, 22 Nov 2026; the owner: «fix it»). The form opens on the moderator's reason, and its send says what the
 * save does: it sends the project back to the moderators' queue (core `editRequest` → `request_resubmit`, 0486), so the
 * button is the property form's word for the same act. Any other edit — open, waiting for review, closed — saves in place
 * and says «حفظ التعديلات». Once the save is in, it says what became of the project in the app's words (eb0329de6's
 * `editSavedLine`, `kEditResubmittedLine`; «مشاريعي»'s `_edit` says it too, 89b2bd629): «أُعيد إرسال طلبك للمراجعة» for the
 * refused project's edit and «تم تعديل الطلب» for any other, in a toast, and the first on the send button's ✓.
 * requestRejectedEdit.test.ts holds every word to the Dart.
 */
import { SENT_FACE } from "@/lib/models/sendWords";
import type { AskedServiceStatus } from "@/lib/models/askedService";

export const REJECTED_EDIT = {
  /** The heading over the moderator's reason, as the moderators' queue and the project plan name it. */
  title: "سبب الرفض",
  /** Under the reason: what to do with it. */
  next: "عدّل ما ذُكر، ثم اضغط «إعادة الإرسال للمراجعة» في الخطوة الأخيرة ليراجعه المشرف من جديد.",
  /** In place of the reason when the moderator gave none (the queue asks for one; a project refused before it did may not
   *  carry one). */
  noReason: "رُفض هذا المشروع دون ذكر سبب.",
  /** The last step's button on this edit. */
  resubmit: "إعادة الإرسال للمراجعة",
} as const;

/** `_resubmits`: an edit of a project the moderators refused. Any other status saves in place, a note left on a project
 *  they later approved included — that is not a refusal any more. */
export const resubmits = (existing: { status: AskedServiceStatus } | undefined | null): boolean => existing?.status === "rejected";

/** What the box says under its heading: the moderator's note, trimmed, or the sentence for none. */
export const rejectionText = (note: string): string => {
  const trimmed = note.trim();
  return trimmed === "" ? REJECTED_EDIT.noReason : trimmed;
};

/** `kEditResubmittedLine` (full_asked_service_page.dart, eb0329de6): the toast once a refused project's edit is saved — it went
 *  back to the moderators' queue (0486) — and the line the send button's ✓ says. Chosen from the project's state when the form
 *  opened (`editSavedLine(before)`), so a read of the page that lands first does not change it. */
export const EDIT_RESUBMITTED = "أُعيد إرسال طلبك للمراجعة";

/** `editSavedLine`'s other word (full_asked_service_page.dart): the toast once any other edit is saved in place. */
export const EDIT_SAVED = "تم تعديل الطلب";

/** `editSavedLine(before)`: what the toast says once an edit is saved, from the project's state as the form opened. */
export const editSavedLine = (existing: { status: AskedServiceStatus } | undefined | null): string =>
  resubmits(existing) ? EDIT_RESUBMITTED : EDIT_SAVED;

/** The ✓ the send button turns into once the save is in: the site's own short face for a new project («تم الإرسال») and for an
 *  edit that saved in place («تم الحفظ»), and the app's line for the refused project's edit, which went back for review. */
export const requestDoneFace = (existing: { status: AskedServiceStatus } | undefined | null): string =>
  !existing ? SENT_FACE.sent : resubmits(existing) ? EDIT_RESUBMITTED : SENT_FACE.saved;

/** The last step's button, as `_RequestFormPageState` words it: «إعادة الإرسال للمراجعة» on a refused project's edit,
 *  «حفظ التعديلات» on any other edit, «أنشر طلبك» on a new project. */
export function requestSendLabel(existing: { status: AskedServiceStatus } | undefined | null): string {
  if (resubmits(existing)) return REJECTED_EDIT.resubmit;
  return existing ? "حفظ التعديلات" : "أنشر طلبك";
}
