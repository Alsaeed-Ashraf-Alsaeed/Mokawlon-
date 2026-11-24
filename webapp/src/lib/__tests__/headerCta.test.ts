// منصة مقاولون — the site's main call to action is the app's centre destination (CENTRE-BUTTON; owner, 6 Nov 2026:
// "Centre button «أعلن» for all", the site "Yes, same as the app"): held to `publishLabel` and `openPrimaryAction` in
// home_page.dart by reading them, and to the header that draws it. A guest's became the sign-in door on 10 Nov 2026,
// when the owner removed the build-cost calculator it used to open ("remove calculate the cost of the building it is
// not good"); the calculator's pages, links and sitemap entries went with it. React's store and Next's navigation are
// stand-ins here, so each draw is what the browser would draw.
import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, Suspense, type ReactElement } from "react";

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, () => {}],
  // Subscribed first, as React subscribes once the page has hydrated: the store then reads as the browser's.
  useSyncExternalStore: (subscribe: (cb: () => void) => () => void, snapshot: () => unknown) => {
    subscribe(() => {});
    return snapshot();
  },
}));
const where = vi.hoisted(() => ({ path: "/", search: "" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ replace: () => {}, refresh: () => {} }),
  usePathname: () => where.path,
  useSearchParams: () => new URLSearchParams(where.search),
}));

import { SIGN_IN, headerCta } from "@/lib/headerCta";
import { ADVERTISE_SECTION, ME_GROUP_LABEL } from "@/components/me/sections";
import { AccountMenu, SignInLink, signInHref } from "@/components/auth/AccountMenu";
import { CtaLink } from "@/components/SiteHeader";

const SRC = join(__dirname, "..", "..");
const repo = (p: string) => readFileSync(join(SRC, "..", "..", p), "utf8");
const web = (p: string) => readFileSync(join(SRC, p), "utf8");
const home = repo("mobile-app/lib/ui/pages/home_page.dart");
const profile = repo("mobile-app/lib/ui/pages/profile_page.dart");
type El = ReactElement<Record<string, unknown>>;
const text = (n: unknown): string =>
  typeof n === "string" ? n : Array.isArray(n) ? n.map(text).join("") : isValidElement(n) ? text((n as El).props.children) : "";

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  where.path = "/";
  where.search = "";
});

