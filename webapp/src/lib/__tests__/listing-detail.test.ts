// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { detailFromListing, HIDDEN_NOTICE, listingDetailFromCore } from "@/lib/models/listingDetail";
import { listingFromJson, type Listing } from "@/lib/models/listing";
import { cardMetaLine, cardPriceLabel } from "@/lib/models/listingCard";
import { listingPageFromPostgres, postgresHoldsListingAddress } from "@/lib/data/listingPagePostgres";
import { listingAddressRedirect } from "@/lib/data/listingAddress";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { resetListingCatalogue, type ListingDetail } from "../../../../backend/core/src/listing-detail.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * A MARKETPLACE LISTING'S PAGE (6b): the shape both databases map into, the Postgres
 * resolution (which address is the page, which redirects, which is missing), and the
 * proxy's redirect. Core's SQL is held by backend/api's H3 tests.
 */

/** THE PAGE'S PUBLIC SURFACE, written out: editing this list changes what a listing page publishes. */
const DETAIL_KEYS = [
  // advertiserRatings: the seller's stars under their name (the owner, 14 Nov 2026: «Show the publisher's stars on the property
  // page and the goods page»; listing_page.dart's PublisherRatingLine). advertiserImageUrl: the seller's photo beside «المعلن»
  // (listing_page.dart's _sellerLine: the detail's sellerImageUrl, S-C3), "" for none and from Firestore.
  "advertKey", "advertiserImageUrl", "advertiserName", "advertiserRatings", "brand", "canonicalPath", "category", "city", "condition", "dealStatus",
  "deliveryScope", "description", "district", "hidden", "images", "minOrder", "model", "offerType", "postedAt",
  "price", "priceNegotiable", "priceText", "priceUnit", "quantity", "report", "specs", "title", "unit", "vatIncluded",
  "views",
];

const OWNER_LOGIN = "+9665XXXXLOGIN";
const listing = (over: Record<string, unknown> = {}): Listing => listingFromJson({
  ownerPhone: OWNER_LOGIN, contactPhone: "+966 5XX XXX", ownerName: "مؤسسة البناء", title: "أسمنت مقاوم",
  description: "وصف", category: "cement", offerType: "sale", offerGroup: "sale", condition: "used", brand: "اليمامة",
  model: "م1", quantity: 50, unit: "طن", minOrder: 5, price: 22, priceUnit: "perUnit", priceText: "",
  city: "الرياض", district: "العليا", deliveryAvailable: true, deliveryScope: "city", images: ["https://x/a.webp"],
  specs: { grade: "مقاوم" }, date: "2026-07-15 19:33:53.661033", status: "approved", dealStatus: "available",
  isActive: true, reviewNote: "", ...over,
}, "FsDocId0000000000001");

const coreDetail = (over: Partial<ListingDetail> = {}): ListingDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099b0001", slug: "asmant-riyadh-7h3k9q", title: "أسمنت مقاوم", description: "وصف",
  categoryKey: "cement", offerType: "sale", offerGroup: "sale", condition: "used", brand: "اليمامة", model: "م1",
  quantity: 50, minOrder: 5, unitKey: "طن", unitRaw: null, price: 22, priceText: "", priceUnit: "perUnit",
  priceNegotiable: false, vatIncluded: false, cityId: 1, regionId: 1, districtId: 7, districtRaw: "RAW-SENTINEL",
  deliveryScope: "city", deliveryAvailable: true, dealStatus: "available",
  locationUrl: "https://maps.example/LOCATION-URL-SENTINEL", specs: { grade: "مقاوم" },
  images: ["https://x/a.webp", "https://x/b.webp"], postedAt: "2026-03-04T09:00:00.000Z", views: 0,
  sellerName: "", sellerImageUrl: null,
  // The seller's ratings, the card their public profile shows (10ab24f4's server half); none yet.
  sellerRatings: {
    overall: { count: 0, avg: null }, project: { count: 0, avg: null }, property: { count: 0, avg: null }, good: { count: 0, avg: null },
  },
  ...over,
});

