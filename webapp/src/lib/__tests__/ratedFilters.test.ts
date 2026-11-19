// منصة مقاولون — «الأفضل تقييماً» has the directory's filters (the owner, 14 Nov 2026, first-hand: «in the all contractors best rated
// ones the page does not have any filtering add all the filters available»; the app's 30f1c215, rated_filter.dart, in the site's own
// words): the trade, the place, a rating floor and «الحسابات الموثّقة فقط», each asked of C1 with the rating order; the joined-since
// window is not one of them. Expectations are written out; the Dart and the read are read only to hold words and arguments.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("@/components/properties/PlaceCascade", () => ({
  PlaceCascade: (p: { disabled?: boolean }) => createElement("x-place", { "data-disabled": String(Boolean(p.disabled)) }),
}));
// The directory's two reads, stood in: whether anybody is rated, and a page with nobody in it.
const dir = vi.hoisted(() => ({ rated: false }));
vi.mock("@/lib/data/contractorCards", () => ({
  directoryHasRatings: async () => dir.rated,
  listContractorCards: async () => ({ cards: [], nextCursor: null, restarted: false }),
}));

import { ContractorFilters } from "@/components/ContractorFilters";
import { EmptyState } from "@/components/layout/EmptyState";

const ROOT = join(__dirname, "../../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const dart = read("mobile-app/lib/logic/users_cubit/rated_filter.dart");
const site = read("webapp/src/components/ContractorFilters.tsx");

const draw = (over: Record<string, string | undefined>) =>
  renderToStaticMarkup(createElement(ContractorFilters, { ratingOffered: true, ...over }));
/** How many of the bar's controls are off. */
const offCount = (h: string) =>
  [...h.matchAll(/<(select|input|x-place)\b([^>]*)>/g)].filter((m) => /\sdisabled=""/.test(m[2]) || /data-disabled="true"/.test(m[2])).length;

describe("the app's «الأفضل تقييماً» filters are the site's, word for word", () => {
  it("the floors, highest first, and the trade, place, rating and verified words", () => {
    for (const [floor, words] of [["4.5", "٤٫٥ نجوم فأعلى"], ["4", "٤ نجوم فأعلى"], ["3", "٣ نجوم فأعلى"]]) {
      expect(dart).toContain(`(${floor}, '${words}'),`);
      expect(site).toContain(`{ value: "${floor}", label: "${words}" },`);
    }
    for (const [name, words] of [["anyTrade", "كل التخصصات"], ["anyPlace", "كل المناطق"], ["anyRating", "أي تقييم"], ["verifiedLabel", "الحسابات الموثّقة فقط"]]) {
      expect(dart).toContain(`static const String ${name} = '${words}';`);
      expect(site).toContain(words);
    }
    expect(dart).toContain("The joined-since window is not one of them: the site leaves it out with the rating");
    expect(dart).toContain("order too («غير متاح مع تصفية التقييم — الترتيب بالتقييم»).");
  });
});

describe("the bar under each order", () => {
  const joinedOff = (h: string) => /<select[^>]*disabled=""[^>]*title="غير متاح مع تصفية التقييم — الترتيب بالتقييم"[^>]*><option value="" selected="">انضم في أي وقت<\/option>/.test(h);
  const joinedOn = (h: string) => /<select(?![^>]*disabled="")[^>]*><option value="" selected="">انضم في أي وقت<\/option>/.test(h);

  it("«الأفضل تقييماً» alone: the trade, the place, the floor and the verified box all on; the joined-since window off, saying why", () => {
    const h = draw({ sort: "rating" });
    expect(h).toContain("الترتيب: الأفضل تقييماً");
    expect(h).toContain('<option value="" selected="">كل التخصصات</option>');
    expect(h).toContain('<x-place data-disabled="false">');
    expect(h).toContain('<option value="" selected="">أي تقييم</option>');
    expect(h).toMatch(/<input type="checkbox"(?![^>]*disabled="")[^>]*>/);
    expect(offCount(h)).toBe(1);
    expect(joinedOff(h)).toBe(true);
  });
  it("a rating floor: the same", () => {
    const h = draw({ rating: "4" });
    expect(h).toContain("الترتيب: الأفضل تقييماً");
    expect(joinedOff(h)).toBe(true);
    expect(offCount(h)).toBe(1);
  });
  it("the newest first: the joined-since window is offered", () => {
    const h = draw({});
    expect(h).not.toContain("الترتيب:");
    expect(joinedOn(h)).toBe(true);
    expect(offCount(h)).toBe(0);
  });
});

// The app's directory (workers_page.dart) has no order to choose: the list in the rating order is a page of its own,
// titled «الأفضل تقييماً» (opened from the home's rated strip and «تصفح»'s shortcut). The site's directory offers the
// order instead, so it names it as the app names that page: on the order's link and on the bar's line under it.
describe("the rating order is called by the app's name for its page, «الأفضل تقييماً»", () => {
  const board = read("webapp/src/app/contractors/(board)/page.tsx");

  it("the app's page title, copied; the site's link and line say it, and nothing on the directory says another", () => {
    const rated = read("mobile-app/lib/ui/pages/workers_by_rating_page.dart");
    expect(rated).toContain("appBar: AppTheme.appBar(context, 'الأفضل تقييماً'),");
    expect(read("mobile-app/lib/ui/pages/workers_page.dart")).not.toMatch(/sort|ترتيب/i);
    expect(board).toMatch(/<SortLink href=\{qs\(\{ sort: "rating", after: undefined \}\)\} active=\{byRating\}>\s*الأفضل تقييماً\s*<\/SortLink>/);
    expect(site).toContain("الترتيب: الأفضل تقييماً");
    for (const [file, src] of [["page", board], ["filters", site]] as const) expect(src, file).not.toContain("الأعلى تقييماً");
  });
});

describe("what the rating order asks of C1", () => {
  it("the trade, the place, «موثق فقط» and the floor ride with sort=rating; the joined-since window does not", () => {
    const pg = read("webapp/src/lib/data/contractorCardsPostgres.ts");
    expect(pg).toContain("const byRating = opts.byRating === true || (opts.minRating ?? null) !== null;");
    expect(pg).toContain("...trade,");
    expect(pg).toContain("...(opts.verifiedOnly === true ? { verified: true } : {}),");
    expect(pg).toContain("...(opts.minRating !== null && opts.minRating !== undefined ? { minRating: opts.minRating } : {}),");
    expect(pg).toContain("...(!byRating && opts.joinedAfter ? { joinedAfter: `${opts.joinedAfter}T00:00:00+03:00` } : {}),");
    expect(pg).toContain('sort: byRating ? "rating" : "newest",');
    const page = read("webapp/src/app/contractors/(board)/page.tsx");
    expect(page).toContain("const joinedAfter = byRating ? null : joinedAfterFrom(joined);");
    expect(page).toContain('sort={byRating && minRating === null ? "rating" : undefined}');
    // The app asks the same of C1 (contractors_api.dart): the rating order with each filter.
    const api = read("mobile-app/lib/data/api/contractors_api.dart");
    expect(api).toMatch(/minRating/);
    expect(api).toMatch(/verified/);
  });
});

// The app's «الأفضل تقييماً» with nobody in it and no filter says «لا يوجد مقاولون مقيّمون بعد» (workers_by_rating_page.dart);
// with a filter, «لا يوجد مقاولون مطابقون». Its list is C1's rating order, which lists the unrated after the rated, so it is
// empty with no filter only when the directory is, and then nobody is rated. The site's `?sort=rating` from the top with no
// filter says the app's two lines; a filter that matches nobody, a later page and the newest order keep the directory's.
describe("«الأفضل تقييماً» with nobody in it: the app's two lines; a filter that matches nobody keeps the directory's", () => {
  type El = { type: unknown; props: { children?: unknown; title?: unknown; hint?: unknown } };
  const all = (node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] => {
    if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
    if (!node || typeof node !== "object" || !("props" in node)) return out;
    if (pick(node as El)) out.push(node as El);
    all((node as El).props.children, pick, out);
    return out;
  };
  const emptyBox = async (q: Record<string, string>, anyRated: boolean) => {
    dir.rated = anyRated;
    const { default: Page } = await import("@/app/contractors/(board)/page");
    const boxes = all(await Page({ searchParams: Promise.resolve(q) } as never), (e) => e.type === EmptyState);
    expect(boxes).toHaveLength(1);
    return { title: boxes[0].props.title, hint: boxes[0].props.hint };
  };
  const NOBODY_RATED = { title: "لا يوجد مقاولون مقيّمون بعد", hint: "بمجرد أن يقيّم العملاء المقاولين سيظهر هنا أفضلهم تقييماً." };
  const NO_MATCH = "لا يوجد مقاولون مطابقون";
  const UNDER_RATING = "الترتيب بالتقييم يعرض من لديهم تقييمات فقط — جرّب «الأحدث».";
  const FILTERED = "جرّب مدينة أو تخصصاً آخر، أو انشر طلبك ويصلك من يناسبه.";

  it("the app's two lines, copied: its empty list with no filter, after the branch a filter takes", () => {
    const dartPage = read("mobile-app/lib/ui/pages/workers_by_rating_page.dart");
    expect(dartPage).toContain("final bool filtered = !_filter.isNone;");
    const none = /return const AppEmptyState\(\s*icon: Icons\.star_outline,\s*title: '([^']*)',\s*message: ((?:'[^']*'\s*)+),/.exec(dartPage);
    expect(none).not.toBeNull();
    const message = [...none![2].matchAll(/'([^']*)'/g)].map((m) => m[1]).join("");
    expect({ title: none![1], hint: message }).toEqual(NOBODY_RATED);
    const filteredBranch = dartPage.indexOf("if (filtered) {");
    expect(filteredBranch).toBeGreaterThan(-1);
    expect(dartPage.slice(filteredBranch, none!.index)).toContain(`title: '${NO_MATCH}',`);
    expect(dartPage.slice(filteredBranch, none!.index)).toContain(`message: '${FILTERED}',`);
  });

  it("`?sort=rating` from the top, no filter, nobody in it: the app's lines, whether anybody was rated a moment before or not", async () => {
    expect(await emptyBox({ sort: "rating" }, false)).toEqual(NOBODY_RATED);
    expect(await emptyBox({ sort: "rating" }, true)).toEqual(NOBODY_RATED);
  });

  it("a filter that matches nobody under the rating order keeps the directory's words", async () => {
    for (const q of [{ sort: "rating", city: "الرياض" }, { sort: "rating", service: "سباكة" }, { sort: "rating", verified: "1" }, { rating: "4" }] as Record<string, string>[]) {
      expect(await emptyBox(q, true), JSON.stringify(q)).toEqual({ title: NO_MATCH, hint: UNDER_RATING });
    }
    // Asked while nobody is rated, the order is the newest one, under the same filter.
    expect(await emptyBox({ sort: "rating", city: "الرياض" }, false)).toEqual({ title: NO_MATCH, hint: FILTERED });
  });

  it("a later page, and the newest order, keep the directory's words", async () => {
    expect(await emptyBox({ sort: "rating", after: "c1" }, true)).toEqual({ title: NO_MATCH, hint: UNDER_RATING });
    expect(await emptyBox({}, false)).toEqual({ title: NO_MATCH, hint: "لا توجد نتائج حالياً." });
    expect(await emptyBox({}, true)).toEqual({ title: NO_MATCH, hint: "لا توجد نتائج حالياً." });
  });
});
