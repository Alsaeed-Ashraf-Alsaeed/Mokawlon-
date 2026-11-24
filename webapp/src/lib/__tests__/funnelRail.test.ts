// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE FUNNEL'S PROGRESS RAIL STAYS WITH THE VISITOR WHO ARRIVED SIGNED OUT (the B0 review's L-b, round 18 batch P item 4).
//
// `/request-quote` draws a rail of two dots for a visitor who arrives signed out: their number, then the project. The page hands the funnel
// `sessionPhone`; the visitor's own sign-in makes the page read again (`router.refresh()`, so a contractor is shown the page's own notice before
// writing a brief), and the page then hands it a session. The rail was drawn from that prop, so at the very moment the number was proven, and
// the second dot was meant to light («خطوة 2 من 2»), the rail disappeared and the page changed under the visitor. It is now decided once, on
// the first draw: a visitor who ARRIVED signed out keeps the rail until they leave, one who arrived signed in never has it.
//
// What the app does at that moment: nothing the site can copy. The app has no funnel: its «اطلب عرض سعر» door is closed to a guest with the
// sign-in toast (profile_page.dart), and the form page (request_form_page.dart) is only ever reached signed in, reading `SignedIn.phone`; the
// sign-in itself is the welcome flow, which ends on the home page, not on the form. So the rail is the site's own and is kept, not matched; the
// Dart lines that say the app has no such step are pinned below, so a funnel added to the app turns this red and the question is asked again.
//
// The funnel runs as a function with React's hooks stood in (the quote sheet's tests do the same), so a sign-in is the handler the browser calls
// and the page's refreshed prop is the same component drawn again over the state it kept.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  // The effects read the engine for Firebase's own session and account; on the new backend the page's word is the session, and nothing here needs them.
  useEffect: () => {},
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => router }));
// The project form, loaded when it is drawn: stood in by a marker that carries the props the funnel hands it.
vi.mock("next/dynamic", () => ({ default: () => function Brief(props: Record<string, unknown>) { return props; } }));
vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));

import { QuoteRequestForm } from "@/components/QuoteRequestForm";
import { PhoneOtpFlow } from "@/components/auth/PhoneOtpFlow";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const draw = (props: Record<string, unknown>) => { hooks.i = 0; return QuoteRequestForm(props) as unknown; };
const rail = (tree: unknown) => all(tree, (e) => e.type === "ol");
const dots = (tree: unknown) => all(tree, (e) => e.type === "li");
const signIn = (tree: unknown) => all(tree, (e) => e.type === PhoneOtpFlow);
const brief = (tree: unknown) => all(tree, (e) => (e.type as { name?: string })?.name === "Brief");

