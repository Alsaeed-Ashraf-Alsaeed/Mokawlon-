// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// THE PROPERTIES QUEUE'S QUESTION SURVIVES A TAB SWITCH (round 16 Q's review, S3; the lead's choice, B). The app keeps what «قيد المراجعة»
// is narrowed to, and in what order, when its tabs switch: `_selectTab` leaves `_filter` alone, ignores a tap on the tab already open,
// and reads the queue again under the same filter on the way back. The site's tabs are links (a document load), so the question
// travels IN them: every tab's link, the open tab's included, and the history's own «أول القائمة» / «الصفحة التالية» carry the
// question's query (G13's own names), and the page reads it back out of its address whichever tab it draws. Held in three layers: the
// app's page (the pins read the Dart), the links (drawn), and the page's own walk (pending, then history, then pending again).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QueueHistory, QueueTabs } from "@/components/admin/QueueHistory";
import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { QUEUE_TABS, queueHref, type QueueTab } from "@/lib/models/queueHistory";
import { filterQuery, queueFilter, queueFilterHref, queueFilterOfParams, type PropertyQueueFilter } from "@/lib/models/propertyQueueFilter";

// The Firebase halves the pages still import initialise the client on import; nothing here reaches it.
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));
// The history list is drawn here with no rows: its reads-again island is the router's, and stands aside.
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function Island() { return null; } }));

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_queue_api_page.dart"), "utf8");
const WEB = (p: string) => readFileSync(join(ROOT, "webapp/src", p), "utf8");

/** A Dart member, from its first line to the line that closes it at the class's own indent. */
function dartMember(head: string): string {
  const at = DART.indexOf(head);
  expect(at, head).toBeGreaterThan(-1);
  const end = DART.indexOf("\n  }\n", at);
  return DART.slice(at, end === -1 ? undefined : end);
}

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}

describe("THE APP: what its tab switch keeps", () => {
  it("a tap on the open tab does nothing; any other tab is set, and only «قيد المراجعة» reads again; the filter and the search box are not touched", () => {
    const select = dartMember("void _selectTab(QueueTab t) {");
    expect(select).toContain("if (t == _tab) return;");
    expect(select).toContain("setState(() => _tab = t);");
    expect(select).toContain("if (t == QueueTab.pending) _load();");
    // The question is the page's own state, and the switch never names it: not the filter, not the box's text.
    expect(select).not.toContain("_filter");
    expect(select).not.toContain("_search");
    expect(DART).toContain("QueueTabBar(selected: _tab, onSelected: _selectTab, tabs: QueueTab.withDeal),");
  });

  it("the filter is changed in one place only (a question put), and the read after the way back asks it", () => {
    expect(DART).toContain("PropertyQueueFilter _filter = const PropertyQueueFilter();");
    expect(DART).toContain("setState(() => _filter = next);");
    // The field's own line and `_ask`'s are the only two assignments: a reset anywhere else (a tab, a leaving) would be a third.
    expect(DART.match(/\b_filter = /g)).toHaveLength(2);
    expect(DART).toContain("final PropertyQueuePage<Property> page = await _queue.search(_filter);");
    // The history list is its own widget, keyed by the tab, and takes no part of the question.
    const history = DART.slice(DART.indexOf("Widget _history() => QueueHistoryList<Property>("), DART.indexOf("@override\n  Widget build(BuildContext context)"));
    expect(history.length).toBeGreaterThan(300);
    expect(history).not.toContain("_filter");
    expect(history).toContain("key: ValueKey<QueueTab>(_tab),");
  });

  it("the site's page reads the question out of its address on the history branch too, and no tab link is built without it", () => {
    const page = WEB("app/admin/properties/page.tsx");
    expect(page).toContain("const asks = queueFilterOfParams(narrowing);");
    expect(page).toContain("const question = asks.refused ? {} : filterQuery(asks.filter);");
    expect(page.match(/<QueueTabs [^>]*question=\{question\} \/>/g)).toHaveLength(2);
    expect(page).toContain("paged={after !== null && !page.stale} question={question} current={here} viewGone={viewing !== null} />");
    // The way back from an advert's view carries it too (round 18, batch T): the page's own list, the question and the cursor it was read under.
    expect(page).toContain('back={queueHref("property", tab, here, question)}');
  });
});

