import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listContractors } from "@/lib/data/contractors";
import { geoIndex, MIN_FOR_PAGE } from "@/lib/data/geoIndex";
import { ContractorCard } from "@/components/ContractorCard";
import { decodeSegment, jsonLdScript } from "@/lib/safe";
import { abs } from "@/lib/site";

export const revalidate = 3600;

type Params = { params: Promise<{ city: string; trade: string }> };

/**
 * Only pairs at or above the floor get a URL.
 *
 * 1,497 city/trade pairs have at least one contractor; 222 have three or more.
 * Generating all of them would fill the sitemap with pages listing a single
 * result, which compete with the pages that deserve to rank and read as doorway
 * pages in aggregate. The rest stay reachable through the filtered directory.
 */
export async function generateStaticParams() {
  const { pairs } = await geoIndex();
  // Encoded — see the note in `trades/[trade]`.
  // Raw on both segments: Next encodes them when it builds the path.
  return pairs.map((p) => ({ city: p.city, trade: p.trade }));
}

async function pairInfo(city: string, trade: string) {
  const { pairs } = await geoIndex();
  return pairs.find((p) => p.city === city && p.trade === trade) ?? null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await params;
  const city = decodeSegment(p.city);
  const trade = decodeSegment(p.trade);
  const info = await pairInfo(city, trade);
  if (!info) return { title: "غير موجود", robots: { index: false } };

  return {
    title: `${trade} في ${city}`,
    description: `${info.count} ${trade} في ${city}. قارن التقييمات والأسعار واطلب عرض سعر مباشرة عبر مقاولون.`,
    alternates: {
      canonical: `/contractors/${encodeURIComponent(city)}/${encodeURIComponent(trade)}`,
    },
  };
}

export default async function CityTradePage({ params }: Params) {
  const p = await params;
  const city = decodeSegment(p.city);
  const trade = decodeSegment(p.trade);

  const info = await pairInfo(city, trade);
  // A pair below the floor is not a 404 in the data sense, but it has no page —
  // `dynamicParams` would otherwise render one on demand for any pair someone
  // guessed, which is exactly the thin page the floor exists to prevent.
  if (!info || info.count < MIN_FOR_PAGE) notFound();

  const { workers } = await listContractors({ location: city, service: trade, limit: 15 });

  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "المقاولون", item: abs("/contractors") },
      { "@type": "ListItem", position: 2, name: city, item: abs(`/contractors/${encodeURIComponent(city)}`) },
      { "@type": "ListItem", position: 3, name: trade },
    ],
  };

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />

      <nav aria-label="مسار" className="text-sm text-ink-faint">
        <Link href="/contractors" className="hover:text-accent">المقاولون</Link>
        <span className="mx-1.5">/</span>
        <Link href={`/contractors/${encodeURIComponent(city)}`} className="hover:text-accent">{city}</Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-muted">{trade}</span>
      </nav>

      <h1 className="mt-2 text-2xl font-bold">
        {trade} في {city}
      </h1>
      <p className="mt-2 text-ink-muted">
        {info.count.toLocaleString("en-US")} مقاول متخصص في {trade} داخل {city}.
      </p>

      {workers.length === 0 ? (
        <p className="mt-10 text-center text-ink-faint">لا توجد نتائج حالياً</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {workers.map((w, i) => (
            <ContractorCard key={w.phone} worker={w} index={i} />
          ))}
        </ul>
      )}

      <div className="mt-8 flex flex-wrap gap-2 text-sm">
        <Link
          href={`/contractors/${encodeURIComponent(city)}`}
          className="rounded-pill bg-tint px-3 py-1.5 text-accent"
        >
          كل المقاولين في {city}
        </Link>
        <Link
          href={`/contractors?service=${encodeURIComponent(trade)}`}
          className="rounded-pill bg-tint px-3 py-1.5 text-accent"
        >
          {trade} في كل المدن
        </Link>
      </div>
    </main>
  );
}
