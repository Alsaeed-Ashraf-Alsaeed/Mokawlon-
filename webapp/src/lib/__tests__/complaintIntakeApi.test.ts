// منصة مقاولون — the complaints register's complainant side on the new backend (SITE-INTAKE): Q1–Q6 as the app's API
// build sends them (the phone lane's COMPLAINTS-INTAKE), each refusal in its sentence, a document in three steps with the
// case it answers, the uploader's loop and count, and the engine by build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EVIDENCE_CLOSED, NATIONAL_ID_UNAVAILABLE, RATE_LIMITED, STORE_UNAVAILABLE, UPLOAD_FAILED, apiComplaintEngine,
} from "@/lib/api/complaints";
import { GENERIC, MESSAGES, attachInOrder, type AttachResult, type ComplaintDraft, type ComplaintEngine } from "@/lib/complaints";
import { EVIDENCE_MAX_FILES, evidenceLeft, type TrackedComplaint } from "@/lib/models/complaint";

const PHONE = "+966552170093";
const CASE_NO = "MK-2026-000123-K4QM";

/** An instant as the API sends one: core writes every stamp of a case by `toISOString()` (pinned below), so UTC with a
 *  `Z`. Written here from the Riyadh wall clock it stands for. */
const instant = (riyadh: string) => new Date(`${riyadh.replace(" ", "T")}+03:00`).toISOString();

/** What the API answers for a case (backend/api/src/complaint-routes.ts's TRACKED), with `evidence` listed. */
const tracked = (evidence: number) => ({
  caseNumber: CASE_NO, registeredAt: instant("2026-11-03 10:15:00"), dueAt: instant("2026-11-10 10:15:00"), closedAt: null,
  status: "received", statusLabel: "مقيّدة ومستلمة", category: "ad", categoryLabel: "إعلان عقاري",
  subject: "إعلان بسعر مضلل", details: "السعر المعلن نصف السعر الفعلي", reference: "", lastAction: "none",
  actionLabel: "لا يوجد إجراء", resolutionNote: "", resolvedAt: null, appealCount: 0, processingLabel: "ساعة",
  processingMinutes: 60, overdue: false, paused: false, metSla: null, canRespond: true, canWithdraw: true, canAppeal: false,
  timeline: [{ status: "received", statusLabel: "مقيّدة ومستلمة", action: "none", actionLabel: "لا يوجد إجراء", actor: "platform", at: instant("2026-11-03 10:15:00"), note: "" }],
  evidence: Array.from({ length: evidence }, (_, i) => ({ name: `مستند ${i + 1}.png`, at: instant("2026-11-03 10:20:00") })),
  // The register's own remainder (0353): here no upload is pending, so it is five less the documents.
  slotsLeft: 5 - evidence,
});

type Answer = { status: number; body?: unknown } | "unanswered" | "html";
const sent: { url: string; init: RequestInit }[] = [];
let answers: Answer[] = [];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const no = (status: number, code: string, reason?: string): Answer => ({ status, body: { error: reason ? { code, reason } : { code } } });

