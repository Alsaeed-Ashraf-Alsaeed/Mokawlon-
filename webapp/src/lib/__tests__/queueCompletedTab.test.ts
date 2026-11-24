// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «المكتملة», THE FIFTH TAB OF THE PROPERTIES' AND THE GOODS' QUEUES (round 17, batch A2; 0425, the owner, 12 Nov 2026: «the admin gets the
// closed or sold properties as published … add completed section»). The app's `QueueTab` has five tabs, in the order الكل، قيد المراجعة،
// المنشورة، المكتملة، المرفوضة; the two queues whose adverts have a deal (`QueueTab.withDeal`) draw all five, the sponsored adverts and the
// projects four (`withoutDeal`). An approved advert whose deal is done (a property `closed`, a good `sold`) is filed under «المكتملة» and no
// longer under «المنشورة», and its badge says so, wherever it is listed («الكل» too): «تم البيع / التأجير», «تم البيع». The rest of a
// row is every history row's: the advertiser's name, the badge, «عرض» and «إخفاء المحتوى» on an approved one, the reason on a rejected one.
// A done deal opens, as the app's does (round 18, batch T): the advert is drawn from the queue's own row, so the site's public page, which
// reads only the live views and holds no done deal, is not where «عرض» goes (queueTilesDrawn.test.ts, queueAdvertView.test.ts).
// Held in four layers: the app (the pins read the Dart), core (the pins read `queue-history.ts`), the site's model and its drawn tabs, and
// the four pages' walk.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QueueHistory, QueueTabs } from "@/components/admin/QueueHistory";
import {
  HISTORY_COPY, QUEUE_TABS, historyRow, queueHref, queueTab, queueTabsOf, statusBadge, type QueueKind, type QueueTab,
} from "@/lib/models/queueHistory";
import { filterQuery, queueFilter } from "@/lib/models/propertyQueueFilter";
import { NAMES, queuedListing, queuedProperty } from "./queueRows";

