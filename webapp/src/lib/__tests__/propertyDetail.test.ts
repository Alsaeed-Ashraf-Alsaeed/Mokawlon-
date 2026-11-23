// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { propertyFromJson } from "@/lib/models/property";
import {
  detailFromCore, detailFromProperty, pageWidgets, PROPERTY_HIDDEN_NOTICE, whyPropertyHidden,
} from "@/lib/models/propertyDetail";
import { pinOf } from "@/lib/models/savedLocation";
import { ownPropertyDetail } from "@/lib/data/myPropertyDetail";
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
  // advertiserRatings: the advertiser's stars under their name (the owner, 14 Nov 2026: «Show the publisher's stars on the
  // property page and the goods page»; property_page.dart's PublisherRatingLine). advertiserImageUrl: the photo at the start of
  // the «المعلن» row (property_page.dart's propertyPublisherAvatar: the detail's advertiserImageUrl, S-C3), "" for none.
  "adLicenseExpiry", "adLicenseNumber", "advertiserImageUrl", "advertiserName", "advertiserRatings", "advertiserRole", "area", "canonicalPath",
  "city", "dealStatus", "description", "district", "extraLicensed",
  "falVerified", "hasDisputes", "hidden", "images", "lat", "lng", "locationUrl",
  // nationalAddress: the SPL short address an older advert holds, a row of «المواصفات» («العنوان الوطني»; property_facts.dart's
  // `propertyFacts`, the app's 76c05aa7c; the owner, 23 Nov 2026: «anything the user adds to the property has to be displayed»,
  // and his answer AN, docs/YOUR-STEPS.md: «the national address is part of the advert — show it»). It describes the property
  // advertised, not its publisher, and the page's map pin says as much.
  "nationalAddress", "offerGroup", "offerType",
  "postedAt", "price", "priceNegotiable", "propertyType", "publisherNafath", "publisherVerified", "reportedPhone", "rightsNotes", "saveKey", "specLicences",
  "specs", "title", "views", "writeId",
];

// Sentinels on what G5 carries: the typed district the page must not publish (the catalogue's name stands), and the national
// address, which it does (an older advert's row of «المواصفات»).
const NATIONAL_ADDRESS = "NATIONAL-ADDRESS-SENTINEL-5E";
const RAW_DISTRICT = "RAW-DISTRICT-SENTINEL-5E";
const NONE = { count: 0, avg: null };
const core = (over: Partial<PropertyDetail> = {}): PropertyDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع",
  description: "وصف", propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "broker",
  cityId: 1, regionId: 1, districtId: 7, districtRaw: RAW_DISTRICT,
  nationalAddress: NATIONAL_ADDRESS, locationUrl: "https://maps.app.goo.gl/x", lat: 24.7136448, lng: 46.6752448, area: 400, price: 2500000,
  priceNegotiable: true, dealStatus: "reserved", adLicenseNumber: "7200012345", adLicenseExpiry: "2027-01-01",
  falLicenseNumber: "", extraLicenseNumber: "", adLicenceChecked: true, falVerified: true, extraLicensed: false,
  hasDisputes: false, rightsNotes: "", specs: { bathrooms: 4 },
  images: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"], postedAt: "2026-03-04T09:00:00.000Z",
  advertiserName: "مؤسسة العقار", advertiserImageUrl: null, views: 7,
  advertiserRatings: { overall: NONE, project: NONE, property: NONE, good: NONE },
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

  it("from Firestore: nothing of the review state, the region or the owner's photo; the national address is the advert's own", () => {
    const text = JSON.stringify(detailFromProperty(propertyFromJson(raw(), "prop-4488")));
    // No FAL or extra licence NUMBER either (the owner, 13 and 18 Nov 2026): their badges are marks.
    // No contact number (the owner, 10 Nov 2026: contact through the app only): «مراسلة» is the page's one door.
    for (const field of [
      "reviewNote", "reviewedBy", "region", "ownerImageUrl", "falLicenseNumber", "extraLicenseNumber",
      "contactPhone",
    ] as const) {
      expect(text, `${field} reached the page`).not.toContain(String(WITHHELD[field]));
    }
    expect(detailFromProperty(propertyFromJson(raw(), "prop-4488")).nationalAddress).toBe(WITHHELD.nationalAddress);
    // DECLARED, not missed: the Firestore page has always sent the owner's login number
    // to the report menu (AR). The Postgres page does not; see below.
    expect(text).toContain(WITHHELD.ownerPhone);
  });

  it("from Postgres: the national address is the advert's own, the id in `saveKey` alone, no typed district when a catalogue one exists, no login number", () => {
    const view = detailFromCore(core(), PLACE, "FsAutoId");
    const { saveKey, ...rest } = view;
    const text = JSON.stringify(rest);
    expect(view.nationalAddress).toBe(NATIONAL_ADDRESS);
    expect(detailFromCore(core({ nationalAddress: "" }), PLACE, "FsAutoId").nationalAddress).toBe("");
    expect(text).not.toContain(RAW_DISTRICT);
    // The listing's id, which the board's API answers to anybody, is the save's key (W-2v) and nothing else's.
    expect(saveKey).toBe("01890a5d-ac96-774b-bcce-b302099a9001");
    expect(text).not.toContain("01890a5d-ac96-774b-bcce-b302099a9001");
    expect(view.reportedPhone).toBe("");
    // The pin rides the detail since 23 Nov 2026 (pathwalk F28): the viewer's page draws a map of it.
    expect(view).toMatchObject({ lat: 24.7136448, lng: 46.6752448, city: "الرياض", district: "العليا" });
  });
});

