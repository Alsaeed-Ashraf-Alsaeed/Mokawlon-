// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A goods card's two chips on its photo say something or are not drawn (V8, 19 Nov 2026): a listing that names no
// offer, or one the catalogue does not know, drew an empty white pill in the corner; a listing with no type, an empty
// dark one. The card keeps everything else.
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

import { ListingCard } from "@/components/ListingCard";
import type { ListingCardView } from "@/lib/models/listingCard";

const card = (over: Partial<ListingCardView> = {}): ListingCardView => ({
  href: "/marketplace/x-1", title: "أسمنت مقاوم", coverImage: null, category: "cement", offerType: "sale",
  dealStatus: "available", quantity: 50, unit: "طن", condition: "new", brand: null, deliveryScope: null, price: 22,
  priceUnit: "perUnit", priceText: null, city: "الرياض", postedAt: null, ...over,
});
const draw = (c: ListingCardView) => renderToStaticMarkup(createElement("ul", null, createElement(ListingCard, { listing: c })));
/** The chips on the photo, as [corner, text]: the offer at the start, the type at the end. */
const chips = (html: string) =>
  [...html.matchAll(/<span class="absolute (start|end)-3 top-3[^"]*">([^<]*)<\/span>/g)].map((m) => [m[1], m[2]]);

describe("the goods card's chips", () => {
  it("a known offer and type: both chips, each with its label", () => {
    expect(chips(draw(card()))).toEqual([["start", "للبيع"], ["end", "أسمنت"]]);
  });

  it("no offer, or one the catalogue does not know: no offer chip, the type chip stays", () => {
    for (const offerType of [null, "barter-NOT-A-KEY"]) {
      expect(chips(draw(card({ offerType }))), String(offerType)).toEqual([["end", "أسمنت"]]);
    }
  });

  it("no type: no type chip, the offer chip stays", () => {
    expect(chips(draw(card({ category: null })))).toEqual([["start", "للبيع"]]);
  });

  it("neither: no pill on the photo at all, and the rest of the card is still drawn", () => {
    const html = draw(card({ offerType: null, category: null }));
    expect(chips(html)).toEqual([]);
    expect(html).not.toMatch(/<span class="absolute[^"]*rounded-full[^"]*"><\/span>/);
    expect(html).toContain("أسمنت مقاوم");
    expect(html).toContain("22 ريال / طن");
  });
});
