// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { CSSProperties } from "react";
import { NOTICE_COPY } from "@/lib/models/noticeActions";

/** The two glyphs the app's placeholder wears on this page, by their Material names (notifications_page.dart). */
export type InboxMessageGlyph = "wifi_off_rounded" | "notifications_off_outlined";

/**
 * The disc settling in with the app's overshoot (empty_state.dart `_Disc`: scale 0 → 1 on AppMotion.pop over
 * AppMotion.deliberate, its opacity with it), the sentence and the action rising after it in the stagger (FadeSlideIn at 60
 * and 160 ms). Transform and opacity only, and none of it under reduced motion, where the app draws the disc where it rests
 * (`rise-in` stands still there too). React hoists the sheet once per page (`href` + `precedence`); area styles live in the
 * area's components (BRIEF).
 */
export const INBOX_MESSAGE_CSS = `
@keyframes mk-inbox-disc { from { opacity: 0; transform: scale(0); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: no-preference) {
  .mk-inbox-disc { animation: mk-inbox-disc var(--duration-deliberate) var(--ease-pop) both; }
}
`;

/**
 * The inbox's placeholder (notifications_page.dart `_NotificationsMessage`, over the app's one AppEmptyState): a tinted disc
 * with the glyph, the sentence, and on a failure «إعادة المحاولة». As the app's, `onRetry` is passed only on a failure, so it is
 * also what turns the placeholder from the neutral tone (the brand's tint and accent) to the error's (`EmptyStateTone.error`,
 * #C62828: the site's `--color-danger`). No hooks, so the empty inbox draws it on the server and the error boundary in the
 * browser.
 */
export function InboxMessage({ glyph, message, onRetry }: { glyph: InboxMessageGlyph; message: string; onRetry?: () => void }) {
  const failed = onRetry !== undefined;
  return (
    <div data-inbox-message={failed ? "error" : "neutral"} className="flex flex-col items-center px-6 py-14 text-center">
      <style href="mk-inbox-message" precedence="default">
        {INBOX_MESSAGE_CSS}
      </style>
      <span
        aria-hidden="true"
        data-glyph={glyph}
        className={`mk-inbox-disc grid size-[84px] place-items-center rounded-full ${failed ? "bg-danger/8 text-danger" : "bg-tint text-accent"}`}
      >
        <InboxGlyph glyph={glyph} />
      </span>
      <p
        role={failed ? "alert" : undefined}
        className="rise-in mt-4 max-w-sm text-pretty text-base font-bold leading-relaxed"
        style={{ "--i": 1 } as CSSProperties}
      >
        {message}
      </p>
      {failed && (
        <button
          type="button"
          onClick={onRetry}
          className="rise-in group mt-5 inline-flex items-center gap-2 rounded-xl bg-danger px-6 py-3 text-sm font-bold text-white shadow-[0_10px_24px_-12px_var(--color-danger)] transition-transform duration-fast ease-pop hover:-translate-y-0.5 active:scale-95"
          style={{ "--i": 3 } as CSSProperties}
        >
          {/* The refresh arrow the inbox's footer wears beside the same words, turning once on hover. */}
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 transition-transform duration-medium ease-pop group-hover:-rotate-180" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" />
          </svg>
          {NOTICE_COPY.retry}
        </button>
      )}
    </div>
  );
}

/** Material's two glyphs as strokes, at the app's 38 on its 84 disc: no connection, and a bell silenced. */
function InboxGlyph({ glyph }: { glyph: InboxMessageGlyph }) {
  const c = {
    width: 38,
    height: 38,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (glyph === "wifi_off_rounded")
    return (
      <svg {...c}>
        <path d="M12 19.6h.01" />
        <path d="M8.9 16a4.4 4.4 0 0 1 6.2 0" />
        <path d="M5.5 12.6a9.2 9.2 0 0 1 4.4-2.4M18.5 12.6a9.3 9.3 0 0 0-2.2-1.6" />
        <path d="M2.3 9.2a14 14 0 0 1 4.1-2.7M21.7 9.2a14 14 0 0 0-10.8-3.6" />
        <path d="M3.5 3.5l17 17" />
      </svg>
    );
  return (
    <svg {...c}>
      <path d="M10.3 20.5a2 2 0 0 0 3.4 0" />
      <path d="M8.6 4.3A6 6 0 0 1 18 9.2c0 2.7.6 4.5 1.2 5.7" />
      <path d="M6.2 7.4A6 6 0 0 0 6 9.2c0 4.6-1.6 6.8-2.5 7.8h13.4" />
      <path d="M3.5 3.5l17 17" />
    </svg>
  );
}
