// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Spinner } from "@/components/Busy";
import { beginNav, endNav } from "@/lib/navProgress";
import { keepDigits } from "@/lib/digits";
import { PlaceCascade } from "@/components/properties/PlaceCascade";

/**
 * The board's filters, as one collapsible bar.
 *
 * ## Why it collapses
 *
 * Nine controls laid out flat is a desktop toolbar and a phone catastrophe: on
 * a 390px screen the selects stack one per row and the filters became the whole
 * first screen, pushing the listings — the thing the page is for — entirely
 * below the fold. The phone app answers this with a «فلاتر» chip that opens a
 * sheet; this is the same answer, and it now reads the same on both.
 *
 * Open by default on a wide viewport, where the row costs one line and hiding
 * it would only add a click. Closed on a phone, with the count of what is
 * active on the button, so a collapsed bar can never hide a filter silently.
 *
 * ## What each control costs
 *
 * Written on the query in `lib/data/properties.ts`: city, type and posted-since
 * are indexed equality/range clauses; the order and the price window ride the
 * `…+price` composites; area, rooms and baths refine each fetched page the way
 * liveness does. Price and area are typed then applied rather than fired per
 * keystroke — two ends and a Firestore read behind each change.
 */

export const SORTS = [
  { value: "", label: "الأحدث" },
  { value: "priceAsc", label: "السعر: من الأقل" },
  { value: "priceDesc", label: "السعر: من الأعلى" },
] as const;

const SINCE = [
  { value: "", label: "نُشر في أي وقت" },
  { value: "1", label: "آخر ٢٤ ساعة" },
  { value: "7", label: "آخر أسبوع" },
  { value: "30", label: "آخر ٣٠ يوماً" },
  { value: "90", label: "آخر ٣ أشهر" },
] as const;

const COUNTS = ["1", "2", "3", "4", "5", "6"] as const;

/** The params this bar owns — what "clear" clears and what the badge counts. */
const OWNED = ["city", "district", "type", "since", "sort", "pmin", "pmax", "amin", "amax", "rooms", "baths"] as const;

