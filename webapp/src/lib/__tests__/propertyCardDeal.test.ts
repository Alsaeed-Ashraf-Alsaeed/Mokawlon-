// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a property ad's deal stands, on its card (property_card.dart's `_cover`, f753d180): «محجوز» on every board, and
// «متاح» only where the caller asks for it (`showAvailable`: a person's public lists; the owner, 12 Nov 2026: «with the
// status of all the listings»), drawn where «محجوز» is. The author's own «عقاراتي» passes `status` and gets neither.
// Where they are drawn is the app's (and the goods card's): the photo's top row, the offer first and the deal beside it
// (the status in the deal's place), and the type alone in the photo's bottom corner.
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

import { PropertyCard } from "@/components/PropertyCard";
import { DEAL_STATUS_LABEL, type OwnerStatus } from "@/lib/models/property";
import type { PropertyCardView } from "@/lib/models/propertyCard";

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/property_card.dart"), "utf8");

const card = (over: Partial<PropertyCardView> = {}): PropertyCardView => ({
  href: "/properties/villa-1", title: "فيلا للبيع", coverImage: null, propertyType: "villa", offerType: "sale",
  offerGroup: "sale", dealStatus: "available", city: "الرياض", district: null, price: 2500000, rooms: null, bedrooms: null,
  bathrooms: null, floors: null, area: null, adLicenseNumber: null, ...over,
} as PropertyCardView);
const draw = (c: PropertyCardView, o: { showAvailable?: boolean; status?: OwnerStatus } = {}) =>
  renderToStaticMarkup(createElement("ul", null, createElement(PropertyCard, { property: c, ...o })));
/** The deal chips drawn, as [state, class, text]. */
const deals = (html: string) =>
  [...html.matchAll(/<span class="([^"]*)" data-card-deal="([^"]*)">([^<]*)<\/span>/g)].map((m) => [m[2], m[1], m[3]]);
