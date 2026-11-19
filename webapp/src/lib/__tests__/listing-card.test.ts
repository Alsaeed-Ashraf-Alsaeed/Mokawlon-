// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";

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
import {
  cardFromListing, cardMetaLine, cardOfferLabel, cardPriceLabel, cardTypeLabel, listingCardFromCore,
  type ListingCardView,
} from "@/lib/models/listingCard";
import { listingFromJson, metaLine, offerLabel, priceLabel, typeLabel, type Listing } from "@/lib/models/listing";
import type { ListingCard as CoreCard } from "../../../../backend/core/src/listings.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * THE MARKETPLACE CARD'S PUBLIC SURFACE (6a). Written out, not derived from the interface:
 * editing this list changes what the product publishes on every card.
 */
const CARD_KEYS = [
  "brand", "category", "city", "condition", "coverImage", "dealStatus", "deliveryScope", "href",
  "offerType", "postedAt", "price", "priceText", "priceUnit", "quantity", "title", "unit",
];

/** A Firestore listing, as `listingFromJson` reads one. Phone-shaped fields are X's, never digits. */
const listing = (over: Record<string, unknown> = {}): Listing => listingFromJson({
  ownerPhone: "+9665XXXXXXXX", contactPhone: "+9665XXXXXXXX", ownerName: "OWNER-SENTINEL",
  title: "أسمنت مقاوم", description: "DESCRIPTION-SENTINEL-6A", category: "cement", offerType: "sale",
  offerGroup: "sale", condition: "new", brand: "اليمامة", model: "MODEL-SENTINEL", quantity: 50, unit: "طن",
  minOrder: 5, price: 22, priceUnit: "perUnit", priceText: "", region: "الرياض", city: "الرياض",
  district: "DISTRICT-SENTINEL", lat: 24.7, lng: 46.7, locationUrl: "https://maps.example/LOCATION-SENTINEL",
  deliveryAvailable: true, deliveryScope: "region", images: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"], date: "2026-07-15 19:33:53.661033",
  status: "approved", dealStatus: "available", isActive: true, ...over,
}, "FsDocId0000000000001");

/**
 * What the Firestore board rendered before 6a, per field, read by the functions that took
 * the whole `Listing` — which the detail page still uses. A spread of the cases each label
 * branches on.
 */
const FIRESTORE_CASES: Record<string, Record<string, unknown>> = {
  full: {},
  zeroPriceWithWords: { price: 0, priceText: "  على السوم  " },
  zeroPriceNoWords: { price: 0, priceText: "" },
  perDay: { priceUnit: "perDay" },
  perUnitNoUnit: { priceUnit: "perUnit", unit: "" },
  noQuantity: { quantity: 0 },
  quantityNoUnit: { unit: "" },
  noConditionBrand: { condition: "" },
  noConditionNoBrand: { condition: "", brand: "" },
  scopeWithoutDelivery: { deliveryAvailable: false, deliveryScope: "city" },
  deliveryNone: { deliveryAvailable: true, deliveryScope: "none" },
  deliveryUnstated: { deliveryAvailable: true, deliveryScope: "" },
  unknownCategory: { category: "no-such-leaf" },
  noCategoryNoOffer: { category: "", offerType: "" },
  noImages: { images: [] },
  sold: { dealStatus: "sold" },
};

describe("a Firestore listing as a card says what the board said before", () => {
  for (const [name, over] of Object.entries(FIRESTORE_CASES)) {
    it(name, () => {
      const l = listing(over);
      const c = cardFromListing(l);
      expect(cardMetaLine(c)).toBe(metaLine(l));
      expect(cardPriceLabel(c)).toBe(priceLabel(l));
      expect(cardOfferLabel(c)).toBe(offerLabel(l));
      expect(cardTypeLabel(c)).toBe(typeLabel(l));
      expect(c.coverImage).toBe(l.images[0] ?? null);
      expect(c.href).toBe("/marketplace/FsDocId0000000000001");
    });
  }

  it("and the labels are these words — the comparison above is not two copies agreeing on nothing", () => {
    const c = cardFromListing(listing());
    expect(cardMetaLine(c)).toBe("50 طن · جديد · توصيل داخل المنطقة");
    expect(cardPriceLabel(c)).toBe("22 ريال / طن");
    expect(cardPriceLabel(cardFromListing(listing({ price: 0 })))).toBe("السعر عند الطلب");
    expect(cardMetaLine(cardFromListing(listing({ condition: "", deliveryAvailable: false })))).toBe("50 طن · اليمامة");
  });
});

