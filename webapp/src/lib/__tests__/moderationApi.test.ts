// منصة مقاولون — «إبلاغ» and «حظر» on the new backend (W-10a): the app's ModerationMenu on its API build, by the author's
// account. O1's body as the app's ReportsApi sends it; a signed report going signed or not at all, in one request; one's
// own account refused; the address looked up only when an action needs it; the block offered only with the mark; the
// words the site's own menu says, and what this build's block does; the gate; no Firebase in reach; and the two pages
// that can name an author mounting it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import {
  MODERATION_COPY, accountOf, contentRef, contentReportBody, isApiId, reportBody, sendBlock, sendBlockByContent, sendReport,
  sendReportByContent, type ModerationDoors, type ReportDraft,
} from "@/lib/models/moderationApi";
import { blockAccount, blockByContent, contractorAt, fileReport, fileReportByContent, type ReportBody } from "@/lib/api/moderation";
import { REPORT_REASONS, type ReportedContentKind } from "@/lib/models/report";
import { SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES } from "@/lib/api/messages";
import type { ApiResult } from "@/lib/api/client";
import { REPORT_KINDS, REPORT_REASONS as CORE_REASONS } from "../../../../backend/core/src/reports.ts";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
// Each `dynamic()` is a marker naming the module it would load, so the gate's choice is readable from its element.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) => {
    const C = () => null;
    (C as unknown as { loads: string }).loads = /ReportOrBlockApi/.test(String(loader)) ? "api" : "?";
    return C;
  },
}));
const mark = vi.hoisted(() => ({ held: false, told: 0 }));
vi.mock("@/lib/auth/signedInMark", () => ({
  holdsSignIn: () => mark.held, subscribeToMark: () => () => {}, markMayHaveChanged: () => { mark.told++; },
}));
vi.stubGlobal("document", { cookie: "" });

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const read = (p: string) => readFileSync(join(REPO, p), "utf8");
const AUTHOR = "01890a5d-ac96-774b-bcce-b302099d0001", ME = "01890a5d-ac96-774b-bcce-b302099d0002";
const PHOTO = "01890a5d-ac96-774b-bcce-b302099d0003";
afterEach(() => { delete process.env.MOKAWLON_BUILT_FOR_SIGN_IN; mark.held = false; mark.told = 0; });

const draft = (over: Partial<ReportDraft> = {}): ReportDraft =>
  ({ kind: "profile", reason: "scam", details: "", contentId: AUTHOR, contentSummary: "", ...over });
const ok = <T,>(data: T): ApiResult<T> => ({ ok: true, status: 200, data });
const no = (status: number, error: { code: string; reason?: string }): ApiResult<never> => ({ ok: false, status, error });

/** Doors that answer as scripted and remember every call, in order. */
function doors(script: Partial<{ [K in keyof ModerationDoors]: Awaited<ReturnType<ModerationDoors[K]>> }> = {}) {
  const calls: string[] = [];
  const bodies: ReportBody[] = [];
  const contentBodies: object[] = [];
  const d: ModerationDoors = {
    contractorAt: async (slug) => { calls.push(`c2 ${slug}`); return script.contractorAt ?? ok({ id: AUTHOR }); },
    fileReport: async (body, signed) => {
      calls.push(signed ? "o1 signed" : "o1 guest"); bodies.push(body); return script.fileReport ?? ok({ id: PHOTO });
    },
    blockAccount: async (id) => { calls.push(`m2 ${id}`); return script.blockAccount ?? { ok: true, status: 204, data: null }; },
    unblock: async (id) => { calls.push(`m3 ${id}`); return script.unblock ?? { ok: true, status: 204, data: null }; },
    fileReportByContent: async (body, signed) => {
      calls.push(signed ? "o1b signed" : "o1b guest"); contentBodies.push(body); return script.fileReportByContent ?? ok({ id: PHOTO });
    },
    blockByContent: async (body) => { calls.push(`m2b ${JSON.stringify(body)}`); return script.blockByContent ?? ok({ id: AUTHOR }); },
  };
  return { d, calls, bodies, contentBodies };
}

