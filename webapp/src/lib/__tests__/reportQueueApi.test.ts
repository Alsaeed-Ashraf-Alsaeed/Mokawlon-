// منصة مقاولون — the reports queue on the new backend (W-12b, PARITY-REPORTS): core's O2 read in-process as the moderator,
// one tab's status, narrowed to what a row shows; the decision to the API's O3 in the app's words; what each answer
// means; «عرض الحساب» through C2; the open count after the moderator's own verdicts; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import {
  NOTE_MAX, REPORT_QUEUE_COPY, REPORT_TABS, accountPageAnswered, decisionAnswered, decisionBody, reportRow, reportTab,
  reportedParty, reportsHref, withoutDecided, type ReportRowApi,
} from "@/lib/models/reportQueueApi";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true, badCursor: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/admin/reports" }));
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

import { ReportQueueApi } from "@/components/admin/ReportQueueApi";

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const repo = (p: string) => readFileSync(join(REPO, p), "utf8");
const QUEUED = vi.hoisted(() => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0001", kind: "profile", kindLabel: "ملف شخصي", reason: "scam", reasonLabel: "احتيال",
  details: "تفاصيل", contentId: null, contentKey: "قيمة-المحتوى", contentSummary: "نبذة", filedAt: "2026-10-27T00:00:00.000Z",
  status: "pending", resolvedBy: "01890a5d-ac96-774b-bcce-b302099d0009", resolvedAt: null, resolutionNote: "ملاحظة سابقة",
  tookDown: false, tookDownAt: null,
  reporterId: "01890a5d-ac96-774b-bcce-b302099d0002", reporterPhone: "+966590008011",
  reportedId: "01890a5d-ac96-774b-bcce-b302099d0003", reportedPhone: "+966590008012", reportedName: "مؤسسة البناء",
  openAgainstReported: 2, takedownAvailable: true,
  heldPhotos: ["https://files.mokawlon.com/public/held-b.webp", "https://files.mokawlon.com/public/held-a.webp"],
}));
const HELD = QUEUED.heldPhotos;
const NOW = new Date("2026-10-30T12:00:00.000Z");
beforeEach(() => { Object.assign(core, { asked: [], visitor: true, badCursor: false }); });

const row = (over: Partial<ReportRowApi> = {}): ReportRowApi => ({ ...reportRow(QUEUED, NOW), ...over });

describe("what a row carries to the browser", () => {
  it("only what it draws, and the reported account's id: the reporter's number (owner, 9 Nov: A), never the reporter's id, the content's keys, the takedown or who decided", () => {
    const r = reportRow(QUEUED, NOW);
    expect(Object.keys(r).sort()).toEqual([
      "contentSummary", "details", "filedLabel", "heldPhotos", "id", "kindLabel", "othersOpenAgainst", "reasonLabel", "reportedId", "reportedName",
      "reportedPhone", "reporterPhone", "resolutionNote", "status"]);
    expect(r.reporterPhone).toBe("+966590008011");
    for (const hidden of [QUEUED.reporterId, QUEUED.contentKey, QUEUED.resolvedBy]) expect(JSON.stringify(r)).not.toContain(hidden);
    expect(reportRow({ ...QUEUED, reporterPhone: null }, NOW).reporterPhone, "a guest's report").toBe("");
    expect(reportRow({ ...QUEUED, reporterPhone: " +966590008011 " }, NOW).reporterPhone).toBe("+966590008011");
    expect(reportRow({ ...QUEUED, reportedId: null, reportedName: null, reportedPhone: null }, NOW))
      .toMatchObject({ reportedId: "", reportedName: "", reportedPhone: "" });
  });

  it("its tab from O2's status, its filing time as every card says it, and a verdict's note on a closed row only", () => {
    expect(reportRow(QUEUED, NOW)).toMatchObject({ status: "pending", filedLabel: "منذ 3 أيام", resolutionNote: "" });
    expect(reportRow({ ...QUEUED, status: "resolved" }, NOW)).toMatchObject({ status: "resolved", resolutionNote: "ملاحظة سابقة" });
    expect(reportRow({ ...QUEUED, status: "dismissed" }, NOW).status).toBe("dismissed");
  });

  it("the OTHER reports open against the account: O2's count less this one on a pending row, the count itself on a closed one", () => {
    // The view's own count, as 0120's test holds it: two pending reports against one account, each row reads 2.
    expect(repo("backend/db/test/0120_reports.test.mjs"))
      .toMatch(/await report\(\{ reported_id: bad \}\);\n\s*await report\(\{ reported_id: bad \}\);[\s\S]{0,400}assert\.equal\(Number\(row\.open_against_reported\), 2\);/);
    expect(reportRow({ ...QUEUED, openAgainstReported: 2 }, NOW).othersOpenAgainst).toBe(1);
    expect(reportRow({ ...QUEUED, openAgainstReported: 1 }, NOW).othersOpenAgainst).toBe(0);
    // A closed report is not pending, so O2 does not count it: every one it counts is another.
    expect(reportRow({ ...QUEUED, status: "resolved", openAgainstReported: 2 }, NOW).othersOpenAgainst).toBe(2);
    expect(reportRow({ ...QUEUED, status: "dismissed", openAgainstReported: 0 }, NOW).othersOpenAgainst).toBe(0);
    // Against no account the view counts none, this one not among them.
    expect(reportRow({ ...QUEUED, reportedId: null, openAgainstReported: 0 }, NOW).othersOpenAgainst).toBe(0);
    // The app reads the count the same way (QueuedReport.fromJson), and core now says what the count is.
    expect(repo("mobile-app/lib/data/api/report_queue_api.dart")).toContain("othersOpen: max(0, status == ReportStatus.pending ? open - 1 : open),");
    expect(repo("backend/core/src/reports-admin.ts")).toContain("THIS one included while it is pending");
  });
});

