// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// /LOGIN SAYS THE APP'S SIGN-IN WORDS (round 17; batch B0's open question 1, answered by the lead; the owner's answer to question 16:
// «the site should be the same as the phone»). The public funnel has said them since batch B0's round 3 (funnelSignIn.test.ts):
// «سجّل دخولك بالجوال للمتابعة» over the number step, «تسجيل الدخول» on its button, «التحقق من الرقم» over the code step, «أدخل رمز
// التحقق» over the code box, «تأكيد» on its button. /login drew the same `PhoneOtpFlow` with the site's «إرسال الكود» and «كود التحقق».
// It now passes the same words (one shared module, `components/auth/signInWords.ts`), names its step as the funnel does, and says
// «ليس لديك حساب؟ إنشاء حساب» under the form as the welcome screen does. The legacy Firebase name step stays (the lead's decision).
// Every word is held to its Dart line, and drawn.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(""),
}));

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib/ui/pages", p), "utf8");
const web = (p: string) => readFileSync(join(ROOT, "webapp/src", p), "utf8");
const WELCOME = dart("welcome_screen.dart");
const OTP = dart("otp_page.dart");

describe("the words are the app's, each in its Dart line", () => {
  it("the welcome screen's title line, label, button and sign-up line; the code page's title, prompt, button and resend", async () => {
    const { SIGN_IN_TITLES, SIGN_IN_WORDS, CODE_BUTTON } = await import("@/components/auth/signInWords");
    expect(WELCOME).toContain(`'${SIGN_IN_TITLES.phone}',`);
    expect(WELCOME).toContain("'رقم الجوال',");
    expect(WELCOME).toContain(`'${SIGN_IN_WORDS.send}',`);
    expect(WELCOME).toContain("Text('ليس لديك حساب؟ ',");
    expect(WELCOME).toContain("'إنشاء حساب',");
    expect(OTP).toContain(`'${SIGN_IN_TITLES.code}',`);
    expect(OTP).toContain(`'${SIGN_IN_WORDS.codeLabel}',`);
    expect(OTP).toContain(`'${CODE_BUTTON}',`);
    expect(OTP).toContain("'إعادة إرسال الرمز',");
    expect([SIGN_IN_TITLES.phone, SIGN_IN_TITLES.code, SIGN_IN_WORDS.send, SIGN_IN_WORDS.codeLabel, CODE_BUTTON]).toEqual([
      "سجّل دخولك بالجوال للمتابعة", "التحقق من الرقم", "تسجيل الدخول", "أدخل رمز التحقق", "تأكيد",
    ]);
  });

  it("the funnel and /login take them from the one module, so the two cannot drift apart", () => {
    const login = web("app/login/page.tsx");
    const form = web("components/QuoteRequestForm.tsx");
    for (const src of [login, form]) {
      expect(src).toContain('import { CODE_BUTTON, SIGN_IN_TITLES, SIGN_IN_WORDS } from "@/components/auth/signInWords";');
    }
    expect(form).not.toContain("export const SIGN_IN_TITLES");
    expect(form).not.toContain("export const SIGN_IN_WORDS");
    expect(form).not.toContain("export const CODE_BUTTON");
    // The module holds them and imports nothing: no React, no engine.
    const words = web("components/auth/signInWords.ts");
    expect(words).not.toMatch(/^import /m);
  });
});

describe("/login passes them to the flow, names its step, and keeps its other words", () => {
  const login = web("app/login/page.tsx");

  it("the flow gets the app's two words and its code button, and tells the page which step it is on", () => {
    expect(login).toContain("<PhoneOtpFlow onSignedIn={() => router.replace(next)} submitLabel={CODE_BUTTON} onStage={setStage} words={SIGN_IN_WORDS} />");
    expect(login).toContain('const [stage, setStage] = useState<"phone" | "code" | "wall">("phone");');
  });

  it("the step's title is the app's, over the form, except on the new number's wall which carries its own «حساب جديد»", () => {
    expect(login).toContain('{stage !== "wall" && <h2 className="mb-4 text-lg font-bold">{SIGN_IN_TITLES[stage]}</h2>}');
  });

  it("the page's own name, its lede, and the sign-up line stay (the app's sign-up line is the same two phrases)", () => {
    expect(login).toContain('title="تسجيل الدخول"');
    expect(login).toMatch(/ليس لديك حساب؟\{" "\}\s+<Link href="\/join"[^>]*>\s*إنشاء حساب\s*<\/Link>/);
  });

  it("drawn: the number step says the app's title, label and button, and none of the site's old words", async () => {
    vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", "");
    vi.stubGlobal("document", { cookie: "" });
    vi.resetModules();
    const { default: LoginPage } = await import("@/app/login/page");
    const html = renderToStaticMarkup(createElement(LoginPage));
    for (const word of ["سجّل دخولك بالجوال للمتابعة", "رقم الجوال", ">تسجيل الدخول<", "ليس لديك حساب؟", "إنشاء حساب"]) expect(html, word).toContain(word);
    for (const old of ["إرسال الكود", "كود التحقق"]) expect(html, old).not.toContain(old);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
});
