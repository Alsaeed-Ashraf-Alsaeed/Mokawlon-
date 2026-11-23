// منصة مقاولون — the top of a customer's three project pages (/me/requests/[date], …/offers, …/accepted): each begins
// with a link back, and in a right-to-left page back points right, «→» (the site's BackArrow, arrow_forward); the
// project page's link is named by the title of the page it opens, «مشاريعي»; and the offers pages carry no lede, whose
// whole description printed the project a second time above the link that already names it (the app's two pages have
// their title alone). V7's look pass, 19 Nov 2026.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
const stood = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/myProjectOffers", () => ({ readMyProject: async () => stood.found }));
// The pages ask where a missed id went only on a miss (the review's S1; oldIdFollowed.test.ts): these pages are drawn for a project that is read.
vi.mock("@/lib/data/missedProject", () => ({ missedProjectOf: async () => null }));

import MyRequestPage from "@/app/me/requests/[date]/page";
import ProjectOffersPage from "@/app/me/requests/[date]/offers/page";
import AcceptedOfferPage from "@/app/me/requests/[date]/accepted/page";
import { MeShell } from "@/components/me/MeShell";
import { OffersList } from "@/components/me/OffersList";
import { AppLink } from "@/components/nav/AppLink";
import { HeroWords } from "@/components/project/ProjectSections";
import { ProjectGallery } from "@/components/project/ProjectGallery";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MY_PROJECTS_TITLE } from "@/lib/models/myProject";
import { projectLabelOf } from "@/lib/models/chatOpen";
import { OFFERS_PAGE } from "@/lib/models/projectOffers";

const P = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a61";
const DETAILS = "ترميم حمامين في شقة مسكونة مع تغيير البلاط والأدوات الصحية كاملة في حي الملقا";
const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");
const dart = (p: string) => readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/pages", p), "utf8");
const model = readFileSync(join(SRC, "..", "..", "mobile-app/lib/data/models/asked_service_model.dart"), "utf8");

const found = () => ({
  phone: "", next: null, approved: null, offers: [], total: 0, budget: { budgetMin: 10000, budgetMax: 20000 }, hasTrades: true,
  picture: "", district: "الملقا",
  request: {
    id: P, serviceDetails: DETAILS, location: "الرياض", date: new Date(Date.now() - 86_400_000).toISOString(),
    isOpen: true, status: "open", applicationsCount: 0, views: 3, services: ["سباك"], isUrgent: false, reviewNote: "",
    publicPath: "/requests/sabaka-riyadh", cancelled: false, readiness: null,
  },
  mine: {
    sitePhotos: [], inspirationPhotos: [], budgetMin: 10000, budgetMax: 20000, contractScope: "supplyAndInstall",
    projectTypeKey: null, specs: {},
  },
});

type El = { type: unknown; props: Record<string, unknown> };
function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) walk(n, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  out.push(node as El);
  walk((node as El).props.children, out);
  return out;
}
const text = (node: unknown): string =>
  typeof node === "string" || typeof node === "number" ? String(node)
    : Array.isArray(node) ? node.map(text).join("")
      : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";

const date = { params: Promise.resolve({ date: P }) };
const PAGES: Array<[string, () => Promise<unknown>, string]> = [
  // the page, how it is drawn, and where its link back goes
  ["/me/requests/[date]", () => MyRequestPage(date), "/me/requests"],
  ["…/offers", () => ProjectOffersPage({ ...date, searchParams: Promise.resolve({}) }), `/me/requests/${P}`],
  ["…/accepted", () => AcceptedOfferPage(date), `/me/requests/${P}`],
];
const backLink = (els: El[], href: string) => {
  const links = els.filter((e) => e.type === AppLink && e.props.href === href);
  expect(links, href).toHaveLength(1);
  return text(links[0].props.children).trim();
};

beforeEach(() => { stood.found = found(); });

