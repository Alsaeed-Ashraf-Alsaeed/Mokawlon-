// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { listGoodsCached } from "@/lib/data/goods";
import { GoodCard } from "@/components/GoodCard";
import { PLACES } from "@/lib/cities";
import { FilterSelect } from "@/components/FilterSelect";
import { SinceSelect } from "@/components/SinceSelect";
import { sinceDate } from "@/lib/since";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadMore } from "@/components/layout/LoadMore";
import { CtaBand } from "@/components/layout/CtaBand";

/**
 * The materials marketplace — the page that links every listing together.
 *
 * No `export const revalidate`: reading `searchParams` makes this route dynamic,
 * and a dynamic route has nothing to revalidate. The caching that the export
 * used to imply is real, and sits in `listGoodsCached`.
 */

type Search = Promise<{ city?: string; heavy?: string; since?: string; after?: string }>;

export const metadata: Metadata = {
  title: "سوق المواد والمعدات",
  description:
    "مواد بناء ومعدات معروضة للبيع والإيجار من موردين في السعودية. تصفح حسب المدينة أو اعرض المعدات الثقيلة فقط.",
  alternates: { canonical: "/marketplace" },
};

export default async function MarketplacePage({ searchParams }: { searchParams: Search }) {
  const { city, heavy, since, after } = await searchParams;
  const postedAfter = sinceDate(since);
  const largeEquipment = heavy === "1" ? true : null;

  const { goods, nextCursor } = await listGoodsCached({
    location: city ?? null,
    largeEquipment,
    postedAfter,
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (city) p.set("city", city);
    if (heavy) p.set("heavy", heavy);
    if (postedAfter) p.set("since", since as string);
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/marketplace?${s}` : "/marketplace";
  };

  return (
    <main>
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "سوق المواد" }]}
        eyebrow="السوق"
        title="مواد بناء ومعدات، من موردين في مدينتك"
        lede="حديد وبلوك وخرسانة وسقالات ومعدات ثقيلة — معروضة للبيع والإيجار بأسعار أصحابها وأرقامهم مباشرة، دون وسيط."
      />

      <Container width="wide">
        <Suspense>
          <Toolbar
            count={
              <div className="flex items-center gap-1.5">
                <Filter href={qs({ heavy: undefined, after: undefined })} active={!largeEquipment}>
                  الكل
                </Filter>
                <Filter href={qs({ heavy: "1", after: undefined })} active={largeEquipment === true}>
                  معدات ثقيلة
                </Filter>
              </div>
            }
          >
            <span className="hidden text-sm font-semibold text-ink-faint sm:inline">تصفية:</span>
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-xl sm:flex-row">
              <FilterSelect
                param="city"
                options={PLACES}
                allLabel="كل المدن"
                label="المدينة"
                basePath="/marketplace"
              />
              <SinceSelect basePath="/marketplace" />
            </div>
          </Toolbar>
        </Suspense>

        <div className="pb-[var(--section-y)] pt-9">
          {goods.length === 0 ? (
            <EmptyState
              icon={
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2.5 7.5h11v9h-11z" />
                  <path d="M13.5 10.5h4l3 3v3h-7z" />
                  <circle cx="6.5" cy="18.5" r="1.8" />
                  <circle cx="17" cy="18.5" r="1.8" />
                </svg>
              }
              title="لا توجد عروض مطابقة"
              hint="جرّب مدينة أخرى، أو اعرض كل الأصناف بدل المعدات الثقيلة وحدها."
              action={
                <Link href="/marketplace" className="btn btn-outline">
                  عرض كل السوق
                </Link>
              }
            />
          ) : (
            <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {goods.map((g, i) => (
                <GoodCard key={`${g.sellerPhone}:${g.date}`} good={g} index={i} />
              ))}
            </ul>
          )}

          {nextCursor && <LoadMore href={qs({ after: nextCursor })} />}
        </div>
      </Container>

      <CtaBand
        eyebrow="عندك مواد أو معدات؟"
        title="اعرضها على من يبحث عنها"
        body="الموردون والمقاولون يتصفحون السوق يومياً بحثاً عن مواد ومعدات في مدنهم."
        primary={{ href: "/join", label: "أنشئ حساباً" }}
        secondary={{ href: "/contractors", label: "تصفح المقاولين" }}
      />
    </main>
  );
}

function Filter({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      spinner={false}
      aria-current={active ? "true" : undefined}
      className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-fast ${
        active ? "bg-accent text-white" : "text-ink-muted hover:bg-accent-soft hover:text-accent"
      }`}
    >
      {children}
    </Link>
  );
}
