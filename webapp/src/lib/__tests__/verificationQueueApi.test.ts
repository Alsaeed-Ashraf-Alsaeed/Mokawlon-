// منصة مقاولون — the verification queue on the new backend (W-12g): core's P4 read in-process as the moderator, a page
// of fifty, narrowed to what a row shows; the document through P6's door; the verdict to P5 on the submission read, and
// the two refusals only that door makes; in the Firebase half's words; the page by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import type { ApiResult } from "@/lib/api/client";
import {
  VERIFICATION_NOTE_MAX, VERIFICATION_QUEUE_COPY, confirmVerify, documentReadAnswered, verificationDecisionAnswered, verificationDecisionBody,
  verificationRow,
} from "@/lib/models/verificationQueueApi";
import { DECISION_FAILED } from "@/lib/models/adminDecision";
import type { QueuedVerification } from "../../../../backend/core/src/verification-admin.ts";

const core = vi.hoisted(() => ({ asked: [] as unknown[], visitor: true, refuse: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => (core.visitor ? { value: await read({}) } : null),
}));
const QUEUED = vi.hoisted((): QueuedVerification => ({
  accountId: "01890a5d-ac96-774b-bcce-b302099d0031", contractorName: "مؤسسة البناء الحديث", accountName: "سالم",
  contractorPhone: "+966552170093", document: "commercialRegistration", documentNumber: "1010123456", numberWellFormed: true,
  submissions: 3, status: "pending", note: "", submittedAt: "2026-10-20T08:00:00.000Z", decidedAt: null,
  decidedBy: "01890a5d-ac96-774b-bcce-b302099d0032", documentOrdinal: 2, documentScanned: false, documentMatches: null,
  documentScanNote: "لم يُفحص المستند بعد",
}));
vi.mock("../../../../backend/core/src/verification-admin.ts", () => {
  class BadCursorError extends Error {}
  return {
    BadCursorError,
    verificationQueue: async (_tx: unknown, opts: { cursor: string | null }) => {
      core.asked.push(opts);
      if (core.refuse && opts.cursor !== null) throw new BadCursorError();
      return { items: [QUEUED], nextCursor: "next-1" };
    },
  };
});

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const APP = (p: string) => readFileSync(join(REPO, "mobile-app", p), "utf8");
const no = (status: number, code: string, reason?: string): ApiResult<unknown> => ({ ok: false, status, error: { code, reason } });
beforeEach(() => { Object.assign(core, { asked: [], visitor: true, refuse: false }); });

describe("what a row carries to the browser", () => {
  it("the contractor, the document and the submission read; never who decided, the note or the dates", () => {
    const row = verificationRow(QUEUED);
    expect(row).toEqual({
      accountId: QUEUED.accountId, submissions: 3, name: "مؤسسة البناء الحديث", phone: "+966552170093",
      profileHref: `/contractor/${QUEUED.accountId}`, documentLabel: "السجل التجاري", documentNumber: "1010123456",
      numberMalformed: false, documentHref: `/api/v1/admin/verification/${QUEUED.accountId}/document/2`,
      scanNote: "لم يُفحص المستند بعد", scanMismatch: false,
    });
    for (const withheld of [QUEUED.decidedBy ?? "", QUEUED.submittedAt]) expect(JSON.stringify(row)).not.toContain(withheld);
  });

  it("each fact's other arm: the account's name, a malformed number, no document, a scan that disagrees, an unknown kind", () => {
    const at = (over: Partial<QueuedVerification>) => verificationRow({ ...QUEUED, ...over });
    expect(at({ contractorName: " " }).name).toBe("سالم");
    expect(at({ numberWellFormed: false }).numberMalformed).toBe(true);
    expect(at({ documentOrdinal: null }).documentHref).toBeNull();
    expect(at({ documentScanned: true, documentMatches: false, documentScanNote: "الاسم لا يطابق" })).toMatchObject({ scanMismatch: true, scanNote: "الاسم لا يطابق" });
    expect(at({ documentScanned: true, documentMatches: true }).scanMismatch).toBe(false);
    expect(at({ documentScanned: false, documentMatches: false }).scanMismatch).toBe(false);
    expect(at({ document: "freelanceCertificate" }).documentLabel).toBe("وثيقة العمل الحر");
    expect(at({ document: "other" }).documentLabel).toBe("other");
    // The scan's sentence where none has read the document is the view's own (0286), so the line is never empty.
    expect(readFileSync(join(REPO, "backend/db/migrations/0286_a_scan_that_has_not_happened_says_so_in_arabic.sql"), "utf8"))
      .toContain("THEN d.scan_note ELSE 'لم يُفحص المستند بعد' END AS document_scan_note");
  });

  it("a page of fifty after the cursor, the first page for one P4 did not mint; no sign-in reads nothing", async () => {
    const { verificationQueuePostgres, VERIFICATION_PAGE } = await import("@/lib/data/verificationQueuePostgres");
    expect(VERIFICATION_PAGE).toBe(50);
    expect(await verificationQueuePostgres("c-1")).toEqual({ rows: [verificationRow(QUEUED)], next: "next-1" });
    core.refuse = true;
    await verificationQueuePostgres("forged");
    expect(core.asked).toEqual([
      { status: "pending", cursor: "c-1", limit: 50 },
      { status: "pending", cursor: "forged", limit: 50 }, { status: "pending", cursor: null, limit: 50 },
    ]);
    core.visitor = false;
    expect(await verificationQueuePostgres(null)).toBeNull();
  });
});