describe("the top of a customer's project pages", () => {
  it("each link back points back in a right-to-left page: «→», never «←»", async () => {
    for (const [name, draw, href] of PAGES) {
      const words = backLink(walk(await draw()), href);
      expect(words.startsWith("→ "), `${name}: ${words}`).toBe(true);
      expect(words, name).not.toContain("←");
    }
  });

  it("the project page's link is named by the page it opens: «مشاريعي», the list's own title, never «طلباتي»", async () => {
    expect(MY_PROJECTS_TITLE).toBe("مشاريعي");
    expect(dart("my_requests_page.dart")).toContain(`title: widget.onlyMine ? '${MY_PROJECTS_TITLE}' : 'المشاريع المعروضة',`);
    expect(site("app/me/requests/page.tsx")).toContain("<MeShell title={MY_PROJECTS_TITLE}>");
    const words = backLink(walk(await MyRequestPage(date)), "/me/requests");
    expect(words).toBe(`→ ${MY_PROJECTS_TITLE}`);
    expect(words).not.toContain("طلباتي");
  });

  it("the offers pages name the project once, in the link back: no lede repeating the description", async () => {
    for (const [name, draw, href] of PAGES.slice(1)) {
      const els = walk(await draw());
      const shell = els.filter((e) => e.type === MeShell);
      expect(shell, name).toHaveLength(1);
      expect(shell[0].props.lede, name).toBeUndefined();
      expect(backLink(els, href), name).toBe(`→ ${projectLabelOf(DETAILS)}`);
      // and the description is nowhere else at the top either
      expect(JSON.stringify(shell[0].props, (k, v) => (k === "children" ? undefined : v)), name).not.toContain(DETAILS);
    }
  });

  it("«العرض المقبول» hands the hired card the project's budget, so it says its verdict as the app's `_hiredView` does", async () => {
    const list = walk(await AcceptedOfferPage(date)).filter((e) => e.type === OffersList);
    expect(list).toHaveLength(1);
    expect(list[0].props.hiredOnly).toBe(true);
    expect(list[0].props.budget).toEqual({ budgetMin: 10000, budgetMax: 20000 });
  });

  it("«العرض المقبول»'s «عرض كل العروض على هذا المشروع» answers a 44px finger: its 20px line's hit area runs 12px above and below it", async () => {
    const all = walk(await AcceptedOfferPage(date)).filter((e) => e.type === AppLink && e.props.href === `/me/requests/${P}/offers`);
    expect(all).toHaveLength(1);
    expect(text(all[0].props.children).trim()).toBe(OFFERS_PAGE.allOffersButton);
    const classes = String(all[0].props.className).split(/\s+/);
    for (const c of ["relative", "before:absolute", "before:inset-x-0", "before:-inset-y-3", "before:content-['']"]) expect(classes, c).toContain(c);
  });

  it("the status written on the photo is the app's `statusLabel`, state by state: «مفتوح», never «مفتوح للعروض»", async () => {
    const labels = [...model.matchAll(/case AskedServiceStatus\.(\w+):\s*return '([^']+)';/g)].map((m) => [m[1], m[2]] as const);
    expect(labels.map(([k]) => k).sort()).toEqual(["closed", "completed", "inProgress", "open", "pending", "rejected"]);
    expect(model).toContain("String get statusLabel => isCancelled ? kCancelledProjectLabel : status.label;");
    expect(model).toContain("const String kCancelledProjectLabel = 'ملغي';");
    const onPhoto = async (status: string, cancelled = false) => {
      const f = found();
      stood.found = { ...f, request: { ...f.request, status, isOpen: status === "open", cancelled } };
      const hero = walk(await MyRequestPage(date)).filter((e) => e.type === HeroWords);
      expect(hero, status).toHaveLength(1);
      return text(hero[0].props.status);
    };
    for (const [status, label] of labels) expect(await onPhoto(status), status).toBe(label);
    expect(await onPhoto("inProgress", true)).toBe("ملغي");
  });

  it("the project page's top row is the way back and the public page alone: the status, the place and the views are said once, on the photo and under the publisher", async () => {
    const tree = await MyRequestPage(date);
    const said = text(tree);
    expect(said).toContain(`→ ${MY_PROJECTS_TITLE}`);
    expect(said).toContain("الصفحة العامة");
    expect(said).not.toContain("مشاهدة");
    expect(said.includes("مفتوح"), said).toBe(false);
    expect(text(walk(tree).filter((e) => e.type === HeroWords)[0].props.status)).toBe("مفتوح");
  });

  it("the photo's counter sits at the page's end corner, clear of the price at the start: only its number reads left to right", () => {
    const html = renderToStaticMarkup(createElement(ProjectGallery, { photos: ["/a.webp", "/b.webp", "/c.webp"], alt: "ترميم", children: null }));
    const counter = html.match(/<span data-photo-count="true"([^>]*)>(.*?)<\/span>/);
    expect(counter, html.slice(html.indexOf("photo-count") - 30, html.indexOf("photo-count") + 330)).not.toBeNull();
    expect(counter![1]).toContain("end-4");
    expect(counter![1]).not.toContain("dir=");
    expect(counter![2]).toMatch(/^<bdi dir="ltr">[^<]+<\/bdi>$/);
  });
});
