// منصة مقاولون — the customer's list of projects (/me/requests) on the new backend (W-2n): the visitor's own projects read
// as their owner and listed as the app's API build lists them, a close, a reopen and a withdrawal sent as it sends them,
// Firebase's two writes moved out of the list's controls word for word, and what a build for the new backend downloads
// with them.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { staticReach } from "./codeScan";
import { CLOSED_SAID, CLOSE_PROJECT_EXPLAINED, CLOSE_PROJECT_QUESTION, REOPENED_SAID } from "@/lib/models/myProject";

// Firebase's engine writes the document; it is tested against these stand-ins.
const store = vi.hoisted(() => ({ writes: [] as Array<{ op: string; path: string; data?: unknown }>, fail: null as null | Error }));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  updateDoc: async (ref: { path: string }, data: unknown) => { if (store.fail) throw store.fail; store.writes.push({ op: "update", path: ref.path, data }); },
  deleteDoc: async (ref: { path: string }) => { if (store.fail) throw store.fail; store.writes.push({ op: "delete", path: ref.path }); },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db" }));
// The page's server reads, stood in, each recording that it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[],
  visitor: true, statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.answer(text, values) }) };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), "+966590008020") }));
vi.mock("@/lib/data/me", () => ({
  myRequests: async () => {
    server.asked.push("myRequests (Firebase)");
    return [{ id: "2026-10-23 09:00:00.000000", serviceDetails: "تسريب", location: "الرياض", date: "2026-10-23 09:00:00.000000", isOpen: true, status: "open", applicationsCount: 1, views: 7, services: ["سباك"], isUrgent: false, reviewNote: "", publicPath: "/requests/2026-10-23%2009%3A00%3A00.000000", card: { title: "سباك", price: null, placeLine: "الرياض", photo: null } }];
  },
}));
vi.mock("@/components/me/MyRequestActions", () => ({ MyRequestActions: function MyRequestActions() { return null; } }));
vi.mock("@/components/motion/Reveal", () => ({ Reveal: function Reveal(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = { "components/me/requestChoice.ts": ["loadRequestEngine"] };

const A = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const B = "01a16802-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
/** core's myRequests rows for A's two projects: one pending with a photo, one open and thin, a trade id unknown. */
const ROW = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, slug: `مشروع-${id.slice(0, 8)}`, details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", status, review_note: "",
  city_id: 10, district_id: null, project_type_key: null, contract_scope: null, budget_min: "0", budget_max: "0",
  is_urgent: false, applications_count: 3, posted_at: "2026-10-23T06:00:00Z", published_at: null, completed_at: null,
  location_url: "", specs: {}, lng: null, lat: null, trade_ids: [3, 99], site_photos: [], inspiration_photos: [], ...extra,
});
function database(rows: unknown[]) {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: false, verification_status: "none" }];
    if (text.includes("FROM requests r")) return rows;
    if (text.includes("FROM regions")) return [{ id: 1, name_ar: "منطقة الرياض" }];
    if (text.includes("FROM cities")) return [{ id: 10, name_ar: "الرياض", region_id: 1, is_region: false }];
    if (text.includes("FROM districts")) return [];
    if (text.includes("FROM trades")) return [{ id: 3, label: "سباك" }];
    return [];
  };
}

