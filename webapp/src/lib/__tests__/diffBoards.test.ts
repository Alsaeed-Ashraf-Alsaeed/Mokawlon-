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
import { UNPRICED, boardUrls, diffBoard, nextPageHref, parseCards, type BoardCard } from "@/lib/diffBoards";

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
      { segment: "FsDocId00000000000001", title: "فيلا & حديقة", price: "2,500,000" },
      { segment: "فيلا-الرياض-7h3k", title: "شقة", price: UNPRICED },
    ]);
  });
  it("the next page link, with its entities decoded, and none on the last page", () => {
    expect(nextPageHref(`<a href="/properties?offer=sale&amp;after=eyJhIjoxfQ">`)).toBe("/properties?offer=sale&after=eyJhIjoxfQ");
    expect(nextPageHref(page([view({})]))).toBeNull();
  });
});

const card = (segment: string, price = "1,000", title = segment): BoardCard => ({ segment, title, price });
const slugs: Record<string, string> = { fs1: "s1", fs2: "s2", fs3: "s3", fs4: "s4" };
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
  it("the same adverts in another order are reported", () => {
    const d = diffBoard(newest, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s2"), card("s1")], exhausted: true }, slugOf);
    expect(d.map((x) => [x.kind, x.declared])).toEqual([["order", null]]);
  });
  it("DECLARED: under a price order Postgres shows an unpriced advert last, which Firestore hides", () => {
    const d = diffBoard({ sort: "priceAsc", postedSince: false }, { cards: [card("fs1")], exhausted: true },
      { cards: [card("s1"), card("s9", UNPRICED)], exhausted: true }, slugOf);
    expect(d).toEqual([{ kind: "only-postgres", key: "s9", title: "s9", declared: "UNPRICED_UNDER_PRICE_SORT" }]);
  });
  it("…but an unpriced advert only Postgres shows under NEWEST is not covered", () => {
    const d = diffBoard(newest, { cards: [card("fs1")], exhausted: true },
      { cards: [card("s1"), card("s9", UNPRICED)], exhausted: true }, slugOf);
    expect(d[0].declared).toBeNull();
  });
  it("DECLARED: under a price order with «since» Firestore shows adverts outside the window", () => {
    const d = diffBoard({ sort: "priceDesc", postedSince: true }, { cards: [card("fs1"), card("fs2")], exhausted: true },
      { cards: [card("s1")], exhausted: true }, slugOf);
    expect(d).toEqual([{ kind: "only-firestore", key: "s2", title: "fs2", declared: "DATE_WINDOW_UNDER_PRICE_SORT" }]);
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
  it("every offer tab under every sort, with and without «since», plus each city named", () => {
    const urls = boardUrls(["جدة"]);
    expect(urls).toHaveLength(4 * 3 * 2 + 4);
    expect(urls.map((u) => u.path)).toContain("/properties?offer=rent&sort=priceAsc&since=30");
    expect(urls.map((u) => u.path)).toContain(`/properties?${new URLSearchParams({ offer: "sale", city: "جدة" })}`);
  });
});
