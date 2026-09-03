import type { Metadata } from "next";
import { CostEstimator } from "@/components/CostEstimator";
import { jsonLdScript } from "@/lib/safe";
import { REGION_LABEL, REGION_ORDER, STAGE_LABEL, STAGE_ORDER, STAGE_RATE, REGION_MULTIPLIER } from "@/lib/buildCost";
import { ogImages } from "@/lib/og";
import { AppLink as Link } from "@/components/nav/AppLink";

/**
 * حاسبة تكلفة البناء — a fully static page.
 *
 * The strongest SEO asset the project has that isn't a listing: a calculator
 * ranks for "كم تكلفة بناء" queries that a directory never will, and it needs no
 * Firestore read at all, so crawler traffic here is free.
 *
 * In the app this screen is reachable only from the profile tab, and only when
 * signed in — `profile_page.dart` gates the tile behind `!isGuestUser && user
 * != null` even though the page itself is open. On the web it is a public
 * landing page, which is the point.
 */
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "حاسبة تكلفة البناء",
  description:
    "احسب التكلفة التقديرية لبناء منزلك في السعودية حسب المساحة وعدد الأدوار ومرحلة التنفيذ والمدينة — عظم، تشطيب، أو تسليم مفتاح.",
  alternates: { canonical: "/cost-estimator" },
  openGraph: {
    title: "حاسبة تكلفة البناء | مقاولون",
    description: "كم تكلفة بناء منزل في السعودية؟ احسب التقدير حسب المساحة والمدينة.",
    images: ogImages(),
  },
};

export default function CostEstimatorPage() {
  // The rate table as text, so a crawler sees the numbers rather than an empty
  // form. This is the whole reason the page is worth server-rendering: the
  // calculator is interactive, but its content is the rates.
  const rows = STAGE_ORDER.map((s) => ({
    stage: STAGE_LABEL[s],
    low: STAGE_RATE[s].low,
    high: STAGE_RATE[s].high,
  }));

  const faq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "كم تكلفة بناء منزل في السعودية؟",
        acceptedAnswer: {
          "@type": "Answer",
          text:
            `تتراوح تكلفة التسليم المفتاح بين ${STAGE_RATE.turnkey.low} و ${STAGE_RATE.turnkey.high} ريال للمتر المربع، ` +
            `بينما يتراوح العظم بالمواد بين ${STAGE_RATE.structuralWithMaterials.low} و ${STAGE_RATE.structuralWithMaterials.high} ريال للمتر. ` +
            `هذه متوسطات استرشادية وتختلف حسب المواصفات والمدينة.`,
        },
      },
      {
        "@type": "Question",
        name: "هل تختلف التكلفة حسب المدينة؟",
        acceptedAnswer: {
          "@type": "Answer",
          text: REGION_ORDER.map(
            (r) => `${REGION_LABEL[r]}: ${Math.round(REGION_MULTIPLIER[r] * 100)}% من المتوسط`,
          ).join("، "),
        },
      },
    ],
  };

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(faq) }}
      />

      <h1 className="text-2xl font-bold">حاسبة تكلفة البناء</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        اعرف التكلفة التقريبية لمشروعك قبل أن تطلب عروض الأسعار. أدخل مساحة
        الدور وعدد الأدوار واختر مرحلة التنفيذ والمدينة.
      </p>

      <CostEstimator />

      {/* Crawlable content: the rates themselves, outside the interactive form. */}
      <section className="mt-10">
        <h2 className="text-lg font-bold">متوسط أسعار المتر المربع</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <th className="py-2 text-start font-medium">مرحلة التنفيذ</th>
                <th className="py-2 text-start font-medium">ريال / م²</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.stage} className="border-b border-line/60">
                  <td className="py-2.5">{r.stage}</td>
                  <td className="py-2.5 tabular-nums text-ink-muted">
                    {r.low} – {r.high}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          الأسعار قبل تطبيق معامل المدينة، ومحسوبة على المساحة الإجمالية لجميع الأدوار.
        </p>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-bold">التكلفة حسب المدينة</h2>
        <p className="mt-1.5 text-sm text-ink-muted">
          الأسعار تختلف بين المدن الكبرى — لكل مدينة صفحة بنطاقاتها.
        </p>
        <ul className="mt-3 flex flex-wrap gap-2 text-sm">
          {(["riyadh", "jeddah", "dammam", "makkah", "madinah"] as const).map((r) => (
            <li key={r}>
              <Link
                href={`/cost-estimator/${r}`}
                className="inline-block rounded-pill bg-tint px-3 py-1.5 text-accent"
              >
                تكلفة البناء في {REGION_LABEL[r]}
              </Link>
            </li>
          ))}
        </ul>
      </section>

    </main>
  );
}