describe("a verdict: P5, on the submission read", () => {
  it("the verdict, its submission, and on a refusal the reason or none, cut at the app's 300 (P5 takes 500)", () => {
    expect(verificationDecisionBody("verified", 3, "  ")).toEqual({ status: "verified", submissions: 3, note: null });
    expect(verificationDecisionBody("rejected", 3, " الصورة غير واضحة ")).toEqual({ status: "rejected", submissions: 3, note: "الصورة غير واضحة" });
    // «موثق» sends no note, whatever the refusal's field holds, as the app's sends none (the parity sweep of 9 Nov).
    expect(verificationDecisionBody("verified", 3, " الصورة غير واضحة ")).toEqual({ status: "verified", submissions: 3, note: null });
    expect(Array.from(verificationDecisionBody("rejected", 1, "ب".repeat(299) + "😀😀").note ?? "").length).toBe(300);
    const route = readFileSync(join(REPO, "backend/api/src/verification-admin-routes.ts"), "utf8");
    expect(route).toContain("properties: { status: { type: 'string', enum: ['verified', 'rejected'] }, submissions: { type: 'integer', minimum: 1 }, note: { type: ['string', 'null'], maxLength: 500 } } },");
    expect(VERIFICATION_NOTE_MAX).toBe(300);
    const page = APP("lib/ui/pages/verification_queue_api_page.dart");
    expect(page).toContain("maxLength: 300,");
    // The app's `_decide`: a reason asked on a refusal only; «موثق» asked first; the note empty otherwise.
    expect(page).toContain("String note = '';\n    if (!approve) {");
  });

  it("the app's question before «موثق», its button, its refusal dialog and its toasts, word for word", () => {
    expect(confirmVerify("مؤسسة البناء الحديث")).toBe("سيظهر شعار «موثق» على حساب مؤسسة البناء الحديث لكل العملاء. هل راجعت الوثيقة؟");
    expect([VERIFICATION_QUEUE_COPY.verify, VERIFICATION_QUEUE_COPY.noteLabel, VERIFICATION_QUEUE_COPY.notePlaceholder,
      VERIFICATION_QUEUE_COPY.verified, VERIFICATION_QUEUE_COPY.rejected]).toEqual([
      "توثيق الحساب", "سبب الرفض", "يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه",
      "تم توثيق الحساب وإبلاغ صاحبه", "تم رفض الطلب وإبلاغ صاحبه",
    ]);
    const page = APP("lib/ui/pages/verification_queue_api_page.dart");
    for (const said of ["message: 'سيظهر شعار «موثق» على حساب ${row.name} '\n            'لكل العملاء. هل راجعت الوثيقة؟',",
      "label: Text('توثيق الحساب',", "title: Text('سبب الرفض',", "hintText: 'يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه',",
      "showDoneToast(approve ? 'تم توثيق الحساب وإبلاغ صاحبه' : 'تم رفض الطلب وإبلاغ صاحبه', context);"]) {
      expect(page).toContain(said);
    }
  });

  it("a replaced submission and a related moderator are their own answers; 404 gone; the step-up; the rest the halves' line", () => {
    expect(verificationDecisionAnswered(no(409, "conflict", "replaced"))).toEqual({ kind: "replaced", message: VERIFICATION_QUEUE_COPY.replaced });
    expect(verificationDecisionAnswered(no(409, "conflict", "routed"))).toEqual({ kind: "routed", message: VERIFICATION_QUEUE_COPY.routed });
    expect(verificationDecisionAnswered(no(409, "conflict"))).toEqual({ kind: "failed", message: DECISION_FAILED });
    expect(verificationDecisionAnswered(no(400, "validation_failed", "replaced"))).toEqual({ kind: "failed", message: DECISION_FAILED });
    expect(verificationDecisionAnswered(no(404, "not_found"))).toEqual({ kind: "gone", message: VERIFICATION_QUEUE_COPY.gone });
    expect(verificationDecisionAnswered(no(403, "forbidden", "not_elevated"))).toEqual({ kind: "stepUp" });
    expect(verificationDecisionAnswered({ ok: true, status: 200, data: {} })).toEqual({ kind: "decided" });
    const route = readFileSync(join(REPO, "backend/api/src/verification-admin-routes.ts"), "utf8");
    expect(route).toContain("if (out.code === 'verification_routed') return fail(reply, 409, 'conflict', { reason: 'routed' });");
    expect(route).toContain("if (out.code === 'verification_replaced') return fail(reply, 409, 'conflict', { reason: 'replaced' });");
  });

  it("the Firebase half's words, each whole, its document labels and its 500", () => {
    const fb = web("components/admin/VerificationQueue.tsx");
    const escaped = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const whole = (t: string) => new RegExp(`([">]|\\n\\s*)${escaped(t)}(["<]|\\s*\\n)`);
    // The verdict's button, the refusal's title and hint are the app's now (above).
    for (const k of ["empty", "reject", "openDocument", "noDocument"] as const) {
      expect(fb, k).toMatch(whole(VERIFICATION_QUEUE_COPY[k]));
    }
    expect(fb).toContain('commercialRegistration: "السجل التجاري",\n  freelanceCertificate: "وثيقة العمل الحر",');
    expect(fb).toContain("maxLength={500}");
    expect(fb).toContain(`setError("${DECISION_FAILED}");`);
  });
});

