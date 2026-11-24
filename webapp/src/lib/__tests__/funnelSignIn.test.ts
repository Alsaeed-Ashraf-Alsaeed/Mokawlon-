// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The public funnel's sign-in uses the APP's words (the review's S2, B0 round 3; owner question 16: «the site should be the same as the phone»): the funnel draws
// PhoneOtpFlow — the site's one sign-in, whose wall already carries signup_wall_page.dart's words — with its role fixed to customer, under the welcome and code
// titles of the app's own screens, and says «تأكيد» on the code, as otp_page.dart does. Every word is held to its Dart line below (read at the app's head);
// the words the flow shares with /login and that the app says the same are pinned too. A visitor who signs in is drawn the page again (router.refresh), so a
// contractor sees the page's own notice before filling in a brief.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("next/dynamic", () => ({ default: () => function Brief() { return null; } }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib/ui/pages", p), "utf8");
const web = (p: string) => readFileSync(join(ROOT, "webapp/src", p), "utf8");
const WELCOME = dart("welcome_screen.dart");
const OTP = dart("otp_page.dart");
const WALL = dart("signup_wall_page.dart");

describe("the words of the first two screens are the app's", () => {
  it("the welcome screen's title, label and button, and the code page's title, prompt, button and resend, each in its Dart line", async () => {
    const { SIGN_IN_TITLES, SIGN_IN_WORDS, CODE_BUTTON } = await import("@/components/auth/signInWords");
    expect(WELCOME).toContain(`'${SIGN_IN_TITLES.phone}',`);
    expect(WELCOME).toContain("'رقم الجوال',");
    expect(WELCOME).toContain(`'${SIGN_IN_WORDS.send}',`);
    expect(OTP).toContain(`'${SIGN_IN_TITLES.code}',`);
    expect(OTP).toContain(`'${SIGN_IN_WORDS.codeLabel}',`);
    expect(OTP).toContain(`'${CODE_BUTTON}',`);
    expect(OTP).toContain("'إعادة إرسال الرمز',");
    expect([SIGN_IN_TITLES.phone, SIGN_IN_TITLES.code, SIGN_IN_WORDS.send, SIGN_IN_WORDS.codeLabel, CODE_BUTTON]).toEqual([
      "سجّل دخولك بالجوال للمتابعة", "التحقق من الرقم", "تسجيل الدخول", "أدخل رمز التحقق", "تأكيد",
    ]);
    // The flow says them: the phone label and the resend are its own, the two overridable words come from the funnel.
    const flow = web("components/auth/PhoneOtpFlow.tsx");
    expect(flow).toMatch(/<label htmlFor="phone" className="block font-semibold">\s+رقم الجوال\s+<\/label>/);
    expect(flow).toMatch(/onClick=\{\(\) => void send\(\)\}[^<]*>\s*إعادة إرسال الرمز\s*<\/button>/);
    expect(flow).toContain('{words?.codeLabel ?? "كود التحقق"}');
    expect(flow).toContain('words?.send ?? "إرسال الكود"');
    // /login says the same two words (round 17, the lead's decision on this batch's open question: loginWords.test.ts holds it); the flow's
    // own words stay for a caller that passes none.
  });

  it("the new number's wall: «حساب جديد», «لا يوجد حساب على …، أنشئ حسابك الآن», «الاسم», «إنشاء الحساب»", () => {
    expect(WALL).toContain("appBar: AppBar(title: const Text('حساب جديد')),");
    expect(WALL).toContain("Text('لا يوجد حساب على ${widget.phone}، أنشئ حسابك الآن',");
    expect(WALL).toContain("labelText: 'الاسم'");
    expect(WALL).toContain("const Text('إنشاء الحساب')");
    const flow = web("components/auth/PhoneOtpFlow.tsx");
    // The funnel titles no step, so the flow draws it; /login's page titles the wall itself and tells the flow (loginWall.test.ts).
    expect(flow).toContain('{!pageTitlesWall && <h2 className="font-semibold">حساب جديد</h2>}');
    expect(flow).toMatch(/لا يوجد حساب على <bdi dir="ltr">\{phone\}<\/bdi>، أنشئ حسابك الآن/);
    expect(flow).toMatch(/<label htmlFor="signup-name" className="mt-4 block font-semibold">\s+الاسم\s+<\/label>/);
    expect(flow).toContain('"إنشاء الحساب"');
  });

  it("drawn: a signed-out visitor sees the welcome title over the app's phone label and button — and none of the funnel's old words", async () => {
    const { QuoteRequestForm } = await import("@/components/QuoteRequestForm");
    const html = renderToStaticMarkup(createElement(QuoteRequestForm, {}));
    for (const word of ["سجّل دخولك بالجوال للمتابعة", "رقم الجوال", "تسجيل الدخول"]) expect(html, word).toContain(word);
    for (const old of ["رقم جوالك", "أرسل الكود", "أدخل كود التأكيد", "إعادة إرسال الكود", "ما اسمك؟", ">متابعة<"]) expect(html, old).not.toContain(old);
  });
});

describe("the funnel makes a CUSTOMER's account and a contractor is told before the brief", () => {
  it("the wall's account is made as a customer (`fixedRole`), and offers no choice of «مقاول»", () => {
    const form = web("components/QuoteRequestForm.tsx");
    expect(form).toContain('fixedRole="customer"');
    expect(form).not.toContain('"contractor"');
    const flow = web("components/auth/PhoneOtpFlow.tsx");
    expect(flow).toContain("const role = fixedRole ?? chosenRole;");
    expect(flow).toContain("engine.register(ticket, name, role)");
    expect(flow).toContain("{fixedRole === undefined && <AccountChoiceCards role={role} onChange={setRole} />}");
    // /login (no fixed role) keeps its choice, and chooses «عميل» until told otherwise.
    expect(flow).toContain('useState<AccountRole>("customer")');
    expect(web("app/login/page.tsx")).not.toContain("fixedRole");
  });

  it("a visitor the sign-in answers is drawn the page again, BEFORE the form: `router.refresh()` straight after the number is kept, so a contractor sees the page's own notice (the review's L4)", () => {
    const form = web("components/QuoteRequestForm.tsx");
    expect(form).toMatch(/const signedIn = async \(number: string\) => \{\n\s+setProven\(number\);\n\s+setError\(null\);\n\s+router\.refresh\(\);/);
    expect(form).toContain("const router = useRouter();");
    // The notice is the page's: a contractor's account is not offered the form, as before.
    const page = web("app/request-quote/page.tsx");
    expect(page).toContain("const contractor = found !== null && found.me.contractor !== null;");
    expect(page).toContain("{contractor ? (");
  });
});

describe("the page's lede does not attach the fees to the sending (the review's S2 copy note)", () => {
  it("«…في نفس التخصص، ودون أي رسوم.» is its own sentence; what to write comes after it", () => {
    const page = web("app/request-quote/page.tsx");
    expect(page).toContain("التخصص، ودون أي رسوم.");
    expect(page).not.toContain("قبل الإرسال، ودون أي رسوم");
    expect(page).toContain('اكتب كل ما يلزم لتسعيره قبل الإرسال.');
  });
});
