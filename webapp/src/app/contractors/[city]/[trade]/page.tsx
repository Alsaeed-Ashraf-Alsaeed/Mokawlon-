import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { listContractors } from "@/lib/data/contractors";
import { geoIndex, MIN_FOR_PAGE } from "@/lib/data/geoIndex";
import { ContractorCard } from "@/components/ContractorCard";
import { decodeSegment, jsonLdScript } from "@/lib/safe";
import { contractorsItemList, faqJsonLd } from "@/lib/seo";
import { abs } from "@/lib/site";

export const revalidate = 3600;

type Params = { params: Promise<{ city: string; trade: string }> };

/**
 * Only pairs at or above the floor get a URL.
 *
 * 1,497 city/trade pairs have at least one contractor. Pairs of one stay off
 * the sitemap — a page listing a single result reads as a doorway page in
 * aggregate — but from two up, the FAQ, the interlink mesh and the cards give
 * the page enough substance to stand. Singles stay reachable through the
 * filtered directory.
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
    title: `أفضل ${trade} في ${city}`,
    description: `${info.count} ${trade} في ${city} — قارن التقييمات والأعمال السابقة والأسعار، واطلب عرض سعر مجاناً عبر مقاولون.`,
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

  // The rest of the mesh: this trade elsewhere, and this city's other trades.
  // Every link lands on a page that exists (pairs only holds those), which is
  // what lets a crawler walk landing page to landing page without a dead end.
  const { pairs } = await geoIndex();
  const otherCities = pairs
    .filter((x) => x.trade === trade && x.city !== city && x.count >= MIN_FOR_PAGE)
    .slice(0, 10);
  const otherTrades = pairs
    .filter((x) => x.city === city && x.trade !== trade && x.count >= MIN_FOR_PAGE)
    .slice(0, 10);

  const faqs = [
    {
      q: `كم عدد ${trade} في ${city}؟`,
      a: `يضم دليل مقاولون ${info.count} ${trade} في ${city}، مع التقييمات والأعمال السابقة لكل مقاول.`,
    },
    {
      q: `كيف أطلب عرض سعر من ${trade} في ${city}؟`,
      a: "اشرح مشروعك مرة واحدة من صفحة «اطلب عروض أسعار» وستصلك عروض من مقاولين متخصصين في مدينتك دون أن تتصل بأحد.",
    },
    {
      q: "كيف أختار المقاول المناسب؟",
      a: "قارن التقييمات المكتوبة من عملاء سابقين، وعدد الأعمال المنجزة، وحالة التوثيق في صفحة كل مقاول قبل التواصل.",
    },
  ];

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
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />
      {workers.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLdScript(contractorsItemList(workers, `${trade} في ${city}`)),
          }}
        />
      )}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(faqJsonLd(faqs)) }} />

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
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {workers.map((w, i) => (
            <ContractorCard key={w.phone} worker={w} index={i} />
          ))}
        </ul>
      )}

      <section className="mt-10">
        <h2 className="text-lg font-bold">أسئلة شائعة</h2>
        <dl className="mt-3 flex flex-col gap-4">
          {faqs.map((f) => (
            <div key={f.q} className="rounded-card border border-line/70 p-4">
              <dt className="font-semibold">{f.q}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-ink-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      {otherCities.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold">{trade} في مدن أخرى</h2>
          <ul className="mt-3 flex flex-wrap gap-2 text-sm">
            {otherCities.map((x) => (
              <li key={x.city}>
                <Link
                  href={`/contractors/${encodeURIComponent(x.city)}/${encodeURIComponent(trade)}`}
                  className="inline-flex items-center gap-1.5 rounded-pill bg-tint px-3 py-1.5 text-accent"
                >
                  {x.city}
                  <span className="text-xs text-accent/70 tabular-nums">{x.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {otherTrades.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-bold">تخصصات أخرى في {city}</h2>
          <ul className="mt-3 flex flex-wrap gap-2 text-sm">
            {otherTrades.map((x) => (
              <li key={x.trade}>
                <Link
                  href={`/contractors/${encodeURIComponent(city)}/${encodeURIComponent(x.trade)}`}
                  className="inline-flex items-center gap-1.5 rounded-pill bg-tint px-3 py-1.5 text-accent"
                >
                  {x.trade}
                  <span className="text-xs text-accent/70 tabular-nums">{x.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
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