type Answer = [number, unknown] | "throws";
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(answer[0] === 204 ? null : JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

beforeEach(() => {
  store.writes.length = 0; store.fail = null;
  server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => [];
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("a project as the list shows it (requestRowFromMine)", () => {
  it("its own id, the city and the trades by name, the status as it is, and the board's own view count (VIEW-COUNTS) — no readiness", async () => {
    const { requestRowFromMine } = await import("@/lib/data/myRequestDetail");
    const { myRequests } = await import("../../../../backend/core/src/request-write.ts");
    database([ROW(A, "pending", { review_note: "" }), ROW(B, "open", { views: "4" })]);
    const { items: rows } = await myRequests({ query: async (t: string, v?: unknown[]) => ({ rows: server.answer(t, v) }) } as never, { limit: 50 });
    const listed = rows.map((m) => requestRowFromMine(m, "الرياض", new Map([[3, "سباك"]]), "+966590008020"));
    expect(listed).toEqual([
      // A project awaiting review has no public page; an open one is linked by its slug, never its id (the W-2n
      // review's F1 and N1).
      { id: A, serviceDetails: ROW(A, "").details, location: "الرياض", date: "2026-10-23T06:00:00.000Z", isOpen: false, status: "pending", applicationsCount: 3, views: 0, services: ["سباك"], isUrgent: false, reviewNote: "", publicPath: null, takenDown: false, cancelled: false, card: { title: "سباك", price: null, placeLine: "الرياض", photo: null } },
      { id: B, serviceDetails: ROW(B, "").details, location: "الرياض", date: "2026-10-23T06:00:00.000Z", isOpen: true, status: "open", applicationsCount: 3, views: 4, services: ["سباك"], isUrgent: false, reviewNote: "", publicPath: `/requests/${encodeURIComponent(`مشروع-${B.slice(0, 8)}`)}`, takenDown: false, cancelled: false, card: { title: "سباك", price: null, placeLine: "الرياض", photo: null } },
    ]);
    // No readiness is scored or carried: nothing on «مشاريعي» reads one (the app's list draws none, and the owner took
    // readiness off the publisher's own views, 16 Nov) — toEqual above would pass over an undefined one, so asked here.
    for (const row of listed) expect(Object.keys(row)).not.toContain("readiness");
  });

  it("neither row builder scores a readiness, and the row has no field for one (Firebase's requestRow, requestRowFromMine)", () => {
    const me = read("lib/data/me.ts");
    const row = /export interface RequestRow \{([\s\S]*?)\n\}/.exec(me)?.[1] ?? "";
    expect(row).toContain("card: MyProjectCardBits;");
    expect(row).not.toMatch(/^\s*readiness\??:/m);
    for (const file of ["lib/data/me.ts", "lib/data/myRequestDetail.ts"]) {
      expect(read(file), file).not.toContain("requestCompleteness");
    }
  });
});

describe("the list page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  const words = (node: unknown, out: string[] = []): string[] => {
    if (typeof node === "string" || typeof node === "number") out.push(String(node));
    else if (Array.isArray(node)) for (const n of node) words(n, out);
    else if (node && typeof node === "object" && "props" in node) words((node as El).props.children, out);
    return out;
  };
  async function run(mode: "api" | "firebase", cursor?: string) {
    server.mode = mode;
    server.statements.length = 0;
    const { default: MyRequestsPage } = await import("@/app/me/requests/page");
    return MyRequestsPage({ searchParams: Promise.resolve(cursor === undefined ? {} : { cursor }) });
  }

  it("on the new backend: the visitor's own projects as their owner, in one transaction, the fifty newest", async () => {
    const { MyRequestActions } = await import("@/components/me/MyRequestActions");
    const { AppLink } = await import("@/components/nav/AppLink");
    database([ROW(A, "pending"), ROW(B, "open")]);
    const page = await run("api");
    expect(server.asked).toEqual(["asVisitor"]);
    const listing = server.statements.find((s) => s.text.includes("FROM requests r"));
    expect(listing?.text).toContain("r.customer_id = app_account_id()");
    // Fifty, and the one that says there is another page; no cursor on the first (MINE-CURSOR).
    expect(listing?.values).toEqual([null, 51, null, null]);
    // Fifty asked, as Firebase's list read fifty: core clamps any ask to fifty, so the statement alone cannot tell.
    expect(read("app/me/requests/page.tsx")).toContain("await myOwnRequests(tx, { cursor, limit: SHOWN });");
    expect(read("app/me/requests/page.tsx")).toContain("const SHOWN = 50;");
    // The controls handed each project's own id, never the date it was posted.
    const PROPS = ["phone", "date", "status", "cancelled", "applicationsCount"] as const;
    expect(all(page, MyRequestActions).map((e) => Object.fromEntries(PROPS.map((k) => [k, e.props[k]])))).toEqual([
      { phone: "+966590008020", date: A, status: "pending", cancelled: false, applicationsCount: 3 },
      { phone: "+966590008020", date: B, status: "open", cancelled: false, applicationsCount: 3 },
    ]);
    const hrefs = all(page, AppLink).map((e) => String(e.props.href));
    // No readiness nudge, even on the thin open project: the app's «مشاريعي» draws none (my_requests_page.dart and
    // its card name no readiness at all), and the owner took readiness off the publisher's own views (16 Nov).
    expect(hrefs.filter((h) => h.includes("enrich"))).toEqual([]);
    expect(words(page).join("")).not.toContain("أكمل التفاصيل");
    for (const dartFile of ["ui/pages/my_requests_page.dart", "ui/widgets/my_project_card.dart"]) {
      const said = readFileSync(join(SRC, "..", "..", "mobile-app/lib", dartFile), "utf8");
      expect(said, dartFile).not.toMatch(/readiness|enrich|أكمل التفاصيل/i);
    }
    // Its public page by its slug, the address the page answers without a redirect — a link in view is prefetched, and
    // a prefetched redirect looped (the W-2n review's F1).
    expect(hrefs).toContain(`/requests/${encodeURIComponent(`مشروع-${B.slice(0, 8)}`)}`);
    // GUARD: no public link by an id at all, and none for the project awaiting review (its N1).
    expect(hrefs.filter((h) => /^\/requests\/[0-9a-f]{8}-[0-9a-f]{4}-/.test(h))).toEqual([]);
    expect(hrefs.filter((h) => h.startsWith("/requests/"))).toHaveLength(1);
    // A project's own page, with its offers, is linked (W-2o); its plan not, for one nobody was hired on (W-2p).
    expect(hrefs).toEqual(expect.arrayContaining([`/me/requests/${A}`, `/me/requests/${B}`]));
    expect(hrefs.filter((h) => h.endsWith("/plan"))).toEqual([]);
    // The board's own count (content_view_counts, VIEW-COUNTS), where this page had none on the new backend.
    expect(words(page).join("")).toContain("المشاهدات");
  });

  it("«إلغاء المشروع» (0390): a cancelled project is «ملغي» and its controls take no reopen; one merely closed is «مغلق» and reopens", async () => {
    const { MyRequestActions } = await import("@/components/me/MyRequestActions");
    database([ROW(A, "closed", { cancelled_at: "2026-11-09T10:00:00Z" }), ROW(B, "closed")]);
    const page = await run("api");
    expect(all(page, MyRequestActions).map((e) => [e.props.date, e.props.status, e.props.cancelled])).toEqual([[A, "closed", true], [B, "closed", false]]);
    const said = words(page);
    expect(said.filter((w) => w === "ملغي")).toHaveLength(1);
    expect(said.filter((w) => w === "مغلق")).toHaveLength(1);
    // The controls: a cancelled project is locked like one hired or finished — no «إعادة الفتح», which D5 refuses.
    expect(read("components/me/MyRequestActions.tsx")).toContain('const locked = status === "inProgress" || status === "completed" || cancelled;');
  });

  it("MINE-CURSOR: a page past the fiftieth by D9's own cursor (`?cursor=`), «طلبات أقدم» to the next while core hands one back and none on the last; a cursor that is not D9's, or one past rows since removed, back to the first page", async () => {
    const { AppLink } = await import("@/components/nav/AppLink");
    const { MyRequestActions } = await import("@/components/me/MyRequestActions");
    const { encodeCursor } = await import("../../../../backend/core/src/cursor.ts");
    const at = "2026-10-20 10:00:00.123456+00", id = "0e000000-0000-4000-8000-000000000051";
    const older = (page: unknown) => all(page, AppLink).filter((e) => e.props.children === "طلبات أقدم").map((e) => String(e.props.href));
    // Fifty-one rows as the database answers: fifty drawn, and the one that says there is another page.
    const first = await (database(Array.from({ length: 51 }, (_, i) => ROW(`r-${i}`, "open", { sort_key: at }))), run("api"));
    expect(server.statements.find((s) => s.text.includes("FROM requests r"))?.values).toEqual([null, 51, null, null]);
    expect(all(first, MyRequestActions)).toHaveLength(50);
    expect(older(first)).toEqual([`/me/requests?cursor=${encodeURIComponent(encodeCursor("D9", at, "r-49"))}`]);
    // The next page: the cursor reaches core as its id and key, and the last page has no link.
    const last = await (database([ROW(A, "open"), ROW(B, "open")]), run("api", encodeCursor("D9", at, id)));
    expect(server.statements.find((s) => s.text.includes("FROM requests r"))?.values).toEqual([null, 51, id, at]);
    expect(older(last)).toEqual([]);
    // Not D9's: a board's cursor names its sort, a sibling list's names that list (G12), and /chats' and the moderators'
    // queues' name none, the shape every owner list minted before rev11's MC-a. And past rows since removed. Each the first
    // page, by a redirect.
    await expect((database([ROW(A, "open"), ROW(B, "open")]), run("api", encodeCursor("newest", at, id)))).rejects.toThrow("NEXT_REDIRECT /me/requests");
    for (const other of ["G12", null]) await expect((database([ROW(A, "open"), ROW(B, "open")]), run("api", encodeCursor(other, at, id)))).rejects.toThrow("NEXT_REDIRECT /me/requests");
    expect(!server.statements.some((s) => s.text.includes("FROM requests r"))).toBe(true);
    await expect((database([]), run("api", encodeCursor("D9", at, id)))).rejects.toThrow("NEXT_REDIRECT /me/requests");
    expect(server.asked).toContain("redirect /me/requests");
  });

  it("TAKEDOWN-RO (0384): a project a report's takedown hid is drawn read-only — its words under the mark, no link and no control; the other as ever", async () => {
    const { MyRequestActions } = await import("@/components/me/MyRequestActions");
    const { TakenDownCard } = await import("@/components/me/TakenDownCard");
    const { AppLink } = await import("@/components/nav/AppLink");
    database([ROW(A, "open"), ROW(B, "open", { details: "مشروع مخفي", taken_down: true })]);
    const page = await run("api");
    expect(all(page, TakenDownCard).map((e) => ({ title: e.props.title, line: e.props.line }))).toEqual([{ title: "مشروع مخفي", line: "الرياض" }]);
    expect(all(page, MyRequestActions)).toHaveLength(1);
    // No link anywhere to the hidden project: its own page is gone (404 to its owner too).
    expect(all(page, AppLink).map((e) => String(e.props.href)).filter((h) => h.includes(B))).toEqual([]);
  });

  it("on the new backend a project's plan is linked once somebody was hired on it: in progress, or completed after it", async () => {
    const { AppLink } = await import("@/components/nav/AppLink");
    const [C, D, E] = [A, B, A].map((id, i) => `${id.slice(0, -1)}${"cde"[i]}`);
    database([ROW(C, "inProgress"), ROW(D, "completed"), ROW(E, "closed"), ROW(B, "open")]);
    const hrefs = all(await run("api"), AppLink).map((e) => String(e.props.href));
    expect(hrefs.filter((h) => h.endsWith("/plan"))).toEqual([`/me/requests/${C}/plan`, `/me/requests/${D}/plan`]);
  });

  it("on the new backend with no project: one statement after the account, no catalogue read", async () => {
    database([]);
    await run("api");
    expect(server.statements.some((s) => s.text.includes("FROM cities") || s.text.includes("FROM trades"))).toBe(false);
  });

  it("on the new backend nobody signed in goes to sign in", async () => {
    server.visitor = false;
    await expect(run("api")).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Frequests");
  });

  it("a Firebase build reads Firebase's rows and links a project's own page, its plan and its views, never the new backend", async () => {
    const { AppLink } = await import("@/components/nav/AppLink");
    const { MyRequestActions } = await import("@/components/me/MyRequestActions");
    const page = await run("firebase");
    expect(server.asked).toEqual(["currentPhone", "myRequests (Firebase)"]);
    const hrefs = all(page, AppLink).map((e) => String(e.props.href));
    expect(hrefs).toEqual(expect.arrayContaining([
      `/me/requests/${encodeURIComponent("2026-10-23 09:00:00.000000")}`,
      `/me/requests/${encodeURIComponent("2026-10-23 09:00:00.000000")}/plan`,
    ]));
    expect(words(page).join("")).toContain("المشاهدات");
    expect(all(page, MyRequestActions).map((e) => e.props.date)).toEqual(["2026-10-23 09:00:00.000000"]);
  });
});

describe("the new backend's close, reopen and withdrawal, as the app's API build sends them", () => {
  it("D5 with the status asked; its refusals in the app's words, else the app's line", async () => {
    const { apiRequestEngine, STATUS_FAILED } = await import("@/components/me/apiRequestEngine");
    const calls = api({ [`POST /api/v1/requests/${A}/status`]: [200, { status: "closed" }] });
    expect(await apiRequestEngine.setOpen({ phone: "", id: A }, false)).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `POST /api/v1/requests/${A}/status`, body: { status: "closed" } }]);
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "not_toggleable" } }], "لا يمكن فتح المشروع أو إغلاقه إلا وهو منشور أو مغلق"],
      // A cancelled project is not reopened (0390), in the conflict table's words.
      [[409, { error: { code: "conflict", reason: "request_cancelled" } }], "أُلغي هذا المشروع، ولا يمكن إعادة فتحه. يمكنك نشر مشروع جديد."],
      [[429, { error: { code: "toggle_limit" } }], "فتحت هذا المشروع وأغلقته مرات كثيرة خلال وقت قصير — حاول لاحقاً"],
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود"],
      // A code the table does not name: the app's own line (kApiMessages[…] ?? the line).
      [[418, { error: { code: "teapot" } }], STATUS_FAILED],
    ] as const) {
      const sent = api({ [`POST /api/v1/requests/${A}/status`]: answer as Answer });
      expect(await apiRequestEngine.setOpen({ phone: "", id: A }, true), words).toEqual({ ok: false, message: words });
      expect(sent).toEqual([{ call: `POST /api/v1/requests/${A}/status`, body: { status: "open" } }]);
    }
    expect(STATUS_FAILED).toBe("تعذر تحديث حالة الطلب، حاول مرة أخرى");
  });

  it("D7, answered 204; a project not found in the app's words, else the app's line", async () => {
    const { apiRequestEngine, WITHDRAW_FAILED } = await import("@/components/me/apiRequestEngine");
    const calls = api({ [`DELETE /api/v1/requests/${A}`]: [204, null] });
    expect(await apiRequestEngine.withdraw({ phone: "", id: A })).toEqual({ ok: true });
    expect(calls).toEqual([{ call: `DELETE /api/v1/requests/${A}` }]);
    api({ [`DELETE /api/v1/requests/${A}`]: [404, { error: { code: "not_found" } }] });
    expect(await apiRequestEngine.withdraw({ phone: "", id: A })).toEqual({ ok: false, message: "العنصر غير موجود" });
    // A hired project is cancelled before it is deleted (0390), in the conflict table's words.
    api({ [`DELETE /api/v1/requests/${A}`]: [409, { error: { code: "conflict", reason: "request_hired" } }] });
    expect(await apiRequestEngine.withdraw({ phone: "", id: A })).toEqual({ ok: false, message: "لا يمكن حذف مشروع قيد التنفيذ. ألغِ المشروع أولًا، ثم احذفه." });
    api({ [`DELETE /api/v1/requests/${A}`]: "throws" });
    expect(await apiRequestEngine.withdraw({ phone: "", id: A })).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    api({ [`DELETE /api/v1/requests/${A}`]: [418, { error: { code: "teapot" } }] });
    expect(await apiRequestEngine.withdraw({ phone: "", id: A })).toEqual({ ok: false, message: WITHDRAW_FAILED });
    expect(WITHDRAW_FAILED).toBe("تعذر حذف المشروع، حاول مرة أخرى");
  });

  it("the two lines are the app's, word for word", () => {
    expect(repo("mobile-app/lib/ui/widgets/asked_service_status.dart")).toContain("'تعذر تحديث حالة الطلب، حاول مرة أخرى'");
    expect(repo("mobile-app/lib/ui/pages/my_requests_page.dart")).toContain("'تعذر حذف المشروع، حاول مرة أخرى'");
  });
});

