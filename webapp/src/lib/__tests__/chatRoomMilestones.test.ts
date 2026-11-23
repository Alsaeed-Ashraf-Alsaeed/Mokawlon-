// منصة مقاولون — the chat room's part of a project's milestones (chatAbout.ts, RoomSteps, the cards): the app's words, word for
// word, and its rules — which row the top card draws and where it opens, which card carries buttons, the «+», one step at a time.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import {
  CHAT_ACCEPTED_OFFER, CHAT_CONTRACTOR_OFFER, CHAT_MILESTONES_TITLE, CHAT_MILESTONES_WAITING, CHAT_MY_OFFER, HIRE_DONE, HIRE_UNDER_WAY,
  PLAN_ADD, PLAN_CLOSE, PLAN_PLUS_TIP, RATE_THANKS, RATE_TITLE, WITHDRAW_LABEL, DONE_QUESTION, ADVERT_GONE,
  aboutHref, answerLabels, askStateLine, bandView, cardHolding, chatAboutLine, chatHireLine, chatMilestonesLine, chatOfferLabel,
  chatPeriodLine, chatPeriodMovedLine, chatRateLabel, chatRateQuestion, closeAskWarning, closeAskWords, closeNote, closeWaitsLine,
  hireEndedOf, landedStep,
  milestoneCardHeading, milestoneEndLine, milestoneRefuseHeading, offerHref, planAddSub, planCloseSub, plansLive, rateStart, roomAboutOf,
  roomCards, type RateView, type RoomAbout,
} from "@/lib/models/chatAbout";
import { NO_STEPS, RoomSteps, STEP_SAID_MS, freshSaid, roomMessage, type StepsView } from "@/components/chat/chatRoomEngine";
import { RateBoxBody, RateInChat } from "@/components/chat/RateInChat";
import { closingPlan } from "@/components/chat/roomClosure";
import { MilestoneAskCard } from "@/components/milestones/MilestoneChatCard";
import { confirmCloseWords, milestonesPage, riyadhDay, type MessageAsk, type MilestonesPage } from "@/lib/models/projectMilestones";

