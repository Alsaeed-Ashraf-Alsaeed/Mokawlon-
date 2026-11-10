// منصة مقاولون — G3: a listed moderator's «إخفاء المحتوى» on a live page. The words and the reason's bound agreed with
// phone (7 Nov); the decision is the review's rejection on its existing route; the four pages draw it in a build for
// the new backend by the API's id, and a request only while it is open (request_review refuses a hired one).
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  TAKEDOWN_COPY, TAKEDOWN_NOTE_MAX, TAKEDOWN_NOTE_MIN, drawsTakedown, takedownAnswer, takedownBody, takedownNote, takedownPath,
} from "@/lib/models/moderatorTakedown";

describe("the takedown's rules", () => {
  it("the words, as agreed with the app's half", () => {
    expect(TAKEDOWN_COPY).toEqual({
      button: "إخفاء المحتوى", reason: "سبب الإخفاء (يصل لصاحب الإعلان)", confirm: "إخفاء", cancel: "إلغاء",
      done: "تم إخفاء المحتوى", stepUp: "فعّل صلاحيات الإشراف أولاً", failed: "تعذر إخفاء المحتوى",
    });
  });
  it("each kind goes to its own review route by the id, encoded", () => {
    expect(["property", "listing", "ad", "request"].map((k) => takedownPath(k as never, "a/b"))).toEqual([
      "/admin/properties/a%2Fb/decision", "/admin/listings/a%2Fb/decision", "/admin/ads/a%2Fb/decision", "/admin/requests/a%2Fb/decision"]);
  });
  it("the reason is trimmed, and sent only from 3 to 300 characters; the body is the rejection with it", () => {
    expect([TAKEDOWN_NOTE_MIN, TAKEDOWN_NOTE_MAX]).toEqual([3, 300]);
    expect(takedownNote("")).toBeNull();
    expect(takedownNote("  اب  ")).toBeNull();
    expect(takedownNote("  مخالف  ")).toBe("مخالف");
    expect(takedownNote("م".repeat(300))).toBe("م".repeat(300));
    expect(takedownNote("م".repeat(301))).toBeNull();
    expect(takedownBody("مخالف")).toEqual({ status: "rejected", note: "مخالف" });
  });
  it("done on success; the step-up on 403 alone; one failure for everything else", () => {
    expect(takedownAnswer({ ok: true, status: 200, data: { status: "decided" } })).toBe("done");
    expect(takedownAnswer({ ok: false, status: 403, error: { code: "elevation_required" } })).toBe("stepUp");
    for (const status of [400, 401, 404, 409, 500]) expect(takedownAnswer({ ok: false, status, error: { code: "x" } })).toBe("failed");
  });
  it("drawn for B1's listed moderator only — not for the step-up's flag alone, nobody, or a failed read", () => {
    expect(drawsTakedown({ ok: true, status: 200, data: { isListedModerator: true, isModerator: false } })).toBe(true);
    expect(drawsTakedown({ ok: true, status: 200, data: { isListedModerator: false, isModerator: true } })).toBe(false);
    expect(drawsTakedown({ ok: true, status: 200, data: {} })).toBe(false);
    expect(drawsTakedown({ ok: false, status: 401, error: { code: "unauthenticated" } })).toBe(false);
  });
});

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

