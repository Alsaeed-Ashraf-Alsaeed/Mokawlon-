// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 * Here they are one bar, sticky under the header so the controls stay
 * reachable through a long result list, and carrying the result count on the
 * opposite end — the number that tells you whether the filter you just applied
 * did anything.
 *
 * The bar is the ui/ `GlassBar`. At rest it lies on the page with a hairline
 * under it; once it sticks, the hairline goes and a lit island of glass fades
 * in behind the controls, so the grid scrolling beneath stays legible without
 * a slab of white across the page. Only that layer moves (opacity and a slight
 * scale), so the bar's own height never changes and the results never jump.
 * `z-30` stays under the header's `z-50` and over the cards.
 *
 * `sticky={false}` is the same row without the glass: a bar that does not
 * stick has nothing to float over.
 *
 * On a phone the trailing side takes a line of its own (`basis-full`, from sm
 * back to its own width at the far end). Squeezed beside the filters it left
 * them a 155px column on /requests, its tabs floating half-way down the four
 * selects. And a phone's bar of stacked selects is too tall to stick: GlassBar
 * measures it and lets it lie in the page (`barSticks`).
 */
import { GlassBar } from "@/components/ui/GlassBar";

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
  const row = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3 py-4">
      {children}
      {count && (
        <div className="ms-auto shrink-0 basis-full text-sm text-ink-faint sm:basis-auto">{count}</div>
      )}
    </div>
  );

  if (!sticky) return <div className="border-b border-line/70">{row}</div>;

  return (
    <GlassBar innerClassName="border-b border-line/70 transition-[border-color] duration-medium group-data-[stuck]/bar:border-transparent sm:px-1">
      {row}
    </GlassBar>
  );
}
