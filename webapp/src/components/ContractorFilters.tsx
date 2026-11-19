// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { TRADES } from "@/lib/generated/services";
import { Spinner } from "@/components/Busy";
import { beginNav, endNav } from "@/lib/navProgress";

/**
 * The directory's filters.
 *
 * ## What each one costs
 *
 * Every control here maps to a Firestore query shape backed by a composite
 * index, because the alternative — fetching a wide page and filtering it in
 * memory — silently lies: a rare filter over a bounded window returns almost
 * nothing and reads as "no contractors match" when the truth is "none in the
 * first fifteen".
 *
 * * **التخصص / المدينة** — equality filters, indexed since the directory
 *   existed.
 * * **التقييم** — a range on `ratingScore`. A range field must be the first
 *   `orderBy`, so choosing a rating floor *switches the sort* to rating; the
 *   control says so rather than silently reordering the page. Free: it rides
 *   the composites the rating sort already uses.
 * * **تاريخ الانضمام** — a range on `date`, which is already the ordered field
 *   under the default sort, so it is free the same way — and for the same
 *   reason it is unavailable while a rating floor owns the ordering.
 * * **موثّق فقط** — an equality filter that needed its own family of eight
 *   composites (service × city × sort). They are in `firestore.indexes.json`
 *   and must be deployed with this: a missing index returns *nothing*, silently.
 *
 * ## The two rules the URL has to keep
 *
 * - **Changing a filter clears `after`.** A cursor is a position in one ordered
 *   result set; carrying it into a different set silently skips an arbitrary
 *   slice of the new one, and grows a fresh uncached query per change.
 * - **Changing a filter keeps the sort**, except where the filter dictates it.
 */

export interface ContractorFilterState {
  service?: string;
  city?: string;
  sort?: string;
  rating?: string;
  joined?: string;
  verified?: string;
}

/** Rating floors offered. Values are the numbers the query uses. */
const RATING_STEPS = [
  { value: "4.5", label: "٤٫٥ نجوم فأعلى" },
  { value: "4", label: "٤ نجوم فأعلى" },
  { value: "3", label: "٣ نجوم فأعلى" },
];

/** Joined-since windows, in days. */
const JOINED_STEPS = [
  { value: "7", label: "آخر أسبوع" },
  { value: "30", label: "آخر ٣٠ يوماً" },
  { value: "90", label: "آخر ٣ أشهر" },
  { value: "365", label: "آخر سنة" },
];

export function ContractorFilters({
  service,
  city,
  sort,
  rating,
  joined,
  verified,
  ratingOffered,
}: ContractorFilterState & {
  /** False until something on the platform carries a rating at all — a filter
   *  that can only ever return nothing is worse than no filter. */
  ratingOffered: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  /** Takes the whole next state, never a patch: clearing a filter passes
   *  `undefined`, and a `??` merge would fall straight back to the value being
   *  cleared. */
  function apply(next: ContractorFilterState) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    // A rating floor forces the rating order, so carrying `sort=` as well would
    // put a redundant param in every shared link.
    if (next.rating) p.delete("sort");
    const qs = p.toString();
    startTransition(() => router.push(qs ? `/contractors?${qs}` : "/contractors"));
  }

  const state: ContractorFilterState = { service, city, sort, rating, joined, verified };
  const set = (patch: ContractorFilterState) => apply({ ...state, ...patch });

  // The rating order, by a floor or by «الأعلى تقييماً» alone, reads no joined-since window (the directory's read drops it;
  // the app's «الأفضل تقييماً» offers the trade, the place, the floor and «الحسابات الموثّقة فقط», and not the window: 30f1c215).
  const ratingActive = Boolean(rating) || sort === "rating";
  const active = [service, city, rating, joined, verified].filter(Boolean).length;

  const box =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink transition-colors duration-fast hover:border-accent/50 focus:border-accent focus:outline-none disabled:opacity-50";

  return (
    <div className="min-w-0 flex-1">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        <label className="min-w-0">
          <span className="sr-only">التخصص</span>
          <select
            className={box}
            value={service ?? ""}
            disabled={pending}
            onChange={(e) => set({ service: e.target.value || undefined })}
          >
            <option value="">كل التخصصات</option>
            {TRADES.map((t) => (
              <option key={t.label} value={t.label}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        {/* A div, not a label: `PlaceCascade` renders a labelled control per
            rung, and a `<label>` wrapping two of them names neither. */}
        <div className="min-w-0">
          {/* المنطقة ← المدينة, replacing one flat select of 139 places in
              which الدرعية and الرياض sat as peers a hundred rows apart. No
              third rung: an account stores a city and no حي.

              The sentinel «الكل» is not offered by the cascade at all — it is a
              filter value in the app's own picker and not a place, and 451
              accounts hold it as their location because a form once offered
              it. Here «كل المناطق» clears the filter instead, which is what
              those people meant. */}
          <PlaceCascade
            mode="filter"
            districts={false}
            disabled={pending}
            selectClassName={box}
            value={{ city: city ?? "", district: "" }}
            onChange={(next) => set({ city: next.city || undefined })}
          />
        </div>

        {ratingOffered && (
          <label className="min-w-0">
            <span className="sr-only">التقييم</span>
            <select
              className={box}
              value={rating ?? ""}
              disabled={pending}
              onChange={(e) =>
                // Picking a floor also drops any joined-since window: the two
                // are ranges on different fields, and only one can lead the
                // ordering.
                set({ rating: e.target.value || undefined, joined: undefined })
              }
            >
              <option value="">أي تقييم</option>
              {RATING_STEPS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="min-w-0">
          <span className="sr-only">تاريخ الانضمام</span>
          <select
            className={box}
            value={joined ?? ""}
            disabled={pending || ratingActive}
            title={
              ratingActive
                ? "غير متاح مع تصفية التقييم — الترتيب بالتقييم"
                : undefined
            }
            onChange={(e) => set({ joined: e.target.value || undefined })}
          >
            <option value="">انضم في أي وقت</option>
            {JOINED_STEPS.map((j) => (
              <option key={j.value} value={j.value}>
                {j.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={verified === "1"}
            disabled={pending}
            onChange={(e) => set({ verified: e.target.checked ? "1" : undefined })}
            className="peer sr-only"
          />
          <span className="grid size-5 place-items-center rounded-md border border-line bg-surface text-white transition-colors duration-fast peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
            <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.5 4.5L19 7" />
            </svg>
          </span>
          <span className="font-medium text-ink-muted">الحسابات الموثّقة فقط</span>
        </label>

        {ratingActive && (
          <span className="text-[13px] text-ink-faint">
            الترتيب: الأعلى تقييماً
          </span>
        )}

        {active > 0 && (
          <button
            type="button"
            onClick={() => apply({})}
            disabled={pending}
            className="text-[13px] font-semibold text-accent transition-opacity duration-fast hover:opacity-80 disabled:opacity-60"
          >
            مسح التصفية ({active})
          </button>
        )}

        {pending && (
          <span className="flex items-center gap-1.5 text-[13px] text-ink-faint">
            <Spinner className="size-3" />
            جارٍ التحديث…
          </span>
        )}
      </div>
    </div>
  );
}
