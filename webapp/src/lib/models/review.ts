// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * One written review, from `users/{subjectPhone}/reviews/{reviewId}`.
 *
 * The shape is pinned by `firestore.rules` on create — `rate` a number 1–5,
 * `body`/`raterName`/`date` bounded strings, `reply` only ever added later and
 * only by the reviewed contractor. Documents are world-readable, so the profile
 * can show them without a gate to re-apply.
 */
import { asNum, asString } from "./parse";

export interface Review {
  id: string;
  raterPhone: string;
  raterName: string;
  raterImageUrl: string;
  rate: number;
  body: string;
  date: string;
  /** The contractor's one public answer; empty when unanswered. */
  reply: string;
  replyDate: string;
}

export function reviewFromJson(e: Record<string, unknown>, id: string): Review {
  return {
    id,
    raterPhone: asString(e.raterPhone),
    raterName: asString(e.raterName),
    raterImageUrl: asString(e.raterImageUrl),
    // Clamped like the rules clamp it, so a hand-written document cannot paint
    // six stars.
    rate: Math.min(5, Math.max(1, asNum(e.rate, 1))),
    body: asString(e.body),
    date: asString(e.date),
    reply: asString(e.reply),
    replyDate: asString(e.replyDate),
  };
}
