// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useTransition } from "react";
import { Spinner } from "@/components/Busy";
import { beginNav, endNav } from "@/lib/navProgress";
import { SINCE_OPTIONS } from "@/lib/since";

/**
 * The "posted within" filter every board shares.
 *
 * Its own component rather than a `FilterSelect`, because that one equates
 * value with label — the city filter's URL *is* the city name — and a window
 * of days has a value ("7") and a label ("آخر أسبوع") that must differ. Same
 * two URL rules as every other filter, though: keep the other params, and drop
 * `after`, because a cursor is a position in one ordered result set and
 * carrying it into a narrower one silently skips a slice.
 */
export function SinceSelect({ basePath }: { basePath: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();
  const current = search.get("since") ?? "";

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  function apply(value: string) {
    const p = new URLSearchParams(search);
    if (value) p.set("since", value);
    else p.delete("since");
    p.delete("after");
    const qs = p.toString();
    startTransition(() => router.push(qs ? `${basePath}?${qs}` : basePath));
  }

  return (
    <label className="relative min-w-0 flex-1">
      <span className="sr-only">تاريخ النشر</span>
      <select
        value={current}
        disabled={pending}
        onChange={(e) => apply(e.target.value)}
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink transition-colors duration-fast hover:border-accent/50 focus:border-accent focus:outline-none disabled:opacity-60"
      >
        <option value="">نُشر في أي وقت</option>
        {SINCE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {pending && (
        <span className="pointer-events-none absolute inset-y-0 start-2.5 flex items-center">
          <Spinner className="size-3.5 text-accent" />
          <span className="sr-only">جارٍ التحديث…</span>
        </span>
      )}
    </label>
  );
}
