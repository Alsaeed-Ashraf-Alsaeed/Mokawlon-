// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { notFound, permanentRedirect } from "next/navigation";
import { listPropertyCards } from "@/lib/data/propertyCards";
import { placeCount, MIN_FOR_PAGE } from "@/lib/data/propertyPlaces";
import { canonicalCity } from "@/lib/cities";
import { PropertyCard } from "@/components/PropertyCard";
import { decodeSegment, jsonLdScript } from "@/lib/safe";
import { propertiesItemList, faqJsonLd } from "@/lib/seo";
import { PageHero } from "@/components/layout/PageHero";
import { Section } from "@/components/layout/Section";
import { EmptyState } from "@/components/layout/EmptyState";
import { CtaBand } from "@/components/layout/CtaBand";
import { OFFER_GROUP_LABEL } from "@/lib/generated/propertySchema";
import type { OfferGroup } from "@/lib/models/property";

/**
 * «عقارات للبيع في الرياض» — the query this platform exists to answer, and the
 * one it had no page for.
 *
 * The board at `/properties` filters by city through a query string, which is
 * right for someone already on it and useless to someone arriving from a
 * search engine: the filtered view canonicalises to the board above it, so it
 * cannot rank, and nothing in the sitemap names a city at all. Meanwhile the
 * contractor directory — the secondary product — has a page per city and per
 * city×trade, 292 of them.
 *
 * ## Why `/properties/city/…` and not `/properties/…`
 *
 * `/properties/{id}` is already the listing page, and its ids are indexed. A
 * bare `/properties/الرياض` would be ambiguous with them and moving the
 * listings would break every URL Google already holds. A static segment costs
 * one path element and settles it.
 */
export const revalidate = 3600;

type Params = { params: Promise<{ city: string }>; searchParams: Promise<{ offer?: string }> };

const OFFERS: OfferGroup[] = ["sale", "rent", "wanted", "other"];

/**
 * The heading for each group, as a phrase rather than a label.
 *
 * `OFFER_GROUP_LABEL` gives «للبيع», «للإيجار», «مطلوب», «أخرى» — which read as
 * tab captions and not as sentences. Dropping them into `عقارات ${label} في
 * ${city}` produced «عقارات مطلوب في المدينة المنورة», which is not Arabic
 * anyone writes, and it is the page's <h1> and its <title>.
 */
const HEADING: Record<OfferGroup, (city: string) => string> = {
  sale: (c) => `عقارات للبيع في ${c}`,
  rent: (c) => `عقارات للإيجار في ${c}`,
  wanted: (c) => `مطلوب عقارات في ${c}`,
  other: (c) => `عروض عقارية أخرى في ${c}`,
};

/** The same, as a noun phrase for mid-sentence use. */
const NOUN: Record<OfferGroup, string> = {
  sale: "عقار معروض للبيع",
  rent: "عقار معروض للإيجار",
  wanted: "طلب عقاري",
  other: "عرض عقاري",
};
const offerFrom = (raw: string | undefined): OfferGroup =>
  OFFERS.includes(raw as OfferGroup) ? (raw as OfferGroup) : "sale";

/**
 * No `generateStaticParams`, deliberately.
 *
 * The first version had one, and the route built as SSG — and then returned
 * 500 for every request in production while rendering fine in dev. A
 * prerendered page cannot read `searchParams`, and the offer tab is a search
 * param. Dev never caught it because dev renders every request on demand.
 *
 * The tabs could have moved into the path to keep the page static, but the
 * page is cheap either way. On Firestore `propertyPlaceIndex` and the board read
 * both cache across instances, so a request costs a cache read, not a sweep. On
 * Postgres the city index is held a few minutes per process — which also makes the
 * metadata's call and the page's call one read — and the board read is a keyset
 * query of a few hundred buffers, not cached.
 *
 */
const path = (city: string, offer: OfferGroup) =>
  `/properties/city/${encodeURIComponent(city)}${offer === "sale" ? "" : `?offer=${offer}`}`;

export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const city = decodeSegment((await params).city);
  const offer = offerFrom((await searchParams).offer);
  const place = await placeCount(city);
  if (!place) return { title: "مدينة غير موجودة", robots: { index: false } };

  const n = place.byOffer[offer];
  return {
    title: HEADING[offer](city),
    description: n
      ? `${n} ${NOUN[offer]} في ${city} — شقق وفلل وأراضٍ ومحلات بإعلانات مرخّصة تُراجع قبل النشر.`
      : `إعلانات عقارية مرخّصة في ${city}، تُراجع قبل النشر.`,
    alternates: { canonical: path(city, offer) },
    // Two ways to be too thin to index, and both still render: someone
    // followed a link and deserves the page and its onward links. Neither
    // belongs in a search result, because a page with one listing competing
    // against the board that has all of them is how a site acquires doorway
    // pages — the exact thing `geoIndex`'s floor exists to prevent on the
    // contractor side.
    //
    //  * nothing at all under this offer group;
    //  * fewer than `MIN_FOR_PAGE` listings in the city altogether.
    ...(n && place.count >= MIN_FOR_PAGE
      ? {}
      : { robots: { index: false, follow: true } }),
  };
}

