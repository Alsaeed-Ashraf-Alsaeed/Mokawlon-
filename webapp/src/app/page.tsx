import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { listContractors, siteStats } from "@/lib/data/contractors";
import { goodsCount } from "@/lib/data/goods";
import { liveAds } from "@/lib/data/ads";
import { livePropertiesCached } from "@/lib/data/properties";
import { PropertyCard } from "@/components/PropertyCard";
import { AdCard } from "@/components/AdCard";
import { ContractorCard } from "@/components/ContractorCard";
import { TradeIcon } from "@/components/TradeIcon";
import { Reveal } from "@/components/motion/Reveal";
import { CountUp } from "@/components/motion/CountUp";
import { TRADES, TOP_TRADES } from "@/lib/generated/services";
import { ogImages } from "@/lib/og";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { url: "/", images: ogImages() },
};

export const revalidate = 3600;

export default async function Home() {
  // Lead with the highest-rated, and fall back to the newest when nothing is
  // rated yet. The database held zero reviews when this was built — step 9 of
  // the reviews migration cleared every pre-gate rating as unearned — and
  // `ratingScore` is written only by `onReviewWritten`, so the rating query
  // returns nothing until real reviews land. An empty shelf would make a
  // directory of thousands look abandoned; this repairs itself with no code
  // change once reviews exist.
  const rated = await listContractors({ byRating: true, limit: 6 });
  const showingRated = rated.workers.length > 0;
  const { workers } = showingRated ? rated : await listContractors({ limit: 6 });

  const [stats, goods, ads, properties] = await Promise.all([
    siteStats(),
    goodsCount(),
    // Only approved, active and unexpired ads reach here — `liveAds` applies
    // that filter so a pending one cannot surface by a caller forgetting it.
    liveAds(4),
    livePropertiesCached({ limit: 6 }),
  ]);

  const featured = TOP_TRADES.map((label) =>
    TRADES.find((t) => t.label === label),
  ).filter((t): t is (typeof TRADES)[number] => Boolean(t));

  return (
    <main className="pb-20">
      {/* Sized to its content, not the viewport: a 100vh opener pushes the page
          itself out of the first frame. */}
      {/* The very first thing on the page, above the hero itself — a sponsored
          placement is sold by its position, and the buyer of "top of the
          homepage" means the top of the homepage. */}
      {ads.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-6">
          <h2 className="text-xl font-bold">إعلانات ممولة</h2>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {ads.map((a, i) => (
              <AdCard key={a.id} ad={a} index={i} />
            ))}
          </ul>
        </section>
      )}

      {/* قسم العقارات — directly below the sponsored ads, by design: the ads
          are placements, the listings are the first content section. Renders
          nothing until the first listing is approved. */}
      {properties.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-8">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xl font-bold">عقارات</h2>
            <Link href="/properties" className="text-sm font-semibold text-accent">
              عرض الكل
            </Link>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            شقق وفلل وأراضٍ وكل أنواع العقارات — بيع وإيجار، بإعلانات مرخصة
            تمت مراجعتها.
          </p>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {properties.map((p, i) => (
              <PropertyCard key={p.id} property={p} index={i} />
            ))}
          </ul>
        </section>
      )}

      <section className="relative overflow-hidden border-b border-line/60">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_80%_0%,var(--color-tint),transparent_70%)] opacity-70"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-12 pt-14 lg:grid-cols-[1.4fr_1fr]">
          <div>
          <h1 className="text-balance text-4xl font-bold leading-[1.15] sm:text-5xl">
            اعثر على <span className="text-accent">مقاول موثوق</span> لمشروعك
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-ink-muted">
            تصفح المقاولين حسب التخصص والمدينة، اطلع على أعمالهم السابقة، واطلب
            عرض سعر مباشرة — دون وسيط.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            {/* The request comes first now that there is somewhere for it to
                go. Browsing a directory is work the customer does; posting a
                request is work the directory does for them. */}
            <Link
              href="/request-quote"
              className="rounded-card bg-accent px-6 py-3 font-semibold text-white shadow-sm transition-all duration-fast hover:-translate-y-0.5 hover:opacity-95"
            >
              اطلب عروض أسعار
            </Link>
            <Link
              href="/contractors"
              className="rounded-card border border-accent px-6 py-3 font-semibold text-accent transition-colors duration-fast hover:bg-tint"
            >
              تصفح المقاولين
            </Link>
          </div>

          {(stats || goods !== null) && (
            <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-line/60 pt-6 lg:hidden">
              {stats && <Stat label="مقاول مسجّل" value={stats.contractors} />}
              {goods !== null && <Stat label="عرض في السوق" value={goods} />}
              {stats && <Stat label="منطقة" value={stats.cities} />}
            </dl>
          )}
          </div>

          {/* The same three figures, shaped for the width: on a phone they are
              a strip under the copy; on a desktop the empty half of the hero is
              exactly where they belong. One of the two is always `hidden`, so a
              crawler still sees each number once per state. */}
          {(stats || goods !== null) && (
            <dl className="hidden flex-col gap-3 lg:flex">
              {stats && <HeroStat label="مقاول مسجّل" value={stats.contractors} />}
              {goods !== null && <HeroStat label="عرض في السوق" value={goods} />}
              {stats && <HeroStat label="منطقة" value={stats.cities} />}
            </dl>
          )}
        </div>
      </section>


      <section className="mx-auto max-w-6xl px-4 pt-12">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-bold">ابحث حسب التخصص</h2>
          <Link href="/trades" className="text-sm text-accent">
            كل التخصصات
          </Link>
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {featured.map((t, i) => (
            <li key={t.label}>
              <Reveal index={i % 6}>
                <Link
                  href={`/trades/${encodeURIComponent(t.label)}`}
                  className="card flex h-full items-center gap-2.5 p-3 transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-tint text-accent">
                    <TradeIcon icon={t.icon} />
                  </span>
                  <span className="text-sm font-medium leading-snug">{t.label}</span>
                </Link>
              </Reveal>
            </li>
          ))}
        </ul>
      </section>


      {workers.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-12">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-bold">
              {showingRated ? "الأعلى تقييماً" : "أحدث المقاولين"}
            </h2>
            <Link
              href={showingRated ? "/contractors?sort=rating" : "/contractors"}
              className="text-sm text-accent"
            >
              عرض الكل
            </Link>
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {workers.map((w, i) => (
              <ContractorCard key={w.phone} worker={w} index={i} />
            ))}
          </ul>
        </section>
      )}

      <section className="mx-auto mt-14 max-w-4xl px-4">
        <Reveal>
          <div className="card bg-tint/40 p-6 text-center">
            <h2 className="text-lg font-bold">لديك مشروع؟</h2>
            <p className="mx-auto mt-2 max-w-md leading-relaxed text-ink-muted">
              اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من مقاولين في مدينتك
              متخصصين في نوع العمل المطلوب — دون أن تتصل بأحد.
            </p>
            <Link
              href="/request-quote"
              className="mt-5 inline-block rounded-card bg-accent px-6 py-3 font-semibold text-white transition-all duration-fast hover:-translate-y-0.5"
            >
              اطلب عروض أسعار
            </Link>
            <p className="mt-3 text-sm text-ink-muted">
              أو{" "}
              <Link href="/cost-estimator" className="text-accent underline">
                احسب التكلفة التقريبية أولاً
              </Link>
            </p>
          </div>
        </Reveal>
      </section>
    </main>
  );
}

/** One figure in the hero's desktop panel — a card per stat, filling the half
 *  of the hero that sat empty on wide screens. */
function HeroStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card flex items-baseline justify-between gap-4 border-line/60 bg-surface/70 px-5 py-4 backdrop-blur-sm">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-3xl font-bold tabular-nums text-accent">
        <CountUp value={value} />
        <span className="text-lg">+</span>
      </dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums text-accent">
        <CountUp value={value} />
        <span className="text-base">+</span>
      </dd>
    </div>
  );
}
