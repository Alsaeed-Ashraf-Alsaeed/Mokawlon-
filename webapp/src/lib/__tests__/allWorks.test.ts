// منصة مقاولون — every past work of one contractor, as the app lists them (B2, works half): the profile's shelf holds
// twelve, «الأعمال السابقة (N)», and «عرض كل الأعمال (N)» under it opens /contractor/<slug>/works, fifteen at a time,
// «عرض المزيد» for the next fifteen; a first page that did not come, «تعذر تحميل الأعمال» and «إعادة المحاولة»; none,
// «لم يضف المقاول أعمالاً بعد». Before it the site's profile said «(23)», drew twelve and had no way to the rest. The
// app's: contractor_works_page.dart and each_worker_page.dart's `_projectsSection`. Expectations are written out; the
// Dart is read only to hold the words to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink() { return null; } }));
vi.mock("@/components/Busy", () => ({ Spinner: function Spinner() { return null; } }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));

// The pages' server reads, stood in.
const reads = vi.hoisted(() => ({ page: null as unknown, list: null as unknown, more: null as unknown, asked: [] as unknown[] }));
vi.mock("@/lib/data/contractorPage", () => ({
  loadContractorPage: async () => reads.page,
  relatedContractors: async () => [],
  loadContractorWorks: async (address: string, after: string | null) => { reads.asked.push(["list", address, after]); return reads.list; },
  moreContractorWorks: async (account: string, cursor: string) => { reads.asked.push(["more", account, cursor]); return reads.more; },
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT 307 ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT 308 ${to}`); },
}));

// C2's resolution and body, stood in for the Postgres loaders; C4 runs for real against a stand-in database.
const c2 = vi.hoisted(() => ({ hit: null as unknown, detail: null as unknown }));
vi.mock("../../../../backend/core/src/contractor-detail.ts", async (orig) => ({
  ...(await orig<object>()),
  resolveContractor: async () => c2.hit,
  contractorById: async () => c2.detail,
}));

import {
  ALL_WORKS_LINK, NO_WORKS, RETRY, WORKS_TITLE, WORKS_UNREADABLE, allWorksLink, worksCount, worksTitle,
} from "@/lib/models/allWorks";
import { contractorDetailFromCore, detailFromUser } from "@/lib/models/contractorDetail";
import { userFromJson } from "@/lib/models/user";
import { contractorWorksFromPostgres, worksPage } from "@/lib/data/contractorPagePostgres";
import { AppendList } from "@/components/layout/AppendList";
import { WorkTile, WORKS_GRID } from "@/components/WorkTile";
import { SeeAll } from "@/components/SeeAll";
import { AppLink } from "@/components/nav/AppLink";
import { encodeCursor } from "../../../../backend/core/src/cursor.ts";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";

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
const uuid = (i: number) => `01890a5d-ac96-774b-bcce-b302099f${String(i).padStart(4, "0")}`;
const day = (i: number) => `2026-01-${String(31 - i).padStart(2, "0")}`;

/** One of C2's shelf, which carries its place on the shelf as C4's does not. */
const work = (i: number): CoreDetail["portfolio"][number] => ({
  id: uuid(i), ordinal: i, title: `عمل ${i}`, note: "", imageUrl: `https://files.mokawlon.com/public/images/w${i}.webp`,
  photos: [`https://files.mokawlon.com/public/images/w${i}.webp`], tradeIds: [], cityId: 1, completedOn: null,
});
const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: ACCOUNT, slug: SLUG, matchedBy: "slug", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1, regionId: 1,
  verified: false, nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true,
  ratingCount: 0, ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
  trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
  portfolio: Array.from({ length: 12 }, (_, i) => work(i + 1)), portfolioTotal: 23, jobsDoneCount: 0,
  overall: { count: 0, avg: null }, ...over,
});
const names = { trades: ["سباكة"], city: "الرياض" };

