// منصة مقاولون — the reports queue on the new backend (W-12b): core's O2 read in-process as the moderator, narrowed to
// what a row shows; the decision to the API's O3 in the Firebase half's words; what each answer means; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import {
  NOTE_MAX, REPORT_QUEUE_COPY, decisionAnswered, decisionBody, reportRow,
} from "@/lib/models/reportQueueApi";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true, badCursor: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await read({}) } : null),
}));
vi.mock("../../../../backend/core/src/reports-admin.ts", () => {
  class BadCursorError extends Error {}
  return {
    BadCursorError,
    reportQueue: async (_tx: unknown, opts: { cursor: string | null }) => {
      core.asked.push(opts);
      if (core.badCursor && opts.cursor) throw new BadCursorError();
      return { items: [QUEUED], nextCursor: "c-2" };
    },
  };
});

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const QUEUED = vi.hoisted(() => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", kind: "profile", kindLabel: "ملف شخصي", reason: "scam", reasonLabel: "احتيال",
  details: "تفاصيل", contentId: null, contentKey: null, contentSummary: "نبذة", filedAt: "2026-10-27T00:00:00.000Z",
  status: "pending", resolvedBy: null, resolvedAt: null, resolutionNote: "", tookDown: false, tookDownAt: null,
  reporterId: "01890a5d-ac96-774b-bcce-b302099d0002", reporterPhone: "+966590008011",
  reportedId: "01890a5d-ac96-774b-bcce-b302099d0003", reportedPhone: "+966590008012", reportedName: "مؤسسة البناء",
  openAgainstReported: 2, takedownAvailable: true,
}));
beforeEach(() => { Object.assign(core, { asked: [], visitor: true, badCursor: false }); });

describe("what a row carries to the browser", () => {
  it("only what it draws: never the reporter, the content's keys, the takedown or the decision history", () => {
    const row = reportRow(QUEUED);
    expect(Object.keys(row).sort()).toEqual(
      ["contentSummary", "details", "id", "kindLabel", "othersOpenAgainst", "reasonLabel", "reportedName", "reportedPhone"]);
    expect(JSON.stringify(row)).not.toContain(QUEUED.reporterPhone);
    expect(reportRow({ ...QUEUED, reportedName: null, reportedPhone: null })).toMatchObject({ reportedName: "", reportedPhone: "" });
  });

  it("the OTHER reports open against the account: O2's count less this one, which the view counts too (W-12 F2)", () => {
    // The view's own count, as 0120's test holds it: two pending reports against one account, each row reads 2.
    expect(readFileSync(join(REPO, "backend/db/test/0120_reports.test.mjs"), "utf8"))
      .toMatch(/await report\(\{ reported_id: bad \}\);\n\s*await report\(\{ reported_id: bad \}\);[\s\S]{0,400}assert\.equal\(Number\(row\.open_against_reported\), 2\);/);
    expect(reportRow({ ...QUEUED, openAgainstReported: 2 }).othersOpenAgainst).toBe(1);
    expect(reportRow({ ...QUEUED, openAgainstReported: 1 }).othersOpenAgainst).toBe(0);
    // Against no account the view counts none, this one not among them.
    const againstNoAccount = { ...QUEUED, reportedId: null };
    expect(reportRow({ ...againstNoAccount, openAgainstReported: 0 }).othersOpenAgainst).toBe(0);
    // And the half draws the line only when there is another.
    expect(web("components/admin/ReportQueueApi.tsx")).toContain("{r.othersOpenAgainst > 0 && <> · {COPY.openOthers} {r.othersOpenAgainst}</>}");
  });
});