describe("the four pages draw it, by the API's id", () => {
  const page = { mode: "api" as "api" | "firebase", found: null as unknown };
  const MOCKED = ["@/lib/auth/signInMode", "@/lib/data/requestPage", "@/lib/data/propertyPage", "@/lib/data/listingPage", "@/lib/data/adSurfaces", "@/lib/auth/server"];
  beforeEach(() => {
    vi.doMock("@/lib/auth/signInMode", () => ({ signInFrom: () => page.mode }));
    vi.doMock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => page.found }));
    vi.doMock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => page.found }));
    vi.doMock("@/lib/data/listingPage", () => ({ loadListingPage: async () => page.found }));
    vi.doMock("@/lib/data/adSurfaces", () => ({ loadAdPage: async () => page.found }));
    vi.doMock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
  });
  afterEach(() => { for (const m of MOCKED) vi.doUnmock(m); vi.resetModules(); });
  async function drawn(mode: "api" | "firebase", view: unknown, at: "requests" | "properties" | "marketplace" | "ads") {
    page.mode = mode;
    page.found = { kind: "page", view, similar: [] };
    const { ModeratorTakedown } = await import("@/components/ModeratorTakedown");
    const params = { params: Promise.resolve({ slug: "x", id: "x" }) } as never;
    const tree = at === "requests" ? await (await import("@/app/requests/[slug]/page")).default(params)
      : at === "properties" ? await (await import("@/app/properties/[id]/page")).default(params)
        : at === "marketplace" ? await (await import("@/app/marketplace/[slug]/page")).default(params)
          : await (await import("@/app/ads/[id]/page")).default(params);
    return all(tree, (e) => e.type === ModeratorTakedown).map((e) => e.props);
  }
  const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
  const project = async (status: string) => (await import("@/lib/models/requestDetail")).requestDetailFromCore({
    id: ID, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null, projectTypeKey: null,
    contractScope: null, budgetMin: null, budgetMax: null, isUrgent: false, status, applicationsCount: 0, views: 0,
    publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7], sitePhotos: [], inspirationPhotos: [], posterFirstName: "",
    posterRating: { average: null, count: 0 },
    posterReviews: { items: [], nextCursor: null },
  } as never, { trades: ["سباك"], city: "الرياض" });
  const property = async () => (await import("@/lib/models/propertyDetail")).detailFromCore({
    id: ID, slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع", description: "وصف", propertyType: "villa", offerType: "sale",
    offerGroup: "sale", advertiserRole: "broker", contactPhone: "", cityId: 1, regionId: 1, districtId: null, districtRaw: "",
    nationalAddress: "", locationUrl: "", area: 400, price: 2500000, priceNegotiable: false, dealStatus: null, adLicenseNumber: "",
    adLicenseExpiry: null, falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {},
    images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "", views: 0,
  } as never, { city: "الرياض", district: null }, null);
  const listing = async () => (await import("@/lib/models/listingDetail")).listingDetailFromCore({
    id: ID, slug: "asmant-riyadh-7h3k9q", title: "أسمنت مقاوم", description: "وصف", categoryKey: "cement", offerType: "sale",
    offerGroup: "sale", condition: "used", brand: "", model: "", quantity: 50, minOrder: 5, unitKey: "طن", unitRaw: null, price: 22,
    priceText: "", priceUnit: "perUnit", priceNegotiable: false, vatIncluded: false, cityId: 1, regionId: 1, districtId: null,
    districtRaw: "", deliveryScope: "city", deliveryAvailable: true, dealStatus: "available", contactPhone: "", locationUrl: "",
    specs: {}, images: [], postedAt: "2026-03-04T09:00:00.000Z", views: 0,
  } as never, { city: "الرياض", district: null });
  const ad = async () => (await import("@/lib/models/adDetail")).adDetailFromCore({
    id: ID, slug: "khasm-al-azl-7h3k", title: "خصم على العزل", details: "تفاصيل", kind: "seeking", cityId: 1, regionId: 1,
    districtId: null, districtRaw: "", price: 500, priceText: "٥٠٠ ريال", postedAt: "2026-09-01T07:00:00.000Z", expiresAt: null,
    coverImage: null, tradeIds: [], contactPhone: "", locationUrl: "", images: [],
  } as never, { trades: [], place: null });

  it("a property, a listing and an advert, by the API's id, in a build for the new backend; none in a Firebase build", async () => {
    expect(await drawn("api", await property(), "properties")).toEqual([{ kind: "property", id: ID }]);
    expect(await drawn("api", await listing(), "marketplace")).toEqual([{ kind: "listing", id: ID }]);
    expect(await drawn("api", await ad(), "ads")).toEqual([{ kind: "ad", id: ID }]);
    expect(await drawn("firebase", await listing(), "marketplace")).toEqual([]);
  });
  it("a request only while it is open: not once hired, closed or finished", async () => {
    expect(await drawn("api", await project("open"), "requests")).toEqual([{ kind: "request", id: ID }]);
    for (const s of ["inProgress", "closed", "completed"]) expect(await drawn("api", await project(s), "requests"), s).toEqual([]);
  });
});
