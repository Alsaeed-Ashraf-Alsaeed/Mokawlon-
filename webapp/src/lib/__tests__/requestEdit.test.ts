// منصة مقاولون — the project composer's edit on the new backend (W-2m), «عدّل وأعد الإرسال» since 0511: the page exists only for a
// project a moderator refused or took down; the project read as its owner and drawn as the app's API build draws it for its edit, D4
// sent as the app's API build sends an edit (and answering the NEW project's id), the form opened with what it saves, and the link
// kept as stored in either build.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RequestFields, RequestKept } from "@/components/me/requestEngine";

// The new backend's photo pipeline, stood in (W-2d's, tested there).
vi.mock("@/lib/photoLadder", () => ({ ladderPhoto: async () => ({ ok: false, code: "unsupported_type" }) }));
vi.mock("@/lib/api/uploads", () => ({ uploadPhoto: async () => ({ ok: false, status: 0, error: { code: "network" } }) }));
// The page's server reads, stood in, each recording that it was asked; redirect and notFound end the render as Next's do.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[],
  // The visitor's transaction (asVisitor), stood in: it runs the page's read against `answer`, which answers each of
  // core's statements as the database would; `visitor: false` is nobody signed in.
  visitor: true, statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
  // Firebase's session and the project document it reads.
  phone: null as string | null, doc: null as null | Record<string, unknown>, docPaths: [] as string[],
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
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), server.phone) }));
vi.mock("@/lib/firebase/admin", () => ({
  adminDb: () => {
    server.asked.push("adminDb");
    const at = (path: string[]): unknown => ({
      collection: (c: string) => at([...path, c]),
      doc: (d: string) => at([...path, d]),
      get: async () => (server.docPaths.push(path.join("/")), { exists: server.doc !== null, id: path.at(-1), data: () => server.doc }),
    });
    return at([]);
  },
}));
vi.mock("@/components/me/RequestForm", () => ({ RequestForm: function RequestForm() { return null; } }));
vi.mock("@/components/me/MeShell", () => ({ MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { server.asked.push("notFound"); throw new Error("NEXT_NOT_FOUND"); },
}));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");

const ID = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const photo = (n: number) => ({ url: `https://files.mokawlon.com/public/images/r${n}.webp`, uploadId: `u-${n}` });
/** An address the migration carried over with no upload behind it, as the ETL loads a Firestore project's photo. */
const OLD = "https://firebasestorage.googleapis.com/v0/b/x/o/old.jpg";
const APPLE = "https://maps.apple.com/?ll=24.7,46.6";

/** core's myRequestOrTakedownById row for A's bathroom, REFUSED (the one state a moderator's refusal leaves; 0511): a district and a pin
 *  from another client, the migrated address in both galleries and twice in the site's, a trade id the catalogue no longer knows. */
const ROW = {
  id: ID, slug: "ترميم-حمام", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", status: "rejected", review_note: "الصور لا تخص الموقع",
  city_id: 10, district_id: 100, project_type_key: "bathroom", contract_scope: "labourOnly", budget_min: "5000",
  budget_max: "15000", is_urgent: true, applications_count: 0, posted_at: "2026-10-23T06:00:00Z", published_at: null,
  completed_at: null, location_url: APPLE, specs: { bathrooms: 2 }, lng: 46.6, lat: 24.7, trade_ids: [3, 99, 7, 3],
  site_photos: [{ uploadId: "u-1", url: photo(1).url }, { uploadId: null, url: OLD }, { uploadId: null, url: OLD }, { uploadId: "u-2", url: photo(2).url }],
  inspiration_photos: [{ uploadId: null, url: OLD }, { uploadId: "u-5", url: photo(5).url }],
};

/** The database's answers to core's statements for A, with or without the project as A's; `to` is the id of A's replacement of it, which
 *  core's replacementOf (a recursive read over `replaces`) answers when the project is no longer there. */
function database(mine: boolean, row: Record<string, unknown> = ROW, to: string | null = null) {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: false, verification_status: "none" }];
    if (text.includes("WITH RECURSIVE chain")) return to ? [{ id: to }] : [];
    if (text.includes("FROM requests r")) return mine ? [row] : [];
    if (text.includes("FROM regions")) return [{ id: 1, name_ar: "منطقة الرياض" }];
    if (text.includes("FROM cities")) return [{ id: 10, name_ar: "الرياض", region_id: 1, is_region: false }];
    if (text.includes("FROM districts")) return [{ id: 100, city_id: 10, name_ar: "العليا" }];
    if (text.includes("FROM trades")) return [{ id: 3, label: "سباك" }, { id: 7, label: "نقل عفش" }];
    return [];
  };
}

