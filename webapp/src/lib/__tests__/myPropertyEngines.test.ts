// منصة مقاولون — the owner's property ads (/me/properties, W-2f): the controls' two engines and the choice between
// them, the controls asking only their engine with the ad's id, the page's two branches, and what a build for the new
// backend downloads with the controls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";

// Firebase's engine writes the ad's document; it is tested against these stand-ins.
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
vi.mock("@/lib/data/properties", () => ({ myProperties: async () => { server.asked.push("firebase myProperties"); return []; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {} }),
}));

const SRC = join(__dirname, "..", "..");
const webapp = (p: string) => readFileSync(join(SRC, "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
/** The function whose import()s run only when asked (codeScan's walk, W-1g): the controls' fetch of their engine. */
const ON_DEMAND: Record<string, string[]> = { "components/properties/myPropertyChoice.ts": ["loadMyPropertyEngine"] };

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

describe("the new backend's writes to an owner's ad", () => {
  it("the flags route with only the keys that change, and the withdrawal", async () => {
    const calls = api({
      "PATCH /api/v1/properties/p-1/flags": [200, { isActive: false, dealStatus: "available" }],
      "DELETE /api/v1/properties/p-1": [204, null],
    });
    const { apiMyPropertyEngine } = await import("@/components/properties/apiMyPropertyEngine");
    expect(await apiMyPropertyEngine.setFlags("p-1", { isActive: false })).toEqual({ ok: true });
    expect(await apiMyPropertyEngine.setFlags("p-1", { dealStatus: "closed" })).toEqual({ ok: true });
    expect(await apiMyPropertyEngine.remove("p-1")).toEqual({ ok: true });
    expect(calls).toEqual([
      { call: "PATCH /api/v1/properties/p-1/flags", body: { isActive: false } },
      { call: "PATCH /api/v1/properties/p-1/flags", body: { dealStatus: "closed" } },
      { call: "DELETE /api/v1/properties/p-1" },
    ]);
  });

  it("a refusal reads as the app's sentence for its code: an ad switched back on with its licence past or missing, one already gone, no answer", async () => {
    const { apiMyPropertyEngine } = await import("@/components/properties/apiMyPropertyEngine");
    // `reload`: the two that mean the page's reading is stale, a licence lapsed or a run ended under it, read the list
    // again so the card is drawn without its switch (rev11's S-b on SWITCH-RUN); the others have nothing to redraw.
    for (const [code, sentence, reload] of [
      ["licence_expired", "انتهت صلاحية رخصة الإعلان", true],
      ["run_ended", "انتهت مدة عرض هذا الإعلان، عدّله وأعد إرساله ليُعرض من جديد", true],
      ["licence_required", "أدخل رقم ترخيص الإعلان العقاري قبل النشر", false],
      ["licence_expiry_required", "أدخل تاريخ انتهاء رخصة الإعلان العقاري قبل النشر", false],
      ["fal_licence_required", "الوسيط يحتاج إلى رخصة فال موثّقة — تحقق منها عبر «تحقق الآن»", false],
    ] as const) {
      api({ "PATCH /api/v1/properties/p-1/flags": [422, { error: { code, field: "adLicenseExpiry" } }] });
      expect(await apiMyPropertyEngine.setFlags("p-1", { isActive: true }), code)
        .toEqual(reload ? { ok: false, message: sentence, reload } : { ok: false, message: sentence });
    }
    api({ "DELETE /api/v1/properties/p-1": [404, { error: { code: "not_found" } }] });
    expect(await apiMyPropertyEngine.remove("p-1")).toEqual({ ok: false, message: "العنصر غير موجود" });
    api({ "DELETE /api/v1/properties/p-1": "throws" });
    expect(await apiMyPropertyEngine.remove("p-1")).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
  });
});

describe("Firebase's writes are the controls', moved", () => {
  it("the ad's document updated with the flags, or deleted; a failure reads as the controls' line", async () => {
    const { firebaseMyPropertyEngine } = await import("@/components/properties/firebaseMyPropertyEngine");
    store.updateDoc.mockResolvedValueOnce(undefined);
    expect(await firebaseMyPropertyEngine.setFlags("p-1", { dealStatus: "reserved" })).toEqual({ ok: true });
    expect(store.doc).toHaveBeenCalledWith("the-db", "properties", "p-1");
    expect(store.updateDoc).toHaveBeenCalledWith("properties/p-1", { dealStatus: "reserved" });
    store.updateDoc.mockRejectedValueOnce(new Error("permission-denied"));
    expect(await firebaseMyPropertyEngine.setFlags("p-1", { isActive: true })).toEqual({ ok: false, message: "تعذر تحديث الإعلان" });
    store.deleteDoc.mockResolvedValueOnce(undefined);
    expect(await firebaseMyPropertyEngine.remove("p-1")).toEqual({ ok: true });
    expect(store.deleteDoc).toHaveBeenCalledWith("properties/p-1");
    store.deleteDoc.mockRejectedValueOnce(new Error("permission-denied"));
    expect(await firebaseMyPropertyEngine.remove("p-1")).toEqual({ ok: false, message: "تعذر حذف الإعلان" });
  });
});

describe("the controls' engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadMyPropertyEngine } = await import("@/components/properties/myPropertyChoice");
      const { apiMyPropertyEngine } = await import("@/components/properties/apiMyPropertyEngine");
      const { firebaseMyPropertyEngine } = await import("@/components/properties/firebaseMyPropertyEngine");
      expect(await loadMyPropertyEngine(), String(built)).toBe(want === "api" ? apiMyPropertyEngine : firebaseMyPropertyEngine);
    }
  });

  it("reached by import() alone: both engines named, neither loaded with the chooser but by its loader, declared on demand", () => {
    const file = join(SRC, "components/properties/myPropertyChoice.ts");
    const both = ["./apiMyPropertyEngine", "./firebaseMyPropertyEngine"];
    expect(specifiers(file)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(file, new Set(ON_DEMAND["components/properties/myPropertyChoice.ts"])), engine).not.toContain(engine);
    expect(staticSpecifiers(file)).toEqual(expect.arrayContaining(both));
  });
});