const ROOT = join(__dirname, "..", "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const NUMBER = "+966590008020";

beforeEach(() => { hooks.states = []; router.refresh.mockClear(); });

describe("a visitor who arrives signed out keeps the rail through their own sign-in, and its second dot lights", () => {
  it("arriving signed out: the number's step, the rail at one of two, the sign-in drawn and no project form", () => {
    const tree = draw({});
    expect(rail(tree)).toHaveLength(1);
    expect(rail(tree)[0].props["aria-label"]).toBe("خطوة 1 من 2");
    expect(signIn(tree)).toHaveLength(1);
    expect(brief(tree)).toHaveLength(0);
    expect(dots(tree).map((d) => d.props["aria-current"])).toEqual(["step", undefined]);
  });

  it("the number proven and the page handed a session (what `router.refresh()` does): the rail is still there, at two of two, the project form drawn", async () => {
    const first = draw({});
    (signIn(first)[0].props.onSignedIn as (number: string) => void)(NUMBER);
    await Promise.resolve();
    // The page read again, as the funnel asked: the same component, drawn again with the number on the session.
    expect(router.refresh).toHaveBeenCalledTimes(1);
    const after = draw({ sessionPhone: NUMBER });
    expect(rail(after)).toHaveLength(1);
    expect(rail(after)[0].props["aria-label"]).toBe("خطوة 2 من 2");
    expect(dots(after).map((d) => d.props["aria-current"])).toEqual([undefined, "step"]);
    expect(dots(after).map((d) => String(d.props.className).includes("bg-accent"))).toEqual([true, true]);
    expect(brief(after)).toHaveLength(1);
    expect(brief(after)[0].props).toMatchObject({ phone: NUMBER });
    expect(signIn(after)).toHaveLength(0);
  });

  it("the page's session turning up with no sign-in of the visitor's own (another tab's) leaves the rail as it was, at one of two", () => {
    draw({});
    const after = draw({ sessionPhone: NUMBER });
    expect(rail(after)).toHaveLength(1);
    expect(rail(after)[0].props["aria-label"]).toBe("خطوة 1 من 2");
  });
});

describe("a visitor who arrives signed in never has a rail: the project form is the first thing they see", () => {
  it("drawn at once, and drawn again as the page reads again", () => {
    const first = draw({ sessionPhone: NUMBER });
    expect(rail(first)).toHaveLength(0);
    expect(brief(first)).toHaveLength(1);
    expect(brief(first)[0].props).toMatchObject({ phone: NUMBER });
    const again = draw({ sessionPhone: NUMBER });
    expect(rail(again)).toHaveLength(0);
    expect(brief(again)).toHaveLength(1);
  });
});

describe("the rail is decided once, from the page's first word, and the sign-in still has the page read again", () => {
  const form = read("webapp/src/components/QuoteRequestForm.tsx");

  it("the source: arrival is kept in state, the rail reads it, and nothing else reads the page's session for the rail", () => {
    expect(form).toContain("const [arrivedSignedOut] = useState(sessionPhone === null);");
    expect(form).toContain("const showRail = arrivedSignedOut;");
    expect(form.match(/sessionPhone === null/g)).toHaveLength(1);
    expect(form).toContain("    setProven(number);\n    setError(null);\n    router.refresh();\n");
  });
});

describe("the app has no funnel to match: a guest's door is the sign-in toast, and the form is reached only signed in", () => {
  it("«أطلب تنفيذ خدمة أو مشروع» on the profile page tells a guest to sign in and opens nothing; the form reads the signed-in phone and names none of the app's sign-in screens", () => {
    const profile = read("mobile-app/lib/ui/pages/profile_page.dart");
    // The door's own label, as the app writes it (profile_page.dart, the customer's row that calls `_openAskService`).
    expect(profile).toContain("            title: 'أطلب تنفيذ خدمة أو مشروع',\n            value: 'اكتب ما تحتاجه، ويرسل لك المقاولون عروض أسعارهم',\n            icon: Icons.home_repair_service,\n            onTap: _openAskService,\n");
    expect(profile).toContain(
      "    final UserModel? user = _user;\n    if (user == null || isGuestUser) {\n      _requireSignIn();\n      return;\n    }\n\n    await showAskServiceSheet(\n",
    );
    expect(profile).toContain("  void _requireSignIn() {\n    showAlertToast(kSignInToUseAccount, context);\n  }\n");
    const formPage = read("mobile-app/lib/ui/pages/request_form_page.dart");
    expect(formPage).toContain("  static String get _sessionPhone => SignedIn.phone;\n");
    // No sign-in inside the form: none of the app's sign-in screens is named there, and so there is no step before it to draw a rail for. The
    // names are the app's real classes (each declared in its own file, read below: a name that is declared nowhere would guard nothing), and
    // their files, so an import of one is refused as well as a use.
    const screens = [
      ["WelcomePage", "welcome_screen.dart"], ["CustomerLoginPage", "customer_login_page.dart"], ["ConstructorLoginPage", "constructor_login_page.dart"],
      ["OtpPage", "otp_page.dart"], ["SignupWallPage", "signup_wall_page.dart"],
    ] as const;
    for (const [screen, file] of screens) {
      expect(read(`mobile-app/lib/ui/pages/${file}`), `${file} declares ${screen}`).toMatch(new RegExp(`^class ${screen} extends `, "m"));
      expect(formPage, screen).not.toContain(screen);
      expect(formPage, file).not.toContain(file);
    }
  });
});
