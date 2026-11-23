// منصة مقاولون — «مراحل المشروع» on the site (/me/chats/[id]/milestones), against the app's project_milestones_page.dart: the
// page's steps (MilestonesPageEngine: every step answers the page, one step at a time, a read older than a step's answer dropped,
// a refusal said in a line and the page read again, a «no» refused in its sheet read again behind it, the version drawn named),
// and the board as a browser gets it (react-dom/server): the timeline earliest first with plain dots and never a count or a
// numbered step, each milestone's words and each reader's buttons, the close pinned above, history read only, the empty page,
// the money foot. Every word expected is written out here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ApiError } from "@/lib/api/client";
import type { MilestonesAnswer } from "@/lib/api/milestones";
import { MilestonesBoard } from "@/components/milestones/MilestonesBoard";
import { MilestonesSkeleton } from "@/components/milestones/MilestonesSkeleton";
import { MilestonesTimeline } from "@/components/milestones/MilestonesTimeline";
import { MilestoneButton } from "@/components/milestones/MilestoneButton";
import {
  CLOSING, MilestonesPageEngine, pressAdd, pressClosing, pressMilestone, type MilestonesDoors, type MilestonesSheet, type MilestonesState,
  type Presses,
} from "@/components/milestones/MilestonesPageEngine";
import {
  confirmCloseWords, confirmDoneWords, confirmRemoveWords, milestoneActions, milestonesPage, milestonesPageView,
  type ConfirmWords, type MilestoneAction, type MilestonesPage, type MilestoneValues, type PageContext,
} from "@/lib/models/projectMilestones";
import type {
  Milestone as CoreMilestone, OpenAsk as CoreOpenAsk, ProjectMilestones as CorePage,
} from "../../../../backend/core/src/milestones.ts";

const REQUEST = "01a0c1d2-0000-7000-8000-00000000a481";
const M1 = "01a0c1d2-0000-7000-8000-00000000b001";
const M2 = "01a0c1d2-0000-7000-8000-00000000b002";
const M3 = "01a0c1d2-0000-7000-8000-00000000b003";
const ASK = "01a0c1d2-0000-7000-8000-00000000d001";
const NAME = "مؤسسة فوز";
const TODAY = "2026-12-15";
const NOW = new Date("2026-12-15T09:00:00.000Z");

function wireMilestone(id: string, o: Partial<CoreMilestone> = {}): CoreMilestone {
  return {
    id, title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000, state: "active", mine: false,
    fromOffer: false, createdAt: "2026-12-14T09:00:00.000Z", ask: null, offeredEndsOn: null, ...o,
  };
}
const wireAsk = (kind: CoreOpenAsk["kind"], o: Partial<CoreOpenAsk> = {}): CoreOpenAsk =>
  ({ id: ASK, kind, mine: false, askedAt: "2026-12-14T10:00:00.000Z", change: null, revision: 1, ...o });
