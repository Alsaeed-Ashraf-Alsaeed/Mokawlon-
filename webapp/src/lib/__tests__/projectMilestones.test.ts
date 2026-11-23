// منصة مقاولون — a project's milestones on the site (design D; migrations 0481, 0482, 0487), against the app's
// mobile-app/lib/data/models/project_milestones.dart, lib/ui/pages/project_milestones_page.dart and
// lib/ui/widgets/milestones/milestone_sheets.dart: the page and a chat card read as sent (every name exactly, the server's order
// kept, anything this build cannot draw left out, never read as a neighbour); what each milestone says to its reader and which
// buttons it has; the close box, the history, the foot; the sheets' checks in the door's units. Every expectation is written
// out here; the WORDS are then held to the Dart itself, both ways.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  ASK_KIND_NAMES, ASK_STATE_NAMES, ASK_STEP_NAMES, ARABIC_MONTHS, confirmCloseWords, MILESTONE_STATE_NAMES, MILESTONES_MAX,
  addDays, amountText, amountTyped, askIsEnd, askTitle, atHand, checkMilestoneDraft, earliestFirst, checkReason, closingView, codePoints,
  confirmDoneWords, confirmRemoveWords, cutToCodePoints, dayButtonWords, emptyView, formatRiyals, hireEnded, messageAsk,
  milestoneActions, milestoneAmountOf, milestoneCardView, milestoneChangeLines, milestoneChip, milestoneDay, milestoneDraft,
  milestoneRange, milestoneSub, milestoneUnchanged, milestonesAbout, milestonesHref, milestonesPage, milestonesPageView,
  moneyView, pageCanAsk, pageLive, readOnlyLine, riyadhDay, severalUnfinished, sheetInputOf, sheetWords, unfinishedMilestoneLine,
  type MilestoneValues, type MilestonesPage, type PageContext, type ProjectMilestone,
} from "@/lib/models/projectMilestones";
import {
  ASK_KINDS, ASK_STATES, ASK_STEPS, MILESTONE_STATES,
  type Milestone as CoreMilestone, type MessageAsk as CoreMessageAsk, type OpenAsk as CoreOpenAsk,
  type ProjectMilestones as CorePage,
} from "../../../../backend/core/src/milestones.ts";

const REPO = join(__dirname, "..", "..", "..", "..");
const APP = join(REPO, "mobile-app", "lib");
const SRC = join(__dirname, "..", "..");

const CHAT = "01a0c1d2-0000-7000-8000-00000000c481";
const REQUEST = "01a0c1d2-0000-7000-8000-00000000a481";
const M1 = "01a0c1d2-0000-7000-8000-00000000b001";
const M2 = "01a0c1d2-0000-7000-8000-00000000b002";
const M3 = "01a0c1d2-0000-7000-8000-00000000b003";
const ASK = "01a0c1d2-0000-7000-8000-00000000d001";
const NAME = "مؤسسة فوز";
const TODAY = "2026-12-15";
const NOW = new Date("2026-12-15T09:00:00.000Z");

/** A milestone as core sends it (its Milestone type: a field it does not have is a type error here). */
function wireMilestone(id: string, o: Partial<CoreMilestone> = {}): CoreMilestone {
  return {
    id, title: "التبليط", details: "بلاط أرضيات الدور الأرضي", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000,
    state: "active", mine: false, fromOffer: false, createdAt: "2026-12-14T09:00:00.000Z", ask: null, offeredEndsOn: null, ...o,
  };
}
function wireAsk(kind: CoreOpenAsk["kind"], o: Partial<CoreOpenAsk> = {}): CoreOpenAsk {
  return { id: ASK, kind, mine: false, askedAt: "2026-12-14T10:00:00.000Z", change: null, revision: 1, ...o };
}
function wirePage(o: Partial<CorePage> = {}): CorePage {
  return {
    requestId: REQUEST, role: "customer", hire: "hired", otherGone: false, closing: null, canReview: false,
    milestones: [wireMilestone(M1)], hiredOn: "2026-11-20", ...o,
  };
}
const page = (o: Partial<CorePage> = {}): MilestonesPage => {
  const p = milestonesPage(wirePage(o));
  expect(p).not.toBeNull();
  return p as MilestonesPage;
};
const one = (m: Partial<CoreMilestone> = {}, o: Partial<CorePage> = {}): [MilestonesPage, ProjectMilestone] => {
  const p = page({ milestones: [wireMilestone(M1, m)], ...o });
  return [p, p.milestones[0]];
};
const ctx = (o: Partial<PageContext> = {}): PageContext =>
  ({ otherName: NAME, projectTitle: "ترميم فيلا", agreedPrice: 50000, today: TODAY, now: NOW, ...o });
const CHANGE: MilestoneValues = { title: "التبليط والعزل", details: "", startsOn: "2026-12-12", endsOn: "2026-12-24", amount: 15000 };

