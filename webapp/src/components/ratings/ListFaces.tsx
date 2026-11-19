// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { ReactElement, ReactNode } from "react";
import { CardSkeleton } from "@/components/boards/BoardSkeleton";

/**
 * How a person's lists look while they are read, and when there is nothing to draw — the same on a profile's page, where the
 * server reads the chosen tab (ProfileLists), and on a contractor's page, where the browser does (ProfileListsLive). Plain
 * markup with no state, so both trees draw it.
 */

/** The lists' grid: the boards' cards, three across on a wide screen. */
export const PROFILE_GRID = "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3";

/** The app's _Line: a centred line, and under it what to do about it (`action`: «إعادة المحاولة» when the page did not come).
 *  A plain function, not a component, so the tree it returns is the line itself wherever it is drawn. */
export function listLineFace(text: string, action: ReactNode = null): ReactElement {
  return (
    <div
      data-list-line
      className="rise-in mt-6 flex flex-col items-center gap-4 rounded-3xl border border-dashed border-line bg-card/60 px-6 py-12 text-center"
    >
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="text-ink-faint">
        <rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M8 14h8" />
      </svg>
      <p className="text-sm font-semibold text-ink-muted">{text}</p>
      {action}
    </div>
  );
}

/** Cards shaped like the boards' while the tab is read: the grid the cards land in, so nothing moves when they arrive. */
export function ListSkeleton({ grid = PROFILE_GRID }: { grid?: string }) {
  return (
    <ul aria-hidden="true" data-list-skeleton className={`mt-6 ${grid}`}>
      {[0, 1, 2].map((i) => (
        <CardSkeleton key={i} index={i} />
      ))}
    </ul>
  );
}
