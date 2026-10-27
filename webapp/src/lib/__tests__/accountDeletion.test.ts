// منصة مقاولون — «حذف الحساب» on the new backend (W-11a): the app's two steps on its API build — BG's code to the
// account's own number, then B6 with it — the words the site's own section and the app's code page say, each answer's
// sentence, the requests at the paths the API serves, the half chosen by the build with no Firebase in its reach, and
// the settings page reading the visitor by the build's sign-in.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { staticReach } from "./codeScan";
import { CODE_LENGTH, DELETE_COPY, codeAsked, deletionAnswered, isDeleteCode } from "@/lib/models/accountDeletion";
import { deleteMyAccount, requestDeleteCode } from "@/lib/api/me";
import { GENERIC_MESSAGE, SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES, attemptsLeft, secondsLeft } from "@/lib/api/messages";
import type { ApiResult } from "@/lib/api/client";

// Each `dynamic()` is a marker naming the half it would load, so the chooser's choice is readable from its element.
vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<unknown>) => {
    const C = () => null;
    const s = String(loader);
    (C as unknown as { loads: string }).loads = /DeleteAccountApi/.test(s) ? "api" : /DeleteAccount/.test(s) ? "firebase" : "?";
    return C;
  },
}));

const SRC = join(__dirname, "..", "..");
const REPO = join(SRC, "..", "..");
const read = (p: string) => readFileSync(join(REPO, p), "utf8");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const no = (status: number, error: Record<string, unknown> & { code: string }): ApiResult<never> =>
  ({ ok: false, status, error: error as { code: string } });
afterEach(() => { delete process.env.MOKAWLON_BUILT_FOR_SIGN_IN; });

describe("the words", () => {
  it("the site's own section's (DeleteAccount, the app's dialog word for word), and the app's code page for the step it adds", () => {
    const section = web("components/me/DeleteAccount.tsx").replace(/\s*\n\s*/g, " ");
    for (const k of ["title", "lede", "confirm", "deleteNow", "cancel"] as const) expect(section, k).toContain(DELETE_COPY[k]);
    const dialog = read("mobile-app/lib/ui/pages/profile_page.dart");
    expect(dialog).toContain(`'${DELETE_COPY.confirm}'`);
    const page = read("mobile-app/lib/ui/pages/delete_account_code_page.dart");
    for (const k of ["codeSent", "codeLabel", "deleteNow", "resend", "resent", "cancel"] as const) expect(page, k).toContain(`'${DELETE_COPY[k]}'`);
  });
});