describe("the page, read as sent", () => {
  it("every field of the page and of a milestone; the days as calendar days, the title and details trimmed", () => {
    const p = milestonesPage(wirePage({
      role: "contractor", canReview: true,
      milestones: [wireMilestone(M1, { title: "  التبليط ", details: " بلاط ", mine: true, fromOffer: true, amount: 4500.5 })],
    }));
    expect(p).toEqual({
      requestId: REQUEST, role: "contractor", hire: "hired", otherGone: false, closing: null, canReview: true, hiredOn: "2026-11-20",
      milestones: [{
        id: M1, state: "active", mine: true, fromOffer: true, createdAt: "2026-12-14T09:00:00.000Z", ask: null, offeredEndsOn: null,
        values: { title: "التبليط", details: "بلاط", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 4500.5 },
      }],
    });
  });

  it("0503: a moved milestone's offered end and the hire's day, each a calendar day or none (the app's milestoneDay, _wireDay)", () => {
    const moved = (offeredEndsOn: unknown) =>
      page({ milestones: [wireMilestone(M1, { offeredEndsOn } as Partial<CoreMilestone>)] }).milestones[0].offeredEndsOn;
    expect(moved("2026-12-05")).toBe("2026-12-05");
    for (const bad of [null, undefined, "", "2026-02-30", "5 ديسمبر", 20261205]) expect(moved(bad), String(bad)).toBeNull();
    const hired = (hiredOn: unknown) => page({ hiredOn } as Partial<CorePage>).hiredOn;
    expect(hired("2026-11-20")).toBe("2026-11-20");
    for (const bad of [null, undefined, "", "2026-13-01", "اليوم"]) expect(hired(bad), String(bad)).toBe("");
  });

  it("an open request carries the version it was read at (0487): a whole number from 1, anything else none", () => {
    const rev = (revision: unknown) =>
      milestonesPage(wirePage({ milestones: [wireMilestone(M1, { ask: { ...wireAsk("done"), revision } as CoreOpenAsk })] }))!
        .milestones[0].ask!.revision;
    expect(rev(1)).toBe(1);
    expect(rev(7)).toBe(7);
    for (const bad of [0, -1, 1.5, "2", null, undefined]) expect(rev(bad), String(bad)).toBeNull();
    expect(page({ closing: wireAsk("close", { revision: 3 }) }).closing!.revision).toBe(3);
  });

  it("THE ORDER is the work's (the owner, 22 Nov 2026, «9-fix it»): by the start day, the earliest first, then the first made, then the id, whatever order the server sent", () => {
    const made = (id: string, startsOn: string, createdAt: string) => wireMilestone(id, { startsOn, endsOn: "2027-03-01", createdAt });
    // The server's own order (latest first: the start day, then the newest made, then the id DESC), and shuffles of it: the app's fixtures.
    const latestFirst = [
      made(M1, "2027-01-10", "2026-11-18T09:00:00.000Z"), // «الأسقف والجدران», January
      made(M2, "2026-12-01", "2026-11-19T09:00:00.000Z"), // the same day as M3, made later: by the moment, not the id
      made(M3, "2026-12-01", "2026-11-18T09:00:00.000Z"),
      made("m-b", "2026-11-20", "2026-11-18T09:00:00.000Z"), // the same day and moment as m-a: by the id
      made("m-a", "2026-11-20", "2026-11-18T09:00:00.000Z"), // «الأساسات والقواعد», November
    ];
    const want = ["m-a", "m-b", M3, M2, M1];
    for (const sent of [latestFirst, [...latestFirst].reverse(), [latestFirst[2], latestFirst[0], latestFirst[4], latestFirst[1], latestFirst[3]]]) {
      expect(page({ milestones: sent }).milestones.map((m) => m.id), sent.map((m) => m.id).join()).toEqual(want);
    }
    // The moment is compared as an INSTANT, not as the text it was sent in: 10:00 at +03:00 is 07:00 UTC, before 09:00 UTC.
    const zones = [made("z-2", "2026-12-01", "2026-11-18T09:00:00.000Z"), made("z-1", "2026-12-01", "2026-11-18T10:00:00+03:00")];
    expect(page({ milestones: zones }).milestones.map((m) => m.id)).toEqual(["z-1", "z-2"]);
    // A milestone the server sent no time for was made «at the epoch»: first among its day (the app's `_moment`).
    const none = [made("n-2", "2026-12-01", "2026-11-18T09:00:00.000Z"), { ...made("n-1", "2026-12-01", ""), createdAt: undefined as unknown as string }];
    expect(page({ milestones: none }).milestones.map((m) => m.id)).toEqual(["n-1", "n-2"]);
    // The app's: the same rule, in the same words.
    const model = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/data/models/project_milestones.dart"), "utf8");
    expect(model).toContain("(ProjectMilestone m) => m.values.startsOn,");
    expect(model).toContain("final int byMade = a.createdAt.compareTo(b.createdAt);");
    expect(model).toContain("return byMade != 0 ? byMade : a.id.compareTo(b.id);");
    expect(model).toContain("for (final ProjectMilestone m in milestones) {");
  });

  it("earliestFirst: by the day, a tie by `then`, past that as they came; a copy, the input left as it is", () => {
    const items = [{ d: "2026-12-02", k: "a" }, { d: "2026-12-01", k: "b" }, { d: "2026-12-02", k: "c" }, { d: "2026-12-01", k: "d" }];
    const asSent = [...items];
    expect(earliestFirst(items, (i) => i.d).map((i) => i.k)).toEqual(["b", "d", "a", "c"]);
    expect(earliestFirst(items, (i) => i.d, (x, y) => (x.k < y.k ? 1 : x.k > y.k ? -1 : 0)).map((i) => i.k)).toEqual(["d", "b", "c", "a"]);
    expect(items).toEqual(asSent);
  });

  it("every state and kind by its exact name; one this build does not know is no milestone and no ask, never a neighbour", () => {
    for (const state of ["proposed", "active", "done"] as const) expect(one({ state })[1].state).toBe(state);
    for (const bad of ["dropped", "Active", "", null, "pending"]) {
      expect(page({ milestones: [wireMilestone(M1, { state: bad as CoreMilestone["state"] })] }).milestones, String(bad)).toEqual([]);
    }
    for (const kind of ["add", "remove", "done"] as const) expect(one({ ask: wireAsk(kind) })[1].ask?.kind).toBe(kind);
    for (const bad of ["edit", "Done", "", null]) {
      expect(one({ ask: { ...wireAsk("done"), kind: bad } as unknown as CoreOpenAsk })[1].ask, String(bad)).toBeNull();
    }
    // The close is the project's, never a milestone's.
    expect(one({ ask: wireAsk("close") })[1].ask).toBeNull();
    // The page's closing is a close, or nothing.
    expect(page({ closing: wireAsk("done") }).closing).toBeNull();
    expect(page({ closing: wireAsk("close", { mine: true }) }).closing).toMatchObject({ kind: "close", mine: true });
  });

  it("a change says what it changes to, or it is no ask; only a change carries values", () => {
    const change = wireAsk("change", { change: { ...CHANGE } });
    expect(one({ ask: change })[1].ask?.change).toEqual(CHANGE);
    expect(one({ ask: wireAsk("change", { change: null }) })[1].ask).toBeNull();
    expect(one({ ask: wireAsk("change", { change: { ...CHANGE, endsOn: "2026-02-30" } }) })[1].ask).toBeNull();
    expect(one({ ask: wireAsk("remove", { change: { ...CHANGE } }) })[1].ask?.change).toBeNull();
  });

  it("a page is a project and a side: no request, or a role this build does not know, is no page; a hire it does not know is null", () => {
    expect(milestonesPage(wirePage({ requestId: "" }))).toBeNull();
    expect(milestonesPage({ ...wirePage(), requestId: 7 })).toBeNull();
    expect(milestonesPage({ ...wirePage(), role: "moderator" })).toBeNull();
    for (const bad of [null, "x", 7, []]) expect(milestonesPage(bad)).toBeNull();
    expect(milestonesPage({ ...wirePage(), hire: "paused" })!.hire).toBeNull();
    for (const hire of ["hired", "done", "cancelled"] as const) expect(page({ hire }).hire).toBe(hire);
  });

  it("LIVE is a hire under way with the other person still here; a close waiting holds the asking, not the answers", () => {
    expect(pageLive(page())).toBe(true);
    expect(pageCanAsk(page())).toBe(true);
    expect(pageLive(page({ otherGone: true }))).toBe(false);
    for (const hire of ["done", "cancelled"] as const) {
      expect(pageLive(page({ hire }))).toBe(false);
      expect(hireEnded(page({ hire }))).toBe(true);
    }
    expect(pageLive(milestonesPage({ ...wirePage(), hire: "paused" })!)).toBe(false);
    expect(hireEnded(page())).toBe(false);
    const closing = page({ closing: wireAsk("close") });
    expect(pageLive(closing)).toBe(true);
    expect(pageCanAsk(closing)).toBe(false);
  });

  it("a day is a calendar day, `YYYY-MM-DD`, or none; a milestone without its five values is none", () => {
    expect(milestoneDay("2026-12-10")).toBe("2026-12-10");
    expect(milestoneDay("2028-02-29")).toBe("2028-02-29");
    for (const bad of ["2026-02-30", "2027-02-29", "2026-13-01", "2026-00-10", "2026-1-10", "2026-12-10T00:00:00Z", "", null, 20261210]) {
      expect(milestoneDay(bad), String(bad)).toBeNull();
    }
    for (const broken of [{ title: "  " }, { title: 7 }, { startsOn: "x" }, { endsOn: "2026-02-31" }, { amount: "12000" }, { amount: Number.NaN }]) {
      expect(page({ milestones: [{ ...wireMilestone(M1), ...broken } as unknown as CoreMilestone] }).milestones, JSON.stringify(broken)).toEqual([]);
    }
    // Details are optional: none, or not a string, is ''.
    expect(page({ milestones: [{ ...wireMilestone(M1), details: null } as unknown as CoreMilestone] }).milestones[0].values.details).toBe("");
    // A time that is no time is kept as none ('').
    expect(one({ createdAt: "not a time" })[1].createdAt).toBe("");
  });

  it("at most fifty milestones, the server's own bound; one it cannot draw is left out, never the page", () => {
    const many = Array.from({ length: 60 }, (_, i) => wireMilestone(`m-${i}`));
    expect(page({ milestones: many }).milestones).toHaveLength(MILESTONES_MAX);
    expect(MILESTONES_MAX).toBe(50);
    expect(page({ milestones: [wireMilestone(M1), { id: "" } as CoreMilestone, wireMilestone(M2)] }).milestones.map((m) => m.id)).toEqual([M1, M2]);
  });

  it("every name this build reads is core's own, for each kind", () => {
    expect([...MILESTONE_STATE_NAMES]).toEqual([...MILESTONE_STATES]);
    expect([...ASK_KIND_NAMES]).toEqual([...ASK_KINDS]);
    expect([...ASK_STATE_NAMES]).toEqual([...ASK_STATES]);
    expect([...ASK_STEP_NAMES]).toEqual([...ASK_STEPS]);
  });

  it("the milestone at hand is the earliest agreed one not done, else the earliest proposed; several not done is a word, never a count", () => {
    const p = page({
      milestones: [
        wireMilestone(M3, { state: "proposed", startsOn: "2027-03-01", endsOn: "2027-03-05" }),
        wireMilestone(M2, { state: "active", startsOn: "2027-02-01", endsOn: "2027-02-05" }),
        wireMilestone(M1, { state: "done", startsOn: "2027-01-01", endsOn: "2027-01-05" }),
      ],
    });
    expect(atHand(p)?.id).toBe(M2);
    expect(severalUnfinished(p)).toBe(true);
    const proposals = page({
      milestones: [wireMilestone(M3, { state: "proposed" }), wireMilestone(M2, { state: "proposed" }), wireMilestone(M1, { state: "done" })],
    });
    expect(atHand(proposals)?.id).toBe(M2);
    const done = page({ milestones: [wireMilestone(M2, { state: "proposed" }), wireMilestone(M1, { state: "done" })] });
    expect(severalUnfinished(done)).toBe(false);
    expect(atHand(page({ milestones: [wireMilestone(M1, { state: "done" })] }))).toBeNull();
    expect(atHand(page({ milestones: [] }))).toBeNull();
  });

  it("the page's address is under its chat", () => {
    expect(milestonesHref(CHAT)).toBe(`/me/chats/${CHAT}/milestones`);
    expect(milestonesHref("a/b")).toBe("/me/chats/a%2Fb/milestones");
  });
});

