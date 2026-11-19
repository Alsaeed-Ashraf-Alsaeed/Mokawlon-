// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «عرضي على هذا المشروع» on a project no longer shown. The app opens the quote's page only once the project's read found
// it, and otherwise says «لم يعد هذا المشروع متاحا» in its alert toast and the contractor stays on «عروضي»
// (my_offers_page.dart's `_open`). The site reads the project on the quote's own page, so that page sends the visitor
// back to «عروضي», which says the app's sentence once. React's effect and ref are stand-ins here: an effect is run when
// the test says, as often as React would run it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  effects: [] as (() => void)[],
  read: { kind: "gone" } as { kind: string; view?: unknown },
  toasts: [] as [string, unknown][],
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useRef: (current: unknown) => ({ current }),
  useEffect: (fn: () => void) => { h.effects.push(fn); },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { throw new Error(`redirect ${to}`); },
  notFound: () => { throw new Error("notFound"); },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", () => ({ asVisitor: async () => null }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/me", () => ({ myOffers: async () => [] }));
vi.mock("@/components/me/myQuote/readMyQuotePage", () => ({ readMyQuotePage: async () => h.read }));
vi.mock("@/components/me/myQuote/MyQuoteView", () => ({ MyQuoteView: () => null }));
vi.mock("@/components/ui/toastStore", () => ({ toast: (message: string, options: unknown) => { h.toasts.push([message, options]); return 1; } }));

import MyOffersPage from "@/app/me/offers/page";
import MyQuotePage from "@/app/me/offers/[id]/page";
import { ALERT_TOAST_MS, SaysProjectGone, withoutGone } from "@/components/me/myOffers/SaysProjectGone";
import { MY_OFFERS_GONE_HREF, MY_OFFERS_PROJECT_GONE, myOffersAsked, myOffersViewValue } from "@/lib/models/myOffers";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5f";
type El = ReactElement<Record<string, unknown>>;
/** Every element of a tree whose function is `name`. */
function named(tree: unknown, name: string): El[] {
  const found: El[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (!isValidElement(n)) return;
    const el = n as El;
    if (typeof el.type === "function" && el.type.name === name) found.push(el);
    walk(el.props.children);
  };
  walk(tree);
  return found;
}
/** The quote's page, opened on P, down to what its read answers. */
async function opened(): Promise<string> {
  const tree = await MyQuotePage({ params: Promise.resolve({ id: P }) });
  const [quote] = named(tree, "MyQuote");
  try {
    await (quote.type as (p: unknown) => Promise<unknown>)(quote.props);
    return "drawn";
  } catch (e) {
    return (e as Error).message;
  }
}

const address = vi.hoisted(() => ({ href: "", replaced: [] as string[] }));
beforeEach(() => {
  h.effects = []; h.toasts = []; h.read = { kind: "gone" };
  address.href = ""; address.replaced = [];
  vi.stubGlobal("window", {
    location: { get href() { return address.href; } },
    history: { replaceState: (_s: unknown, _t: string, to: string) => { address.replaced.push(to); } },
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("the app's rule", () => {
  it("an offer's project the read did not find: the alert toast, and the contractor stays on «عروضي»", () => {
    const dart = repo("mobile-app/lib/ui/pages/my_offers_page.dart");
    const open = dart.slice(dart.indexOf("  Future<void> _open(MyOffer offer) async {"), dart.indexOf("  /// «مراسلة العميل»"));
    expect(open).toContain("      project = await _usersCubit.loadOfferProject(offer);\n    } catch (_) {\n      project = null;\n    }");
    // The site's sentence is the Dart's, copied from the line that says it; and nothing is opened after it.
    const said = /if \(project == null\) \{[^}]*showAlertToast\('([^']+)', context\);\n\s*return;\n\s*\}/.exec(open);
    expect(said?.[1]).toBe(MY_OFFERS_PROJECT_GONE);
    // showAlertToast: red, four seconds (shared.dart) — the site's error tone, for as long.
    const alert = repo("mobile-app/lib/shared.dart");
    const body = alert.slice(alert.indexOf("void showAlertToast(String message, context) {"), alert.indexOf("void showDoneToast("));
    expect(body).toContain("duration: const Duration(seconds: 4),");
    expect(body).toContain("backgroundColor: Colors.redAccent,");
    expect(ALERT_TOAST_MS).toBe(4000);
  });
});

describe("«عرضي على هذا المشروع» on a project no longer shown", () => {
  it("sends the visitor back to «عروضي», to be told; a project shown is drawn; an address that is no project is not found", async () => {
    expect(await opened()).toBe(`redirect ${MY_OFFERS_GONE_HREF}`);
    h.read = { kind: "missing" };
    expect(await opened()).toBe("notFound");
    h.read = { kind: "page", view: {} };
    expect(await opened()).toBe("drawn");
  });

  it("the address back names no chip, order or page: «عروضي» opens on the session's, as it does from the menu", () => {
    expect(MY_OFFERS_GONE_HREF).toBe("/me/offers?gone=1");
    const params = Object.fromEntries(new URL(MY_OFFERS_GONE_HREF, "https://x.invalid").searchParams);
    const kept = myOffersViewValue("accepted", "priceLow");
    expect(myOffersAsked(params, kept)).toEqual({ filter: "accepted", sort: "priceLow" });
  });
});

describe("«عروضي» told", () => {
  it("draws the sentence only when sent back with it", async () => {
    expect(named(await MyOffersPage({ searchParams: Promise.resolve({ gone: "1" }) }), "SaysProjectGone")).toHaveLength(1);
    expect(named(await MyOffersPage({ searchParams: Promise.resolve({}) }), "SaysProjectGone")).toHaveLength(0);
    expect(named(await MyOffersPage({ searchParams: Promise.resolve({ chip: "accepted" }) }), "SaysProjectGone")).toHaveLength(0);
  });

  it("says it once, in the alert's tone and time, however often React runs the effect; the address loses it, all else kept", () => {
    address.href = "https://mokawlon.invalid/me/offers?chip=accepted&gone=1#top";
    expect(SaysProjectGone()).toBeNull();
    expect(h.effects).toHaveLength(1);
    h.effects[0]();
    h.effects[0]();
    expect(h.toasts).toEqual([[MY_OFFERS_PROJECT_GONE, { tone: "error", duration: ALERT_TOAST_MS }]]);
    expect(address.replaced).toEqual(["/me/offers?chip=accepted#top"]);
  });

  it("an address that already lost it (the board made it say the session's view first) is left as it is; it is said all the same", () => {
    address.href = "https://mokawlon.invalid/me/offers?chip=accepted&sort=priceLow";
    SaysProjectGone();
    h.effects[0]();
    expect(h.toasts).toHaveLength(1);
    expect(address.replaced).toEqual([]);
    expect(withoutGone("https://mokawlon.invalid/me/offers?gone=1")).toBe("/me/offers");
    expect(withoutGone("https://mokawlon.invalid/me/offers")).toBeNull();
  });
});
