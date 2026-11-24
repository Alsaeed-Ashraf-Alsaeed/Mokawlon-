// منصة مقاولون — «نشاطي» on the account hub (/me), the site half of the app's 344238e0, 530ec5f5, 852fedb4 and b7a9814c
// (the owner, 16 Nov 2026: a contractor's «عروضي» «on the top of all the listiles» with its hint; a customer's
// «مشاريعي», «a listile with the projects the user published», their only way to them once «طلباتي» left the bar; and
// earlier, 14 Nov 2026,
// first-hand: «the ask for a project then ads then the properties then the goods» for a customer, «the ads then the
// properties then the goods» for a contractor, ONE goods row, «the only listtile should be my goods with a button add
// more», «add a descriptive hint below each»). The hub is drawn for a customer and for a contractor; the rail is drawn;
// each hint is read against the app's Dart, so the app changing a row's words turns this red until the site has them.
import { describe, it, expect, vi } from "vitest";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADVERTISE_SECTION, ASK_SECTION, ME_GROUP_LABEL, ME_SECTIONS, MY_OFFERS_HINT, hubSections, railSections } from "@/components/me/sections";

const server = vi.hoisted(() => ({ contractor: null as Record<string, unknown> | null, role: "customer" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", async () => {
  const { GATE_OFF } = await import("@/lib/nafath");
  return {
    currentMe: async () => ({
      me: { phone: null, name: "حساب للاختبار", city: { id: 1, name: "جدة" }, nafathVerified: false, contractor: server.contractor, role: server.role },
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
// The hub reads again when shown (its own pin: gReadsAgain.test.ts); drawn as nothing here, with no router to mount.
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function ReadsAgainWhenShown() { return null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  usePathname: () => "/me",
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const EVERYONE = ["/me/ads", "/me/properties", "/me/goods", "/me/saved", "/me/ideabooks"];
/** «الطلبات المحفوظة» is its own row after «المفضلة», a contractor's (and a build that cannot say's) and never a customer's (`seesProjectsBoard`). */
const SAVED_REQUESTS = "/me/saved-requests";
const CONTRACTOR_EVERYONE = ["/me/ads", "/me/properties", "/me/goods", "/me/saved", SAVED_REQUESTS, "/me/ideabooks"];
const CUSTOMER_ROWS = ["/me/requests/new", "/me/requests", ...EVERYONE];
const CONTRACTOR_ROWS = ["/me/offers", ...CONTRACTOR_EVERYONE];

/** The hub as the HTML a browser gets, for an account that is a customer or has a contractor profile. */
async function hub(as: "customer" | "contractor"): Promise<string> {
  server.contractor = as === "customer" ? null : { trades: [] };
  server.role = as;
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

/** «نشاطي»'s rows in the app: each row's title, the hint drawn under it (a literal, `_hintAndCount`'s first word, or a
 *  `const String` the Dart names, read where it is declared), and the condition it is drawn under. */
const PROFILE = repo("mobile-app/lib/ui/pages/profile_page.dart");
function appRows(): { title: string; hint: string | null; when: string }[] {
  const body = PROFILE.slice(PROFILE.indexOf("Widget _buildActivityGroup()"), PROFILE.indexOf("static String _hintAndCount("));
  expect(body.length).toBeGreaterThan(1000);
  const constant = (name: string) => PROFILE.match(new RegExp(`const String ${name} = '([^']+)';`))?.[1] ?? null;
  return [...body.matchAll(/(?:if \(([^)]*\)?)\)\s+)?ProfileTile\(\s+title: '([^']+)',\s+value: (?:'([^']+)'|_hintAndCount\(\s+'([^']+)'|(\w+))/g)]
    .map((m) => ({ title: m[2], hint: m[3] ?? m[4] ?? (m[5] ? constant(m[5]) : null), when: (m[1] ?? "").trim() }));
}

describe("«نشاطي» on the hub, in the owner's order", () => {
  it("a customer's: the ask, «مشاريعي», then the ads, the properties, the goods; no «عروضي»", async () => {
    const html = await hub("customer");
    expect(groupLinks(html, "نشاطي")).toEqual(CUSTOMER_ROWS);
    expect(html).not.toContain('href="/me/offers"');
  });

  it("a contractor's: «عروضي» first, then the ads, the properties, the goods; no ask and no «مشاريعي»", async () => {
    const html = await hub("contractor");
    expect(groupLinks(html, "نشاطي")).toEqual(CONTRACTOR_ROWS);
    expect(html).not.toContain('href="/me/requests/new"');
    expect(html).not.toContain('href="/me/requests"');
    expect(html).not.toContain(ASK_SECTION.title);
  });

  it("a build that cannot say which the account is shows both roles' places, and no ask", () => {
    expect(hubSections("listings", null).map((s) => s.href)).toEqual(["/me/offers", "/me/requests", ...CONTRACTOR_EVERYONE]);
    expect(hubSections("listings", false).map((s) => s.href)).toEqual(CONTRACTOR_ROWS);
    expect(hubSections("listings", true).map((s) => s.href)).toEqual(CUSTOMER_ROWS);
  });

  it("«أعلن» and the account are the same for both, and neither holds the ask", async () => {
    const [customer, contractor] = [await hub("customer"), await hub("contractor")];
    for (const label of ["أعلن", "حسابي"]) {
      expect(groupLinks(customer, label), label).toEqual(groupLinks(contractor, label));
      expect(groupLinks(customer, label), label).not.toContain("/me/requests/new");
    }
    expect(groupLinks(customer, "أعلن")).toEqual(["/me/ads/new"]);
    expect(groupLinks(customer, "حسابي")).toContain("/me/chats");
    // The old «مشاريعي» GROUP is gone: «مشاريعي» is a customer's row now, and no heading says it.
    expect(customer).not.toContain(">مشاريعي</h2>");
  });

  it("the group is the app's «نشاطي»: it holds the ask, so «إعلاناتي» no longer names it", async () => {
    expect(ME_GROUP_LABEL.listings).toBe("نشاطي");
    expect(PROFILE).toContain("title: 'نشاطي',");
    expect(await hub("customer")).not.toContain(">إعلاناتي</h2>");
  });

  it("every row's hint is drawn under its title", async () => {
    const [customer, contractor] = [await hub("customer"), await hub("contractor")];
    for (const s of [ASK_SECTION, ADVERTISE_SECTION, ...ME_SECTIONS.filter((x) => x.role !== "contractor" && !x.notForCustomers)]) {
      expect(customer, s.title).toContain(`>${s.title}</span>`);
      expect(customer, s.title).toContain(`>${s.body}</span>`);
    }
    expect(contractor).toContain(`>${MY_OFFERS_HINT}</span>`);
    expect(contractor).toContain(">مشاريع العملاء التي حفظتها لتقدّم عروضك عليها لاحقًا</span>");
    expect(customer).not.toContain("مشاريع العملاء التي حفظتها");
  });
});

describe("«أعلن» is the app's section of its own", () => {
  it("its one row, its hint and the form it opens are the app's", () => {
    const advertise = PROFILE.slice(PROFILE.indexOf("Widget _buildAdvertiseGroup() {"), PROFILE.indexOf("\n  }\n", PROFILE.indexOf("Widget _buildAdvertiseGroup() {")));
    expect(advertise).toContain(`title: '${ME_GROUP_LABEL.advertise}',`);
    expect(advertise).toContain(`title: '${ADVERTISE_SECTION.title}',`);
    expect(advertise).toContain(`value: '${ADVERTISE_SECTION.body}',`);
    expect(advertise).toContain("onTap: _openPublishAd,");
    expect(ADVERTISE_SECTION.href).toBe("/me/ads/new");
  });
});

describe("the rail lists places, not the ask, for whom the app draws them (the lead's decision, 19 Nov 2026)", () => {
  /** The rail's links in the order drawn, on a wide screen: the desktop rail's, up to the account's group. */
  async function rail(wasCustomer: boolean | null): Promise<string[]> {
    const { MeNav } = await import("@/components/me/MeNav");
    const html = renderToStaticMarkup(createElement(MeNav, { wasCustomer }));
    expect(html).not.toContain("/me/requests/new");
    expect(html).not.toContain("/me/ads/new");
    expect(html).toContain("نشاطي");
    expect(html).not.toContain(">أعلن<");
    const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    return links.slice(0, links.indexOf("/me/profile"));
  }

  it("a customer's «نشاطي»: «مشاريعي», the ads, the properties, the goods, the saved, the books; no «عروضي»", async () => {
    expect(await rail(true)).toEqual(["/me", "/me/requests", ...EVERYONE]);
  });

  it("a contractor's: «عروضي», then the same and «الطلبات المحفوظة» after «المفضلة»; no «مشاريعي»", async () => {
    expect(await rail(false)).toEqual(["/me", "/me/offers", ...CONTRACTOR_EVERYONE]);
  });

  it("a build that cannot say which the account is lists both roles' places, so neither is out of reach", async () => {
    expect(await rail(null)).toEqual(["/me", "/me/offers", "/me/requests", ...CONTRACTOR_EVERYONE]);
    expect(ME_SECTIONS.map((s) => s.href)).not.toContain(ASK_SECTION.href);
    expect(ME_SECTIONS.map((s) => s.href)).not.toContain(ADVERTISE_SECTION.href);
  });

  it("the phone's strip holds the same places as the rail, for the same account", async () => {
    const { MeNav } = await import("@/components/me/MeNav");
    for (const wasCustomer of [true, false, null]) {
      const html = renderToStaticMarkup(createElement(MeNav, { wasCustomer }));
      const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
      const half = links.length / 2;
      expect(links.slice(half), String(wasCustomer)).toEqual(links.slice(0, half));
    }
  });

  it("the hub hands the rail the role it read, and MeShell reads it only when no page did, as the app reads it", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app/me/page.tsx"), "utf8");
    expect(page).toContain("wasCustomer={hub.wasCustomer}");
    expect(page).toContain('wasCustomer: me.role === "customer",');
    const shell = readFileSync(join(__dirname, "..", "..", "components/me/MeShell.tsx"), "utf8");
    expect(shell).toContain("const customer = wasCustomer !== undefined ? wasCustomer : await railRole();");
    expect(shell).toContain('return account ? account.role === "customer" : null;');
    expect(shell).toContain("<MeNav wasCustomer={customer} />");
    expect(repo("mobile-app/lib/data/api/me_api.dart")).toContain("'wasCustomer': m['role'] == 'customer',");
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
    "عروضي": "عروضي",
    "أطلب تنفيذ خدمة أو مشروع": "أطلب تنفيذ خدمة أو مشروع",
    "مشاريعي": "مشاريعي",
    "إعلاناتي الممولة": "إعلاناتي",
    "عقاراتي": "عقاراتي",
    "عروضي في السوق": "عروضي في السوق",
    "دفاتر الأفكار": "دفاتر أفكاري",
    "الطلبات المحفوظة": "الطلبات المحفوظة",
  };

  it("the app's «نشاطي» is these rows, in this order (a row added there is a row the site owes)", () => {
    expect(appRows().map((r) => r.title)).toEqual([
      "عروضي", "أطلب تنفيذ خدمة أو مشروع", "مشاريعي", "إعلاناتي", "عقاراتي", "عروضي في السوق", "المفضلة",
      "الطلبات المحفوظة", "دفاتر أفكاري",
    ]);
  });

  it("each row is drawn for whom the app draws it: «عروضي» for a contractor, the ask and «مشاريعي» for a customer", () => {
    const when = new Map(appRows().map((r) => [r.title, r.when]));
    expect(when.get("عروضي")).toBe("!_isCustomer && !isGuestUser");
    expect(when.get("أطلب تنفيذ خدمة أو مشروع")).toBe("_isCustomer");
    expect(when.get("مشاريعي")).toBe("_isCustomer");
    expect(ME_SECTIONS.find((s) => s.href === "/me/offers")?.role).toBe("contractor");
    expect(ME_SECTIONS.find((s) => s.href === "/me/requests")?.role).toBe("customer");
    expect(ASK_SECTION.role).toBe("customer");
  });

  it("«الطلبات المحفوظة» is its own row for whom the app draws it: behind `seesProjectsBoard`, no customer's, and the hint word for word", () => {
    expect(PROFILE).toContain("if (!seesProjectsBoard(guest: isGuestUser, user: _user)) {\n              return const SizedBox.shrink();\n            }");
    expect(PROFILE).toContain("title: 'الطلبات المحفوظة',");
    expect(PROFILE).toContain("child: const SavedRequestsPage(),");
    const row = ME_SECTIONS.find((s) => s.href === SAVED_REQUESTS)!;
    expect([row.title, row.notForCustomers, row.role, row.group]).toEqual(["الطلبات المحفوظة", true, undefined, "listings"]);
    expect(PROFILE).toContain(`'${row.body}',`);
    // After «المفضلة» and before the books, as the app orders them.
    const hrefs = ME_SECTIONS.map((s) => s.href);
    expect(hrefs.indexOf(SAVED_REQUESTS)).toBe(hrefs.indexOf("/me/saved") + 1);
    expect(hrefs.indexOf("/me/ideabooks")).toBe(hrefs.indexOf(SAVED_REQUESTS) + 1);
    // A customer is never given it, on the hub or in the rail; a build that cannot say lists it, so it is never out of reach.
    expect(hubSections("listings", true).map((s) => s.href)).not.toContain(SAVED_REQUESTS);
    expect(railSections("listings", true).map((s) => s.href)).not.toContain(SAVED_REQUESTS);
    expect(railSections("listings", null).map((s) => s.href)).toContain(SAVED_REQUESTS);
    expect(railSections("listings", false).map((s) => s.href)).toContain(SAVED_REQUESTS);
  });

  it("a DECISION RECORD (round 17, round 2): the hub draws no row's count, so the app's `_hintAndCount` count is on neither of its two rows here", () => {
    // The app counts on exactly two rows: «الطلبات المحفوظة» (`savedProjectsCount`) and «دفاتر أفكاري» (its books and photos).
    const counted = [...PROFILE.matchAll(/title: '([^']+)',\s+value: _hintAndCount\(/g)].map((m) => m[1]);
    expect(counted).toEqual(["الطلبات المحفوظة", "دفاتر أفكاري"]);
    // The hub draws a row's hint and nothing after it, and reads no list of saved or books for any row: a count would be a NEW read
    // in the hub's server render (the lead: build it only if the hub already counts a row from a read it makes).
    const hub = repo("webapp/src/app/me/page.tsx");
    expect(hub).toContain("{s.body}");
    expect(hub).not.toMatch(/savedIds|ideabook|bookCount|photoCount|savedProjectsCount|·/);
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

  it("the first rows' order is the app's, for each role", () => {
    const rows = appRows().map((r) => r.title);
    const customer = rows.filter((t) => t !== "عروضي").slice(0, 5);
    const contractor = rows.filter((t) => !["أطلب تنفيذ خدمة أو مشروع", "مشاريعي"].includes(t)).slice(0, 4);
    expect(hubSections("listings", true).slice(0, 5).map((s) => TWIN[s.title])).toEqual(customer);
    expect(hubSections("listings", false).slice(0, 4).map((s) => TWIN[s.title])).toEqual(contractor);
  });

  it("CONTROL: the parse reads a changed hint as changed", () => {
    const app = new Map(appRows().map((r) => [r.title, r.hint]));
    expect(app.get("عقاراتي")).not.toBe("إعلاناتك العقارية وحالة مراجعتها");
    expect(app.get("المفضلة")).toBeNull();
    expect(app.get("عروضي")).toBe(MY_OFFERS_HINT);
  });
});
