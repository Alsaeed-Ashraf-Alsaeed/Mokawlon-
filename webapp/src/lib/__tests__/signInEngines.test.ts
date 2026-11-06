// منصة مقاولون — the phone-and-code form's two engines, the choice between them, and the form's own
// wording: the new backend's steps and sentences, Firebase's kept as they were, the engine chosen from
// the build's literal, and the wall worded as the app's.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compiledWhere, names } from "./codeScan";
import { SIGN_IN_MESSAGES } from "@/lib/api/messages";
import { LEGAL_VERSIONS } from "@/lib/legalVersions";

// Firebase's two modules load the Firebase SDK; the engine is tested against these stand-ins instead.
const otp = vi.hoisted(() => ({ requestOtp: vi.fn(), verifyOtp: vi.fn() }));
const session = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock("@/lib/auth/otp", () => otp);
vi.mock("@/lib/auth/session", () => session);

const webapp = (p: string) => readFileSync(join(__dirname, "..", "..", "..", p), "utf8");
const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");

/** The global fetch, answering each call with the next of `answers` (status and JSON body), recording the paths. */
function answering(...answers: Array<[number, unknown]>) {
  const paths: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    paths.push(url);
    const [status, body] = answers.shift() ?? [500, null];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
  return paths;
}

beforeEach(() => {
  otp.requestOtp.mockReset(); otp.verifyOtp.mockReset(); session.signIn.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the new backend's engine", () => {
  it("sends the code (A1), and a refusal reads as the app's sentence for it", async () => {
    const { apiEngine } = await import("@/components/auth/apiEngine");
    const paths = answering([200, { expiresInSeconds: 300 }], [429, { error: { code: "cooldown", retryAfterSeconds: 2 } }]);
    expect(await apiEngine.send("+966")).toEqual({ ok: true });
    expect(await apiEngine.send("+966")).toEqual({ ok: false, message: "برجاء الانتظار ثانيتين قبل طلب كود جديد" });
    expect(paths).toEqual(["/api/v1/auth/otp/request", "/api/v1/auth/otp/request"]);
  });

  it("checks the code (A2): a known number is done, a new one is the wall with its ticket, a wrong code says so", async () => {
    const { apiEngine } = await import("@/components/auth/apiEngine");
    answering(
      [200, { accountId: "a-1", isNew: false }],
      [200, { isNew: true, signupToken: "t".repeat(40), signupValidUntil: "z" }],
      [400, { error: { code: "wrong_code", attemptsRemaining: 1 } }],
    );
    expect(await apiEngine.verify("+966", "123456")).toEqual({ ok: true });
    expect(await apiEngine.verify("+966", "123456")).toEqual({ ok: "wall", ticket: "t".repeat(40) });
    expect(await apiEngine.verify("+966", "000000")).toEqual({ ok: false, message: "الكود الذي أدخلته خاطئ، تبقّت لك محاولة واحدة" });
  });

  it("makes the account (A3); a spent ticket, or a number registered meanwhile, says so", async () => {
    const { apiEngine } = await import("@/components/auth/apiEngine");
    const paths = answering(
      [200, { accountId: "a-2", isNew: true }],
      [401, { error: { code: "signup_token_invalid" } }],
      [409, { error: { code: "conflict", reason: "already_registered" } }],
    );
    expect(await apiEngine.register!("t".repeat(40), "حساب", "customer")).toEqual({ ok: true });
    expect(await apiEngine.register!("t", "حساب", "customer")).toEqual({ ok: false, message: "انتهت صلاحية التسجيل، برجاء طلب كود جديد" });
    expect(await apiEngine.register!("t", "حساب", "customer")).toEqual({ ok: false, message: "هذا الرقم مستخدم مسبقاً" });
    expect(paths).toEqual(["/api/v1/auth/register", "/api/v1/auth/register", "/api/v1/auth/register"]);
  });

  it("makes the account with the acceptance of the two texts this site shows, by their versions; a stale text says so", async () => {
    const { apiEngine } = await import("@/components/auth/apiEngine");
    const bodies: unknown[] = [];
    const answers: Array<[number, unknown]> = [
      [200, { accountId: "a-2", isNew: true }],
      [409, { error: { code: "conflict", reason: "legal_changed" } }],
    ];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      const [status, body] = answers.shift() ?? [500, null];
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    }));
    expect(await apiEngine.register!("t".repeat(40), "حساب", "contractor")).toEqual({ ok: true });
    expect(bodies[0]).toEqual({ signupToken: "t".repeat(40), name: "حساب", role: "contractor", consents: LEGAL_VERSIONS });
    expect(await apiEngine.register!("t".repeat(40), "حساب", "contractor"))
      .toEqual({ ok: false, message: "تم تحديث الشروط والأحكام أو سياسة الخصوصية، برجاء تحديث التطبيق أو الصفحة ثم المحاولة مرة أخرى" });
  });

  it("a request that never got an answer reads as the network sentence, not as a wrong code", async () => {
    const { apiEngine } = await import("@/components/auth/apiEngine");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await apiEngine.verify("+966", "123456")).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
  });
});

