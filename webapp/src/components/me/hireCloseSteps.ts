// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The steps of the customer's card «إنجاز المشروع» (A-a; the owner, 19 Nov 2026; the app's 231f6dbcf and bd4a8a6f6:
 * applications_section.dart's `_askCloseSteps`, `_withdrawCloseFromCard`, `_acceptCloseFromCard`, `_finishAlone`, `_closeRefused`,
 * `_hireReadFailure`, `_contractorLeft`), in the app's order and for its reasons. Each takes its doors (the API's calls) and the card's hands (a question, a line at the top,
 * the page drawn, the project read again), so a test drives them with stand-ins. Imports no React.
 *
 * Read cost, in the browser: «تم إنجاز المشروع» and «تأكيد الإغلاق» read the hire's page once before their question (GET
 * /chats/:id/milestones), then one call; J2 only while the hire has no chat yet; a refusal one more page read.
 */
import { COMPLETE_FAILED } from "@/components/offers/apiOffersEngine";
import type { ApiResult } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import { milestoneFailureText } from "@/lib/api/milestoneMessages";
import { closeAskWords, closeWaitsLine } from "@/lib/models/chatAbout";
import { openedTo, type ChatWith } from "@/lib/models/chatOpen";
import { CLOSE_WITHDRAWN, closeSentLine } from "@/lib/models/hireClose";
import { confirmCloseWords, type ConfirmWords, type MilestonesPage, type OpenAsk } from "@/lib/models/projectMilestones";
import { OPEN_CHAT_FAILED } from "./myOffers/openByHire";

/** What every milestone door answers: the hire's page as it now stands, or the refusal. */
export type PageAnswer = ApiResult<MilestonesPage>;

/** The API's calls the card's steps make. */
export interface HireCloseDoors {
  /** GET /chats/:id/milestones: the page of the chat's hire. */
  page(chatId: string): Promise<PageAnswer>;
  /** POST /chats/:id/close: the close, asked of the other side. */
  askClose(chatId: string): Promise<PageAnswer>;
  /** POST /project-asks/:id/withdraw: my close, taken back. */
  withdraw(askId: string): Promise<PageAnswer>;
  /** POST /project-asks/:id/answer: yes to their close, naming the version of it that was read (0487). */
  accept(askId: string, revision: number | null): Promise<PageAnswer>;
  /** J2 by account: the pair's chat about the project, opened or found (one per pair and project, 0436). */
  openChat(to: ChatWith): Promise<ApiResult<{ id?: unknown; otherId?: unknown }>>;
}

/** How a line at the top is said: done, refused, or only so. */
export type SayTone = "success" | "error" | "info";

/** The card's hands. */
export interface HireCloseHands {
  /** The question before a step; true for its yes. */
  confirm(words: ConfirmWords): Promise<boolean>;
  /** A line at the top (the app's SnackBar and showDoneToast). */
  say(text: string, tone: SayTone): void;
  /** The hire's page, drawn as it now stands. */
  show(page: MilestonesPage): void;
  /** The project read again: its state moved, or may have (the app's `_refreshProject`). */
  refresh(): void;
  /** The chat a step opened, which the card's next steps ask in. */
  opened(chatId: string): void;
}

/** A call that threw (the network, a client that failed), read as the network failing. */
async function settled<T>(sent: Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  try {
    return await sent;
  } catch {
    return { ok: false, status: 0, error: { code: "network" } };
  }
}

/** The hire's page could not be read for a step. The hire's own chat answers 404 only once a block has closed it (the page is the
 *  hire's two people's, and the chat is the pair's about this project): said as a block is, which names neither side. */
export function hireReadFailure(r: Extract<PageAnswer, { ok: false }>): string {
  return r.status === 404 ? apiMessage({ code: "blocked" }) : milestoneFailureText(r.error);
}

/** The chat could not be opened because the contractor's account is not there any more: J2 by account answers 404 naming no field
 *  for exactly that (`conversation_other`); a project it does not hold names `requestId`. */
export function contractorLeft(r: ApiResult<unknown>): boolean {
  return !r.ok && r.status === 404 && r.error.code === "not_found" && r.error.field === undefined;
}

/** A close step the server refused: its sentence, then the hire's page read again (the close may have moved since the card was
 *  drawn: answered, taken back, the contractor gone), and the project too once the hire is over (`not_live`). */
export async function closeRefused(r: Extract<PageAnswer, { ok: false }>, chatId: string, d: HireCloseDoors, h: HireCloseHands) {
  h.say(milestoneFailureText(r.error), "error");
  if (r.error.reason === "not_live") h.refresh();
  const again = await settled(d.page(chatId));
  if (again.ok) h.show(again.data);
}

/** What «تم إنجاز المشروع» comes to: the close asked (or nothing sent), or the contractor gone, so the project is finished alone
 *  instead, after its own warning. */
export type AskOutcome = "asked" | "stopped" | "alone";

