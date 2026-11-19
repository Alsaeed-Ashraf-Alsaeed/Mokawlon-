// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// No area for a type the form asks none of — a bed, a parking bay, an advertising board — though an older advert may hold
// one (the owner, 19 Nov 2026: «if I picked a bed space we should not ask for area»; the app's 1a511bdf): not on its card's
// scan line (property_card.dart's `property.area > 0 && property.hasAreaQuestion`), not in the moderators' queue, which
// draws that card, and no price by the metre on its page (property_model.dart's `pricePerMeter`). A type this build does
// not know draws what it holds.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));

import { formatMetaLine, propertyFromJson, roomCountsOf } from "@/lib/models/property";
import { detailFromCore, detailFromProperty } from "@/lib/models/propertyDetail";
import { cardFromCore } from "@/lib/models/propertyCard";
import { propertyRow } from "@/lib/models/propertyQueueApi";
import { drawPrice, pricePerMetreLabel } from "@/components/properties/PropertyLiveParts";
import { liveOf } from "@/lib/models/propertyLive";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (f: string) => readFileSync(join(ROOT, "mobile-app/lib", f), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  for (const v of Object.values(el.props)) all(v, pick, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};

const counts = (propertyType: string, area: number) => roomCountsOf({ propertyType, specs: { bathrooms: 2 }, area });

describe("the app's rule", () => {
  it("the card's scan line and the price by the metre both stand on hasAreaQuestion, which a type with no area fails", () => {
    expect(dart("ui/widgets/properties/property_card.dart")).toContain("if (property.area > 0 && property.hasAreaQuestion) {");
    const model = dart("data/models/property_model.dart");
    expect(model).toContain("if (price <= 0 || area <= 0 || !hasAreaQuestion) return null;");
    expect(model).toContain("return spec == null || spec.area != null;");
    expect(dart("ui/pages/property_page.dart")).toContain("'${property.pricePerMeter!.round()} ريال/م²',");
  });
});

describe("the scan line (roomCountsOf), on every card, «عقاراتي» and the advert's page", () => {
  it("draws no area of a bed, a parking bay or a board; a flat's and an unknown type's as they hold it", () => {
    for (const type of ["bedSpace", "parking", "adSpace"]) {
      expect(counts(type, 30).area, type).toBeNull();
      expect(formatMetaLine(counts(type, 30)), type).not.toContain("م²");
    }
    expect(counts("apartment", 180).area).toBe(180);
    expect(formatMetaLine(counts("apartment", 180))).toBe("2 دورات مياه · 180 م²");
    expect(counts("someNewType", 50).area).toBe(50);
    expect(counts("", 50).area).toBe(50);
    expect(counts("apartment", 0).area).toBeNull();
  });

  it("a Firestore advert's page and its card read it the same way", () => {
    const bed = propertyFromJson({ propertyType: "bedSpace", offerType: "monthlyRent", offerGroup: "rent", area: 12 }, "b-1");
    const flat = propertyFromJson({ propertyType: "apartment", offerType: "sale", offerGroup: "sale", area: 120 }, "f-1");
    expect([detailFromProperty(bed).area, detailFromProperty(flat).area]).toEqual([null, 120]);
  });
});

describe("the Postgres card (cardFromCore): the board, the home strip, the city pages, a saved list, a profile's rows", () => {
  const card = (propertyType: string | null, area: number | null) => cardFromCore({
    id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "x-riyadh-7h3k9q", title: "عقار", description: "", propertyType,
    offerType: "sale", offerGroup: "sale", advertiserRole: "owner", cityId: 1, regionId: 1, districtId: null, districtRaw: null,
    area, price: 900_000, priceNegotiable: false, dealStatus: "available", adLicenseNumber: null, adLicenseExpiry: null,
    coverImage: null, postedAt: "2026-03-04T09:00:00.000Z", rooms: null, bedrooms: null, bathrooms: 2, floors: null,
  }, { city: "الرياض", district: null });

  it("draws no area of a bed, a parking bay or a board; a flat's, an unknown type's and a typeless row's as they hold it", () => {
    for (const type of ["bedSpace", "parking", "adSpace"]) {
      expect(card(type, 30).area, type).toBeNull();
      expect(formatMetaLine(card(type, 30)), type).toBe("2 دورات مياه");
    }
    expect(card("apartment", 180).area).toBe(180);
    expect(formatMetaLine(card("apartment", 180))).toBe("2 دورات مياه · 180 م²");
    expect([card("someNewType", 50).area, card(null, 50).area]).toEqual([50, 50]);
    expect([card("apartment", 0).area, card("apartment", null).area]).toEqual([null, null]);
  });
});

describe("the moderators' queue, which draws the card", () => {
  const row = (propertyType: string, area: number) => propertyRow({
    id: "q-1", title: "عرض", description: "", propertyType, offerType: "monthlyRent", offerGroup: "rent", price: 900, area,
    rooms: null, bedrooms: null, bathrooms: 1, floors: null, contactPhone: null, hasDisputes: false, rightsNotes: "",
    adLicenseNumber: "", adLicenseExpiry: null, licenceLapsed: false, advertiserRole: "owner", falLicenseNumber: "",
    photos: [], ownerName: "", checks: {} as never,
  }, { city: null, district: null });

  it("a bed's scan line has no «م²»; a room's has its area", () => {
    expect(row("bedSpace", 12).meta).toBe("1 دورات مياه");
    expect(row("room", 12).meta).toBe("1 دورات مياه · 12 م²");
  });
});

describe("the price by the metre, at the end of the advert's price row", () => {
  const live = (price: number | null) => ({ ...liveOf({
    price, priceNegotiable: false, dealStatus: null, images: [], adLicenseNumber: "", adLicenseExpiry: "", offerGroup: "sale",
  }) });

  it("rounded, while both are stated", () => {
    expect(pricePerMetreLabel(2_500_000, 400)).toBe("6250 ريال/م²");
    expect(pricePerMetreLabel(1_000_000, 3)).toBe("333333 ريال/م²");
    expect(pricePerMetreLabel(1_000_000, 6)).toBe("166667 ريال/م²");
    expect(pricePerMetreLabel(null, 400)).toBeNull();
    expect(pricePerMetreLabel(2_500_000, null)).toBeNull();
    expect(pricePerMetreLabel(2_500_000, 0)).toBeNull();
    expect(text(drawPrice(live(2_500_000), "ريال", 400))).toContain("6250 ريال/م²");
    expect(text(drawPrice(live(2_500_000), "ريال", null))).not.toContain("ريال/م²");
    expect(text(drawPrice(live(null), "ريال", 400))).not.toContain("ريال/م²");
  });

  const page = async (propertyType: string, offerType: string, offerGroup: string, area: number) => {
    state.found = {
      kind: "page", similar: [],
      view: detailFromCore({
        id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "x-riyadh-7h3k9q", title: "عقار", description: "", propertyType,
        offerType, offerGroup, advertiserRole: "owner", cityId: 1, regionId: 1, districtId: null, districtRaw: "",
        nationalAddress: "", locationUrl: "", area, price: 2500000, priceNegotiable: false, dealStatus: null,
        adLicenseNumber: "", adLicenseExpiry: "", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false,
        rightsNotes: "", specs: {}, images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "", views: 0,
      } as never, { city: "الرياض", district: null }, null),
    };
    const tree = await (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "x" }) } as never);
    const [price] = all(tree, (el) => typeof el.type === "function" && el.type.name === "LivePrice");
    return { drawn: text(price.props.children), area: price.props.area, all: JSON.stringify(text(tree)) };
  };
  beforeEach(() => { state.found = null; });

  it("on the page, and handed to the island to follow the price; none for a bed, and its scan line takes no area", async () => {
    const villa = await page("villa", "sale", "sale", 400);
    expect([villa.drawn.includes("6250 ريال/م²"), villa.area, villa.all.includes("400 م²")]).toEqual([true, 400, true]);
    const bed = await page("bedSpace", "monthlyRent", "rent", 12);
    expect([bed.drawn.includes("ريال/م²"), bed.area, bed.all.includes("12 م²")]).toEqual([false, null, false]);
  });
});
