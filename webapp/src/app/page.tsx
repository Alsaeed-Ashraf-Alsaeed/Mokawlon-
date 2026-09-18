// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { siteStats } from "@/lib/data/contractors";
import { directoryHasRatings, listContractorCards } from "@/lib/data/contractorCards";
import { propertiesItemList } from "@/lib/seo";
import { jsonLdScript } from "@/lib/safe";
import { marketplaceListingCount } from "@/lib/data/listingSurfaces";
import { adStripCards } from "@/lib/data/adSurfaces";
import { livePropertyCards } from "@/lib/data/propertyCards";
import { PropertyCard } from "@/components/PropertyCard";
import { AdCard } from "@/components/AdCard";
import { ContractorCard } from "@/components/ContractorCard";
import { TradeIcon } from "@/components/TradeIcon";
import { PropertySearch } from "@/components/properties/PropertySearch";
import { PropertyFlyover } from "@/components/properties/PropertyFlyover";
import { PropertyGroupIcon } from "@/components/properties/PropertyGroupIcon";
import { Container } from "@/components/layout/Container";
import { Section } from "@/components/layout/Section";
import { CtaBand } from "@/components/layout/CtaBand";
import { EmptyState } from "@/components/layout/EmptyState";
import { AppStoreBadges } from "@/components/AppStoreBadges";
import { CountUp } from "@/components/motion/CountUp";
import { TRADES, TOP_TRADES } from "@/lib/generated/services";
import { PROPERTY_GROUPS } from "@/lib/generated/propertySchema";
import { PLACES } from "@/lib/cities";
import { ogImages } from "@/lib/og";

export const metadata: Metadata = {
  title: "عقارات للبيع والإيجار في السعودية | مقاولون",
  description:
    "اعرض عقارك أو ابحث عن شقة وفيلا وأرض ومحل للبيع والإيجار في السعودية — إعلانات مرخّصة تُراجع قبل النشر، ومقاولون موثوقون لتنفيذ مشروعك.",
  alternates: { canonical: "/" },
  openGraph: { url: "/", images: ogImages() },
};

export const revalidate = 3600;

/**
 * The landing page.
 *
 * ## What changed, and why
 *
 * It used to open with a row of sponsored ads, then a grid of property cards,
 * and only then reach the hero — a feed, in other words, which is what an app's
 * home tab is. On the web the first screen has one job: say what this is and
 * give the visitor the one control that gets them moving. So the hero leads,
 * and it leads with **property search**, because the property board is the
 * product's centre of gravity now; the ads moved to where a sponsored placement
 * belongs on a website, which is inside the content rather than above the
 * masthead.
 *
 * Below the hero the page alternates grounds — white, off-white, dark — so the
 * sections read as parts of a page rather than as one continuous scroll of
 * cards.
 *
 * ## Read cost
 *
 * Unchanged from the version this replaces: the same five calls, the same
 * limits, all behind the hour-long `revalidate` and the 900s listing caches.
 * The extra sections are all rendered from `PLACES`, `TRADES` and
 * `PROPERTY_GROUPS`, which are generated constants and cost nothing.
 */