describe("what a report sends: O1's body, as the app's ReportsApi builds it", () => {
  it("every key O1 takes and no other, contentKey never sent, the content's id only when it is one of the API's", () => {
    const body = reportBody(AUTHOR, draft({ details: "  احتيال  ", contentSummary: "نبذة" }));
    expect(body).toEqual({
      reportedUserId: AUTHOR, kind: "profile", reason: "scam", details: "احتيال", contentId: AUTHOR, contentKey: null,
      contentSummary: "نبذة",
    });
    // The set is O1's own: its schema's properties, read from the route.
    const route = read("backend/api/src/report-routes.ts");
    const props = /app\.post\('\/api\/v1\/reports'[\s\S]*?properties: \{([\s\S]*?)\} \},\n\s*response/.exec(route)?.[1] ?? "";
    expect([...props.matchAll(/(\w+): /g)].map((m) => m[1]).filter((k) => k !== "type" && k !== "enum" && k !== "maxLength").sort())
      .toEqual(Object.keys(body).sort());
    // And the app's: ReportsApi.file sends the same seven.
    const app = read("mobile-app/lib/data/api/reports_api.dart");
    for (const k of Object.keys(body)) expect(app, k).toContain(`'${k}':`);
    expect(reportBody(AUTHOR, draft({ contentId: "2026-01-01T00:00:00.000Z" })).contentId).toBeNull();
    expect(reportBody(AUTHOR, draft({ contentId: "+966500000000" })).contentId).toBeNull();
  });

  it("the details trimmed and cut at 500, the summary at 1000, between characters as O1's schema counts them", () => {
    const body = reportBody(AUTHOR, draft({ details: ` ${"ب".repeat(499)}😀😀 `, contentSummary: "😀".repeat(1001) }));
    expect(Array.from(body.details)).toHaveLength(500);
    expect(body.details.endsWith("😀")).toBe(true);
    expect(Array.from(body.contentSummary)).toHaveLength(1000);
    expect(body.contentSummary.isWellFormed()).toBe(true);
  });

  it("the kinds and reasons the site offers are O1's, and an id is what the API's pattern and the app's isApiId take", () => {
    const kinds: ReportedContentKind[] = ["profile", "ideaPhoto"];
    for (const k of kinds) expect(REPORT_KINDS).toContain(k);
    expect(REPORT_REASONS.map((r) => r.value).sort()).toEqual([...CORE_REASONS].sort());
    const api = new RegExp(UUID_PATTERN);
    for (const s of [AUTHOR, AUTHOR.toUpperCase(), "not-an-id", `${AUTHOR}x`, ""]) expect(isApiId(s), s).toBe(api.test(s));
  });
});

describe("whom it names", () => {
  it("the page's account, asking nobody; an address looked up by C2 only when an action needs it", async () => {
    const a = doors();
    expect(await accountOf({ account: AUTHOR }, a.d)).toEqual({ ok: true, account: AUTHOR });
    expect(a.calls).toEqual([]);
    expect(await accountOf({ slug: "moassasat-albinaa-7h3k" }, a.d)).toEqual({ ok: true, account: AUTHOR });
    expect(a.calls).toEqual(["c2 moassasat-albinaa-7h3k"]);
  });

  it("an address C2 does not answer, or answers with no id of the API's, is the app's sentence, and nothing is sent", async () => {
    for (const r of [no(404, { code: "not_found" }), no(0, { code: "network" }), ok({ id: "x" })]) {
      expect(await accountOf({ slug: "gone" }, doors({ contractorAt: r as ApiResult<{ id: string }> }).d))
        .toEqual({ ok: false, message: MODERATION_COPY.unreachable });
    }
    expect(await accountOf({ account: "+966500000000" }, doors().d)).toEqual({ ok: false, message: MODERATION_COPY.unreachable });
  });
});

