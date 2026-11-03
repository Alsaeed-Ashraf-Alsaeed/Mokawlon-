// منصة مقاولون — the complaints register on the new backend (W-12h): core's Q7 read in-process as the moderator, a page
// of fifty of the view's half, narrowed to what a row shows; a case's file from Q8 when opened; the decision to Q9 under
// the Firebase half's three rules, and the conflict only routing makes; in the Firebase half's words; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import { COMPLAINT_ACTIONS, COMPLAINT_STATUS_LABEL } from "@/lib/models/complaint";
import {
  COMPLAINT_NOTE_MAX, COMPLAINT_QUEUE_COPY, arabicCount, caseFile, complaintDecisionAnswered, complaintDecisionBody, complaintRecord,
  complaintRow, evidenceReadAnswered, viewOpen,
} from "@/lib/models/complaintQueueApi";
import type { ModeratorCase, QueuedComplaint } from "../../../../backend/core/src/complaints-admin.ts";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true, refuse: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await read({}) } : null),
}));
const QUEUED = vi.hoisted((): QueuedComplaint => ({
  caseNumber: "MK-2026-00042", status: "inReview", statusLabel: "قيد المعالجة", isOpen: true, category: "ad",
  categoryLabel: "إعلان عقاري", subject: "إعلان بسعر مضلل", complainantName: "نورة", complainantPhone: "+966552170093",
  againstPhone: "+966552170094", againstId: "01890a5d-ac96-774b-bcce-b302099d0041",
  // 21:30 UTC is the next day in Riyadh (+03), as the register's stamps are written.
  registeredAt: "2026-10-25T21:30:00.000Z", dueAt: "2026-11-01T21:00:00.000Z", closedAt: null, elapsedLabel: "يومان",
  overdue: false, paused: false, metSla: null, lastAction: "underStudy", actionLabel: "بدء دراسة الشكوى", appealCount: 1,
  evidenceCount: 2, stageCount: 3, stuck: false,
}));
vi.mock("../../../../backend/core/src/complaints-admin.ts", () => {
  class BadCursorError extends Error {}
  return {
    BadCursorError,
    complaintQueue: async (_tx: unknown, opts: { cursor: string | null }) => {
      core.asked.push(opts);
      if (core.refuse && opts.cursor !== null) throw new BadCursorError();
      return { items: [QUEUED], nextCursor: "next-1" };
    },
  };
});

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const route = () => readFileSync(join(REPO, "backend/api/src/complaint-admin-routes.ts"), "utf8");
const no = (status: number, code: string, reason?: string): ApiResult<unknown> => ({ ok: false, status, error: { code, reason } });
beforeEach(() => { Object.assign(core, { asked: [], visitor: true, refuse: false }); });

const CASE: ModeratorCase = {
  ...QUEUED, details: "السعر المعلن نصف السعر الفعلي", reference: " AD-77 ", complainantEmail: "", source: "app",
  resolutionNote: "نراجع الإعلان مع المعلن", resolvedAt: null, resolvedBy: null,
  timeline: [
    { ordinal: 1, status: "received", statusLabel: "مقيّدة ومستلمة", action: "none", actionLabel: "لا يوجد إجراء", actor: "platform", at: "2026-10-25T21:30:00.000Z", note: "", public: true, byId: null },
    { ordinal: 2, status: "inReview", statusLabel: "قيد المعالجة", action: "none", actionLabel: "لا يوجد إجراء", actor: "platform", at: "2026-10-26T08:00:00.000Z", note: "بُت مع وجود صلة", public: false, byId: "x" },
  ],
  evidence: [
    { ordinal: 1, name: "لقطة.png", contentType: "image/png", bytes: 1000, at: "2026-10-25T21:31:00.000Z", completed: true },
    { ordinal: 2, name: "", contentType: "application/pdf", bytes: 0, at: "2026-10-25T21:32:00.000Z", completed: false },
  ],
};

