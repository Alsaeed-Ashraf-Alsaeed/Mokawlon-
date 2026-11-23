// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  briefOf, detailFromRequest, metaDescription, pageActions, requestDetailFromCore, type RequestDetailView,
} from "@/lib/models/requestDetail";
import { askedServiceFromJson, requestTitle, type AskedServiceModel } from "@/lib/models/askedService";
import { requestPageFromPostgres } from "@/lib/data/requestPagePostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import { resetSpecCatalogue } from "../../../../backend/core/src/property-detail.ts";
import type { RequestDetail as CoreDetail } from "../../../../backend/core/src/request-detail.ts";
import type { PlaceCatalogue } from "../../../../backend/core/src/places.ts";

/**
 * A REQUEST'S PAGE (7b): the shape both databases map into, which widgets a view can
 * support, and the Postgres resolution. Core's SQL is held by backend/api's D2 tests.
 */
// `budgetMin` and `budgetMax` are the page's own price line as numbers, for the offer sheet (4c4af9409): `budget` and `face.price`
// already say both bounds in words to every visitor, so nothing is added to what the page tells.
const DETAIL_KEYS = [
  "applicationsCount", "brief", "budget", "budgetMax", "budgetMin", "canonicalPath", "city", "customerName", "details", "face",
  "inspirationPhotos", "isUrgent", "place", "postedAt", "poster", "posterRating", "posterReviews", "quoteKey", "readiness", "sitePhotos", "status",
  "title", "trades", "views", "writeKey",
];

const PHONE = "+9665XXXXXXXX";
const DATE = "2026-07-15 19:33:53.661033";
const request = (over: Record<string, unknown> = {}): AskedServiceModel => askedServiceFromJson({
  customerPhone: PHONE, customerName: "أبو محمد", customerImageUrl: "https://x/CUSTOMER.webp",
  serviceDetails: "ترميم دورة مياه", location: "الرياض", status: "open", reviewNote: "REVIEW-SENTINEL",
  applicationsCount: 2, views: 11, services: ["سباك"], budgetMin: 5000, budgetMax: 9000,
  images: ["https://x/a.webp"], inspirationImages: ["https://x/b.webp"], isUrgent: false,
  locationUrl: "https://maps.app.goo.gl/LOCATION-SENTINEL", projectType: "", contractScope: "",
  specs: {}, date: DATE, ...over,
}, { customerPhone: PHONE, id: DATE });

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const CANCELLED_AT = "2026-11-09T08:30:00.000Z";
const SITE_LOCATION = { lat: 24.713612, lng: 46.675311, url: "https://maps.app.goo.gl/SITE-LOCATION-SENTINEL" };
const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099c0001", slug: "sabaka-riyadh-7h3k9q", details: "ترميم دورة مياه",
  cityId: 1, regionId: 1, districtId: null, projectTypeKey: null, contractScope: null,
  budgetMin: 5000, budgetMax: 9000, isUrgent: false, status: "open", applicationsCount: 2, views: 11,
  publishedAt: "2026-03-04T09:00:00.000Z", specs: {}, trades: [7],
  sitePhotos: ["https://x/a.webp"], inspirationPhotos: ["https://x/b.webp"], posterFirstName: "سارة", posterImageUrl: null,
  // W-8g: D2 says whether the caller blocked the customer. Set, so the pinned keys below show the page never carries
  // it: the site reads D2 as nobody, and a key the mapper copied would reach the page's HTML.
  customerBlockedByCaller: true, posterRating: { average: 4.25, count: 2 },
  // 0390: D2 tells a PARTY when the customer cancelled the project. Set, like the block above, so the pins show the page never
  // carries it: the site reads D2 as nobody, and a value the mapper copied would reach the page's HTML.
  cancelledAt: CANCELLED_AT,
  // bf93571e: D2 tells the contractor whose offer was accepted the site's pin and maps link («only after the offer
  // accepted», the owner, 16 Nov 2026). Set, like the two above, so the pins show the page never carries it.
  siteLocation: SITE_LOCATION,
  posterReviews: { items: [], nextCursor: null }, ...over,
});
const names = { trades: ["سباك"], city: "الرياض" };

