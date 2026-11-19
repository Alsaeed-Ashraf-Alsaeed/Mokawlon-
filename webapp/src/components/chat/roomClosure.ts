// منصة مقاولون — a conversation that closed with its advert, and one whose other party deleted their account: what
// `ChatRoomApi` draws of either, with no React in it. W2 of the closed-chats plan, the site half of the app's B4
// (32e7563d; the owner, 13 Nov 2026, first-hand: the plan approved), and the room's half of the app's gone account (0442;
// the owner, 13 Nov 2026: «just in the chat write this account does not exist»).
//
// The server closes a chat when the property, the good or the project it is about closes (0447's `closed_at` and
// `closed_as`): the two who agreed keep writing ('agreed'), everyone else's chat is read-only ('readOnly'), and J5 refuses a
// message into a read-only one with 409 `advert_closed` (0448). A chat about no property, good or project never closes. The
// words are the app's (chat_room_page.dart, chat_store.dart), held to them by chatRoomClosed.test.ts.
import type { ApiError, ApiResult } from "@/lib/api/client";
import { partyName } from "./chatRoomEngine";

/** Where the composer was, once the advert closed: «الإعلان» for a property or a good, «المشروع» for a project. */
export const CLOSED_NOTICE = "هذه المحادثة مغلقة لأن الإعلان أُغلق";
export const CLOSED_PROJECT_NOTICE = "هذه المحادثة مغلقة لأن المشروع أُغلق";
/** The line under the room's header in a read-only chat: what closed. */
export const CLOSED_LINE = "تم إغلاق هذا الإعلان";
export const CLOSED_PROJECT_LINE = "تم إغلاق هذا المشروع";
/** The line for the two who agreed. A project's says only that it closed: it closes done, and also cancelled after a hire
 *  (0390), where «اكتمل» would be untrue. */
export const AGREED_LINE = "تم الاتفاق وأُغلق الإعلان، ويمكنكما متابعة المحادثة";
export const AGREED_PROJECT_LINE = "أُغلق المشروع، ويمكنكما متابعة المحادثة";
/** Said over a message the server refused because the advert closed, before the room's notice; and the bar's action. */
export const NOT_SENT = "لم تُرسل رسالتك";
export const COPY_UNSENT = "نسخ الرسالة";
/** The other party deleted their account: where the composer was (the app's goneNotice), and the name the room gives them
 *  (ChatApi.gone). Their name is '' then, but '' alone is not gone: a live account with no name is «أحد المستخدمين». */
export const GONE_NOTICE = "هذا الحساب غير موجود";
export const GONE_NAME = "حساب غير موجود";
/** How long the bar over a refused send stays before it goes by itself: the app's six seconds. */
export const NOT_SENT_MS = 6_000;

/** 0447's `closed_as` as the room reads it: '' while the chat is open, and for a word this build does not know. */
export type RoomClosedAs = "" | "agreed" | "readOnly";

/** What the room knows of the conversation's state: whether it closed and how, whether it is about a project (the words
 *  say «المشروع» then), and whether the other party deleted their account. */
export interface RoomClosure {
  closedAs: RoomClosedAs;
  project: boolean;
  gone: boolean;
}

/**
 * A thread as J3 answers it — core's `Thread` on the server page, its JSON in the browser — read for the room. Closed only
 * with a `closedAt` beside a `closedAs` the room knows; anything else reads as open (a parser's fallback must not join the set
 * it falls out of). About a project when what it is about, or the kind it was opened about, is a project (`request`).
 */
export function roomClosure(thread: unknown): RoomClosure {
  const t = thread !== null && typeof thread === "object" ? (thread as Record<string, unknown>) : {};
  const about = t.about !== null && typeof t.about === "object" ? (t.about as Record<string, unknown>) : null;
  const closed = typeof t.closedAt === "string" && t.closedAt.length > 0;
  return {
    closedAs: closed && (t.closedAs === "agreed" || t.closedAs === "readOnly") ? t.closedAs : "",
    project: about?.kind === "request" || t.advertKind === "request",
    gone: t.otherGone === true,
  };
}

/** Whom the room names: «حساب غير موجود» once they deleted their account, else their name («أحد المستخدمين» for none). */
export function roomName(name: string, gone: boolean): string {
  return gone ? GONE_NAME : partyName(name);
}

/** The closed chat's notice, by what it is about. */
export function closedNotice(project: boolean): string {
  return project ? CLOSED_PROJECT_NOTICE : CLOSED_NOTICE;
}

/** J5's refusal of a message into a chat that closed with its advert (0448). */
export function isAdvertClosed(e: ApiError): boolean {
  return e.code === "conflict" && e.reason === "advert_closed";
}

/** What the middle of the room holds: its messages; nothing, for a room ended with nothing to show (its sentence is said
 *  under it); the gone or the closed notice, in an empty room; or the empty room's invitation. */
export type RoomMiddle = "messages" | "ended" | "gone" | "closed" | "invite";

/** Where everything about the closing goes. */
export interface ClosingPlan {
  /** The line under the room's header: what became of the advert. Green for the two who agreed. */
  line: { text: string; agreed: boolean } | null;
  middle: RoomMiddle;
  /** Under the messages, where the composer was. */
  bottom: "gone" | "closed" | null;
  /** Whether the composer is drawn: not to a gone account, and not in a read-only chat. */
  composer: boolean;
}