describe("a Postgres page's values", () => {
  it("EVERY FIELD, written out — a dropped dispute is a page that lies", () => {
    // Pinned whole: `toMatchObject` on eight fields let hasDisputes forced false (the
    // disclosure REGA requires) and description <- title pass (`mokawlon-47`). No contact
    // number since 10 Nov (contact through the app only): the view has no key for one.
    const view = detailFromCore(core({
      hasDisputes: true, rightsNotes: "رهن لدى البنك", advertiserImageUrl: " https://img.example/advertiser.webp ",
      advertiserRatings: { overall: { count: 3, avg: 4.5 }, project: { count: 0, avg: null }, property: { count: 3, avg: 4.5 }, good: { count: 0, avg: 9 } },
    }), PLACE, "FsAutoId");
    expect({ ...view, postedAt: view.postedAt?.toISOString() }).toEqual({
      canonicalPath: "/properties/villa-sale-riyadh-7h3k9q",
      writeId: "FsAutoId",
      saveKey: "01890a5d-ac96-774b-bcce-b302099a9001",
      title: "فيلا للبيع",
      description: "وصف",
      images: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"],
      propertyType: "villa",
      offerType: "sale",
      offerGroup: "sale",
      advertiserRole: "broker",
      advertiserName: "مؤسسة العقار",
      // As served, each block read by tally: an average outside one to five is no number, a zero count none.
      advertiserRatings: { overall: { count: 3, avg: 4.5 }, project: { count: 0, avg: null }, property: { count: 3, avg: 4.5 }, good: { count: 0, avg: null } },
      // The detail's own copy of the publisher's photo, trimmed.
      advertiserImageUrl: "https://img.example/advertiser.webp",
      priceNegotiable: true,
      dealStatus: "reserved",
      postedAt: "2026-03-04T09:00:00.000Z",
      city: "الرياض",
      district: "العليا",
      locationUrl: "https://maps.app.goo.gl/x",
      nationalAddress: NATIONAL_ADDRESS,
      lat: 24.7136448,
      lng: 46.6752448,
      specs: { bathrooms: 4 },
      price: 2500000,
      area: 400,
      adLicenseNumber: "7200012345",
      adLicenseExpiry: "2027-01-01",
      // The server's marks (0484), never a number.
      falVerified: true,
      extraLicensed: false,
      // No profile read with it: no publisher's marks.
      publisherNafath: false,
      publisherVerified: false,
      specLicences: [],
      hasDisputes: true,
      rightsNotes: "رهن لدى البنك",
      // The database's own count, as the listing's page shows it (rev11's FEATURE REVIEW 27, F-2).
      views: 7,
      reportedPhone: "",
      hidden: null,
    });
  });

  it("the publisher's «نفاذ» and «حساب موثق» are their public profile's, read through this ad, and nothing without it", () => {
    expect(detailFromCore(core(), PLACE, null, { nafathVerified: true, verified: false }))
      .toMatchObject({ publisherNafath: true, publisherVerified: false });
    expect(detailFromCore(core(), PLACE, null, { nafathVerified: false, verified: true }))
      .toMatchObject({ publisherNafath: false, publisherVerified: true });
    expect(detailFromCore(core(), PLACE, null, null)).toMatchObject({ publisherNafath: false, publisherVerified: false });
  });

  it("a stated zero price is none, and an unvalidated role is null — an unknown deal «متاح», as the app reads it", () => {
    // property_model.dart's `_dealStatusFrom`: a word it does not know is `available` (propertyDealStatus.test.ts).
    expect(detailFromCore(core({ price: 0, advertiserRole: "landlord", dealStatus: "sold" }), PLACE, null))
      .toMatchObject({ price: null, advertiserRole: null, dealStatus: "available" });
  });

  it("absence is null, never a stand-in — but an absent deal is «متاح», as the app's API build fills it", () => {
    const view = detailFromCore(core({
      slug: null, offerGroup: "bogus", advertiserRole: null, dealStatus: null, price: null,
      propertyType: "", adLicenseExpiry: null, postedAt: "",
    }), { city: null, district: null }, null);
    expect(view).toMatchObject({
      canonicalPath: "/properties/01890a5d-ac96-774b-bcce-b302099a9001", writeId: null,
      // properties_api.dart's `a['dealStatus'] ?? 'available'`.
      offerGroup: null, advertiserRole: null, dealStatus: "available", price: null, propertyType: null,
      adLicenseExpiry: "", postedAt: null, city: null, district: null,
    });
  });
});

