import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import { listContractors } from "@/lib/data/contractors";
import { geoIndex, MIN_FOR_PAGE } from "@/lib/data/geoIndex";
import { ContractorCard } from "@/components/ContractorCard";
import { decodeSegment, jsonLdScript } from "@/lib/safe";
import { contractorsItemList, faqJsonLd } from "@/lib/seo";
import { abs } from "@/lib/site";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Section } from "@/components/layout/Section";
import { EmptyState } from "@/components/layout/EmptyState";
import { CtaBand } from "@/components/layout/CtaBand";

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
    <main>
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

      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "المقاولون", href: "/contractors" },
          { label: city, href: `/contractors/${encodeURIComponent(city)}` },
          { label: trade },
        ]}
        eyebrow={`${trade} · ${city}`}
        title={`${trade} في ${city}`}
        lede={`قارن التقييمات والأعمال السابقة والأسعار بين المقاولين المتخصصين في ${trade} داخل ${city}، واطلب عرض سعر مجاناً.`}
        meta={
          <span className="inline-flex items-center gap-2 rounded-full bg-card px-3.5 py-1.5 font-semibold text-accent shadow-soft">
            <span className="tabular-nums">{info.count.toLocaleString("en-US")}</span>
            مقاول متخصص
          </span>
        }
        action={
          <Link
            href={`/request-quote?service=${encodeURIComponent(trade)}&city=${encodeURIComponent(city)}`}
            className="btn btn-primary"
          >
            اطلب عروض أسعار
          </Link>
        }
      />

      <Container width="wide" className="pb-[var(--section-y-tight)] pt-11">
        {workers.length === 0 ? (
          <EmptyState
            title="لا توجد نتائج حالياً"
            hint={`لا يوجد مقاولون معروضون في ${trade} داخل ${city} الآن — انشر طلبك ويصلك من يناسبه.`}
            action={
              <Link
                href={`/request-quote?service=${encodeURIComponent(trade)}&city=${encodeURIComponent(city)}`}
                className="btn btn-primary"
              >
                انشر طلبك
              </Link>
            }
          />
        ) : (
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {workers.map((w, i) => (
              <ContractorCard key={w.phone} worker={w} index={i} />
            ))}
          </ul>
        )}
      </Container>

      <Section tone="ground" eyebrow="قبل ما تختار" title="أسئلة شائعة" tight width="prose">
        <dl className="divide-y divide-line/70 border-y border-line/70">
          {faqs.map((f) => (
            <div key={f.q} className="py-6">
              <dt className="text-[17px] font-bold">{f.q}</dt>
              <dd className="mt-2.5 leading-relaxed text-ink-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {(otherCities.length > 0 || otherTrades.length > 0) && (
        <Section eyebrow="روابط ذات صلة" title="تصفح أوسع" tight>
          <div className="grid gap-10 md:grid-cols-2">
            {otherCities.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-ink-faint">{trade} في مدن أخرى</h3>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {otherCities.map((x) => (
                    <li key={x.city}>
                      <Link
                        href={`/contractors/${encodeURIComponent(x.city)}/${encodeURIComponent(trade)}`}
                        spinner={false}
                        className="lift inline-flex items-center gap-2 rounded-full border border-card-edge bg-card px-3.5 py-2 text-sm shadow-soft"
                      >
                        {x.city}
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold tabular-nums text-accent">
                          {x.count}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {otherTrades.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-ink-faint">تخصصات أخرى في {city}</h3>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {otherTrades.map((x) => (
                    <li key={x.trade}>
                      <Link
                        href={`/contractors/${encodeURIComponent(city)}/${encodeURIComponent(x.trade)}`}
                        spinner={false}
                        className="lift inline-flex items-center gap-2 rounded-full border border-card-edge bg-card px-3.5 py-2 text-sm shadow-soft"
                      >
                        {x.trade}
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold tabular-nums text-accent">
                          {x.count}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="mt-10 flex flex-wrap gap-3 border-t border-line/70 pt-8">
            <Link
              href={`/contractors/${encodeURIComponent(city)}`}
              className="btn btn-outline"
            >
              كل المقاولين في {city}
            </Link>
            <Link
              href={`/contractors?service=${encodeURIComponent(trade)}`}
              className="btn btn-outline"
            >
              {trade} في كل المدن
            </Link>
          </div>
        </Section>
      )}

      <CtaBand
        eyebrow={`${trade} · ${city}`}
        title="خلّ المقاولين يجونك"
        body={`اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من ${trade} في ${city} دون أن تتصل بأحد.`}
        primary={{
          href: `/request-quote?service=${encodeURIComponent(trade)}&city=${encodeURIComponent(city)}`,
          label: "اطلب عروض أسعار",
        }}
        secondary={{ href: "/cost-estimator", label: "احسب التكلفة أولاً" }}
      />
    </main>
  );
}