describe("the code", () => {
  it("six Latin digits, as B6's schema takes them, read from the route", () => {
    expect(read("backend/api/src/me-routes.ts")).toMatch(/app\.delete\('\/api\/v1\/me'[\s\S]*?code: \{ type: 'string', pattern: '\^\[0-9\]\{6\}\$' \}/);
    expect(CODE_LENGTH).toBe(6);
    for (const [s, ok] of [["123456", true], ["12345", false], ["1234567", false], ["١٢٣٤٥٦", false], ["12a456", false]] as const) {
      expect(isDeleteCode(s), s).toBe(ok);
    }
    // The input turns typed Arabic-Indic digits into Latin ones before the check (keepDigits), as the sign-in code's does.
    expect(web("components/me/DeleteAccountApi.tsx")).toContain("setCode(keepDigits(e.target.value).slice(0, CODE_LENGTH))");
  });
});

describe("what each answer says", () => {
  it("BG: sent, or the app's sentence — a wait with its seconds, the day's limit, no number, WhatsApp refusing, no connection", () => {
    expect(codeAsked({ ok: true, status: 200, data: { expiresInSeconds: 600 } })).toEqual({ ok: true });
    expect(codeAsked(no(429, { code: "cooldown", retryAfterSeconds: 40 })))
      .toEqual({ ok: false, message: `برجاء الانتظار ${secondsLeft(40)} قبل طلب كود جديد` });
    expect(codeAsked(no(429, { code: "daily_limit" }))).toEqual({ ok: false, message: SIGN_IN_MESSAGES.daily_limit });
    expect(codeAsked(no(409, { code: "conflict", reason: "no_number" })))
      .toEqual({ ok: false, message: "لا يوجد رقم جوال مسجّل لحسابك لنرسل إليه رمز التأكيد. تواصل مع الدعم." });
    expect(SIGN_IN_CONFLICTS.no_number).toBe("لا يوجد رقم جوال مسجّل لحسابك لنرسل إليه رمز التأكيد. تواصل مع الدعم.");
    expect(codeAsked(no(502, { code: "send_failed" }))).toEqual({ ok: false, message: SIGN_IN_MESSAGES.send_failed });
    expect(codeAsked(no(0, { code: "network" }))).toEqual({ ok: false, message: SIGN_IN_MESSAGES.network });
  });

  it("B6: deleted only on `done`; a wrong code with its tries left, and each other refusal its sentence", () => {
    expect(deletionAnswered({ ok: true, status: 200, data: { done: true } })).toEqual({ ok: true });
    expect(deletionAnswered({ ok: true, status: 200, data: { done: false } })).toEqual({ ok: false, message: GENERIC_MESSAGE });
    expect(deletionAnswered(no(400, { code: "wrong_code", attemptsRemaining: 2 })))
      .toEqual({ ok: false, message: `${SIGN_IN_MESSAGES.wrong_code}، ${attemptsLeft(2)}` });
    for (const code of ["too_many_attempts", "expired", "no_pending_code"]) {
      expect(deletionAnswered(no(code === "too_many_attempts" ? 429 : 400, { code })), code)
        .toEqual({ ok: false, message: SIGN_IN_MESSAGES[code] });
    }
  });
});

describe("the requests it sends", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("BG's POST and B6's DELETE with the code in its body, at the paths the API serves", async () => {
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    const seen: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response(JSON.stringify(url.endsWith("delete-code") ? { expiresInSeconds: 600 } : { done: true }),
        { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;
    expect(await requestDeleteCode(fetcher)).toEqual({ ok: true, status: 200, data: { expiresInSeconds: 600 } });
    expect(await deleteMyAccount("123456", fetcher)).toEqual({ ok: true, status: 200, data: { done: true } });
    expect(seen.map((s) => `${s.init.method} ${s.url} ${String(s.init.body)}`))
      .toEqual(["POST /api/v1/me/delete-code {}", 'DELETE /api/v1/me {"code":"123456"}']);
    const routes = read("backend/api/src/me-routes.ts");
    expect(routes).toContain("app.post('/api/v1/me/delete-code'");
    expect(routes).toContain("app.delete('/api/v1/me'");
  });

  it("both signed-only: an ended sign-in refused once, never asked again as a guest (the W-11a review's n1)", async () => {
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    for (const send of [() => requestDeleteCode, () => (f: typeof fetch) => deleteMyAccount("123456", f)]) {
      const asked: string[] = [];
      const fetcher = (async (url: string) => {
        asked.push(url);
        return new Response(JSON.stringify({ error: { code: "session_revoked" } }), { status: 401, headers: { "Content-Type": "application/json" } });
      }) as unknown as typeof fetch;
      expect(await send()(fetcher)).toEqual({ ok: false, status: 401, error: { code: "session_revoked" } });
      expect(asked).toHaveLength(2);
      expect(asked[1]).toBe("/api/v1/auth/refresh");
    }
    // And with no mark in the browser, nothing is sent at all.
    vi.stubGlobal("document", { cookie: "" });
    let sent = 0;
    const none = (async () => { sent++; return new Response("{}"); }) as unknown as typeof fetch;
    expect((await deleteMyAccount("123456", none)).ok).toBe(false);
    expect(sent).toBe(0);
  });
});

describe("the half, the chooser and the page", () => {
  async function chooser(build: "api" | "firebase") {
    vi.resetModules();
    process.env.MOKAWLON_BUILT_FOR_SIGN_IN = build;
    return (await import("@/components/me/DeleteAccountByBuild")).DeleteAccountByBuild;
  }
  type El = { type: { loads?: string } } | null;

  it("the build's half: the API's on a build for the new backend, Firebase's otherwise", async () => {
    expect(((await chooser("api"))() as unknown as El)?.type.loads).toBe("api");
    expect(((await chooser("firebase"))() as unknown as El)?.type.loads).toBe("firebase");
  });

  it("the API half reaches no Firebase, and the settings page reaches the deletion only through the chooser", () => {
    const isFirebase = (s: string) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("@firebase/");
    expect([...staticReach(SRC, ["components/me/DeleteAccountApi.tsx"]).packages.keys()].filter(isFirebase)).toEqual([]);
    const page = web("app/me/settings/page.tsx");
    expect(page).toContain('import { DeleteAccountByBuild } from "@/components/me/DeleteAccountByBuild";');
    expect(page).not.toMatch(/components\/me\/DeleteAccount"/);
  });

  it("the settings page reads the visitor by the build's sign-in — the API's account, or Firebase's phone", () => {
    const page = web("app/me/settings/page.tsx");
    expect(page).toContain('return signInFrom(process.env) === "api" ? (await currentAccount()) !== null : Boolean(await currentPhone());');
    expect(page).toContain('if (!(await signedIn())) redirect("/login?next=%2Fme%2Fsettings");');
  });

  it("once B6 answers done: the mark cleared, the gates told, home; while BG or B6 is out, no way back", () => {
    const half = web("components/me/DeleteAccountApi.tsx");
    expect(half).toMatch(/document\.cookie = `\$\{SIGNED_IN_MARK\}=; Max-Age=0; path=\/`;\s*markMayHaveChanged\(\);\s*router\.replace\("\/"\);\s*router\.refresh\(\);/);
    // Every way out of a step — cancel, resend — is disabled while a request is out.
    expect(half.match(/disabled=\{busy\} onClick=\{reset\}/g)).toHaveLength(2);
    expect(half).toContain("disabled={busy} onClick={() => askCode(true)}");
  });
});
