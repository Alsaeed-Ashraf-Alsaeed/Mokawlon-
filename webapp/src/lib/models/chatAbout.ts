// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE CHAT ROOM'S PART OF A PROJECT'S MILESTONES AND OF THE END OF A HIRE, without React: the site's half of the app's
 *
 *   mobile-app/lib/ui/widgets/chat/chat_about.dart               the top card: what the chat is about, the offer row, the milestones row
 *   mobile-app/lib/data/models/chat_about_model.dart             J3's `about` read as sent (quote, hire, agreedPrice, milestones)
 *   mobile-app/lib/ui/widgets/milestones/milestone_chat_cards.dart  a request's card, an answer's line, the «+», the rating card
 *   mobile-app/lib/ui/pages/chat_room_page.dart                  which card carries buttons (`_Cards`), when the «+» is offered
 *
 * Everything comes from the thread the room already reads (core's J3 `about`): no read of its own. READ AS SENT: a kind, a status, a
 * quote, a hire or a milestone state this build does not know is none, never a neighbour. Every word is the app's, copied from the
 * Dart; chatRoomMilestones.test.ts holds them to it. Pure: the components draw what these build.
 */
import {
  ASK_ENDED_LINE, atHand, formatRiyals, milestoneDay, milestonesHref, severalUnfinished,
  type AskKind, type AskState, type ConfirmWords, type Day, type MessageAsk, type MilestonesPage, type OpenAsk,
} from "./projectMilestones";
import { ABOUT_LEAD, ABOUT_UNTITLED, type AdvertKind } from "./chatCard";

// ---------------------------------------------------------------------------------------------------------------------------------
// The thread's `about`, as the room's top card reads it
// ---------------------------------------------------------------------------------------------------------------------------------

/** The milestone the hire is at (`about.milestones.current`): the earliest agreed one not done, else the earliest proposal. */
export interface MilestoneNow { id: string; title: string; startsOn: Day; endsOn: Day; agreed: boolean }
/** The top card's milestones row (0482, design D): never a count. */
export interface AboutMilestones { current: MilestoneNow | null; allDone: boolean; waitsForMe: boolean }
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
  /** Withdrawn or removed: there is no page to open. */
  gone: boolean;
  /** A project's quote and hire; null on any other kind, and when `about` is not the chat's own kind. */
  request: AboutRequest | null;
}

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
      ? { quote: oneOf(QUOTES, own.quote), hire: oneOf(HIRES, own.hire), agreedPrice: price, milestones: milestonesOf(own.milestones) }
      : null,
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

/** The second row is the milestones row rather than the offer row (chatHasMilestonesRow). */
export const chatHasMilestonesRow = (a: RoomAbout): boolean => a.request?.milestones != null;

/** «طلب بانتظارك»: the other side waits on the caller, while the hire is under way. */
export const milestonesWaiting = (a: RoomAbout): boolean => a.request?.milestones?.waitsForMe === true && a.request.hire === "hired";

/** What a row that cannot open now says (the app's snack bar). */
export const ADVERT_GONE = "لم يعد هذا العنصر متاحا";

/** The page the first row opens, as a notice opens the advert (resolveNotificationTarget): a project the caller published, their
 *  own page; another's, the board's; a property, a good, a sponsored ad, its page. Null for one withdrawn or removed. */
export function aboutHref(a: RoomAbout): string | null {
  if (a.gone) return null;
  const id = encodeURIComponent(a.advertId);
  switch (a.kind) {
    case "request": return a.mine ? `/me/requests/${id}` : `/requests/${id}`;
    case "property": return `/properties/${id}`;
    case "listing": return `/marketplace/${id}`;
    case "sponsoredAd": return `/ads/${id}`;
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

/** The top card as drawn: the first row, and under it the milestones row or the offer row, or nothing. */
export interface BandView {
  about: { kind: AdvertKind; line: string; href: string | null; gone: boolean };
  second:
    | { row: "milestones"; title: string; line: string; waiting: boolean; href: string }
    | { row: "offer"; label: string; hire: string; href: string | null }
    | null;
}
export function bandView(a: RoomAbout, o: { chatId: string; otherId: string; today: Day }): BandView {
  const about = { kind: a.kind, line: chatAboutLine(a), href: aboutHref(a), gone: a.gone };
  const line = chatMilestonesLine(a, o.today);
  if (line !== "") {
    return { about, second: { row: "milestones", title: CHAT_MILESTONES_TITLE, line, waiting: milestonesWaiting(a), href: milestonesHref(o.chatId) } };
  }
  const label = chatOfferLabel(a);
  return { about, second: label === "" ? null : { row: "offer", label, hire: chatHireLine(a), href: offerHref(a, o.otherId) } };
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
// The «+» beside the camera (P1, C1)
// ---------------------------------------------------------------------------------------------------------------------------------

export const PLAN_PLUS_TIP = "المراحل وإغلاق المشروع";
export const PLAN_ADD = "إضافة مرحلة";
export const planAddSub = (otherName: string): string => `عنوان وتفاصيل وتاريخ ومبلغ، وتُضاف بعد موافقة ${otherName}`;
export const PLAN_CLOSE = "إغلاق المشروع";
export const planCloseSub = (otherName: string): string => `طلب يُرسل إلى ${otherName}، ولا يُغلق المشروع إلا بموافقة ${otherName}`;

/** C1's warning: final once the other side agrees; and while one is not done, that one by name, never a count (closeAskWarning). */
export function closeAskWarning(page: MilestonesPage, otherName: string): string {
  const sure = `انتبه: بعد موافقة ${otherName} يُغلق المشروع نهائيًا، ولا يمكن التراجع.`;
  const open = atHand(page);
  if (open) {
    return severalUnfinished(page)
      ? `${sure} ما زالت مراحل لم تكتمل، منها «${open.values.title}».`
      : `${sure} ما زالت مرحلة «${open.values.title}» لم تكتمل.`;
  }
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
// The rating in the chat (R3)
// ---------------------------------------------------------------------------------------------------------------------------------

export const RATE_TITLE = "التقييم";
export const chatRateQuestion = (otherName: string): string => `كيف كان تعاملك مع ${otherName}؟`;
export const chatRateLabel = (otherName: string): string => `قيّم ${otherName}`;
export const RATE_THANKS = "شكرًا على تقييمك";

/** R3 is offered: the hire ended, the other account is here, and the hire's page says this person may rate the other now. */
export const rateOffered = (a: RoomAbout | null, page: Pick<MilestonesPage, "canReview" | "otherGone"> | null, gone: boolean): boolean =>
  hireEndedOf(a) && !gone && page !== null && page.canReview && !page.otherGone;