describe("queueHref carries the question", () => {
  it("none: the addresses are what they were", () => {
    expect(queueHref("property", "pending")).toBe("/admin/properties");
    expect(queueHref("property", "published", null, {})).toBe("/admin/properties?tab=published");
    expect(queueHref("ad", "all", "a b")).toBe("/admin/ads?tab=all&cursor=a+b");
  });

  it("a question rides on every tab, in the order the page writes it, between the tab and the cursor; «قيد المراجعة» is the page's own address", () => {
    const f = queueFilter({ q: "فيلا", cityId: 7, sort: "newest" });
    const question = filterQuery(f);
    expect(queueHref("property", "pending", null, question)).toBe(queueFilterHref(f));
    expect(queueHref("property", "published", null, question)).toBe(`/admin/properties?tab=published&q=${encodeURIComponent("فيلا")}&cityId=7&sort=newest`);
    expect(queueHref("property", "rejected", "C 1", question)).toBe(`/admin/properties?tab=rejected&q=${encodeURIComponent("فيلا")}&cityId=7&sort=newest&cursor=C+1`);
  });

  it("the address's own names (`tab`, `cursor`) are never taken from the question", () => {
    expect(queueHref("property", "published", "C1", { tab: "all", cursor: "X", licence: "valid" })).toBe("/admin/properties?tab=published&licence=valid&cursor=C1");
    expect(queueHref("property", "pending", null, { tab: "all", cursor: "X" })).toBe("/admin/properties");
  });
});

/** Every `href` in a drawn node, in order, as the browser reads it. */
const hrefs = (html: string): string[] => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const tabLinks = (question?: Record<string, string>, active: QueueTab = "pending") =>
  hrefs(renderToStaticMarkup(createElement(QueueTabs, { kind: "property", active, question })));

describe("the tabs and the history's own links draw it", () => {
  const f = queueFilter({ q: "فيلا", licence: "lapsed", priceMax: 900000, sort: "priceAsc" });
  const question = filterQuery(f);

  it("each of the properties queue's five tabs carries the question, the open one too; without one the links are as they were", () => {
    for (const open of QUEUE_TABS.map((t) => t.key)) {
      const links = tabLinks(question, open);
      expect(links, `${open} open`).toEqual(QUEUE_TABS.map((t) => queueHref("property", t.key, null, question)));
      // The tab already open is a link with the question too: a tap on it asks the same question again, and clears nothing.
      expect(links[QUEUE_TABS.findIndex((t) => t.key === open)]).toContain(`licence=lapsed`);
    }
    expect(tabLinks()).toEqual(["/admin/properties?tab=all", "/admin/properties", "/admin/properties?tab=published", "/admin/properties?tab=completed", "/admin/properties?tab=rejected"]);
  });

  it("the history's «أول القائمة» and «الصفحة التالية» carry it, and the cursor stays the last name", () => {
    const html = renderToStaticMarkup(createElement(QueueHistory, { kind: "property", tab: "published", rows: [], next: "NEXT 1", paged: true, question }));
    expect(hrefs(html)).toEqual([queueHref("property", "published", null, question), queueHref("property", "published", "NEXT 1", question)]);
    expect(hrefs(html)[1].endsWith("&cursor=NEXT+1")).toBe(true);
    const bare = renderToStaticMarkup(createElement(QueueHistory, { kind: "property", tab: "published", rows: [], next: "NEXT 1", paged: true }));
    expect(hrefs(bare)).toEqual(["/admin/properties?tab=published", "/admin/properties?tab=published&cursor=NEXT+1"]);
  });
});