/** C4's rows as the database hands them back (C4 asks for one past its page). */
const c4Row = (i: number) => ({
  id: uuid(i), title: `عمل ${i}`, note: "", image_url: `https://files.mokawlon.com/public/images/w${i}.webp`,
  created_at: new Date(`${day(i)}T00:00:00Z`), completed_on: null, sort_key: `${day(i)} 00:00:00+00`,
  photos: null, trade_ids: [], city_id: 1,
});
/** A database answering C4 with `n` rows, or failing, and what it was asked. */
function c4Db(n: number | "fails") {
  const asked: { sql: string; params: unknown[] }[] = [];
  return {
    asked,
    db: {
      query: async (sql: string, params: unknown[] = []) => {
        asked.push({ sql, params });
        if (/FROM contractor_portfolio/.test(sql)) {
          if (n === "fails") throw new Error("connection reset");
          return { rows: Array.from({ length: n }, (_, i) => c4Row(i + 1)) };
        }
        return { rows: [] };
      },
    },
  };
}

beforeEach(() => {
  reads.page = null; reads.list = null; reads.more = null; reads.asked = [];
  c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "slug" }; c2.detail = core();
});

describe("the words and the rule are the app's", () => {
  it("as the site says them", () => {
    expect([WORKS_TITLE, ALL_WORKS_LINK, WORKS_UNREADABLE, RETRY, NO_WORKS]).toEqual([
      "الأعمال السابقة", "عرض كل الأعمال", "تعذر تحميل الأعمال", "إعادة المحاولة", "لم يضف المقاول أعمالاً بعد",
    ]);
  });

  it("held to the Dart", () => {
    const list = dart("ui/pages/contractor_works_page.dart");
    const profile = dart("ui/pages/each_worker_page.dart");
    expect(list).toContain("const String kAllWorksLink = 'عرض كل الأعمال';");
    expect(list).toContain("const String kWorksUnreadable = 'تعذر تحميل الأعمال';");
    expect(list).toContain("TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),");
    expect(list).toContain("child: Text('لم يضف المقاول أعمالاً بعد',");
    expect(list).toContain("final int total = widget.total > _rows.length ? widget.total : _rows.length;");
    expect(list).toContain("appBar: AppTheme.appBar(context, 'الأعمال السابقة ($total)'),");
    expect(profile).toContain("final int total = eachWorker!.portfolioCount > projects.length ? eachWorker!.portfolioCount : projects.length;");
    expect(profile).toContain("title: 'الأعمال السابقة ($total)',");
    expect(profile).toContain("footer: total > projects.length ? _seeAll('$kAllWorksLink ($total)', () => _openAllWorks(total)) : null,");
    expect(profile).toMatch(/title: 'الأعمال السابقة',\s+icon: Icons\.photo_library_outlined,\s+child: Text\(\s+'لم يضف المقاول أعمالاً بعد',/);
  });

  it("the count is the served one, or what is in hand when more; the link only past what is in hand", () => {
    expect([worksCount(23, 12), worksCount(3, 5), worksCount(0, 0)]).toEqual([23, 5, 0]);
    expect(worksTitle(23, 12)).toBe("الأعمال السابقة (23)");
    expect(allWorksLink(PROFILE, 23, 12)).toEqual({ href: `${PROFILE}/works`, label: "عرض كل الأعمال (23)" });
    expect(allWorksLink(PROFILE, 13, 12)).toEqual({ href: `${PROFILE}/works`, label: "عرض كل الأعمال (13)" });
    expect([allWorksLink(PROFILE, 12, 12), allWorksLink(PROFILE, 3, 5), allWorksLink(PROFILE, 0, 0)]).toEqual([null, null, null]);
  });
});

describe("the profile: the count, the shelf, then the link", () => {
  it("from Postgres: twelve of twenty-three, and the link to the list; twelve of twelve, none", () => {
    expect(contractorDetailFromCore(core(), [], names).allWorks).toEqual({ href: `${PROFILE}/works`, label: "عرض كل الأعمال (23)" });
    expect(contractorDetailFromCore(core({ portfolioTotal: 12 }), [], names).allWorks).toBeNull();
  });

  it("from Firestore: every work it reads, and no link (that build goes whole)", () => {
    const u = userFromJson({ phone: PHONE, name: "x", type: "worker", projects: [{ name: "a", imageUrl: "https://x/a.jpg" }] });
    expect(detailFromUser(u, []).allWorks).toBeNull();
  });

  const draw = async (view: unknown) => {
    const { default: Page } = await import("@/app/contractor/[address]/page");
    reads.page = { kind: "page", view };
    return Page({ params: Promise.resolve({ address: SLUG }) } as never);
  };
  const section = (tree: unknown, title: string) =>
    all(tree, (e) => typeof e.type === "function" && (e.type as { name: string }).name === "Section" && e.props.title === title);

  it("draws «الأعمال السابقة (23)», the twelve, and «عرض كل الأعمال (23)» under them", async () => {
    const tree = await draw(contractorDetailFromCore(core(), [], names));
    const [s] = section(tree, "الأعمال السابقة (23)");
    expect(all(s, (e) => e.type === "ul")[0].props.className).toBe(WORKS_GRID);
    expect(all(s, (e) => e.type === WorkTile)).toHaveLength(12);
    const [see] = all(s, (e) => e.type === SeeAll);
    expect(see.props).toEqual({ href: `${PROFILE}/works`, label: "عرض كل الأعمال (23)" });
    const [link] = all(SeeAll(see.props as never), (e) => e.type === AppLink);
    expect([link.props.href, words(link)]).toEqual([`${PROFILE}/works`, "عرض كل الأعمال (23)"]);
  });

  it("all of them in hand: the count, no link; none: the section and the app's words", async () => {
    const all12 = await draw(contractorDetailFromCore(core({ portfolioTotal: 12 }), [], names));
    const [s] = section(all12, "الأعمال السابقة (12)");
    expect(all(s, (e) => e.type === SeeAll)).toEqual([]);
    // A served count below the shelf: the shelf's, as the app writes it.
    expect(section(await draw(contractorDetailFromCore(core({ portfolioTotal: 0 }), [], names)), "الأعمال السابقة (12)")).toHaveLength(1);
    const none = await draw(contractorDetailFromCore(core({ portfolio: [], portfolioTotal: 0 }), [], names));
    const [empty] = section(none, "الأعمال السابقة");
    expect(all(empty, (e) => e.type === "p").map(words)).toEqual(["لم يضف المقاول أعمالاً بعد"]);
    expect(all(empty, (e) => e.type === WorkTile)).toEqual([]);
  });
});

describe("the list's reads (Postgres)", () => {
  it("the slug: the name, the served count, the account, one C4 page of fifteen from the newest", async () => {
    const { db, asked } = c4Db(16);
    const out = await contractorWorksFromPostgres(db, SLUG, null);
    if (out.kind !== "page") throw new Error(out.kind);
    expect({ ...out, works: out.works?.length }).toEqual({
      kind: "page", profilePath: PROFILE, name: "مؤسسة البناء", served: 23, accountId: ACCOUNT, works: 15,
      nextCursor: encodeCursor("newest", `${day(15)} 00:00:00+00`, uuid(15)),
    });
    expect(out.works?.[0]).toEqual({
      imageUrl: "https://files.mokawlon.com/public/images/w1.webp", title: "عمل 1", note: "", when: null, photoCount: 1,
      href: `/ideas/${uuid(1)}`,
    });
    const c4 = asked.filter((a) => /FROM contractor_portfolio/.test(a.sql));
    expect(c4.map((a) => a.params)).toEqual([[ACCOUNT, 16]]);
  });

  it("from a cursor: the page after it; the last page has no cursor", async () => {
    const { db, asked } = c4Db(3);
    const cursor = encodeCursor("newest", `${day(15)} 00:00:00+00`, uuid(15));
    const out = await contractorWorksFromPostgres(db, SLUG, cursor);
    if (out.kind !== "page") throw new Error(out.kind);
    expect([out.works?.length, out.nextCursor]).toEqual([3, null]);
    expect(asked.at(-1)?.params).toEqual([ACCOUNT, `${day(15)} 00:00:00+00`, uuid(15), 16]);
  });

  it("any address but the slug goes to the slug's list; nobody, or blank, is missing", async () => {
    const { db } = c4Db(0);
    c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "legacy" };
    expect(await contractorWorksFromPostgres(db, PHONE, null)).toEqual({ kind: "redirect", to: `${PROFILE}/works` });
    c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "id" };
    expect(await contractorWorksFromPostgres(db, ACCOUNT, null)).toEqual({ kind: "redirect", to: `${PROFILE}/works` });
    c2.hit = null;
    expect(await contractorWorksFromPostgres(db, "nobody", null)).toEqual({ kind: "missing" });
    expect(await contractorWorksFromPostgres(db, "  ", null)).toEqual({ kind: "missing" });
    c2.hit = { id: ACCOUNT, slug: SLUG, matchedBy: "slug" }; c2.detail = null;
    expect(await contractorWorksFromPostgres(db, SLUG, null)).toEqual({ kind: "missing" });
  });

  it("a cursor C4 did not mint starts the list again; a nameless contractor is «مقاول»", async () => {
    const { db } = c4Db(0);
    expect(await contractorWorksFromPostgres(db, SLUG, "garbage")).toEqual({ kind: "restart", to: `${PROFILE}/works` });
    c2.detail = core({ name: "  " });
    expect(await contractorWorksFromPostgres(db, SLUG, null)).toMatchObject({ kind: "page", name: "مقاول", works: [] });
  });

  it("C4 not answering is the app's unreadable page, the name and the count still drawn", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const out = await contractorWorksFromPostgres(c4Db("fails").db, SLUG, null);
    expect(out).toEqual({ kind: "page", profilePath: PROFILE, name: "مؤسسة البناء", served: 23, accountId: ACCOUNT, works: null, nextCursor: null });
    expect(err).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });

  it("«عرض المزيد»'s page: the next fifteen; a refused cursor is null; any other failure is not swallowed", async () => {
    const at = encodeCursor("newest", `${day(15)} 00:00:00+00`, uuid(15));
    const out = await worksPage(c4Db(2).db, ACCOUNT, at);
    expect([out?.works.map((w) => w.title), out?.nextCursor]).toEqual([["عمل 1", "عمل 2"], null]);
    expect(await worksPage(c4Db(2).db, ACCOUNT, "garbage")).toBeNull();
    await expect(worksPage(c4Db("fails").db, ACCOUNT, at)).rejects.toThrow("connection reset");
  });
});

