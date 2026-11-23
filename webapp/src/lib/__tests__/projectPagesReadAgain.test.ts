// منصة مقاولون — every page of area E that the app reads again reads again on the site, through D's one primitive
// (components/nav/ReadsAgainWhenShown.tsx; root AGENTS.md: «every actions should push a notification and update the
// relevant page», the owner, 12 Nov 2026). The app's five wear the `ReadsAgainWhenShown` mixin; the site's twins mount
// `<ReadsAgainWhenShown />` (a server page) or call `useReadsAgainWhenShown` (the offer form's own quote read), and no E
// file keeps a tab listener of its own.
import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = v; }];
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));

import { OffersList } from "@/components/me/OffersList";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { applicationFromJson } from "@/lib/models/application";

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/pages", p), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}

const PAGES: Array<[string, string, string]> = [
  // the app's page, its state class, and the site's page that is its twin
  ["full_asked_service_page.dart", "_FullAskedServcePogeState", "app/requests/[slug]/page.tsx"],
  ["full_asked_service_page.dart", "_FullAskedServcePogeState", "app/me/requests/[date]/page.tsx"],
  ["my_offers_page.dart", "_MyOffersPageState", "app/me/offers/page.tsx"],
  ["my_quote_page.dart", "_MyQuotePageState", "app/me/offers/[id]/page.tsx"],
];

describe("the app's pages that read again, and their twins", () => {
  it("each server page mounts D's ReadsAgainWhenShown, once", () => {
    for (const [page, state, twin] of PAGES) {
      expect(dart(page), page).toMatch(new RegExp(`class ${state} extends State<\\w+> with ReadsAgainWhenShown<\\w+>(?:, OwnHold<\\w+>)? \\{`));
      const src = site(twin);
      expect(src, twin).toContain('import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
      expect(src.split("<ReadsAgainWhenShown />").length - 1, twin).toBe(1);
    }
  });

  it("«العروض على هذا المشروع» and «العرض المقبول» read again through OffersList, in every state it draws", () => {
    expect(dart("project_offers_page.dart")).toContain("with ReadsAgainWhenShown<ProjectOffersPage> {");
    expect(dart("accepted_offer_page.dart")).toContain("with ReadsAgainWhenShown<AcceptedOfferPage> {");
    for (const p of ["app/me/requests/[date]/offers/page.tsx", "app/me/requests/[date]/accepted/page.tsx"]) {
      expect(site(p), p).toContain("<OffersList");
    }
    const offer = (status: string) => ({
      ...applicationFromJson({ contractorName: "مؤسسة السباكة", status, price: 9000 }, "+966590008011"),
      apiId: `01a16810-aaaa-7e4f-8a9b-0c1d2e3f4a1${status.length}`,
    });
    const base = { customerPhone: "+966590008020", serviceDate: "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a09", requestIsOpen: true, projectStatus: "open" };
    const states: Array<[string, Record<string, unknown>]> = [
      ["offers", { ...base, offers: [offer("pending")] }],
      ["none yet", { ...base, offers: [] }],
      ["accepted", { ...base, offers: [offer("approved")], hiredOnly: true, requestIsOpen: false, projectStatus: "inProgress" }],
      ["accepted, nobody hired", { ...base, offers: [offer("pending")], hiredOnly: true }],
    ];
    for (const [name, props] of states) {
      hooks.states = []; hooks.i = 0;
      expect(all(OffersList(props as never), ReadsAgainWhenShown), name).toHaveLength(1);
    }
  });

  it("the offer form reads its quote again through D's hook, in its own mount; no E file listens to the tab itself", () => {
    const form = site("components/OfferFormLive.tsx");
    expect(form).toContain('import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";');
    expect(form).toMatch(/function ReadsQuoteAgain\(\{ read \}: \{ read: \(\) => void \}\) \{\s*useReadsAgainWhenShown\(read\);/);
    expect(form).toContain("<ReadsQuoteAgain read={() => void read(false)} />");
    const own = ["components/project", "components/quote", "components/me/myOffers", "components/me/myQuote", "app/requests", "app/me/offers"]
      .flatMap((d) => (readdirSync(join(SRC, d), { recursive: true }) as string[])
        .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__")).map((f) => `${d}/${f}`));
    expect(own.length).toBeGreaterThan(30);
    const listening = [...own, "components/me/OffersList.tsx", "components/OfferFormLive.tsx", "app/me/requests/[date]/page.tsx"]
      .filter((f) => /visibilitychange|addEventListener\("pageshow"/.test(site(f)));
    expect(listening).toEqual([]);
  });
});