describe("the half and the page", () => {
  it("the half posts P5 with the submission read, reads the page again on a newer one and on the step-up, and pulls in no Firebase", () => {
    const half = web("components/admin/VerificationQueueApi.tsx");
    expect(half).toContain("apiPost(`/admin/verification/${encodeURIComponent(id)}/decision`, body)");
    expect(half).toContain("verificationDecisionBody(status, row.submissions, notes[id] ?? \"\")");
    expect(half).toMatch(/if \(out\.kind === "stepUp"\) \{\s*router\.refresh\(\);/);
    expect(half).toContain('if (out.kind === "decided" || out.kind === "gone" || out.kind === "replaced") readAgain();');
    expect(half).toContain('if (out.kind === "decided" || out.kind === "gone") setRows');
    expect(readFileSync(join(REPO, "backend/api/src/verification-admin-routes.ts"), "utf8")).toContain("app.post('/api/v1/admin/verification/:accountId/decision'");
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/VerificationQueueApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("before a document, the row read through the door: the same submission opens, a newer one reads the page again", () => {
    const read = (submissions: number): ApiResult<{ submissions: number }> => ({ ok: true, status: 200, data: { submissions } });
    expect(documentReadAnswered(read(3), 3)).toEqual({ kind: "open" });
    expect(documentReadAnswered(read(4), 3)).toEqual({ kind: "replaced", message: VERIFICATION_QUEUE_COPY.replaced });
    expect(documentReadAnswered(no(404, "not_found") as ApiResult<{ submissions: number }>, 3)).toEqual({ kind: "gone", message: VERIFICATION_QUEUE_COPY.gone });
    expect(documentReadAnswered(no(403, "forbidden", "not_elevated") as ApiResult<{ submissions: number }>, 3)).toEqual({ kind: "stepUp" });
    for (const r of [no(500, "internal"), no(0, "network"), no(401, "session_revoked")]) {
      expect(documentReadAnswered(r as ApiResult<{ submissions: number }>, 3)).toEqual({ kind: "failed", message: VERIFICATION_QUEUE_COPY.noDocument });
    }
    // P4's one row is what is read, at the path the API serves.
    const route = readFileSync(join(REPO, "backend/api/src/verification-admin-routes.ts"), "utf8");
    expect(route).toContain("app.get('/api/v1/admin/verification/:accountId', {");
  });

  it("the document through P6's door, in a tab of its own: opened in the click, cut from the page, sent there only after the read", () => {
    const half = web("components/admin/VerificationQueueApi.tsx");
    const body = half.slice(half.indexOf("async function openDocument("), half.indexOf("const pages = ("));
    const at = (t: string) => { const i = body.indexOf(t); expect(i, t).toBeGreaterThan(-1); return i; };
    const order = [
      at("e.preventDefault();"), at("if (busy) return;"), at('const tab = window.open("", "_blank");'), at("if (tab) tab.opener = null;"),
      at("await apiGet<{ submissions: number }>(`/admin/verification/${encodeURIComponent(id)}`), row.submissions)"),
      at("if (tab) tab.location.href = row.documentHref;"),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(body).toContain("tab?.close();");
    expect(half).toContain("onClick={(e) => openDocument(e, r)}");
    expect(half).toMatch(/href=\{r\.documentHref\}\s*target="_blank"\s*rel="noopener noreferrer"/);
    const route = readFileSync(join(REPO, "backend/api/src/verification-admin-routes.ts"), "utf8");
    expect(route).toContain("app.get('/api/v1/admin/verification/:accountId/document/:ordinal'");
    expect(route).toContain("signedUrl = (await store.signGet(key, 60)).url;");
    expect(route).toContain(".header('cache-control', 'private, no-store')");
  });

  it("the page on the new backend reads core's queue after the cursor, never Firebase's, keyed by what it read, and pages", () => {
    const page = web("app/admin/verification/page.tsx");
    const api = page.slice(page.indexOf('if (gate.state === "api") {'), page.indexOf("const { phone } = gate;"));
    expect(api).toContain('const after = typeof cursor === "string" && cursor !== "" ? cursor : null;');
    expect(api).toContain("const page = await verificationQueuePostgres(after);");
    expect(api).toContain('if (!page) redirect("/login?next=%2Fadmin%2Fverification");');
    // Keyed by the cursor: a page reached by a link is a client navigation, which keeps a client component's state, so
    // without the key the half kept page one's rows (QUEUE-KEY, walked).
    expect(api).toContain('<VerificationQueueApi key={after ?? ""} initial={page.rows} next={page.next} paged={after !== null} />');
    expect(api).not.toMatch(/verificationQueue\(phone|VerificationQueue initial/);
    const half = web("components/admin/VerificationQueueApi.tsx");
    expect(half).toContain('{next && <a href={`/admin/verification?cursor=${encodeURIComponent(next)}`}');
    expect(half).toContain('{paged && <a href="/admin/verification"');
  });

  // rev11's PR-a, found on the reports queue: Back after a client navigation draws the copy Next's router keeps, and the
  // half, keyed to its address, starts again from it. The list's own ways off are document loads, its pages and the
  // contractor's page; the shell's are not, and adminQueueReadAgain.test.ts holds what covers those (QB-a).
  it("leaves the list by a document load from its pages and the contractor's page (QUEUE-KEY-b)", () => {
    const half = web("components/admin/VerificationQueueApi.tsx");
    const page = web("app/admin/verification/page.tsx");
    for (const src of [half, page]) expect(src).not.toMatch(/AppLink|from "next\/link"|router\.push/);
    expect(half).toContain("<a href={r.profileHref} className=");
  });
});
