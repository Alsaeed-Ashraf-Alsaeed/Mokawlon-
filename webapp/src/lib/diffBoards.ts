// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * `diff_boards`: does the property board on Postgres show what the board on Firestore
 * shows? (Plan §13a, the gate before public reads switch: zero unexplained differences,
 * seven nights running.)
 *
 * It compares what a VISITOR sees, not what either database holds: the same board URL is
 * read from a site serving Firestore and a site serving Postgres, and the cards on each
 * are compared in order. Reading the rendered page keeps every layer in the comparison —
 * the filters, the liveness rule, the paging, the mapping into cards — and needs no copy
 * of either query here to drift from the real one.
 *
 * A Firestore card links by document id and a Postgres card by slug. The Postgres site
 * answers a Firestore id with a 308 to the slug (5g's proxy redirect), so the caller maps
 * one to the other by asking it; a Firestore id the Postgres site does not redirect is an
 * advert Postgres does not show.
 *
 * ## Every difference is either declared or reported
 *
 * The two boards differ ON PURPOSE in a few places (5d), and a difference of that kind is
 * labelled with its reason. Anything else lands in the bucket this tool exists for:
 * "differs, and no case covers it". Declared classes, each recognisable from the page:
 *  - UNPRICED_UNDER_PRICE_SORT: under a price order Firestore hides an advert with no
 *    price («على السوم»), and Postgres shows it last;
 *  - DATE_WINDOW_UNDER_PRICE_SORT: under a price order Firestore ignores «posted since»,
 *    and Postgres applies it — so Firestore shows adverts Postgres filters out.
 * What a card cannot show (a room count read differently, a hotel's rooms since 0209) is
 * not guessed at: it is reported, and a person reads it.
 */

export interface BoardCard {
  /** The path segment after /properties/: a Firestore id or a slug. */
  segment: string;
  title: string;
  /** The price label as rendered — «على السوم» for no price. */
  price: string;
}

const decodeHtml = (s: string) => s
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/**
 * The property cards on a rendered page, in order. A card is an `<li>` holding a link to
 * `/properties/<one segment>`, its `<h3>` title and its price label; anything else on the
 * page (a city link, a breadcrumb, a listing card) is not one.
 */
export function parseCards(html: string): BoardCard[] {
  const cards: BoardCard[] = [];
  const blocks = html.split(/<li\b/).slice(1);
  for (const block of blocks) {
    const body = block.slice(0, block.indexOf("</li>") === -1 ? undefined : block.indexOf("</li>"));
    const link = /href="\/properties\/([^"/?#]+)"/.exec(body);
    const title = /<h3\b[^>]*>([\s\S]*?)<\/h3>/.exec(body);
    const price = /<span class="[^"]*text-xl[^"]*font-extrabold[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(body);
    if (!link || !title) continue;
    let segment: string;
    try { segment = decodeURIComponent(decodeHtml(link[1])); } catch { continue; }
    if (segment === "city") continue;
    cards.push({
      segment,
      title: decodeHtml(title[1].replace(/<[^>]+>/g, "")).trim(),
      price: price ? decodeHtml(price[1].replace(/<[^>]+>/g, "")).trim() : "",
    });
  }
  return cards;
}

/** The "next page" link on a board page, or null on its last page. */
export function nextPageHref(html: string): string | null {
  const m = /href="(\/properties\?[^"]*\bafter=[^"]+)"/.exec(html);
  return m ? decodeHtml(m[1]) : null;
}

export type DeclaredClass = "UNPRICED_UNDER_PRICE_SORT" | "DATE_WINDOW_UNDER_PRICE_SORT";

export interface Difference {
  kind: "only-firestore" | "only-postgres" | "order";
  /** The Postgres slug when known, else the Firestore segment. */
  key: string;
  title: string;
  declared: DeclaredClass | null;
}

export interface BoardQuery {
  /** `newest`, `priceAsc` or `priceDesc`, as the URL's `sort`. */
  sort: string;
  /** Whether the URL asks for «posted since». */
  postedSince: boolean;
}

export interface Side {
  cards: BoardCard[];
  /** True when the side's last page was reached, so a shorter list is really shorter. */
  exhausted: boolean;
}

export const UNPRICED = "على السوم";

/**
 * The differences between one board URL on the two sites.
 *
 * `slugOf` maps a Firestore segment to the Postgres slug, or null when Postgres does not
 * show that advert. Lists are compared up to the shorter one unless the shorter side was
 * exhausted, so a board read to different depths is not reported as missing adverts.
 */
export function diffBoard(
  query: BoardQuery, firestore: Side, postgres: Side, slugOf: (segment: string) => string | null,
): Difference[] {
  const byPrice = query.sort === "priceAsc" || query.sort === "priceDesc";
  const fsKeyed = firestore.cards.map((c) => ({ ...c, key: slugOf(c.segment) ?? `firestore:${c.segment}` }));
  const pgKeyed = postgres.cards.map((c) => ({ ...c, key: c.segment }));
  const cut = (n: number, other: Side, mine: Side) =>
    (other.exhausted || mine.exhausted) ? n : Math.min(n, firestore.cards.length, postgres.cards.length);
  const fs = fsKeyed.slice(0, cut(fsKeyed.length, postgres, firestore));
  const pg = pgKeyed.slice(0, cut(pgKeyed.length, firestore, postgres));

  const fsKeys = new Set(fs.map((c) => c.key));
  const pgKeys = new Set(pg.map((c) => c.key));
  const out: Difference[] = [];

  for (const c of pg) {
    if (fsKeys.has(c.key)) continue;
    out.push({
      kind: "only-postgres", key: c.key, title: c.title,
      declared: byPrice && c.price === UNPRICED ? "UNPRICED_UNDER_PRICE_SORT" : null,
    });
  }
  for (const c of fs) {
    if (pgKeys.has(c.key)) continue;
    out.push({
      kind: "only-firestore", key: c.key, title: c.title,
      declared: byPrice && query.postedSince ? "DATE_WINDOW_UNDER_PRICE_SORT" : null,
    });
  }
  // The adverts both show must be in the same order.
  const common = (list: { key: string }[], other: Set<string>) => list.filter((c) => other.has(c.key)).map((c) => c.key);
  const fsOrder = common(fs, pgKeys);
  const pgOrder = common(pg, fsKeys);
  for (let i = 0; i < fsOrder.length; i++) {
    if (fsOrder[i] !== pgOrder[i]) {
      const title = pg.find((c) => c.key === pgOrder[i])?.title ?? "";
      out.push({ kind: "order", key: pgOrder[i] ?? fsOrder[i], title, declared: null });
      break;
    }
  }
  return out;
}

/** The URLs `diff_boards` reads: every offer tab under every sort, and with «since». */
export function boardUrls(cities: string[] = []): { path: string; query: BoardQuery }[] {
  const urls: { path: string; query: BoardQuery }[] = [];
  for (const offer of ["sale", "rent", "wanted", "other"]) {
    for (const sort of ["newest", "priceAsc", "priceDesc"]) {
      for (const since of [false, true]) {
        const p = new URLSearchParams({ offer });
        if (sort !== "newest") p.set("sort", sort);
        if (since) p.set("since", "30");
        urls.push({ path: `/properties?${p.toString()}`, query: { sort, postedSince: since } });
      }
    }
    for (const city of cities) {
      urls.push({
        path: `/properties?${new URLSearchParams({ offer, city }).toString()}`,
        query: { sort: "newest", postedSince: false },
      });
    }
  }
  return urls;
}
