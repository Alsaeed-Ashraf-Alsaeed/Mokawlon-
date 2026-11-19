// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { directoryHasRatings, listContractorCards } from "@/lib/data/contractorCards";
import { endsTheList } from "@/lib/data/contractorCardsPostgres";
import { ContractorCard } from "@/components/ContractorCard";
import { ContractorFilters } from "@/components/ContractorFilters";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { EmptyState } from "@/components/layout/EmptyState";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { withCursor } from "@/lib/cursorUrl";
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

type Search = Promise<{
  service?: string;
  city?: string;
  sort?: string;
  rating?: string;
  joined?: string;
  verified?: string;
  after?: string;
}>;

/**
 * The `joined=` window in days, as the `date` string the query compares
 * against.
 *
 * `date` is a stringified `DateTime.now()` — "2026-09-04 09:15:22.418000" — so
 * a `YYYY-MM-DD` prefix compares correctly against it: every stamp from that
 * day sorts after the bare date. Nothing here parses the stored value, which is
 * the point; it is compared as the string it is.
 */
function joinedAfterFrom(days: string | undefined): string | null {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0 || n > 3650) return null;
  const since = new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  return since.toISOString().slice(0, 10);
}

/** A rating floor, as the query will use it. Anything outside the offered
 *  range is treated as absent rather than clamped, so a hand-edited URL cannot
 *  produce a filter the control could never have set. */
function minRatingFrom(raw: string | undefined): number | null {
  const n = Number(raw);
  return n === 3 || n === 4 || n === 4.5 ? n : null;
}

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
  const { service, city, sort, rating, joined, verified, after } = await searchParams;

  // The rating sort is offered only when something is actually rated.
  // `ratingScore` is written by the `onReviewWritten` trigger alone, so before
  // the first review every rating query matches zero documents — the home page
  // already falls back to newest for exactly this reason, and a directory that
  // dead-ends on its own sort tab is the same bug one page over. A stale link
  // to `?sort=rating` degrades to newest rather than to an empty page.
  const rated = await directoryHasRatings();
  const minRating = rated ? minRatingFrom(rating) : null;
  // A rating floor implies the rating order — see `ListOptions.minRating`.
  const byRating = rated && (sort === "rating" || minRating !== null);
  const verifiedOnly = verified === "1";
  const joinedAfter = byRating ? null : joinedAfterFrom(joined);

  const { cards: workers, nextCursor } = await listContractorCards({
    service: service ?? null,
    location: city ?? null,
    byRating,
    verifiedOnly,
    minRating,
    joinedAfter,
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (service) p.set("service", service);
    if (city) p.set("city", city);
    if (verifiedOnly) p.set("verified", "1");
    if (minRating !== null) p.set("rating", String(minRating));
    else if (joinedAfter) p.set("joined", joined as string);
    // Carried only while it is actually in effect, so a stale `?sort=rating`
    // does not travel with a cursor that is a date. Redundant once a rating
    // floor is set, which forces the order on its own.
    if (byRating && minRating === null) p.set("sort", "rating");
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/contractors?${s}` : "/contractors";
  };

  // The action's own base URL, as a STRING.
  //
  // A Server Function may only close over serialisable values, and `qs` is a
  // function defined in this component — capturing it throws at render for the
  // whole board. So the URL is built here, where `qs` lives, and the cursor is
  // put on it by `withCursor`, which is a module import rather than captured
  // state.
  const baseHref = qs({ after: undefined });
  // A string, so the Server Function may close over it: see `endsTheList`.
  const pageOneFirst = after ? null : (workers[0]?.href ?? null);

  /**
   * One more page, appended rather than navigated to — see `AppendList`.
   *
   * Defined here, inside the component, so it closes over the filters this
   * render already parsed: the same service, the same city, the same order.
   * A separate action module would have to re-parse the query string, and a
   * second parser is a second chance to disagree with the first — the page
   * would then be showing rows from one query and loading rows from another.
   *
   * Costs exactly what following the link cost: one page of documents, through
   * the same cache, for the cursor the link was carrying.
   */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await listContractorCards({
      service: service ?? null,
      location: city ?? null,
      byRating,
      verifiedOnly,
      minRating,
      joinedAfter,
      cursor,
    });
    if (endsTheList(page, pageOneFirst)) return { rows: null, next: null, href: null };
    return {
      rows: page.cards.map((w, i) => (
        <ContractorCard key={w.href} worker={w} index={i} />
      )),
      next: page.nextCursor,
      href: page.nextCursor ? withCursor(baseHref, page.nextCursor) : null,
    };
  }

  const filtered = Boolean(service || city || verifiedOnly || minRating !== null || joinedAfter);
  // «الأفضل تقييماً» asked for from its top with nothing narrowing it, and nobody in it: the app's page of that order
  // says so in its own two lines (workers_by_rating_page.dart, its empty list with no filter). That order lists the
  // unrated after the rated (core's NULLS LAST), so the list is empty only when the directory is, and nobody is rated
  // yet; asked while nobody is rated, `?sort=rating` is not honoured (`rated`) and the same empty list is the newest
  // one. A filter that matches nobody, or a later page, keeps the directory's words below.
  const noneRatedYet = sort === "rating" && !filtered && !after;
  // Only the facets that *name* something change the heading. A rating floor,
  // a joined-since window or the verified toggle narrow the list without giving
  // it a new name, and "مقاولون" alone read as a heading that had lost its
  // noun.
  const heading =
    service || city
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
                    {/* The app's name for the list in this order: «الأفضل تقييماً», its page's title (workers_by_rating_page.dart). */}
                    <SortLink href={qs({ sort: "rating", after: undefined })} active={byRating}>
                      الأفضل تقييماً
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
            {/* Six controls at 1440: room for each whole («كل», «انضم في أي وقت»), not 576px (V8). */}
            <div className="min-w-0 flex-1 sm:max-w-4xl">
              <ContractorFilters
                service={service}
                city={city}
                sort={byRating && minRating === null ? "rating" : undefined}
                rating={minRating !== null ? String(minRating) : undefined}
                joined={joinedAfter ? joined : undefined}
                verified={verifiedOnly ? "1" : undefined}
                ratingOffered={rated}
              />
            </div>
          </Toolbar>
        </Suspense>

        <div className="pb-[var(--section-y)] pt-9">
          {workers.length === 0 ? (
            <EmptyState
              icon={
                noneRatedYet ? (
                  // The app's star for this state (Icons.star_outline).
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6Z" />
                  </svg>
                ) : (
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="3.6" />
                    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
                  </svg>
                )
              }
              title={noneRatedYet ? "لا يوجد مقاولون مقيّمون بعد" : "لا يوجد مقاولون مطابقون"}
              hint={
                noneRatedYet
                  ? "بمجرد أن يقيّم العملاء المقاولين سيظهر هنا أفضلهم تقييماً."
                  : byRating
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
            <AppendList
              listClassName="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
              initialNext={nextCursor}
              initialHref={nextCursor ? qs({ after: nextCursor }) : null}
              load={loadMore}
              endLabel="وصلت إلى آخر المقاولين المطابقين"
            >
              {workers.map((w, i) => (
                <ContractorCard key={w.href} worker={w} index={i} />
              ))}
            </AppendList>
          )}
        </div>
      </Container>

      <CtaBand
        eyebrow="بدل ما تدور"
        title="اشرح مشروعك مرة واحدة"
        body="يصلك عروض أسعار من مقاولين في مدينتك متخصصين في نوع العمل المطلوب — دون أن تتصل بأحد."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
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