describe("the page's shape, from either database", () => {
  it("both mappers produce exactly the pinned keys", () => {
    expect(Object.keys(detailFromRequest(request())).sort()).toEqual(DETAIL_KEYS);
    expect(Object.keys(requestDetailFromCore(core(), names)).sort()).toEqual(DETAIL_KEYS);
  });

  it("a cancel time D2 told a party never reaches the page: not under its key, not under another (by value)", () => {
    const html = JSON.stringify(requestDetailFromCore(core(), names));
    expect(html).not.toContain(CANCELLED_AT);
    expect(html).not.toContain(CANCELLED_AT.slice(0, 19));
    expect(html).not.toMatch(/cancel/i);
  });

  it("the project's location D2 told the hired contractor never reaches the page: not under a key, not by value (bf93571e)", () => {
    const view = requestDetailFromCore(core(), names);
    const html = JSON.stringify(view);
    for (const told of [SITE_LOCATION.url, "SITE-LOCATION-SENTINEL", String(SITE_LOCATION.lat), String(SITE_LOCATION.lng)]) {
      expect(html, told).not.toContain(told);
    }
    expect(Object.keys(view).filter((k) => /location|lat|lng|map|pin/i.test(k))).toEqual([]);
    // The page is one cached page for everybody, read as nobody: the app's card goes to the hired contractor alone.
    expect(repo("mobile-app/lib/data/api/requests_api.dart")).toContain("if (a['siteLocation'] is Map) ...<String, dynamic>{");
  });

  it("the two read one request the same way where both can say it", () => {
    const fs = detailFromRequest(request());
    const pg = requestDetailFromCore(core(), names);
    for (const k of ["title", "details", "place", "city", "budget", "isUrgent", "applicationsCount",
      "views", "trades", "sitePhotos", "inspirationPhotos", "status"] as const) {
      expect(pg[k], k).toEqual(fs[k]);
    }
    expect(fs.title).toBe(requestTitle(request()));
    expect(pg.canonicalPath).toBe("/requests/sabaka-riyadh-7h3k9q");
    expect(fs.canonicalPath).toBe(`/requests/${encodeURIComponent(DATE)}`);
  });

  it("a Postgres page's readiness is the app's card's, scored on D2's answers; the place only where D2 sends one", () => {
    // The app scores the D2 row its page holds (full_asked_service_page.dart `RequestCompleteness.of(widget.askedService)`).
    expect(repo("mobile-app/lib/ui/pages/full_asked_service_page.dart")).toContain("RequestCompleteness.of(widget.askedService)");
    // A photo (18), a budget (12), a trade (8): 38, «مختصر» — read as nobody, D2 sends no place.
    expect(requestDetailFromCore(core({ siteLocation: null }), names).readiness).toBe("thin");
    // D2's pin, to the contractor with a live hire: the ten points, 48, «مفصّل»; its link alone does the same.
    expect(requestDetailFromCore(core(), names).readiness).toBe("detailed");
    expect(requestDetailFromCore(core({ siteLocation: { lat: null, lng: null, url: "https://maps.app.goo.gl/x" } }), names).readiness)
      .toBe("detailed");
    // The pin alone, with no link, as the form has asked since 10 Nov 2026.
    expect(requestDetailFromCore(core({ siteLocation: { lat: 24.7, lng: 46.6, url: "" } }), names).readiness).toBe("detailed");
    // One coordinate is not a place.
    expect(requestDetailFromCore(core({ siteLocation: { lat: 24.7, lng: null, url: "" } }), names).readiness).toBe("thin");
    // Fifteen words (7) make it 45, «مفصّل»; without the budget (12) or the trade (8) it falls back — the score reads core's
    // own fields.
    const words = Array(15).fill("كلمة").join(" ");
    expect(requestDetailFromCore(core({ siteLocation: null, details: words }), names).readiness).toBe("detailed");
    expect(requestDetailFromCore(core({ siteLocation: null, details: words, budgetMin: null, budgetMax: null }), names).readiness)
      .toBe("thin");
    expect(requestDetailFromCore(core({ siteLocation: null, details: words }), { trades: [], city: null }).readiness).toBe("thin");
    expect(requestDetailFromCore(core({ siteLocation: null, details: words, sitePhotos: [] }), names).readiness).toBe("thin");
    // The same answers as a Firestore document score the same bucket.
    const same = detailFromRequest(request({ locationUrl: "", services: ["سباك"], images: ["https://x/a.webp"] }));
    expect(same.readiness).toBe(requestDetailFromCore(core({ siteLocation: null }), names).readiness);
  });

  it("A POSTGRES PAGE CARRIES NO WRITE KEY, NO CUSTOMER NAME, NO MAPS LINK, NO REVIEW NOTE", () => {
    const pg = requestDetailFromCore(core(), names);
    expect([pg.writeKey, pg.customerName]).toEqual([null, null]);
    // The project's id in one field alone (W-2s): what the offer form files against on the new backend — the id the
    // board's API answers to anybody, and the address the page redirects from. Nowhere else in the view.
    expect(pg.quoteKey).toBe("01890a5d-ac96-774b-bcce-b302099c0001");
    expect(JSON.stringify({ ...pg, quoteKey: null })).not.toMatch(/SENTINEL|\+9665|01890a5d/);
    // And the Firestore page still carries the key, which is what the widgets need — and no id.
    expect(detailFromRequest(request()).writeKey).toEqual({ customerPhone: PHONE, date: DATE });
    expect(detailFromRequest(request()).quoteKey).toBeNull();
  });

  it("THE WIDGETS STAND OR FALL WITH THE WRITE KEY, and an offer needs an open request", () => {
    const fs = detailFromRequest(request());
    expect(pageActions(fs, "firebase")).toEqual({ countView: true, save: true, offer: true, report: true });
    expect(pageActions(detailFromRequest(request({ status: "closed" })), "firebase"))
      .toEqual({ countView: true, save: true, offer: false, report: true });
    expect(pageActions(requestDetailFromCore(core(), names), "firebase"))
      .toEqual({ countView: false, save: false, offer: false, report: false });
  });

  it("IN A BUILD FOR THE NEW BACKEND THE OFFER, THE SAVE AND THE VIEW COUNTER STAND WITH THE PROJECT'S ID, the offer on an open request alone (W-2s, W-2u, W-2x)", () => {
    expect(pageActions(requestDetailFromCore(core(), names), "api"))
      .toEqual({ countView: true, save: true, offer: true, report: false });
    for (const status of ["closed", "inProgress", "completed"] as const) {
      expect(pageActions(requestDetailFromCore(core({ status }), names), "api"), status)
        .toEqual({ countView: true, save: true, offer: false, report: false });
    }
    // A Firestore page has no id to count, file against or save by there; its report menu is another batch's.
    expect(pageActions(detailFromRequest(request()), "api"))
      .toEqual({ countView: false, save: false, offer: false, report: true });
  });

  it("THE BRIEF IS THE CATALOGUE'S READING, never a walk of the stored answers", () => {
    // `landArea` is a real field of the real type `structure`; `ghost` is declared by none.
    const specs = { landArea: 400, hasDrawings: true, blank: "  ", ghost: "GHOST-SENTINEL" };
    const brief = briefOf("structure", "supplyAndInstall", specs);
    expect(brief, "the catalogue no longer has `structure`, so this test reads nothing").not.toBeNull();
    const printed = JSON.stringify(brief);
    // The control: a declared answer IS rendered, with its unit.
    expect(printed).toContain("400 م²");
    // And a key no catalogue field declares is not a fact about this request.
    expect(printed).not.toContain("GHOST-SENTINEL");
    expect(printed).not.toContain("ghost");
    expect(brief!.sections.every((s) => s.rows.length > 0)).toBe(true);
    expect(brief!.typeLabel).toBe("بناء عظم");
    // Both databases read it the same way: it is one function over the same three values.
    expect(briefOf("structure", "supplyAndInstall", specs)).toEqual(brief);
    // A request with no project type has no brief at all — the whole back catalogue.
    expect(briefOf(null, null, specs)).toBeNull();
    expect(briefOf("no-such-type", null, specs)).toBeNull();
  });

  it("THE POSTER'S FIRST NAME (0318) is on a Postgres page; none is null, and a Firestore page carries none", () => {
    expect(requestDetailFromCore(core(), names).poster).toBe("سارة");
    expect(requestDetailFromCore(core({ posterFirstName: "" }), names).poster).toBeNull();
    expect(detailFromRequest(request()).poster).toBeNull();
  });

  it("A POSTGRES PAGE SAYS THE STATE ITS ROW HOLDS (0317), and never a state the view must not", () => {
    // `request_shown` holds these four, and the page says each as itself.
    for (const status of ["open", "closed", "inProgress", "completed"]) {
      expect(requestDetailFromCore(core({ status }), names).status, status).toBe(status);
    }
    // A state the view must never hold, or one this site does not know, reads as closed —
    // never as itself, never as open: a page echoing the column raw would report whatever a
    // widened view let through. The card is pinned the same way (7a).
    for (const status of ["pending", "rejected", "archived", ""]) {
      expect(requestDetailFromCore(core({ status }), names).status, status).toBe("closed");
    }
  });

  it("THE BRIEF IS PUBLIC (0316): the page carries it as the database gave it, and with no trades it is the title", () => {
    // Until 0316 a Postgres page read as nobody carried `null` here (0305's gate) and fell to the
    // generic heading.
    const noTrades = requestDetailFromCore(core({ details: "ترميم دورة مياه\nمع تغيير البلاط" }), { trades: [], city: null });
    expect(noTrades.details).toBe("ترميم دورة مياه\nمع تغيير البلاط");
    expect(noTrades.title).toBe("ترميم دورة مياه");
    expect(requestDetailFromCore(core({ details: "" }), { trades: [], city: null }).title).toBe("طلب مشروع");
    expect(requestDetailFromCore(core({ details: "" }), names).details).toBe("");
  });

  it("THE META DESCRIPTION — what a search engine prints — is the brief the page shows, and a sentence of what it shows when there is none", () => {
    const long = "ب".repeat(200);
    expect(metaDescription(requestDetailFromCore(core({ details: long }), names))).toBe("ب".repeat(155));
    const blank = requestDetailFromCore(core({ details: "" }), names);
    expect(metaDescription(blank)).toBe("مشروع في الرياض يبحث صاحبه عن مقاول لتنفيذه.");
    expect(metaDescription({ ...blank, city: null })).toBe("مشروع يبحث صاحبه عن مقاول لتنفيذه.");
  });

  it("absence is null: no budget, no date, no city, no slug", () => {
    const pg = requestDetailFromCore(
      core({ budgetMin: null, budgetMax: null, publishedAt: "", slug: null }), { trades: [], city: null });
    expect([pg.budget, pg.postedAt, pg.city]).toEqual([null, null, null]);
    expect(pg.place).toBe("مدينة غير محددة");
    expect(pg.canonicalPath).toBe(`/requests/${core().id}`);
    expect(pg.title).toBe("ترميم دورة مياه");
  });
});

