import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Suspense } from "react";
import { listPropertiesCached } from "@/lib/data/properties";
import { PropertyCard } from "@/components/PropertyCard";
import { FilterSelect } from "@/components/FilterSelect";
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
 * No `export const revalidate`: this route reads `searchParams` and is
 * dynamic; the Firestore read is cached in `listPropertiesCached` instead —
 * the requests board's exact arrangement.
 */

type Search = Promise<{
  offer?: string;
  city?: string;
  type?: string;
  after?: string;
}>;

export const metadata: Metadata = {
  title: "عقارات للبيع والإيجار",
  description:
    "شقق وفلل وأراضٍ ومحلات واستراحات وكل أنواع العقارات في السعودية — للبيع والإيجار، بإعلانات مرخصة وتمت مراجعتها.",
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
  const { offer, city, type, after } = await searchParams;
  const offerGroup: OfferGroup = OFFER_TABS.includes(offer as OfferGroup)
    ? (offer as OfferGroup)
    : "sale";

  const { properties, nextCursor } = await listPropertiesCached({
    offerGroup,
    place: city ?? undefined,
    type: typeParamToKey(type),
    cursor: after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    if (offer) p.set("offer", offer);
    if (city) p.set("city", city);
    if (type) p.set("type", type);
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

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">العقارات</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            إعلانات عقارية مرخصة من ملاك ووسطاء، تتم مراجعتها قبل النشر — من
            الغرفة إلى المجمع التجاري.
          </p>
        </div>
        <Link
          href="/me/properties/new"
          className="rounded-card bg-accent px-5 py-2.5 text-sm font-semibold text-white"
        >
          أضف عقارك
        </Link>
      </div>

      <nav className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="نوع العرض">
        {OFFER_TABS.map((tab) => (
          <Chip
            key={tab}
            href={qs({ offer: tab === "sale" ? undefined : tab, after: undefined })}
            active={offerGroup === tab}
          >
            {OFFER_GROUP_LABEL[tab]}
          </Chip>
        ))}
      </nav>

      <Suspense>
        <div className="mt-4 flex max-w-2xl flex-col gap-2 sm:flex-row">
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
        </div>
      </Suspense>

      {properties.length === 0 ? (
        <div className="mt-12 text-center">
          <p className="text-ink-faint">
            لا توجد عقارات مطابقة — جرّب توسيع الفلاتر
          </p>
          <Link
            href="/me/properties/new"
            className="mt-4 inline-block rounded-card bg-accent px-6 py-3 font-semibold text-white"
          >
            أضف أول إعلان
          </Link>
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {properties.map((p, i) => (
            <PropertyCard key={p.id} property={p} index={i} />
          ))}
        </ul>
      )}

      {nextCursor && (
        <div className="mt-6 text-center">
          <Link
            href={qs({ after: nextCursor })}
            className="inline-block rounded-card border border-accent px-6 py-2.5 font-semibold text-accent"
          >
            عرض المزيد
          </Link>
        </div>
      )}

      <section className="card mt-10 bg-tint/40 p-5 text-center">
        <h2 className="font-bold">عندك عقار تبي تعرضه؟</h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-muted">
          انشر إعلانك برقم ترخيص الهيئة العامة للعقار، وتتم مراجعته قبل ظهوره
          للجميع في التطبيق والموقع.
        </p>
        <Link
          href="/me/properties/new"
          className="mt-4 inline-block rounded-card bg-accent px-6 py-2.5 font-semibold text-white"
        >
          أضف عقارك
        </Link>
      </section>
    </main>
  );
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`rounded-pill border px-3 py-1.5 transition-colors ${
        active
          ? "border-accent bg-accent text-white"
          : "border-edge bg-card text-ink-muted hover:border-accent/50"
      }`}
    >
      {children}
    </Link>
  );
}