describe("a Firestore page's values the mapper now computes", () => {
  it("the licence expiry as the calendar day, month not shifted", () => {
    const view = detailFromProperty(propertyFromJson(raw({ adLicenseExpiry: "2027-03-09 12:00:00" }), "prop-4488"));
    expect(view.adLicenseExpiry).toBe("2027-03-09");
  });
  it("a price of zero is «على السوم», not a price", () => {
    expect(detailFromProperty(propertyFromJson(raw({ price: 0 }), "prop-4488")).price).toBeNull();
  });
});

describe("which Firestore-writing widgets a page offers", () => {
  it("Firestore: all three", () => {
    expect(pageWidgets(detailFromProperty(propertyFromJson(raw(), "prop-4488")), "firebase"))
      .toEqual({ save: true, countView: true, report: true, chat: false });
  });
  it("Postgres with a Firestore id: save and count, but NO report menu — it needs a login number the page must not carry", () => {
    expect(pageWidgets(detailFromCore(core(), PLACE, "FsAutoId"), "firebase")).toEqual({ save: true, countView: true, report: false, chat: false });
  });
  it("Postgres without one: none", () => {
    expect(pageWidgets(detailFromCore(core(), PLACE, null), "firebase")).toEqual({ save: false, countView: false, report: false, chat: false });
  });
  it("IN A BUILD FOR THE NEW BACKEND THE SAVE AND THE VIEW COUNTER STAND WITH THE LISTING'S ID, Firestore id or none; a Firestore page there has none (W-2v, W-2x)", () => {
    // «مراسلة» by the advert with them (W-14c): the server finds the publisher by the property's id.
    expect(pageWidgets(detailFromCore(core(), PLACE, null), "api")).toEqual({ save: true, countView: true, report: false, chat: true });
    expect(pageWidgets(detailFromCore(core(), PLACE, "FsAutoId"), "api")).toEqual({ save: true, countView: true, report: false, chat: true });
    expect(pageWidgets(detailFromProperty(propertyFromJson(raw(), "prop-4488")), "api"))
      .toEqual({ save: false, countView: false, report: true, chat: false });
  });
});

