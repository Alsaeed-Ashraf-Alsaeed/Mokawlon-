import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { listContractors } from "@/lib/data/contractors";
import { geoIndex } from "@/lib/data/geoIndex";
import { TRADES } from "@/lib/generated/services";
import { ContractorCard } from "@/components/ContractorCard";
import { TradeIcon } from "@/components/TradeIcon";
import { decodeSegment, jsonLdScript } from "@/lib/safe";
import { contractorsItemList } from "@/lib/seo";
import { abs } from "@/lib/site";

export const revalidate = 3600;

type Params = { params: Promise<{ trade: string }> };

/**
 * Encoded, because that is what this version of Next matches an incoming
 * request path against — a raw Arabic value here produces prerendered routes at
 * literally-Arabic paths that no percent-encoded request ever reaches, and every
 * live URL 404s. The page decodes it back with `decodeSegment`: at build time
 * the param is this string verbatim, at request time it is the already-decoded
 * segment, and a total decode is correct for both.
 */
export async function generateStaticParams() {
  // Raw, not encoded. Next encodes each segment itself when it builds the
  // path, so a pre-encoded value here generates the page at a
  // double-encoded URL — which no real request ever matches, and every
  // landing page 404s in production while working locally on the
  // render-on-demand path.
  return TRADES.map((t) => ({ trade: t.label }));
}

const known = (trade: string) => TRADES.find((t) => t.label === trade) ?? null;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const trade = decodeSegment((await params).trade);
  if (!known(trade)) return { title: "تخصص غير موجود", robots: { index: false } };
  return {
    title: `${trade} في السعودية`,
    description: `تصفح المقاولين المتخصصين في ${trade} في السعودية، حسب المدينة، مع التقييمات وطلب عرض السعر.`,
    alternates: { canonical: `/trades/${encodeURIComponent(trade)}` },
  };
}

export default async function TradePage({ params }: Params) {
  const trade = decodeSegment((await params).trade);
  const meta = known(trade);
  if (!meta) notFound();

  const [{ workers }, { pairs }] = await Promise.all([
    listContractors({ service: trade, limit: 12 }),
    geoIndex(),
  ]);

  // Where this trade actually has enough contractors to be worth a page.
  const cities = pairs.filter((p) => p.trade === trade).slice(0, 15);

  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "التخصصات", item: abs("/trades") },
      { "@type": "ListItem", position: 2, name: trade },
    ],
  };

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />
      {workers.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLdScript(contractorsItemList(workers, `${trade} في السعودية`)),
          }}
        />
      )}

      <nav aria-label="مسار" className="text-sm text-ink-faint">
        <Link href="/trades" className="hover:text-accent">التخصصات</Link>
        <span className="mx-1.5">/</span>
        <span className="text-ink-muted">{trade}</span>
      </nav>

      <div className="mt-2 flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-tint text-accent">
          <TradeIcon icon={meta.icon} size={24} />
        </span>
        <h1 className="text-2xl font-bold">{trade}</h1>
      </div>

      {cities.length > 0 && (
        <section className="mt-7">
          <h2 className="text-lg font-bold">حسب المدينة</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {cities.map((c) => (
              <li key={c.city}>
                <Link
                  href={`/contractors/${encodeURIComponent(c.city)}/${encodeURIComponent(trade)}`}
                  className="inline-flex items-center gap-1.5 rounded-pill bg-tint px-3 py-1.5 text-sm text-accent transition-transform duration-fast hover:-translate-y-0.5"
                >
                  {c.city}
                  <span className="text-xs text-accent/70 tabular-nums">{c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-lg font-bold">مقاولون في هذا التخصص</h2>
        {workers.length === 0 ? (
          <p className="mt-6 text-center text-ink-faint">لا توجد نتائج حالياً</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {workers.map((w, i) => (
              <ContractorCard key={w.phone} worker={w} index={i} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
