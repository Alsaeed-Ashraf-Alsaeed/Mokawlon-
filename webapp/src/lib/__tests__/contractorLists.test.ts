// منصة مقاولون — «إعلانات المقاول» on a contractor's page (each_worker_page.dart at f753d180: kContractorListsTitle over
// PublicListsSection, through the door `contractor` by the contractor's slug, for a contractor with one). The page is one cached
// render, so the lists are read in the browser as the visitor: ListsEngine holds the app's _PublicListsSectionState rules, and
// contractorListPage is the server function that reads one page and draws it with the boards' cards.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown, asked: [] as unknown[], answer: (() => null) as () => unknown }));
vi.mock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => state.found, relatedContractors: async () => [] }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
vi.mock("@/lib/data/ratingsPages", () => ({
  publicItemsRead: async (...args: unknown[]) => {
    state.asked.push(args);
    return state.answer();
  },
}));

import { contractorDetailFromCore, detailFromUser } from "@/lib/models/contractorDetail";
import { userFromJson } from "@/lib/models/user";
import { WORKS_TITLE } from "@/lib/models/allWorks";
import { firstProfileList, PROFILE_LISTS, type ProfileList } from "@/lib/models/publicProfile";
import { CONTRACTOR_LISTS_TITLE, ContractorLists, contractorListPage } from "@/components/ratings/ContractorLists";
import { ProfileListsLive } from "@/components/ratings/ProfileListsLive";
import { LIST_AGAIN_MAX_ROWS, LIST_PAGE_SIZE, ListsEngine, type LivePage } from "@/components/ratings/listsEngine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RatingsTabs } from "@/components/ratings/RatingsTabs";
import { LiveBody } from "@/components/ratings/ProfileListsLive";
import { PropertyCard } from "@/components/PropertyCard";
import { RequestCard } from "@/components/RequestCard";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const WORKER = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
const PROFILE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/public_profile_page.dart"), "utf8");

const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0101", slug: "contractor-lists-a8", matchedBy: "slug",
  name: "مقاول الاختبار", imageUrl: "", aboutMe: "", cityId: null, regionId: null, verified: false,
  nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true, ratingCount: 0,
  ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
  trades: [], serviceAreas: [], portfolio: [], portfolioTotal: 0, jobsDoneCount: 0, overall: { count: 0, avg: null }, ...over,
});
const names = { trades: [] as string[], city: null };

type El = { type: unknown; props: Record<string, unknown> };
const isEl = (n: unknown): n is El => !!n && typeof n === "object" && "props" in n && "type" in n;
function find(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) find(n, pick, out); return out; }
  if (!isEl(node)) return out;
  if (pick(node)) out.push(node);
  for (const v of Object.values(node.props)) find(v, pick, out);
  return out;
}
const page = async () =>
  (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "x" }) } as never);

describe("the app's «إعلانات المقاول», held to the Dart", () => {
  it("the heading, and the lists through the contractor's own door by the slug, for a contractor with one", () => {
    expect(WORKER).toContain(`const String kContractorListsTitle = '${CONTRACTOR_LISTS_TITLE}';`);
    expect(WORKER).toContain("if (eachWorker != null && eachWorker!.slug.isNotEmpty) ...<Widget>[");
    expect(WORKER).toContain("PublicListsSection(door: ProfileDoor.contractor, thing: eachWorker!.slug, store: _profiles)");
    // The door `contractor` opens on the property ads, the app's lead product.
    expect(PROFILE).toContain("ProfileDoor.request => ProfileList.projects,\n      _ => ProfileList.properties,");
    expect(firstProfileList("contractor")).toBe("properties");
  });

  it("the section's rules: a page of fifteen, read again up to ninety rows, one read at a time, the button's words", () => {
    expect(PROFILE).toContain(`const int kPublicListPageSize = ${LIST_PAGE_SIZE};`);
    expect(PROFILE).toContain(`const int kPublicListAgainMaxRows = ${LIST_AGAIN_MAX_ROWS};`);
    expect(PROFILE).toContain("if (tab.loading || tab.again) return;");
    expect(PROFILE).toContain("if (!tab.started && !tab.loading) {\n      _load(list);\n    } else if (tab.stale) {");
    expect(PROFILE).toContain("final int rounds = want ~/ kPublicListPageSize + 2;");
    expect(PROFILE).toContain("if (next == null || fresh.length >= want) break;");
    expect(PROFILE).toContain("child: Text(tab.failed ? kPublicProfileRetry : kPublicListMore),");
    expect(PROFILE).toContain("_Line(text: kPublicListFailed, action: kPublicProfileRetry, onAction: () => _load(_shown))");
  });
});

