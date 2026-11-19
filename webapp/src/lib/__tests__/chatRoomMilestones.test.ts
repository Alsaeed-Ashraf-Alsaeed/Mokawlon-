// منصة مقاولون — the chat room's part of a project's milestones (chatAbout.ts, RoomSteps, the cards): the app's words, word for
// word, and its rules — which row the top card draws and where it opens, which card carries buttons, the «+», one step at a time.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import {
  CHAT_ACCEPTED_OFFER, CHAT_CONTRACTOR_OFFER, CHAT_MILESTONES_TITLE, CHAT_MILESTONES_WAITING, CHAT_MY_OFFER, HIRE_DONE, HIRE_UNDER_WAY,
  PLAN_ADD, PLAN_CLOSE, PLAN_PLUS_TIP, RATE_THANKS, WITHDRAW_LABEL, DONE_QUESTION, ADVERT_GONE,
  aboutHref, answerLabels, askStateLine, bandView, chatAboutLine, chatHireLine, chatMilestonesLine, chatOfferLabel, chatRateLabel,
  chatRateQuestion, closeAskWarning, closeAskWords, closeNote, closeWaitsLine, hireEndedOf, milestoneCardHeading, milestoneEndLine,
  milestoneRefuseHeading, offerHref, planAddSub, planCloseSub, plansLive, roomAboutOf, roomCards, type RoomAbout,
} from "@/lib/models/chatAbout";
import { NO_STEPS, RoomSteps, roomMessage, type StepsView } from "@/components/chat/chatRoomEngine";
import { MilestoneAskCard } from "@/components/milestones/MilestoneChatCard";
import { CONFIRM_CLOSE_WORDS, milestonesPage, type MessageAsk, type MilestonesPage } from "@/lib/models/projectMilestones";

const APP = join(__dirname, "..", "..", "..", "..", "mobile-app/lib");
const dart = (p: string) => readFileSync(join(APP, p), "utf8");
const ABOUT = dart("ui/widgets/chat/chat_about.dart");
const CARDS = dart("ui/widgets/milestones/milestone_chat_cards.dart");
const ROOM = dart("ui/pages/chat_room_page.dart");
/** A site sentence as the Dart writes it: the name «X» is `$otherName`, «T» the title. */
const asDart = (s: string) => s.replaceAll("X", "$otherName").replaceAll("«T»", "$t");

const thread = (about: Record<string, unknown> | null, o: Record<string, unknown> = {}) => ({
  advertKind: "request", advertId: "req-1", projectSummary: "ترميم فيلا", about, ...o,
});
const req = (o: Record<string, unknown> = {}) => ({ kind: "request", status: "inProgress", title: "ترميم فيلا", mine: false, ...o });
const about = (o: Record<string, unknown> = {}, t: Record<string, unknown> = {}): RoomAbout => roomAboutOf(thread(req(o), t))!;
const now = (state: string, startsOn: string, endsOn: string) =>
  ({ current: { id: "m1", title: "التبليط", startsOn, endsOn, state }, allDone: false, waitsForMe: false });

const ask = (o: Partial<MessageAsk> = {}): MessageAsk => ({
  id: "k1", step: "asked", kind: "add", state: "open", mine: false, latest: true, milestoneId: "m1",
  values: { title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 12000 }, was: null, reason: "", revision: 1,
  ...o,
});

