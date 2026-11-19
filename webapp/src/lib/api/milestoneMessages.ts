// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What a person reads when one of a project's milestone steps is refused: the APP's sentences, word for word
// (mobile-app/lib/data/api/milestones_api.dart: kMilestoneReasonMessages, kMilestoneFieldMessages, kMilestoneNotFound,
// kMilestoneRateLimited, milestoneFieldOf and milestoneFailureText). The milestones' own names are worded here, as the app words
// them there, because several are words other routes use for other things: an ask already answered or taken back is
// `ask_settled`, never `not_open`, which is D13's word with a sentence of its own (`messages.ts`, area E2's). A refused field names
// which one (`field`), so a sheet says it under that input. projectMilestones.test.ts holds each sentence to the Dart.
import type { ApiError } from "./client";
import { apiMessage } from "./messages";

/** The sentences of the conflicts the seven doors answer (409, by REASON). Each says what to do, in the words of a project's
 *  two people. */
export const MILESTONE_REASON_MESSAGES = {
  not_live: "انتهى العمل على هذا المشروع، فلا تُرسل عليه طلبات ولا ردود",
  other_gone: "حساب الطرف الآخر لم يعد متاحًا، فلا يمكن إرسال طلبات إليه",
  closing: "طُلب إغلاق المشروع، فلا تُضاف مراحل ولا تُعدّل حتى يُرد على الطلب",
  too_many: "بلغ المشروع الحد الأقصى من المراحل",
  not_yours: "هذه المرحلة اقترحها الطرف الآخر، فردّ على اقتراحه بدل تعديله",
  open_ask: "على هذه المرحلة طلب لم يُرد عليه بعد، ردّ عليه أو انتظر الرد أولًا",
  not_active: "لا يمكن ذلك: هذه المرحلة لم يُتفق عليها بعد، أو اكتملت",
  unchanged: "لم تغيّر شيئًا في المرحلة",
  yours: "لا يمكنك الرد على طلب أرسلته بنفسك",
  ask_settled: "سبق الرد على هذا الطلب، أو سُحب",
  stale: "تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ",
} as const satisfies Readonly<Record<string, string>>;

/** The sentences of a refused field (400 `validation_failed`, by the door's REASON), each said under its input. */
export const MILESTONE_FIELD_MESSAGES = {
  bad_title: "اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر",
  bad_details: "التفاصيل أطول من المسموح (500 حرف)",
  bad_dates: "اختر تاريخ البداية وتاريخ النهاية، في حدود عشر سنوات من اليوم",
  dates_reversed: "تاريخ النهاية قبل تاريخ البداية",
  bad_amount: "اكتب مبلغًا من 0 إلى 100,000,000 ريال",
  reason_required: "اكتب سبب الرفض",
  reason_too_long: "السبب أطول من المسموح (280 حرفًا)",
} as const satisfies Readonly<Record<string, string>>;

/** A milestone, an ask or a project chat that is not there for the caller (404): it was never theirs, or a block closed the
 *  chat. */
export const MILESTONE_NOT_FOUND = "تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى";

/** The asking meter (429): twenty an hour and sixty a day per person. */
export const MILESTONE_RATE_LIMITED = "أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا";

/** The fields a refusal can name: the sheet's inputs, and the reason sheet's. */
export type MilestoneField = "title" | "details" | "dates" | "endsOn" | "amount" | "reason";

const has = (table: Readonly<Record<string, string>>, key: string | undefined): key is string =>
  key !== undefined && Object.hasOwn(table, key);

/** Which input a refusal is about, or null when it is about none: a 400 `validation_failed` whose reason is a field's and that
 *  names its field (the app's milestoneFieldOf). */
export function milestoneFieldOf(e: ApiError): MilestoneField | null {
  if (e.code !== "validation_failed" || typeof e.field !== "string" || !has(MILESTONE_FIELD_MESSAGES, e.reason)) return null;
  return e.field as MilestoneField;
}

/** What a person reads when one of the seven calls fails: the doors' own reasons first, then the API's table by code (a block,
 *  the network, a session that ended), and the general line for anything else (the app's milestoneFailureText). */
export function milestoneFailureText(e: ApiError): string {
  if (e.code === "conflict" && has(MILESTONE_REASON_MESSAGES, e.reason)) {
    return MILESTONE_REASON_MESSAGES[e.reason as keyof typeof MILESTONE_REASON_MESSAGES];
  }
  if (e.code === "validation_failed" && has(MILESTONE_FIELD_MESSAGES, e.reason)) {
    return MILESTONE_FIELD_MESSAGES[e.reason as keyof typeof MILESTONE_FIELD_MESSAGES];
  }
  if (e.code === "not_found") return MILESTONE_NOT_FOUND;
  if (e.code === "rate_limited") return MILESTONE_RATE_LIMITED;
  return apiMessage(e);
}
