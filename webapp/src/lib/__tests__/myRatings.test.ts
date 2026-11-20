// منصة مقاولون — «تقييماتي» (/me/ratings): every rating the account was given, answered once under each, as the app's RatingsPage draws
// it for the account itself (S-R; ratings_page.dart's answerRating), and the address a notice of a rating opens (f423c1d9:
// `/me/ratings?rating=<id>`, the rating marked and in view, its box open while it may be answered). The page and one answerable tile
// run as functions, React's state held by stand-ins. Expectations are written out; the Dart is read only to hold the words to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, refs: [] as { current: unknown }[], r: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.r++;
    hooks.refs[k] ??= { current: initial };
    return hooks.refs[k];
  },
  useEffect: () => {},
  useTransition: () => [false, () => {}],
}));
vi.mock("motion/react", async (orig) => ({ ...(await orig<object>()), useReducedMotion: () => true }));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink() { return null; } }));
vi.mock("@/components/Busy", () => ({ Spinner: function Spinner() { return null; } }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("server-only", () => ({}));

const nav = vi.hoisted(() => ({ refreshed: 0 }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh: () => { nav.refreshed++; } }),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT 307 ${to}`); },
}));

// The page's server reads, stood in.
const reads = vi.hoisted(() => ({
  asked: [] as unknown[],
  first: null as unknown,
  more: (() => null) as (q: { kind?: string; cursor?: string }) => unknown,
}));
vi.mock("@/lib/data/ratingsPages", async (orig) => ({
  ...(await orig<object>()),
  myRatingsWithPhoto: async (q: unknown) => { reads.asked.push(["first", q]); return reads.first; },
  myRatingsRead: async (q: { kind?: string; cursor?: string }) => { reads.asked.push(["more", q]); return reads.more(q); },
}));

// The answer's one request, stood in.
const sends = vi.hoisted(() => ({ calls: [] as unknown[][], answer: null as unknown }));
vi.mock("@/lib/api/reviewReplies", async (orig) => ({
  ...(await orig<object>()),
  replyToRating: async (...a: unknown[]) => { sends.calls.push(a); return sends.answer; },
}));

import { RATINGS_WORDS, TILE_WORDS, type RatingSummary, type RatingView } from "@/lib/models/ratings";
import type { RatingsRead } from "@/lib/data/ratingsPages";
import { RatingsBoard } from "@/components/ratings/RatingsBoard";
import { AnswerableRatingTile } from "@/components/ratings/AnswerableRatingTile";
import { RatingTile } from "@/components/ratings/RatingTile";
import { CLOSED_BY_PAGE, ReplySheet } from "@/components/ratings/ReplySheet";
import { MeShell } from "@/components/me/MeShell";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  if (el.props.action) all(el.props.action, pick, out);
  return out;
}
const words = (el: El) => [el.props.children].flat(4).filter((c) => typeof c === "string").join("").trim();

const PHOTO = "https://img.example/me.webp";
const SUMMARY: RatingSummary = {
  overall: { count: 2, avg: 4.5 }, project: { count: 1, avg: 5 }, property: { count: 1, avg: 4 }, good: { count: 0, avg: null },
};
const rating = (id: string, over: Partial<RatingView> = {}): RatingView => ({
  kind: "property", id, kindLabel: "عقار", title: "شقة", rate: 4, body: "جيد", writtenAt: "2026-11-14T10:00:00.000Z",
  day: "2026-11-14", reply: "", replyDay: "", raterName: "سارة", raterImageUrl: "", criteria: [], ...over,
});
const read = (items: RatingView[], next: string | null): RatingsRead => ({ summary: SUMMARY, items, next });

beforeEach(() => {
  hooks.states = []; hooks.i = 0; hooks.refs = []; hooks.r = 0;
  nav.refreshed = 0; reads.asked = []; sends.calls = []; sends.answer = null;
  reads.first = { kind: "page", read: read([rating("a"), rating("b", { reply: "شكرا" })], "c1"), imageUrl: PHOTO };
  reads.more = () => ({ kind: "page", read: read([], null) });
});

describe("the page", () => {
  const render = async (q: Record<string, string> = {}) => {
    const { default: Page } = await import("@/app/me/ratings/page");
    return Page({ searchParams: Promise.resolve(q) } as never) as Promise<unknown>;
  };
  const boardOf = async (q: Record<string, string> = {}) =>
    all(await render(q), (e) => e.type === RatingsBoard)[0].props as Parameters<typeof RatingsBoard>[0];

  it("reads again, quietly, when it is shown again, as the app's ratings page does", async () => {
    expect(dart("ui/pages/ratings_page.dart")).toContain("class _RatingsViewState extends State<_RatingsView> with ReadsAgainWhenShown<_RatingsView> {");
    expect(all(await render(), (e) => e.type === ReadsAgainWhenShown)).toHaveLength(1);
  });

  it("«تقييماتي», the board on «الكل», answerable, the answers under «ردّك» beside the account's own photo", async () => {
    const tree = await render();
    expect(all(tree, (e) => e.type === MeShell)[0].props.title).toBe("تقييماتي");
    expect(dart("ui/pages/ratings_page.dart")).toContain(`const String kRatingsTitle = '${RATINGS_WORDS.title}';`);
    const board = all(tree, (e) => e.type === RatingsBoard)[0].props as Parameters<typeof RatingsBoard>[0];
    expect(board).toMatchObject({ base: "/me/ratings", kind: null, next: "c1", gone: false, summary: SUMMARY });
    expect(board.tiles).toEqual({ replyLabel: "ردّك", replierImageUrl: PHOTO, focusId: null, answerable: true });
    expect(reads.asked).toEqual([["first", {}]]);
    // The app opens it with the account's own photo beside each answer.
    expect(dart("ui/pages/notifications_page.dart")).toContain("RatingsPage(seed: me.ratings, replierImageUrl: me.imageUrl, focusId:");
  });

  it("nobody signed in is sent to sign in and back, a notice's rating with them; a cursor not minted starts the tab again", async () => {
    reads.first = { kind: "signin" };
    await expect(render()).rejects.toThrow("NEXT_REDIRECT 307 /login?next=%2Fme%2Fratings");
    await expect(render({ rating: "r 1" })).rejects.toThrow(`NEXT_REDIRECT 307 /login?next=${encodeURIComponent("/me/ratings?rating=r%201")}`);
    reads.first = { kind: "restart" };
    await expect(render({ kind: "good", after: "bad" })).rejects.toThrow("NEXT_REDIRECT 307 /me/ratings?kind=good");
    expect(reads.asked.at(-1)).toEqual(["first", { kind: "good", cursor: "bad" }]);
  });

  it("a notice's `?rating=`: looked for from the top of «الكل», page after page, marked; its tab and page are not where it is looked for", async () => {
    reads.first = { kind: "page", read: read([rating("a")], "c1"), imageUrl: PHOTO };
    reads.more = (q) => ({ kind: "page", read: q.cursor === "c1" ? read([rating("b")], "c2") : read([rating("c")], null) });
    const board = await boardOf({ rating: "c", kind: "good", after: "zz" });
    expect(reads.asked).toEqual([["first", {}], ["more", { cursor: "c1" }], ["more", { cursor: "c2" }]]);
    expect(board).toMatchObject({ kind: null, next: null, gone: false, tiles: { focusId: "c", answerable: true } });
    expect(board.items.map((r) => r.id)).toEqual(["a", "b", "c"]);
    const gone = await boardOf({ rating: "zz" });
    expect(gone.gone).toBe(true);
  });

  it("«عرض المزيد»: the next twenty of the tab, answerable; a failure in the page's words", async () => {
    const board = await boardOf({ kind: "property" });
    reads.more = (q) => (q.cursor === "c1" ? { kind: "page", read: read([rating("z")], "c2") } : { kind: "restart" });
    const more = await board.load("c1");
    expect(reads.asked.at(-1)).toEqual(["more", { kind: "property", cursor: "c1" }]);
    expect(all(more.rows, (e) => e.type === AnswerableRatingTile).map((t) => [(t.props.r as RatingView).id, t.props.replyLabel, t.props.replierImageUrl]))
      .toEqual([["z", "ردّك", PHOTO]]);
    expect([more.next, more.href]).toEqual(["c2", "/me/ratings?kind=property&after=c2"]);
    expect(await board.load("bad")).toEqual({ rows: null, next: null, href: null, failed: RATINGS_WORDS.loadFailed });
  });
});

describe("one rating, answered from «تقييماتي»", () => {
  type Props = Parameters<typeof AnswerableRatingTile>[0];
  const draw = (p: Partial<Props> = {}) => {
    hooks.i = 0; hooks.r = 0;
    return AnswerableRatingTile({ r: rating("a"), replyLabel: "ردّك", replierImageUrl: PHOTO, ...p } as Props) as unknown as El;
  };
  const tileOf = (tree: El) => all(tree, (e) => e.type === RatingTile)[0];
  const button = (tree: El) => all(tree, (e) => e.props["data-reply-button"] !== undefined)[0];
  const sheet = (tree: El) => all(tree, (e) => e.type === ReplySheet)[0];

  it("not answered: «رد على التقييم», and no box until it is pressed; answered: no way to answer", () => {
    expect(dart("ui/widgets/reviews/review_widgets.dart")).toContain(`'${TILE_WORDS.reply}',`);
    const tree = draw();
    expect(words(button(tree))).toBe(TILE_WORDS.reply);
    expect(sheet(tree)).toBeUndefined();
    expect(button(draw({ r: rating("a", { reply: "شكرا" }) }))).toBeUndefined();
  });

  it("pressed: the box for this rating; taken: the answer drawn under «ردّك» once the box closes, and the page read again", async () => {
    let tree = draw();
    (button(tree).props.onClick as () => void)();
    tree = draw();
    const box = sheet(tree).props as Parameters<typeof ReplySheet>[0];
    expect(box).toMatchObject({ open: true, raterName: "سارة", rate: 4, body: "جيد", max: 400 });
    expect(tileOf(tree).props.answerRef).toBeUndefined();
    sends.answer = { ok: true, status: 200, data: { repliedAt: "2026-11-15T09:00:00.000Z" } };
    expect(await box.send("  رد  ")).toBeNull();
    expect(sends.calls).toEqual([["property", "a", "رد"]]);
    // Not yet drawn while the box holds «تم نشر ردك».
    expect(tileOf(draw()).props.r).toMatchObject({ reply: "" });
    box.onClose();
    tree = draw();
    expect(tileOf(tree).props.r).toMatchObject({ reply: "رد", replyDay: "2026-11-15" });
    // «رد على التقييم» is gone, so the answer drawn in its place can take the focus (A16).
    expect(tileOf(tree).props.answerRef).toMatchObject({ current: null });
    expect(button(tree)).toBeUndefined();
    expect(sheet(tree).props.open).toBe(false);
    expect(nav.refreshed).toBe(1);
  });

  it("no answer from the server: said in the box, which stays open with the words; a refusal closes it, said under the rating", async () => {
    let tree = draw();
    (button(tree).props.onClick as () => void)();
    let box = sheet(draw()).props as Parameters<typeof ReplySheet>[0];
    sends.answer = { ok: false, status: 0, error: { code: "network" } };
    expect(await box.send("رد")).toBe("تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت");
    expect(sheet(draw()).props.open).toBe(true);
    box = sheet(draw()).props as Parameters<typeof ReplySheet>[0];
    sends.answer = { ok: false, status: 409, error: { code: "conflict", reason: "already_replied" } };
    // The page takes it from here: the box closes at once through onClose, never saying «تم نشر ردك» (A16).
    expect(await box.send("رد")).toBe(CLOSED_BY_PAGE);
    box.onClose();
    tree = draw();
    expect(sheet(tree).props.open).toBe(false);
    expect(all(tree, (e) => e.props.role === "alert").map(words)).toEqual(["سبق أن رددت على هذا التقييم"]);
    // The rating moved under it: the page reads it again, so the answer given elsewhere shows.
    expect(nav.refreshed).toBe(1);
    expect(tileOf(tree).props.r).toMatchObject({ reply: "" });
  });

  it("a refusal that is not the rating moving reads nothing again", async () => {
    (button(draw()).props.onClick as () => void)();
    const box = sheet(draw()).props as Parameters<typeof ReplySheet>[0];
    sends.answer = { ok: false, status: 403, error: { code: "forbidden", reason: "not_the_subject" } };
    expect(await box.send("رد")).toBe(CLOSED_BY_PAGE);
    expect(nav.refreshed).toBe(0);
    expect(all(draw(), (e) => e.props.role === "alert").map(words)).toEqual(["تعذر نشر الرد، حاول مرة أخرى"]);
  });
});