// The Firebase halves the pages still import initialise the client on import; nothing here reaches it.
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));
// The cards' links, the page's reads-again island and the person line's link are the router's; this draws rows, and says where they would be.
vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return { CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return { AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function Island() { return null; } }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
// A published row's hide is a client component with its own reads; this draws rows, and says where the hide would be.
vi.mock("@/components/ModeratorTakedown", async () => {
  const { createElement } = await import("react");
  return { ModeratorTakedown: function Takedown() { return createElement("i", { "data-takedown": "" }); } };
});

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const CORE = readFileSync(join(ROOT, "backend/core/src/queue-history.ts"), "utf8");
const TABS_DART = APP("data/api/queue_tabs.dart");
const HISTORY_DART = APP("ui/widgets/moderation/queue_history.dart");
const PAGES_DART = {
  property: APP("ui/pages/property_queue_api_page.dart"),
  listing: APP("ui/pages/listing_queue_api_page.dart"),
  ad: APP("ui/pages/ad_queue_api_page.dart"),
  request: APP("ui/pages/request_queue_api_page.dart"),
} as const;
const KINDS: QueueKind[] = ["property", "listing", "ad", "request"];
const DEAL_QUEUES: QueueKind[] = ["property", "listing"];

describe("THE APP: the tabs, who has the fifth, and what a done deal says", () => {
  const enumBody = TABS_DART.slice(TABS_DART.indexOf("enum QueueTab {"), TABS_DART.indexOf("const QueueTab(this.wire, this.label);"));
  const dartTabs = [...enumBody.matchAll(/^\s*(\w+)\('(\w+)', '([^']+)'\)[,;]/gm)].map((m) => ({ name: m[1], wire: m[2], label: m[3] }));

  it("`QueueTab` has five tabs, the fifth between «المنشورة» and «المرفوضة», and the site draws them in that order, word for word", () => {
    expect(dartTabs.map((t) => t.wire)).toEqual(["all", "pending", "published", "completed", "rejected"]);
    expect(dartTabs.every((t) => t.name === t.wire), "the wire word is the name").toBe(true);
    expect(dartTabs.find((t) => t.wire === "completed")!.label).toBe("المكتملة");
    expect(QUEUE_TABS.map((t) => [t.key, t.label])).toEqual(dartTabs.map((t) => [t.wire, t.label]));
  });

  it("the queues whose adverts have a deal draw every tab, the others four: the app's sets, and each queue's page picks its own", () => {
    expect(TABS_DART).toContain("static const List<QueueTab> withDeal = QueueTab.values;");
    const without = /static const List<QueueTab> withoutDeal = <QueueTab>\[([^\]]*)\];/.exec(TABS_DART)![1].split(",").map((s) => s.trim());
    expect(without).toEqual(["all", "pending", "published", "rejected"]);
    expect(HISTORY_DART).toContain("this.tabs = QueueTab.withoutDeal");
    // A tab bar built with its own set (the deal queues) or the default (the others).
    for (const kind of DEAL_QUEUES) expect(PAGES_DART[kind], kind).toContain("QueueTabBar(selected: _tab, onSelected: _selectTab, tabs: QueueTab.withDeal),");
    for (const kind of ["ad", "request"] as const) {
      expect(PAGES_DART[kind], kind).toContain("QueueTabBar(selected: _tab, onSelected: _selectTab),");
      expect(PAGES_DART[kind], kind).not.toContain("withDeal");
    }
    for (const kind of KINDS) expect(queueTabsOf(kind).map((t) => t.key), kind).toEqual(
      DEAL_QUEUES.includes(kind) ? dartTabs.map((t) => t.wire) : ["all", "pending", "published", "rejected"],
    );
  });

  it("a done deal says so instead of «منشور»: the app's own condition and words, one for a property and one for a good", () => {
    expect(PAGES_DART.property).toContain("p.status == PropertyStatus.approved && p.dealStatus == PropertyDealStatus.closed ? p.dealStatus.label : p.status.label,");
    expect(PAGES_DART.listing).toContain("l.status == ListingStatus.approved && l.dealStatus == ListingDealStatus.sold ? l.dealStatus.label : l.status.label,");
    expect(APP("data/models/property_model.dart")).toContain("case PropertyDealStatus.closed:\n        return 'تم البيع / التأجير';");
    expect(APP("data/models/listing_model.dart")).toContain("case ListingDealStatus.sold:\n        return 'تم البيع';");
    // The ads and the projects have no deal in their badge.
    expect(PAGES_DART.ad).not.toContain("dealStatus");
    expect(PAGES_DART.request).not.toContain("dealStatus");
  });

  it("a completed row is an approved row, as the app's `isPublished` says (the takedown and «عرض» stay: the advert opens from the row, see queueAdvertView.test.ts); the reason is a rejected row's", () => {
    const takedown = APP("ui/widgets/moderator_takedown.dart");
    expect(takedown).toContain("bool propertyIsLive(Property p) => p.status == PropertyStatus.approved;");
    expect(takedown).toContain("bool listingIsLive(Listing l) => l.status == ListingStatus.approved;");
    expect(PAGES_DART.property).toContain("isPublished: propertyIsLive,");
    expect(PAGES_DART.listing).toContain("isPublished: listingIsLive,");
    expect(HISTORY_DART).toContain("if (widget.isPublished(item)) ...<Widget>[");
    expect(HISTORY_DART).toContain("if (widget.isRejected(item) && note.isNotEmpty) ...<Widget>[");
  });

  it("the empty line and the paging are the history's own, the same on every tab", () => {
    expect(HISTORY_DART).toContain("'empty': 'لا يوجد شيء في هذا التبويب',");
    expect(HISTORY_DART).toContain("'next': 'الصفحة التالية',");
    expect(HISTORY_DART).toContain("'first': 'أول القائمة',");
    expect(HISTORY_COPY).toMatchObject({ empty: "لا يوجد شيء في هذا التبويب", next: "الصفحة التالية", first: "أول القائمة" });
    // A tab's own page of rows, the page's keyed list: one read per page.
    expect(PAGES_DART.property).toContain("key: ValueKey<QueueTab>(_tab),");
    expect(PAGES_DART.listing).toContain("key: ValueKey<QueueTab>(_tab),");
  });
});

describe("CORE: «المكتملة» is served to the two deal queues, and refused to the others", () => {
  it("the tabs core serves, the deal queues' done states, and the queues with no deal", () => {
    expect(CORE).toContain("export const QUEUE_TABS = ['pending', 'published', 'completed', 'rejected', 'all'] as const;");
    expect(CORE).toContain("export const QUEUE_TABS_WITHOUT_DEAL = ['pending', 'published', 'rejected', 'all'] as const;");
    expect(CORE).toContain("deal: { type: 'property_deal_status', open: ['available', 'reserved'], done: 'closed' } },");
    expect(CORE).toContain("deal: { type: 'listing_deal_status', open: ['available', 'reserved'], done: 'sold' } },");
    expect(CORE).toContain("sponsored_ads: { type: 'moderation_status', published: 'approved', deal: null },");
    expect(CORE).toContain("requests: { type: 'request_status', published: 'open', deal: null },");
    expect(CORE).toContain("if (t.deal === null) throw new Error(`the ${table} queue has no «المكتملة» tab`);");
    // «المنشورة» names the deals still open: a done one is not under it.
    expect(CORE).toContain("return `${published} AND x.deal_status IN (${deal.open.map((v) => `'${v}'::${deal.type}`).join(', ')})`;");
  });
});

describe("THE SITE: which queue has which tabs, and which tab an address opens", () => {
  it("«المكتملة» is the properties' and the goods' tab only, in the app's place", () => {
    expect(queueTabsOf("property").map((t) => t.label)).toEqual(["الكل", "قيد المراجعة", "المنشورة", "المكتملة", "المرفوضة"]);
    expect(queueTabsOf("listing").map((t) => t.label)).toEqual(["الكل", "قيد المراجعة", "المنشورة", "المكتملة", "المرفوضة"]);
    expect(queueTabsOf("ad").map((t) => t.label)).toEqual(["الكل", "قيد المراجعة", "المنشورة", "المرفوضة"]);
    expect(queueTabsOf("request").map((t) => t.label)).toEqual(["الكل", "قيد المراجعة", "المنشورة", "المرفوضة"]);
  });

  it("an address names «المكتملة» only on a queue that has it; on the others, as for any word it does not know, the queue opens", () => {
    for (const kind of DEAL_QUEUES) expect(queueTab("completed", kind), kind).toBe("completed");
    for (const kind of ["ad", "request"] as const) expect(queueTab("completed", kind), kind).toBe("pending");
    for (const kind of KINDS) {
      expect([queueTab("all", kind), queueTab("published", kind), queueTab("rejected", kind)], kind).toEqual(["all", "published", "rejected"]);
      expect([queueTab("pending", kind), queueTab(undefined, kind), queueTab("approved", kind), queueTab(["completed"], kind), queueTab("", kind), queueTab("Completed", kind)], kind)
        .toEqual(["pending", "pending", "pending", "pending", "pending", "pending"]);
    }
  });

  it("the link to it is its tab's address, with the properties queue's question carried as on every tab", () => {
    expect(queueHref("property", "completed")).toBe("/admin/properties?tab=completed");
    expect(queueHref("listing", "completed", "C 1")).toBe("/admin/listings?tab=completed&cursor=C+1");
    const question = filterQuery(queueFilter({ q: "فيلا", sort: "newest" }));
    expect(queueHref("property", "completed", null, question)).toBe(`/admin/properties?tab=completed&q=${encodeURIComponent("فيلا")}&sort=newest`);
  });
});

describe("THE ROW: a done deal says so, wherever it is listed", () => {
  const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
  const BADGES: [QueueKind, string, string, string][] = [
    // kind, deal status that is done, its word, the other deal states
    ["property", "closed", "تم البيع / التأجير", "available"],
    ["listing", "sold", "تم البيع", "available"],
  ];

  it.each(BADGES)("%s: approved and %s is «%s»; every other state of status and deal keeps the moderation word", (kind, done, word, open) => {
    expect(statusBadge(kind, "approved", done)).toBe(word);
    expect(statusBadge(kind, "approved", open)).toBe("منشور");
    expect(statusBadge(kind, "approved", "reserved")).toBe("منشور");
    expect(statusBadge(kind, "approved")).toBe("منشور");
    // The deal is not the status: a refused or a waiting advert is not «تم البيع», whatever its deal says.
    expect(statusBadge(kind, "rejected", done)).toBe("مرفوض");
    expect(statusBadge(kind, "pending", done)).toBe("قيد المراجعة");
  });

  it("a property is not sold by the good's word, nor a good rented by the property's", () => {
    expect(statusBadge("property", "approved", "sold")).toBe("منشور");
    expect(statusBadge("listing", "approved", "closed")).toBe("منشور");
  });

  it("the ads and the projects have no deal: whatever the row carries, their badge is as it was", () => {
    expect(statusBadge("ad", "approved", "closed")).toBe("منشور");
    expect(statusBadge("ad", "approved", "sold")).toBe("منشور");
    expect(statusBadge("request", "open", "closed")).toBe("مفتوح");
    expect(statusBadge("request", "closed", "sold")).toBe("مغلق");
  });

  it("a row under «المكتملة» is an approved row: its badge says the deal, it keeps «عرض» and the takedown, and the advert opens from the row", () => {
    expect(historyRow("property", queuedProperty({ status: "approved", dealStatus: "closed", title: "فيلا" }), NAMES))
      .toMatchObject({ badge: "تم البيع / التأجير", hide: true, reason: "" });
    expect(historyRow("listing", queuedListing({ status: "approved", dealStatus: "sold", title: "أسمنت" }), NAMES))
      .toMatchObject({ badge: "تم البيع", hide: true });
    // Under «الكل» the same advert says the same; a rejected one with a done deal has its reason, and no hide.
    expect(historyRow("property", queuedProperty({ status: "rejected", reviewNote: " صور ", title: "فيلا", dealStatus: "closed" }), NAMES))
      .toMatchObject({ badge: "مرفوض", reason: "صور", hide: false });
  });

  it("drawn: the done deal's word on the row, «عرض» and the takedown, both of them (and the tile) the advert's view, never the public page that answers 404; the empty line when the tab has nothing", () => {
    const rows = [historyRow("property", queuedProperty({ status: "approved", dealStatus: "closed", title: "فيلا" }), NAMES)];
    const html = renderToStaticMarkup(createElement(QueueHistory, { kind: "property", tab: "completed", rows, next: null, paged: false }));
    expect(html).toContain("تم البيع / التأجير");
    expect(html).not.toContain(">منشور<");
    expect(html).toContain("data-takedown");
    const view = `/admin/properties?tab=completed&amp;view=${queuedProperty().id}`;
    expect(html).toContain(`<a href="${view}" data-queue-row-view="" class="text-sm text-accent underline underline-offset-4">عرض</a>`);
    expect(html).toContain(`<a href="${view}" class="panel lift`);
    expect(html).not.toContain(`href="/properties/`);
    expect(renderToStaticMarkup(createElement(QueueHistory, { kind: "property", tab: "completed", rows: [], next: null, paged: false })))
      .toContain(HISTORY_COPY.empty);
  });

  it("paged: «أول القائمة» and «الصفحة التالية» stay on the tab, the question carried", () => {
    const question = filterQuery(queueFilter({ licence: "valid" }));
    const html = renderToStaticMarkup(createElement(QueueHistory, { kind: "property", tab: "completed", rows: [], next: "NEXT 1", paged: true, question }));
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    expect(hrefs).toEqual(["/admin/properties?tab=completed&licence=valid", "/admin/properties?tab=completed&licence=valid&cursor=NEXT+1"]);
  });
});

describe("THE TABS, drawn", () => {
  const links = (kind: QueueKind, active: QueueTab = "pending") =>
    [...renderToStaticMarkup(createElement(QueueTabs, { kind, active })).matchAll(/<a href="([^"]*)"([^>]*)>([^<]*)<\/a>/g)]
      .map((m) => ({ href: m[1], current: m[2].includes('aria-current="page"'), label: m[3] }));

  it("the properties' and the goods' bar has five links, «المكتملة» fourth; the ads' and the projects' has four", () => {
    for (const [kind, page] of [["property", "/admin/properties"], ["listing", "/admin/listings"]] as const) {
      expect(links(kind).map((l) => [l.label, l.href]), kind).toEqual([
        ["الكل", `${page}?tab=all`], ["قيد المراجعة", page], ["المنشورة", `${page}?tab=published`], ["المكتملة", `${page}?tab=completed`], ["المرفوضة", `${page}?tab=rejected`],
      ]);
    }
    for (const [kind, page] of [["ad", "/admin/ads"], ["request", "/admin/projects"]] as const) {
      expect(links(kind).map((l) => l.label), kind).toEqual(["الكل", "قيد المراجعة", "المنشورة", "المرفوضة"]);
      expect(links(kind).map((l) => l.href).some((h) => h.includes("completed")), `${kind} ${page}`).toBe(false);
    }
  });

  it("«المكتملة» open is the current tab, and only it", () => {
    expect(links("property", "completed").map((l) => [l.label, l.current])).toEqual([
      ["الكل", false], ["قيد المراجعة", false], ["المنشورة", false], ["المكتملة", true], ["المرفوضة", false],
    ]);
  });
});

describe("THE PAGES", () => {
  const asked: unknown[][] = [];
  /** What the gate says of the visitor, and whether a sign-in reaches the database for the history read. */
  let gate = "api";
  let reaches = true;
  /** The components as the pages import them (a page imported after `vi.resetModules()` draws its own copies). */
  let live: { QueueTabs: typeof QueueTabs; QueueHistory: typeof QueueHistory; NotAllowed: unknown; NeedsElevationScreen: unknown };
  beforeEach(async () => {
    asked.length = 0;
    gate = "api";
    reaches = true;
    vi.doMock("@/lib/auth/adminGate", () => ({ adminGate: async () => ({ state: gate }) }));
    vi.doMock("@/lib/data/queueHistoryPostgres", () => ({
      queueHistoryPostgres: async (...a: unknown[]) => { asked.push(a); return reaches ? { rows: [], next: "NEXT", stale: false, sheet: null } : null; },
    }));
    vi.doMock("@/lib/data/listingQueuePostgres", () => ({ listingQueuePostgres: async () => [], LISTING_PAGE: 50 }));
    vi.doMock("@/lib/data/propertyQueuePostgres", () => ({ propertyQueuePostgres: async () => ({ rows: [], total: 0, totalCapped: false }), PROPERTY_PAGE: 50 }));
    vi.doMock("@/lib/data/adQueuePostgres", () => ({ adQueuePostgres: async () => [], AD_PAGE: 50 }));
    vi.doMock("@/lib/data/projectQueuePostgres", () => ({ projectQueuePostgres: async () => [], PROJECT_PAGE: 50 }));
    vi.doMock("@/lib/data/listings", () => ({ listingsByStatus: async () => [] }));
    vi.doMock("@/lib/data/properties", () => ({ propertiesByStatus: async () => [], QUEUE_LIMIT: 100 }));
    vi.doMock("@/lib/data/ads", () => ({ adsByStatus: async () => [] }));
    vi.doMock("@/lib/data/requests", () => ({ projectsForReview: async () => [], REVIEW_QUEUE_LIMIT: 100 }));
    const shell = await import("@/components/admin/AdminShell");
    live = { ...(await import("@/components/admin/QueueHistory")), NotAllowed: shell.NotAllowed, NeedsElevationScreen: shell.NeedsElevationScreen };
  });
  const MOCKED = ["@/lib/auth/adminGate", "@/lib/data/queueHistoryPostgres", "@/lib/data/listingQueuePostgres", "@/lib/data/propertyQueuePostgres",
    "@/lib/data/adQueuePostgres", "@/lib/data/projectQueuePostgres", "@/lib/data/listings", "@/lib/data/properties", "@/lib/data/ads", "@/lib/data/requests"];
  afterEach(() => { vi.resetModules(); for (const m of MOCKED) vi.doUnmock(m); });

  const render = async (dir: string, params: Record<string, string>) =>
    (await import(`@/app/admin/${dir}/page`)).default({ searchParams: Promise.resolve(params) } as never);
  type El = { type: unknown; props: Record<string, unknown> };
  function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
    if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    const el = node as El;
    if (pick(el)) out.push(el);
    all(el.props.children, pick, out);
    return out;
  }
  const tabsOf = (tree: unknown) => all(tree, (e) => e.type === live.QueueTabs)[0]?.props;
  const listOf = (tree: unknown) => all(tree, (e) => e.type === live.QueueHistory)[0]?.props;

  it.each([["properties", "property"], ["listings", "listing"]] as const)("%s: «المكتملة» is a history tab, read as such by its kind and cursor", async (dir, kind) => {
    const tree = await render(dir, { tab: "completed", cursor: "C1" });
    expect(asked).toEqual([[kind, "completed", "C1", null]]);
    expect(tabsOf(tree)).toMatchObject({ kind, active: "completed" });
    expect(listOf(tree)).toMatchObject({ kind, tab: "completed", next: "NEXT", paged: true });
  });

  it.each([["ads", "ad"], ["projects", "request"]] as const)("%s: no such tab: the address opens «قيد المراجعة» and reads no history", async (dir, kind) => {
    const tree = await render(dir, { tab: "completed", cursor: "C1" });
    expect(asked, "no history read").toEqual([]);
    expect(tabsOf(tree)).toEqual({ kind, active: "pending" });
    expect(listOf(tree)).toBeUndefined();
  });

  it.each([["properties", "property"], ["listings", "listing"]] as const)("%s: the tab is the moderators': a visitor the gate refuses reads nothing, and no sign-in that reaches the database goes to the login page", async (dir, kind) => {
    for (const [refused, screen] of [["notAllowed", live.NotAllowed], ["needsElevation", live.NeedsElevationScreen]] as const) {
      gate = refused;
      const tree = await render(dir, { tab: "completed" });
      // The gate's own screen, and nothing behind it.
      expect((tree as El).type, refused).toBe(screen);
      expect(asked, refused).toEqual([]);
      expect(listOf(tree), refused).toBeUndefined();
      expect(tabsOf(tree), refused).toBeUndefined();
    }
    gate = "signedOut";
    await expect(render(dir, { tab: "completed" })).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    expect(asked).toEqual([]);
    gate = "api";
    reaches = false;
    await expect(render(dir, { tab: "completed" })).rejects.toMatchObject({
      digest: expect.stringContaining(`/login?next=${encodeURIComponent(queueHref(kind, "completed"))}`),
    });
    expect(asked).toEqual([[kind, "completed", null, null]]);
  });

  it("the properties queue's question rides on «المكتملة» as on the other tabs: it is read out of the address, carried by the tabs and the paging, and not asked of the history", async () => {
    const f = queueFilter({ q: "فيلا", licence: "lapsed", sort: "priceAsc" });
    const tree = await render("properties", { tab: "completed", cursor: "C1", ...filterQuery(f) });
    expect(asked).toEqual([["property", "completed", "C1", null]]);
    expect(tabsOf(tree)).toEqual({ kind: "property", active: "completed", question: filterQuery(f) });
    expect(listOf(tree)!.question).toEqual(filterQuery(f));
    // The goods' queue has no question to carry.
    const goods = await render("listings", { tab: "completed", q: "فيلا" });
    expect(tabsOf(goods)).toEqual({ kind: "listing", active: "completed" });
  });
});