/**
 * The app's precedence (chat_room_page.dart): a room the server ended (a block, a conversation no longer the visitor's, a
 * sign-in over) says its own sentence, and nothing about the closing is drawn under it; then an account that is gone, which
 * J5 refuses first (0448); then the closing. The line names no closing to a gone account (the app's card is hidden for one),
 * and is drawn in a room that ended, as the app's card is.
 *
 * `rate`: an ended hire's rating is offered (R3), which an empty room draws in its list, in place of the invitation to write (the
 * app's `state.messages.isEmpty && _rateOn == null`); after the ended, gone and closed rooms, which say only why.
 */
export function closingPlan(
  c: RoomClosure, room: { empty: boolean; ended: boolean; notice: string | null; rate?: boolean },
): ClosingPlan {
  const readOnly = c.closedAs === "readOnly";
  // The app's _closedEmpty: ended with nothing to show, where the sentence alone is said.
  const endedEmpty = room.ended && !!room.notice && room.empty;
  const middle: RoomMiddle = !room.empty ? "messages" : endedEmpty ? "ended" : c.gone ? "gone" : readOnly ? "closed"
    : room.rate === true ? "messages" : "invite";
  const bottom = room.empty || room.ended ? null : c.gone ? "gone" : readOnly ? "closed" : null;
  return { line: c.gone ? null : closedLine(c), middle, bottom, composer: !c.gone && !readOnly };
}

function closedLine(c: RoomClosure): ClosingPlan["line"] {
  switch (c.closedAs) {
    case "readOnly": return { text: c.project ? CLOSED_PROJECT_LINE : CLOSED_LINE, agreed: false };
    case "agreed": return { text: c.project ? AGREED_PROJECT_LINE : AGREED_LINE, agreed: true };
    default: return null;
  }
}

/** What the closing draws: the conversation's state, and the bar over a send refused because the advert closed. */
export interface ClosingView {
  closure: RoomClosure;
  /** «لم تُرسل رسالتك: …» while it shows, and what «نسخ الرسالة» copies: '' — no action — for a photograph sent alone. */
  unsent: { said: string; typed: string } | null;
}

/**
 * The room's closing, kept as the app's room keeps it (chat_room_page.dart's `_closedAs`, `_refusalsHeard`, `_sayNotSent`):
 *
 * - `readAgain` reads the thread once (J3) and takes what it says now — closed, agreed, open again (a property back on the
 *   market), the other party gone — unless a send was refused for the closing while the read was out: such a read is older
 *   than the refusal, and does not open the room again. Of two reads out at once only the later one is taken.
 * - `refused` is J5's `advert_closed`: the chat is read-only at once, and the bar says the message was not sent, with what
 *   was typed to copy, for six seconds.
 */
export class RoomClosing {
  private closure: RoomClosure;
  private unsent: ClosingView["unsent"] = null;
  /** The refusals heard: a read sent before one and answered after it says nothing newer than the refusal did. */
  private refusals = 0;
  /** The reads sent: an answer is taken only when no later read was sent. */
  private reads = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly read: () => Promise<ApiResult<{ thread: unknown }>>;
  private readonly onChange: (view: ClosingView) => void;
  /** Each thread a read brought and that was taken: the room's top card reads what the chat is about from it, a project's hire
   *  and milestones row included (chatAbout.ts), and so does R3, whether an ended hire's rating is offered, so the room reads J3
   *  once for all three. */
  private readonly onThread: (thread: unknown) => void;

  constructor(
    initial: RoomClosure, read: () => Promise<ApiResult<{ thread: unknown }>>, onChange: (view: ClosingView) => void,
    onThread: (thread: unknown) => void = () => {},
  ) {
    this.closure = initial;
    this.read = read;
    this.onChange = onChange;
    this.onThread = onThread;
  }

  view(): ClosingView {
    return { closure: this.closure, unsent: this.unsent };
  }

  /** J3 once, and the thread as it is now. A read that fails, or that a later one overtook, changes nothing. */
  async readAgain(): Promise<void> {
    const heard = this.refusals;
    const asked = ++this.reads;
    let r: ApiResult<{ thread: unknown }>;
    try {
      r = await this.read();
    } catch {
      return;
    }
    if (!r.ok || asked !== this.reads) return;
    const now = roomClosure(r.data.thread);
    this.closure = {
      closedAs: heard === this.refusals ? now.closedAs : this.closure.closedAs,
      // What the chat is about does not change; the page read it.
      project: this.closure.project,
      gone: now.gone,
    };
    this.emit();
    this.onThread(r.data.thread);
  }

  /** J5 refused the message because the advert closed: `typed` is what was sent, '' for a photograph alone. */
  refused(typed: string): void {
    this.refusals++;
    this.closure = { ...this.closure, closedAs: "readOnly" };
    this.unsent = { said: `${NOT_SENT}: ${closedNotice(this.closure.project)}`, typed };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.dismiss(), NOT_SENT_MS);
    this.emit();
  }

  /** The bar goes: by itself after its six seconds, or when its action was taken, as a bar's action takes it away. */
  dismiss(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.unsent === null) return;
    this.unsent = null;
    this.emit();
  }

  /** The room is left: the bar's clock is let go. */
  quiet(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private emit(): void {
    this.onChange(this.view());
  }
}
