// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return {
    CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});

import { PropertyCard } from "@/components/PropertyCard";
import type { PropertyCardView } from "@/lib/models/propertyCard";
import {
  CONTRACTOR_BOARD, MARKETPLACE_BOARD, REQUESTS_BOARD, UNPRICED, UNRATED, boardUrls, contractorUrls,
  diffBoard, marketplaceUrls, nextPageHref, parseCards, requestUrls, resolveStream, type BoardCard,
} from "@/lib/diffBoards";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { ContractorCard } from "@/components/ContractorCard";
import { cardFromUser, contractorCardFromCore } from "@/lib/models/contractorCard";
import { userFromJson } from "@/lib/models/user";
import { RequestCard } from "@/components/RequestCard";
import type { RequestCardView } from "@/lib/models/requestCard";
import { ListingCard } from "@/components/ListingCard";
import { cardFromListing } from "@/lib/models/listingCard";
import { listingFromJson } from "@/lib/models/listing";
import { CONDITION_LABEL } from "@/lib/models/listing";
import { LISTING_GROUPS } from "@/lib/generated/listingSchema";

const view = (over: Partial<PropertyCardView>): PropertyCardView => ({
  href: "/properties/x", title: "فيلا", coverImage: null, propertyType: "villa", offerType: "sale",
  offerGroup: "sale", dealStatus: "available", city: "الرياض", district: null, price: 1000,
  rooms: null, bedrooms: null, bathrooms: null, floors: null, area: null, adLicenseNumber: "7200012345", ...over,
});
/** A board page as the REAL card component renders it, so the parser reads the markup that ships. */
const page = (cards: PropertyCardView[], extra = "") =>
  `<main><a href="/properties/city/%D8%AC%D8%AF%D8%A9">جدة</a>${renderToStaticMarkup(
    createElement("ul", null, ...cards.map((c, i) => createElement(PropertyCard, { key: i, property: c, index: i }))),
  )}${extra}</main>`;

describe("reading cards from a rendered board", () => {
  it("each card's segment, title and price label, in order — and nothing that is not a card", () => {
    const html = page([
      view({ href: "/properties/FsDocId00000000000001", title: "فيلا & حديقة", price: 2500000 }),
      view({ href: `/properties/${encodeURIComponent("فيلا-الرياض-7h3k")}`, title: "شقة", price: null }),
    ]);
    expect(parseCards(html)).toEqual([
      { segment: "FsDocId00000000000001", title: "فيلا & حديقة", price: "2,500,000", meta: "", place: "الرياض", offer: "للبيع", type: "فيلا", badge: "", cover: "no" },
      { segment: "فيلا-الرياض-7h3k", title: "شقة", price: UNPRICED, meta: "", place: "الرياض", offer: "للبيع", type: "فيلا", badge: "", cover: "no" },
    ]);
  });
  it("the meta line and the place line, as rendered", () => {
    const [c] = parseCards(page([view({ rooms: 3, bathrooms: 2, area: 180, district: "العليا" })]));
    expect(c.meta).toBe("3 غرف · 2 دورات مياه · 180 م²");
    expect(c.place).toBe("الرياض · العليا");
  });
  it("the offer and type chips, the reserved badge and the cover, as rendered", () => {
    const [plain, other] = parseCards(page([
      view({ offerType: null, offerGroup: null, dealStatus: "reserved", coverImage: "https://files.mokawlon.com/public/images/x.webp" }),
      view({}),
    ]));
    expect([plain.offer, plain.type, plain.badge, plain.cover]).toEqual(["", "فيلا", "محجوز", "yes"]);
    expect([other.offer, other.badge, other.cover]).toEqual(["للبيع", "", "no"]);
  });
  it("only the card's own li counts: a link-only li, or one with no title, is not a card", () => {
    const html = `<ul><li class="rise-in"><a href="/properties/map">خريطة</a></li>`
      + `<li><a href="/properties/x"><h3>ليس بطاقة</h3></a></li>`
      + `<li class="rise-in"><a href="/properties/y"><h3></h3></a></li></ul>`;
    expect(parseCards(html)).toEqual([]);
  });
  it("the next page link, with its entities decoded, and none on the last page", () => {
    expect(nextPageHref(`<a href="/properties?offer=sale&amp;after=eyJhIjoxfQ">`)).toBe("/properties?offer=sale&after=eyJhIjoxfQ");
    expect(nextPageHref(page([view({})]))).toBeNull();
  });
});

const slugs: Record<string, string> = { fs1: "s1", fs2: "s2", fs3: "s3", fs4: "s4", fs9: "s9", fs8: "s8" };
/** A card; one advert's two cards (fs1 on Firestore, s1 on Postgres) say the same by default. */
const card = (segment: string, price = "1,000", title = slugs[segment] ?? segment, meta = "", place = "الرياض"): BoardCard =>
  ({ segment, title, price, meta, place, offer: "للبيع", type: "فيلا", badge: "", cover: "no" });
