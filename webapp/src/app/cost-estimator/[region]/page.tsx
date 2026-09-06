import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound } from "next/navigation";
import {
  REGION_LABEL,
  REGION_MULTIPLIER,
  STAGE_DESCRIPTION,
  STAGE_LABEL,
  STAGE_ORDER,
  STAGE_RATE,
  estimate,
  formatSar,
  type CostRegion,
} from "@/lib/buildCost";
import { decodeSegment, jsonLdScript } from "@/lib/safe";
import { faqJsonLd } from "@/lib/seo";
import { abs } from "@/lib/site";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { CtaBand } from "@/components/layout/CtaBand";

/**
 * "How much does building cost in {city}" — the most-searched question in this
 * product's whole territory, answered per region with the same bands the
 * estimator uses.
 *
 * One page per *named* region only. The `other` multiplier would render
 * near-identical numbers under thirty different city names, and thirty pages
 * that differ only in their <h1> are the doorway pattern search engines
 * demote — the five metros genuinely differ, so the five metros get pages.
 *
 * Static and revalidated daily: the rates are constants in the bundle, so this
 * page costs zero Firestore reads.
 */
export const revalidate = 86400;

const REGIONS = ["riyadh", "jeddah", "dammam", "makkah", "madinah"] as const;
type PageRegion = (typeof REGIONS)[number];

/**
 * Where this region's contractors live in the directory.
 *
 * Spellings must be `AllCities.cities` entries verbatim, tatweel included — the
 * value goes straight into a `/contractors/[city]` link, and that page 404s on
 * anything `geoIndex` has no contractors under.
 *
 * `dammam` maps to the Eastern Province rather than to الدمام, which *is* in the
 * city list but holds almost nobody: it was appended long after launch, while
 * the accounts in that part of the country were all filed under the region. The
 * region is where the contractors actually are.
 */
const DIRECTORY_CITY: Record<PageRegion, string> = {
  riyadh: "الرياض",
  jeddah: "جدة",
  dammam: "المنطقة الشرقية",
  makkah: "مكـة المكرمة",
  madinah: "المدينة المنورة",
};

const isPageRegion = (r: string): r is PageRegion =>
  (REGIONS as readonly string[]).includes(r);

export function generateStaticParams() {
  // Raw values: Next encodes segments when it builds the path.
  return REGIONS.map((region) => ({ region }));
}

