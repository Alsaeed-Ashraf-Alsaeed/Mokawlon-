// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useTransition } from "react";
import { beginNav, endNav } from "@/lib/navProgress";
import { PlaceCascade } from "@/components/properties/PlaceCascade";

/**
 * The place cascade, wired to `?city=` and `?district=` on a listing board.
 *
 * `FilterSelect` handles one URL parameter and one flat option list, which was
 * the right shape while a place was one string. It is the wrong shape for a
 * cascade: the two parameters have to move together, because pushing them
 * separately fires a navigation on a URL that still carries the old حي under
 * the new city — a filter describing a place that does not exist, and a billed
 * read for it.
 *
 * `districts` is off for every board whose documents store a city and no حي.
 * Offering the rung there would let somebody narrow to a field the data does
 * not carry, which returns nothing and reads as a broken filter rather than an
 * empty one.
 */
export function PlaceFilter({
  basePath,
  districts = false,
  className,
}: {
  basePath: string;
  districts?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!pending) return;
    beginNav();
    return endNav;
  }, [pending]);

  return (
    <PlaceCascade
      mode="filter"
      districts={districts}
      disabled={pending}
      className={className}
      value={{
        city: search.get("city") ?? "",
        district: districts ? (search.get("district") ?? "") : "",
      }}
      onChange={(next) => {
        const p = new URLSearchParams(search);
        if (next.city) p.set("city", next.city);
        else p.delete("city");
        if (districts && next.city && next.district) {
          p.set("district", next.district);
        } else {
          p.delete("district");
        }
        // A cursor is a position in one ordered result set; carrying it into a
        // different one silently skips a slice.
        p.delete("after");
        const qs = p.toString();
        startTransition(() => router.push(qs ? `${basePath}?${qs}` : basePath));
      }}
    />
  );
}
