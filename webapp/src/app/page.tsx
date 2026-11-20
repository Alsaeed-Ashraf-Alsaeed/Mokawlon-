// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { stripStats } from "@/lib/data/siteStats";
import { directoryHasRatings, listContractorCards } from "@/lib/data/contractorCards";
import { propertiesItemList } from "@/lib/seo";
import { jsonLdScript } from "@/lib/safe";
import { marketplaceListingCount } from "@/lib/data/listingSurfaces";
import { adStripCards } from "@/lib/data/adSurfaces";
import { livePropertyCards } from "@/lib/data/propertyCards";
import { PropertyCard } from "@/components/PropertyCard";
import { AdCard } from "@/components/AdCard";
import { ContractorCard } from "@/components/ContractorCard";
import { HomeProjects } from "@/components/home/HomeProjects";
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
import { Magnetic } from "@/components/ui/Magnetic";
import { Marquee } from "@/components/ui/Marquee";
import { TiltCard } from "@/components/ui/TiltCard";
import { TRADES, TOP_TRADES } from "@/lib/generated/services";
import { PROPERTY_GROUPS } from "@/lib/generated/propertySchema";
import { PLACES } from "@/lib/cities";
import { ogImages } from "@/lib/og";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { NafathPrompt } from "@/components/me/nafath/NafathPrompt";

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
 * ## The order, and why
 *
 * The hero leads with **property search**, because the property board is the
 * product's centre of gravity (the owner: properties are the lead product).
 * Under it, a bento of the product's pillars — the board first and largest,
 * then its map, the contractors, a request for quotes, the materials market and
 * the ideas gallery — each tile a door, three of them carrying the figures the
 * hero's strip used to (`CountUp`). Then the shelves: listings, the types, how
 * listing works, the sponsored row, the contractors, the trades as a moving
 * strip, the market, the cities, the app, and the closing ask.
 *
 * ## The 2026 look (19 Nov 2026)
 *
 * The owner: «the looks the site should look as a modern site with animations».
 * The hero is a living mesh of the brand's greens with a dot field and a grain,
 * display type at web scale with the accent word lit, the search raised on a
 * glow, magnetic calls to action, and the film that stands up as it scrolls in.
 * Every list arrives as a wave (`reveal-stagger`), the bento tiles lean toward a
 * mouse (`TiltCard`), the trades drift past (`Marquee`). All of it transform and
 * opacity, all of it still under reduced motion, none of it hiding content from
 * a reader whose browser lacks the feature.
 *
 * ## Read cost
 *
 * Seven calls: the six it had, with the same limits, and the projects strip's
 * one page of the board (`HomeProjects`, the app's 15), all behind the hour-long
 * `revalidate` and the listing caches. Everything else is drawn from `PLACES`,
 * `TRADES` and `PROPERTY_GROUPS`, which are generated constants and cost
 * nothing. Every sentence, link and figure the page had, it still has; the
 * three figures moved from the hero's strip into the bento's tiles.
 */
export default async function Home() {
  // Lead with the highest-rated, and fall back to the newest when nothing is
  // rated yet. Asked as its own question (8b), not read off an empty rating page:
  // Postgres's rating order puts the unrated LAST rather than leaving them out, so
  // a rating page is never empty there and would have headlined the newest
  // contractors «الأفضل تَقْيِيمَا». Cards, from whichever database public pages read.
  const showingRated = await directoryHasRatings();
  const { cards: workers } = await listContractorCards(
    showingRated ? { byRating: true, limit: 6 } : { limit: 6 });

  const [stats, goods, ads, properties] = await Promise.all([
    stripStats(),
    marketplaceListingCount(),
    adStripCards(4),
    livePropertyCards(6),
  ]);
  const propertyCards = properties;

  const featured = TOP_TRADES.map((label) =>
    TRADES.find((t) => t.label === label),
  ).filter((t): t is (typeof TRADES)[number] => Boolean(t));
  // The strip's second row: the trades the first does not carry, as many again.
  const more = TRADES.filter((t) => !TOP_TRADES.includes(t.label)).slice(0, Math.max(12, featured.length));

  const cities = PLACES.slice(0, 10);

  return (
    <main>
      {/* Reads again when the visitor comes back to the tab, as the app's page does (ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
      <NafathPrompt />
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

          Centred, and the search field is the widest thing in it: a property
          portal's first screen has exactly one job, and everything here is
          arranged around it — the headline says what you can do, the field
          does it, the film shows the place is real.

          Sized to its content, never to the viewport. A 100vh opener pushes the
          page itself out of the first frame, and on a phone in landscape it
          leaves no room for the field that is the point of it.

          The light behind it is CSS: the mesh, two drifting blobs (transforms),
          a dot field and a grain, all painted once. The copy enters as a short
          wave on load (`stagger-in`); the headline is the largest text on the
          page and starts arriving on the first frame.
      --------------------------------------------------------------- */}
      <section className="relative isolate overflow-hidden border-b border-line/50 bg-[linear-gradient(180deg,var(--color-surface)_0%,var(--color-surface)_8%,var(--color-ground)_75%)]">
        {/* The light fades in below the header's line, so the page's top is one
            white with the header at rest and no seam runs across it. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,transparent,#000_10rem)]">
          <div className="aurora" />
          <div className="dot-grid absolute inset-0" />
          <div className="grain-layer absolute inset-0" />
        </div>

        <Container width="site" className="relative pb-[var(--section-y)] pt-12 text-center sm:pt-16 lg:pt-20">
          <div className="stagger-in flex flex-col items-center">
            <p className="glass inline-flex items-center gap-2.5 rounded-full py-1.5 pe-4 ps-2 text-[13px] font-bold text-accent">
              <span aria-hidden="true" className="relative grid size-5 place-items-center rounded-full bg-accent/10">
                <span className="absolute inset-0 animate-ping rounded-full bg-accent/25" />
                <span className="size-2 rounded-full bg-accent shadow-[0_0_10px_rgba(13,133,77,0.8)]" />
              </span>
              منصة عقارية سعودية
            </p>

            <h1 className="mx-auto mt-7 max-w-5xl text-balance text-[clamp(2.6rem,1.35rem+5.2vw,5.6rem)] font-extrabold leading-[1.06] tracking-[-0.02em]">
              اعرض <span className="text-gradient">عقارك</span>، واعثر على عقارك القادم
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-lede text-pretty text-ink-muted">
              شقق وفلل وأراضٍ ومحلات في كل مدن السعودية — للبيع والإيجار،
              بإعلانات مرخّصة من الهيئة العامة للعقار تُراجع قبل نشرها. وإذا كنت
              تبني، تجد هنا مقاولين موثوقين وعروض أسعار من مدينتك.
            </p>

            {/* The search, raised on a soft glow of the brand's light. */}
            <div className="relative mt-10 flex w-full justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-6 -inset-y-8 -z-10 mx-auto max-w-5xl bg-[radial-gradient(55%_60%_at_50%_50%,rgb(13_133_77/0.16),transparent_72%)]"
              />
              <PropertySearch />
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Magnetic>
                <Link href="/me/properties/new" className="btn btn-primary shadow-glow">
                  أضف عقارك مجاناً
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </Link>
              </Magnetic>
              <Magnetic>
                <Link href="/properties" className="btn btn-outline glass">
                  تصفح كل العقارات
                </Link>
              </Magnetic>
            </div>

            {/* The three promises, each a chip; the sentence is the one it
                always was, its separators drawn rather than typed. */}
            <p className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm text-ink-muted">
              {"مجاناً · بدون عمولة · يُراجَع الإعلان خلال 24 ساعة".split(" · ").map((part, i) => (
                <span key={part} className="inline-flex items-center gap-1.5">
                  {i > 0 && <span aria-hidden="true" className="sr-only"> · </span>}
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/70 px-3 py-1">
                    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
                      <path d="m5 12.5 4.5 4.5L19 7" />
                    </svg>
                    {part}
                  </span>
                </span>
              ))}
            </p>
          </div>

          {/* The film, in a glass frame that stands up as it scrolls into view.
              Under the actions rather than beside them because the hero's
              arrangement is settled, and because this is what «اعرض عقارك،
              واعثر على عقارك القادم» looks like: the country, then the city,
              then the district, then the room. Decorative, deferred, and
              skipped entirely on a phone that says it would rather not; see
              `PropertyFlyover`. */}
          <div className="mx-auto mt-10 max-w-5xl sm:mt-14">
            <div className="film-tilt glass rounded-[34px] p-2 shadow-overlay sm:p-2.5">
              <PropertyFlyover />
            </div>
          </div>
        </Container>
      </section>

      {/* ---------------------------------------------------------------
          THE PILLARS — a bento of the product, the board first and largest.
          Each tile is a door; the hero's three figures live in theirs.
      --------------------------------------------------------------- */}
      <section className="bg-ground" style={{ paddingBlock: "var(--section-y-tight)" }}>
        <Container width="site">
          <p className="in-view mx-auto mb-9 max-w-2xl text-center text-lede text-pretty text-ink-muted">
            منصة سعودية تجمع العقارات المرخّصة والمقاولين الموثوقين في مكان واحد.
          </p>
          <ul className="reveal-stagger grid auto-rows-[minmax(9.5rem,auto)] grid-cols-2 gap-3 sm:auto-rows-[minmax(11.5rem,auto)] sm:gap-4 lg:grid-cols-4 lg:gap-5">
            {/* The board. */}
            <li className="col-span-2 lg:row-span-2">
              <TiltCard max={3} className="tile mesh h-full">
                <div className="relative flex h-full flex-col p-6 sm:p-9">
                  <Link href="/properties" spinner={false} className="absolute inset-0 z-10 rounded-[inherit]" aria-label="العقارات" />
                  <div aria-hidden="true" className="dot-grid absolute inset-0 -z-10 opacity-70" />
                  <p className="eyebrow">العقارات</p>
                  <h2 className="text-gradient mt-4 max-w-md text-balance text-[clamp(1.9rem,1.3rem+2vw,2.9rem)] font-extrabold leading-[1.1]">
                    كل العقارات
                  </h2>
                  <p className="mt-2 text-lede text-ink-muted">بيع وإيجار ومطلوب</p>
                  <ul aria-hidden="true" className="my-6 grid max-w-sm grid-cols-4 gap-2.5 sm:my-8">
                    {PROPERTY_GROUPS.slice(0, 8).map((g, i) => (
                      <li
                        key={g.key}
                        className={`glass grid aspect-square place-items-center rounded-2xl text-accent ${i % 3 === 1 ? "animate-float-y" : ""} ${i >= 4 ? "max-sm:hidden" : ""}`}
                        style={i % 3 === 1 ? { animationDelay: `${i * -900}ms` } : undefined}
                      >
                        <PropertyGroupIcon group={g.key} />
                      </li>
                    ))}
                  </ul>
                  <div className="relative z-20 mt-auto flex flex-wrap gap-2">
                    <QuickLink href="/properties?offer=sale">عقارات للبيع</QuickLink>
                    <QuickLink href="/properties?offer=rent">عقارات للإيجار</QuickLink>
                    <QuickLink href="/properties?offer=wanted">مطلوب عقار</QuickLink>
                  </div>
                </div>
              </TiltCard>
            </li>

            {/* The map, on the deep ground: pins over a field of dots. */}
            <li className="col-span-2">
              <TiltCard max={3} className="tile mesh-deep h-full border-white/10">
                <Link href="/properties/map" spinner={false} className="relative flex h-full flex-col justify-between gap-6 p-6 sm:p-7">
                  <span aria-hidden="true" className="absolute inset-y-0 end-0 -z-10 w-3/5 [mask-image:linear-gradient(to_left,#000_30%,transparent)]">
                    <span className="dot-grid absolute inset-0 opacity-60 [background-image:radial-gradient(circle_at_1px_1px,rgb(187_222_192/0.35)_1px,transparent_0)]" />
                    {[["22%", "30%"], ["58%", "52%"], ["36%", "72%"]].map(([x, y], i) => (
                      <span key={i} className="absolute grid size-6 place-items-center" style={{ insetInlineEnd: x, top: y }}>
                        <span className="absolute inset-0 animate-ping rounded-full bg-tint/40" style={{ animationDelay: `${i * 600}ms` }} />
                        <span className="size-3 rounded-full bg-tint shadow-[0_0_14px_rgba(187,222,192,0.9)] ring-2 ring-deep" />
                      </span>
                    ))}
                  </span>
                  <span>
                    <span className="block text-h3 font-bold text-white">خريطة العقارات</span>
                    <span className="mt-1.5 block max-w-[16rem] text-sm leading-relaxed text-white/70">كل الإعلانات على خريطة واحدة</span>
                  </span>
                  {stats && (
                    <span className="block">
                      <span className="block text-4xl font-extrabold tabular-nums text-tint">
                        <CountUp value={stats.cities} />
                        <span className="text-2xl">+</span>
                      </span>
                      <span className="mt-1 block text-sm text-white/65">منطقة ومدينة</span>
                    </span>
                  )}
                </Link>
              </TiltCard>
            </li>

            {/* The contractors, with how many there are. */}
            <li>
              <TiltCard className="tile h-full bg-card">
                <Link href="/contractors" spinner={false} className="flex h-full flex-col justify-between gap-4 p-5 sm:gap-5 sm:p-6">
                  <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent sm:size-12">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 18h18" />
                      <path d="M5 18v-3a7 7 0 0 1 14 0v3" />
                      <path d="M12 8V5" />
                      <path d="M9 9.5V7M15 9.5V7" />
                    </svg>
                  </span>
                  <span>
                    {stats && (
                      <span className="block text-3xl font-extrabold tabular-nums leading-none text-accent sm:text-4xl">
                        <CountUp value={stats.contractors} />
                        <span className="text-2xl">+</span>
                      </span>
                    )}
                    {stats && <span className="mt-1.5 block text-sm text-ink-muted">مقاول مسجّل</span>}
                    <span className="mt-3 block font-bold">دليل المقاولين</span>
                    <span className="block text-sm text-ink-faint max-sm:hidden">بحسب المدينة والتخصص</span>
                  </span>
                </Link>
              </TiltCard>
            </li>

            {/* A request for quotes, on the brand's own green. */}
            <li>
              <TiltCard className="tile h-full border-transparent bg-[linear-gradient(150deg,var(--color-brand-splash),var(--color-accent)_55%,var(--color-accent-strong))] text-white shadow-glow">
                <Link href="/request-quote" spinner={false} className="flex h-full flex-col justify-between gap-4 p-5 sm:gap-5 sm:p-6">
                  <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-white/15 text-white ring-1 ring-white/20 sm:size-12">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 5h16v11H8l-4 4z" />
                      <path d="M8 9.5h8M8 12.5h5" />
                    </svg>
                  </span>
                  <span>
                    <span className="block text-base font-bold sm:text-lg">اطلب عروض أسعار</span>
                    <span className="mt-1.5 block text-sm leading-relaxed text-white/80 max-sm:hidden">
                      اشرح مشروعك مرة واحدة، وتصلك عروض من مقاولين في مدينتك دون عمولة.
                    </span>
                  </span>
                </Link>
              </TiltCard>
            </li>

            {/* The materials market, with how much is in it. */}
            <li className="sm:col-span-2">
              <TiltCard max={3} className="tile h-full bg-[linear-gradient(135deg,var(--color-accent-soft),var(--color-card)_70%)]">
                <Link href="/marketplace" spinner={false} className="flex h-full flex-col-reverse items-start justify-between gap-4 p-5 sm:flex-row sm:items-end sm:gap-6 sm:p-7">
                  <span>
                    <span className="block text-base font-bold sm:text-h3">سوق المواد</span>
                    {goods !== null && (
                      <>
                        <span className="mt-3 block text-3xl font-extrabold tabular-nums leading-none text-accent sm:mt-4 sm:text-4xl">
                          <CountUp value={goods} />
                          <span className="text-2xl">+</span>
                        </span>
                        <span className="mt-1.5 block text-sm text-ink-muted">عرض في سوق المواد</span>
                      </>
                    )}
                  </span>
                  <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface text-accent shadow-raised sm:size-20 sm:rounded-[1.6rem]">
                    <svg className="size-6 sm:size-[38px]" width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2.5 7.5h11v9h-11z" />
                      <path d="M13.5 10.5h4l3 3v3h-7z" />
                      <circle cx="6.5" cy="18.5" r="1.8" />
                      <circle cx="17" cy="18.5" r="1.8" />
                    </svg>
                  </span>
                </Link>
              </TiltCard>
            </li>

            {/* The ideas gallery. */}
            <li className="sm:col-span-2">
              <TiltCard max={3} className="tile h-full bg-card">
                <Link href="/ideas" spinner={false} className="flex h-full flex-col-reverse items-start justify-between gap-4 p-5 sm:flex-row sm:items-end sm:gap-6 sm:p-7">
                  <span>
                    <span className="block text-base font-bold sm:text-h3">أفكار وأعمال سابقة</span>
                    <span className="mt-1.5 block text-sm text-ink-muted">صور مشاريع منفّذة</span>
                  </span>
                  <span aria-hidden="true" className="grid h-14 w-24 shrink-0 grid-cols-3 grid-rows-2 gap-1 sm:h-24 sm:w-40 sm:gap-1.5">
                    <span className="col-span-2 row-span-2 rounded-xl sm:rounded-2xl bg-[linear-gradient(160deg,var(--color-tint),var(--color-accent)_140%)]" />
                    <span className="rounded-xl bg-[linear-gradient(160deg,var(--color-accent-soft),var(--color-tint))]" />
                    <span className="rounded-xl bg-[linear-gradient(160deg,color-mix(in_srgb,var(--color-brand-splash)_40%,white),var(--color-accent))]" />
                  </span>
                </Link>
              </TiltCard>
            </li>
          </ul>
        </Container>
      </section>

      {/* ---------------------------------------------------------------
          FEATURED PROPERTIES — the first shelf, because the board is what the
          site is for.
      --------------------------------------------------------------- */}
      {/* Rendered whether or not there is anything to render: a visitor who
          arrives before the first listing is approved should be invited to
          post one, not shown a page with no properties on it at all. */}
      <Section
        eyebrow="أحدث الإعلانات"
        title="عقارات معروضة الآن"
        subtitle="إعلانات مرخّصة من ملاك ووسطاء، تمت مراجعتها قبل النشر — من الغرفة إلى المجمع التجاري."
        href={properties.length > 0 ? "/properties" : undefined}
      >
        {properties.length > 0 ? (
          <ul className="snap-row grid gap-6 max-sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {/* On a phone one row that scrolls sideways card by card, as the app's property strip does
                (property_strip.dart; globals.css `.snap-row`); from sm the grid. */}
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

        <div className="reveal-stagger mt-10 flex flex-wrap gap-2.5">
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
        <ul className="reveal-stagger grid grid-cols-3 gap-2.5 sm:gap-4 lg:grid-cols-4">
          {PROPERTY_GROUPS.map((g) => (
            <li key={g.key}>
              <Link
                href={`/properties?type=${encodeURIComponent(g.label)}`}
                spinner={false}
                className="panel lift edge-light group flex h-full flex-col items-center gap-2.5 p-3.5 text-center sm:items-start sm:gap-4 sm:p-5 sm:text-start"
              >
                <span className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent sm:size-12 transition-[background-color,color,transform,scale] duration-medium ease-[var(--ease-spring)] group-hover:scale-110 group-hover:bg-accent group-hover:text-white group-hover:shadow-glow">
                  <PropertyGroupIcon group={g.key} />
                </span>
                <span className="text-[13px] font-bold leading-snug sm:text-[15px]">{g.label}</span>
              </Link>
            </li>
          ))}

          <li>
            <Link
              href="/properties"
              spinner={false}
              className="lift group flex h-full flex-col items-center gap-2.5 rounded-panel border border-dashed border-accent/40 bg-accent-soft/50 p-3.5 text-center text-accent sm:items-start sm:justify-between sm:gap-4 sm:p-5 sm:text-start"
            >
              <span className="grid size-11 place-items-center rounded-2xl bg-white text-accent sm:size-12 transition-transform duration-medium ease-[var(--ease-spring)] group-hover:scale-110">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="5" cy="12" r="1.4" />
                  <circle cx="12" cy="12" r="1.4" />
                  <circle cx="19" cy="12" r="1.4" />
                </svg>
              </span>
              <span className="text-[13px] font-bold leading-snug sm:text-[15px]">كل الأنواع</span>
            </Link>
          </li>
        </ul>
      </Section>

      {/* ---------------------------------------------------------------
          HOW LISTING WORKS — three steps on one rule that draws itself across
          as the row comes into view.
      --------------------------------------------------------------- */}
      <Section
        eyebrow="كيف أعرض عقاري؟"
        title="إعلانك منشور خلال 24 ساعة"
        subtitle="ثلاث خطوات، بدون عمولة وبدون وسيط — وإعلانك يظهر في التطبيق والموقع معاً."
      >
        <div className="relative">
          <div aria-hidden="true" className="absolute inset-x-[16%] top-[2.1rem] hidden h-px bg-line md:block">
            <div className="draw-x h-full bg-[linear-gradient(to_left,var(--color-brand-splash),var(--color-tint))]" />
          </div>
          {/* Below md each step is a row: its number at the start, its words beside it (a third of the column's length). */}
          <ol className="reveal-stagger relative grid gap-3 sm:gap-5 md:grid-cols-3">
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
            ].map((s) => (
              <li key={s.n} className="relative">
                <div className="panel lift edge-light flex h-full items-start gap-4 p-5 md:block md:p-7">
                  <span
                    aria-hidden="true"
                    className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-[linear-gradient(150deg,var(--color-brand-splash),var(--color-accent))] text-lg font-extrabold text-white shadow-glow md:size-14 md:rounded-2xl md:text-xl"
                  >
                    {s.n}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold md:mt-5 md:text-h3">{s.t}</h3>
                    <p className="mt-1.5 leading-relaxed text-ink-muted max-md:text-[15px] md:mt-2.5">{s.d}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Magnetic>
            <Link href="/me/properties/new" className="btn btn-primary">
              ابدأ بإضافة عقارك
            </Link>
          </Magnetic>
          <Link href="/support" spinner={false} className="link-rule text-sm font-semibold text-accent before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-['']">
            عندك سؤال؟ تواصل مع الدعم
          </Link>
        </div>
      </Section>

      {/* ---------------------------------------------------------------
          SPONSORED — inside the content, not above the masthead. Still the
          first slot below the fold, which is what the placement is sold on,
          and still labelled ممول on every card.
      --------------------------------------------------------------- */}
      {ads.length > 0 && (
        <Section
          tone="ground"
          eyebrow="إعلانات ممولة"
          title="عروض من معلنين على المنصة"
          tight
        >
          <ul
            className="snap-row grid gap-6 max-sm:gap-4 sm:grid-cols-2 lg:grid-cols-4"
            style={{ "--snap-item": "88%" } as React.CSSProperties}
          >
            {/* On a phone the app's sponsored strip: one advert to a screen, swiped (sponsored_strip.dart's PageView), the
                next one peeking; from sm the grid. */}
            {ads.map((a, i) => (
              <AdCard key={a.href} ad={a} index={i} />
            ))}
          </ul>
        </Section>
      )}

      {/* PROJECTS — the app's «المشاريع المعروضة», where the app draws it: after the properties and the sponsored row,
          before the market and the rated contractors. Its own read and its own gate (components/home/HomeProjects). */}
      <HomeProjects />

      {/* ---------------------------------------------------------------
          CONTRACTORS — the other half of the product, and clearly the second
          half rather than the opening act.
      --------------------------------------------------------------- */}
      {workers.length > 0 && (
        <Section
          eyebrow="وإذا كنت تبني"
          // Rated: the app's own heading for this section, word for word (rated_workers_carousel.dart's
          // RatedWorkersSection). The newest is the site's alone: the app hides the section while nobody is rated.
          title={showingRated ? "الأفضل تَقْيِيمَا" : "أحدث المقاولين المسجّلين"}
          subtitle={showingRated
            ? "مقاولون حصلوا على أعلى التقييمات"
            : "اطّلع على الأعمال السابقة والتقييمات، وتواصل مباشرة — دون وسيط ودون رسوم."}
          href={showingRated ? "/contractors?sort=rating" : "/contractors"}
        >
          <ul
            className="snap-row grid gap-6 max-sm:gap-4 sm:grid-cols-2 lg:grid-cols-3"
            style={{ "--snap-item": "88%" } as React.CSSProperties}
          >
            {/* On a phone one row that scrolls sideways card by card, as the app's rated contractors do
                (rated_workers_carousel.dart's ListView); the card draws its stars under the name, so the name keeps the
                column in an 88% card. From sm the grid. */}
            {workers.map((w, i) => (
              <ContractorCard key={w.href} worker={w} index={i} />
            ))}
          </ul>
        </Section>
      )}

      {/* ---------------------------------------------------------------
          TRADES — two strips drifting in opposite directions: the featured
          trades, then as many more. Every chip is the trade's own page; a
          pointer or keyboard focus pauses the strip, and under reduced motion
          each is a row that scrolls by hand.
      --------------------------------------------------------------- */}
      <Section
        tone="ground"
        eyebrow="التخصصات"
        title="ابحث عن مقاول حسب التخصص"
        subtitle="أكثر من ثمانين تخصصاً، لكل واحد منها صفحته ومقاولوه في كل مدينة."
        href="/trades"
        hrefLabel="كل التخصصات"
      >
        <div className="in-view -mx-5 space-y-3.5 sm:-mx-8 lg:-mx-10">
          {[featured, more].map((row, r) => (
            <Marquee
              key={r}
              label="التخصصات"
              reverse={r === 1}
              seconds={r === 0 ? 46 : 54}
              items={row.map((t) => (
                <Link
                  key={t.label}
                  href={`/trades/${encodeURIComponent(t.label)}`}
                  spinner={false}
                  className="group inline-flex items-center gap-2.5 rounded-full border border-card-edge bg-card py-2 pe-5 ps-2 text-sm font-semibold shadow-soft transition-[border-color,box-shadow,color] duration-fast hover:border-accent/40 hover:text-accent hover:shadow-lift"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent transition-colors duration-medium group-hover:bg-accent group-hover:text-white">
                    <TradeIcon icon={t.icon} size={18} />
                  </span>
                  {t.label}
                </Link>
              ))}
            />
          ))}
        </div>
      </Section>

      {/* ---------------------------------------------------------------
          TOOLS — the materials market, as a split rather than one more card
          grid. It stood beside the build-cost calculator until the owner
          removed it (10 Nov 2026).
      --------------------------------------------------------------- */}
      <Section eyebrow="أدوات تفيدك" title="قبل أن تبدأ المشروع">
        <FeatureSplit
          href="/marketplace"
          title="سوق المواد والمعدات"
          body="مواد بناء ومعدات ثقيلة معروضة للبيع والإيجار من موردين في مدينتك، بأسعارهم وأرقامهم مباشرة."
          cta="تصفح السوق"
          icon={
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2.5 7.5h11v9h-11z" />
              <path d="M13.5 10.5h4l3 3v3h-7z" />
              <circle cx="6.5" cy="18.5" r="1.8" />
              <circle cx="17" cy="18.5" r="1.8" />
            </svg>
          }
        />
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
        <ul className="reveal-stagger flex flex-wrap gap-2.5">
          {cities.map((c) => (
            <li key={c}>
              <Link
                href={`/contractors/${encodeURIComponent(c)}`}
                spinner={false}
                className="lift group inline-flex items-center gap-2 rounded-full border border-card-edge bg-card px-4 py-2.5 text-sm font-medium shadow-soft max-sm:min-h-11"
              >
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-accent transition-transform duration-medium ease-[var(--ease-spring)] group-hover:-translate-y-0.5">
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
          shows on both. Second-to-last on purpose: somebody who has read this
          far is interested, and "keep this in your pocket" is the right ask at
          the end of a browse rather than an interruption at the top. On the
          deep ground, so the page turns a corner before it ends.
      --------------------------------------------------------------- */}
      <Section tone="ground" tight>
        <div className="mesh-deep grain in-view-scale relative grid items-center gap-10 overflow-hidden rounded-[var(--radius-hero)] p-8 shadow-overlay sm:p-12 lg:grid-cols-[1.25fr_0.75fr]">
          <div>
            <p className="eyebrow mb-4 text-tint">تطبيق مقاولون</p>
            <h2 className="text-balance text-h2 font-bold text-white">
              نفس المنصة، في جيبك
            </h2>
            <p className="mt-4 max-w-xl text-lede text-pretty text-white/70">
              أضف عقارك وتابع المهتمين، استقبل عروض الأسعار، وراسل المقاولين
              مباشرة — إعلاناتك ومحادثاتك واحدة في التطبيق والموقع.
            </p>
            <AppStoreBadges tone="light" className="mt-8" />
          </div>

          <ul className="reveal-stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {[
              { t: "إشعارات فورية", d: "يصلك تنبيه لحظة ما يهتم أحد بإعلانك." },
              { t: "محادثات داخل المنصة", d: "بدون مشاركة رقمك حتى تختار أنت." },
              { t: "إدارة إعلاناتك", d: "عدّل، أوقف، أو جدّد الترخيص من جوالك." },
            ].map((f) => (
              <li key={f.t} className="glass-deep flex gap-3.5 rounded-2xl p-4">
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-tint/15 text-tint"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7" />
                  </svg>
                </span>
                <span>
                  <span className="block font-bold text-white">{f.t}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-white/65">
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
      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold max-sm:min-h-11 transition-[background-color,border-color,color,transform,scale] duration-fast active:scale-[0.97] ${
        accent
          ? "bg-accent text-white shadow-glow hover:bg-accent-strong"
          : "glass text-ink-muted hover:border-accent/50 hover:text-accent"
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
      className="tile mesh in-view group grid items-center gap-8 p-8 sm:p-10 md:grid-cols-[1fr_auto]"
    >
      <div>
        <h3 className="text-h2 font-bold">{title}</h3>
        <p className="mt-3 max-w-xl text-lede leading-relaxed text-ink-muted">{body}</p>
        <span className="link-rule mt-6 text-sm font-bold text-accent">
          {cta}
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-medium ease-[var(--ease-spring)] group-hover:-translate-x-1">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </span>
      </div>
      <span aria-hidden="true" className="grid size-28 place-items-center justify-self-center rounded-[2rem] bg-surface text-accent shadow-float transition-transform duration-slow ease-[var(--ease-spring)] group-hover:-rotate-6 group-hover:scale-105 md:size-36">
        {icon}
      </span>
    </Link>
  );
}
