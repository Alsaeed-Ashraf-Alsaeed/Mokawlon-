import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound, permanentRedirect } from "next/navigation";
import { listContractors } from "@/lib/data/contractors";
import { cityCount, geoIndex, tradesInCity } from "@/lib/data/geoIndex";
import { canonicalCity } from "@/lib/generated/cityAliases";
import { ContractorCard } from "@/components/ContractorCard";
import { TradeIcon } from "@/components/TradeIcon";
import { TRADES } from "@/lib/generated/services";
import { decodeSegment, jsonLdScript } from "@/lib/safe";
import { contractorsItemList } from "@/lib/seo";
import { abs } from "@/lib/site";
import { PageHero } from "@/components/layout/PageHero";
import { Section } from "@/components/layout/Section";
import { CtaBand } from "@/components/layout/CtaBand";

export const revalidate = 3600;

type Params = { params: Promise<{ city: string }> };

/** Only cities that actually hold contractors get a page. */
export async function generateStaticParams() {
  const { cities } = await geoIndex();
  return cities
    .filter((c) => c.count >= 3)
    .slice(0, 120)
    // Encoded — see the note in `trades/[trade]`.
    // Raw: Next encodes the segment itself. See the note in
    // /trades/[trade] — pre-encoding builds the page at a URL nothing asks
    // for.
    .map((c) => ({ city: c.city }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const city = decodeSegment((await params).city);
  const count = await cityCount(city);
  if (!count) return { title: "مدينة غير موجودة", robots: { index: false } };
  return {
    title: `مقاولون في ${city}`,
    description: `${count} مقاول مسجّل في ${city}. تصفح حسب التخصص، اطلع على التقييمات، واطلب عرض سعر.`,
    alternates: { canonical: `/contractors/${encodeURIComponent(city)}` },
  };
}

export default async function CityPage({ params }: Params) {
  const requested = decodeSegment((await params).city);

  // A variant spelling gets a 308 to the canonical page rather than its own.
  // Both spellings are in circulation — 192 accounts were filed under `جده` and
  // 95 under `جدة` — so old links and already-crawled URLs must keep working,
  // and they should consolidate their ranking onto one URL rather than compete.
  const city = canonicalCity(requested);
  if (city !== requested) {
    permanentRedirect(`/contractors/${encodeURIComponent(city)}`);
  }

  const count = await cityCount(city);
  if (!count) notFound();

  const [{ workers }, trades] = await Promise.all([
    listContractors({ location: city, limit: 12 }),
    tradesInCity(city),
  ]);

  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "المقاولون", item: abs("/contractors") },
      { "@type": "ListItem", position: 2, name: city },
    ],
  };

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />
      {workers.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLdScript(contractorsItemList(workers, `مقاولون في ${city}`)),
          }}
        />
      )}

      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "المقاولون", href: "/contractors" },
          { label: city },
        ]}
        eyebrow="مدينة"
        title={`مقاولون في ${city}`}
        lede={`دليل المقاولين المسجّلين في ${city} — بحسب التخصص، مع التقييمات والأعمال السابقة.`}
        meta={
          <span className="inline-flex items-center gap-2 rounded-full bg-card px-3.5 py-1.5 font-semibold text-accent shadow-soft">
            <span className="tabular-nums">{count.toLocaleString("en-US")}</span>
            مقاول مسجّل
          </span>
        }
        action={
          <Link
            href={`/request-quote?city=${encodeURIComponent(city)}`}
            className="btn btn-primary"
          >
            اطلب عروض أسعار في {city}
          </Link>
        }
      />

      {trades.length > 0 && (
        <Section
          eyebrow="حسب التخصص"
          title={`التخصصات في ${city}`}
          subtitle="اختر التخصص لعرض المقاولين المسجّلين تحته في هذه المدينة."
          tight
        >
          <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
            {trades.slice(0, 18).map((t, i) => {
              const meta = TRADES.find((x) => x.label === t.trade);
              return (
                <li key={t.trade} className="in-view" style={{ animationDelay: `${(i % 8) * 30}ms` }}>
                  <Link
                    href={`/contractors/${encodeURIComponent(city)}/${encodeURIComponent(t.trade)}`}
                    spinner={false}
                    className="panel lift group flex h-full items-center gap-3 p-4"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent transition-colors duration-medium group-hover:bg-accent group-hover:text-white">
                      <TradeIcon icon={meta?.icon ?? ""} size={19} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold leading-snug">
                        {t.trade}
                      </span>
                      <span className="mt-0.5 block text-xs tabular-nums text-ink-faint">
                        {t.count} مقاول
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      <Section
        tone="ground"
        eyebrow="الدليل"
        title={`أحدث المقاولين في ${city}`}
        href={`/contractors?city=${encodeURIComponent(city)}`}
        hrefLabel={`عرض كل المقاولين في ${city}`}
      >
        <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {workers.map((w, i) => (
            <ContractorCard key={w.phone} worker={w} index={i} />
          ))}
        </ul>
      </Section>

      <CtaBand
        eyebrow={city}
        title={`مشروعك في ${city} يبدأ بعرض سعر`}
        body="اشرح مشروعك مرة واحدة، ويصلك عروض من مقاولين في مدينتك متخصصين في نوع العمل المطلوب."
        primary={{
          href: `/request-quote?city=${encodeURIComponent(city)}`,
          label: "اطلب عروض أسعار",
        }}
        secondary={{ href: "/properties", label: "أو تصفح العقارات" }}
      />
    </main>
  );
}
