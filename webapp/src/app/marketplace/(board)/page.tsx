// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { listListingCards, type ListingCardsPage } from "@/lib/data/listingCards";
import type { ListingOfferGroup } from "@/lib/models/listing";
import { LISTING_GROUPS, LISTING_FAMILY_LABEL, OFFER_GROUP_LABEL } from "@/lib/generated/listingSchema";
import { ListingCard } from "@/components/ListingCard";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { withCursor } from "@/lib/cursorUrl";
import { CtaBand } from "@/components/layout/CtaBand";
import { jsonLdScript } from "@/lib/safe";
import { faqJsonLd } from "@/lib/seo";
import {
  MARKET_OFFER_GROUPS, clearedMarket, marketFiltersFrom, marketHref, marketNarrows, marketOptions,
  type MarketFilters as Filters,
} from "@/lib/models/marketFilters";
import { MAP_WORDS, MARKET_BOARD } from "@/lib/models/boardWords";
import { BoardScope } from "@/components/boards/BoardScope";
import { BoardResults } from "@/components/boards/BoardResults";
import { BoardEmpty, BoardTabs, ClearFiltersAndSearch } from "@/components/boards/BoardBits";
import { BOARD_GRID, BoardSkeleton } from "@/components/boards/BoardSkeleton";
import { MarketFilters } from "@/components/marketplace/MarketFilters";

/**
 * سوق المواد والمعدات — the board.
 *
 * بيع / إيجار / مطلوب are TABS, not a filter: each changes the heading, the listings and what the visitor came for,
 * so each gets its own title, description and canonical. Then the app's one drawer behind «الفلاتر» (96270aa8; the
 * owner, 17 Nov 2026: «do the same for the goods … cover everything»): the place, the category in three rungs, the
 * condition, the time, the order by time or by price, the price window, and «المزيد» — the quantity, the brand (H1
 * matches it from its first letters, on the server), delivery — with a pill for each one applied.
 *
 * Read cost: one H1 page per render — one per apply, as one select's change was before; «عرض المزيد» one page more;
 * coming back to the tab one quiet read (`BoardScope`).
 */
export const revalidate = 900;

type Search = Promise<Record<string, string | string[] | undefined>>;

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

const path = (offer: ListingOfferGroup) => (offer === "sale" ? "/marketplace" : `/marketplace?offer=${offer}`);

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const offer = marketFiltersFrom(await searchParams).offerGroup;
  const seo = OFFER_SEO[offer];
  // Every other filter — and the paging cursor — collapses to its offer tab: near-duplicates of the board they filter.
  return { title: seo.title, description: seo.description, alternates: { canonical: path(offer) } };
}

async function readBoard(filters: Filters, cursor: string | null): Promise<ListingCardsPage | null> {
  try {
    return await listListingCards({ ...marketOptions(filters), cursor });
  } catch (err) {
    console.error("goods board read failed", err);
    return null;
  }
}

export default async function MarketplacePage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const filters = marketFiltersFrom(sp);
  const after = typeof sp.after === "string" ? sp.after : null;
  const page = await readBoard(filters, after);
  const cards = page?.cards ?? [];
  const nextCursor = page?.nextCursor ?? null;
  const offerGroup = filters.offerGroup;
  const baseHref = marketHref("/marketplace", filters);

  /** One more page, appended — closes over the filters this render parsed. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const more = await listListingCards({ ...marketOptions(filters), cursor });
    return {
      rows: more.cards.map((c, i) => <ListingCard key={c.href} listing={c} index={i} />),
      next: more.nextCursor,
      href: more.nextCursor ? withCursor(baseHref, more.nextCursor) : null,
    };
  }

  const narrows = marketNarrows(filters);
  const clearedHref = marketHref("/marketplace", { ...clearedMarket(filters), sort: filters.sort });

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

  const noMatch = (
    <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-14 text-center">
      <p className="text-[17px] font-bold text-ink">{MARKET_BOARD.noMatch}</p>
      <div className="mt-6">
        <ClearFiltersAndSearch label={MARKET_BOARD.clearFiltersAndSearch} clearedHref={narrows ? clearedHref : null} />
      </div>
    </div>
  );

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(faqJsonLd(faqs)) }} />

      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: MARKET_BOARD.title }]}
        eyebrow={MARKET_BOARD.title}
        title={OFFER_SEO[offerGroup].title}
        lede={OFFER_SEO[offerGroup].description}
        action={
          <Link href="/me/goods/new" className="btn btn-primary">
            {MARKET_BOARD.addListing}
          </Link>
        }
      />

      <Container width="wide">
        <BoardScope>
          <BoardTabs
            label="نوع العرض"
            tabs={MARKET_OFFER_GROUPS.map((tab) => ({
              key: tab,
              label: OFFER_GROUP_LABEL[tab],
              href: marketHref("/marketplace", { ...filters, offerGroup: tab }),
              active: tab === offerGroup,
            }))}
          />

          <Toolbar>
            <MarketFilters filters={filters} />
          </Toolbar>

          <div className="pb-[var(--section-y)] pt-9">
            <BoardResults queryKey={baseHref} skeleton={<BoardSkeleton />} noMatch={noMatch}>
              {page === null ? (
                <div className="mx-auto flex max-w-lg flex-col items-center rounded-panel border border-dashed border-line px-6 py-14 text-center">
                  <p className="text-[16px] font-semibold text-ink-muted">{MARKET_BOARD.failed}</p>
                  <a href={baseHref} className="btn btn-outline mt-6">{MAP_WORDS.retry}</a>
                </div>
              ) : cards.length === 0 ? (
                <BoardEmpty
                  emptyTab={MARKET_BOARD.emptyTab}
                  noMatch={MARKET_BOARD.noMatch}
                  clearLabel={MARKET_BOARD.clearFiltersAndSearch}
                  narrows={narrows}
                  clearedHref={clearedHref}
                  action={
                    <Link href="/me/goods/new" className="btn btn-primary">
                      {MARKET_BOARD.addListing}
                    </Link>
                  }
                />
              ) : (
                <AppendList
                  listClassName={`board-list ${BOARD_GRID}`}
                  initialNext={nextCursor}
                  initialHref={nextCursor ? withCursor(baseHref, nextCursor) : null}
                  load={loadMore}
                  endLabel={MARKET_BOARD.end}
                  failedLabel={MARKET_BOARD.failedMore}
                >
                  {cards.map((c, i) => (
                    <ListingCard key={c.href} listing={c} index={i} />
                  ))}
                </AppendList>
              )}
            </BoardResults>
          </div>
        </BoardScope>

        {/* The groups, as a way in: crawlable links to the board filtered by each. */}
        <nav aria-label="تصفح حسب القسم" className="border-t border-line/70 py-10">
          <h2 className="mb-4 text-sm font-semibold text-ink">تصفح حسب القسم</h2>
          <ul className="flex flex-wrap gap-2">
            {LISTING_GROUPS.map((g) => (
              <li key={g.key}>
                <Link
                  href={marketHref("/marketplace", { ...clearedMarket(filters), category: g.key })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-sm text-ink-muted transition-[color,border-color,transform,translate] duration-(--duration-fast) hover:-translate-y-0.5 hover:border-accent hover:text-accent"
                >
                  {g.label}
                  <span className="text-xs opacity-60">{LISTING_FAMILY_LABEL[g.family]}</span>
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
        primary={{ href: "/me/goods/new", label: MARKET_BOARD.addListing }}
        secondary={{ href: "/support", label: "تحتاج مساعدة؟" }}
      />
    </main>
  );
}