beforeEach(() => {
  sent.length = 0;
  answers = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    sent.push({ url: String(url), init });
    const a = answers.shift();
    if (a === undefined) throw new Error(`nothing to answer ${url}`);
    if (a === "unanswered") throw new TypeError("Failed to fetch");
    if (a === "html") return new Response("<html>bad gateway</html>", { status: 502 });
    return a.status === 204 ? new Response(null, { status: 204 }) : json(a.status, a.body ?? {});
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const bodyOf = (i: number) => JSON.parse(String(sent[i].init.body));
const DRAFT: ComplaintDraft = {
  name: "نورة", phone: ` ${PHONE} `, email: " ", nationalId: "", category: "ad", subject: "إعلان بسعر مضلل",
  details: "السعر المعلن نصف السعر الفعلي في الإعلان", againstPhone: "", reference: "  ",
};

describe("Q1, filing", () => {
  it("posts the draft unsigned to /complaints, an empty optional field as null, and reads the receipt's registeredAt", async () => {
    answers = [{ status: 200, body: { caseNumber: CASE_NO, registeredAt: instant("2026-11-03 10:15:00"), dueAt: instant("2026-11-10 10:15:00") } }];
    const res = await apiComplaintEngine.submitComplaint(DRAFT);
    expect(sent.map((s) => [s.url, s.init.method])).toEqual([["/api/v1/complaints", "POST"]]);
    expect(bodyOf(0)).toEqual({
      name: "نورة", phone: PHONE, email: null, nationalId: null, category: "ad", subject: "إعلان بسعر مضلل",
      details: "السعر المعلن نصف السعر الفعلي في الإعلان", againstPhone: null, reference: null, source: "web",
    });
    expect(res).toEqual({ success: true, caseNumber: CASE_NO, createdAt: "2026-11-03 10:15:00.000000", dueAt: "2026-11-10 10:15:00.000000", errorCode: null, message: "" });
  });

  it("puts the receipt's two instants on the Riyadh wall clock, as the Cloud Function wrote them, where the receipt cuts them", async () => {
    // What the API sends, from its source: every stamp of a case through core's `iso`, so the fixtures above are its shape.
    const core = readFileSync(join(__dirname, "..", "..", "..", "..", "backend", "core", "src", "complaints.ts"), "utf8");
    expect(core).toContain("const iso = (v: unknown): string => new Date(v as string).toISOString();");
    expect(core).toMatch(/registeredAt: iso\(r\.registered_at\), dueAt: iso\(r\.due_at\)/);
    // Filed at 01:30 in Riyadh, 22:30 the evening before in UTC: the receipt's date is Riyadh's, and so is the closing date's.
    answers = [{ status: 200, body: { caseNumber: CASE_NO, registeredAt: "2026-11-02T22:30:00.000Z", dueAt: "2026-11-09T22:30:00.000Z" } }];
    const res = await apiComplaintEngine.submitComplaint(DRAFT);
    expect([res.createdAt.slice(0, 16), res.dueAt.slice(0, 10)]).toEqual(["2026-11-03 01:30", "2026-11-10"]);
    // Nothing the API could not have meant is drawn as a date.
    answers = [{ status: 200, body: { caseNumber: CASE_NO, registeredAt: "x", dueAt: 7 } }];
    const odd = await apiComplaintEngine.submitComplaint(DRAFT);
    expect([odd.createdAt, odd.dueAt]).toEqual(["", ""]);
  });

  it("sends a filled optional field trimmed", async () => {
    answers = [{ status: 200, body: { caseNumber: CASE_NO, registeredAt: "x", dueAt: "y" } }];
    await apiComplaintEngine.submitComplaint({ ...DRAFT, email: " a@b.sa ", nationalId: "1234567890", againstPhone: " 0552170093 ", reference: " AD-7 " });
    expect(bodyOf(0)).toMatchObject({ email: "a@b.sa", nationalId: "1234567890", againstPhone: "0552170093", reference: "AD-7" });
  });

  it.each<[string, Answer, string]>([
    ["429 rate_limited", no(429, "rate_limited"), RATE_LIMITED],
    ["503 not_configured for the national id", no(503, "not_configured", "national_id"), NATIONAL_ID_UNAVAILABLE],
    ["503 not_configured for anything else", no(503, "not_configured", "something"), GENERIC],
    ["503 unavailable", no(503, "unavailable"), GENERIC],
    ["400 bad_request", no(400, "bad_request"), GENERIC],
    ["400 invalid_phone", no(400, "invalid_phone"), MESSAGES.invalid_phone!],
    ["400 invalid_national_id", no(400, "invalid_national_id"), MESSAGES.invalid_national_id!],
    ["400 invalid_category", no(400, "invalid_category"), MESSAGES.invalid_category!],
    ["a code only the Cloud Function sent", no(429, "ip_daily_limit"), GENERIC],
    ["no answer", "unanswered", MESSAGES.network!],
    ["an answer that is not the envelope", "html", GENERIC],
  ])("%s reads as its sentence", async (_name, answer, sentence) => {
    answers = [answer];
    const res = await apiComplaintEngine.submitComplaint(DRAFT);
    expect(res.success).toBe(false);
    expect(res.caseNumber).toBe("");
    expect(res.message).toBe(sentence);
  });
});

describe("Q2–Q5, the case", () => {
  it.each<[string, () => Promise<unknown>, string, Record<string, unknown>]>([
    ["track", () => apiComplaintEngine.trackComplaint(` ${CASE_NO} `, PHONE), "/api/v1/complaints/track", { caseNumber: CASE_NO, phone: PHONE }],
    ["respond", () => apiComplaintEngine.respondToComplaint(CASE_NO, PHONE, " الإعلان ما زال منشوراً "), "/api/v1/complaints/respond", { caseNumber: CASE_NO, phone: PHONE, message: "الإعلان ما زال منشوراً" }],
    ["appeal", () => apiComplaintEngine.appealComplaint(CASE_NO, PHONE, " لم يُحذف الإعلان بعد "), "/api/v1/complaints/appeal", { caseNumber: CASE_NO, phone: PHONE, reason: "لم يُحذف الإعلان بعد" }],
    ["withdraw with a reason", () => apiComplaintEngine.withdrawComplaint(CASE_NO, PHONE, " اتفقنا "), "/api/v1/complaints/withdraw", { caseNumber: CASE_NO, phone: PHONE, reason: "اتفقنا" }],
    ["withdraw with none", () => apiComplaintEngine.withdrawComplaint(CASE_NO, PHONE, "  "), "/api/v1/complaints/withdraw", { caseNumber: CASE_NO, phone: PHONE, reason: null }],
  ])("%s posts the pair and its text, and draws the case it answers", async (_name, call, path, body) => {
    answers = [{ status: 200, body: { complaint: tracked(2) } }];
    const res = (await call()) as { success: boolean; complaint: TrackedComplaint };
    expect(sent.map((s) => [s.url, s.init.method])).toEqual([[path, "POST"]]);
    expect(bodyOf(0)).toEqual(body);
    expect(res.success).toBe(true);
    // The registration date is the API's `registeredAt`; a case not closed has no closing date.
    expect(res.complaint).toMatchObject({ caseNumber: CASE_NO, createdAt: "2026-11-03 10:15:00.000000", closedAt: "", resolvedAt: "", canRespond: true });
    expect(res.complaint.evidence).toHaveLength(2);
    expect(res.complaint.timeline[0]).toMatchObject({ status: "received", statusLabel: "مقيّدة ومستلمة" });
  });

  it("puts every stamp of a case on the Riyadh wall clock: registered, due, closed, resolved, each stage and each document", async () => {
    const core = readFileSync(join(__dirname, "..", "..", "..", "..", "backend", "core", "src", "complaints.ts"), "utf8");
    expect(core).toMatch(/registeredAt: iso\(c\.registered_at\), dueAt: iso\(c\.due_at\), closedAt: isoOrNull\(c\.closed_at\)/);
    for (const by of ["resolvedAt: isoOrNull(c.resolved_at)", "at: iso(t.at)", "at: iso(e.at)"]) expect(core).toContain(by);
    const late = "2026-11-04T21:45:00.000Z"; // 00:45 on 5 November in Riyadh
    answers = [{ status: 200, body: { complaint: {
      ...tracked(1), dueAt: late, closedAt: late, resolvedAt: late, status: "resolved",
      timeline: [{ ...tracked(0).timeline[0], at: late }], evidence: [{ name: "مستند.png", at: late }],
    } } }];
    const res = await apiComplaintEngine.trackComplaint(CASE_NO, PHONE);
    const c = res.complaint!;
    const wall = "2026-11-05 00:45:00.000000";
    expect([c.createdAt, c.dueAt, c.closedAt, c.resolvedAt, c.timeline[0].at, c.evidence[0].at])
      .toEqual(["2026-11-03 10:15:00.000000", wall, wall, wall, wall, wall]);
    // The other fields of a stage and a document are as sent.
    expect(c.timeline[0]).toMatchObject({ status: "received", actor: "platform", note: "" });
    expect(c.evidence[0].name).toBe("مستند.png");
  });

  it.each<[string, Answer, string]>([
    ["404 not_found", no(404, "not_found"), MESSAGES.not_found!],
    ["409 case_closed", no(409, "case_closed"), MESSAGES.case_closed!],
    ["409 appeal_closed", no(409, "appeal_closed"), MESSAGES.appeal_closed!],
    ["400 invalid_reason", no(400, "invalid_reason"), MESSAGES.invalid_reason!],
    ["429 rate_limited", no(429, "rate_limited"), RATE_LIMITED],
    ["503 not_configured", no(503, "not_configured"), GENERIC],
    ["a 200 with no case in it", { status: 200, body: {} }, GENERIC],
  ])("%s reads as its sentence", async (_name, answer, sentence) => {
    answers = [answer];
    expect(await apiComplaintEngine.appealComplaint(CASE_NO, PHONE, "لم يُحذف الإعلان بعد")).toMatchObject({ success: false, complaint: null, message: sentence });
  });
});

describe("Q6, one document", () => {
  const SIGNED = { status: 200, body: { ordinal: 2, upload: { url: "https://files.mokawlon.com/private/c/2?sig=1", headers: { "Content-Type": "image/png", "X-Amz-Meta-Case": "c", "Content-Length": "5" }, expiresInSeconds: 300 } } };
  const png = (name = "لقطة الإعلان.png") => new File(["bytes"], name, { type: "image/png" });

  it("signs, PUTs the bytes straight to the store with the signed headers and no cookies, completes by ordinal, and answers the case", async () => {
    answers = [SIGNED, { status: 200 }, { status: 200, body: { complaint: tracked(2) } }];
    const res = await apiComplaintEngine.attachOne(CASE_NO, ` ${PHONE}`, png());
    expect(sent.map((s) => [s.url, s.init.method])).toEqual([
      ["/api/v1/complaints/evidence", "POST"],
      ["https://files.mokawlon.com/private/c/2?sig=1", "PUT"],
      ["/api/v1/complaints/evidence/complete", "POST"],
    ]);
    expect(bodyOf(0)).toEqual({ caseNumber: CASE_NO, phone: PHONE, name: "لقطة الإعلان.png", contentType: "image/png", bytes: 5 });
    expect(sent[1].init.headers).toEqual({ "content-type": "image/png", "x-amz-meta-case": "c" });
    expect(sent[1].init.credentials).toBe("omit");
    expect(sent[1].init.body).toBeInstanceOf(Blob);
    expect(bodyOf(2)).toEqual({ caseNumber: CASE_NO, phone: PHONE, ordinal: 2 });
    expect(res).toMatchObject({ success: true, attached: 1, message: "" });
    expect(res.complaint?.evidence).toHaveLength(2);
  });

  it("sends the browser's type for a PDF, and a name past two hundred characters cut to two hundred", async () => {
    answers = [SIGNED, { status: 200 }, { status: 200, body: { complaint: tracked(1) } }];
    const long = `${"ع".repeat(250)}.pdf`;
    await apiComplaintEngine.attachOne(CASE_NO, PHONE, new File(["%PDF"], long, { type: "application/pdf" }));
    expect(bodyOf(0)).toMatchObject({ contentType: "application/pdf", bytes: 4, name: "ع".repeat(200) });
  });

  it("refuses an ordinal that is not a whole number before any PUT, in the generic sentence", async () => {
    for (const ordinal of [1.5, "2", null]) {
      sent.length = 0;
      answers = [{ status: 200, body: { ...SIGNED.body, ordinal } }];
      expect(await apiComplaintEngine.attachOne(CASE_NO, PHONE, png())).toMatchObject({ success: false, attached: 0, complaint: null, message: GENERIC });
      expect(sent).toHaveLength(1);
    }
  });

  it.each<[string, Answer[], number, string]>([
    ["Q6a 415 unsupported_type", [no(415, "unsupported_type")], 1, MESSAGES.bad_file_type!],
    ["Q6a 400 too_many_files", [no(400, "too_many_files")], 1, MESSAGES.too_many_files!],
    ["Q6a 409 case_closed", [no(409, "case_closed")], 1, EVIDENCE_CLOSED],
    ["Q6a 404 not_found", [no(404, "not_found")], 1, MESSAGES.not_found!],
    ["Q6a 429 rate_limited", [no(429, "rate_limited")], 1, RATE_LIMITED],
    ["Q6a 503 not_configured", [no(503, "not_configured")], 1, STORE_UNAVAILABLE],
    ["Q6a 503 store_unavailable", [no(503, "store_unavailable")], 1, STORE_UNAVAILABLE],
    ["Q6a 503 unavailable", [no(503, "unavailable")], 1, GENERIC],
    ["Q6a 400 bad_request", [no(400, "bad_request")], 1, GENERIC],
    ["a PUT the store refused", [SIGNED, { status: 403, body: {} }], 2, UPLOAD_FAILED],
    ["a PUT that got no answer", [SIGNED, "unanswered"], 2, UPLOAD_FAILED],
    ["Q6b 409 nothing_uploaded", [SIGNED, { status: 200 }, no(409, "conflict", "nothing_uploaded")], 3, UPLOAD_FAILED],
    ["Q6b 409 not_what_was_signed", [SIGNED, { status: 200 }, no(409, "conflict", "not_what_was_signed")], 3, UPLOAD_FAILED],
    ["Q6b 503 store_unavailable", [SIGNED, { status: 200 }, no(503, "store_unavailable")], 3, STORE_UNAVAILABLE],
    ["Q6b 409 case_closed", [SIGNED, { status: 200 }, no(409, "case_closed")], 3, EVIDENCE_CLOSED],
    ["Q6b no answer", [SIGNED, { status: 200 }, "unanswered"], 3, MESSAGES.network!],
  ])("%s reads as its sentence, and asks nothing after it", async (_name, given, asked, sentence) => {
    answers = given;
    const res = await apiComplaintEngine.attachOne(CASE_NO, PHONE, png());
    expect(res).toMatchObject({ success: false, attached: 0, complaint: null, message: sentence });
    expect(sent).toHaveLength(asked);
    // rev11's F-c: the evidence door refuses only the closed cases that take no appeal, so no refusal of a document
    // offers one — the uploader keeps its sentence past the redraw (standingRefusal), beside a line that says there is none.
    expect(res.message).not.toContain("التظلم");
  });

  it("a closed case refuses a document in its own sentence, and a case action in the register's", async () => {
    expect(EVIDENCE_CLOSED).toBe("هذه الشكوى مغلقة ولم تعد تقبل مستندات.");
    answers = [no(409, "case_closed")];
    const withdraw = await apiComplaintEngine.withdrawComplaint(CASE_NO, PHONE, "لم أعد بحاجة إليها");
    expect(withdraw).toMatchObject({ success: false, message: MESSAGES.case_closed });
  });

  it("a document in whose completion names no case is still attached, with no case to draw", async () => {
    answers = [SIGNED, { status: 200 }, { status: 200, body: {} }];
    expect(await apiComplaintEngine.attachOne(CASE_NO, PHONE, png())).toMatchObject({ success: true, attached: 1, complaint: null });
  });
});

describe("the uploader's loop and count", () => {
  const taken = (evidence: number): AttachResult => ({ success: true, attached: 1, complaint: tracked(evidence) as unknown as TrackedComplaint, errorCode: null, message: "" });
  const counted: AttachResult = { success: true, attached: 1, complaint: null, errorCode: null, message: "" };
  const refusal: AttachResult = { success: false, attached: 0, complaint: null, errorCode: "conflict", message: UPLOAD_FAILED };
  const files = [1, 2, 3].map((i) => new File(["x"], `${i}.png`, { type: "image/png" }));

  // The case as Q2 answers it after a refusal: one document listed, and a dead PUT's place still held (0353).
  const heldAfterRefusal = { ...tracked(1), slotsLeft: 3 } as unknown as TrackedComplaint;
  const trackedNow = () => vi.fn<ComplaintEngine["trackComplaint"]>(async () => ({ success: true, complaint: heldAfterRefusal, errorCode: null, message: "" }));

  it("hands on each case as it comes, stops at the first refusal with the documents before it kept, and asks the register once more", async () => {
    const queue = [taken(1), refusal, taken(3)];
    const engine = { attachOne: vi.fn<ComplaintEngine["attachOne"]>(async () => queue.shift()!), trackComplaint: trackedNow() };
    const cases: (number | null)[][] = [];
    let attached = 0;
    const out = await attachInOrder(engine, CASE_NO, PHONE, files, {
      attached: (n) => { attached += n; }, case: (c) => cases.push([c.evidence.length, (c as { slotsLeft?: number }).slotsLeft ?? null]),
    });
    expect(engine.attachOne.mock.calls.map((c) => [c[0], c[1], c[2].name])).toEqual([[CASE_NO, PHONE, "1.png"], [CASE_NO, PHONE, "2.png"]]);
    // rev11's SI-a: a refusal answers no case, and a PUT that died may hold its place; the register says what is left.
    expect(engine.trackComplaint.mock.calls).toEqual([[CASE_NO, PHONE]]);
    expect({ out, attached, cases }).toEqual({ out: { refused: UPLOAD_FAILED, answered: true }, attached: 1, cases: [[1, 4], [1, 3]] });
  });

  it("a refusal whose second question fails still says the refusal, and hands on nothing more", async () => {
    const engine = {
      attachOne: vi.fn<ComplaintEngine["attachOne"]>(async () => refusal),
      trackComplaint: vi.fn<ComplaintEngine["trackComplaint"]>(async () => { throw new Error("network"); }),
    };
    const cases: unknown[] = [];
    const out = await attachInOrder(engine, CASE_NO, PHONE, files, { attached: () => {}, case: (c) => cases.push(c) });
    expect({ out, cases }).toEqual({ out: { refused: UPLOAD_FAILED, answered: false }, cases: [] });
  });

  it("says when no case came back, so the caller asks for it again (the Cloud Function's); with no refusal it asks nothing more", async () => {
    const engine = { attachOne: vi.fn(async () => counted), trackComplaint: trackedNow() };
    const out = await attachInOrder(engine, CASE_NO, PHONE, files.slice(0, 2), { attached: () => {}, case: () => {} });
    expect(out).toEqual({ refused: null, answered: false });
    expect(engine.trackComplaint).not.toHaveBeenCalled();
  });

  it("counts what is left from the register's own list when one came back, else from what was drawn and attached here", () => {
    expect(evidenceLeft(0, 0, null)).toBe(EVIDENCE_MAX_FILES);
    expect(evidenceLeft(2, 1, null)).toBe(2);
    // A receipt is drawn with none listed; the case Q6b answered lists four (three from another tab), so one is left.
    expect(evidenceLeft(0, 1, 4)).toBe(1);
    expect(evidenceLeft(0, 0, 5)).toBe(0);
    expect(evidenceLeft(4, 3, null)).toBe(0);
    // rev11's SI-a: the register's own remainder, when the case said it, over any list: one listed and a dead PUT's
    // place held is three left, not four; it is clamped to the five.
    expect(evidenceLeft(0, 0, 1, 3)).toBe(3);
    expect(evidenceLeft(1, 0, null, 3)).toBe(3);
    expect(evidenceLeft(0, 0, null, 0)).toBe(0);
    expect(evidenceLeft(0, 0, null, 9)).toBe(EVIDENCE_MAX_FILES);
    expect(evidenceLeft(0, 0, null, -1)).toBe(0);
  });

  it("reads the register's remainder from a case, and none from a source that does not say or a malformed one", async () => {
    answers.push({ status: 200, body: { complaint: { ...tracked(1), slotsLeft: 3 } } });
    expect((await apiComplaintEngine.trackComplaint(CASE_NO, PHONE)).complaint?.slotsLeft).toBe(3);
    for (const bad of [undefined, 2.5, -1, 6, "3"]) {
      answers.push({ status: 200, body: { complaint: { ...tracked(1), slotsLeft: bad } } });
      expect((await apiComplaintEngine.trackComplaint(CASE_NO, PHONE)).complaint?.slotsLeft, String(bad)).toBeNull();
    }
  });

  it("the tracker hands the uploader the case's remainder, and the uploader counts by the latest case it was answered", () => {
    const read = (f: string) => readFileSync(join(__dirname, "..", "..", "components", "complaints", f), "utf8");
    expect(read("ComplaintTracker.tsx")).toContain("slotsLeft={c.slotsLeft}");
    const u = read("EvidenceUploader.tsx");
    expect(u).toContain("evidenceLeft(alreadyAttached, done, listed, slots ?? slotsLeft)");
    expect(u).toContain("setSlots(complaint.slotsLeft);");
  });
});

describe("a PUT is bounded by its signature's life (rev11's SI-b)", () => {
  it("gives up a PUT nobody answered once the signature is out, and bounds none when no life was sent", async () => {
    const { putTo } = await import("@/lib/api/uploads");
    const seen: (AbortSignal | undefined)[] = [];
    const hangs = vi.fn(async (_u: string, init: RequestInit = {}) => {
      seen.push(init.signal ?? undefined);
      return new Promise<Response>((_ok, no) => init.signal?.addEventListener("abort", () => no(init.signal?.reason)));
    }) as unknown as typeof fetch;
    const started = Date.now();
    expect(await putTo({ url: "https://files.mokawlon.com/private/evidence/x/1.png", headers: {}, expiresInSeconds: 0.05 }, "image/png", new Blob(["x"]), hangs)).toBe("network");
    expect(Date.now() - started).toBeLessThan(5000);
    expect(seen[0]).toBeInstanceOf(AbortSignal);
    const answered = vi.fn(async (_u: string, init: RequestInit = {}) => { seen.push(init.signal ?? undefined); return new Response(null, { status: 200 }); }) as unknown as typeof fetch;
    expect(await putTo({ url: "https://files.mokawlon.com/private/evidence/x/1.png", headers: {} }, "image/png", new Blob(["x"]), answered)).toBeNull();
    expect(seen[1]).toBeUndefined();
  });
});

describe("the engine by build", () => {
  afterEach(() => { vi.doUnmock("@/lib/auth/builtSignIn"); vi.resetModules(); });
  it.each([["api", "apiComplaintEngine"], ["firebase", "firebaseComplaintEngine"]] as const)("a build for %s files on %s", async (mode, name) => {
    vi.resetModules();
    vi.doMock("@/lib/auth/builtSignIn", () => ({ builtSignIn: mode }));
    const { loadComplaintEngine } = await import("@/components/complaints/complaintsChoice");
    const engines = { ...(await import("@/lib/api/complaints")), ...(await import("@/lib/complaints")) } as Record<string, unknown>;
    expect(await loadComplaintEngine()).toBe(engines[name]);
  });

  it("the form, the tracker and the uploader reach the register only through the engine", () => {
    for (const file of ["ComplaintForm.tsx", "ComplaintTracker.tsx", "EvidenceUploader.tsx"]) {
      const src = readFileSync(join(__dirname, "..", "..", "components", "complaints", file), "utf8");
      expect(src, file).toContain("loadComplaintEngine()");
      // A bare call is the Cloud Functions' door, whatever the build; the engine's own (`engine.trackComplaint(`) is not.
      expect(src, file).not.toMatch(/(?<![.\w])(submitComplaint|trackComplaint|respondToComplaint|appealComplaint|withdrawComplaint|attachComplaintEvidence)\s*\(/);
      expect(src, file).not.toMatch(/import \{[^}]*\b(submitComplaint|trackComplaint|respondToComplaint|appealComplaint|withdrawComplaint|attachComplaintEvidence)\b[^}]*\} from "@\/lib\/complaints"/);
    }
  });
});
