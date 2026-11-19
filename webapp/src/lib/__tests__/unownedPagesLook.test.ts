// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The last pages no area owns, in the 2026 look (worker V5): a sponsored advert, the quote request's frame, a member's
// complaint, the verification page for a customer, the moderators' hub and the queues' pills, and the rule they rest on.
import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));
vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => h("img", { src, alt, className }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/client", () => ({ auth: {}, db: {}, storage: {}, firebaseApp: {} }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => ({}), adminAuth: () => ({}), adminStorage: () => ({}) }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: () => () => {}, getAuth: () => ({}) }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => null }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
const server = vi.hoisted(() => ({ value: null as unknown, me: null as unknown, adPosted: null as Date | null }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async () => ({ value: server.value }),
  currentMe: async () => server.me,
  currentAccount: async () => ({ id: "account" }),
}));
// A moderator on the new backend, and the queues' reads as the pages reach them.
vi.mock("@/lib/auth/adminGate", () => ({ adminGate: async () => ({ state: "api" }) }));
vi.mock("@/lib/data/queueCountsPostgres", () => ({
  queueCountsPostgres: async () => Object.fromEntries(
    ["reports", "verifications", "ads", "properties", "projects", "complaints", "listings"].map((k, i) => [k, { count: i * 3, more: k === "ads" }]),
  ),
}));
vi.mock("@/lib/data/complaintQueuePostgres", () => ({ complaintQueuePostgres: async () => ({ rows: [], next: null }) }));
vi.mock("@/lib/data/reportQueuePostgres", () => ({ reportQueuePostgres: async () => ({ rows: [], next: null }) }));
vi.mock("@/lib/data/adQueuePostgres", () => ({ adQueuePostgres: async () => [], AD_PAGE: 50 }));
vi.mock("@/lib/data/adSurfaces", () => ({
  loadAdPage: async () => ({ kind: "page", view: {
    canonicalPath: "/ads/a1", title: "عرض على الواجهات", details: "تفاصيل", kindLabel: "خدمات", postedAt: server.adPosted, price: "١٥٠ ر.س",
    place: "الرياض", trades: ["واجهات", "حجر"], images: ["https://files.mokawlon.com/a.webp", "https://files.mokawlon.com/b.webp", "https://files.mokawlon.com/c.webp"],
    contactPhone: "", publisher: { name: "مؤسسة", imageUrl: "https://files.mokawlon.com/m.webp", href: "/contractor/x" },
    reportKey: null, advertKey: "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a10",
  } }),
}));
// «إعلانك» asks in the browser and draws nothing on the server: here it draws what it was asked about, to be found.
vi.mock("@/components/marketplace/OwnAdvertBanner", () => ({
  OwnAdvertBanner: ({ owned, className }: { owned: unknown; className?: string }) => h("p", { "data-own-banner": JSON.stringify(owned), className }),
}));
// The /me rail reads the account's role while it draws, an async component a sync render cannot wait for: it is the
// chrome, not the page under test, so it stands in as its children, as unownedLook.test.ts does.
vi.mock("@/components/me/MeShell", async (original) => ({
  ...(await original<typeof import("@/components/me/MeShell")>()),
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
}));

import AdPage from "@/app/ads/[id]/page";
import RequestQuotePage from "@/app/request-quote/page";
import MyComplaintPage from "@/app/me/complaints/[id]/page";
import VerificationPage from "@/app/me/verification/page";
import AdminHub from "@/app/admin/page";
import ComplaintsAdmin from "@/app/admin/complaints/page";
import ReportsAdmin from "@/app/admin/reports/page";
import AdsAdmin from "@/app/admin/ads/page";
import { caseFacts } from "@/lib/models/myComplaintCase";

type Node = { tag: string; cls: string[]; attrs: string; parent: Node | null };
const VOID = new Set(["img", "input", "br", "hr", "meta", "link", "source"]);
/** Every element of server markup with its classes, its attributes and its parent (React's markup is well formed). */
function elements(html: string): Node[] {
  const all: Node[] = [];
  const stack: Node[] = [];
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [, close, tag, attrs, self] = m;
    if (close) { stack.pop(); continue; }
    const node = { tag, attrs, cls: (/\bclass="([^"]*)"/.exec(attrs)?.[1] ?? "").split(/\s+/).filter(Boolean), parent: stack.at(-1) ?? null };
    all.push(node);
    if (!self && !VOID.has(tag)) stack.push(node);
  }
  return all;
}
const REVEALS = ["in-view", "in-view-scale", "in-view-late", "in-view-fade", "rise-in"];
const revealed = (n: Node) => n.cls.some((c) => REVEALS.includes(c)) || (n.parent?.cls.some((c) => c === "reveal-stagger" || c === "stagger-in") ?? false);
const moved = (n: Node) => n.cls.includes("lift") || n.cls.some((c) => /^(motion-safe:)?hover:-?translate/.test(c));
const BLUR = (c: string) => c === "glass" || c === "glass-deep" || c.startsWith("backdrop-blur");
const blurAbove = (n: Node) => { const out: string[] = []; for (let p = n.parent; p; p = p.parent) out.push(...p.cls.filter(BLUR)); return out; };
const draw = async (page: Promise<unknown>) => renderToStaticMarkup((await page) as never);
const NO = { searchParams: Promise.resolve({}), params: Promise.resolve({ id: "a1" }) };
const CASE = { caseNumber: "MK-2026-000123", statusLabel: "قيد المعالجة", registeredAt: "2026-11-10T09:30:00Z", dueAt: "2026-11-24T09:30:00Z", closedAt: null, role: "complainant" };

