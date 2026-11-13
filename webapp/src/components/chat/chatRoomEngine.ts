// منصة مقاولون — one conversation, live, on the new backend (W-14b): what `ChatRoomApi` draws, with no React in it, as
// the app's API build keeps it (mobile-app/lib/data/api/chat_store.dart, `_Room`; the read mark from
// chat_room_page.dart's `_markIncomingRead`).
//
// The messages are one window, kept by id and ordered by it: the server's own order (uuidv7 is time-ordered, and J4
// pages by it), so a message that arrives after a later one still lands in its place, and the stream's copy of the
// visitor's own message and J5's answer for it are one message, whichever comes second. The window holds what the
// page rendered, what the stream carried and every older page asked for; nothing falls out of it.
import { apiMessage } from "@/lib/api/messages";
import type { ApiError, ApiResult } from "@/lib/api/client";
import type { Opened, SseEvent } from "@/lib/api/sse";

/** One message, as the room draws it. */
export interface RoomMessage {
  id: string;
  /** The visitor's own: the server says so, for whoever reads it. */
  mine: boolean;
  text: string;
  imageUrl: string | null;
  sentAt: string;
}

/** The other party's name, and «أحد المستخدمين» for an account the server names with '', as the app's API build words
 *  it (ChatApi.someone). An account they DELETED is named by J3's `otherGone`, not by its blank name: «حساب غير موجود»
 *  (`roomName`, ChatApi.gone). */
export function partyName(name: string): string {
  return name.trim() || "أحد المستخدمين";
}

/** A message's time, on Riyadh's clock and never the runtime's: the room is rendered on the server and hydrated in the
 *  browser, and the two do not share a zone — the Firebase room's MESSAGE_TIME (`ChatRoom.tsx`) says why. '' for a
 *  time that is not one. */
export function messageTime(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : MESSAGE_TIME.format(at);
}

const MESSAGE_TIME = new Intl.DateTimeFormat("ar-SA-u-nu-latn-ca-gregory", { timeStyle: "short", timeZone: "Asia/Riyadh" });

/** A message from the API's JSON (J3, J4, J7), or null for anything that is not one. */
export function roomMessage(row: unknown): RoomMessage | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (typeof r.id !== "string" || r.id === "" || typeof r.sentAt !== "string") return null;
  return {
    id: r.id,
    mine: r.mine === true,
    text: typeof r.text === "string" ? r.text : "",
    imageUrl: typeof r.imageUrl === "string" && r.imageUrl !== "" ? r.imageUrl : null,
    sentAt: r.sentAt,
  };
}

/** The messages in `rows` that are messages (`roomMessage`). */
export function roomMessages(rows: unknown): RoomMessage[] {
  if (!Array.isArray(rows)) return [];
  return rows.map(roomMessage).filter((m): m is RoomMessage => m !== null);
}