type Params = { params: Promise<{ region: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const region = decodeSegment((await params).region);
  if (!isPageRegion(region)) return { title: "غير موجود", robots: { index: false } };
  const label = REGION_LABEL[region];
  return {
    title: `تكلفة البناء في ${label} ${new Date().getFullYear()}`,
    description: `كم تكلفة بناء منزل في ${label}؟ أسعار متر البناء عظم وتشطيب وتسليم مفتاح في ${label}، مع حاسبة تقديرية مجانية.`,
    alternates: { canonical: `/cost-estimator/${encodeURIComponent(region)}` },
  };
}

export default async function RegionCostPage({ params }: Params) {
  const region = decodeSegment((await params).region);
  if (!isPageRegion(region)) notFound();

  const label = REGION_LABEL[region];
  const year = new Date().getFullYear();
  const multiplier = REGION_MULTIPLIER[region];

  // A worked example makes the bands concrete: the standard two-floor villa.
  const example = estimate({
    areaPerFloor: 150,
    floors: 2,
    stage: "turnkey",
    region: region as CostRegion,
  });
  // `estimate` nulls only on out-of-range input, and 150m² x 2 floors is a
  // constant inside the guard rails — the throw documents that, for the day
  // someone edits the constant past them.
  if (!example) throw new Error("estimate() refused the worked example");

  const perMetre = (stage: (typeof STAGE_ORDER)[number]) => ({
    low: Math.round(STAGE_RATE[stage].low * multiplier),
    high: Math.round(STAGE_RATE[stage].high * multiplier),
  });

  const turnkey = perMetre("turnkey");
  const faqs = [
    {
      q: `كم سعر متر البناء في ${label} ${year}؟`,
      a: `يتراوح سعر المتر تسليم مفتاح في ${label} تقريباً بين ${formatSar(turnkey.low)} و ${formatSar(turnkey.high)} ريال للمتر المربع، ويختلف حسب مستوى التشطيب والموقع والمواصفات.`,
    },
    {
      q: `كم تكلفة بناء فيلا 300 متر في ${label}؟`,
      a: `لفيلا من دورين بمساحة 150 م² لكل دور (300 م² إجمالاً) تسليم مفتاح، التقدير التقريبي في ${label} بين ${formatSar(example.low)} و ${formatSar(example.high)} ريال. هذه نطاقات استرشادية وليست عرض سعر.`,
    },
    {
      q: "كيف أحصل على سعر دقيق لمشروعي؟",
      a: "الأسعار الاسترشادية لا تغني عن عروض حقيقية: اشرح مشروعك مرة واحدة من صفحة «اطلب عروض أسعار» وقارن بين عروض مقاولين في مدينتك.",
    },
  ];

  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "حاسبة التكلفة", item: abs("/cost-estimator") },
      { "@type": "ListItem", position: 2, name: label },
    ],
  };

  const city = DIRECTORY_CITY[region];

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbs) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(faqJsonLd(faqs)) }} />

      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "حاسبة التكلفة", href: "/cost-estimator" },
          { label },
        ]}
        eyebrow={`${label} · ${year}`}
        title={`تكلفة البناء في ${label}`}
        lede={`نطاقات استرشادية لسعر متر البناء في ${label}، من العظم حتى تسليم المفتاح. الأرقام ليست عروض أسعار — التكلفة الفعلية تتغير مع المواصفات والموقع والموسم.`}
        action={
          <Link href="/cost-estimator" className="btn btn-primary">
            افتح الحاسبة
          </Link>
        }
      />

      <Container className="pb-[var(--section-y-tight)] pt-11">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <h2 className="text-h2 font-bold">أسعار المتر حسب المرحلة</h2>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[30rem] border-collapse">
                <caption className="sr-only">أسعار متر البناء في {label}</caption>
                <thead>
                  <tr className="border-b-2 border-line text-sm text-ink-muted">
                    <th scope="col" className="py-3 pe-3 text-start font-bold">المرحلة</th>
                    <th scope="col" className="py-3 pe-3 text-start font-bold">من (ريال/م²)</th>
                    <th scope="col" className="py-3 text-start font-bold">إلى (ريال/م²)</th>
                  </tr>
                </thead>
                <tbody>
                  {STAGE_ORDER.map((stage) => {
                    const band = perMetre(stage);
                    return (
                      <tr key={stage} className="border-b border-line/60">
                        <th scope="row" className="py-4 pe-3 text-start font-bold">
                          {STAGE_LABEL[stage]}
                          <span className="mt-1 block text-xs font-normal leading-relaxed text-ink-faint">
                            {STAGE_DESCRIPTION[stage]}
                          </span>
                        </th>
                        <td className="py-4 pe-3 font-semibold tabular-nums">
                          {formatSar(band.low)}
                        </td>
                        <td className="py-4 font-bold tabular-nums text-accent">
                          {formatSar(band.high)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <section className="in-view mt-14">
              <h2 className="text-h2 font-bold">أسئلة شائعة</h2>
              <dl className="mt-5 divide-y divide-line/70 border-y border-line/70">
                {faqs.map((f) => (
                  <div key={f.q} className="py-6">
                    <dt className="text-[17px] font-bold">{f.q}</dt>
                    <dd className="mt-2.5 leading-relaxed text-ink-muted">{f.a}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="panel p-6">
              <h2 className="text-h3 font-bold">احسب مشروعك بالتحديد</h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                نفس هذه النطاقات، مطبقة على مساحتك وعدد أدوارك ومستوى التشطيب
                الذي تريده.
              </p>
              <Link href="/cost-estimator" className="btn btn-primary mt-6 w-full">
                افتح الحاسبة
              </Link>
              <Link
                href={`/contractors/${encodeURIComponent(city)}`}
                className="btn btn-outline mt-2.5 w-full"
              >
                مقاولون في {city}
              </Link>
            </div>

            <div className="panel mt-5 p-6">
              <h3 className="text-sm font-bold text-ink-faint">مدن أخرى</h3>
              <ul className="mt-4 space-y-2">
                {REGIONS.filter((r) => r !== region).map((r) => (
                  <li key={r}>
                    <Link
                      href={`/cost-estimator/${r}`}
                      spinner={false}
                      className="link-rule text-sm font-medium text-accent"
                    >
                      تكلفة البناء في {REGION_LABEL[r]}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </Container>

      <CtaBand
        eyebrow={label}
        title={`ابدأ مشروعك في ${label}`}
        body="اشرح مشروعك مرة واحدة، ويصلك عروض أسعار حقيقية من مقاولين في مدينتك بدل التقديرات."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
        secondary={{
          href: `/contractors/${encodeURIComponent(city)}`,
          label: `مقاولون في ${city}`,
        }}
      />
    </main>
  );
}
