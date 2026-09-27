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
 * THE PROPERTY BOARD AND CITY PAGES: the home strip, every offer tab under every sort with
 * and without «since», a type group and a single type, a price/area/rooms/baths range,
 * `city=الكل`, and the board and city page for every city named.
 *
 * THE MARKETPLACE BOARD (6d), which 6a moved: every offer tab under every sort with and
 * without «since», a category group, a condition, a delivery-only board, a
 * price/quantity range, and each city named. Its cards are `ListingCard`'s, a different
 * markup and a different link — so a BOARD descriptor says which, and the parser reads
 * the one it is given rather than guessing from the page.
 *
 * THE REQUESTS BOARD (7d), which 7a moved: the board itself, a trade, a city, «منذ», and
 * the «كل الحالات» tab. Its cards are `RequestCard`'s — a third markup — and it has ONE
 * ordering, newest first, so the sort axis the two advert boards vary is absent and with it
 * their two declared classes. It has one of its own instead, on that tab alone.
 *
 * THE CONTRACTOR DIRECTORY (8d), which 8a moved: newest, the rating order, two rating
 * floors, «موثق فقط», «انضم خلال», a trade, and each city named with and without it. Its
 * cards are `ContractorCard`'s — a fourth markup — and link under `/contractor/`, not under
 * the board's own path; `contractorUrls` says why the landing pages are not read.
 *
 * NOT yet: the city list on the property board, the sitemaps, the map's pins, and a sample
 * of DETAIL pages of any kind, the contractor page included.
 *
 * ## Every difference is either declared, with its proof, or reported
 *
 * The boards differ ON PURPOSE in two places (5d), each labelled only when the page proves
 * that is the reason:
 * Both boards declare the same two classes, for the same Firestore limits, and the
 * marketplace adds none of its own: 6a's other differences are a category group beyond ten
 * leaves (no group has ten today), an exact brand match (no board control sets a brand) and
 * the city's catalogue spelling, which is a `content` difference this reports rather than
 * declares.
 *
 *  - UNPRICED_UNDER_PRICE_SORT: under a price order Postgres shows an advert with no price
 *    («على السوم») LAST, which Firestore hides — declared only for an unpriced card that
 *    sits after every priced card on the Postgres board AND that Firestore's newest board
 *    for the same URL shows (live on Firestore, hidden there only by the price order);
 *  - CLOSED_ON_THE_STATUS_TAB: on «كل الحالات» Firestore shows requests that are not open
 *    and Postgres shows none, because `request_board` is `WHERE status = 'open'` (7a) —
 *    declared only for a request whose FIRESTORE CARD says so, its status chip reading
 *    «مغلق», «قيد التنفيذ» or «مكتمل». The proof is on the card the tool already parsed, so
 *    an open request that Postgres drops from that tab is still reported. Without the class
 *    that URL would never be clean, and a URL whose differences are all expected is a URL
 *    whose real ones stop being read (`mokawlon-47`).
 *  - UNRATED_UNDER_RATING_SORT: the directory's rating order WITHOUT a floor lists the
 *    unrated contractors after every rated one on Postgres, where Firestore's
 *    `orderBy("ratingScore")` leaves them out (`contractorCardsPostgres.ts`, 8b) — declared
 *    only for an unrated card that sits after every rated card on the Postgres board AND
 *    that Firestore's newest directory shows. The UNPRICED shape, on the rating;
 *  - BRIEF_WITHHELD: on the requests board a Postgres card prints no brief, because the
 *    database gives a project's description to a contractor and its own customer only (0305,
 *    the owner's answer AM) and the website renders as nobody — and a card with no trades,
 *    whose heading Firestore takes from the brief's first line, reads the generic «طلب
 *    مشروع». Declared only on the requests board's URLs and only from the two cards: the
 *    Postgres brief EMPTY where Firestore's is not; for the heading, Postgres's generic one
 *    beside an empty brief, and a Firestore heading that is the start of the Firestore brief.
 *    Any other content difference on those cards — a place, a budget, a different heading —
 *    is still reported;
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

/**
 * Which board a page is, and how to read one of its cards.
 *
 * `PropertyCard` and `ListingCard` are different components: different link, different
 * classes on the price, the meta line and the place. One descriptor per board, so the
 * parser is told rather than guessing — a guess would read an empty string for a field
 * whose class changed and call the two boards equal.
 */