/** `window` with `more` laid in: one message per id — the newer copy where two share one — oldest first, by id. */
export function merged(window: readonly RoomMessage[], more: Iterable<RoomMessage>): RoomMessage[] {
  const byId = new Map<string, RoomMessage>();
  for (const m of window) byId.set(m.id, m);
  for (const m of more) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** How long the room waits before asking for the stream again after `failures` in a row: three seconds, doubling, at
 *  most thirty — ChatApi.backOff. */
export function retryDelayMs(failures: number): number {
  return Math.min(3 << Math.min(Math.max(failures, 0), 4), 30) * 1000;
}

/** What the room's page reaches the server by. */
export interface RoomDoors {
  /** J7, from after `lastEventId` — '' asks for a snapshot. */
  open(lastEventId: string, signal: AbortSignal): Promise<Opened>;
  /** J3, once: what the room shows where the server has no stream (503 `not_configured`). */
  read(): Promise<ApiResult<{ messages: unknown }>>;
  /** J6. Its answer is not waited for, and its failure is never told: it clears a badge. */
  markRead(): Promise<unknown>;
  /** Whether the visitor can see the room now — the tab is shown. */
  visible(): boolean;
  /** Resolves after `ms`, or at once when `signal` lets go. */
  sleep(ms: number, signal: AbortSignal): Promise<void>;
}

/** What the room draws. */
export interface RoomView {
  messages: readonly RoomMessage[];
  /** A sentence for the visitor: an outage, told once and gone when the stream is back; or why the room ended. */
  notice: string | null;
  /** The room ended: the conversation is closed to the visitor (a block, 404) or their sign-in is over. Nothing more
   *  is sent from it. */
  ended: boolean;
}

/**
 * The live room. `start` connects; `leave` lets the stream go. The stream is asked from the newest message the page
 * rendered, so the API replays what came after it (`Last-Event-ID`, up to 200; a full replay ends with `resync`) and
 * sends no snapshot of what the page already drew; from a room with no message it is a snapshot. The replay is by id:
 * of two messages sent at once, one whose id is the lower but which commits after the other, while no stream is open,
 * is replayed by nobody (W14-1's third member, open).
 *
 * - A refusal (4xx) is told by name and ends the room: 404 when the conversation is not the visitor's or a block has
 *   closed it, a sign-in the door could not renew. 503 `not_configured` is a server with no stream: the room reads J3
 *   once, and that read's answer is taken as a stream's would be — a 4xx ends the room, no answer or a 5xx is told
 *   and the room stays to send in.
 * - No answer, any other 5xx — a reverse proxy's 502 or 504 while the API restarts is not the API's envelope, and
 *   says nothing about the conversation — or a stream that drops or goes silent, is an outage: told once, the stream
 *   asked again after `retryDelayMs`; the sentence goes when a stream opens again. A stream the server ends — a
 *   session, a suspension or a block ended it, or the server went away — is asked again after the same wait, and the
 *   refusal, if there is one, is told then.
 * - `reauth` (the token's end) and `resync` (the server lost events, or a replay filled its 200) ask at once, from the
 *   last message the stream carried — a replay from the database, of up to 200.
 * - The read mark (J6): on opening when the visitor had unread messages, and on each new message from the other party
 *   while the room is shown; one arriving while the tab is hidden is marked when it is shown again.
 * - Back on the tab (`again`): the stream is let go and asked again at once, from the last message it carried, as the
 *   app's room does when the app comes back (ChatNudge.appBack, dc08df2c). A stream can be quietly gone after a while
 *   hidden — a laptop that slept, a network that changed — and would otherwise be noticed only after
 *   `CHAT_STREAM_IDLE_MS` of silence, or a wait between asks. Never two streams: the old one is let go first.
 */
export class LiveRoom {
  private window: RoomMessage[];
  private lastId: string;
  private lastMarked: string;
  private markOwed: boolean;
  private failures = 0;
  private told = false;
  private notice: string | null = null;
  private ended = false;
  private readonly stop = new AbortController();
  /** The connection being asked or listened to, or the wait before the next ask: what `again` lets go. */
  private conn: AbortController | null = null;
  /** `again` let the connection go: the room asks at once, and tells no outage for it. */
  private kicked = false;
  private readonly doors: RoomDoors;
  private readonly onChange: (view: RoomView) => void;

  constructor(initial: readonly RoomMessage[], unread: number, doors: RoomDoors, onChange: (view: RoomView) => void) {
    this.window = merged([], initial);
    this.lastId = newest(this.window)?.id ?? "";
    this.lastMarked = this.lastId;
    this.markOwed = unread > 0;
    this.doors = doors;
    this.onChange = onChange;
  }

  start(): void {
    this.seen();
    void this.run();
  }

  /** Lets the stream go, at once; nothing more is asked. */
  leave(): void {
    this.stop.abort();
  }

  /** The visitor is back on the tab: the stream, or the wait before asking for it, is let go, and J7 is asked again at
   *  once from the last message it carried. Nothing for a room that was left or ended. */
  again(): void {
    if (this.stop.signal.aborted) return;
    this.kicked = true;
    this.conn?.abort();
  }

  /** Ends the room with `sentence`: what a send learned (the conversation closed, the sign-in over). */
  end(sentence: string): void {
    this.ended = true;
    this.notice = sentence;
    this.stop.abort();
    this.emit();
  }

  /** Messages laid into the window: an older page (J4), or the visitor's own from J5's answer. */
  take(more: Iterable<RoomMessage>): void {
    this.window = merged(this.window, more);
    this.emit();
    this.markNewest();
  }

  /** The visitor can see the room again: a read mark held back while it was hidden is sent. */
  seen(): void {
    if (!this.markOwed || !this.doors.visible() || this.stop.signal.aborted) return;
    this.markOwed = false;
    this.lastMarked = newest(this.window)?.id ?? this.lastMarked;
    void this.doors.markRead().catch(() => {});
  }

  view(): RoomView {
    return { messages: this.window, notice: this.notice, ended: this.ended };
  }

  private markNewest(): void {
    const last = newest(this.window);
    if (!last || last.mine || last.id === this.lastMarked) return;
    this.markOwed = true;
    this.seen();
  }

  private emit(): void {
    this.onChange(this.view());
  }

  private async run(): Promise<void> {
    const stopped = this.stop.signal;
    while (!stopped.aborted) {
      // This connection's own signal: let go when the room stops, and by `again`, which then asks at once.
      const conn = new AbortController();
      const letGo = () => conn.abort();
      stopped.addEventListener("abort", letGo, { once: true });
      this.conn = conn;
      this.kicked = false;
      try {
        if (await this.connect(conn.signal)) return;
      } finally {
        stopped.removeEventListener("abort", letGo);
        if (this.conn === conn) this.conn = null;
      }
    }
  }

  /** One connection: asked, listened to until it ends, and the wait after it. True when the room asks no more. */
  private async connect(signal: AbortSignal): Promise<boolean> {
    const stopped = this.stop.signal;
    let opened: Opened;
    try {
      opened = await this.doors.open(this.lastId, signal);
    } catch {
      opened = { ok: false, status: 0, error: { code: "network" } };
    }
    if (stopped.aborted || this.kicked) {
      if (opened.ok) opened.close();
      return stopped.aborted;
    }
    if (!opened.ok) {
      if (opened.error.code === "not_configured") {
        await this.readOnce();
        return true;
      }
      if (opened.status >= 400 && opened.status < 500) {
        this.end(apiMessage(opened.error));
        return true;
      }
      this.outage();
      await this.pause(signal);
      return false;
    }
    this.failures = 0;
    if (this.told) {
      this.told = false;
      this.notice = null;
      this.emit();
    }
    let again = false;
    let dropped = false;
    try {
      for await (const event of opened.events) {
        if (this.on(event)) {
          again = true;
          break;
        }
      }
    } catch {
      dropped = true;
    }
    if (stopped.aborted) return true;
    // Let go by `again` (the tab shown again): asked at once, and its end is no outage.
    if (again || this.kicked) return false;
    if (dropped) this.outage();
    await this.pause(signal);
    return false;
  }

  /** One event; true when it asks for the stream again at once. */
  private on(event: SseEvent): boolean {
    switch (event.event) {
      case "snapshot": {
        const messages = roomMessages(parsed(event.data)?.messages);
        const last = newest(messages);
        if (last) this.lastId = maxId(this.lastId, last.id);
        this.take(messages);
        return false;
      }
      case "message": {
        const m = roomMessage(parsed(event.data));
        if (!m) return false;
        this.lastId = event.id || m.id;
        this.take([m]);
        return false;
      }
      case "reauth":
      case "resync":
        return true;
      default:
        // `read`: the room draws no read receipts, as the app's does not.
        return false;
    }
  }

  private async readOnce(): Promise<void> {
    let r: ApiResult<{ messages: unknown }>;
    try {
      r = await this.doors.read();
    } catch {
      r = { ok: false, status: 0, error: { code: "network" } };
    }
    if (this.stop.signal.aborted) return;
    if (r.ok) this.take(roomMessages(r.data.messages));
    // As a stream's refusal: a 4xx is the conversation's answer and ends the room; no answer or a 5xx says nothing
    // about it, so it is told and the room stays — sending (J5) asks the server on its own.
    else if (r.status >= 400 && r.status < 500) this.end(apiMessage(r.error));
    else this.outage();
  }

  private outage(): void {
    if (this.told) return;
    this.told = true;
    this.notice = apiMessage({ code: "network" } satisfies ApiError);
    this.emit();
  }

  /** The wait before asking again, cut short when the room stops or the tab is shown again (`signal`). */
  private pause(signal: AbortSignal): Promise<void> {
    return this.doors.sleep(retryDelayMs(this.failures++), signal);
  }
}

function parsed(data: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(data);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function newest(messages: readonly RoomMessage[]): RoomMessage | undefined {
  return messages[messages.length - 1];
}

function maxId(a: string, b: string): string {
  return a > b ? a : b;
}

/** `sleep` for a page: a timer, cleared when `signal` lets go. */
export function sleepFor(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}