describe("the queue: core's O2, pending, a page of fifty, as the moderator", () => {
  it("after the page's cursor; a cursor O2 did not mint reads the first page; no sign-in reads nothing", async () => {
    const { reportQueuePostgres, REPORT_PAGE } = await import("@/lib/data/reportQueuePostgres");
    expect(REPORT_PAGE).toBe(50);
    expect(await reportQueuePostgres("c-1")).toEqual({ rows: [reportRow(QUEUED)], next: "c-2" });
    expect(core.asked).toEqual([{ status: "pending", cursor: "c-1", limit: 50 }]);
    core.asked = []; core.badCursor = true;
    expect((await reportQueuePostgres("forged"))?.rows).toHaveLength(1);
    expect(core.asked).toEqual([{ status: "pending", cursor: "forged", limit: 50 }, { status: "pending", cursor: null, limit: 50 }]);
    core.visitor = false;
    expect(await reportQueuePostgres(null)).toBeNull();
    // O2's own bound: the API's route takes at most fifty too.
    expect(readFileSync(join(REPO, "backend/api/src/report-routes.ts"), "utf8")).toMatch(/app\.get\('\/api\/v1\/admin\/reports'[\s\S]*?limit: \{ type: 'integer', minimum: 1, maximum: 50 \}/);
  });
});

describe("a decision: O3, in the Firebase half's words", () => {
  it("the verdict, and the note trimmed and cut at 300 between characters, none when empty — what O3's schema takes", () => {
    expect(decisionBody("resolved", "  تم الحذف  ")).toEqual({ status: "resolved", note: "تم الحذف" });
    expect(decisionBody("dismissed", "   ")).toEqual({ status: "dismissed", note: null });
    const long = decisionBody("resolved", `${"ب".repeat(299)}😀😀`).note ?? "";
    expect([Array.from(long).length, long.endsWith("😀"), long.isWellFormed()]).toEqual([300, true, true]);
    const route = readFileSync(join(REPO, "backend/api/src/report-routes.ts"), "utf8");
    expect(route).toMatch(/app\.post\('\/api\/v1\/admin\/reports\/:id\/resolve'[\s\S]*?status: \{ type: 'string', enum: \['resolved', 'dismissed', 'pending'\] \}, note: \{ type: \['string', 'null'\], maxLength: 300 \}/);
    expect(NOTE_MAX).toBe(300);
  });

  it("each answer by its code: decided; gone (404); routed (409), which keeps the row; the step-up lapsed (403); anything else the half's line", () => {
    const no = (status: number, code: string, reason?: string): ApiResult<unknown> => ({ ok: false, status, error: { code, reason } });
    expect(decisionAnswered({ ok: true, status: 200, data: {} })).toEqual({ kind: "decided" });
    expect(decisionAnswered(no(404, "not_found"))).toEqual({ kind: "gone", message: REPORT_QUEUE_COPY.gone });
    expect(decisionAnswered(no(409, "conflict", "routed"))).toEqual({ kind: "routed", message: REPORT_QUEUE_COPY.routed });
    // O3 says `routed` in those words (0165's rule, report_routed), as P5 and Q9 do.
    expect(readFileSync(join(REPO, "backend/api/src/report-routes.ts"), "utf8"))
      .toContain("if (out.code === 'report_routed') return fail(reply, 409, 'conflict', { reason: 'routed' });");
    expect(decisionAnswered(no(403, "forbidden", "not_elevated"))).toEqual({ kind: "stepUp" });
    for (const r of [no(0, "network"), no(500, "internal"), no(401, "unauthenticated"), no(401, "session_revoked"), no(400, "validation_failed"),
      no(409, "conflict", "restore_nothing")]) {
      expect(decisionAnswered(r)).toEqual({ kind: "failed", message: REPORT_QUEUE_COPY.failed });
    }
  });

  it("the Firebase half's words, word for word — each whole, a quoted string or a JSX text, never a part of one", () => {
    const fb = web("components/admin/ReportQueue.tsx");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`([">]|\\n\\s*)${escaped(t)}(["<]|\\s*\\n)`);
    for (const k of ["empty", "resolve", "dismiss", "notePlaceholder", "failed"] as const) expect(fb, k).toMatch(whole(REPORT_QUEUE_COPY[k]));
    expect("x\n  تعذر حفظ القرار — تأكد\n").not.toMatch(whole("تعذر حفظ القرار"));
    expect(fb).toMatch(/ضد\{" "\}/);
  });
});

describe("the half and the page", () => {
  it("the half posts O3 at the path the API serves, reads the page again on a lapsed step-up, and pulls in no Firebase", () => {
    const half = web("components/admin/ReportQueueApi.tsx");
    expect(half).toContain("apiPost(`/admin/reports/${encodeURIComponent(id)}/resolve`, decisionBody(status, notes[id] ?? \"\"))");
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    // Only a decided or gone report leaves; a routed one stays, with its sentence (W-12 F3).
    expect(half).toContain('if (out.kind === "decided" || out.kind === "gone") setRows((r) => r.filter((x) => x.id !== id));');
    expect(half).toContain('if (out.kind !== "decided") setError(out.message);');
    expect(readFileSync(join(REPO, "backend/api/src/report-routes.ts"), "utf8")).toContain("app.post('/api/v1/admin/reports/:id/resolve'");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/ReportQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("the page on the new backend reads core's queue, never Firebase's, and on Firebase as before", () => {
    const page = web("app/admin/reports/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const { phone } = gate;"));
    expect(api).toContain("const page = await reportQueuePostgres(after);");
    expect(api).toContain('if (!page) redirect("/login?next=%2Fadmin%2Freports");');
    expect(api).not.toMatch(/reports\(phone\)|ReportQueue initial/);
    expect(page).toContain("rows = await reports(phone);");
  });
});
