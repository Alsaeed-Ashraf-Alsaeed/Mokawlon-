// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * loadPropertyPage on the new backend's sign-in (PILL-SIBLINGS c): an owner following «عقاراتي» to their own ad that
 * the board does not show reaches its page, saying why; anybody else, nobody, and any address that is not an id reach
 * the 404 of no ad. Every data source is replaced, so this is the decision alone; propertyDetail.test.ts holds the view.
 */
const state = vi.hoisted(() => ({
  mode: "postgres" as "firestore" | "postgres",
  signIn: "api" as "firebase" | "api",
  postgres: { kind: "missing" } as unknown,
  visitor: null as string | null,
  mine: new Map<string, unknown>(),
  me: { name: "مستخدم 1", imageUrl: "https://files.invalid/me.jpg" } as { name: string; imageUrl: string } | null,
  asked: [] as string[],
  firestore: [] as string[],
}));
vi.mock("@/lib/postgres/mode", () => ({ publicReadsFrom: () => state.mode }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("@/lib/data/placeCatalogue", async (orig) => ({ ...(await orig<object>()), places: () => ({}) }));
vi.mock("@/lib/data/properties", () => ({
  getProperty: async (id: string) => { state.firestore.push(id); return null; },
  similarProperties: async () => [],
  allApprovedPropertyKeys: async () => [],
}));
vi.mock("@/lib/data/propertySurfacesPostgres", () => ({ sitemapFromPostgres: async () => [] }));
vi.mock("@/lib/data/propertyPagePostgres", () => ({ propertyPageFromPostgres: async () => state.postgres }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => state.signIn }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    state.asked.push(`asVisitor ${state.visitor}`);
    return state.visitor === null ? null : { value: await read({ visitor: state.visitor }) };
  },
}));
vi.mock("../../../../backend/core/src/property-write.ts", () => ({
  myProperty: async (tx: { visitor: string }, id: string) => {
    state.asked.push(`myProperty ${id}`);
    const m = state.mine.get(id) as { ownerId: string } | undefined;
    return m && m.ownerId === tx.visitor ? m : null;
  },
}));
vi.mock("../../../../backend/core/src/me.ts", () => ({
  readMe: async (tx: { visitor: string }) => {
    state.asked.push(`readMe ${tx.visitor}`);
    return state.me && { id: tx.visitor, ...state.me };
  },
}));
vi.mock("../../../../backend/core/src/places.ts", async (orig) => ({
  ...(await orig<object>()),
  placeCatalogue: async () => ({}),
  placeNamesOf: () => ({ city: "جدة", district: null }),
}));

const ID = "01890a5d-ac96-774b-bcce-b302099a9001";
const mine = (over: Record<string, unknown> = {}) => ({
  ownerId: "owner", id: ID, slug: "villa-sale-jeddah-7h3k9q", status: "approved", reviewNote: "", dealStatus: "available",
  isActive: true, ownerVisible: true, postedAt: "2026-03-04T09:00:00.000Z", expiresAt: "2026-05-03T09:00:00.000Z",
  licenceLapsed: false, title: "فيلا للبيع", description: "", propertyType: "villa", offerType: "sale", offerGroup: "sale",
  advertiserRole: "owner", contactPhone: null, cityId: 2, districtId: null, lat: null, lng: null, locationUrl: "",
  nationalAddress: "", area: 400, price: 2500000, priceNegotiable: false, adLicenseNumber: "7200012345",
  adLicenseExpiry: "2099-01-01", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "",
  specs: {}, photos: [], ...over,
});

