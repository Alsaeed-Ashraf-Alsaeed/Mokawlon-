// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Suspense } from "react";
import { listPropertiesCached } from "@/lib/data/properties";
import { PropertyCard } from "@/components/PropertyCard";
import { cardFromProperty } from "@/lib/models/propertyCard";
import { PropertyFilters } from "@/components/properties/PropertyFilters";
import type { PropertySort } from "@/lib/data/properties";
import { sinceDate } from "@/lib/since";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { EmptyState } from "@/components/layout/EmptyState";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { withCursor } from "@/lib/cursorUrl";
import { CtaBand } from "@/components/layout/CtaBand";
import {
  OFFER_GROUP_LABEL,
  PROPERTY_GROUPS,
  PROPERTY_TYPES,
} from "@/lib/generated/propertySchema";
import type { OfferGroup } from "@/lib/models/property";
import { propertiesItemList } from "@/lib/seo";
import { propertyPlaceIndex, MIN_FOR_PAGE } from "@/lib/data/propertyPlaces";
import { jsonLdScript } from "@/lib/safe";

/**
 * The public property board — offer-first like every Saudi property surface:
 * للبيع / للإيجار / مطلوب / أخرى are the primary tabs and always part of the
 * query, which is also what keeps the composite-index count at six.
 *
 * ## The layout
 *
 * It used to be the app's screen: a 20px `<h1>`, then three separate rows of
 * loose controls — offer chips, two selects, and nothing tying them together —
 * then a grid, all inside `max-w-6xl`. Now it is a page: a header band that
 * says what the board is and carries the one action it wants (`أضف عقارك`), the
 * offer tabs as a real segmented control inside that band because they are a
 * property of the *page* rather than a filter on it, and everything that
 * genuinely is a filter in one sticky toolbar with the result count opposite —
 * so the number moves when a filter does, which is the only feedback a filter
 * owes you.
 *
 * No `export const revalidate`: this route reads `searchParams` and is
 * dynamic; the Firestore read is cached in `listPropertiesCached` instead —
 * the requests board's exact arrangement.
 */

type Search = Promise<{
  offer?: string;
  city?: string;
  district?: string;
  type?: string;
  since?: string;
  sort?: string;
  pmin?: string;
  pmax?: string;
  amin?: string;
  amax?: string;
  rooms?: string;
  baths?: string;
  after?: string;
}>;

/** A positive integer from the query string, or null — anything a control
 *  could not have produced is treated as absent, never clamped. */
function posInt(raw: string | undefined, max: number): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= max ? n : null;
}

function sortFrom(raw: string | undefined): PropertySort {
  return raw === "priceAsc" || raw === "priceDesc" ? raw : "newest";
}

const OFFER_TABS: OfferGroup[] = ["sale", "rent", "wanted", "other"];

/**
 * One board, four pages.
 *
 * The offer tab is not a filter — it changes the heading, the listings and
 * what the visitor came for. «عقارات للإيجار» and «عقارات للبيع» are different
 * searches with different intent and very different volume. This page used to
 * carry one static title, one description and `canonical: "/properties"` for
 * all four, which meant the rent board rendered its own H1 while telling
 * Google its canonical was the sale board. Google honours the canonical: the
 * rent board was being folded into the sale board and could not rank on its
 * own terms.
 *
 * So each offer group gets its own title, description and canonical.
 */