export interface Board {
  /** The path a card links under — and the board's own path, unless `path` says otherwise. */
  base: "properties" | "marketplace" | "requests" | "contractor";
  /** The board's own path when it is not `/<base>`: the contractor directory is
   *  `/contractors`, and its cards link to `/contractor/<address>` (8d). */
  path?: string;
  price: RegExp;
  meta: RegExp;
  place: RegExp;
  badge: RegExp;
  /**
   * Where `meta` or `badge` holds SEVERAL things, the element each one is (8d): read as
   * their texts joined with " | ", so a difference names its part. Without it the text of
   * nested tags runs together — two trade chips «سباك» and «كهربائي» read «سباككهربائي»,
   * which no other split of the same letters is distinguishable from (`mokawlon-47`).
   */
  parts?: { meta?: RegExp; badge?: RegExp };
}

export const PROPERTY_BOARD: Board = {
  base: "properties",
  price: /<span class="[^"]*text-xl[^"]*font-extrabold[^"]*"[^>]*>([\s\S]*?)<\/span>/,
  meta: /<p class="mt-2 line-clamp-1[^"]*"[^>]*>([\s\S]*?)<\/p>/,
  place: /<span class="truncate"[^>]*>([\s\S]*?)<\/span>/,
  badge: /<span class="absolute bottom-3 end-3 [^"]*"[^>]*>([\s\S]*?)<\/span>/,
};

/**
 * The requests board. It has no price and no offer chip, so those fields read as empty on
 * every card of both sites and compare equal; what a request card SAYS is its brief (the
 * meta line), its place line and its «عاجل»/status chip.
 */
export const REQUESTS_BOARD: Board = {
  base: "requests",
  // A request's «price» is its budget, which is the one accented span in the footer.
  price: /<span class="font-medium text-accent"[^>]*>([\s\S]*?)<\/span>/,
  meta: /<p class="mt-2\.5 line-clamp-2[^"]*"[^>]*>([\s\S]*?)<\/p>/,
  // The first span of the footer row: the city, «مدينة غير محددة» when none is known.
  place: /<div class="mt-auto flex flex-wrap[^"]*"[^>]*><span>([\s\S]*?)<\/span>/,
  // «عاجل», «مغلق» and «جاهز للتسعير» all sit in the heading row; the status chip is the
  // one that says what the board is showing.
  badge: /<span class="shrink-0 rounded-full bg-black\/5[^"]*"[^>]*>([\s\S]*?)<\/span>/,
};

export const MARKETPLACE_BOARD: Board = {
  base: "marketplace",
  price: /<p class="font-bold text-accent"[^>]*>([\s\S]*?)<\/p>/,
  meta: /<p class="mt-1\.5 truncate[^"]*"[^>]*>([\s\S]*?)<\/p>/,
  // The city and the relative time share one line on a listing card.
  place: /<p class="shrink-0 text-xs[^"]*"[^>]*>([\s\S]*?)<\/p>/,
  badge: /<span class="absolute bottom-3 start-3 [^"]*"[^>]*>([\s\S]*?)<\/span>/,
};

/**
 * The contractor directory (8d). A contractor card has no price, offer or type; what it
 * SAYS is its name, its rating (read into `price`: the stars' own label, or «لا توجد
 * تقييمات بعد»), its trades (the chips, as `meta`), its city (`place`) and its footer —
 * the response time, the works count and «انضم منذ …» — as `badge`.
 */
export const CONTRACTOR_BOARD: Board = {
  base: "contractor",
  path: "/contractors",
  price: /(?:aria-label="|<p class="mt-2 text-xs text-ink-faint"[^>]*>)(التقييم [^"]+|لا توجد تقييمات بعد)/,
  meta: /<ul class="mt-4 flex flex-wrap gap-1\.5"[^>]*>([\s\S]*?)<\/ul>/,
  place: /<p class="mt-1 flex items-center gap-1\.5 truncate[^"]*"[^>]*>([\s\S]*?)<\/p>/,
  badge: /<div class="mt-auto flex flex-wrap items-center gap-x-3[^"]*"[^>]*>([\s\S]*?)<\/div>/,
  // Each trade chip, and each footer fact: the response time, the works count, «انضم منذ».
  parts: { meta: /<li\b[^>]*>([\s\S]*?)<\/li>/g, badge: /<span\b[^>]*>([\s\S]*?)<\/span>/g },
};

/** The board's own path. */
const boardPath = (board: Board): string => board.path ?? `/${board.base}`;