describe("the pictures a report holds (REPORT-HOLD, 0370/0371)", () => {
  it("a pending row carries O2's held pictures in O2's order; a closed row none, as closing lets them go", () => {
    expect(reportRow(QUEUED, NOW).heldPhotos).toEqual(HELD);
    expect(reportRow({ ...QUEUED, heldPhotos: [] }, NOW).heldPhotos).toEqual([]);
    for (const status of ["resolved", "dismissed"]) expect(reportRow({ ...QUEUED, status }, NOW).heldPhotos).toEqual([]);
  });
});

describe("the open count after the moderator's own verdicts (phone's R-3)", () => {
  const a1 = row({ id: "a1", reportedId: "acc-a", othersOpenAgainst: 2 });
  const a2 = row({ id: "a2", reportedId: "acc-a", othersOpenAgainst: 2 });
  const a3 = row({ id: "a3", reportedId: "acc-a", othersOpenAgainst: 0 });
  const b1 = row({ id: "b1", reportedId: "acc-b", othersOpenAgainst: 1 });
  const none = row({ id: "n1", reportedId: "", othersOpenAgainst: 0 });

  it("the decided row leaves, and only the rows against the same account count one fewer, never below none", () => {
    expect(withoutDecided([a1, a2, a3, b1, none], a1).map((r) => [r.id, r.othersOpenAgainst]))
      .toEqual([["a2", 1], ["a3", 0], ["b1", 1], ["n1", 0]]);
  });

  it("a report against no account lowers nothing; a row no longer drawn changes nothing", () => {
    const other = row({ id: "n2", reportedId: "", othersOpenAgainst: 3 });
    expect(withoutDecided([none, other, b1], none).map((r) => [r.id, r.othersOpenAgainst])).toEqual([["n2", 3], ["b1", 1]]);
    expect(withoutDecided([a2, b1], a1)).toEqual([a2, b1]);
  });

  it("the half lowers it on a verdict and on a report found gone, and on neither a routed one nor a failure", () => {
    const half = web("components/admin/ReportQueueApi.tsx");
    expect(half).toMatch(/if \(out\.kind === "decided" \|\| out\.kind === "gone"\) \{\s*setRows\(\(r\) => withoutDecided\(r, row\)\);/);
    expect(half.match(/withoutDecided\(/g)).toHaveLength(1);
  });
});

describe("the queue: core's O2, one tab's status, a page of fifty, as the moderator", () => {
  it("the tab's status after the page's cursor; a cursor O2 did not mint reads the first page; no sign-in reads nothing", async () => {
    const { reportQueuePostgres, REPORT_PAGE } = await import("@/lib/data/reportQueuePostgres");
    expect(REPORT_PAGE).toBe(50);
    const page = await reportQueuePostgres("resolved", "c-1");
    expect(page?.next).toBe("c-2");
    expect(page?.rows.map((r) => r.id)).toEqual([QUEUED.id]);
    expect(core.asked).toEqual([{ status: "resolved", cursor: "c-1", limit: 50 }]);
    core.asked = []; core.badCursor = true;
    expect((await reportQueuePostgres("pending", "forged"))?.rows).toHaveLength(1);
    expect(core.asked).toEqual([{ status: "pending", cursor: "forged", limit: 50 }, { status: "pending", cursor: null, limit: 50 }]);
    core.visitor = false;
    expect(await reportQueuePostgres("dismissed", null)).toBeNull();
    // O2's own bound and statuses: the API's route takes at most fifty, and these three.
    expect(repo("backend/api/src/report-routes.ts")).toMatch(/app\.get\('\/api\/v1\/admin\/reports'[\s\S]*?status: \{ type: 'string', enum: \['pending', 'resolved', 'dismissed'\] \}[\s\S]*?limit: \{ type: 'integer', minimum: 1, maximum: 50 \}/);
  });

  it("three tabs, the app's, each one status; an address names its tab, pending for anything else", () => {
    expect(REPORT_TABS.map((t) => t.key)).toEqual(["pending", "resolved", "dismissed"]);
    const model = repo("mobile-app/lib/data/models/content_report_model.dart");
    for (const t of REPORT_TABS) expect(model).toContain(`case ReportStatus.${t.key}:\n        return '${t.label}';`);
    expect(["resolved", "dismissed", "pending", undefined, "RESOLVED", "all", ["resolved"]].map(reportTab))
      .toEqual(["resolved", "dismissed", "pending", "pending", "pending", "pending", "pending"]);
    expect([reportsHref("pending"), reportsHref("resolved"), reportsHref("dismissed", "c/2+"), reportsHref("pending", "c-1")])
      .toEqual(["/admin/reports", "/admin/reports?status=resolved", "/admin/reports?status=dismissed&cursor=c%2F2%2B", "/admin/reports?cursor=c-1"]);
  });
});

describe("a decision: O3, in the app's words", () => {
  it("a resolution with its note trimmed and cut at 300 between characters, none when empty; a dismissal with none", () => {
    expect(decisionBody("resolved", "  تم الحذف  ")).toEqual({ status: "resolved", note: "تم الحذف" });
    expect(decisionBody("resolved", "   ")).toEqual({ status: "resolved", note: null });
    expect(decisionBody("dismissed", "كلام")).toEqual({ status: "dismissed", note: null });
    const long = decisionBody("resolved", `${"ب".repeat(299)}😀😀`).note ?? "";
    expect([Array.from(long).length, long.endsWith("😀"), long.isWellFormed()]).toEqual([300, true, true]);
    const route = repo("backend/api/src/report-routes.ts");
    expect(route).toMatch(/app\.post\('\/api\/v1\/admin\/reports\/:id\/resolve'[\s\S]*?status: \{ type: 'string', enum: \['resolved', 'dismissed', 'pending'\] \}, note: \{ type: \['string', 'null'\], maxLength: 300 \}/);
    expect(NOTE_MAX).toBe(300);
    // The app sends the same: a note on a resolution only, none when empty.
    const app = repo("mobile-app/lib/data/api/report_queue_api.dart");
    expect(app).toContain("'note': cut.isEmpty ? null : cut,");
    expect(repo("mobile-app/lib/ui/pages/report_queue_api_page.dart")).toMatch(/String note = '';\s*if \(resolved\) \{\s*final String\? entered = await _askForNote\(\);/);
  });

  it("each answer by its code: decided; gone (404); routed (409), which keeps the row; the step-up lapsed (403); anything else the app's line", () => {
    const no = (status: number, code: string, reason?: string): ApiResult<unknown> => ({ ok: false, status, error: { code, reason } });
    expect(decisionAnswered({ ok: true, status: 200, data: {} })).toEqual({ kind: "decided" });
    expect(decisionAnswered(no(404, "not_found"))).toEqual({ kind: "gone", message: REPORT_QUEUE_COPY.gone });
    expect(decisionAnswered(no(409, "conflict", "routed"))).toEqual({ kind: "routed", message: REPORT_QUEUE_COPY.routed });
    // O3 says `routed` in those words (0165's rule, report_routed), as P5 and Q9 do.
    expect(repo("backend/api/src/report-routes.ts")).toContain("if (out.code === 'report_routed') return fail(reply, 409, 'conflict', { reason: 'routed' });");
    expect(decisionAnswered(no(403, "forbidden", "not_elevated"))).toEqual({ kind: "stepUp" });
    for (const r of [no(0, "network"), no(500, "internal"), no(401, "unauthenticated"), no(401, "session_revoked"), no(400, "validation_failed"),
      no(409, "conflict", "restore_nothing")]) {
      expect(decisionAnswered(r)).toEqual({ kind: "failed", message: REPORT_QUEUE_COPY.failed });
    }
  });

  it("the app's words, word for word — each a whole Dart string, or the head of one before what it names", () => {
    const app = repo("mobile-app/lib/ui/pages/report_queue_api_page.dart");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`'${escaped(t)}'`);
    for (const k of ["emptyPending", "emptyClosed", "resolve", "dismiss", "noteTitle", "noteHint", "noteCancel", "noteConfirm",
      "resolved", "dismissed", "failed", "viewAccount", "noPage", "gone", "routed", "openOthers",
      // REPORT-HOLD batch 2: the site's heading first, the app's kReportQueueHeldPhotos since phone's c7993aef.
      "heldPhotos"] as const) {
      expect(app, k).toMatch(whole(REPORT_QUEUE_COPY[k]));
    }
    // Each the head of a line that goes on with what it names.
    expect(app).toContain(`'${REPORT_QUEUE_COPY.reported} $reported'`);
    expect(app).toContain(`'${REPORT_QUEUE_COPY.decision} \${report.resolutionNote}'`);
    // And a part of a longer string is not whole.
    expect("'تعذر حفظ القرار، حاول مرة أخرى الآن'").not.toMatch(whole(REPORT_QUEUE_COPY.failed));
  });
});

describe("«عرض الحساب»: the reported account's public page, through C2", () => {
  const msg = (e: { code: string }) => `رسالة ${e.code}`;
  it("a listed contractor opens at its canonical address; C2's one 404 is the app's sentence; anything else the site's", () => {
    expect(accountPageAnswered({ ok: true, status: 200, data: { id: "u-1", slug: "مؤسسة-البناء" } }, msg))
      .toEqual({ kind: "open", href: `/contractor/${encodeURIComponent("مؤسسة-البناء")}` });
    expect(accountPageAnswered({ ok: true, status: 200, data: { id: "u-1", slug: null } }, msg)).toEqual({ kind: "open", href: "/contractor/u-1" });
    expect(accountPageAnswered({ ok: false, status: 404, error: { code: "not_found" } }, msg)).toEqual({ kind: "none", message: REPORT_QUEUE_COPY.noPage });
    expect(accountPageAnswered({ ok: false, status: 0, error: { code: "network" } }, msg)).toEqual({ kind: "none", message: "رسالة network" });
    // The same address the site's own cards and C2's detail mint.
    expect(web("lib/models/contractorDetail.ts")).toContain("const canonicalPath = `/contractor/${encodeURIComponent(d.slug ?? d.id)}`;");
  });

  it("the half asks C2 by the account's id, in a tab opened inside the click and cut from this page", () => {
    const half = web("components/admin/ReportQueueApi.tsx");
    expect(half).toContain("apiGet<{ id: string; slug: string | null }>(`/contractors/${encodeURIComponent(row.reportedId)}`)");
    expect(half).toMatch(/const page = window\.open\("", "_blank"\);\s*if \(page\) page\.opener = null;/);
    expect(half).toMatch(/page\?\.close\(\);\s*setSaid\(\{ id: row\.id, message: out\.message, done: false \}\);/);
    expect(repo("backend/api/src/server.ts")).toContain("app.get('/api/v1/contractors/:slugOrId', {");
  });
});

describe("the half, as it draws", () => {
  const html = (initial: ReportRowApi[], over: { tab?: "pending" | "resolved" | "dismissed"; next?: string | null; paged?: boolean } = {}) =>
    renderToStaticMarkup(createElement(ReportQueueApi, { initial, tab: over.tab ?? "pending", next: over.next ?? null, paged: over.paged ?? false }));

  it("a pending report: its verdicts, «عرض الحساب», the account's number left to right, the others open, no note box yet", () => {
    const out = html([row()]);
    for (const t of [REPORT_QUEUE_COPY.dismiss, REPORT_QUEUE_COPY.resolve, REPORT_QUEUE_COPY.viewAccount]) expect(out).toContain(`>${t}<`);
    expect(out).toContain(`${REPORT_QUEUE_COPY.reported} مؤسسة البناء <span dir="ltr">+966590008012</span>`);
    expect(out).toContain(`${REPORT_QUEUE_COPY.openOthers} 1`);
    expect(out).toContain(">منذ 3 أيام<");
    for (const t of [REPORT_QUEUE_COPY.noteTitle, REPORT_QUEUE_COPY.noteConfirm, REPORT_QUEUE_COPY.decision]) expect(out).not.toContain(t);
  });

  it("who reported, after who was reported, as the app's card joins them, the number left to right (owner, 9 Nov: A)", () => {
    expect(REPORT_QUEUE_COPY.reporter).toBe("المُبلِّغ:");
    const dart = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/report_queue_api_page.dart"), "utf8");
    expect(dart).toContain("if (report.reporterPhone.isNotEmpty) 'المُبلِّغ: \\u2066${report.reporterPhone}\\u2069',");
    expect(dart).toContain("].join('  ·  ');");
    const reported = `${REPORT_QUEUE_COPY.reported} مؤسسة البناء <span dir="ltr">+966590008012</span>`;
    const reporter = `المُبلِّغ: <span dir="ltr">+966590008011</span>`;
    expect(html([row()])).toContain(`${reported}  ·  ${reporter}</p>`);
    expect(html([row({ reporterPhone: "" })]), "a guest's report: no reporter").toContain(`${reported}</p>`);
    expect(html([row({ reporterPhone: "" })])).not.toContain("المُبلِّغ:");
    expect(html([row({ reportedName: "", reportedPhone: "", reportedId: "" })]), "against no account: the reporter alone")
      .toContain(`<p class="mt-2 text-xs text-ink-faint">${reporter}</p>`);
    expect(html([row({ reportedName: "", reportedPhone: "", reportedId: "", reporterPhone: "" })]), "neither: no parties line")
      .not.toContain(`<p class="mt-2 text-xs text-ink-faint">`);
  });

  it("a report holding pictures: the heading and each picture, through the image door, in O2's order; none, no heading", () => {
    const out = html([row()]);
    expect(out).toContain(`>${REPORT_QUEUE_COPY.heldPhotos}<`);
    const at = HELD.map((u) => out.indexOf(encodeURIComponent(u)));
    expect(at.every((i) => i > 0)).toBe(true);
    expect(at[0]).toBeLessThan(at[1]);
    // An address that is not our store's is never drawn (safeImageUrl), as on the project queue.
    const foreign = html([row({ heldPhotos: ["https://evil.example/x.webp"] })]);
    expect(foreign).not.toContain("evil.example");
    expect(foreign).toContain(`>${REPORT_QUEUE_COPY.heldPhotos}<`);
    expect(html([row({ heldPhotos: [] })])).not.toContain(REPORT_QUEUE_COPY.heldPhotos);
  });

  it("a closed report: its tab's chip and its note, no verdicts, and no others-open line at none", () => {
    const out = html([row({ status: "resolved", resolutionNote: "تم حذف الإعلان", othersOpenAgainst: 0 })], { tab: "resolved" });
    expect(out).toContain(">تمت المعالجة<");
    expect(out).toContain(`${REPORT_QUEUE_COPY.decision} تم حذف الإعلان`);
    expect(out).not.toContain(`>${REPORT_QUEUE_COPY.dismiss}<`);
    expect(out).not.toContain(REPORT_QUEUE_COPY.openOthers);
    expect(out).toContain(`>${REPORT_QUEUE_COPY.viewAccount}<`);
  });

  it("a report against no account: no «المُبلَّغ عنه:» and no «عرض الحساب» (the app's R-5)", () => {
    const out = html([row({ reportedId: "", reportedName: "", reportedPhone: "" })]);
    expect(out).not.toContain(REPORT_QUEUE_COPY.reported);
    expect(out).not.toContain(REPORT_QUEUE_COPY.viewAccount);
    expect(reportedParty({ reportedName: " ", reportedPhone: "" })).toBeNull();
    expect(reportedParty({ reportedName: "", reportedPhone: "+966590008012" })).toEqual({ name: "", phone: "+966590008012" });
  });

  it("empty only when O2 named no next page (the app's R-1), in the tab's words; the pages keep the tab", () => {
    expect(html([], { next: "c-2" })).not.toContain(REPORT_QUEUE_COPY.emptyPending);
    expect(html([], { next: "c-2", tab: "dismissed" })).toContain('href="/admin/reports?status=dismissed&amp;cursor=c-2"');
    expect(html([])).toContain(REPORT_QUEUE_COPY.emptyPending);
    expect(html([], { tab: "resolved" })).toContain(REPORT_QUEUE_COPY.emptyClosed);
    expect(html([row()], { tab: "pending", paged: true })).toContain('href="/admin/reports"');
  });

  it("a dismissal goes in one tap; a resolution asks «ما الذي تم عمله؟» first, and its cancel forgets what was typed", () => {
    const half = web("components/admin/ReportQueueApi.tsx");
    expect(half).toContain('onClick={() => decide(r, "dismissed")}');
    expect(half).toContain("onClick={() => setAsking(r.id)}");
    expect(half).toContain('onClick={() => decide(r, "resolved")}');
    expect(half.match(/decide\(r, "resolved"\)/g)).toHaveLength(1);
    expect(half).toMatch(/function closeNote\(id: string\) \{\s*setAsking\(null\);\s*setNotes\(\(n\) => \(\{ \.\.\.n, \[id\]: "" \}\)\);/);
  });

  it("posts O3 at the path the API serves, reads the page again on a lapsed step-up, keeps a routed row, and pulls in no Firebase", () => {
    const half = web("components/admin/ReportQueueApi.tsx");
    expect(half).toContain("apiPost(`/admin/reports/${encodeURIComponent(row.id)}/resolve`, decisionBody(status, notes[row.id] ?? \"\"))");
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    expect(half).toContain('else setSaid(out.kind === "gone" ? { id: "", message: out.message, done: false, at } : { id: row.id, message: out.message, done: false });');
    expect(repo("backend/api/src/report-routes.ts")).toContain("app.post('/api/v1/admin/reports/:id/resolve'");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/ReportQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });
});

describe("the page", () => {
  it("on the new backend reads core's queue by tab, never Firebase's, keyed by what it read; on Firebase as before", () => {
    const page = web("app/admin/reports/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const { phone } = gate;"));
    expect(api).toContain("const tab = reportTab(status);");
    expect(api).toContain("const page = await reportQueuePostgres(tab, after);");
    expect(api).toContain("if (!page) redirect(`/login?next=${encodeURIComponent(reportsHref(tab))}`);");
    expect(api).toContain("<TabNav active={tab} />");
    // A tab or a page is a new list: React's state would otherwise keep the last one's rows under the new props.
    expect(api).toContain('<ReportQueueApi key={`${tab}:${after ?? ""}`} initial={page.rows} tab={tab} next={page.next} paged={after !== null} />');
    expect(api).not.toMatch(/reports\(phone\)|ReportQueue initial/);
    expect(page).toContain("rows = await reports(phone);");
    expect(page).toContain("href={reportsHref(t.key)}");
  });

  // rev11's pin for FEATURE REVIEW 6's PR-a. Back after a client navigation draws the list Next's router kept from
  // the first read, and the half, keyed to its address, starts again from it: reports decided since were drawn again
  // with their verdicts, and a second press replaced the first (O3 does not refuse, W-12 F1). Red at 90f24c0a.
  it("moves between its tabs and pages by a document load, never a client navigation (PR-a)", () => {
    const half = web("components/admin/ReportQueueApi.tsx");
    const page = web("app/admin/reports/page.tsx");
    for (const src of [half, page]) expect(src).not.toMatch(/AppLink|from "next\/link"|router\.push/);
    expect(page).toMatch(/<a\s+key=\{t\.key\}\s+href=\{reportsHref\(t\.key\)\}/);
    expect(half).toContain("<a href={reportsHref(tab, next)}");
    expect(half).toContain("<a href={reportsHref(tab)}");
  });
});
