// منصة مقاولون — «نشاطي» on the account hub (/me), the site half of the app's 344238e0 (the owner, 14 Nov 2026,
// first-hand: «the ask for a project then ads then the properties then the goods» for a customer, «the ads then the
// properties then the goods» for a contractor, ONE goods row, «the only listtile should be my goods with a button add
// more», «add a descriptive hint below each»). The hub is drawn for a customer and for a contractor; the rail is drawn;
// each hint is read against the app's Dart, so the app changing a row's words turns this red until the site has them.
import { describe, it, expect, vi } from "vitest";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ASK_SECTION, ME_GROUP_LABEL, ME_SECTIONS, hubSections } from "@/components/me/sections";

const server = vi.hoisted(() => ({ contractor: null as Record<string, unknown> | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", async () => {
  const { GATE_OFF } = await import("@/lib/nafath");
  return {
    currentMe: async () => ({
      me: { phone: null, name: "حساب للاختبار", city: { id: 1, name: "جدة" }, nafathVerified: false, contractor: server.contractor },
      gate: GATE_OFF,
      also: "none",
    }),
  };
});
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/moderators", () => ({ isModerator: () => false }));
vi.mock("@/lib/data/contractors", () => ({ getContractor: async () => null }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { throw new Error("Firebase read on the API build"); } }));
vi.mock("@/components/me/NafathNotice", () => ({ NafathBanner: () => null, NafathPrompt: () => null }));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { title: string; children?: ReactNode }) { return createElement("main", { "data-title": p.title }, p.children); },
}));
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: function AppLink(p: { href: string; children?: ReactNode; "aria-current"?: string }) {
    return createElement("a", { href: p.href, "aria-current": p["aria-current"] }, p.children);
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  usePathname: () => "/me",
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const CUSTOMER_ROWS = ["/me/requests/new", "/me/ads", "/me/properties", "/me/goods"];
const CONTRACTOR_ROWS = ["/me/ads", "/me/properties", "/me/goods"];

/** The hub as the HTML a browser gets, for an account that is a customer or has a contractor profile. */
async function hub(as: "customer" | "contractor"): Promise<string> {
  server.contractor = as === "customer" ? null : { trades: [] };
  const { default: MePage } = await import("@/app/me/page");
  return renderToStaticMarkup((await MePage()) as ReactElement);
}
/** One group's links on the hub, in the order drawn: the cards under the group's heading, up to the next heading. */
function groupLinks(html: string, label: string): string[] {
  const at = html.indexOf(`>${label}</h2>`);
  expect(at, label).toBeGreaterThan(-1);
  const end = html.indexOf("</ul>", at);
  return [...html.slice(at, end).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
}

/** «نشاطي»'s rows in the app: each row's title and the hint drawn under it (a literal, or `_hintAndCount`'s first word). */
function appRows(): { title: string; hint: string | null }[] {
  const dart = repo("mobile-app/lib/ui/pages/profile_page.dart");
  const body = dart.slice(dart.indexOf("Widget _buildActivityGroup()"), dart.indexOf("static String _hintAndCount("));
  expect(body.length).toBeGreaterThan(1000);
  return [...body.matchAll(/title: '([^']+)',\s+value: (?:'([^']+)'|_hintAndCount\(\s+'([^']+)'|(\w+))/g)]
    .map((m) => ({ title: m[1], hint: m[2] ?? m[3] ?? null }));
}

describe("«نشاطي» on the hub, in the owner's order", () => {
  it("a customer's: the ask for a project, then the ads, the properties, the goods", async () => {
    expect(groupLinks(await hub("customer"), "نشاطي")).toEqual(CUSTOMER_ROWS);
  });

  it("a contractor's: the ads, the properties, the goods; no ask", async () => {
    const html = await hub("contractor");
    expect(groupLinks(html, "نشاطي")).toEqual(CONTRACTOR_ROWS);
    expect(html).not.toContain('href="/me/requests/new"');
    expect(html).not.toContain(ASK_SECTION.title);
  });

  it("a build that cannot say which the account is shows the rows everyone has", () => {
    expect(hubSections("listings", null).map((s) => s.href)).toEqual(CONTRACTOR_ROWS);
    expect(hubSections("listings", false).map((s) => s.href)).toEqual(CONTRACTOR_ROWS);
    expect(hubSections("listings", true).map((s) => s.href)).toEqual(CUSTOMER_ROWS);
  });

  it("the other groups are the same for both, and neither holds the ask", async () => {
    const [customer, contractor] = [await hub("customer"), await hub("contractor")];
    for (const label of ["مشاريعي", "حسابي"]) {
      expect(groupLinks(customer, label), label).toEqual(groupLinks(contractor, label));
      expect(groupLinks(customer, label), label).not.toContain("/me/requests/new");
    }
    expect(groupLinks(customer, "مشاريعي")).toEqual(["/me/requests", "/me/offers", "/me/chats", "/me/saved", "/me/ideabooks"]);
  });

  it("the group is the app's «نشاطي»: it holds the ask, so «إعلاناتي» no longer names it", async () => {
    expect(ME_GROUP_LABEL.listings).toBe("نشاطي");
    expect(repo("mobile-app/lib/ui/pages/profile_page.dart")).toContain("title: 'نشاطي',");
    expect(await hub("customer")).not.toContain(">إعلاناتي</h2>");
  });

  it("every row's hint is drawn under its title", async () => {
    const html = await hub("customer");
    for (const s of [ASK_SECTION, ...ME_SECTIONS]) expect(html, s.title).toContain(`>${s.title}</span>`);
    for (const s of [ASK_SECTION, ...ME_SECTIONS]) expect(html, s.title).toContain(`>${s.body}</span>`);
  });
});

describe("the rail lists places, not the ask", () => {
  it("«نشاطي» in the rail: the ads, the properties, the goods, and no ask on any page", async () => {
    const { MeNav } = await import("@/components/me/MeNav");
    const html = renderToStaticMarkup(createElement(MeNav));
    expect(html).not.toContain("/me/requests/new");
    expect(html).toContain("نشاطي");
    const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    const desktop = links.slice(0, links.indexOf("/me/requests"));
    expect(desktop).toEqual(["/me", ...CONTRACTOR_ROWS]);
    expect(ME_SECTIONS.map((s) => s.href)).not.toContain(ASK_SECTION.href);
  });
});

describe("ONE goods row: the list of one's goods, with its add button", () => {
  it("one row opens the goods, none opens the form, and the list's button is the app's «إضافة عرض»", () => {
    const rows = [ASK_SECTION, ...ME_SECTIONS].map((s) => s.href);
    expect(rows.filter((h) => h === "/me/goods")).toHaveLength(1);
    expect(rows.filter((h) => h.startsWith("/me/goods/"))).toEqual([]);
    const page = repo("webapp/src/app/me/goods/page.tsx");
    expect(page).toMatch(/<Link href="\/me\/goods\/new" className="btn btn-primary px-5 py-2\.5 text-sm">\s+إضافة عرض\s+<\/Link>/);
    expect(repo("mobile-app/lib/ui/pages/my_listings_page.dart")).toContain("'إضافة عرض',");
  });
});

describe("the hints are the app's, word for word", () => {
  /** The site's row → the app's row of the same page. */
  const TWIN: Record<string, string> = {
    "أطلب تنفيذ خدمة أو مشروع": "أطلب تنفيذ خدمة أو مشروع",
    "إعلاناتي الممولة": "إعلاناتي",
    "عقاراتي": "عقاراتي",
    "عروضي في السوق": "عروضي في السوق",
    "عروضي": "عروضي",
    "دفاتر الأفكار": "دفاتر أفكاري",
  };

  it("the app's «نشاطي» is these rows, in this order (a row added there is a row the site owes)", () => {
    expect(appRows().map((r) => r.title)).toEqual([
      "أطلب تنفيذ خدمة أو مشروع", "إعلاناتي", "عقاراتي", "عروضي في السوق", "المفضلة", "الطلبات المحفوظة", "دفاتر أفكاري", "عروضي",
    ]);
  });

  it("each site row with a twin says what the app's says under it", () => {
    const app = new Map(appRows().map((r) => [r.title, r.hint]));
    const site = [ASK_SECTION, ...ME_SECTIONS];
    for (const [mine, theirs] of Object.entries(TWIN)) {
      const row = site.find((s) => s.title === mine);
      expect(row, mine).toBeDefined();
      expect(app.get(theirs), theirs).toBeTruthy();
      expect(row!.body, mine).toBe(app.get(theirs));
    }
  });

  it("the first rows' order is the app's: ask, ads, properties, goods", () => {
    const order = hubSections("listings", true).map((s) => TWIN[s.title]);
    expect(order).toEqual(appRows().slice(0, 4).map((r) => r.title));
  });

  it("CONTROL: the parse reads a changed hint as changed", () => {
    const app = new Map(appRows().map((r) => [r.title, r.hint]));
    expect(app.get("عقاراتي")).not.toBe("إعلاناتك العقارية وحالة مراجعتها");
    expect(app.get("المفضلة")).toBeNull();
  });
});