const OFFER_SEO: Record<OfferGroup, { title: string; description: string }> = {
  sale: {
    title: "عقارات للبيع في السعودية",
    description:
      "شقق وفلل وأراضٍ ومحلات واستراحات للبيع في السعودية — إعلانات مرخّصة من ملاك ووسطاء، تتم مراجعتها قبل النشر.",
  },
  rent: {
    title: "عقارات للإيجار في السعودية",
    description:
      "شقق وفلل ومكاتب ومحلات للإيجار في السعودية — إعلانات مرخّصة من ملاك ووسطاء، تتم مراجعتها قبل النشر.",
  },
  wanted: {
    title: "مطلوب عقارات — طلبات شراء وإيجار",
    description:
      "طلبات عقارية منشورة من باحثين عن شقق وفلل وأراضٍ للشراء أو الإيجار في السعودية. اعرض عقارك على من يبحث عنه.",
  },
  other: {
    title: "عروض عقارية أخرى",
    description:
      "مشاركة ومزايدة واستثمار وغيرها من العروض العقارية في السعودية، بإعلانات مرخّصة تتم مراجعتها قبل النشر.",
  },
};

/** The offer group a query string asks for, defaulting the way the page does. */
function offerFrom(raw: string | undefined): OfferGroup {
  return OFFER_TABS.includes(raw as OfferGroup) ? (raw as OfferGroup) : "sale";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const { offer } = await searchParams;
  const group = offerFrom(offer);
  const seo = OFFER_SEO[group];

  // Every other filter — city, type, price, area, rooms, sort, and the `after`
  // cursor — collapses to its offer group. Those combinations are effectively
  // unbounded, and each one is a near-duplicate of the board it filters; left
  // self-canonical they would spend the crawl budget that the four boards and
  // the listings themselves need. Filtered views stay crawlable and keep
  // passing links onward; they simply do not compete as separate pages.
  return {
    title: seo.title,
    description: seo.description,
    alternates: {
      canonical: group === "sale" ? "/properties" : `/properties?offer=${group}`,
    },
  };
}

/** The Arabic label shown for a type filter is also its URL value, matching
 *  how the city filter already works; this resolves it back to the key the
 *  data layer queries by. */
function typeParamToKey(label: string | undefined): string | undefined {
  if (!label) return undefined;
  const group = PROPERTY_GROUPS.find((g) => g.label === label);
  if (group) return group.key;
  const type = PROPERTY_TYPES.find((t) => t.label === label);
  return type?.key;
}