describe("the app's words, word for word", () => {
  it("the top card's rows (chat_about.dart)", () => {
    for (const w of [CHAT_MY_OFFER, CHAT_ACCEPTED_OFFER, CHAT_CONTRACTOR_OFFER, CHAT_MILESTONES_TITLE, CHAT_MILESTONES_WAITING]) {
      expect(ABOUT).toContain(`'${w}'`);
    }
    expect(ABOUT).toContain("'$state · السعر المتفق عليه ${formatRiyals(price)}'");
    for (const w of ["أُغلق المشروع", "أُلغي المشروع", "بانتظار الموافقة: ${now.title}", "القادمة: ${now.title}",
      "متأخرة: ${now.title}", "الجارية: ${now.title}", "اكتملت كل المراحل", "لا مراحل بعد"]) expect(ABOUT).toContain(`'${w}'`);
    expect(dart("data/models/my_offer.dart")).toContain(`OfferFilter.accepted => '${HIRE_UNDER_WAY}'`);
    expect(dart("data/models/my_offer.dart")).toContain(`OfferFilter.done => '${HIRE_DONE}'`);
    expect(ROOM).toContain(`const String gone = '${ADVERT_GONE}';`);
  });

  it("the cards, the lines, the «+», C1 and R3 (milestone_chat_cards.dart)", () => {
    const kinds = ["add", "change", "remove", "done", "close"] as const;
    for (const kind of kinds) {
      const theirs = milestoneCardHeading(ask({ kind }), "X");
      expect(CARDS).toContain(`'${milestoneCardHeading(ask({ kind, mine: true }), "X")}'`);
      expect(theirs.endsWith(" من X")).toBe(true);
      expect(CARDS).toContain(`'${milestoneRefuseHeading(kind)}'`);
      const [yes, no] = answerLabels(kind);
      expect(CARDS).toContain(`('${yes}', '${no}')`);
      for (const step of ["accepted", "rejected", "withdrawn"] as const) {
        const line = milestoneEndLine(ask({ kind, step, values: kind === "close" ? null : ask().values }));
        expect(CARDS).toContain(`'${line.replace("«التبليط»", "$t")}'`);
      }
    }
    expect(CARDS).toContain(`'${milestoneCardHeading(ask({ step: "revised", mine: true }), "X")}'`);
    expect(CARDS).toContain(`'${asDart(askStateLine(ask({ mine: true }), "open", "X"))}'`);
    expect(CARDS).toContain(`'${asDart(askStateLine(ask({ mine: true, kind: "done" }), "open", "X"))}'`);
    for (const st of ["accepted", "rejected", "withdrawn"] as const) expect(CARDS).toContain(`'${askStateLine(ask(), st, "X")}'`);
    expect(CARDS).toContain(`'${asDart(closeNote(ask({ mine: true }), "X"))}'`);
    expect(CARDS).toContain(`'${closeNote(ask(), "X")}'`);
    expect(CARDS).toContain(`'${WITHDRAW_LABEL}'`);
    expect(CARDS).toContain(`'${DONE_QUESTION}'`);
    expect(CARDS).toContain(`title: '${PLAN_ADD}'`);
    expect(CARDS).toContain(`title: '${PLAN_CLOSE}'`);
    expect(CARDS).toContain(`sub: '${asDart(planAddSub("X"))}'`);
    expect(CARDS).toContain(`sub: '${asDart(planCloseSub("X"))}'`);
    expect(ROOM).toContain(`tooltip: '${PLAN_PLUS_TIP}'`);
    expect(CARDS).toContain(`'${asDart(closeWaitsLine({ mine: true } as never, "X"))}'`);
    expect(CARDS).toContain(`'${asDart(closeWaitsLine({ mine: false } as never, "X"))}'`);
    const page = milestonesPage({ requestId: "r", role: "customer", hire: "hired", milestones: [] })!;
    expect(closeAskWarning(page, "X")).toBe("انتبه: بعد موافقة X يُغلق المشروع نهائيًا، ولا يمكن التراجع. لم تُسجّل مراحل لهذا المشروع.");
    expect(CARDS).toContain("'$sure لم تُسجّل مراحل لهذا المشروع.'");
    expect(CARDS).toContain("final String sure = 'انتبه: بعد موافقة $otherName يُغلق المشروع نهائيًا، ولا يمكن التراجع.';");
    expect(CARDS).toContain(`title: '${closeAskWords(page, "X").title}'`);
    expect(CARDS).toContain(`yes: '${closeAskWords(page, "X").yes}'`);
    expect(CARDS).toContain(`'${asDart(chatRateQuestion("X"))}'`);
    expect(CARDS).toContain(`'${asDart(chatRateLabel("X"))}'`);
    expect(ROOM).toContain(`Text('${RATE_THANKS}')`);
  });
});

