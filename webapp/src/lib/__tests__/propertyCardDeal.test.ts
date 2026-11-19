// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a property ad's deal stands, on its card (property_card.dart's `_cover`, f753d180): «محجوز» on every board, and
// «متاح» only where the caller asks for it (`showAvailable`: a person's public lists; the owner, 12 Nov 2026: «with the
// status of all the listings»), drawn where «محجوز» is. The author's own «عقاراتي» passes `status` and gets neither.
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

describe("where a property ad's deal stands, on its card", () => {
  it("«محجوز» on every board — no switch needed — white on #B8860B at .92, in the photo's bottom corner", () => {
    const [chip, ...rest] = deals(draw(card({ dealStatus: "reserved" })));
    expect(rest).toEqual([]);
    expect([chip[0], chip[2]]).toEqual(["reserved", "محجوز"]);
    expect(chip[1]).toMatch(/^absolute bottom-3 end-3 .*\btext-white\b.* bg-\[#B8860B\]\/92$/);
  });

  it("«متاح» only with showAvailable, only on an available ad, on the accent at .92", () => {
    expect(deals(draw(card()))).toEqual([]);
    expect(deals(draw(card(), { showAvailable: false }))).toEqual([]);
    const [chip, ...rest] = deals(draw(card(), { showAvailable: true }));
    expect(rest).toEqual([]);
    expect([chip[0], chip[2]]).toEqual(["available", "متاح"]);
    expect(chip[1]).toMatch(/^absolute bottom-3 end-3 .*\btext-white\b.* bg-accent\/92$/);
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
    }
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
});
