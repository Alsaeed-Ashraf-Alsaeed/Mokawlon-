// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { TAKEN_DOWN_LABEL } from "@/lib/models/takenDown";

/**
 * The takedown line (the app's `TakenDownPill`, taken_down.dart: `kTakenDownLabel` «أُخفي بعد مراجعة بلاغ» in #B4442F on its own 10% wash,
 * with the struck-through eye): drawn on a project a report's takedown hid, where its owner opens it (0511, the review's L3: the project
 * is READ-ONLY, with this line and the one action «عدّل وأعد الإرسال»). On the project's own page it stands where the hire's card would
 * (`if (_isOwner && s.takenDown) … TakenDownPill()`), aligned to the start.
 */
export function TakenDownPill() {
  return (
    <p
      data-taken-down=""
      className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#B4442F]/10 px-3 py-1.5 text-xs font-bold text-[#B4442F]"
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        <path d="M4 4l16 16" />
      </svg>
      {TAKEN_DOWN_LABEL}
    </p>
  );
}
