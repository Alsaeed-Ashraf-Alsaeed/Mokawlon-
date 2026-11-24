// منصة مقاولون — the project queue on the new backend (W-12f): core's D20 read in-process as the moderator, narrowed to
// what a row shows, its trades and place named by the catalogues; the decision to the API's D21 — a publication, or a
// refusal with its reason and never without one — in the Firebase half's words; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import {
  PROJECT_NOTE_MAX, PROJECT_QUEUE_COPY, PROJECT_REJECT_REASONS, budgetLine, projectDecisionAnswered, projectDecisionBody,
  projectRow,
} from "@/lib/models/projectQueueApi";
import { DECISION_FAILED, NOTE_MAX, decisionNote } from "@/lib/models/adminDecision";
import type { QueuedRequest } from "../../../../backend/core/src/request-admin.ts";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true, traded: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await read({}) } : null),
}));
const QUEUED = vi.hoisted((): QueuedRequest => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0021", slug: "tarmeem-1", details: "ترميم مطبخ كامل مع تمديدات\nوبلاط جديد",
  status: "pending", reviewNote: "أضف صوراً للموقع", cityId: 3, districtId: 7, projectTypeKey: "renovation",
  contractScope: "labourAndMaterials", budgetMin: 15000, budgetMax: 0, isUrgent: true, tradeIds: [4, 9],
  sitePhotos: ["https://files.example/s1.webp"], inspirationPhotos: ["https://files.example/i1.webp"],
  customerId: "01890a5d-ac96-774b-bcce-b302099d0022", customerName: "أبو فهد", customerImageUrl: null,
  // 22:30 UTC is the next day in Riyadh (+03): the row's day is Riyadh's, as the Firebase half's stamp is.
  postedAt: "2026-10-26T22:30:00.000Z", updatedAt: "2026-10-26T22:30:00.000Z",
  previous: null,
}));
vi.mock("../../../../backend/core/src/request-admin.ts", () => ({
  requestQueue: async (_tx: unknown, opts: unknown) => (core.asked.push(opts), [QUEUED]),
}));
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({
    cardPlaceNames: async ({ cityId, districtId }: { cityId: number | null; districtId: number | null }) =>
      ({ city: cityId === 3 ? "الرياض" : null, district: districtId === 7 ? "النرجس" : null }),
  }),
}));
vi.mock("@/lib/data/tradeCatalogue", () => ({
  trades: () => ({ tradeNames: async (ids: number[]) => (core.traded.push(ids), ids.map((i) => ({ 4: "سباكة", 9: "بلاط" })[i] ?? "")) }),
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const no = (status: number, code: string): ApiResult<unknown> => ({ ok: false, status, error: { code } });
beforeEach(() => { Object.assign(core, { asked: [], visitor: true, traded: [] }); });

describe("what a row carries to the browser", () => {
  it("the project as the customer wrote it, the customer and the budget, the last refusal; never the customer's id or the keys", () => {
    const row = projectRow(QUEUED, { place: "الرياض", services: ["سباكة", "بلاط"] });
    expect(row).toEqual({
      id: QUEUED.id, place: "الرياض", day: "2026-10-27", isUrgent: true, details: QUEUED.details,
      services: ["سباكة", "بلاط"], photos: ["https://files.example/s1.webp", "https://files.example/i1.webp"],
      customerName: "أبو فهد", budget: { min: 15000, max: 0 }, previousLine: "سبب الرفض السابق: أضف صوراً للموقع",
    });
    for (const withheld of [QUEUED.customerId, QUEUED.slug, "renovation", "labourAndMaterials"]) {
      expect(JSON.stringify(row)).not.toContain(withheld);
    }
    expect(budgetLine({ min: 15000, max: 0 })).toBe("الميزانية: 15000 – — ريال");
    const bare = projectRow({ ...QUEUED, budgetMin: 0, budgetMax: 0, reviewNote: " ", isUrgent: false }, { place: null, services: [] });
    expect([bare.budget, bare.previousLine, bare.place, bare.isUrgent]).toEqual([null, null, null, false]);
  });

  it("fifty at most, each city and its trades by name; no sign-in reads nothing", async () => {
    const { projectQueuePostgres, PROJECT_PAGE } = await import("@/lib/data/projectQueuePostgres");
    expect(PROJECT_PAGE).toBe(50);
    expect((await projectQueuePostgres())?.map((r) => [r.place, r.services])).toEqual([["الرياض", ["سباكة", "بلاط"]]]);
    expect([core.asked, core.traded]).toEqual([[{ limit: 50 }], [[4, 9]]]);
    core.visitor = false;
    expect(await projectQueuePostgres()).toBeNull();
  });
});

describe("a decision: D21, in the Firebase half's words", () => {
  it("a publication; a refusal with its reason, cut at the project's 500, and none sent without one", () => {
    expect(projectDecisionBody("open", "سبب")).toEqual({ ok: true, body: { status: "open" } });
    expect(projectDecisionBody("rejected", ` ${PROJECT_REJECT_REASONS[0]} `)).toEqual({ ok: true, body: { status: "rejected", note: PROJECT_REJECT_REASONS[0] } });
    expect(projectDecisionBody("rejected", " \n ")).toEqual({ ok: false, message: PROJECT_QUEUE_COPY.needsReason });
    const long = projectDecisionBody("rejected", "ب".repeat(499) + "😀😀");
    expect(long.ok && "note" in long.body ? Array.from(long.body.note).length : 0).toBe(500);
    // The shared cut's default stays the other queues' 300.
    expect([NOTE_MAX, Array.from(decisionNote("ب".repeat(301)) ?? "").length]).toEqual([300, 300]);
    const route = readFileSync(join(REPO, "backend/api/src/request-routes.ts"), "utf8");
    expect(route).toContain("note: { type: ['string', 'null'], maxLength: 500 },");
    expect(route).toContain("status: { type: 'string', enum: ['open', 'rejected'] },");
    expect(PROJECT_NOTE_MAX).toBe(500);
  });

  it("404 alone is gone; the step-up read again; the rest the Firebase half's line", () => {
    expect(projectDecisionAnswered(no(404, "not_found"))).toEqual({ kind: "gone", message: PROJECT_QUEUE_COPY.gone });
    // A failure is the app's one line, publishing or refusing (the Firebase half keeps `DECISION_FAILED`, below).
    for (const refused of [no(409, "conflict"), no(500, "internal"), no(0, "network")]) {
      expect(projectDecisionAnswered(refused)).toEqual({ kind: "failed", message: "تعذر حفظ القرار، حاول مرة أخرى" });
    }
    expect(readFileSync(join(REPO, "mobile-app/lib/ui/pages/request_queue_api_page.dart"), "utf8")).toContain("showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context);");
    expect(PROJECT_QUEUE_COPY.failed).toBe("تعذر حفظ القرار، حاول مرة أخرى");
    expect(projectDecisionAnswered(no(403, "forbidden"))).toEqual({ kind: "stepUp" });
    expect(projectDecisionAnswered({ ok: true, status: 200, data: { status: "open", announced: 3 } })).toEqual({ kind: "decided" });
  });

  it("the Firebase half's words, each whole, its presets the app's, and its line", () => {
    const fb = web("components/admin/ProjectQueue.tsx");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`([">]|\\n\\s*)${escaped(t)}(["<]|\\s*\\n)`);
    for (const k of ["empty", "approve", "reject", "noPlace", "noName", "noteLabel", "notePlaceholder", "needsReason"] as const) {
      expect(fb, k).toMatch(whole(PROJECT_QUEUE_COPY[k]));
    }
    expect(fb).toContain(`{r.isUrgent && <> · ${PROJECT_QUEUE_COPY.urgent}</>}`);
    expect(fb).toContain("الميزانية: {r.budgetMin || \"—\"} – {r.budgetMax || \"—\"} ريال");
    expect(fb).toContain("<p>سبب الرفض السابق: {r.reviewNote}</p>");
    expect(fb).toContain(`setError("${DECISION_FAILED}");`);
    expect(fb).toContain("maxLength={500}");
    // The presets: the app's list, in its order, read from its declaration; the Firebase half reads them here. The
    // app's declaration is on its API queue since its Firebase page went (API-ONLY, 2 Nov 2026).
    const dart = readFileSync(join(REPO, "mobile-app/lib/ui/pages/request_queue_api_page.dart"), "utf8");
    const decl = dart.slice(dart.indexOf("const List<String> kProjectRejectReasons = <String>["), dart.indexOf("];", dart.indexOf("kProjectRejectReasons")));
    expect([...decl.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...PROJECT_REJECT_REASONS]);
    expect(fb).toContain('import { PROJECT_REJECT_REASONS } from "@/lib/models/projectQueueApi";');
  });
});

describe("the half and the page", () => {
  it("the half posts D21 at the path the API serves, sends nothing without a reason, reads the step-up again, and pulls in no Firebase", () => {
    const half = web("components/admin/ProjectQueueApi.tsx");
    expect(half).toContain("apiPost(`/admin/requests/${encodeURIComponent(id)}/decision`, asked.body)");
    expect(half).toMatch(/if \(!asked\.ok\) \{\s*setError\(\{ id, message: asked\.message \}\);\s*return;/);
    expect(half).toContain('disabled={held || !(notes[r.id] ?? "").trim()}');
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    expect(readFileSync(join(REPO, "backend/api/src/request-routes.ts"), "utf8")).toContain("app.post('/api/v1/admin/requests/:id/decision'");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/ProjectQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("no link to the customer's page or the project's: request_shown is published projects only", () => {
    const half = web("components/admin/ProjectQueueApi.tsx");
    expect(half).not.toMatch(/href=|[`"']\/(contractor|requests|projects)\//);
    const detail = readFileSync(join(REPO, "backend/core/src/request-detail.ts"), "utf8");
    expect(detail).toContain("FROM request_shown r");
    // The base table is read TWICE, each time only for the row the view already returned (`q.id = r.id`), so neither
    // publishes a project the view withholds: the cancel time (0390, «ملغي»; its party test is
    // backend/api/test/request-cancelled-band.db.test.ts, by value), and the site's location, to the contractor whose
    // offer was accepted alone (bf93571e; the owner, 16 Nov 2026: «the location should be available only after the offer
    // accepted»). Any other read of it would.
    expect(detail.match(/FROM requests\s/g)).toHaveLength(2);
    expect(detail).toMatch(/\(SELECT q\.cancelled_at FROM requests q\s+WHERE q\.id = r\.id /);
    expect(detail).toMatch(
      /CASE WHEN EXISTS \(SELECT 1 FROM engagements e\s+WHERE e\.request_id = r\.id AND e\.contractor_id = app_account_id\(\) AND e\.cancelled_at IS NULL\)\s+THEN \(SELECT jsonb_build_object\('lat', q\.location\[1\], 'lng', q\.location\[0\], 'url', q\.location_url\)\s+FROM requests q\s+WHERE q\.id = r\.id /,
    );
  });

  it("the page on the new backend reads core's queue, never Firebase's, under the same guidance, and says when it is full", () => {
    const page = web("app/admin/projects/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const pending = await projectsForReview"));
    expect(api).toContain("const rows = await projectQueuePostgres();");
    expect(api).toContain('if (!rows) redirect("/login?next=%2Fadmin%2Fprojects");');
    expect(api).toContain("truncatedAt={rows.length >= PROJECT_PAGE ? PROJECT_PAGE : undefined}");
    expect(api).toContain("<ProjectQueueApi initial={rows} />");
    expect(api).not.toMatch(/projectsForReview|ProjectQueue initial/);
    // The Firebase half, the queue, and G5's history tabs: the same guidance above each.
    expect(page.match(/lede=\{LEDE\}/g)).toHaveLength(3);
  });
});
