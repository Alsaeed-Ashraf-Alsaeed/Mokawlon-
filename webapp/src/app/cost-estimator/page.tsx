// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { CostEstimator } from "@/components/CostEstimator";
import { jsonLdScript } from "@/lib/safe";
import { REGION_LABEL, REGION_ORDER, STAGE_LABEL, STAGE_ORDER, STAGE_RATE, REGION_MULTIPLIER } from "@/lib/buildCost";
import { ogImages } from "@/lib/og";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { CtaBand } from "@/components/layout/CtaBand";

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
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(faq) }}
      />

      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "حاسبة التكلفة" }]}
        eyebrow="أداة مجانية"
        title="كم تكلفة بناء منزلك؟"
        lede="اعرف التكلفة التقريبية لمشروعك قبل أن تطلب عروض الأسعار. أدخل مساحة الدور وعدد الأدوار، واختر مرحلة التنفيذ والمدينة."
      />

      <Container className="pb-[var(--section-y)] pt-11">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-12">
            <CostEstimator />

            {/* Crawlable content: the rates themselves, outside the
                interactive form. This is what the page actually ranks on — a
                calculator is a widget, a rate table is a document. */}
            <section className="in-view">
              <h2 className="text-h2 font-bold">متوسط أسعار المتر المربع</h2>
              <div className="mt-5 overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b-2 border-line text-sm text-ink-muted">
                      <th className="py-3 text-start font-bold">مرحلة التنفيذ</th>
                      <th className="py-3 text-start font-bold">ريال / م²</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.stage} className="border-b border-line/60">
                        <td className="py-4 font-medium">{r.stage}</td>
                        <td className="py-4 font-bold tabular-nums text-accent">
                          {r.low} – {r.high}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-sm text-ink-faint">
                الأسعار قبل تطبيق معامل المدينة، ومحسوبة على المساحة الإجمالية
                لجميع الأدوار.
              </p>
            </section>

            <section className="in-view">
              <h2 className="text-h2 font-bold">التكلفة حسب المدينة</h2>
              <p className="mt-3 leading-relaxed text-ink-muted">
                الأسعار تختلف بين المدن الكبرى — لكل مدينة صفحة بنطاقاتها
                الخاصة.
              </p>
              <ul className="mt-5 flex flex-wrap gap-2.5">
                {(["riyadh", "jeddah", "dammam", "makkah", "madinah"] as const).map((r) => (
                  <li key={r}>
                    <Link
                      href={`/cost-estimator/${r}`}
                      spinner={false}
                      className="lift inline-flex items-center gap-2 rounded-full border border-card-edge bg-card px-4 py-2.5 text-sm font-medium shadow-soft"
                    >
                      تكلفة البناء في {REGION_LABEL[r]}
                      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
                        <path d="M15 6l-6 6 6 6" />
                      </svg>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="panel overflow-hidden">
              <div className="band-deep p-6">
                <p className="eyebrow mb-3 text-tint">الخطوة التالية</p>
                <h2 className="text-h3 font-bold text-white">
                  التقدير ليس عرض سعر
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-white/70">
                  الأرقام هنا متوسطات استرشادية. للحصول على رقم حقيقي لمشروعك،
                  اشرحه مرة واحدة ويصلك عروض من مقاولين في مدينتك.
                </p>
                <Link
                  href="/request-quote"
                  className="btn mt-6 w-full bg-white text-accent-strong hover:bg-tint"
                >
                  اطلب عروض أسعار
                </Link>
              </div>
              <div className="p-6">
                <h3 className="text-sm font-bold">ما الذي يغيّر التكلفة؟</h3>
                <ul className="mt-4 space-y-3 text-sm leading-relaxed text-ink-muted">
                  {[
                    "مواصفات التشطيب — الفرق بين اقتصادي وفاخر يتجاوز الضعف.",
                    "طبيعة الأرض وأعمال الحفر والردم.",
                    "أسعار الحديد والأسمنت وقت التنفيذ.",
                    "المدينة، ومدى توفر العمالة فيها.",
                  ].map((t) => (
                    <li key={t} className="flex gap-2.5">
                      <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>
        </div>
      </Container>

      <CtaBand
        eyebrow="جاهز تبدأ؟"
        title="خذ رقماً حقيقياً من مقاولين حقيقيين"
        body="اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من مقاولين في مدينتك متخصصين في نوع العمل المطلوب."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
        secondary={{ href: "/contractors", label: "تصفح المقاولين" }}
      />
    </main>
  );
}
