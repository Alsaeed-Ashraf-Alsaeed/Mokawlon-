// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listingFromJson, type Listing } from "@/lib/models/listing";

/**
 * loadListingPage (6b): which database answers a marketplace address, and who sees a
 * listing the public cannot. Every data source is replaced, so this is the decision alone;
 * listing-detail.test.ts holds the shapes and the Postgres resolution.
 */
const OWNER_LOGIN = "+9665XXXXLOGIN";
const listing = (over: Record<string, unknown> = {}): Listing => listingFromJson({
  ownerPhone: OWNER_LOGIN, contactPhone: "", title: "أسمنت مقاوم", category: "cement", offerType: "sale",
  offerGroup: "sale", status: "approved", dealStatus: "available", isActive: true, reviewNote: "", ...over,
}, "FsDocId0000000000001");

const state = vi.hoisted(() => ({
  mode: "firestore" as "firestore" | "postgres",
  firestore: new Map<string, unknown>(),
  legacy: new Map<string, unknown>(),
  postgres: { kind: "missing" } as unknown,
  held: false,
  heldAsked: 0,
  gets: [] as string[],
  signIn: "firebase" as "firebase" | "api",
  // The new backend's visitor: who is signed in (null: nobody), and the listings core's myListing answers them.
  visitor: null as string | null,
  mine: new Map<string, unknown>(),
  asked: [] as string[],
}));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => state.signIn }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    state.asked.push(`asVisitor ${state.visitor}`);
    return state.visitor === null ? null : { value: await read({ visitor: state.visitor }) };
  },
}));
vi.mock("../../../../backend/core/src/listing-write.ts", () => ({
  myListing: async (tx: { visitor: string }, id: string) => {
    state.asked.push(`myListing ${id}`);
    const m = state.mine.get(id) as { ownerId: string } | undefined;
    return m && m.ownerId === tx.visitor ? m : null;
  },
}));
vi.mock("../../../../backend/core/src/places.ts", async (orig) => ({
  ...(await orig<object>()),
  placeCatalogue: async () => ({}),
  placeNamesOf: () => ({ city: "الرياض", district: null }),
}));
vi.mock("@/lib/postgres/mode", () => ({ publicReadsFrom: () => state.mode }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("@/lib/data/placeCatalogue", async (orig) => ({ ...(await orig<object>()), places: () => ({}) }));
vi.mock("@/lib/data/listings", () => ({
  getListing: async (id: string) => { state.gets.push(id); return state.firestore.get(id) ?? null; },
  getListingByLegacySlug: async (slug: string) => state.legacy.get(slug) ?? null,
}));
vi.mock("@/lib/data/listingPagePostgres", () => ({
  listingPageFromPostgres: async () => state.postgres,
  postgresHoldsListingAddress: async () => { state.heldAsked += 1; return state.held; },
}));
vi.mock("@/lib/auth/moderators", () => ({ isModerator: (p: string) => p === "+9665XXXXMOD" }));

describe("loadListingPage: the database, and who may see a hidden listing", async () => {
  const { loadListingPage } = await import("@/lib/data/listingPage");
  const viewerOf = (phone: string | null) => {
    const calls = { n: 0 };
    return { calls, fn: async () => { calls.n += 1; return phone; } };
  };
  beforeEach(() => {
    state.firestore.clear(); state.legacy.clear(); state.gets.length = 0;
    state.postgres = { kind: "missing" };
    state.held = false;
    state.heldAsked = 0;
    state.signIn = "firebase";
    state.visitor = null;
    state.mine.clear();
    state.asked.length = 0;
  });

  it("firestore mode: a live listing is the page, and the session is never read", async () => {
    state.mode = "firestore";
    state.firestore.set("FsDocId0000000000001", listing());
    const v = viewerOf(OWNER_LOGIN);
    const r = await loadListingPage("FsDocId0000000000001", v.fn);
    expect(r.kind).toBe("page");
    expect(v.calls.n).toBe(0);
  });

  it("firestore mode: a hidden listing is the page for its seller and a moderator, missing for anyone else", async () => {
    state.mode = "firestore";
    state.firestore.set("FsDocId0000000000001", listing({ status: "pending" }));
    for (const [phone, kind] of [[OWNER_LOGIN, "page"], ["+9665XXXXMOD", "page"], ["+9665XXXXOTHER", "missing"], [null, "missing"]] as const) {
      expect((await loadListingPage("FsDocId0000000000001", viewerOf(phone).fn)).kind, String(phone)).toBe(kind);
    }
    expect(state.gets.every((g) => g === "FsDocId0000000000001")).toBe(true);
    expect(state.gets).toHaveLength(4);   // one Firestore read per load, not two
  });

  it("firestore mode: an old {phone}__{date} address redirects to the migrated id", async () => {
    state.mode = "firestore";
    state.legacy.set("+9665XXXXXXXX__2025-03-02", { id: "abcdef0123456789abcd" });
    expect(await loadListingPage("+9665XXXXXXXX__2025-03-02", viewerOf(null).fn))
      .toEqual({ kind: "redirect", to: "/marketplace/abcdef0123456789abcd", permanent: true });
  });

  it("postgres mode: what Postgres answers is the answer, and neither Firestore nor the session is read", async () => {
    state.mode = "postgres";
    state.postgres = { kind: "redirect", to: "/marketplace/x" };
    const v = viewerOf(OWNER_LOGIN);
    expect(await loadListingPage("FsDocId0000000000001", v.fn)).toEqual({ kind: "redirect", to: "/marketplace/x" });
    expect([state.gets.length, v.calls.n]).toEqual([0, 0]);
  });

  it("POSTGRES MODE, MISSING THERE: Firestore's hidden listing is shown only to its seller or a moderator", async () => {
    state.mode = "postgres";
    state.firestore.set("FsDocId0000000000001", listing({ status: "rejected", reviewNote: "ناقص" }));
    const owner = await loadListingPage("FsDocId0000000000001", viewerOf(OWNER_LOGIN).fn);
    expect(owner.kind).toBe("page");
    if (owner.kind === "page") expect(owner.view.hidden).toEqual({ status: "rejected", reviewNote: "ناقص" });
    expect((await loadListingPage("FsDocId0000000000001", viewerOf("+9665XXXXOTHER").fn)).kind).toBe("missing");
  });

  it("POSTGRES MODE: A LISTING LIVE ON FIRESTORE BUT NOT ON POSTGRES IS MISSING FOR THE PUBLIC — never a Firestore page", async () => {
    state.mode = "postgres";
    state.firestore.set("FsDocId0000000000001", listing());
    for (const phone of ["+9665XXXXOTHER", null]) {
      expect((await loadListingPage("FsDocId0000000000001", viewerOf(phone).fn)).kind, String(phone)).toBe("missing");
    }
    expect(state.heldAsked).toBe(0);
  });

  it("…and for its seller or a moderator: NOT YET MOVED (Postgres holds no row) is the Firestore page, marked", async () => {
    state.mode = "postgres";
    state.firestore.set("FsDocId0000000000001", listing());
    state.held = false;
    for (const phone of [OWNER_LOGIN, "+9665XXXXMOD"]) {
      const r = await loadListingPage("FsDocId0000000000001", viewerOf(phone).fn);
      expect(r.kind, phone).toBe("page");
      if (r.kind === "page") expect(r.view.hidden).toEqual({ status: "notMoved", reviewNote: "" });
    }
  });

  it("…but a row POSTGRES HOLDS AND HIDES (a suspended seller) is missing for the seller too", async () => {
    state.mode = "postgres";
    state.firestore.set("FsDocId0000000000001", listing());
    state.held = true;
    expect((await loadListingPage("FsDocId0000000000001", viewerOf(OWNER_LOGIN).fn)).kind).toBe("missing");
    expect(state.heldAsked).toBe(1);
  });

  it("postgres mode: an old {phone}__{date} Postgres cannot place is missing without a Firestore read", async () => {
    state.mode = "postgres";
    expect((await loadListingPage("+9665XXXXXXXX__2025-03-02", viewerOf(OWNER_LOGIN).fn)).kind).toBe("missing");
    expect(state.gets).toHaveLength(0);
  });

  // The new backend's sign-in (PILL-SIBLINGS b): the seller's own listing the board declines, by its id, as its owner.
  const ID = "0b9d2c3e-5f61-4a7b-8c9d-0e1f2a3b4c5d";
  const mine = (over: Record<string, unknown> = {}) => ({
    ownerId: "seller", id: ID, slug: "بلك-l4", status: "approved", reviewNote: "", dealStatus: "available",
    isActive: true, ownerVisible: true, postedAt: "2026-07-01T09:00:00.000Z", expiresAt: "2026-09-29T09:00:00.000Z",
    title: "بلك أسمنتي", description: "", categoryKey: "cement", offerType: "sale", offerGroup: "sale",
    contactPhone: null, condition: null, brand: "", model: "", quantity: 0, minOrder: 0, unitKey: null, unitRaw: null,
    price: 1200, priceUnit: null, priceNegotiable: false, vatIncluded: false, priceText: "", cityId: 1,
    districtId: null, locationUrl: "", deliveryScope: null, specs: {}, photos: [], ...over,
  });

  it("API SIGN-IN: the seller's own listing off the board is its page, saying why, with no report menu and no «مراسلة»; neither Firestore nor its sign-in is asked", async () => {
    state.mode = "postgres"; state.signIn = "api"; state.visitor = "seller";
    state.mine.set(ID, mine());
    const v = viewerOf(OWNER_LOGIN);
    const r = await loadListingPage(ID, v.fn);
    expect(r.kind).toBe("page");
    if (r.kind !== "page") return;
    expect(r.view.hidden).toEqual({ status: "ended", reviewNote: "" });
    expect([r.view.report, r.view.advertKey, r.view.title, r.view.city, r.view.canonicalPath])
      .toEqual([null, null, "بلك أسمنتي", "الرياض", "/marketplace/%D8%A8%D9%84%D9%83-l4"]);
    expect([state.gets.length, v.calls.n]).toEqual([0, 0]);
    expect(state.asked).toEqual(["asVisitor seller", `myListing ${ID}`]);
  });

  it("…in every state the board declines, by the seller's label's order", async () => {
    state.mode = "postgres"; state.signIn = "api"; state.visitor = "seller";
    for (const [over, want] of [
      [{ status: "pending" }, { status: "pending", reviewNote: "" }],
      [{ status: "rejected", reviewNote: "الصور غير واضحة" }, { status: "rejected", reviewNote: "الصور غير واضحة" }],
      [{ dealStatus: "sold", expiresAt: null }, { status: "sold", reviewNote: "" }],
      [{ isActive: false, expiresAt: null }, { status: "paused", reviewNote: "" }],
      // The row the worker's sweep leaves: switched off, its run over. The run, not the pause.
      [{ isActive: false }, { status: "ended", reviewNote: "" }],
      [{ expiresAt: null, ownerVisible: false }, { status: "held", reviewNote: "" }],
    ] as const) {
      state.mine.set(ID, mine(over));
      const r = await loadListingPage(ID, viewerOf(OWNER_LOGIN).fn);
      expect(r.kind === "page" ? r.view.hidden : r, JSON.stringify(over)).toEqual(want);
    }
  });

  it("…and missing for anybody else's, for nobody signed in, and for an address that is not an id — the 404 of no listing", async () => {
    state.mode = "postgres"; state.signIn = "api";
    state.mine.set(ID, mine());
    state.visitor = "someone-else";
    expect((await loadListingPage(ID, viewerOf(OWNER_LOGIN).fn)).kind).toBe("missing");
    state.visitor = null;
    expect((await loadListingPage(ID, viewerOf(OWNER_LOGIN).fn)).kind).toBe("missing");
    expect(state.asked).toEqual(["asVisitor someone-else", `myListing ${ID}`, "asVisitor null"]);
    state.visitor = "seller"; state.asked.length = 0;
    for (const address of ["بلك-l4", "FsDocId0000000000001", `${ID}x`]) {
      expect((await loadListingPage(address, viewerOf(OWNER_LOGIN).fn)).kind, address).toBe("missing");
    }
    expect([state.asked, state.gets]).toEqual([[], []]);
  });

  it("…and what the board answers is the answer: the owner's read is never made for a page the public sees", async () => {
    state.mode = "postgres"; state.signIn = "api"; state.visitor = "seller";
    state.postgres = { kind: "redirect", to: "/marketplace/x" };
    expect(await loadListingPage(ID, viewerOf(OWNER_LOGIN).fn)).toEqual({ kind: "redirect", to: "/marketplace/x" });
    expect(state.asked).toEqual([]);
  });
});
