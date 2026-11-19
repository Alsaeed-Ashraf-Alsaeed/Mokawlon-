// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { adCardFromCore, adCardFromMine, adPriceOf, cardFromAd, kindLabelOf, NO_PUBLISHER } from "@/lib/models/adCard";
import { adDetailFromCore, detailFromAd, ownAdDetail } from "@/lib/models/adDetail";
import { adFromJson } from "@/lib/models/sponsoredAd";
import { userFromJson } from "@/lib/models/user";
import { adPageFromPostgres, adStripFromPostgres } from "@/lib/data/adSurfacesPostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import type { AdCard as CoreCard, AdDetail as CoreDetail } from "../../../../backend/core/src/ads.ts";
import type { MyAd } from "../../../../backend/core/src/ad-write.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/** The app's SponsoredAdKind.label (sponsored_ad_model.dart), the chip on the card and at the head of the page, read from
 *  the Dart: every expected kind below is the app's word, never the site's. */
const KIND_DART = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/models/sponsored_ad_model.dart"), "utf8");
const KIND_GETTER = KIND_DART.match(/String get label \{([\s\S]*?)\n  \}/)?.[1] ?? "";
const KIND = {
  offering: KIND_GETTER.match(/offering:\s*return '([^']+)';/)?.[1] ?? "<no offering label in the Dart>",
  seeking: KIND_GETTER.match(/seeking:\s*return '([^']+)';/)?.[1] ?? "<no seeking label in the Dart>",
};

/** THE AD CARD'S AND PAGE'S PUBLIC SURFACES (9a, 9b), written out: editing either changes what is published. */
const CARD_KEYS = ["coverImage", "href", "kindLabel", "place", "postedAt", "price", "publisher", "title", "trades"];
const DETAIL_KEYS = [
  "advertKey", "canonicalPath", "contactPhone", "details", "images", "kindLabel", "place", "postedAt", "price",
  "publisher", "reportKey", "title", "trades",
];

// Declared in backend/etl/fixtures/known-numbers.txt.
const LOGIN = "+966552170013";
const CONTACT = "+966552170014";

const fsAd = (over: Record<string, unknown> = {}) => adFromJson({
  title: "خصم على العزل", details: "تفاصيل", kind: "offering", publisherPhone: LOGIN,
  publisherName: "مؤسسة العزل", contactPhone: CONTACT, location: "الرياض", services: ["عزل", "دهان", "سباك"],
  price: "٥٠٠ ريال", images: ["https://x/a.webp", "https://x/b.webp"], date: "2026-09-01 10:00:00.000",
  status: "approved", isActive: true, ...over,
}, "Fs1dAbCdEfGhIjKlMnOp");

const coreCard = (over: Partial<CoreCard> = {}): CoreCard => ({
  id: "01890a5d-ac96-774b-bcce-b302099e0001", slug: "khasm-al-azl-7h3k", title: "خصم على العزل",
  details: "تفاصيل", kind: "seeking", cityId: 1, regionId: 1, districtId: 10, districtRaw: "TYPED-DISTRICT",
  price: 500, priceText: "٥٠٠ ريال", postedAt: "2026-09-01T07:00:00.000Z", expiresAt: null,
  coverImage: "https://x/a.webp", tradeIds: [7, 9, 3], ...over,
});
// The publisher's own (I8): what a card must not carry is all here — the details, the review note, the run's end, whether
// the owner shows it, the number on the advert.
const myAd = (over: Partial<MyAd> = {}): MyAd => ({
  id: "01890a5d-ac96-774b-bcce-b302099e0002", slug: "khasm-al-azl-8j4m", title: "خصم على العزل", details: "تفاصيل",
  kind: "offering", priceText: "٥٠٠ ريال", price: 500, status: "rejected", reviewNote: "الصورة غير واضحة", isActive: true,
  ownerVisible: false, cityId: 1, tradeIds: [7], photos: [{ uploadId: null, url: "https://x/a.webp" }],
  postedAt: "2026-09-01T07:00:00.000Z", expiresAt: "2026-10-01T07:00:00.000Z", contactPhone: CONTACT, views: 0, takenDown: false, ...over,
});
const coreDetail = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  ...coreCard(), locationUrl: "https://maps.app.goo.gl/AD-MAPS", images: ["https://x/a.webp"], ...over,
});

describe("the ad card and page carry exactly their pinned keys, on both databases", () => {
  it("a card", () => {
    expect(Object.keys(cardFromAd(fsAd())).sort()).toEqual(CARD_KEYS);
    expect(Object.keys(adCardFromCore(coreCard(), { trades: [], place: null })).sort()).toEqual(CARD_KEYS);
    expect(Object.keys(adCardFromMine(myAd(), { trades: [], place: null })).sort()).toEqual(CARD_KEYS);
  });
  it("a page", () => {
    expect(Object.keys(detailFromAd(fsAd(), null)).sort()).toEqual(DETAIL_KEYS);
    expect(Object.keys(adDetailFromCore(coreDetail(), { trades: [], place: null })).sort()).toEqual(DETAIL_KEYS);
  });
});

