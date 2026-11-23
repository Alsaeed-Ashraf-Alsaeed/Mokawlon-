// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The edit of a project a moderator REFUSED or TOOK DOWN — the app's `RequestFormRejectedEdit` (request_form_page.dart, a27b4b633;
 * pathwalk F14, 22 Nov 2026; the owner: «fix it»; 0511). The form opens on the moderator's reason (for a takedown, «أُخفي هذا المشروع
 * بعد مراجعة بلاغ.»), and its send says what the save does: it makes a NEW project for the moderators' queue and deletes this one (core
 * `editRequest` → `request_replace`, 0511; the owner, 23 Nov 2026: «a user can't edit a project unless a moderator took it down … you
 * will creae a fresh new project and delete the only one»), so the button is the property form's word for the same act, and the note
 * above it says so. There is no other edit: a project that is open, closed by hand or waiting for review is not edited (`edit_locked`).
 * Once the save is in, it says what became of the project in the app's words (`editSavedLine`, `kEditResubmittedLine`; «مشاريعي»'s
 * `_edit` says it too): «أُعيد إرسال طلبك للمراجعة», in a toast, and on the send button's ✓. requestRejectedEdit.test.ts holds every
 * word to the Dart.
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
  /** In place of the reason when a report's takedown hid the project: no moderator wrote one (M14). */
  takenDown: "أُخفي هذا المشروع بعد مراجعة بلاغ.",
  /** The last step's button on this edit. */
  resubmit: "إعادة الإرسال للمراجعة",
  /** What the save does (0511): the old project is deleted and a NEW one goes to the moderators; its offers end. */
  makesNew: "يُرسل المشروع كمشروع جديد للمراجعة، ويُحذف هذا المشروع.",
} as const;

/** `kSendOnceNote` (request_form_page.dart, 0511): said on the post form's last step, before the send — nobody edits a project once it
 *  is sent unless a moderator refused it. The funnel's form and the project form say it alike, word for word. */
export const SEND_ONCE_NOTE = "بعد الإرسال لا يُعدَّل المشروع إلا إذا رفضه المشرف";

/** The line over the send (`request-send-once-note`): the note alone on a new project, and on the edit of a refused or taken-down one
 *  the line that says the save makes a new project, then the note (`_resubmits ? '${makesNew} $kSendOnceNote' : kSendOnceNote`). */
export const sendOnceLine = (existing: { status: AskedServiceStatus; takenDown?: boolean } | undefined | null): string =>
  resubmits(existing) ? `${REJECTED_EDIT.makesNew} ${SEND_ONCE_NOTE}` : SEND_ONCE_NOTE;

/** `_resubmits`: an edit of a project the moderators refused or took down (the only edit there is, 0511). Any other status is no
 *  refusal: a note left on a project they later approved is not one any more. */
export const resubmits = (existing: { status: AskedServiceStatus; takenDown?: boolean } | undefined | null): boolean =>
  existing?.status === "rejected" || (existing?.takenDown ?? false);

/** What the box says under its heading: the moderator's note, trimmed, or the sentence for none. */
export const rejectionText = (note: string): string => {
  const trimmed = note.trim();
  return trimmed === "" ? REJECTED_EDIT.noReason : trimmed;
};

/** The box's words for one project (`_rejectionReason(existing.takenDown ? takenDown : existing.reviewNote.trim())`): the takedown's
 *  own sentence for a report's takedown, no moderator having written one; else the moderator's note. */
export const reasonOf = (existing: { reviewNote: string; takenDown?: boolean }): string =>
  rejectionText(existing.takenDown ? REJECTED_EDIT.takenDown : existing.reviewNote);

/** `kEditResubmittedLine` (full_asked_service_page.dart, eb0329de6): the toast once an edit is saved — its NEW project went to the
 *  moderators' queue (0511) — and the line the send button's ✓ says. */
export const EDIT_RESUBMITTED = "أُعيد إرسال طلبك للمراجعة";

/** `kReplaceSentLine` (full_asked_service_page.dart, 0511; APP-FAIL-TIMEOUT): what the page says when the save's answer never came and
 *  the page READ that the replacement had gone through — it opens the new project and says only that it was sent (the save's own line
 *  stays «أُعيد إرسال طلبك للمراجعة»). */
export const REPLACE_SENT_LINE = "تم الإرسال";

/** `editSavedLine(before)`: what the toast says once an edit is saved: always «أُعيد إرسال طلبك للمراجعة» (0511: the only edit there is
 *  makes a NEW project and sends it to the moderators). The project's state as the form opened stays a parameter, as the Dart's does,
 *  for the callers that name it. */
export const editSavedLine = (_existing?: { status: AskedServiceStatus; takenDown?: boolean } | undefined | null): string => EDIT_RESUBMITTED;

/** The ✓ the send button turns into once the save is in: the site's own short face for a new project («تم الإرسال») and, for an edit
 *  that made a new project, the app's line (an edit that is not a replacement, which no page opens, keeps «تم الحفظ»). */
export const requestDoneFace = (existing: { status: AskedServiceStatus; takenDown?: boolean } | undefined | null): string =>
  !existing ? SENT_FACE.sent : resubmits(existing) ? EDIT_RESUBMITTED : SENT_FACE.saved;

/** The last step's button, as `_RequestFormPageState` words it: «إعادة الإرسال للمراجعة» on a refused or taken-down project's edit,
 *  «حفظ التعديلات» on any other edit, «أنشر طلبك» on a new project. */
export function requestSendLabel(existing: { status: AskedServiceStatus; takenDown?: boolean } | undefined | null): string {
  if (resubmits(existing)) return REJECTED_EDIT.resubmit;
  return existing ? "حفظ التعديلات" : "أنشر طلبك";
}