describe("a report: signed goes signed, or not at all", () => {
  it("signed: O1 alone, signed-only — no read first", async () => {
    const a = doors();
    expect(await sendReport(true, AUTHOR, draft(), a.d)).toEqual({ ok: true });
    expect(a.calls).toEqual(["o1 signed"]);
  });

  it("signed, and the sign-in ended on the way: the refusal said, and nothing filed", async () => {
    for (const code of ["session_revoked", "token_invalid", "unauthenticated"]) {
      const a = doors({ fileReport: no(401, { code }) });
      expect(await sendReport(true, AUTHOR, draft(), a.d), code).toEqual({ ok: false, message: SIGN_IN_MESSAGES[code] });
      expect(a.calls).toEqual(["o1 signed"]);
    }
  });

  it("one's own account: O1's own refusal (409 self), in the app's words", async () => {
    const a = doors({ fileReport: no(409, { code: "conflict", reason: "self" }) });
    expect(await sendReport(true, AUTHOR, draft(), a.d)).toEqual({ ok: false, message: "لا يمكنك التعامل مع حسابك" });
    expect(SIGN_IN_CONFLICTS.self).toBe("لا يمكنك التعامل مع حسابك");
    expect(read("backend/api/src/report-routes.ts")).toContain("case 'self': return fail(reply, 409, 'conflict', { reason: 'self' });");
  });

  it("a guest: O1 alone, as nobody's (0120)", async () => {
    const a = doors();
    expect(await sendReport(false, AUTHOR, draft(), a.d)).toEqual({ ok: true });
    expect(a.calls).toEqual(["o1 guest"]);
    expect(a.bodies[0].reportedUserId).toBe(AUTHOR);
  });

  it("O1's refusals in the app's words, a lost connection as the menu's own line", async () => {
    const said = async (r: ApiResult<{ id: string }>) => sendReport(false, AUTHOR, draft(), doors({ fileReport: r }).d);
    expect(await said(no(429, { code: "rate_limited" }))).toEqual({ ok: false, message: SIGN_IN_MESSAGES.rate_limited });
    expect(await said(no(404, { code: "not_found" }))).toEqual({ ok: false, message: SIGN_IN_MESSAGES.not_found });
    expect(await said(no(409, { code: "conflict", reason: "self" }))).toEqual({ ok: false, message: SIGN_IN_CONFLICTS.self });
    expect(await said(no(0, { code: "network" }))).toEqual({ ok: false, message: MODERATION_COPY.reportFailed });
  });
});

describe("a block: the server's list, by the account", () => {
  it("M2 to block, M3 to lift it; refusals in the app's words, a lost connection as the menu's own line", async () => {
    const a = doors();
    expect(await sendBlock(false, AUTHOR, a.d)).toEqual({ ok: true });
    expect(await sendBlock(true, AUTHOR, a.d)).toEqual({ ok: true });
    expect(a.calls).toEqual([`m2 ${AUTHOR}`, `m3 ${AUTHOR}`]);
    expect(await sendBlock(false, AUTHOR, doors({ blockAccount: no(409, { code: "conflict", reason: "self" }) }).d))
      .toEqual({ ok: false, message: SIGN_IN_CONFLICTS.self });
    expect(await sendBlock(false, AUTHOR, doors({ blockAccount: no(0, { code: "network" }) }).d))
      .toEqual({ ok: false, message: MODERATION_COPY.blockFailed });
  });
});