describe("a milestones card in the chat (core's messageAsk), read as sent", () => {
  const card = (o: Partial<CoreMessageAsk> = {}): CoreMessageAsk => ({
    id: ASK, step: "asked", kind: "add", state: "open", mine: false, latest: true, milestoneId: M1,
    values: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 }, was: null, reason: null,
    revision: 2, ...o,
  });

  it("every field, and what an end is; the title is a change's old one", () => {
    expect(messageAsk(card())).toEqual({
      id: ASK, step: "asked", kind: "add", state: "open", mine: false, latest: true, milestoneId: M1,
      values: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 }, was: null, reason: "",
      revision: 2,
    });
    for (const step of ["accepted", "rejected", "withdrawn"] as const) expect(askIsEnd(messageAsk(card({ step }))!)).toBe(true);
    for (const step of ["asked", "revised"] as const) expect(askIsEnd(messageAsk(card({ step }))!)).toBe(false);
    const change = messageAsk(card({ kind: "change", was: { ...CHANGE, title: "القديم" } }))!;
    expect(askTitle(change)).toBe("القديم");
    expect(askTitle(messageAsk(card())!)).toBe("التبليط");
    expect(messageAsk(card({ reason: "  السعر مرتفع " }))!.reason).toBe("السعر مرتفع");
  });

  it("a step, kind or state this build does not know is no card; a milestone's card says which, a change what it changes from", () => {
    expect(messageAsk({ ...card(), step: "edited" })).toBeNull();
    expect(messageAsk({ ...card(), kind: "edit" })).toBeNull();
    expect(messageAsk({ ...card(), state: "closed" })).toBeNull();
    expect(messageAsk(card({ id: "" }))).toBeNull();
    expect(messageAsk(card({ values: null }))).toBeNull();
    expect(messageAsk(card({ kind: "change", was: null }))).toBeNull();
    for (const state of ["open", "accepted", "rejected", "withdrawn", "ended"] as const) expect(messageAsk(card({ state }))?.state).toBe(state);
    // The close: no values and no milestone, whatever is sent.
    const close = messageAsk(card({ kind: "close", values: null, milestoneId: M1 }))!;
    expect(close).toMatchObject({ kind: "close", values: null, milestoneId: "" });
    expect(askTitle(close)).toBe("");
    expect(messageAsk(card({ revision: 0 }))!.revision).toBeNull();
  });
});

