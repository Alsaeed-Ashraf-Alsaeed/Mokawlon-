// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What an advert's page shows its owner, as sponsored_ad_page.dart shows it, on both of the site's ways onto it: their own
// page of an advert off the board, drawn by the server from the one read that drew the page (`ownAdDetail`), and a live
// advert's cached page, where every owner piece is drawn in the browser on the one owner-only read they all share.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// React's hooks stood in, as the site's component tests do: each drawing names its slots (`ns`), the sign-in mark is
// `marked`, and the effects of a first drawing are kept to be run in one go, as one commit runs them.
const hooks = vi.hoisted(() => ({
  marked: false, slots: new Map<string, unknown>(), ns: "", i: 0, collect: true, effects: [] as (() => unknown)[],
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: () => hooks.marked,
  useState: (initial: unknown) => {
    const k = `${hooks.ns}:${hooks.i++}`;
    if (!hooks.slots.has(k)) hooks.slots.set(k, typeof initial === "function" ? (initial as () => unknown)() : initial);
    return [hooks.slots.get(k), (v: unknown) => {
      hooks.slots.set(k, typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.slots.get(k)) : v);
    }];
  },
  useEffect: (effect: () => unknown) => { if (hooks.collect) hooks.effects.push(effect); },
}));
// The door itself is the real one (`askIfMine`, which shares a read in flight); only the request under it is counted.
const api = vi.hoisted(() => ({ asked: [] as string[], answer: null as unknown }));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<object>()),
  apiRequest: (method: string, path: string) => {
    api.asked.push(`${method} ${path}`);
    return new Promise((done) => setTimeout(() => done(api.answer), 0));
  },
}));
// The tab: visible, its «back into view» listeners kept so a return can be played.
const tab = vi.hoisted(() => ({ listeners: [] as (() => void)[] }));
(globalThis as { document?: unknown }).document = {
  visibilityState: "visible",
  cookie: "",
  addEventListener: (type: string, l: () => void) => { if (type === "visibilitychange") tab.listeners.push(l); },
  removeEventListener: (type: string, l: () => void) => { tab.listeners = tab.listeners.filter((x) => x !== l); },
};

import { AdViewsFact, LiveAdOwnerLine, LiveAdViews, OwnAdBanner } from "@/components/AdOwnerLine";
import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { OwnAdvertBanner } from "@/components/marketplace/OwnAdvertBanner";
import { viewsLabel } from "@/components/me/ViewsChip";
import { ownAdDetail, viewsOfRead } from "@/lib/models/adDetail";
import type { MyAd } from "../../../../backend/core/src/ad-write.ts";

const AD_ID = "01890a5d-ac96-774b-bcce-b302099e0002";
/** The owner-only read's 200 (core's MyAd, as GET /me/ads/:id sends it) for a live advert. */
const LIVE = { id: AD_ID, status: "approved", reviewNote: "", isActive: true, expiresAt: null, views: 4, title: "خصم على العزل" };
const mine = (over: Record<string, unknown> = {}) => ({ ok: true, status: 200, data: { ...LIVE, ...over } }) as never;
const THEIRS = { ok: false, status: 404, error: { code: "not_found" } } as never;
const myAd = (over: Partial<MyAd> = {}): MyAd => ({
  id: AD_ID, slug: "khasm-azl-k2p9", title: "خصم على العزل", details: "", kind: "offering", priceText: "", price: null,
  status: "pending", reviewNote: "", isActive: true, ownerVisible: true, cityId: null, tradeIds: [], photos: [], views: 0,
  postedAt: "2026-11-01T09:00:00.000Z", expiresAt: null, contactPhone: null, takenDown: false, ...over,
});
const NAMES = { trades: [], place: null };