/**
 * State 1's «تم إنجاز المشروع»: the close is asked of the contractor, as the chat's «إغلاق المشروع» asks it; the project is never
 * finished alone while they can answer. The chat it is asked in: the hire's (D10's), else the pair's project chat opened now (one
 * per pair and project, 0436: a deliberate tap may create it, and the close's card is written into it at once). The hire's page is
 * read first: a close may wait already (the card then shows it, and says whose), or the contractor may have left (state 4); and
 * C1's warning names a milestone not done as it stands now. `to` is whom J2 opens the chat with; null when the page names nobody.
 */
export async function askCloseSteps(
  chatId: string | null, name: string, to: ChatWith | null, d: HireCloseDoors, h: HireCloseHands,
): Promise<AskOutcome> {
  let chat = chatId ?? "";
  if (chat === "") {
    if (to === null) {
      h.say(OPEN_CHAT_FAILED, "error");
      return "stopped";
    }
    const r = await settled(d.openChat(to));
    if (contractorLeft(r)) return "alone";
    const out = openedTo(r, to);
    if (!r.ok || "say" in out) {
      h.say("say" in out ? out.say : OPEN_CHAT_FAILED, "error");
      return "stopped";
    }
    chat = String(r.data.id);
    h.opened(chat);
  }
  const read = await settled(d.page(chat));
  if (!read.ok) {
    h.say(hireReadFailure(read), "error");
    return "stopped";
  }
  const page = read.data;
  h.show(page);
  if (page.hire !== "hired") {
    h.refresh();
    return "stopped";
  }
  if (page.otherGone) return "alone";
  if (page.closing !== null) {
    h.say(closeWaitsLine(page.closing, name), "info");
    return "stopped";
  }
  if (!(await h.confirm(closeAskWords(page, name)))) return "stopped";
  const asked = await settled(d.askClose(chat));
  if (!asked.ok) {
    await closeRefused(asked, chat, d, h);
    return "stopped";
  }
  h.show(asked.data);
  h.say(closeSentLine(name), "success");
  return "asked";
}

/** What D6 («تم إنجاز المشروع», the project finished alone) answers, as the offers engine says it. */
export type FinishAnswer = { ok: true } | { ok: false; message: string };

/**
 * State 4's «تم إنجاز المشروع», after its own warning (the app's `_finishAlone`): the contractor can no longer answer, so the
 * project is finished alone (D6). Landed, the project is read again (the card then says it ended). Refused, the refusal is said by
 * its reason, and the project is read again, which on the site reads the hire's page with it (the app's `_refreshProject`, then
 * `_readHirePage`): the card draws what the server said. So 0491's `close_by_both`, refused because the contractor can answer again
 * (a suspension lifted since the card read the page), turns the card back to state 1, whose «تم إنجاز المشروع» sends the close
 * request. An engine that did not arrive wrote nothing: its line, and nothing read. True once it landed.
 */
export async function finishAloneSteps(finish: () => Promise<FinishAnswer>, h: HireCloseHands): Promise<boolean> {
  let done: FinishAnswer;
  try {
    done = await finish();
  } catch {
    h.say(COMPLETE_FAILED, "error");
    return false;
  }
  if (!done.ok) h.say(done.message, "error");
  h.refresh();
  return done.ok;
}

/** State 2's «سحب الطلب»: my close, taken back (the contractor is told, 0481). True once it landed. */
export async function withdrawCloseSteps(closing: OpenAsk, chatId: string, d: HireCloseDoors, h: HireCloseHands): Promise<boolean> {
  const r = await settled(d.withdraw(closing.id));
  if (!r.ok) {
    await closeRefused(r, chatId, d, h);
    return false;
  }
  h.show(r.data);
  h.say(CLOSE_WITHDRAWN, "success");
  return true;
}

/**
 * State 3's «تأكيد الإغلاق»: the contractor's close, accepted. The page is read first (C-a, as the chat's «قبول» reads it), so the
 * milestone not done that the warning names is the one not done now, and the answer names the version of the close it saw
 * (0487). Taken back, or the contractor gone, since the card was drawn: the card shows what stands, and nothing is asked.
 * Accepted, the project is completed (0487 did request_complete's writes and told the contractor), and read again. True once
 * it landed.
 */
export async function acceptCloseSteps(chatId: string, d: HireCloseDoors, h: HireCloseHands): Promise<boolean> {
  const read = await settled(d.page(chatId));
  if (!read.ok) {
    h.say(hireReadFailure(read), "error");
    return false;
  }
  const page = read.data;
  h.show(page);
  if (page.hire !== "hired") {
    h.refresh();
    return false;
  }
  const closing = page.closing;
  if (closing === null || closing.mine || page.otherGone) return false;
  if (!(await h.confirm(confirmCloseWords(page)))) return false;
  const done = await settled(d.accept(closing.id, closing.revision));
  if (!done.ok) {
    await closeRefused(done, chatId, d, h);
    return false;
  }
  h.show(done.data);
  h.refresh();
  return true;
}
