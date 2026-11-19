// منصة مقاولون — every rating of one contractor, as the app shows them since S-C1 and the owner's header of 15 Nov 2026: the contractor's
// page draws ONE rating, the combined card (the overall, its stars, «من 7 تقييمات») and «عرض كل التقييمات», with the app's rule under it;
// the card opens /contractor/<slug>/reviews, the app's public ratings page (ratings_page.dart read only, public_profile_page.dart's
// publicRatingsPage): «تقييمات {name}», the card again, «الكل (N)» and a tab per kind, a kind's own line, «تفاصيل تقييم المشاريع» on the
// projects tab, each rating with the contractor's answer under «رد {name}», twenty a page, and a notice's `?rating=` looked for in «الكل»
// (five pages at most), drawn marked and in view, or said gone. The six reviews and their list (contractor_reviews_page.dart) are gone
// from the app (c681900d) and from here. Expectations are written out; the Dart is read only to hold the words and the rules to it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement } from "react";

// React's state, transitions and effects stood in, so AppendList runs as a function and its «عرض المزيد» is the
// handler the browser calls.
const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, pending: [] as Promise<unknown>[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useTransition: () => [false, (fn: () => Promise<unknown>) => { hooks.pending.push(fn()); }],
  useEffect: () => {},
}));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink() { return null; } }));
vi.mock("@/components/Busy", () => ({ Spinner: function Spinner() { return null; } }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("server-only", () => ({}));

// The pages' server reads, stood in; the build's sign-in.
const reads = vi.hoisted(() => ({
  page: null as unknown, who: null as unknown, asked: [] as unknown[], mode: "api" as "api" | "firebase",
  ratings: (() => null) as (q: { kind?: string; cursor?: string }) => unknown,
}));
vi.mock("@/lib/data/contractorPage", () => ({
  loadContractorPage: async () => reads.page,
  relatedContractors: async () => [],
  loadContractorRatings: async (address: string) => { reads.asked.push(["who", address]); return reads.who; },
}));
vi.mock("@/lib/data/ratingsPages", async (orig) => ({
  ...(await orig<object>()),
  publicRatingsRead: async (door: string, key: string, q: { kind?: string; cursor?: string }) => {
    reads.asked.push(["ratings", door, key, q]);
    return reads.ratings(q);
  },
}));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => reads.mode }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT 307 ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT 308 ${to}`); },
}));

// C2's resolution and body, stood in for the Postgres loader.
const c2 = vi.hoisted(() => ({ hit: null as unknown, detail: null as unknown }));
vi.mock("../../../../backend/core/src/contractor-detail.ts", async (orig) => ({
  ...(await orig<object>()),
  resolveContractor: async () => c2.hit,
  contractorById: async () => c2.detail,
}));

import { BAD_CURSOR, LOAD_MORE, LOAD_MORE_FAILED } from "@/lib/models/allReviews";
import { contractorDetailFromCore } from "@/lib/models/contractorDetail";
import {
  KIND_WORDS, RATINGS_OPEN, RATINGS_WORDS, REVIEW_RULE, kindLine, overallCountLine, tabLabel, type RatingSummary, type RatingView,
} from "@/lib/models/ratings";
import { contractorPageFromPostgres } from "@/lib/data/contractorPagePostgres";
import { SEEK_PAGES, seekRating, type RatingsRead } from "@/lib/data/ratingsPages";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import { AppendList } from "@/components/layout/AppendList";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { AppLink } from "@/components/nav/AppLink";
import { SeeAll } from "@/components/SeeAll";
import { RATINGS_LIST, RatingsBoard, moreHref, ratingRows, tabHref } from "@/components/ratings/RatingsBoard";
import { RatingsOverallCard } from "@/components/ratings/RatingsOverallCard";
import { RatingsTabs } from "@/components/ratings/RatingsTabs";
import { RatingTile } from "@/components/ratings/RatingTile";
import { AnswerableRatingTile } from "@/components/ratings/AnswerableRatingTile";
import { FocusRating } from "@/components/ratings/FocusRating";
import { OwnRatingsLink } from "@/components/ratings/OwnRatingsLink";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
/** A Dart string written over two lines ('…، '\n'…') read as the one string it is. */
const joined = (s: string) => s.replace(/'\s*\n\s*'/g, "");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  for (const k of ["footer"]) all(el.props[k], pick, out);
  return out;
}
const words = (el: El) => [el.props.children].flat(4).filter((c) => typeof c === "string").join("").trim();
const named = (name: string) => (e: El) => typeof e.type === "function" && (e.type as { name: string }).name === name;

const ACCOUNT = "01890a5d-ac96-774b-bcce-b302099d0001";
const SLUG = "moassasat-albinaa-7h3k";
const PROFILE = `/contractor/${SLUG}`;
const BASE = `${PROFILE}/reviews`;
const NAME = "مؤسسة البناء";
const PHOTO = "https://img.example/him.webp";

const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: ACCOUNT, slug: SLUG, matchedBy: "slug", name: NAME, imageUrl: "", aboutMe: "", cityId: 1, regionId: 1,
  verified: false, nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true,
  ratingCount: 39, ratingAvg: 4.5, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
  trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
  portfolio: [], portfolioTotal: 0, jobsDoneCount: 0, overall: { count: 39, avg: 4.5 }, ...over,
});
const names = { trades: ["سباك"], city: "الرياض" };

const SUMMARY: RatingSummary = {
  overall: { count: 7, avg: 4.4 }, project: { count: 3, avg: 4.7 }, property: { count: 4, avg: 4.2 }, good: { count: 0, avg: null },
};
const rating = (id: string, over: Partial<RatingView> = {}): RatingView => ({
  kind: "project", id, kindLabel: "مشروع", title: `ترميم ${id}`, rate: 4, body: `نص ${id}`, writtenAt: "2026-11-14T10:00:00.000Z",
  day: "2026-11-14", reply: "", replyDay: "", raterName: `عميل ${id}`, raterImageUrl: "", criteria: [], ...over,
});
const read = (items: RatingView[], next: string | null): RatingsRead => ({ summary: SUMMARY, items, next });
const answered = (r: RatingsRead) => ({ kind: "page", read: r });

beforeEach(() => {
  hooks.states = []; hooks.i = 0; hooks.pending = [];
  reads.page = null; reads.asked = []; reads.mode = "api";
  reads.who = { kind: "page", slug: SLUG, profilePath: PROFILE, name: NAME, imageUrl: PHOTO };
  reads.ratings = () => answered(read([rating("a")], null));
  c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "slug" }; c2.detail = core();
});

describe("the words and the rules are the app's", () => {
  it("held to the Dart", () => {
    const page = dart("ui/pages/ratings_page.dart");
    // «الكل» first, then a tab per kind, each with its count; under a kind's tab its line; the card's count.
    expect(page).toContain("for (final RatingKind? kind in <RatingKind?>[null, ...RatingKind.values])");
    expect(page).toContain("label: Text('${kind?.plural ?? kRatingsAll} (${summary.of(kind).count})'");
    expect([tabLabel(null, 7), tabLabel("project", 3), tabLabel("good", 0)]).toEqual(["الكل (7)", "المشاريع (3)", "السلع (0)"]);
    expect(page).toContain("'${kind.ratingOf} · ${rating.count}',");
    expect(kindLine("property", 4)).toBe("تقييم العقارات · 4");
    expect(page).toContain("Text('من ${ratingsCounted(rating.count, afterPreposition: true)}'");
    expect(overallCountLine(7)).toBe("من 7 تقييمات");
    // A kind with nothing in it says so; «الكل» with nothing in it is already said by the card. The criteria: the projects tab only.
    expect(page).toContain("(state.tab == null ? const SizedBox.shrink() : _EmptyLine(text: state.tab!.emptyLine))");
    expect(page).toContain("if (state.tab == RatingKind.project && tab.items.any((RatingItem i) => i.criteria.isNotEmpty))");
    // A notice's rating: five pages of «الكل» at most, and «gone» only for a list read to its end without it.
    const cubit = dart("logic/ratings_cubit/ratings_cubit.dart");
    expect(cubit).toContain(`seek(String id, {int pages = ${SEEK_PAGES}}) async {`);
    expect(cubit).toContain("if (all.next == null) return (item: null, ended: true);");
    expect(cubit).toContain("if (read >= pages) return (item: null, ended: false);");
    // The public page is that page, read only, under the person's name.
    const profile = dart("ui/pages/public_profile_page.dart");
    expect(profile).toContain(`const String kPublicRatingsOpen = '${RATINGS_OPEN}';`);
    expect(profile).toContain("      readOnly: true,\n      replyLabel: 'رد $name',");
    // The contractor's page: the card through the contractor's own door, the contractor on his own page sent to his own ratings,
    // and the rule under it for everybody.
    const worker = dart("ui/pages/each_worker_page.dart");
    expect(worker).toContain("PublicRatingsCard(door: ProfileDoor.contractor, thing: eachWorker!.slug, name: eachWorker!.name,");
    expect(worker).toContain("onOpen: isViewingSelf");
    // There, on «تقييماتي», he answers them, with his photo beside each answer: the page itself answers none (c681900d).
    expect(worker).toContain("RatingsPage(seed: seed, replierImageUrl: eachWorker!.imageUrl)");
    expect(worker).not.toContain("ReviewReplySheet");
    expect(joined(worker)).toContain(`'${REVIEW_RULE}',`);
    // The six reviews and their list are gone from the app; «عرض المزيد» and its failure now live on the works' list.
    expect(existsSync(join(ROOT, "mobile-app/lib/ui/pages/contractor_reviews_page.dart"))).toBe(false);
    // And from here: the review list and the reply under each review, which no page drew since that header.
    for (const gone of ["Reviews.tsx", "ReviewReply.tsx", "ReviewReplyLive.tsx", "ContractorReply.tsx", "reviewReply"]) {
      expect(existsSync(join(ROOT, "webapp/src/components", gone)), gone).toBe(false);
    }
    expect(worker).not.toContain("kReviewsOnProfile");
    const works = dart("ui/pages/contractor_works_page.dart");
    expect(works).toContain(`const String kLoadMore = '${LOAD_MORE}';`);
    expect(works).toContain(`const String kLoadMoreFailed = '${LOAD_MORE_FAILED}';`);
    expect(dart("data/api/api_messages.dart")).toContain(`'bad_cursor': '${BAD_CURSOR}',`);
  });

  it("a tab's address, and «عرض المزيد»'s in the tab it belongs to", () => {
    expect(tabHref(BASE, null)).toBe(BASE);
    expect(tabHref(BASE, "good")).toBe(`${BASE}?kind=good`);
    expect(moreHref(BASE, null, "c/1+")).toBe(`${BASE}?after=c%2F1%2B`);
    expect(moreHref(BASE, "project", "c/1+")).toBe(`${BASE}?kind=project&after=c%2F1%2B`);
  });
});

describe("the contractor's page: one rating", () => {
  const render = async (view: unknown) => {
    reads.page = { kind: "page", view };
    const { default: Page } = await import("@/app/contractor/[address]/page");
    return Page({ params: Promise.resolve({ address: SLUG }) } as never);
  };

  it("the card with the overall, «عرض كل التقييمات» to every rating (or the contractor's own), the rule; no reviews, no list", async () => {
    const tree = await render(contractorDetailFromCore(core(), [], names));
    const [card] = all(tree, (e) => e.type === RatingsOverallCard);
    expect(card.props.rating).toEqual({ count: 39, avg: 4.5 });
    const [open] = all(card.props.footer, (e) => e.type === OwnRatingsLink);
    expect(open.props).toMatchObject({ href: BASE, owned: { accountId: ACCOUNT } });
    expect(words(open)).toBe(RATINGS_OPEN);
    expect(all(tree, (e) => e.type === "p").map(words)).toContain(REVIEW_RULE);
    expect(all(tree, (e) => e.type === RatingTile || e.type === AnswerableRatingTile), "no rating drawn, nor answered, on the page").toEqual([]);
    expect(all(tree, (e) => e.type === SeeAll && String(e.props.href).endsWith("/reviews"))).toEqual([]);
  });

  it("no card where there is no door to every rating (no slug), and nobody's own page in a Firebase build", async () => {
    expect(all(await render(contractorDetailFromCore(core({ slug: null }), [], names)), (e) => e.type === RatingsOverallCard)).toEqual([]);
    reads.mode = "firebase";
    const [card] = all(await render(contractorDetailFromCore(core(), [], names)), (e) => e.type === RatingsOverallCard);
    expect(all(card.props.footer, (e) => e.type === OwnRatingsLink)[0].props.owned).toBeNull();
  });

  it("the Postgres page reads C2 and no review list", async () => {
    const asked: string[] = [];
    const db = { query: async (sql: string) => { asked.push(sql); return { rows: [] }; } };
    const places = makePlaces(async () => ({ regions: [], cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }], districts: [] }));
    const trades = makeTrades(async () => [{ id: 7, label: "سباك" }]);
    const page = await contractorPageFromPostgres(db, places, trades, SLUG);
    if (page.kind !== "page") throw new Error(page.kind);
    expect(page.view.overall).toEqual({ count: 39, avg: 4.5 });
    expect(asked.filter((s) => /review/i.test(s))).toEqual([]);
  });
});

describe("the ratings page", () => {
  const render = async (q: Record<string, string> = {}) => {
    const { default: Page } = await import("@/app/contractor/[address]/reviews/page");
    return Page({ params: Promise.resolve({ address: SLUG }), searchParams: Promise.resolve(q) } as never) as Promise<unknown>;
  };
  const boardOf = async (q: Record<string, string> = {}) => {
    const tree = await render(q);
    const [board] = all(tree, (e) => e.type === RatingsBoard);
    return { tree, board: board.props as Parameters<typeof RatingsBoard>[0] };
  };

  it("reads again, quietly, when it is shown again, as the app's ratings page does", async () => {
    reads.ratings = () => answered(read([rating("a")], null));
    const { tree } = await boardOf();
    expect(all(tree, (e) => e.type === ReadsAgainWhenShown)).toHaveLength(1);
  });

  it("«تقييمات {name}», the board on «الكل» with the answers under «رد {name}» beside the contractor's photo", async () => {
    reads.ratings = () => answered(read([rating("a"), rating("b")], "c/1+"));
    const { tree, board } = await boardOf();
    expect(words(all(tree, (e) => e.type === "h1")[0])).toBe(`تقييمات ${NAME}`);
    expect(board).toMatchObject({ summary: SUMMARY, next: "c/1+", kind: null, base: BASE, gone: false });
    expect(board.items.map((r) => r.id)).toEqual(["a", "b"]);
    expect(board.tiles).toEqual({ replyLabel: `رد ${NAME}`, replierImageUrl: PHOTO, focusId: null });
    expect(reads.asked).toEqual([["who", SLUG], ["ratings", "contractor", SLUG, {}]]);
  });

  it("a tab is `?kind=`, a later page `?after=`; a kind nobody has is «الكل»", async () => {
    await boardOf({ kind: "property", after: "c/1+" });
    expect(reads.asked.at(-1)).toEqual(["ratings", "contractor", SLUG, { kind: "property", cursor: "c/1+" }]);
    const { board } = await boardOf({ kind: "workers" });
    expect(board.kind).toBeNull();
    expect(reads.asked.at(-1)).toEqual(["ratings", "contractor", SLUG, {}]);
  });

  it("«عرض المزيد»: the next twenty of the tab as tiles, the next address, or the page's failure", async () => {
    const { board } = await boardOf({ kind: "project" });
    reads.ratings = (q) => (q.cursor === "c1" ? answered(read([rating("c")], "c2")) : { kind: "restart" });
    const more = await board.load("c1");
    expect(reads.asked.at(-1)).toEqual(["ratings", "contractor", SLUG, { kind: "project", cursor: "c1" }]);
    const tiles = all(more.rows, (e) => e.type === RatingTile);
    expect(tiles.map((t) => [(t.props.r as RatingView).id, t.props.replyLabel, t.props.replierImageUrl])).toEqual([["c", `رد ${NAME}`, PHOTO]]);
    expect([more.next, more.href, more.failed]).toEqual(["c2", `${BASE}?kind=project&after=c2`, undefined]);
    expect(await board.load("bad")).toEqual({ rows: null, next: null, href: null, failed: RATINGS_WORDS.loadFailed });
  });

  it("another address goes for good, a cursor not minted starts the tab again, nobody is not found", async () => {
    reads.who = { kind: "redirect", to: BASE };
    await expect(render()).rejects.toThrow(`NEXT_REDIRECT 308 ${BASE}`);
    reads.who = { kind: "missing" };
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
    reads.who = { kind: "page", slug: SLUG, profilePath: PROFILE, name: NAME, imageUrl: "" };
    reads.ratings = () => ({ kind: "restart" });
    await expect(render({ kind: "good", after: "bad" })).rejects.toThrow(`NEXT_REDIRECT 307 ${BASE}?kind=good`);
    reads.ratings = () => ({ kind: "missing" });
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("its metadata: «تقييمات {name}», its own canonical; a tab, a later page or a notice's rating followed, not indexed", async () => {
    const { generateMetadata } = await import("@/app/contractor/[address]/reviews/page");
    const meta = (q: Record<string, string> = {}) =>
      generateMetadata({ params: Promise.resolve({ address: SLUG }), searchParams: Promise.resolve(q) } as never);
    expect(await meta()).toMatchObject({ title: `تقييمات ${NAME}`, alternates: { canonical: BASE }, robots: undefined });
    for (const q of [{ after: "c" }, { kind: "good" }, { rating: "a" }] as Record<string, string>[]) expect((await meta(q)).robots).toEqual({ index: false, follow: true });
    reads.who = { kind: "missing" };
    expect(await meta()).toEqual({ title: "مقاول غير موجود", robots: { index: false } });
  });

  it("a notice's `?rating=`: looked for in «الكل» from the top, page after page, drawn marked with every page read", async () => {
    const pages: Record<string, RatingsRead> = {
      top: read([rating("a"), rating("b")], "c1"), c1: read([rating("c")], "c2"), c2: read([rating("d")], null),
    };
    reads.ratings = (q) => answered(pages[q.cursor ?? "top"]);
    // Its tab and page are not where a notice's rating is looked for.
    const { board } = await boardOf({ rating: "c", kind: "good", after: "zz" });
    expect(reads.asked.slice(1)).toEqual([["ratings", "contractor", SLUG, {}], ["ratings", "contractor", SLUG, { cursor: "c1" }]]);
    expect(board).toMatchObject({ kind: null, next: "c2", gone: false, tiles: { focusId: "c" } });
    expect(board.items.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("a notice's rating the list ends without: every page drawn, and said gone", async () => {
    const pages: Record<string, RatingsRead> = { top: read([rating("a")], "c1"), c1: read([rating("b")], null) };
    reads.ratings = (q) => answered(pages[q.cursor ?? "top"]);
    const { board } = await boardOf({ rating: "zz" });
    expect(board).toMatchObject({ next: null, gone: true, tiles: { focusId: "zz" } });
    expect(board.items.map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("a notice's rating, looked for (seekRating, the app's RatingsCubit.seek)", () => {
  /** Pages `p0`, `p1`, … of one rating each, the last with no next; and the cursors read. */
  const list = (n: number) => {
    const asked: string[] = [];
    const page = (i: number) => read([rating(`r${i}`)], i + 1 < n ? `p${i + 1}` : null);
    return { asked, first: page(0), more: async (c: string) => { asked.push(c); return page(Number(c.slice(1))); } };
  };

  it("on the first page: found, and nothing more read", async () => {
    const { first, more, asked } = list(9);
    expect(await seekRating(first, more, "r0")).toMatchObject({ found: true, gone: false });
    expect(asked).toEqual([]);
  });

  it("further down: the pages read until it is, kept together under the first page's numbers", async () => {
    const { first, more, asked } = list(9);
    const out = await seekRating(first, more, "r2");
    expect(asked).toEqual(["p1", "p2"]);
    expect(out).toMatchObject({ found: true, gone: false, read: { summary: SUMMARY, next: "p3" } });
    expect(out.read.items.map((r) => r.id)).toEqual(["r0", "r1", "r2"]);
  });

  it("five pages at most: one further down is said nothing, and the sixth page is never read", async () => {
    const { first, more, asked } = list(9);
    const out = await seekRating(first, more, "r5");
    expect(asked).toEqual(["p1", "p2", "p3", "p4"]);
    expect(out).toMatchObject({ found: false, gone: false, read: { next: "p5" } });
    expect((await seekRating(list(9).first, list(9).more, "r4")).found).toBe(true);
  });

  it("gone only when the list ended without it; a page that does not come stops the look and says nothing", async () => {
    const short = list(3);
    expect(await seekRating(short.first, short.more, "zz")).toMatchObject({ found: false, gone: true, read: { next: null } });
    expect(short.asked).toEqual(["p1", "p2"]);
    const broken = list(9);
    const out = await seekRating(broken.first, async (c) => (c === "p2" ? null : broken.more(c)), "zz");
    expect(out).toMatchObject({ found: false, gone: false, read: { next: "p2" } });
  });
});

describe("the board", () => {
  const draw = (over: Partial<Parameters<typeof RatingsBoard>[0]> = {}) =>
    RatingsBoard({
      summary: SUMMARY, items: [rating("a"), rating("b", { reply: "شكرا" })], next: "c/1", kind: null, base: BASE,
      load: async () => ({ rows: null, next: null, href: null }), tiles: { replyLabel: `رد ${NAME}`, replierImageUrl: PHOTO }, ...over,
    }) as unknown as El;

  it("the card, «الكل (7)» and a tab per kind with its count, the tiles, «عرض المزيد» to the next twenty", () => {
    const tree = draw();
    expect(all(tree, (e) => e.type === RatingsOverallCard)[0].props.rating).toEqual(SUMMARY.overall);
    const [tabs] = all(tree, (e) => e.type === RatingsTabs);
    expect(tabs.props).toEqual({
      selected: "all",
      tabs: [
        { key: "all", label: "الكل (7)", href: BASE }, { key: "project", label: "المشاريع (3)", href: `${BASE}?kind=project` },
        { key: "property", label: "العقارات (4)", href: `${BASE}?kind=property` }, { key: "good", label: "السلع (0)", href: `${BASE}?kind=good` },
      ],
    });
    const [more] = all(tree, (e) => e.type === AppendList);
    expect(more.props).toMatchObject({
      listClassName: RATINGS_LIST, initialNext: "c/1", initialHref: `${BASE}?after=c%2F1`, label: "عرض المزيد", failedLabel: RATINGS_WORDS.loadFailed,
    });
    expect(all(more.props.children, (e) => e.type === RatingTile).map((t) => (t.props.r as RatingView).id)).toEqual(["a", "b"]);
    // «الكل» has no kind line and no criteria.
    expect(all(tree, (e) => e.props["data-kind-line"] !== undefined)).toEqual([]);
    expect(all(tree, named("CriteriaSummary"))).toEqual([]);
  });

  it("a kind's tab: its own stars, average and line; the projects tab its criteria; a kind with none its own empty line", () => {
    const line = all(draw({ kind: "property" }), (e) => e.props["data-kind-line"] !== undefined);
    expect(line.map((l) => all(l, (e) => e.type === "span").map(words))).toEqual([["4.2", "تقييم العقارات · 4"]]);
    expect(all(draw({ kind: "project" }), named("CriteriaSummary"))).toHaveLength(1);
    expect(all(draw({ kind: "property" }), named("CriteriaSummary"))).toEqual([]);
    const empty = draw({ kind: "good", items: [], next: null });
    expect(all(empty, (e) => e.type === "p").map(words)).toEqual([KIND_WORDS.good.emptyLine]);
    expect(all(empty, (e) => e.type === AppendList)).toEqual([]);
    expect(all(empty, (e) => e.props["data-kind-line"] !== undefined)).toEqual([]);
  });

  it("«الكل» with nothing in it: the card says it, and nothing else does", () => {
    const tree = draw({ items: [], next: null });
    expect(all(tree, (e) => e.type === "p")).toEqual([]);
    expect(all(tree, (e) => e.type === AppendList)).toEqual([]);
  });

  it("a notice's rating: marked and brought into view when it is drawn; one gone is said so", () => {
    const tree = draw({ tiles: { replyLabel: "x", replierImageUrl: "", focusId: "b" } });
    expect(all(tree, (e) => e.type === RatingTile).map((t) => [(t.props.r as RatingView).id, t.props.focused])).toEqual([["a", false], ["b", true]]);
    expect(all(tree, (e) => e.type === FocusRating).map((f) => f.props.id)).toEqual(["b"]);
    expect(all(draw({ tiles: { replyLabel: "x", replierImageUrl: "", focusId: "zz" } }), (e) => e.type === FocusRating)).toEqual([]);
    expect(all(tree, (e) => e.props.role === "status")).toEqual([]);
    const gone = draw({ gone: true, tiles: { replyLabel: "x", replierImageUrl: "", focusId: "zz" } });
    expect(all(gone, (e) => e.props.role === "status").map(words)).toEqual([RATINGS_WORDS.gone]);
  });

  it("the tiles: numbered on for the stagger; read only on every page but the reader's own, where each answers and a notice's opens", () => {
    const rows = ratingRows([rating("a"), rating("b")], { replyLabel: "x", replierImageUrl: "", focusId: "b" }, 20);
    expect(all(rows, (e) => e.type === RatingTile).map((t) => [t.props.index, t.props.focused, t.props.action])).toEqual([[20, false, undefined], [21, true, undefined]]);
    expect(all(rows, (e) => e.type === AnswerableRatingTile)).toEqual([]);
    const mine = ratingRows([rating("a"), rating("b")], { replyLabel: "ردّك", replierImageUrl: PHOTO, focusId: "b", answerable: true });
    expect(all(mine, (e) => e.type === RatingTile)).toEqual([]);
    expect(all(mine, (e) => e.type === AnswerableRatingTile).map((t) => [(t.props.r as RatingView).id, t.props.focused, t.props.openAtStart, t.props.replyLabel]))
      .toEqual([["a", false, false, "ردّك"], ["b", true, true, "ردّك"]]);
  });
});

describe("one rating's tile", () => {
  const tile = (over: Partial<Parameters<typeof RatingTile>[0]> = {}) =>
    RatingTile({ r: rating("a"), replyLabel: `رد ${NAME}`, replierImageUrl: PHOTO, ...over }) as unknown as El;

  it("its address `#rating-<id>`; the one a notice named marked, the rest not", () => {
    expect(tile().props).toMatchObject({ id: "rating-a", "data-rating-id": "a", "data-focused": undefined });
    expect(all(tile(), (e) => String(e.props.className ?? "").includes("mk-focus-ring"))).toEqual([]);
    expect(tile({ focused: true }).props["data-focused"]).toBe("");
    expect(all(tile({ focused: true }), (e) => String(e.props.className ?? "").includes("mk-focus-ring"))).toHaveLength(1);
  });

  it("answered: the thread down to the answer under «رد {name}», and no way to answer; not answered: the way, no thread", () => {
    const done = tile({ r: rating("a", { reply: "شكرا لك", replyDay: "2026-11-15" }), action: "ANSWER" });
    expect(all(done, (e) => e.props["data-thread-line"] !== undefined)).toHaveLength(1);
    const [answer] = all(done, (e) => e.props["data-reply"] !== undefined);
    expect(all(answer, (e) => e.type === "span").map(words)).toEqual(expect.arrayContaining([`رد ${NAME}`, "2026-11-15"]));
    expect(all(answer, (e) => e.type === "p").map(words)).toContain("شكرا لك");
    expect(JSON.stringify(done)).not.toContain("ANSWER");
    const open = tile({ action: "ANSWER" });
    expect(all(open, (e) => e.props["data-reply"] !== undefined || e.props["data-thread-line"] !== undefined)).toEqual([]);
    expect(JSON.stringify(open)).toContain("ANSWER");
  });
});