describe("the owner's own ad off the board, on the new backend (PILL-SIBLINGS c)", () => {
  // Core's myProperty row, written out: a broker's villa, approved and on, its licence valid, its run over.
  const MINE = {
    id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", status: "approved", reviewNote: "",
    dealStatus: "available", isActive: true, ownerVisible: true, postedAt: "2026-03-04T09:00:00.000Z",
    expiresAt: "2026-05-03T09:00:00.000Z", licenceLapsed: false, title: "فيلا للبيع", description: "وصف",
    propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "broker", contactPhone: "+966500000000",
    cityId: 1, districtId: 7, lat: 24.7136448, lng: 46.6752448, locationUrl: "https://maps.app.goo.gl/x",
    nationalAddress: "NATIONAL-ADDRESS-SENTINEL-4475", area: 400, price: 2500000, priceNegotiable: true,
    adLicenseNumber: "7200012345", adLicenseExpiry: "2099-01-01", falLicenseNumber: "FAL-NUMBER-SENTINEL-C2",
    extraLicenseNumber: "", hasDisputes: true,
    checks: { adLicenceChecked: true, falVerified: true, nafathVerified: true, falHidden: false }, rightsNotes: "رهن لدى البنك", specs: { bathrooms: 4 },
    photos: [{ uploadId: null, url: "https://firebasestorage.googleapis.com/v0/b/x/o/a.webp" }], views: 7,
  };
  const NOW = Date.UTC(2026, 10, 1, 9, 0, 0);
  const own = (over: Record<string, unknown> = {}) =>
    ownPropertyDetail({ ...MINE, ...over } as never, { city: "الرياض", district: "العليا" }, NOW);

  it("EVERY FIELD, written out: what the public page on the new backend would draw, nothing that writes, and why", () => {
    const view = own();
    expect(Object.keys(view).sort()).toEqual(DETAIL_KEYS);
    expect({ ...view, postedAt: view.postedAt?.toISOString() }).toEqual({
      canonicalPath: "/properties/villa-sale-riyadh-7h3k9q",
      writeId: null,
      saveKey: null,
      title: "فيلا للبيع",
      description: "وصف",
      images: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.webp"],
      propertyType: "villa",
      offerType: "sale",
      offerGroup: "sale",
      advertiserRole: "broker",
      advertiserName: "",
      // The owner's own reads carry no stars (the app's: nothing until one is in hand), and no photo of the publisher.
      advertiserRatings: null,
      advertiserImageUrl: "",
      priceNegotiable: true,
      dealStatus: "available",
      postedAt: "2026-03-04T09:00:00.000Z",
      city: "الرياض",
      district: "العليا",
      locationUrl: "https://maps.app.goo.gl/x",
      nationalAddress: "NATIONAL-ADDRESS-SENTINEL-4475",
      lat: 24.7136448,
      lng: 46.6752448,
      specs: { bathrooms: 4 },
      price: 2500000,
      area: 400,
      adLicenseNumber: "7200012345",
      adLicenseExpiry: "2099-01-01",
      // The server's mark, as the public page reads it; the owner's own FAL number is carried by their row, not drawn.
      falVerified: true,
      extraLicensed: false,
      // No profile read with it: no publisher's marks.
      publisherNafath: false,
      publisherVerified: false,
      specLicences: [],
      hasDisputes: true,
      rightsNotes: "رهن لدى البنك",
      views: 7,
      reportedPhone: "",
      hidden: { status: "ended", reviewNote: "" },
    });
    // The owner's own row carries the national address, and it is a row of their page as of a buyer's (a row of «المواصفات»).
    expect(view.nationalAddress).toBe("NATIONAL-ADDRESS-SENTINEL-4475");
    expect(JSON.stringify(view)).not.toContain("FAL-NUMBER-SENTINEL-C2");
    expect(pageWidgets(view, "api")).toEqual({ save: false, countView: false, report: false, chat: false });
  });

  // The row the worker's `retire_expired_properties` leaves, as worker.db.test.ts holds the sweep to it.
  const SWEPT = (JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "..", "backend/api/test/fixtures/swept-rows.json"), "utf8")) as {
    property: { status: string; dealStatus: string; isActive: boolean; licenceLapsed: boolean };
  }).property;

  it("why, in the owner's label's order: the review, the deal, the licence, the run, then the pause", () => {
    expect(SWEPT.licenceLapsed).toBe(true);
    const swept = { status: SWEPT.status, dealStatus: SWEPT.dealStatus, isActive: SWEPT.isActive };
    for (const [over, want] of [
      [{ status: "rejected", reviewNote: "الصور غير واضحة" }, { status: "rejected", reviewNote: "الصور غير واضحة" }],
      [{ status: "pending" }, { status: "pending", reviewNote: "" }],
      [{ dealStatus: "closed", isActive: false }, { status: "closed", reviewNote: "" }],
      // The licence and the run BEFORE the pause: the sweep switches a lapsed ad off, and switching it on cures neither.
      [{ isActive: false, adLicenseExpiry: "2020-01-01" }, { status: "lapsed", reviewNote: "" }],
      [{ ...swept, adLicenseExpiry: "2020-01-01" }, { status: "lapsed", reviewNote: "" }],
      [{ isActive: false, adLicenseExpiry: "2026-11-02" }, { status: "ended", reviewNote: "" }],
      [{ isActive: false, adLicenseExpiry: "2026-11-02", expiresAt: null }, { status: "paused", reviewNote: "" }],
      [{ adLicenseExpiry: "2020-01-01" }, { status: "lapsed", reviewNote: "" }],
      [{ adLicenseExpiry: "2026-11-01" }, { status: "lapsed", reviewNote: "" }],
      [{ adLicenseExpiry: "2026-11-02", expiresAt: null }, { status: "held", reviewNote: "" }],
      [{ offerType: "wanted", offerGroup: "wanted", adLicenseNumber: "", adLicenseExpiry: null }, { status: "ended", reviewNote: "" }],
      [{ expiresAt: null, ownerVisible: false }, { status: "held", reviewNote: "" }],
    ] as const) {
      expect(own(over).hidden, JSON.stringify(over)).toEqual(want);
    }
  });

  it("a public page never says hidden, from either database", () => {
    expect(detailFromProperty(propertyFromJson(raw(), "prop-4488")).hidden).toBeNull();
    expect(whyPropertyHidden(propertyFromJson(raw({ status: "pending" }), "prop-4488"))).toBe("pending");
  });

  it("each reason's sentence, written out", () => {
    expect(PROPERTY_HIDDEN_NOTICE).toStrictEqual({
      pending: "هذا الإعلان قيد المراجعة ولا يظهر للزوار بعد",
      rejected: "هذا الإعلان مرفوض ولا يظهر للزوار",
      closed: "تم بيع أو تأجير هذا الإعلان فلا يظهر للزوار",
      paused: "هذا الإعلان متوقف مؤقتًا ولا يظهر للزوار",
      lapsed: "انتهت صلاحية ترخيص هذا الإعلان فتوقف عرضه — أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار ثم جدّد الإعلان.",
      ended: "انتهت مدة عرض هذا الإعلان فتوقف ظهوره — عدّله وأعد إرساله للمراجعة ليُعرض من جديد.",
      held: "هذا الإعلان لا يظهر للزوار الآن",
    });
  });
});

