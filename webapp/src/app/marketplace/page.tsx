// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";

import type { ListingSort } from "@/lib/data/listings";
import { listListingCards } from "@/lib/data/listingCards";
import type { ListingCondition, ListingOfferGroup } from "@/lib/models/listing";
import { CONDITION_LABEL } from "@/lib/models/listing";
import {
  LISTING_GROUPS,
  LISTING_FAMILY_LABEL,
  OFFER_GROUP_LABEL,
} from "@/lib/generated/listingSchema";
import { ListingCard } from "@/components/ListingCard";
import { PlaceFilter } from "@/components/PlaceFilter";
import { FilterSelect } from "@/components/FilterSelect";
import { SinceSelect } from "@/components/SinceSelect";
import { sinceDate } from "@/lib/since";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { EmptyState } from "@/components/layout/EmptyState";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { withCursor } from "@/lib/cursorUrl";
import { CtaBand } from "@/components/layout/CtaBand";
import { jsonLdScript } from "@/lib/safe";
import { faqJsonLd } from "@/lib/seo";

/**
 * سوق المواد والمعدات — the board.
 *
 * ## One board, three pages
 *
 * بيع / إيجار / مطلوب are TABS, not a filter: each changes the heading, the
 * listings and what the visitor came for, so each gets its own title,
 * description and canonical. That is the same decision the property board
 * makes, and it is also what holds the composite-index count at fifteen — the
 * offer group is in every query, so it is a prefix on all of them and
 * multiplies nothing.
 *
 * Equipment is mostly HIRED rather than sold, which is why the rent tab exists
 * at all; the leading Saudi equipment marketplace carries «طلبات معدات» as a
 * first-class category too.
 */
export const revalidate = 900;

type Search = Promise<{
  offer?: string;
  city?: string;
  district?: string;
  category?: string;
  condition?: string;
  brand?: string;
  delivery?: string;
  qmin?: string;
  pmin?: string;
  pmax?: string;
  since?: string;
  sort?: string;
  after?: string;
}>;

const OFFER_TABS: ListingOfferGroup[] = ["sale", "rent", "wanted"];

const OFFER_SEO: Record<ListingOfferGroup, { title: string; description: string }> = {
  sale: {
    title: "مواد ومعدات بناء للبيع في السعودية",
    description:
      "أسمنت وحديد وبلوك وسيراميك ومعدات ثقيلة وعدد وقطع غيار للبيع في السعودية — بالكمية والوحدة والسعر، من موردين ومقاولين.",
  },
  rent: {
    title: "معدات بناء للإيجار في السعودية",
    description:
      "حفارات وشيولات وكرينات ورافعات وسقالات وشدات للإيجار باليوم أو الأسبوع أو الشهر، مع مشغّل أو بدونه.",
  },
  wanted: {
    title: "مطلوب مواد ومعدات بناء",
    description:
      "طلبات شراء وتأجير مواد ومعدات البناء المنشورة من مقاولين وأصحاب مشاريع في السعودية.",
  },
};

const offerFrom = (raw: string | undefined): ListingOfferGroup =>
  OFFER_TABS.includes(raw as ListingOfferGroup)
    ? (raw as ListingOfferGroup)
    : "sale";

const sortFrom = (raw: string | undefined): ListingSort =>
  raw === "priceAsc" || raw === "priceDesc" ? raw : "newest";

const posInt = (raw: string | undefined, max: number): number | null => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= max ? n : null;
};

/** The Arabic label a category filter is written as, back to its key. */
const CONDITION_KEYS: ListingCondition[] = [
  "new",
  "likeNew",
  "used",
  "refurbished",
  "scrap",
];
const conditionFrom = (label: string | undefined): ListingCondition | undefined =>
  CONDITION_KEYS.find((k) => CONDITION_LABEL[k] === label);

const groupFrom = (label: string | undefined): string | undefined =>
  LISTING_GROUPS.find((g) => g.label === label)?.key;

