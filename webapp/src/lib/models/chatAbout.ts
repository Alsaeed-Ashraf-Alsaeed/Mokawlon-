// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE CHAT ROOM'S PART OF A PROJECT'S MILESTONES AND OF THE END OF A HIRE, without React: the site's half of the app's
 *
 *   mobile-app/lib/ui/widgets/chat/chat_about.dart               the top card: what the chat is about, the offer row, the milestones row
 *   mobile-app/lib/data/models/chat_about_model.dart             J3's `about` read as sent (quote, hire, agreedPrice, milestones)
 *   mobile-app/lib/ui/widgets/milestones/milestone_chat_cards.dart  a request's card, an answer's line, the «+», the rating card
 *   mobile-app/lib/ui/pages/chat_room_page.dart                  which card carries buttons (`_Cards`), when the «+» is offered
 *
 * Everything comes from the thread the room already reads (core's J3 `about`): no read of its own, save R3's, once the hire has
 * ended (the hire's page, for whether this person may rate the other, through the doors the room hands `RoomRating`). READ AS SENT: a
 * kind, a status, a quote, a hire or a milestone state this build does not know is none, never a neighbour. Every word is the app's,
 * copied from the Dart; chatRoomMilestones.test.ts and chatRoomRating.test.ts hold them to it. Pure: the components draw what these
 * build.
 */
import type { ApiResult } from "@/lib/api/client";
import {
  ASK_ENDED_LINE, askIsEnd, formatRiyals, milestoneDay, milestonesHref, movedLine, offerDayLabel, offerMovedHint, offerPeriodLabel,
  unfinishedMilestoneLine,
  type AskKind, type AskState, type ConfirmWords, type Day, type MessageAsk, type MilestonesPage, type OfferMilestones, type OpenAsk,
  type ProjectRole,
} from "./projectMilestones";
import { ABOUT_LEAD, ABOUT_UNTITLED, type AdvertKind } from "./chatCard";
import type { ReviewCriteria } from "./reviewCompose";

// ---------------------------------------------------------------------------------------------------------------------------------
// The thread's `about`, as the room's top card reads it
// ---------------------------------------------------------------------------------------------------------------------------------

/** The milestone the hire is at (`about.milestones.current`): the earliest agreed one not done, else the earliest proposal. */
export interface MilestoneNow { id: string; title: string; startsOn: Day; endsOn: Day; agreed: boolean }
/** The top card's milestones row (0482, design D): never a count. */
export interface AboutMilestones { current: MilestoneNow | null; allDone: boolean; waitsForMe: boolean }
/** The pair's hire's period (`about.agreedPeriod`, 0503; the app's ChatAgreedPeriod): the accepted offer's, moved forward when it
 *  was accepted after its start; how many days it moved (0: none); the hire's day in Riyadh, which the hint names ('' for none). */
export interface AgreedPeriod { startsOn: Day; endsOn: Day; shiftDays: number; hiredOn: Day | "" }
/** Where the contractor party of this chat stands on the project. */
export interface AboutRequest {
  /** Their quote (the application's status), '' for none. */
  quote: "pending" | "approved" | "rejected" | "withdrawn" | "";
  /** Their hire, '' for none. */
  hire: "hired" | "done" | "cancelled" | "";
  /** The price the customer accepted, above zero, or null. */
  agreedPrice: number | null;
  /** This pair's hire's milestones; null with no hire, and from a server before milestones. */
  milestones: AboutMilestones | null;
  /** This pair's hire's period (0503); null with no hire, for a hire whose offer had no period, and from a server before it.
   *  Absent reads as null (a value built by hand, not read). */
  agreedPeriod?: AgreedPeriod | null;
}
/** What the room is about: the advert, as the thread names it, and a project's offer and hire. */
export interface RoomAbout {
  kind: AdvertKind;
  advertId: string;
  /** The advert's title as it was when the chat was opened (`projectSummary`), which the first row says. */
  summary: string;
  /** The project's title now ('' when the server sends none), for the «+»'s sheet. */
  title: string;
  /** The caller published it: on a project, the customer. */
  mine: boolean;
  /** Withdrawn or removed: no facts, no offer, no hire. Its row still reads on tap (`aboutReads`): its owner's own read may find it. */
  gone: boolean;
  /** A project's quote and hire; null on any other kind, and when `about` is not the chat's own kind. */
  request: AboutRequest | null;
  /** The project was cancelled (0390: the customer's «إلغاء المشروع»; J3's `about.status` 'cancelled', the app's `isCancelled`,
   *  closed with the cancel's stamp): «تم إلغاء هذا المشروع» over the conversation, to both sides. False on any other kind;
   *  absent reads as false (a value built by hand, not read). */
  cancelled?: boolean;
}

/** The band over a cancelled project's conversation, both sides (project_cancelled_banner.dart `kProjectCancelledBanner`; the
 *  owner, 10 Nov 2026: «… put a status on the top of this project, both sides, even the chat, both sides»). */
export const PROJECT_CANCELLED = "تم إلغاء هذا المشروع";

const KINDS: readonly AdvertKind[] = ["property", "listing", "sponsoredAd", "request"];
const QUOTES = ["pending", "approved", "rejected", "withdrawn"] as const;
const HIRES = ["hired", "done", "cancelled"] as const;
type Row = Record<string, unknown>;
const obj = (v: unknown): Row | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);
const oneOf = <T extends string>(names: readonly T[], v: unknown): T | "" =>
  typeof v === "string" && (names as readonly string[]).includes(v) ? (v as T) : "";

function milestonesOf(v: unknown): AboutMilestones | null {
  const r = obj(v);
  if (!r) return null;
  const c = obj(r.current);
  let current: MilestoneNow | null = null;
  if (c) {
    const startsOn = milestoneDay(c.startsOn), endsOn = milestoneDay(c.endsOn);
    if (typeof c.id === "string" && c.id !== "" && typeof c.title === "string" && c.title.trim() !== "" && startsOn && endsOn &&
        (c.state === "active" || c.state === "proposed")) {
      current = { id: c.id, title: c.title.trim(), startsOn, endsOn, agreed: c.state === "active" };
    }
  }
  return { current, allDone: r.allDone === true, waitsForMe: r.waitsForMe === true };
}

/** `about.agreedPeriod` as sent, or null: none sent, or a day that is no day (the app's ChatAgreedPeriod.fromWire). A shift that is
 *  not a finite number above zero is none, a fraction cut to its whole days. */
function agreedPeriodOf(v: unknown): AgreedPeriod | null {
  const r = obj(v);
  if (!r) return null;
  const startsOn = milestoneDay(r.startsOn), endsOn = milestoneDay(r.endsOn);
  if (startsOn === null || endsOn === null) return null;
  const shift = r.shiftDays;
  return {
    startsOn, endsOn, shiftDays: typeof shift === "number" && Number.isFinite(shift) && shift > 0 ? Math.trunc(shift) : 0,
    hiredOn: milestoneDay(r.hiredOn) ?? "",
  };
}

/** J3's thread (core's Thread on the server page, its JSON in the browser), as the room's top card reads it; null for the pair's
 *  general chat, which is about no advert (a kind this build knows AND an id, or none: the app's `isAboutAdvert`). */
export function roomAboutOf(thread: unknown): RoomAbout | null {
  const t = obj(thread);
  if (!t) return null;
  const kind = oneOf(KINDS, t.advertKind);
  const advertId = typeof t.advertId === "string" ? t.advertId : "";
  if (kind === "" || advertId === "") return null;
  // One fact, two records: an `about` of another kind than the chat's own says nothing (chat_about_model.dart's fromWire).
  const about = obj(t.about);
  const own = about !== null && about.kind === kind ? about : null;
  const gone = own?.status === "withdrawn" || own?.status === "removed";
  const price = typeof own?.agreedPrice === "number" && Number.isFinite(own.agreedPrice) && own.agreedPrice > 0 ? own.agreedPrice : null;
  return {
    kind,
    advertId,
    summary: typeof t.projectSummary === "string" ? t.projectSummary : "",
    title: typeof own?.title === "string" ? own.title.trim() : "",
    mine: own?.mine === true,
    gone,
    request: kind === "request" && own !== null && !gone
      ? {
        quote: oneOf(QUOTES, own.quote), hire: oneOf(HIRES, own.hire), agreedPrice: price, milestones: milestonesOf(own.milestones),
        agreedPeriod: agreedPeriodOf(own.agreedPeriod),
      }
      : null,
    cancelled: kind === "request" && own?.status === "cancelled",
  };
}

/** «بخصوص المشروع: …» and its kin, by the title the chat was opened with; «بخصوص مشروع» where it holds none (chatAboutLine). */
export function chatAboutLine(a: RoomAbout): string {
  const title = a.summary.trim();
  return title === "" ? ABOUT_UNTITLED[a.kind] : `${ABOUT_LEAD[a.kind]}: ${title}`;
}

/** «عروضي»'s words for the hire (my_offer.dart's OfferFilter.accepted and .done). */
export const HIRE_UNDER_WAY = "مقبول - جارٍ";
export const HIRE_DONE = "مقبول - مكتمل";

/** The hire in the offer row: «مقبول - جارٍ · السعر المتفق عليه 120,000 ريال»; '' for no hire, a cancelled one, or no project. */
export function chatHireLine(a: RoomAbout): string {
  const r = a.request;
  const state = r?.hire === "hired" ? HIRE_UNDER_WAY : r?.hire === "done" ? HIRE_DONE : "";
  if (state === "") return "";
  return r!.agreedPrice === null ? state : `${state} · السعر المتفق عليه ${formatRiyals(r!.agreedPrice)}`;
}

/** The offer row's words, by who reads it (kChatMyOffer, kChatAcceptedOffer, kChatContractorOffer). */
export const CHAT_MY_OFFER = "عرضي على هذا المشروع";
export const CHAT_ACCEPTED_OFFER = "العرض المقبول";
export const CHAT_CONTRACTOR_OFFER = "عرض المقاول";

/** The offer row's label; '' where no offer is between the two (no quote and no hire) or off a project (chatOfferLabel). */
export function chatOfferLabel(a: RoomAbout): string {
  const r = a.request;
  if (!r || (r.quote === "" && r.hire === "")) return "";
  if (!a.mine) return CHAT_MY_OFFER;
  return r.hire === "" ? CHAT_CONTRACTOR_OFFER : CHAT_ACCEPTED_OFFER;
}

/** The milestones row (kChatMilestonesTitle, kChatMilestonesWaiting). */
export const CHAT_MILESTONES_TITLE = "المراحل";
export const CHAT_MILESTONES_WAITING = "طلب بانتظارك";

/** The milestones row's line; '' with no hire on the pair (chatMilestonesLine). `today` is Riyadh's day (riyadhDay). */
export function chatMilestonesLine(a: RoomAbout, today: Day): string {
  const r = a.request;
  const m = r?.milestones;
  if (!r || !m) return "";
  if (r.hire === "done") return "أُغلق المشروع";
  if (r.hire === "cancelled") return "أُلغي المشروع";
  const now = m.current;
  if (now) {
    if (!now.agreed) return `بانتظار الموافقة: ${now.title}`;
    if (now.startsOn > today) return `القادمة: ${now.title}`;
    // Past its last day and not confirmed done: late, never «الجارية» for a day gone.
    return now.endsOn < today ? `متأخرة: ${now.title}` : `الجارية: ${now.title}`;
  }
  return m.allDone ? "اكتملت كل المراحل" : "لا مراحل بعد";
}

/** The period of the pair's hire while it is under way; null otherwise (a finished or cancelled project's dates are history). */
const hirePeriod = (a: RoomAbout): AgreedPeriod | null => (a.request?.hire === "hired" ? a.request.agreedPeriod ?? null : null);

/** The top card's period row, under the milestones row while the pair's hire is under way (the offer plan, §14.10): «مدة التنفيذ:
 *  من 1 ديسمبر إلى 31 ديسمبر»; '' where the card draws none (chatPeriodLine). `today` is Riyadh's day. */
export function chatPeriodLine(a: RoomAbout, today: Day): string {
  const p = hirePeriod(a);
  return p === null ? "" : `مدة التنفيذ: ${offerPeriodLabel(p.startsOn, p.endsOn, today)}`;
}

/** Under the period, where the hire moved its dates (and the day that moved them is known): why; '' otherwise
 *  (chatPeriodMovedLine). */
export function chatPeriodMovedLine(a: RoomAbout, today: Day): string {
  const p = hirePeriod(a);
  return p === null || p.shiftDays <= 0 || p.hiredOn === "" ? "" : offerMovedHint(p.hiredOn, today);
}

/** The second row is the milestones row rather than the offer row (chatHasMilestonesRow). */
export const chatHasMilestonesRow = (a: RoomAbout): boolean => a.request?.milestones != null;

/** «طلب بانتظارك»: the other side waits on the caller, while the hire is under way. */
export const milestonesWaiting = (a: RoomAbout): boolean => a.request?.milestones?.waitsForMe === true && a.request.hire === "hired";

/** What a row that cannot open now says (the app's snack bar). */
export const ADVERT_GONE = "لم يعد هذا العنصر متاحا";

/** One read a row's tap makes (an API path), and the page it opens when that read answers. `unlessTakenDown`: the read is the customer's own
 *  project (D10), which since 0511 answers a project a report's takedown hid to its owner with `takenDown: true`; that answer opens nothing
 *  (the app's `resolveChatOffer`: `if (mine == null || mine.takenDown) return null;` — a taken-down project has no offers to open). */
export interface RowOpen {
  read: string;
  href: string;
  unlessTakenDown?: boolean;
  /** The customer's own project read (D10) answers 404 with `error.replacedBy` for an id its customer REPLACED (0511): the app's `fetchMineDetail`
   *  follows it once, so the row opens the NEW project — at this path after `/me/requests/<new>` ('' the project's page, `/offers?contractor=…` its
   *  offers). Absent on a read that is not the visitor's own project. */
  replaced?: string;
}

/** The page the first row opens, as a notice opens the advert (resolveNotificationTarget): a project the caller published, their
 *  own page; another's, the board's; a property, a good, a sponsored ad, its page. In any state, a gone one's too: the tap reads
 *  first (`aboutReads`), and its owner's own read may find it, as each of those pages opens its owner's own copy in any state. */
export function aboutHref(a: RoomAbout): string {
  const id = encodeURIComponent(a.advertId);
  switch (a.kind) {
    case "request": return a.mine ? `/me/requests/${id}` : `/requests/${id}`;
    case "property": return `/properties/${id}`;
    case "listing": return `/marketplace/${id}`;
    case "sponsoredAd": return `/ads/${id}`;
  }
}

/** What the first row's tap reads, in order, as the app's `_openAdvert` asks resolveNotificationTarget: a project, the reader's own
 *  (D10, `mineDetailById`) and then the board (D2) only for whoever is shown it (seesProjectsBoard: not a customer; the owner, 12 Nov
 *  2026); a property, a good or a sponsored ad, the reader's own (`mineDetail`) and then the public read (`loadById`; a sponsored
 *  ad's `loadNotified`). J3 says whose it is (`mine`, sent for every advert the caller can read at all), so a read that could only
 *  answer 404 is not made: the app's contractor «pays one 404 first», the site does not. One read, two where the own finds nothing. */
export function aboutReads(a: RoomAbout, seesBoard: boolean): RowOpen[] {
  const id = encodeURIComponent(a.advertId);
  const own = (read: string, href: string): RowOpen[] => (a.mine ? [{ read, href }] : []);
  switch (a.kind) {
    case "request":
      // The reader's own project, which may have been replaced since: its replacement's page (the app's `mineDetailById` follows `replacedBy`).
      return [...(a.mine ? [{ read: `/me/requests/${id}`, href: `/me/requests/${id}`, replaced: "" }] : []), ...(seesBoard ? [{ read: `/requests/${id}`, href: `/requests/${id}` }] : [])];
    case "property": return [...own(`/me/properties/${id}`, `/properties/${id}`), { read: `/properties/${id}`, href: `/properties/${id}` }];
    case "listing": return [...own(`/me/listings/${id}`, `/marketplace/${id}`), { read: `/listings/${id}`, href: `/marketplace/${id}` }];
    case "sponsoredAd": return [...own(`/me/ads/${id}`, `/ads/${id}`), { read: `/ads/${id}`, href: `/ads/${id}` }];
  }
}

/** The query the customer's offers page reads to bring one contractor's offer into view (the app's focusContractorId). */
export const FOCUS_CONTRACTOR = "contractor";

/** The page the offer row opens (resolveChatOffer): the contractor's own quote («عرضي على هذا المشروع»); the customer's accepted
 *  offer once this contractor is the hire; before that the project's offers, this contractor's in view. Null with no row. */
export function offerHref(a: RoomAbout, otherId: string): string | null {
  if (chatOfferLabel(a) === "") return null;
  const id = encodeURIComponent(a.advertId);
  if (!a.mine) return `/me/offers/${id}`;
  return a.request!.hire === "" ? `/me/requests/${id}/offers?${FOCUS_CONTRACTOR}=${encodeURIComponent(otherId)}` : `/me/requests/${id}/accepted`;
}

/** What the offer row's tap reads (resolveChatOffer): the customer their own project (D10, `mineDetailById`), the contractor the
 *  board's (D2, `loadBoardProject`); either answering opens `offerHref`. None with no row. */
export function offerReads(a: RoomAbout, otherId: string): RowOpen[] {
  const href = offerHref(a, otherId);
  if (href === null) return [];
  const id = encodeURIComponent(a.advertId);
  // The customer's own read follows a replaced id to the replacement's offers or accepted offer, the app's `resolveChatOffer` after `mineDetailById`.
  return [a.mine ? { read: `/me/requests/${id}`, href, unlessTakenDown: true, replaced: href.slice(`/me/requests/${id}`.length) } : { read: `/requests/${id}`, href }];
}

/** The top card as drawn: the first row, and under it the milestones row or the offer row, or nothing. Every row opens something,
 *  as the app's three taps are always set: the first and the offer row read first (`reads`), the milestones row opens its page. */
export interface BandView {
  about: { kind: AdvertKind; line: string; href: string; reads: RowOpen[] };
  second:
    | {
      row: "milestones"; title: string; line: string; waiting: boolean; href: string;
      /** The hire's period under it (chatPeriodLine) and why its dates moved ('' for none); null where none is drawn. It opens
       *  nothing. */
      period: { line: string; moved: string } | null;
    }
    | { row: "offer"; label: string; hire: string; href: string; reads: RowOpen[] }
    | null;
}
/** `seesBoard`: the visitor is shown the projects board (a contractor; the app's seesProjectsBoard), for the first row's reads. */
export function bandView(a: RoomAbout, o: { chatId: string; otherId: string; today: Day; seesBoard?: boolean }): BandView {
  const about = { kind: a.kind, line: chatAboutLine(a), href: aboutHref(a), reads: aboutReads(a, o.seesBoard === true) };
  const line = chatMilestonesLine(a, o.today);
  if (line !== "") {
    const period = chatPeriodLine(a, o.today);
    return {
      about,
      second: {
        row: "milestones", title: CHAT_MILESTONES_TITLE, line, waiting: milestonesWaiting(a), href: milestonesHref(o.chatId),
        period: period === "" ? null : { line: period, moved: chatPeriodMovedLine(a, o.today) },
      },
    };
  }
  const label = chatOfferLabel(a);
  const href = offerHref(a, o.otherId);
  return { about, second: label === "" || href === null ? null : { row: "offer", label, hire: chatHireLine(a), href, reads: offerReads(a, o.otherId) } };
}

/** Milestones are asked and answered in this chat: a project's whose hire is under way, both people here, the chat open (the app's
 *  `_plansLive`; every door refuses otherwise). */
export const plansLive = (a: RoomAbout | null, o: { gone: boolean; readOnly: boolean }): boolean =>
  a?.request?.milestones != null && a.request.hire === "hired" && !o.gone && !o.readOnly;

/** The hire has ended: closed in the chat, finished from its page, or cancelled (the app's `_hireEnded`). */
export const hireEndedOf = (a: RoomAbout | null): boolean => a?.request?.hire === "done" || a?.request?.hire === "cancelled";

// ---------------------------------------------------------------------------------------------------------------------------------
// A request's card and an answer's line in the chat (milestone_chat_cards.dart)
// ---------------------------------------------------------------------------------------------------------------------------------

/** A card's heading: what it asks, and from whom when the other side asked it (milestoneCardHeading). */
export function milestoneCardHeading(ask: MessageAsk, otherName: string): string {
  const what = ({
    add: ask.step === "revised" ? "تعديل المرحلة المقترحة" : "طلب مرحلة جديدة",
    change: "طلب تعديل مرحلة",
    remove: "طلب حذف مرحلة",
    done: "طلب تأكيد إنجاز مرحلة",
    close: "طلب إغلاق المشروع",
  } satisfies Record<AskKind, string>)[ask.kind];
  return ask.mine ? what : `${what} من ${otherName}`;
}

/** What an answer or a withdrawal says across the chat, without names (milestoneEndLine). */
export function milestoneEndLine(ask: MessageAsk): string {
  const t = `«${(ask.was ?? ask.values)?.title ?? ""}»`;
  const step = ask.step === "accepted" ? 0 : ask.step === "rejected" ? 1 : 2;
  const lines: Record<AskKind, [string, string, string]> = {
    add: [`تمت الموافقة على مرحلة ${t}`, `لم تتم الموافقة على مرحلة ${t}`, `سُحب طلب مرحلة ${t}`],
    change: [`عُدّلت مرحلة ${t}`, `لم تتم الموافقة على تعديل مرحلة ${t}`, `سُحب طلب تعديل مرحلة ${t}`],
    remove: [`حُذفت مرحلة ${t}`, `لم تتم الموافقة على حذف مرحلة ${t}`, `سُحب طلب حذف مرحلة ${t}`],
    done: [`اكتملت مرحلة ${t}`, `لم يُؤكَّد إنجاز مرحلة ${t}`, `سُحب طلب تأكيد إنجاز مرحلة ${t}`],
    close: ["تم إغلاق المشروع", "لم تتم الموافقة على إغلاق المشروع", "سُحب طلب إغلاق المشروع"],
  };
  return lines[ask.kind][step];
}

/** The reason sheet's heading for a «لا» to `kind` (milestoneRefuseHeading). */
export const milestoneRefuseHeading = (kind: AskKind): string =>
  ({ add: "رفض المرحلة", change: "رفض التعديل", remove: "رفض الحذف", done: "لم تكتمل بعد", close: "رفض إغلاق المشروع" })[kind];

/** The other side's two buttons on `kind`: yes, and no (MilestoneAskCard's `_buttons`). */
export const answerLabels = (kind: AskKind): [string, string] =>
  ({
    add: ["قبول", "رفض مع السبب"], change: ["قبول التعديل", "رفض مع السبب"], remove: ["قبول الحذف", "رفض مع السبب"],
    done: ["نعم، اكتملت", "لم تكتمل بعد"], close: ["تأكيد الإغلاق", "رفض"],
  } satisfies Record<AskKind, [string, string]>)[kind];
export const WITHDRAW_LABEL = "سحب الطلب";
export const DONE_QUESTION = "هل اكتملت هذه المرحلة؟";

/** What the card says under the milestone: what it waits on while open (the asker's side), what came of it once it ended. */
export function askStateLine(ask: MessageAsk, state: AskState, otherName: string): string {
  switch (state) {
    case "open": return !ask.mine ? "" : ask.kind === "done" ? `بانتظار تأكيد ${otherName}` : `بانتظار موافقة ${otherName}`;
    case "accepted": return "تمت الموافقة";
    case "rejected": return "لم تتم الموافقة";
    case "withdrawn": return "سُحب الطلب";
    case "ended": return ASK_ENDED_LINE;
  }
}

/** A close's note while it can still be answered: what a «yes» would do. */
export const closeNote = (ask: MessageAsk, otherName: string): string => ask.mine
  ? `بعد موافقة ${otherName} يُغلق المشروع نهائيًا.`
  : "إذا وافقت يُغلق المشروع نهائيًا ولا يمكن التراجع، ثم يقيّم كل منكما الآخر.";

/** Under a change while it is open: the milestone keeps its values until the other side agrees. */
export const changeStaysLine = (ask: MessageAsk, otherName: string): string =>
  ask.mine ? `يبقى الحالي ساريًا حتى موافقة ${otherName}` : "يبقى الحالي ساريًا حتى توافق";

/** One message as the cards ledger reads it. */
export interface CardMessage { id: string; ask?: MessageAsk | null }

/** What the room knows of each request from the cards it holds, oldest first (the app's `_Cards`): its newest card, and how it
 *  ended — the answer's own card, or this room's own step (`endedHere`). A card read before its answer still says open. */
export function roomCards(
  messages: readonly CardMessage[], o: { endedHere: Readonly<Record<string, AskState>>; live: boolean; hireEnded: boolean },
): { stateOf(ask: MessageAsk): AskState; carriesButtons(messageId: string, ask: MessageAsk): boolean } {
  const newest = new Map<string, string>();
  const ends = new Map<string, AskState>(Object.entries(o.endedHere));
  for (const m of messages) {
    const ask = m.ask;
    if (!ask) continue;
    newest.set(ask.id, m.id);
    const end: AskState | null = ask.step === "accepted" ? "accepted" : ask.step === "rejected" ? "rejected"
      : ask.step === "withdrawn" ? "withdrawn" : ask.state === "open" ? null : ask.state;
    if (end !== null) ends.set(ask.id, end);
  }
  const stateOf = (ask: MessageAsk): AskState => {
    const state = ends.get(ask.id) ?? ask.state;
    // A request still open when the hire ended waits on nobody: every door answers it `not_live`.
    return state === "open" && o.hireEnded ? "ended" : state;
  };
  return {
    stateOf,
    // Only the newest card of a request still open carries its buttons, in a chat whose hire is under way.
    carriesButtons: (messageId, ask) => o.live && ask.latest && newest.get(ask.id) === messageId && stateOf(ask) === "open",
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The hire's card of the accepted offer's milestones (0503; the app's OfferMilestonesCard)
// ---------------------------------------------------------------------------------------------------------------------------------

/** The card's heading (kOfferMilestonesHeading), and what it says once every one of them was removed (kOfferMilestonesNone). */
export const OFFER_MILESTONES_HEADING = "مراحل المشروع من العرض المقبول";
export const OFFER_MILESTONES_NONE = "حُذفت مراحل العرض كلها";

/** One of the card's milestones as drawn: its name, its amount, when it ends («حتى 15 ديسمبر», the year where it is not
 *  Riyadh's this year) and, where the hire moved its dates and the hire's day is known, why («نُقل إلى هذا التاريخ …»; '' for none). */
export interface OfferCardLine { id: string; title: string; amount: string; ends: string; moved: string }
/** The card as drawn: its milestones, earliest first as sent; `none` once every one of them was removed, else null. */
export interface OfferCardView { heading: string; none: string | null; lines: OfferCardLine[] }

/** The hire's card in the chat, by Riyadh's `today`. */
export function offerCardView(card: OfferMilestones, today: Day): OfferCardView {
  return {
    heading: OFFER_MILESTONES_HEADING,
    none: card.milestones.length === 0 ? OFFER_MILESTONES_NONE : null,
    lines: card.milestones.map((m) => ({
      id: m.id, title: m.title, amount: formatRiyals(m.amount), ends: `حتى ${offerDayLabel(m.endsOn, today)}`,
      moved: movedLine(card.hiredOn, m.offeredEndsOn, today),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The «+» beside the camera (P1, C1)
// ---------------------------------------------------------------------------------------------------------------------------------

export const PLAN_PLUS_TIP = "المراحل وإغلاق المشروع";
export const PLAN_ADD = "إضافة مرحلة";
export const planAddSub = (otherName: string): string => `عنوان وتفاصيل وتاريخ ومبلغ، وتُضاف بعد موافقة ${otherName}`;
/** The close's row asks whether the work is done (the owner, 20 Nov 2026: «change the action lable to did you complete the project
 *  this will mark is ad done»: «إغلاق المشروع» read as a cancel). The same step: the close request, then C1. */
export const PLAN_CLOSE = "هل تم إنجاز المشروع؟";
export const planCloseSub = (otherName: string): string => `سيتم تحديد المشروع كمنجز بعد موافقة ${otherName}`;

/** C1's warning: final once the other side agrees; and while one is not done, that one by name, never a count (closeAskWarning),
 *  in the line the confirmer's warning says too (unfinishedMilestoneLine, C-a), so the two cannot drift. */
export function closeAskWarning(page: MilestonesPage, otherName: string): string {
  const sure = `انتبه: بعد موافقة ${otherName} يُغلق المشروع نهائيًا، ولا يمكن التراجع.`;
  const open = unfinishedMilestoneLine(page);
  if (open !== null) return `${sure} ${open}`;
  return page.milestones.length === 0 ? `${sure} لم تُسجّل مراحل لهذا المشروع.` : sure;
}

/** C1, before the close is asked (confirmCloseAsk). */
export const closeAskWords = (page: MilestonesPage, otherName: string): ConfirmWords => ({
  title: "إرسال طلب إغلاق المشروع؟", body: closeAskWarning(page, otherName), yes: "نعم، أرسل الطلب", danger: true,
});

/** The «+» while a close is asked: nothing new can be asked, and the room says whose close waits (closeWaitsLine). */
export const closeWaitsLine = (closing: OpenAsk, otherName: string): string => closing.mine
  ? `طلبت إغلاق المشروع، وهو بانتظار رد ${otherName}`
  : `طلب ${otherName} إغلاق المشروع، ردّ على طلبه أولًا`;

// ---------------------------------------------------------------------------------------------------------------------------------
// A step's ✓ on its card (the button's morph: words, spinner, ✓)
// ---------------------------------------------------------------------------------------------------------------------------------

/** How long a card keeps its buttons once its step landed, so the button that took it shows its ✓ (drawn in MEDIUM) and is read
 *  before the buttons give way. */
export const STEP_DONE_MS = 900;

/** The step that just LANDED on a card: `before` had it out on one of a card's buttons, `after` has none out and the request ended
 *  here by it (its endedHere set by this very step). Null for anything else: a refusal (nothing ended, the button goes back to its
 *  words), the «+», a view with no step. */
export function landedStep(
  before: { busy: { key: string; kind: string } | null; endedHere: Readonly<Record<string, unknown>> },
  after: { busy: unknown; endedHere: Readonly<Record<string, unknown>> },
): { key: string; kind: "accept" | "reject" | "withdraw" } | null {
  const b = before.busy;
  if (b === null || after.busy !== null || !(b.key in after.endedHere) || b.key in before.endedHere) return null;
  return b.kind === "accept" || b.kind === "reject" || b.kind === "withdraw" ? { key: b.key, kind: b.kind } : null;
}

/** The message whose card carries `askId`'s buttons: its newest card in the window, an answer's line aside (the line comes after
 *  the step, and must not take the ✓ from the card it landed on). Null when the window holds none. */
export function cardHolding(messages: readonly CardMessage[], askId: string): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const ask = messages[i].ask;
    if (ask && ask.id === askId && !askIsEnd(ask)) return messages[i].id;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The rating in the chat (R3; the app's 55877fb5)
// ---------------------------------------------------------------------------------------------------------------------------------

export const RATE_TITLE = "التقييم";
export const chatRateQuestion = (otherName: string): string => `كيف كان تعاملك مع ${otherName}؟`;
export const chatRateLabel = (otherName: string): string => `قيّم ${otherName}`;
export const RATE_THANKS = "شكرًا على تقييمك";

/** R3 is offered: the hire ended, the other account is here, and the hire's page says this person may rate the other now. */
export const rateOffered = (a: RoomAbout | null, page: Pick<MilestonesPage, "canReview" | "otherGone"> | null, gone: boolean): boolean =>
  hireEndedOf(a) && !gone && page !== null && page.canReview && !page.otherGone;

/** What R3 rates from: the visitor's side of the hire, which says which box opens, and its project. */
export interface RateOn { requestId: string; role: ProjectRole }

/** R3 from a hire's page: its side and project while the page offers the rating (rateOffered), else null. */
export function rateOnOf(a: RoomAbout | null, page: MilestonesPage | null, gone: boolean): RateOn | null {
  return page !== null && rateOffered(a, page, gone) ? { requestId: page.requestId, role: page.role } : null;
}

/** A send that failed for a reason worth another try, which the box says and stays open for: no answer, the server's own failure,
 *  or the meter (the app's sendMayBeTriedAgain). Anything else is a refusal by name, said by the room once the box is closed. */
export const mayBeTriedAgain = (r: { status: number; error: { code: string } }): boolean =>
  r.error.code === "network" || r.status >= 500 || r.error.code === "rate_limited";

/** A rating's send that broke before any answer (the app's kRateSendFailed). */
export const RATE_SEND_FAILED = "تعذر إضافة التقييم، حاول مرة أخرى";

/** What the contractor's box's send came to (F4): taken; or not, already on record, or refused in words, and whether it may be
 *  tried again. */
export type RateSent = { taken: true } | { taken: false; already: boolean; message: string; again: boolean };

/** R3's calls, which the room hands it. */
export interface RateDoors {
  /** GET /chats/:id/milestones: the hire's page, whose `canReview` says whether this person may rate the other now. */
  page(): Promise<ApiResult<MilestonesPage>>;
  /** F4 from the contractor's box: the stars, the words and the customer's four scores about the customer, by the project. */
  rateCustomer(requestId: string, stars: number, body: string, criteria: ReviewCriteria): Promise<RateSent>;
}

/** What the room draws of R3. */
export interface RateView {
  /** The card is offered, from the hire's page as last read (role and project); null while there is nothing to offer. */
  on: RateOn | null;
  /** The box is open, for this side and project; kept while it is open even when a read takes the card away. */
  box: RateOn | null;
  /** A send is out — the contractor's, from the room; the customer's, from the form, until it is answered — and the card's button
   *  waits, as the app's `_rating` holds it until `outcome.settled`, however the box closed meanwhile; so does the contractor's box's. */
  sending: boolean;
  /** A failure worth another try, said in the box, which stays open. */
  boxSaid: string | null;
  /** A rating this room sent and the store took: the card gave way to the thanks, for good in this room. */
  thanked: boolean;
  /** What the room says once the box closed: «already», or a refusal by name; a count, so the same sentence twice is said twice. */
  said: { text: string; n: number } | null;
}

/** R3 before anything: the server page's read of the hire's page, if it offers. */
export const rateStart = (on: RateOn | null): RateView => ({ on, box: null, sending: false, boxSaid: null, thanked: false, said: null });

/**
 * THE RATING IN THE CHAT (R3), kept as the app's room keeps it (chat_room_page.dart's `_rateOn`, `_rating`, `_ratedHere`,
 * `_readRating`, `_rate`): once the project's hire has ended (closed in the chat, finished, or cancelled), a card at the foot of the
 * conversation asks «كيف كان تعاملك مع …؟» for as long as the hire's page says this person may rate the other side.
 *
 * - `thread` is each J3 the room takes: while the hire is under way, about an account that is gone, or once a rating was taken here,
 *   nothing is offered and nothing is read; else the hire's page is read once (the server page read it on opening) and the card is
 *   offered while it says `canReview`. Of two reads out at once only the later is taken; a read that fails changes nothing; a read
 *   sent before a rating was taken here and answered after it does not offer the card again.
 * - `open` is «قيّم …»: the box the project's page opens. The contractor's (the stars and the words) sends through `rate`: taken, the
 *   card gives way to «شكرًا على تقييمك» for good; already on record, «سبق أن قيّمت هذا المشروع» and the page read again; refused
 *   by name, said once the box closes, the card left to ask again; a failure worth another try, said in the box. A box closed while
 *   its send is out still ends in its answer. The customer's box (the contractor page's review form, handed THIS project) files the
 *   review itself and tells the room what it came to, as the app's RatingBoxOutcome does: filed (`reviewed`), the thanks for good;
 *   refused by name (`reviewRefused`), said by the room, «سبق أن قيّمت هذا المقاول على هذا المشروع» with the page read again; a
 *   failure worth another try stays the form's own. It tells the room too when a send starts (`reviewSending`), and the card waits
 *   until that send is answered, as the app's `_rating` waits for `outcome.settled`: a box closed while its send is out leaves the
 *   card waiting, and nothing opens, until the answer comes. A box closed with nothing sent reads nothing (`closed`).
 *
 * Read cost: one GET of the hire's page per J3 the room takes once the hire has ended, and one after either side's «already»; none
 * otherwise.
 */
export class RoomRating {
  private v: RateView;
  private about: RoomAbout | null;
  private gone: boolean;
  /** The reads sent: an answer is taken only when no later read was sent. What it offers is judged against the room's latest
   *  word (what the chat is about, the other account, a rating taken here), so a read still out when the offer ended brings
   *  nothing back. */
  private reads = 0;
  private count = 0;
  /** The customer's sends told: only the answer to the last one lets the card go (RatingBoxOutcome's `settled` awaits the last). */
  private sends = 0;
  private readonly doors: RateDoors;
  private readonly onChange: (view: RateView) => void;

  constructor(
    initial: { on: RateOn | null; about: RoomAbout | null; gone: boolean }, doors: RateDoors, onChange: (view: RateView) => void,
  ) {
    this.v = rateStart(initial.on);
    this.about = initial.about;
    this.gone = initial.gone;
    this.doors = doors;
    this.onChange = onChange;
  }

  view(): RateView {
    return this.v;
  }

  /** A J3 the room took: what the chat is about now, and whether the other account is gone. */
  async thread(about: RoomAbout | null, gone: boolean): Promise<void> {
    this.about = about;
    this.gone = gone;
    if (!hireEndedOf(about) || gone || this.v.thanked) {
      if (this.v.on !== null) this.set({ on: null });
      return;
    }
    await this.readOffer();
  }

  /** «قيّم …»: the box opens, for the side and project the card was offered with. */
  open(): void {
    if (this.v.on === null || this.v.box !== null || this.v.sending) return;
    this.set({ box: this.v.on, boxSaid: null, said: null });
  }

  /** The contractor's box: «أرسل التقييم» with the stars, the words and the customer's scores (none chosen: `{}`). */
  async rate(stars: number, body: string, criteria: ReviewCriteria = {}): Promise<void> {
    const box = this.v.box;
    if (box === null || box.role !== "contractor" || this.v.sending) return;
    this.set({ sending: true, boxSaid: null });
    let sent: RateSent;
    try {
      sent = await this.doors.rateCustomer(box.requestId, stars, body, criteria);
    } catch {
      sent = { taken: false, already: false, message: RATE_SEND_FAILED, again: true };
    }
    const stillOpen = this.v.box !== null;
    if (sent.taken) {
      this.set({ sending: false, box: null, boxSaid: null, on: null, thanked: true, said: null });
      return;
    }
    if (sent.already) {
      this.set({ sending: false, box: null, boxSaid: null });
      this.say(sent.message);
      await this.readOffer();
      return;
    }
    // Worth another try: the box's to say, and it stays open. A box closed meanwhile says nothing: nothing was taken or refused.
    if (sent.again) {
      this.set({ sending: false, boxSaid: stillOpen ? sent.message : null });
      return;
    }
    this.set({ sending: false, box: null, boxSaid: null });
    this.say(sent.message);
  }

  /** The box closed (its way out, Escape, the ground). Nothing is read: what a send came to is said by its own answer, however the
   *  box closed — the contractor's `rate`, the customer's `reviewed` / `reviewRefused` — as the app's `_rate` awaits
   *  `outcome.settled` and reads nothing for a box closed with nothing sent. */
  closed(): void {
    if (this.v.box === null) return;
    this.set({ box: null, boxSaid: null });
  }

  /** The customer's box filed its review (the form's `onSent`; the app's `outcome.taken`): the box closes, if it is still open, and
   *  the card gives way to «شكرًا على تقييمك» for good in this room. Nothing is read. */
  reviewed(): void {
    this.set({ box: null, boxSaid: null, on: null, thanked: true, said: null });
  }

  /** The customer's box started a send (the form's `onSending`; the app's `_rating`, held through `await outcome.settled`): the
   *  card waits, and nothing opens, until `settled` — that send answered, whatever it came to, however the box closed meanwhile.
   *  What it came to is the form's own word (`reviewed`, `reviewRefused`, or a failure worth another try said in the box); of two
   *  sends told, only the last one's answer lets the card go. */
  async reviewSending(settled: Promise<void>): Promise<void> {
    const sent = ++this.sends;
    if (!this.v.sending) this.set({ sending: true });
    try {
      await settled;
    } catch {
      // The form's never fails; one that did still lets the card go.
    }
    if (sent === this.sends && this.v.sending) this.set({ sending: false });
  }

  /** The customer's box was refused by name (the form's `onRefused`; the app's `outcome.already` and `outcome.refused`): the box
   *  closes and the room says it — «سبق أن قيّمت هذا المقاول على هذا المشروع» with the page read again, so the card says what the
   *  store says, or the refusal, the card left to ask again. A refusal answered after a rating was taken here says nothing. */
  async reviewRefused(refused: { already: boolean; message: string }): Promise<void> {
    if (this.v.thanked) return;
    this.set({ box: null, boxSaid: null });
    this.say(refused.message);
    if (refused.already) await this.readOffer();
  }

  /** The hire's page once, and the card as it says. */
  private async readOffer(): Promise<void> {
    const page = await this.readPage();
    if (page !== null) this.offerFrom(page);
  }

  /** The page, or null for a read that failed or that a later read (or a word ending the offer) overtook. */
  private async readPage(): Promise<MilestonesPage | null> {
    const asked = ++this.reads;
    let r: ApiResult<MilestonesPage>;
    try {
      r = await this.doors.page();
    } catch {
      return null;
    }
    return r.ok && asked === this.reads ? r.data : null;
  }

  private offerFrom(page: MilestonesPage): void {
    const on = this.v.thanked ? null : rateOnOf(this.about, page, this.gone);
    if (on !== null || this.v.on !== null) this.set({ on });
  }

  private say(text: string): void {
    if (text !== "") this.set({ said: { text, n: ++this.count } });
  }

  private set(change: Partial<RateView>): void {
    this.v = { ...this.v, ...change };
    this.onChange(this.v);
  }
}