describe("the top card", () => {
  it("reads the thread as sent: another kind's about says nothing, an unknown hire is none, 0 is no price", () => {
    expect(roomAboutOf({ advertKind: null, advertId: null })).toBeNull();
    expect(roomAboutOf(thread(req({ kind: "property" })))!.request).toBeNull();
    expect(about({ hire: "paused" }).request!.hire).toBe("");
    expect(about({ hire: "hired", agreedPrice: 0 }).request!.agreedPrice).toBeNull();
    expect(about({ milestones: now("late", "2026-12-01", "2026-12-02") }).request!.milestones!.current).toBeNull();
    expect(chatAboutLine(about())).toBe("بخصوص المشروع: ترميم فيلا");
    expect(chatAboutLine(about({}, { projectSummary: " " }))).toBe("بخصوص مشروع");
  });

  it("the offer row by side, and where each opens (the contractor's quote; the customer's offers with this one in view; accepted)", () => {
    expect(chatOfferLabel(about())).toBe("");
    expect(chatOfferLabel(about({ quote: "pending" }))).toBe(CHAT_MY_OFFER);
    expect(chatOfferLabel(about({ quote: "pending", mine: true }))).toBe(CHAT_CONTRACTOR_OFFER);
    expect(chatOfferLabel(about({ quote: "approved", hire: "hired", mine: true }))).toBe(CHAT_ACCEPTED_OFFER);
    expect(offerHref(about({ quote: "pending" }), "acc-b")).toBe("/me/offers/req-1");
    expect(offerHref(about({ quote: "pending", mine: true }), "acc-b")).toBe("/me/requests/req-1/offers?contractor=acc-b");
    expect(offerHref(about({ quote: "approved", hire: "hired", mine: true }), "acc-b")).toBe("/me/requests/req-1/accepted");
    expect(offerHref(about(), "acc-b")).toBeNull();
    expect(chatHireLine(about({ hire: "hired", agreedPrice: 120000 }))).toBe("مقبول - جارٍ · السعر المتفق عليه 120,000 ريال");
    expect(chatHireLine(about({ hire: "cancelled", agreedPrice: 120000 }))).toBe("");
    expect(aboutHref(about({ mine: true }))).toBe("/me/requests/req-1");
    expect(aboutHref(about())).toBe("/requests/req-1");
    expect(aboutHref(about({ status: "removed" }))).toBeNull();
  });

  it("the milestones row stands in for the offer row once there is a hire: the one at hand by Riyadh's day, late, waiting", () => {
    const today = "2026-12-15";
    const line = (state: string, from: string, to: string, hire = "hired") =>
      chatMilestonesLine(about({ hire, quote: "approved", milestones: now(state, from, to) }), today);
    expect(line("proposed", "2026-12-10", "2026-12-20")).toBe("بانتظار الموافقة: التبليط");
    expect(line("active", "2026-12-16", "2026-12-20")).toBe("القادمة: التبليط");
    expect(line("active", "2026-12-10", "2026-12-15")).toBe("الجارية: التبليط");
    expect(line("active", "2026-12-10", "2026-12-14")).toBe("متأخرة: التبليط");
    expect(line("active", "2026-12-10", "2026-12-14", "done")).toBe("أُغلق المشروع");
    expect(line("active", "2026-12-10", "2026-12-14", "cancelled")).toBe("أُلغي المشروع");
    const waits = (hire: string) => bandView(about({ hire, quote: "approved", milestones: { current: null, allDone: true, waitsForMe: true } }),
      { chatId: "c-1", otherId: "acc-b", today }).second;
    expect(waits("hired")).toEqual({ row: "milestones", title: "المراحل", line: "اكتملت كل المراحل", waiting: true, href: "/me/chats/c-1/milestones" });
    expect(waits("done")).toMatchObject({ row: "milestones", waiting: false });
    expect(bandView(about({ quote: "pending" }), { chatId: "c-1", otherId: "acc-b", today }).second).toMatchObject({ row: "offer" });
    expect(bandView(about(), { chatId: "c-1", otherId: "acc-b", today }).second).toBeNull();
  });

  it("milestones are asked here only on a project chat whose hire is under way, both here, the chat open", () => {
    const m = { current: null, allDone: false, waitsForMe: false };
    expect(plansLive(about({ hire: "hired", milestones: m }), { gone: false, readOnly: false })).toBe(true);
    expect(plansLive(about({ hire: "done", milestones: m }), { gone: false, readOnly: false })).toBe(false);
    expect(plansLive(about({ hire: "hired" }), { gone: false, readOnly: false })).toBe(false);
    expect(plansLive(about({ hire: "hired", milestones: m }), { gone: true, readOnly: false })).toBe(false);
    expect(plansLive(about({ hire: "hired", milestones: m }), { gone: false, readOnly: true })).toBe(false);
    expect(hireEndedOf(about({ hire: "cancelled" }))).toBe(true);
    expect(hireEndedOf(about({ hire: "hired" }))).toBe(false);
  });
});

