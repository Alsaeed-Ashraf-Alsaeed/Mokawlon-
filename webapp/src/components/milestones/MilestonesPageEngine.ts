// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE MILESTONES PAGE'S STEPS, without React (the app's _ProjectMilestonesPageState in project_milestones_page.dart): the page as
 * the server last answered it, the one step out, the step that just landed, and a refusal said in a line.
 *
 *  - Every step answers the page as it now stands, which is drawn as it comes.
 *  - ONE STEP AT A TIME: while one is out every button waits, and a second is not sent.
 *  - A READ THAT BEGAN BEFORE a step's answer landed is older than it, and is dropped (`drawn`): the page keeps the newer.
 *  - A REFUSAL is said in a line (the app's snack bar), and the page is read again: it may have moved (0487's `stale`, a close
 *    asked meanwhile, the hire ended).
 *  - A «no» is sent from the reason sheet, which says its own refusal; a refused one reads the page again behind the sheet.
 *  - A quiet read that fails keeps the page drawn: there is always one (the server drew the first).
 *
 * Read cost: one GET /chats/:id/milestones per quiet read; each step is one call that answers the page, plus one read after a
 * refusal.
 */
import type { ApiError } from "@/lib/api/client";
import {
  answerProjectAsk, askMilestoneDone, askMilestoneRemove, changeMilestone, proposeMilestone, readMilestones, withdrawProjectAsk,
  type MilestonesAnswer,
} from "@/lib/api/milestones";
import { milestoneFailureText } from "@/lib/api/milestoneMessages";
import {
  confirmCloseWords, confirmDoneWords, confirmRemoveWords,
  type ConfirmWords, type MilestoneAction, type MilestoneActionKind, type MilestonesPage, type MilestoneValues, type OpenAsk,
  type ProjectMilestone,
} from "@/lib/models/projectMilestones";

/** The seven routes, bound to one chat (the close is asked from the chat's «+», not from this page). */
export interface MilestonesDoors {
  page(): Promise<MilestonesAnswer>;
  propose(values: MilestoneValues): Promise<MilestonesAnswer>;
  change(milestoneId: string, values: MilestoneValues): Promise<MilestonesAnswer>;
  askDone(milestoneId: string): Promise<MilestonesAnswer>;
  askRemove(milestoneId: string): Promise<MilestonesAnswer>;
  answer(askId: string, accept: boolean, reason: string, revision: number | null): Promise<MilestonesAnswer>;
  withdraw(askId: string): Promise<MilestonesAnswer>;
}

/** The API's doors for `chatId`. */
export function milestonesDoors(chatId: string, fetcher?: typeof fetch): MilestonesDoors {
  return {
    page: () => readMilestones(chatId, fetcher),
    propose: (values) => proposeMilestone(chatId, values, fetcher),
    change: (id, values) => changeMilestone(id, values, fetcher),
    askDone: (id) => askMilestoneDone(id, fetcher),
    askRemove: (id) => askMilestoneRemove(id, fetcher),
    answer: (askId, accept, reason, revision) => answerProjectAsk(askId, { accept, reason, revision }, fetcher),
    withdraw: (askId) => withdrawProjectAsk(askId, fetcher),
  };
}

/** Where a button stands: a milestone's id, or `closing` for the close box. */
export const CLOSING = "closing";

export interface MilestonesState {
  page: MilestonesPage;
  /** The step out: which card (a milestone's id, or CLOSING) and which of its buttons. Every button waits while it is set. */
  busy: { target: string; kind: MilestoneActionKind } | null;
  /** The card whose step just landed, and a count, so a second landing on the same card is a second one. */
  landed: { target: string; n: number } | null;
  /** A refusal said in a line, and a count, so the same sentence twice is said twice. */
  notice: { text: string; n: number } | null;
}

export class MilestonesPageEngine {
  private state: MilestonesState;
  /** Bumped by every page drawn: a read that began before is older, and dropped. */
  private drawn = 0;
  private count = 0;
  private readonly doors: MilestonesDoors;
  private readonly onChange: (state: MilestonesState) => void;

  constructor(initial: MilestonesPage, doors: MilestonesDoors, onChange: (state: MilestonesState) => void) {
    this.state = { page: initial, busy: null, landed: null, notice: null };
    this.doors = doors;
    this.onChange = onChange;
  }

  get current(): MilestonesState {
    return this.state;
  }