describe("what each milestone says to its reader", () => {
  const chip = (m: Partial<CoreMilestone>, ended = false, today = TODAY) =>
    milestoneChip(one(m)[1], { otherName: NAME, today, ended });

  it("what waits on whom, by name, by side; «بانتظار موافقتك» waits on the reader", () => {
    expect(chip({ state: "proposed", mine: true })).toEqual({ label: `بانتظار موافقة ${NAME}`, needsMe: false });
    expect(chip({ state: "proposed", mine: false })).toEqual({ label: "بانتظار موافقتك", needsMe: true });
    expect(chip({ ask: wireAsk("change", { mine: true, change: { ...CHANGE } }) })).toEqual({ label: `تعديل بانتظار ${NAME}`, needsMe: false });
    expect(chip({ ask: wireAsk("change", { change: { ...CHANGE } }) })).toEqual({ label: "تعديل بانتظار موافقتك", needsMe: true });
    expect(chip({ ask: wireAsk("done", { mine: true }) })).toEqual({ label: `بانتظار تأكيد ${NAME}`, needsMe: false });
    expect(chip({ ask: wireAsk("done") })).toEqual({ label: "بانتظار تأكيدك", needsMe: true });
    expect(chip({ ask: wireAsk("remove", { mine: true }) })).toEqual({ label: `حذف بانتظار ${NAME}`, needsMe: false });
    expect(chip({ ask: wireAsk("remove") })).toEqual({ label: "حذف بانتظار موافقتك", needsMe: true });
    expect(chip({ state: "done", ask: wireAsk("remove") })).toEqual({ label: "مكتملة", needsMe: false });
  });

  it("an agreed one by its days against Riyadh's today: «قادمة», «جارية» through its last day, «متأخرة» after it", () => {
    expect(chip({ startsOn: "2026-12-16", endsOn: "2026-12-20" }).label).toBe("قادمة");
    expect(chip({ startsOn: "2026-12-15", endsOn: "2026-12-20" }).label).toBe("جارية");
    expect(chip({ startsOn: "2026-12-01", endsOn: "2026-12-15" }).label).toBe("جارية");
    expect(chip({ startsOn: "2026-12-01", endsOn: "2026-12-14" }).label).toBe("متأخرة");
  });

  it("ONCE THE HIRE HAS ENDED nothing waits on anyone: «مكتملة», «لم تكتمل», «لم تُعتمد»", () => {
    expect(chip({ state: "done" }, true).label).toBe("مكتملة");
    expect(chip({ state: "active", ask: wireAsk("done") }, true)).toEqual({ label: "لم تكتمل", needsMe: false });
    expect(chip({ state: "proposed", mine: false }, true)).toEqual({ label: "لم تُعتمد", needsMe: false });
    expect(chip({ startsOn: "2026-12-01", endsOn: "2026-12-02" }, true).label).toBe("لم تكتمل");
  });

  it("the line under the days: who proposed it and when; an agreed one's start, end, or that its end passed; «من العرض»", () => {
    const sub = (m: Partial<CoreMilestone>, ended = false) => milestoneSub(one(m)[1], { otherName: NAME, today: TODAY, now: NOW, ended });
    expect(sub({ state: "proposed", mine: true })).toBe("اقترحتها منذ يوم");
    expect(sub({ state: "proposed", mine: false, createdAt: "2026-12-15T07:00:00.000Z" })).toBe(`مقترحة من ${NAME} · منذ ساعتين`);
    expect(sub({ state: "proposed", mine: true, createdAt: "" })).toBe("اقترحتها");
    expect(sub({ state: "proposed", mine: false, createdAt: "garbage" })).toBe(`مقترحة من ${NAME}`);
    expect(sub({ startsOn: "2026-12-18", endsOn: "2026-12-20" })).toBe("تبدأ 18 ديسمبر");
    expect(sub({ startsOn: "2026-12-10", endsOn: "2026-12-20" })).toBe("تنتهي 20 ديسمبر");
    expect(sub({ startsOn: "2026-12-10", endsOn: "2026-12-12" })).toBe("انتهى موعدها 12 ديسمبر");
    expect(sub({ startsOn: "2026-12-10", endsOn: "2026-12-12" }, true)).toBe("");
    expect(sub({ fromOffer: true, startsOn: "2026-12-10", endsOn: "2026-12-20" })).toBe("تنتهي 20 ديسمبر · من العرض");
    expect(sub({ state: "done", fromOffer: true })).toBe("من العرض");
    expect(sub({ state: "done" })).toBe("");
  });

  it("a change's old and new values, only what it changes; «يبقى الحالي ساريًا» by side; «هل تؤكد؟» and a removal by name", () => {
    const was: MilestoneValues = { title: "التبليط", details: "بلاط", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 };
    expect(milestoneChangeLines(CHANGE, was, 2026)).toEqual([
      "العنوان: «التبليط والعزل» بدلًا من «التبليط»",
      "التاريخ: 12 – 24 ديسمبر بدلًا من 10 – 20 ديسمبر",
      "المبلغ: 15,000 ريال بدلًا من 12,000 ريال",
      "التفاصيل: تُحذف",
    ]);
    expect(milestoneChangeLines({ ...was, details: "بلاط وعزل" }, was, 2026)).toEqual(["التفاصيل: بلاط وعزل"]);
    expect(milestoneChangeLines({ ...was, amount: 12000.004 }, was, 2026)).toEqual([]);
    expect(milestoneChangeLines({ ...was, amount: 12000.01 }, was, 2026)).toEqual(["المبلغ: 12,000 ريال بدلًا من 12,000 ريال"]);
    const view = (ask: CoreOpenAsk) => milestoneCardView(...one({ ask, title: "التبليط", details: "بلاط" }), ctx()).askLines;
    expect(view(wireAsk("change", { mine: true, change: { ...was, amount: 15000 } }))).toEqual([
      "المبلغ: 15,000 ريال بدلًا من 12,000 ريال", `يبقى الحالي ساريًا حتى موافقة ${NAME}`,
    ]);
    expect(view(wireAsk("change", { change: { ...was, amount: 15000 } })).at(-1)).toBe("يبقى الحالي ساريًا حتى توافق");
    expect(view(wireAsk("done"))).toEqual([`من ${NAME}: هذه المرحلة اكتملت. هل تؤكد؟`]);
    expect(view(wireAsk("done", { mine: true }))).toEqual([]);
    expect(view(wireAsk("remove"))).toEqual([`طلب حذف هذه المرحلة من ${NAME}`]);
    expect(view(wireAsk("remove", { mine: true }))).toEqual([]);
  });

  it("the card: title, chip, days and amount, line, details, and a request left open by an ended hire says so", () => {
    const [p, m] = one({ state: "proposed", mine: false, fromOffer: false, amount: 4500.5, ask: wireAsk("add") });
    expect(milestoneCardView(p, m, ctx())).toEqual({
      id: M1, state: "proposed", title: "التبليط", chip: "بانتظار موافقتك", needsMe: true, when: "10 – 20 ديسمبر · 4,501 ريال",
      sub: `مقترحة من ${NAME} · منذ يوم`, details: "بلاط أرضيات الدور الأرضي", askLines: [], askEnded: false,
      actions: [
        { kind: "accept", label: "قبول", tone: "filled" },
        { kind: "reject", label: "رفض مع السبب", tone: "outlined", heading: "رفض المرحلة" },
      ],
      moved: "",
    });
    // On a page that is not live nothing waits on the reader in amber, and no button is drawn.
    const [gone, gm] = one({ state: "proposed", mine: false, ask: wireAsk("add") }, { otherGone: true });
    expect(milestoneCardView(gone, gm, ctx())).toMatchObject({ chip: "بانتظار موافقتك", needsMe: false, actions: [] });
    // A request still open when the hire ended: no ask lines, the ended line instead.
    const [ended, em] = one({ ask: wireAsk("done") }, { hire: "cancelled" });
    expect(milestoneCardView(ended, em, ctx())).toMatchObject({ chip: "لم تكتمل", askLines: [], askEnded: true, actions: [] });
  });

  it("0503: a date the hire moved says why under its days, naming the hire's day; none without that day, none where nothing moved", () => {
    const moved = (offeredEndsOn: string | null, hiredOn: string) =>
      milestoneCardView(...one({ fromOffer: true, offeredEndsOn }, { hiredOn }), ctx()).moved;
    expect(moved("2026-12-05", "2026-12-10")).toBe("نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر");
    // The hire's day names its year where it is not today's (Riyadh's, ctx's 2026-12-15).
    expect(moved("2026-12-05", "2025-12-30")).toBe("نُقل إلى هذا التاريخ لأن العرض قُبل في 30 ديسمبر 2025");
    expect(moved(null, "2026-12-10")).toBe("");
    expect(moved("2026-12-05", "")).toBe("");
    // The app's words, from quote_terms.dart, and the page's rule.
    const terms = readFileSync(join(APP, "ui/widgets/quotes/quote_terms.dart"), "utf8");
    expect(terms).toContain("'نُقل إلى هذا التاريخ لأن العرض قُبل في ${quoteDayLabel(hiredOn, today: today)}'");
    expect(terms).toContain("return d.year == quoteDate(today).year ? dm : '$dm ${d.year}';");
    expect(readFileSync(join(APP, "ui/pages/project_milestones_page.dart"), "utf8"))
      .toContain("if (m.offeredEndsOn != null && page.hiredOn.isNotEmpty) ...<Widget>[");
  });
});