describe("Firebase's engine says what the form said before it moved", () => {
  it("send: the server's message; a thrown request (no endpoint configured) its own sentence", async () => {
    const { firebaseEngine } = await import("@/components/auth/firebaseEngine");
    otp.requestOtp.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false, message: "رقم الهاتف غير صحيح" })
      .mockRejectedValueOnce(new Error("NEXT_PUBLIC_REQUEST_OTP_URL is not set"));
    expect(await firebaseEngine.send("+966")).toEqual({ ok: true });
    expect(await firebaseEngine.send("+966")).toEqual({ ok: false, message: "رقم الهاتف غير صحيح" });
    expect(await firebaseEngine.send("+966")).toEqual({ ok: false, message: "تعذر إرسال الكود، برجاء المحاولة لاحقاً" });
  });

  it("verify: the screen's copy by code, the fallback for any other, and no session is not a sign-in", async () => {
    const { firebaseEngine, OTP_SCREEN_FALLBACK } = await import("@/components/auth/firebaseEngine");
    otp.verifyOtp
      .mockResolvedValueOnce({ success: false, errorCode: "expired" })
      .mockResolvedValueOnce({ success: false, errorCode: "ip_daily_limit" })
      .mockResolvedValueOnce({ success: true, token: null })
      .mockResolvedValueOnce({ success: true, token: "custom" })
      .mockRejectedValueOnce(new Error("no endpoint"));
    session.signIn.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await firebaseEngine.verify("+966", "1")).toEqual({ ok: false, message: "انتهت صلاحية الكود, برجاء طلب كود جديد" });
    expect(await firebaseEngine.verify("+966", "1")).toEqual({ ok: false, message: OTP_SCREEN_FALLBACK });
    expect(await firebaseEngine.verify("+966", "1")).toEqual({ ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى" });
    expect(await firebaseEngine.verify("+966", "1")).toEqual({ ok: true });
    expect(await firebaseEngine.verify("+966", "1")).toEqual({ ok: false, message: OTP_SCREEN_FALLBACK });
    expect(firebaseEngine.register).toBeUndefined();
  });

  it("the screen's copy is the form's, entry for entry, as it read before the move (W-1c's PhoneOtpFlow.tsx)", async () => {
    const { OTP_SCREEN_COPY, OTP_SCREEN_FALLBACK } = await import("@/components/auth/firebaseEngine");
    expect(OTP_SCREEN_COPY).toEqual({
      wrong_code: "الكود الذي أدخلته خاطئ",
      expired: "انتهت صلاحية الكود, برجاء طلب كود جديد",
      too_many_attempts: "تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد",
      no_pending_code: "لا يوجد كود فعال, برجاء طلب كود جديد",
      network: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت والمحاولة مرة أخرى",
    });
    expect(OTP_SCREEN_FALLBACK).toBe("تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل");
  });
});