const APP = join(__dirname, "..", "..", "..", "..", "mobile-app/lib");
const dart = (p: string) => readFileSync(join(APP, p), "utf8");
const ABOUT = dart("ui/widgets/chat/chat_about.dart");
const CARDS = dart("ui/widgets/milestones/milestone_chat_cards.dart");
const ROOM = dart("ui/pages/chat_room_page.dart");
/** A site sentence as the Dart writes it: the name «X» is `$otherName`, «T» the title. */
const asDart = (s: string) => s.replaceAll("X", "$otherName").replaceAll("«T»", "$t");
/** A button React drew disabled: the attribute, not a class name that carries the word. */
const DISABLED = 'disabled=""';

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
    for (const w of ["أُغلق المشروع", "أُلغي المشروع", "بانتظار الموافقة: ${current.title}", "القادمة: ${current.title}",
      "متأخرة: ${current.title}", "الجارية: ${current.title}", "اكتملت كل المراحل", "لا مراحل بعد"]) expect(ABOUT).toContain(`'${w}'`);
    // The line's day is Riyadh's (fc7315bbe, the offer plan §14.10), as the site's `today` is (riyadhDay).
    expect(ABOUT).toContain("final DateTime day = riyadhDate(now);");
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
    // A removed project's row still opens its page: the tap reads first, as the app's does (chatTopCardTaps.test.ts holds the reads).
    expect(aboutHref(about({ status: "removed" }))).toBe("/requests/req-1");
    expect(aboutHref(about({ status: "removed", mine: true }))).toBe("/me/requests/req-1");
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
    // At Riyadh's midnight, whatever zone the runtime is in: 21:30 UTC on the 15th is the 16th there (the app's riyadhDate).
    const at = (iso: string) => chatMilestonesLine(about({ hire: "hired", quote: "approved", milestones: now("active", "2026-12-16", "2026-12-20") }),
      riyadhDay(new Date(iso)));
    expect(at("2026-12-15T20:59:00Z")).toBe("القادمة: التبليط");
    expect(at("2026-12-15T21:00:00Z")).toBe("الجارية: التبليط");
    const waits = (hire: string) => bandView(about({ hire, quote: "approved", milestones: { current: null, allDone: true, waitsForMe: true } }),
      { chatId: "c-1", otherId: "acc-b", today }).second;
    expect(waits("hired")).toEqual({
      row: "milestones", title: "المراحل", line: "اكتملت كل المراحل", waiting: true, href: "/me/chats/c-1/milestones", period: null,
    });
    expect(waits("done")).toMatchObject({ row: "milestones", waiting: false });
    expect(bandView(about({ quote: "pending" }), { chatId: "c-1", otherId: "acc-b", today }).second).toMatchObject({ row: "offer" });
    expect(bandView(about(), { chatId: "c-1", otherId: "acc-b", today }).second).toBeNull();
  });

  it("0503: the hire's period under the milestones row while it is under way, and why its dates moved; read as sent", () => {
    const today = "2026-12-15";
    const m = { current: null, allDone: false, waitsForMe: false };
    const period = (p: unknown, hire = "hired") => about({ hire, quote: "approved", milestones: m, agreedPeriod: p });
    const P = { startsOn: "2026-12-10", endsOn: "2027-01-09", shiftDays: 9, hiredOn: "2026-12-10" };
    expect(period(P).request!.agreedPeriod).toEqual(P);
    expect(period({ ...P, shiftDays: 2.7 }).request!.agreedPeriod!.shiftDays).toBe(2);
    for (const bad of [0, -3, "9", Number.NaN, null]) expect(period({ ...P, shiftDays: bad }).request!.agreedPeriod!.shiftDays, String(bad)).toBe(0);
    expect(period({ ...P, hiredOn: "10 ديسمبر" }).request!.agreedPeriod!.hiredOn).toBe("");
    for (const bad of [{ ...P, startsOn: "2026-12-32" }, { ...P, endsOn: null }, "P", null]) expect(period(bad).request!.agreedPeriod, String(bad)).toBeNull();
    expect(chatPeriodLine(period(P), today)).toBe("مدة التنفيذ: من 10 ديسمبر إلى 9 يناير 2027");
    expect(chatPeriodMovedLine(period(P), today)).toBe("نُقل إلى هذا التاريخ لأن العرض قُبل في 10 ديسمبر");
    // Nothing moved, or the day that moved them unknown: no hint. A finished or cancelled hire's dates are history: no row.
    expect(chatPeriodMovedLine(period({ ...P, shiftDays: 0 }), today)).toBe("");
    expect(chatPeriodMovedLine(period({ ...P, hiredOn: "" }), today)).toBe("");
    for (const hire of ["done", "cancelled"]) {
      expect(chatPeriodLine(period(P, hire), today)).toBe("");
      expect(chatPeriodMovedLine(period(P, hire), today)).toBe("");
    }
    expect(chatPeriodLine(period(null), today)).toBe("");
    const band = (a: RoomAbout) => bandView(a, { chatId: "c-1", otherId: "acc-b", today }).second;
    expect(band(period(P))).toMatchObject({ row: "milestones", period: { line: "مدة التنفيذ: من 10 ديسمبر إلى 9 يناير 2027", moved: chatPeriodMovedLine(period(P), today) } });
    expect(band(period({ ...P, shiftDays: 0 }))).toMatchObject({ period: { moved: "" } });
    expect(band(period(null))).toMatchObject({ row: "milestones", period: null });
    // The app's words and rules (chat_about.dart, chat_about_model.dart, quote_terms.dart).
    expect(ABOUT).toContain("return 'مدة التنفيذ: ${quotePeriodLabel(period.startsOn, period.endsOn, today: today ?? riyadhToday())}';");
    expect(ABOUT).toContain("if (period == null || !period.moved) return '';");
    expect(ABOUT).toContain("return about is ChatAboutRequest && about.hire == 'hired' ? about.agreedPeriod : null;");
    const model = dart("data/models/chat_about_model.dart");
    expect(model).toContain("bool get moved => shiftDays > 0 && hiredOn.isNotEmpty;");
    expect(model).toContain("shiftDays: shift is num && shift.isFinite && shift > 0 ? shift.toInt() : 0,");
    expect(dart("ui/widgets/quotes/quote_terms.dart")).toContain("'من ${quoteDayLabel(from, today: today)} إلى ${quoteDayLabel(to, today: today)}';");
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

describe("a step's ✓ on its card", () => {
  const CHECK = 'd="M5 12.5l4.2 4.2L19 7"';
  const SPIN = 'd="M21 12a9 9 0 0 0-9-9"';
  const draw = (o: { busy?: "accept" | "reject" | "withdraw" | null; landed?: "accept" | "reject" | "withdraw" | null; a?: MessageAsk }) =>
    renderToStaticMarkup(createElement(MilestoneAskCard, {
      messageId: "m1", ask: o.a ?? ask(), state: "open", otherName: "سلطان", thisYear: 2026, time: "", actions: true,
      waiting: o.landed != null, busy: o.busy ?? null, landed: o.landed ?? null, onAccept: () => {}, onReject: () => {}, onWithdraw: () => {},
    }));
  /** The markup of the button whose words are `label`. */
  const button = (html: string, label: string) => {
    const at = html.indexOf(`>${label}<`);
    const start = html.lastIndexOf("<button", at);
    return html.slice(start, html.indexOf("</button>", at) + 9);
  };

  it("landed: the button that took the step on its ✓, the words kept under it, every button waiting; none spins", () => {
    const html = draw({ landed: "accept" });
    expect(button(html, "قبول")).toContain(CHECK);
    expect(button(html, "قبول")).toContain(DISABLED);
    expect(button(html, "رفض مع السبب")).not.toContain(CHECK);
    expect(button(html, "رفض مع السبب")).toContain(DISABLED);
    expect(html).not.toContain(SPIN);
    expect(button(draw({ landed: "reject" }), "رفض مع السبب")).toContain(CHECK);
    expect(button(draw({ landed: "withdraw", a: ask({ mine: true }) }), "سحب الطلب")).toContain(CHECK);
  });

  it("CONTROL: out, its spinner and no ✓; at rest, neither", () => {
    expect(button(draw({ busy: "accept" }), "قبول")).toContain(SPIN);
    expect(draw({ busy: "accept" })).not.toContain(CHECK);
    expect(draw({})).not.toContain(CHECK);
    expect(draw({})).not.toContain(SPIN);
  });

  it("landedStep: only a card's step that ended its request here; a refusal, the «+», nothing out: none", () => {
    const out = (key: string, kind: string) => ({ ...NO_STEPS, busy: { key, kind } });
    expect(landedStep(out("k1", "accept"), { ...NO_STEPS, endedHere: { k1: "accepted" } })).toEqual({ key: "k1", kind: "accept" });
    expect(landedStep(out("k1", "withdraw"), { ...NO_STEPS, endedHere: { k1: "withdrawn" } })).toEqual({ key: "k1", kind: "withdraw" });
    expect(landedStep(out("k1", "reject"), { ...NO_STEPS, endedHere: { k1: "rejected" } })).toEqual({ key: "k1", kind: "reject" });
    // Refused: busy gone, nothing ended.
    expect(landedStep(out("k1", "accept"), NO_STEPS)).toBeNull();
    // Still out.
    expect(landedStep(out("k1", "accept"), { ...out("k1", "accept"), endedHere: { k1: "accepted" } })).toBeNull();
    // Ended before this step (a step on another card, a re-render).
    expect(landedStep({ ...out("k1", "accept"), endedHere: { k1: "accepted" } }, { ...NO_STEPS, endedHere: { k1: "accepted" } })).toBeNull();
    // The «+» ends no card.
    expect(landedStep(out("+", "plus"), { ...NO_STEPS, endedHere: { "+": "accepted" } })).toBeNull();
    expect(landedStep(NO_STEPS, { ...NO_STEPS, endedHere: { k1: "accepted" } })).toBeNull();
  });

  it("cardHolding: the newest card of the request, never an answer's line that came after it", () => {
    const card1 = { id: "m1", ask: ask({ latest: false }) }, card2 = { id: "m2", ask: ask({ step: "revised" }) };
    const line = { id: "m3", ask: ask({ step: "accepted", state: "accepted" }) };
    expect(cardHolding([card1, card2, line, { id: "m4" }], "k1")).toBe("m2");
    expect(cardHolding([card1], "k1")).toBe("m1");
    expect(cardHolding([card1, card2], "k2")).toBeNull();
  });
});

describe("R3's card, the thanks and its box", () => {
  const view = (o: Partial<RateView> = {}): RateView => ({ ...rateStart({ requestId: "r", role: "customer" }), ...o });
  const foot = (v: RateView, offered = true) =>
    renderToStaticMarkup(createElement(RateInChat, { view: v, offered, otherName: "سلطان", onOpen: () => {} }));

  it("offered: «التقييم», «كيف كان تعاملك مع سلطان؟» and «قيّم سلطان», which waits while the box is up", () => {
    const html = foot(view());
    expect(html).toContain("data-rate-card");
    expect(html).toContain(`>${RATE_TITLE}<`);
    expect(html).toContain(chatRateQuestion("سلطان"));
    expect(html).toContain(`${chatRateLabel("سلطان")}<`);
    expect(html).not.toContain(RATE_THANKS);
    const up = foot(view({ box: { requestId: "r", role: "customer" } }));
    expect(up.slice(up.lastIndexOf("<button"))).toContain(DISABLED);
    expect(html.slice(html.lastIndexOf("<button"))).not.toContain(DISABLED);
  });

  it("a send still out once its box closed: «قيّم سلطان» waits behind its spinner until the answer (the app's `_rating`)", () => {
    const button = (v: RateView) => { const h = foot(v); return h.slice(h.lastIndexOf("<button")); };
    // The box closed, its send out: the button waits, busy.
    const out = button(view({ sending: true }));
    expect(out).toContain(DISABLED);
    expect(out).toContain('aria-busy="true"');
    // The box up, its send out: it waits, and the box shows the send; the card's button is not busy under it.
    const under = button(view({ sending: true, box: { requestId: "r", role: "customer" } }));
    expect(under).toContain(DISABLED);
    expect(under).not.toContain("aria-busy");
    // Nothing out, no box: at rest.
    expect(button(view())).not.toContain("aria-busy");
  });

  it("taken: the thanks in its place and no card; said: the line under it; not offered: no card", () => {
    const thanked = foot(view({ on: null, thanked: true }), false);
    expect(thanked).toContain(`${RATE_THANKS}</p>`);
    expect(thanked).toContain("data-rate-thanks");
    expect(thanked).not.toContain("data-rate-card");
    // A page read late that still offers it is not drawn over the thanks.
    expect(foot(view({ thanked: true }), true)).not.toContain("data-rate-card");
    const said = foot(view({ said: { text: "سبق أن قيّمت هذا المشروع", n: 1 } }));
    expect(said).toContain("سبق أن قيّمت هذا المشروع</p>");
    expect(foot(view(), false)).not.toContain("data-rate-card");
  });

  it("the contractor's box: «قيّم العميل», the stars and the words, «أرسل التقييم», a failure worth another try said inside", () => {
    const box = { requestId: "r", role: "contractor" as const };
    const html = renderToStaticMarkup(createElement(RateBoxBody, {
      view: view({ box, boxSaid: "تعذر إضافة التقييم، حاول مرة أخرى" }), box, headingId: "h", otherId: "acc-b", otherName: "سلطان",
      projectTitle: "ترميم فيلا", onClose: () => {}, onRate: () => {}, onReviewed: () => {}, onReviewRefused: () => {},
      onReviewSending: () => {},
    }));
    expect(html).toContain('id="h"');
    expect(html).toContain(">قيّم العميل<");
    expect(html).toContain("أرسل التقييم");
    expect(html).toContain('placeholder="كيف كان التواصل والالتزام بالدفعات؟"');
    expect(html).toContain("تعذر إضافة التقييم، حاول مرة أخرى");
  });

  it("the customer's box: named «قيّم سلطان», the project at its top, and a skeleton until the review form is drawn", () => {
    const box = { requestId: "r", role: "customer" as const };
    const html = renderToStaticMarkup(createElement(RateBoxBody, {
      view: view({ box }), box, headingId: "h", otherId: "acc-b", otherName: "سلطان", projectTitle: "ترميم فيلا",
      onClose: () => {}, onRate: () => {}, onReviewed: () => {}, onReviewRefused: () => {}, onReviewSending: () => {},
    }));
    expect(html).toContain('id="h" class="sr-only">قيّم سلطان<');
    expect(html).toContain(">ترميم فيلا<");
    expect(html).toContain("data-rate-skeleton");
    expect(html).not.toContain("قيّم العميل");
  });

  it("an empty room draws the offered card in its list, in place of the invitation; gone, closed and ended rooms still say only why", () => {
    const c = { closedAs: "" as const, project: true, gone: false };
    const room = (o: { rate?: boolean; ended?: boolean; empty?: boolean } = {}) => ({ empty: o.empty ?? true, ended: o.ended ?? false, notice: o.ended ? "انتهت" : null, rate: o.rate });
    expect(closingPlan(c, room({ rate: true })).middle).toBe("messages");
    expect(closingPlan(c, room()).middle).toBe("invite");
    expect(closingPlan({ ...c, gone: true }, room({ rate: true })).middle).toBe("gone");
    expect(closingPlan({ ...c, closedAs: "readOnly" }, room({ rate: true })).middle).toBe("closed");
    expect(closingPlan(c, room({ rate: true, ended: true })).middle).toBe("ended");
    expect(closingPlan(c, room({ rate: true, empty: false })).middle).toBe("messages");
  });
});

describe("the room's steps: one at a time, each read again after", () => {
  const PAGE = milestonesPage({
    requestId: "r", role: "customer", hire: "hired",
    milestones: [{ id: "m1", title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 1, state: "active", mine: false }],
  })!;
  function steps(page: MilestonesPage = PAGE, ok = true, read = true) {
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
      page: async () => (calls.push("page"), read
        ? { ok: true as const, status: 200, data: page } : { ok: false as const, status: 0, error: { code: "network" } }),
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

  it("a close is answered only after the second question, which names the milestone not done on the page read first (C-a); a refusal is said, the conversation asked again", async () => {
    const t = steps(PAGE, false);
    const close = ask({ kind: "close", values: null, milestoneId: "" });
    const asked = t.s.accept(close);
    // The hire's page is read first; while it is out, the pressed button waits and a second step is not sent.
    expect(t.last().busy).toEqual({ key: "k1", kind: "accept" });
    t.s.withdraw(ask({ id: "k2", mine: true }));
    await asked;
    expect(t.last().busy).toBeNull();
    expect(t.last().confirm).toEqual(confirmCloseWords(PAGE));
    expect(t.last().confirm?.body).toBe("إغلاق المشروع نهائي ولا يمكن التراجع عنه. ما زالت مرحلة «التبليط» لم تكتمل.");
    expect(t.calls).toEqual(["page"]);
    t.s.answered(true);
    t.release();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.last().said).toMatchObject({ text: "تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ", tone: "error" });
    expect(t.calls).toEqual(["page", "answer k1 true  r1", "nudge", "J3"]);
    // Every milestone done: the first sentence alone.
    const done = milestonesPage({
      requestId: "r", role: "customer", hire: "hired",
      milestones: [{ id: "m1", title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 1, state: "done", mine: false }],
    })!;
    const d = steps(done);
    await d.s.accept(close);
    expect(d.last().confirm?.body).toBe("إغلاق المشروع نهائي ولا يمكن التراجع عنه.");
  });

  it("a close whose page read fails is answered nothing: the failure said in a line, no question, every button free again", async () => {
    const t = steps(PAGE, true, false);
    await t.s.accept(ask({ kind: "close", values: null, milestoneId: "" }));
    expect(t.last().said).toMatchObject({ text: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت", tone: "error" });
    expect(t.last().confirm).toBeNull();
    expect(t.last().busy).toBeNull();
    expect(t.calls).toEqual(["page"]);
    // A milestone's yes reads nothing first: it is sent at once.
    const u = steps();
    void u.s.accept(ask());
    expect(u.calls).toEqual(["answer k1 true  r1"]);
  });

  it("the «+» reads the page first: while a close is asked it says whose and opens nothing; else C1 names one milestone", async () => {
    const closing = milestonesPage({ ...PAGE, closing: { id: "c", kind: "close", mine: false, askedAt: "", revision: 1 } })!;
    const t = steps(closing);
    await t.s.plus("سلطان");
    expect(t.last().said).toMatchObject({ text: "طلب سلطان إغلاق المشروع، ردّ على طلبه أولًا", tone: "info" });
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

describe("what a step says goes out once, as the app's SnackBar does (freshSaid)", () => {
  const said = (text: string, n: number, tone?: "error" | "info"): StepsView => ({ ...NO_STEPS, said: { text, n, ...(tone ? { tone } : {}) } });
  it("the app's three SnackBars in the room, gone by themselves: a refused step, whose close waits, a failed read of the page", () => {
    const room = dart("ui/pages/chat_room_page.dart");
    expect(room.match(/showSnackBar\(SnackBar\(content: Text\(milestoneFailureText\(error\)\)\)\)/g)?.length).toBe(2);
    expect(room).toContain("showSnackBar(SnackBar(content: Text(closeWaitsLine(closing, otherName: _otherName))))");
    expect(STEP_SAID_MS).toBe(4000);
  });
  it("said once per count: a new line, the same sentence again, and nothing when the count did not move", () => {
    expect(freshSaid(NO_STEPS, said("تعذر", 1))).toEqual({ text: "تعذر", tone: "error" });
    expect(freshSaid(said("تعذر", 1), said("تعذر", 1))).toBeNull();
    expect(freshSaid(said("تعذر", 1), said("تعذر", 2))).toEqual({ text: "تعذر", tone: "error" });
    expect(freshSaid(said("x", 1), { ...said("x", 1), busy: { key: "+", kind: "plus" } })).toBeNull();
    expect(freshSaid(said("x", 1), NO_STEPS)).toBeNull();
    expect(freshSaid(NO_STEPS, said("طلب سلطان إغلاق المشروع، ردّ على طلبه أولًا", 1, "info"))).toMatchObject({ tone: "info" });
  });
});