describe("a Firestore advert says what the live card and page said", () => {
  it("the card: its id address, the publisher's name, the typed place, two trades", () => {
    const c = cardFromAd(fsAd());
    expect(c).toMatchObject({
      href: "/ads/Fs1dAbCdEfGhIjKlMnOp", publisher: "مؤسسة العزل", kindLabel: KIND.offering,
      price: "٥٠٠ ريال", place: "الرياض", trades: ["عزل", "دهان"], coverImage: "https://x/a.webp",
    });
    expect(cardFromAd(fsAd({ publisherName: "" })).publisher).toBe(NO_PUBLISHER);
    // The card never carried a number, on the live path either.
    expect(JSON.stringify(c)).not.toMatch(/552170013|552170014/);
  });

  it("the page: the publisher card and the report key, as the live page had them", () => {
    const pub = userFromJson({ name: "", imageUrl: "", wasCustomer: false }, LOGIN);
    const v = detailFromAd(fsAd(), pub);
    expect(v.publisher).toEqual({ name: "مؤسسة العزل", imageUrl: "", href: `/contractor/${encodeURIComponent(LOGIN)}` });
    expect(v.reportKey).toEqual({ publisherPhone: LOGIN, adId: "Fs1dAbCdEfGhIjKlMnOp" });
    expect(v.contactPhone).toBe(CONTACT);
  });
});

describe("a Postgres advert carries no publisher and no number, on its page", () => {
  it("the card: the slug, «أحد المستخدمين», the kind, the catalogue place, two trades, no number", () => {
    const c = adCardFromCore(coreCard(), { trades: ["عزل", "دهان", "سباك"], place: "الرياض" });
    expect(c).toMatchObject({
      href: "/ads/khasm-al-azl-7h3k", publisher: NO_PUBLISHER, kindLabel: KIND.seeking,
      price: "٥٠٠ ريال", place: "الرياض", trades: ["عزل", "دهان"],
    });
    expect(c.postedAt?.toISOString()).toBe("2026-09-01T07:00:00.000Z");
    expect(JSON.stringify(c)).not.toMatch(/552170013|552170014|TYPED-DISTRICT/);
    expect(adCardFromCore(coreCard({ slug: null }), { trades: [], place: null }).href)
      .toBe("/ads/01890a5d-ac96-774b-bcce-b302099e0001");
  });

  it("the page: NO number (owner, 10 Nov: contact through the app only), no publisher, no report key, no maps link, no typed district", () => {
    // Core's I2 sends no number, so the page's is empty and the call and WhatsApp buttons are never drawn on this backend;
    // a core row that DID carry one (a stale server, a regression) is not copied either.
    const v = adDetailFromCore({ ...coreDetail(), contactPhone: CONTACT } as never, { trades: ["عزل"], place: "الرياض · العليا" });
    expect([v.contactPhone, v.publisher, v.reportKey]).toEqual(["", null, null]);
    // The advert's id, what its owner-only read is asked by (PRE-2); a Firestore page has none.
    expect([v.advertKey, detailFromAd(fsAd(), null).advertKey]).toEqual([coreDetail().id, null]);
    expect(JSON.stringify(v)).not.toMatch(/552170013|552170014|AD-MAPS|TYPED-DISTRICT/);
  });

  it("the price is the advertiser's words, then the number, then none; any kind but seeking is an offer", () => {
    expect(adPriceOf(500, "٥٠٠ ريال")).toBe("٥٠٠ ريال");
    expect(adPriceOf(12500, "  ")).toBe("12,500");
    expect([adPriceOf(null, ""), adPriceOf(0, "")]).toEqual([null, null]);
    expect([kindLabelOf("seeking"), kindLabelOf("offering"), kindLabelOf(null), kindLabelOf("other")])
      .toEqual([KIND.seeking, KIND.offering, KIND.offering, KIND.offering]);
  });
});

