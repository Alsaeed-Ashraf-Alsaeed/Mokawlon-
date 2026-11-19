// منصة مقاولون — every review of one contractor, as the app lists them (B2): the profile draws six, then
// «عرض كل التقييمات (N)» opens /contractor/<slug>/reviews, «التقييمات (N)», fifteen at a time, «عرض المزيد» for the
// next fifteen, a failed page in the app's words, and the contractor's reply there as on the profile. Before it the
// site's profile drew twelve and had no way to the rest. The app's: contractor_reviews_page.dart and
// each_worker_page.dart's `_reviewsCard`. Expectations are written out; the Dart is read only to hold the words to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";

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

// The pages' server reads, stood in; the build's sign-in.
const reads = vi.hoisted(() => ({
  page: null as unknown, list: null as unknown, more: null as unknown,
  asked: [] as unknown[], mode: "api" as "api" | "firebase",
}));
vi.mock("@/lib/data/contractorPage", () => ({
  loadContractorPage: async () => reads.page,
  relatedContractors: async () => [],
  loadContractorReviews: async (address: string, after: string | null) => { reads.asked.push(["list", address, after]); return reads.list; },
  moreContractorReviews: async (account: string, cursor: string) => { reads.asked.push(["more", account, cursor]); return reads.more; },
}));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => reads.mode }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT 307 ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT 308 ${to}`); },
}));

// C2's resolution and body, stood in for the Postgres loaders; C3 runs for real against a stand-in database.
const c2 = vi.hoisted(() => ({ hit: null as unknown, detail: null as unknown }));
vi.mock("../../../../backend/core/src/contractor-detail.ts", async (orig) => ({
  ...(await orig<object>()),
  resolveContractor: async () => c2.hit,
  contractorById: async () => c2.detail,
}));

import {
  ALL_REVIEWS_LINK, BAD_CURSOR, LOAD_MORE, LOAD_MORE_FAILED, REVIEWS_ON_PROFILE, allReviewsLink, reviewsCount, reviewsTitle,
} from "@/lib/models/allReviews";
import { contractorDetailFromCore, detailFromUser } from "@/lib/models/contractorDetail";
import { userFromJson } from "@/lib/models/user";
import { contractorPageFromPostgres, contractorReviewsFromPostgres, reviewsPage } from "@/lib/data/contractorPagePostgres";
import { makePlaces } from "@/lib/data/placeCatalogue";
import { makeTrades } from "@/lib/data/tradeCatalogue";
import { AppendList } from "@/components/layout/AppendList";
import { ReviewItem, Reviews, REVIEWS_LIST } from "@/components/Reviews";
import { AppLink } from "@/components/nav/AppLink";
import { SeeAll } from "@/components/SeeAll";
import { ContractorReply } from "@/components/ContractorReply";
import { ReviewReply } from "@/components/ReviewReply";
import { encodeCursor } from "../../../../backend/core/src/cursor.ts";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";
import type { Review as CoreReview } from "../../../../backend/core/src/contractor-reviews.ts";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const words = (el: El) => [el.props.children].flat(4).filter((c) => typeof c === "string").join("").trim();

const ACCOUNT = "01890a5d-ac96-774b-bcce-b302099d0001";
const SLUG = "moassasat-albinaa-7h3k";
const PROFILE = `/contractor/${SLUG}`;
// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = "+966552170006";

const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: ACCOUNT, slug: SLUG, matchedBy: "slug", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1, regionId: 1,
  verified: false, nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true,
  ratingCount: 39, ratingAvg: 4.5, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
  trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
  portfolio: [], portfolioTotal: 0, jobsDoneCount: 0, overall: { count: 39, avg: 4.5 }, ...over,
});
const coreReview = (i: number): CoreReview => ({
  id: `r${i}`, rate: 5, body: `نص ${i}`, reply: null, repliedAt: null, writtenAt: "2026-01-02T07:00:00.000Z",
  raterName: `عميل ${i}`, legacy: false, criteria: {},
});
const reviews = (n: number) => Array.from({ length: n }, (_, i) => coreReview(i + 1));
const names = { trades: ["سباك"], city: "الرياض" };

/** C3's rows as Postgres answers them, newest first, one day apart. */
const uuid = (i: number) => `01890a5d-ac96-774b-bcce-b302099f${String(i).padStart(4, "0")}`;
const day = (i: number) => `2026-01-${String(31 - i).padStart(2, "0")}`;
const c3Row = (i: number) => ({
  id: uuid(i), rate: 4, body: `نص ${i}`, reply: i === 1 ? "شكرا" : null, replied_at: null,
  written_at: new Date(`${day(i)}T00:00:00Z`), legacy: false, criteria: {}, rater_name: `عميل ${i}`,
  sort_key: `${day(i)} 00:00:00+00`,
});
/** A database answering C3 with `n` rows (C3 asks for one past its page), and what it was asked. */
function c3Db(n: number) {
  const asked: { sql: string; params: unknown[] }[] = [];
  return {
    asked,
    db: {
      query: async (sql: string, params: unknown[] = []) => {
        asked.push({ sql, params });
        if (/FROM review_feed/.test(sql)) return { rows: Array.from({ length: n }, (_, i) => c3Row(i + 1)) };
        return { rows: [] };
      },
    },
  };
}

beforeEach(() => {
  hooks.states = []; hooks.i = 0; hooks.pending = [];
  reads.page = null; reads.list = null; reads.more = null; reads.asked = []; reads.mode = "api";
  c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "slug" }; c2.detail = core();
});

describe("the words and the rule are the app's", () => {
  it("as the site says them", () => {
    expect(REVIEWS_ON_PROFILE).toBe(6);
    expect(ALL_REVIEWS_LINK).toBe("عرض كل التقييمات");
    expect(LOAD_MORE).toBe("عرض المزيد");
    expect(LOAD_MORE_FAILED).toBe("تعذر تحميل المزيد، حاول مرة أخرى");
    expect(BAD_CURSOR).toBe("تعذر تحميل المزيد، أعد فتح الصفحة");
  });

  // Since 12 Nov 2026 the app's list says it holds project reviews: «تقييمات المشاريع (N)», «عرض كل تقييمات المشاريع (N)»,
  // «لا توجد تقييمات مشاريع بعد» (mokawlon-25's crop of a contractor's page; taker). The site is paused (owner, 12 Nov 2026:
  // «forget about the site we will do everything in the app only») and keeps «التقييمات (N)», «عرض كل التقييمات» and
  // «لا توجد تقييمات بعد»: where the two differ, the pins below record the app's words for whoever takes the site up again.
  it("held to the Dart", () => {
    const list = dart("ui/pages/contractor_reviews_page.dart");
    expect(list).toContain("const int kReviewsOnProfile = 6;");
    expect(list).toContain("const String kAllReviewsLink = 'عرض كل تقييمات المشاريع';");
    expect(list).toContain("const String kProjectReviewsTitle = 'تقييمات المشاريع';");
    expect(list).toContain("const String kLoadMore = 'عرض المزيد';");
    expect(list).toContain("const String kLoadMoreFailed = 'تعذر تحميل المزيد، حاول مرة أخرى';");
    expect(list).toContain("'$kProjectReviewsTitle ($total)'");
    expect(list).toContain("final int total = widget.total > _reviews.length ? widget.total : _reviews.length;");
    expect(dart("data/api/api_messages.dart")).toContain("'bad_cursor': 'تعذر تحميل المزيد، أعد فتح الصفحة',");
    const profile = dart("ui/pages/each_worker_page.dart");
    expect(profile).toContain("for (final RateModel review in reviews.take(kReviewsOnProfile))");
    expect(profile).toContain("bool get _hasMoreReviews => reviews.length > kReviewsOnProfile || (_drawingServed && _reviewsCursor != null);");
    expect(profile).toContain("_seeAll('$kAllReviewsLink (${eachWorker!.reviewCount > reviews.length ? eachWorker!.reviewCount : reviews.length})', _openAllReviews)");
  });

  it("the link: past six in hand, or another page; the count is the served one, or what is in hand when more", () => {
    expect(allReviewsLink(PROFILE, 39, 15, "c")).toEqual({ href: `${PROFILE}/reviews`, label: "عرض كل التقييمات (39)" });
    expect(allReviewsLink(PROFILE, 4, 7, null)).toEqual({ href: `${PROFILE}/reviews`, label: "عرض كل التقييمات (7)" });
    expect(allReviewsLink(PROFILE, 6, 6, "c")).toEqual({ href: `${PROFILE}/reviews`, label: "عرض كل التقييمات (6)" });
    expect(allReviewsLink(PROFILE, 6, 6, null)).toBeNull();
    expect(allReviewsLink(PROFILE, 9, 0, null)).toBeNull();
    expect(reviewsCount(39, 15)).toBe(39);
    expect(reviewsCount(3, 15)).toBe(15);
    expect(reviewsTitle(39, 15)).toBe("التقييمات (39)");
    expect(reviewsTitle(0, 2)).toBe("التقييمات (2)");
  });
});

describe("the profile draws six, then the link", () => {
  it("from Postgres: the first six of the page held, and the link to the list", () => {
    const v = contractorDetailFromCore(core({ ratingCount: 4 }), reviews(7), names);
    expect(v.reviews.map((r) => r.id)).toEqual(["r1", "r2", "r3", "r4", "r5", "r6"]);
    expect(v.allReviews).toEqual({ href: `${PROFILE}/reviews`, label: "عرض كل التقييمات (7)" });
  });

  it("six or fewer and no page after: all of them, and no link; another page: the link", () => {
    expect(contractorDetailFromCore(core(), reviews(6), names).allReviews).toBeNull();
    expect(contractorDetailFromCore(core(), reviews(6), names).reviews).toHaveLength(6);
    expect(contractorDetailFromCore(core(), reviews(3), names, "next").allReviews)
      .toEqual({ href: `${PROFILE}/reviews`, label: "عرض كل التقييمات (39)" });
  });

  it("from Firestore: the twelve it reads, and no link (that build goes whole)", () => {
    const u = userFromJson({ name: "x", services: [], projects: [], jobsDone: [] }, PHONE);
    const twelve = Array.from({ length: 12 }, (_, i) => ({
      id: `f${i}`, raterPhone: "", raterName: "", raterImageUrl: "", rate: 5, body: "", date: "", reply: "", replyDate: "",
    }));
    const v = detailFromUser(u, twelve);
    expect(v.reviews).toHaveLength(12);
    expect(v.allReviews).toBeNull();
  });

  it("the Postgres page asks C3 for its page of fifteen and hands on the cursor", async () => {
    const { db, asked } = c3Db(16);
    const places = makePlaces(async () => ({ regions: [], cities: [{ id: 1, name: "الرياض", regionId: 1, isRegion: true }], districts: [] }));
    const trades = makeTrades(async () => [{ id: 7, label: "سباك" }]);
    const page = await contractorPageFromPostgres(db, places, trades, SLUG);
    const c3 = asked.find((a) => /FROM review_feed/.test(a.sql))!;
    expect(c3.params.at(-1)).toBe(16);
    if (page.kind !== "page") throw new Error(page.kind);
    expect(page.view.reviews).toHaveLength(6);
    expect(page.view.allReviews).toEqual({ href: `${PROFILE}/reviews`, label: "عرض كل التقييمات (39)" });
  });

  it("the profile draws the link under the reviews, and no link where the view has none", async () => {
    const { default: Page } = await import("@/app/contractor/[address]/page");
    const linkTo = async (view: unknown) => {
      reads.page = { kind: "page", view };
      const tree = await Page({ params: Promise.resolve({ address: SLUG }) } as never);
      // The profile's footer (SeeAll), run as the function it is: the link it draws.
      return all(tree, (e) => e.type === SeeAll && e.props.href === `${PROFILE}/reviews`)
        .flatMap((e) => all(SeeAll(e.props as never), (l) => l.type === AppLink && l.props.href === `${PROFILE}/reviews`));
    };
    const drawn = contractorDetailFromCore(core(), reviews(7), names);
    const [link] = await linkTo(drawn);
    expect(words(link)).toBe("عرض كل التقييمات (39)");
    reads.page = { kind: "page", view: drawn };
    const tree = await Page({ params: Promise.resolve({ address: SLUG }) } as never);
    expect((all(tree, (e) => e.type === Reviews)[0].props.reviews as unknown[]).length).toBe(6);
    expect(await linkTo(contractorDetailFromCore(core(), reviews(6), names))).toEqual([]);
  });
});

describe("the list's reads (Postgres)", () => {
  it("the slug: the name, the served count, the account, one C3 page from the newest", async () => {
    const { db, asked } = c3Db(16);
    const out = await contractorReviewsFromPostgres(db, SLUG, null);
    if (out.kind !== "page") throw new Error(out.kind);
    expect({ ...out, reviews: out.reviews.length }).toEqual({
      kind: "page", profilePath: PROFILE, name: "مؤسسة البناء", served: 39, accountId: ACCOUNT, reviews: 15,
      nextCursor: encodeCursor("newest", `${day(15)} 00:00:00+00`, uuid(15)),
    });
    expect(out.reviews[0]).toMatchObject({ id: uuid(1), raterName: "عميل 1", rate: 4, body: "نص 1", reply: "شكرا", raterKey: null });
    expect(asked.filter((a) => /FROM review_feed/.test(a.sql))).toHaveLength(1);
    expect(asked[0].params).toEqual([ACCOUNT, 16]);
  });

  it("from a cursor: the page after it", async () => {
    const { db, asked } = c3Db(3);
    const cursor = encodeCursor("newest", `${day(15)} 00:00:00+00`, uuid(15));
    const out = await contractorReviewsFromPostgres(db, SLUG, cursor);
    if (out.kind !== "page") throw new Error(out.kind);
    expect(out.nextCursor).toBeNull();
    expect(asked[0].sql).toContain("(r.written_at, r.id) <");
    expect(asked[0].params).toEqual([ACCOUNT, `${day(15)} 00:00:00+00`, uuid(15), 16]);
  });

  it("any address but the slug goes to the slug's list; nobody, or blank, is missing", async () => {
    const { db } = c3Db(0);
    c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "legacy" };
    expect(await contractorReviewsFromPostgres(db, PHONE, null)).toEqual({ kind: "redirect", to: `${PROFILE}/reviews` });
    c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "id" };
    expect(await contractorReviewsFromPostgres(db, ACCOUNT, null)).toEqual({ kind: "redirect", to: `${PROFILE}/reviews` });
    c2.hit = null;
    expect(await contractorReviewsFromPostgres(db, "nobody", null)).toEqual({ kind: "missing" });
    expect(await contractorReviewsFromPostgres(db, "  ", null)).toEqual({ kind: "missing" });
    c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "slug" }; c2.detail = null;
    expect(await contractorReviewsFromPostgres(db, SLUG, null)).toEqual({ kind: "missing" });
  });

  it("a cursor C3 did not mint starts the list again; a nameless contractor is «مقاول»", async () => {
    const { db } = c3Db(2);
    expect(await contractorReviewsFromPostgres(db, SLUG, "garbage")).toEqual({ kind: "restart", to: `${PROFILE}/reviews` });
    c2.detail = core({ name: "  " });
    const out = await contractorReviewsFromPostgres(db, SLUG, null);
    expect(out.kind === "page" && out.name).toBe("مقاول");
  });

  it("«عرض المزيد»'s page: the next fifteen; a refused cursor is null; any other failure is not swallowed", async () => {
    const { db } = c3Db(16);
    const page = await reviewsPage(db, ACCOUNT, encodeCursor("newest", `${day(1)} 00:00:00+00`, uuid(1)));
    expect(page?.reviews).toHaveLength(15);
    expect(await reviewsPage(db, ACCOUNT, "garbage")).toBeNull();
    const broken = { query: async () => { throw new Error("down"); } };
    await expect(reviewsPage(broken, ACCOUNT, null)).rejects.toThrow("down");
  });
});

describe("the list's page", () => {
  const list = (over: Record<string, unknown> = {}) => ({
    kind: "page", profilePath: PROFILE, name: "مؤسسة البناء", served: 39, accountId: ACCOUNT,
    reviews: [{ id: "a", raterName: "عميل", raterImageUrl: "", rate: 5, body: "", when: null, reply: null, raterKey: null }],
    nextCursor: "c/1+", ...over,
  });
  const render = async (after?: string) => {
    const { default: Page } = await import("@/app/contractor/[address]/reviews/page");
    return Page({ params: Promise.resolve({ address: SLUG }), searchParams: Promise.resolve(after ? { after } : {}) } as never);
  };

  it("«التقييمات (N)», the reviews, and «عرض المزيد» as a link to the next page, failing in the app's words", async () => {
    reads.list = list();
    const tree = await render();
    expect(words(all(tree, (e) => e.type === "h1")[0])).toBe("التقييمات (39)");
    const [more] = all(tree, (e) => e.type === AppendList);
    expect(more.props).toMatchObject({
      listClassName: REVIEWS_LIST, initialNext: "c/1+", initialHref: `${PROFILE}/reviews?after=c%2F1%2B`,
      label: "عرض المزيد", failedLabel: "تعذر تحميل المزيد، حاول مرة أخرى",
    });
    const items = all(more.props.children, (e) => e.type === ReviewItem);
    expect(items.map((i) => i.props.replyAs)).toEqual([{ from: "api", account: ACCOUNT }]);
    expect(reads.asked).toEqual([["list", SLUG, null]]);
  });

  it("a later page is read from its cursor; no reply widget in a Firebase build", async () => {
    reads.list = list({ nextCursor: null });
    reads.mode = "firebase";
    const tree = await render("c/1+");
    expect(reads.asked).toEqual([["list", SLUG, "c/1+"]]);
    const [more] = all(tree, (e) => e.type === AppendList);
    expect(more.props.initialHref).toBeNull();
    expect(all(more.props.children, (e) => e.type === ReviewItem).map((i) => i.props.replyAs)).toEqual([null]);
  });

  it("«عرض المزيد»: the next page drawn as reviews, or the API's words for a cursor it refuses", async () => {
    reads.list = list();
    const [more] = all(await render(), (e) => e.type === AppendList);
    const load = more.props.load as (c: string) => Promise<{ rows: ReactNode; next: string | null; href: string | null; failed?: string }>;
    reads.more = { reviews: [{ id: "b", raterName: "", raterImageUrl: "", rate: 3, body: "", when: null, reply: null, raterKey: null }], nextCursor: "c/2" };
    const page = await load("c/1+");
    expect(reads.asked.at(-1)).toEqual(["more", ACCOUNT, "c/1+"]);
    expect(all(page.rows, (e) => e.type === ReviewItem).map((i) => [(i.props.review as { id: string }).id, i.props.replyAs]))
      .toEqual([["b", { from: "api", account: ACCOUNT }]]);
    expect([page.next, page.href, page.failed]).toEqual(["c/2", `${PROFILE}/reviews?after=c%2F2`, undefined]);
    reads.more = { reviews: [], nextCursor: null };
    expect(await load("c/2")).toEqual({ rows: [], next: null, href: null });
    reads.more = null;
    expect(await load("bad")).toEqual({ rows: null, next: null, href: null, failed: "تعذر تحميل المزيد، أعد فتح الصفحة" });
  });

  it("no reviews: the empty line, no list", async () => {
    reads.list = list({ reviews: [], nextCursor: null, served: 0 });
    const tree = await render();
    expect(all(tree, (e) => e.type === AppendList)).toEqual([]);
    expect(all(tree, (e) => e.type === Reviews)[0].props.reviews).toEqual([]);
  });

  it("another address goes for good, a bad cursor starts again, nobody is not found", async () => {
    reads.list = { kind: "redirect", to: `${PROFILE}/reviews` };
    await expect(render()).rejects.toThrow(`NEXT_REDIRECT 308 ${PROFILE}/reviews`);
    reads.list = { kind: "restart", to: `${PROFILE}/reviews` };
    await expect(render("bad")).rejects.toThrow(`NEXT_REDIRECT 307 ${PROFILE}/reviews`);
    reads.list = { kind: "missing" };
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("its metadata: the list's own canonical; a later page followed, not indexed", async () => {
    const { generateMetadata } = await import("@/app/contractor/[address]/reviews/page");
    const meta = (after?: string) => generateMetadata({ params: Promise.resolve({ address: SLUG }), searchParams: Promise.resolve(after ? { after } : {}) } as never);
    reads.list = list();
    expect(await meta()).toMatchObject({ title: "التقييمات (39) — مؤسسة البناء", alternates: { canonical: `${PROFILE}/reviews` }, robots: undefined });
    expect((await meta("c/1+")).robots).toEqual({ index: false, follow: true });
    reads.list = { kind: "missing" };
    expect(await meta()).toEqual({ title: "مقاول غير موجود", robots: { index: false } });
  });
});

describe("one review, as the profile and the list draw it", () => {
  const review = (over: Record<string, unknown> = {}) => ({ id: "a", raterName: "عميل", raterImageUrl: "", rate: 5, body: "ممتاز", when: null, reply: null, raterKey: null, ...over });
  const SUBJECT = { from: "api", account: ACCOUNT } as const;

  it("no reviews: «لا توجد تقييمات بعد» (the app's words until 12 Nov 2026), and no invitation saying when a review opens", () => {
    // The site's own line went on «— كن أول من يقيّم بعد قبول عرضه على مشروعك», which said a review opens with the
    // hire; it opens once the hire has ended (0389, item 13), and the app's card says the four words alone.
    const drawn = Reviews({ reviews: [], replyAs: null }) as unknown as El;
    expect(all(drawn, (e) => e.type === "p").map(words)).toEqual(["لا توجد تقييمات بعد"]);
    // The app's card now says «لا توجد تقييمات مشاريع بعد» (see "held to the Dart"); the site keeps its four words.
    expect(dart("ui/pages/each_worker_page.dart")).toContain("              kProjectReviewsNone,");
    expect(dart("ui/pages/contractor_reviews_page.dart")).toContain("const String kProjectReviewsNone = 'لا توجد تقييمات مشاريع بعد';");
  });

  it("an answered review: the contractor's answer under «رد المقاول», and no way to answer again", () => {
    const tree = ReviewItem({ review: review({ reply: "شكرا لك" }), replyAs: SUBJECT }) as unknown as El;
    const [answer] = all(tree, (e) => e.type === ContractorReply);
    expect(answer.props.text).toBe("شكرا لك");
    expect(all(tree, (e) => e.type === ReviewReply)).toEqual([]);
    const drawn = ContractorReply({ text: "شكرا لك" }) as unknown as El;
    expect(all(drawn, (e) => e.type === "p").map(words)).toEqual(["رد المقاول", "شكرا لك"]);
  });

  it("one not answered: the way to answer, for the reviewed contractor; nothing drawn as an answer", () => {
    const tree = ReviewItem({ review: review(), replyAs: SUBJECT }) as unknown as El;
    expect(all(tree, (e) => e.type === ContractorReply)).toEqual([]);
    expect(all(tree, (e) => e.type === ReviewReply).map((e) => e.props)).toEqual([{ subject: SUBJECT, review: { id: "a", raterKey: null } }]);
  });
});

describe("AppendList says a failed page", () => {
  const draw = (props: Record<string, unknown>) => {
    hooks.i = 0;
    return AppendList({ listClassName: REVIEWS_LIST, initialNext: "c1", initialHref: "/x?after=c1", children: null, ...props } as never) as unknown as El;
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