describe("THE BUTTONS each reader has on each milestone, and none at all on a page that is history", () => {
  const labels = (m: Partial<CoreMilestone>, o: Partial<CorePage> = {}) => milestoneActions(...one(m, o)).map((a) => `${a.kind}:${a.label}`);

  it("the other side's request: its own «yes», and a «no» with its reason sheet's heading", () => {
    expect(labels({ state: "proposed", ask: wireAsk("add") })).toEqual(["accept:قبول", "reject:رفض مع السبب"]);
    expect(labels({ ask: wireAsk("change", { change: { ...CHANGE } }) })).toEqual(["accept:قبول التعديل", "reject:رفض مع السبب"]);
    expect(labels({ ask: wireAsk("done") })).toEqual(["accept:نعم، اكتملت", "reject:لم تكتمل بعد"]);
    expect(labels({ ask: wireAsk("remove") })).toEqual(["accept:قبول الحذف", "reject:رفض مع السبب"]);
    const heading = (ask: CoreOpenAsk) => milestoneActions(...one({ ask }))[1].heading;
    expect(heading(wireAsk("add"))).toBe("رفض المرحلة");
    expect(heading(wireAsk("change", { change: { ...CHANGE } }))).toBe("رفض التعديل");
    expect(heading(wireAsk("done"))).toBe("لم تكتمل بعد");
    expect(heading(wireAsk("remove"))).toBe("رفض الحذف");
  });

  it("the reader's own request: «سحب الطلب», and «تعديل» on their own proposal only while something can be asked", () => {
    expect(labels({ state: "proposed", mine: true, ask: wireAsk("add", { mine: true }) })).toEqual(["edit:تعديل", "withdraw:سحب الطلب"]);
    expect(labels({ ask: wireAsk("done", { mine: true }) })).toEqual(["withdraw:سحب الطلب"]);
    expect(labels({ ask: wireAsk("change", { mine: true, change: { ...CHANGE } }) })).toEqual(["withdraw:سحب الطلب"]);
    expect(labels({ state: "proposed", mine: true, ask: wireAsk("add", { mine: true }) }, { closing: wireAsk("close", { id: "c" }) }))
      .toEqual(["withdraw:سحب الطلب"]);
  });

  it("an agreed milestone with nothing waiting: «تم الإنجاز», «تعديل», «حذف المرحلة» — held by a close, never by an answer", () => {
    expect(labels({})).toEqual(["done:تم الإنجاز", "edit:تعديل", "remove:حذف المرحلة"]);
    expect(labels({}, { closing: wireAsk("close", { id: "c" }) })).toEqual([]);
    // Answers are not held by a close.
    expect(labels({ ask: wireAsk("done") }, { closing: wireAsk("close", { id: "c" }) })).toEqual(["accept:نعم، اكتملت", "reject:لم تكتمل بعد"]);
    expect(labels({ state: "done" })).toEqual([]);
    // A proposal with no ask (a server that sent none) asks nothing.
    expect(labels({ state: "proposed" })).toEqual([]);
  });

  it("no button at all on a page that is history: closed, cancelled, the other gone, a hire this build does not know", () => {
    for (const o of [{ hire: "done" }, { hire: "cancelled" }, { otherGone: true }] as Partial<CorePage>[]) {
      expect(labels({ ask: wireAsk("done") }, o), JSON.stringify(o)).toEqual([]);
      expect(labels({}, o), JSON.stringify(o)).toEqual([]);
    }
    const unknown = milestonesPage({ ...wirePage(), hire: "paused" })!;
    expect(milestoneActions(unknown, unknown.milestones[0])).toEqual([]);
  });

  it("the tones: filled yes, outlined no, red withdraw and remove, a text edit", () => {
    const tones = (m: Partial<CoreMilestone>) => milestoneActions(...one(m)).map((a) => a.tone);
    expect(tones({})).toEqual(["filled", "text", "dangerText"]);
    expect(tones({ ask: wireAsk("done") })).toEqual(["filled", "outlined"]);
    expect(tones({ ask: wireAsk("done", { mine: true }) })).toEqual(["dangerText"]);
  });
});

