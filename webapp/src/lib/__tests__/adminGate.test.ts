// منصة مقاولون — /admin by the build's sign-in (W-12a): one gate every moderation page reads — the new backend's
// moderator flag and live step-up, or Firebase's session, phone list and modUntil — each queue saying it is not on the
// new backend yet rather than reading Firebase there; and the step-up form by build, A7 on the new backend, in the
// Firebase half's words.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import { ELEVATE_COPY, elevateAnswered, isStepCode } from "@/lib/models/elevate";
import type { ApiResult } from "@/lib/api/client";

const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[],
  visitor: true, standing: "elevated" as "none" | "listed" | "elevated", moderator: true, phone: "+966590008011" as string | null,
  modUntil: true,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    return server.visitor ? { value: await read({}) } : null;
  },
}));
// One answer, as core's moderatorStanding gives it: the list and the step-up cannot disagree here the way the database
// never lets them (0346's test holds the rows; moderator-standing.db.test.ts the core read).
vi.mock("../../../../backend/core/src/me.ts", () => ({
  moderatorStanding: async () => (server.asked.push("moderatorStanding"), server.standing),
}));
vi.mock("@/lib/auth/server", () => ({
  currentSession: async () => (server.asked.push("currentSession"), { phone: server.phone, elevated: server.modUntil }),
}));
vi.mock("@/lib/auth/moderators", () => ({ isModerator: (p: string) => (server.asked.push("isModerator"), server.moderator && p === server.phone) }));
// Each `dynamic()` is a marker naming the half it would load.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) => {
    const C = () => null;
    const s = String(loader);
    (C as unknown as { loads: string }).loads = /ElevateFormApi/.test(s) ? "api" : /ElevateForm/.test(s) ? "firebase" : "?";
    return C;
  },
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
beforeEach(() => {
  Object.assign(server, { mode: "api", asked: [], visitor: true, standing: "elevated", moderator: true, phone: "+966590008011", modUntil: true });
});
afterEach(() => { delete process.env.MOKAWLON_BUILT_FOR_SIGN_IN; });
const gate = async () => (await import("@/lib/auth/adminGate")).adminGate();

describe("the gate on the new backend", () => {
  it("a stepped-up moderator: one read as the visitor — core's moderatorStanding — and no Firebase", async () => {
    expect(await gate()).toEqual({ state: "api" });
    expect(server.asked).toEqual(["asVisitor", "moderatorStanding"]);
  });

  it("signed out, not on the list, listed and not stepped up: each its own state — the last the step-up form's", async () => {
    server.visitor = false;
    expect(await gate()).toEqual({ state: "signedOut" });
    Object.assign(server, { visitor: true, standing: "none" });
    expect(await gate()).toEqual({ state: "notAllowed" });
    server.standing = "listed";
    expect(await gate()).toEqual({ state: "needsElevation" });
    expect(server.asked).not.toContain("currentSession");
  });

  it("reads the list from moderatorStanding, never B1's isModerator, which is the step-up (W-12 F0)", () => {
    const src = readFileSync(join(SRC, "lib/auth/adminGate.ts"), "utf8");
    expect(src).toContain("moderatorStanding(tx)");
    expect(src).not.toMatch(/readMe|isModerator ===|amModerator/);
  });
});

describe("the gate on Firebase, as every page asked before", () => {
  beforeEach(() => { server.mode = "firebase"; });

  it("the session's phone, the phone list and modUntil, and none of the new backend", async () => {
    expect(await gate()).toEqual({ state: "firebase", phone: "+966590008011" });
    server.phone = null;
    expect(await gate()).toEqual({ state: "signedOut" });
    Object.assign(server, { phone: "+966590008011", moderator: false });
    expect(await gate()).toEqual({ state: "notAllowed" });
    Object.assign(server, { moderator: true, modUntil: false });
    expect(await gate()).toEqual({ state: "needsElevation" });
    expect(server.asked).not.toContain("asVisitor");
  });
});

