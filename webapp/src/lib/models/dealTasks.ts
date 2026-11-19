// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEALS THAT WAIT ON THE VISITOR (S-H; the owner, 12 Nov 2026: when one party presses «did you sell / take this property»
// in the chat, the other gets a notification AND "a BANNER ON TOP THAT IS ALWAYS THERE", outside the chat too, telling them to
// accept or refuse and, afterwards, to rate). The site half of mobile-app/lib/data/api/deal_tasks.dart (the rows, the list, the
// dismissal of 5d906f2e) and of the words the banner draws: deal_tasks_banner.dart, deal_strip.dart, deal_review_sheet.dart and
// deals_api.dart's refusals, each copied from its Dart and pinned to it by dealTasks.test.ts. No React here: the banner
// (`@/components/deals/DealTasksBanner`) draws a `DealTasksStore`'s snapshot.
import type { ApiError, ApiResult } from "@/lib/api/wire";
import { apiMessage } from "@/lib/api/messages";

/** deals_api.dart's `DealThing`: what a deal is about, by the server's `kind`. */
export type DealThing = "property" | "good";

/** `dealThingFrom`: a word this build does not know is not drawn (null). */
export function dealThingFrom(wire: unknown): DealThing | null {
  return wire === "property" || wire === "good" ? wire : null;
}

/** One deal waiting on the visitor (`DealTask`). */
export interface DealTask {
  dealId: string;
  thing: DealThing;
  /** The advert's title; empty when the server sent none. */
  title: string;
  /** The chat the deal was proposed in. */
  threadId: string;
  at: Date;
}

/** `DealTask.tryParse`: null for anything that is not a row to act on — no deal id, no chat, or a kind this build cannot name. */
export function parseDealTask(json: unknown): DealTask | null {
  if (json === null || typeof json !== "object" || Array.isArray(json)) return null;
  const row = json as Record<string, unknown>;
  const { dealId, threadId, title, at } = row;
  const thing = dealThingFrom(row.kind);
  if (typeof dealId !== "string" || dealId === "" || typeof threadId !== "string" || threadId === "" || thing === null) return null;
  const when = typeof at === "string" ? new Date(at) : null;
  return {
    dealId,
    thing,
    title: typeof title === "string" ? title.trim() : "",
    threadId,
    at: when !== null && !Number.isNaN(when.getTime()) ? when : new Date(0),
  };
}

/** Both lists, as the server sent them (newest first): `DealTasksData`. */
export interface DealTasksData {
  toAnswer: readonly DealTask[];
  toRate: readonly DealTask[];
}

/** `DealTasksData.maxPerList`: the most the server sends of each; a longer list is cut here too. */
export const DEAL_TASKS_MAX_PER_LIST = 10;

export const NO_DEAL_TASKS: DealTasksData = { toAnswer: [], toRate: [] };

function rows(list: unknown): DealTask[] {
  const out: DealTask[] = [];
  if (!Array.isArray(list)) return out;
  const seen = new Set<string>();
  for (const row of list) {
    const task = parseDealTask(row);
    if (task === null || seen.has(task.dealId)) continue;
    seen.add(task.dealId);
    out.push(task);
    if (out.length === DEAL_TASKS_MAX_PER_LIST) break;
  }
  return out;
}

/** `DealTasksData.fromJson`: tolerant — a row that is not one is dropped, never the whole answer; a missing list is empty. */
export function dealTasksFromJson(json: unknown): DealTasksData {
  const body = json !== null && typeof json === "object" ? (json as Record<string, unknown>) : {};
  return { toAnswer: rows(body.toAnswer), toRate: rows(body.toRate) };
}

export const dealTasksTotal = (d: DealTasksData): number => d.toAnswer.length + d.toRate.length;

/** `first`: the first question if there is one (it is the one the other party is waiting on), else the first rating. */
export const firstDealTask = (d: DealTasksData): DealTask | null => d.toAnswer[0] ?? d.toRate[0] ?? null;

/** `firstIsQuestion`: whether the first row is a question to answer (else a rating to give). */
export const firstIsQuestion = (d: DealTasksData): boolean => d.toAnswer.length > 0;

/** `without`: the lists without the deal `dealId`, from whichever holds it. */
export function dealTasksWithout(d: DealTasksData, dealId: string): DealTasksData {
  return { toAnswer: d.toAnswer.filter((t) => t.dealId !== dealId), toRate: d.toRate.filter((t) => t.dealId !== dealId) };
}

