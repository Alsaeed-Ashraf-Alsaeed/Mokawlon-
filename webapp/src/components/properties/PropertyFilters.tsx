"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Spinner } from "@/components/Busy";
import { beginNav, endNav } from "@/lib/navProgress";
import { keepDigits } from "@/lib/digits";

/**
 * The board's refinements: order, price, area, rooms, baths.
 *
 * City, type and posted-since live in the toolbar as their own selects; these
 * are the numeric ones, and they share one URL-writing rule set with them —
 * keep every other param, drop `after`, because a cursor is a position in one
 * ordered result set and carrying it into a narrower one silently skips a
 * slice. Price is typed then applied, not applied per keystroke: a range with
 * two ends and a Firestore read behind each change would otherwise fire on
 * every digit.
 *
 * What each costs is written on the query in `lib/data/properties.ts`: the
 * order and the price window are indexed; area, rooms and baths refine each
 * fetched page, as the app does.
 */

export const SORTS = [
  { value: "", label: "الأحدث" },
  { value: "priceAsc", label: "السعر: من الأقل" },
  { value: "priceDesc", label: "السعر: من الأعلى" },
] as const;

const ROOMS = ["1", "2", "3", "4", "5", "6"] as const;

export function PropertyFilters({ basePath }: { basePath: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();

  const [pmin, setPmin] = useState(search.get("pmin") ?? "");
  const [pmax, setPmax] = useState(search.get("pmax") ?? "");
  const [amin, setAmin] = useState(search.get("amin") ?? "");
  const [amax, setAmax] = useState(search.get("amax") ?? "");

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  function push(p: URLSearchParams) {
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

  const box =
    "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink transition-colors duration-fast hover:border-accent/50 focus:border-accent focus:outline-none disabled:opacity-60";

  return (
    <div className="flex w-full flex-wrap items-end gap-x-3 gap-y-3">
      <label className="min-w-[10.5rem] flex-1">
        <span className="mb-1 block text-[11px] font-bold text-ink-faint">الترتيب</span>
        <select
          value={search.get("sort") ?? ""}
          disabled={pending}
          onChange={(e) => set("sort", e.target.value)}
          className={box}
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </label>

      <fieldset className="min-w-[14rem] flex-[1.4]">
        <legend className="mb-1 block text-[11px] font-bold text-ink-faint">السعر (ريال)</legend>
        <div className="flex items-center gap-1.5">
          <input inputMode="numeric" placeholder="من" value={pmin} disabled={pending}
            onChange={(e) => setPmin(keepDigits(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} aria-label="أقل سعر" />
          <span aria-hidden="true" className="text-ink-faint">–</span>
          <input inputMode="numeric" placeholder="إلى" value={pmax} disabled={pending}
            onChange={(e) => setPmax(keepDigits(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} aria-label="أعلى سعر" />
        </div>
      </fieldset>

      <fieldset className="min-w-[12rem] flex-1">
        <legend className="mb-1 block text-[11px] font-bold text-ink-faint">المساحة (م²)</legend>
        <div className="flex items-center gap-1.5">
          <input inputMode="numeric" placeholder="من" value={amin} disabled={pending}
            onChange={(e) => setAmin(keepDigits(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} aria-label="أقل مساحة" />
          <span aria-hidden="true" className="text-ink-faint">–</span>
          <input inputMode="numeric" placeholder="إلى" value={amax} disabled={pending}
            onChange={(e) => setAmax(keepDigits(e.target.value))}
            onKeyDown={(e) => e.key === "Enter" && applyRanges()} className={box} aria-label="أعلى مساحة" />
        </div>
      </fieldset>

      <label className="min-w-[7.5rem]">
        <span className="mb-1 block text-[11px] font-bold text-ink-faint">الغرف</span>
        <select value={search.get("rooms") ?? ""} disabled={pending}
          onChange={(e) => set("rooms", e.target.value)} className={box}>
          <option value="">أي عدد</option>
          {ROOMS.map((r) => <option key={r} value={r}>{r}+ غرف</option>)}
        </select>
      </label>

      <label className="min-w-[7.5rem]">
        <span className="mb-1 block text-[11px] font-bold text-ink-faint">دورات المياه</span>
        <select value={search.get("baths") ?? ""} disabled={pending}
          onChange={(e) => set("baths", e.target.value)} className={box}>
          <option value="">أي عدد</option>
          {ROOMS.slice(0, 5).map((r) => <option key={r} value={r}>{r}+</option>)}
        </select>
      </label>

      <button type="button" onClick={applyRanges} disabled={pending}
        className="btn btn-outline px-4 py-2.5 text-sm disabled:opacity-60">
        {pending ? <Spinner className="size-4" /> : "تطبيق"}
      </button>
    </div>
  );
}
