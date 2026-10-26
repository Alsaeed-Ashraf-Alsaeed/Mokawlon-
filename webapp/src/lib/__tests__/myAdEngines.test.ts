// منصة مقاولون — the publisher's sponsored ads (/me/ads, W-5a): the controls' two engines and the choice between them,
// the controls asking only their engine with the ad's id, the page's two branches, and what a build for the new backend
// downloads with the controls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine writes the ad's document; it is tested against these stand-ins.
const store = vi.hoisted(() => ({ doc: vi.fn((...path: unknown[]) => path.slice(1).join("/")), updateDoc: vi.fn(), deleteDoc: vi.fn() }));
vi.mock("firebase/firestore", () => store);
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
// The page's server reads, stood in: the sign-in the build runs; the visitor's read, which runs the read it is handed
// against a stand-in transaction answering the rows a database would (each statement kept); the two catalogues, each
// call kept; Firebase's reads; and redirect, which ends the render as Next's does. Each records that it was asked.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", rows: null as Record<string, unknown>[] | null, phone: null as string | null,
  firebaseAds: [] as unknown[], statements: [] as Array<{ text: string; values?: unknown[] }>, asked: [] as string[],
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
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({
    cardPlaceNames: async (row: { cityId: number | null; districtId: number | null }) => {
      server.asked.push(`city ${row.cityId} district ${row.districtId}`);
      return { city: row.cityId === 1 ? "الرياض" : null, district: null };
    },
  }),
}));
vi.mock("@/lib/data/tradeCatalogue", () => ({
  trades: () => ({
    tradeNames: async (ids: readonly number[]) => {
      server.asked.push(`trades ${ids.join(",")}`);
      const labels: Record<number, string> = { 3: "سباكة", 5: "كهرباء", 8: "دهانات" };
      return ids.flatMap((id) => (labels[id] ? [labels[id]] : []));
    },
  }),
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), server.phone) }));
vi.mock("@/lib/data/ads", () => ({ myAds: async (phone: string) => { server.asked.push(`firebase myAds ${phone}`); return server.firebaseAds; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {} }),
}));

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The function whose import()s run only when asked (codeScan's walk, W-1g): the controls' fetch of their engine. */
const ON_DEMAND: Record<string, string[]> = { "components/me/myAdChoice.ts": ["loadMyAdEngine"] };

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

describe("the new backend's writes to a publisher's ad", () => {
  it("the active route with the flag alone, and the withdrawal", async () => {
    const calls = api({
      "PATCH /api/v1/ads/a-1/active": [200, { isActive: false }],
      "DELETE /api/v1/ads/a-1": [204, null],
    });
    const { apiMyAdEngine } = await import("@/components/me/apiMyAdEngine");
    expect(await apiMyAdEngine.setActive("a-1", false)).toEqual({ ok: true });
    expect(await apiMyAdEngine.setActive("a-1", true)).toEqual({ ok: true });
    expect(await apiMyAdEngine.remove("a-1")).toEqual({ ok: true });
    expect(calls).toEqual([
      { call: "PATCH /api/v1/ads/a-1/active", body: { isActive: false } },
      { call: "PATCH /api/v1/ads/a-1/active", body: { isActive: true } },
      { call: "DELETE /api/v1/ads/a-1" },
    ]);
  });

  it("a refusal reads as the app's sentence for its code: an ad already gone, no answer", async () => {
    const { apiMyAdEngine } = await import("@/components/me/apiMyAdEngine");
    api({ "PATCH /api/v1/ads/a-1/active": [404, { error: { code: "not_found" } }] });
    expect(await apiMyAdEngine.setActive("a-1", true)).toEqual({ ok: false, message: "العنصر غير موجود" });
    api({ "DELETE /api/v1/ads/a-1": [404, { error: { code: "not_found" } }] });
    expect(await apiMyAdEngine.remove("a-1")).toEqual({ ok: false, message: "العنصر غير موجود" });
    api({ "DELETE /api/v1/ads/a-1": "throws" });
    expect(await apiMyAdEngine.remove("a-1")).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
  });
});

describe("Firebase's writes are the controls', moved", () => {
  it("the ad's document updated with the flag alone, or deleted; a failure reads as the controls' line for each", async () => {
    const { firebaseMyAdEngine } = await import("@/components/me/firebaseMyAdEngine");
    store.updateDoc.mockResolvedValueOnce(undefined);
    expect(await firebaseMyAdEngine.setActive("a-1", false)).toEqual({ ok: true });
    expect(store.doc).toHaveBeenCalledWith("the-db", "sponsoredAds", "a-1");
    expect(store.updateDoc).toHaveBeenCalledWith("sponsoredAds/a-1", { isActive: false });
    store.updateDoc.mockRejectedValueOnce(new Error("permission-denied"));
    expect(await firebaseMyAdEngine.setActive("a-1", true)).toEqual({ ok: false, message: "تعذر تحديث الإعلان" });
    store.deleteDoc.mockResolvedValueOnce(undefined);
    expect(await firebaseMyAdEngine.remove("a-1")).toEqual({ ok: true });
    expect(store.deleteDoc).toHaveBeenCalledWith("sponsoredAds/a-1");
    store.deleteDoc.mockRejectedValueOnce(new Error("permission-denied"));
    expect(await firebaseMyAdEngine.remove("a-1")).toEqual({ ok: false, message: "تعذر حذف الإعلان" });
  });
});

describe("the controls' engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadMyAdEngine } = await import("@/components/me/myAdChoice");
      const { apiMyAdEngine } = await import("@/components/me/apiMyAdEngine");
      const { firebaseMyAdEngine } = await import("@/components/me/firebaseMyAdEngine");
      expect(await loadMyAdEngine(), String(built)).toBe(want === "api" ? apiMyAdEngine : firebaseMyAdEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/me/myAdChoice.ts");
    const both = ["./apiMyAdEngine", "./firebaseMyAdEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/me/myAdChoice.ts"])), engine).not.toContain(engine);
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the controls", () => {
  const controls = webapp("src/components/me/MyAdActions.tsx");

  it("ask only their engine, by the ad's id, and refresh the page only when it is done; each failure in its own line", () => {
    expect(controls).toContain("export function MyAdActions({ ad }: { ad: MyAdRow }) {");
    expect(controls).toContain("const done = await (await loadMyAdEngine()).setActive(ad.id, isActive);");
    expect(controls).toContain("const done = await (await loadMyAdEngine()).remove(ad.id);");
    expect(controls.match(/if \(done\.ok\) router\.refresh\(\);\s+else setError\(done\.message\);/g)).toHaveLength(2);
    expect(controls).toMatch(/catch \{\s+setError\(UPDATE_FAILED\);/);
    expect(controls).toMatch(/catch \{\s+setError\(DELETE_FAILED\);/);
    expect(controls).toContain("onClick={() => setActive(!ad.isActive)}");
    expect(controls).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|updateDoc|deleteDoc/);
  });

  it("reach no Firebase package in a build for the new backend, with the page or by what a write fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/me/MyAdActions.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: what the build adds is the chooser's api side, exactly, and the walk follows it down to the API's client.
    const choice = join(SRC, "components/me/myAdChoice.ts");
    const added = staticSpecifiers(choice, new Set(ON_DEMAND["components/me/myAdChoice.ts"]), { src: SRC });
    for (const spec of staticSpecifiers(choice, new Set(ON_DEMAND["components/me/myAdChoice.ts"]))) added.splice(added.indexOf(spec), 1);
    expect(added).toEqual(["./apiMyAdEngine"]);
    expect(files).toEqual(expect.arrayContaining(["components/me/apiMyAdEngine.ts", "components/me/myAdChoice.ts", "lib/api/ads.ts"]));
    expect(files).not.toContain("components/me/firebaseMyAdEngine.ts");
    expect([...staticReach(SRC, ["components/me/MyAdActions.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    expect([...staticReach(SRC, ["components/me/firebaseMyAdEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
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
  // Rows as the database answers core's statement: an approved ad on, with its words for the price, a city and three
  // trades; a paused one with no photo, no city, a number for a price and no words; a refused one with the moderator's
  // note, seeking, a trade the catalogue does not name.
  const ROW = {
    slug: "", title: "", details: "تفاصيل", kind: "offering", price_text: "", price: null, status: "approved",
    review_note: null, is_active: true, owner_visible: true, city_id: 1, posted_at: "2026-10-20T10:00:00Z", expires_at: null,
    photos: [{ uploadId: "u-1", url: "https://files.mokawlon.com/public/images/ad1_b.webp" }, { uploadId: null, url: "https://files.mokawlon.com/public/images/ad1_c.webp" }],
    trade_ids: [3, 5, 8],
  };
  const ROWS = [
    { ...ROW, id: "a-1", slug: "سباكة-a1", title: "سباكة وكهرباء", price_text: "١٢٥٠ ريال قابل للتفاوض", price: "1250" },
    { ...ROW, id: "a-2", slug: "دهان-a2", title: "دهان", is_active: false, photos: [], city_id: null, price: "800.00", trade_ids: [8] },
    { ...ROW, id: "a-3", slug: "عزل-a3", title: "عزل", status: "rejected", review_note: "الصور غير واضحة", kind: "seeking", trade_ids: [99] },
  ];
  async function run(mode: "api" | "firebase", rows: Record<string, unknown>[] | null, phone: string | null = null) {
    server.mode = mode;
    server.rows = rows;
    server.phone = phone;
    server.statements.length = 0;
    server.asked.length = 0;
    const { default: MyAdsPage } = await import("@/app/me/ads/page");
    return MyAdsPage();
  }

  it("on the new backend: core's statement as the visitor, fifty at most; the controls handed the id and the flag; each card a Postgres card linked by its slug; Firebase never asked", async () => {
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const { AdCard } = await import("@/components/AdCard");
    const { Notice } = await import("@/components/me/Notice");
    const page = await run("api", ROWS);
    expect(server.statements).toHaveLength(1);
    expect(server.statements[0].text).toContain("WHERE a.publisher_id = app_account_id() AND a.deleted_at IS NULL");
    expect(server.statements[0].values).toEqual([50]);
    expect(all(page, MyAdActions).map((e) => e.props.ad)).toStrictEqual([
      { id: "a-1", isActive: true }, { id: "a-2", isActive: false }, { id: "a-3", isActive: true },
    ]);
    expect(all(page, AdCard).map((e) => e.props.status)).toEqual(["approved", "approved", "rejected"]);
    expect(all(page, AdCard).map((e) => e.props.ad)).toStrictEqual([
      {
        href: "/ads/%D8%B3%D8%A8%D8%A7%D9%83%D8%A9-a1", title: "سباكة وكهرباء", coverImage: "https://files.mokawlon.com/public/images/ad1_b.webp",
        publisher: "أحد المستخدمين", kindLabel: "أقدّم خدمة", postedAt: new Date("2026-10-20T10:00:00Z"), price: "١٢٥٠ ريال قابل للتفاوض",
        place: "الرياض", trades: ["سباكة", "كهرباء"],
      },
      {
        href: "/ads/%D8%AF%D9%87%D8%A7%D9%86-a2", title: "دهان", coverImage: null, publisher: "أحد المستخدمين", kindLabel: "أقدّم خدمة",
        postedAt: new Date("2026-10-20T10:00:00Z"), price: "800", place: null, trades: ["دهانات"],
      },
      {
        href: "/ads/%D8%B9%D8%B2%D9%84-a3", title: "عزل", coverImage: "https://files.mokawlon.com/public/images/ad1_b.webp",
        publisher: "أحد المستخدمين", kindLabel: "أبحث عن خدمة", postedAt: new Date("2026-10-20T10:00:00Z"), price: null, place: "الرياض", trades: [],
      },
    ]);
    // The refused ad's note reaches its author, as on Firebase.
    expect(all(page, Notice).map((e) => [e.props.title, e.props.body])).toEqual([["مرفوض: عزل", "الصور غير واضحة"]]);
    expect(server.asked).toEqual([
      "asVisitor", "trades 3,5,8", "city 1 district null", "trades 8", "city null district null", "trades 99", "city 1 district null",
    ]);
  });

  it("on the new backend with none published: the empty state and its link to the composer", async () => {
    const { Empty } = await import("@/components/me/MeShell");
    const page = await run("api", []);
    expect(all(page, Empty).map((e) => e.props.text)).toEqual(["لم تنشر أي إعلان ممول بعد"]);
  });

  it("on the new backend with nobody signed in, or a sign-in that has ended: to /login, and back to the list after", async () => {
    await expect(run("api", null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fads");
    expect(server.asked).toEqual(["asVisitor", "redirect /login?next=%2Fme%2Fads"]);
  });

  it("a Firebase build asks Firebase's sign-in and never the new backend; its controls are handed the id and the flag, not the document", async () => {
    await expect(run("firebase", [])).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fads");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fads"]);
    const { adFromJson } = await import("@/lib/models/sponsoredAd");
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const { AdCard } = await import("@/components/AdCard");
    server.firebaseAds = [adFromJson({
      title: "سباكة", kind: "offering", publisherPhone: "+966590008011", publisherName: "مؤسسة", contactPhone: "+966590008011",
      location: "جدة", services: ["سباكة"], price: "500", images: [], date: "2026-10-20T10:00:00Z", status: "approved", isActive: true,
    }, "f-1")];
    const page = await run("firebase", [], "+966590008011");
    expect(server.asked).toEqual(["currentPhone", "firebase myAds +966590008011"]);
    expect(all(page, MyAdActions).map((e) => e.props.ad)).toStrictEqual([{ id: "f-1", isActive: true }]);
    expect(all(page, AdCard).map((e) => (e.props.ad as { href: string; publisher: string }))).toMatchObject([{ href: "/ads/f-1", publisher: "مؤسسة" }]);
    server.firebaseAds = [];
  });
});