describe("the close, the history, the empty page and the foot", () => {
  it("THE CLOSE waiting is pinned above: whose, what follows, and its buttons while live", () => {
    expect(closingView(page({ closing: wireAsk("close", { mine: true }) }), NAME)).toEqual({
      askId: ASK, mine: true, title: "طلبت إغلاق المشروع", body: `بانتظار رد ${NAME}. بعد الموافقة يُغلق المشروع نهائيًا.`,
      actions: [{ kind: "withdraw", label: "سحب الطلب", tone: "dangerText" }],
    });
    expect(closingView(page({ closing: wireAsk("close") }), NAME)).toEqual({
      askId: ASK, mine: false, title: `طلب إغلاق المشروع من ${NAME}`,
      body: "بعد التأكيد يُغلق المشروع نهائيًا ولا يمكن التراجع، ويقيّم كل منكما الآخر.",
      actions: [
        { kind: "accept", label: "تأكيد الإغلاق", tone: "danger" },
        { kind: "reject", label: "رفض", tone: "outlined", heading: "رفض إغلاق المشروع" },
      ],
    });
    // The other gone: still drawn, with no button. An ended hire: not drawn, it waits on nobody.
    expect(closingView(page({ closing: wireAsk("close"), otherGone: true }), NAME)?.actions).toEqual([]);
    for (const hire of ["done", "cancelled"] as const) expect(closingView(page({ closing: wireAsk("close"), hire }), NAME)).toBeNull();
    expect(closingView(page(), NAME)).toBeNull();
  });

  it("a page that is history says why, and a live one says nothing", () => {
    expect(readOnlyLine(page())).toBeNull();
    expect(readOnlyLine(page({ otherGone: true }))).toBe("حساب الطرف الآخر لم يعد متاحًا، والمراحل للاطلاع فقط");
    expect(readOnlyLine(page({ hire: "done" }))).toBe("أُغلق المشروع، والمراحل للاطلاع فقط");
    expect(readOnlyLine(page({ hire: "cancelled", otherGone: true }))).toBe("أُلغي المشروع، والمراحل للاطلاع فقط");
    expect(readOnlyLine(milestonesPage({ ...wirePage(), hire: "paused" })!)).toBe("المراحل للاطلاع فقط");
  });

  it("a page with no milestone: «لا مراحل بعد» and the way in while something can be asked; history says none were made", () => {
    expect(emptyView(page({ milestones: [] }), NAME)).toEqual({
      title: "لا مراحل بعد",
      hint: `قسّم العمل إلى مراحل: لكل مرحلة عنوان وتفاصيل وتاريخ ومبلغ. لا تُسجّل المرحلة إلا بموافقة ${NAME}.`,
      add: "إضافة أول مرحلة",
    });
    expect(emptyView(page({ milestones: [], closing: wireAsk("close") }), NAME)).toEqual({ title: "لا مراحل بعد", hint: null, add: null });
    expect(emptyView(page({ milestones: [], hire: "done" }), NAME)).toEqual({ title: "لم تُسجّل مراحل لهذا المشروع", hint: null, add: null });
  });

  it("THE FOOT is money, not a count: the agreed milestones' sum, and the price the customer accepted", () => {
    const p = page({
      milestones: [
        wireMilestone(M3, { state: "proposed", amount: 9000 }), wireMilestone(M2, { state: "active", amount: 12000 }),
        wireMilestone(M1, { state: "done", amount: 8000.5 }),
      ],
    });
    expect(moneyView(p, 50000)).toEqual({
      line: "مجموع المراحل المتفق عليها 20,001 ريال من السعر المتفق عليه 50,000 ريال",
      sumText: "20,001 ريال", priceText: "50,000 ريال",
    });
    expect(moneyView(p, null)?.line).toBe("مجموع المراحل المتفق عليها 20,001 ريال");
    expect(moneyView(page({ milestones: [wireMilestone(M1, { state: "proposed" })] }), 50000)).toBeNull();
    expect(moneyView(page({ milestones: [] }), 50000)).toBeNull();
  });

  it("the whole page: about, history, close, add, empty, items, foot", () => {
    const view = milestonesPageView(page({ closing: wireAsk("close", { mine: true }) }), ctx());
    expect(view.about).toBe("بخصوص المشروع: ترميم فيلا");
    expect(view.readOnly).toBeNull();
    expect(view.closing?.title).toBe("طلبت إغلاق المشروع");
    expect(view.canAdd).toBe(false);
    expect(view.empty).toBeNull();
    expect(view.items.map((i) => i.id)).toEqual([M1]);
    expect(view.money?.line).toBe("مجموع المراحل المتفق عليها 12,000 ريال من السعر المتفق عليه 50,000 ريال");
    expect(milestonesPageView(page(), ctx()).canAdd).toBe(true);
    expect(milestonesAbout("  ")).toBe("");
    expect(milestonesAbout(" ترميم ")).toBe("بخصوص المشروع: ترميم");
  });

  it("«تم الإنجاز» and «حذف المرحلة» are asked first, the removal in red; the close's answer a second time, final", () => {
    expect(confirmDoneWords("التبليط", NAME)).toEqual({
      title: "هل اكتملت مرحلة «التبليط»؟",
      body: `نرسل إلى ${NAME} طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة ${NAME}.`, yes: "إرسال الطلب", danger: false,
    });
    expect(confirmRemoveWords("التبليط", NAME)).toEqual({
      title: "حذف مرحلة «التبليط»؟", body: `نرسل إلى ${NAME} طلب الحذف، وتُحذف المرحلة بعد موافقة ${NAME}.`, yes: "إرسال الطلب",
      danger: true,
    });
    const sure = "إغلاق المشروع نهائي ولا يمكن التراجع عنه.";
    expect(confirmCloseWords(page({ milestones: [wireMilestone(M1, { state: "done" })] })))
      .toEqual({ title: "تأكيد الإغلاق", body: sure, yes: "إغلاق المشروع", danger: true });
  });

  it("«تأكيد الإغلاق» names the one milestone not done, in the asker's words (C-a, the owner, 19 Nov 2026): one, several, none", () => {
    const sure = "إغلاق المشروع نهائي ولا يمكن التراجع عنه.";
    const body = (ms: CoreMilestone[]) => confirmCloseWords(page({ milestones: ms })).body;
    // One not done: by name. The same day and moment: by the id, so M1 comes before M2 whatever order they were sent in.
    expect(body([wireMilestone(M2, { title: "الدهان", state: "done" }), wireMilestone(M1, { title: "التبليط" })]))
      .toBe(`${sure} ما زالت مرحلة «التبليط» لم تكتمل.`);
    // Several not done: the one at hand (the earliest agreed one, before any still proposed), never how many.
    expect(body([wireMilestone(M3, { title: "الدهان", state: "proposed" }), wireMilestone(M2, { title: "العزل" }),
      wireMilestone(M1, { title: "التبليط", state: "done" })])).toBe(`${sure} ما زالت مراحل لم تكتمل، منها «العزل».`);
    expect(body([wireMilestone(M2, { title: "العزل", state: "proposed" }), wireMilestone(M1, { title: "التبليط", state: "proposed" })]))
      .toBe(`${sure} ما زالت مراحل لم تكتمل، منها «التبليط».`);
    // Every one done, or none recorded: the first sentence alone (the «لم تُسجّل» line is the asker's only).
    expect(body([wireMilestone(M2, { state: "done" }), wireMilestone(M1, { state: "done" })])).toBe(sure);
    expect(body([])).toBe(sure);
    // The same line the asker's warning says (one helper, so the two cannot drift), and the app's own helper.
    expect(unfinishedMilestoneLine(page({ milestones: [wireMilestone(M1, { title: "التبليط" })] }))).toBe("ما زالت مرحلة «التبليط» لم تكتمل.");
    expect(unfinishedMilestoneLine(page({ milestones: [] }))).toBeNull();
    const dart = readFileSync(join(APP, "ui/widgets/milestones/milestone_sheets.dart"), "utf8");
    expect(dart).toContain("String closeAnswerWarning(ProjectMilestones page) {\n  const String sure = 'إغلاق المشروع نهائي ولا يمكن التراجع عنه.';\n"
      + "  final String? open = unfinishedMilestoneLine(page);\n  return open == null ? sure : '$sure $open';\n}");
    expect(dart).toContain("  final ProjectMilestone? open = page.atHand;\n  if (open == null) return null;\n  return page.severalUnfinished ? "
      + "'ما زالت مراحل لم تكتمل، منها «${open.title}».' : 'ما زالت مرحلة «${open.title}» لم تكتمل.';");
    expect(dart).toContain("body: closeAnswerWarning(page),");
  });
});