// ── The words (copied from the Dart; dealTasks.test.ts holds each to its line) ──

/** deal_strip.dart `dealThingWord`. */
export const dealThingWord = (thing: DealThing): string => (thing === "good" ? "السلعة" : "العقار");
/** deal_strip.dart `dealYes`. */
export const dealYes = (thing: DealThing): string => `نعم، أخذت ${dealThingWord(thing)}`;
/** deal_strip.dart `kDealNo`. */
export const DEAL_NO = "لا";
/** deal_strip.dart `kDealRateNote`. */
export const DEAL_RATE_NOTE = "تقييمك يظهر للجميع ويساعدهم على اختيار من يتعاملون معه";
/** deal_strip.dart `kDealRateButton`. */
export const DEAL_RATE_BUTTON = "قيّم";
/** deal_strip.dart `kDealRateThanks`. */
export const DEAL_RATE_THANKS = "شكرًا، تم تسجيل تقييمك";

const ad = (title: string): string => (title === "" ? "" : ` «${title}»`);

/** deal_tasks_banner.dart `dealTaskQuestion`: the question, by what the deal is about. */
export const dealTaskQuestion = (task: DealTask): string =>
  task.thing === "good" ? `هل أخذت السلعة${ad(task.title)}؟` : `هل أخذت العقار${ad(task.title)}؟`;
/** `kDealTaskWaiting`: under the question, why it is asked now. */
export const DEAL_TASK_WAITING = "الناشر ينتظر ردك على طلب التأكيد";
/** `dealTaskYes`. */
export const dealTaskYes = (task: DealTask): string => dealYes(task.thing);
/** `dealTaskRatee`: who is rated — the publisher of this advert. */
export const dealTaskRatee = (task: DealTask): string => (task.title === "" ? "ناشر الإعلان" : `ناشر «${task.title}»`);
/** `dealTaskRateTitle`. */
export const dealTaskRateTitle = (task: DealTask): string => `قيّم ${dealTaskRatee(task)}`;
/** `dealTaskMore`: the rows behind the first one. */
export const dealTaskMore = (others: number): string => `+${others} أخرى`;
/** `kDealTaskDismiss`: what the × says to a screen reader and on hover. */
export const DEAL_TASK_DISMISS = "إخفاء";
/** deal_tasks.dart `kDealTaskGone`: a row the server no longer holds for the visitor. */
export const DEAL_TASK_GONE = "هذا الطلب لم يعد بانتظارك";

/** deal_review_sheet.dart's words. */
export const dealReviewTitle = (name: string): string => `قيّم ${name}`;
export const DEAL_REVIEW_HINT = "كيف كان التعامل في هذا الاتفاق؟";
export const DEAL_REVIEW_NOTE = "يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.";
export const DEAL_REVIEW_SEND = "أرسل التقييم";
/** review_widgets.dart `kBoxSending`: the box's button while its send is out. */
export const BOX_SENDING = "جارٍ الإرسال…";
/** rate__model.dart `kMaxReviewBodyChars`: counted in code points, as the route's `maxLength` counts them. */
export const DEAL_REVIEW_MAX = 400;

/** The words cut to `DEAL_REVIEW_MAX` code points, between letters (review_words_limit.dart; deals_api.dart `review`). */
export const cutReviewWords = (text: string): string => Array.from(text).slice(0, DEAL_REVIEW_MAX).join("");

/** deals_api.dart `kDealReasonMessages`: the deal's refusals, by the conflict's reason. */
export const DEAL_REASON_MESSAGES: Readonly<Record<string, string>> = {
  wanted: "لا يُغلق إعلان «مطلوب» بهذه الطريقة، أغلقه من إعلاناتي",
  not_live: "هذا الإعلان لم يعد منشورًا، فلا يمكن تأكيد الاتفاق عليه",
  taker_gone: "تعذّر إتمام الاتفاق، فحساب الطرف الآخر لم يعد متاحًا",
  already_proposed: "أرسلت طلب تأكيد لهذا الإعلان من قبل، وهو بانتظار الرد",
  declined_recently: "رفض الطرف الآخر هذا الطلب قبل قليل، حاول مرة أخرى بعد يوم",
  deal_settled: "سبق الرد على هذا الطلب",
  voided: "هذا الإعلان لم يعد منشورًا، فأُلغي طلب التأكيد",
  not_confirmed: "لا يمكن التقييم إلا بعد تأكيد أخذ العقار",
  already_rated: "سبق تقييم هذا العقار، ولا يمكن تقييمه مرة أخرى",
};