describe("AppendList says a failed page", () => {
  const draw = (props: Record<string, unknown>) => {
    hooks.i = 0;
    return AppendList({ listClassName: RATINGS_LIST, initialNext: "c1", initialHref: "/x?after=c1", children: null, ...props } as never) as unknown as El;
  };
  const press = async (props: Record<string, unknown>) => {
    const [link] = all(draw(props), (e) => e.type === AppLink);
    (link.props.onClick as (e: unknown) => void)({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault: () => {} });
    await Promise.all(hooks.pending);
    return draw(props);
  };
  const said = (tree: El) => all(tree, (e) => e.props.role === "alert").map(words);

  it("in the words it is given, or the site's own; nothing is added and the control stays", async () => {
    expect(said(await press({ load: async () => { throw new Error("x"); }, failedLabel: LOAD_MORE_FAILED }))).toEqual(["تعذر تحميل المزيد، حاول مرة أخرى"]);
    hooks.states = [];
    expect(said(await press({ load: async () => { throw new Error("x"); } }))).toEqual(["تعذر تحميل المزيد — حدّث الصفحة وحاول مرة أخرى."]);
    hooks.states = [];
    const tree = await press({ load: async () => ({ rows: "ROWS", next: null, href: null, failed: BAD_CURSOR }), failedLabel: LOAD_MORE_FAILED });
    expect(said(tree)).toEqual(["تعذر تحميل المزيد، أعد فتح الصفحة"]);
    expect(JSON.stringify(all(tree, (e) => e.type === "ul")[0].props.children)).not.toContain("ROWS");
    expect(all(tree, (e) => e.type === AppLink).map((l) => l.props.href)).toEqual(["/x?after=c1"]);
  });

  it("a page that came is added, and nothing is said", async () => {
    const tree = await press({ load: async () => ({ rows: "ROWS", next: null, href: null }), failedLabel: LOAD_MORE_FAILED });
    expect(said(tree)).toEqual([]);
    expect(JSON.stringify(all(tree, (e) => e.type === "ul")[0].props.children)).toContain("ROWS");
    expect(isValidElement(tree)).toBe(true);
  });
});