describe("the pages", () => {
  const QUEUES = ["ads", "complaints", "listings", "projects", "properties", "reports", "verification"];
  // Each queue's page reads the new backend since its own batch (W-12b..h); W-12h moved the last.
  it("every queue reads the gate and the build's own database: none says it has not moved, and the hub says it of none", () => {
    for (const q of QUEUES) {
      const page = web(`app/admin/${q}/page.tsx`);
      expect(page, q).toContain("const gate = await adminGate();");
      expect(page, q).not.toMatch(/currentSession|isModerator\(/);
      // The new backend's branch reads before it draws, and draws the queue's own half.
      const api = page.slice(page.indexOf('if (gate.state === "api") {'));
      expect(page.indexOf('if (gate.state === "api") {'), q).toBeGreaterThan(page.indexOf("const gate = await adminGate();"));
      expect(api, q).toMatch(/const (rows|page) = await \w+Postgres\(/);
    }
    // W-12a's stand-in, gone with the last queue it stood in for (W-12h).
    expect(web("components/admin/AdminShell.tsx")).not.toContain("NotWiredScreen");
    for (const f of ["app/admin/page.tsx", "components/admin/AdminShell.tsx"]) {
      expect(web(f), f).not.toMatch(/لم تنتقل إلى النظام الجديد بعد/);
    }
    const all = QUEUES.length;
    expect(all, "the seven queues the hub lists").toBe((web("app/admin/page.tsx").match(/href: "\/admin\//g) ?? []).length);
  });

  it("the hub counts by the build's database — core's bounded counts on the new backend (W-12a2), Firebase's on its own", () => {
    const hub = web("app/admin/page.tsx");
    expect(hub).toContain("const gate = await adminGate();");
    expect(hub).toMatch(/if \(gate\.state === "api"\) \{\s*const found = await queueCountsPostgres\(\);\s*if \(!found\) redirect\("\/login\?next=%2Fadmin"\);/);
    expect(hub).toContain("firebase = await queueCounts(gate.phone);");
    // Past the cap, "more than": the count and a plus, read left to right whatever the page's direction.
    expect(hub).toContain('dir="ltr"');
    expect(hub).toContain("{q.count.more ? `${q.count.count}+` : q.count.count}");
    // Under each count, whether anything waits — on either build, every queue's page now reading its own database.
    expect(hub).toContain('{q.count.count === 0 ? "لا شيء في الانتظار" : "بانتظار المراجعة"}');
    expect(hub).not.toMatch(/currentSession/);
  });

  it("the new backend's counts: core's, read as the visitor in a transaction of their own, null when no sign-in reaches it", async () => {
    vi.resetModules();
    const counted = { reports: { count: 3, more: false } };
    vi.doMock("../../../../backend/core/src/queue-counts.ts", () => ({
      queueCounts: async () => (server.asked.push("queueCounts"), counted),
    }));
    const { queueCountsPostgres } = await import("@/lib/data/queueCountsPostgres");
    expect(await queueCountsPostgres()).toBe(counted);
    expect(server.asked).toEqual(["asVisitor", "queueCounts"]);
    server.visitor = false;
    expect(await queueCountsPostgres()).toBeNull();
    vi.doUnmock("../../../../backend/core/src/queue-counts.ts");
    const half = web("lib/data/queueCountsPostgres.ts");
    expect(half).toContain('import "server-only";');
    expect(half).toContain("await asVisitor((tx) => queueCounts(tx));");
  });
});

describe("the step-up form", () => {
  it("the Firebase half's words, moved word for word, each code where it was", () => {
    expect(ELEVATE_COPY).toEqual({
      wrongCode: "الرمز غير صحيح، تأكد من التطبيق وحاول مرة أخرى",
      notEnrolledFirebase: "لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد. شغّل backend/tools/enrol-moderator.mjs.",
      notEnrolledApi: "لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد. شغّل backend/api/src/enrol-moderator.ts.",
      sessionOver: "انتهت الجلسة، سجّل الدخول مرة أخرى",
      tooMany: "محاولات كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى",
      failed: "تعذر التحقق، حاول مرة أخرى",
    });
    const fb = web("components/admin/ElevateForm.tsx");
    for (const line of ["wrong_code: ELEVATE_COPY.wrongCode,", "not_enrolled: ELEVATE_COPY.notEnrolledFirebase,",
      '"permission-denied": ELEVATE_COPY.wrongCode,', '"failed-precondition": ELEVATE_COPY.notEnrolledFirebase,',
      "unauthenticated: ELEVATE_COPY.sessionOver,", "too_many_attempts: ELEVATE_COPY.tooMany,",
      '"resource-exhausted": ELEVATE_COPY.tooMany,', "ELEVATE_COPY.failed,"]) expect(fb, line).toContain(line);
    // Each tool the sentences name exists.
    expect(() => readFileSync(join(REPO, "backend/tools/enrol-moderator.mjs"))).not.toThrow();
    expect(() => readFileSync(join(REPO, "backend/api/src/enrol-moderator.ts"))).not.toThrow();
  });

  it("A7's answers: stepped up on 200 or already_elevated; each refusal by its code", () => {
    const no = (status: number, error: { code: string; reason?: string }): ApiResult<{ modUntil: string }> => ({ ok: false, status, error });
    expect(elevateAnswered({ ok: true, status: 200, data: { modUntil: "2026-10-28T00:00:00Z" } })).toEqual({ ok: true });
    expect(elevateAnswered(no(409, { code: "conflict", reason: "already_elevated" }))).toEqual({ ok: true });
    expect(elevateAnswered(no(403, { code: "wrong_code" }))).toEqual({ ok: false, message: ELEVATE_COPY.wrongCode });
    expect(elevateAnswered(no(412, { code: "not_enrolled" }))).toEqual({ ok: false, message: ELEVATE_COPY.notEnrolledApi });
    expect(elevateAnswered(no(429, { code: "too_many_attempts" }))).toEqual({ ok: false, message: ELEVATE_COPY.tooMany });
    for (const code of ["unauthenticated", "token_expired", "token_invalid", "session_revoked"]) {
      expect(elevateAnswered(no(401, { code })), code).toEqual({ ok: false, message: ELEVATE_COPY.sessionOver });
    }
    for (const r of [no(403, { code: "forbidden" }), no(503, { code: "elevation_unavailable" }), no(503, { code: "not_configured" }),
      no(0, { code: "network" }), no(401, { code: "internal" }), no(409, { code: "conflict", reason: "other" })]) {
      expect(elevateAnswered(r)).toEqual({ ok: false, message: ELEVATE_COPY.failed });
    }
    expect([isStepCode("123456"), isStepCode("12345"), isStepCode("١٢٣٤٥٦")]).toEqual([true, false, false]);
  });

  it("the API half posts the six digits to A7, the path and the shape the API serves, and reads the page again", () => {
    const half = web("components/admin/ElevateFormApi.tsx");
    expect(half).toContain('apiPost<{ modUntil: string }>("/auth/elevate", { code })');
    expect(half).toMatch(/if \(out\.ok\) \{\s*router\.refresh\(\);/);
    expect(half).toContain("setCode(keepDigits(e.target.value).slice(0, 6))");
    expect(readFileSync(join(REPO, "backend/api/src/auth-routes.ts"), "utf8"))
      .toMatch(/app\.post\('\/api\/v1\/auth\/elevate'[\s\S]*?code: \{ type: 'string', pattern: '\^\[0-9\]\{6\}\$' \}/);
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/admin/ElevateFormApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
  });

  it("the build's half: the screen asks for it by build, never Firebase's directly", async () => {
    for (const [build, loads] of [["api", "api"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      process.env.MOKAWLON_BUILT_FOR_SIGN_IN = build;
      const { ElevateByBuild } = await import("@/components/admin/ElevateByBuild");
      expect((ElevateByBuild() as unknown as { type: { loads?: string } }).type.loads).toBe(loads);
    }
    const shell = web("components/admin/AdminShell.tsx");
    expect(shell).toContain('import { ElevateByBuild } from "@/components/admin/ElevateByBuild";');
    expect(shell).not.toMatch(/components\/admin\/ElevateForm"/);
  });
});