describe("the words", () => {
  it("the site's own menu's (the Firebase half), word for word, and the app's where that half has none", () => {
    const live = readFileSync(join(SRC, "components/ModerationMenuLive.tsx"), "utf8");
    for (const k of ["reportSent", "reportFailed", "blockConfirm", "blockFailed"] as const) {
      expect(live, k).toContain(MODERATION_COPY[k]);
    }
    expect(read("mobile-app/lib/ui/widgets/moderation/moderation_menu.dart")).toContain(`'${MODERATION_COPY.unreachable}'`);
  });

  it("what a block does on this build, and not the Firebase half's «this page only records it» (the review's H2)", () => {
    const live = readFileSync(join(SRC, "components/ModerationMenuLive.tsx"), "utf8");
    expect(live).toContain("هذه الصفحة تسجّله فقط");
    expect(MODERATION_COPY.blockedNote).not.toMatch(/تسجّله فقط|على جوالك/);
    expect(MODERATION_COPY.blockedNote).toBe("حُظر. لن تصلك رسائله ولا إشعاراته، ولن يظهر في محفوظاتك؛ الصفحات العامة تبقى كما هي.");
    // Each clause, where this build does it: the chat between them closed, their notices not shown, /me/saved without them.
    expect(read("backend/core/src/chat.ts")).toContain("case 'blocked': return { outcome: 'blocked' };");
    expect(read("backend/db/migrations/0337_a_blocked_persons_notifications_are_not_shown.sql"))
      .toContain("AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = app_account_id() AND b.blocked_id = x.actor_id)");
    expect(readFileSync(join(SRC, "lib/data/mySavedPage.ts"), "utf8")).toContain("blocked: (await blockedAccounts(tx)).map((b) => b.id),");
    expect(readFileSync(join(SRC, "components/ReportOrBlockApi.tsx"), "utf8")).toContain("{MODERATION_COPY.blockedNote}");
  });
});

// REPORT-BY-CONTENT: a page that names nobody — a property, a listing, a sponsored advert, a request — reports and
// blocks by its content's id (O1b, M2b), and the server finds whom they name (the owner, 3 and 5 Nov 2026).
describe("content: O1b and M2b, by the content's id", () => {
  const C = (kind: "property" | "listing" | "sponsoredAd" | "request") => ({ kind, id: PHOTO });

  it("each kind names its content in the API's own field, and nothing of whom it names", () => {
    expect([C("property"), C("listing"), C("sponsoredAd"), C("request")].map((c) => contentRef(c))).toEqual([
      { propertyId: PHOTO }, { listingId: PHOTO }, { sponsoredAdId: PHOTO }, { requestId: PHOTO },
    ]);
    const body = contentReportBody(C("property"), { reason: "scam", details: `  ي\u0000طلب ${"س".repeat(600)} ` });
    expect(Object.keys(body).sort()).toEqual(["details", "propertyId", "reason"]);
    expect(body.details.includes("\u0000")).toBe(false);
    expect(Array.from(body.details)).toHaveLength(500);
    // The API's two doors take these fields and these alone (content-schema.ts).
    const schema = read("backend/api/src/content-schema.ts");
    for (const f of ["propertyId", "listingId", "sponsoredAdId", "requestId"]) expect(schema).toContain(`${f}: UUID`);
  });

  it("the content names no account to look up: nothing is asked, and the report goes without one", async () => {
    const { d, calls } = doors();
    expect(await accountOf({ content: C("listing") }, d)).toEqual({ ok: false, message: MODERATION_COPY.unreachable });
    expect(calls).toEqual([]);
  });

  it("a report: O1b alone, signed as the visitor was drawn; one's own content in the app's words; a lost connection as the menu's line", async () => {
    const signed = doors();
    expect(await sendReportByContent(true, C("request"), { reason: "spam", details: "" }, signed.d)).toEqual({ ok: true });
    expect(signed.calls).toEqual(["o1b signed"]);
    expect(signed.contentBodies).toEqual([{ requestId: PHOTO, reason: "spam", details: "" }]);
    const guest = doors();
    expect(await sendReportByContent(false, C("property"), { reason: "spam", details: "" }, guest.d)).toEqual({ ok: true });
    expect(guest.calls).toEqual(["o1b guest"]);
    const self = doors({ fileReportByContent: no(409, { code: "conflict", reason: "self" }) });
    expect(await sendReportByContent(true, C("property"), { reason: "spam", details: "" }, self.d))
      .toEqual({ ok: false, message: SIGN_IN_CONFLICTS.self });
    const lost = doors({ fileReportByContent: no(0, { code: "network" }) });
    expect(await sendReportByContent(true, C("property"), { reason: "spam", details: "" }, lost.d))
      .toEqual({ ok: false, message: MODERATION_COPY.reportFailed });
  });

  it("a block: M2b names the account, which M3 then lifts; an answer naming none is a failure, as nothing could lift it", async () => {
    const { d, calls } = doors();
    const made = await sendBlockByContent(C("sponsoredAd"), d);
    expect(made).toEqual({ ok: true, account: AUTHOR });
    expect(await sendBlock(true, AUTHOR, d)).toEqual({ ok: true });
    expect(calls).toEqual([`m2b ${JSON.stringify({ sponsoredAdId: PHOTO })}`, `m3 ${AUTHOR}`]);
    expect(await sendBlockByContent(C("property"), doors({ blockByContent: ok({ id: "not-an-id" }) }).d))
      .toEqual({ ok: false, message: MODERATION_COPY.blockFailed });
    expect(await sendBlockByContent(C("property"), doors({ blockByContent: no(404, { code: "not_found" }) }).d))
      .toMatchObject({ ok: false });
    expect(await sendBlockByContent(C("property"), doors({ blockByContent: no(0, { code: "network" }) }).d))
      .toEqual({ ok: false, message: MODERATION_COPY.blockFailed });
  });

  it("M2b's 429 is metered per account, so it is said without «من هذا الجهاز», as the app's; O1's and O1b's keep the device's", async () => {
    const limited = no(429, { code: "rate_limited" });
    expect(await sendBlockByContent(C("property"), doors({ blockByContent: limited }).d))
      .toEqual({ ok: false, message: SIGN_IN_MESSAGES.rate_limited_generic });
    expect(SIGN_IN_MESSAGES.rate_limited_generic).toBe("محاولات كثيرة، برجاء المحاولة لاحقا");
    // CONTROLS: the two report doors, metered per device, still say the device's sentence.
    expect(await sendReport(false, AUTHOR, draft(), doors({ fileReport: limited }).d))
      .toEqual({ ok: false, message: SIGN_IN_MESSAGES.rate_limited });
    expect(await sendReportByContent(false, C("property"), draft(), doors({ fileReportByContent: limited }).d))
      .toEqual({ ok: false, message: SIGN_IN_MESSAGES.rate_limited });
    expect(SIGN_IN_MESSAGES.rate_limited).not.toBe(SIGN_IN_MESSAGES.rate_limited_generic);
  });
});