describe("the header's call to action is the app's centre", () => {
  // THE APP, 10 Nov 2026 (owner: "add advert in the bottom [bar] move to the profile as a section"): «أعلن» left the bar
  // for a section of حسابي; and 16 Nov 2026 (28a31f79: «in the user app there is a bottom nav bar called add project
  // remove it»): a customer's «أضف مشروع» left its centre for «مشاريعي»'s floating button. Only a guest's «دخول» is
  // left. So the site's header offers «دخول» to a guest and nothing to an account; «أعلن» is the hub's section.
  it("the centre is a guest's alone, «دخول»; «أعلن» is the app's حسابي section — word for word", () => {
    expect(home).toContain("bool get hasCentre => isGuestUser;");
    expect(home).toContain(`String get publishLabel => '${SIGN_IN.label}';`);
    expect(home).not.toContain("'أعلن'");
    expect(home).not.toContain("'أضف مشروع'");
    const advertise = profile.slice(profile.indexOf("Widget _buildAdvertiseGroup() {"), profile.indexOf("\n  }\n", profile.indexOf("Widget _buildAdvertiseGroup() {")));
    expect(advertise).toContain(`title: '${ME_GROUP_LABEL.advertise}',`);
    expect(advertise).toContain(`title: '${ADVERTISE_SECTION.title}',`);
    expect(headerCta(true)).toBeNull();
    expect(headerCta(false)).toEqual(SIGN_IN);
    expect(SIGN_IN).toEqual({ href: "/login", label: "دخول" });
  });

  it("each opens what the app's opens: the advert form; for a guest the sign-in door, which leads on to a new account", () => {
    const body = (head: string) => home.slice(home.indexOf(head), home.indexOf("\n  }", home.indexOf(head)));
    expect(home).toContain("void openPrimaryAction() => openSignIn();");
    // The app's «أعلن» opens the paid-ad form, as the site's /me/ads/new is.
    const open = profile.slice(profile.indexOf("void _openPublishAd() {"), profile.indexOf("\n  }\n", profile.indexOf("void _openPublishAd() {")));
    expect(open).toContain("SponsoredAdFormPage(user: user, cubit: usersCubit)");
    // The app's door: the welcome screen, where «تسجيل الدخول» and «إنشاء حساب» both start.
    expect(body("void openSignIn() {")).toMatch(/isGuestUser = false;\s*userPhone = null;\s*restartApp\(context\);/);
    expect(home).not.toContain("openCostEstimator");
    expect(existsSync(join(SRC, "app/me/ads/new/page.tsx"))).toBe(true);
    // The app's welcome screen offers «تسجيل الدخول» and «إنشاء حساب»; the site's /login signs a number in and links on.
    const login = web("app/login/page.tsx");
    // The page draws the welcome screen's own head, one title and its line (round 3): «أهلاً بك», then «سجّل دخولك بالجوال للمتابعة».
    expect(login).toContain('title={stage === "phone" ? WELCOME_TITLE : stage === "wall" ? NEW_ACCOUNT_TITLE : SIGN_IN_TITLES.code}');
    expect(web("app/login/layout.tsx")).toContain('title: "تسجيل الدخول",');
    expect(login).toMatch(/<Link href="\/join"[^>]*>\s*إنشاء حساب\s*<\/Link>/);
    expect(existsSync(join(SRC, "app/join/page.tsx"))).toBe(true);
  });

  it("the header draws it from the browser's sign-in mark, in all three places, through one door", () => {
    const header = web("components/SiteHeader.tsx");
    expect(header).toContain("const CTA = headerCta(useSignedIn());");
    expect(header.split("<CtaLink cta={CTA} ready={mounted}").length - 1).toBe(3);
    expect(header).not.toContain("{CTA.label}");
    expect(header).not.toMatch(/const CTA = \{/);
    // The property form is not lost: it stays in «العقارات».
    expect(header).toContain('{ href: "/me/properties/new", label: "أضف عقارك"');
  });
});

describe("the call to action, drawn", () => {
  it("an account's: none — the app's bar has no centre for a signed-in account", () => {
    expect(CtaLink({ cta: null, ready: true, className: "btn" })).toBeNull();
  });

  it("a guest's: the sign-in door, sent back to where they were, with a plain /login while the query is read", () => {
    const close = () => {};
    const el = CtaLink({ cta: SIGN_IN, ready: true, className: "btn w-full", onClick: close }) as El;
    expect(el.type).toBe(Suspense);
    const door = el.props.children as El;
    expect(door.type).toBe(SignInLink);
    expect(door.props).toMatchObject({ className: "btn w-full", onClick: close, children: "دخول" });
    expect((el.props.fallback as El).props).toMatchObject({ href: "/login", className: "btn w-full", children: "دخول" });
  });

  it("before the mark is read: the guest's room held, nothing to read or reach, for whoever is reading", () => {
    for (const cta of [SIGN_IN, null]) {
      const el = CtaLink({ cta, ready: false, className: "btn" }) as El;
      expect(el.type).not.toBe(Suspense);
      expect(el.props).toMatchObject({ className: "btn invisible", "aria-hidden": true, tabIndex: -1, children: "دخول" });
    }
  });

  it("the door returns to the page, its filters included", () => {
    where.path = "/contractors";
    where.search = "city=الرياض&service=كهربائي";
    const close = () => {};
    const a = SignInLink({ className: "btn", onClick: close, children: "دخول" }) as El;
    // The drawer's copy closes the drawer as it goes.
    expect(a.props).toMatchObject({ className: "btn", onClick: close, children: "دخول" });
    expect(a.props.href).toBe(`/login?next=${encodeURIComponent("/contractors?city=%D8%A7%D9%84%D8%B1%D9%8A%D8%A7%D8%B6&service=%D9%83%D9%87%D8%B1%D8%A8%D8%A7%D8%A6%D9%8A")}`);
    expect(signInHref("/", "")).toBe("/login?next=%2F");
    expect(signInHref("/requests", "page=2")).toBe(`/login?next=${encodeURIComponent("/requests?page=2")}`);
  });

  it("the account area draws nothing for a guest, so the header does not say «دخول» twice; «حسابي» for an account", () => {
    expect(AccountMenu()).toBeNull();
    Object.defineProperty(globalThis, "document", { value: { cookie: "mk_in=1; mokawlon_uid=u1" }, configurable: true });
    const signed = AccountMenu() as El;
    expect(text(signed)).toContain("حسابي");
    expect(text(signed)).not.toContain("دخول");
  });
});

describe("the build-cost calculator is gone from the site", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return f === "__tests__" ? [] : files(p);
      return /\.(tsx?|mjs|css|md)$/.test(f) ? [p] : [];
    });

  it("no page, no component, no rate table: its addresses answer 404", () => {
    for (const p of ["app/cost-estimator", "components/CostEstimator.tsx", "lib/buildCost.ts"]) {
      expect(existsSync(join(SRC, p)), p).toBe(false);
    }
  });

  it("nothing links to it: no nav item, footer row, page band or sitemap entry, nor a dev script's stop", () => {
    const sources = [...files(SRC), ...files(join(SRC, "..", "scripts"))];
    expect(sources.length).toBeGreaterThan(300);
    const linking = sources.filter((p) => readFileSync(p, "utf8").includes("/cost-estimator"));
    expect(linking).toEqual([]);
  });
});