describe("the card carries its pinned keys and nothing about the seller", () => {
  const core: CoreCard = {
    id: "01890a5d-ac96-774b-bcce-b302099b0001", slug: "asmant-riyadh-7h3k9q", title: "أسمنت مقاوم",
    description: "DESCRIPTION-SENTINEL-6A", categoryKey: "cement", offerType: "sale", offerGroup: "sale",
    condition: "isNew", brand: "اليمامة", model: "MODEL-SENTINEL", quantity: 50, minOrder: 5, unitKey: "طن",
    unitRaw: null, price: 22, priceText: "", priceUnit: "perUnit", priceNegotiable: true, vatIncluded: true,
    cityId: 1, regionId: 1, districtId: 7, districtRaw: "DISTRICT-SENTINEL", deliveryScope: "region",
    deliveryAvailable: true, dealStatus: "available", coverImage: "https://firebasestorage.googleapis.com/v0/b/x/o/a.webp", postedAt: "2026-03-04T09:00:00.000Z",
  };

  it("both mappers produce exactly the pinned keys", () => {
    expect(Object.keys(cardFromListing(listing())).sort()).toEqual(CARD_KEYS);
    expect(Object.keys(listingCardFromCore(core, { city: "الرياض" })).sort()).toEqual(CARD_KEYS);
  });

  it("no sentinel of what a card withholds reaches it, from either database", () => {
    for (const c of [cardFromListing(listing()), listingCardFromCore(core, { city: "الرياض" })]) {
      const json = JSON.stringify(c);
      for (const s of ["SENTINEL", "+9665", "24.7", "46.7"]) expect(json, s).not.toContain(s);
    }
  });

  it("the Postgres card reads each label the way the Firestore card does", () => {
    const pg = listingCardFromCore(core, { city: "الرياض" });
    const fs = cardFromListing(listing());
    for (const k of ["title", "category", "offerType", "quantity", "unit", "condition", "brand", "deliveryScope", "price", "priceUnit", "coverImage", "dealStatus"] as const) {
      expect(pg[k], k).toEqual(fs[k]);
    }
    expect(pg.href).toBe("/marketplace/asmant-riyadh-7h3k9q");
    expect(cardMetaLine(pg)).toBe("50 طن · جديد · توصيل داخل المنطقة");
  });

  it("a Postgres label with no wire twin is null, never passed through: unstated, and anything unknown", () => {
    const pg = listingCardFromCore({
      ...core, condition: "unstated", priceUnit: "unstated", deliveryScope: "unstated",
      quantity: null, unitKey: null, unitRaw: "كرتونة", price: null, priceText: "", coverImage: "", slug: null,
    }, { city: null });
    expect([pg.condition, pg.priceUnit, pg.deliveryScope, pg.quantity, pg.price, pg.coverImage, pg.city])
      .toEqual([null, null, null, null, null, null, null]);
    expect(pg.unit).toBe("كرتونة");
    expect(pg.href).toBe(`/marketplace/${core.id}`);
    expect(listingCardFromCore({ ...core, condition: "new" }, { city: null }).condition).toBeNull();
    expect(listingCardFromCore({ ...core, condition: "toString" }, { city: null }).condition).toBeNull();
    expect(cardPriceLabel(pg)).toBe("السعر عند الطلب");
    // 0216 makes a zero price unstorable; the card still reads one as unpriced, never as
    // the cheapest listing on the board.
    expect(listingCardFromCore({ ...core, price: 0 }, { city: null }).price).toBeNull();
  });

  it("where the deal stands, as the app's _dealStatusFrom reads it on both: a known word, blank «متاح», any other «محجوز»", () => {
    const app = readFileSync(join(__dirname, "../../../../mobile-app/lib/data/models/listing_model.dart"), "utf8");
    expect(app).toContain("final String raw = asString(value).trim();");
    expect(app).toContain("return raw.isEmpty ? ListingDealStatus.available : ListingDealStatus.reserved;");
    const cases: [string | null, string][] = [
      ["available", "available"], ["reserved", "reserved"], ["sold", "sold"], [" sold ", "sold"],
      [null, "available"], ["", "available"], ["  ", "available"],
      // A newer state this reader does not know: shown reserved, never offered as available, never dropped.
      ["gone", "reserved"], ["Sold", "reserved"], ["toString", "reserved"],
    ];
    for (const [wire, read] of cases) {
      expect(listingCardFromCore({ ...core, dealStatus: wire }, { city: null }).dealStatus, String(wire)).toBe(read);
      expect(cardFromListing(listing({ dealStatus: wire ?? undefined })).dealStatus, String(wire)).toBe(read);
    }
    // The card draws it: an unknown word is the «محجوز» chip, on a board that shows no «متاح».
    const drawn = (dealStatus: string) =>
      renderToStaticMarkup(createElement(ListingCard, { listing: listingCardFromCore({ ...core, dealStatus }, { city: null }) }));
    expect([drawn("gone").includes("محجوز"), drawn("available").includes("محجوز")]).toEqual([true, false]);
  });

  it("the unit key wins over the raw unit; an unknown offer key labels as nothing, not as itself", () => {
    expect(listingCardFromCore({ ...core, unitKey: "طن", unitRaw: "طنية" }, { city: null }).unit).toBe("طن");
    expect(cardOfferLabel({ offerType: "no-such-offer" })).toBe("");
    expect(cardTypeLabel({ category: "no-such-leaf" })).toBe("no-such-leaf");
  });

  it("the Firestore card's city is the listing's city, not its region", () => {
    expect(cardFromListing(listing({ region: "منطقة مكة المكرمة", city: "جدة" })).city).toBe("جدة");
    expect(cardFromListing(listing({ region: "منطقة مكة المكرمة", city: "" })).city).toBeNull();
  });
});

