// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The bar a listing's filters sit in.
 *
 * They used to sit loose on the page: two or three `<nav>` rows of pill chips
 * stacked under the title with `mt-3`, `mt-2`, `mt-4`. That is a phone filter
 * sheet — chips exist because a phone has no room for a control with a label —
 * and three rows of them is most of a small screen. On a desktop the same rows
 * are a ragged left edge with no relationship to the results beneath.
 *
 * Here they are one surface with a border, sticky under the header so the
 * controls stay reachable through a long result list, and carrying the result
 * count on the opposite end — the number that tells you whether the filter you
 * just applied did anything.
 *
 * `z-30` sits under the header's `z-50` and over the cards. `backdrop-blur`
 * makes it legible while a grid scrolls beneath it.
 */
export function Toolbar({
  children,
  count,
  sticky = true,
}: {
  children: React.ReactNode;
  /** The trailing side: a result count, a sort control, a view switch. */
  count?: React.ReactNode;
  sticky?: boolean;
}) {
  return (
    <div
      className={`${
        sticky ? "sticky top-[var(--header-h)] z-30" : ""
      } -mx-5 border-b border-line/70 bg-surface/85 px-5 backdrop-blur-md sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 py-4">
        {children}
        {count && (
          <div className="ms-auto shrink-0 text-sm text-ink-faint">{count}</div>
        )}
      </div>
    </div>
  );
}