type Answer = [number, unknown] | "throws";
/** The global fetch, answering by method and path, recording each call with its body. */
function api(routes: Record<string, Answer>) {
  const calls: Array<{ call: string; body?: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${url}`;
    calls.push(typeof init?.body === "string" ? { call, body: JSON.parse(init.body) } : { call });
    const answer = routes[call] ?? [500, null];
    if (answer === "throws") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer[1]), { status: answer[0], headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
const CATALOGUES: Record<string, Answer> = {
  "GET /api/v1/places": [200, { regions: [{ id: 1, name: "منطقة الرياض" }], cities: [{ id: 10, name: "الرياض", regionId: 1, isRegion: false }], districts: [] }],
  "GET /api/v1/trades": [200, { items: [{ id: 3, label: "سباك" }, { id: 7, label: "نقل عفش" }] }],
};
/** The form's fields for an edit of ROW: a photo removed, one added, the migrated one kept, the link left as stored. */
const FIELDS: RequestFields = {
  // The pin the edit opened on (KEPT's), as the form holds it.
  typeKey: "bathroom", scope: "labourOnly", specs: { bathrooms: 2 }, city: "الرياض", locationUrl: APPLE, lat: 24.7, lng: 46.6, budgetMin: "5000",
  budgetMax: "15000", services: ["سباك", "نقل عفش"], isUrgent: true, details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة كاملة",
  photos: [photo(1), { url: OLD, uploadId: null }, photo(3)],
};
const KEPT: RequestKept = { districtId: 100, lat: 24.7, lng: 46.6, inspiration: [{ url: OLD, uploadId: null }, photo(5)] };

beforeEach(async () => {
  server.asked.length = 0; server.visitor = true; server.statements.length = 0; server.answer = () => [];
  server.phone = null; server.doc = null; server.docPaths.length = 0;
  (await import("@/lib/api/placeIds")).forgetPlaceIds();
  (await import("@/lib/api/catalogues")).forgetCatalogues();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the project as its owner, drawn as the app's API build draws it for its edit (requestFromMine)", () => {
  it("the city and the trades by name, each gallery once across both, the site's uploads, the link as stored, the rest carried", async () => {
    const { requestFromMine } = await import("@/lib/data/myRequestDetail");
    const { myRequestById } = await import("../../../../backend/core/src/request-write.ts");
    database(true);
    const mine = await myRequestById({ query: async (t: string, v?: unknown[]) => ({ rows: server.answer(t, v) }) } as never, ID);
    const read = requestFromMine(mine!, "الرياض", new Map([[3, "سباك"], [7, "نقل عفش"]]), "+966590008020");
    expect(read.request).toMatchObject({
      date: ID, customerPhone: "+966590008020", customerName: "", serviceDetails: ROW.details, location: "الرياض",
      status: "rejected", reviewNote: "الصور لا تخص الموقع", services: ["سباك", "نقل عفش"], budgetMin: 5000, budgetMax: 15000, isUrgent: true,
      projectType: "bathroom", contractScope: "labourOnly", specs: { bathrooms: 2 },
      // The migrated address once, in the site's gallery, where the server counts one in each as a repeat.
      images: [photo(1).url, OLD, photo(2).url], inspirationImages: [photo(5).url],
    });
    expect(read.uploads).toEqual({ [photo(1).url]: "u-1", [photo(2).url]: "u-2" });
    // The model holds only what its render shows (no Apple host there); the form is opened with the link as stored.
    expect(read.request.locationUrl).toBe("");
    expect(read.link).toBe(APPLE);
    expect(read.kept).toEqual({ districtId: 100, lat: 24.7, lng: 46.6, inspiration: [photo(5)] });
    // Whether a report's takedown hid it travels beside the model, not in it: the model is held to the requests table field for field
    // (backend/db 0040_requests), and `takenDown` is the project's state, not a column the model lands.
    expect(read.takenDown).toBe(false);
    expect(Object.keys(read.request)).not.toContain("takenDown");
  });

  it("photosOnce carries the addresses already drawn from another gallery; by itself, as before", async () => {
    const { photosOnce } = await import("@/lib/data/myPropertyDetail");
    const a = { uploadId: null, url: OLD };
    const seen = new Set<string>();
    expect(photosOnce([a, a], seen)).toEqual([a]);
    expect(photosOnce([a, photo(5)], seen)).toEqual([photo(5)]);
    expect(photosOnce([a, photo(5)])).toEqual([a, photo(5)]);
  });
});

describe("the edit page, run with its server reads stood in", () => {
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, type: unknown, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.type === type) out.push(el);
    all(el.props.children, type, out);
    return out;
  }
  async function run(mode: "api" | "firebase", date: string) {
    server.mode = mode;
    const { default: EditRequestPage } = await import("@/app/me/requests/[date]/edit/page");
    return EditRequestPage({ params: Promise.resolve({ date }) });
  }
  /** The elements of a rendered tree with a prop of that name, in order. */
  function withProp(node: unknown, prop: string, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) withProp(n, prop, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (el.props[prop] !== undefined) out.push(el);
    withProp(el.props.children, prop, out);
    return out;
  }

  it("on the new backend: the visitor's own project as its owner, in one transaction, and the form with what it saves", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    database(true);
    const page = await run("api", ID);
    const [form] = all(page, RequestForm).map((e) => e.props);
    expect(form).toMatchObject({
      phone: "+966590008020", owner: null, existingLink: APPLE,
      existingUploads: { [photo(1).url]: "u-1", [photo(2).url]: "u-2" },
      kept: { districtId: 100, lat: 24.7, lng: 46.6, inspiration: [photo(5)] },
    });
    expect(form.existing).toMatchObject({ date: ID, location: "الرياض", services: ["سباك", "نقل عفش"], images: [photo(1).url, OLD, photo(2).url], status: "rejected", reviewNote: "الصور لا تخص الموقع" });
    expect(form.takenDown).toBe(false);
    // The funnel's `enrich` prop is gone with the edit of a project that waits (0511): nobody edits a project once it is sent.
    expect(form).not.toHaveProperty("enrich");
    expect(server.asked).toEqual(["asVisitor"]);
    const project = server.statements.find((s) => s.text.includes("FROM requests r"));
    expect(project?.text).toContain("r.customer_id = app_account_id()");
    expect(project?.values).toEqual([ID]);
  });

  it("on the new backend a project not the visitor's, and a segment that is no project's id, are not found — nothing bound for the second", async () => {
    database(false);
    await expect(run("api", ID)).rejects.toThrow("NEXT_NOT_FOUND");
    for (const date of ["2026-10-23 09:00:00.000000", "abc", ID.slice(0, -1)]) {
      server.statements.length = 0;
      database(true);
      await expect(run("api", encodeURIComponent(date)), date).rejects.toThrow("NEXT_NOT_FOUND");
      expect(server.statements.some((s) => s.text.includes("FROM requests r")), date).toBe(false);
    }
  });

  it("on the new backend nobody signed in goes to sign in, back to this edit", async () => {
    server.visitor = false;
    await expect(run("api", ID)).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/me/requests/${ID}/edit`)}`);
  });

  it("the title and the line under it: «عدّل وأعد الإرسال؛ يُرسل كمشروع جديد للمراجعة», the page's one lede (no `?enrich=1`, no «أكمل تفاصيل مشروعك»)", async () => {
    const { MeShell } = await import("@/components/me/MeShell");
    database(true);
    const plain = all(await run("api", ID), MeShell).map((e) => [e.props.title, e.props.lede]);
    expect(plain).toEqual([["تعديل الطلب", "عدّل وأعد الإرسال؛ يُرسل كمشروع جديد للمراجعة"]]);
    const page = read("app/me/requests/[date]/edit/page.tsx");
    expect(page).toContain('const EDIT_LEDE = "عدّل وأعد الإرسال؛ يُرسل كمشروع جديد للمراجعة";');
    // The page takes no query at all now: the follow-on from the funnel's thin request, its lede and its title are deleted.
    for (const gone of ["enrich", "searchParams", "أكمل تفاصيل مشروعك", "تعديل أي جزء من الطلب", "enrichLede"]) expect(page, gone).not.toContain(gone);
  });

  it("a project nobody edits draws no form, but the app's sentence and a way back: open, closed by hand and waiting say `edit_locked`; hired ones `edit_hired` (D4 asks it first)", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    const { apiMessage } = await import("@/lib/api/messages");
    const LOCKED = "لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره";
    const HIRED = "لا يمكن تعديل المشروع بعد قبول أحد العروض";
    expect(apiMessage("edit_locked")).toBe(LOCKED);
    expect(apiMessage("edit_hired")).toBe(HIRED);
    const said = async (over: Record<string, unknown>) => {
      database(true, { ...ROW, ...over });
      const page = await run("api", ID);
      expect(all(page, RequestForm), JSON.stringify(over)).toEqual([]);
      return withProp(page, "data-edit-locked").map((e) => e.props.children);
    };
    for (const over of [{ status: "open", published_at: "2026-10-23T07:00:00Z" }, { status: "pending" }, { status: "closed" }]) expect(await said(over), JSON.stringify(over)).toEqual([LOCKED]);
    for (const over of [{ status: "inProgress" }, { status: "completed" }, { status: "closed", cancelled_at: "2026-10-25T07:00:00Z" }]) expect(await said(over), JSON.stringify(over)).toEqual([HIRED]);
    // A way back to «مشاريعي», and nothing sent: the page reads the project and no catalogue.
    const AppLink = (await import("@/components/nav/AppLink")).AppLink;
    database(true, { ...ROW, status: "open" });
    server.statements.length = 0;
    expect(all(await run("api", ID), AppLink).map((e) => [e.props.href, e.props.children])).toEqual([["/me/requests", ["→ ", "مشاريعي"]]]);
    expect(server.statements.some((s) => s.text.includes("FROM cities") || s.text.includes("FROM trades"))).toBe(false);
  });

  it("a project a report's takedown hid, and that still stands, opens PREFILLED through core's myRequestOrTakedownById — status and note as it kept them, `takenDown` for the form; hired, it says `edit_hired`", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    database(true, { ...ROW, status: "open", review_note: "", taken_down: true });
    const [form] = all(await run("api", ID), RequestForm).map((e) => e.props);
    expect(form.existing).toMatchObject({ date: ID, status: "open", services: ["سباك", "نقل عفش"] });
    expect(form.takenDown).toBe(true);
    const project = server.statements.find((s) => s.text.includes("FROM requests r"));
    // The takedown door: the row's own deleted_at is the report's takedown, not a withdrawal, and its replacement does not exist.
    expect(project?.text).toContain("my_content_taken_down('askedService', r.id, r.deleted_at)");
    expect(project?.text).toContain("NOT EXISTS (SELECT 1 FROM requests n WHERE n.replaces = r.id)");
    database(true, { ...ROW, status: "inProgress", taken_down: true });
    const hired = await run("api", ID);
    expect(all(hired, RequestForm)).toEqual([]);
    expect(withProp(hired, "data-edit-locked").map((e) => e.props.children)).toEqual(["لا يمكن تعديل المشروع بعد قبول أحد العروض"]);
    // The offers and accepted pages keep `myRequestById`, which reads no hidden project: only the project's own page reads through D10's
    // route (takenDownRead.test.ts draws each).
    expect(read("lib/data/myProjectOffers.ts")).toContain('await (page === "project" ? myRequestOrTakedownById(tx, id) : myRequestById(tx, id))');
    expect(repo("backend/core/src/request-write.ts")).toContain("export async function myRequestById(");
  });

  it("an old address of a project its customer REPLACED opens the replacement's page (core's replacementOf, one more key read on that miss); a stranger's gets none, and no id asks nothing", async () => {
    const NEW = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
    database(false, ROW, NEW);
    // Exactly the replacement's page (`toThrow(string)` is a substring match: «…/NEW/edit» would pass for it).
    await expect(run("api", ID)).rejects.toThrow(new RegExp(`^NEXT_REDIRECT /me/requests/${NEW}$`));
    const asked = server.statements.filter((s) => s.text.includes("WITH RECURSIVE chain"));
    expect(asked.map((s) => s.values)).toEqual([[ID]]);
    expect(asked[0].text).toContain("o.customer_id = app_account_id() AND n.customer_id = app_account_id()");
    database(false, ROW, null);
    await expect(run("api", ID)).rejects.toThrow("NEXT_NOT_FOUND");
    server.statements.length = 0;
    database(false, ROW, NEW);
    await expect(run("api", "not-an-id")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.statements.some((s) => s.text.includes("WITH RECURSIVE chain"))).toBe(false);
    // The project's own page does the same (a notice or a chat header links to the id it was made with); the others keep none.
    expect(read("app/me/requests/[date]/page.tsx")).toContain("const to = await replacedProjectOf(serviceDate);");
    expect(read("lib/data/myProjectOffers.ts")).toContain("export async function replacedProjectOf(id: string)");
  });

  it("a Firebase build reads the customer's own document, and opens the form with the link as stored, never the new backend", async () => {
    const { RequestForm } = await import("@/components/me/RequestForm");
    server.phone = "+966590008020";
    server.doc = { serviceDetails: "تسريب", location: "الرياض", status: "rejected", isOpen: false, locationUrl: APPLE, customerName: "عميل", customerImageUrl: "" };
    const page = await run("firebase", encodeURIComponent("2026-10-23 09:00:00.000000"));
    const [form] = all(page, RequestForm).map((e) => e.props);
    expect(form).toMatchObject({ phone: "+966590008020", owner: { phone: "+966590008020", name: "عميل", imageUrl: "" }, existingLink: APPLE });
    expect((form.existing as { locationUrl: string; date: string }).locationUrl).toBe("");
    expect((form.existing as { date: string }).date).toBe("2026-10-23 09:00:00.000000");
    expect(server.docPaths).toEqual(["users/+966590008020/askedServices/2026-10-23 09:00:00.000000"]);
    expect(server.asked).toEqual(["currentPhone", "adminDb"]);
    // An open project on Firebase is not edited either (nothing there is ever refused by a moderator): the sentence, no form.
    server.doc = { ...server.doc, status: "open", isOpen: true };
    const locked = await run("firebase", encodeURIComponent("2026-10-23 09:00:00.000000"));
    expect(all(locked, RequestForm)).toEqual([]);
    expect(withProp(locked, "data-edit-locked").map((e) => e.props.children)).toEqual(["لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره"]);
    server.doc = null;
    await expect(run("firebase", "x")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("the new backend's edit, as the app's API build sends one (D4)", () => {
  it("PATCH with the project as it now stands: each gallery by its uploads or kept addresses, the district and the pin carried", async () => {
    const calls = api({ ...CATALOGUES, [`PATCH /api/v1/requests/${ID}`]: [200, { id: ID, status: "pending" }] });
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    const existing = askedServiceFromJson({}, { id: ID });
    expect(await apiRequestEngine.save(existing, FIELDS, null, KEPT)).toEqual({ ok: true, id: ID });
    expect(calls.filter((c) => c.call.startsWith("PATCH"))).toEqual([{
      call: `PATCH /api/v1/requests/${ID}`,
      body: {
        details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة كاملة", cityId: 10, districtId: 100, lat: 24.7, lng: 46.6,
        locationUrl: APPLE, projectTypeKey: "bathroom", contractScope: "labourOnly", budgetMin: 5000, budgetMax: 15000,
        isUrgent: true, specs: { bathrooms: 2 }, tradeIds: [3, 7],
        sitePhotos: [{ uploadId: "u-1" }, { keep: OLD }, { uploadId: "u-3" }],
        inspirationPhotos: [{ keep: OLD }, { uploadId: "u-5" }],
      },
    }]);
  });

  it("names exactly the keys DRAFT_BODY takes for an edit: the two ordered lists in place of the uploads", async () => {
    api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    const drafted = await requestBody(FIELDS, KEPT);
    const routes = repo("backend/api/src/request-routes.ts");
    const start = routes.indexOf("const DRAFT_BODY = {");
    const block = routes.slice(routes.indexOf("properties: {", start), routes.indexOf("\n  } as const;", start));
    const keys = [...block.matchAll(/^ {6}(\w+): /gm)].map((m) => m[1]);
    expect(keys).toHaveLength(17);
    expect(Object.keys(drafted.ok ? drafted.body : {}).sort()).toEqual(keys.filter((k) => k !== "siteUploadIds" && k !== "inspirationUploadIds").sort());
  });

  it("D4 makes a NEW project and answers its id (0511): the save hands it to the page, the same id for a repeat of the call, and an answer with no id is no project the page could open", async () => {
    const NEW = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    const existing = askedServiceFromJson({}, { id: ID });
    api({ ...CATALOGUES, [`PATCH /api/v1/requests/${ID}`]: [200, { id: NEW, status: "pending" }] });
    expect(await apiRequestEngine.save(existing, FIELDS, null, KEPT)).toEqual({ ok: true, id: NEW });
    // A repeat of the same call (a double tap, a retry after a timeout): the server answers the SAME new id, whatever it became.
    api({ ...CATALOGUES, [`PATCH /api/v1/requests/${ID}`]: [200, { id: NEW, status: "open" }] });
    expect(await apiRequestEngine.save(existing, FIELDS, null, KEPT)).toEqual({ ok: true, id: NEW });
    // The app throws `invalid` for a 200 that carries no id (requests_writes.dart), and its table says «أحد الحقول غير صحيح»: opens nothing.
    for (const body of [null, {}, { id: "" }, { id: 7 }]) {
      api({ ...CATALOGUES, [`PATCH /api/v1/requests/${ID}`]: [200, body] });
      expect(await apiRequestEngine.save(existing, FIELDS, null, KEPT), JSON.stringify(body)).toEqual({ ok: false, message: "أحد الحقول غير صحيح" });
    }
    expect(repo("mobile-app/lib/data/api/api_messages.dart")).toContain("'invalid': 'أحد الحقول غير صحيح',");
    const dart = repo("mobile-app/lib/data/api/requests_writes.dart");
    expect(dart).toContain("Future<String> updateContent(AskedService request) async {");
    expect(dart).toContain("if (id is! String || id.isEmpty) throw const ApiException(0, 'invalid');");
  });

  it("the two refusals of 0511, in the app's words: a project nobody edits (409 `edit_locked`) and a fifth replacement within the hour (429 `replace_limit`: said, never retried)", async () => {
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    const existing = askedServiceFromJson({}, { id: ID });
    const LOCKED = "لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره";
    const LIMIT = "أعدت إرسال المشروع مرات كثيرة. حاول مرة أخرى بعد قليل";
    // The Dart's own tables hold the words (apiMessages.test.ts holds the site's to them); the engine says what the table says.
    const table = repo("mobile-app/lib/data/api/api_messages.dart");
    expect(table.split(`'edit_locked': '${LOCKED}',`)).toHaveLength(3);
    expect(table.split(`'replace_limit': '${LIMIT}',`)).toHaveLength(2);
    const locked = [409, { error: { code: "conflict", reason: "edit_locked" } }] as const;
    let calls = api({ ...CATALOGUES, [`PATCH /api/v1/requests/${ID}`]: locked as unknown as Answer });
    expect(await apiRequestEngine.save(existing, FIELDS, null, KEPT)).toEqual({ ok: false, message: LOCKED, refusal: { status: 409, error: locked[1].error }, reread: true });
    const limit = [429, { error: { code: "replace_limit" } }] as const;
    calls = api({ ...CATALOGUES, [`PATCH /api/v1/requests/${ID}`]: limit as unknown as Answer });
    expect(await apiRequestEngine.save(existing, FIELDS, null, KEPT)).toEqual({ ok: false, message: LIMIT, refusal: { status: 429, error: limit[1].error } });
    // Neither names a field, so the form says the line (problemsFromApi names none); and the 429 sent ONE PATCH, nothing read again.
    const { problemsFromApi } = await import("@/lib/models/requestDraftRules");
    expect(problemsFromApi({ status: 409, error: locked[1].error })).toEqual([]);
    expect(problemsFromApi({ status: 429, error: limit[1].error })).toEqual([]);
    expect(calls.filter((c) => c.call.startsWith("PATCH"))).toHaveLength(1);
    expect(calls.filter((c) => c.call.startsWith("GET /api/v1/me/requests"))).toEqual([]);
    expect(repo("backend/api/src/request-routes.ts")).toContain("'edit_locked'");
    expect(repo("backend/api/src/request-routes.ts")).toContain("'replace_limit'");
  });

  it("an edit's photo with no upload is the server's to judge; a new project's is refused before sending, as before", async () => {
    api(CATALOGUES);
    const { requestBody } = await import("@/components/me/apiRequestEngine");
    expect((await requestBody({ ...FIELDS, photos: [{ url: OLD, uploadId: null }] }, KEPT)).ok).toBe(true);
    expect(await requestBody({ ...FIELDS, photos: [{ url: OLD, uploadId: null }] })).toEqual({ ok: false, message: "إحدى الصور لم تُرفع بعد — أزلها وأضفها من جديد ثم حاول مرة أخرى" });
  });

  it("refusals in the app's words: a photo gone or changed since the form opened, a project not found; an edit with nothing carried back sends nothing", async () => {
    const { apiRequestEngine } = await import("@/components/me/apiRequestEngine");
    const { askedServiceFromJson } = await import("@/lib/models/askedService");
    const existing = askedServiceFromJson({}, { id: ID });
    for (const [answer, words] of [
      [[409, { error: { code: "conflict", reason: "photo_gone" } }], "إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ"],
      [[409, { error: { code: "conflict", reason: "photo_has_upload" } }], "تغيّرت الصور منذ فتحت النموذج — أغلقه وافتحه من جديد ثم احفظ"],
      [[404, { error: { code: "not_found" } }], "العنصر غير موجود"],
    ] as const) {
      api({ ...CATALOGUES, [`PATCH /api/v1/requests/${ID}`]: answer as Answer });
      // The refusal travels with its line, so the form can put a problem the server names on its field (0e727bc7).
      expect(await apiRequestEngine.save(existing, FIELDS, null, KEPT)).toEqual({
        ok: false, message: words, refusal: { status: answer[0], error: answer[1].error },
        // Every 409 says the page reads the project again (0511, APP-FAIL-TIMEOUT); a 404 does not.
        ...(answer[0] === 409 ? { reread: true } : {}),
      });
    }
    const calls = api(CATALOGUES);
    expect(await apiRequestEngine.save(existing, FIELDS, null)).toEqual({ ok: false, message: "العنصر غير موجود" });
    expect(calls).toEqual([]);
  });
});

describe("the form and the funnel", () => {
  it("the form starts an edit from the uploads, the link and what it carries back, and hands the save all three", () => {
    const form = read("components/me/RequestForm.tsx");
    expect(form).toMatch(/const \[uploads, setUploads\] = useState<Record<string, string>>\(\(\) => \(\{\s+\.\.\.Object\.fromEntries\(\(kept\?\.inspiration \?\? \[\]\)\.flatMap\(\(p\) => \(p\.uploadId \? \[\[p\.url, p\.uploadId\]\] : \[\]\)\)\),\s+\.\.\.existingUploads,/);
    expect(form).toContain('const [locationUrl, setLocationUrl] = useState(existingLink ?? existing?.locationUrl ?? "");');
    expect(form).toContain("const done = existing ? await engine.save(existing, fields, owner, kept) : await engine.publish(fields, owner);");
  });

  it("asks before an edit of a project with offers, in the app's words, before anything is sent", () => {
    const form = read("components/me/RequestForm.tsx");
    expect(form).toMatch(/const offers = existing\?\.applicationsCount \?\? 0;\s+if \(existing && offers > 0 && !window\.confirm\(`\$\{OFFERS_BEFORE_EDIT_TITLE\}\\n\\n\$\{offersBeforeEditLine\(offers\)\}`\)\) \{\s+return;\s+\}/);
    expect(form.indexOf("const offers = existing?.applicationsCount ?? 0;")).toBeLessThan(form.indexOf("await engine.save(existing"));
    // Held to the app's words.
    const dart = repo("mobile-app/lib/ui/pages/request_form_page.dart");
    expect(dart).toContain("title: 'لديك عروض على هذا الطلب',");
    expect(dart).toContain("body: offersBeforeEditLine(offers),");
    // Asked at the save only, as the app asks: no standing line under the button, which counted every number as one
    // («وصلك 25 عرض»), and which the app's form never drew.
    expect(form).not.toMatch(/existing\.applicationsCount > 0 &&/);
    expect(form.match(/وصلك/g) ?? []).toEqual([]);
  });

  it("the count in its Arabic form, as the app's offersBeforeEditLine (phone's batch B1: it said «وصلك 25 عروض»), and what the save does since 0511: a NEW project, the old one deleted, its offers ended", async () => {
    const { OFFERS_BEFORE_EDIT_TITLE, offersBeforeEditLine } = await import("@/lib/models/offersBeforeEdit");
    const rest = "على هذا الطلب. إعادة الإرسال تُنشئ مشروعًا جديدًا للمراجعة وتحذف هذا المشروع، فتنتهي العروض عليه ويُبلَّغ أصحابها، ولهم أن يقدّموا عروضهم على المشروع الجديد بعد نشره. هل تريد المتابعة؟";
    expect(OFFERS_BEFORE_EDIT_TITLE).toBe("لديك عروض على هذا الطلب");
    // Past a hundred the last two digits decide, and a hundred itself takes the singular without its tanween (the app's
    // d34c6c5e): «وصلك 100 عرض», «وصلك 103 عروض», «وصلك 112 عرضًا».
    expect([1, 2, 3, 5, 10, 11, 25, 100, 103, 112].map(offersBeforeEditLine)).toEqual([
      `وصلك عرض ${rest}`, `وصلك عرضان ${rest}`, `وصلك 3 عروض ${rest}`, `وصلك 5 عروض ${rest}`, `وصلك 10 عروض ${rest}`,
      `وصلك 11 عرضًا ${rest}`, `وصلك 25 عرضًا ${rest}`, `وصلك 100 عرض ${rest}`, `وصلك 103 عروض ${rest}`,
      `وصلك 112 عرضًا ${rest}`,
    ]);
    const dart = repo("mobile-app/lib/ui/pages/request_form_page.dart");
    expect(dart).toContain("'وصلك ${arabicCounted(offers, const <String>['عرض', 'عرضان', 'عروض', 'عرضًا'])} على هذا الطلب. '");
    expect(dart).toContain("'إعادة الإرسال تُنشئ مشروعًا جديدًا للمراجعة وتحذف هذا المشروع، فتنتهي العروض عليه ويُبلَّغ أصحابها، '");
    expect(dart).toContain("'ولهم أن يقدّموا عروضهم على المشروع الجديد بعد نشره. هل تريد المتابعة؟';");
    // The old words, «وسُعّرت على تفاصيله الحالية. تعديلها قد يجعل تلك الأسعار غير دقيقة», are gone from both.
    expect(dart).not.toContain("وسُعّرت على تفاصيله الحالية");
    expect(offersBeforeEditLine(3)).not.toContain("وسُعّرت على تفاصيله الحالية");
    const counted = repo("mobile-app/lib/ui/widgets/notifications/arabic_relative_time.dart");
    expect(counted).toMatch(/if \(count == 1\) return forms\[0\];\s*if \(count == 2\) return forms\[1\];\s*final int tail = count % 100;\s*if \(tail >= 3 && tail <= 10\) return '\$count \$\{forms\[2\]\}';\s*if \(tail >= 11\) return '\$count \$\{forms\[3\]\}';\s*return '\$count \$\{_withoutTanween\(forms\[3\]\)\}';/);
    // The site's arabicCounted (the card's offers, a chat's age) is the same one rule, never a copy of it.
    const { arabicCounted } = await import("@/lib/models/time");
    const forms = ["عرض", "عرضان", "عروض", "عرضًا"] as const;
    expect([1, 2, 3, 10, 11, 99, 100, 101, 102, 103, 110, 111, 200, 1000].map((n) => arabicCounted(n, forms))).toEqual([
      "عرض", "عرضان", "3 عروض", "10 عروض", "11 عرضًا", "99 عرضًا", "100 عرض", "101 عرض", "102 عرض", "103 عروض",
      "110 عروض", "111 عرضًا", "200 عرض", "1000 عرض",
    ]);
    expect(read("lib/models/time.ts")).toContain('import { arabicCount } from "@/lib/arabicCount";');
  });

  it("the funnel offers NO brief to edit after the send (SITE-FUNNEL-ENRICH): it takes the full brief before its one send, and its engine writes no project", () => {
    const engine = read("components/quote/apiQuoteEngine.ts");
    expect(engine).not.toContain("enrich");
    expect(engine).not.toContain("/edit");
    expect(read("components/quote/quoteEngine.ts")).not.toContain("enrich");
    expect(read("components/QuoteRequestForm.tsx")).toContain("<RequestForm phone={phone} owner={owner}");
  });
});
