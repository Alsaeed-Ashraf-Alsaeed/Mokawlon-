// منصة مقاولون — the publisher's sponsored ads (/me/ads, W-5a): the controls' two engines and the choice between them,
// the controls asking only their engine with the ad's id, the page's two branches, and what a build for the new backend
// downloads with the controls. And the renewal (R22-W13-2): the door it asks, each refusal's line, which controls an
// ad's run gets, and the publisher's reading of it on each card.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COMPUTED, specifiers, staticReach, staticSpecifiers } from "./codeScan";
import { TOGGLE_FAILED } from "@/components/me/myAdEngine";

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
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib", p), "utf8");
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

  it("switched on over a run that ended while the page was open: I5's own sentence, «أعد نشره», and the list read again (rev11's S-a, S-b on SWITCH-RUN)", async () => {
    const { apiMyAdEngine } = await import("@/components/me/apiMyAdEngine");
    api({ "PATCH /api/v1/ads/a-1/active": [422, { error: { code: "ad_run_ended" } }] });
    expect(await apiMyAdEngine.setActive("a-1", true)).toEqual({ ok: false, message: "انتهت مدة عرض هذا الإعلان، أعد نشره ليُعرض من جديد", reload: true });
    // The code is the route's own, and not the listings' `run_ended`, whose sentence sends the owner to an edit.
    const routes = webapp("../backend/api/src/ad-routes.ts");
    expect(routes).toContain("return out.outcome === 'run_ended' ? fail(reply, 422, 'ad_run_ended') : fail(reply, 404, 'not_found');");
    expect(routes).not.toContain("fail(reply, 422, 'run_ended')");
  });

  it("the renewal: I12 with an empty body, by the ad's id; an ad that moved under the page in its own line and the list read again", async () => {
    const { apiMyAdEngine } = await import("@/components/me/apiMyAdEngine");
    const calls = api({ "POST /api/v1/ads/a%2F1/renew": [200, { id: "a/1", status: "pending" }] });
    expect(await apiMyAdEngine.renew!("a/1")).toEqual({ ok: true });
    expect(calls).toEqual([{ call: "POST /api/v1/ads/a%2F1/renew", body: {} }]);
    const renew = (answer: Answer) => (api({ "POST /api/v1/ads/a-1/renew": answer }), apiMyAdEngine.renew!("a-1"));
    // Renewed from another device, or its run not over: the sentence both front ends share for the reason.
    expect(await renew([409, { error: { code: "conflict", reason: "not_renewable" } }]))
      .toEqual({ ok: false, message: "هذا الإعلان أُرسل للمراجعة أو لم تنتهِ مدته بعد", reload: true });
    // Withdrawn from another device, or never this account's.
    expect(await renew([404, { error: { code: "not_found" } }])).toEqual({ ok: false, message: "لم يعد هذا الإعلان موجودًا", reload: true });
    // The 503 as the API's sentence says it; the list not read again, nothing having moved.
    expect(await renew([503, { error: { code: "unavailable" } }])).toEqual({ ok: false, message: "الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا" });
    // Anything else is the renewal's own line, not the API's: no answer, a 500, a 400, a conflict for another reason.
    for (const answer of ["throws", [500, { error: { code: "internal" } }], [400, { error: { code: "invalid" } }],
      [409, { error: { code: "conflict", reason: "not_pending" } }], [500, null]] as Answer[]) {
      expect(await renew(answer), JSON.stringify(answer)).toEqual({ ok: false, message: "تعذر إعادة النشر، حاول مرة أخرى" });
    }
  });

  it("the renewal: a sign-in refused is said as the sign-in's own sentences say it, the list not read again", async () => {
    // The door's answer stood in: the client's refresh between a 401 and its second send is its own (apiRequest).
    const answer = { current: null as unknown };
    vi.doMock("@/lib/api/ads", async (original) => ({ ...(await original<object>()), renewAd: async () => answer.current }));
    try {
      const { apiMyAdEngine } = await import("@/components/me/apiMyAdEngine");
      const said: Record<string, string> = {
        unauthenticated: "سجّل دخولك للمتابعة", token_expired: "انتهت الجلسة، سجّل دخولك مرة أخرى",
        token_invalid: "انتهت الجلسة، سجّل دخولك مرة أخرى", session_revoked: "تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى",
      };
      for (const [code, message] of Object.entries(said)) {
        answer.current = { ok: false, status: 401, error: { code } };
        expect(await apiMyAdEngine.renew!("a-1"), code).toEqual({ ok: false, message });
      }
      // CONTROL: the stand-in is what the engine asked, not the real door.
      answer.current = { ok: false, status: 401, error: { code: "forbidden" } };
      expect(await apiMyAdEngine.renew!("a-1")).toEqual({ ok: false, message: "تعذر إعادة النشر، حاول مرة أخرى" });
    } finally {
      vi.doUnmock("@/lib/api/ads");
    }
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

  it("and it renews nothing: the Firebase build's renewal is the old build's, left (R22-W13-2)", async () => {
    const { firebaseMyAdEngine } = await import("@/components/me/firebaseMyAdEngine");
    expect(firebaseMyAdEngine.renew).toBeUndefined();
    expect("renew" in firebaseMyAdEngine).toBe(false);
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

  it("ask only their engine, by the ad's id, and refresh the page only when it is done; the switch's failure and a deletion's in the app's toast", () => {
    expect(controls).toContain("export function MyAdActions({ ad }: { ad: MyAdRow }) {");
    expect(controls).toContain("const done = await (await loadMyAdEngine()).setActive(ad.id, isActive);");
    expect(controls).toContain("const done = await (await loadMyAdEngine()).remove(ad.id);");
    expect(controls).toMatch(/remove\(ad\.id\);\s+if \(done\.ok\) \{\s+sayDone\(MY_AD_DELETE\.done\);\s+router\.refresh\(\);\s+\} else sayAlert\(done\.message\);/);
    // The switch's refusal reads the list again when its engine says the ad moved (its run ended under the page).
    expect(controls).toMatch(/setActive\(ad\.id, isActive\);\s+if \(done\.ok\) router\.refresh\(\);\s+else \{\s+sayAlert\(done\.message\);\s+if \(done\.reload\) router\.refresh\(\);\s+\}/);
    // The app's `_togglePause`: showAlertToast(writeFailureText(…, otherwise: 'تعذر تنفيذ الإجراء')), never «عقاراتي»'s word.
    expect(dart("ui/pages/my_sponsored_ads_page.dart")).toContain(
      `if (!ok) showAlertToast(writeFailureText(_failure(cubit), otherwise: '${TOGGLE_FAILED}'), context);`);
    expect(controls).toMatch(/catch \{\s+sayAlert\(TOGGLE_FAILED\);/);
    expect(controls).not.toMatch(/setError|role="alert"|UPDATE_FAILED/);
    expect(controls).toMatch(/catch \{\s+sayAlert\(DELETE_FAILED\);/);
    expect(controls).toContain("onClick={() => setActive(!ad.isActive)}");
    expect(controls).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|updateDoc|deleteDoc/);
  });

  it("renew after the app's question, by the ad's id; the sent toast and the page read again when done; a refusal's toast, and the list read again only when the ad moved", () => {
    expect(controls).not.toMatch(/\bconfirm\(/);
    expect(controls).toContain('onClick={() => setAsking("renew")}');
    expect(controls).toContain('askFirst({ open: asking === "renew", words: MY_AD_RENEW, tone: "default", onConfirm: () => void renew(), onClose: close })');
    expect(controls).toContain("const done = engine.renew ? await engine.renew(ad.id) : { ok: false as const, message: RENEW_FAILED };");
    expect(controls).toMatch(/if \(done\.ok\) \{\s+sayDone\(MY_AD_RENEW\.done\);\s+router\.refresh\(\);\s+\} else \{\s+sayAlert\(done\.message\);\s+if \(done\.reload\) router\.refresh\(\);\s+\}/);
    expect(controls).toMatch(/catch \{\s+sayAlert\(RENEW_FAILED\);/);
  });

  it("drawn by the ad's run, in the app's order: «حذف», «تعديل», then a switch only on a run that is going, «إعادة النشر» only on an approved one that has ended, where the build renews", async () => {
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const drawn = (ad: Record<string, unknown>) => {
      const html = renderToStaticMarkup(createElement(MyAdActions, { ad: { id: "a-1", isActive: true, approved: true, ended: false, renewable: false, ...ad } as never }));
      // Each control's own words, in the order the row draws them.
      return [...html.matchAll(/<(?:button|a)\b[^>]*>(?:<svg\b[\s\S]*?<\/svg>)?([^<]+)<\/(?:button|a)>/g)].map((m) => m[1]);
    };
    expect(drawn({})).toEqual(["حذف", "تعديل", "إيقاف مؤقت"]);
    expect(drawn({ isActive: false })).toEqual(["حذف", "تعديل", "تشغيل"]);
    // Ended: the sweep has switched it off, and a switch would have nothing behind it.
    expect(drawn({ isActive: false, ended: true, renewable: true })).toEqual(["حذف", "تعديل", "إعادة النشر"]);
    expect(drawn({ isActive: true, ended: true, renewable: true })).toEqual(["حذف", "تعديل", "إعادة النشر"]);
    // Ended on a build that does not renew (Firebase's): neither.
    expect(drawn({ isActive: false, ended: true, renewable: false })).toEqual(["حذف", "تعديل"]);
    // Waiting or refused: neither, an ended window or not.
    for (const ended of [false, true]) {
      expect(drawn({ approved: false, ended, renewable: true }), String(ended)).toEqual(["حذف", "تعديل"]);
      expect(drawn({ approved: false, isActive: false, ended }), String(ended)).toEqual(["حذف", "تعديل"]);
    }
  });

  it("the row is the app's `_ownerControls`: its words in its order, read back from the Dart", () => {
    const row = dart("ui/pages/my_sponsored_ads_page.dart");
    const controls = row.slice(row.indexOf("Widget _ownerControls("), row.indexOf("Widget _statusLine("));
    const labels = [...controls.matchAll(/_small\(\s*label: (?:'([^']+)'|ad\.isActive \? '([^']+)' : '([^']+)')/g)].map((m) => m[1] ?? `${m[2]}|${m[3]}`);
    // CONTROL: the app's four doors, the switch's two words as one.
    expect(labels).toEqual(["حذف", "تعديل", "إعادة النشر", "إيقاف مؤقت|تشغيل"]);
    // «Spacer()» after «تعديل»: the renewal and the switch sit at the row's end.
    expect(controls.indexOf("const Spacer()")).toBeGreaterThan(controls.indexOf("label: 'تعديل'"));
    expect(controls.indexOf("const Spacer()")).toBeLessThan(controls.indexOf("label: 'إعادة النشر'"));
  });

  it("each of the row's doors is the app's outlined pill, 44px for a phone's finger and 36px from sm up, the last one pushed to the row's end", async () => {
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    for (const ad of [{ ended: false }, { ended: true, renewable: true }]) {
      const html = renderToStaticMarkup(createElement(MyAdActions, { ad: { id: "a-1", isActive: true, approved: true, renewable: false, ...ad } as never }));
      const doors = [...html.matchAll(/<(?:button|a)\b[^>]*?class="([^"]*)"/g)].map((m) => m[1].split(/\s+/));
      expect(doors).toHaveLength(3);
      // Drawn in the order written: no reversed row, no door moved by `order-*`.
      expect(html).toMatch(/^<div data-ad-row="" class="flex flex-wrap items-center gap-2">/);
      expect(doors.flat().filter((k) => /(?:^|:)order-|reverse/.test(k))).toEqual([]);
      for (const c of doors) {
        expect(c).toEqual(expect.arrayContaining(["inline-flex", "items-center", "min-h-9", "max-sm:min-h-11", "rounded-xl", "border", "active:scale-[0.97]"]));
        expect(c.find((k) => k.startsWith("transition-["))).toMatch(/\bscale\b/);
      }
      // «حذف» in the site's danger red (the app's redAccent), never Tailwind's own red; the end one in the brand's green.
      expect(doors[0]).toContain("text-danger");
      expect(doors.flat().filter((k) => /red-\d/.test(k))).toEqual([]);
      expect(doors[2]).toEqual(expect.arrayContaining(["ms-auto", "text-accent"]));
      expect(doors[1]).not.toContain("ms-auto");
    }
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
  async function run(mode: "api" | "firebase", rows: Record<string, unknown>[] | null, phone: string | null = null, cursor?: string) {
    server.mode = mode;
    server.rows = rows;
    server.phone = phone;
    server.statements.length = 0;
    server.asked.length = 0;
    const { default: MyAdsPage } = await import("@/app/me/ads/page");
    return MyAdsPage({ searchParams: Promise.resolve(cursor === undefined ? {} : { cursor }) });
  }

  it("MINE-CURSOR: a page past the fiftieth by I8's own cursor (`?cursor=`), «إعلانات أقدم» to the next while core hands one back and none on the last; a cursor that is not I8's, or one past rows since removed, back to the first page", async () => {
    const { AppLink } = await import("@/components/nav/AppLink");
    const { AdCard } = await import("@/components/AdCard");
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-20 10:00:00.123456+00", id = "0e000000-0000-4000-8000-000000000051";
    const older = (page: unknown) => all(page, AppLink).filter((e) => e.props.children === "إعلانات أقدم").map((e) => String(e.props.href));
    // Fifty-one rows as the database answers: fifty drawn, and the one that says there is another page.
    const first = await run("api", Array.from({ length: 51 }, (_, i) => ({ ...ROW, id: `a-${i}`, slug: `s-${i}`, title: `إعلان ${i}`, sort_key: at })));
    expect(server.statements[0].values).toEqual([51, null, null]);
    expect(all(first, AdCard)).toHaveLength(50);
    expect(older(first)).toEqual([`/me/ads?cursor=${encodeURIComponent(encodeCursor("I8", at, "a-49"))}`]);
    // The next page: the cursor reaches core as its id and key, and the last page has no link.
    const last = await run("api", ROWS, null, encodeCursor("I8", at, id));
    expect(server.statements[0].values).toEqual([51, id, at]);
    expect(older(last)).toEqual([]);
    // Not I8's: a board's cursor names its sort, a sibling list's names that list (D9), and /chats' and the moderators'
    // queues' name none, the shape every owner list minted before rev11's MC-a. And past rows since removed. Each the first
    // page, by a redirect.
    await expect(run("api", ROWS, null, encodeCursor("newest", at, id))).rejects.toThrow("NEXT_REDIRECT /me/ads");
    for (const other of ["D9", null]) await expect(run("api", ROWS, null, encodeCursor(other, at, id))).rejects.toThrow("NEXT_REDIRECT /me/ads");
    expect(server.statements.length === 0).toBe(true);
    await expect(run("api", [], null, encodeCursor("I8", at, id))).rejects.toThrow("NEXT_REDIRECT /me/ads");
    expect(server.asked).toContain("redirect /me/ads");
  });

  it("on the new backend: core's statement as the visitor, fifty at most; the controls handed what they draw by; each card a Postgres card linked by its slug; Firebase never asked", async () => {
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const { AdCard } = await import("@/components/AdCard");
    const { Notice } = await import("@/components/me/Notice");
    const page = await run("api", ROWS);
    expect(server.statements).toHaveLength(1);
    expect(server.statements[0].text).toContain("WHERE a.publisher_id = app_account_id()\n        AND (a.deleted_at IS NULL OR my_content_taken_down('sponsoredAd', a.id, a.deleted_at))");
    // Fifty, and the one that says there is another page; no cursor on the first (MINE-CURSOR).
    expect(server.statements[0].values).toEqual([51, null, null]);
    expect(all(page, MyAdActions).map((e) => e.props.ad)).toStrictEqual([
      { id: "a-1", isActive: true, approved: true, ended: false, renewable: false },
      { id: "a-2", isActive: false, approved: true, ended: false, renewable: false },
      { id: "a-3", isActive: true, approved: false, ended: false, renewable: false },
    ]);
    expect(all(page, AdCard).map((e) => e.props.status)).toEqual(["approved", "approved", "rejected"]);
    expect(all(page, AdCard).map((e) => e.props.statusLabel)).toEqual(["معروض الآن", "متوقف مؤقتًا", "مرفوض"]);
    expect(all(page, AdCard).map((e) => e.props.ad)).toStrictEqual([
      {
        href: "/ads/%D8%B3%D8%A8%D8%A7%D9%83%D8%A9-a1", title: "سباكة وكهرباء", coverImage: "https://files.mokawlon.com/public/images/ad1_b.webp",
        publisher: "أحد المستخدمين", kindLabel: "يقدم خدمة", postedAt: new Date("2026-10-20T10:00:00Z"), price: "١٢٥٠ ريال قابل للتفاوض",
        place: "الرياض", trades: ["سباكة", "كهرباء"],
      },
      {
        href: "/ads/%D8%AF%D9%87%D8%A7%D9%86-a2", title: "دهان", coverImage: null, publisher: "أحد المستخدمين", kindLabel: "يقدم خدمة",
        postedAt: new Date("2026-10-20T10:00:00Z"), price: "800", place: null, trades: ["دهانات"],
      },
      {
        href: "/ads/%D8%B9%D8%B2%D9%84-a3", title: "عزل", coverImage: "https://files.mokawlon.com/public/images/ad1_b.webp",
        publisher: "أحد المستخدمين", kindLabel: "يبحث عن", postedAt: new Date("2026-10-20T10:00:00Z"), price: null, place: "الرياض", trades: [],
      },
    ]);
    // The refused ad's note reaches its author, as on Firebase.
    expect(all(page, Notice).map((e) => [e.props.title, e.props.body])).toEqual([["مرفوض: عزل", "الصور غير واضحة"]]);
    expect(server.asked).toEqual([
      "asVisitor", "trades 3,5,8", "city 1 district null", "trades 8", "city null district null", "trades 99", "city 1 district null",
    ]);
  });

  it("on the new backend, by each ad's run (R22-W13-2): ended at or before the page's now, «انتهت المدة» before a pause, days left; «إعادة النشر» for an approved one that has ended", async () => {
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const { AdCard } = await import("@/components/AdCard");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-30T12:00:00Z"));
    try {
      const at = (iso: string) => ({ ...ROW, slug: "x", title: "x", trade_ids: [] as number[], expires_at: iso });
      const page = await run("api", [
        // Ended yesterday, switched off by the sweep (0100): its run's end, not a pause.
        { ...at("2026-10-29T12:00:00.000Z"), id: "e-1", is_active: false },
        // Ended this instant, the sweep not run yet.
        { ...at("2026-10-30T12:00:00.000Z"), id: "e-2" },
        // A day and a half left: two; half an hour left: one, not none.
        { ...at("2026-11-01T00:00:00.000Z"), id: "e-3" },
        { ...at("2026-10-30T12:30:00.000Z"), id: "e-4" },
        // Paused with its run still going.
        { ...at("2026-11-05T12:00:00.000Z"), id: "e-5", is_active: false },
        // A renewal waiting (no run held), and a refused ad whose window had ended: neither is offered a renewal.
        { ...ROW, slug: "x", title: "x", trade_ids: [], id: "e-6", status: "pending", expires_at: null },
        { ...at("2026-10-01T00:00:00.000Z"), id: "e-7", status: "rejected", review_note: "" },
      ]);
      expect(all(page, AdCard).map((e) => e.props.statusLabel)).toEqual([
        "انتهت المدة", "انتهت المدة", "معروض · متبقٍ 2 يوم", "معروض · متبقٍ 1 يوم", "متوقف مؤقتًا", "قيد المراجعة", "مرفوض",
      ]);
      expect(all(page, MyAdActions).map((e) => e.props.ad)).toStrictEqual([
        { id: "e-1", isActive: false, approved: true, ended: true, renewable: true },
        { id: "e-2", isActive: true, approved: true, ended: true, renewable: true },
        { id: "e-3", isActive: true, approved: true, ended: false, renewable: false },
        { id: "e-4", isActive: true, approved: true, ended: false, renewable: false },
        { id: "e-5", isActive: false, approved: true, ended: false, renewable: false },
        { id: "e-6", isActive: true, approved: false, ended: false, renewable: false },
        { id: "e-7", isActive: true, approved: false, ended: true, renewable: false },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("TAKEDOWN-RO (0384): an ad a report's takedown hid is drawn read-only — its title, cover and price under the mark, no link, no control, no notice; the others as ever", async () => {
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const { AdCard } = await import("@/components/AdCard");
    const { Notice } = await import("@/components/me/Notice");
    const { TakenDownCard } = await import("@/components/me/TakenDownCard");
    // Hidden while rejected with a note, which would otherwise be told.
    const page = await run("api", [ROWS[0], { ...ROWS[2], id: "a-9", title: "عزل مخفي", taken_down: true }]);
    expect(all(page, TakenDownCard).map((e) => ({ title: e.props.title, image: e.props.image, index: e.props.index }))).toEqual([
      { title: "عزل مخفي", image: "https://files.mokawlon.com/public/images/ad1_b.webp", index: 1 },
    ]);
    expect(all(page, AdCard)).toHaveLength(1);
    expect(all(page, MyAdActions).map((e) => (e.props.ad as { id: string }).id)).toEqual(["a-1"]);
    expect(all(page, Notice)).toEqual([]);
  });

  it("each ad is two rows of the list's grid, shared with the ads beside it (subgrid): its card filling the first, its doors and views chip under it; a taken-down one the same two, so a row's cards stand alike and their doors level (G15's 1440 shot)", async () => {
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const { AdCard } = await import("@/components/AdCard");
    const { ViewsChip } = await import("@/components/me/ViewsChip");
    const { TakenDownCard } = await import("@/components/me/TakenDownCard");
    const page = await run("api", [ROWS[0], ROWS[1], { ...ROWS[2], id: "a-9", title: "عزل مخفي", taken_down: true }]);
    const k = (e: El) => String(e.props.className ?? "").split(/\s+/).filter(Boolean);
    const kids = (e: El) => [e.props.children].flat(Infinity).filter((c) => c && typeof c === "object" && "props" in c) as El[];
    const px = (t: string) => Number(t.slice(t.lastIndexOf("-") + 1)) * 4;
    const list = all(page, "ul").find((u) => k(u).includes("grid-cols-1"))!;
    expect(k(list)).toEqual(expect.arrayContaining(["grid", "grid-cols-1", "sm:grid-cols-2", "xl:grid-cols-3", "gap-x-6", "-mb-6"]));
    // No row gap of its own: the 24px between rows of ads is each ad's own (pb-6), and the list gives the last row's back.
    expect(k(list).filter((t) => /^(?:[a-z]+:)*gap-(?:y-)?\d/.test(t))).toEqual([]);
    const items = kids(list);
    expect(items.map((li) => li.type)).toEqual(["li", "li", "li"]);
    for (const [n, li] of items.entries()) {
      // Two rows, not three: a third for the chip would hang it 56px under its own doors wherever a neighbour's doors
      // wrap to two lines (640px).
      expect(k(li), `ad ${n}`).toEqual(["row-span-2", "grid", "grid-rows-subgrid"]);
      expect(kids(li), `ad ${n}`).toHaveLength(2);
      const [card, under] = kids(li);
      // The card's list is a grid, so its <li> and the card's `h-full` link fill the row the tallest card sets.
      expect([card.type, k(card)]).toEqual(["ul", ["grid"]]);
      expect([under.type, under.props["data-doors-row"]]).toEqual(["div", ""]);
      // The 24px under each ad, the list's old row gap.
      expect(k(under).filter((t) => t.startsWith("pb-")).map(px)).toEqual([24]);
    }
    const [one, two, hidden] = items;
    for (const [li, id] of [[one, "a-1"], [two, "a-2"]] as const) {
      const [card, under] = kids(li);
      expect(all(card, AdCard)).toHaveLength(1);
      // The doors 12px under the card and the chip 12px under the doors, in that order: the old column's gap-3.
      expect(k(under)).toEqual(["flex", "flex-col", "gap-3", "pt-3", "pb-6"]);
      expect(kids(under).map((e) => e.type)).toEqual([MyAdActions, ViewsChip]);
      expect((kids(under)[0].props.ad as { id: string }).id).toBe(id);
    }
    const [card, under] = kids(hidden);
    expect(all(card, TakenDownCard)).toHaveLength(1);
    expect([k(under), kids(under)]).toEqual([["pb-6"], []]);
  });

  // The lead (20 Nov 2026), G16's measure: once a row's cards share their height (the subgrid above), a taken-down ad's 4:3
  // picture stood its whole row 56px taller than the ads' 16:10 beside it.
  it("a taken-down ad's picture is the ads' 16:10, as AdCard's beside it, so its row keeps their height; the other lists keep 4:3", async () => {
    const { TakenDownCard } = await import("@/components/me/TakenDownCard");
    const { default: Image } = await import("next/image");
    const page = await run("api", [ROWS[0], { ...ROWS[2], id: "a-9", title: "عزل مخفي", taken_down: true }]);
    expect(all(page, TakenDownCard).map((e) => e.props.aspect)).toEqual(["aspect-[16/10]"]);
    // AdCard's own shape, on its picture and on its empty frame.
    expect(webapp("src/components/AdCard.tsx").match(/className="(?:grid )?aspect-\[16\/10\] w-full/g)).toHaveLength(2);
    // Drawn: the shape handed, on the picture and on the empty frame alike, and 4:3 when none is handed.
    const shapes = (props: { image: string | null; aspect?: string }) => {
      const card = TakenDownCard({ title: "عزل مخفي", ...props });
      return [...all(card, Image), ...all(card, "div").filter((d) => d.props["aria-hidden"] === "true")]
        .map((e) => String(e.props.className).split(/\s+/).filter((t) => t.startsWith("aspect-")));
    };
    for (const image of ["https://files.mokawlon.com/public/images/ad1_b.webp", null]) {
      expect(shapes({ image, aspect: "aspect-[16/10]" }), String(image)).toEqual([["aspect-[16/10]"]]);
      expect(shapes({ image }), String(image)).toEqual([["aspect-[4/3]"]]);
    }
    // «سلعي» and «مشاريعي» hand none: their cards beside it are 4:3, or have no picture.
    for (const p of ["src/app/me/goods/page.tsx", "src/app/me/requests/page.tsx"]) expect(webapp(p)).not.toMatch(/<TakenDownCard[^>]*\baspect=/);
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
    expect(all(page, MyAdActions).map((e) => e.props.ad)).toStrictEqual([{ id: "f-1", isActive: true, approved: true, ended: false, renewable: false }]);
    expect(all(page, AdCard).map((e) => (e.props.ad as { href: string; publisher: string }))).toMatchObject([{ href: "/ads/f-1", publisher: "مؤسسة" }]);
    server.firebaseAds = [];
  });

  it("a Firebase build reads its document's run as isLive reads it, a Riyadh clock's stamp, and offers no renewal: the old build's is left", async () => {
    const { adFromJson } = await import("@/lib/models/sponsoredAd");
    const { MyAdActions } = await import("@/components/me/MyAdActions");
    const { AdCard } = await import("@/components/AdCard");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-30T12:00:00Z"));
    const doc = (id: string, expiresAt: string, isActive = true) => adFromJson({
      title: "سباكة", kind: "offering", publisherPhone: "+966590008011", publisherName: "مؤسسة", contactPhone: "+966590008011",
      location: "جدة", services: ["سباكة"], price: "500", images: [], date: "2026-10-20T10:00:00Z", status: "approved", isActive, expiresAt,
    }, id);
    try {
      // 15:00 in Riyadh is 12:00 UTC: ended this instant. 14:59 tomorrow in Riyadh: a day left. No stamp, or one that does not parse: never ends.
      server.firebaseAds = [
        doc("f-1", "2026-10-30 15:00:00.000", false), doc("f-2", "2026-10-31 14:59:00.000"), doc("f-3", ""), doc("f-4", "غداً"),
      ];
      const page = await run("firebase", [], "+966590008011");
      expect(all(page, AdCard).map((e) => e.props.statusLabel)).toEqual(["انتهت المدة", "معروض · متبقٍ 1 يوم", "معروض الآن", "معروض الآن"]);
      expect(all(page, MyAdActions).map((e) => e.props.ad)).toStrictEqual([
        { id: "f-1", isActive: false, approved: true, ended: true, renewable: false },
        { id: "f-2", isActive: true, approved: true, ended: false, renewable: false },
        { id: "f-3", isActive: true, approved: true, ended: false, renewable: false },
        { id: "f-4", isActive: true, approved: true, ended: false, renewable: false },
      ]);
    } finally {
      vi.useRealTimers();
      server.firebaseAds = [];
    }
  });
});

describe("the publisher's reading of an ad (myAdStanding, the app's _statusLabel with the run's end read first)", () => {
  const NOW = Date.parse("2026-10-30T12:00:00Z");
  const at = (iso: string | null) => (iso === null ? null : new Date(iso));
  it("each state, at each boundary", async () => {
    const { myAdStanding } = await import("@/lib/models/sponsoredAd");
    const read = (status: "pending" | "approved" | "rejected", isActive: boolean, expires: string | null) =>
      myAdStanding(status, isActive, at(expires), NOW);
    expect(read("approved", true, null)).toEqual({ label: "معروض الآن", ended: false });
    expect(read("approved", false, null)).toEqual({ label: "متوقف مؤقتًا", ended: false });
    // The end first: the sweep pauses every ended run, so the app's order would say «متوقف مؤقتًا» beside «إعادة النشر».
    expect(read("approved", false, "2026-10-30T11:59:59.999Z")).toEqual({ label: "انتهت المدة", ended: true });
    expect(read("approved", true, "2026-10-30T12:00:00.000Z")).toEqual({ label: "انتهت المدة", ended: true });
    // One millisecond left, and anything under an hour, is one day; 24 hours is one; 25 is two; thirty days is thirty.
    expect(read("approved", true, "2026-10-30T12:00:00.001Z")).toEqual({ label: "معروض · متبقٍ 1 يوم", ended: false });
    expect(read("approved", true, "2026-10-30T12:59:59.999Z").label).toBe("معروض · متبقٍ 1 يوم");
    expect(read("approved", true, "2026-10-31T12:00:00.000Z").label).toBe("معروض · متبقٍ 1 يوم");
    expect(read("approved", true, "2026-10-31T13:00:00.000Z").label).toBe("معروض · متبقٍ 2 يوم");
    // 24h59m: the hours are whole hours, as Dart's inHours takes them — 24, so one day.
    expect(read("approved", true, "2026-10-31T12:59:59.999Z").label).toBe("معروض · متبقٍ 1 يوم");
    expect(read("approved", true, "2026-11-29T12:00:00.000Z").label).toBe("معروض · متبقٍ 30 يوم");
    expect(read("approved", false, "2026-11-29T12:00:00.000Z")).toEqual({ label: "متوقف مؤقتًا", ended: false });
    // Waiting or refused: the status's own word, whatever its window; `ended` is still the window's, read by the caller.
    expect(read("pending", true, null)).toEqual({ label: "قيد المراجعة", ended: false });
    expect(read("pending", false, "2026-10-01T00:00:00.000Z")).toEqual({ label: "قيد المراجعة", ended: true });
    expect(read("rejected", true, "2026-11-29T12:00:00.000Z")).toEqual({ label: "مرفوض", ended: false });
  });

  it("the card's chip says the reading when it is handed one, and the status's word when not", async () => {
    const { AdCard } = await import("@/components/AdCard");
    const card = {
      href: "/ads/x", title: "x", coverImage: null, publisher: "أحد المستخدمين", kindLabel: "يقدم خدمة",
      postedAt: new Date("2026-10-20T10:00:00Z"), price: null, place: null, trades: [],
    };
    const chip = (props: Record<string, unknown>) => {
      const html = renderToStaticMarkup(createElement("ul", null, createElement(AdCard, { ad: card, ...props } as never)));
      return ["انتهت المدة", "معتمد", "مرفوض"].filter((w) => html.includes(w));
    };
    expect(chip({ status: "approved", statusLabel: "انتهت المدة" })).toEqual(["انتهت المدة"]);
    expect(chip({ status: "approved" })).toEqual(["معتمد"]);
    expect(chip({ status: "rejected" })).toEqual(["مرفوض"]);
    // The board's cards carry no status, and so no chip, whatever reading they are handed.
    expect(chip({ statusLabel: "انتهت المدة" })).toEqual([]);
  });
});