// ---------------------------------------------------------------------------

const CAT: PlaceCatalogue = {
  regions: [{ id: 1, name: "الرياض" }],
  cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }],
  districts: [{ id: 7, cityId: 1, name: "العليا" }],
};
const places = makePlaces(async () => CAT);
const trades = makeTrades(async () => [{ id: 7, label: "سباك" }]);
const ID = "01890a5d-ac96-774b-bcce-b302099c0001";
const SLUG = "sabaka-riyadh-7h3k9q";

const detailRow = {
  id: ID, slug: SLUG, details: "ترميم دورة مياه", city_id: 1, region_id: 1, district_id: 7,
  project_type_key: null, contract_scope: null, budget_min: "5000", budget_max: "9000",
  is_urgent: false, applications_count: 2, views: 11, published_at: new Date("2026-03-04T09:00:00Z"),
  specs: { ghost: "SPEC-SENTINEL" }, trades: [7],
  site_photos: ["https://x/a.webp"], inspiration_photos: ["https://x/b.webp"],
};

function fakeDb(opts: { live?: boolean; legacy?: string | null; bodyGone?: boolean } = {}) {
  const live = opts.live ?? true;
  const asked: string[] = [];
  return {
    asked,
    db: {
      query: async (sql: string, params: readonly unknown[] = []) => {
        asked.push(sql);
        if (/FROM spec_fields/.test(sql)) return { rows: [] };
        if (/FROM project_types|FROM project_scopes/.test(sql)) return { rows: [] };
        if (/array_agg/.test(sql) || /site_photos/.test(sql)) {
          return { rows: live && !opts.bodyGone && params[0] === ID ? [detailRow] : [] };
        }
        if (/slug_resolve/.test(sql)) return { rows: [{ id: opts.legacy ?? null }] };
        if (/WHERE id = \$1::uuid/.test(sql)) return { rows: live && params[0] === ID ? [{ id: ID, slug: SLUG }] : [] };
        if (/WHERE slug = \$1/.test(sql)) return { rows: live && params[0] === SLUG ? [{ id: ID, slug: SLUG }] : [] };
        throw new Error(`unexpected statement: ${sql}`);
      },
    },
  };
}