  private set(patch: Partial<MilestonesState>): void {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  /** A page that came from a step: drawn, and newer than any read still out. */
  private draw(page: MilestonesPage, landed: string | null): void {
    this.drawn++;
    this.set({ page, busy: null, landed: landed === null ? this.state.landed : { target: landed, n: ++this.count } });
  }

  /** The page read again, quietly (shown again, a refusal): drawn unless a step's answer landed meanwhile. */
  async read(): Promise<void> {
    const asked = this.drawn;
    const r = await this.doors.page();
    if (!r.ok || asked !== this.drawn) return;
    this.drawn++;
    this.set({ page: r.data });
  }

  /** One step from `target`'s button `kind`: its buttons wait, its page is drawn; a refusal is said and the page read again. */
  async step(target: string, kind: MilestoneActionKind, call: () => Promise<MilestonesAnswer>): Promise<void> {
    if (this.state.busy !== null) return;
    this.set({ busy: { target, kind } });
    const r = await call();
    if (r.ok) { this.draw(r.data, target); return; }
    this.set({ busy: null, notice: { text: milestoneFailureText(r.error), n: ++this.count } });
    await this.read();
  }

  /** «قبول» (and «تأكيد الإغلاق», once asked twice) on the other side's request, naming the version drawn (0487). */
  accept(target: string, ask: OpenAsk): Promise<void> {
    return this.step(target, "accept", () => this.doors.answer(ask.id, true, "", ask.revision));
  }

  /** «سحب الطلب» on the reader's own request. */
  withdraw(target: string, ask: OpenAsk): Promise<void> {
    return this.step(target, "withdraw", () => this.doors.withdraw(ask.id));
  }

  /** «تم الإنجاز», once asked first. */
  askDone(m: ProjectMilestone): Promise<void> {
    return this.step(m.id, "done", () => this.doors.askDone(m.id));
  }

  /** «حذف المرحلة», once asked first. */
  askRemove(m: ProjectMilestone): Promise<void> {
    return this.step(m.id, "remove", () => this.doors.askRemove(m.id));
  }

  /** The reason sheet's «no» to `ask`: its page drawn, or its refusal returned for the sheet to say — after reading the page
   *  again behind it, so closing the sheet shows the request as it stands. */
  async refuse(target: string, ask: OpenAsk, reason: string): Promise<ApiError | null> {
    const r = await this.doors.answer(ask.id, false, reason, ask.revision);
    if (r.ok) { this.draw(r.data, target); return null; }
    void this.read();
    return r.error;
  }

  /** The add sheet's send. */
  async propose(values: MilestoneValues): Promise<ApiError | null> {
    const r = await this.doors.propose(values);
    if (!r.ok) return r.error;
    this.draw(r.data, null);
    return null;
  }

  /** The edit sheet's send: `m` revised (my proposal) or its change asked (an agreed one). */
  async change(m: ProjectMilestone, values: MilestoneValues): Promise<ApiError | null> {
    const r = await this.doors.change(m.id, values);
    if (!r.ok) return r.error;
    this.draw(r.data, m.id);
    return null;
  }
}

/** A sheet the page opens: the add, an edit of `m`, or the reason a «no» to `ask` carries (`target`: the card it is on). */
export type MilestonesSheet =
  | { kind: "add" }
  | { kind: "edit"; m: ProjectMilestone }
  | { kind: "reason"; target: string; ask: OpenAsk; heading: string };

/** What a press can do: take a step, ask first, or open a sheet. */
export interface Presses {
  engine: Pick<MilestonesPageEngine, "accept" | "withdraw" | "askDone" | "askRemove">;
  /** A step is out: no sheet opens until it lands (the app's `_add`, `_edit` and `_refuse` return while `_busy`). */
  busy: () => boolean;
  /** The question before a step (useConfirmStep): true for the yes. */
  confirm: (words: ConfirmWords) => Promise<boolean>;
  open: (sheet: MilestonesSheet) => void;
  otherName: string;
  /** The page as drawn now: «تأكيد الإغلاق» names the milestone not done on it (C-a). */
  page: () => MilestonesPage;
}

/** A milestone's button pressed (the app's `_actions`): a yes sent; a «no» from its reason sheet; «سحب الطلب»; «تعديل» in the
 *  edit sheet; «تم الإنجاز» and «حذف المرحلة» asked first — «تراجع» sends nothing. A button that needs an ask the milestone no
 *  longer has does nothing. */
export async function pressMilestone(m: ProjectMilestone, a: MilestoneAction, p: Presses): Promise<void> {
  switch (a.kind) {
    case "accept": if (m.ask) await p.engine.accept(m.id, m.ask); return;
    case "reject": if (m.ask && !p.busy()) p.open({ kind: "reason", target: m.id, ask: m.ask, heading: a.heading ?? a.label }); return;
    case "withdraw": if (m.ask) await p.engine.withdraw(m.id, m.ask); return;
    case "edit": if (!p.busy()) p.open({ kind: "edit", m }); return;
    case "done": if (await p.confirm(confirmDoneWords(m.values.title, p.otherName))) await p.engine.askDone(m); return;
    case "remove": if (await p.confirm(confirmRemoveWords(m.values.title, p.otherName))) await p.engine.askRemove(m); return;
  }
}

/** The close box's button pressed: «تأكيد الإغلاق» asked a second time (final), naming the milestone not done on the page it
 *  shows (C-a: the app's page passes the page it shows); «رفض» from the reason sheet, «سحب الطلب». */
export async function pressClosing(ask: OpenAsk, a: MilestoneAction, p: Presses): Promise<void> {
  switch (a.kind) {
    case "accept": if (await p.confirm(confirmCloseWords(p.page()))) await p.engine.accept(CLOSING, ask); return;
    case "reject": if (!p.busy()) p.open({ kind: "reason", target: CLOSING, ask, heading: a.heading ?? a.label }); return;
    case "withdraw": await p.engine.withdraw(CLOSING, ask); return;
    default: return;
  }
}

/** The toolbar's «مرحلة» and the empty page's «إضافة أول مرحلة»: the add sheet, unless a step is out. */
export function pressAdd(p: Presses): void {
  if (!p.busy()) p.open({ kind: "add" });
}
