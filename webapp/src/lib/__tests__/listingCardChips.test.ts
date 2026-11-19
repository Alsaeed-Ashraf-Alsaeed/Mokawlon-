// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A goods card's chips on its photo, where the app's card has them (listing_card.dart's `_cover`): at the start the offer,
// then where the deal stands — «محجوز» on every board, «متاح» only with `showAvailable` (a person's public lists; the
// owner, 12 Nov 2026: «with the status of all the listings»); the type in the bottom corner at the end; «تم البيع» in the
// other bottom corner. Each chip says something or is not drawn (V8, 19 Nov 2026): a listing that names no offer, or one
// the catalogue does not know, drew an empty white pill in the corner; a listing with no type, an empty dark one.
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
import { DEAL_STATUS_LABEL } from "@/lib/models/listing";
import type { ListingCardView } from "@/lib/models/listingCard";

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/marketplace/listing_card.dart"), "utf8");

const card = (over: Partial<ListingCardView> = {}): ListingCardView => ({
  href: "/marketplace/x-1", title: "أسمنت مقاوم", coverImage: null, category: "cement", offerType: "sale",
  dealStatus: "available", quantity: 50, unit: "طن", condition: "new", brand: null, deliveryScope: null, price: 22,
  priceUnit: "perUnit", priceText: null, city: "الرياض", postedAt: null, ...over,
});
const draw = (c: ListingCardView, showAvailable?: boolean) =>
  renderToStaticMarkup(createElement("ul", null, createElement(ListingCard, { listing: c, showAvailable })));
/**
 * The chips on the photo, in the order drawn, as [where, text]: "top" for the row at the photo's start (the offer, then
 * the deal), else the bottom corner the chip stands in.
 */
const chips = (html: string): [string, string][] => {
  const out: [string, string][] = [];
  const row = /<div class="absolute inset-x-3 top-3[^"]*">([\s\S]*?)<\/div>/.exec(html);
  for (const m of (row?.[1] ?? "").matchAll(/<span data-card-(?:offer|deal)="[^"]*" class="[^"]*">([^<]*)<\/span>/g)) {
    out.push(["top", m[1]]);
  }
  for (const m of html.matchAll(/<span data-card-(?:type|deal)="[^"]*" class="absolute (bottom-3 (?:start|end)-3) [^"]*">([^<]*)<\/span>/g)) {
    out.push([m[1], m[2]]);
  }
  return out;
};

describe("the goods card's chips", () => {
  it("a known offer and type: the offer at the start, the type in the bottom corner at the end", () => {
    expect(chips(draw(card()))).toEqual([["top", "للبيع"], ["bottom-3 end-3", "أسمنت"]]);
  });

  it("no offer, or one the catalogue does not know: no offer chip, the type chip stays", () => {
    for (const offerType of [null, "barter-NOT-A-KEY"]) {
      expect(chips(draw(card({ offerType }))), String(offerType)).toEqual([["bottom-3 end-3", "أسمنت"]]);
    }
  });

  it("no type: no type chip, the offer chip stays", () => {
    expect(chips(draw(card({ category: null })))).toEqual([["top", "للبيع"]]);
  });

  it("neither: no pill on the photo at all, no empty row, and the rest of the card is still drawn", () => {
    const html = draw(card({ offerType: null, category: null }));
    expect(chips(html)).toEqual([]);
    expect(html).not.toMatch(/<span[^>]*rounded-full[^>]*><\/span>/);
    expect(html).not.toContain("inset-x-3 top-3");
    expect(html).toContain("أسمنت مقاوم");
    expect(html).toContain("22 ريال / طن");
  });
});

