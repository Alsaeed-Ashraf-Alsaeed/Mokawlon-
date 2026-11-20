// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/nav/AppLink";
import { listPropertyCards, type PropertyCardsPage } from "@/lib/data/propertyCards";
import { PropertyCard } from "@/components/PropertyCard";
import { PropertyFilters } from "@/components/properties/PropertyFilters";
import { PageHero } from "@/components/layout/PageHero";
import { Container } from "@/components/layout/Container";
import { Toolbar } from "@/components/layout/Toolbar";
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { withCursor } from "@/lib/cursorUrl";
import { CtaBand } from "@/components/layout/CtaBand";
import { OFFER_GROUP_LABEL } from "@/lib/generated/propertySchema";
import type { OfferGroup } from "@/lib/models/property";
import { propertiesItemList } from "@/lib/seo";
import { propertyPlaceIndex, MIN_FOR_PAGE } from "@/lib/data/propertyPlaces";
import { jsonLdScript } from "@/lib/safe";
import {
  OFFER_GROUPS, boardFiltersFrom, boardHref, boardOptions, boardWith, clearedBoard, narrows, type BoardFilters,
} from "@/lib/models/boardFilters";
import { MAP_WORDS, PROPERTY_BOARD } from "@/lib/models/boardWords";
import { BoardScope } from "@/components/boards/BoardScope";
import { BoardResults } from "@/components/boards/BoardResults";
import { BoardEmpty, BoardTabs, ClearFiltersAndSearch, ViewSwitch } from "@/components/boards/BoardBits";
import { BOARD_GRID, BoardSkeleton } from "@/components/boards/BoardSkeleton";

/**
 * The public property board — offer-first like every Saudi property surface: للبيع / للإيجار / مطلوب / أخرى are the
 * primary tabs and always part of the query; then the app's one drawer behind «الفلاتر» (owner, 17 Nov 2026) for the
 * offer, place, type, time, order and ranges, all narrowing the server's query, and a pill for each one applied
 * (13f86bc5, c6a5d5b2). Only the search box narrows the cards in hand.
 *
 * The URL is the state (`boardFilters.ts`): a filter applied is one navigation and one board read, and the same string
 * takes the filters to the map and back.
 *
 * Read cost: one G1 page per render (Postgres: a keyset query, ~a few hundred buffers) plus the place index, held;
 * «عرض المزيد» one page more; coming back to the tab reads the board again, quietly (`BoardScope`).
 */

type Search = Promise<Record<string, string | string[] | undefined>>;

const OFFER_TABS: readonly OfferGroup[] = OFFER_GROUPS;

/**
 * One board, four pages: each offer group gets its own title, description and canonical («عقارات للإيجار» and
 * «عقارات للبيع» are different searches with different intent), and every other filter collapses to its offer group.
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

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const group = boardFiltersFrom(await searchParams).offerGroup;
  const seo = OFFER_SEO[group];
  // Every other filter — place, type, the window, the order, the ranges and the `after` cursor — collapses to its
  // offer group: those combinations are near-duplicates of the board they filter.
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: group === "sale" ? "/properties" : `/properties?offer=${group}` },
  };
}

/** A page of the board for [filters] from [cursor]; a failure is the app's «تعذر تحميل العقارات…», not a crash. */
async function readBoard(filters: BoardFilters, cursor: string | null): Promise<PropertyCardsPage | null> {
  try {
    return await listPropertyCards({ ...boardOptions(filters), cursor });
  } catch (err) {
    console.error("property board read failed", err);
    return null;
  }
}

