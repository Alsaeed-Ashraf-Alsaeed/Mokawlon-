import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { anyRated, listContractorsCached } from "@/lib/data/contractors";
import { ContractorCard } from "@/components/ContractorCard";
import { ContractorFilters } from "@/components/ContractorFilters";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadMore } from "@/components/layout/LoadMore";
import { CtaBand } from "@/components/layout/CtaBand";

/**
 * The contractor directory — the page that links every profile together, and so
 * how a crawler reaches them at all.
 *
 * ## The layout
 *
 * A header band, a sticky filter toolbar with the sort control and the result
 * count in it, then the grid. What it replaced was `<h1 class="text-xl">`
 * followed by a filter row, followed by a second row of sort chips, followed by
 * the grid — four unrelated things stacked with `mt-4` between them, which is
 * how an app screen is built because an app screen has a title bar doing the
 * work this band now does.
 *
 * There is deliberately no `export const revalidate` here. This route reads
 * `searchParams`, which forces dynamic rendering, and a dynamic route has
 * nothing to revalidate — the export that used to sit here was dead from the day
 * it was written, and read as caching that was not happening. The caching is
 * real and lives one layer down, in `listContractorsCached`, keyed by the
 * filters rather than by the URL.
 */

type Search = Promise<{ service?: string; city?: string; sort?: string; after?: string }>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const { service, city } = await searchParams;
  const bits = [service, city].filter(Boolean).join(" في ");
  const title = bits ? `مقاولون ${bits}` : "دليل المقاولين";
  return {
    title,
    description: bits
      ? `تصفح المقاولين${city ? ` في ${city}` : ""}${service ? ` المتخصصين في ${service}` : ""} واطلب عرض سعر.`
      : "تصفح المقاولين الموثوقين حسب المدينة والتخصص، وقارن التقييمات قبل أن تختار.",
    // A filtered listing is a facet of the same directory. Pointing the
    // canonical at the unfiltered page keeps the crawl budget on one URL
    // instead of the combinatorial explosion of service x city.
    alternates: { canonical: "/contractors" },
    robots: bits ? { index: false, follow: true } : undefined,
  };
}

export default async function ContractorsPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { service, city, sort, after } = await searchParams;

  // The rating sort is offered only when something is actually rated.
  // `ratingScore` is written by the `onReviewWritten` trigger alone, so before
  // the first review every rating query matches zero documents — the home page
  // already falls back to newest for exactly this reason, and a directory that
  // dead-ends on its own sort tab is the same bug one page over. A stale link
  // to `?sort=rating` degrades to newest rather than to an empty page.
  const rated = await anyRated();
  const byRating = rated && sort === "rating";

  const { workers, nextCursor } = await listContractorsCached({
    service: service ?? null,
    location: city ?? null,
    byRating,
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (service) p.set("service", service);
    if (city) p.set("city", city);
    // Carried only while it is actually in effect, so a stale `?sort=rating`
    // does not travel with a cursor that is a date.
    if (byRating) p.set("sort", "rating");
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/contractors?${s}` : "/contractors";
  };

  const filtered = Boolean(service || city);
  const heading = filtered
    ? `مقاولون${service ? ` — ${service}` : ""}${city ? ` في ${city}` : ""}`
    : "دليل المقاولين";

  return (
    <main>
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "المقاولون" }]}
        eyebrow="الدليل"
        title={heading}
        lede="تصفح المقاولين الموثوقين حسب المدينة والتخصص، اطّلع على أعمالهم السابقة وتقييماتهم، وتواصل معهم مباشرة."
        action={
          <Link href="/request-quote" className="btn btn-primary">
            اطلب عروض أسعار
          </Link>
        }
      />

      <Container width="wide">
        <Suspense>
          <Toolbar
            count={
              <div className="flex items-center gap-4">
                {rated && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-ink-faint">الترتيب:</span>
                    <SortLink href={qs({ sort: undefined, after: undefined })} active={!byRating}>
                      الأحدث
                    </SortLink>
                    <SortLink href={qs({ sort: "rating", after: undefined })} active={byRating}>
                      الأعلى تقييماً
                    </SortLink>
                  </div>
                )}
                {workers.length > 0 && (
                  <span className="hidden sm:inline">
                    <span className="font-semibold text-ink-muted tabular-nums">
                      {workers.length}
                    </span>{" "}
                    مقاول
                  </span>
                )}
              </div>
            }
          >
            <span className="hidden text-sm font-semibold text-ink-faint sm:inline">تصفية:</span>
            <div className="min-w-0 flex-1 sm:max-w-xl">
              <ContractorFilters
                service={service}
                city={city}
                sort={byRating ? "rating" : undefined}
              />
            </div>
          </Toolbar>
        </Suspense>

        <div className="pb-[var(--section-y)] pt-9">
          {workers.length === 0 ? (
            <EmptyState
              icon={
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="3.6" />
                  <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
                </svg>
              }
              title="لا يوجد مقاولون مطابقون"
              hint={
                byRating
                  ? "الترتيب بالتقييم يعرض من لديهم تقييمات فقط — جرّب «الأحدث»."
                  : filtered
                    ? "جرّب مدينة أو تخصصاً آخر، أو انشر طلبك ويصلك من يناسبه."
                    : "لا توجد نتائج حالياً."
              }
              action={
                <div className="flex flex-wrap justify-center gap-3">
                  {filtered && (
                    <Link href="/contractors" className="btn btn-outline">
                      مسح الفلاتر
                    </Link>
                  )}
                  <Link href="/request-quote" className="btn btn-primary">
                    انشر طلبك
                  </Link>
                </div>
              }
            />
          ) : (
            <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {workers.map((w, i) => (
                <ContractorCard key={w.phone} worker={w} index={i} />
              ))}
            </ul>
          )}

          {nextCursor && <LoadMore href={qs({ after: nextCursor })} />}
        </div>
      </Container>

      <CtaBand
        eyebrow="بدل ما تدور"
        title="اشرح مشروعك مرة واحدة"
        body="يصلك عروض أسعار من مقاولين في مدينتك متخصصين في نوع العمل المطلوب — دون أن تتصل بأحد."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
        secondary={{ href: "/cost-estimator", label: "احسب التكلفة أولاً" }}
      />
    </main>
  );
}

function SortLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      spinner={false}
      aria-current={active ? "true" : undefined}
      className={`rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors duration-fast ${
        active
          ? "bg-accent text-white"
          : "text-ink-muted hover:bg-accent-soft hover:text-accent"
      }`}
    >
      {children}
    </Link>
  );
}