const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };
function fresh(marked: boolean, answer: unknown) {
  Object.assign(hooks, { marked, slots: new Map(), effects: [], collect: true });
  Object.assign(api, { answer, asked: [] });
  tab.listeners = [];
}
function draw(ns: string, el: () => ReactElement): string {
  hooks.ns = ns;
  hooks.i = 0;
  return renderToStaticMarkup(el());
}
/** Drawn, its effects run, the answer heard, and drawn again. */
async function drawn(ns: string, el: () => ReactElement): Promise<string> {
  hooks.collect = true;
  draw(ns, el);
  hooks.collect = false;
  for (const effect of hooks.effects.splice(0)) effect();
  await settle();
  return draw(ns, el);
}

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const APP_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/sponsored_ad_page.dart"), "utf8");
const BANNER_DART = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/own_content_banner.dart"), "utf8");
const PAGE = readFileSync(join(SRC, "app/ads/[id]/page.tsx"), "utf8");
const B_BANNER = readFileSync(join(SRC, "components/marketplace/OwnAdvertBanner.tsx"), "utf8");

describe("«إعلانك» on the owner's own page", () => {
  it("is the app's banner: first on the page, to its publisher by the row or by the server's word", () => {
    expect(APP_PAGE).toContain("if (_isMine || _mineOnServer) const OwnContentBanner.advert(),");
    const body = APP_PAGE.slice(APP_PAGE.indexOf("body: ListView("));
    expect(body.indexOf("const OwnContentBanner.advert()")).toBeLessThan(body.indexOf("_disclosure()"));
  });

  it("the server draws it from the page's own read, under the breadcrumbs, beside the live page's asked one", () => {
    const crumbs = PAGE.indexOf("<Breadcrumbs");
    const live = PAGE.indexOf(`<OwnAdvertBanner owned={{ adId: ad.advertKey }} className="mt-6" />`);
    const own = PAGE.indexOf(`{ad.ownerLine && <OwnAdBanner className="mt-6" />}`);
    const grid = PAGE.indexOf(`<div className="mt-7 grid`);
    expect(crumbs).toBeGreaterThan(-1);
    expect(live).toBeGreaterThan(crumbs);
    expect(own).toBeGreaterThan(live);
    expect(grid).toBeGreaterThan(own);
  });

  it("in the app's words and the live banner's box, asking nothing", () => {
    const words = BANNER_DART.match(/const String kOwnAdvertBanner = '([^']+)';/)?.[1];
    expect(words).toBe("إعلانك");
    const html = renderToStaticMarkup(createElement(OwnAdBanner, { className: "mt-6" }));
    expect(html).toMatch(/^<p data-own-advert="true" class="[^"]* mt-6"><svg aria-hidden="true"[\s\S]*<\/svg>إعلانك<\/p>$/);
    // Box for box: the class list B's asked banner draws, with only the caller's class after it.
    const theirs = /data-own-advert\s+className=\{`([^`$]+)\$\{className\}`\}/.exec(B_BANNER)?.[1];
    expect(theirs, "OwnAdvertBanner's box").toBeDefined();
    expect(html).toContain(`class="${theirs}mt-6"`);
  });
});

describe("«N مشاهدة» for the advert's owner", () => {
  it("is the app's chip: first among the facts, for its owner, once somebody has opened it", () => {
    const facts = APP_PAGE.slice(APP_PAGE.indexOf("Widget _facts() {"), APP_PAGE.indexOf("Widget _trades() {"));
    expect(facts).toMatch(/children: <Widget>\[\s*if \(_isMine && ad\.views > 0\)\s*AppChip\(label: '\$\{ad\.views\} مشاهدة'/);
    expect(viewsLabel(4)).toBe("4 مشاهدة");
  });

  it("the owner's own page carries MyAd.views, from the read that drew it", () => {
    expect(ownAdDetail(myAd({ views: 7 }), NAMES).ownerViews).toBe(7);
    expect(ownAdDetail(myAd(), NAMES).ownerViews).toBe(0);
  });

  it("a live page reads it from the owner's 200 alone: anything else is none", () => {
    expect(viewsOfRead(mine())).toBe(4);
    expect(viewsOfRead(mine({ views: 0 }))).toBe(0);
    expect(viewsOfRead(mine({ views: "4" }))).toBe(0);
    expect(viewsOfRead(mine({ views: Number.NaN }))).toBe(0);
    expect(viewsOfRead(THEIRS)).toBe(0);
    expect(viewsOfRead({ ok: true, status: 202, data: LIVE } as never)).toBe(0);
    expect(viewsOfRead({ ok: true, status: 200, data: null } as never)).toBe(0);
  });

  it("drawn as ViewsChip on the facts' line, and nothing for none", () => {
    const html = renderToStaticMarkup(createElement(AdViewsFact, { views: 4 }));
    expect(html).toMatch(/^<span data-owner-views="" class="inline-flex self-center "><span data-views=""/);
    expect(html).toContain("4 مشاهدة");
    expect(renderToStaticMarkup(createElement(AdViewsFact, { views: 0 }))).toBe("");
  });

  it("the page puts it first in the facts' row, before the price: the own page's from its read, a live one's asked", () => {
    const row = PAGE.indexOf(`<div className="mt-4 flex flex-wrap items-baseline`);
    const own = PAGE.indexOf(`{ad.ownerViews !== undefined && <AdViewsFact views={ad.ownerViews} />}`);
    const live = PAGE.indexOf(`{signInFrom(process.env) === "api" && ad.advertKey && <LiveAdViews adId={ad.advertKey} />}`);
    const price = PAGE.indexOf("{ad.price && (");
    expect(row).toBeGreaterThan(-1);
    expect(own).toBeGreaterThan(row);
    expect(live).toBeGreaterThan(own);
    expect(price).toBeGreaterThan(live);
  });

  it("a live page: a guest is asked nothing; the owner's 200 draws the count, rising in; a stranger or none yet, nothing", async () => {
    const views = () => createElement(LiveAdViews, { adId: AD_ID });
    fresh(false, mine());
    expect(await drawn("views", views)).toBe("");
    expect(api.asked).toEqual([]);
    fresh(true, mine());
    const html = await drawn("views", views);
    expect(api.asked).toEqual([`GET /me/ads/${AD_ID}`]);
    expect(html).toContain('class="inline-flex self-center rise-in"');
    expect(html).toContain("4 مشاهدة");
    fresh(true, THEIRS);
    expect(await drawn("views", views)).toBe("");
    fresh(true, mine({ views: 0 }));
    expect(await drawn("views", views)).toBe("");
  });
});