describe("the page mounts the lists for a contractor with a slug, under the works", () => {
  it("the view carries the slug as the lists' key on Postgres; none without a slug, none on Firebase", () => {
    expect(contractorDetailFromCore(core(), [], names).listsKey).toBe("contractor-lists-a8");
    expect(contractorDetailFromCore(core({ slug: null }), [], names).listsKey).toBeNull();
    expect(detailFromUser(userFromJson({ name: "م" }, "+966552170006"), []).listsKey).toBeNull();
  });

  it("ContractorLists by that key, after the works section; no lists without one", async () => {
    state.found = { kind: "page", view: contractorDetailFromCore(core(), [], names) };
    const tree = await page();
    expect(find(tree, (e) => e.type === ContractorLists).map((e) => e.props.slug)).toEqual(["contractor-lists-a8"]);
    // In the content column, after the works (each_worker_page.dart: the lists come after _projectsSection).
    const [column] = find(tree, (e) => e.type === "div" && String(e.props.className ?? "").startsWith("min-w-0 space-y-8"));
    const kids = ([] as unknown[]).concat(column.props.children as unknown[]);
    const at = (pick: (e: El) => boolean) => kids.findIndex((k) => isEl(k) && pick(k));
    expect(at((e) => e.props.title === WORKS_TITLE)).toBeGreaterThan(-1);
    expect(at((e) => e.type === ContractorLists)).toBeGreaterThan(at((e) => e.props.title === WORKS_TITLE));
    state.found = { kind: "page", view: contractorDetailFromCore(core({ slug: null }), [], names) };
    const none = await page();
    expect(find(none, (e) => e.type === ContractorLists)).toEqual([]);
    expect(JSON.stringify(none), "CONTROL: the page is drawn").toContain("مقاول الاختبار");
  });

  it("the section: the heading, then the island opening on the properties, two cards across beside the rail", () => {
    const section = ContractorLists({ slug: "s1" }) as unknown as El;
    expect(find(section, (e) => e.type === "h2").map((e) => e.props.children)).toEqual(["إعلانات المقاول"]);
    const [island] = find(section, (e) => e.type === ProfileListsLive);
    expect([island.props.first, island.props.grid, typeof island.props.read]).toEqual(["properties", "grid grid-cols-1 gap-6 sm:grid-cols-2", "function"]);
  });
});