describe("the kind's chip is the app's SponsoredAdKind.label, on every surface that draws it", () => {
  it("the Dart's two words, and neither is the site's old first-person pair (the form's words are formLabel's)", () => {
    expect(KIND.offering).not.toMatch(/^</);
    expect(KIND.seeking).not.toMatch(/^</);
    expect([KIND.offering, KIND.seeking]).not.toContain("أقدّم خدمة");
    expect([KIND.offering, KIND.seeking]).not.toContain("أبحث عن خدمة");
  });

  it("the board's and the home's card, «إعلاناتي»'s card, the public page, the owner's own page, a Firestore card", () => {
    const names = { trades: [], place: null };
    for (const kind of ["offering", "seeking"] as const) {
      expect(adCardFromCore(coreCard({ kind }), names).kindLabel, `core card ${kind}`).toBe(KIND[kind]);
      expect(adCardFromMine(myAd({ kind }), names).kindLabel, `my card ${kind}`).toBe(KIND[kind]);
      expect(adDetailFromCore(coreDetail({ kind }), names).kindLabel, `page ${kind}`).toBe(KIND[kind]);
      expect(ownAdDetail(myAd({ kind }), names).kindLabel, `own page ${kind}`).toBe(KIND[kind]);
      expect(cardFromAd(fsAd({ kind })).kindLabel, `firestore card ${kind}`).toBe(KIND[kind]);
      expect(detailFromAd(fsAd({ kind }), null).kindLabel, `firestore page ${kind}`).toBe(KIND[kind]);
    }
  });
});

describe("the ad surfaces from Postgres", () => {
  const CAT: PlaceCatalogue = {
    regions: [{ id: 1, name: "الرياض" }],
    cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }],
    districts: [{ id: 10, name: "العليا", cityId: 1 }],
  } as PlaceCatalogue;
  const places = makePlaces(async () => CAT);
  const trades = makeTrades(async () => [{ id: 7, label: "عزل" }, { id: 9, label: "دهان" }, { id: 3, label: "سباك" }]);

  it("the strip names the city alone, and the page the city and district — never the typed one", async () => {
    const row = { id: coreCard().id, slug: "khasm-al-azl-7h3k", title: "t", details: "", kind: "offering",
      city_id: 1, region_id: 1, district_id: 10, district_raw: "TYPED-DISTRICT", price: 500, price_text: "",
      posted_at: "2026-09-01T07:00:00.000Z", expires_at: null, cover_image: null, trade_ids: [7, 9] };
    const strip = await adStripFromPostgres({ query: async () => ({ rows: [row] }) }, places, trades, 4);
    expect(strip[0]).toMatchObject({ place: "الرياض", trades: ["عزل", "دهان"], price: "500" });
    const db = { query: async (sql: string) => ({
      rows: /WHERE slug = \$1/.test(sql) ? [{ id: row.id, slug: row.slug }]
        : /a\.location_url/.test(sql) ? [{ ...row, contact_phone: CONTACT, location_url: "", images: [] }] : [],
    }) };
    const page = await adPageFromPostgres(db, places, trades, "khasm-al-azl-7h3k");
    expect(page.kind === "page" && page.view.place).toBe("الرياض · العليا");
    // The canonical is the SLUG, never the uuid the row also has (mokawlon-47, 9 audit).
    expect(page.kind === "page" && page.view.canonicalPath).toBe("/ads/khasm-al-azl-7h3k");
    // A district the catalogue does not know, only TYPED: the page names the city alone.
    const typedOnly = { query: async (sql: string) => ({
      rows: /WHERE slug = \$1/.test(sql) ? [{ id: row.id, slug: row.slug }]
        : /a\.location_url/.test(sql)
          ? [{ ...row, district_id: null, contact_phone: CONTACT, location_url: "", images: [] }] : [],
    }) };
    const typed = await adPageFromPostgres(typedOnly, places, trades, "khasm-al-azl-7h3k");
    expect(typed.kind === "page" && typed.view.place).toBe("الرياض");
  });

  it("an old Firestore address redirects to the slug; an address nobody holds is missing", async () => {
    let asked = 0;
    const db = { query: async (sql: string) => {
      if (/slug_resolve/.test(sql)) return { rows: [{ id: coreCard().id }] };
      if (/WHERE id = \$1::uuid/.test(sql)) return { rows: [{ id: coreCard().id, slug: "khasm-al-azl-7h3k" }] };
      asked++;
      return { rows: [] };
    } };
    expect(await adPageFromPostgres(db, places, trades, "Fs1dAbCdEfGhIjKlMnOp"))
      .toEqual({ kind: "redirect", to: "/ads/khasm-al-azl-7h3k" });
    // THE UUID TOO, not only the legacy address: a uuid rendered in place of a redirect
    // survived every unit test (mokawlon-47, 9 audit).
    expect(await adPageFromPostgres(db, places, trades, coreCard().id))
      .toEqual({ kind: "redirect", to: "/ads/khasm-al-azl-7h3k" });
    expect(asked).toBe(1);
    const none = { query: async (sql: string) => ({ rows: /slug_resolve/.test(sql) ? [{ id: null }] : [] }) };
    expect(await adPageFromPostgres(none, places, trades, "nothing")).toEqual({ kind: "missing" });
    expect(await adPageFromPostgres(none, places, trades, "  ")).toEqual({ kind: "missing" });
  });
});