const OWN: OwnerStatus = { label: "منشور", tone: "live" } as OwnerStatus;
/** The photo's top row: each chip in it, in order, as [its part, its text]; [] when the card draws no row. */
const topRow = (html: string) => {
  const row = /<div class="absolute inset-x-3 top-3 flex flex-wrap items-center gap-1\.5">([\s\S]*?)<\/div>/.exec(html);
  return row ? [...row[1].matchAll(/<span\b([^>]*)>([^<]*)<\/span>/g)].map((m) => [/data-card-(\w+)/.exec(m[1])?.[1] ?? "?", m[2]]) : [];
};
/** The chips in the photo's bottom corner, as [their part, their text]. */
const bottomCorner = (html: string) =>
  [...html.matchAll(/<span\b([^>]*)class="absolute bottom-3 end-3 [^"]*"[^>]*>([^<]*)<\/span>/g)]
    .map((m) => [/data-card-(\w+)/.exec(m[1])?.[1] ?? "?", m[2]]);

describe("where a property ad's deal stands, on its card", () => {
  it("«محجوز» on every board — no switch needed — white on #B8860B at .92, beside the offer in the photo's top row", () => {
    const html = draw(card({ dealStatus: "reserved" }));
    const [chip, ...rest] = deals(html);
    expect(rest).toEqual([]);
    expect([chip[0], chip[2]]).toEqual(["reserved", "محجوز"]);
    expect(chip[1]).toMatch(/^rounded-full .*\btext-white\b.* bg-\[#B8860B\]\/92$/);
    expect(chip[1]).not.toMatch(/\babsolute\b/);
    expect(topRow(html)).toEqual([["offer", "للبيع"], ["deal", "محجوز"]]);
    // The type alone in the photo's bottom corner, where the deal used to be.
    expect(bottomCorner(html)).toEqual([["type", "فيلا"]]);
  });

  it("the row is the chips there are: the deal first on an ad with no offer word, and no row with neither", () => {
    expect(topRow(draw(card({ offerType: null, offerGroup: null, dealStatus: "reserved" })))).toEqual([["deal", "محجوز"]]);
    const bare = draw(card({ offerType: null, offerGroup: null }));
    expect(topRow(bare)).toEqual([]);
    expect(bare).not.toContain("top-3");
    expect(bottomCorner(bare)).toEqual([["type", "فيلا"]]);
    // CONTROL: an available ad on a board still draws its offer alone in the row.
    expect(topRow(draw(card()))).toEqual([["offer", "للبيع"]]);
  });

  it("«متاح» only with showAvailable, only on an available ad, on the accent at .92", () => {
    expect(deals(draw(card()))).toEqual([]);
    expect(deals(draw(card(), { showAvailable: false }))).toEqual([]);
    const [chip, ...rest] = deals(draw(card(), { showAvailable: true }));
    expect(rest).toEqual([]);
    expect([chip[0], chip[2]]).toEqual(["available", "متاح"]);
    expect(chip[1]).toMatch(/^rounded-full .*\btext-white\b.* bg-accent\/92$/);
    expect(topRow(draw(card(), { showAvailable: true }))).toEqual([["offer", "للبيع"], ["deal", "متاح"]]);
    // A reserved ad says «محجوز» with the switch too; a closed one, or one whose state the site does not know, says nothing.
    expect(deals(draw(card({ dealStatus: "reserved" }), { showAvailable: true })).map((d) => d[2])).toEqual(["محجوز"]);
    expect(deals(draw(card({ dealStatus: "closed" }), { showAvailable: true }))).toEqual([]);
    expect(deals(draw(card({ dealStatus: null }), { showAvailable: true }))).toEqual([]);
  });

  it("the author's own «عقاراتي» (a status passed) draws its status alone: neither «محجوز» nor «متاح»", () => {
    for (const dealStatus of ["available", "reserved"] as const) {
      const html = draw(card({ dealStatus }), { showAvailable: true, status: OWN });
      expect(deals(html), dealStatus).toEqual([]);
      expect(html).toContain(">منشور</span>");
      // The status moves with the deal: beside the offer, in the photo's top row; the bottom corner keeps the type.
      expect(topRow(html), dealStatus).toEqual([["offer", "للبيع"], ["status", "منشور"]]);
      expect(bottomCorner(html), dealStatus).toEqual([["type", "فيلا"]]);
    }
    // With no offer word, the status alone makes the row.
    expect(topRow(draw(card({ offerType: null, offerGroup: null }), { status: OWN }))).toEqual([["status", "منشور"]]);
  });
});

describe("the app's property card, read from its Dart", () => {
  const row = DART.slice(DART.indexOf("PropertyOfferChip(offerType: property.offerType)"), DART.indexOf("bottom: 8.w,"));

  it("the words, the rules and the colours are the app's", () => {
    expect(row).toContain("if (showAvailable && property.dealStatus == PropertyDealStatus.available)");
    expect(row).toContain("if (property.dealStatus == PropertyDealStatus.reserved)");
    expect(row).toContain("'متاح'");
    expect(row).toContain("'محجوز'");
    expect([DEAL_STATUS_LABEL.available, DEAL_STATUS_LABEL.reserved]).toEqual(["متاح", "محجوز"]);
    expect(row).toContain("Color(0xFFB8860B).withValues(alpha: .92)");
    expect(row).toContain("AppTheme.accent.withValues(alpha: .92)");
  });

  it("the places are the app's: one row at the top start, the offer then «متاح» then «محجوز»; the type at the bottom end", () => {
    const cover = DART.slice(DART.indexOf("Widget _cover()"), DART.indexOf("Widget _coverImage()"));
    const top = cover.indexOf("top: 8.w,");
    expect(cover.slice(top, top + 80)).toMatch(/top: 8\.w,\s+start: 8\.w,\s+child: Row\(/);
    const order = ["PropertyOfferChip(offerType: property.offerType)", "'متاح'", "'محجوز'"].map((w) => cover.indexOf(w));
    expect(order.every((at) => at > top)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const bottom = cover.indexOf("bottom: 8.w,");
    expect(bottom).toBeGreaterThan(order[2]);
    expect(cover.slice(bottom)).toMatch(/^bottom: 8\.w,\s+end: 8\.w,[\s\S]*property\.typeLabel/);
  });
});
