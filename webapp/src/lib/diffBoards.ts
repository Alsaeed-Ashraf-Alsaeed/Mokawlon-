// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * `diff_boards`: does the property board on Postgres show what the board on Firestore
 * shows? (Plan §13a, the gate before public reads switch: zero unexplained differences,
 * seven nights running.)
 *
 * It compares what a VISITOR sees, not what either database holds: the same URL is read
 * from a site serving Firestore and a site serving Postgres, and the cards on each are
 * compared — which adverts, in which order, and what each card SAYS (title, price, the
 * meta line with its room counts, the place line). Reading the rendered page keeps every
 * layer in the comparison and needs no copy of either query here to drift.
 *
 * A Firestore card links by document id and a Postgres card by slug. The Postgres site
 * answers a live advert's Firestore id with a 308 to the slug (5g), so the caller maps one
 * to the other by asking it.
 *
 * ## What it covers, and what it does not — yet
 *
 * The property BOARD and CITY PAGES: the home strip, every offer tab under every sort with
 * and without «since», a type group and a single type, a price/area/rooms/baths range,
 * `city=الكل`, and the board and city page for every city named. NOT yet: the city list
 * on the board, the sitemap, the map's pins and a sample of property pages — each a
 * surface 5d–5f moved, recorded for the next version. NOT AT ALL: the marketplace, the
 * requests board and the contractor directory, which have not moved to Postgres; a
 * "Phase B gate" reading of this tool does not cover them.
 *
 * ## Every difference is either declared, with its proof, or reported
 *
 * The boards differ ON PURPOSE in two places (5d), each labelled only when the page proves
 * that is the reason:
 *  - UNPRICED_UNDER_PRICE_SORT: under a price order Postgres shows an advert with no price
 *    («على السوم») LAST, which Firestore hides — declared only for an unpriced card that
 *    sits after every priced card on the Postgres board AND that Firestore's newest board
 *    for the same URL shows (live on Firestore, hidden there only by the price order);
 *  - DATE_WINDOW_UNDER_PRICE_SORT: under a price order with «since» Firestore ignores the
 *    window and Postgres applies it — declared only for an advert that the Postgres board
 *    for the same sort WITHOUT «since» does show (live on Postgres) AND that Firestore's own
 *    newest board WITH «since», read to its last page, does not (outside the window by
 *    Firestore's reading too). Postgres showing it without the window proves it live, not
 *    outside the window: a posted_at loaded wrong has exactly that shape (`mokawlon-47`).
 * Everything else — including a card whose title, price, room counts, place, offer or type
 * chip, badge or cover differ — is
 * "differs, and no case covers it". There is no declared class for room-count readings:
 * since 5b-ii both boards read counts through the same shared reading, so a meta line that
 * differs is a defect, not a class. `migrations/0204_properties_room_counts.sql` says this
 * tool "lists these classes as expected differences and prints how many rows each one
 * moved"; that was written before 5b-ii made the readings one, and the migration is
 * applied, so its comment is left as history and corrected here.
 */

export interface BoardCard {
  /** The path segment after /properties/: a Firestore id or a slug. */
  segment: string;
  title: string;
  /** The price label as rendered — «على السوم» for no price. */
  price: string;
  /** The meta line (room counts, area), or "" when the card has none. */
  meta: string;
  /** The place line (city · district). */
  place: string;
  /** The offer chip on the photo («للبيع»…), or "" when the card shows none. */
  offer: string;
  /** The type chip on the photo's other corner. */
  type: string;
  /** The badge at the photo's foot («محجوز»), or "". */
  badge: string;
  /** Whether the card has a cover photo: "yes" or "no". */
  cover: string;
}

const decodeHtml = (s: string) => s
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const text = (m: RegExpExecArray | null) => (m ? decodeHtml(m[1].replace(/<[^>]+>/g, "")).trim() : "");

/**
 * The property cards on a rendered page, in order. A card is PropertyCard's own `<li
 * class="rise-in">` holding a link to `/properties/<one segment>` and an `<h3>` title;
 * nothing else on a page is one.
 */
export function parseCards(html: string): BoardCard[] {
  const cards: BoardCard[] = [];
  for (const block of html.split(/<li\b/).slice(1)) {
    if (!/^[^>]*class="rise-in"/.test(block)) continue;
    const end = block.indexOf("</li>");
    const body = end === -1 ? block : block.slice(0, end);
    const link = /href="\/properties\/([^"/?#]+)"/.exec(body);
    const title = /<h3\b[^>]*>([\s\S]*?)<\/h3>/.exec(body);
    if (!link || !title || text(title) === "") continue;
    let segment: string;
    try { segment = decodeURIComponent(decodeHtml(link[1])); } catch { continue; }
    cards.push({
      segment,
      title: text(title),
      price: text(/<span class="[^"]*text-xl[^"]*font-extrabold[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(body)),
      meta: text(/<p class="mt-2 line-clamp-1[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(body)),
      place: text(/<span class="truncate"[^>]*>([\s\S]*?)<\/span>/.exec(body)),
      offer: text(/<span class="absolute start-3 top-3 [^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(body)),
      type: text(/<span class="absolute end-3 top-3 [^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(body)),
      badge: text(/<span class="absolute bottom-3 end-3 [^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(body)),
      cover: /<img\b/.test(body) ? "yes" : "no",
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
  kind: "only-firestore" | "only-postgres" | "order" | "duplicate" | "content";
  /** The Postgres slug when known, else `firestore:<id>`. */
  key: string;
  title: string;
  /** For `content`: which field, and the two values; for `duplicate`: which site. */
  detail?: string;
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

export interface Proof {
  /** Slugs the Postgres board shows for the same sort WITHOUT «since». */
  postgresWithoutWindow?: ReadonlySet<string>;
  /**
   * Firestore's board for the same URL sorted NEWEST (its «since», if any, applied), read
   * as far as the caller could — `exhausted` only when its last page was reached.
   */
  firestoreNewest?: Side;
}

export const UNPRICED = "على السوم";

/**
 * The differences between one board URL on the two sites.
 *
 * `slugOf` maps a Firestore segment to the Postgres slug, or null when Postgres does not
 * show that advert. Lists are compared up to the shorter one unless a side was exhausted,
 * so a board read to different depths is not reported as missing adverts.
 */
export function diffBoard(
  query: BoardQuery, firestore: Side, postgres: Side, slugOf: (segment: string) => string | null, proof: Proof = {},
): Difference[] {
  const byPrice = query.sort === "priceAsc" || query.sort === "priceDesc";
  const fsAll = firestore.cards.map((c) => ({ ...c, key: slugOf(c.segment) ?? `firestore:${c.segment}` }));
  const pgAll = postgres.cards.map((c) => ({ ...c, key: c.segment }));
  const depth = firestore.exhausted || postgres.exhausted ? Infinity : Math.min(fsAll.length, pgAll.length);
  const fs = fsAll.slice(0, depth);
  const pg = pgAll.slice(0, depth);
  const out: Difference[] = [];

  // A card served twice is the keyset defect — on either side, whatever the other shows.
  for (const [site, list] of [["firestore", fs], ["postgres", pg]] as const) {
    const seen = new Set<string>();
    for (const c of list) {
      if (seen.has(c.key)) out.push({ kind: "duplicate", key: c.key, title: c.title, detail: site, declared: null });
      seen.add(c.key);
    }
  }

  const fsByKey = new Map(fs.map((c) => [c.key, c]));
  const pgByKey = new Map(pg.map((c) => [c.key, c]));
  const lastPriced = pg.reduce((at, c, i) => (c.price !== UNPRICED ? i : at), -1);
  const fsNewest = new Set((proof.firestoreNewest?.cards ?? []).map((c) => slugOf(c.segment) ?? `firestore:${c.segment}`));
  const fsNewestComplete = proof.firestoreNewest?.exhausted === true;

  pg.forEach((c, i) => {
    if (fsByKey.has(c.key)) return;
    const declared = byPrice && c.price === UNPRICED && i > lastPriced && fsNewest.has(c.key)
      ? "UNPRICED_UNDER_PRICE_SORT" : null;
    out.push({ kind: "only-postgres", key: c.key, title: c.title, declared });
  });
  for (const c of fs) {
    if (pgByKey.has(c.key)) continue;
    const declared = byPrice && query.postedSince && proof.postgresWithoutWindow?.has(c.key)
      && fsNewestComplete && !fsNewest.has(c.key)
      ? "DATE_WINDOW_UNDER_PRICE_SORT" : null;
    out.push({ kind: "only-firestore", key: c.key, title: c.title, declared });
  }

  // What each card SAYS, for the adverts both show.
  for (const c of fs) {
    const other = pgByKey.get(c.key);
    if (!other) continue;
    for (const field of ["title", "price", "meta", "place", "offer", "type", "badge", "cover"] as const) {
      if (c[field] !== other[field]) {
        out.push({ kind: "content", key: c.key, title: other.title, detail: `${field}: «${c[field]}» / «${other[field]}»`, declared: null });
      }
    }
  }

  // The adverts both show, in the same order — compared in full, duplicates included.
  const fsOrder = fs.filter((c) => pgByKey.has(c.key)).map((c) => c.key);
  const pgOrder = pg.filter((c) => fsByKey.has(c.key)).map((c) => c.key);
  const n = Math.max(fsOrder.length, pgOrder.length);
  for (let i = 0; i < n; i++) {
    if (fsOrder[i] !== pgOrder[i]) {
      const key = pgOrder[i] ?? fsOrder[i];
      out.push({ kind: "order", key, title: pgByKey.get(key)?.title ?? fsByKey.get(key)?.title ?? "", declared: null });
      break;
    }
  }
  return out;
}

export interface BoardUrl {
  path: string;
  query: BoardQuery;
  /** The same board without «since», read on Postgres for DATE_WINDOW's proof; price sorts with «since» only. */
  withoutWindow?: string;
  /** The same board sorted newest, read on Firestore to its last page for both proofs; price sorts only. */
  newest?: string;
}

/** The URLs `diff_boards` reads. */
export function boardUrls(cities: string[] = []): BoardUrl[] {
  const urls: BoardUrl[] = [];
  const board = (params: Record<string, string>, sort = "newest", since = false): BoardUrl => {
    const p = new URLSearchParams(params);
    if (sort !== "newest") p.set("sort", sort);
    const without = `/properties?${p.toString()}`;
    if (since) p.set("since", "30");
    const n = new URLSearchParams(p);
    n.delete("sort");
    return {
      path: `/properties?${p.toString()}`,
      query: { sort, postedSince: since },
      ...(since && sort !== "newest" ? { withoutWindow: without } : {}),
      ...(sort !== "newest" ? { newest: `/properties?${n.toString()}` } : {}),
    };
  };
  for (const offer of ["sale", "rent", "wanted", "other"]) {
    for (const sort of ["newest", "priceAsc", "priceDesc"]) {
      for (const since of [false, true]) urls.push(board({ offer }, sort, since));
    }
    // 5d's filter translations: a group (ANY) and a single type (equality), a range of
    // each kind, rooms and baths (the null-range empty-board class), and «الكل».
    urls.push(board({ offer, type: "سكني" }));
    urls.push(board({ offer, type: "فيلا" }));
    urls.push(board({ offer, pmin: "100000", pmax: "5000000", amin: "100", amax: "2000", rooms: "3", baths: "2" }));
    urls.push(board({ offer, city: "الكل" }));
    for (const city of cities) {
      urls.push(board({ offer, city }));
      urls.push({ path: `/properties/city/${encodeURIComponent(city)}${offer === "sale" ? "" : `?offer=${offer}`}`, query: { sort: "newest", postedSince: false } });
    }
  }
  return urls;
}