describe("the card as it renders", () => {
  const render = (card: ListingCardView) =>
    renderToStaticMarkup(createElement("ul", null, createElement(ListingCard, { listing: card, index: 0 })));

  it("an all-null card prints no 'null' and no NaN, and says what is missing", () => {
    const empty: ListingCardView = {
      href: "/marketplace/x", title: "", coverImage: null, category: null, offerType: null, dealStatus: null,
      quantity: null, unit: null, condition: null, brand: null, deliveryScope: null, price: null, priceUnit: null,
      priceText: null, city: null, postedAt: null,
    };
    const html = render(empty);
    expect(html).not.toMatch(/null|NaN|undefined/);
    expect(html).toContain("بدون عنوان");
    expect(html).toContain("بدون صورة");
    expect(html).toContain("السعر عند الطلب");
  });

  it("a full card renders its link, cover, chips, meta, price and the sold badge only when sold", () => {
    const c = cardFromListing(listing());
    const html = render(c);
    expect(html).toContain('href="/marketplace/FsDocId0000000000001"');
    expect(html).toContain('src="https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"');
    expect(html).toContain("50 طن · جديد · توصيل داخل المنطقة");
    expect(html).toContain("22 ريال / طن");
    expect(html).toContain(">الرياض");
    expect(html).not.toContain("تم البيع");
    expect(render({ ...c, dealStatus: "sold" })).toContain("تم البيع");
  });
});