async function pages() {
  server.me = null;
  const quote = await draw(RequestQuotePage(NO as never));
  server.value = CASE;
  const complaint = await draw(MyComplaintPage(NO as never));
  server.me = { me: { role: "customer", verificationStatus: null } };
  const verification = await draw(VerificationPage());
  return { ad: await draw(AdPage(NO as never)), quote, complaint, verification, hub: await draw(AdminHub()) };
}

describe("a reveal and a hover never move one element", () => {
  it("on the advert, the quote request, a member's complaint, the verification page and the moderators' hub", async () => {
    for (const [name, html] of Object.entries(await pages())) {
      const clash = elements(html).filter((n) => revealed(n) && moved(n)).map((n) => `${n.tag}.${n.cls.join(".")}`);
      expect(clash, name).toEqual([]);
    }
  });

  it("the hub's queues arrive as one wave, and each card lifts inside the item that arrives", async () => {
    const all = elements((await pages()).hub);
    const waves = all.filter((n) => n.cls.includes("stagger-in"));
    expect(waves.map((w) => [w.tag, all.filter((c) => c.parent === w).length])).toEqual([["ul", 7]]);
    for (const li of all.filter((n) => n.parent === waves[0])) expect(all.find((c) => c.parent === li)?.cls).toContain("lift");
  });
});