describe("what a row and a file carry to the browser", () => {
  it("a case as the list draws it: labels, Riyadh's stamps, the clock the door keeps, the party complained about by account", () => {
    expect(complaintRow(QUEUED)).toEqual({
      caseNumber: "MK-2026-00042", category: "إعلان عقاري", status: "inReview", statusLabel: "قيد المعالجة", isOpen: true,
      appealCount: 1, clock: "يومان", overdue: false, paused: false, registered: "2026-10-26 00:30", due: "2026-11-02",
      closed: null, subject: "إعلان بسعر مضلل", complainantName: "نورة", complainantPhone: "+966552170093",
      againstPhone: "+966552170094", againstHref: `/contractor/${QUEUED.againstId}`, stageCount: 3, evidenceCount: 2,
      lastAction: "underStudy", actionLabel: "بدء دراسة الشكوى", stuck: false,
    });
    const other = complaintRow({ ...QUEUED, againstPhone: " ", againstId: null, lastAction: "notAnAction", closedAt: "2026-10-27T10:00:00.000Z", stuck: true });
    expect([other.againstPhone, other.againstHref, other.lastAction, other.closed, other.stuck]).toEqual([null, null, "none", "2026-10-27 13:00", true]);
  });

  // rev22's N-1 and N-2 on the app (CMPFIX, 1cc917ca), the same words here.
  it("the chip names the complainant where their own page addresses them, and that page keeps its words (N-1)", () => {
    expect(complaintRow({ ...QUEUED, status: "awaitingComplainant" }).statusLabel).toBe("بانتظار إيضاح من مقدم الشكوى");
    expect(complaintRow({ ...QUEUED, status: "withdrawn", isOpen: false }).statusLabel).toBe("سحبها مقدم الشكوى");
    for (const s of ["received", "inReview", "appealed", "resolved", "rejected"] as const) {
      expect(complaintRow({ ...QUEUED, status: s }).statusLabel, s).toBe(COMPLAINT_STATUS_LABEL[s]);
    }
    // CONTROL: the complainant's tracker reads the complainant's words, unchanged.
    expect([COMPLAINT_STATUS_LABEL.awaitingComplainant, COMPLAINT_STATUS_LABEL.withdrawn]).toEqual(["بانتظار إيضاح منك", "مسحوبة بطلبك"]);
    expect(web("components/complaints/ComplaintTracker.tsx")).not.toContain("COMPLAINT_STATUS_MODERATOR_LABEL");
  });

  it("«السجل» counts in Arabic: one and two by their own words, three to ten plural, eleven up singular, no files no count (N-2)", () => {
    const w = { one: "مرحلة واحدة", two: "مرحلتان", few: "مراحل", many: "مرحلة" };
    expect([1, 2, 3, 10, 11, 100].map((n) => arabicCount(n, w))).toEqual(["مرحلة واحدة", "مرحلتان", "3 مراحل", "10 مراحل", "11 مرحلة", "100 مرحلة"]);
    expect(complaintRecord(5, 3)).toBe("5 مراحل · 3 مرفقات");
    expect(complaintRecord(1, 0)).toBe("مرحلة واحدة");
    expect(complaintRecord(2, 1)).toBe("مرحلتان · مرفق واحد");
    expect(complaintRecord(12, 2)).toBe("12 مرحلة · مرفقان");
    expect(complaintRecord(4, 11)).toBe("4 مراحل · 11 مرفقًا");
    expect(web("components/admin/ComplaintQueueApi.tsx")).toContain('<dd className="font-medium">{complaintRecord(c.stageCount, c.evidenceCount)}</dd>');
  });

  it("a case's file: the text, how to reach them, the timeline with its internal stages marked, each finished file through Q8's door", () => {
    expect(caseFile(CASE)).toEqual({
      details: CASE.details, email: null, reference: "AD-77", source: "التطبيق", resolutionNote: CASE.resolutionNote,
      timeline: [
        { ordinal: 1, at: "2026-10-26 00:30", statusLabel: "مقيّدة ومستلمة", actionLabel: "لا يوجد إجراء", note: "", public: true },
        { ordinal: 2, at: "2026-10-26 11:00", statusLabel: "قيد المعالجة", actionLabel: "لا يوجد إجراء", note: "بُت مع وجود صلة", public: false },
      ],
      evidence: [
        { ordinal: 1, name: "لقطة.png", href: "/api/v1/admin/complaints/MK-2026-00042/evidence/1" },
        { ordinal: 2, name: "", href: null },
      ],
    });
    expect(caseFile({ ...CASE, source: "web", complainantEmail: "n@example.com" })).toMatchObject({ source: "الموقع", email: "n@example.com" });
    expect(JSON.stringify(caseFile(CASE))).not.toContain('"x"'); // who signed an internal stage stays on the server
    // A stage whose server words address the complainant names them instead, on the moderator's screen (N-1).
    const said = caseFile({ ...CASE, timeline: [
      { ...CASE.timeline[0], ordinal: 3, status: "awaitingComplainant", statusLabel: "بانتظار إيضاح منك" },
      { ...CASE.timeline[0], ordinal: 4, status: "withdrawn", statusLabel: "مسحوبة بطلبك" },
      { ...CASE.timeline[0], ordinal: 5, status: "resolved", statusLabel: "تمت المعالجة" },
    ] }).timeline.map((t) => t.statusLabel);
    expect(said).toEqual(["بانتظار إيضاح من مقدم الشكوى", "سحبها مقدم الشكوى", "تمت المعالجة"]);
    expect(route()).toContain("app.get('/api/v1/admin/complaints/:caseNumber/evidence/:ordinal'");
    expect(route()).toContain("app.get('/api/v1/admin/complaints/:caseNumber', {");
  });

  it("a page of fifty of the view's half after the cursor, the first page for one Q7 did not mint; no sign-in reads nothing", async () => {
    const { complaintQueuePostgres, COMPLAINT_PAGE } = await import("@/lib/data/complaintQueuePostgres");
    expect(COMPLAINT_PAGE).toBe(50);
    expect([viewOpen("open"), viewOpen("closed"), viewOpen("all")]).toEqual([true, false, undefined]);
    expect(await complaintQueuePostgres("closed", "c-1")).toEqual({ rows: [complaintRow(QUEUED)], next: "next-1" });
    core.refuse = true;
    await complaintQueuePostgres("open", "forged");
    expect(core.asked).toEqual([
      { open: false, cursor: "c-1", limit: 50 }, { open: true, cursor: "forged", limit: 50 }, { open: true, cursor: null, limit: 50 },
    ]);
    core.visitor = false;
    expect(await complaintQueuePostgres("all", null)).toBeNull();
  });
});