describe("a request page from Postgres", () => {
  it("the slug is the page, with the city's name and the trades' labels", async () => {
    resetSpecCatalogue();
    const r = await requestPageFromPostgres(fakeDb().db, places, trades, SLUG);
    expect(r.kind).toBe("page");
    if (r.kind !== "page") return;
    expect([r.view.place, r.view.trades]).toEqual(["الرياض", ["سباك"]]);
    expect(r.view.writeKey).toBeNull();
    expect(JSON.stringify(r.view)).not.toContain("SENTINEL");
  });

  it("a uuid and an old /requests/{date} address redirect to the slug", async () => {
    const to = `/requests/${encodeURIComponent(SLUG)}`;
    expect(await requestPageFromPostgres(fakeDb().db, places, trades, ID)).toEqual({ kind: "redirect", to });
    expect(await requestPageFromPostgres(fakeDb({ legacy: ID }).db, places, trades, DATE))
      .toEqual({ kind: "redirect", to });
  });

  it("an address whose request is not on the board, or nobody's, or blank, is missing", async () => {
    expect(await requestPageFromPostgres(fakeDb({ live: false }).db, places, trades, SLUG)).toEqual({ kind: "missing" });
    expect(await requestPageFromPostgres(fakeDb({ legacy: ID, live: false }).db, places, trades, DATE)).toEqual({ kind: "missing" });
    expect(await requestPageFromPostgres(fakeDb().db, places, trades, "nobody")).toEqual({ kind: "missing" });
    const blank = fakeDb();
    expect(await requestPageFromPostgres(blank.db, places, trades, "   ")).toEqual({ kind: "missing" });
    expect(blank.asked).toHaveLength(0);
  });

  it("a request rejected or withdrawn between the address and the body is missing, not a 500 — closing it does not make it missing (0317)", async () => {
    expect(await requestPageFromPostgres(fakeDb({ bodyGone: true }).db, places, trades, SLUG)).toEqual({ kind: "missing" });
  });
});