describe("the queues' pills", () => {
  it("every queue's row of halves is pills, and exactly one, the half shown, is marked current", async () => {
    const rows = {
      complaints: [await draw(ComplaintsAdmin(NO as never)), "عرض السجل", "المفتوحة"],
      reports: [await draw(ReportsAdmin(NO as never)), "حالة البلاغ", "بانتظار المراجعة"],
      ads: [await draw(AdsAdmin(NO as never)), "حالة المراجعة", "قيد المراجعة"],
    } as const;
    for (const [name, [html, label, shown]] of Object.entries(rows)) {
      const nav = new RegExp(`<nav aria-label="${label}"[^>]*>([\\s\\S]*?)</nav>`).exec(html)?.[1] ?? "";
      const links = [...nav.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)];
      expect(links.length, name).toBeGreaterThan(1);
      for (const [, attrs] of links) expect(/\bclass="pill"/.test(attrs), `${name}: ${attrs}`).toBe(true);
      expect(links.filter(([, attrs]) => attrs.includes('aria-current="page"')).map(([, , label]) => label), name).toEqual([shown]);
    }
  });

  it("a pill keeps its size when it becomes current: both carry the 1px border, the current one only clears its colour", () => {
    const css = readFileSync(join(__dirname, "..", "..", "app", "globals.css"), "utf8");
    const rule = (sel: string) => new RegExp(`\\n  ${sel.replace(/[.[\]"=]/g, (c) => `\\${c}`)} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    expect(rule(".pill")).toMatch(/\n\s*border: 1px solid var\(--color-line\);/);
    const current = rule('.pill[aria-current="page"]');
    expect(current).toMatch(/\n\s*border-color: transparent;/);
    expect(current).not.toMatch(/\n\s*(border|border-width|padding[\w-]*|font-size):/);
    expect(current).toMatch(/\n\s*color: #fff;/);
    // The pointer's green is for a pointer that can hover; a touch would leave it stuck on the pill last tapped.
    expect(css).toMatch(/@media \(hover: hover\) \{\n\s*\.pill:hover \{/);
  });
});

describe("the advert and the quote request", () => {
  it("the advert's side is one lit card that rises second, never glass: a blur would contain its report menus", async () => {
    const all = elements((await pages()).ad);
    const side = all.filter((n) => n.cls.includes("lg:sticky"));
    expect(side).toHaveLength(1);
    expect(side[0].cls).toEqual(expect.arrayContaining(["rise-in", "bg-card", "[--i:1]"]));
    expect(side[0].cls.filter(BLUR)).toEqual([]);
    expect(blurAbove(side[0])).toEqual([]);
    // The first photograph is the large one; the rest sit two to a row.
    const photos = all.filter((n) => n.tag === "li" && n.parent?.cls.includes("grid-cols-2"));
    expect(photos.map((li) => li.cls.includes("col-span-2"))).toEqual([true, false, false]);
  });

  it("on a phone the advert's title, price and «مراسلة» come before every photo; at lg the card sits beside the gallery", async () => {
    const html = (await pages()).ad;
    const all = elements(html);
    const side = all.find((n) => n.cls.includes("lg:sticky"))!;
    const gallery = all.find((n) => n.tag === "ul" && n.cls.includes("grid-cols-2"))!;
    // DOM order is reading order: grid-cols-1 below lg draws the children as they come.
    expect(side.parent?.cls).toContain("grid-cols-1");
    const at = (n: Node) => all.indexOf(n);
    for (const words of ["<h1", "١٥٠ ر.س", "مراسلة"]) {
      expect(html.indexOf(words), words).toBeGreaterThan(-1);
      expect(html.indexOf(words), words).toBeLessThan(html.indexOf("<ul class=\"grid grid-cols-2"));
    }
    expect(at(side)).toBeLessThan(at(gallery));
    // At lg the card takes the second column of the first row, the gallery's column the first.
    expect(side.cls).toEqual(expect.arrayContaining(["lg:col-start-2", "lg:row-start-1"]));
    expect(gallery.parent?.cls).toEqual(expect.arrayContaining(["lg:col-start-1", "lg:row-start-1"]));
  });

  it("«إعلانك» to its publisher: asked by the advert's id, first under the breadcrumbs, before the card and the photos", async () => {
    const html = (await pages()).ad;
    const [, owned, cls] = /<p data-own-banner="([^"]*)" class="([^"]*)"/.exec(html) ?? [];
    expect(JSON.parse((owned ?? "null").replace(/&quot;/g, '"'))).toEqual({ adId: "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a10" });
    expect(cls).toBe("mt-6");
    expect(html.split("data-own-banner")).toHaveLength(2);
    const at = html.indexOf("data-own-banner");
    expect(html.indexOf('<nav aria-label="مسار التنقل"')).toBeLessThan(at);
    expect(at).toBeLessThan(html.indexOf("lg:sticky"));
    expect(at).toBeLessThan(html.indexOf('<ul class="grid grid-cols-2'));
    // sponsored_ad_page.dart draws it first on the page, to the publisher only, by the row or by the server's word.
    const dart = readFileSync(join(__dirname, "../../../../mobile-app/lib/ui/pages/sponsored_ad_page.dart"), "utf8");
    expect(dart).toContain("if (_isMine || _mineOnServer) const OwnContentBanner.advert(),");
  });

  it("«ممول» and the advert's kind, and no time beside them: the app's advert page draws no age line", async () => {
    // Three days old, so the site's age words would read «منذ 3 أيام» if they were drawn.
    server.adPosted = new Date(Date.now() - 3 * 86_400_000);
    const html = (await pages()).ad;
    server.adPosted = null;
    const badges = html.slice(html.indexOf("ممول"), html.indexOf("<h1"));
    expect(badges).toContain("خدمات");
    expect(html).not.toContain("منذ 3 أيام");
    expect(badges).not.toMatch(/منذ|اليوم|أمس/);
    // sponsored_ad_page.dart never calls advertAgeLine (the property and goods pages do).
    const pagesDir = join(__dirname, "../../../../mobile-app/lib/ui/pages");
    expect(readFileSync(join(pagesDir, "sponsored_ad_page.dart"), "utf8")).not.toContain("advertAgeLine(");
    expect(readFileSync(join(pagesDir, "listing_page.dart"), "utf8")).toContain("advertAgeLine(");
  });

  it("the quote form never sits under a blur, and the three steps beside it arrive as a wave", async () => {
    const all = elements((await pages()).quote);
    // The form's own frame arrives fourth; neither it nor anything above it is glass: a blur under a form costs every
    // keystroke a repaint on a mid-range phone, and would contain any overlay a step opens.
    const frame = all.filter((n) => n.cls.includes("[--i:3]"));
    expect(frame).toHaveLength(1);
    expect([...frame[0].cls.filter(BLUR), ...blurAbove(frame[0])]).toEqual([]);
    const wave = all.filter((n) => n.cls.includes("reveal-stagger"));
    expect(wave.map((w) => [w.tag, all.filter((c) => c.parent === w).length])).toEqual([["ol", 3]]);
  });
});

describe("a member's pages", () => {
  it("a complaint's facts arrive as a wave of tiles, one for each fact", async () => {
    const all = elements((await pages()).complaint);
    const dl = all.filter((n) => n.tag === "dl");
    expect(dl).toHaveLength(1);
    expect(dl[0].cls).toContain("stagger-in");
    const tiles = all.filter((n) => n.parent === dl[0]);
    expect(tiles).toHaveLength(caseFacts(CASE as never).length);
    for (const t of tiles) expect(t.cls).toEqual(expect.arrayContaining(["rounded-2xl", "bg-card"]));
  });

  it("a customer on the verification page meets the site's empty state, not a bare card", async () => {
    const html = (await pages()).verification;
    expect(html).toContain("التوثيق متاح للمقاولين فقط");
    expect(elements(html).some((n) => n.cls.includes("in-view-scale") && n.cls.includes("border-dashed"))).toBe(true);
  });
});
