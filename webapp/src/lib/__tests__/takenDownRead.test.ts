// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner's read of ONE project for its three pages (readMyProject), for a project a report's takedown hid (0384, 0511): the project's own
// page reads through D10's route (core's myRequestOrTakedownById) so its owner can open it READ-ONLY, and it reads NO offer, hire or review for
// it — it has none to act on; the offers and accepted pages keep core's myRequestById, which reads no hidden project, so a takedown reaches
// neither. A project nobody took down is read as before.
import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  statements: [] as Array<{ text: string; values?: unknown[] }>,
  answer: (() => []) as (text: string, values?: unknown[]) => unknown[],
}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    const tx = { query: async (text: string, values?: unknown[]) => (server.statements.push({ text, values }), { rows: server.answer(text, values) }) };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => "+966590008020" }));
vi.mock("@/lib/data/me", () => ({ myRequest: async () => null, requestOffers: async () => [] }));

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const ROW = {
  id: P, slug: "ترميم", details: "ترميم حمامين في شقة مسكونة مع تغيير السباكة", status: "open", review_note: "",
  city_id: 10, district_id: null, project_type_key: "bathroom", contract_scope: "labourOnly", budget_min: "0", budget_max: "0",
  is_urgent: false, applications_count: 3, posted_at: "2026-10-23T06:00:00Z", published_at: "2026-10-23T07:00:00Z",
  completed_at: null, location_url: "", specs: {}, lng: null, lat: null, trade_ids: [3], site_photos: [], inspiration_photos: [],
};
function database(row: Record<string, unknown>) {
  server.answer = (text) => {
    if (text.includes("FROM accounts a")) return [{ id: "acc-a", phone: "+966590008020", name: "حساب تجربة", nafath: false, has_profile: false, verification_status: "none" }];
    // The ownership probe approvedQuote starts with (`SELECT 1 FROM requests WHERE …`), which the hire's reads follow.
    if (text.includes("SELECT 1 FROM requests WHERE")) return [{ "?column?": 1 }];
    // The hire's chat read (the milestones' page), which a hired project that is not a takedown makes.
    if (text.includes("chat_threads_open")) return [];
    if (text.includes("FROM requests r")) return [row];
    if (text.includes("FROM regions")) return [{ id: 1, name_ar: "منطقة الرياض" }];
    if (text.includes("FROM cities")) return [{ id: 10, name_ar: "الرياض", region_id: 1, is_region: false }];
    if (text.includes("FROM districts")) return [];
    if (text.includes("FROM trades")) return [{ id: 3, label: "سباك" }];
    return [];
  };
}
const asked = (word: string) => server.statements.filter((s) => s.text.includes(word));
const ON = { onNewBackend: true };

beforeEach(() => { server.statements.length = 0; server.answer = () => []; });

describe("the project's page reads a taken-down project, and nothing to act on", () => {
  it("through myRequestOrTakedownById: the row says `takenDown`, its public page is none, and no offer, hire or review is read for it", async () => {
    const { readMyProject } = await import("@/lib/data/myProjectOffers");
    database({ ...ROW, taken_down: true });
    const read = await readMyProject(P, "project", ON);
    expect(read).toMatchObject({ request: { id: P, takenDown: true, publicPath: null, status: "open" }, approved: null, offers: [] });
    expect(asked("my_content_taken_down('askedService', r.id, r.deleted_at)")).toHaveLength(1);
    // None of what a hire or an offer would read: the quotes, the milestones' chat page, the review of the contractor.
    for (const word of ["SELECT 1 FROM requests WHERE", "FROM applications", "FROM conversations", "FROM milestones", "FROM reviews", "negotiation_rounds"]) expect(asked(word), word).toEqual([]);
    // Its words and place are read, to be drawn as they were.
    expect(asked("FROM cities").length).toBeGreaterThan(0);
  });

  it("a HIRED takedown (in progress, with the hire's chat) reads no hire's page, no accepted offer and no review either (the review's R10)", async () => {
    const { readMyProject } = await import("@/lib/data/myProjectOffers");
    const hired = { ...ROW, status: "inProgress", hire_chat_id: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a99" };
    database({ ...hired, taken_down: true });
    const read = await readMyProject(P, "project", ON);
    expect(read).toMatchObject({ request: { takenDown: true, status: "inProgress" }, approved: null });
    const shown = typeof read === "object" ? (read as unknown as Record<string, unknown>) : {};
    expect(shown.hire).toBeUndefined();
    expect(shown.review).toBeUndefined();
    // The hire's chat, its milestones and the review of the contractor are the reads a hired project makes: none for a takedown.
    for (const word of ["chat_threads_open", "FROM reviews", "SELECT 1 FROM requests WHERE", "FROM applications"]) expect(asked(word), word).toEqual([]);
    // The control, so the silence above measures something: the same hired project nobody took down reads the hire's chat page.
    server.statements.length = 0;
    database({ ...hired, taken_down: false });
    await readMyProject(P, "project", ON);
    expect(asked("chat_threads_open").length).toBeGreaterThan(0);
  });

  it("a project nobody took down is read as before: its public page, and the offer read the page needs", async () => {
    const { readMyProject } = await import("@/lib/data/myProjectOffers");
    database({ ...ROW, taken_down: false });
    const read = await readMyProject(P, "project", ON);
    expect(read).toMatchObject({ request: { id: P, takenDown: false, publicPath: `/requests/${encodeURIComponent("ترميم")}` } });
    // The control for the reads the takedown skips: the ownership probe and the accepted quote's own statement are asked here.
    expect(asked("SELECT 1 FROM requests WHERE")).toHaveLength(1);
    expect(asked("FROM applications").length).toBeGreaterThan(0);
  });

  it("the offers and the accepted pages read through myRequestById, which has no takedown door: a hidden project reaches neither", async () => {
    const { readMyProject } = await import("@/lib/data/myProjectOffers");
    for (const page of ["offers", "hired"] as const) {
      server.statements.length = 0;
      database({ ...ROW });
      await readMyProject(P, page, ON);
      const own = asked("FROM requests r");
      expect(own, page).toHaveLength(1);
      expect(own[0].text, page).toContain("r.deleted_at IS NULL");
      expect(own[0].text, page).not.toContain("my_content_taken_down");
    }
    const core = await import("../../../../backend/core/src/request-write.ts");
    expect(core.myRequestById.toString()).not.toContain("my_content_taken_down");
  });

  it("the old address of a project its customer replaced: the id of its replacement, by ONE owner-only read; none for an id that is not a project's", async () => {
    const { replacedProjectOf } = await import("@/lib/data/myProjectOffers");
    const NEW = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
    server.answer = (text) => (text.includes("WITH RECURSIVE chain") ? [{ id: NEW }] : []);
    expect(await replacedProjectOf(P)).toBe(NEW);
    expect(asked("WITH RECURSIVE chain").map((s) => s.values)).toEqual([[P]]);
    server.statements.length = 0;
    expect(await replacedProjectOf("not-an-id")).toBeNull();
    expect(server.statements).toEqual([]);
    server.answer = () => [];
    expect(await replacedProjectOf(P)).toBeNull();
  });
});