const path = (offer: ListingOfferGroup) =>
  offer === "sale" ? "/marketplace" : `/marketplace?offer=${offer}`;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const offer = offerFrom((await searchParams).offer);
  const seo = OFFER_SEO[offer];
  return {
    title: seo.title,
    description: seo.description,
    // Every other filter — city, category, condition, brand, the price and
    // quantity windows, the sort and the paging cursor — collapses to its
    // offer tab. Those combinations are effectively unbounded and each is a
    // near-duplicate of the board it filters; left self-canonical they would
    // spend the crawl budget the listings themselves need.
    alternates: { canonical: path(offer) },
  };
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const sp = await searchParams;
  const offerGroup = offerFrom(sp.offer);
  const sort = sortFrom(sp.sort);
  const postedAfter = sinceDate(sp.since);
  const category = groupFrom(sp.category);
  const condition = conditionFrom(sp.condition);

  const { cards, nextCursor } = await listListingCards({
    offerGroup,
    place: sp.city,
    district: sp.district,
    category,
    condition,
    brand: sp.brand,
    deliveryOnly: sp.delivery === "1",
    qtyMin: posInt(sp.qmin, 100_000_000),
    priceMin: posInt(sp.pmin, 100_000_000_000),
    priceMax: posInt(sp.pmax, 100_000_000_000),
    postedAfter,
    sort,
    cursor: sp.after ?? null,
  });

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v && k !== "after") p.set(k, v);
    }
    for (const [k, v] of Object.entries(extra)) {
      if (v === undefined) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    return s ? `/marketplace?${s}` : "/marketplace";
  };

  // The action's own base URL, as a STRING — see `withCursor`.
  const baseHref = qs({ after: undefined });

  /** One more page, appended — see `AppendList`. Closes over the filters this
   *  render already parsed, so what arrives cannot come from a different query
   *  than what is already on screen. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const page = await listListingCards({
      offerGroup,
      place: sp.city,
      district: sp.district,
      category,
      condition,
      brand: sp.brand,
      deliveryOnly: sp.delivery === "1",
      qtyMin: posInt(sp.qmin, 100_000_000),
      priceMin: posInt(sp.pmin, 100_000_000_000),
      priceMax: posInt(sp.pmax, 100_000_000_000),
      postedAfter,
      sort,
      cursor,
    });
    return {
      rows: page.cards.map((c, i) => (
        <ListingCard key={c.href} listing={c} index={i} />
      )),
      next: page.nextCursor,
      href: page.nextCursor ? withCursor(baseHref, page.nextCursor) : null,
    };
  }

  const filtered = Boolean(
    sp.city || sp.district || sp.category || sp.condition || sp.brand || sp.delivery ||
    sp.qmin || sp.pmin || sp.pmax || postedAfter || sort !== "newest",
  );

  const faqs = [
    {
      q: "كيف أعرض مادة أو معدة للبيع؟",
      a: "من «أضف عرضك»: تختار الصنف من الدليل، ثم تجيب على أسئلة ذلك الصنف — الكمية والوحدة والحالة والسعر والتوصيل — وترفع الصور. يراجع الفريق العرض قبل نشره.",
    },
    {
      q: "هل يمكن تأجير المعدات وليس شراءها فقط؟",
      a: "نعم. تبويب «للإيجار» مخصص لذلك، ويسأل عن مدة الإيجار الأقل والتشغيل مع مشغّل أو بدونه والتأمين والنقل إلى الموقع.",
    },
    {
      q: "هل تُراجع العروض قبل النشر؟",
      a: "نعم. كل عرض يُقدَّم بحالة «قيد المراجعة» ولا يظهر في السوق حتى يعتمده فريق المنصة.",
    },
  ];

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(faqJsonLd(faqs)) }}
      />

      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "سوق المواد والمعدات" }]}
        eyebrow="سوق المواد والمعدات"
        title={OFFER_SEO[offerGroup].title}
        lede={OFFER_SEO[offerGroup].description}
        action={
          <Link href="/me/goods/new" className="btn btn-primary">
            أضف عرضك
          </Link>
        }
      />

      {/* The offer tabs. Links, not controls: each is its own page with its
          own canonical, so they must be crawlable anchors. */}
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
                href={path(tab)}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors duration-fast ${
                  active
                    ? "border-accent text-accent"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                {OFFER_GROUP_LABEL[tab]}
              </Link>
            );
          })}
        </nav>

        <div className="py-8">
          <Toolbar count={cards.length}>
            <FilterSelect
              param="category"
              options={LISTING_GROUPS.map((g) => g.label)}
              allLabel="كل الأقسام"
              label="القسم"
              basePath="/marketplace"
            />
            {/* المنطقة ← المدينة ← الحي. A listing DOES carry a district and
                writes it into `placeTags`, so the third rung is real here. */}
            <PlaceFilter
              basePath="/marketplace"
              districts
              className="min-w-0 flex-1"
            />
            <FilterSelect
              param="condition"
              options={CONDITION_KEYS.map((k) => CONDITION_LABEL[k])}
              allLabel="أي حالة"
              label="الحالة"
              basePath="/marketplace"
            />
            <SinceSelect basePath="/marketplace" />
          </Toolbar>

          {cards.length === 0 ? (
            <EmptyState
              title={
                filtered
                  ? "لا توجد عروض بهذه الفلاتر"
                  : `لا توجد عروض ${OFFER_GROUP_LABEL[offerGroup]} حالياً`
              }
              hint={
                filtered
                  ? "جرّب توسيع البحث أو مسح الفلاتر."
                  : "كل عرض يُراجع قبل نشره، فقد لا يظهر فوراً."
              }
              action={
                filtered ? (
                  <Link
                    href={path(offerGroup)}
                    className="btn btn-outline"
                  >
                    مسح الفلاتر
                  </Link>
                ) : (
                  <Link href="/me/goods/new" className="btn btn-primary">
                    أضف عرضك
                  </Link>
                )
              }
            />
          ) : (
            <AppendList
              listClassName="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              initialNext={nextCursor}
              initialHref={nextCursor ? qs({ after: nextCursor }) : null}
              load={loadMore}
              endLabel="وصلت إلى آخر العروض المطابقة"
            >
              {cards.map((c, i) => (
                <ListingCard key={c.href} listing={c} index={i} />
              ))}
            </AppendList>
          )}
        </div>

        {/* The families, as a way in. Four words that mean something to a
            buyer standing in front of a half-built villa. */}
        <nav
          aria-label="تصفح حسب القسم"
          className="border-t border-line/70 py-10"
        >
          <h2 className="mb-4 text-sm font-semibold text-ink">تصفح حسب القسم</h2>
          <ul className="flex flex-wrap gap-2">
            {LISTING_GROUPS.map((g) => (
              <li key={g.key}>
                <Link
                  href={qs({ category: g.label, after: undefined })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent"
                >
                  {g.label}
                  <span className="text-xs opacity-60">
                    {LISTING_FAMILY_LABEL[g.family]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Container>

      <CtaBand
        eyebrow="للموردين والمقاولين"
        title="عندك مواد أو معدات؟"
        body="اعرضها بالكمية والوحدة والسعر، وتظهر بعد مراجعتها لمقاولين يبحثون عنها في مدينتك."
        primary={{ href: "/me/goods/new", label: "أضف عرضك" }}
        secondary={{ href: "/support", label: "تحتاج مساعدة؟" }}
      />
    </main>
  );
}
