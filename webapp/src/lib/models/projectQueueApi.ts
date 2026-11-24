// منصة مقاولون — the project queue on the new backend (W-12f): what a row shows, what a decision sends to the API's D21,
// and what its answer means. ProjectQueueApi draws these and decides nothing.
//
// The Firebase half (ProjectQueue) is the model: the projects waiting, each with what an approval vouches for on the
// row — the place, the day, whether it is urgent, the description as the customer wrote it, the trades, the photographs,
// the customer and the budget, and the previous refusal's note — published («اعتماد ونشر») or refused («رفض») with a
// reason the customer reads, one of the presets or typed, and never without one; in its words. On the new backend the
// decision tells the customer and, the first time, the contractors it fits, in the same transaction (D21's 0264).
import type { ApiResult } from "../api/client";
import { riyadhStamp } from "./askedService";
import { decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";

/**
 * One row as the page draws it: only what is shown, so nothing else reaches the browser — not the customer's id, the
 * slug or the type and scope keys. No link to the customer's page, as the Firebase half has by their number: core's
 * D20 does not carry the number («neither screen needs a number to decide»), and no link to the project's page, which
 * on the new backend reads `request_shown`, published projects only, so one waiting here would open as «not found».
 */
export interface ProjectRowApi {
  id: string;
  place: string | null;
  /** The day it was posted, in Riyadh, as the Firebase half prints its stamp's date. */
  day: string;
  isUrgent: boolean;
  details: string;
  services: string[];
  photos: string[];
  customerName: string;
  /** The budget line's two ends; null where the customer stated neither. */
  budget: { min: number; max: number } | null;
  /** The line about an earlier refusal, whole, or null where there is none (`previousLine`): «أُعيد إرساله بعد رفض سابق: …» on a project that
   *  REPLACES a refused or taken-down one (0511, M9), «سبب الرفض السابق: …» on one refused in place. */
  previousLine: string | null;
}

/** The moderators' card of a project that replaces a refused one (`kResentAfterRefusalLine`, request_queue_api_page.dart, 0511). */
export const RESENT_AFTER_REFUSAL = "أُعيد إرساله بعد رفض سابق";

/**
 * What the card says of an earlier refusal (request_queue_api_page.dart, 0511): on a project that REPLACES a refused or taken-down one
 * (D20's `previous` is not null) «أُعيد إرساله بعد رفض سابق: <what that refusal said>», and just «أُعيد إرساله بعد رفض سابق» when it said
 * nothing (a refusal that carried no reason); on one refused in place, as before, «سبب الرفض السابق: <note>» while it has a note.
 */
export function previousLine(previous: { reviewNote: string } | null | undefined, reviewNote: string): string | null {
  if (previous) {
    const said = previous.reviewNote.trim();
    return said === "" ? RESENT_AFTER_REFUSAL : `${RESENT_AFTER_REFUSAL}: ${said}`;
  }
  const kept = given(reviewNote);
  return kept === null ? null : `سبب الرفض السابق: ${kept}`;
}

const given = (s: string | null | undefined): string | null => (s && s.trim() ? s.trim() : null);

/** Core's D20 row, narrowed to the row (`ProjectRowApi`), its trades and place named by the catalogues. */
export function projectRow(
  r: {
    id: string; details: string; reviewNote: string; budgetMin: number; budgetMax: number; isUrgent: boolean;
    sitePhotos: string[]; inspirationPhotos: string[]; customerName: string; postedAt: string;
    /** 0511 (M9), through `replaces`: what the refusal this project answers said, or null for any other project. */
    previous: { reviewNote: string } | null;
  },
  names: { place: string | null; services: string[] },
): ProjectRowApi {
  return {
    id: r.id,
    place: names.place,
    day: riyadhStamp(new Date(r.postedAt)).split(" ")[0] ?? "",
    isUrgent: r.isUrgent,
    details: r.details,
    services: names.services,
    photos: [...r.sitePhotos, ...r.inspirationPhotos],
    customerName: r.customerName,
    budget: r.budgetMin > 0 || r.budgetMax > 0 ? { min: r.budgetMin, max: r.budgetMax } : null,
    previousLine: previousLine(r.previous, r.reviewNote),
  };
}

/**
 * Preset refusal reasons for a project.
 *
 * The property queue's presets come from Art. 7 of the REGA advertising
 * regulation; a project is not an advertisement and has no equivalent law
 * behind it, so these are the things that actually get one turned down.
 * Presets rather than free text alone because the reason is shown verbatim to
 * the customer, and a moderator writing the same sentence forty times writes it
 * differently the fortieth. KEEP IN SYNC with `kProjectRejectReasons` in
 * `mobile-app/lib/ui/pages/request_queue_api_page.dart` (projectQueueApi.test reads both). Both of this site's halves
 * read it here, so the new backend's reaches no Firebase by importing the old one's component.
 */
export const PROJECT_REJECT_REASONS = [
  "الوصف غير كافٍ — اشرح العمل المطلوب بتفصيل أوضح",
  "الصور لا تخص المشروع أو غير واضحة",
  "يحتوي على أرقام تواصل أو روابط داخل النص",
  "الطلب مكرر — لديك مشروع منشور بنفس التفاصيل",
  "محتوى مخالف أو غير مرتبط بأعمال المقاولات",
] as const;

/** A project's note: D21's cap, its column's (0040), as the Firebase half cuts it. */
export const PROJECT_NOTE_MAX = 500;

/** The queue's sentences: the Firebase half's, word for word, and this half's own where that half has none. */
export const PROJECT_QUEUE_COPY = {
  empty: "لا توجد مشاريع بانتظار المراجعة",
  approve: "اعتماد ونشر",
  reject: "رفض",
  noPlace: "مدينة غير محددة",
  urgent: "⚡ عاجل",
  noName: "بدون اسم",
  noteLabel: "سبب الرفض",
  notePlaceholder: "يصل هذا النص لصاحب المشروع — اشرح ما يجب تعديله",
  needsReason: "اكتب سبب الرفض أولاً — يصل نصه لصاحب المشروع",
  // This half's own: a project no longer there for D21 to decide — withdrawn — on its 404. One another moderator
  // decided meanwhile is not refused; the door decides it again (adminDecision, W-12 F1).
  gone: "لم يعد هذا المشروع بانتظار المراجعة",
  // The app's one line for a decision that could not be taken, publishing or refusing (request_queue_api_page.dart's `_decide`).
  failed: "تعذر حفظ القرار، حاول مرة أخرى",
} as const;

/** The budget line's words, the Firebase half's: an end not stated is a dash. */
export const budgetLine = (b: { min: number; max: number }): string => `الميزانية: ${b.min || "—"} – ${b.max || "—"} ريال`;

/**
 * D21's body, or the sentence that stops it: a publication, or a refusal with the reason the customer reads — and none
 * without one, as the Firebase half's refusal waits for it.
 */
export function projectDecisionBody(
  status: "open" | "rejected", reason: string,
): { ok: true; body: { status: "open" } | { status: "rejected"; note: string } } | { ok: false; message: string } {
  if (status === "open") return { ok: true, body: { status } };
  const note = decisionNote(reason, PROJECT_NOTE_MAX);
  return note === null ? { ok: false, message: PROJECT_QUEUE_COPY.needsReason } : { ok: true, body: { status, note } };
}

/** D21's answer (`adminDecision`): not waiting any more on 404 alone; a failure in the app's line. */
export function projectDecisionAnswered(r: ApiResult<unknown>): Decided {
  return answered(r, { gone: PROJECT_QUEUE_COPY.gone, failed: PROJECT_QUEUE_COPY.failed });
}
