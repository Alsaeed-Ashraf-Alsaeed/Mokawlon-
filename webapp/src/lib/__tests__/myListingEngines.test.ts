// منصة مقاولون — the seller's market listings (/me/goods, W-2g): the controls' two engines and the choice between
// them, the controls asking only their engine with the listing's id, the page's two branches, and what a build for the
// new backend downloads with the controls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine writes the listing's document; it is tested against these stand-ins.
const store = vi.hoisted(() => ({ doc: vi.fn((...path: unknown[]) => path.slice(1).join("/")), updateDoc: vi.fn(), deleteDoc: vi.fn() }));
vi.mock("firebase/firestore", () => store);
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
// The page's server reads, stood in: the sign-in the build runs; the visitor's read, which runs the read it is handed
// against a stand-in transaction answering the rows a database would (each statement kept); Firebase's reads; and
// redirect, which ends the render as Next's does. Each records that it was asked.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", rows: null as Record<string, unknown>[] | null,
  statements: [] as Array<{ text: string; values?: unknown[] }>, asked: [] as string[],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (server.rows === null) return null;
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.rows ?? [] }) };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), null) }));
vi.mock("@/lib/data/listings", () => ({ myListings: async () => { server.asked.push("firebase myListings"); return []; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {} }),
}));

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The function whose import()s run only when asked (codeScan's walk, W-1g): the controls' fetch of their engine. */
const ON_DEMAND: Record<string, string[]> = { "components/me/myListingChoice.ts": ["loadMyListingEngine"] };

type Answer = [number, unknown] | "throws";
/** The global fetch, answering by method and path, recording each call with its body. */
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    if (answer[0] === 204) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

beforeEach(() => { store.updateDoc.mockReset(); store.deleteDoc.mockReset(); store.doc.mockClear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("the new backend's writes to a seller's listing", () => {
  it("the availability route with only the key that changes, and the withdrawal", async () => {
    const calls = api({
      "PATCH /api/v1/listings/l-1/availability": [200, { isActive: false, dealStatus: "available" }],
      "DELETE /api/v1/listings/l-1": [204, null],
    });
    const { apiMyListingEngine } = await import("@/components/me/apiMyListingEngine");
    expect(await apiMyListingEngine.setAvailability("l-1", { isActive: false })).toEqual({ ok: true });
    expect(await apiMyListingEngine.setAvailability("l-1", { dealStatus: "sold" })).toEqual({ ok: true });
    expect(await apiMyListingEngine.remove("l-1")).toEqual({ ok: true });
    expect(calls).toEqual([
      { call: "PATCH /api/v1/listings/l-1/availability", body: { isActive: false } },
      { call: "PATCH /api/v1/listings/l-1/availability", body: { dealStatus: "sold" } },
      { call: "DELETE /api/v1/listings/l-1" },
    ]);
  });

  it("a refusal reads as the app's sentence for its code: a listing already gone, no answer", async () => {
    const { apiMyListingEngine } = await import("@/components/me/apiMyListingEngine");
    api({ "PATCH /api/v1/listings/l-1/availability": [404, { error: { code: "not_found" } }] });
    expect(await apiMyListingEngine.setAvailability("l-1", { isActive: true })).toEqual({ ok: false, message: "العنصر غير موجود" });
    // Its run ended while the page was open: the line, and the list read again so the card is drawn as ended (S-b).
    api({ "PATCH /api/v1/listings/l-1/availability": [422, { error: { code: "run_ended" } }] });
    expect(await apiMyListingEngine.setAvailability("l-1", { isActive: true }))
      .toEqual({ ok: false, message: "انتهت مدة عرض هذا الإعلان، عدّله وأعد إرساله ليُعرض من جديد", reload: true });
    api({ "DELETE /api/v1/listings/l-1": "throws" });
    expect(await apiMyListingEngine.remove("l-1")).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
  });
});

describe("Firebase's writes are the controls', moved", () => {
  it("the listing's document updated with the flags, or deleted; a failure reads as the controls' line", async () => {
    const { firebaseMyListingEngine } = await import("@/components/me/firebaseMyListingEngine");
    store.updateDoc.mockResolvedValueOnce(undefined);
    expect(await firebaseMyListingEngine.setAvailability("l-1", { dealStatus: "sold" })).toEqual({ ok: true });
    expect(store.doc).toHaveBeenCalledWith("the-db", "listings", "l-1");
    expect(store.updateDoc).toHaveBeenCalledWith("listings/l-1", { dealStatus: "sold" });
    store.updateDoc.mockRejectedValueOnce(new Error("permission-denied"));
    expect(await firebaseMyListingEngine.setAvailability("l-1", { isActive: true })).toEqual({ ok: false, message: "تعذّر التنفيذ، حاول مرة أخرى." });
    store.deleteDoc.mockResolvedValueOnce(undefined);
    expect(await firebaseMyListingEngine.remove("l-1")).toEqual({ ok: true });
    expect(store.deleteDoc).toHaveBeenCalledWith("listings/l-1");
    store.deleteDoc.mockRejectedValueOnce(new Error("permission-denied"));
    expect(await firebaseMyListingEngine.remove("l-1")).toEqual({ ok: false, message: "تعذّر التنفيذ، حاول مرة أخرى." });
  });
});

describe("the controls' engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadMyListingEngine } = await import("@/components/me/myListingChoice");
      const { apiMyListingEngine } = await import("@/components/me/apiMyListingEngine");
      const { firebaseMyListingEngine } = await import("@/components/me/firebaseMyListingEngine");
      expect(await loadMyListingEngine(), String(built)).toBe(want === "api" ? apiMyListingEngine : firebaseMyListingEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/me/myListingChoice.ts");
    const both = ["./apiMyListingEngine", "./firebaseMyListingEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/me/myListingChoice.ts"])), engine).not.toContain(engine);
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the controls", () => {
  const controls = webapp("src/components/me/MyListingActions.tsx");

  it("ask only their engine, by the listing's id, and refresh the page only when it is done", () => {
    expect(controls).toContain("export function MyListingActions({ listing }: { listing: MyListingRow }) {");
    expect(controls).toContain("const done = await write(await loadMyListingEngine());");
    expect(controls).toMatch(/if \(done\.ok\) router\.refresh\(\);\s+else \{\s+setError\(done\.message\);\s+if \(done\.reload\) router\.refresh\(\);\s+\}/);
    expect(controls).toContain('run((engine) => engine.setAvailability(listing.id, { dealStatus: sold ? "available" : "sold" }))');
    expect(controls).toContain("run((engine) => engine.setAvailability(listing.id, { isActive: !listing.isActive }))");
    expect(controls).toContain("run((engine) => engine.remove(listing.id));");
    expect(controls).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|updateDoc|deleteDoc/);
  });

  it("reach no Firebase package in a build for the new backend, with the page or by what a write fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/me/MyListingActions.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: what the build adds is the chooser's api side, exactly, and the walk follows it down to the API's client.
    const choice = join(SRC, "components/me/myListingChoice.ts");
    const added = staticSpecifiers(choice, new Set(ON_DEMAND["components/me/myListingChoice.ts"]), { src: SRC });
    for (const spec of staticSpecifiers(choice, new Set(ON_DEMAND["components/me/myListingChoice.ts"]))) added.splice(added.indexOf(spec), 1);
    expect(added).toEqual(["./apiMyListingEngine"]);
    expect(files).toEqual(expect.arrayContaining(["components/me/apiMyListingEngine.ts", "components/me/myListingChoice.ts", "lib/api/listings.ts"]));
    expect(files).not.toContain("components/me/firebaseMyListingEngine.ts");
    expect([...staticReach(SRC, ["components/me/MyListingActions.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    expect([...staticReach(SRC, ["components/me/firebaseMyListingEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
  });
});

describe("the page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  /** Every element of this component in what the page returned, unrendered: the props each is handed. */
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  // Rows as the database answers core's statement: a listing on offer, one sold and paused, a rejected one with the
  // moderator's note, one still approved and switched on whose run is over, and one the board hides for its seller's
  // suspension (owner_visible), which the site's model does not hold.
  const ROW = {
    slug: "", title: "", category_key: "cement", offer_type: "sale", offer_group: "sale", price: "1200", price_text: null,
    status: "approved", review_note: null, deal_status: "available", is_active: true, owner_visible: true,
    posted_at: "2026-10-20T10:00:00Z", expires_at: null, cover_image: "https://files.mokawlon.com/public/images/t2_b.webp", photos: "2",
  };
  const ROWS = [
    { ...ROW, id: "l-1", slug: "اسمنت-l1", title: "اسمنت للبيع" },
    { ...ROW, id: "l-2", slug: "حديد-l2", title: "حديد", deal_status: "sold", is_active: false, price: null, price_text: "على السوم", cover_image: null },
    { ...ROW, id: "l-3", slug: "رمل-l3", title: "رمل", status: "rejected", review_note: "الصور غير واضحة" },
    { ...ROW, id: "l-4", slug: "بلك-l4", title: "بلك", expires_at: "2020-01-01T00:00:00Z" },
    { ...ROW, id: "l-5", slug: "بلاط-l5", title: "بلاط", owner_visible: false },
  ];
  async function run(mode: "api" | "firebase", rows: Record<string, unknown>[] | null, cursor?: string) {
    server.mode = mode;
    server.rows = rows;
    server.statements.length = 0;
    server.asked.length = 0;
    const { default: MyListingsPage } = await import("@/app/me/goods/page");
    return MyListingsPage({ searchParams: Promise.resolve(cursor === undefined ? {} : { cursor }) });
  }

  it("MINE-CURSOR: a page past the fiftieth by H9's own cursor (`?cursor=`), «عروض أقدم» to the next while core hands one back and none on the last; a cursor that is not H9's, or one past rows since removed, back to the first page", async () => {
    const { AppLink } = await import("@/components/nav/AppLink");
    const { ListingCard } = await import("@/components/ListingCard");
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-20 10:00:00.123456+00", id = "0e000000-0000-4000-8000-000000000051";
    const older = (page: unknown) => all(page, AppLink).filter((e) => e.props.children === "عروض أقدم").map((e) => String(e.props.href));
    // Fifty-one rows as the database answers: fifty drawn, and the one that says there is another page.
    const first = await run("api", Array.from({ length: 51 }, (_, i) => ({ ...ROW, id: `l-${i}`, slug: `s-${i}`, title: `عرض ${i}`, sort_key: at })));
    expect(server.statements[0].values).toEqual([51, null, null]);
    expect(all(first, ListingCard)).toHaveLength(50);
    expect(older(first)).toEqual([`/me/goods?cursor=${encodeURIComponent(encodeCursor("H9", at, "l-49"))}`]);
    // The next page: the cursor reaches core as its id and key, and the last page has no link.
    const last = await run("api", ROWS, encodeCursor("H9", at, id));
    expect(server.statements[0].values).toEqual([51, id, at]);
    expect(older(last)).toEqual([]);
    // Not H9's: a board's cursor names its sort, a sibling list's names that list (I8), and /chats' and the moderators'
    // queues' name none, the shape every owner list minted before rev11's MC-a. And past rows since removed. Each the first
    // page, by a redirect.
    await expect(run("api", ROWS, encodeCursor("newest", at, id))).rejects.toThrow("NEXT_REDIRECT /me/goods");
    for (const other of ["I8", null]) await expect(run("api", ROWS, encodeCursor(other, at, id))).rejects.toThrow("NEXT_REDIRECT /me/goods");
    expect(server.statements.length === 0).toBe(true);
    await expect(run("api", [], encodeCursor("H9", at, id))).rejects.toThrow("NEXT_REDIRECT /me/goods");
    expect(server.asked).toContain("redirect /me/goods");
  });

  it("on the new backend: core's statement as the visitor, fifty at most; the controls handed the five fields and the label the server decided; each card linked by its slug when the board shows it and by its id when not, and drawn from its row; Firebase never asked", async () => {
    const { MyListingActions } = await import("@/components/me/MyListingActions");
    const { ListingCard } = await import("@/components/ListingCard");
    const page = await run("api", ROWS);
    expect(server.statements).toHaveLength(1);
    expect(server.statements[0].text).toContain("WHERE l.owner_id = app_account_id()\n        AND (l.deleted_at IS NULL OR my_content_taken_down('good', l.id, l.deleted_at))");
    // Fifty, and the one that says there is another page; no cursor on the first (MINE-CURSOR).
    expect(server.statements[0].values).toEqual([51, null, null]);
    expect(all(page, MyListingActions).map((e) => e.props.listing)).toStrictEqual([
      { id: "l-1", status: "approved", isActive: true, dealStatus: "available", reviewNote: "",
        sellerStatus: { label: "منشور", tone: "live", runEnded: false, runOver: false } },
      { id: "l-2", status: "approved", isActive: false, dealStatus: "sold", reviewNote: "",
        sellerStatus: { label: "تم البيع", tone: "other", runEnded: false, runOver: false } },
      { id: "l-3", status: "rejected", isActive: true, dealStatus: "available", reviewNote: "الصور غير واضحة",
        sellerStatus: { label: "مرفوض", tone: "rejected", runEnded: false, runOver: false } },
      { id: "l-4", status: "approved", isActive: true, dealStatus: "available", reviewNote: "",
        sellerStatus: { label: "منتهي الصلاحية", tone: "other", runEnded: true, runOver: true } },
      { id: "l-5", status: "approved", isActive: true, dealStatus: "available", reviewNote: "",
        sellerStatus: { label: "منشور", tone: "live", runEnded: false, runOver: false } },
    ]);
    expect(all(page, ListingCard).map((e) => (e.props.listing as { href: string }).href)).toEqual([
      "/marketplace/%D8%A7%D8%B3%D9%85%D9%86%D8%AA-l1", "/marketplace/l-2", "/marketplace/l-3", "/marketplace/l-4", "/marketplace/l-5",
    ]);
    // What each card shows, read from core's row as the app's API build reads it (listingJsonFromMine): the cover the
    // first photo, the catalogue key the category, the posting time the date, the deal as stored, and a price of none
    // «السعر عند الطلب» (null) unless the seller's words say otherwise.
    expect(all(page, ListingCard).map((e) => {
      const c = e.props.listing as Record<string, unknown>;
      return [c.title, c.coverImage, c.category, c.offerType, c.dealStatus, c.price, c.priceText, c.postedAt];
    })).toEqual([
      ["اسمنت للبيع", "https://files.mokawlon.com/public/images/t2_b.webp", "cement", "sale", "available", 1200, null, "2026-10-20T10:00:00.000Z"],
      ["حديد", null, "cement", "sale", "sold", null, "على السوم", "2026-10-20T10:00:00.000Z"],
      ["رمل", "https://files.mokawlon.com/public/images/t2_b.webp", "cement", "sale", "available", 1200, null, "2026-10-20T10:00:00.000Z"],
      ["بلك", "https://files.mokawlon.com/public/images/t2_b.webp", "cement", "sale", "available", 1200, null, "2026-10-20T10:00:00.000Z"],
      ["بلاط", "https://files.mokawlon.com/public/images/t2_b.webp", "cement", "sale", "available", 1200, null, "2026-10-20T10:00:00.000Z"],
    ]);
    expect(server.asked).toEqual(["asVisitor"]);
  });

  it("TAKEDOWN-RO (0384): a listing a report's takedown hid is drawn read-only — its title, cover and price under the mark, no link and no control; the others as ever", async () => {
    const { MyListingActions } = await import("@/components/me/MyListingActions");
    const { ListingCard } = await import("@/components/ListingCard");
    const { TakenDownCard } = await import("@/components/me/TakenDownCard");
    const page = await run("api", [ROWS[0], { ...ROWS[2], id: "l-9", title: "رمل مخفي", taken_down: true }]);
    expect(all(page, TakenDownCard).map((e) => e.props)).toEqual([
      { title: "رمل مخفي", image: "https://files.mokawlon.com/public/images/t2_b.webp", line: expect.any(String), index: 1 },
    ]);
    expect(all(page, ListingCard)).toHaveLength(1);
    expect(all(page, MyListingActions).map((e) => (e.props.listing as { id: string }).id)).toEqual(["l-1"]);
  });

  it("on the new backend with nobody signed in, or a sign-in that has ended: to /login, and back to the list after", async () => {
    await expect(run("api", null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fgoods");
    expect(server.asked).toEqual(["asVisitor", "redirect /login?next=%2Fme%2Fgoods"]);
  });

  it("a Firebase build asks Firebase's sign-in and never the new backend", async () => {
    await expect(run("firebase", [])).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fgoods");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fgoods"]);
  });
});