export default async function Home() {
  // Lead with the highest-rated, and fall back to the newest when nothing is
  // rated yet. Asked as its own question (8b), not read off an empty rating page:
  // Postgres's rating order puts the unrated LAST rather than leaving them out, so
  // a rating page is never empty there and would have headlined the newest
  // contractors «الأعلى تقييماً». Cards, from whichever database public pages read.
  const showingRated = await directoryHasRatings();
  const { cards: workers } = await listContractorCards(
    showingRated ? { byRating: true, limit: 6 } : { limit: 6 });

  const [stats, goods, ads, properties] = await Promise.all([
    siteStats(),
    marketplaceListingCount(),
    adStripCards(4),
    livePropertyCards(6),
  ]);
  const propertyCards = properties;

  const featured = TOP_TRADES.map((label) =>
    TRADES.find((t) => t.label === label),
  ).filter((t): t is (typeof TRADES)[number] => Boolean(t));

  const cities = PLACES.slice(0, 10);

  return (
    <main>
      {/* The homepage shows six live listings and said nothing about them.
          Organization and WebSite already sit in the root layout; what was
          missing was the one thing the page is actually about. */}
      {properties.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLdScript(
              propertiesItemList(propertyCards, "أحدث العقارات المعروضة"),
            ),
          }}
        />
      )}
      {/* ---------------------------------------------------------------
          HERO

          Centred, and the search field is the widest thing in it.

          The two-column arrangement this replaces put the copy on one side and
          a stat panel on the other, which left the search — the one control the
          page exists to offer — squeezed into a 700px column beside three
          cards competing with it. A property portal's first screen has exactly
          one job, and everything here is arranged around it: the headline says
          what you can do, the field does it, the strip underneath says the
          place is real.

          Sized to its content, never to the viewport. A 100vh opener pushes the
          page itself out of the first frame, and on a phone in landscape it
          leaves no room for the field that is the point of it.
      --------------------------------------------------------------- */}
      <section className="relative isolate overflow-hidden border-b border-line/60 bg-ground">
        <div aria-hidden="true" className="aurora" />
        <div aria-hidden="true" className="grid-lines absolute inset-0 -z-10" />

        <Container width="site" className="relative pb-[var(--section-y-tight)] pt-16 text-center lg:pt-24">
          <p className="eyebrow mb-6 justify-center">منصة عقارية سعودية</p>

          <h1 className="mx-auto max-w-4xl text-balance text-display font-extrabold">
            اعرض <span className="text-accent">عقارك</span>، واعثر على عقارك القادم
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-lede text-pretty text-ink-muted">
            شقق وفلل وأراضٍ ومحلات في كل مدن السعودية — للبيع والإيجار،
            بإعلانات مرخّصة من الهيئة العامة للعقار تُراجع قبل نشرها. وإذا كنت
            تبني، تجد هنا مقاولين موثوقين وعروض أسعار من مدينتك.
          </p>

          <div className="mt-10 flex justify-center">
            <PropertySearch />
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/me/properties/new" className="btn btn-primary">
              أضف عقارك مجاناً
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </Link>
            <Link href="/properties" className="btn btn-outline">
              تصفح كل العقارات
            </Link>
          </div>

          <p className="mt-5 text-sm text-ink-faint">
            مجاناً · بدون عمولة · يُراجَع الإعلان خلال 24 ساعة
          </p>

          {/* The film. It sits under the two actions rather than beside them
              because the hero's arrangement is settled — the search field is
              the widest thing here and stays that way — and because this is
              what «اعرض عقارك، واعثر على عقارك القادم» looks like: the country,
              then the city, then the district, then the room. Decorative,
              deferred, and skipped entirely on a phone that says it would
              rather not; see `PropertyFlyover`. */}
          <div className="mx-auto mt-12 max-w-5xl">
            <PropertyFlyover />
          </div>

          {/* The trust strip, closing the band. Three figures with rules
              between them rather than three cards: a card implies something to
              click, and these are facts, not destinations. */}
          {(stats || goods !== null) && (
            <dl className="mx-auto mt-14 grid max-w-3xl grid-cols-3 divide-x divide-x-reverse divide-line/70 border-t border-line/70 pt-9">
              {stats && <Stat label="مقاول مسجّل" value={stats.contractors} />}
              {goods !== null && <Stat label="عرض في سوق المواد" value={goods} />}
              {stats && <Stat label="منطقة ومدينة" value={stats.cities} />}
            </dl>
          )}
        </Container>
      </section>

      {/* ---------------------------------------------------------------
          FEATURED PROPERTIES — the first content section, because the board
          is what the site is for.
      --------------------------------------------------------------- */}
      {/* Rendered whether or not there is anything to render. The old
          homepage dropped this whole section when the query came back empty,
          which is defensible for a shelf of somebody else's ads and wrong for
          the section the site is now organised around: a visitor who arrives
          before the first listing is approved should be invited to post one,
          not shown a page with no properties on it at all. */}
      <Section
        eyebrow="أحدث الإعلانات"
        title="عقارات معروضة الآن"
        subtitle="إعلانات مرخّصة من ملاك ووسطاء، تمت مراجعتها قبل النشر — من الغرفة إلى المجمع التجاري."
        href={properties.length > 0 ? "/properties" : undefined}
      >
        {properties.length > 0 ? (
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {propertyCards.map((card, i) => (
              <PropertyCard key={card.href} property={card} index={i} />
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18" />
                <path d="M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-6h6v6" />
              </svg>
            }
            title="لا توجد إعلانات منشورة بعد"
            hint="كن أول من يعرض عقاره على المنصة — الإعلان مجاني، ويظهر في التطبيق والموقع بعد المراجعة."
            action={
              <Link href="/me/properties/new" className="btn btn-primary">
                أضف أول إعلان
              </Link>
            }
          />
        )}

        <div className="mt-10 flex flex-wrap gap-2.5">
          <QuickLink href="/properties?offer=sale">عقارات للبيع</QuickLink>
          <QuickLink href="/properties?offer=rent">عقارات للإيجار</QuickLink>
          <QuickLink href="/properties?offer=wanted">مطلوب عقار</QuickLink>
          <QuickLink href="/me/properties/new" accent>
            أضف عقارك
          </QuickLink>
        </div>
      </Section>

      {/* ---------------------------------------------------------------
          BROWSE BY PROPERTY TYPE
      --------------------------------------------------------------- */}
      <Section
        tone="ground"
        eyebrow="ابحث بحسب النوع"
        title="كل أنواع العقارات في مكان واحد"
        subtitle="سكني، تجاري، أراضٍ، صناعي ولوجستي، ومساحات — بأكثر من أربعين نوعاً معرّفاً بحقوله الخاصة."
        href="/properties"
        hrefLabel="لوحة العقارات"
      >
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {PROPERTY_GROUPS.map((g, i) => (
            <li key={g.key} className="in-view" style={{ animationDelay: `${i * 40}ms` }}>
              <Link
                href={`/properties?type=${encodeURIComponent(g.label)}`}
                spinner={false}
                className="panel lift group flex h-full flex-col gap-4 p-5"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent transition-colors duration-medium group-hover:bg-accent group-hover:text-white">
                  <PropertyGroupIcon group={g.key} />
                </span>
                <span className="text-[15px] font-bold leading-snug">{g.label}</span>
              </Link>
            </li>
          ))}

          <li className="in-view" style={{ animationDelay: "280ms" }}>
            <Link
              href="/properties"
              spinner={false}
              className="lift flex h-full flex-col justify-between gap-4 rounded-panel border border-dashed border-accent/40 bg-accent-soft/50 p-5 text-accent"
            >
              <span className="grid size-12 place-items-center rounded-2xl bg-white text-accent">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="5" cy="12" r="1.4" />
                  <circle cx="12" cy="12" r="1.4" />
                  <circle cx="19" cy="12" r="1.4" />
                </svg>
              </span>
              <span className="text-[15px] font-bold leading-snug">كل الأنواع</span>
            </Link>
          </li>
        </ul>
      </Section>

      {/* ---------------------------------------------------------------
          HOW LISTING WORKS — the marketing for the thing the site now wants
          people to do.
      --------------------------------------------------------------- */}
      <Section
        eyebrow="كيف أعرض عقاري؟"
        title="إعلانك منشور خلال 24 ساعة"
        subtitle="ثلاث خطوات، بدون عمولة وبدون وسيط — وإعلانك يظهر في التطبيق والموقع معاً."
      >
        <ol className="grid gap-5 md:grid-cols-3">
          {[
            {
              n: "١",
              t: "اكتب تفاصيل عقارك",
              d: "النوع والمساحة والسعر والحي، مع الحقول الخاصة بكل نوع — وصور واضحة لعقارك.",
            },
            {
              n: "٢",
              t: "أضف رقم ترخيص الإعلان",
              d: "رقم الترخيص من الهيئة العامة للعقار يظهر مع إعلانك، كما يشترط النظام. إعلانات «مطلوب» معفاة منه.",
            },
            {
              n: "٣",
              t: "يُراجع ثم يُنشر",
              d: "نراجع الإعلان خلال 24 ساعة، ثم يظهر للباحثين ويصلك المهتمون على الخاص مباشرة.",
            },
          ].map((s, i) => (
            <li
              key={s.n}
              className="in-view relative"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <div className="panel lift h-full p-7">
                <span
                  aria-hidden="true"
                  className="grid size-11 place-items-center rounded-2xl bg-accent text-lg font-bold text-white shadow-[0_8px_20px_rgba(48,101,67,0.28)]"
                >
                  {s.n}
                </span>
                <h3 className="mt-5 text-h3 font-bold">{s.t}</h3>
                <p className="mt-2.5 leading-relaxed text-ink-muted">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Link href="/me/properties/new" className="btn btn-primary">
            ابدأ بإضافة عقارك
          </Link>
          <Link href="/support" spinner={false} className="link-rule text-sm font-semibold text-accent">
            عندك سؤال؟ تواصل مع الدعم
          </Link>
        </div>
      </Section>

      {/* ---------------------------------------------------------------
          SPONSORED — inside the content now, not above the masthead. Still
          the first slot below the fold, which is what the placement is sold
          on, and still labelled ممول on every card.
      --------------------------------------------------------------- */}
      {ads.length > 0 && (
        <Section
          tone="ground"
          eyebrow="إعلانات ممولة"
          title="عروض من معلنين على المنصة"
          tight
        >
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {ads.map((a, i) => (
              <AdCard key={a.href} ad={a} index={i} />
            ))}
          </ul>
        </Section>
      )}

      {/* ---------------------------------------------------------------
          CONTRACTORS — the other half of the product, and now clearly the
          second half rather than the opening act.
      --------------------------------------------------------------- */}
      {workers.length > 0 && (
        <Section
          eyebrow="وإذا كنت تبني"
          title={showingRated ? "المقاولون الأعلى تقييماً" : "أحدث المقاولين المسجّلين"}
          subtitle="اطّلع على الأعمال السابقة والتقييمات، وتواصل مباشرة — دون وسيط ودون رسوم."
          href={showingRated ? "/contractors?sort=rating" : "/contractors"}
        >
          <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {workers.map((w, i) => (
              <ContractorCard key={w.href} worker={w} index={i} />
            ))}
          </ul>
        </Section>
      )}

      {/* ---------------------------------------------------------------
          TRADES
      --------------------------------------------------------------- */}
      <Section
        tone="ground"
        eyebrow="التخصصات"
        title="ابحث عن مقاول حسب التخصص"
        subtitle="أكثر من ثمانين تخصصاً، لكل واحد منها صفحته ومقاولوه في كل مدينة."
        href="/trades"
        hrefLabel="كل التخصصات"
      >
        <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {featured.map((t, i) => (
            <li key={t.label} className="in-view" style={{ animationDelay: `${(i % 6) * 40}ms` }}>
              <Link
                href={`/trades/${encodeURIComponent(t.label)}`}
                spinner={false}
                className="panel lift group flex h-full items-center gap-3 p-4"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent transition-colors duration-medium group-hover:bg-accent group-hover:text-white">
                  <TradeIcon icon={t.icon} />
                </span>
                <span className="text-sm font-semibold leading-snug">{t.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      {/* ---------------------------------------------------------------
          TOOLS — the calculator and the materials market, as a two-up split
          rather than two more card grids.
      --------------------------------------------------------------- */}
      <Section eyebrow="أدوات تفيدك" title="قبل أن تبدأ المشروع">
        <div className="grid gap-5 lg:grid-cols-2">
          <FeatureSplit
            href="/cost-estimator"
            title="حاسبة تكلفة البناء"
            body="أدخل مساحة الدور وعدد الأدوار ومرحلة التنفيذ والمدينة، واحصل على نطاق تكلفة تقديري قبل أن تطلب عرض سعر واحد."
            cta="احسب التكلفة"
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="2.5" width="16" height="19" rx="3" />
                <path d="M8 7h8" />
                <path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h3" />
              </svg>
            }
          />
          <FeatureSplit
            href="/marketplace"
            title="سوق المواد والمعدات"
            body="مواد بناء ومعدات ثقيلة معروضة للبيع والإيجار من موردين في مدينتك، بأسعارهم وأرقامهم مباشرة."
            cta="تصفح السوق"
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2.5 7.5h11v9h-11z" />
                <path d="M13.5 10.5h4l3 3v3h-7z" />
                <circle cx="6.5" cy="18.5" r="1.8" />
                <circle cx="17" cy="18.5" r="1.8" />
              </svg>
            }
          />
        </div>
      </Section>

      {/* ---------------------------------------------------------------
          CITIES — a link band. Cheap to render (a generated constant), and
          it is how the city landing pages get an inbound link from the
          highest-authority page on the site.
      --------------------------------------------------------------- */}
      <Section
        tone="ground"
        eyebrow="حسب المدينة"
        title="مقاولون وعقارات في مدينتك"
        tight
      >
        <ul className="flex flex-wrap gap-2.5">
          {cities.map((c) => (
            <li key={c}>
              <Link
                href={`/contractors/${encodeURIComponent(c)}`}
                spinner={false}
                className="lift inline-flex items-center gap-2 rounded-full border border-card-edge bg-card px-4 py-2.5 text-sm font-medium shadow-soft"
              >
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
                  <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
                  <circle cx="12" cy="10" r="2.4" />
                </svg>
                {c}
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      {/* ---------------------------------------------------------------
          THE APP

          The site and the app are one product — a listing posted on either
          shows on both — and until now the website never said the app existed.
          Placed second-to-last on purpose: somebody who has read this far is
          interested, and "keep this in your pocket" is the right ask at the
          end of a browse rather than an interruption at the top.
      --------------------------------------------------------------- */}
      <Section tone="ground" tight>
        <div className="panel in-view grid items-center gap-10 overflow-hidden p-8 sm:p-12 lg:grid-cols-[1.25fr_0.75fr]">
          <div>
            <p className="eyebrow mb-4">تطبيق مقاولون</p>
            <h2 className="text-balance text-h2 font-bold">
              نفس المنصة، في جيبك
            </h2>
            <p className="mt-4 max-w-xl text-lede text-pretty text-ink-muted">
              أضف عقارك وتابع المهتمين، استقبل عروض الأسعار، وراسل المقاولين
              مباشرة — إعلاناتك ومحادثاتك واحدة في التطبيق والموقع.
            </p>
            <AppStoreBadges className="mt-8" />
          </div>

          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            {[
              { t: "إشعارات فورية", d: "يصلك تنبيه لحظة ما يهتم أحد بإعلانك." },
              { t: "محادثات داخل المنصة", d: "بدون مشاركة رقمك حتى تختار أنت." },
              { t: "إدارة إعلاناتك", d: "عدّل، أوقف، أو جدّد الترخيص من جوالك." },
            ].map((f) => (
              <li key={f.t} className="flex gap-3.5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7" />
                  </svg>
                </span>
                <span>
                  <span className="block font-bold">{f.t}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
                    {f.d}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <CtaBand
        eyebrow="ابدأ الآن"
        title="عقارك يستحق أن يراه الباحثون عنه"
        body="انشر إعلانك مجاناً على المنصة، يظهر في التطبيق والموقع معاً، ويصلك المهتمون مباشرة دون وسيط."
        primary={{ href: "/me/properties/new", label: "أضف عقارك" }}
        secondary={{ href: "/request-quote", label: "أو اطلب عروض أسعار" }}
      />
    </main>
  );
}

/** One figure in the hero's trust strip. `CountUp` renders the true number on
 *  the server and only animates an element that was off screen at load, so the
 *  strip never tells a crawler the directory has zero contractors. */
function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="px-3">
      <dd className="text-3xl font-extrabold tabular-nums leading-none text-accent sm:text-4xl">
        <CountUp value={value} />
        <span className="text-xl">+</span>
      </dd>
      <dt className="mt-2.5 text-sm text-ink-muted">{label}</dt>
    </div>
  );
}

function QuickLink({
  href,
  children,
  accent = false,
}: {
  href: string;
  children: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <Link
      href={href}
      spinner={false}
      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors duration-fast ${
        accent
          ? "bg-accent text-white hover:bg-accent-strong"
          : "border border-line bg-surface text-ink-muted hover:border-accent/50 hover:text-accent"
      }`}
    >
      {children}
    </Link>
  );
}

function FeatureSplit({
  href,
  title,
  body,
  cta,
  icon,
}: {
  href: string;
  title: string;
  body: string;
  cta: string;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      spinner={false}
      className="panel lift in-view group flex flex-col justify-between gap-8 p-8"
    >
      <div>
        <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent transition-colors duration-medium group-hover:bg-accent group-hover:text-white">
          {icon}
        </span>
        <h3 className="mt-6 text-h3 font-bold">{title}</h3>
        <p className="mt-3 max-w-md leading-relaxed text-ink-muted">{body}</p>
      </div>
      <span className="link-rule text-sm font-bold text-accent">
        {cta}
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </span>
    </Link>
  );
}
