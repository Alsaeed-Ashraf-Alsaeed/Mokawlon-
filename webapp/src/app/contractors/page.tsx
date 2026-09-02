import type { Metadata } from "next";
import Link from "next/link";
import { anyRated, listContractorsCached } from "@/lib/data/contractors";
import { ContractorCard } from "@/components/ContractorCard";
import { ContractorFilters } from "@/components/ContractorFilters";

/**
 * The contractor directory — the page that links every profile together, and so
 * how a crawler reaches them at all.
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
  const filtered = Boolean(service || city);
  // The rating sort replaces the `where` clauses rather than joining them, so
  // it cannot be combined with a filter. Resolving that here — filter wins —
  // keeps a stale `?sort=rating&city=…` from rendering the unfiltered list
  // under a heading that claims to be filtered.
  const byRating = rated && sort === "rating" && !filtered;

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

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-6">
      <h1 className="text-xl font-bold">دليل المقاولين</h1>

      <ContractorFilters service={service} city={city} />

      {/* Rating order deliberately ignores the service and city filters — the
          composite index for a filtered rating sort does not exist, and the
          app has the same limitation. */}
      {rated && !filtered && (
        <nav className="mt-4 flex gap-2 text-sm" aria-label="الترتيب">
          <SortLink href={qs({ sort: undefined, after: undefined })} active={!byRating}>
            الأحدث
          </SortLink>
          <SortLink href={qs({ sort: "rating", after: undefined })} active={byRating}>
            الأعلى تقييماً
          </SortLink>
        </nav>
      )}

      {workers.length === 0 ? (
        <p className="mt-10 text-center text-ink-faint">
          لا يوجد مقاولون مطابقون
          {filtered ? " لهذه التصفية، جرّب مدينة أو تخصصاً آخر" : ""}
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {workers.map((w, i) => (
            <ContractorCard key={w.phone} worker={w} index={i} />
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
      aria-current={active ? "true" : undefined}
      className={`rounded-pill px-3 py-1.5 transition-colors duration-fast ${
        active
          ? "bg-accent text-white"
          : "bg-tint text-accent"
      }`}
    >
      {children}
    </Link>
  );
}