describe("a decision: Q9, under the Firebase half's three rules", () => {
  it("a closure records its outcome, every move names its action, a request says what is asked; an empty box keeps the note", () => {
    expect(complaintDecisionBody("resolved", "adCorrected", " ")).toEqual({ ok: false, message: COMPLAINT_QUEUE_COPY.needsNote });
    expect(complaintDecisionBody("rejected", "none", "")).toEqual({ ok: false, message: COMPLAINT_QUEUE_COPY.needsNote });
    expect(complaintDecisionBody("resolved", "none", "تم")).toEqual({ ok: false, message: COMPLAINT_QUEUE_COPY.needsAction });
    expect(complaintDecisionBody("inReview", "none", "")).toEqual({ ok: false, message: COMPLAINT_QUEUE_COPY.needsAction });
    expect(complaintDecisionBody("awaitingComplainant", "clarificationRequested", "")).toEqual({ ok: false, message: COMPLAINT_QUEUE_COPY.needsAsk });
    expect(complaintDecisionBody("inReview", "underStudy", "  ")).toEqual({ ok: true, body: { status: "inReview", action: "underStudy", note: null } });
    expect(complaintDecisionBody("resolved", "adRemoved", " أُزيل الإعلان ")).toEqual({ ok: true, body: { status: "resolved", action: "adRemoved", note: "أُزيل الإعلان" } });
    const long = complaintDecisionBody("resolved", "adRemoved", "ب".repeat(999) + "😀😀");
    expect(long.ok ? Array.from(long.body.note ?? "").length : 0).toBe(1000);
    // Against the route: the moves among its statuses, the actions its own, the note its 1000.
    const r = route();
    expect(r).toContain("const MODERATOR_STATUSES: ModeratorStatus[] = ['received', 'inReview', 'awaitingComplainant', 'resolved', 'rejected'];");
    const actions = r.slice(r.indexOf("const ACTIONS = ["), r.indexOf("] as const;", r.indexOf("const ACTIONS = [")));
    expect([...actions.matchAll(/'([a-zA-Z]+)'/g)].map((m) => m[1])).toEqual([...COMPLAINT_ACTIONS]);
    expect(r).toContain("note: { type: ['string', 'null'], maxLength: 1000 } } },");
    expect(COMPLAINT_NOTE_MAX).toBe(1000);
    // The door keeps the note the complainant reads when none is sent (0328).
    expect(readFileSync(join(REPO, "backend/db/migrations/0328_the_register_reads_no_time_from_the_stand_in.sql"), "utf8"))
      .toContain("resolution_note = coalesce(left(p_note, 1000), c.resolution_note),");
  });

  it("a moderator with a connection is routed and the row stays; a case closed since is closed; 404 gone; the step-up; the rest the Firebase half's line", () => {
    expect(complaintDecisionAnswered(no(409, "conflict", "routed"))).toEqual({ kind: "routed", message: COMPLAINT_QUEUE_COPY.routed });
    expect(complaintDecisionAnswered(no(409, "conflict", "closed"))).toEqual({ kind: "closed", message: COMPLAINT_QUEUE_COPY.closed });
    expect(complaintDecisionAnswered(no(409, "conflict"))).toEqual({ kind: "failed", message: COMPLAINT_QUEUE_COPY.failed });
    expect(complaintDecisionAnswered(no(400, "validation_failed"))).toEqual({ kind: "failed", message: COMPLAINT_QUEUE_COPY.failed });
    expect(complaintDecisionAnswered(no(404, "not_found"))).toEqual({ kind: "gone", message: COMPLAINT_QUEUE_COPY.gone });
    expect(complaintDecisionAnswered(no(403, "forbidden", "not_elevated"))).toEqual({ kind: "stepUp" });
    expect(complaintDecisionAnswered({ ok: true, status: 200, data: { complaint: CASE } })).toEqual({ kind: "decided" });
    expect(route()).toContain("if (out.code === 'complaint_routed') return fail(reply, 409, 'conflict', { reason: 'routed' });");
    // rev22's O-1: a decision on a case closed since the page was read reopened it (0352).
    expect(route()).toContain("if (out.code === 'case_closed') return fail(reply, 409, 'conflict', { reason: 'closed' });");
  });

  it("the Firebase half's words, each whole, and its 1000", () => {
    const fb = web("components/admin/ComplaintQueue.tsx");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`([">]|\\n\\s*)${escaped(t)}(["<]|\\s*\\n)`);
    for (const k of ["emptyOpen", "emptyClosed", "emptyAll", "noteLabel", "notePlaceholder", "start", "askComplainant", "resolve",
      "reject", "needsNote", "needsAction", "needsAsk", "failed", "paused"] as const) {
      expect(fb, k).toMatch(whole(COMPLAINT_QUEUE_COPY[k]));
    }
    expect(fb).toContain(`الإجراء المتخذ <span className="text-red-600">*</span>`);
    expect(fb).toContain(`{overdue ? "${COMPLAINT_QUEUE_COPY.overdue}" : ""}`);
    expect(fb).toContain("maxLength={1000}");
  });
});