describe("the island's face: tabs that go nowhere, and what stands under the rows", () => {
  const tabs = [{ key: "properties", label: "العقارات" }, { key: "listings", label: "إعلانات السوق" }];
  it("given onSelect, the tabs are buttons saying which is pressed, in a labelled group, with no address and no landmark", () => {
    const html = renderToStaticMarkup(createElement(RatingsTabs, { tabs, selected: "listings", onSelect: () => {}, ariaLabel: "إعلانات المقاول" }));
    expect(html).toContain('role="group" aria-label="إعلانات المقاول"');
    expect(html.match(/aria-pressed="(true|false)"/g)).toEqual(['aria-pressed="false"', 'aria-pressed="true"']);
    expect([html.includes("<a "), html.includes("<nav")]).toEqual([false, false]);
  });

  it("the rows, then «عرض المزيد», a spinner while it is read, «إعادة المحاولة» after one did not come, nothing at the end", () => {
    const body = (more: "more" | "retry" | "reading" | null) =>
      renderToStaticMarkup(createElement(LiveBody, {
        face: { kind: "rows", pages: [createElement("li", { key: "a" }, "A")], more }, list: "properties", grid: "g", again: () => {},
      }));
    expect(body("more")).toContain(">عرض المزيد</button>");
    expect(body("retry")).toContain(">إعادة المحاولة</button>");
    expect(body("reading")).toContain('aria-busy="true"');
    expect(body("reading")).not.toContain("عرض المزيد");
    expect(body(null)).not.toContain("<button");
    expect(body(null)).toContain('<ul class="mt-6 g"><li>A</li></ul>');
    const line = (face: { kind: "failed" } | { kind: "empty" }, list: ProfileList) =>
      renderToStaticMarkup(createElement(LiveBody, { face, list, grid: "g", again: () => {} }));
    expect(line({ kind: "failed" }, "projects")).toContain("تعذر التحميل</p><button");
    expect(line({ kind: "empty" }, "projects")).toContain(">لا توجد مشاريع منشورة</p></div>");
    expect(renderToStaticMarkup(createElement(LiveBody, { face: { kind: "reading" }, list: "listings", grid: "g", again: () => {} })))
      .toContain('data-list-skeleton="true" class="mt-6 g"');
  });
});

describe("contractorListPage: one page as the visitor asking, drawn by the boards' cards", () => {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ href: `/properties/p${i}` }));

  it("the door `contractor` by the slug, the list asked for, the cursor when there is one", async () => {
    state.asked = [];
    state.answer = () => ({ kind: "page", read: { list: "properties", cards: cards(2), next: "c1" } });
    const first = await contractorListPage("s1", "properties", null);
    expect(state.asked).toEqual([["contractor", "s1", "properties", undefined]]);
    if (first.kind !== "page") throw new Error("expected a page");
    expect([first.count, first.next]).toEqual([2, "c1"]);
    expect(find(first.rows, (e) => e.type === PropertyCard).map((e) => (e.props.property as { href: string }).href))
      .toEqual(["/properties/p0", "/properties/p1"]);
    state.answer = () => ({ kind: "page", read: { list: "projects", cards: [{ href: "/requests/r1" }], next: null } });
    const more = await contractorListPage("s1", "projects", "c9");
    expect(state.asked[1]).toEqual(["contractor", "s1", "projects", "c9"]);
    expect(find(more.kind === "page" ? more.rows : null, (e) => e.type === RequestCard)).toHaveLength(1);
  });

  it("a list the page does not have is refused without a read", async () => {
    state.asked = [];
    for (const list of ["ratings", "", 3, null, ["properties"]]) {
      expect(await contractorListPage("s1", list, null)).toEqual({ kind: "failed" });
    }
    expect(state.asked).toEqual([]);
  });

  it("not to be shown to this visitor: an empty list; a cursor not minted, or a read that failed: a page that did not come", async () => {
    state.answer = () => ({ kind: "missing" });
    expect(await contractorListPage("s1", "listings", null)).toEqual({ kind: "page", rows: null, count: 0, next: null });
    state.answer = () => ({ kind: "restart" });
    expect(await contractorListPage("s1", "listings", "old")).toEqual({ kind: "failed" });
    state.answer = () => { throw new Error("down"); };
    expect(await contractorListPage("s1", "listings", null)).toEqual({ kind: "failed" });
  });
});