describe("Firebase's two writes, moved from the list's controls", () => {
  it("close and reopen write status and isOpen together; delete removes the document; each failure in the list's own line", async () => {
    const { firebaseRequestEngine } = await import("@/components/me/firebaseRequestEngine");
    const project = { phone: "+966590008020", id: "2026-10-23 09:00:00.000000" };
    expect(await firebaseRequestEngine.setOpen(project, false)).toEqual({ ok: true });
    expect(await firebaseRequestEngine.setOpen(project, true)).toEqual({ ok: true });
    expect(await firebaseRequestEngine.withdraw(project)).toEqual({ ok: true });
    const path = "users/+966590008020/askedServices/2026-10-23 09:00:00.000000";
    expect(store.writes).toEqual([
      { op: "update", path, data: { status: "closed", isOpen: false } },
      { op: "update", path, data: { status: "open", isOpen: true } },
      { op: "delete", path },
    ]);
    store.fail = new Error("permission-denied");
    expect(await firebaseRequestEngine.setOpen(project, false)).toEqual({ ok: false, message: "تعذر تحديث حالة المشروع" });
    expect(await firebaseRequestEngine.withdraw(project)).toEqual({ ok: false, message: "تعذر حذف المشروع" });
  });
});

describe("the list's controls", () => {
  const actions = read("components/me/MyRequestActions.tsx");

  it("ask only the build's engine, and ask before a close in the app's words", () => {
    expect(actions).not.toMatch(/firebase\/firestore|@\/lib\/firebase\/client|updateDoc|deleteDoc/);
    expect(actions).toContain("const done = await (await loadRequestEngine()).setOpen(project, open);");
    expect(actions).toContain("const done = await (await loadRequestEngine()).withdraw(project);");
    // A close asks «إغلاق المشروع؟» first (the owner, 17 Nov 2026: it was «هل تم العثور على مقاول ؟», which accepting an
    // offer now answers), in the app's words; a reopen asks nothing.
    expect(actions).toMatch(/if \(closed\) void setOpen\(true\);\s*else setAsking\("close"\);/);
    expect(actions).toContain('onClick={() => (asking === "close" ? setOpen(false) : remove())}');
    const dart = repo("mobile-app/lib/ui/widgets/asked_service_status.dart");
    expect(dart).toContain(`const String kCloseProjectQuestion = '${CLOSE_PROJECT_QUESTION}';`);
    expect(dart).toContain(`const String kCloseProjectExplained = '${CLOSE_PROJECT_EXPLAINED}';`);
    expect(dart).toContain(`showDoneToast(closing ? '${CLOSED_SAID}' : '${REOPENED_SAID}', context);`);
  });

  it("reach no Firebase package in a build for the new backend, with the controls or by what an action fetches", () => {
    const { packages } = staticReach(SRC, ["components/me/MyRequestActions.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
  });
});