export default async function PropertyCityPage({ params, searchParams }: Params) {
  const requested = decodeSegment((await params).city);

  // A variant spelling consolidates onto the canonical page, exactly as
  // `/contractors/[city]` does: both spellings are in circulation and they
  // must not compete for the same query.
  const city = canonicalCity(requested);
  if (city !== requested) permanentRedirect(`/properties/city/${encodeURIComponent(city)}`);

  const place = await placeCount(city);
  if (!place) notFound();

  const offer = offerFrom((await searchParams).offer);
  const { cards } = await listPropertyCards({
    offerGroup: offer,
    place: city,
    limit: 24,
  });

  const heading = HEADING[offer](city);
  const faqs = [
    {
      q: `كم عدد ${NOUN[offer] === "طلب عقاري" ? "الطلبات العقارية" : "العقارات"} في ${city}؟`,
      a: `يوجد حالياً ${place.byOffer[offer]} ${NOUN[offer]} في ${city} على منصة مقاولون، وجميعها إعلانات مرخّصة تُراجع قبل النشر.`,
    },
    {
      q: `هل الإعلانات في ${city} مرخّصة؟`,
      a: "نعم. لا يُنشر أي إعلان عقاري دون رقم ترخيص إعلان وتاريخ انتهائه الصادرين عن الهيئة العامة للعقار، ويتوقف عرض الإعلان تلقائياً فور انتهاء ترخيصه.",
    },
    {
      q: `كيف أعرض عقاري في ${city}؟`,
      a: "أضف إعلانك من صفحة «أضف عقارك»، وأدخل بيانات العقار ورقم ترخيص الإعلان، ثم يراجعه فريق المنصة قبل نشره.",
    },
  ];

  return (
    <main>
      {cards.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: jsonLdScript(
              propertiesItemList(cards, heading),
            ),
          }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(faqJsonLd(faqs)) }}
      />

      <PageHero
        crumbs={[
          { label: "الرئيسية", href: "/" },
          { label: "العقارات", href: "/properties" },
          { label: city },
        ]}
        eyebrow="مدينة"
        title={heading}
        lede={`إعلانات عقارية مرخّصة في ${city}، من ملاك ووسطاء، تتم مراجعتها قبل النشر.`}
        meta={`${place.count} إعلاناً في ${city}`}
        action={
          <Link href="/me/properties/new" className="btn btn-primary">
            أضف عقارك
          </Link>
        }
      />

      {/* The offer tabs, as links rather than a filter: each is its own page
          with its own canonical, so they must be crawlable anchors. */}
      <Section>
        <nav aria-label="نوع العرض" className="mb-6 flex flex-wrap gap-2">
          {OFFERS.map((tab) => (
            <Link
              key={tab}
              href={path(city, tab)}
              aria-current={tab === offer ? "page" : undefined}
              className={`inline-flex items-center rounded-full border px-4 py-1.5 text-sm max-sm:min-h-11 transition-colors duration-fast ${
                tab === offer
                  ? "border-accent bg-accent text-white"
                  : "border-line text-ink-muted hover:border-accent hover:text-accent"
              }`}
            >
              {OFFER_GROUP_LABEL[tab]}
              {place.byOffer[tab] > 0 && (
                <span className="ms-1.5 opacity-70">{place.byOffer[tab]}</span>
              )}
            </Link>
          ))}
        </nav>

        {cards.length ? (
          // A list, as every board's is: each PropertyCard is its own <li> (in a <div> it drew its list marker beside
          // the card), staggered from the first like the board's.
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card, i) => (
              <PropertyCard key={card.href} property={card} index={i} />
            ))}
          </ul>
        ) : (
          <EmptyState
            title={`لا يوجد ${NOUN[offer]} في ${city} حالياً`}
            hint="جرّب نوع عرض آخر، أو تصفح كل العقارات."
            action={<Link href="/properties" className="btn btn-primary">كل العقارات</Link>}
          />
        )}
      </Section>

      <CtaBand
        title={`تعرض عقاراً في ${city}؟`}
        body="أضف إعلانك برقم ترخيصه، ويظهر بعد مراجعته."
        primary={{ href: "/me/properties/new", label: "أضف عقارك" }}
      />
    </main>
  );
}
