"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { PLACES } from "@/lib/cities";
import { TRADES } from "@/lib/generated/services";
import { Spinner } from "@/components/Busy";
import { beginNav, endNav } from "@/lib/navProgress";

/**
 * City and trade filters for the directory.
 *
 * The page has read `?service=` and `?city=` since it was written, but nothing
 * on it could set them — the only way in was a `/contractors/[city]/[trade]`
 * landing page arrived at from search. Someone already on the directory had no
 * way to narrow it.
 *
 * Two rules the markup has to get right, both of which are about Firestore
 * reads rather than looks:
 *
 * - **Changing a filter clears `after`.** A cursor is a position in one
 *   ordered result set; carrying it into a different set silently skips an
 *   arbitrary slice of the new one. Dropping it also stops the URL growing a
 *   cursor per filter change, each of which is a fresh uncached query.
 * - **Changing a filter keeps the sort.** The filtered-rating composite
 *   indexes exist now, so a filter change under "الأعلى تقييماً" stays under
 *   it rather than silently snapping back to newest.
 */
export function ContractorFilters({
  service,
  city,
  sort,
}: {
  service?: string;
  city?: string;
  /** Carried through a filter change now that the filtered-rating composite
   *  indexes exist; absent means the default newest-first. */
  sort?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // Same reasoning as FilterSelect: a filter change is a navigation and
  // belongs in the page-level progress bar.
  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  /** Takes the whole next pair, never a patch. `next.service ?? service` reads
   *  naturally and is wrong: clearing a filter passes `undefined`, and `??`
   *  would fall straight back to the value being cleared. */
  function apply(next: { service?: string; city?: string }) {
    const p = new URLSearchParams();
    if (next.service) p.set("service", next.service);
    if (next.city) p.set("city", next.city);
    if (sort) p.set("sort", sort);
    const qs = p.toString();
    startTransition(() => router.push(qs ? `/contractors?${qs}` : "/contractors"));
  }

  // No wrapper panel any more. These live inside the board's `Toolbar` now,
  // which supplies the surface, the border and the sticky behaviour; a second
  // bordered, tinted box nested inside it read as a control panel floating on
  // the page rather than as the page's own filter bar.
  const box =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink transition-colors duration-fast hover:border-accent/50 focus:border-accent focus:outline-none disabled:opacity-60";

  return (
    <div className="min-w-0">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="flex-1">
          <span className="sr-only">التخصص</span>
          <select
            className={box}
            value={service ?? ""}
            disabled={pending}
            onChange={(e) => apply({ service: e.target.value || undefined, city })}
          >
            <option value="">كل التخصصات</option>
            {TRADES.map((t) => (
              <option key={t.label} value={t.label}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex-1">
          <span className="sr-only">المدينة</span>
          <select
            className={box}
            value={city ?? ""}
            disabled={pending}
            onChange={(e) => apply({ service, city: e.target.value || undefined })}
          >
            <option value="">كل المدن</option>
            {/* Index 0 is the sentinel "الكل", which is a filter value in the
                app's own picker and not a place — 451 accounts store it as
                their location. Offering it here would read as a city. */}
            {PLACES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      {(service || city || pending) && (
        <div className="mt-2 flex items-center gap-3">
          {(service || city) && (
            <button
              type="button"
              onClick={() => apply({})}
              disabled={pending}
              className="text-[13px] font-semibold text-accent transition-opacity duration-fast hover:opacity-80 disabled:opacity-60"
            >
              مسح التصفية
            </button>
          )}
          {pending && (
            <span className="flex items-center gap-1.5 text-[13px] text-ink-faint">
              <Spinner className="size-3" />
              جارٍ التحديث…
            </span>
          )}
        </div>
      )}
    </div>
  );
}
