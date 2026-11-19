// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY AND GOOD DEAL IN THE CHAT (S-A, S-G2; the owner, 10 and 12 Nov 2026: in the chat opened from an ad, the publisher
// says «تم الاتفاق» and only the person named, by «نعم، أخذت العقار» or «نعم، أخذت السلعة», closes the ad and opens a rating of the
// publisher). The site half of mobile-app/lib/ui/widgets/chat/deal_strip.dart (its words, `dealBandsOf`, `dealNoteOf`, and E6's
// question asked once), mobile-app/lib/logic/deal_cubit/deal_cubit.dart (`RoomDeal`, the cubit's twin) and deals_api.dart's
// `ThreadDeal.fromJson` / `Deal.tryParse`. The words the banner already has are N's (`./dealTasks`), each pinned to its Dart there;
// the strip's own are here, pinned by chatDeal.test.ts. No React: the room (`ChatRoomApi`) draws a `RoomDeal`'s view.
import type { ApiResult } from "@/lib/api/wire";
import {
  DEAL_NOT_FOUND, DEAL_RATE_THANKS, dealFailureText, dealThingFrom, dealThingWord, mayBeTriedAgain, type DealCallFailure,
  type DealThing,
} from "./dealTasks";

// ---- the words (deal_strip.dart :19-77), each copied from the Dart

/** `kDealFallbackName`: the other party's name when the room has none to give. */
export const DEAL_FALLBACK_NAME = "الطرف الآخر";

/** `dealThingOfAll`: the kind every one of `candidates` shares, or null when the ads offered are of both kinds. */
export function dealThingOfAll(candidates: readonly DealCandidate[]): DealThing | null {
  const kinds = new Set(candidates.map((c) => c.thing));
  return kinds.size === 1 ? [...kinds][0] : null;
}

export const dealProposeTitle = (name: string): string => `اتفقت مع ${name}؟`;
/** Under the publisher's button; `thing` null when the ads offered are of both kinds. */
export const dealProposeSubtitle = (thing: DealThing | null): string =>
  `${thing === null ? "تأكيد الاتفاق" : `تأكيد أخذ ${dealThingWord(thing)}`} يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك`;
export const DEAL_PROPOSE_BUTTON = "تم الاتفاق";

/** Which ads, when more than one of the publisher's was contacted by this person (at most five). */
export const dealSeveralAds = (count: number): string =>
  count === 2 ? "تواصل معك بشأن إعلانين من إعلاناتك" : `تواصل معك بشأن ${count} إعلانات من إعلاناتك`;

/** The dialog's title, by the kind of the ad picked in it. */
export const dealDialogTitle = (thing: DealThing): string => `تأكيد أخذ ${dealThingWord(thing)}`;
export const dealDialogBody = (name: string): string =>
  `سيُغلق الإعلان، ويُطلب من ${name} تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.`;
export const DEAL_DIALOG_PICK = "اختر الإعلان الذي اتفقتما عليه";
export const DEAL_DIALOG_CONFIRM = "تأكيد";
export const DEAL_DIALOG_BACK = "رجوع";
/** A choice in the dialog whose ad has no title (`_choice`). */
export const DEAL_UNTITLED_AD = "إعلان بلا عنوان";

export const dealWaitingText = (name: string, title: string, thing: DealThing = "property"): string =>
  title === "" ? `بانتظار تأكيد ${name} لأخذ ${dealThingWord(thing)}` : `بانتظار تأكيد ${name} لأخذ «${title}»`;
export const DEAL_WITHDRAW = "سحب الطلب";

export const dealAnswerTitle = (name: string, thing: DealThing = "property"): string =>
  `${name} يؤكد أنك أخذت ${dealThingWord(thing)}. هل هذا صحيح؟`;
/** `kDealLater`, the dialog's third answer (E6): not now. The band in the top card keeps asking. */
export const DEAL_LATER = "لاحقًا";