describe("the cards in the chat", () => {
  it("a message carries its card only when this build can draw it", () => {
    const wire = { id: "m-1", mine: false, text: "طلب مرحلة", imageUrl: null, sentAt: "2026-11-19T10:00:00Z" };
    expect(roomMessage({ ...wire, ask: ask() })!.ask).toEqual(ask());
    expect(roomMessage({ ...wire, ask: { ...ask(), step: "paused" } })).not.toHaveProperty("ask");
  });

  it("only the newest card of a request still open carries buttons, in a live chat; an answer heard ends it; an ended hire ends it", () => {
    const old = { id: "m1", ask: ask({ latest: false }) }, newest = { id: "m2", ask: ask({ step: "revised" }) };
    const c = roomCards([old, newest], { endedHere: {}, live: true, hireEnded: false });
    expect(c.carriesButtons("m1", old.ask)).toBe(false);
    expect(c.carriesButtons("m2", newest.ask)).toBe(true);
    // A card read before a newer card of its request (one this window does not hold) carries none.
    expect(roomCards([old], { endedHere: {}, live: true, hireEnded: false }).carriesButtons("m1", old.ask)).toBe(false);
    expect(roomCards([old, newest], { endedHere: {}, live: false, hireEnded: false }).carriesButtons("m2", newest.ask)).toBe(false);
    const here = roomCards([newest], { endedHere: { k1: "accepted" }, live: true, hireEnded: false });
    expect(here.carriesButtons("m2", newest.ask)).toBe(false);
    expect(here.stateOf(newest.ask)).toBe("accepted");
    const answered = roomCards([newest, { id: "m3", ask: ask({ step: "rejected", mine: true }) }], { endedHere: {}, live: true, hireEnded: false });
    expect(answered.stateOf(newest.ask)).toBe("rejected");
    const ended = roomCards([newest], { endedHere: {}, live: true, hireEnded: true });
    expect(ended.stateOf(newest.ask)).toBe("ended");
    expect(askStateLine(newest.ask, "ended", "X")).toBe("انتهى المشروع قبل الرد");
  });

  it("draws its buttons only with `actions`, the asker's «سحب الطلب», the other side's yes and no", () => {
    const draw = (a: MessageAsk, actions: boolean) => renderToStaticMarkup(createElement(MilestoneAskCard, {
      messageId: "m1", ask: a, state: "open", otherName: "سلطان", thisYear: 2026, time: "", actions, waiting: false, busy: null,
      onAccept: () => {}, onReject: () => {}, onWithdraw: () => {},
    }));
    const theirs = draw(ask(), true);
    expect(theirs).toContain("طلب مرحلة جديدة من سلطان");
    expect(theirs).toContain("10 – 20 ديسمبر · 12,000 ريال");
    expect(theirs).toContain(">قبول<");
    expect(theirs).toContain(">رفض مع السبب<");
    expect(draw(ask(), false)).not.toContain(">قبول<");
    const mine = draw(ask({ mine: true }), true);
    expect(mine).toContain(">سحب الطلب<");
    expect(mine).toContain("بانتظار موافقة سلطان");
    expect(mine).not.toContain(">قبول<");
  });
});