describe("days, ranges and riyals", () => {
  it("a range says the year only where it is not this year, or the two years differ", () => {
    expect(milestoneRange("2026-12-10", "2026-12-10", 2026)).toBe("10 ديسمبر");
    expect(milestoneRange("2026-12-10", "2026-12-10", 2027)).toBe("10 ديسمبر 2026");
    expect(milestoneRange("2026-12-10", "2026-12-20", 2026)).toBe("10 – 20 ديسمبر");
    expect(milestoneRange("2027-01-10", "2027-01-20", 2026)).toBe("10 – 20 يناير 2027");
    expect(milestoneRange("2026-11-28", "2026-12-05", 2026)).toBe("28 نوفمبر – 5 ديسمبر");
    expect(milestoneRange("2027-11-28", "2027-12-05", 2026)).toBe("28 نوفمبر – 5 ديسمبر 2027");
    expect(milestoneRange("2026-12-28", "2027-01-05", 2026)).toBe("28 ديسمبر 2026 – 5 يناير 2027");
  });

  it("riyals rounded and grouped by threes; Riyadh's day by Riyadh's clock; days moved across months and years", () => {
    expect(formatRiyals(12000)).toBe("12,000 ريال");
    expect(formatRiyals(100000000)).toBe("100,000,000 ريال");
    expect(formatRiyals(999.5)).toBe("1,000 ريال");
    expect(formatRiyals(0)).toBe("0 ريال");
    // 21:30 UTC is already the next day in Riyadh (UTC+3).
    expect(riyadhDay(new Date("2026-12-14T21:30:00.000Z"))).toBe("2026-12-15");
    expect(riyadhDay(new Date("2026-12-14T20:59:00.000Z"))).toBe("2026-12-14");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays(TODAY, 3650)).toBe("2036-12-12");
  });
});

