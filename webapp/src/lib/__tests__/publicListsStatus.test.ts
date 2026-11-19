// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A person's public lists show each ad's status (the owner, 12 Nov 2026: «add their listings with the status of all the
// listings»; f753d180): public_profile_page.dart's PublicListsSection draws its property and goods tiles with
// `showAvailable: true`, so an available ad says «متاح» there, where «محجوز» shows for a reserved one. The boards keep
// «محجوز» alone. On the site both lists draw their rows through profileCardRows (a profile's page and a contractor's).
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

import { profileCardRows } from "@/components/ratings/profileCardRows";
import type { ListingCardView } from "@/lib/models/listingCard";
import type { PropertyCardView } from "@/lib/models/propertyCard";

const ROOT = join(__dirname, "..", "..", "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

const property = (dealStatus: PropertyCardView["dealStatus"]): PropertyCardView => ({
  href: `/properties/p-${dealStatus}`, title: "فيلا للبيع", coverImage: null, propertyType: "villa", offerType: "sale",
  offerGroup: "sale", dealStatus, city: "الرياض", district: null, price: 2500000, rooms: null, bedrooms: null, bathrooms: null,
  floors: null, area: null, adLicenseNumber: null,
} as PropertyCardView);
const listing = (dealStatus: ListingCardView["dealStatus"]): ListingCardView => ({
  href: `/marketplace/g-${dealStatus}`, title: "أسمنت مقاوم", coverImage: null, category: "cement", offerType: "sale",
  dealStatus, quantity: 50, unit: "طن", condition: "new", brand: null, deliveryScope: null, price: 22, priceUnit: "perUnit",
  priceText: null, city: "الرياض", postedAt: null,
});
const draw = (rows: unknown) => renderToStaticMarkup(createElement("ul", null, rows as never));
/** Each card's deal chip, in order: its data-card-deal state, "" for a card that draws none. */
const deals = (html: string) =>
  html.split('<li class="rise-in"').slice(1).map((li) => /data-card-deal="([^"]*)"/.exec(li)?.[1] ?? "");

describe("a person's public lists show each ad's status", () => {
  it("their property ads: «متاح» on the available one, «محجوز» on the reserved one", () => {
    const html = draw(profileCardRows({ list: "properties", cards: [property("available"), property("reserved")], next: null }));
    expect(deals(html)).toEqual(["available", "reserved"]);
    expect(html).toContain(">متاح</span>");
  });

  it("their goods: «متاح» on the available one, «محجوز» on the reserved one", () => {
    const html = draw(profileCardRows({ list: "listings", cards: [listing("available"), listing("reserved")], next: null }));
    expect(deals(html)).toEqual(["available", "reserved"]);
    expect(html).toContain(">متاح</span>");
  });

  it("the app turns it on for both of its public lists, and the boards leave it off", () => {
    const section = read("mobile-app/lib/ui/pages/public_profile_page.dart");
    expect(section).toMatch(/Property p => PropertyListTile\(.*showAvailable: true\)/);
    expect(section).toMatch(/Listing l => ListingListTile\(.*showAvailable: true\)/);
    for (const board of [
      "webapp/src/app/marketplace/(board)/page.tsx",
      "webapp/src/app/properties/(board)/page.tsx",
      "webapp/src/app/properties/city/[city]/page.tsx",
      "webapp/src/app/page.tsx",
    ]) {
      expect(read(board), board).not.toContain("showAvailable");
    }
  });
});