describe("the page's shape, from either database", () => {
  it("both mappers produce exactly the pinned keys", () => {
    expect(Object.keys(detailFromListing(listing())).sort()).toEqual(DETAIL_KEYS);
    expect(Object.keys(listingDetailFromCore(coreDetail(), { city: "الرياض", district: "العليا" })).sort()).toEqual(DETAIL_KEYS);
  });

  it("the two read one listing the same way where both can say it", () => {
    const fs = detailFromListing(listing());
    const pg = listingDetailFromCore(coreDetail(), { city: "الرياض", district: "العليا" });
    for (const k of ["title", "description", "category", "offerType", "condition", "brand", "model", "quantity", "minOrder",
      "unit", "price", "priceUnit", "city", "district", "deliveryScope", "dealStatus", "specs"] as const) {
      expect(pg[k], k).toEqual(fs[k]);
    }
    expect(cardPriceLabel(pg)).toBe("22 ريال / طن");
    expect(cardMetaLine(pg)).toBe(cardMetaLine(fs));
    expect(pg.canonicalPath).toBe("/marketplace/asmant-riyadh-7h3k9q");
    expect(fs.canonicalPath).toBe("/marketplace/FsDocId0000000000001");
  });

  it("the view count is the database's own, on either (VIEW-COUNTS: H8's counter on Postgres, the document's field on Firestore)", () => {
    expect(listingDetailFromCore(coreDetail({ views: 7 }), { city: null, district: null }).views).toBe(7);
    expect(detailFromListing(listing({ views: 4 })).views).toBe(4);
  });
  it("A POSTGRES PAGE CARRIES NO LOGIN NUMBER, NO REPORT MENU, NO HIDDEN STATE, NO MAPS LINK OR RAW DISTRICT", () => {
    const pg = listingDetailFromCore(coreDetail(), { city: "الرياض", district: null });
    // The fixture's seller has no name: no «المعلن» line (the seller named, below).
    expect([pg.report, pg.hidden, pg.advertiserName]).toEqual([null, null, null]);
    // The one key only a Postgres page carries: the listing's own id, what «مراسلة» opens by (W-14c); none on Firestore.
    expect(pg.advertKey).toBe(coreDetail().id);
    expect(detailFromListing(listing()).advertKey).toBeNull();
    expect(JSON.stringify(pg)).not.toMatch(/SENTINEL/);
    // No number from the new backend (owner, 10 Nov), even from a body that still carried one: the view has no field for it.
    const carried = listingDetailFromCore({ ...coreDetail(), contactPhone: "+966500000000" } as never, { city: "الرياض", district: null });
    expect(JSON.stringify(carried)).not.toContain("500000000");
  });

  it("a Firestore page names its advertiser as posted; a blank name is no line", () => {
    expect(detailFromListing(listing()).advertiserName).toBe("مؤسسة البناء");
    expect(detailFromListing(listing({ ownerName: "" })).advertiserName).toBeNull();
  });

  it("a Postgres page names its seller as core serves the name since S-C3 (listing_page.dart's _sellerLine); a blank one is no line", () => {
    const at = (over: Partial<ListingDetail>) => listingDetailFromCore(coreDetail(over), { city: null, district: null }).advertiserName;
    expect(at({ sellerName: "مؤسسة البناء" })).toBe("مؤسسة البناء");
    expect(at({ sellerName: "  مؤسسة البناء " })).toBe("مؤسسة البناء");
    expect(at({ sellerName: "" })).toBeNull();
    expect(at({ sellerName: "   " })).toBeNull();
    const app = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/listing_page.dart"), "utf8");
    expect(app).toContain("if (listing.ownerName.trim().isEmpty) return const SizedBox.shrink();");
    expect(app).toContain("'المعلن: ${listing.ownerName}',");
  });

  it("the seller's stars: core's sellerRatings read by tally on Postgres, none from Firestore", () => {
    const pg = listingDetailFromCore(coreDetail({
      sellerRatings: { overall: { count: 2, avg: 4.5 }, project: { count: 0, avg: null }, property: { count: 0, avg: 7 }, good: { count: 2, avg: 4.5 } },
    }), { city: null, district: null });
    expect(pg.advertiserRatings).toEqual({
      overall: { count: 2, avg: 4.5 }, project: { count: 0, avg: null }, property: { count: 0, avg: null }, good: { count: 2, avg: 4.5 },
    });
    expect(detailFromListing(listing()).advertiserRatings).toBeNull();
  });

  it("the seller's photo: core's sellerImageUrl, trimmed, \"\" for none; never from Firestore, whose page did not publish it", () => {
    const at = (sellerImageUrl: string | null) =>
      listingDetailFromCore(coreDetail({ sellerImageUrl }), { city: null, district: null }).advertiserImageUrl;
    expect(at(" https://img.example/seller.webp ")).toBe("https://img.example/seller.webp");
    expect(at(null)).toBe("");
    expect(at("  ")).toBe("");
    expect(detailFromListing(listing({ ownerImageUrl: "https://img.example/OWNER-PHOTO.webp" })).advertiserImageUrl).toBe("");
  });

  it("a page carries no number on either build — not the advertised one, not the Firestore owner's login — as the app's page shows or dials none", () => {
    // The app's listing page: «مراسلة» alone; the listing's number names the chat party on its Firestore build, and no link.
    const app = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/listing_page.dart"), "utf8");
    expect(app).toContain("the listing's number is never shown");
    expect(app).not.toMatch(/tel:|wa\.me|whatsapp:\/\//);
    const fs = detailFromListing(listing({ contactPhone: "+966500000000" }));
    expect(JSON.stringify({ ...fs, report: null })).not.toMatch(/500000000|LOGIN/);
    // The Firestore page's report menu does carry the login, as it always has: that is the one place.
    expect(fs.report).toEqual({ reportedPhone: OWNER_LOGIN, contentId: "FsDocId0000000000001" });
  });

  it("delivery: a Postgres «none» prints no delivery line, as a consistent Firestore listing did", () => {
    expect(listingDetailFromCore(coreDetail({ deliveryScope: "none", deliveryAvailable: false }), { city: null, district: null }).deliveryScope).toBeNull();
    expect(detailFromListing(listing({ deliveryAvailable: false, deliveryScope: "none" })).deliveryScope).toBeNull();
    expect(listingDetailFromCore(coreDetail({ deliveryScope: "kingdom" }), { city: null, district: null }).deliveryScope).toBe("kingdom");
  });

  it("a hidden Firestore listing says why, in the seller's label's order: the review, the sale, the run, then the pause", () => {
    expect(detailFromListing(listing()).hidden).toBeNull();
    expect(detailFromListing(listing({ status: "pending" })).hidden).toEqual({ status: "pending", reviewNote: "" });
    expect(detailFromListing(listing({ status: "rejected", reviewNote: "صور غير واضحة" })).hidden)
      .toEqual({ status: "rejected", reviewNote: "صور غير واضحة" });
    const ended = { expiresAt: "2020-01-01 00:00:00.000" };
    for (const [over, want] of [
      [{ isActive: false }, "paused"],
      [{ dealStatus: "sold" }, "sold"],
      [ended, "ended"],
      [{ expiresAt: "2020-01-01T00:00:00.000Z" }, "ended"],
      // The run before the pause: the worker's sweep switches an ended listing off, and «إعادة التشغيل» cannot cure it.
      [{ ...ended, isActive: false }, "ended"],
      [{ expiresAt: "not a date", isActive: false }, "paused"],
      [{ ...ended, dealStatus: "sold", isActive: false }, "sold"],
      [{ ...ended, status: "pending" }, "pending"],
      [{ ...ended, status: "rejected" }, "rejected"],
    ] as const) {
      expect(detailFromListing(listing(over)).hidden?.status, JSON.stringify(over)).toBe(want);
    }
  });

  it("each reason's sentence, written out", () => {
    expect(HIDDEN_NOTICE).toStrictEqual({
      notMoved: "هذا الإعلان منشور ولم يُنقل إلى اللوحة الجديدة بعد، فلا يظهر للزوار حتى يُنقل",
      rejected: "هذا الإعلان مرفوض ولا يظهر للزوار",
      pending: "هذا الإعلان قيد المراجعة ولا يظهر للزوار بعد",
      sold: "تم بيع هذا الإعلان فلا يظهر للزوار",
      paused: "هذا الإعلان متوقف مؤقتاً ولا يظهر للزوار",
      // No day count, by the owner's answer (1 Nov 2026): the moderator picks the next run's length.
      ended: "انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله وأعد إرساله ليُعرض من جديد.",
      held: "هذا الإعلان لا يظهر للزوار الآن",
    });
  });

  it("the page's banner says the reason's sentence and nothing of its own", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app", "marketplace", "[slug]", "page.tsx"), "utf8");
    expect(page).toContain('<p className="font-semibold">{HIDDEN_NOTICE[l.hidden.status]}</p>');
    expect(page).not.toContain("موقوف");
  });

  it("absence is null on a Postgres page: no quantity, no minimum, no model, no date", () => {
    const pg = listingDetailFromCore(coreDetail({ quantity: null, minOrder: null, model: null, postedAt: "" }), { city: null, district: null });
    expect([pg.quantity, pg.minOrder, pg.model, pg.postedAt]).toEqual([null, null, null, null]);
    // Core already reads a zero minimum as unstated; the page does not rely on that alone.
    expect(listingDetailFromCore(coreDetail({ minOrder: 0 }), { city: null, district: null }).minOrder).toBeNull();
  });
});