describe("where the deal stands, on the card", () => {
  it("«محجوز» beside the offer on every board — no switch needed", () => {
    expect(chips(draw(card({ dealStatus: "reserved" })))).toEqual([["top", "للبيع"], ["top", "محجوز"], ["bottom-3 end-3", "أسمنت"]]);
    // With no offer chip, «محجوز» holds the row alone.
    expect(chips(draw(card({ dealStatus: "reserved", offerType: null })))).toEqual([["top", "محجوز"], ["bottom-3 end-3", "أسمنت"]]);
  });

  it("«متاح» only with showAvailable, and only on an available listing", () => {
    expect(chips(draw(card()))).not.toContainEqual(["top", "متاح"]);
    expect(chips(draw(card(), false))).not.toContainEqual(["top", "متاح"]);
    expect(chips(draw(card(), true))).toEqual([["top", "للبيع"], ["top", "متاح"], ["bottom-3 end-3", "أسمنت"]]);
    // A reserved listing says «محجوز» with the switch too, never «متاح»; a sold one says «تم البيع» alone.
    expect(chips(draw(card({ dealStatus: "reserved" }), true))).toEqual([["top", "للبيع"], ["top", "محجوز"], ["bottom-3 end-3", "أسمنت"]]);
    expect(chips(draw(card({ dealStatus: "sold" }), true))).toEqual([["top", "للبيع"], ["bottom-3 end-3", "أسمنت"], ["bottom-3 start-3", "تم البيع"]]);
    // A status the site does not know is not «متاح».
    expect(chips(draw(card({ dealStatus: null }), true))).toEqual([["top", "للبيع"], ["bottom-3 end-3", "أسمنت"]]);
  });

  it("«تم البيع» in the other bottom corner, and no «محجوز» or «متاح» beside it", () => {
    expect(chips(draw(card({ dealStatus: "sold" })))).toEqual([["top", "للبيع"], ["bottom-3 end-3", "أسمنت"], ["bottom-3 start-3", "تم البيع"]]);
  });

  it("each in the app's colour: «محجوز» on #B8860B and «متاح» on the accent, at .92, in white", () => {
    expect(draw(card({ dealStatus: "reserved" }))).toMatch(/<span data-card-deal="reserved" class="[^"]*\bbg-\[#B8860B\]\/92\b[^"]*\btext-white\b[^"]*">محجوز</);
    expect(draw(card(), true)).toMatch(/<span data-card-deal="available" class="[^"]*\bbg-accent\/92\b[^"]*\btext-white\b[^"]*">متاح</);
  });
});

describe("the app's card, read from its Dart", () => {
  /** The cover's row: from the offer chip to the type chip's corner. */
  const row = DART.slice(DART.indexOf("ListingOfferChip(offerType: listing.offerType)"), DART.indexOf("bottom: 8.w,"));

  it("the words are the app's: «متاح» and «محجوز» in the cover's row, «تم البيع» its sold label", () => {
    expect(row).toContain("'متاح'");
    expect(row).toContain("'محجوز'");
    expect(DEAL_STATUS_LABEL.available).toBe("متاح");
    expect(DEAL_STATUS_LABEL.reserved).toBe("محجوز");
    expect(DEAL_STATUS_LABEL.sold).toBe("تم البيع");
  });

  it("the rules are the app's: «متاح» behind showAvailable on an available listing, «محجوز» on every reserved one", () => {
    expect(row).toContain("if (showAvailable && listing.dealStatus == ListingDealStatus.available)");
    expect(row).toContain("if (listing.dealStatus == ListingDealStatus.reserved)");
    expect(row.indexOf("'متاح'")).toBeLessThan(row.indexOf("'محجوز'"));
    expect(row).toContain("Color(0xFFB8860B).withValues(alpha: .92)");
    expect(row).toContain("AppTheme.accent.withValues(alpha: .92)");
    // The type stands in the bottom corner at the end (`PositionedDirectional(bottom:, end:)`), after the row.
    expect(DART.slice(DART.indexOf("bottom: 8.w,"), DART.indexOf("Widget _coverImage()"))).toMatch(/end: 8\.w,[\s\S]*listing\.typeLabel/);
  });
});