describe("the half and the page", () => {
  it("the half checks before it sends, posts Q9, draws the case the door answers with, reads the step-up again, and pulls in no Firebase", () => {
    const half = web("components/admin/ComplaintQueueApi.tsx");
    expect(half).toContain("complaintDecisionBody(status, actions[caseNumber] ?? c.lastAction, notes[caseNumber] ?? \"\")");
    expect(half).toMatch(/if \(!asked\.ok\) \{\s*setError\(\{ caseNumber, message: asked\.message \}\);\s*return;/);
    expect(half).toContain("apiPost<{ complaint: ModeratorCase }>(`/admin/complaints/${encodeURIComponent(caseNumber)}/decision`, asked.body)");
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    expect(half).toContain("const now = complaintRow(r.data.complaint);");
    expect(half).toContain('view === "open" && !now.isOpen');
    // Closed since the page was read (CLOSED-DECIDE-b): on the open half the case leaves the list and the sentence takes
    // its place (CLOSED-DECIDE-c, rev11's CDB-a); on the others Q8 again, the row as it now stands (no buttons), and the sentence on it. Either way the
    // page is read again before the branch returns, or Back by a client link draws the case open, buttons live.
    expect(half).toMatch(/if \(out\.kind === "closed"\) \{(?:\s*\/\/[^\n]*\n)+\s*if \(view === "open"\) \{\s*setRows\(\(list\) => list\.filter\(\(x\) => x\.caseNumber !== caseNumber\)\);\s*setError\(\{ caseNumber: "", message: out\.message, at: rows\.findIndex\(\(x\) => x\.caseNumber === caseNumber\) \}\);\s*\} else \{\s*const now = await apiGet<ModeratorCase>\(`\/admin\/complaints\/\$\{encodeURIComponent\(caseNumber\)\}`\);/);
    expect(half).toContain("setRows((list) => list.map((x) => (x.caseNumber === caseNumber ? complaintRow(now.data) : x)));");
    expect(half).toMatch(/complaintRow\(now\.data\) : x\)\)\);\s*\}\s*setError\(\{ caseNumber, message: out\.message \}\);\s*\}\s*readAgain\(\);\s*return;/);
    // The sentence with no case to sit under takes the case's place in the list (adminQueueLeftRow.test.ts holds the set),
    // and sits above the empty state when the case was the last.
    expect(half).toContain('const left = error && error.caseNumber === "" ? { at: error.at ?? 0, message: error.message } : null;');
    expect(half.match(/\{above\}/g)).toHaveLength(1);
    expect(route()).toContain("app.post('/api/v1/admin/complaints/:caseNumber/decision'");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/ComplaintQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("a case's file is Q8, read when opened, and its note becomes the box's text unless the moderator has typed one", () => {
    const half = web("components/admin/ComplaintQueueApi.tsx");
    expect(half).toContain("apiGet<ModeratorCase>(`/admin/complaints/${encodeURIComponent(caseNumber)}`)");
    expect(half).toContain("setNotes((n) => (caseNumber in n ? n : { ...n, [caseNumber]: r.data.resolutionNote }));");
    expect(half).toContain("onClick={() => openFile(c.caseNumber)}");
  });

  it("before a file, the case read through the door: the file still finished on it opens; else not, and why", () => {
    type Read = ApiResult<{ evidence: { ordinal: number; completed: boolean }[] }>;
    const read: Read = { ok: true, status: 200, data: CASE };
    expect(evidenceReadAnswered(read, 1)).toEqual({ kind: "open" });
    expect(evidenceReadAnswered(read, 2)).toEqual({ kind: "failed", message: COMPLAINT_QUEUE_COPY.fileFailed });
    expect(evidenceReadAnswered(read, 9)).toEqual({ kind: "failed", message: COMPLAINT_QUEUE_COPY.fileFailed });
    expect(evidenceReadAnswered(no(404, "not_found") as Read, 1)).toEqual({ kind: "gone", message: COMPLAINT_QUEUE_COPY.gone });
    expect(evidenceReadAnswered(no(403, "forbidden") as Read, 1)).toEqual({ kind: "stepUp" });
    expect(evidenceReadAnswered(no(0, "network") as Read, 1)).toEqual({ kind: "failed", message: COMPLAINT_QUEUE_COPY.fileFailed });
  });

  it("a file in a tab of its own: opened in the click, cut from the page, sent to Q8's file door only after the read", () => {
    const half = web("components/admin/ComplaintQueueApi.tsx");
    const body = half.slice(half.indexOf("async function openEvidence("), half.indexOf("async function decide("));
    const at = (t: string) => { const i = body.indexOf(t); expect(i, t).toBeGreaterThan(-1); return i; };
    const order = [
      at("e.preventDefault();"), at('const tab = window.open("", "_blank");'), at("if (tab) tab.opener = null;"),
      at("await apiGet<ModeratorCase>(`/admin/complaints/${encodeURIComponent(caseNumber)}`), ordinal)"),
      at("if (tab) tab.location.href = href;"),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(body).toContain("tab?.close();");
    expect(half).toContain("onClick={(ev) => open(ev, e.ordinal, e.href as string)}");
  });

  it("the page on the new backend reads core's register by view after the cursor, never Firebase's, keyed by what it read, under the same lede and views", () => {
    const page = web("app/admin/complaints/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const { phone } = gate;"));
    expect(api).toContain("const page = await complaintQueuePostgres(active.key, after);");
    expect(api).toContain('const after = typeof cursor === "string" && cursor !== "" ? cursor : null;');
    // Keyed by the view and the cursor: a view or a page reached by a link is a client navigation, which keeps a client
    // component's state, so without the key the half kept the first list's rows (QUEUE-KEY, walked).
    expect(api).toContain('<ComplaintQueueApi key={`${active.key}:${after ?? ""}`} initial={page.rows} view={active.key} next={page.next} paged={after !== null} />');
    expect(api).toMatch(/if \(!page\) redirect\(`\/login\?next=\$\{encodeURIComponent\(/);
    expect(api).not.toMatch(/complaints\(\s*phone|ComplaintQueue initial/);
    expect(page.match(/lede=\{LEDE\}/g)).toHaveLength(2);
    expect(page.match(/<ViewNav active=\{active\.key\}/g)).toHaveLength(2);
    // The count is the page's on the new backend, and says so whenever the view has another page (W-12 n2); Firebase's
    // reads the whole view, capped by the shell's own line.
    expect(api).toContain("<ViewNav active={active.key} count={page.rows.length} partial={after !== null || page.next !== null} />");
    expect(page).toContain("<ViewNav active={active.key} count={rows.length} />");
    expect(page).toContain('{count} شكوى{partial && " في هذه الصفحة"}');
  });

  // rev11's PR-a, found on the reports queue: Back after a client navigation draws the copy Next's router keeps, and the
  // half, keyed to its address, starts again from it. The list's own ways off are document loads, its views, its pages
  // and the party's page; the shell's are not, and adminQueueReadAgain.test.ts holds what covers those (QB-a).
  it("leaves the list by a document load from its views, its pages and the party's page (QUEUE-KEY-b)", () => {
    const half = web("components/admin/ComplaintQueueApi.tsx");
    const page = web("app/admin/complaints/page.tsx");
    for (const src of [half, page]) expect(src).not.toMatch(/AppLink|from "next\/link"|router\.push/);
    expect(page).toMatch(/<a\s+key=\{v\.key\}\s+href=\{v\.key === "open" \? "\/admin\/complaints" : `\/admin\/complaints\?view=\$\{v\.key\}`\}/);
    expect(half).toContain('{paged && <a href={view === "open" ? "/admin/complaints" : `/admin/complaints?view=${view}`}');
    expect(half).toContain('{next && <a href={`/admin/complaints?${view === "open" ? "" : `view=${view}&`}cursor=${encodeURIComponent(next)}`}');
    expect(half).toContain('{c.againstHref ? <a href={c.againstHref} className="text-accent">');
  });
});
