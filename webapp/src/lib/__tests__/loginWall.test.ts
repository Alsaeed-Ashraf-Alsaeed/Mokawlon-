// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// /LOGIN TITLES EACH STEP AS THE APP TITLES ITS SCREEN, AND DRAWS NO EMPTY LINE (round 4, the Opus review's R3-L2 and R3-L3). The app has three
// screens: the welcome screen («أهلاً بك», `welcome_screen.dart`), the code page («التحقق من الرقم» in its app bar, `otp_page.dart:187`) and, for
// a number with no account, the wall (`AppBar(title: const Text('حساب جديد'))`, `signup_wall_page.dart:77`). /login titled the wall «التحقق من
// الرقم» over the flow's own «حساب جديد» heading: a person making an account read the code step's title over a form that makes one. Now the page
// titles the wall «حساب جديد» and the flow, told so (`pageTitlesWall`), drops its own heading there; the public funnel titles no step and keeps
// it. And the shell's line is drawn only where the page has one, so the code step and the wall hold no empty paragraph (a guard no test held:
// the review's Y12). Held by value: the page, and the flow, drawn at each step (React's state of the step stood in).
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sim = vi.hoisted(() => ({ stage: "phone" as "phone" | "code" | "wall" }));
// The ONE state whose start is "phone" is the step the person is on (the page's, and the flow's): stood in for the step asked.
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [initial === "phone" ? sim.stage : typeof initial === "function" ? (initial as () => unknown)() : initial, () => {}],
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(""),
}));

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib/ui/pages", p), "utf8");
const web = (p: string) => readFileSync(join(ROOT, "webapp/src", p), "utf8");

async function login(stage: "phone" | "code" | "wall"): Promise<string> {
  sim.stage = stage;
  vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "");
  vi.stubGlobal("document", { cookie: "" });
  vi.resetModules();
  const { default: LoginPage } = await import("@/app/login/page");
  const html = renderToStaticMarkup(createElement(LoginPage));
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  return html;
}
const count = (html: string, word: string) => html.split(word).length - 1;

describe("each step is titled by the app's screen for it", () => {
  it("the Dart: the code page's app-bar title and the wall's", () => {
    expect(dart("otp_page.dart")).toMatch(/title: Text\(\n\s+'التحقق من الرقم',/);
    expect(dart("signup_wall_page.dart")).toContain("appBar: AppBar(title: const Text('حساب جديد')),");
  });

  it("the number step: «أهلاً بك» and its line; the code step: «التحقق من الرقم»; the wall: «حساب جديد»; each ONCE, as the page's one title", async () => {
    const phone = await login("phone");
    expect(phone).toMatch(/<h1[^>]*>أهلاً بك<\/h1>/);
    const code = await login("code");
    expect(code).toMatch(/<h1[^>]*>التحقق من الرقم<\/h1>/);
    expect(code, "the code label is the flow's").toContain("أدخل رمز التحقق");
    expect(code).not.toContain("حساب جديد");
    const wall = await login("wall");
    expect(wall).toMatch(/<h1[^>]*>حساب جديد<\/h1>/);
    expect(wall, "the wall's own sentence is drawn: this IS the wall").toContain("أنشئ حسابك الآن");
    expect(wall).not.toContain("التحقق من الرقم");
    for (const [name, html] of [["phone", phone], ["code", code], ["wall", wall]] as const) expect(count(html, "<h1"), name).toBe(1);
  });

  it("the wall holds «حساب جديد» ONCE and no `h2` under it: the flow's own heading is dropped where the page titles the step", async () => {
    const wall = await login("wall");
    expect(count(wall, "حساب جديد"), "the page's title, and no second heading").toBe(1);
    expect(wall).not.toContain("<h2");
  });

  it("the public funnel's flow (no such prop) keeps its heading: it titles no step there", async () => {
    sim.stage = "wall";
    vi.resetModules();
    const { PhoneOtpFlow } = await import("@/components/auth/PhoneOtpFlow");
    const html = renderToStaticMarkup(createElement(PhoneOtpFlow, { onSignedIn: () => {} }));
    expect(html).toContain('<h2 class="font-semibold">حساب جديد</h2>');
    expect(count(html, "حساب جديد")).toBe(1);
    // And told that the page titles it, it draws none.
    const titled = renderToStaticMarkup(createElement(PhoneOtpFlow, { onSignedIn: () => {}, pageTitlesWall: true }));
    expect(titled).not.toContain("<h2");
    expect(titled).toContain("أنشئ حسابك الآن");
  });

  it("the sources: /login names the wall's title and tells the flow; the funnel does not", () => {
    const page = web("app/login/page.tsx");
    expect(page).toContain('title={stage === "phone" ? WELCOME_TITLE : stage === "wall" ? NEW_ACCOUNT_TITLE : SIGN_IN_TITLES.code}');
    expect(page).toContain("pageTitlesWall");
    expect(web("components/auth/PhoneOtpFlow.tsx")).toContain('{!pageTitlesWall && <h2 className="font-semibold">حساب جديد</h2>}');
    expect(web("components/QuoteRequestForm.tsx")).not.toContain("pageTitlesWall");
    expect(web("components/auth/signInWords.ts")).toContain('export const NEW_ACCOUNT_TITLE = "حساب جديد";');
  });
});

describe("the shell draws its line only where the page has one (the review's Y12)", () => {
  it("AuthShell with no line draws no paragraph for it; with one, draws it", async () => {
    vi.resetModules();
    const { AuthShell } = await import("@/components/auth/AuthShell");
    const bare = renderToStaticMarkup(createElement(AuthShell, { title: "عنوان", points: [], children: null }));
    expect(bare).not.toContain("text-lede");
    const lined = renderToStaticMarkup(createElement(AuthShell, { title: "عنوان", lede: "سطر", points: [], children: null }));
    expect(lined).toMatch(/<p class="mt-4 text-lede[^"]*">سطر<\/p>/);
  });

  it("drawn: the number step has its line; the code step and the wall hold no empty paragraph", async () => {
    expect(await login("phone")).toMatch(/<p class="mt-4 text-lede[^"]*">سجّل دخولك بالجوال للمتابعة<\/p>/);
    for (const stage of ["code", "wall"] as const) {
      const html = await login(stage);
      expect(html, stage).not.toContain("text-lede");
      expect(html, stage).not.toMatch(/<p[^>]*><\/p>/);
    }
  });
});