describe("one read serves every owner piece of a live page", () => {
  it("asked together they share one owner-only read, and one again on each return to the tab", async () => {
    fresh(true, mine());
    const pieces: [string, () => ReactElement][] = [
      ["banner", () => createElement(OwnAdvertBanner, { owned: { adId: AD_ID } })],
      ["chat", () => createElement(HiddenFromOwner, { owned: { adId: AD_ID }, children: "مراسلة" })],
      ["views", () => createElement(LiveAdViews, { adId: AD_ID })],
      ["line", () => createElement(LiveAdOwnerLine, { adId: AD_ID })],
      ["report", () => createElement(HiddenFromOwner, { owned: { adId: AD_ID }, children: "إبلاغ" })],
    ];
    for (const [ns, el] of pieces) draw(ns, el);
    hooks.collect = false;
    for (const effect of hooks.effects.splice(0)) effect();
    expect(api.asked).toEqual([`GET /me/ads/${AD_ID}`]);
    await settle();
    const html = Object.fromEntries(pieces.map(([ns, el]) => [ns, draw(ns, el)]));
    expect(html.banner).toContain("إعلانك");
    expect(html.chat).toBe("");
    expect(html.views).toContain("4 مشاهدة");
    expect(html.line).toContain("data-owner-line");
    expect(html.report).toBe("");
    // The tab comes back into view: each piece asks again, and they wait on one read again.
    api.asked = [];
    expect(tab.listeners).toHaveLength(pieces.length);
    for (const back of [...tab.listeners]) back();
    expect(api.asked).toEqual([`GET /me/ads/${AD_ID}`]);
    await settle();
  });
});