describe("THE PAGE: the question in its address is in every link it draws, on every tab", () => {
  const read: unknown[][] = [];
  const asked: unknown[][] = [];
  /** The components as the pages import them: a page imported after `vi.resetModules()` draws its own copies, so the tree is read by theirs. */
  let live: { QueueTabs: typeof QueueTabs; QueueHistory: typeof QueueHistory; PropertyQueueApi: typeof PropertyQueueApi };
  beforeEach(async () => {
    read.length = 0;
    asked.length = 0;
    vi.doMock("@/lib/auth/adminGate", () => ({ adminGate: async () => ({ state: "api" }) }));
    vi.doMock("@/lib/data/queueHistoryPostgres", () => ({
      queueHistoryPostgres: async (...a: unknown[]) => { asked.push(a); return { rows: [], next: "NEXT", stale: false, sheet: null }; },
    }));
    vi.doMock("@/lib/data/listingQueuePostgres", () => ({ listingQueuePostgres: async () => [], LISTING_PAGE: 50 }));
    vi.doMock("@/lib/data/propertyQueuePostgres", () => ({
      propertyQueuePostgres: async (...a: unknown[]) => { read.push(a); return { rows: [], total: 0, totalCapped: false }; }, PROPERTY_PAGE: 50,
    }));
    vi.doMock("@/lib/data/adQueuePostgres", () => ({ adQueuePostgres: async () => [], AD_PAGE: 50 }));
    vi.doMock("@/lib/data/projectQueuePostgres", () => ({ projectQueuePostgres: async () => [], PROJECT_PAGE: 50 }));
    vi.doMock("@/lib/data/listings", () => ({ listingsByStatus: async () => [] }));
    vi.doMock("@/lib/data/properties", () => ({ propertiesByStatus: async () => [], QUEUE_LIMIT: 100 }));
    vi.doMock("@/lib/data/ads", () => ({ adsByStatus: async () => [] }));
    vi.doMock("@/lib/data/requests", () => ({ projectsForReview: async () => [], REVIEW_QUEUE_LIMIT: 100 }));
    live = {
      ...(await import("@/components/admin/QueueHistory")),
      PropertyQueueApi: (await import("@/components/admin/PropertyQueueApi")).PropertyQueueApi,
    };
  });
  const MOCKED = ["@/lib/auth/adminGate", "@/lib/data/queueHistoryPostgres", "@/lib/data/listingQueuePostgres", "@/lib/data/propertyQueuePostgres",
    "@/lib/data/adQueuePostgres", "@/lib/data/projectQueuePostgres", "@/lib/data/listings", "@/lib/data/properties", "@/lib/data/ads", "@/lib/data/requests"];
  afterEach(() => { vi.resetModules(); for (const m of MOCKED) vi.doUnmock(m); });

  type Params = Record<string, string | string[] | undefined>;
  const render = async (dir: string, params: Params) =>
    (await import(`@/app/admin/${dir}/page`)).default({ searchParams: Promise.resolve(params) } as never);
  /** An address as the page receives it: its query as the names it carries. */
  const paramsOf = (href: string): Params => Object.fromEntries(new URL(href, "http://x").searchParams);
  const tabsOf = (tree: unknown) => all(tree, (e) => e.type === live.QueueTabs)[0]?.props as { kind: string; active: string; question?: Record<string, string> };
  const historyOf = (tree: unknown) => all(tree, (e) => e.type === live.QueueHistory)[0]?.props as { question?: Record<string, string>; next: string | null; paged: boolean } | undefined;
  /** The four links the tabs draw on `tree`, by tab. */
  const linksOf = (tree: unknown): Record<QueueTab, string> => {
    const links = hrefs(renderToStaticMarkup(createElement(QueueTabs, tabsOf(tree) as never)));
    return Object.fromEntries(QUEUE_TABS.map((t, i) => [t.key, links[i]])) as Record<QueueTab, string>;
  };

  const FILTERS: [string, PropertyQueueFilter][] = [
    ["the default", queueFilter()],
    ["a search and an order", queueFilter({ q: "فيلا", sort: "newest" })],
    ["a search with spaces, trimmed as it is sent", queueFilter({ q: "  فيلا  مع حديقة " })],
    ["a place, a licence, the photos, a price, a number of days, an order", queueFilter({
      cityId: 7, districtId: 70, licence: "lapsed", hasPhotos: false, hasDisputes: true, priceMin: 100000, priceMax: 2500000.5,
      areaMin: 80, waitingOverDays: 3, waitingUnderDays: 30, sort: "priceDesc",
    })],
    ["a region, an offer, a role", queueFilter({ regionId: 1, offerType: "للبيع", advertiserRole: "owner", propertyType: "فيلا" })],
  ];

  it.each(FILTERS)("«قيد المراجعة» with %s: the tabs and the question handed to its half are the question in the address", async (_name, f) => {
    const tree = await render("properties", paramsOf(queueFilterHref(f)));
    expect(read, "asked once, as the address says").toHaveLength(1);
    expect(tabsOf(tree)).toEqual({ kind: "property", active: "pending", question: filterQuery(queueFilterOfParams(paramsOf(queueFilterHref(f))).filter) });
    const links = linksOf(tree);
    // The open tab's own link is the page's own address: a tap on it asks the same question again.
    expect(links.pending).toBe(queueFilterHref(f));
    for (const t of QUEUE_TABS) expect(links[t.key], t.key).toBe(queueHref("property", t.key, null, tabsOf(tree).question));
    const half = all(tree, (e) => e.type === live.PropertyQueueApi)[0].props as { filter: PropertyQueueFilter };
    expect(half.filter).toEqual(queueFilterOfParams(paramsOf(queueFilterHref(f))).filter);
  });

  it.each(FILTERS)("a history tab with %s in its address: the tabs and its own links carry it, and the history is read without it", async (_name, f) => {
    const published = queueHref("property", "published", "C1", filterQuery(f));
    const tree = await render("properties", paramsOf(published));
    // The history read is asked its tab and its cursor and nothing of the question (G13 refuses a filter there).
    expect(asked).toEqual([["property", "published", "C1", null]]);
    expect(read).toEqual([]);
    expect(tabsOf(tree)).toEqual({ kind: "property", active: "published", question: filterQuery(f) });
    expect(historyOf(tree)!.question).toEqual(filterQuery(f));
    expect(linksOf(tree).pending).toBe(queueFilterHref(f));
  });

  it.each(FILTERS)("THE WAY BACK with %s: «قيد المراجعة» → each other tab → «قيد المراجعة» asks the same question, by the page's own links", async (_name, f) => {
    const start = queueFilterHref(f);
    const first = linksOf(await render("properties", paramsOf(start)));
    for (const away of ["all", "published", "completed", "rejected"] as const) {
      read.length = 0;
      const there = await render("properties", paramsOf(first[away]));
      // Paged on, and back to the first page, and the question is still the one that left.
      const next = (historyOf(there)!.next as string);
      expect(next).toBe("NEXT");
      const afterNext = linksOf(await render("properties", paramsOf(queueHref("property", away, next, tabsOf(there).question))));
      for (const links of [linksOf(there), afterNext]) {
        const back = await render("properties", paramsOf(links.pending));
        expect(links.pending, `${away} back`).toBe(start);
        expect(read, "the way back reads the queue again, under the question").toEqual([[queueFilterOfParams(paramsOf(start)).filter]]);
        expect(tabsOf(back).question).toEqual(filterQuery(f));
        read.length = 0;
      }
    }
  });

  describe("an address NOT built by `queueFilterHref` (a hand-written link, a bookmark, a tracking tag) carries the question it asks, canonical, and nothing else", () => {
    // Spaces round the search, the default order spelled out, a tracking tag, and a narrowing: none of it canonical.
    const HAND = "/admin/properties?q=%20%20%D9%81%D9%8A%D9%84%D8%A7%20%20&sort=oldest&utm_source=newsletter&licence=valid";
    const ASKED = { q: "فيلا", licence: "valid" };
    const CANONICAL = `/admin/properties?q=${encodeURIComponent("فيلا")}&licence=valid`;

    it("«قيد المراجعة»: the tabs carry the trimmed search and the narrowing, not the default order and not the tag; the open tab's link is the canonical address", async () => {
      const tree = await render("properties", paramsOf(HAND));
      expect(read).toEqual([[queueFilterOfParams(paramsOf(HAND)).filter]]);
      expect(tabsOf(tree)).toEqual({ kind: "property", active: "pending", question: ASKED });
      const links = linksOf(tree);
      expect(links.pending).toBe(CANONICAL);
      expect(links.published).toBe(`/admin/properties?tab=published&q=${encodeURIComponent("فيلا")}&licence=valid`);
      expect(JSON.stringify(links)).not.toContain("utm_source");
      expect(JSON.stringify(links)).not.toContain("sort=");
    });

    it("a history tab: its tabs and its own links carry the same question, and the way back is the canonical address", async () => {
      const tree = await render("properties", { ...paramsOf(HAND), tab: "published", cursor: "C1" });
      expect(asked).toEqual([["property", "published", "C1", null]]);
      expect(tabsOf(tree)).toEqual({ kind: "property", active: "published", question: ASKED });
      expect(historyOf(tree)!.question).toEqual(ASKED);
      expect(linksOf(tree).pending).toBe(CANONICAL);
    });

    it("the way back from a history tab opened by the hand-written link asks the question once, as the page's own address says it", async () => {
      const there = await render("properties", { ...paramsOf(HAND), tab: "rejected" });
      read.length = 0;
      await render("properties", paramsOf(linksOf(there).pending));
      expect(read).toEqual([[queueFilterOfParams(paramsOf(CANONICAL)).filter]]);
      expect((read[0][0] as { q: string }).q, "the search is asked as the canonical address says it").toBe("فيلا");
    });
  });

  it("an address G13 would refuse carries nothing into the tabs, on «قيد المراجعة» or on a history tab, and asks nothing", async () => {
    const refusedParams: Params = { q: "فيلا", sort: "Newest", priceMin: "9", priceMax: "1" };
    const pending = await render("properties", refusedParams);
    expect(tabsOf(pending).question).toEqual({});
    expect(read, "a refused question is not asked").toEqual([]);
    expect(linksOf(pending).pending).toBe("/admin/properties");
    const history = await render("properties", { ...refusedParams, tab: "rejected" });
    expect(tabsOf(history).question).toEqual({});
    expect(historyOf(history)!.question).toEqual({});
    expect(asked, "the history is read, without the question").toEqual([["property", "rejected", null, null]]);
  });

  it("the other three queues have no question: their tabs and history carry none", async () => {
    for (const [dir, kind] of [["listings", "listing"], ["ads", "ad"], ["projects", "request"]] as const) {
      // An address with names of the properties queue's: not theirs, and not carried.
      const history = await render(dir, { tab: "published", cursor: "C1", q: "فيلا", sort: "newest" });
      expect(tabsOf(history), dir).toEqual({ kind, active: "published" });
      expect(historyOf(history)!, dir).not.toHaveProperty("question");
      const pending = await render(dir, { q: "فيلا" });
      expect(tabsOf(pending), dir).toEqual({ kind, active: "pending" });
    }
  });
});