export default async function PropertiesPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const filters = boardFiltersFrom(sp);
  const after = typeof sp.after === "string" ? sp.after : null;
  const page = await readBoard(filters, after);
  const cards = page?.cards ?? [];
  const nextCursor = page?.nextCursor ?? null;
  const offerGroup = filters.offerGroup;

  // The action's own base URL, as a STRING (`withCursor`): a Server Function may close over serialisable values only.
  const baseHref = boardHref("/properties", filters);

  /** One more page, appended — `AppendList`. Closes over the filters this render parsed, so the rows that arrive
   *  cannot come from a different query than the rows above them. */
  async function loadMore(cursor: string): Promise<MorePage> {
    "use server";
    const more = await listPropertyCards({ ...boardOptions(filters), cursor });
    return {
      rows: more.cards.map((card, i) => <PropertyCard key={card.href} property={card} index={i} />),
      next: more.nextCursor,
      href: more.nextCursor ? withCursor(baseHref, more.nextCursor) : null,
    };
  }

  // Cities that hold listings under the tab being shown, by how many, capped at twenty-four — the city pages' doors.
  const { cities: allPlaces } = await propertyPlaceIndex();
  const cityLinks = allPlaces.filter((c) => c.count >= MIN_FOR_PAGE && c.byOffer[offerGroup] > 0).slice(0, 24);

  const filtered = narrows(filters) || filters.sort !== "newest";
  // The ItemList goes on the canonical view only: a filtered or paged view points its canonical at the board above it.
  const canonicalView = !filtered && !after;
  const clearedHref = boardHref("/properties", { ...clearedBoard(filters), sort: filters.sort });

  const noMatch = (
    <div className="mx-auto flex max-w-lg flex-col items-center px-6 py-14 text-center">
      <p className="text-[17px] font-bold text-ink">{PROPERTY_BOARD.noMatch}</p>
      <div className="mt-6">
        <ClearFiltersAndSearch
          label={PROPERTY_BOARD.clearFiltersAndSearch}
          clearedHref={narrows(filters) ? clearedHref : null}
        />
      </div>
    </div>
  );

  return (
    <main>
      {canonicalView && cards.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(propertiesItemList(cards, OFFER_SEO[offerGroup].title)) }}
        />
      )}
      <PageHero
        crumbs={[{ label: "الرئيسية", href: "/" }, { label: "العقارات" }]}
        eyebrow="لوحة العقارات"
        // The offer's own words, a noun in each («عقارات للبيع في السعودية»), as its <title> and its list say them.
        title={OFFER_SEO[offerGroup].title}
        lede="إعلانات عقارية مرخّصة من ملاك ووسطاء، تتم مراجعتها قبل النشر — من الغرفة إلى المجمع التجاري."
        action={
          <Link href="/me/properties/new" className="btn btn-primary">
            {PROPERTY_BOARD.addProperty}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </Link>
        }
      />

      <Container width="wide">
        <BoardScope>
          <BoardTabs
            label="نوع العرض"
            tabs={OFFER_TABS.map((tab) => ({
              key: tab,
              label: OFFER_GROUP_LABEL[tab],
              // Through the one rule: a tab drops the type it cannot hold and the type's filters it does not ask.
              href: boardHref("/properties", boardWith(filters, { offerGroup: tab })),
              active: tab === offerGroup,
            }))}
          />

          {/* On a phone the two views' switch has a row of its own above the bar, as the app's sits at the top. */}
          <div className="flex justify-center pt-4 sm:hidden">
            <ViewSwitch list={PROPERTY_BOARD.listView} map={PROPERTY_BOARD.mapView} mapHref={boardHref("/properties/map", filters)} />
          </div>

          <Toolbar>
            <PropertyFilters filters={filters} mapHref={boardHref("/properties/map", filters)} />
          </Toolbar>

          <div className="pb-[var(--section-y)] pt-9">
            <BoardResults queryKey={baseHref} skeleton={<BoardSkeleton />} noMatch={noMatch}>
              {page === null ? (
                <div className="mx-auto flex max-w-lg flex-col items-center rounded-panel border border-dashed border-line px-6 py-14 text-center">
                  <p className="text-[16px] font-semibold text-ink-muted">{PROPERTY_BOARD.failed}</p>
                  <a href={baseHref} className="btn btn-outline mt-6">{MAP_WORDS.retry}</a>
                </div>
              ) : cards.length === 0 ? (
                <BoardEmpty
                  emptyTab={PROPERTY_BOARD.emptyTab}
                  noMatch={PROPERTY_BOARD.noMatch}
                  clearLabel={PROPERTY_BOARD.clearFiltersAndSearch}
                  narrows={narrows(filters)}
                  clearedHref={clearedHref}
                  action={
                    <Link href="/me/properties/new" className="btn btn-primary">
                      {PROPERTY_BOARD.addProperty}
                    </Link>
                  }
                />
              ) : (
                <AppendList
                  listClassName={`board-list ${BOARD_GRID}`}
                  initialNext={nextCursor}
                  initialHref={nextCursor ? withCursor(baseHref, nextCursor) : null}
                  load={loadMore}
                  endLabel={PROPERTY_BOARD.end}
                  failedLabel={PROPERTY_BOARD.failedMore}
                >
                  {cards.map((card, i) => (
                    <PropertyCard key={card.href} property={card} index={i} />
                  ))}
                </AppendList>
              )}
            </BoardResults>
          </div>
        </BoardScope>
      </Container>

      {/* Where the city pages are reachable from: a page a crawler finds only in the sitemap is an orphan. */}
      {cityLinks.length > 0 && (
        <Container width="wide">
          <nav aria-label="العقارات حسب المدينة" className="border-t border-line/70 py-10">
            <h2 className="mb-4 text-sm font-semibold text-ink">{OFFER_GROUP_LABEL[offerGroup]} حسب المدينة</h2>
            <ul className="flex flex-wrap gap-2">
              {cityLinks.map((c) => (
                <li key={c.city}>
                  <Link
                    href={`/properties/city/${encodeURIComponent(c.city)}${offerGroup === "sale" ? "" : `?offer=${offerGroup}`}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-sm text-ink-muted transition-[color,border-color,transform,translate] duration-(--duration-fast) hover:-translate-y-0.5 hover:border-accent hover:text-accent"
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
        primary={{ href: "/me/properties/new", label: PROPERTY_BOARD.addProperty }}
        secondary={{ href: "/support", label: "تحتاج مساعدة؟" }}
      />
    </main>
  );
}