describe("THE PIN rides the page (23 Nov 2026, pathwalk F28: «no map on the page»; the owner: «the whole map thing has to work perfectly»)", () => {
  it("core's detail carries it as lat and lng, which the page draws; no pin, half a pin or a non-number is none", () => {
    expect(detailFromCore(core(), PLACE, null)).toMatchObject({ lat: 24.7136448, lng: 46.6752448 });
    for (const over of [{ lat: null, lng: null }, { lat: 24.7, lng: null }, { lat: null, lng: 46.6 }]) {
      expect(detailFromCore(core(over), PLACE, null), JSON.stringify(over)).toMatchObject({ lat: null, lng: null });
    }
    expect(pinOf(24.8075, 46.6355)).toEqual({ lat: 24.8075, lng: 46.6355 });
    expect(pinOf("24.8", "46.6")).toEqual({ lat: null, lng: null });
    expect(pinOf(Number.NaN, 46.6)).toEqual({ lat: null, lng: null });
    expect(pinOf(undefined, undefined)).toEqual({ lat: null, lng: null });
    // Longitude is longitude: the two are not swapped on the way (a swap puts the pin in the Arabian Sea).
    expect(pinOf(24.8075, 46.6355).lat).toBe(24.8075);
  });

  it("the owner's own page off the board keeps the pin its own read carries; one with none shows none", () => {
    const mine = { id: "x", slug: "s", status: "pending", reviewNote: "", dealStatus: "available", isActive: true, ownerVisible: true,
      postedAt: "2026-03-04T09:00:00.000Z", expiresAt: null, licenceLapsed: false, title: "t", description: "", propertyType: "villa",
      offerType: "sale", offerGroup: "sale", advertiserRole: "owner", contactPhone: null, cityId: 1, districtId: null, lat: 24.8075,
      lng: 46.6355, locationUrl: "", nationalAddress: "", area: 100, price: 1, priceNegotiable: false, adLicenseNumber: "",
      adLicenseExpiry: null, falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {}, photos: [],
      views: 0, checks: null };
    const at = (over: Record<string, unknown>) => ownPropertyDetail({ ...mine, ...over } as never, { city: "الرياض", district: null }, Date.UTC(2026, 10, 1));
    expect(at({})).toMatchObject({ lat: 24.8075, lng: 46.6355 });
    expect(at({ lat: null, lng: null })).toMatchObject({ lat: null, lng: null });
  });
});