describe("the room's steps: one at a time, each read again after", () => {
  const PAGE = milestonesPage({
    requestId: "r", role: "customer", hire: "hired",
    milestones: [{ id: "m1", title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 1, state: "active", mine: false }],
  })!;
  function steps(page: MilestonesPage = PAGE, ok = true) {
    const calls: string[] = [];
    const views: StepsView[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const answer = async (what: string) => {
      calls.push(what);
      await gate;
      return ok ? { ok: true as const, status: 200, data: page } : { ok: false as const, status: 409, error: { code: "conflict", reason: "stale" } };
    };
    const s = new RoomSteps({
      page: async () => (calls.push("page"), { ok: true, status: 200, data: page }),
      answer: (id, accept, reason, revision) => answer(`answer ${id} ${accept} ${reason} r${revision}`),
      withdraw: (id) => answer(`withdraw ${id}`),
      propose: () => answer("propose"),
      askClose: () => answer("close"),
      readAgain: () => calls.push("J3"),
      nudge: () => calls.push("nudge"),
    }, (v) => views.push(v));
    return { s, calls, views, release, last: () => views[views.length - 1] ?? NO_STEPS };
  }

  it("a second step is not sent while one is out; the answer names the version; J3 after", async () => {
    const t = steps();
    t.s.accept(ask());
    t.s.withdraw(ask({ id: "k2", mine: true }));
    expect(t.calls).toEqual(["answer k1 true  r1"]);
    expect(t.last().busy).toEqual({ key: "k1", kind: "accept" });
    t.release();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.last().busy).toBeNull();
    expect(t.last().endedHere).toEqual({ k1: "accepted" });
    expect(t.calls).toEqual(["answer k1 true  r1", "J3"]);
  });

  it("a close is answered only after the second question; a refusal is said, the conversation asked again", async () => {
    const t = steps(PAGE, false);
    t.s.accept(ask({ kind: "close", values: null, milestoneId: "" }));
    expect(t.last().confirm).toEqual(CONFIRM_CLOSE_WORDS);
    expect(t.calls).toEqual([]);
    t.s.answered(true);
    t.release();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.last().said?.text).toBe("تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ");
    expect(t.calls).toEqual(["answer k1 true  r1", "nudge", "J3"]);
  });

  it("the «+» reads the page first: while a close is asked it says whose and opens nothing; else C1 names one milestone", async () => {
    const closing = milestonesPage({ ...PAGE, closing: { id: "c", kind: "close", mine: false, askedAt: "", revision: 1 } })!;
    const t = steps(closing);
    await t.s.plus("سلطان");
    expect(t.last().said?.text).toBe("طلب سلطان إغلاق المشروع، ردّ على طلبه أولًا");
    expect(t.last().menu).toBeNull();
    const u = steps();
    await u.s.plus("سلطان");
    expect(u.last().menu).not.toBeNull();
    u.s.chose("close", "سلطان");
    expect(u.last().confirm?.body).toBe("انتبه: بعد موافقة سلطان يُغلق المشروع نهائيًا، ولا يمكن التراجع. ما زالت مرحلة «التبليط» لم تكتمل.");
    u.s.answered(false);
    expect(u.calls).toEqual(["page"]);
  });
});