export interface BoardCard {
  /** The path segment after the board's base: a Firestore id or a slug. */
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
const text = (m: RegExpExecArray | RegExpMatchArray | null) => (m ? decodeHtml(m[1].replace(/<[^>]+>/g, "")).trim() : "");
/** A field's text, or its parts' texts joined with " | " where the board names them. */
const field = (body: string, region: RegExp, part: RegExp | undefined) => {
  const m = region.exec(body);
  if (!m || !part) return text(m);
  return [...m[1].matchAll(part)].map((x) => text(x)).filter((t) => t !== "").join(" | ");
};

/**
 * The cards on a rendered board page, in order. A card is the board component's own `<li
 * class="rise-in">` holding a link to `/<base>/<one segment>` and an `<h3>` title;
 * nothing else on a page is one.
 */
export function parseCards(html: string, board: Board = PROPERTY_BOARD): BoardCard[] {
  const cards: BoardCard[] = [];
  const href = new RegExp(`href="/${board.base}/([^"/?#]+)"`);
  for (const body of cardBlocks(resolveStream(html))) {
    const link = href.exec(body);
    const title = /<h3\b[^>]*>([\s\S]*?)<\/h3>/.exec(body);
    if (!link || !title || text(title) === "") continue;
    let segment: string;
    try { segment = decodeURIComponent(decodeHtml(link[1])); } catch { continue; }
    cards.push({
      segment,
      title: text(title),
      price: text(board.price.exec(body)),
      meta: field(body, board.meta, board.parts?.meta),
      place: text(board.place.exec(body)),
      offer: text(/<span class="absolute start-3 top-3 [^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(body)),
      type: text(/<span class="absolute end-3 top-3 [^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(body)),
      badge: field(body, board.badge, board.parts?.badge),
      cover: /<img\b/.test(body) ? "yes" : "no",
    });
  }
  return cards;
}

/**
 * THE PAGE AS THE BROWSER ENDS UP WITH IT, spliced from React's streamed segments (8d,
 * `mokawlon-47`). A board streams behind `loading.tsx`: the boundary `<!--$?--><template
 * id="B:0">…fallback…<!--/$-->` is filled by `$RC("B:0","S:0")`, and after that most cards
 * arrive as their own `<div hidden id="S:n">`, moved into `<template id="P:n">` by
 * `$RS("S:n","P:n")`. When a flush boundary falls INSIDE a card, the card's `<li>` holds its
 * link and a template while its `<h3>` sits in another segment — and every regex over the
 * raw body drops that card. Measured on real pages: /properties 11 of 12, /marketplace 23 of
 * 24. Which card is split moves with byte offsets. So the segments are spliced into their
 * places first, repeatedly, until no placeholder names one; a page that did not stream
 * comes back unchanged.
 */
export function resolveStream(html: string): string {
  // Every segment, cut out of the page: `S:n` → its inside, matched to its own </div>.
  const segments = new Map<string, string>();
  let page = "";
  let from = 0;
  const open = /<div hidden id="(S:[0-9a-z]+)">/g;
  for (let m = open.exec(html); m !== null; m = open.exec(html)) {
    const start = m.index + m[0].length;
    const tag = /<div\b[^>]*>|<\/div>/g;
    tag.lastIndex = start;
    let depth = 1;
    let end = -1;
    for (let t = tag.exec(html); t !== null; t = tag.exec(html)) {
      depth += t[0] === "</div>" ? -1 : 1;
      if (depth === 0) { end = t.index; break; }
    }
    if (end === -1) break;
    segments.set(m[1], html.slice(start, end));
    page += html.slice(from, m.index);
    from = end + "</div>".length;
    open.lastIndex = from;
  }
  if (segments.size === 0) return html;
  page += html.slice(from);

  // Which segment fills which placeholder: `$RS("S:n","P:n")` and `$RC("B:n","S:m")`.
  const intoP = new Map<string, string>();
  const intoB = new Map<string, string>();
  for (const m of html.matchAll(/\$RS\("(S:[0-9a-z]+)","(P:[0-9a-z]+)"\)/g)) intoP.set(m[2], m[1]);
  for (const m of html.matchAll(/\$RC\("(B:[0-9a-z]+)","(S:[0-9a-z]+)"\)/g)) intoB.set(m[1], m[2]);

  for (let round = 0; round < 50; round++) {
    let changed = false;
    // A completed boundary: its marker, its template and its fallback, up to the matching
    // `<!--/$-->`, become the segment `$RC` named.
    const boundary = /<!--\$\?--><template id="(B:[0-9a-z]+)"><\/template>/g;
    for (let m = boundary.exec(page); m !== null; m = boundary.exec(page)) {
      const seg = intoB.get(m[1]);
      const content = seg === undefined ? undefined : segments.get(seg);
      if (content === undefined) continue;
      const mark = /<!--\$[?!]?-->|<!--\/\$-->/g;
      mark.lastIndex = m.index + m[0].length;
      let depth = 1;
      let close = -1;
      for (let t = mark.exec(page); t !== null; t = mark.exec(page)) {
        depth += t[0] === "<!--/$-->" ? -1 : 1;
        if (depth === 0) { close = t.index + t[0].length; break; }
      }
      if (close === -1) continue;
      page = `${page.slice(0, m.index)}<!--$-->${content}<!--/$-->${page.slice(close)}`;
      boundary.lastIndex = m.index;
      changed = true;
    }
    page = page.replace(/<template id="(P:[0-9a-z]+)"><\/template>/g, (whole, id: string) => {
      const seg = intoP.get(id);
      const content = seg === undefined ? undefined : segments.get(seg);
      if (content === undefined) return whole;
      changed = true;
      return content;
    });
    if (!changed) break;
  }
  return page;
}

/**
 * Each `<li class="rise-in">`'s inside, up to ITS OWN `</li>`. A contractor card holds its
 * trades as nested `<li>` chips (8d), so the first `</li>` after a card's start is a chip's,
 * and cutting there dropped the trades and the footer. Nesting is counted instead; a card
 * with no nested item reads exactly as before.
 */
function cardBlocks(html: string): string[] {
  const out: string[] = [];
  const tag = /<li\b[^>]*>|<\/li>/g;
  let start = -1;
  let depth = 0;
  for (let m = tag.exec(html); m !== null; m = tag.exec(html)) {
    if (m[0] === "</li>") {
      if (depth > 0 && --depth === 0 && start !== -1) { out.push(html.slice(start, m.index)); start = -1; }
      continue;
    }
    if (depth === 0) {
      if (!/\bclass="rise-in"/.test(m[0])) continue;
      start = m.index + m[0].length;
    }
    depth++;
  }
  return out;
}

/** The "next page" link on a board page, or null on its last page. */
export function nextPageHref(html: string, board: Board = PROPERTY_BOARD): string | null {
  const m = new RegExp(`href="(${boardPath(board)}\\?[^"]*\\bafter=[^"]+)"`).exec(html);
  return m ? decodeHtml(m[1]) : null;
}

export type DeclaredClass =
  | "UNPRICED_UNDER_PRICE_SORT" | "DATE_WINDOW_UNDER_PRICE_SORT" | "CLOSED_ON_THE_STATUS_TAB"
  | "UNRATED_UNDER_RATING_SORT" | "BRIEF_WITHHELD";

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
  /** `newest`, `priceAsc`, `priceDesc`, or the directory's `rating`, as the URL's `sort`. */
  sort: string;
  /** Whether the URL asks for «posted since». */
  postedSince: boolean;
  /**
   * The badges a card carries when it is NOT what this board shows — the requests board's
   * «كل الحالات» tab only, where a Firestore card's status chip is the proof (7d). Absent
   * on every other URL, so no difference anywhere else can be declared by this class.
   */
  closedBadges?: readonly string[];
  /**
   * The requests board's URLs only (H5-0a): its Postgres cards are rendered as nobody, and the
   * database withholds a project's description from nobody (0305). Absent everywhere else, so
   * no card on another board can be declared by BRIEF_WITHHELD.
   */
  briefWithheld?: boolean;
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
/** A request card's heading when it has no trades and no brief it may print (`requestCard.ts`). */
export const GENERIC_REQUEST_TITLE = "طلب مشروع";
/** What a contractor card says in its rating's place before the first review. */
export const UNRATED = "لا توجد تقييمات بعد";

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
  const byRating = query.sort === "rating";
  const lastRated = pg.reduce((at, c, i) => (c.price !== UNRATED ? i : at), -1);
  const fsNewest = new Set((proof.firestoreNewest?.cards ?? []).map((c) => slugOf(c.segment) ?? `firestore:${c.segment}`));
  const fsNewestComplete = proof.firestoreNewest?.exhausted === true;

  pg.forEach((c, i) => {
    if (fsByKey.has(c.key)) return;
    const declared = byPrice && c.price === UNPRICED && i > lastPriced && fsNewest.has(c.key)
      ? "UNPRICED_UNDER_PRICE_SORT"
      // The directory's twin (8d): Firestore's orderBy("ratingScore") leaves an unrated
      // contractor out, and core's rating order lists them after every rated one.
      : byRating && c.price === UNRATED && i > lastRated && fsNewest.has(c.key)
        ? "UNRATED_UNDER_RATING_SORT" : null;
    out.push({ kind: "only-postgres", key: c.key, title: c.title, declared });
  });
  const closedBadges = query.closedBadges ?? [];
  for (const c of fs) {
    if (pgByKey.has(c.key)) continue;
    const declared = byPrice && query.postedSince && proof.postgresWithoutWindow?.has(c.key)
      && fsNewestComplete && !fsNewest.has(c.key)
      ? "DATE_WINDOW_UNDER_PRICE_SORT"
      // The card says so itself: a request whose Firestore chip reads closed, in progress or
      // completed is one `request_board` cannot hold.
      : closedBadges.includes(c.badge) ? "CLOSED_ON_THE_STATUS_TAB"
      : null;
    out.push({ kind: "only-firestore", key: c.key, title: c.title, declared });
  }

  // BRIEF_WITHHELD, from the two cards alone: the Postgres brief empty where Firestore's is not;
  // for the heading, Postgres's generic one beside that empty brief and a Firestore heading that
  // IS the Firestore brief's first line, cut at 70 with «…» — `requestTitle`'s rule, exactly.
  // Not "starts the brief" (rev, H5-0a F4): a TRADE heading the brief happens to begin with —
  // «سباك» over «سباك لإصلاح تسريب…» — passed that, and declared a card that had lost its trades.
  const withheld = (field: "title" | "meta", f: BoardCard, p: BoardCard): DeclaredClass | null => {
    if (!query.briefWithheld || p.meta !== "" || f.meta === "") return null;
    if (field === "meta") return "BRIEF_WITHHELD";
    const first = f.meta.split("\n")[0]?.trim() ?? "";
    const heading = first.length > 70 ? `${first.slice(0, 70)}…` : first;
    return p.title === GENERIC_REQUEST_TITLE && first !== "" && f.title === heading ? "BRIEF_WITHHELD" : null;
  };

  // What each card SAYS, for the adverts both show.
  for (const c of fs) {
    const other = pgByKey.get(c.key);
    if (!other) continue;
    for (const field of ["title", "price", "meta", "place", "offer", "type", "badge", "cover"] as const) {
      if (c[field] !== other[field]) {
        const declared = field === "title" || field === "meta" ? withheld(field, c, other) : null;
        out.push({ kind: "content", key: c.key, title: other.title, detail: `${field}: «${c[field]}» / «${other[field]}»`, declared });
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
  /** Which board's cards the page carries, and how to read them. */
  board: Board;
  query: BoardQuery;
  /** The same board without «since», read on Postgres for DATE_WINDOW's proof; price sorts with «since» only. */
  withoutWindow?: string;
  /** The same board sorted newest, read on Firestore to its last page for both proofs; price sorts only. */
  newest?: string;
}

/** One board's URL, with the two proof URLs its declared classes need. */
function urlOf(board: Board, params: Record<string, string>, sort = "newest", since = false): BoardUrl {
  const p = new URLSearchParams(params);
  if (sort !== "newest") p.set("sort", sort);
  const without = `/${board.base}?${p.toString()}`;
  if (since) p.set("since", "30");
  const n = new URLSearchParams(p);
  n.delete("sort");
  return {
    path: `/${board.base}?${p.toString()}`,
    board,
    query: { sort, postedSince: since },
    ...(since && sort !== "newest" ? { withoutWindow: without } : {}),
    ...(sort !== "newest" ? { newest: `/${board.base}?${n.toString()}` } : {}),
  };
}

/**
 * The marketplace board's URLs (6d).
 *
 * ITS FILTERS ARE ARABIC LABELS, not keys: `marketplace/page.tsx` maps `category` through
 * `LISTING_GROUPS` labels and `condition` through `CONDITION_LABEL`, so a URL carrying a key
 * filters nothing on either site. The labels below are those two lists', and
 * `diffBoards.test.ts` holds each against the catalogue rather than against this file.
 */
export function marketplaceUrls(cities: string[] = []): BoardUrl[] {
  const urls: BoardUrl[] = [];
  const board = (params: Record<string, string>, sort = "newest", since = false) =>
    urlOf(MARKETPLACE_BOARD, params, sort, since);
  for (const offer of ["sale", "rent", "wanted"]) {
    for (const sort of ["newest", "priceAsc", "priceDesc"]) {
      for (const since of [false, true]) urls.push(board({ offer }, sort, since));
    }
    // 6a's filter translations: a category group (ANY over its leaves), a condition (the
    // wire name `new` asked as the label `isNew`), delivery-only, and the two windows that
    // go through `stated`/the raw column.
    urls.push(board({ offer, category: "الأسمنت والروابط" }));
    urls.push(board({ offer, condition: "جديد" }));
    urls.push(board({ offer, delivery: "1" }));
    urls.push(board({ offer, qmin: "10", pmin: "100", pmax: "5000000" }));
    urls.push(board({ offer, city: "الكل" }));
    for (const city of cities) urls.push(board({ offer, city }));
  }
  return urls;
}

/**
 * The requests board's URLs (7d).
 *
 * ONE ORDERING, so no sort or «since» axis on the two declared classes: `requestUrls`
 * passes `newest` everywhere and neither proof URL is built. What varies is the filters —
 * a trade («سباك»), a city, the «منذ» window and the «كل الحالات» tab, which on Postgres
 * shows open requests only (7a) and is read here precisely so that difference is seen.
 */
export function requestUrls(cities: string[] = []): BoardUrl[] {
  const urls: BoardUrl[] = [];
  // Every URL here carries BRIEF_WITHHELD's vocabulary: the Postgres board is rendered as
  // nobody, and nobody reads a project's description (0305).
  const board = (params: Record<string, string>): BoardUrl => {
    const u = urlOf(REQUESTS_BOARD, params);
    return { ...u, query: { ...u.query, briefWithheld: true } };
  };
  urls.push(board({}));
  urls.push(board({ service: "سباك" }));
  // «كل الحالات» is the one URL with a declared class of its own: the statuses a Firestore
  // card shows there and a Postgres board cannot hold.
  urls.push({ ...board({ status: "all" }),
              query: { sort: "newest", postedSince: false, closedBadges: ["مغلق", "قيد التنفيذ", "مكتمل"],
                       briefWithheld: true } });
  urls.push(board({ since: "30" }));
  for (const city of cities) urls.push(board({ city }));
  return urls;
}

/**
 * The contractor directory's URLs (8d).
 *
 * Its own parameter names: `service`, `city`, `sort=rating`, a rating floor `rating` (3, 4
 * or 4.5, which forces the rating order), `joined` in days, and `verified=1`. The rating
 * order WITHOUT a floor is the one URL with a declared class, UNRATED_UNDER_RATING_SORT,
 * and it carries the newest board as its proof. With a floor there is no class: both
 * databases compare the same score (8b), and an unrated contractor meets no floor.
 *
 * NOT the landing pages (`/contractors/<city>`, `/contractors/<city>/<trade>`,
 * `/trades/<trade>`). Their cards are the same query as the directory filtered by that
 * city or trade — `listContractorCards` with `location`/`service`, newest first — which the
 * URLs below read. And WHETHER such a page exists differs between the databases by design
 * (8b-ii: the directory view against every contractor document, a city by catalogue id),
 * so a 404 on one side is expected, and reading one would stop the run.
 */
export function contractorUrls(cities: string[] = []): BoardUrl[] {
  const board = (params: Record<string, string>): BoardUrl => ({
    path: `/contractors${Object.keys(params).length ? `?${new URLSearchParams(params).toString()}` : ""}`,
    board: CONTRACTOR_BOARD,
    query: { sort: params.sort === "rating" ? "rating" : "newest", postedSince: false },
  });
  const urls: BoardUrl[] = [
    board({}),
    { ...board({ sort: "rating" }), newest: "/contractors" },
    board({ rating: "4" }),
    board({ rating: "4.5" }),
    board({ verified: "1" }),
    board({ joined: "30" }),
    board({ service: "سباك" }),
  ];
  for (const city of cities) {
    urls.push(board({ city }));
    urls.push(board({ city, service: "سباك" }));
  }
  return urls;
}

/** The property board's URLs. */
export function boardUrls(cities: string[] = []): BoardUrl[] {
  const urls: BoardUrl[] = [];
  const board = (params: Record<string, string>, sort = "newest", since = false) =>
    urlOf(PROPERTY_BOARD, params, sort, since);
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
      urls.push({ path: `/properties/city/${encodeURIComponent(city)}${offer === "sale" ? "" : `?offer=${offer}`}`,
                  board: PROPERTY_BOARD, query: { sort: "newest", postedSince: false } });
    }
  }
  return urls;
}