describe("the engine is the build's", () => {
  it("api when the build said api, Firebase otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"], ["firebase", "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadSignInEngine } = await import("@/components/auth/engine");
      const { apiEngine } = await import("@/components/auth/apiEngine");
      const { firebaseEngine } = await import("@/components/auth/firebaseEngine");
      expect(await loadSignInEngine(), String(built)).toBe(want === "api" ? apiEngine : firebaseEngine);
    }
  });

  it("chosen from builtSignIn, the browser's one reading of the mode: no other module's code reads the build's literal but the server's start check", () => {
    const src = webapp("src/components/auth/engine.ts");
    expect(src).toContain('import { builtSignIn } from "@/lib/auth/builtSignIn";');
    expect(src).toMatch(/builtSignIn === "api"\s+\? import\("\.\/apiEngine"\)\.then\(\(m\) => m\.apiEngine\)\s+: import\("\.\/firebaseEngine"\)\.then\(\(m\) => m\.firebaseEngine\);/);
    // As code, through the parser: the comments that name the literal are not readings of it. By the NAME, in every
    // file the build compiles, so a .js reader, a destructured read or an indexed one is seen too (X4), and so is
    // one in a file outside src that src's code imports, however many hops out (Z1, the round-5 review).
    const readers = compiledWhere(join(__dirname, "..", ".."), (f) => names(f).includes("MOKAWLON_BUILT_FOR_SIGN_IN"));
    expect(readers).toEqual(["instrumentation-node.ts", "lib/auth/builtSignIn.ts"]);
  });

  it("no step leaves the button dead: each of the form's three handlers catches what its engine did not, with the generic line", () => {
    const form = webapp("src/components/auth/PhoneOtpFlow.tsx");
    for (const handler of ["async function send()", "async function verify()", "async function createAccount()"]) {
      const start = form.indexOf(handler);
      expect(start, handler).toBeGreaterThanOrEqual(0);
      const body = form.slice(start, form.indexOf("\n  }\n", start));
      expect(body, handler).toMatch(/\} catch \{[\s\S]*?setError\(GENERIC_MESSAGE\);[\s\S]*?\} finally \{\s+setBusy\(false\);/);
    }
  });

  it("the form asks only the engine: neither sign-in's requests are its own any more", () => {
    const form = webapp("src/components/auth/PhoneOtpFlow.tsx");
    expect(form).toContain('import { loadSignInEngine } from "./engine";');
    for (const gone of ["@/lib/auth/otp", "@/lib/auth/session", "@/lib/api/auth"]) expect(form, gone).not.toContain(gone);
  });
});