describe("the list's page", () => {
  const tile = { imageUrl: "https://files.mokawlon.com/public/images/a.webp", title: "أ", note: "", when: null, photoCount: 1, href: "/ideas/a" };
  const list = (over: Record<string, unknown> = {}) => ({
    kind: "page", profilePath: PROFILE, name: "مؤسسة البناء", served: 23, accountId: ACCOUNT, works: [tile],
    nextCursor: "c/1+", ...over,
  });
  const render = async (after?: string) => {
    const { default: Page } = await import("@/app/contractor/[address]/works/page");
    return Page({ params: Promise.resolve({ address: SLUG }), searchParams: Promise.resolve(after ? { after } : {}) } as never);
  };

  it("«الأعمال السابقة (N)», the works, and «عرض المزيد» as a link to the next page, failing in the app's words", async () => {
    reads.list = list();
    const tree = await render();
    expect(words(all(tree, (e) => e.type === "h1")[0])).toBe("الأعمال السابقة (23)");
    const [more] = all(tree, (e) => e.type === AppendList);
    expect(more.props).toMatchObject({
      listClassName: WORKS_GRID, initialNext: "c/1+", initialHref: `${PROFILE}/works?after=c%2F1%2B`,
      label: "عرض المزيد", failedLabel: "تعذر تحميل المزيد، حاول مرة أخرى",
    });
    expect(all(more.props.children, (e) => e.type === WorkTile).map((i) => i.props.work)).toEqual([tile]);
    expect(reads.asked).toEqual([["list", SLUG, null]]);
  });

  it("a later page is read from its cursor; the count is what is in hand when more", async () => {
    reads.list = list({ nextCursor: null, served: 0 });
    const tree = await render("c/1+");
    expect(reads.asked).toEqual([["list", SLUG, "c/1+"]]);
    expect(words(all(tree, (e) => e.type === "h1")[0])).toBe("الأعمال السابقة (1)");
    expect(all(tree, (e) => e.type === AppendList)[0].props.initialHref).toBeNull();
  });

  it("«عرض المزيد»: the next page drawn as works, or the API's words for a cursor it refuses", async () => {
    reads.list = list();
    const [more] = all(await render(), (e) => e.type === AppendList);
    const load = more.props.load as (c: string) => Promise<{ rows: ReactNode; next: string | null; href: string | null; failed?: string }>;
    reads.more = { works: [{ ...tile, title: "ب", href: "/ideas/b" }], nextCursor: "c/2" };
    const page = await load("c/1+");
    expect(reads.asked.at(-1)).toEqual(["more", ACCOUNT, "c/1+"]);
    expect(all(page.rows, (e) => e.type === WorkTile).map((i) => (i.props.work as { title: string }).title)).toEqual(["ب"]);
    expect([page.next, page.href, page.failed]).toEqual(["c/2", `${PROFILE}/works?after=c%2F2`, undefined]);
    reads.more = null;
    expect(await load("bad")).toEqual({ rows: null, next: null, href: null, failed: "تعذر تحميل المزيد، أعد فتح الصفحة" });
  });

  it("none: the app's words, no list", async () => {
    reads.list = list({ works: [], nextCursor: null, served: 0 });
    const tree = await render();
    expect(all(tree, (e) => e.type === AppendList)).toEqual([]);
    expect(all(tree, (e) => e.type === "p").map(words)).toEqual(["لم يضف المقاول أعمالاً بعد"]);
  });

  it("a page that did not come: «تعذر تحميل الأعمال», and «إعادة المحاولة» reads the same address again", async () => {
    reads.list = list({ works: null, nextCursor: null });
    const tree = await render();
    expect(all(tree, (e) => e.type === AppendList)).toEqual([]);
    const [said] = all(tree, (e) => e.type === "p");
    expect([said.props.role, words(said)]).toEqual(["alert", "تعذر تحميل الأعمال"]);
    const [again] = all(tree, (e) => e.type === "a");
    expect([again.props.href, words(again)]).toEqual([`${PROFILE}/works`, "إعادة المحاولة"]);
    const later = await render("c/1+");
    expect(all(later, (e) => e.type === "a")[0].props.href).toBe(`${PROFILE}/works?after=c%2F1%2B`);
  });

  it("another address goes for good, a bad cursor starts again, nobody is not found", async () => {
    reads.list = { kind: "redirect", to: `${PROFILE}/works` };
    await expect(render()).rejects.toThrow(`NEXT_REDIRECT 308 ${PROFILE}/works`);
    reads.list = { kind: "restart", to: `${PROFILE}/works` };
    await expect(render("bad")).rejects.toThrow(`NEXT_REDIRECT 307 ${PROFILE}/works`);
    reads.list = { kind: "missing" };
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("its metadata: the list's own canonical; a later page, or one that did not come, followed, not indexed", async () => {
    const { generateMetadata } = await import("@/app/contractor/[address]/works/page");
    const meta = (after?: string) => generateMetadata({ params: Promise.resolve({ address: SLUG }), searchParams: Promise.resolve(after ? { after } : {}) } as never);
    reads.list = list();
    expect(await meta()).toMatchObject({ title: "الأعمال السابقة (23) — مؤسسة البناء", alternates: { canonical: `${PROFILE}/works` }, robots: undefined });
    expect((await meta("c/1+")).robots).toEqual({ index: false, follow: true });
    reads.list = list({ works: null });
    expect((await meta()).robots).toEqual({ index: false, follow: true });
    reads.list = { kind: "missing" };
    expect(await meta()).toEqual({ title: "مقاول غير موجود", robots: { index: false } });
  });
});