function page(o: Partial<CorePage> = {}): MilestonesPage {
  return milestonesPage({
    requestId: REQUEST, role: "customer", hire: "hired", otherGone: false, closing: null, canReview: false,
    milestones: [wireMilestone(M1)], hiredOn: "2026-11-20", ...o,
  } satisfies CorePage)!;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------------------------------------------------------------

/** A door's answer, held until the test lets it go. */
function held<T>() {
  let release!: (v: T) => void;
  const promise = new Promise<T>((r) => { release = r; });
  return { promise, release };
}
const ok = (p: MilestonesPage): MilestonesAnswer => ({ ok: true, status: 200, data: p });
const no = (error: ApiError, status = 409): MilestonesAnswer => ({ ok: false, status, error });

/** Doors that record each call and answer from a queue (or a held answer). */
function doors(answers: Partial<Record<keyof MilestonesDoors, Array<MilestonesAnswer | Promise<MilestonesAnswer>>>>) {
  const calls: string[] = [];
  const next = (door: keyof MilestonesDoors, call: string) => {
    calls.push(call);
    const queue = answers[door] ?? [];
    const a = queue.shift();
    if (a === undefined) throw new Error(`no answer queued for ${call}`);
    return Promise.resolve(a);
  };
  const d: MilestonesDoors = {
    page: () => next("page", "page"),
    propose: (v) => next("propose", `propose ${v.title}`),
    change: (id, v) => next("change", `change ${id} ${v.title}`),
    askDone: (id) => next("askDone", `done ${id}`),
    askRemove: (id) => next("askRemove", `remove ${id}`),
    answer: (askId, accept, reason, revision) => next("answer", `answer ${askId} ${accept} «${reason}» r${revision}`),
    withdraw: (askId) => next("withdraw", `withdraw ${askId}`),
  };
  return { d, calls };
}
function engine(initial: MilestonesPage, d: MilestonesDoors) {
  const seen: MilestonesState[] = [];
  const e = new MilestonesPageEngine(initial, d, (s) => seen.push(s));
  return { e, seen };
}
const VALUES: MilestoneValues = { title: "السباكة", details: "", startsOn: "2026-12-16", endsOn: "2026-12-20", amount: 4500 };

describe("THE STEPS: every one answers the page, drawn as it comes", () => {
  it("A YES is one tap: its button waits while it is out, the page it answers is drawn, and its card rings once", async () => {
    const first = page({ milestones: [wireMilestone(M1, { state: "proposed", ask: wireAsk("add", { revision: 3 }) })] });
    const after = page({ milestones: [wireMilestone(M1)] });
    const answer = held<MilestonesAnswer>();
    const { d, calls } = doors({ answer: [answer.promise] });
    const { e } = engine(first, d);
    const step = e.accept(M1, first.milestones[0].ask!);
    expect(e.current.busy).toEqual({ target: M1, kind: "accept" });
    answer.release(ok(after));
    await step;
    expect(calls).toEqual([`answer ${ASK} true «» r3`]);
    expect(e.current).toMatchObject({ page: after, busy: null, landed: { target: M1 }, notice: null });
  });

  it("ONE STEP AT A TIME: a second step while one is out is not sent", async () => {
    const first = page({ milestones: [wireMilestone(M1), wireMilestone(M2)] });
    const answer = held<MilestonesAnswer>();
    const { d, calls } = doors({ askDone: [answer.promise], askRemove: [ok(first)] });
    const { e } = engine(first, d);
    const a = e.askDone(first.milestones[0]);
    await e.askRemove(first.milestones[1]);
    expect(calls).toEqual([`done ${M1}`]);
    answer.release(ok(first));
    await a;
    expect(e.current.busy).toBeNull();
  });

  it("A READ OLDER than a step's answer is dropped: the page keeps the newer", async () => {
    const first = page();
    const stale = page({ milestones: [wireMilestone(M1, { title: "قديم" })] });
    const newer = page({ milestones: [wireMilestone(M1, { title: "أحدث" })] });
    const read = held<MilestonesAnswer>();
    const { d } = doors({ page: [read.promise], withdraw: [ok(newer)] });
    const { e } = engine(page({ milestones: [wireMilestone(M1, { ask: wireAsk("done", { mine: true }) })] }), d);
    const reading = e.read();
    await e.withdraw(M1, e.current.page.milestones[0].ask!);
    read.release(ok(stale));
    await reading;
    expect(e.current.page.milestones[0].values.title).toBe("أحدث");
    // A read that began after the step lands is drawn.
    const { d: d2 } = doors({ page: [ok(stale)] });
    const { e: e2 } = engine(first, d2);
    await e2.read();
    expect(e2.current.page.milestones[0].values.title).toBe("قديم");
  });

  it("A REFUSAL is said in a line, its buttons let go, and the page read again: it may have moved", async () => {
    const first = page({ milestones: [wireMilestone(M1, { ask: wireAsk("done") })] });
    const moved = page({ milestones: [wireMilestone(M1, { state: "done" })] });
    const { d, calls } = doors({ answer: [no({ code: "conflict", reason: "ask_settled" })], page: [ok(moved)] });
    const { e } = engine(first, d);
    await e.accept(M1, first.milestones[0].ask!);
    expect(calls).toEqual([`answer ${ASK} true «» r1`, "page"]);
    expect(e.current.busy).toBeNull();
    expect(e.current.notice).toMatchObject({ text: "سبق الرد على هذا الطلب، أو سُحب" });
    expect(e.current.page).toEqual(moved);
    // The same refusal again is said again.
    const { d: d2 } = doors({ answer: [no({ code: "conflict", reason: "stale" }), no({ code: "conflict", reason: "stale" })], page: [ok(first), ok(first)] });
    const { e: e2 } = engine(first, d2);
    await e2.accept(M1, first.milestones[0].ask!);
    const n = e2.current.notice!.n;
    await e2.accept(M1, first.milestones[0].ask!);
    expect(e2.current.notice).toMatchObject({ text: "تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ" });
    expect(e2.current.notice!.n).not.toBe(n);
  });

  it("a quiet read that fails keeps the page drawn", async () => {
    const first = page();
    const { d } = doors({ page: [no({ code: "network" }, 0)] });
    const { e, seen } = engine(first, d);
    await e.read();
    expect(e.current.page).toBe(first);
    expect(seen).toEqual([]);
  });

  it("A NO from its sheet names the version drawn; a refused one is read again behind the sheet and returned to it", async () => {
    const first = page({ milestones: [wireMilestone(M1, { ask: wireAsk("change", { revision: 2, change: { ...VALUES } }) })] });
    const after = page();
    const { d, calls } = doors({ answer: [ok(after)] });
    const { e } = engine(first, d);
    expect(await e.refuse(M1, first.milestones[0].ask!, "السعر مرتفع")).toBeNull();
    expect(calls).toEqual([`answer ${ASK} false «السعر مرتفع» r2`]);
    expect(e.current).toMatchObject({ page: after, landed: { target: M1 } });
    const refused: ApiError = { code: "conflict", reason: "stale" };
    const { d: d2, calls: c2 } = doors({ answer: [no(refused)], page: [ok(after)] });
    const { e: e2 } = engine(first, d2);
    expect(await e2.refuse(M1, first.milestones[0].ask!, "لا")).toEqual(refused);
    await Promise.resolve();
    expect(c2).toEqual([`answer ${ASK} false «لا» r2`, "page"]);
    // The sheet says it; the page says nothing of its own.
    expect(e2.current.notice).toBeNull();
  });

  it("the close's answer and withdrawal are steps of the close box; a server before 0487 names no version", async () => {
    const closing = page({ closing: wireAsk("close", { revision: undefined as unknown as number }) });
    expect(closing.closing!.revision).toBeNull();
    const { d, calls } = doors({ answer: [ok(page())] });
    const { e } = engine(closing, d);
    await e.accept(CLOSING, closing.closing!);
    expect(calls).toEqual([`answer ${ASK} true «» rnull`]);
    expect(e.current.landed).toMatchObject({ target: CLOSING });
  });

  it("the sheets' sends: drawn when they land, returned when refused, and never read again for a field refused", async () => {
    const first = page();
    const { d, calls } = doors({ propose: [ok(page({ milestones: [wireMilestone(M2), wireMilestone(M1)] }))], change: [no({ code: "validation_failed", reason: "bad_title", field: "title" }, 400)] });
    const { e } = engine(first, d);
    expect(await e.propose(VALUES)).toBeNull();
    // The page the door answers is sorted as every page is: the same day and moment, by the id.
    expect(e.current.page.milestones.map((m) => m.id)).toEqual([M1, M2]);
    expect(await e.change(e.current.page.milestones[0], VALUES)).toEqual({ code: "validation_failed", reason: "bad_title", field: "title" });
    expect(calls).toEqual([`propose ${VALUES.title}`, `change ${M1} ${VALUES.title}`]);
  });
});

describe("THE PRESSES: what each button does — a step, a question first, or a sheet", () => {
  /** Presses that record what they did; the question answers `yes`; `shown` is the page drawn. */
  function presses(yes: boolean, busy = false, shown: MilestonesPage = page()) {
    const did: string[] = [];
    const asked: ConfirmWords[] = [];
    const opened: MilestonesSheet[] = [];
    const p: Presses = {
      busy: () => busy,
      engine: {
        accept: async (target, ask) => { did.push(`accept ${target} ${ask.id}`); },
        withdraw: async (target, ask) => { did.push(`withdraw ${target} ${ask.id}`); },
        askDone: async (m) => { did.push(`done ${m.id}`); },
        askRemove: async (m) => { did.push(`remove ${m.id}`); },
      },
      confirm: async (w) => { asked.push(w); return yes; },
      open: (s) => opened.push(s),
      otherName: NAME,
      page: () => shown,
    };
    return { p, did, asked, opened };
  }
  const press = async (m: Partial<CoreMilestone>, kind: MilestoneAction["kind"], yes = true, busy = false) => {
    const pg = page({ milestones: [wireMilestone(M1, m)] });
    const ms = pg.milestones[0];
    const action = milestoneActions(pg, ms).find((a) => a.kind === kind)!;
    expect(action, kind).toBeDefined();
    const r = presses(yes, busy);
    await pressMilestone(ms, action, r.p);
    return r;
  };

  it("«تم الإنجاز» and «حذف المرحلة» are asked first, by name; «تراجع» sends nothing", async () => {
    const done = await press({}, "done");
    expect(done.asked).toEqual([confirmDoneWords("التبليط", NAME)]);
    expect(done.did).toEqual([`done ${M1}`]);
    expect((await press({}, "done", false)).did).toEqual([]);
    const remove = await press({}, "remove");
    expect(remove.asked).toEqual([confirmRemoveWords("التبليط", NAME)]);
    expect(remove.did).toEqual([`remove ${M1}`]);
    expect((await press({}, "remove", false)).did).toEqual([]);
  });

  it("a yes is sent at once; a «no» opens its reason sheet with its heading; «سحب الطلب» is sent; «تعديل» opens the edit sheet", async () => {
    const yes = await press({ ask: wireAsk("done") }, "accept");
    expect(yes.asked).toEqual([]);
    expect(yes.did).toEqual([`accept ${M1} ${ASK}`]);
    const no = await press({ ask: wireAsk("done") }, "reject");
    expect(no.did).toEqual([]);
    expect(no.opened).toEqual([{ kind: "reason", target: M1, ask: expect.objectContaining({ id: ASK, kind: "done" }), heading: "لم تكتمل بعد" }]);
    expect((await press({ ask: wireAsk("done", { mine: true }) }, "withdraw")).did).toEqual([`withdraw ${M1} ${ASK}`]);
    const edit = await press({ state: "proposed", mine: true, ask: wireAsk("add", { mine: true }) }, "edit");
    expect(edit.opened).toEqual([{ kind: "edit", m: expect.objectContaining({ id: M1, state: "proposed" }) }]);
    // The sheet's heading is what is refused, not the button's words.
    const proposal = await press({ state: "proposed", ask: wireAsk("add") }, "reject");
    expect(proposal.opened).toEqual([expect.objectContaining({ kind: "reason", heading: "رفض المرحلة" })]);
    const change = await press({ ask: wireAsk("change", { change: { ...VALUES } }) }, "reject");
    expect(change.opened).toEqual([expect.objectContaining({ heading: "رفض التعديل" })]);
  });

  it("ONE STEP AT A TIME: while one is out no sheet opens — not the add, an edit, or a «no»", async () => {
    expect((await press({ ask: wireAsk("done") }, "reject", true, true)).opened).toEqual([]);
    expect((await press({}, "edit", true, true)).opened).toEqual([]);
    const add = presses(true, true);
    pressAdd(add.p);
    expect(add.opened).toEqual([]);
    const free = presses(true);
    pressAdd(free.p);
    expect(free.opened).toEqual([{ kind: "add" }]);
    const closing = presses(true, true);
    await pressClosing(page({ closing: wireAsk("close") }).closing!, { kind: "reject", label: "رفض", tone: "outlined", heading: "رفض إغلاق المشروع" }, closing.p);
    expect(closing.opened).toEqual([]);
  });

  it("the close's «تأكيد الإغلاق» asks a second time, final, naming the milestone not done on the page shown (C-a); «رفض» opens the reason sheet; «سحب الطلب» is sent", async () => {
    // The page shown: «التبليط» at hand among several not done.
    const shown = page({ closing: wireAsk("close"), milestones: [
      wireMilestone(M2, { title: "الدهان", state: "proposed" }), wireMilestone(M1, { title: "التبليط" }),
    ] });
    const theirs = shown.closing!;
    const [accept, reject] = [
      { kind: "accept", label: "تأكيد الإغلاق", tone: "danger" }, { kind: "reject", label: "رفض", tone: "outlined", heading: "رفض إغلاق المشروع" },
    ] as MilestoneAction[];
    const yes = presses(true, false, shown);
    await pressClosing(theirs, accept, yes.p);
    expect(yes.asked).toEqual([confirmCloseWords(shown)]);
    expect(yes.asked[0].body).toBe("إغلاق المشروع نهائي ولا يمكن التراجع عنه. ما زالت مراحل لم تكتمل، منها «التبليط».");
    // The page's presses read the page as the engine draws it now (the app passes `_page`, the page it shows).
    const view = readFileSync(join(__dirname, "..", "..", "components", "milestones", "MilestonesPageView.tsx"), "utf8");
    expect(view).toContain("const presses: Presses = { engine, busy: () => engine.current.busy !== null, confirm, open, otherName, page: () => engine.current.page };");
    expect(yes.did).toEqual([`accept ${CLOSING} ${ASK}`]);
    const back = presses(false);
    await pressClosing(theirs, accept, back.p);
    expect(back.did).toEqual([]);
    const no = presses(true);
    await pressClosing(theirs, reject, no.p);
    expect(no.opened).toEqual([{ kind: "reason", target: CLOSING, ask: theirs, heading: "رفض إغلاق المشروع" }]);
    const mine = presses(true);
    await pressClosing(theirs, { kind: "withdraw", label: "سحب الطلب", tone: "dangerText" }, mine.p);
    expect(mine.did).toEqual([`withdraw ${CLOSING} ${ASK}`]);
    expect(mine.asked).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// The board, as drawn
// ---------------------------------------------------------------------------------------------------------------------------------

const ctx = (o: Partial<PageContext> = {}): PageContext => ({ otherName: NAME, projectTitle: "", agreedPrice: 50000, today: TODAY, now: NOW, ...o });
function board(p: MilestonesPage, o: { busy?: MilestonesState["busy"]; c?: Partial<PageContext> } = {}) {
  return renderToStaticMarkup(createElement(MilestonesBoard, {
    view: milestonesPageView(p, ctx(o.c)), busy: o.busy ?? null, landed: null, onAdd: () => {}, onAction: () => {}, onClosing: () => {},
  }));
}
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
/** Each card's HTML, in the order drawn. */
const cards = (html: string) => [...html.matchAll(/<li[^>]*data-milestone="([^"]+)"[\s\S]*?<\/article>/g)].map((m) => ({ id: m[1], html: m[0] }));
/** The labels of the buttons in `html`, in order. */
const buttons = (html: string) => [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map((m) => text(m[1]));

/** Every element under `node`, looking into each one's children without drawing it. */
function elementsOf(node: ReactNode, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) { for (const n of node) elementsOf(n, out); return out; }
  if (isValidElement(node)) {
    out.push(node);
    elementsOf((node.props as { children?: ReactNode }).children, out);
  }
  return out;
}

describe("THE TIMELINE: earliest first, whatever order the server sent, a plain dot each, and never a count or a numbered step", () => {
  // Sent latest first, as core's threadMilestones sends them: the page sorts them (the owner, 22 Nov 2026, «9-fix it»).
  const three = page({
    milestones: [
      wireMilestone(M3, { state: "proposed", mine: true, ask: wireAsk("add", { mine: true }), startsOn: "2027-01-05", endsOn: "2027-01-09", title: "الدهان" }),
      wireMilestone(M2, { startsOn: "2026-12-10", endsOn: "2026-12-20", title: "التبليط" }),
      wireMilestone(M1, { state: "done", startsOn: "2026-12-01", endsOn: "2026-12-05", title: "الحفر", fromOffer: true }),
    ],
  });

  it("the work's order, a dot by state, one line between dots and none after the last", () => {
    const html = board(three);
    expect(cards(html).map((c) => c.id)).toEqual([M1, M2, M3]);
    expect([...html.matchAll(/data-dot="([a-z]+)"/g)].map((m) => m[1])).toEqual(["done", "active", "proposed"]);
    expect(html.match(/origin-top rounded-full bg-linear-to-b/g)?.length).toBe(2);
    // No ordered list, no step numbers, no count of milestones.
    expect(html).not.toMatch(/<ol\b/);
    expect(text(html)).not.toMatch(/\b[1-3]\s*\/\s*3\b|3 مراحل|مرحلة 1/);
  });

  it("each milestone's words: its title, chip, days and amount, the line under them; each reader's own buttons", () => {
    const [m1, m2, m3] = cards(board(three));
    expect(text(m3.html)).toBe(`الدهان بانتظار موافقة ${NAME} 5 – 9 يناير 2027 · 12,000 ريال اقترحتها منذ يوم تعديل سحب الطلب`);
    expect(buttons(m3.html)).toEqual(["تعديل", "سحب الطلب"]);
    expect(text(m2.html)).toBe("التبليط جارية 10 – 20 ديسمبر · 12,000 ريال تنتهي 20 ديسمبر تم الإنجاز تعديل حذف المرحلة");
    expect(text(m1.html)).toBe("الحفر مكتملة 1 – 5 ديسمبر · 12,000 ريال من العرض");
    expect(buttons(m1.html)).toEqual([]);
    // Nothing here waits on the reader: no amber.
    for (const c of [m3, m2, m1]) expect(c.html, c.id).not.toContain("bg-[#fff3d6]");
  });

  it("what waits on the reader is amber, the request's lines drawn, the answer's buttons", () => {
    const p = page({ milestones: [wireMilestone(M1, { ask: wireAsk("change", { change: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 15000 } }) })] });
    const [c] = cards(board(p));
    expect(text(c.html)).toBe(
      "التبليط تعديل بانتظار موافقتك 10 – 20 ديسمبر · 12,000 ريال تنتهي 20 ديسمبر المبلغ: 15,000 ريال بدلًا من 12,000 ريال يبقى الحالي ساريًا حتى توافق قبول التعديل رفض مع السبب",
    );
    expect(c.html).toContain("bg-[#fff3d6] text-[#9a5b00]");
    expect(c.html).toContain("border-[#9a5b00]/40");
  });

  it("while a step is out every button waits, and only its own spins", () => {
    const p = page({ milestones: [wireMilestone(M2), wireMilestone(M1, { ask: wireAsk("done") })] });
    const html = board(p, { busy: { target: M1, kind: "accept" } });
    expect([...html.matchAll(/<button\b[^>]*>/g)].every((b) => /\sdisabled=""/.test(b[0]))).toBe(true);
    expect([...html.matchAll(/aria-busy="true"/g)]).toHaveLength(2); // the list, and the one button
    expect(html).toMatch(/<button[^>]*aria-busy="true"[^>]*>[\s\S]*?نعم، اكتملت/);
  });
});

describe("THE CLOSE, HISTORY, THE EMPTY PAGE AND THE FOOT, as drawn", () => {
  it("the close asked by the other side is pinned above, with «تأكيد الإغلاق» and «رفض»; nothing new is offered", () => {
    const html = board(page({ closing: wireAsk("close"), milestones: [wireMilestone(M1)] }));
    const box = /<section[^>]*data-closing[\s\S]*?<\/section>/.exec(html)![0];
    expect(text(box)).toBe(`طلب إغلاق المشروع من ${NAME} بعد التأكيد يُغلق المشروع نهائيًا ولا يمكن التراجع، ويقيّم كل منكما الآخر. تأكيد الإغلاق رفض`);
    expect(box).toMatch(/<button[^>]*bg-\[#c62828\][^>]*>[\s\S]*?تأكيد الإغلاق/);
    expect(html.indexOf("data-closing")).toBeLessThan(html.indexOf("data-milestone"));
    expect(html).not.toContain("data-add");
    expect(buttons(cards(html)[0].html)).toEqual([]);
  });

  it("while a step is out the close box's buttons wait too, and only its own spins", () => {
    const pg = page({ closing: wireAsk("close"), milestones: [wireMilestone(M1, { ask: wireAsk("done", { id: "other" }) })] });
    for (const busy of [{ target: CLOSING, kind: "accept" as const }, { target: M1, kind: "accept" as const }]) {
      const box = /<section[^>]*data-closing[\s\S]*?<\/section>/.exec(board(pg, { busy }))![0];
      const all = [...box.matchAll(/<button\b[^>]*>/g)].map((b) => b[0]);
      expect(all.length, busy.target).toBe(2);
      expect(all.every((b) => /\sdisabled=""/.test(b)), busy.target).toBe(true);
      expect(all.filter((b) => b.includes('aria-busy="true"')).length, busy.target).toBe(busy.target === CLOSING ? 1 : 0);
    }
  });

  it("my own close waits on the other side: «سحب الطلب» only", () => {
    const box = /<section[^>]*data-closing[\s\S]*?<\/section>/.exec(board(page({ closing: wireAsk("close", { mine: true }) })))![0];
    expect(text(box)).toBe(`طلبت إغلاق المشروع بانتظار رد ${NAME}. بعد الموافقة يُغلق المشروع نهائيًا. سحب الطلب`);
  });

  it("a page that is history says so, pins no close, and draws no button", () => {
    const html = board(page({ hire: "cancelled", closing: wireAsk("close"), milestones: [wireMilestone(M1, { ask: wireAsk("done") })] }));
    expect(text(html)).toContain("أُلغي المشروع، والمراحل للاطلاع فقط");
    expect(html).not.toContain("data-closing");
    expect(buttons(html)).toEqual([]);
    expect(text(cards(html)[0].html)).toContain("لم تكتمل");
    expect(text(cards(html)[0].html)).toContain("انتهى المشروع قبل الرد");
  });

  it("no milestone: «لا مراحل بعد», how they work, and «إضافة أول مرحلة» — with the add above while something can be asked", () => {
    const html = board(page({ milestones: [] }));
    const empty = /<div[^>]*data-empty[\s\S]*$/.exec(html)![0];
    expect(text(empty)).toContain(`لا مراحل بعد قسّم العمل إلى مراحل: لكل مرحلة عنوان وتفاصيل وتاريخ ومبلغ. لا تُسجّل المرحلة إلا بموافقة ${NAME}. إضافة أول مرحلة`);
    expect(html).toContain("data-add");
    const history = board(page({ milestones: [], hire: "done" }));
    expect(text(history)).toContain("لم تُسجّل مراحل لهذا المشروع");
    expect(buttons(history)).toEqual([]);
  });

  it("THE FOOT is money, not a count: the sentence as the app says it, its figures set apart, and nothing drawn beside it", () => {
    const p = page({ milestones: [wireMilestone(M2, { amount: 20000 }), wireMilestone(M1, { state: "done", amount: 5000 }), wireMilestone(M3, { state: "proposed", amount: 9000 })] });
    const html = board(p);
    // Both places that draw it (the sticky foot, the wide screen's side panel) hold the sentence and nothing else: the app's
    // `_money` is one Text, and the owner's milestones decision (18 Nov) is no count and no stepper, so no bar either.
    const feet = [...html.matchAll(/<div[^>]*data-money=""[^>]*>([\s\S]*?)<\/div>/g)].map((m) => m[1]);
    expect(feet.length).toBe(2);
    for (const foot of feet) {
      expect(text(foot)).toBe("مجموع المراحل المتفق عليها 25,000 ريال من السعر المتفق عليه 50,000 ريال");
      expect([...foot.matchAll(/<strong[^>]*>([^<]*)<\/strong>/g)].map((m) => m[1])).toEqual(["25,000 ريال", "50,000 ريال"]);
      expect(new Set([...foot.matchAll(/<([a-z][a-z0-9]*)\b/g)].map((m) => m[1]))).toEqual(new Set(["span", "strong"]));
    }
    expect(html).not.toMatch(/scaleX|role="progressbar"|<progress\b|<meter\b/);
    expect(text(board(p, { c: { agreedPrice: null } }))).toContain("مجموع المراحل المتفق عليها 25,000 ريال");
    expect(board(page({ milestones: [wireMilestone(M3, { state: "proposed" })] }))).not.toContain("data-money");
  });

  it("the skeleton is shaped like the timeline: a dot and a card per row, a line between", () => {
    const html = renderToStaticMarkup(createElement(MilestonesSkeleton, { rows: 3 }));
    expect(html.match(/<li\b/g)?.length).toBe(3);
    expect(html.match(/absolute bottom-0 top-10/g)?.length).toBe(2);
    expect(html).toContain('aria-busy="true"');
  });

  it("a button's press reaches the page with its card and its action; the close box's with its own", () => {
    const pressed: string[] = [];
    const view = milestonesPageView(page({ milestones: [wireMilestone(M1)], closing: null }), ctx());
    const tree = MilestonesTimeline({ items: view.items, busy: null, landed: null, onAction: (item, a: MilestoneAction) => pressed.push(`${item.id} ${a.kind}`) });
    const presses = elementsOf(tree).filter((e) => e.type === MilestoneButton);
    expect(presses.map((e) => (e.props as { label: string }).label)).toEqual(["تم الإنجاز", "تعديل", "حذف المرحلة"]);
    for (const b of presses) (b.props as { onClick: () => void }).onClick();
    expect(pressed).toEqual([`${M1} done`, `${M1} edit`, `${M1} remove`]);
  });
});
