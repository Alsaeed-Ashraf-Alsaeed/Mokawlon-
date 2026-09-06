import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Suspense } from "react";
import { listPropertiesCached } from "@/lib/data/properties";
import { PropertyCard } from "@/components/PropertyCard";
import { FilterSelect } from "@/components/FilterSelect";
import { SinceSelect } from "@/components/SinceSelect";
import { PropertyFilters } from "@/components/properties/PropertyFilters";
import type { PropertySort } from "@/lib/data/properties";
import { sinceDate } from "@/lib/since";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadMore } from "@/components/layout/LoadMore";
import { CtaBand } from "@/components/layout/CtaBand";
import { PLACES } from "@/lib/cities";
import {
  OFFER_GROUP_LABEL,
  PROPERTY_GROUPS,
  PROPERTY_TYPES,
} from "@/lib/generated/propertySchema";
import type { OfferGroup } from "@/lib/models/property";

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

export const metadata: Metadata = {
  title: "عقارات للبيع والإيجار",
  description:
    "شقق وفلل وأراضٍ ومحلات واستراحات وكل أنواع العقارات في السعودية — للبيع والإيجار، بإعلانات مرخّصة وتمت مراجعتها.",
  alternates: { canonical: "/properties" },
};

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

const OFFER_TABS: OfferGroup[] = ["sale", "rent", "wanted", "other"];

export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { offer, city, type, since, sort, pmin, pmax, amin, amax, rooms, baths, after } =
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
  const offerGroup: OfferGroup = OFFER_TABS.includes(offer as OfferGroup)
    ? (offer as OfferGroup)
    : "sale";

  const { properties, nextCursor } = await listPropertiesCached({
    offerGroup,
    place: city ?? undefined,
    type: typeParamToKey(type),
    postedAfter,
    sort: order,
    ...ranges,
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (offer) p.set("offer", offer);
    if (city) p.set("city", city);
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

  const typeOptions = [
    ...PROPERTY_GROUPS.map((g) => g.label),
    ...PROPERTY_TYPES.map((t) => t.label),
  ];

  const refined = Object.values(ranges).some((v) => v !== null) || order !== "newest";
  const filtered = Boolean(city || type || postedAfter) || refined;

  return (
    <main>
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
          <Toolbar
            count={
              <>
                {properties.length > 0 && (
                  <span className="font-semibold text-ink-muted tabular-nums">
                    {properties.length}
                  </span>
                )}{" "}
                {properties.length > 0 ? "إعلان معروض" : ""}
                {filtered && (
                  <Link
                    href={qs({ city: undefined, type: undefined, since: undefined, sort: undefined, pmin: undefined, pmax: undefined, amin: undefined, amax: undefined, rooms: undefined, baths: undefined, after: undefined })}
                    spinner={false}
                    className="ms-4 font-semibold text-accent hover:underline"
                  >
                    مسح الفلاتر
                  </Link>
                )}
              </>
            }
          >
            <span className="hidden text-sm font-semibold text-ink-faint sm:inline">تصفية:</span>
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-3xl sm:flex-row">
              <FilterSelect
                param="city"
                options={PLACES}
                allLabel="كل المدن"
                label="المدينة"
                basePath="/properties"
              />
              <FilterSelect
                param="type"
                options={typeOptions}
                allLabel="كل الأنواع"
                label="نوع العقار"
                basePath="/properties"
              />
              <SinceSelect basePath="/properties" />
            </div>
            <Link
              href="/properties/map"
              spinner={false}
              className="btn btn-quiet ms-auto px-4 py-2 text-sm"
            >
              <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5z" />
                <path d="M9 4v13M15 6.5v13" />
              </svg>
              الخريطة
            </Link>
            <div className="w-full border-t border-line/60 pt-3">
              <PropertyFilters basePath="/properties" />
            </div>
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
            <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {properties.map((p, i) => (
                <PropertyCard key={p.id} property={p} index={i} />
              ))}
            </ul>
          )}

          {nextCursor && <LoadMore href={qs({ after: nextCursor })} />}
        </div>
      </Container>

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