/** `kDealGoodReasonMessages`: the two reasons that name the thing, said of a good. */
export const DEAL_GOOD_REASON_MESSAGES: Readonly<Record<string, string>> = {
  not_confirmed: "لا يمكن التقييم إلا بعد تأكيد أخذ السلعة",
  already_rated: "سبق تقييم هذه السلعة، ولا يمكن تقييمها مرة أخرى",
};

/** `kDealNotFound` (404). */
export const DEAL_NOT_FOUND = "تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى";
/** `kDealRateLimited` (429). */
export const DEAL_RATE_LIMITED = "أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا";

/** deals_api.dart `dealFailureText`: the deal's own reasons first (a good's own words where they differ), then 404 and 429,
 *  then the API's table by code. */
export function dealFailureText(error: ApiError, thing: DealThing = "property"): string {
  if (error.code === "conflict" && typeof error.reason === "string") {
    const said = (thing === "good" ? DEAL_GOOD_REASON_MESSAGES[error.reason] : undefined) ?? DEAL_REASON_MESSAGES[error.reason];
    if (said !== undefined) return said;
  }
  if (error.code === "not_found") return DEAL_NOT_FOUND;
  if (error.code === "rate_limited") return DEAL_RATE_LIMITED;
  return apiMessage(error);
}

/** A call that failed: its status (0 = no answer) and the API's refusal. */
export interface DealCallFailure {
  status: number;
  error: ApiError;
}

/** api_client.dart `sendMayBeTriedAgain`: no answer, the server's own failure, or a budget spent — worth another try. */
export const mayBeTriedAgain = (f: DealCallFailure): boolean =>
  f.status === 0 || f.status >= 500 || f.error.code === "rate_limited";

/** `DealApi._deal`: a 200 that does not carry a deal is not an answer the person can act on — read as a failed call. */
export function carriesADeal(data: unknown): boolean {
  const deal = data !== null && typeof data === "object" ? (data as Record<string, unknown>).deal : null;
  if (deal === null || typeof deal !== "object" || Array.isArray(deal)) return false;
  const d = deal as Record<string, unknown>;
  const thing = "kind" in d ? dealThingFrom(d.kind) : "property";
  if (thing === null) return false;
  const advert = thing === "good" ? d.goodId : d.propertyId;
  return typeof d.id === "string" && d.id !== "" && typeof advert === "string" && advert !== "" && (d.mine === "owner" || d.mine === "taker");
}

/** The three doors the banner uses (`@/lib/api/dealTasks`). */
export interface DealTasksDoors {
  read(): Promise<ApiResult<unknown>>;
  answer(dealId: string, accept: boolean): Promise<ApiResult<unknown>>;
  review(dealId: string, rate: number, body: string): Promise<ApiResult<unknown>>;
}

/** What the banner draws. A new object on every change, so `useSyncExternalStore` sees each one. */
export interface DealTasksSnapshot {
  data: DealTasksData;
  /** Closed by the banner's ×, until the list is read again (5d906f2e). */
  dismissed: boolean;
  /** The deal an answer or a rating is on its way for; the buttons wait while it is set. */
  busy: string | null;
}

/**
 * deal_tasks.dart `DealTasks`: the deals waiting on the visitor. Reads are numbered: a read that comes back after a newer one,
 * or after `clear`, is dropped, so a slow read sent before a call can never put a row back over the answer just given. A
 * failed read keeps what was drawn and says nothing — but shows the banner again if it was closed: the page was read again.
 */
export class DealTasksStore {
  private readonly doors: DealTasksDoors;
  private snap: DealTasksSnapshot = { data: NO_DEAL_TASKS, dismissed: false, busy: null };
  private reads = 0;
  private failure: DealCallFailure | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(doors: DealTasksDoors) {
    this.doors = doors;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): DealTasksSnapshot => this.snap;

  /** What the last call that failed failed of, so a box can tell a try worth repeating from a refusal. */
  get lastFailure(): DealCallFailure | null {
    return this.failure;
  }

