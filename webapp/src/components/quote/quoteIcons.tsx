// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The quote sheet's icons, drawn inline: the app's Material icons for each section, field and state (quote_form.dart,
 * full_asked_service_page.dart's bar, my_quote_page.dart's «تعديل عرضك»), as 24-unit outline glyphs in currentColor.
 * No icon package: a dozen paths cost less than one.
 */
const PATHS = {
  payments: "M3 7h18v10H3zM7 12h.01M17 12h.01M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  factCheck: "M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1zM8 6H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2M9 14l2 2 4-4",
  receipt: "M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3",
  timeline: "M4 6h7M4 12h11M4 18h5M15 6h5M18 12h2M12 18h8",
  chat: "M4 5h16v11H8l-4 4z",
  schedule: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z",
  sum: "M17 5H7l5 7-5 7h10",
  close: "M6 6l12 12M18 6L6 18",
  send: "M3 11.5L21 3l-8.5 18-2.2-7.3z M10.3 13.7L21 3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  error: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5v5.5M12 16.5h.01",
  labour: "M4 18h16M6 18v-3a6 6 0 0 1 12 0v3M10 9V5h4v4",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2.2.2-1.3-1.5.4-2.2L14 3l-1 2h-2l-1-2-2.9 1.5.4 2.2L6.2 8.2 4 8l-1 3 2 1-2 1 1 3 2.2-.2 1.3 1.5-.4 2.2L10 21l1-2h2l1 2 2.9-1.5-.4-2.2 1.3-1.5L20 16l1-3z",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  home: "M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  edit: "M4 20h4l10.5-10.5-4-4L4 16zM13.5 6.5l4 4",
  hourglass: "M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9",
  checkCircle: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.7 2.7L16 10",
  undo: "M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2",
  cancel: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6",
  minusCircle: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12h8",
  history: "M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4.5V9H8M12 7.5V12l3 2",
} as const;

export type QuoteIconName = keyof typeof PATHS;

export function QuoteIcon({ name, className = "h-5 w-5", strokeWidth = 1.8 }: { name: QuoteIconName; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