const ad = (title: string): string => (title === "" ? "" : ` «${title}»`);
export const dealConfirmedOwner = (name: string, title: string): string => `تم الاتفاق مع ${name} وأُغلق الإعلان${ad(title)}`;
export const dealConfirmedTaker = (title: string, thing: DealThing = "property"): string =>
  `أكدت أخذ ${dealThingWord(thing)} وأُغلق الإعلان${ad(title)}`;
export const dealDeclinedOwner = (name: string, title: string, thing: DealThing = "property"): string =>
  `${name} لم يؤكد أخذ ${dealThingWord(thing)}${ad(title)}`;

/** The rating (S-B): the person who took the property is asked to rate its publisher; both read the rating after. */
export const dealRateTitle = (name: string): string => `قيّم ${name}`;
export const dealRatedByMe = (name: string): string => `قيّمت ${name}`;
export const dealRatedMe = (name: string): string => `${name} قيّمك`;
/** `_scoreText`: one decimal always, as a project's tile writes it: 4.0 for a whole score, 4.5 for a half. */
export const dealScoreText = (rate: number): string => rate.toFixed(1);

/** The name the strip says: the room's, trimmed, or `kDealFallbackName` (`DealStrip._name`). */
export const dealName = (otherName: string): string => (otherName.trim() === "" ? DEAL_FALLBACK_NAME : otherName.trim());

// ---- the wire (deals_api.dart)

/** `DealPhase`: the server's `property_deal_state`. A word this build does not know is `unknown` and draws nothing. */
export type DealPhase = "proposed" | "confirmed" | "declined" | "withdrawn" | "voided" | "unknown";
const PHASES: readonly DealPhase[] = ["proposed", "confirmed", "declined", "withdrawn", "voided"];
export const dealPhaseFrom = (wire: unknown): DealPhase => (PHASES as readonly unknown[]).includes(wire) ? (wire as DealPhase) : "unknown";

/** Which side of the deal the CALLER is: the ad's publisher who proposed, or the person named. */
export type DealSide = "owner" | "taker";

/** The rating the person who took it gave its publisher (S-B). */
export interface DealReview {
  id: string;
  /** One to five, in halves. */
  rate: number;
  /** The rater's words; empty when they wrote none. */
  body: string;
}

export interface Deal {
  id: string;
  thing: DealThing;
  /** The property ad's id, or the goods listing's. */
  advertId: string;
  /** The ad's title when it was proposed. */
  advertTitle: string;
  phase: DealPhase;
  mine: DealSide;
  proposedAt: Date;
  answeredAt: Date | null;
  review: DealReview | null;
  /** Whether the CALLER may rate now; absent reads as no. */
  canRate: boolean;
}

/** An ad of the caller's that this thread's other party contacted and that can be proposed now. */
export interface DealCandidate {
  thing: DealThing;
  advertId: string;
  title: string;
}

/** What the strip needs about one thread. */
export interface ThreadDeal {
  /** The pair's open proposal if there is one, else its newest deal; null when they have none. */
  deal: Deal | null;
  candidates: readonly DealCandidate[];
}

/** `ThreadDeal.maxCandidates`: the most the server sends (core's deals.ts, LIMIT 5); a longer list is cut here too. */
export const MAX_DEAL_CANDIDATES = 5;