describe("the requests it sends", () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify({ id: AUTHOR }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;

  it("O1, M2 and C2 at the paths the API serves", async () => {
    await fileReport(reportBody(AUTHOR, draft()), false, fetcher);
    await blockAccount(AUTHOR, fetcher);
    await contractorAt("مؤسسة-البناء", fetcher);
    expect(seen.map((s) => `${s.init.method} ${s.url}`)).toEqual([
      "POST /api/v1/reports", `PUT /api/v1/me/blocked/${AUTHOR}`,
      `GET /api/v1/contractors/${encodeURIComponent("مؤسسة-البناء")}`,
    ]);
    expect(JSON.parse(String(seen[0].init.body))).toEqual(reportBody(AUTHOR, draft()));
    const api = ["report-routes.ts", "social-routes.ts", "server.ts"].map((f) => read(`backend/api/src/${f}`)).join("\n");
    for (const route of ["app.post('/api/v1/reports'", "app.put('/api/v1/me/blocked/:userId'",
      "app.get('/api/v1/contractors/:slugOrId'"]) expect(api, route).toContain(route);
  });

  it("O1b and M2b at the paths the API serves, each body as built", async () => {
    seen.length = 0;
    const body = contentReportBody({ kind: "listing", id: PHOTO }, { reason: "spam", details: "x" });
    await fileReportByContent(body, false, fetcher);
    await blockByContent({ propertyId: PHOTO }, fetcher);
    expect(seen.map((s) => `${s.init.method} ${s.url}`)).toEqual(["POST /api/v1/reports/by-content", "POST /api/v1/me/blocked/by-content"]);
    expect(seen.map((s) => JSON.parse(String(s.init.body)))).toEqual([body, { propertyId: PHOTO }]);
    const api = ["report-routes.ts", "social-routes.ts"].map((f) => read(`backend/api/src/${f}`)).join("\n");
    for (const route of ["app.post('/api/v1/reports/by-content'", "app.post('/api/v1/me/blocked/by-content'"]) expect(api, route).toContain(route);
  });

  /** A fetch whose refreshes and reports each answer from their own script, recording each URL asked. */
  function scripted(reports: [number, unknown][], refreshes: [number, unknown][]) {
    const asked: string[] = [];
    const f = (async (url: string) => {
      asked.push(url);
      const [status, body] = (url === "/api/v1/auth/refresh" ? refreshes : reports).shift() ?? [599, null];
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    return { asked, f };
  }
  const R = "/api/v1/reports", REFRESH = "/api/v1/auth/refresh";

  it("signed, a session ended on the way (the review's W2): the refresh refused, and O1 never sent again as a guest", async () => {
    mark.held = true;
    const s = scripted([[401, { error: { code: "session_revoked" } }], [200, { id: PHOTO }]], [[401, { error: { code: "session_revoked" } }]]);
    expect(await fileReport(reportBody(AUTHOR, draft()), true, s.f)).toEqual({ ok: false, status: 401, error: { code: "session_revoked" } });
    expect(s.asked).toEqual([R, REFRESH]);
    // The same script for a guest: the door's road for an optional sign-in, once more unsigned, stays.
    const g = scripted([[401, { error: { code: "session_revoked" } }], [200, { id: PHOTO }]], [[401, { error: { code: "session_revoked" } }]]);
    expect((await fileReport(reportBody(AUTHOR, draft()), false, g.f)).ok).toBe(true);
    expect(g.asked).toEqual([R, REFRESH, R]);
  });

  it("signed, the token lapsed (the review's W1): O1 refused, the refresh renews it, and O1 again, signed", async () => {
    mark.held = true;
    const s = scripted([[401, { error: { code: "unauthenticated" } }], [200, { id: PHOTO }]], [[200, { accountId: ME }]]);
    expect(await fileReport(reportBody(AUTHOR, draft()), true, s.f)).toEqual({ ok: true, status: 200, data: { id: PHOTO } });
    expect(s.asked).toEqual([R, REFRESH, R]);
  });

  it("signed, but the browser no longer holds the mark: nothing sent, and the gates told", async () => {
    mark.held = false;
    const s = scripted([[200, { id: PHOTO }]], []);
    expect(await fileReport(reportBody(AUTHOR, draft()), true, s.f)).toEqual({ ok: false, status: 401, error: { code: "unauthenticated" } });
    expect(s.asked).toEqual([]);
    expect(mark.told).toBe(1);
  });
});

describe("the gate, the half and the pages", () => {
  async function gate(build: "api" | "firebase") {
    vi.resetModules();
    process.env.MOKAWLON_BUILT_FOR_SIGN_IN = build;
    return (await import("@/components/ReportOrBlock")).ReportOrBlock;
  }
  type El = { type: { loads?: string }; props: Record<string, unknown> } | null;
  const props = { subject: { account: AUTHOR }, kind: "profile" as const, contentId: AUTHOR, contentSummary: "نبذة" };

  it("a build for the new backend: the API half for everybody, signed as the mark says", async () => {
    const ReportOrBlock = await gate("api");
    const guest = ReportOrBlock(props) as unknown as El;
    expect(guest?.type.loads).toBe("api");
    expect(guest?.props).toEqual({ ...props, signed: false });
    mark.held = true;
    expect((ReportOrBlock(props) as unknown as El)?.props.signed).toBe(true);
  });

  it("a Firebase build, even signed in: nothing", async () => {
    mark.held = true;
    expect((await gate("firebase"))(props)).toBeNull();
  });

  it("the half offers the block only to a signed visitor, and pulls in no Firebase", () => {
    const half = readFileSync(join(SRC, "components/ReportOrBlockApi.tsx"), "utf8");
    expect(half).toContain("{signed && (");
    expect(half).toContain("if (busy || !signed) return;");
    // The report reaches the door with the mark the gate listened to: signed-only when it was held.
    expect(half).toContain("fileReport: (body, signed) => fileReport(body, signed),");
    expect(half).toContain("out = await sendReport(signed, id, { kind: props.kind, reason, details, contentId: props.contentId, contentSummary: props.contentSummary }, DOORS);");
    // And by content (O1b), with the same mark; the block by content only past the same `!signed` refusal.
    expect(half).toContain("fileReportByContent: (body, signed) => fileReportByContent(body, signed),");
    expect(half).toContain("out = await sendReportByContent(signed, props.subject.content, { reason, details }, DOORS);");
    expect(half.indexOf("if (busy || !signed) return;")).toBeLessThan(half.indexOf("await sendBlockByContent(subject.content, DOORS)"));
    expect(half).not.toMatch(/firebase\/|@\/lib\/firebase/);
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/ReportOrBlockApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("the four pages that name nobody report and block by their content's id on the new backend, hidden from the advert's own publisher", () => {
    const page = (f: string) => readFileSync(join(SRC, "app", f), "utf8");
    // The report menu waits for the owner-only read (up to 3 s) on the three adverts' pages, as the app's `!ownHeld && !_own` does;
    // the project's does not, as the app's project `ModerationMenu` is not held (the hold's own clock: ownHold.test.ts).
    const cases: [string, string, string, string, boolean][] = [
      ["properties/[id]/page.tsx", 'signIn === "api" && p.saveKey', '{ content: { kind: "property", id: p.saveKey } }', "{ propertyId: p.saveKey }", true],
      ["marketplace/[slug]/page.tsx", 'signInFrom(process.env) === "api" && l.advertKey', '{ content: { kind: "listing", id: l.advertKey } }', "{ listingId: l.advertKey }", true],
      ["ads/[id]/page.tsx", 'signInFrom(process.env) === "api" && ad.advertKey', '{ content: { kind: "sponsoredAd", id: ad.advertKey } }', "{ adId: ad.advertKey }", true],
      ["requests/[slug]/page.tsx", 'signIn === "api" && request.quoteKey', '{ content: { kind: "request", id: request.quoteKey } }', "{ requestId: request.quoteKey }", false],
    ];
    for (const [f, gate, subject, owned, held] of cases) {
      const src = page(f);
      // The gate nearest above the menu: a page's earlier blocks behind the same gate («مراسلة», the heart) are not the menu's own.
      const menu = src.indexOf("<ReportOrBlock");
      const at = src.lastIndexOf(`{${gate} && (`, menu);
      expect(at, f).toBeGreaterThan(-1);
      const block = src.slice(at, src.indexOf(")}", menu));
      expect(block, f).toContain(`<ReportOrBlock subject={${subject}} />`);
      if (owned) expect(block, f).toContain(`<HiddenFromOwner owned={${owned}}${held ? " waits" : ""}>`);
      // The Firebase menu stays on its own build, beside it.
      expect(src, f).toContain("<ModerationMenu");
    }
  });

  it("the contractor's page by the account, the idea photo by its maker's address; the Firebase menu on its own build", () => {
    const contractor = readFileSync(join(SRC, "app/contractor/[address]/page.tsx"), "utf8");
    expect(contractor).toContain('{actions.report && (signIn === "api"');
    expect(contractor).toMatch(/subject=\{\{ account: worker\.saveKey \}\}\s*kind="profile"\s*contentId=\{worker\.saveKey\}/);
    expect(contractor).toMatch(/: worker\.writeKey && \(\s*<ModerationMenu/);
    const idea = readFileSync(join(SRC, "app/ideas/[id]/page.tsx"), "utf8");
    expect(idea).toContain('{signIn === "api"\n              ? photo.apiReportKey && (');
    expect(idea).toMatch(/subject=\{\{ slug: photo\.apiReportKey\.makerSlug \}\}\s*kind="ideaPhoto"\s*contentId=\{photo\.apiReportKey\.photoId\}\s*contentSummary=\{photo\.apiReportKey\.summary\}/);
    expect(idea).toMatch(/: photo\.reportKey && \(\s*<ModerationMenu/);
  });
});
