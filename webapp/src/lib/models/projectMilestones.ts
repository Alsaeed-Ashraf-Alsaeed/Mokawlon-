// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A PROJECT'S MILESTONES («المراحل»; migrations 0481, 0482 and 0487; the owner, 17 and 18 Nov 2026, first-hand: design D, «sorted
 * latest first», never a count and never a numbered stepper, «edit should be accepted by both sides», «yes both sides should
 * agree»). The site's half of the app's
 *
 *   mobile-app/lib/data/models/project_milestones.dart        the page and a chat card, read field by field
 *   mobile-app/lib/ui/pages/project_milestones_page.dart       what each milestone says to its reader, and which buttons it has
 *   mobile-app/lib/ui/widgets/milestones/milestone_sheets.dart the add and edit sheet's checks, the reason sheet, the asks first
 *
 * READ AS SENT, every name exactly: a state, a kind, a step or a role this build does not know is no milestone, no ask, no card
 * and no page, never a neighbour (LESSONS, «a parser's fallback is a member of every set»). THE ORDER is the work's: by the start
 * day, the earliest first, then the first made, then the id (the owner, 22 Nov 2026, «9-fix it», of the path walk's «مراحل المشروع»
 * listing «الأسقف والجدران» of January above «الأساسات والقواعد» of November: the timeline read backwards; it was «sorted latest
 * first»). The server still sends the page latest first (core's threadMilestones), so the parse sorts it (`earliestFirst`), and the
 * chat's card of the offer's milestones the same way, whatever order either arrives in (the app's 210b24819). The page comes from core's threadMilestones in-process on
 * the server and from GET /api/v1/chats/:id/milestones in the browser: one parse for both, so the two cannot disagree.
 *
 * DAYS are the wire's calendar days, `YYYY-MM-DD`, kept as strings (they compare as strings). "Today" is RIYADH's day
 * (`riyadhDay`), the door's own (0481 counts its ten years from Riyadh's today): the page is drawn on the server and hydrated in
 * the visitor's browser, and the two must name the same day, so a milestone is «جارية» or «متأخرة» by one clock, never by the
 * runtime's zone. Every word is the app's, copied from the Dart; projectMilestones.test.ts holds them to it both ways. Pure: no
 * React, no fetch. The components draw what these build; `src/lib/api/milestones.ts` sends the seven steps.
 *
 * 0503 (the owner, 20 Nov 2026: «these milstoones should be added to the chat», and an offer accepted after its start: «keep it but
 * add a hint beside it shifted to this date because the offer is accepted at this time»): a milestone from the offer whose dates
 * the hire moved says the end the offer had (`offeredEndsOn`), the page says the hire's day (`hiredOn`), and beside its dates the
 * page says why they moved (offerMovedHint, quote_terms.dart's, word for word): the same words on the chat's card of the accepted
 * offer's milestones and on the chat's top card.
 */
import type {
  Milestone as CoreMilestone, MessageAsk as CoreMessageAsk, MilestoneValues as CoreValues, OfferCardMilestone as CoreOfferCardMilestone,
  OfferMilestonesCard as CoreOfferMilestonesCard, OpenAsk as CoreOpenAsk, ProjectMilestones as CorePage,
} from "../../../../backend/core/src/milestones.ts";
import { toLatinDigits } from "@/lib/digits";
import { offerMovedHint } from "./quoteTerms";
import { arabicRelativeTime } from "./time";
import type { ApiError } from "@/lib/api/client";
import {
  MILESTONE_FIELD_MESSAGES, MILESTONE_REASON_MESSAGES, milestoneFailureText, milestoneFieldOf,
} from "@/lib/api/milestoneMessages";

// ---------------------------------------------------------------------------------------------------------------------------------
// The door's bounds
// ---------------------------------------------------------------------------------------------------------------------------------

/** The door's bounds (0481's milestone_fields_refusal and project_ask_answer), counted as the door counts them: in CODE POINTS,
 *  a title once trimmed and its spaces folded. The app's kMilestoneTitleMax, kMilestoneDetailsMax, kMilestoneReasonMax,
 *  kMilestoneAmountMax. */
export const MILESTONE_TITLE_MAX = 120;
export const MILESTONE_DETAILS_MAX = 500;
export const MILESTONE_REASON_MAX = 280;
export const MILESTONE_AMOUNT_MAX = 100_000_000;

/** Either day at most this many days from today (the door's: ten years, in Riyadh). The sheet offers ten days less, so a day
 *  picked near midnight in another time zone is not refused (the app's kMilestoneDaysAway, and its `- 10`). */
export const MILESTONE_DAYS_AWAY = 3660;
export const MILESTONE_DAYS_OFFERED = MILESTONE_DAYS_AWAY - 10;

/** The most milestones a page draws (core's MILESTONES_MAX, LIMIT 50; the doors keep 40 live). */
export const MILESTONES_MAX = 50;

/** The page of a project chat's hire, at its own address under the chat (D-M2's top card opens it). */
export const milestonesHref = (chatId: string): string => `/me/chats/${encodeURIComponent(chatId)}/milestones`;

// ---------------------------------------------------------------------------------------------------------------------------------
// Days and figures
// ---------------------------------------------------------------------------------------------------------------------------------

/** A calendar day as the wire writes it, `YYYY-MM-DD`. */
export type Day = string;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A UTC midnight for `y-m-d`, years under 100 included (Date.UTC would read 99 as 1999). */
function utc(y: number, m: number, d: number): Date {
  const at = new Date(0);
  at.setUTCFullYear(y, m - 1, d);
  return at;
}
const dayOf = (at: Date): Day =>
  `${String(at.getUTCFullYear()).padStart(4, "0")}-${String(at.getUTCMonth() + 1).padStart(2, "0")}-${String(at.getUTCDate()).padStart(2, "0")}`;

/** `wire` when it is a calendar day `YYYY-MM-DD` that is on the calendar, else null (the app's milestoneDay). */
export function milestoneDay(wire: unknown): Day | null {
  if (typeof wire !== "string") return null;
  const m = DAY.exec(wire);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const at = utc(y, mo, d);
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d ? wire : null;
}

/**
 * `items` by `startsOn`, the earliest first, a tie by `then` (and, past that, as they came): the order the work runs in, for every
 * list of a hire's milestones (the app's `earliestFirst`). A copy: `items` is left as it is. Days are the wire's `YYYY-MM-DD`, so
 * strings compare as the calendar does.
 */
export function earliestFirst<T>(items: readonly T[], startsOn: (item: T) => Day, then?: (a: T, b: T) => number): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => compare(startsOn(a.item), startsOn(b.item)) || (then ? then(a.item, b.item) : 0) || a.i - b.i)
    .map((e) => e.item);
}

/** Dart's `String.compareTo`: by UTF-16 code unit. */
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** When a milestone was made, as an instant (the app's `createdAt`: a time the server sent none for is the epoch). */
const madeAt = (m: { createdAt: string }): number => (m.createdAt === "" ? 0 : Date.parse(m.createdAt));

/** `day` moved by `n` calendar days. */
export function addDays(day: Day, n: number): Day {
  const [y, m, d] = day.split("-").map(Number);
  return dayOf(utc(y, m, d + n));
}

const dayParts = (day: Day): { year: number; month: number; date: number } => {
  const [year, month, date] = day.split("-").map(Number);
  return { year, month, date };
};

const RIYADH = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" });

/** Riyadh's calendar day at `now`: the door's today (0481), and the one clock the server's render and the browser share. */
export function riyadhDay(now: Date = new Date()): Day {
  const part = (type: string) => RIYADH.formatToParts(now).find((p) => p.type === type)?.value ?? "";
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}

/** The app's month names (arabic_relative_time.dart's `_months`), word for word. */
export const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
] as const;

/** The app's arabicMonth: '' for a number that is no month. */
export function arabicMonth(month: number): string {
  return month >= 1 && month <= 12 ? ARABIC_MONTHS[month - 1] : "";
}

/** «12 ديسمبر». */
const dayMonth = (day: Day): string => {
  const { month, date } = dayParts(day);
  return `${date} ${arabicMonth(month)}`;
};

/** The app's formatAmount (plan_widgets.dart): rounded half away from zero, the thousands marked with «,». */
export function formatAmount(n: number): string {
  const rounded = Math.round(Math.abs(n));
  const digits = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return n < 0 && rounded !== 0 ? `-${digits}` : digits;
}

/** The app's formatRiyals: «12,000 ريال». */
export const formatRiyals = (n: number): string => `${formatAmount(n)} ريال`;

/** An amount in whole halalas, the unit two amounts are compared in (the app's `(amount * 100).round()`). */
const halalas = (n: number): number => Math.round(n * 100);

/**
 * «10 – 20 ديسمبر», «28 ديسمبر – 5 يناير», with the year where it is not `thisYear` or the two days' years differ (the app's
 * milestoneRange).
 */
export function milestoneRange(from: Day, to: Day, thisYear: number): string {
  const f = dayParts(from), t = dayParts(to);
  const sameYear = f.year === t.year;
  const plain = sameYear && f.year === thisYear;
  if (from === to) return plain ? dayMonth(from) : `${dayMonth(from)} ${f.year}`;
  if (sameYear && f.month === t.month) return plain ? `${f.date} – ${dayMonth(to)}` : `${f.date} – ${dayMonth(to)} ${t.year}`;
  if (plain) return `${dayMonth(from)} – ${dayMonth(to)}`;
  if (sameYear) return `${dayMonth(from)} – ${dayMonth(to)} ${t.year}`;
  return `${dayMonth(from)} ${f.year} – ${dayMonth(to)} ${t.year}`;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The offer's days as the hire keeps them (0503; the app's quote_terms.dart)
// ---------------------------------------------------------------------------------------------------------------------------------

// ONE copy of the offer's day words: quoteTerms.ts (the app's quote_terms.dart, E3a/E3b's port). A `Day` is a YYYY-MM-DD string,
// so the three below are that file's, read under the names the milestones' callers have always used.
export { quoteDayLabel as offerDayLabel, quotePeriodLabel as offerPeriodLabel, offerMovedHint } from "./quoteTerms";

// ---------------------------------------------------------------------------------------------------------------------------------
// The wire, read as sent
// ---------------------------------------------------------------------------------------------------------------------------------

/** What a milestone says: its title, its details ('' for none), its days and its amount in riyals. A change's asked-for values
 *  and its old ones are the same five. */
export interface MilestoneValues { title: string; details: string; startsOn: Day; endsOn: Day; amount: number }

/** Where a milestone stands (the server's `state`; a dropped one is never sent). */
export type MilestoneState = "proposed" | "active" | "done";
/** What an ask asks: a new milestone, a change, a removal, «تم الإنجاز», or the project's close. */
export type AskKind = "add" | "change" | "remove" | "done" | "close";
/** The moment one card of an ask stands for (0481's `messages.ask_step`). */
export type AskStep = "asked" | "revised" | "accepted" | "rejected" | "withdrawn";
/** Where an ask stands (0481's `project_asks.state`); `ended`: still open when its hire ended, so nobody can answer it. */
export type AskState = "open" | "accepted" | "rejected" | "withdrawn" | "ended";
/** Which side of the hire the caller is. */
export type ProjectRole = "customer" | "contractor";
/** The hire: under way, finished (closed), or cancelled by the customer. */
export type ProjectHire = "hired" | "done" | "cancelled";

/** Every name this build reads, by kind; projectMilestones.test.ts holds each to core's own list. */
export const MILESTONE_STATE_NAMES: readonly MilestoneState[] = ["proposed", "active", "done"];
export const ASK_KIND_NAMES: readonly AskKind[] = ["add", "change", "remove", "done", "close"];
export const ASK_STEP_NAMES: readonly AskStep[] = ["asked", "revised", "accepted", "rejected", "withdrawn"];
export const ASK_STATE_NAMES: readonly AskState[] = ["open", "accepted", "rejected", "withdrawn", "ended"];
const ROLE_NAMES: readonly ProjectRole[] = ["customer", "contractor"];
const HIRE_NAMES: readonly ProjectHire[] = ["hired", "done", "cancelled"];

/** `wire` when it is one of `names` exactly, else null: never a neighbour. */
function named<T extends string>(names: readonly T[], wire: unknown): T | null {
  return typeof wire === "string" && (names as readonly string[]).includes(wire) ? (wire as T) : null;
}

/** An object's fields, by the names core gives them: reading a name core does not send is a type error here. */
type Fields<T> = { readonly [K in keyof T]?: unknown };
const fields = <T>(json: unknown): Fields<T> | null =>
  json !== null && typeof json === "object" && !Array.isArray(json) ? (json as Fields<T>) : null;

/** A moment as sent, when it is one; '' otherwise (the app's `_moment` reads it as the epoch: no time is said for it). */
function moment(wire: unknown): string {
  return typeof wire === "string" && Number.isFinite(Date.parse(wire)) ? wire : "";
}

/** An ask's revision as sent (0487): a whole number from 1, else null — a server before 0487 sends none, and an answer then
 *  names none. */
function revisionOf(wire: unknown): number | null {
  return typeof wire === "number" && Number.isInteger(wire) && wire >= 1 ? wire : null;
}

/** The five, or null for anything that is not all five: no title, a day that is no day, no number (the app's
 *  MilestoneValues.tryParse). The title and the details are kept trimmed. */
export function milestoneValues(json: unknown): MilestoneValues | null {
  const r = fields<CoreValues>(json);
  if (!r) return null;
  const { title, details, amount } = r;
  const startsOn = milestoneDay(r.startsOn), endsOn = milestoneDay(r.endsOn);
  if (typeof title !== "string" || title.trim() === "" || startsOn === null || endsOn === null) return null;
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  return { title: title.trim(), details: typeof details === "string" ? details.trim() : "", startsOn, endsOn, amount };
}

/** The body the add route and the edit route take (POST /chats/:id/milestones, PATCH /milestones/:id). */
export function milestoneBody(v: MilestoneValues): CoreValues {
  return { title: v.title, details: v.details, startsOn: v.startsOn, endsOn: v.endsOn, amount: v.amount };
}

const sameDays = (a: MilestoneValues, b: MilestoneValues): boolean => a.startsOn === b.startsOn && a.endsOn === b.endsOn;

/** An ask waiting for its answer: a milestone's, or the close. */
export interface OpenAsk {
  id: string;
  kind: AskKind;
  /** The reader asked it: they may take it back, and the other side answers it. */
  mine: boolean;
  /** When it was asked, as sent; '' when the server sent no time. */
  askedAt: string;
  /** A change's asked-for values; null on every other kind. */
  change: MilestoneValues | null;
  /** The version that was read (0487), which an answer names: a «قبول» given to what the page showed is refused (`stale`)
   *  once the other side changed it. Null: none sent, and none is named. */
  revision: number | null;
}

/** The server's open ask, or null: no id, a kind this build does not know, or a change that does not say what it changes to. */
export function openAsk(json: unknown): OpenAsk | null {
  const r = fields<CoreOpenAsk>(json);
  if (!r) return null;
  const kind = named(ASK_KIND_NAMES, r.kind);
  if (typeof r.id !== "string" || r.id === "" || kind === null) return null;
  const change = kind === "change" ? milestoneValues(r.change) : null;
  if (kind === "change" && change === null) return null;
  return { id: r.id, kind, mine: r.mine === true, askedAt: moment(r.askedAt), change, revision: revisionOf(r.revision) };
}

/** One milestone of the hire, as the page draws it. */
export interface ProjectMilestone {
  id: string;
  values: MilestoneValues;
  state: MilestoneState;
  /** The reader's side proposed it (the offer's own are the contractor's). */
  mine: boolean;
  /** One of the accepted offer's own milestones («من العرض»). */
  fromOffer: boolean;
  /** When it was made, as sent; '' when the server sent no time. */
  createdAt: string;
  /** The ask waiting on it: its proposal (`add`), a change, a removal or «تم الإنجاز». At most one; never the close. */
  ask: OpenAsk | null;
  /** The end date the offer had, when the hire moved its dates (accepted after the offer's start, 0503); null when they did not
   *  move, and once a change of its dates was agreed. Absent reads as null (a value built by hand, not read). */
  offeredEndsOn?: Day | null;
}

/** The server's milestone, or null for anything that is not one this build can draw. */
export function projectMilestone(json: unknown): ProjectMilestone | null {
  const r = fields<CoreMilestone>(json);
  if (!r) return null;
  const state = named(MILESTONE_STATE_NAMES, r.state);
  const values = milestoneValues(json);
  if (typeof r.id !== "string" || r.id === "" || state === null || values === null) return null;
  const ask = openAsk(r.ask);
  return {
    id: r.id, values, state, mine: r.mine === true, fromOffer: r.fromOffer === true, createdAt: moment(r.createdAt),
    // The close is the project's, never a milestone's.
    ask: ask?.kind === "close" ? null : ask,
    offeredEndsOn: milestoneDay(r.offeredEndsOn),
  };
}

/** The page of a project chat's hire. */
export interface MilestonesPage {
  requestId: string;
  role: ProjectRole;
  /** Null: a word this build does not know, read as a hire that is not under way. */
  hire: ProjectHire | null;
  /** The other person's account is gone: what they agreed stays, and nothing more is asked of them. */
  otherGone: boolean;
  /** The close, asked and not yet answered. */
  closing: OpenAsk | null;
  /** The reader may rate the other one now (the server's `can_review`). */
  canReview: boolean;
  /** Earliest first: by the start day, then the first made, then the id (the owner, 22 Nov 2026). The server sends them latest first;
   *  the parse sorts them. At most MILESTONES_MAX. */
  milestones: ProjectMilestone[];
  /** The hire's day in Riyadh (0503): the day a moved date's hint names; '' when none was sent, and absent reads as '' (a value
   *  built by hand, not read). No hint is drawn without the day it names. */
  hiredOn?: Day | "";
}

/** The server's page, or null for anything that is not one: no project, or a role this build does not know. A milestone this
 *  build cannot draw is left out, never the whole page (the app's ProjectMilestones.tryParse). */
export function milestonesPage(json: unknown): MilestonesPage | null {
  const r = fields<CorePage>(json);
  if (!r) return null;
  const role = named(ROLE_NAMES, r.role);
  if (typeof r.requestId !== "string" || r.requestId === "" || role === null) return null;
  const closing = openAsk(r.closing);
  const milestones: ProjectMilestone[] = [];
  if (Array.isArray(r.milestones)) {
    for (const row of r.milestones) {
      const m = projectMilestone(row);
      if (m === null) continue;
      milestones.push(m);
      if (milestones.length === MILESTONES_MAX) break;
    }
  }
  return {
    requestId: r.requestId, role, hire: named(HIRE_NAMES, r.hire), otherGone: r.otherGone === true,
    closing: closing?.kind === "close" ? closing : null, canReview: r.canReview === true,
    // The work's order, whatever order the server sent: the start day, then the first made, then the id (the chat card's order on
    // the server, core's offerCardSql).
    milestones: earliestFirst(milestones, (m) => m.values.startsOn, (a, b) => madeAt(a) - madeAt(b) || compare(a.id, b.id)),
    hiredOn: milestoneDay(r.hiredOn) ?? "",
  };
}

/** The steps can be taken: the hire is under way and the other person is still here (every door answers `not_live` or
 *  `other_gone` otherwise). A page that is not live is the project's history, read only. */
export const pageLive = (page: MilestonesPage): boolean => page.hire === "hired" && !page.otherGone;

/** A new milestone, a change, «تم الإنجاز» or a removal can be asked: live, and no close waiting (the doors' `closing`).
 *  Answers and withdrawals are not held by a close. */
export const pageCanAsk = (page: MilestonesPage): boolean => pageLive(page) && page.closing === null;

/** The hire has ended: the project closed, finished or cancelled. Nothing waits on anyone any more. */
export const hireEnded = (page: MilestonesPage): boolean => page.hire === "done" || page.hire === "cancelled";

/** The milestone the close's warning names (the owner, 18 Nov 2026: ONE, never a count): the earliest agreed one not done,
 *  else the earliest still proposed, as the chat's top card picks it; null when every one is done, or there is none. */
export function atHand(page: MilestonesPage): ProjectMilestone | null {
  let proposed: ProjectMilestone | null = null;
  // Earliest first (the page's order).
  for (const m of page.milestones) {
    if (m.state === "active") return m;
    if (m.state === "proposed") proposed ??= m;
  }
  return proposed;
}

/** More than one is not done yet: the close's warning says «مراحل … منها» rather than «مرحلة», and never how many. */
export const severalUnfinished = (page: MilestonesPage): boolean =>
  page.milestones.filter((m) => m.state !== "done").length > 1;

/** A milestones card in the project's chat (0481: every step of an ask is a message, sent by whoever took it; core's
 *  messageAsk). For the chat room (D-M2): anything this build cannot draw is no card, and the message is drawn as the plain
 *  sentence the server wrote for it. */
export interface MessageAsk {
  id: string;
  /** This card's moment. */
  step: AskStep;
  kind: AskKind;
  /** The ask as it stood when the message was read: a card read before its answer still says open. */
  state: AskState;
  /** The reader asked it. The asker sends «asked», «revised» and «withdrawn»; the other one sends the answer. */
  mine: boolean;
  /** The ask's newest card when the message was read: the one that carries its buttons while it is open. */
  latest: boolean;
  /** The milestone it is about; '' for the close. */
  milestoneId: string;
  /** What it is about as it stands: a change's asked-for values, otherwise the milestone's own; null for the close. */
  values: MilestoneValues | null;
  /** A change's old values; null for every other kind. */
  was: MilestoneValues | null;
  /** The reason given with a «لا»; '' for none. */
  reason: string;
  /** The version the card was read at (0487), which the answer names. Null: none sent. */
  revision: number | null;
}

/** The server's card (a message's `ask`), or null: no id, a step, kind or state this build does not know, a milestone's card
 *  that does not say which milestone, or a change that does not say what it changes from (the app's MessageAsk.tryParse). */
export function messageAsk(json: unknown): MessageAsk | null {
  const r = fields<CoreMessageAsk>(json);
  if (!r) return null;
  const step = named(ASK_STEP_NAMES, r.step), kind = named(ASK_KIND_NAMES, r.kind), state = named(ASK_STATE_NAMES, r.state);
  if (typeof r.id !== "string" || r.id === "" || step === null || kind === null || state === null) return null;
  const close = kind === "close";
  const values = close ? null : milestoneValues(r.values);
  const was = kind === "change" ? milestoneValues(r.was) : null;
  if (!close && values === null) return null;
  if (kind === "change" && was === null) return null;
  return {
    id: r.id, step, kind, state, mine: r.mine === true, latest: r.latest === true,
    milestoneId: !close && typeof r.milestoneId === "string" ? r.milestoneId : "",
    values, was, reason: typeof r.reason === "string" ? r.reason.trim() : "", revision: revisionOf(r.revision),
  };
}

/** One of the accepted offer's milestones as its card in the chat lists it, as the milestone stands now (0503, core's
 *  OfferCardMilestone; the app's OfferCardMilestone): a change agreed later shows here too. */
export interface OfferCardMilestone {
  id: string;
  title: string;
  amount: number;
  startsOn: Day;
  endsOn: Day;
  state: MilestoneState;
  /** The end date the offer had, when the hire moved its dates; null otherwise (ProjectMilestone's `offeredEndsOn`). */
  offeredEndsOn: Day | null;
}

/** The card «مراحل المشروع من العرض المقبول» the hire writes into the chat it opens (0503; a message's `offerMilestones`): the
 *  hire's milestones from the offer, live, earliest start first (as the server sends them, and sorted so on the parse all the
 *  same: a tie keeps the server's order), a dropped one left out; and the hire's day,
 *  which a moved date's hint names ('' when none was sent). The message's text is still its one sentence. */
export interface OfferMilestones { hiredOn: Day | ""; milestones: OfferCardMilestone[] }

/** One of the card's milestones, or null for anything that is not one this build can draw (the app's OfferCardMilestone.tryParse):
 *  no id, a blank title, an amount that is no finite number, a day that is no day, a state this build does not know. */
function offerCardMilestone(json: unknown): OfferCardMilestone | null {
  const r = fields<CoreOfferCardMilestone>(json);
  if (!r) return null;
  const startsOn = milestoneDay(r.startsOn), endsOn = milestoneDay(r.endsOn), state = named(MILESTONE_STATE_NAMES, r.state);
  if (typeof r.id !== "string" || r.id === "" || typeof r.title !== "string" || r.title.trim() === "" ||
      typeof r.amount !== "number" || !Number.isFinite(r.amount) || startsOn === null || endsOn === null || state === null) {
    return null;
  }
  return { id: r.id, title: r.title.trim(), amount: r.amount, startsOn, endsOn, state, offeredEndsOn: milestoneDay(r.offeredEndsOn) };
}

/** The server's card, or null: none sent. A milestone this build cannot draw is left out, never the card; at most MILESTONES_MAX
 *  (the app's OfferMilestones.tryParse). */
export function offerMilestonesOf(json: unknown): OfferMilestones | null {
  const r = fields<CoreOfferMilestonesCard>(json);
  if (!r) return null;
  const milestones: OfferCardMilestone[] = [];
  if (Array.isArray(r.milestones)) {
    for (const row of r.milestones) {
      const m = offerCardMilestone(row);
      if (m === null) continue;
      milestones.push(m);
      if (milestones.length === MILESTONES_MAX) break;
    }
  }
  // A tie keeps the server's order (its created_at, then its id: core's offerCardSql).
  return { hiredOn: milestoneDay(r.hiredOn) ?? "", milestones: earliestFirst(milestones, (m) => m.startsOn) };
}

/** An answer or a withdrawal: drawn as a line across the chat, not as a card on its sender's side. */
export const askIsEnd = (a: MessageAsk): boolean => a.step === "accepted" || a.step === "rejected" || a.step === "withdrawn";

/** The milestone's name as the two know it: a change's old title, the milestone's own otherwise; '' for the close. */
export const askTitle = (a: MessageAsk): string => (a.was ?? a.values)?.title ?? "";

// ---------------------------------------------------------------------------------------------------------------------------------
// What the page says
// ---------------------------------------------------------------------------------------------------------------------------------

/** The page's title, as the chat's top card opens it (kMilestonesPageTitle). */
export const MILESTONES_PAGE_TITLE = "مراحل المشروع";
/** The toolbar's add, while something can be asked. */
export const MILESTONE_ADD_LABEL = "مرحلة";
/** A request still open when the hire ended (AskState `ended`): nobody answered it, and nobody can now (kAskEndedLine). */
export const ASK_ENDED_LINE = "انتهى المشروع قبل الرد";

/** «بخصوص المشروع: …», or '' for a project with no title. */
export const milestonesAbout = (projectTitle: string): string =>
  projectTitle.trim() === "" ? "" : `بخصوص المشروع: ${projectTitle.trim()}`;

/** The line a page that is history says, or null while it is live. */
export function readOnlyLine(page: MilestonesPage): string | null {
  if (pageLive(page)) return null;
  if (page.otherGone && page.hire === "hired") return "حساب الطرف الآخر لم يعد متاحًا، والمراحل للاطلاع فقط";
  switch (page.hire) {
    case "done": return "أُغلق المشروع، والمراحل للاطلاع فقط";
    case "cancelled": return "أُلغي المشروع، والمراحل للاطلاع فقط";
    default: return "المراحل للاطلاع فقط";
  }
}

/** A button a milestone (or the close) carries for its reader. */
export type MilestoneActionKind = "accept" | "reject" | "withdraw" | "edit" | "done" | "remove";
/** How it is drawn: the app's filled, outlined and text buttons, red where the app's are. */
export type MilestoneActionTone = "filled" | "danger" | "outlined" | "text" | "dangerText";
export interface MilestoneAction {
  kind: MilestoneActionKind;
  label: string;
  tone: MilestoneActionTone;
  /** A «no»'s reason sheet heading: what is refused. Only on `reject`. */
  heading?: string;
}

/** The close, asked and waiting, pinned above the milestones (design D's page): its words, and its buttons while live. */
export interface ClosingView { askId: string; mine: boolean; title: string; body: string; actions: MilestoneAction[] }

/** The close box, or null: none asked, or a close still asked when the hire ended, which waits on nobody (0481: every door
 *  answers `not_live`). */
export function closingView(page: MilestonesPage, otherName: string): ClosingView | null {
  const ask = page.closing;
  if (ask === null || hireEnded(page)) return null;
  const actions: MilestoneAction[] = !pageLive(page) ? [] : ask.mine
    ? [{ kind: "withdraw", label: "سحب الطلب", tone: "dangerText" }]
    : [
      { kind: "accept", label: "تأكيد الإغلاق", tone: "danger" },
      { kind: "reject", label: "رفض", tone: "outlined", heading: "رفض إغلاق المشروع" },
    ];
  return {
    askId: ask.id, mine: ask.mine,
    title: ask.mine ? "طلبت إغلاق المشروع" : `طلب إغلاق المشروع من ${otherName}`,
    body: ask.mine
      ? `بانتظار رد ${otherName}. بعد الموافقة يُغلق المشروع نهائيًا.`
      : "بعد التأكيد يُغلق المشروع نهائيًا ولا يمكن التراجع، ويقيّم كل منكما الآخر.",
    actions,
  };
}

/** What a page with no milestone says, and the way in while something can be asked. */
export interface EmptyView { title: string; hint: string | null; add: string | null }
export function emptyView(page: MilestonesPage, otherName: string): EmptyView {
  const canAdd = pageCanAsk(page);
  return {
    title: pageLive(page) ? "لا مراحل بعد" : "لم تُسجّل مراحل لهذا المشروع",
    hint: canAdd ? `قسّم العمل إلى مراحل: لكل مرحلة عنوان وتفاصيل وتاريخ ومبلغ. لا تُسجّل المرحلة إلا بموافقة ${otherName}.` : null,
    add: canAdd ? "إضافة أول مرحلة" : null,
  };
}

/** The chip on a milestone: what it waits for and on whom, else where it stands; `needsMe` when it waits on the reader. Once
 *  the hire has `ended`, where it was left: done, agreed and not done («لم تكتمل»), or proposed and never agreed («لم تُعتمد»)
 *  — no «بانتظار…». Past its last day and not confirmed done it is late, never «جارية» for a day gone. */
export function milestoneChip(m: ProjectMilestone, o: { otherName: string; today: Day; ended: boolean }): { label: string; needsMe: boolean } {
  const chip = (label: string, needsMe = false) => ({ label, needsMe });
  const name = o.otherName;
  if (m.state === "done") return chip("مكتملة");
  if (o.ended) return m.state === "proposed" ? chip("لم تُعتمد") : chip("لم تكتمل");
  if (m.state === "proposed") return m.mine ? chip(`بانتظار موافقة ${name}`) : chip("بانتظار موافقتك", true);
  const ask = m.ask;
  if (ask !== null) {
    switch (ask.kind) {
      case "change": return ask.mine ? chip(`تعديل بانتظار ${name}`) : chip("تعديل بانتظار موافقتك", true);
      case "done": return ask.mine ? chip(`بانتظار تأكيد ${name}`) : chip("بانتظار تأكيدك", true);
      case "remove": return ask.mine ? chip(`حذف بانتظار ${name}`) : chip("حذف بانتظار موافقتك", true);
      default: break;
    }
  }
  if (m.values.startsOn > o.today) return chip("قادمة");
  return m.values.endsOn < o.today ? chip("متأخرة") : chip("جارية");
}

/** The line under a milestone's days: who proposed it and when; an agreed one's start, its end or that its end has passed
 *  (none once the hire ended: the range above says the days); «من العرض». '' for none. */
export function milestoneSub(m: ProjectMilestone, o: { otherName: string; today: Day; now: Date; ended: boolean }): string {
  const parts: string[] = [];
  switch (m.state) {
    case "proposed": {
      const known = m.createdAt !== "" && Date.parse(m.createdAt) > 0;
      const when = known ? arabicRelativeTime(new Date(m.createdAt), o.now) : "";
      if (m.mine) parts.push(known ? `اقترحتها ${when}` : "اقترحتها");
      else parts.push(known ? `مقترحة من ${o.otherName} · ${when}` : `مقترحة من ${o.otherName}`);
      break;
    }
    case "active": {
      if (o.ended) break;
      const { startsOn, endsOn } = m.values;
      if (startsOn > o.today) parts.push(`تبدأ ${dayParts(startsOn).date} ${arabicMonth(dayParts(startsOn).month)}`);
      else if (endsOn < o.today) parts.push(`انتهى موعدها ${dayParts(endsOn).date} ${arabicMonth(dayParts(endsOn).month)}`);
      else parts.push(`تنتهي ${dayParts(endsOn).date} ${arabicMonth(dayParts(endsOn).month)}`);
      break;
    }
    case "done":
      break;
  }
  if (m.fromOffer) parts.push("من العرض");
  return parts.join(" · ");
}

/** What a change asks, field by field, against what the milestone says now: only what it changes. The page's open ask and the
 *  chat's card say the same lines (the app's milestoneChangeLines). */
export function milestoneChangeLines(to: MilestoneValues, was: MilestoneValues, thisYear: number): string[] {
  const range = (v: MilestoneValues) => milestoneRange(v.startsOn, v.endsOn, thisYear);
  const lines: string[] = [];
  if (to.title !== was.title) lines.push(`العنوان: «${to.title}» بدلًا من «${was.title}»`);
  if (!sameDays(to, was)) lines.push(`التاريخ: ${range(to)} بدلًا من ${range(was)}`);
  if (halalas(to.amount) !== halalas(was.amount)) lines.push(`المبلغ: ${formatRiyals(to.amount)} بدلًا من ${formatRiyals(was.amount)}`);
  if (to.details !== was.details) lines.push(to.details === "" ? "التفاصيل: تُحذف" : `التفاصيل: ${to.details}`);
  return lines;
}

/** What an open ask says beyond its chip: a change's old and new values; «تم الإنجاز» and a removal, who asked. [] for none. */
export function milestoneAskLines(m: ProjectMilestone, ask: OpenAsk, o: { otherName: string; thisYear: number }): string[] {
  switch (ask.kind) {
    case "change":
      if (ask.change === null) return [];
      return [
        ...milestoneChangeLines(ask.change, m.values, o.thisYear),
        ask.mine ? `يبقى الحالي ساريًا حتى موافقة ${o.otherName}` : "يبقى الحالي ساريًا حتى توافق",
      ];
    case "done": return ask.mine ? [] : [`من ${o.otherName}: هذه المرحلة اكتملت. هل تؤكد؟`];
    case "remove": return ask.mine ? [] : [`طلب حذف هذه المرحلة من ${o.otherName}`];
    default: return [];
  }
}

/** The buttons a milestone carries for its reader, while the hire is live: an answer to the other side's ask, the reader's own
 *  ask taken back (or their proposal revised), or, on an agreed milestone with nothing waiting, «تم الإنجاز», «تعديل» and
 *  «حذف المرحلة». None on a page that is history; nothing new asked while a close waits. */
export function milestoneActions(page: MilestonesPage, m: ProjectMilestone): MilestoneAction[] {
  if (!pageLive(page)) return [];
  const ask = m.ask;
  if (ask !== null && !ask.mine) {
    const [yes, no, heading] = ({
      change: ["قبول التعديل", "رفض مع السبب", "رفض التعديل"],
      done: ["نعم، اكتملت", "لم تكتمل بعد", "لم تكتمل بعد"],
      remove: ["قبول الحذف", "رفض مع السبب", "رفض الحذف"],
    } as Record<string, [string, string, string]>)[ask.kind] ?? ["قبول", "رفض مع السبب", "رفض المرحلة"];
    return [{ kind: "accept", label: yes, tone: "filled" }, { kind: "reject", label: no, tone: "outlined", heading }];
  }
  if (ask !== null) {
    return [
      ...(ask.kind === "add" && pageCanAsk(page) ? [{ kind: "edit", label: "تعديل", tone: "text" } as MilestoneAction] : []),
      { kind: "withdraw", label: "سحب الطلب", tone: "dangerText" },
    ];
  }
  if (m.state === "active" && pageCanAsk(page)) {
    return [
      { kind: "done", label: "تم الإنجاز", tone: "filled" },
      { kind: "edit", label: "تعديل", tone: "text" },
      { kind: "remove", label: "حذف المرحلة", tone: "dangerText" },
    ];
  }
  return [];
}

/** One milestone on the timeline, as drawn. */
export interface MilestoneCardView {
  id: string;
  state: MilestoneState;
  title: string;
  chip: string;
  /** It waits on the reader, on a page that is live: the chip and the card's edge in amber. */
  needsMe: boolean;
  /** «10 – 20 ديسمبر · 12,000 ريال». */
  when: string;
  /** milestoneSub's line; '' for none. */
  sub: string;
  details: string;
  /** milestoneAskLines, while the hire is under way; [] for none. */
  askLines: string[];
  /** A request still open when the hire ended: ASK_ENDED_LINE under it. */
  askEnded: boolean;
  actions: MilestoneAction[];
  /** Under `when`, where the hire moved its dates (0503): offerMovedHint's line; '' for none. */
  moved: string;
}

/** What a page draws around its milestones: the clock and the names it is drawn with. */
export interface PageContext {
  /** The other one of the two, as the chat names them (roomName: «حساب غير موجود» once gone). */
  otherName: string;
  /** The project's title (the chat's about), or its summary; '' for none. */
  projectTitle: string;
  /** The price the customer accepted (the chat's `about.agreedPrice`), for the foot; null with none. */
  agreedPrice: number | null;
  /** Riyadh's day (riyadhDay). */
  today: Day;
  /** The moment «اقترحتها منذ …» counts from. */
  now: Date;
}

/** A moved milestone's hint: its dates moved (`offeredEndsOn` sent) and the day that moved them is known; '' otherwise (the app's
 *  `m.offeredEndsOn != null && page.hiredOn.isNotEmpty`, and its card's `moved`). */
export const movedLine = (hiredOn: Day | "", offeredEndsOn: Day | null, today: Day): string =>
  offeredEndsOn !== null && hiredOn !== "" ? offerMovedHint(hiredOn, today) : "";

export function milestoneCardView(page: MilestonesPage, m: ProjectMilestone, c: PageContext): MilestoneCardView {
  const ended = hireEnded(page);
  const thisYear = dayParts(c.today).year;
  const chip = milestoneChip(m, { otherName: c.otherName, today: c.today, ended });
  return {
    id: m.id,
    state: m.state,
    title: m.values.title,
    chip: chip.label,
    needsMe: chip.needsMe && pageLive(page),
    when: `${milestoneRange(m.values.startsOn, m.values.endsOn, thisYear)} · ${formatRiyals(m.values.amount)}`,
    sub: milestoneSub(m, { otherName: c.otherName, today: c.today, now: c.now, ended }),
    details: m.values.details,
    askLines: m.ask !== null && !ended ? milestoneAskLines(m, m.ask, { otherName: c.otherName, thisYear }) : [],
    askEnded: m.ask !== null && ended,
    actions: milestoneActions(page, m),
    moved: movedLine(page.hiredOn ?? "", m.offeredEndsOn ?? null, c.today),
  };
}

/** The foot: money, not a count — the agreed milestones' sum and the price the customer accepted. Null while none is agreed.
 *  `sumText` and `priceText` are the two figures as the line writes them, for the foot to set them in bold. The line is all the
 *  app draws (`_money`, one Text): no figure here is drawn any other way. */
export interface MoneyView { line: string; sumText: string; priceText: string | null }
export function moneyView(page: MilestonesPage, agreedPrice: number | null): MoneyView | null {
  const agreed = page.milestones.filter((m) => m.state !== "proposed");
  if (agreed.length === 0) return null;
  const sum = agreed.reduce((s, m) => s + m.values.amount, 0);
  const sumText = formatRiyals(sum), priceText = agreedPrice === null ? null : formatRiyals(agreedPrice);
  return {
    line: priceText === null
      ? `مجموع المراحل المتفق عليها ${sumText}`
      : `مجموع المراحل المتفق عليها ${sumText} من السعر المتفق عليه ${priceText}`,
    sumText,
    priceText,
  };
}

/** `line` cut around its `figures` (each found once, in order), so a figure can be set apart: the words stay the line's. */
export function lineParts(line: string, figures: readonly string[]): { text: string; figure: boolean }[] {
  const parts: { text: string; figure: boolean }[] = [];
  let rest = line;
  for (const f of figures) {
    const at = f === "" ? -1 : rest.indexOf(f);
    if (at < 0) continue;
    if (at > 0) parts.push({ text: rest.slice(0, at), figure: false });
    parts.push({ text: f, figure: true });
    rest = rest.slice(at + f.length);
  }
  if (rest !== "") parts.push({ text: rest, figure: false });
  return parts;
}

/** The whole page, as drawn: everything the board shows, read from the page and the chat's names. */
export interface MilestonesPageView {
  about: string;
  readOnly: string | null;
  closing: ClosingView | null;
  /** The toolbar's «مرحلة». */
  canAdd: boolean;
  /** A page with no milestone; null when there are some. */
  empty: EmptyView | null;
  items: MilestoneCardView[];
  money: MoneyView | null;
}

export function milestonesPageView(page: MilestonesPage, c: PageContext): MilestonesPageView {
  return {
    about: milestonesAbout(c.projectTitle),
    readOnly: readOnlyLine(page),
    closing: closingView(page, c.otherName),
    canAdd: pageCanAsk(page),
    empty: page.milestones.length === 0 ? emptyView(page, c.otherName) : null,
    items: page.milestones.map((m) => milestoneCardView(page, m, c)),
    money: moneyView(page, c.agreedPrice),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The asks a step is confirmed with
// ---------------------------------------------------------------------------------------------------------------------------------

/** A yes-or-back question before a step (the app's confirmMilestoneStep): its words, and red when `danger`. */
export interface ConfirmWords { title: string; body: string; yes: string; danger: boolean }

/** «تم الإنجاز» is asked first. */
export const confirmDoneWords = (title: string, otherName: string): ConfirmWords => ({
  title: `هل اكتملت مرحلة «${title}»؟`,
  body: `نرسل إلى ${otherName} طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة ${otherName}.`,
  yes: "إرسال الطلب",
  danger: false,
});

/** «حذف المرحلة» is asked first, in red. */
export const confirmRemoveWords = (title: string, otherName: string): ConfirmWords => ({
  title: `حذف مرحلة «${title}»؟`,
  body: `نرسل إلى ${otherName} طلب الحذف، وتُحذف المرحلة بعد موافقة ${otherName}.`,
  yes: "إرسال الطلب",
  danger: true,
});

/** The one milestone not done, by name and never a count (the owner, 18 Nov 2026), in the words both warnings use: the asker's
 *  (chatAbout's closeAskWarning) and, since C-a (the owner, 19 Nov 2026: «warn the confirmer of an unfinished milestone too»),
 *  the confirmer's (closeAnswerWarning). Null when every milestone is done, or there are none (the app's unfinishedMilestoneLine,
 *  milestone_sheets.dart). */
export function unfinishedMilestoneLine(page: MilestonesPage): string | null {
  const open = atHand(page);
  if (!open) return null;
  return severalUnfinished(page) ? `ما زالت مراحل لم تكتمل، منها «${open.values.title}».` : `ما زالت مرحلة «${open.values.title}» لم تكتمل.`;
}

/** The confirmer's warning (C-a): final, then the milestone not done, as it stands on `page` (the app's closeAnswerWarning). */
export function closeAnswerWarning(page: MilestonesPage): string {
  const sure = "إغلاق المشروع نهائي ولا يمكن التراجع عنه.";
  const open = unfinishedMilestoneLine(page);
  return open === null ? sure : `${sure} ${open}`;
}

/** The second question before a close is accepted, on the page and in the chat (the app's confirmCloseAnswer): final, and the
 *  milestone not done. `page` is the hire's page as read just now — the page drawn, or the chat's read before the question — so
 *  the milestone it names is the one not done now. */
export const confirmCloseWords = (page: MilestonesPage): ConfirmWords => ({
  title: "تأكيد الإغلاق",
  body: closeAnswerWarning(page),
  yes: "إغلاق المشروع",
  danger: true,
});

/** The way back out of a question or a sheet («تراجع»: «إلغاء» under the red «إغلاق المشروع» read as «إلغاء المشروع»). */
export const BACK_LABEL = "تراجع";

// ---------------------------------------------------------------------------------------------------------------------------------
// The add and edit sheet (F1) and the reason sheet: their words and the door's checks, in the door's units
// ---------------------------------------------------------------------------------------------------------------------------------

/** What the add and edit sheet is for: a new milestone, my own proposal revised in place, or a change asked of an agreed one. */
export type MilestoneSheetMode = "add" | "revise" | "change";

/** The sheet's words by mode, and by the other one's name (the app's `_heading`, `_note`, `_sendLabel`). */
export function sheetWords(mode: MilestoneSheetMode, otherName: string): { heading: string; note: string; send: string } {
  switch (mode) {
    case "add": return { heading: "مرحلة جديدة", note: `لا تُسجّل المرحلة إلا بموافقة ${otherName}.`, send: "إرسال الطلب" };
    case "revise": return { heading: "تعديل المرحلة المقترحة", note: `تبقى المرحلة بانتظار موافقة ${otherName}.`, send: "حفظ التعديل" };
    case "change": return {
      heading: "تعديل المرحلة", note: `يبقى الحالي ساريًا حتى موافقة ${otherName} على التعديل.`, send: "إرسال طلب التعديل",
    };
  }
}

/** The sheet's own labels, as the app's sheet says them. */
export const SHEET_LABELS = {
  title: "عنوان المرحلة",
  titleHint: "مثال: التبليط",
  details: "التفاصيل (اختياري)",
  detailsHint: "ما يشمله العمل في هذه المرحلة",
  amount: "المبلغ (ريال)",
  from: "من",
  to: "إلى",
  /** The pickers' headings (the app's `helpText`), which also name each month for a reader. */
  fromName: "تاريخ البداية",
  toName: "تاريخ النهاية",
  noDay: "اختر اليوم",
} as const;

/** A day as the day buttons say it: «12 ديسمبر 2026», or «اختر اليوم» for none. */
export function dayButtonWords(day: Day | ""): string {
  if (day === "" || milestoneDay(day) === null) return SHEET_LABELS.noDay;
  const { year, month, date } = dayParts(day);
  return `${date} ${arabicMonth(month)} ${year}`;
}

/** The sheet's inputs, by the sheet's own names for them. */
export type MilestoneInput = "title" | "details" | "dates" | "amount";

/** What the sheet holds as typed: the amount as text, a day as `YYYY-MM-DD` or ''. */
export interface MilestoneDraft { title: string; details: string; startsOn: Day | ""; endsOn: Day | ""; amount: string }

/** The amount as an edit's sheet starts with it (the app's `_amountText`): whole riyals bare, halalas to two places, one 0 cut. */
export function amountText(amount: number): string {
  return Number.isInteger(amount) ? String(Math.round(amount)) : amount.toFixed(2).replace(/0$/, "");
}

/** The sheet's start: empty for «مرحلة جديدة», the milestone's own values for an edit. */
export function milestoneDraft(initial?: MilestoneValues | null): MilestoneDraft {
  return initial
    ? { title: initial.title, details: initial.details, startsOn: initial.startsOn, endsOn: initial.endsOn, amount: amountText(initial.amount) }
    : { title: "", details: "", startsOn: "", endsOn: "", amount: "" };
}

/** Code points, the door's unit (the app's codePointCount). */
export const codePoints = (text: string): number => Array.from(text).length;

const graphemes = typeof Intl !== "undefined" && "Segmenter" in Intl
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
  : null;

/** `text` cut to at most `max` code points between characters as a reader sees them, never inside one (the app's
 *  cutTextToCodePoints, which the inputs' CodePointLimit applies to what is typed or pasted).
 *
 *  One walk, and only as far as the limit: the characters are taken in turn and the walk stops at the first one that does not fit, as the
 *  app's does, so a very large paste is not segmented, counted or copied whole on a phone just to be cut at 500 (round 18, the B1 review's
 *  L2). A text that ends before the limit is returned as it is. */
export function cutToCodePoints(text: string, max: number): string {
  let end = 0;
  let points = 0;
  /** Takes the next character if it fits: its UTF-16 length moves the cut along. */
  const fits = (piece: string): boolean => {
    const size = codePoints(piece);
    if (points + size > max) return false;
    end += piece.length;
    points += size;
    return true;
  };
  if (graphemes) {
    for (const { segment } of graphemes.segment(text)) if (!fits(segment)) return text.slice(0, end);
  } else {
    for (const piece of text) if (!fits(piece)) return text.slice(0, end);
  }
  return text;
}

/** The amount's separators: the Arabic decimal mark is the point; the thousands marks and spaces go. */
const DECIMAL_MARK = "٫";
const THOUSANDS = new RegExp("[,٬\\s]", "g");
const normalAmount = (text: string): string => toLatinDigits(text).replaceAll(DECIMAL_MARK, ".").replace(THOUSANDS, "");
const AMOUNT_SHAPE = /^\d{0,9}([.]\d{0,2})?$/;

/** What the amount input keeps of `typed` (the app's MilestoneAmountFormatter): Western or Arabic digits, one decimal point, at
 *  most two places after it, as Western digits; null when it is not that shape, and the input then keeps what it had. */
export function amountTyped(typed: string): string | null {
  const text = normalAmount(typed);
  return AMOUNT_SHAPE.test(text) ? text : null;
}

/** The amount `text` says, in riyals; null for none (the app's milestoneAmountOf). */
export function milestoneAmountOf(text: string): number | null {
  const t = normalAmount(text);
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** The sentence the sheet says when a day is missing (the app's own, before the door's `bad_dates`). */
export const DATES_MISSING = "اختر تاريخ البداية وتاريخ النهاية";

/** The values as typed, or each input's refusal: the door's own checks, in the door's units (the app's `_check`). `today` is
 *  Riyadh's day: either day at most MILESTONE_DAYS_OFFERED days from it. */
export function checkMilestoneDraft(
  draft: MilestoneDraft, today: Day,
): { ok: true; values: MilestoneValues } | { ok: false; errors: Partial<Record<MilestoneInput, string>> } {
  const errors: Partial<Record<MilestoneInput, string>> = {};
  const title = draft.title.trim().replace(/\s+/g, " ");
  if (title === "" || codePoints(title) > MILESTONE_TITLE_MAX) errors.title = MILESTONE_FIELD_MESSAGES.bad_title;
  const details = draft.details.trim();
  if (codePoints(details) > MILESTONE_DETAILS_MAX) errors.details = MILESTONE_FIELD_MESSAGES.bad_details;
  const starts = milestoneDay(draft.startsOn), ends = milestoneDay(draft.endsOn);
  if (starts === null || ends === null) errors.dates = DATES_MISSING;
  else if (ends < starts) errors.dates = MILESTONE_FIELD_MESSAGES.dates_reversed;
  else if (starts < addDays(today, -MILESTONE_DAYS_OFFERED) || ends > addDays(today, MILESTONE_DAYS_OFFERED)) {
    errors.dates = MILESTONE_FIELD_MESSAGES.bad_dates;
  }
  const amount = milestoneAmountOf(draft.amount);
  if (amount === null || amount < 0 || amount > MILESTONE_AMOUNT_MAX) errors.amount = MILESTONE_FIELD_MESSAGES.bad_amount;
  if (Object.keys(errors).length > 0 || starts === null || ends === null || amount === null) return { ok: false, errors };
  return { ok: true, values: { title, details, startsOn: starts, endsOn: ends, amount } };
}

/** An edit that changes nothing (the app's `_unchanged`): said at the sheet's foot, never sent. */
export function milestoneUnchanged(was: MilestoneValues | null | undefined, v: MilestoneValues): boolean {
  return !!was && was.title === v.title && was.details === v.details && sameDays(was, v) && halalas(was.amount) === halalas(v.amount);
}

/** What the sheet says for an edit that changes nothing. */
export const UNCHANGED_LINE = MILESTONE_REASON_MESSAGES.unchanged;

/** The reason sheet's words: «يصل السبب إلى … مع الرفض.», its hint and its send. */
export const reasonWords = (otherName: string): { note: string; hint: string; send: string } => ({
  note: `يصل السبب إلى ${otherName} مع الرفض.`,
  hint: "اكتب السبب",
  send: "إرسال الرفض",
});

/** A «no»'s reason as the door takes it, or the sentence that refuses it: 1 to 280 code points once trimmed. */
export function checkReason(reason: string): { ok: true; reason: string } | { ok: false; error: string } {
  const why = reason.trim();
  if (why === "") return { ok: false, error: MILESTONE_FIELD_MESSAGES.reason_required };
  if (codePoints(why) > MILESTONE_REASON_MAX) return { ok: false, error: MILESTONE_FIELD_MESSAGES.reason_too_long };
  return { ok: true, reason: why };
}

/** The server's refused field ('title', 'details', 'dates', 'endsOn', 'amount') as the sheet's input. */
export const sheetInputOf = (field: string): MilestoneInput =>
  field === "endsOn" || field === "dates" ? "dates" : (field as MilestoneInput);

/** What the add and edit sheet does with what was typed, before any call (the app's `_send` up to its call): each input's
 *  refusal; an edit that changes nothing, said at the foot and never sent; or the values to send. */
export type SheetVerdict =
  | { send: MilestoneValues }
  | { errors: Partial<Record<MilestoneInput, string>> }
  | { failure: string };
export function sheetVerdict(draft: MilestoneDraft, initial: MilestoneValues | null | undefined, today: Day): SheetVerdict {
  const check = checkMilestoneDraft(draft, today);
  if (!check.ok) return { errors: check.errors };
  if (milestoneUnchanged(initial, check.values)) return { failure: UNCHANGED_LINE };
  return { send: check.values };
}

/** Where the sheet says the server's refusal: under the input it names (a refused field), else at the sheet's foot. */
export function sheetRefusal(e: ApiError): { errors: Partial<Record<MilestoneInput, string>> } | { failure: string } {
  const field = milestoneFieldOf(e);
  const said = milestoneFailureText(e);
  return field !== null ? { errors: { [sheetInputOf(field)]: said } } : { failure: said };
}