const isMap = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
/** `_kindOf`: ABSENT is a server from before goods, where every deal was a property's; a word this build does not know is null. */
const kindOf = (json: Record<string, unknown>): DealThing | null => ("kind" in json ? dealThingFrom(json.kind) : "property");
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const when = (v: unknown): Date | null => {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** `DealReview.tryParse`: null for no id, no number, or a score outside one to five. */
export function parseDealReview(json: unknown): DealReview | null {
  if (!isMap(json)) return null;
  const { id, rate, body } = json;
  if (typeof id !== "string" || id === "" || typeof rate !== "number") return null;
  if (!(rate >= 1 && rate <= 5)) return null;
  return { id, rate, body: text(body) };
}

/** `Deal.tryParse`: null for a deal with no id, a kind this build cannot name, no ad of its kind, or a side that is neither. */
export function parseDeal(json: unknown): Deal | null {
  if (!isMap(json)) return null;
  const thing = kindOf(json);
  if (thing === null) return null;
  const good = thing === "good";
  const id = json.id, advert = good ? json.goodId : json.propertyId;
  if (typeof id !== "string" || id === "" || typeof advert !== "string" || advert === "") return null;
  const mine = json.mine === "owner" || json.mine === "taker" ? json.mine : null;
  if (mine === null) return null;
  return {
    id,
    thing,
    advertId: advert,
    advertTitle: text(good ? json.goodTitle : json.propertyTitle),
    phase: dealPhaseFrom(json.state),
    mine,
    proposedAt: when(json.proposedAt) ?? new Date(0),
    answeredAt: when(json.answeredAt),
    review: parseDealReview(json.review),
    canRate: json.canRate === true,
  };
}

/** `ThreadDeal.fromJson`, tolerant: a row with no ad id of its kind, or a kind this build cannot name, is dropped, never the
 *  whole answer. Null for an answer that is not an object at all (the app's `getJson` refuses one: a failed read). */
export function threadDealFromJson(json: unknown): ThreadDeal | null {
  if (!isMap(json)) return null;
  const candidates: DealCandidate[] = [];
  for (const row of Array.isArray(json.candidates) ? json.candidates : []) {
    if (!isMap(row)) continue;
    const thing = kindOf(row);
    if (thing === null) continue;
    const id = thing === "good" ? row.goodId : row.propertyId;
    if (typeof id !== "string" || id === "") continue;
    candidates.push({ thing, advertId: id, title: text(row.title) });
    if (candidates.length === MAX_DEAL_CANDIDATES) break;
  }
  return { deal: parseDeal(json.deal), candidates };
}

export const NO_THREAD_DEAL: ThreadDeal = { deal: null, candidates: [] };

// ---- what the strip draws (deal_strip.dart :79-121)

/** What the strip is made of for one reading of a thread, in the order it is drawn. */
export type DealBand =
  | { kind: "propose"; candidates: readonly DealCandidate[] }
  | { kind: "waiting" | "answer" | "confirmed" | "declined"; deal: Deal };

/**
 * `dealBandsOf`: an OPEN proposal is the only thing drawn — the question to the person named, or the publisher's wait; whoever is
 * asked comes first even with ads of their own to propose. Otherwise a confirmed deal is told to both sides, a declined one only
 * to the publisher who asked, and the ads that can be proposed make the question. Withdrawn, voided and unknown draw nothing.
 */
export function dealBandsOf(data: ThreadDeal | null): DealBand[] {
  if (data === null) return [];
  const deal = data.deal;
  if (deal !== null && deal.phase === "proposed") return [{ kind: deal.mine === "taker" ? "answer" : "waiting", deal }];
  const bands: DealBand[] = [];
  if (deal !== null && deal.phase === "confirmed") bands.push({ kind: "confirmed", deal });
  if (deal !== null && deal.phase === "declined" && deal.mine === "owner") bands.push({ kind: "declined", deal });
  if (data.candidates.length > 0) bands.push({ kind: "propose", candidates: data.candidates });
  return bands;
}

/** `DealNote`: what a confirmed deal says under its line. */
export type DealNote = "none" | "rate" | "rated";

/** `dealNoteOf`: the rating once there is one, to both sides; else, to the person who took it and only while the server says
 *  they may, the question. */
export function dealNoteOf(deal: Deal): DealNote {
  if (deal.review !== null) return "rated";
  return deal.canRate && deal.mine === "taker" ? "rate" : "none";
}

/** `DealStrip._titleOf`: the title a band names for an ad — none when the card's first row already names that same ad. */
export const dealTitleIn = (advertId: string, title: string, o: { headed: boolean; aboutAdvertId: string | null }): string =>
  o.headed && advertId === o.aboutAdvertId ? "" : title;

/** E6's `_waits`: whether `data` still has the proposal `dealId` waiting on this person. */
export function dealWaitsOnMe(data: ThreadDeal | null, dealId: string): boolean {
  const now = data?.deal ?? null;
  return now !== null && now.id === dealId && now.phase === "proposed" && now.mine === "taker";
}

/** `DealQuestionsAsked`: the proposals asked about in a dialog, by id — each ONCE in a visit to the site (a run of the app),
 *  whichever room shows it, so «لاحقًا» is not undone by the next read or the room opened again. */
const asked = new Set<string>();
/** True the first time the proposal `id` is offered, which records it; false ever after. */
export function askedFirst(id: string): boolean {
  if (asked.has(id)) return false;
  asked.add(id);
  return true;
}
/** For tests: a new visit. */
export function forgetAsked(): void {
  asked.clear();
}

// ---- the room's deal (deal_cubit.dart `DealCubit`)

/** The four doors of `DealStore` (`@/lib/api/chatDeal`), the answer and the rating through N's (`@/lib/api/dealTasks`). */
export interface ChatDealDoors {
  read(): Promise<ApiResult<unknown>>;
  propose(pick: DealCandidate): Promise<ApiResult<unknown>>;
  answer(dealId: string, accept: boolean): Promise<ApiResult<unknown>>;
  withdraw(dealId: string): Promise<ApiResult<unknown>>;
  review(dealId: string, rate: number, body: string): Promise<ApiResult<unknown>>;
}

/** The button whose call is out. */
export type DealStep = "propose" | "withdraw" | "yes" | "no" | "rate";

/** A modal's subject, kept while it closes so its words do not blank on the way out. */
export interface Held<T> {
  of: T;
  open: boolean;
}

/** What the room draws of the deal. A new object on every change. */
export interface DealView {
  /** The thread's deal and the ads that can be proposed; null until the first read answers, and after a first read that
   *  failed: the strip is a help beside the conversation, so what it cannot read it does not draw. */
  data: ThreadDeal | null;
  /** The call on its way: a second press waits for it. */
  busy: DealStep | null;
  /** «تأكيد أخذ …»: the ads the publisher picks from. */
  picking: Held<readonly DealCandidate[]> | null;
  /** E6: the proposal the question's dialog is open for. */
  asking: Held<Deal> | null;
  /** The rating box: the deal it was opened for. */
  rating: Held<Deal> | null;
}

export const NO_DEAL: DealView = { data: null, busy: null, picking: null, asking: null, rating: null };

/** `DealCubit.refresh`'s twenty seconds: a read the room only SUSPECTS it needs (the other party wrote) waits that long. */
export const DEAL_REFRESH_AGE_MS = 20_000;

/** No answer — and a 200 that does not carry a deal, which is no answer the person can act on (`DealApi._deal`). */
const NO_ANSWER: DealCallFailure = { status: 0, error: { code: "network" } };

/**
 * `DealCubit`: one room's view of the deal — what is read for its thread, the four things a person does with it, and E6's
 * question. Reads are numbered: an answer that comes back after a newer read or a call began is dropped, so a slow first read
 * can never put an old proposal back over the deal a call has just made. A failed read keeps what was drawn and says nothing.
 * Every call is drawn at once from the deal it answers, then read again; a refusal is said (`say`, the app's SnackBar) and read
 * again too, since it usually means the world moved.
 */
export class RoomDeal {
  private v: DealView = NO_DEAL;
  private reads = 0;
  private answeredAt: number | null = null;
  private closed = false;
  private readonly doors: ChatDealDoors;
  private readonly onChange: (view: DealView) => void;
  private readonly say: (text: string) => void;
  private readonly mayAsk: () => boolean;
  private readonly moved: () => void;
  private readonly now: () => number;

  constructor(
    doors: ChatDealDoors,
    onChange: (view: DealView) => void,
    o: { say: (text: string) => void; mayAsk?: () => boolean; moved?: () => void; now?: () => number },
  ) {
    this.doors = doors;
    this.onChange = onChange;
    this.say = o.say;
    this.mayAsk = o.mayAsk ?? (() => true);
    this.moved = o.moved ?? (() => {});
    this.now = o.now ?? (() => Date.now());
  }

  get view(): DealView {
    return this.v;
  }

  /** The room is on the page (again, under React's double mount). */
  open(): void {
    this.closed = false;
  }

  /** The room left: nothing is drawn or said after. */
  close(): void {
    this.closed = true;
  }

  /** Each change is drawn; E6's dialog closes itself once its proposal stops waiting on this person (answered here or elsewhere,
   *  withdrawn, voided), and every change may bring a question to ask, as every state the app's cubit emits does. */
  private set(next: Partial<DealView>): void {
    if (this.closed) return;
    let v: DealView = { ...this.v, ...next };
    if (v.asking !== null && v.asking.open && !dealWaitsOnMe(v.data, v.asking.of.id)) v = { ...v, asking: { ...v.asking, open: false } };
    this.v = v;
    this.onChange(v);
    this.askIfAsked();
  }

  /** Reads the thread's deal: on mount, after each call, when the room is shown again. */
  async load(): Promise<void> {
    const mine = ++this.reads;
    let data: ThreadDeal | null = null;
    try {
      const res = await this.doors.read();
      if (res.ok) data = threadDealFromJson(res.data);
    } catch {
      data = null;
    }
    if (this.closed || mine !== this.reads || data === null) return;
    this.answeredAt = this.now();
    this.set({ data });
  }

  /** A read, unless one was answered less than `ageMs` ago: for the moment the room only SUSPECTS the deal moved. */
  async refresh(ageMs: number = DEAL_REFRESH_AGE_MS): Promise<void> {
    if (this.answeredAt !== null && this.now() - this.answeredAt < ageMs) return;
    await this.load();
  }

  /** E6's `_askIfAsked`: a proposal waiting on THIS person is asked in a dialog too, once per proposal in a visit; not over
   *  another of the strip's modals (the room is not on top: asked once it closes), and not where no deal is drawn (a gone
   *  account, a read-only chat). */
  private askIfAsked(): void {
    const deal = this.v.data?.deal ?? null;
    if (deal === null || deal.phase !== "proposed" || deal.mine !== "taker") return;
    if (this.v.asking?.open || this.v.picking?.open || this.v.rating?.open || !this.mayAsk()) return;
    if (!askedFirst(deal.id)) return;
    this.set({ asking: { of: deal, open: true } });
  }

  /** «لاحقًا», Escape or the scrim: the question is left to the band. A proposal that came meanwhile is asked now. */
  later(): void {
    const asking = this.v.asking;
    if (asking === null || !asking.open) return;
    this.set({ asking: { ...asking, open: false } });
  }

  /** «تم الاتفاق»: the dialog, with the ads this person contacted. */
  pick(): void {
    const ads = this.v.data?.candidates ?? [];
    if (ads.length === 0 || this.v.busy !== null) return;
    this.set({ picking: { of: ads, open: true } });
  }

  /** «رجوع», Escape or the scrim. */
  back(): void {
    const picking = this.v.picking;
    if (picking?.open) this.set({ picking: { ...picking, open: false } });
  }

  /** «تأكيد»: the publisher proposes `pick` to the other party. True when the server took it. */
  propose(pick: DealCandidate): Promise<boolean> {
    this.back();
    return this.call("propose", pick.thing, () => this.doors.propose(pick), (before, made) => ({
      deal: made,
      // The ad just proposed leaves the list; an ad of the OTHER kind with the same id is another ad and stays.
      candidates: before.candidates.filter((c) => c.thing !== made.thing || c.advertId !== made.advertId),
    }));
  }

  /** The person named answers the open proposal addressed to them. `dealId`: the proposal the question was ASKED about (E6); an
   *  answer is never sent to a proposal the person was not looking at — that is said, and the strip read again. */
  answer(accept: boolean, dealId?: string): Promise<boolean> {
    const open = this.v.data?.deal ?? null;
    if (open === null || open.phase !== "proposed" || open.mine !== "taker" || (dealId !== undefined && open.id !== dealId)) {
      return dealId === undefined ? Promise.resolve(false) : this.notOffered();
    }
    return this.call(accept ? "yes" : "no", open.thing, () => this.doors.answer(open.id, accept), keepCandidates);
  }

  /** «سحب الطلب»: the publisher takes their open proposal back. */
  withdraw(): Promise<boolean> {
    const open = this.v.data?.deal ?? null;
    if (open === null || open.phase !== "proposed" || open.mine !== "owner") return Promise.resolve(false);
    return this.call("withdraw", open.thing, () => this.doors.withdraw(open.id), keepCandidates);
  }

  /** «قيّم»: the box, for the deal it is opened for. */
  rate(deal: Deal): void {
    this.set({ rating: { of: deal, open: true } });
  }

  /** The box closed, sent or not. */
  closeRating(): void {
    const rating = this.v.rating;
    if (rating?.open) this.set({ rating: { ...rating, open: false } });
  }

  /**
   * `rateFromBox`, for the deal the box was opened for, which the strip may no longer show (a read brought a newer deal): a rating
   * is never sent to a deal the person was not looking at. Answers what the box says for another try — a failure worth one,
   * said in the box and not by the strip — or null, and the box closes: taken (thanked), or refused by name (said).
   */
  async sendRating(rate: number, body: string): Promise<string | null> {
    const meant = this.v.rating?.of ?? null;
    const open = this.v.data?.deal ?? null;
    if (meant === null || open === null) return null;
    if (open.id !== meant.id || !open.canRate || open.mine !== "taker") {
      await this.notOffered();
      return null;
    }
    let failure: DealCallFailure | null = null;
    const done = await this.call("rate", open.thing, () => this.doors.review(open.id, rate, body), keepCandidates, {
      quietWhen: mayBeTriedAgain,
      failed: (f) => (failure = f),
    });
    if (done) this.say(DEAL_RATE_THANKS);
    const f = failure as DealCallFailure | null;
    return f !== null && mayBeTriedAgain(f) ? dealFailureText(f.error, open.thing) : null;
  }

  /** An answer or a rating the strip no longer offers for the deal it was meant for: nothing is sent, the person is told to
   *  reopen the chat, and the strip is read again. */
  private notOffered(): Promise<boolean> {
    if (this.closed) return Promise.resolve(false);
    this.say(DEAL_NOT_FOUND);
    void this.load();
    return Promise.resolve(false);
  }

  /** `_call`: drawn at once from the deal it answers, then read again; a refusal said in `thing`'s words unless `quietWhen`. */
  private async call(
    step: DealStep,
    thing: DealThing,
    send: () => Promise<ApiResult<unknown>>,
    draw: (before: ThreadDeal, now: Deal) => ThreadDeal,
    o: { quietWhen?: (f: DealCallFailure) => boolean; failed?: (f: DealCallFailure) => void } = {},
  ): Promise<boolean> {
    if (this.closed || this.v.busy !== null) return false;
    const before = this.v.data ?? NO_THREAD_DEAL;
    this.set({ busy: step });
    this.reads++;
    let made: Deal | null = null;
    let failure: DealCallFailure = NO_ANSWER;
    try {
      const res = await send();
      if (res.ok) made = parseDeal(isMap(res.data) ? res.data.deal : null);
      else failure = { status: res.status, error: res.error };
    } catch {
      failure = NO_ANSWER;
    }
    // What waits on this account moved (an answer given, a rating sent): the banner reads it again (`DealTasks.refreshShared`).
    this.moved();
    if (made !== null) {
      if (this.closed) return true;
      this.set({ data: draw(before, made), busy: null });
      void this.load();
      return true;
    }
    o.failed?.(failure);
    if (this.closed) return false;
    this.set({ busy: null });
    if (!(o.quietWhen?.(failure) ?? false)) this.say(dealFailureText(failure.error, thing));
    void this.load();
    return false;
  }
}

const keepCandidates = (before: ThreadDeal, now: Deal): ThreadDeal => ({ deal: now, candidates: before.candidates });