describe("the controls", () => {
  const controls = webapp("src/components/properties/MyPropertyActions.tsx");

  it("ask only their engine, by the ad's id, and refresh the page when it is done; the card they sit in shows a view count only when there is one", () => {
    expect(controls).toContain("export function MyPropertyActions({ property }: { property: MyPropertyRow }) {");
    expect(controls).toContain("const done = await (await loadMyPropertyEngine()).setFlags(property.id, flags);");
    expect(controls).toContain("const done = await (await loadMyPropertyEngine()).remove(property.id);");
    // A refusal is said in the site's toast (sayAlert: showAlertToast's four seconds), not kept on the card.
    expect(controls.match(/if \(done\.ok\) router\.refresh\(\);\s+else sayAlert\(done\.message\);/g)).toHaveLength(1);
    expect(controls).toMatch(/setFlags\(property\.id, flags\);\s+if \(done\.ok\) router\.refresh\(\);\s+else \{\s+sayAlert\(done\.message\);\s+if \(done\.reload\) router\.refresh\(\);\s+\}/);
    expect(webapp("src/components/properties/MyPropertyCard.tsx")).toContain("{view.views !== null && (");
    expect(controls).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|updateDoc|deleteDoc/);
  });

  it("reach no Firebase package in a build for the new backend, with the page or by what a write fetches", () => {
    const { files, packages } = staticReach(SRC, ["components/properties/MyPropertyActions.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter((spec) => isFirebase(spec) || spec === COMPUTED)).toEqual([]);
    // CONTROL: what the build adds is the chooser's api side, exactly, and the walk follows it down to the API's client.
    const choice = join(SRC, "components/properties/myPropertyChoice.ts");
    const added = staticSpecifiers(choice, new Set(ON_DEMAND["components/properties/myPropertyChoice.ts"]), { src: SRC });
    for (const spec of staticSpecifiers(choice, new Set(ON_DEMAND["components/properties/myPropertyChoice.ts"]))) added.splice(added.indexOf(spec), 1);
    expect(added).toEqual(["./apiMyPropertyEngine"]);
    expect(files).toEqual(expect.arrayContaining(["components/properties/apiMyPropertyEngine.ts", "components/properties/myPropertyChoice.ts", "lib/api/properties.ts"]));
    expect(files).not.toContain("components/properties/firebaseMyPropertyEngine.ts");
    expect([...staticReach(SRC, ["components/properties/MyPropertyActions.tsx"], ON_DEMAND).packages.keys()].filter(isFirebase)).toEqual([]);
    expect([...staticReach(SRC, ["components/properties/firebaseMyPropertyEngine.ts"]).packages.keys()]).toContain("firebase/firestore");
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
  // Rows as the database answers core's statement: an approved ad on show, an approved ad whose licence has passed, a
  // rejected one with the moderator's note, and a wanted ad (no licence asked).
  const ROW = {
    slug: "", title: "", property_type: "apartment", offer_type: "sale", offer_group: "sale", price: "450000",
    status: "approved", review_note: null, deal_status: "available", is_active: true, owner_visible: true,
    ad_license_number: "7200000001", ad_license_expiry: "2099-01-01", licence_lapsed: false,
    cover_image: "https://files.mokawlon.com/public/images/t2_a.webp", photos: "3", posted_at: "2026-10-20T10:00:00Z", expires_at: null,
  };
  const ROWS = [
    { ...ROW, id: "p-1", slug: "شقة-p1", title: "شقة للبيع", views: "12" },
    { ...ROW, id: "p-2", slug: "فيلا-p2", title: "فيلا للإيجار", offer_type: "rent", offer_group: "rent", price: null, ad_license_expiry: "2020-01-01", licence_lapsed: true, cover_image: null },
    { ...ROW, id: "p-3", slug: "أرض-p3", title: "أرض", status: "rejected", review_note: "الصور غير واضحة", is_active: false },
    { ...ROW, id: "p-4", slug: "مطلوب-p4", title: "مطلوب شقة", offer_type: "wanted", offer_group: "wanted", ad_license_number: null, ad_license_expiry: null },
  ];
  async function run(mode: "api" | "firebase", rows: Record<string, unknown>[] | null, cursor?: string, deal?: string) {
    server.mode = mode;
    server.rows = rows;
    server.statements.length = 0;
    server.asked.length = 0;
    const { default: MyPropertiesPage } = await import("@/app/me/properties/page");
    return MyPropertiesPage({ searchParams: Promise.resolve({ ...(cursor === undefined ? {} : { cursor }), ...(deal === undefined ? {} : { deal }) }) });
  }

  it("on the new backend: core's statement as the visitor, fifty at most; the controls handed id, status, the flags and the board's own count (VIEW-COUNTS); each card linked by its slug when the board shows it and by its id when not; the rejected and the lapsed told inside their cards; Firebase never asked", async () => {
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    const page = await run("api", ROWS);
    const cards = all(page, MyPropertyCard).map((e) => e.props as { view: { href: string | null; views: number | null }; row: unknown; notices: Array<{ kind: string }> });
    expect(server.statements).toHaveLength(1);
    expect(server.statements[0].text).toContain("WHERE p.owner_id = app_account_id()\n        AND (p.deleted_at IS NULL OR my_content_taken_down('property', p.id, p.deleted_at))");
    // Fifty, and the one that says there is another page; no cursor on the first (MINE-CURSOR).
    expect(server.statements[0].values).toEqual([51, null, null, null]);
    expect(cards.map((c) => c.row)).toStrictEqual([
      { id: "p-1", status: "approved", isActive: true, dealStatus: "available", views: 12, runOver: false, falHidden: false, editLabel: "تعديل" },
      // Its licence lapsed: no «إعادة التشغيل» or «إيقاف مؤقت», which cure nothing (rev11, PILL-SIBLINGS); its edit is a
      // resend (`needsFreshLicence`).
      { id: "p-2", status: "approved", isActive: true, dealStatus: "available", views: 0, runOver: true, falHidden: false, editLabel: "تعديل وإعادة الإرسال" },
      { id: "p-3", status: "rejected", isActive: false, dealStatus: "available", views: 0, runOver: false, falHidden: false, editLabel: "تعديل وإعادة الإرسال" },
      { id: "p-4", status: "approved", isActive: true, dealStatus: "available", views: 0, runOver: false, falHidden: false, editLabel: "تعديل" },
    ]);
    expect(cards.map((c) => [c.view.href, c.view.views])).toEqual([
      ["/properties/%D8%B4%D9%82%D8%A9-p1", 12], ["/properties/p-2", 0], ["/properties/p-3", 0], ["/properties/%D9%85%D8%B7%D9%84%D9%88%D8%A8-p4", 0],
    ]);
    // Inside each card, in the app's order: the live ad's deal line; the lapsed licence; the refusal; none on a wanted ad.
    expect(cards.map((c) => c.notices.map((n) => n.kind))).toEqual([["dealHint"], ["licence"], ["rejected"], []]);
    expect(server.asked).toEqual(["asVisitor"]);
  });

  it("TAKEDOWN-RO (0384): an ad a report's takedown hid is drawn read-only — its title, cover and price under the mark, no link, no control, no notice; the others as ever", async () => {
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    // Hidden while rejected with a note, which would otherwise be told and offered an edit.
    const page = await run("api", [ROWS[0], { ...ROWS[2], id: "p-9", title: "شقة مخفية", taken_down: true }]);
    const cards = all(page, MyPropertyCard).map((e) => e.props as { view: Record<string, unknown>; row: { id: string } | null; notices: unknown[]; index: number });
    expect(cards.map((c) => [c.view.id, c.view.href, c.view.takenDown, c.view.pill === null, c.row?.id ?? null, c.notices.length, c.index])).toEqual([
      ["p-1", "/properties/%D8%B4%D9%82%D8%A9-p1", false, false, "p-1", 1, 0],
      ["p-9", null, true, true, null, 0, 1],
    ]);
    expect([cards[1].view.title, cards[1].view.coverImage, cards[1].view.price]).toEqual(["شقة مخفية", "https://files.mokawlon.com/public/images/t2_a.webp", "450,000"]);
    const html = renderToStaticMarkup(createElement(MyPropertyCard, cards[1] as never));
    expect(html).toContain("أُخفي بعد مراجعة بلاغ");
    expect(html).toContain("شقة مخفية");
    expect(html).not.toMatch(/<a\b|href=|data-actions/);
  });

  it("MINE-CURSOR: a page past the fiftieth by G12's own cursor (`?cursor=`), «عقارات أقدم» to the next while core hands one back and none on the last; a cursor that is not G12's, or one past rows since removed, back to the first page", async () => {
    const { AppLink } = await import("@/components/nav/AppLink");
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-20 10:00:00.123456+00", id = "0e000000-0000-4000-8000-000000000051";
    const older = (page: unknown) => all(page, AppLink).filter((e) => e.props.children === "عقارات أقدم").map((e) => String(e.props.href));
    // Fifty-one rows as the database answers: fifty drawn, and the one that says there is another page.
    const first = await run("api", Array.from({ length: 51 }, (_, i) => ({ ...ROW, id: `p-${i}`, slug: `s-${i}`, title: `عقار ${i}`, sort_key: at })));
    expect(server.statements[0].values).toEqual([51, null, null, null]);
    expect(all(first, MyPropertyCard)).toHaveLength(50);
    expect(older(first)).toEqual([`/me/properties?cursor=${encodeURIComponent(encodeCursor("G12", at, "p-49"))}`]);
    // The next page: the cursor reaches core as its id and key, and the last page has no link.
    const last = await run("api", ROWS, encodeCursor("G12", at, id));
    expect(server.statements[0].values).toEqual([51, id, at, null]);
    expect(older(last)).toEqual([]);
    // Not G12's: a board's cursor names its sort, a sibling list's names that list (H9), and /chats' and the moderators'
    // queues' name none, the shape every owner list minted before rev11's MC-a. And past rows since removed. Each the first
    // page, by a redirect.
    await expect(run("api", ROWS, encodeCursor("newest", at, id))).rejects.toThrow("NEXT_REDIRECT /me/properties");
    for (const other of ["H9", null]) await expect(run("api", ROWS, encodeCursor(other, at, id))).rejects.toThrow("NEXT_REDIRECT /me/properties");
    expect(server.statements.length === 0).toBe(true);
    await expect(run("api", [], encodeCursor("G12", at, id))).rejects.toThrow("NEXT_REDIRECT /me/properties");
    expect(server.asked).toContain("redirect /me/properties");
  });

  it("on the new backend, an ad the board hides for its owner's suspension or for a run that is over links by its id, which the page answers to its owner alone", async () => {
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    const page = await run("api", [
      { ...ROW, id: "p-5", slug: "شقة-p5", title: "شقة", owner_visible: false },
      { ...ROW, id: "p-6", slug: "دور-p6", title: "دور", expires_at: "2020-01-01T00:00:00Z" },
      { ...ROW, id: "p-7", slug: "محل-p7", title: "محل", deal_status: "closed" },
      { ...ROW, id: "p-8", slug: "مكتب-p8", title: "مكتب", is_active: false },
      // The row the worker's licence sweep leaves (swept-rows.json): switched off, its licence lapsed — the licence.
      { ...ROW, id: "p-9", slug: "شقة-p9", title: "شقة", is_active: false, ad_license_expiry: "2020-01-01", licence_lapsed: true },
      // Closed, its run over too: the deal is what it says — and no switch, which would cure nothing (rev22's F1).
      { ...ROW, id: "p-10", slug: "أرض-p10", title: "أرض", deal_status: "closed", expires_at: "2020-01-01T00:00:00Z" },
      // Closed, its licence lapsed: the same (its switch answered 422 licence_expired, a dead action).
      { ...ROW, id: "p-11", slug: "فيلا-p11", title: "فيلا", deal_status: "closed", ad_license_expiry: "2020-01-01", licence_lapsed: true },
    ]);
    const cards = all(page, MyPropertyCard).map((e) => e.props as { view: { href: string; pill: { label: string } }; row: { id: string; runOver: boolean } });
    expect(cards.map((c) => [c.view.href, c.view.pill.label]))
      .toEqual([
        ["/properties/p-5", "منشور"], ["/properties/p-6", "منتهي الصلاحية"],
        // The swept row reads as the sweep's notice says it (the app's kLicenceHiddenStatus, 650525ef / 0484).
        ["/properties/p-7", "تم البيع / التأجير"], ["/properties/p-8", "متوقف مؤقتًا"], ["/properties/p-9", "مخفي حتى تجديد ترخيص الإعلان"],
        ["/properties/p-10", "تم البيع / التأجير"], ["/properties/p-11", "تم البيع / التأجير"],
      ]);
    // The controls are told when switching it on or off cures nothing: a run that is over, or a lapsed licence — closed
    // or not (rev22's F1 on PILL-SIBLINGS).
    expect(cards.map((c) => [c.row.id, c.row.runOver]))
      .toEqual([["p-5", false], ["p-6", true], ["p-7", false], ["p-8", false], ["p-9", true], ["p-10", true], ["p-11", true]]);
  });

  it("0484: an ad its broker's FAL ending hid reads «مخفي حتى تجديد رخصة فال», tells its box with the FAL's check, and offers no switch", async () => {
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    const { actionsMenuOf } = await import("@/lib/models/myProperty");
    const page = await run("api", [{ ...ROWS[0], fal_hidden: true }, { ...ROWS[0], id: "p-2", slug: "s-2", fal_hidden: false }]);
    const cards = all(page, MyPropertyCard).map((e) => e.props as { view: { pill: { label: string } }; row: { falHidden: boolean; runOver: boolean; status: string }; notices: Array<{ kind: string }> });
    expect(cards.map((c) => [c.view.pill.label, c.row.falHidden, c.notices.map((n) => n.kind), actionsMenuOf(c.row)])).toEqual([
      ["مخفي حتى تجديد رخصة فال", true, ["falHidden", "dealHint"], ["deal", "remove"]],
      ["منشور", false, ["dealHint"], ["switch", "deal", "remove"]],
    ]);
  });

  it("the deal chips: core's own filter by `?deal=`, the chip shown, the next page under it, and the chip's own empty words", async () => {
    const { MineDealChips } = await import("@/components/properties/MyPropertiesChrome");
    const { AppLink } = await import("@/components/nav/AppLink");
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-20 10:00:00.123456+00";
    const closed = await run("api", Array.from({ length: 51 }, (_, i) => ({ ...ROW, id: `p-${i}`, slug: `s-${i}`, deal_status: "closed", sort_key: at })), undefined, "closed");
    expect(server.statements[0].values).toEqual([51, null, null, "closed"]);
    expect(all(closed, MineDealChips).map((e) => e.props.deal)).toEqual(["closed"]);
    expect(all(closed, AppLink).filter((e) => e.props.children === "عقارات أقدم").map((e) => String(e.props.href)))
      .toEqual([`/me/properties?deal=closed&cursor=${encodeURIComponent(encodeCursor("G12", at, "p-49"))}`]);
    // A word that is no chip is «الكل».
    await run("api", ROWS, undefined, "sold");
    expect(server.statements[0].values).toEqual([51, null, null, null]);
    // No ad under a chip: the chips stay, and the chip's words; no ad at all: no chips (nothing to filter).
    const none = await run("api", [], undefined, "open");
    expect(all(none, "p").map((e) => e.props.children)).toContain("لا توجد عقارات مفتوحة");
    expect(all(none, MineDealChips)).toHaveLength(1);
    expect(all(await run("api", []), MineDealChips)).toHaveLength(0);
    // A Firebase build lists every ad, as it did: no chips, whatever the address says.
    await expect(run("firebase", [], undefined, "closed")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fproperties");
  });

  it("reads each licence as core does: the site's isLicenceExpired agrees with core's licence_lapsed on the day it turns, the day before, none, and a wanted ad", async () => {
    const { isLicenceExpired, propertyFromJson } = await import("@/lib/models/property");
    const day = (offset: number) => new Date(Date.parse("2026-10-23T12:00:00+03:00") + offset * 86_400_000).toISOString().slice(0, 10);
    const now = Date.parse("2026-10-23T12:00:00+03:00");
    // Core's rule (LICENCE_LAPSED_SQL): not wanted, and the expiry none or on or before Riyadh's today.
    for (const [expiry, group, lapsed] of [[day(0), "sale", true], [day(1), "sale", false], [day(-1), "rent", true], [null, "sale", true], [null, "wanted", false]] as const) {
      const p = propertyFromJson({ offerGroup: group, adLicenseExpiry: expiry ? `${expiry}T00:00:00+03:00` : "" }, "p");
      expect(isLicenceExpired(p, now), `${expiry} ${group}`).toBe(lapsed);
    }
  });

  it("on the new backend with nobody signed in, or a sign-in that has ended: to /login, and back to the list after", async () => {
    await expect(run("api", null)).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fproperties");
    expect(server.asked).toEqual(["asVisitor", "redirect /login?next=%2Fme%2Fproperties"]);
  });

  it("a Firebase build asks Firebase's sign-in and never the new backend", async () => {
    await expect(run("firebase", [])).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fproperties");
    expect(server.asked).toEqual(["currentPhone", "redirect /login?next=%2Fme%2Fproperties"]);
  });
});