// ---------------------------------------------------------------------------

const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }],
  districts: [{ id: 7, cityId: 1, name: "العليا" }],
};
const places = makePlaces(async () => CAT);
const ID = "01890a5d-ac96-774b-bcce-b302099b0001";
const SLUG = "أسمنت-الرياض-7h3k9q";

const detailRow = {
  id: ID, slug: SLUG, title: "أسمنت مقاوم", description: "وصف", category_key: "cement", offer_type: "sale",
  offer_group: "sale", condition: "used", brand: null, model: null, quantity: "50", min_order: "0", unit_key: "طن",
  unit_raw: null, price: "22.00", price_text: "", price_unit: "perUnit", price_negotiable: false, vat_included: false,
  city_id: 1, region_id: 1, district_id: 7, district_raw: null, delivery_scope: "city", delivery_available: true,
  deal_status: "available", contact_phone: "+966500000000", location_url: "",
  specs: { grade: "مقاوم", SECRET: "SPEC-SENTINEL" }, posted_at: new Date("2026-03-04T09:00:00Z"),
  images: ["https://x/a.webp"],
};

/** Answers core's statements by what they ask; `live` says whether the view shows the listing. */
function fakeDb(opts: { live?: boolean; legacy?: string | null; slugShaped?: string; failWith?: Error; bodyGone?: boolean } = {}) {
  const live = opts.live ?? true;
  const asked: string[] = [];
  return {
    asked,
    db: {
      query: async (sql: string, params: readonly unknown[] = []) => {
        asked.push(sql);
        if (opts.failWith) throw opts.failWith;
        if (/FROM spec_fields/.test(sql)) return { rows: [{ owner_key: "cement", key: "grade", kind: "text", options: [], min_value: null, max_value: null }] };
        if (/FROM listing_types/.test(sql)) return { rows: [{ key: "cement", group_key: "binders" }] };
        if (/FROM listing_groups/.test(sql)) return { rows: [{ key: "binders", family_key: "materials" }] };
        if (/array_agg/.test(sql)) return { rows: live && !opts.bodyGone && params[0] === ID ? [detailRow] : [] };
        if (/IS NOT NULL AS held/.test(sql)) return { rows: [{ held: opts.legacy !== undefined && opts.legacy !== null }] };
        if (/slug_resolve/.test(sql)) return { rows: [{ id: opts.legacy ?? null }] };
        if (/WHERE id = \$1::uuid/.test(sql)) return { rows: live && params[0] === ID ? [{ id: ID, slug: SLUG }] : [] };
        if (/WHERE slug = \$1/.test(sql)) {
          const shaped = opts.slugShaped ?? SLUG;
          return { rows: live && params[0] === shaped ? [{ id: ID, slug: shaped }] : [] };
        }
        throw new Error(`unexpected statement: ${sql}`);
      },
    },
  };
}