  private set(next: Partial<DealTasksSnapshot>): void {
    this.snap = { ...this.snap, ...next };
    for (const listener of this.listeners) listener();
  }

  async refresh(): Promise<void> {
    const read = ++this.reads;
    let now: DealTasksData | null = null;
    try {
      const res = await this.doors.read();
      if (res.ok) now = dealTasksFromJson(res.data);
    } catch {
      now = null;
    }
    if (read !== this.reads) return;
    if (now !== null) this.set({ data: now, dismissed: false });
    else if (this.snap.dismissed) this.set({ dismissed: false });
  }

  /** The banner's ×: nothing is answered or sent, and the rows stay as they were. */
  dismiss(): void {
    if (this.snap.dismissed) return;
    this.set({ dismissed: true });
  }

  /** Signed out, or another account: the next must not inherit these deals. */
  clear(): void {
    this.reads++;
    this.set({ data: NO_DEAL_TASKS, busy: null });
  }

  /** The person named answers the open proposal `dealId`: the sentence to say, or null — taken, or another call is out. */
  answer(dealId: string, accept: boolean): Promise<string | null> {
    if (this.snap.busy !== null) return Promise.resolve(null);
    const task = this.snap.data.toAnswer.find((t) => t.dealId === dealId);
    if (task === undefined) return this.gone();
    return this.call(task, () => this.doors.answer(dealId, accept));
  }

  /** The rating of `dealId`'s publisher, only while the server still lists it: the sentence to say, or null, as `answer`. */
  rate(dealId: string, rate: number, body: string): Promise<string | null> {
    if (this.snap.busy !== null) return Promise.resolve(null);
    const task = this.snap.data.toRate.find((t) => t.dealId === dealId);
    if (task === undefined) return this.gone();
    return this.call(task, () => this.doors.review(dealId, rate, body));
  }

  /** A row the banner no longer holds: nothing is sent, the person is told, and the lists are read again. */
  private gone(): Promise<string | null> {
    void this.refresh();
    return Promise.resolve(DEAL_TASK_GONE);
  }

  /** One call: the row leaves the banner at once, then the lists are read again, refused or not (the world moved). */
  private async call(task: DealTask, send: () => Promise<ApiResult<unknown>>): Promise<string | null> {
    this.failure = null;
    this.set({ busy: task.dealId });
    let failed: DealCallFailure | null;
    try {
      const res = await send();
      failed = res.ok ? (carriesADeal(res.data) ? null : { status: 0, error: { code: "network" } }) : { status: res.status, error: res.error };
    } catch {
      failed = { status: 0, error: { code: "network" } };
    }
    if (failed === null) {
      this.set({ busy: null, data: dealTasksWithout(this.snap.data, task.dealId) });
      void this.refresh();
      return null;
    }
    this.failure = failed;
    this.set({ busy: null });
    void this.refresh();
    return dealFailureText(failed.error, task.thing);
  }
}

/** deal_tasks_banner.dart `_answer`: the answer, said once if the server refused it. */
export async function answerFromBanner(store: DealTasksStore, dealId: string, accept: boolean, say: (text: string) => void): Promise<void> {
  const said = await store.answer(dealId, accept);
  if (said !== null) say(said);
}

/**
 * deal_tasks_banner.dart `_rate`'s send, for the deal the box was opened for: a refusal worth another try is said IN the box
 * (answered here, and the box keeps the stars and the words); anything else closes it (null) and is said after — the thanks,
 * or why it can no longer be sent.
 */
export async function rateFromBox(
  store: DealTasksStore, dealId: string, rate: number, body: string, say: (text: string) => void,
): Promise<string | null> {
  const said = await store.rate(dealId, rate, body);
  const failure = store.lastFailure;
  if (said !== null && failure !== null && mayBeTriedAgain(failure)) return said;
  say(said ?? DEAL_RATE_THANKS);
  return null;
}

/**
 * The banner follows the sign-in (the app's `refreshShared`/`clearShared` at the shell): a sign-in begun reads the list, one
 * ended clears it, and a page drawn under the same sign-in reads nothing. Answers what is now held.
 */
export function followSignIn(store: DealTasksStore, was: boolean | null, now: boolean): boolean {
  if (now === was) return now;
  if (now) void store.refresh();
  else store.clear();
  return now;
}
