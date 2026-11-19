// منصة مقاولون — «عرض المزيد»'s list reads back as deep as it was when the server draws its first page again (the app's
// c681900d: «a quiet read again reads back as deep as it was (at most 10 pages, by the server's cursors; a page that fails
// keeps what came)»; A-NEXT part 9 item 16). Driven here through appendWalk.ts, which AppendList renders.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AppendWalk, READ_AGAIN_PAGES, readBackAsDeep, type MorePage } from "@/components/layout/appendWalk";

const PAGE = 3;
/** A server over `rows` (newest first): the page after the row a cursor names, as keyset paging reads it. */
function server(rows: string[]) {
  const asked: string[] = [];
  const load = async (cursor: string): Promise<MorePage> => {
    asked.push(cursor);
    const at = rows.indexOf(cursor);
    const page = rows.slice(at + 1, at + 1 + PAGE);
    const next = at + 1 + PAGE < rows.length ? page[page.length - 1] : null;
    return { rows: page, next, href: next && `?after=${next}` };
  };
  const first = () => {
    const next = rows.length > PAGE ? rows[PAGE - 1] : null;
    return { rows: rows.slice(0, PAGE), next, href: next && `?after=${next}` };
  };
  return { rows, asked, load, first };
}
const row = (n: number) => `r${n}`;
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => row(from + i));
/** Everything the list draws: the server's first page, then the pages under it. */
const drawn = (first: string[], walk: AppendWalk) => [...first, ...walk.snapshot().pages.flat() as string[]];
/** A load whose answers come when the test says. */
function held() {
  const calls: { cursor: string; answer: (p: MorePage) => void; fail: () => void }[] = [];
  const load = (cursor: string) => new Promise<MorePage>((answer, reject) => calls.push({ cursor, answer, fail: () => reject(new Error("offline")) }));
  return { calls, load };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("readBackAsDeep: the pages under a first page, read again from its cursor", () => {
  it("as many pages as there were, by the server's cursors, each after the last", async () => {
    const s = server(range(1, 20));
    const walked = await readBackAsDeep(s.load, { next: "r3", href: "?after=r3" }, 2, () => false);
    expect(s.asked).toEqual(["r3", "r6"]);
    expect(walked).toEqual({ pages: [range(4, 6), range(7, 9)], next: "r9", href: "?after=r9" });
  });

  it("stops at the end of the list, with nothing more to read", async () => {
    const s = server(range(1, 7));
    const walked = await readBackAsDeep(s.load, { next: "r3", href: "?after=r3" }, 4, () => false);
    expect(s.asked).toEqual(["r3", "r6"]);
    expect(walked).toEqual({ pages: [range(4, 6), ["r7"]], next: null, href: null });
  });

  it("at most nine pages after the first, the app's ten in all", async () => {
    expect(READ_AGAIN_PAGES).toBe(10);
    const s = server(range(1, 100));
    const walked = await readBackAsDeep(s.load, { next: "r3", href: null }, 15, () => false);
    expect(s.asked).toHaveLength(9);
    expect(walked?.pages).toHaveLength(9);
    expect(walked?.next).toBe("r30");
  });

  it("a page that fails or is refused keeps what came, and «عرض المزيد» goes on from the cursor that failed", async () => {
    const s = server(range(1, 20));
    let n = 0;
    const refused = async (c: string) => (++n === 2 ? { rows: null, next: null, href: null, failed: "تعذر التحميل" } : s.load(c));
    expect(await readBackAsDeep(refused, { next: "r3", href: "?after=r3" }, 3, () => false))
      .toEqual({ pages: [range(4, 6)], next: "r6", href: "?after=r6" });
    let m = 0;
    const offline = async (c: string) => { if (++m === 1) throw new Error("offline"); return s.load(c); };
    expect(await readBackAsDeep(offline, { next: "r3", href: "?after=r3" }, 3, () => false))
      .toEqual({ pages: [], next: "r3", href: "?after=r3" });
  });

  it("no depth, or no cursor: nothing read, and the first page's cursor is where the list stands", async () => {
    const s = server(range(1, 20));
    expect(await readBackAsDeep(s.load, { next: "r3", href: "?after=r3" }, 0, () => false)).toEqual({ pages: [], next: "r3", href: "?after=r3" });
    expect(await readBackAsDeep(s.load, { next: null, href: null }, 4, () => false)).toEqual({ pages: [], next: null, href: null });
    expect(s.asked).toEqual([]);
  });

  it("a newer read again drops this one's answer, and nothing more is read for it", async () => {
    const s = server(range(1, 20));
    let newer = false;
    const load = async (c: string) => { const p = await s.load(c); newer = true; return p; };
    expect(await readBackAsDeep(load, { next: "r3", href: null }, 3, () => newer)).toBeNull();
    expect(s.asked).toEqual(["r3"]);
  });
});

describe("AppendWalk: «عرض المزيد», and the first page drawn again", () => {
  it("THE ROW AT THE FIRST PAGE'S END: a row comes in at the top, and every row is still drawn, once, in order", async () => {
    const s = server(range(1, 12));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    await walk.more(s.load, "x");
    expect(drawn(s.first().rows, walk)).toEqual(range(1, 9));
    // r0 comes in at the top: the server's first page is r0–r2 now, and r3 is past it.
    s.rows.unshift(row(0));
    await walk.drawnAgain(s.first(), s.load);
    expect(s.asked.slice(-2)).toEqual(["r2", "r5"]);
    expect(drawn(s.first().rows, walk)).toEqual(range(0, 8));
    // «عرض المزيد» goes on after r8, so r9 comes next, not r10.
    await walk.more(s.load, "x");
    expect(drawn(s.first().rows, walk)).toEqual(range(0, 11));
  });

  it("quietly: the pages drawn stay until the read again comes, and then change all at once", async () => {
    const s = server(range(1, 12));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    const before = walk.snapshot();
    const h = held();
    const again = walk.drawnAgain({ next: "r2", href: "?after=r2" }, h.load);
    await tick();
    expect(walk.snapshot()).toBe(before);
    h.calls[0].answer({ rows: ["r3", "r4", "r5"], next: "r5", href: "?after=r5" });
    await again;
    expect(walk.snapshot().pages).toEqual([["r3", "r4", "r5"]]);
    expect(walk.snapshot().next).toBe("r5");
  });

  it("a page that fails in a read again keeps what came, says nothing, and «عرض المزيد» goes on from it", async () => {
    const s = server(range(1, 20));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    await walk.more(s.load, "x");
    let n = 0;
    await walk.drawnAgain({ next: "r3", href: "?after=r3" }, async (c) => { if (++n === 2) throw new Error("offline"); return s.load(c); });
    expect(walk.snapshot()).toMatchObject({ pages: [range(4, 6)], next: "r6", href: "?after=r6", failed: null, exhausted: false });
  });

  it("a press while a read again is on its way waits for it, and goes on from where it ended", async () => {
    const s = server(range(1, 12));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    s.rows.unshift(row(0));
    const h = held();
    const again = walk.drawnAgain(s.first(), h.load);
    const press = walk.more(s.load, "x");
    await tick();
    expect(s.asked).toEqual(["r3"]);
    h.calls[0].answer(await s.load(h.calls[0].cursor));
    await again;
    await press;
    // The press read after r5, where the read again ended; not after r6, where the list stood when it was pressed.
    expect(s.asked.slice(-1)).toEqual(["r5"]);
    expect(drawn(s.first().rows, walk)).toEqual(range(0, 8));
  });

  it("a newer read again drops an older one's answer; a press on its way is dropped and its page read by the read again", async () => {
    const s = server(range(1, 20));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    const older = held();
    const first = walk.drawnAgain({ next: "r3", href: null }, older.load);
    await walk.drawnAgain({ next: "r3", href: null }, s.load);
    older.calls[0].answer({ rows: ["OLD"], next: "OLD", href: null });
    await first;
    expect(walk.snapshot().pages).toEqual([range(4, 6)]);
    // A press on its way when the page is drawn again: the read again goes one page deeper instead.
    const press = held();
    const pressed = walk.more(press.load, "x");
    await tick();
    await walk.drawnAgain({ next: "r3", href: null }, s.load);
    press.calls[0].answer({ rows: ["LATE"], next: "LATE", href: null });
    await pressed;
    expect(walk.snapshot().pages).toEqual([range(4, 6), range(7, 9)]);
    expect(walk.snapshot().next).toBe("r9");
  });

  it("a first page is drawn again only when the server rendered it anew: the same render is nothing, a new one is read again", async () => {
    const s = server(range(1, 12));
    const render1 = ["the server's first page"];
    const walk = new AppendWalk(s.first(), render1);
    await walk.more(s.load, "x");
    expect(walk.firstPage(render1, s.first(), s.load)).toBeNull();
    expect(s.asked).toEqual(["r3"]);
    s.rows.unshift(row(0));
    const render2 = ["the server's first page, again"];
    await walk.firstPage(render2, s.first(), s.load);
    expect(s.asked).toEqual(["r3", "r2"]);
    expect(walk.firstPage(render2, s.first(), s.load)).toBeNull();
    expect(drawn(s.first().rows, walk)).toEqual(range(0, 5));
  });

  it("with nothing added, a read again only moves the cursor to the new first page's end", async () => {
    const s = server(range(1, 12));
    const walk = new AppendWalk(s.first());
    s.rows.unshift(row(0));
    await walk.drawnAgain(s.first(), s.load);
    expect(s.asked).toEqual([]);
    expect(walk.snapshot()).toMatchObject({ pages: [], next: "r2", exhausted: false });
    await walk.more(s.load, "x");
    expect(s.asked).toEqual(["r2"]);
  });

  it("the end line: when the list ran out under the reader, not above them", async () => {
    const s = server(range(1, 5));
    const walk = new AppendWalk(s.first());
    expect(walk.snapshot().exhausted).toBe(false);
    await walk.more(s.load, "x");
    expect(walk.snapshot()).toMatchObject({ next: null, exhausted: true });
    await walk.drawnAgain(s.first(), s.load);
    expect(walk.snapshot()).toMatchObject({ pages: [["r4", "r5"]], next: null, exhausted: true });
    const short = new AppendWalk({ next: null, href: null });
    await short.drawnAgain({ next: null, href: null }, s.load);
    expect(short.snapshot().exhausted).toBe(false);
  });

  it("a press says why it brought nothing: the page's own words, or the list's", async () => {
    const walk = new AppendWalk({ next: "r3", href: null });
    await walk.more(async () => ({ rows: null, next: null, href: null, failed: "تعذر تحميل التقييمات" }), "x");
    expect(walk.snapshot()).toMatchObject({ failed: "تعذر تحميل التقييمات", next: "r3", pages: [] });
    await walk.more(async () => { throw new Error("offline"); }, "تعذر تحميل المزيد");
    expect(walk.snapshot().failed).toBe("تعذر تحميل المزيد");
  });

  it("the snapshot is the same object until it changes, and every listener hears each change", async () => {
    const s = server(range(1, 12));
    const walk = new AppendWalk(s.first());
    const a = walk.snapshot();
    expect(walk.snapshot()).toBe(a);
    let heard = 0;
    const stop = walk.subscribe(() => heard++);
    await walk.more(s.load, "x");
    expect(heard).toBeGreaterThan(0);
    expect(walk.snapshot()).not.toBe(a);
    stop();
    const after = heard;
    await walk.more(s.load, "x");
    expect(heard).toBe(after);
  });
});

describe("AppendList reads its first page again when the server draws it again", () => {
  const src = readFileSync(join(__dirname, "..", "AppendList.tsx"), "utf8");
  it("each render hands the walk its children: new ones are a new first page, read again with its cursor and its load", () => {
    expect(src).toContain("new AppendWalk({ next: initialNext, href: initialHref }, children)");
    const at = src.indexOf("void walk.firstPage(children, { next: initialNext, href: initialHref }, load);");
    expect(at).toBeGreaterThan(-1);
    const deps = src.slice(src.indexOf("}, [", at), src.indexOf("]);", at));
    for (const d of ["walk", "children", "initialNext", "initialHref", "load"]) expect(deps).toMatch(new RegExp(`\\b${d}\\b`));
    // What is drawn is the walk's, read as it stands, and each change it makes draws the list again.
    expect(src).toContain("useEffect(() => walk.subscribe(() => heard((n) => n + 1)), [walk]);");
    expect(src).toContain("= walk.snapshot();");
    expect(src).toContain("startTransition(() => walk.more(load, failedLabel))");
  });
});

describe("AppendWalk: a press waits for the newest read again", () => {
  it("a read again that begins while the press waits for an older one: the press goes on from where the newest ended", async () => {
    const s = server(range(1, 20));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    const older = held();
    const first = walk.drawnAgain({ next: "r3", href: null }, older.load);
    const press = walk.more(s.load, "x");
    const newer = held();
    const second = walk.drawnAgain({ next: "r3", href: null }, newer.load);
    older.calls[0].answer({ rows: ["OLD"], next: "OLD", href: null });
    await first;
    await tick();
    // The older read again is dropped, and the press has not read: it waits for the newer one.
    expect(s.asked).toEqual(["r3"]);
    newer.calls[0].answer(await s.load("r3"));
    await second;
    await press;
    expect(s.asked.slice(-1)).toEqual(["r6"]);
    expect(walk.snapshot().pages).toEqual([range(4, 6), range(7, 9)]);
  });
});

describe("AppendWalk: a read again answers for the press before it", () => {
  it("a press's failure words go when the page has read again, its pages with them", async () => {
    const s = server(range(1, 12));
    const walk = new AppendWalk(s.first());
    await walk.more(async () => { throw new Error("offline"); }, "تعذر تحميل المزيد");
    expect(walk.snapshot().failed).toBe("تعذر تحميل المزيد");
    await walk.drawnAgain(s.first(), s.load);
    expect(walk.snapshot()).toMatchObject({ failed: null, next: "r3", pages: [] });
  });
});

describe("AppendWalk: a newer read again takes over an older one whole", () => {
  it("as deep as the older was asked to go: a press it had counted is not lost when it is dropped", async () => {
    const s = server(range(1, 20));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    const press = held();
    const pressed = walk.more(press.load, "x");
    await tick();
    const older = held();
    const first = walk.drawnAgain({ next: "r3", href: null }, older.load);
    await walk.drawnAgain({ next: "r3", href: null }, s.load);
    expect(walk.snapshot().pages).toEqual([range(4, 6), range(7, 9)]);
    press.calls[0].answer({ rows: ["LATE"], next: "LATE", href: null });
    older.calls[0].answer({ rows: ["OLD"], next: "OLD", href: null });
    await Promise.all([pressed, first]);
    expect(walk.snapshot().pages).toEqual([range(4, 6), range(7, 9)]);
  });

  it("an older read again that had read all it was asked, but not yet landed, does not land under a newer one", async () => {
    const s = server(range(1, 20));
    const walk = new AppendWalk(s.first());
    await walk.more(s.load, "x");
    const before = walk.snapshot();
    const older = held();
    const first = walk.drawnAgain({ next: "r3", href: null }, older.load);
    const newer = held();
    let second: Promise<void> | null = null;
    await tick();
    // The newer one begins in the turn between the older's last read and its landing.
    older.calls[0].answer({ rows: ["OLD"], next: "OLD", href: null });
    queueMicrotask(() => { second = walk.drawnAgain({ next: "r3", href: null }, newer.load); });
    await first;
    await tick();
    expect(walk.snapshot()).toBe(before);
    newer.calls[0].answer(await s.load("r3"));
    await second;
    expect(walk.snapshot().pages).toEqual([range(4, 6)]);
  });
});