describe("a listing page from Postgres", () => {
  beforeEach(() => resetListingCatalogue());

  it("the slug is the page, with catalogue-filtered specs and names from the catalogue", async () => {
    const r = await listingPageFromPostgres(fakeDb().db, places, SLUG);
    expect(r.kind).toBe("page");
    if (r.kind !== "page") return;
    expect(r.view.specs).toEqual({ grade: "مقاوم" });
    expect([r.view.city, r.view.district]).toEqual(["الرياض", "العليا"]);
    expect(r.view.minOrder).toBeNull();
    expect(JSON.stringify(r.view)).not.toContain("SENTINEL");
  });

  it("a uuid, a Firestore id and an old {phone}__{date} address redirect to the slug: for now from the id, for good from an old one", async () => {
    const encoded = `/marketplace/${encodeURIComponent(SLUG)}`;
    // The id is the seller's own page once the listing leaves the board (PILL-SIBLINGS, rev11's F2).
    expect(await listingPageFromPostgres(fakeDb().db, places, ID)).toEqual({ kind: "redirect", to: encoded, permanent: false });
    for (const legacy of ["FsDocId0000000000001", "+9665XXXXXXXX__2025-03-02 10:00:00.000000"]) {
      expect(await listingPageFromPostgres(fakeDb({ legacy: ID }).db, places, legacy)).toEqual({ kind: "redirect", to: encoded, permanent: true });
    }
  });

  it("a listing that stops being live between the address and the body is missing, not a 500", async () => {
    expect(await listingPageFromPostgres(fakeDb({ bodyGone: true }).db, places, SLUG)).toEqual({ kind: "missing" });
  });

  it("postgresHoldsListingAddress: a legacy address with a row is held, an unknown one is not", async () => {
    expect(await postgresHoldsListingAddress(fakeDb({ legacy: ID, live: false }).db, " FsDocId0000000000001 ")).toBe(true);
    expect(await postgresHoldsListingAddress(fakeDb({ legacy: null }).db, "FsDocId0000000000001")).toBe(false);
  });

  it("an address whose listing is not live, or nobody's, or blank, is missing", async () => {
    expect(await listingPageFromPostgres(fakeDb({ live: false }).db, places, SLUG)).toEqual({ kind: "missing" });
    expect(await listingPageFromPostgres(fakeDb({ legacy: ID, live: false }).db, places, "FsDocId0000000000001")).toEqual({ kind: "missing" });
    expect(await listingPageFromPostgres(fakeDb().db, places, "nobody")).toEqual({ kind: "missing" });
    const blank = fakeDb();
    expect(await listingPageFromPostgres(blank.db, places, "   ")).toEqual({ kind: "missing" });
    expect(blank.asked).toHaveLength(0);
  });
});