export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { offer, city, district, type, since, sort, pmin, pmax, amin, amax, rooms, baths, after } =
    await searchParams;
  const postedAfter = sinceDate(since);
  const order = sortFrom(sort);
  const ranges = {
    priceMin: posInt(pmin, 100_000_000_000),
    priceMax: posInt(pmax, 100_000_000_000),
    areaMin: posInt(amin, 10_000_000),
    areaMax: posInt(amax, 10_000_000),
    rooms: posInt(rooms, 50),
    baths: posInt(baths, 50),
  };
  const offerGroup = offerFrom(offer);

  const { properties, nextCursor } = await listPropertiesCached({
    offerGroup,
    place: city ?? undefined,
    district: district ?? undefined,
    type: typeParamToKey(type),
    postedAfter,
    sort: order,
    ...ranges,
    cursor: after ?? null,
  });
  const cards = properties.map(cardFromProperty);

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (offer) p.set("offer", offer);
    if (city) p.set("city", city);
    // Only alongside a city. A district on its own names nothing the query can
    // narrow, and left in the URL it would survive a change of city as a
    // filter describing a place that does not exist.
    if (city && district) p.set("district", district);
    if (type) p.set("type", type);
    if (postedAfter) p.set("since", since as string);
    if (order !== "newest") p.set("sort", order);
    for (const [k, v] of [["pmin", ranges.priceMin], ["pmax", ranges.priceMax], ["amin", ranges.areaMin], ["amax", ranges.areaMax], ["rooms", ranges.rooms], ["baths", ranges.baths]] as const) {
      if (v !== null) p.set(k, String(v));
    }
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/properties?${s}` : "/properties";
  };

  // The action's own base URL, as a STRING — see `withCursor`. Capturing `qs`
  // itself is not allowed: a Server Function may only close over serialisable
  // values, and it is a function.
  const baseHref = qs({ after: undefined });

  /** One more page, appended — see `AppendList`. Closes over the filters this
   *  render already parsed, so the rows that arrive cannot come from a
   *  different query than the rows above them. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await listPropertiesCached({
      offerGroup,
      place: city ?? undefined,
      district: district ?? undefined,
      type: typeParamToKey(type),
      postedAfter,
      sort: order,
      ...ranges,
      cursor,
    });
    return {
      rows: page.properties.map(cardFromProperty).map((card, i) => (
        <PropertyCard key={card.href} property={card} index={i} />
      )),
      next: page.nextCursor,
      href: page.nextCursor ? withCursor(baseHref, page.nextCursor) : null,
    };
  }

  const typeOptions = [
    ...PROPERTY_GROUPS.map((g) => g.label),
    ...PROPERTY_TYPES.map((t) => t.label),
  ];

  // Cities that hold listings under the tab being shown. Ordered by how many,
  // capped at twenty-four: a wall of ninety city links is a link farm, and the
  // long tail is reachable from each city page anyway.
  const { cities: allPlaces } = await propertyPlaceIndex();
  const cityLinks = allPlaces
    // The same floor the sitemap and the pages themselves use. Linking a city
    // the sitemap omits and the page marks noindex would be the site pointing
    // at a page it has told Google to ignore.
    .filter((c) => c.count >= MIN_FOR_PAGE && c.byOffer[offerGroup] > 0)
    .slice(0, 24);

  const refined = Object.values(ranges).some((v) => v !== null) || order !== "newest";
  const filtered = Boolean(city || district || type || postedAfter) || refined;

  // The ItemList goes on the canonical view only. A filtered or paged view
  // points its canonical at the board above it, so markup here would describe
  // a page Google has been told not to index — noise at best, and at worst a
  // list that contradicts the one on the page that does get indexed.
  const canonicalView = !filtered && !after;

  return (
    <main>
      {canonicalView && properties.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLdScript(
              propertiesItemList(cards, OFFER_SEO[offerGroup].title),
            ),
          }}
        />
      )}
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "العقارات" }]}
        eyebrow="لوحة العقارات"
        title={`${OFFER_GROUP_LABEL[offerGroup]} في السعودية`}
        lede="إعلانات عقارية مرخّصة من ملاك ووسطاء، تتم مراجعتها قبل النشر — من الغرفة إلى المجمع التجاري."
        action={
          <Link href="/me/properties/new" className="btn btn-primary">
            أضف عقارك
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </Link>
        }
      />

      {/* The offer segment. It sits immediately under the band rather than in
          it, on its own rule, because it changes the page rather than filtering
          it — the heading above says which tab you are on. */}
      <Container width="wide">
        <nav
          aria-label="نوع العرض"
          className="flex gap-1.5 overflow-x-auto border-b border-line/70 pb-px pt-6"
        >
          {OFFER_TABS.map((tab) => {
            const active = offerGroup === tab;
            return (
              <Link
                key={tab}
                href={qs({ offer: tab === "sale" ? undefined : tab, after: undefined })}
                spinner={false}
                aria-current={active ? "page" : undefined}
                className={`relative shrink-0 px-5 py-3 text-[15px] font-semibold transition-colors duration-fast ${
                  active ? "text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                {OFFER_GROUP_LABEL[tab]}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 -bottom-px h-[3px] rounded-t-full bg-accent"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <Suspense>
          <Toolbar>
            {/* City, type and posted-since used to sit here as three loose
                selects, with the rest of the filters in a second row below. On
                a phone that stacked into five full-width rows before a single
                listing — the filters were the page. They all live in
                `PropertyFilters` now: one line on a desktop, and behind a
                counted «الفلاتر» button on a phone.

                The map link and the count ride its toggle row rather than
                `Toolbar`'s own `count` slot, which would have floated them
                against the middle of the open panel. The bar also carries its
                own «مسح الكل», so the count no longer repeats it. */}
            <PropertyFilters
              basePath="/properties"
              typeOptions={typeOptions}
              trailing={
                <>
                  <Link
                    href="/properties/map"
                    spinner={false}
                    className="btn btn-quiet shrink-0 px-4 py-2 text-sm"
                  >
                    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5z" />
                      <path d="M9 4v13M15 6.5v13" />
                    </svg>
                    الخريطة
                  </Link>
                  {properties.length > 0 && (
                    <span className="hidden text-sm text-ink-faint sm:inline">
                      <span className="font-semibold text-ink-muted tabular-nums">
                        {properties.length}
                      </span>{" "}
                      إعلان معروض
                    </span>
                  )}
                </>
              }
            />
          </Toolbar>
        </Suspense>

        <div className="pb-[var(--section-y)] pt-9">
          {properties.length === 0 ? (
            <EmptyState
              icon={
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 21h18" />
                  <path d="M5 21V7l7-4 7 4v14" />
                  <path d="M9 21v-6h6v6" />
                </svg>
              }
              title="لا توجد عقارات مطابقة"
              hint={
                filtered
                  ? "جرّب توسيع الفلاتر — مدينة أخرى، أو نوعاً أعم."
                  : "لا توجد إعلانات منشورة تحت هذا العرض بعد. كن أول من ينشر."
              }
              action={
                <div className="flex flex-wrap justify-center gap-3">
                  {filtered && (
                    <Link
                      href={qs({ city: undefined, type: undefined, since: undefined, sort: undefined, pmin: undefined, pmax: undefined, amin: undefined, amax: undefined, rooms: undefined, baths: undefined, after: undefined })}
                      className="btn btn-outline"
                    >
                      مسح الفلاتر
                    </Link>
                  )}
                  <Link href="/me/properties/new" className="btn btn-primary">
                    أضف عقارك
                  </Link>
                </div>
              }
            />
          ) : (
            <AppendList
              listClassName="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              initialNext={nextCursor}
              initialHref={nextCursor ? qs({ after: nextCursor }) : null}
              load={loadMore}
              endLabel="وصلت إلى آخر الإعلانات المطابقة"
            >
              {cards.map((card, i) => (
                <PropertyCard key={card.href} property={card} index={i} />
              ))}
            </AppendList>
          )}
        </div>
      </Container>

      {/* Where the city pages are reachable from.
          A page a crawler can only find in the sitemap is a page it treats as
          an orphan: the sitemap says it exists, nothing on the site says it
          matters. These links are how «عقارات للبيع في الرياض» inherits any of
          the board's own standing, and they are useful to a reader besides —
          the city filter above is a control, this is a set of destinations. */}
      {cityLinks.length > 0 && (
        <Container width="wide">
          <nav aria-label="العقارات حسب المدينة" className="border-t border-line/70 py-10">
            <h2 className="mb-4 text-sm font-semibold text-ink">
              {OFFER_GROUP_LABEL[offerGroup]} حسب المدينة
            </h2>
            <ul className="flex flex-wrap gap-2">
              {cityLinks.map((c) => (
                <li key={c.city}>
                  <Link
                    href={`/properties/city/${encodeURIComponent(c.city)}${
                      offerGroup === "sale" ? "" : `?offer=${offerGroup}`
                    }`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent"
                  >
                    {c.city}
                    <span className="text-xs opacity-60">{c.byOffer[offerGroup]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </Container>
      )}

      <CtaBand
        eyebrow="للملاك والوسطاء"
        title="عندك عقار تبي تعرضه؟"
        body="انشر إعلانك برقم ترخيص الهيئة العامة للعقار، وتتم مراجعته قبل ظهوره للجميع في التطبيق والموقع."
        primary={{ href: "/me/properties/new", label: "أضف عقارك" }}
        secondary={{ href: "/support", label: "تحتاج مساعدة؟" }}
      />
    </main>
  );
}