/** A read the test answers by hand, in order. */
function reads() {
  const asked: [ProfileList, string | null][] = [];
  const pending: { resolve: (p: LivePage<string>) => void; reject: (e: unknown) => void }[] = [];
  const read = (list: ProfileList, cursor: string | null) =>
    new Promise<LivePage<string>>((resolve, reject) => {
      asked.push([list, cursor]);
      pending.push({ resolve, reject });
    });
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  /** Answers the oldest read still waiting. */
  const answer = async (p: LivePage<string>) => {
    pending.shift()!.resolve(p);
    await settle();
  };
  const fail = async () => {
    pending.shift()!.reject(new Error("down"));
    await settle();
  };
  return { asked, pending, read, answer, fail, settle };
}
const pageOf = (rows: string, count: number, next: string | null): LivePage<string> => ({ kind: "page", rows, count, next });

describe("ListsEngine: the app's _PublicListsSectionState", () => {
  it("mounted: the first tab's first page, once, the skeleton until it lands; mounted again while it is read: nothing more", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    expect(e.face()).toEqual({ kind: "reading" });
    e.start();
    e.start();
    expect(r.asked).toEqual([["properties", null]]);
    await r.answer(pageOf("p1", 15, "c1"));
    expect(e.face()).toEqual({ kind: "rows", pages: ["p1"], more: "more" });
    e.start();
    expect(r.asked).toHaveLength(1);
  });

  it("a tab is read the first time it is shown, and kept: going back reads nothing", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    e.start();
    await r.answer(pageOf("p1", 3, null));
    expect(e.chosen).toBe(false);
    e.show("listings");
    expect([e.shown, e.chosen, e.face()]).toEqual(["listings", true, { kind: "reading" }]);
    await r.answer(pageOf("l1", 2, null));
    e.show("properties");
    e.show("listings");
    e.show("listings");
    expect(r.asked).toEqual([["properties", null], ["listings", null]]);
    expect(e.face()).toEqual({ kind: "rows", pages: ["l1"], more: null });
  });

  it("«عرض المزيد» reads the page after the last, one at a time, a spinner while it is read; at the end, nothing under the rows", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    e.start();
    await r.answer(pageOf("p1", 15, "c1"));
    void e.load("properties");
    void e.load("properties");
    expect(r.asked).toEqual([["properties", null], ["properties", "c1"]]);
    expect(e.face()).toEqual({ kind: "rows", pages: ["p1"], more: "reading" });
    await r.answer(pageOf("p2", 4, null));
    expect(e.face()).toEqual({ kind: "rows", pages: ["p1", "p2"], more: null });
    expect(e.tabs.properties.count).toBe(19);
  });

  it("a first page that did not come: «تعذر التحميل»; trying again reads the first page", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    e.start();
    await r.answer({ kind: "failed" });
    expect(e.face()).toEqual({ kind: "failed" });
    void e.load("properties");
    expect(e.face()).toEqual({ kind: "reading" });
    await r.fail();
    expect(e.face()).toEqual({ kind: "failed" });
    void e.load("properties");
    await r.answer(pageOf("p1", 1, null));
    expect(r.asked).toEqual([["properties", null], ["properties", null], ["properties", null]]);
    expect(e.face()).toEqual({ kind: "rows", pages: ["p1"], more: null });
  });

  it("a next page that did not come: the rows stay, and «إعادة المحاولة» reads that page again", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    e.start();
    await r.answer(pageOf("p1", 15, "c1"));
    void e.load("properties");
    await r.fail();
    expect(e.face()).toEqual({ kind: "rows", pages: ["p1"], more: "retry" });
    void e.load("properties");
    expect(r.asked.at(-1)).toEqual(["properties", "c1"]);
  });

  it("nothing in it: the tab's own line, even with a cursor", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "listings");
    e.start();
    await r.answer(pageOf("", 0, null));
    expect(e.face()).toEqual({ kind: "empty" });
    expect(PROFILE_LISTS.empty.listings).toBe("لا توجد إعلانات في السوق");
    const r2 = reads();
    const e2 = new ListsEngine(r2.read, "projects");
    e2.start();
    await r2.answer(pageOf("", 0, "c1"));
    expect(e2.face()).toEqual({ kind: "empty" });
  });

  it("shown again: the tab in view from the top, as many rows as were walked, swapped in; the others read when chosen next", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    e.start();
    await r.answer(pageOf("p1", 15, "c1"));
    void e.load("properties");
    await r.answer(pageOf("p2", 15, "c2"));
    e.show("listings");
    await r.answer(pageOf("l1", 2, null));
    e.show("properties");
    // Properties walked two pages, thirty rows; listings read once; projects never.
    r.asked.length = 0;
    const again = e.readAgain();
    expect([e.tabs.listings.stale, e.tabs.projects.stale]).toEqual([true, false]);
    await r.answer(pageOf("q1", 15, "n1"));
    // The rows shown stay while it reads, and «عرض المزيد» waits for it.
    expect(e.face()).toEqual({ kind: "rows", pages: ["p1", "p2"], more: "more" });
    void e.load("properties");
    expect(r.asked).toEqual([["properties", null], ["properties", "n1"]]);
    await r.answer(pageOf("q2", 15, "n2"));
    await again;
    expect(r.asked).toHaveLength(2);
    expect(e.face()).toEqual({ kind: "rows", pages: ["q1", "q2"], more: "more" });
    expect(e.tabs.properties.next).toBe("n2");
    // The marked tab reads again when chosen, from the top; the tab never read reads its first page.
    e.show("listings");
    expect(r.asked.at(-1)).toEqual(["listings", null]);
    await r.answer(pageOf("l1-new", 3, null));
    expect([e.face(), e.tabs.listings.stale]).toEqual([{ kind: "rows", pages: ["l1-new"], more: null }, false]);
    e.show("projects");
    expect(r.asked.at(-1)).toEqual(["projects", null]);
    expect(r.asked).toHaveLength(4);
  });

  it("read again: at most its pages and two more, ended by the list's end; a failure keeps the rows; none past ninety rows", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    e.start();
    await r.answer(pageOf("p1", 15, "c1"));
    e.tabs.properties.count = 30;
    const again = e.readAgain();
    for (let i = 0; i < 4; i++) await r.answer(pageOf(`q${i}`, 1, `n${i}`));
    await again;
    expect(r.asked).toHaveLength(1 + Math.floor(30 / LIST_PAGE_SIZE) + 2);
    expect(e.tabs.properties.count).toBe(4);
    // The end of the list ends it.
    r.asked.length = 0;
    const end = e.readAgain();
    await r.answer(pageOf("z", 1, null));
    await end;
    expect([r.asked.length, e.face()]).toEqual([1, { kind: "rows", pages: ["z"], more: null }]);
    // A failure throws, and the rows stay.
    const failing = expect(e.readAgain()).rejects.toThrow();
    await r.answer({ kind: "failed" });
    await failing;
    expect(e.face()).toEqual({ kind: "rows", pages: ["z"], more: null });
    // Walked past ninety rows: not read again.
    r.asked.length = 0;
    e.tabs.properties.count = LIST_AGAIN_MAX_ROWS + 1;
    await e.readAgain();
    e.tabs.properties.count = LIST_AGAIN_MAX_ROWS;
    void e.readAgain();
    expect(r.asked).toEqual([["properties", null]]);
  });

  it("no read again while a page is read, nor for a tab never read; nothing lands after the island is gone", async () => {
    const r = reads();
    const e = new ListsEngine(r.read, "properties");
    await e.readAgain();
    expect(r.asked).toEqual([]);
    e.start();
    await e.readAgain();
    expect(r.asked).toHaveLength(1);
    let told = 0;
    e.subscribe(() => { told += 1; });
    const before = e.snapshot();
    e.stop();
    await r.answer(pageOf("p1", 1, null));
    expect([e.face(), told, e.snapshot()]).toEqual([{ kind: "reading" }, 0, before]);
  });
});