describe("leaving the form while a step waits (the W-1 round-5 review's Z2)", () => {
  // A step can wait up to fifteen seconds for the refresh's lock, then its own fifteen; its answer lands whatever the
  // page does meanwhile. So nothing in the form takes the person back while it waits, and an answer that comes
  // after they left the page by the header or the browser's back signs them in without moving the tab.
  const form = webapp("src/components/auth/PhoneOtpFlow.tsx");

  it("«تغيير الرقم», on the code screen and on the wall, is disabled while a step is under way", () => {
    const buttons = form.match(/<button[^>]*onClick=\{startOver\}[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toContain("disabled={busy}");
  });

  it("a sign-in that answers after the form has left the page does not move the tab: open from its effect until its cleanup", () => {
    expect(form).toMatch(/useEffect\(\(\) => \{\s+open\.current = true;\s+return \(\) => \{\s+open\.current = false;\s+\};\s+\}, \[\]\);/);
    expect(form.match(/onSignedIn\(phone\)/g)).toHaveLength(2);
    expect(form.match(/if \(open\.current\) onSignedIn\(phone\);/g)).toHaveLength(2);
  });
});

describe("the wall is worded as the app's", () => {
  const wall = repo("mobile-app/lib/ui/pages/signup_wall_page.dart");
  // The form, the checks it makes before it asks for an account (T-1 moved them out of the component), and the account
  // choice's cards with their copy (SIGNUP-ROLES, SIGNUP-GUIDE; held line by line by signupRoles.test.ts).
  const form = webapp("src/components/auth/PhoneOtpFlow.tsx") + webapp("src/components/auth/wallChecks.ts")
    + webapp("src/components/auth/AccountChoiceCards.tsx") + webapp("src/lib/signupRoles.ts");

  it("every string the app's wall shows is in the form", () => {
    const shown = [...wall.matchAll(/(?:Text|labelText:|_nameError = |showAlertToast)\(?'([^']+)'/g)].map((m) => m[1]);
    expect(shown.length).toBeGreaterThanOrEqual(7); // CONTROL: the reading found the wall's strings, the terms' toast with them
    expect(shown).toContain("برجاء الموافقة على الشروط والأحكام");
    // An interpolation other than the number (the guide's `'• $line'`) is a list drawn line by line, not a sentence: its
    // lines are compared where they are declared (signupRoles.test.ts).
    const skipped = shown.filter((s) => /\$/.test(s.replaceAll("${widget.phone}", "")));
    expect(skipped).toEqual(["• $line"]);
    for (const s of shown.filter((x) => !skipped.includes(x))) {
      // The app interpolates the number; the form renders it in its own element between the two halves.
      for (const part of s.split("${widget.phone}")) expect(form, part).toContain(part.trim());
    }
  });

  it("and the button that makes the account", () => {
    expect(wall).toContain("const Text('إنشاء الحساب')");
    expect(form).toContain('"إنشاء الحساب"');
  });

  it("asks for the name and the terms (wallRefusal) before it asks for the account, and a new number starts unticked", () => {
    const create = form.slice(form.indexOf("async function createAccount()"));
    expect(create.indexOf("wallRefusal(name, terms)")).toBeGreaterThan(0);
    expect(create.indexOf("wallRefusal(name, terms)")).toBeLessThan(create.indexOf("engine.register("));
    const start = form.indexOf("function startOver()");
    expect(form.slice(start, form.indexOf("\n  }", start))).toContain("setTerms(false)");
  });

  it("and the terms' row the app's wall shows (AuthTermsRow): «أوافق على», then each text, linked", () => {
    expect(wall).toContain("AuthTermsRow(");
    const row = repo("mobile-app/lib/ui/widgets/auth/auth_widgets.dart");
    const words = [...row.slice(row.indexOf("class _AuthTermsRowState")).matchAll(/TextSpan\(text: '([^']+)'/g)].map((m) => m[1].trim());
    expect(words).toEqual(["أوافق على", "الشروط والأحكام", "و", "سياسة الخصوصية"]);
    for (const w of words) expect(form, w).toContain(w);
    expect(form).toContain('<a href="/terms" target="_blank"');
    expect(form).toContain('<a href="/privacy" target="_blank"');
  });
});

describe("the button a refusal names is on the screen that shows it (the W-1 round-3 review's X3)", () => {
  it("«إعادة إرسال الرمز», the app's label, which expired and no_pending_code tell the person to press, is /login's resend", () => {
    const named = [SIGN_IN_MESSAGES.expired, SIGN_IN_MESSAGES.no_pending_code].map((m) => m.match(/«([^«»]+)»/)?.[1]);
    expect(named).toEqual(["إعادة إرسال الرمز", "إعادة إرسال الرمز"]);
    expect(repo("mobile-app/lib/ui/pages/otp_page.dart")).toContain("'إعادة إرسال الرمز',");
    expect(webapp("src/components/auth/PhoneOtpFlow.tsx")).toMatch(/onClick=\{\(\) => void send\(\)\}[^<]*>\s*إعادة إرسال الرمز\s*<\/button>/);
  });
});

describe("/login resumes a sign-in before it asks for a code, on the new backend only", () => {
  const page = webapp("src/app/login/page.tsx");
  it("refresh first when the build signs in on the new backend, and the form when it cannot", () => {
    expect(page).toContain('const [resuming, setResuming] = useState(builtSignIn === "api");');
    expect(page).toContain('if (builtSignIn !== "api") return;');
  });

  it("at most once a minute in a tab, decided once a visit, and through the bounded resume, which shows the form after a few seconds (Y1, Y2)", () => {
    expect(page).toContain("const mayResume = useRef<boolean | null>(null);");
    expect(page).toContain("mayResume.current ??= claimAutomaticResume(tabStorage(), Date.now());");
    expect(page).toMatch(/if \(!mayResume\.current\) \{\s+setResuming\(false\);\s+return;\s+\}\s+return resumeSignIn\(refresh, \(\) => router\.replace\(next\), \(\) => setResuming\(false\)\);/);
    // The page never calls refresh itself: only resumeSignIn asks it.
    expect(page).not.toMatch(/\brefresh\(/);
  });
});
