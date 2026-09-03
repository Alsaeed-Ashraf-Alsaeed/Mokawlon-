import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { listGoodsCached } from "@/lib/data/goods";
import { GoodCard } from "@/components/GoodCard";
import { PLACES } from "@/lib/cities";
import { FilterSelect } from "@/components/FilterSelect";
import { Suspense } from "react";

/**
 * The materials marketplace — the page that links every listing together.
 *
 * No `export const revalidate`: reading `searchParams` makes this route dynamic,
 * and a dynamic route has nothing to revalidate. The caching that the export
 * used to imply is real, and sits in `listGoodsCached`.
 */

type Search = Promise<{ city?: string; heavy?: string; after?: string }>;

export const metadata: Metadata = {
  title: "سوق المواد والمعدات",
  description:
    "مواد بناء ومعدات معروضة للبيع والإيجار من موردين في السعودية. تصفح حسب المدينة أو اعرض المعدات الثقيلة فقط.",
  alternates: { canonical: "/marketplace" },
};

export default async function MarketplacePage({ searchParams }: { searchParams: Search }) {
  const { city, heavy, after } = await searchParams;
  const largeEquipment = heavy === "1" ? true : null;

  const { goods, nextCursor } = await listGoodsCached({
    location: city ?? null,
    largeEquipment,
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (city) p.set("city", city);
    if (heavy) p.set("heavy", heavy);
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/marketplace?${s}` : "/marketplace";
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">
      <h1 className="text-xl font-bold">سوق المواد والمعدات</h1>

      <Suspense>
        <div className="mt-4 max-w-xs">
          <FilterSelect
            param="city"
            options={PLACES}
            allLabel="كل المدن"
            label="المدينة"
            basePath="/marketplace"
          />
        </div>
      </Suspense>

      <nav className="mt-3 flex gap-2 text-sm" aria-label="تصفية">
        <Filter href={qs({ heavy: undefined, after: undefined })} active={!largeEquipment}>
          الكل
        </Filter>
        <Filter href={qs({ heavy: "1", after: undefined })} active={largeEquipment === true}>
          معدات ثقيلة
        </Filter>
      </nav>

      {goods.length === 0 ? (
        <p className="mt-10 text-center text-ink-faint">لا توجد عروض مطابقة</p>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {goods.map((g, i) => (
            <GoodCard key={`${g.sellerPhone}:${g.date}`} good={g} index={i} />
          ))}
        </ul>
      )}

      {nextCursor && (
        <div className="mt-6 text-center">
          <Link
            href={qs({ after: nextCursor })}
            className="inline-block rounded-card border border-accent px-6 py-2.5 font-semibold text-accent"
          >
            عرض المزيد
          </Link>
        </div>
      )}
    </main>
  );
}

function Filter({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-pill px-3 py-1.5 transition-colors duration-fast ${
        active ? "bg-accent text-white" : "bg-tint text-accent"
      }`}
    >
      {children}
    </Link>
  );
}