describe("the proxy's redirect for a marketplace address that is not its slug", () => {
  const reader = (f: ReturnType<typeof fakeDb>) => async () => f.db;
  const to = `/marketplace/${encodeURIComponent(SLUG)}`;

  it("a uuid, a 20-character Firestore id and a {phone}__{date} address redirect in one hop: for now from the id, for good from an old one", async () => {
    expect(await listingAddressRedirect(reader(fakeDb()), ID)).toEqual({ to, permanent: false });
    expect(await listingAddressRedirect(reader(fakeDb({ legacy: ID })), "abcdef0123456789abcd")).toEqual({ to, permanent: true });
    expect(await listingAddressRedirect(reader(fakeDb({ legacy: ID })), encodeURIComponent("+9665XXXXXXXX__2025-03-02 10:00:00.000000")))
      .toEqual({ to, permanent: true });
  });

  it("an ordinary slug, a 21-character id and a leading '__' cost no query", async () => {
    for (const address of [encodeURIComponent(SLUG), "abcdef0123456789abcde", "__2025-03-02"]) {
      const f = fakeDb();
      expect(await listingAddressRedirect(reader(f), address)).toBeNull();
      expect(f.asked, address).toHaveLength(0);
    }
  });

  it("A SLUG THAT LOOKS LIKE AN ID IS THE PAGE ITSELF; a listing that is not live gets no redirect", async () => {
    expect(await listingAddressRedirect(reader(fakeDb({ slugShaped: "abcdef0123456789abcd" })), "abcdef0123456789abcd")).toBeNull();
    expect(await listingAddressRedirect(reader(fakeDb({ live: false })), ID)).toBeNull();
    expect(await listingAddressRedirect(reader(fakeDb({ legacy: null })), "abcdef0123456789abcd")).toBeNull();
  });

  it("A DATABASE THAT IS DOWN IS NO REDIRECT, NEVER A 500; a malformed escape is left to the page", async () => {
    expect(await listingAddressRedirect(async () => { throw new Error("no database"); }, ID)).toBeNull();
    expect(await listingAddressRedirect(reader(fakeDb({ failWith: new Error("ECONNREFUSED") })), ID)).toBeNull();
    expect(await listingAddressRedirect(reader(fakeDb()), "%E0%A4%A")).toBeNull();
  });
});