describe("THE ADD AND EDIT SHEET checks what the door checks, in the door's units", () => {
  const draft = (o: Partial<ReturnType<typeof milestoneDraft>> = {}) =>
    ({ title: "التبليط", details: "", startsOn: "2026-12-16", endsOn: "2026-12-20", amount: "12000", ...o });
  const errors = (o: Partial<ReturnType<typeof milestoneDraft>>) => {
    const r = checkMilestoneDraft(draft(o), TODAY);
    return r.ok ? {} : r.errors;
  };

  it("a draft that passes is the values, the title's spaces folded, the details trimmed", () => {
    expect(checkMilestoneDraft(draft({ title: "  تبليط   الدور\n الأرضي ", details: "  بلاط  ", amount: "٤٥٠٠٫٥" }), TODAY)).toEqual({
      ok: true, values: { title: "تبليط الدور الأرضي", details: "بلاط", startsOn: "2026-12-16", endsOn: "2026-12-20", amount: 4500.5 },
    });
  });

  it("the title: 1 to 120 code points once trimmed and folded — an emoji is one, not two", () => {
    const bad = "اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر";
    expect(errors({ title: "   " })).toEqual({ title: bad });
    expect(errors({ title: "😀".repeat(120) })).toEqual({});
    expect(errors({ title: "😀".repeat(121) })).toEqual({ title: bad });
    expect(errors({ title: `${"ب".repeat(120)}   ` })).toEqual({});
    expect(errors({ title: `${"ب".repeat(60)}    ${"ب".repeat(59)}` })).toEqual({});
    expect(errors({ title: `${"ب".repeat(60)}    ${"ب".repeat(60)}` })).toEqual({ title: bad });
  });

  it("the details: at most 500 code points; the dates: both, the end not before the start, within ten years of Riyadh's today", () => {
    expect(errors({ details: "😀".repeat(500) })).toEqual({});
    expect(errors({ details: "😀".repeat(501) })).toEqual({ details: "التفاصيل أطول من المسموح (500 حرف)" });
    expect(errors({ startsOn: "" })).toEqual({ dates: "اختر تاريخ البداية وتاريخ النهاية" });
    expect(errors({ endsOn: "2026-02-30" })).toEqual({ dates: "اختر تاريخ البداية وتاريخ النهاية" });
    expect(errors({ startsOn: "2026-12-21", endsOn: "2026-12-20" })).toEqual({ dates: "تاريخ النهاية قبل تاريخ البداية" });
    expect(errors({ startsOn: "2026-12-20", endsOn: "2026-12-20" })).toEqual({});
    const far = "اختر تاريخ البداية وتاريخ النهاية، في حدود عشر سنوات من اليوم";
    expect(errors({ endsOn: addDays(TODAY, 3650) })).toEqual({});
    expect(errors({ endsOn: addDays(TODAY, 3651) })).toEqual({ dates: far });
    expect(errors({ startsOn: addDays(TODAY, -3650) })).toEqual({});
    expect(errors({ startsOn: addDays(TODAY, -3651) })).toEqual({ dates: far });
  });

  it("the amount: 0 to 100,000,000 riyals, in Western or Arabic digits; none is refused", () => {
    const bad = "اكتب مبلغًا من 0 إلى 100,000,000 ريال";
    expect(errors({ amount: "0" })).toEqual({});
    expect(errors({ amount: "100000000" })).toEqual({});
    expect(errors({ amount: "100000000.01" })).toEqual({ amount: bad });
    expect(errors({ amount: "" })).toEqual({ amount: bad });
    expect(errors({ amount: "." })).toEqual({ amount: bad });
    expect(milestoneAmountOf("١٢٬٠٠٠")).toBe(12000);
    expect(milestoneAmountOf("12,500.25")).toBe(12500.25);
    expect(milestoneAmountOf("۱۲")).toBe(12);
    expect(milestoneAmountOf(" ")).toBeNull();
  });

  it("the amount input keeps only its shape: digits as Western ones, one point, two places, nine digits", () => {
    expect(amountTyped("١٢٣")).toBe("123");
    expect(amountTyped("12٫5")).toBe("12.5");
    expect(amountTyped("12,000")).toBe("12000");
    expect(amountTyped("12.345")).toBeNull();
    expect(amountTyped("1.2.3")).toBeNull();
    expect(amountTyped("1234567890")).toBeNull();
    expect(amountTyped("12a")).toBeNull();
    expect(amountTyped("-5")).toBeNull();
    expect(amountTyped("")).toBe("");
  });

  it("an edit starts from the milestone's values, and an edit that changes nothing is said, never sent", () => {
    const was: MilestoneValues = { title: "التبليط", details: "بلاط", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 4500.5 };
    expect(milestoneDraft(was)).toEqual({ title: "التبليط", details: "بلاط", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: "4500.5" });
    expect(milestoneDraft(null)).toEqual({ title: "", details: "", startsOn: "", endsOn: "", amount: "" });
    expect([12000, 4500.25, 4500.5, 0.1].map(amountText)).toEqual(["12000", "4500.25", "4500.5", "0.1"]);
    expect(milestoneUnchanged(was, { ...was })).toBe(true);
    expect(milestoneUnchanged(was, { ...was, amount: 4500.504 })).toBe(true);
    for (const moved of [{ title: "x" }, { details: "" }, { startsOn: "2026-12-11" }, { endsOn: "2026-12-21" }, { amount: 4500.51 }]) {
      expect(milestoneUnchanged(was, { ...was, ...moved }), JSON.stringify(moved)).toBe(false);
    }
    expect(milestoneUnchanged(null, was)).toBe(false);
  });

  it("the inputs cut what is typed past the bound in code points, never inside a character", () => {
    expect(codePoints("😀ب")).toBe(2);
    expect(cutToCodePoints("abc", 5)).toBe("abc");
    expect(cutToCodePoints("😀😀😀", 2)).toBe("😀😀");
    // A family emoji is seven code points and one character: it goes whole, or not at all.
    expect(cutToCodePoints(`ب${"👨‍👩‍👧‍👦"}`, 5)).toBe("ب");
    expect(cutToCodePoints(`ب${"👨‍👩‍👧‍👦"}`, 8)).toBe(`ب${"👨‍👩‍👧‍👦"}`);
  });

  it("the sheet's words by mode; a server's refused field is said under its input; the day buttons' words", () => {
    expect(sheetWords("add", NAME)).toEqual({ heading: "مرحلة جديدة", note: `لا تُسجّل المرحلة إلا بموافقة ${NAME}.`, send: "إرسال الطلب" });
    expect(sheetWords("revise", NAME)).toEqual({ heading: "تعديل المرحلة المقترحة", note: `تبقى المرحلة بانتظار موافقة ${NAME}.`, send: "حفظ التعديل" });
    expect(sheetWords("change", NAME)).toEqual({
      heading: "تعديل المرحلة", note: `يبقى الحالي ساريًا حتى موافقة ${NAME} على التعديل.`, send: "إرسال طلب التعديل",
    });
    expect(["title", "details", "dates", "endsOn", "amount"].map(sheetInputOf)).toEqual(["title", "details", "dates", "dates", "amount"]);
    expect(dayButtonWords("")).toBe("اختر اليوم");
    expect(dayButtonWords("2026-12-05")).toBe("5 ديسمبر 2026");
  });

  it("a «no» needs its reason: 1 to 280 code points once trimmed", () => {
    expect(checkReason("  ")).toEqual({ ok: false, error: "اكتب سبب الرفض" });
    expect(checkReason(` ${"😀".repeat(280)} `)).toEqual({ ok: true, reason: "😀".repeat(280) });
    expect(checkReason("😀".repeat(281))).toEqual({ ok: false, error: "السبب أطول من المسموح (280 حرفًا)" });
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// THE WORDS, held to the Dart both ways
// ---------------------------------------------------------------------------------------------------------------------------------

/** Every string with an Arabic letter in a Dart file, comments left out; `$x` and `${…}` read as `{}`. */
function dartWords(path: string): Set<string> {
  const code = readFileSync(join(APP, path), "utf8").replace(/'\s*\n\s*'/g, "").split("\n").map((line) => {
    let q: string | null = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
      if (c === "'" || c === '"') { q = c; continue; }
      if (c === "/" && line[i + 1] === "/") return line.slice(0, i);
    }
    return line;
  }).join("\n");
  const out = new Set<string>();
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) {
    const s = (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, "{}").replace(/\$[A-Za-z_]\w*/g, "{}");
    if (/[ء-ي]/.test(s)) out.add(s);
  }
  return out;
}
/** Every string or template with an Arabic letter in a site file; `${…}` read as `{}`. */
function tsWords(path: string): Set<string> {
  const file = ts.createSourceFile(path, readFileSync(join(SRC, path), "utf8"), ts.ScriptTarget.Latest, true);
  const out = new Set<string>();
  const walk = (n: ts.Node): void => {
    let s: string | null = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) s = n.text;
    else if (ts.isTemplateExpression(n)) s = n.head.text + n.templateSpans.map((sp) => `{}${sp.literal.text}`).join("");
    if (s !== null && /[ء-ي]/.test(s)) out.add(s);
    ts.forEachChild(n, walk);
  };
  walk(file);
  return out;
}
const union = (sets: Iterable<Set<string>>) => new Set([...sets].flatMap((s) => [...s]));

/** The site's files that say the milestones' words. */
const SITE_FILES = ["lib/models/projectMilestones.ts", "lib/api/milestoneMessages.ts"];
/** The app's words the site does not say, each with its reason: the browser draws no first read (the server draws the page
 *  before it is sent), and its own date picker has its own buttons. */
const NOT_PORTED = new Set(["إعادة المحاولة", "إلغاء", "تم"]);

describe("THE WORDS are the app's, both ways", () => {
  const site = union(SITE_FILES.map(tsWords));
  const PAGE_AND_SHEETS = ["ui/pages/project_milestones_page.dart", "ui/widgets/milestones/milestone_sheets.dart"];

  it("every word the app's page and sheets say, the site says (the not ported named, each for its reason)", () => {
    const app = union(PAGE_AND_SHEETS.map(dartWords));
    // CONTROL: the extraction reads the page's words, not nothing.
    expect(app.size).toBeGreaterThan(60);
    expect(app).toContain("بانتظار موافقة {}");
    expect(app).toContain("هل اكتملت مرحلة «{}»؟");
    for (const w of NOT_PORTED) expect(app, w).toContain(w);
    expect([...app].filter((w) => !site.has(w) && !NOT_PORTED.has(w))).toEqual([]);
  });

  it("every sentence of the client's refusals, the site's table says", () => {
    const app = dartWords("data/api/milestones_api.dart");
    expect(app.size).toBeGreaterThanOrEqual(20);
    const messages = tsWords("lib/api/milestoneMessages.ts");
    expect([...app].filter((w) => !messages.has(w))).toEqual([]);
  });

  it("every word the site says is in the app's code", () => {
    const app = union([...PAGE_AND_SHEETS, "data/api/milestones_api.dart", "ui/widgets/project_plan/plan_widgets.dart",
      "ui/widgets/notifications/arabic_relative_time.dart", "ui/widgets/quotes/quote_terms.dart"].map(dartWords));
    expect(site.size).toBeGreaterThan(80);
    expect([...site].filter((w) => !app.has(w))).toEqual([]);
  });

  it("CONTROL: a word the app does not have is found missing", () => {
    const app = union(PAGE_AND_SHEETS.map(dartWords));
    expect(app.has("بانتظار موافقتك")).toBe(true);
    expect(app.has("بانتظار موافقتكم")).toBe(false);
  });

  it("the months are the app's, in its order", () => {
    const dart = readFileSync(join(APP, "ui/widgets/notifications/arabic_relative_time.dart"), "utf8");
    const list = /const List<String> _months = <String>\[([^\]]*)\]/.exec(dart)?.[1] ?? "";
    expect([...list.matchAll(/'([^']*)'/g)].map((m) => m[1])).toEqual([...ARABIC_MONTHS]);
  });
});
