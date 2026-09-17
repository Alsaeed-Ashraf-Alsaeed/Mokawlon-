// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { propertyFromJson } from "@/lib/models/property";
import { detailFromCore, detailFromProperty } from "@/lib/models/propertyDetail";
import { WITHHELD, raw } from "./property-card-oracle";
import type { PropertyDetail } from "../../../../backend/core/src/property-detail.ts";

/**
 * THE PROPERTY PAGE'S PUBLIC SURFACE, WRITTEN OUT (5e). The page reads this view and
 * nothing else, and the view reaches the HTML — client components' props are
 * serialised into it. EDITING THIS LIST CHANGES WHAT THE PRODUCT PUBLISHES: a product
 * decision, never a way to make a test pass. Literal, so it cannot agree with whatever
 * the type or a mapper becomes.
 */
const DETAIL_KEYS = [
  "adLicenseExpiry", "adLicenseNumber", "advertiserName", "advertiserRole", "area", "canonicalPath",
  "city", "contactPhone", "dealStatus", "description", "district", "extraLicenseNumber",
  "falLicenseNumber", "hasDisputes", "images", "lat", "lng", "locationUrl", "offerGroup", "offerType",
  "postedAt", "price", "priceNegotiable", "propertyType", "reportedPhone", "rightsNotes", "specs",
  "title", "views", "writeId",
];

// Sentinels on what G5 carries and the page must not publish.
const NATIONAL_ADDRESS = "NATIONAL-ADDRESS-SENTINEL-5E";
const RAW_DISTRICT = "RAW-DISTRICT-SENTINEL-5E";
const core = (over: Partial<PropertyDetail> = {}): PropertyDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع",
  description: "وصف", propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "broker",
  contactPhone: "+966500000000", cityId: 1, regionId: 1, districtId: 7, districtRaw: RAW_DISTRICT,
  nationalAddress: NATIONAL_ADDRESS, locationUrl: "https://maps.app.goo.gl/x", area: 400, price: 2500000,
  priceNegotiable: true, dealStatus: "reserved", adLicenseNumber: "7200012345", adLicenseExpiry: "2027-01-01",
  falLicenseNumber: "1100", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: { bathrooms: 4 },
  images: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"], postedAt: "2026-03-04T09:00:00.000Z",
  advertiserName: "مؤسسة العقار", views: 7,
  ...over,
});
const PLACE = { city: "الرياض", district: "العليا" };

describe("the page's public surface, from both databases", () => {
  it("a page from Firestore has exactly the contract's keys", () => {
    expect(Object.keys(detailFromProperty(propertyFromJson(raw(), "prop-4488"))).sort()).toEqual(DETAIL_KEYS);
  });

  it("a page from Postgres has exactly the same keys", () => {
    expect(Object.keys(detailFromCore(core(), PLACE, "FsAutoId")).sort()).toEqual(DETAIL_KEYS);
  });

  it("from Firestore: nothing of the review state, the region, the owner's photo or the national address", () => {
    const text = JSON.stringify(detailFromProperty(propertyFromJson(raw(), "prop-4488")));
    for (const field of ["reviewNote", "reviewedBy", "region", "ownerImageUrl", "nationalAddress"] as const) {
      expect(text, `${field} reached the page`).not.toContain(String(WITHHELD[field]));
    }
    // DECLARED, not missed: the Firestore page has always sent the owner's login number
    // to the report menu (AR). The Postgres page does not; see below.
    expect(text).toContain(WITHHELD.ownerPhone);
  });

  it("from Postgres: no national address, no ids, no typed district when a catalogue one exists, no login number", () => {
    const view = detailFromCore(core(), PLACE, "FsAutoId");
    const text = JSON.stringify(view);
    expect(text).not.toContain(NATIONAL_ADDRESS);
    expect(text).not.toContain(RAW_DISTRICT);
    expect(text).not.toContain("01890a5d-ac96-774b-bcce-b302099a9001");
    expect(view.reportedPhone).toBe("");
    expect(view).toMatchObject({ lat: null, lng: null, city: "الرياض", district: "العليا" });
  });
});

describe("a Postgres page's values", () => {
  it("links to its slug, writes under its Firestore id, and keeps the licence date as stored", () => {
    const view = detailFromCore(core(), PLACE, "FsAutoId");
    expect(view).toMatchObject({
      canonicalPath: "/properties/villa-sale-riyadh-7h3k9q", writeId: "FsAutoId",
      adLicenseExpiry: "2027-01-01", advertiserName: "مؤسسة العقار", views: 7, price: 2500000,
    });
    expect(view.postedAt?.toISOString()).toBe("2026-03-04T09:00:00.000Z");
  });

  it("absence is null, never a stand-in", () => {
    const view = detailFromCore(core({
      slug: null, offerGroup: "bogus", advertiserRole: null, dealStatus: null, price: null,
      propertyType: "", adLicenseExpiry: null, postedAt: "",
    }), { city: null, district: null }, null);
    expect(view).toMatchObject({
      canonicalPath: "/properties/01890a5d-ac96-774b-bcce-b302099a9001", writeId: null,
      offerGroup: null, advertiserRole: null, dealStatus: null, price: null, propertyType: null,
      adLicenseExpiry: "", postedAt: null, city: null, district: null,
    });
  });
});