export function PropertyFilters({
  basePath,
  typeOptions,
  trailing,
}: {
  basePath: string;
  typeOptions: string[];
  /** Pinned to the far end of the toggle row — the map link and the result
   *  count, which belong on the same line as the control that changes them. */
  trailing?: React.ReactNode;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();

  const [open, setOpen] = useState(
    // Wide viewports show the bar; phones start collapsed. Decided in the
    // initialiser so the first paint is already right and it never flashes.
    () => typeof window === "undefined" || window.innerWidth >= 1024,
  );

  const [pmin, setPmin] = useState(search.get("pmin") ?? "");
  const [pmax, setPmax] = useState(search.get("pmax") ?? "");
  const [amin, setAmin] = useState(search.get("amin") ?? "");
  const [amax, setAmax] = useState(search.get("amax") ?? "");

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  const active = OWNED.filter((k) => search.get(k)).length;

  function push(p: URLSearchParams) {
    // A cursor is a position in one ordered result set; carrying it into a
    // different one silently skips a slice.
    p.delete("after");
    const qs = p.toString();
    startTransition(() => router.push(qs ? `${basePath}?${qs}` : basePath));
  }

  function set(key: string, value: string) {
    const p = new URLSearchParams(search);
    if (value) p.set(key, value);
    else p.delete(key);
    push(p);
  }

  function applyRanges() {
    const p = new URLSearchParams(search);
    for (const [k, v] of [["pmin", pmin], ["pmax", pmax], ["amin", amin], ["amax", amax]] as const) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    push(p);
  }

  function clearAll() {
    const p = new URLSearchParams(search);
    for (const k of OWNED) p.delete(k);
    setPmin(""); setPmax(""); setAmin(""); setAmax("");
    push(p);
  }

  const box =
    "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink transition-colors duration-fast hover:border-accent/50 focus:border-accent focus:outline-none disabled:opacity-60";
  const legend = "mb-1 block text-[11px] font-bold text-ink-faint";

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold transition-colors duration-fast ${
            active > 0
              ? "border-accent bg-accent-soft text-accent"
              : "border-line bg-surface text-ink-muted hover:text-accent"
          }`}
        >
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          الفلاتر
          {active > 0 && (
            <span className="rounded-full bg-accent px-1.5 py-0.5 text-[11px] tabular-nums text-white">
              {active}
            </span>
          )}
          <svg
            aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"
            className={`transition-transform duration-fast ${open ? "rotate-180" : ""}`}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>

        {active > 0 && (
          <button
            type="button"
            onClick={clearAll}
            disabled={pending}
            className="text-[13px] font-semibold text-accent transition-opacity duration-fast hover:opacity-80 disabled:opacity-60"
          >
            مسح الكل
          </button>
        )}
        {pending && <Spinner className="size-3.5 text-accent" />}

        {trailing && (
          <div className="ms-auto flex items-center gap-3">{trailing}</div>
        )}
      </div>

      {open && (
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-line/60 pt-3 sm:grid-cols-3 xl:grid-cols-6">
          {/* Three rungs, so it takes the width of three. المنطقة ← المدينة ←
              الحي replaced one flat select of 139 places that stopped at a city
              of seven million people — see `PlaceCascade`. */}
          <div className="col-span-2 min-w-0 sm:col-span-3 xl:col-span-3">
            <PlaceCascade
              mode="filter"
              disabled={pending}
              selectClassName={box}
              labelClassName={legend}
              value={{
                city: search.get("city") ?? "",
                district: search.get("district") ?? "",
              }}
              onChange={(next) => {
                // One push for both, not two: setting them separately would
                // fire a navigation on a URL that still carries the old
                // district under the new city, and bill a read for it.
                const p = new URLSearchParams(search);
                if (next.city) p.set("city", next.city);
                else p.delete("city");
                if (next.city && next.district) p.set("district", next.district);
                else p.delete("district");
                push(p);
              }}
            />
          </div>

          <label className="min-w-0">
            <span className={legend}>نوع العقار</span>
            <select className={box} value={search.get("type") ?? ""} disabled={pending}
              onChange={(e) => set("type", e.target.value)}>
              <option value="">كل الأنواع</option>
              {typeOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>

          <label className="min-w-0">
            <span className={legend}>تاريخ النشر</span>
            <select className={box} value={search.get("since") ?? ""} disabled={pending}
              onChange={(e) => set("since", e.target.value)}>
              {SINCE.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>

          <label className="min-w-0">
            <span className={legend}>الترتيب</span>
            <select className={box} value={search.get("sort") ?? ""} disabled={pending}
              onChange={(e) => set("sort", e.target.value)}>
              {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>

          <label className="min-w-0">
            <span className={legend}>الغرف</span>
            <select className={box} value={search.get("rooms") ?? ""} disabled={pending}
              onChange={(e) => set("rooms", e.target.value)}>
              <option value="">أي عدد</option>
              {COUNTS.map((r) => <option key={r} value={r}>{r}+ غرف</option>)}
            </select>
          </label>

          <label className="min-w-0">
            <span className={legend}>دورات المياه</span>
            <select className={box} value={search.get("baths") ?? ""} disabled={pending}
              onChange={(e) => set("baths", e.target.value)}>
              <option value="">أي عدد</option>
              {COUNTS.slice(0, 5).map((r) => <option key={r} value={r}>{r}+</option>)}
            </select>
          </label>

          <fieldset className="col-span-2 min-w-0 sm:col-span-3">
            <legend className={legend}>السعر (ريال)</legend>
            <div className="flex items-center gap-1.5">
              <input inputMode="numeric" placeholder="من" value={pmin} disabled={pending} aria-label="أقل سعر"
                onChange={(e) => setPmin(keepDigits(e.target.value))}
                onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} />
              <span aria-hidden="true" className="text-ink-faint">–</span>
              <input inputMode="numeric" placeholder="إلى" value={pmax} disabled={pending} aria-label="أعلى سعر"
                onChange={(e) => setPmax(keepDigits(e.target.value))}
                onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} />
            </div>
          </fieldset>

          <fieldset className="col-span-2 min-w-0 sm:col-span-2">
            <legend className={legend}>المساحة (م²)</legend>
            <div className="flex items-center gap-1.5">
              <input inputMode="numeric" placeholder="من" value={amin} disabled={pending} aria-label="أقل مساحة"
                onChange={(e) => setAmin(keepDigits(e.target.value))}
                onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} />
              <span aria-hidden="true" className="text-ink-faint">–</span>
              <input inputMode="numeric" placeholder="إلى" value={amax} disabled={pending} aria-label="أعلى مساحة"
                onChange={(e) => setAmax(keepDigits(e.target.value))}
                onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} />
            </div>
          </fieldset>

          <div className="col-span-2 flex items-end sm:col-span-1">
            <button type="button" onClick={applyRanges} disabled={pending}
              className="btn btn-primary w-full px-4 py-2.5 text-sm disabled:opacity-60">
              {pending ? <Spinner className="size-4" /> : "تطبيق"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