/** Firestore's newest board for the same URL, as a proof. */
const fsNewest = (segments: string[], exhausted = true) => ({ cards: segments.map((s) => card(s)), exhausted });
const slugOf = (seg: string) => slugs[seg] ?? null;
const newest = { sort: "newest", postedSince: false };

describe("comparing one board on the two sites", () => {
  it("the same adverts in the same order: no difference", () => {
    expect(diffBoard(newest, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s1"), card("s2")], exhausted: true }, slugOf)).toEqual([]);
  });
  it("an advert only one side shows, and one Postgres does not redirect, are REPORTED — no case covers them", () => {
    const d = diffBoard(newest, { cards: [card("fs1"), card("fsGone")], exhausted: true },
      { cards: [card("s1"), card("s9")], exhausted: true }, slugOf);
    expect(d).toEqual([
      { kind: "only-postgres", key: "s9", title: "s9", declared: null },
      { kind: "only-firestore", key: "firestore:fsGone", title: "fsGone", declared: null },
    ]);
  });
  it("A CARD SERVED TWICE is reported, on either side", () => {
    expect(diffBoard(newest, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s1"), card("s2"), card("s2")], exhausted: true }, slugOf).map((x) => [x.kind, x.detail]))
      .toEqual([["duplicate", "postgres"], ["order", undefined]]);
    expect(diffBoard(newest, { cards: [card("fs1"), card("fs1")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf).map((x) => [x.kind, x.detail]))
      .toEqual([["duplicate", "firestore"], ["order", undefined]]);
  });
  it("WHAT A CARD SAYS is compared: title, price, meta line and place, each reported", () => {
    const d = diffBoard(newest,
      { cards: [card("fs1", "2,500,000", "فيلا", "3 غرف", "الرياض · العليا")], exhausted: true },
      { cards: [card("s1", UNPRICED, "شقة", "", "الرياض")], exhausted: true }, slugOf);
    expect(d.map((x) => [x.kind, x.detail?.split(":")[0], x.declared])).toEqual([
      ["content", "title", null], ["content", "price", null], ["content", "meta", null], ["content", "place", null],
    ]);
    const chips = diffBoard(newest, { cards: [card("fs1")], exhausted: true },
      { cards: [{ ...card("s1"), offer: "", type: "شقة", badge: "محجوز", cover: "yes" }], exhausted: true }, slugOf);
    expect(chips.map((x) => x.detail?.split(":")[0])).toEqual(["offer", "type", "badge", "cover"]);
  });
  it("the same adverts in another order are reported", () => {
    const d = diffBoard(newest, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s2"), card("s1")], exhausted: true }, slugOf);
    expect(d.map((x) => [x.kind, x.declared])).toEqual([["order", null]]);
  });
  it("DECLARED: under a price order Postgres shows an unpriced advert last, which Firestore hides", () => {
    const d = diffBoard({ sort: "priceAsc", postedSince: false }, { cards: [card("fs1")], exhausted: true },
      { cards: [card("s1"), card("s9", UNPRICED)], exhausted: true }, slugOf, { firestoreNewest: fsNewest(["fs1", "fs9"]) });
    expect(d).toEqual([{ kind: "only-postgres", key: "s9", title: "s9", declared: "UNPRICED_UNDER_PRICE_SORT" }]);
  });
  it("…only when FIRESTORE SHOWS IT on its newest board: an unpriced advert Firestore hides everywhere is reported", () => {
    // mokawlon-47's scenario: Postgres treats it as live, Firestore does not (pending, lapsed licence).
    for (const proof of [{}, { firestoreNewest: fsNewest(["fs1"]) }]) {
      const d = diffBoard({ sort: "priceAsc", postedSince: false }, { cards: [card("fs1")], exhausted: true },
        { cards: [card("s1"), card("s9", UNPRICED)], exhausted: true }, slugOf, proof);
      expect(d).toEqual([{ kind: "only-postgres", key: "s9", title: "s9", declared: null }]);
    }
  });
  it("…only when it is LAST: an unpriced card before a priced one, or a PRICED card only Postgres shows, is reported", () => {
    const first = diffBoard({ sort: "priceAsc", postedSince: false }, { cards: [card("fs1")], exhausted: true },
      { cards: [card("s9", UNPRICED), card("s1")], exhausted: true }, slugOf, { firestoreNewest: fsNewest(["fs1", "fs9"]) });
    expect(first.find((x) => x.key === "s9")?.declared).toBeNull();
    const priced = diffBoard({ sort: "priceAsc", postedSince: false }, { cards: [card("fs1")], exhausted: true },
      { cards: [card("s1"), card("s8", "900")], exhausted: true }, slugOf, { firestoreNewest: fsNewest(["fs1", "fs8"]) });
    expect(priced[0].declared).toBeNull();
  });
  it("…but an unpriced advert only Postgres shows under NEWEST is not covered", () => {
    const d = diffBoard(newest, { cards: [card("fs1")], exhausted: true },
      { cards: [card("s1"), card("s9", UNPRICED)], exhausted: true }, slugOf, { firestoreNewest: fsNewest(["fs1", "fs9"]) });
    expect(d[0].declared).toBeNull();
  });
  it("DECLARED: under a price order with «since» Firestore shows an advert outside the window — PROVED by the board without it", () => {
    const d = diffBoard({ sort: "priceDesc", postedSince: true }, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf,
      { postgresWithoutWindow: new Set(["s1", "s2"]), firestoreNewest: fsNewest(["fs1"]) });
    expect(d).toEqual([{ kind: "only-firestore", key: "s2", title: "s2", declared: "DATE_WINDOW_UNDER_PRICE_SORT" }]);
  });
  it("…only when FIRESTORE'S OWN WINDOW leaves it out, read to the last page", () => {
    const run = (firestoreNewest?: { cards: BoardCard[]; exhausted: boolean }) => diffBoard(
      { sort: "priceDesc", postedSince: true }, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf, { postgresWithoutWindow: new Set(["s1", "s2"]), firestoreNewest })[0].declared;
    // mokawlon-47's scenario: inside Firestore's window, so Postgres dropping it is a posted_at defect.
    expect(run(fsNewest(["fs1", "fs2"]))).toBeNull();
    // Firestore's newest board not read to its end: absence is not proved.
    expect(run(fsNewest(["fs1"], false))).toBeNull();
    expect(run(undefined)).toBeNull();
  });
  it("…and without that proof, or under price with no «since», or under newest with «since», it is reported", () => {
    const unproved = diffBoard({ sort: "priceDesc", postedSince: true }, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf, { postgresWithoutWindow: new Set(["s1"]), firestoreNewest: fsNewest(["fs1"]) });
    expect(unproved[0].declared).toBeNull();
    for (const q of [{ sort: "priceDesc", postedSince: false }, { sort: "newest", postedSince: true }]) {
      const d = diffBoard(q, { cards: [card("fs1"), card("fs2")], exhausted: true },
        { cards: [card("s1")], exhausted: true }, slugOf, { postgresWithoutWindow: new Set(["s1", "s2"]), firestoreNewest: fsNewest(["fs1"]) });
      expect(d[0].declared).toBeNull();
    }
  });
  it("a board read to different depths is compared to the shorter one, unless a side really ended", () => {
    // Neither side exhausted: Firestore's extra third card is beyond what Postgres was read to.
    expect(diffBoard(newest, { cards: [card("fs1"), card("fs2"), card("fs3")], exhausted: false },
      { cards: [card("s1"), card("s2")], exhausted: false }, slugOf)).toEqual([]);
    // Postgres ended at two: the third Firestore advert is really missing.
    expect(diffBoard(newest, { cards: [card("fs1"), card("fs2"), card("fs3")], exhausted: false },
      { cards: [card("s1"), card("s2")], exhausted: true }, slugOf).map((x) => x.kind)).toEqual(["only-firestore"]);
  });
});

describe("the URLs it reads", () => {
  it("every offer tab under every sort with and without «since», the filters, «الكل», and each city's board and page", () => {
    const urls = boardUrls(["جدة"]);
    const paths = urls.map((u) => u.path);
    expect(urls).toHaveLength(4 * (3 * 2 + 4 + 2));
    expect(paths).toContain("/properties?offer=rent&sort=priceAsc&since=30");
    expect(paths).toContain(`/properties?${new URLSearchParams({ offer: "sale", type: "سكني" })}`);
    expect(paths).toContain(`/properties?${new URLSearchParams({ offer: "sale", type: "فيلا" })}`);
    expect(paths).toContain(`/properties?${new URLSearchParams({ offer: "wanted", city: "الكل" })}`);
    expect(paths.some((p) => p.includes("rooms=3") && p.includes("baths=2") && p.includes("pmin="))).toBe(true);
    expect(paths).toContain(`/properties?${new URLSearchParams({ offer: "sale", city: "جدة" })}`);
    expect(paths).toContain(`/properties/city/${encodeURIComponent("جدة")}`);
    expect(paths).toContain(`/properties/city/${encodeURIComponent("جدة")}?offer=rent`);
    // Every city URL is read as newest without «since»; only price+since URLs carry a proof URL.
    for (const u of urls) {
      if (u.path.includes("city=") || u.path.startsWith("/properties/city/")) expect(u.query).toEqual({ sort: "newest", postedSince: false });
      expect(Boolean(u.withoutWindow)).toBe(u.query.postedSince && u.query.sort !== "newest");
      expect(Boolean(u.newest)).toBe(u.query.sort !== "newest");
    }
    const rent = urls.find((u) => u.path === "/properties?offer=rent&sort=priceAsc&since=30");
    expect(rent?.withoutWindow).toBe("/properties?offer=rent&sort=priceAsc");
    expect(rent?.newest).toBe("/properties?offer=rent&since=30");
    expect(urls.find((u) => u.path === "/properties?offer=sale&sort=priceDesc")?.newest).toBe("/properties?offer=sale");
  });
});

// ---------------------------------------------------------------------------
// The marketplace board (6d): a different component, a different link, the same comparison.

/** A marketplace board page as the REAL ListingCard renders it. */
const listingPage = (over: Record<string, unknown>[], extra = "") =>
  `<main>${renderToStaticMarkup(createElement("ul", null, ...over.map((o, i) =>
    createElement(ListingCard, {
      key: i,
      listing: cardFromListing(listingFromJson({
        title: "أسمنت مقاوم", category: "cement", offerType: "sale", offerGroup: "sale", condition: "new",
        quantity: 500, unit: "طن", price: 22, priceUnit: "perUnit", city: "الرياض", deliveryAvailable: true,
        deliveryScope: "region", images: [], date: "2026-07-15 19:33:53.661033", status: "approved",
        dealStatus: "available", isActive: true, ...o,
      }, String(o.id ?? "FsGoodId000000000001"))),
      index: i,
    }),
  )))}${extra}</main>`;

describe("reading cards from a rendered MARKETPLACE board", () => {
  it("each card's segment, title, price, meta, place and chips — read with the marketplace descriptor", () => {
    const html = listingPage([{ id: "asmant-riyadh-7h3k" }]);
    const [c] = parseCards(html, MARKETPLACE_BOARD);
    expect(c.segment).toBe("asmant-riyadh-7h3k");
    expect(c.title).toBe("أسمنت مقاوم");
    expect(c.price).toBe("22 ريال / طن");
    expect(c.meta).toBe("500 طن · جديد · توصيل داخل المنطقة");
    expect(c.place).toContain("الرياض");
    expect([c.offer, c.type, c.cover]).toEqual(["للبيع", "أسمنت", "no"]);
    expect(parseCards(listingPage([{ dealStatus: "sold" }]), MARKETPLACE_BOARD)[0].badge).toBe("تم البيع");
  });

  it("THE DESCRIPTOR IS NOT OPTIONAL: property selectors read a listing card as empty fields", () => {
    const html = listingPage([{}]);
    // With the property descriptor the link does not even match, so nothing is a card —
    // which is why the runner is told which board it is reading.
    expect(parseCards(html)).toEqual([]);
    const listingHtml = page([view({})]);
    expect(parseCards(listingHtml, MARKETPLACE_BOARD)).toEqual([]);
  });

  it("the next page link is the marketplace's own", () => {
    expect(nextPageHref('<a href="/marketplace?offer=sale&amp;after=eyJhIjoxfQ">', MARKETPLACE_BOARD))
      .toBe("/marketplace?offer=sale&after=eyJhIjoxfQ");
    expect(nextPageHref('<a href="/properties?offer=sale&amp;after=eyJhIjoxfQ">', MARKETPLACE_BOARD)).toBeNull();
  });
});

describe("the marketplace URLs it reads", () => {
  it("every offer tab under every sort with and without «since», the filters, «الكل», and each city", () => {
    const urls = marketplaceUrls(["جدة"]);
    const paths = urls.map((u) => u.path);
    expect(urls).toHaveLength(3 * (3 * 2 + 5 + 1));
    expect(paths).toContain("/marketplace?offer=rent&sort=priceAsc&since=30");
    expect(paths).toContain(`/marketplace?${new URLSearchParams({ offer: "sale", delivery: "1" })}`);
    expect(paths.some((p) => p.includes("qmin=10") && p.includes("pmin=100"))).toBe(true);
    expect(paths).toContain(`/marketplace?${new URLSearchParams({ offer: "wanted", city: "الكل" })}`);
    expect(paths).toContain(`/marketplace?${new URLSearchParams({ offer: "sale", city: "جدة" })}`);
    for (const u of urls) {
      expect(u.board).toBe(MARKETPLACE_BOARD);
      expect(Boolean(u.withoutWindow)).toBe(u.query.postedSince && u.query.sort !== "newest");
      expect(Boolean(u.newest)).toBe(u.query.sort !== "newest");
    }
    const rent = urls.find((u) => u.path === "/marketplace?offer=rent&sort=priceAsc&since=30");
    expect(rent?.withoutWindow).toBe("/marketplace?offer=rent&sort=priceAsc");
    expect(rent?.newest).toBe("/marketplace?offer=rent&since=30");
  });

  it("ITS FILTER VALUES ARE THE CATALOGUE'S ARABIC LABELS — a key would filter nothing on either site", () => {
    const paths = marketplaceUrls().map((u) => u.path);
    const valueOf = (path: string, key: string) =>
      new URLSearchParams(path.slice(path.indexOf("?") + 1)).get(key)!;
    const category = valueOf(paths.find((p) => p.includes("category="))!, "category");
    expect(LISTING_GROUPS.map((g) => g.label)).toContain(category);
    expect(LISTING_GROUPS.map((g) => g.key)).not.toContain(category);
    const condition = valueOf(paths.find((p) => p.includes("condition="))!, "condition");
    expect(condition).toBe(CONDITION_LABEL.new);
  });

  it("and the property board's URLs still say which board they are", () => {
    for (const u of boardUrls(["جدة"])) expect(u.board.base).toBe("properties");
  });
});

// ---------------------------------------------------------------------------
// The requests board (7d): a third markup, one ordering, and no declared class.

/** A requests board page as the REAL RequestCard renders it. */
const requestPage = (cards: Partial<RequestCardView>[]) =>
  `<main>${renderToStaticMarkup(createElement("ul", null, ...cards.map((o, i) =>
    createElement(RequestCard, {
      key: i,
      request: {
        href: `/requests/${o.href ?? "sabaka-riyadh-7h3k9q"}`, title: "سباك", details: "ترميم دورة مياه",
        place: "الرياض", budget: "5,000 – 9,000 ريال", postedAt: new Date("2026-07-15T16:33:00Z"),
        status: "open", isUrgent: false, applicationsCount: 2, views: 11, photoCount: 1,
        readiness: null, ...o,
      } as RequestCardView,
      index: i,
    }),
  )))}</main>`;

describe("reading cards from a rendered REQUESTS board", () => {
  it("the segment, the heading, the brief, the place and the budget, with its own descriptor", () => {
    const [c] = parseCards(requestPage([{}]), REQUESTS_BOARD);
    expect(c.segment).toBe("sabaka-riyadh-7h3k9q");
    expect(c.title).toBe("سباك");
    expect(c.meta).toBe("ترميم دورة مياه");
    expect(c.place).toBe("الرياض");
    expect(c.price).toContain("5,000");
    // A requests card has no offer chip and no cover, so both read empty on either site.
    expect([c.offer, c.type, c.cover]).toEqual(["", "", "no"]);
  });

  it("the status chip is the badge, and «عاجل» is not mistaken for it", () => {
    expect(parseCards(requestPage([{ status: "closed" }]), REQUESTS_BOARD)[0].badge).toBe("مغلق");
    expect(parseCards(requestPage([{ isUrgent: true }]), REQUESTS_BOARD)[0].badge).toBe("");
  });

  it("THE DESCRIPTOR IS NOT OPTIONAL: the other boards' selectors read a request card as nothing", () => {
    const html = requestPage([{}]);
    expect(parseCards(html)).toEqual([]);
    expect(parseCards(html, MARKETPLACE_BOARD)).toEqual([]);
    expect(parseCards(page([view({})]), REQUESTS_BOARD)).toEqual([]);
  });

  it("the next page link is the requests board's own", () => {
    expect(nextPageHref('<a href="/requests?service=%D8%B3&amp;after=eyJhIjoxfQ">', REQUESTS_BOARD))
      .toBe("/requests?service=%D8%B3&after=eyJhIjoxfQ");
    expect(nextPageHref('<a href="/marketplace?after=eyJhIjoxfQ">', REQUESTS_BOARD)).toBeNull();
  });
});

describe("the requests board's URLs", () => {
  it("the board, a trade, «كل الحالات», «منذ» and each city — all newest, with no proof URL", () => {
    const urls = requestUrls(["جدة"]);
    const paths = urls.map((u) => u.path);
    expect(urls).toHaveLength(5);
    expect(paths).toContain("/requests?");
    expect(paths).toContain(`/requests?${new URLSearchParams({ service: "سباك" })}`);
    expect(paths).toContain("/requests?status=all");
    expect(paths).toContain("/requests?since=30");
    expect(paths).toContain(`/requests?${new URLSearchParams({ city: "جدة" })}`);
    for (const u of urls) {
      expect(u.board).toBe(REQUESTS_BOARD);
      // ONE ORDERING: no sort axis, so the two price-sort classes cannot arise and neither
      // proof URL is built.
      expect(u.query.sort).toBe("newest");
      expect(u.query.postedSince).toBe(false);
      expect(u.withoutWindow).toBeUndefined();
      expect(u.newest).toBeUndefined();
      // The statuses are vocabulary for «كل الحالات» alone.
      expect(Boolean(u.query.closedBadges), u.path).toBe(u.path.includes("status=all"));
    }
    expect(urls.find((u) => u.path.includes("status=all"))?.query.closedBadges)
      .toEqual(["مغلق", "قيد التنفيذ", "مكتمل"]);
    // BRIEF_WITHHELD's vocabulary is on every requests URL, and on no other board's.
    for (const u of urls) expect(u.query.briefWithheld, u.path).toBe(true);
    for (const u of [...marketplaceUrls(), ...contractorUrls()]) expect(u.query.briefWithheld, u.path).toBeUndefined();
  });
});

describe("BRIEF_WITHHELD: a Postgres request card prints no brief (0305), declared only from the two cards", () => {
  const board = { sort: "newest", postedSince: false, briefWithheld: true };
  const BRIEF = "ترميم مطبخ كامل\nمع تغيير البلاط";
  const req = (segment: string, title: string, meta: string): BoardCard => ({ ...card(segment, "", title, meta) });

  it("DECLARED: the Postgres brief empty where Firestore's is not — and nothing else differs", () => {
    const d = diffBoard(board, { cards: [req("fs1", "سباك", BRIEF)], exhausted: true },
      { cards: [req("s1", "سباك", "")], exhausted: true }, slugOf);
    expect(d.map((x) => [x.kind, x.detail?.split(":")[0], x.declared])).toEqual([["content", "meta", "BRIEF_WITHHELD"]]);
  });

  it("DECLARED: a card with no trades, whose Firestore heading IS its brief's first line, cut or not", () => {
    for (const [title, meta] of [["ترميم مطبخ كامل", BRIEF], [`${"ط".repeat(70)}…`, `${"ط".repeat(90)}\nثانٍ`]]) {
      const d = diffBoard(board, { cards: [req("fs1", title, meta)], exhausted: true },
        { cards: [req("s1", "طلب مشروع", "")], exhausted: true }, slugOf);
      expect(d.map((x) => [x.detail?.split(":")[0], x.declared]), title).toEqual([["title", "BRIEF_WITHHELD"], ["meta", "BRIEF_WITHHELD"]]);
    }
  });

  it("…REPORTED when the proof is not on the cards: a Postgres brief that differs, a heading from elsewhere, another field", () => {
    // Postgres printed a DIFFERENT brief: not withheld, a content defect.
    const other = diffBoard(board, { cards: [req("fs1", "سباك", BRIEF)], exhausted: true },
      { cards: [req("s1", "سباك", "نص آخر")], exhausted: true }, slugOf);
    expect(other.map((x) => x.declared)).toEqual([null]);
    // Postgres's generic heading where Firestore's came from its TRADES: Postgres lost the trades.
    const lost = diffBoard(board, { cards: [req("fs1", "سباك", BRIEF)], exhausted: true },
      { cards: [req("s1", "طلب مشروع", "")], exhausted: true }, slugOf);
    expect(lost.map((x) => [x.detail?.split(":")[0], x.declared])).toEqual([["title", null], ["meta", "BRIEF_WITHHELD"]]);
    // Rev's probe (H5-0a F4): a TRADE heading the brief happens to begin with is not the brief's
    // first line — Postgres lost the trades, and that is reported.
    const tradeLed = diffBoard(board, { cards: [req("fs1", "سباك", "سباك لإصلاح تسريب في الحمام")], exhausted: true },
      { cards: [req("s1", "طلب مشروع", "")], exhausted: true }, slugOf);
    expect(tradeLed.find((x) => x.detail?.startsWith("title"))?.declared).toBeNull();
    // A non-generic Postgres heading that differs is never covered.
    const heading = diffBoard(board, { cards: [req("fs1", "ترميم مطبخ كامل", BRIEF)], exhausted: true },
      { cards: [req("s1", "كهربائي", "")], exhausted: true }, slugOf);
    expect(heading.find((x) => x.detail?.startsWith("title"))?.declared).toBeNull();
    // Nor is any other field on the same card — even on a card whose heading and brief ARE both
    // declared, so the proof that covers them is present and still covers nothing else.
    const place = diffBoard(board, { cards: [{ ...req("fs1", "ترميم مطبخ كامل", BRIEF), place: "جدة" }], exhausted: true },
      { cards: [req("s1", "طلب مشروع", "")], exhausted: true }, slugOf);
    expect(place.map((x) => [x.detail?.split(":")[0], x.declared]))
      .toEqual([["title", "BRIEF_WITHHELD"], ["meta", "BRIEF_WITHHELD"], ["place", null]]);
  });

  it("…and NOWHERE ELSE: the same two cards on a URL without the vocabulary are reported", () => {
    const d = diffBoard(newest, { cards: [req("fs1", "ترميم مطبخ كامل", BRIEF)], exhausted: true },
      { cards: [req("s1", "طلب مشروع", "")], exhausted: true }, slugOf);
    expect(d.map((x) => x.declared)).toEqual([null, null]);
  });
});

describe("«كل الحالات»: a request Postgres cannot hold is declared, and only from the card", () => {
  const statusTab = { sort: "newest", postedSince: false, closedBadges: ["مغلق", "قيد التنفيذ", "مكتمل"] };
  const withBadge = (segment: string, badge: string): BoardCard => ({ ...card(segment), badge });

  it("DECLARED when the Firestore card's own chip says closed, in progress or completed", () => {
    for (const badge of ["مغلق", "قيد التنفيذ", "مكتمل"]) {
      const d = diffBoard(statusTab, { cards: [card("fs1"), withBadge("fs2", badge)], exhausted: true },
        { cards: [card("s1")], exhausted: true }, slugOf);
      expect(d, badge).toEqual([
        { kind: "only-firestore", key: "s2", title: "s2", declared: "CLOSED_ON_THE_STATUS_TAB" },
      ]);
    }
  });

  it("…and an OPEN request Postgres drops from that tab is still reported", () => {
    const d = diffBoard(statusTab, { cards: [card("fs1"), withBadge("fs2", "")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf);
    expect(d[0].declared).toBeNull();
    // «عاجل» is not a status: the descriptor reads the status chip, and an urgent OPEN
    // request carries no badge at all.
    expect(diffBoard(statusTab, { cards: [card("fs1"), withBadge("fs2", "عاجل")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf)[0].declared).toBeNull();
  });

  it("…and NOWHERE ELSE: the same card on a URL without the vocabulary is reported", () => {
    const d = diffBoard(newest, { cards: [card("fs1"), withBadge("fs2", "مغلق")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf);
    expect(d[0].declared).toBeNull();
  });

  it("…and it never covers a card only POSTGRES shows, nor a content difference", () => {
    const extra = diffBoard(statusTab, { cards: [card("fs1")], exhausted: true },
      { cards: [card("s1"), withBadge("s9", "مغلق")], exhausted: true }, slugOf);
    expect(extra[0].declared).toBeNull();
    const content = diffBoard(statusTab, { cards: [withBadge("fs1", "مغلق")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf);
    expect(content.map((x) => [x.kind, x.declared])).toEqual([["content", null]]);
  });
});

// ## The contractor directory (8d)

/** A directory page as the REAL `ContractorCard` renders it, with a "load more" link. */
const directoryPage = (cards: Parameters<typeof ContractorCard>[0]["worker"][], after = "") =>
  `<main>${renderToStaticMarkup(createElement("ul", null, ...cards.map((w, i) =>
    createElement(ContractorCard, { key: i, worker: w, index: i }))))}${after}</main>`;

describe("reading cards from a rendered CONTRACTOR directory", () => {
  // Declared in backend/etl/fixtures/known-numbers.txt.
  const PHONE = "+966552170012";
  const fsCard = cardFromUser(userFromJson({
    name: "مؤسسة البناء", location: "الرياض", verificationStatus: "verified", ratingCount: 4,
    commulativeRating: 4.5, services: ["سباك", "كهربائي"], projects: [{ name: "x", imageUrl: "https://x/a.webp" }],
    quoteResponses: 4, quoteResponseMinutes: 170, date: "2025-01-02 06:04:05.000", wasCustomer: false,
  }, PHONE));
  const pgCard = contractorCardFromCore({
    id: "01890a5d-ac96-774b-bcce-b302099d0001", slug: "moassasat-albinaa-7h3k", name: "مؤسسة البناء",
    imageUrl: "", aboutMe: "", cityId: 1, regionId: 1, verified: false, isAvailable: true,
    ratingCount: 0, ratingAvg: null, trades: [7], portfolioCount: 0, responseMinutes: null, joinedAt: "",
  }, { trades: ["سباك"], city: "الرياض" });

  it("a Firestore card: its phone address, the stars' label, the trades, the city and the footer", () => {
    const [c] = parseCards(directoryPage([fsCard]), CONTRACTOR_BOARD);
    expect(c.segment).toBe(PHONE);
    expect(c.title).toBe("مؤسسة البناء");
    expect(c.price).toBe("التقييم 4.5 من 5");
    // Each part by itself, so a difference names which (mokawlon-47, 8d audit).
    expect(c.meta).toBe("سباك | كهربائي");
    expect(c.place).toBe("الرياض");
    expect(c.badge.split(" | ").slice(0, 2)).toEqual(["يرد خلال ساعة", "1 عمل سابق"]);
    expect(c.badge.split(" | ")[2]).toMatch(/^انضم /);
  });

  it("a Postgres card: its name address, «لا توجد تقييمات بعد», and an empty footer", () => {
    const [c] = parseCards(directoryPage([pgCard]), CONTRACTOR_BOARD);
    expect([c.segment, c.price, c.meta, c.place, c.badge]).toEqual(["moassasat-albinaa-7h3k", UNRATED, "سباك", "الرياض", ""]);
  });

  it("the next page is under the BOARD's path, not under the cards' link base", () => {
    expect(nextPageHref('<a href="/contractors?service=%D8%B3&amp;after=eyJhIjoxfQ">', CONTRACTOR_BOARD))
      .toBe("/contractors?service=%D8%B3&after=eyJhIjoxfQ");
    expect(nextPageHref('<a href="/contractor?after=eyJhIjoxfQ">', CONTRACTOR_BOARD)).toBeNull();
    expect(nextPageHref(directoryPage([pgCard]), CONTRACTOR_BOARD)).toBeNull();
  });
});

describe("UNRATED_UNDER_RATING_SORT: declared only with its proof", () => {
  const rating = { sort: "rating", postedSince: false };
  const rated = (seg: string) => card(seg, "التقييم 4.5 من 5");
  const unrated = (seg: string) => card(seg, UNRATED);

  it("an unrated contractor after the last rated one, whom Firestore's newest directory shows", () => {
    const d = diffBoard(rating, { cards: [rated("fs1")], exhausted: true },
      { cards: [rated("s1"), unrated("s9")], exhausted: true }, slugOf, { firestoreNewest: fsNewest(["fs1", "fs9"]) });
    expect(d).toEqual([{ kind: "only-postgres", key: "s9", title: "s9", declared: "UNRATED_UNDER_RATING_SORT" }]);
  });

  it("…is reported without the proof, before a rated one, rated itself, or on another sort", () => {
    const cases: Array<[typeof rating, BoardCard[], object]> = [
      [rating, [rated("s1"), unrated("s9")], {}],
      [rating, [rated("s1"), unrated("s9")], { firestoreNewest: fsNewest(["fs1"]) }],
      [rating, [unrated("s9"), rated("s1")], { firestoreNewest: fsNewest(["fs1", "fs9"]) }],
      [rating, [rated("s1"), rated("s9")], { firestoreNewest: fsNewest(["fs1", "fs9"]) }],
      [newest, [rated("s1"), unrated("s9")], { firestoreNewest: fsNewest(["fs1", "fs9"]) }],
    ];
    for (const [q, pg, proof] of cases) {
      const only = diffBoard(q, { cards: [rated("fs1")], exhausted: true }, { cards: pg, exhausted: true }, slugOf, proof)
        .filter((x) => x.kind === "only-postgres");
      expect(only.map((x) => x.declared)).toEqual([null]);
    }
  });
});

describe("the contractor directory's URLs", () => {
  it("the directory's own parameters, and only the rating order without a floor carries a proof", () => {
    const urls = contractorUrls(["جدة"]);
    const paths = urls.map((u) => decodeURIComponent(u.path));
    expect(paths).toEqual([
      "/contractors", "/contractors?sort=rating", "/contractors?rating=4", "/contractors?rating=4.5",
      "/contractors?verified=1", "/contractors?joined=30", "/contractors?service=سباك",
      "/contractors?city=جدة", "/contractors?city=جدة&service=سباك",
    ]);
    expect(urls.every((u) => u.board === CONTRACTOR_BOARD)).toBe(true);
    const proved = urls.filter((u) => u.newest);
    expect(proved.map((u) => [u.path, u.newest, u.query.sort])).toEqual([["/contractors?sort=rating", "/contractors", "rating"]]);
    // A floor is not the rating class's: both databases compare the same score (8b).
    expect(urls.filter((u) => u.path.includes("rating=")).map((u) => u.query.sort)).toEqual(["newest", "newest"]);
  });
});

describe("A CARD REACT STREAMED IN PIECES is read whole (8d, mokawlon-47)", () => {
  // A REAL page: the property board as the body-check image served it (8d's capture), with
  // a card split across a flush boundary. A hand-written `<li>` cannot have the real split,
  // which moves with byte offsets. It holds the fixture's own sentinels and the platform's
  // support number, both declared.
  const raw = readFileSync(resolvePath(__dirname, "fixtures/streamed-properties-board.html"), "utf8");
  const cardLis = (html: string) => html.split(/<li\b/).slice(1).filter((b) => /^[^>]*class="rise-in"/.test(b));

  it("CONTROL: the raw page really has a split card: a card whose <li> holds no title", () => {
    const lis = cardLis(raw);
    expect(lis).toHaveLength(12);
    const split = lis.filter((b) => !/<h3\b/.test(b.slice(0, b.indexOf("</li>"))));
    expect(split.length).toBeGreaterThan(0);
  });

  it("every card on the page parses, titled, and the split one with the others", () => {
    const cards = parseCards(raw);
    expect(cards).toHaveLength(12);
    expect(cards.every((c) => c.title !== "" && c.type !== "")).toBe(true);
    expect(new Set(cards.map((c) => c.segment)).size).toBe(12);
  });

  it("A BOUNDARY WHOSE FALLBACK NESTS ITS OWN BOUNDARY is replaced up to ITS close, not the first one", () => {
    // Built, not captured: no page served today nests one, so no capture reaches this code
    // (mokawlon-47, 8d verification: ending at the first close survived every capture).
    const streamed = '<main><!--$?--><template id="B:0"></template><p>loading</p>'
      + '<!--$--><span>inner fallback</span><!--/$--><p>still loading</p><!--/$--><footer>AFTER</footer></main>'
      + '<div hidden id="S:0"><ul><li class="rise-in"><a href="/properties/x"><h3>x</h3></a></li></ul></div>'
      + '<script>$RC("B:0","S:0")</script>';
    const page = resolveStream(streamed);
    expect(page).toContain("<footer>AFTER</footer>");
    expect(page).not.toMatch(/loading|inner fallback/);
    expect(parseCards(page).map((c) => c.title)).toEqual(["x"]);
  });

  it("after splicing, no template waits for a segment, and a page that did not stream is untouched", () => {
    expect(resolveStream(raw)).not.toMatch(/<template id="[BP]:/);
    const plain = "<main><ul><li class=\"rise-in\"><a href=\"/properties/x\"><h3>x</h3></a></li></ul></main>";
    expect(resolveStream(plain)).toBe(plain);
  });
});

