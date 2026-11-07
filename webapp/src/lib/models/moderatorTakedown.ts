// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G3 (owner, 6 Nov, first-hand: a moderator's takedown of live content is "Hide it, keep the record"): the moderator's
// «إخفاء المحتوى» on a live property, listing, sponsored advert or open request. NO NEW DOOR: it is the review's own
// rejection (property_review, listing_review, ad_review, request_review accept a live item), so the row is kept with
// the note, it leaves every board and page, and the owner is told by the rejection's notice, which carries the note.
// The words and the reason's bound are phone's and these, agreed (7 Nov): the same refusals on both halves.
import type { ApiResult } from "@/lib/api/client";

export type TakedownKind = "property" | "listing" | "ad" | "request";

export const TAKEDOWN_COPY = {
  button: "إخفاء المحتوى",
  reason: "سبب الإخفاء (يصل لصاحب الإعلان)",
  confirm: "إخفاء",
  cancel: "إلغاء",
  done: "تم إخفاء المحتوى",
  stepUp: "فعّل صلاحيات الإشراف أولاً",
  failed: "تعذر إخفاء المحتوى",
} as const;

/** The reason's bound: trimmed, at least 3 (account_suspend's floor), at most 300 (the tighter of the four routes'). */
export const TAKEDOWN_NOTE_MIN = 3;
export const TAKEDOWN_NOTE_MAX = 300;

const SEGMENT: Record<TakedownKind, string> = { property: "properties", listing: "listings", ad: "ads", request: "requests" };

/** The review route this kind's decision goes to (`/api/v1` is the client's). */
export function takedownPath(kind: TakedownKind, id: string): string {
  return `/admin/${SEGMENT[kind]}/${encodeURIComponent(id)}/decision`;
}

/** The note as sent, or null while it cannot be: trimmed, 3 to 300 characters. */
export function takedownNote(raw: string): string | null {
  const t = raw.trim();
  return t.length >= TAKEDOWN_NOTE_MIN && t.length <= TAKEDOWN_NOTE_MAX ? t : null;
}

/** The body: the review's rejection, with the reason the owner will read. */
export function takedownBody(note: string): { status: "rejected"; note: string } {
  return { status: "rejected", note };
}

/** What the moderator is shown: done, the step-up first (403: not elevated), or the one failure for anything else. */
export function takedownAnswer(r: ApiResult<unknown>): "done" | "stepUp" | "failed" {
  if (r.ok) return "done";
  return r.status === 403 ? "stepUp" : "failed";
}

/** Whether B1's answer is a listed moderator's (`isListedModerator`): the button is drawn for nobody else. */
export function drawsTakedown(r: ApiResult<unknown>): boolean {
  return r.ok && typeof r.data === "object" && r.data !== null && (r.data as { isListedModerator?: unknown }).isListedModerator === true;
}
