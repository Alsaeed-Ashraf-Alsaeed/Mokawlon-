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
import { PageHero } from "@/components/layout/PageHero";
import { Section } from "@/components/layout/Section";
import { EmptyState } from "@/components/layout/EmptyState";
import { CtaBand } from "@/components/layout/CtaBand";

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
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />
      {workers.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLdScript(contractorsItemList(workers, `${trade} في السعودية`)),
          }}
        />
      )}

      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "التخصصات", href: "/trades" },
          { label: trade },
        ]}
        eyebrow="تخصص"
        title={trade}
        lede={`مقاولون متخصصون في ${trade} في السعودية — اطّلع على أعمالهم وتقييماتهم، أو انشر طلبك ويصلك عروض أسعار.`}
        aside={
          <span
            aria-hidden="true"
            className="hidden size-20 place-items-center rounded-3xl bg-card text-accent shadow-lift lg:grid"
          >
            <TradeIcon icon={meta.icon} size={38} />
          </span>
        }
        action={
          <Link
            href={`/request-quote?service=${encodeURIComponent(trade)}`}
            className="btn btn-primary"
          >
            اطلب عرض سعر لـ{trade}
          </Link>
        }
      />

      {cities.length > 0 && (
        <Section
          eyebrow="حسب المدينة"
          title={`${trade} في مدن السعودية`}
          subtitle="لكل مدينة صفحتها بمقاوليها المسجّلين تحت هذا التخصص."
          tight
        >
          <ul className="flex flex-wrap gap-2.5">
            {cities.map((c, i) => (
              <li key={c.city} className="in-view" style={{ animationDelay: `${(i % 8) * 30}ms` }}>
                <Link
                  href={`/contractors/${encodeURIComponent(c.city)}/${encodeURIComponent(trade)}`}
                  spinner={false}
                  className="lift inline-flex items-center gap-2.5 rounded-full border border-card-edge bg-card px-4 py-2.5 text-sm font-medium shadow-soft"
                >
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
                    <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
                    <circle cx="12" cy="10" r="2.4" />
                  </svg>
                  {c.city}
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-bold tabular-nums text-accent">
                    {c.count}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        tone="ground"
        eyebrow="الدليل"
        title="مقاولون في هذا التخصص"
        href={`/contractors?service=${encodeURIComponent(trade)}`}
        hrefLabel="عرض الكل"
      >
        {workers.length === 0 ? (
          <EmptyState
            title="لا يوجد مقاولون مسجّلون تحت هذا التخصص بعد"
            hint="انشر طلبك، ونوصله إلى المقاولين الأقرب لتخصصك في مدينتك."
            action={
              <Link
                href={`/request-quote?service=${encodeURIComponent(trade)}`}
                className="btn btn-primary"
              >
                اطلب عروض أسعار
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
      </Section>

      <CtaBand
        eyebrow={trade}
        title={`تبي مقاول ${trade}؟`}
        body="اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من مقاولين في مدينتك متخصصين في نفس العمل."
        primary={{
          href: `/request-quote?service=${encodeURIComponent(trade)}`,
          label: "اطلب عروض أسعار",
        }}
        secondary={{ href: "/trades", label: "تخصصات أخرى" }}
      />
    </main>
  );
}
