// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { TRADES, TOP_TRADES } from "@/lib/generated/services";
import { TradeIcon } from "@/components/TradeIcon";
import { PageHero } from "@/components/layout/PageHero";
import { Section } from "@/components/layout/Section";
import { CtaBand } from "@/components/layout/CtaBand";
import { Magnetic } from "@/components/ui/Magnetic";
import { TiltCard } from "@/components/ui/TiltCard";

/**
 * Browse by trade.
 *
 * A new surface rather than a ported one: the app filters contractors by
 * service through a picker inside the directory, which is right for a phone but
 * invisible to a crawler. As pages, the 80 trades become 80 entry points that
 * each rank for their own query — "كهربائي الرياض" is a search people make and
 * a directory homepage never answers.
 *
 * ## The layout
 *
 * One flat grid of 80 identical tiles is a wall, and a wall is unreadable: the
 * eye has nowhere to land and nothing to prefer. The twelve trades people
 * actually search for are pulled out into a featured row at a larger size, and
 * the remaining sixty-odd follow in a denser grid underneath — the standard
 * shape of an index page, and the reason it can be scanned rather than only
 * searched.
 *
 * Both grids arrive as a wave as they rise into view (`reveal-stagger`, on the
 * list items); the featured tiles lean toward a mouse with a light following
 * it (`TiltCard`, inside the item, so the reveal's held transform and the tilt
 * never meet on one element), and every tile's icon plate turns green and an
 * arrow slides in on hover — transform and opacity only.
 */
export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "تخصصات المقاولين",
  description:
    "تصفح المقاولين حسب التخصص: مقاول عام، تشطيب، عظم بالمواد، كهربائي، سباك، دهان وغيرها.",
  alternates: { canonical: "/trades" },
};

export default function TradesPage() {
  const top = TOP_TRADES.map((label) => TRADES.find((t) => t.label === label)).filter(
    (t): t is (typeof TRADES)[number] => Boolean(t),
  );
  const topSet = new Set(top.map((t) => t.label));
  const rest = TRADES.filter((t) => !topSet.has(t.label));

  return (
    <main>
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "التخصصات" }]}
        eyebrow="الفهرس"
        title="كل تخصصات المقاولين"
        lede={`${TRADES.length} تخصصاً مسجّلاً على المنصة — اختر ما تحتاجه لعرض المقاولين تحته في كل مدينة.`}
        action={
          <Magnetic>
            <Link href="/request-quote" className="btn btn-primary">
              اطلب عروض أسعار
            </Link>
          </Magnetic>
        }
      />

      <Section eyebrow="الأكثر طلباً" title="التخصصات الرئيسية" tight>
        <ul className="reveal-stagger grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {top.map((t) => (
            <li key={t.label}>
              <TiltCard max={4} className="tile h-full bg-card">
                <Link
                  href={`/trades/${encodeURIComponent(t.label)}`}
                  spinner={false}
                  className="group flex h-full flex-col items-start gap-4 p-5 sm:flex-row sm:items-center"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent shadow-[0_0_0_5px_color-mix(in_srgb,var(--color-accent-soft)_45%,transparent)] transition-[background-color,color,box-shadow] duration-medium group-hover:bg-accent group-hover:text-white group-hover:shadow-glow">
                    <TradeIcon icon={t.icon} size={22} />
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] font-bold leading-snug wrap-break-word">{t.label}</span>
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="hidden shrink-0 translate-x-1 text-accent opacity-0 transition-[opacity,translate] duration-medium group-hover:translate-x-0 group-hover:opacity-100 sm:block">
                    <path d="M15 6l-6 6 6 6" />
                  </svg>
                </Link>
              </TiltCard>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        tone="ground"
        eyebrow="الفهرس الكامل"
        title="بقية التخصصات"
        subtitle="من الأعمال الإنشائية إلى التشطيبات والصيانة والخدمات المساندة."
      >
        <ul className="reveal-stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {rest.map((t) => (
            <li key={t.label}>
              <Link
                href={`/trades/${encodeURIComponent(t.label)}`}
                spinner={false}
                className="lift group flex h-full items-center gap-3 rounded-2xl border border-card-edge bg-card p-3.5 shadow-[var(--shadow-inset-light),var(--shadow-soft)]"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent transition-[background-color,color,box-shadow] duration-medium group-hover:bg-accent group-hover:text-white group-hover:shadow-glow">
                  <TradeIcon icon={t.icon} size={17} />
                </span>
                <span className="min-w-0 text-[13px] font-medium leading-snug">{t.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <CtaBand
        eyebrow="ما لقيت تخصصك؟"
        title="اكتب مشروعك بكلماتك"
        body="اشرح ما تحتاجه، ونوصل طلبك إلى المقاولين المناسبين في مدينتك — حتى لو لم تعرف اسم التخصص."
        primary={{ href: "/request-quote", label: "اطلب عروض أسعار" }}
        secondary={{ href: "/contractors", label: "تصفح الدليل" }}
      />
    </main>
  );
}
