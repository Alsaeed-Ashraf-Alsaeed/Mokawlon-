// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// SITE-FUNNEL-ENRICH (owner question 16 = a, 23 Nov 2026: «the site should be the same as the phone»; 0511): the public funnel takes the FULL
// brief — type, specs, place, photographs, as the app's post form — before it sends, and sends ONE D3. It signs a visitor in (the number's code,
// a name for a new account: unchanged) and then draws the ONE project form, the component `/me/requests/new` draws. No thin request, no «enrich»
// link, no `?enrich=1`, no done screen of its own. Drawn here as the server draws its first paint, the project form stood in by a marker that
// carries the props it is handed.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const build = vi.hoisted(() => ({ api: true }));
vi.mock("@/lib/auth/builtSignIn", () => ({ get builtSignIn() { return build.api ? "api" : "firebase"; } }));
// next/dynamic stood in: the loaded component is a marker holding the props the funnel hands the project form.
vi.mock("next/dynamic", () => ({
  default: () => function Brief(props: Record<string, unknown>) {
    return createElement("div", { "data-brief": JSON.stringify(props) });
  },
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");

async function draw(props: Record<string, unknown>) {
  const { QuoteRequestForm } = await import("@/components/QuoteRequestForm");
  return renderToStaticMarkup(createElement(QuoteRequestForm, props));
}
const brief = (html: string): Record<string, unknown> | null => {
  const m = /data-brief="([^"]*)"/.exec(html);
  return m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")) : null;
};

beforeEach(() => { build.api = true; });

describe("a signed-in visitor sees the project form at once, with no rail and no number asked", () => {
  it("on the new backend the first paint is the form: the session's number, the account needing no name, no phone field, no rail", async () => {
    const html = await draw({ sessionPhone: "+966590008020" });
    expect(brief(html)).toEqual({ phone: "+966590008020", owner: null, start: null, homeCity: null, budget: null });
    expect(html).not.toContain("رقم الجوال");
    expect(html).not.toContain("تسجيل الدخول");
    expect(html).not.toContain("<ol");
    // The note of a posted project is the form's, not the funnel's: the funnel carries only its consent line.
    expect(html).toContain("بنشر الطلب فإنك توافق على أن يتواصل معك المقاولون المطابقون لتخصص مشروعك.");
    expect(html).not.toContain("الصور يمكن إضافتها لاحقاً");
  });

  it("the page's trade, city and budget open the form on them: one trade of the catalogue, a place, the estimator's pair; anything else is none", async () => {
    const { TRADES } = await import("@/lib/generated/services");
    const { PLACES } = await import("@/lib/cities");
    const trade = TRADES[0].label;
    const place = PLACES[0];
    expect(brief(await draw({ sessionPhone: "+966590008020", initialService: trade, initialCity: place, budgetMin: 5000, budgetMax: 15000 }))).toEqual({
      phone: "+966590008020", owner: null, start: { details: null, services: [trade], inspiration: [], source: null }, homeCity: place,
      budget: { min: 5000, max: 15000 },
    });
    // A trade the catalogue does not know, or a place it does not, opens nothing (a hand-edited address); zero is unstated.
    expect(brief(await draw({ sessionPhone: "+966590008020", initialService: "تخصص مخترع", initialCity: "مدينة مخترعة", budgetMin: 0, budgetMax: 0 }))).toMatchObject({ start: null, homeCity: null, budget: null });
    expect(brief(await draw({ sessionPhone: "+966590008020", budgetMin: 0, budgetMax: 9000 }))).toMatchObject({ budget: { min: 0, max: 9000 } });
  });

  it("on Firebase the account is read once before the form is drawn (its name files the project): the first paint waits, with nothing asked", async () => {
    build.api = false;
    const html = await draw({ sessionPhone: "+966590008020" });
    expect(brief(html)).toBeNull();
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("رقم الجوال");
  });
});

describe("a visitor who arrives signed out proves their number first, as the app's account does, and is shown the form after", () => {
  it("the phone step is drawn, the project form is NOT (its photographs need the session), and the rail says one of two", async () => {
    const html = await draw({});
    // The site's one sign-in (PhoneOtpFlow, /login's), under the app's welcome title (funnelSignIn.test.ts holds each word to the Dart).
    expect(html).toContain("رقم الجوال");
    expect(html).toContain("تسجيل الدخول");
    expect(html).toContain("سجّل دخولك بالجوال للمتابعة");
    expect(html).toContain('aria-label="خطوة 1 من 2"');
    expect(brief(html)).toBeNull();
    // The code's step and the name's step are the same dot: the rail has two dots, never four.
    expect(html.match(/<li /g)).toHaveLength(2);
  });

  it("the sign-in is PhoneOtpFlow's — the code by WhatsApp or SMS, a new number's wall with the texts' acceptance — with its role fixed to customer; a name is asked here only for a Firebase account with none", () => {
    const form = read("components/QuoteRequestForm.tsx");
    expect(form).toContain('<PhoneOtpFlow onSignedIn={(number) => void signedIn(number)} submitLabel={CODE_BUTTON} fixedRole="customer" onStage={setStage} words={SIGN_IN_WORDS} />');
    const flow = read("components/auth/PhoneOtpFlow.tsx");
    expect(flow).toContain("const role = fixedRole ?? chosenRole;");
    expect(flow).toContain("const result = await engine.register(ticket, name, role);");
    expect(flow).toContain("{fixedRole === undefined && <AccountChoiceCards role={role} onChange={setRole} />}");
    for (const gone of ["wallRefusal", "OtpChannelPicker", "const sent = await", "const verified = await"]) expect(form, gone).not.toContain(gone);
  });

  it("a visitor the sign-in answers is IN: the account is kept, the form is next — a name asked first only where the account has none", () => {
    const form = read("components/QuoteRequestForm.tsx");
    expect(form).toContain("setStep(read.needsName ? \"name\" : \"brief\");");
    expect(form).toContain("const entered = (authPhone !== null || proven !== null) && account !== null && !account.needsName && step === \"brief\";");
    // Demoted by Firebase's client session (the cookie says in, the SDK says not): the sign-in, never the form with no session to write.
    expect(form).toContain('step === "brief" ? (authPhone !== null && account === null ? "reading" : "signin") : step;');
  });
});

describe("the project form opens on the funnel's budget", () => {
  it("a NEW project opens on the page's pair (zero is unstated); an edit opens on its own, whatever the funnel hands (the form's source, since its budget fields are drawn only once a type is chosen)", () => {
    const form = read("components/me/RequestForm.tsx");
    expect(form).toContain('existing ? (existing.budgetMin > 0 ? String(existing.budgetMin) : "") : budget && budget.min > 0 ? String(budget.min) : "",');
    expect(form).toContain('existing ? (existing.budgetMax > 0 ? String(existing.budgetMax) : "") : budget && budget.max > 0 ? String(budget.max) : "",');
    expect(form).toContain("budget = null,");
  });
});

describe("the funnel sends NOTHING of its own: the project form's one D3 carries the full brief", () => {
  it("no `publish` in either engine, no `similarOpen`, no `enrich`, no `?enrich=1`, no edit page of a waiting project to open", () => {
    for (const f of ["components/quote/quoteEngine.ts", "components/quote/apiQuoteEngine.ts", "components/quote/firebaseQuoteEngine.ts", "components/QuoteRequestForm.tsx"]) {
      const src = read(f);
      for (const gone of ["enrich", "engine.publish", "async publish(", "similarOpen"]) expect(src, `${f}: ${gone}`).not.toContain(gone);
    }
    expect(read("app/me/requests/[date]/edit/page.tsx")).not.toContain("enrich");
    // The one send is the project form's, through its own engine: D3 with the full brief (siteUploadIds, specs, the type's key).
    const api = read("components/me/apiRequestEngine.ts");
    expect(api).toContain("const sent = await postRequest(drafted.body);");
    expect(api.match(/postRequest\(/g)).toHaveLength(1);
    expect(read("components/me/RequestForm.tsx")).toContain("await engine.publish(fields, owner)");
  });
});
