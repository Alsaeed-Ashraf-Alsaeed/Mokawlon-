// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The milestones page while its read is on the way, shaped like what is coming: the add on its row, then the timeline — a dot
 * on the line and a card per milestone, its title, its chip, its days and its buttons — beside the side panel on a wide screen, so
 * nothing moves when the page lands. A server component: no script, the stylesheet's pulse (stilled under reduced motion).
 */
import { MeShell } from "@/components/me/MeShell";
import { MILESTONES_PAGE_TITLE } from "@/lib/models/projectMilestones";

const bar = "animate-pulse rounded-full bg-tint/60";

/** The page's skeleton in the page's shell: what the route's loading.tsx draws from the press, and what the page's Suspense draws
 *  while its read runs — the same, so the one gives way to the other with nothing moving. */
export function MilestonesPageFallback() {
  return <MeShell title={MILESTONES_PAGE_TITLE}><MilestonesSkeleton /></MeShell>;
}

export function MilestonesSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
      <div className="min-w-0">
        <div className="mb-5 flex justify-end xl:hidden"><div className={`h-10 w-24 ${bar}`} /></div>
        <ul role="list">
          {Array.from({ length: rows }, (_, i) => (
            <li key={i} className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[2.25rem_minmax(0,1fr)] sm:gap-x-4">
              <div className="relative flex justify-center pt-6">
                {i < rows - 1 && <span aria-hidden="true" className="absolute bottom-0 top-10 w-0.5 rounded-full bg-tint/50" />}
                <span className={`relative z-[1] size-4 ${bar}`} />
              </div>
              <div className="mb-4 rounded-[20px] border border-card-edge bg-card p-4 shadow-[var(--shadow-soft)] sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className={`h-5 w-2/5 ${bar}`} />
                  <div className={`h-6 w-24 ${bar}`} />
                </div>
                <div className={`mt-3 h-4 w-1/2 ${bar}`} />
                <div className={`mt-2 h-3.5 w-1/3 ${bar}`} />
                {i === 0 && <div className="mt-4 flex gap-2"><div className={`h-10 w-24 ${bar}`} /><div className={`h-10 w-20 ${bar}`} /></div>}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="hidden rounded-[var(--radius-panel)] border border-card-edge bg-surface p-5 shadow-[var(--shadow-soft)] xl:block">
        <div className={`h-4 w-full ${bar}`} />
        <div className={`mt-2 h-4 w-3/4 ${bar}`} />
        <div className={`mt-3 h-1.5 w-full ${bar}`} />
        <div className={`mt-5 h-10 w-full ${bar}`} />
      </div>
    </div>
  );
}