describe("loadPropertyPage: the owner's own ad off the board, on the new backend", async () => {
  const { loadPropertyPage } = await import("@/lib/data/propertyPage");
  beforeEach(() => {
    state.mode = "postgres"; state.signIn = "api"; state.postgres = { kind: "missing" };
    state.visitor = null; state.mine.clear(); state.asked.length = 0; state.firestore.length = 0;
    state.me = { name: "مستخدم 1", imageUrl: "https://files.invalid/me.jpg" };
  });

  it("its owner gets its page, saying why, with no similar ads and nothing that writes; Firestore is not asked", async () => {
    state.visitor = "owner";
    state.mine.set(ID, mine());
    const r = await loadPropertyPage(ID);
    expect(r.kind).toBe("page");
    if (r.kind !== "page") return;
    expect(r.view.hidden).toEqual({ status: "ended", reviewNote: "" });
    expect([r.view.writeId, r.view.saveKey, r.view.reportedPhone, r.view.city, r.similar]).toEqual([null, null, "", "جدة", []]);
    expect(state.asked).toEqual(["asVisitor owner", `myProperty ${ID}`, "readMe owner"]);
    expect(state.firestore).toEqual([]);
  });

  it("their own ad names them, with their photo, from their own account, in the same read (the app's `_me`, property_page.dart)", async () => {
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/property_page.dart"), "utf8");
    expect(app).toContain("final String publisher = myName.isNotEmpty");
    expect(app).toContain("url: _publisherProfile?.imageUrl ?? (bodyPicture.isNotEmpty ? bodyPicture : null) ?? me?.imageUrl ?? '',");
    state.visitor = "owner";
    state.mine.set(ID, mine());
    state.me = { name: "  مستخدم 1 ", imageUrl: " https://files.invalid/me.jpg " };
    const r = await loadPropertyPage(ID);
    if (r.kind !== "page") throw new Error(r.kind);
    expect([r.view.advertiserName, r.view.advertiserImageUrl]).toEqual(["مستخدم 1", "https://files.invalid/me.jpg"]);
    // The account read only for the owner's own ad: nobody else's, nobody's, no address that is not an id.
    state.asked.length = 0;
    state.visitor = "someone-else";
    await loadPropertyPage(ID);
    expect(state.asked).toEqual(["asVisitor someone-else", `myProperty ${ID}`]);
    // No account answered: no name, and the page says «أحد المستخدمين» as before.
    state.visitor = "owner";
    state.me = null;
    const bare = await loadPropertyPage(ID);
    if (bare.kind !== "page") throw new Error(bare.kind);
    expect([bare.view.advertiserName, bare.view.advertiserImageUrl]).toEqual(["", ""]);
  });

  it("missing for anybody else's, for nobody signed in, and for an address that is not an id, which no read is made for", async () => {
    state.mine.set(ID, mine());
    state.visitor = "someone-else";
    expect((await loadPropertyPage(ID)).kind).toBe("missing");
    state.visitor = null;
    expect((await loadPropertyPage(ID)).kind).toBe("missing");
    expect(state.asked).toEqual(["asVisitor someone-else", `myProperty ${ID}`, "asVisitor null"]);
    state.visitor = "owner"; state.asked.length = 0;
    for (const address of ["villa-sale-jeddah-7h3k9q", "FsAutoId00000000000a", `${ID}x`]) {
      expect((await loadPropertyPage(address)).kind, address).toBe("missing");
    }
    expect([state.asked, state.firestore]).toEqual([[], []]);
  });

  it("what the board answers is the answer: the owner's read is never made for a page the public sees", async () => {
    state.visitor = "owner";
    state.postgres = { kind: "redirect", to: "/properties/x" };
    expect(await loadPropertyPage(ID)).toEqual({ kind: "redirect", to: "/properties/x" });
    state.postgres = { kind: "page", view: { hidden: null }, similar: [] };
    expect((await loadPropertyPage(ID)).kind).toBe("page");
    expect(state.asked).toEqual([]);
  });

  it("a Firebase sign-in reading Postgres is unchanged: the board's miss is missing, and the visitor is never read", async () => {
    state.signIn = "firebase"; state.visitor = "owner";
    state.mine.set(ID, mine());
    expect((await loadPropertyPage(ID)).kind).toBe("missing");
    expect(state.asked).toEqual([]);
  });
});
