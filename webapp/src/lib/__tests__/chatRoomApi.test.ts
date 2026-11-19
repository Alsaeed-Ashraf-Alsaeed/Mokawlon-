// منصة مقاولون — one conversation, live, on the new backend (W-14b): the room's window and its stream
// (`components/chat/chatRoomEngine.ts`, `LiveRoom`), and the conversation's requests (`lib/api/chat.ts`).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LiveRoom, OLDER_FAILED, OLDER_RETRY, merged, messageTime, olderEnd, partyName, retryDelayMs, roomMessage, roomMessages, sleepFor,
  type RoomDoors, type RoomMessage, type RoomView,
} from "@/components/chat/chatRoomEngine";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CHAT_STREAM_IDLE_MS, chatPhotoPath, markChatRead, olderChatMessages, openChatStream, readChat, sendChatMessage, sendChatPhoto,
} from "@/lib/api/chat";
import { chatPhotoPath as coreChatPhotoPath } from "../../../../backend/core/src/chat.ts";
import { StreamSilent, type Opened, type SseEvent } from "@/lib/api/sse";

/** A uuidv7-shaped id whose order is `n`'s. */
const id = (n: number) => `0199${String(n).padStart(4, "0")}-0000-7000-8000-000000000000`;
const msg = (n: number, mine = false, text = `رسالة ${n}`): RoomMessage =>
  ({ id: id(n), mine, text, imageUrl: null, sentAt: `2026-10-31T09:${String(n % 60).padStart(2, "0")}:00.000Z` });
const wire = (n: number, mine = false) => ({ ...msg(n, mine), senderId: mine ? "me-account" : "other-account" });
const event = (name: string, data: unknown, eventId = ""): SseEvent =>
  ({ event: name, data: typeof data === "string" ? data : JSON.stringify(data), id: eventId });

describe("the window: one message per id, in the server's order", () => {
  it("names an account the server names with '' «أحد المستخدمين» (ChatApi.someone), and keeps any other name", () => {
    expect(partyName("")).toBe("أحد المستخدمين");
    expect(partyName("   ")).toBe("أحد المستخدمين");
    expect(partyName("مؤسسة فوز")).toBe("مؤسسة فوز");
  });

  it("reads a message from the API's JSON, and nothing else as one", () => {
    expect(roomMessage(wire(1, true))).toEqual(msg(1, true));
    // The sender's account is not kept: the room draws by `mine`.
    expect(Object.keys(roomMessage(wire(1))!).sort()).toEqual(["id", "imageUrl", "mine", "sentAt", "text"]);
    expect(roomMessage({ ...wire(1), imageUrl: "https://files.example/p.webp" })!.imageUrl).toBe("https://files.example/p.webp");
    expect(roomMessage({ ...wire(1), imageUrl: "" })!.imageUrl).toBeNull();
    expect(roomMessage({ ...wire(1), mine: "true" })!.mine).toBe(false);
    for (const bad of [null, "x", 7, [], { sentAt: "2026-10-31T09:00:00Z" }, { id: "", sentAt: "x" }, { id: id(1) }]) {
      expect(roomMessage(bad)).toBeNull();
    }
    expect(roomMessages([wire(1), null, { id: id(2) }, wire(3)]).map((m) => m.id)).toEqual([id(1), id(3)]);
    expect(roomMessages({ items: [] })).toEqual([]);
  });

  it("lays messages in by id, oldest first, one per id, the newer copy kept", () => {
    const window = [msg(2), msg(5)];
    const out = merged(window, [msg(4), { ...msg(5), text: "النسخة الأحدث" }, msg(1), msg(4)]);
    expect(out.map((m) => m.id)).toEqual([id(1), id(2), id(4), id(5)]);
    expect(out[3].text).toBe("النسخة الأحدث");
    expect(window.map((m) => m.id)).toEqual([id(2), id(5)]);
  });

  it("waits three seconds, doubling, at most thirty — ChatApi.backOff", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(retryDelayMs)).toEqual([3000, 6000, 12000, 24000, 30000, 30000, 30000]);
  });

  it("writes a message's time on Riyadh's clock", () => {
    expect(messageTime("2026-10-31T09:05:00.000Z")).toContain("12:05");
    expect(messageTime("not a time")).toBe("");
    // The app's `_time`: two digits each, a 24-hour clock (Riyadh's, as the room is drawn on the server and in the browser).
    expect(readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/chat_room_page.dart"), "utf8")).toMatch(
      /String _time\(DateTime at\) \{\s*final String h = at\.hour\.toString\(\)\.padLeft\(2, '0'\);\s*final String m = at\.minute\.toString\(\)\.padLeft\(2, '0'\);\s*return '\$h:\$m';/);
    expect(messageTime("2026-11-19T11:05:00.000Z")).toBe("14:05");
    expect(messageTime("2026-11-19T21:00:00.000Z")).toBe("00:00");
    expect(messageTime("2026-11-19T06:07:00.000Z")).toBe("09:07");
  });

  it("sleeps until its time, or until it is let go", async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      void sleepFor(3000, new AbortController().signal).then(() => (done = true));
      await vi.advanceTimersByTimeAsync(2999);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toBe(true);
      const stop = new AbortController();
      let early = false;
      void sleepFor(30000, stop.signal).then(() => (early = true));
      stop.abort();
      await vi.advanceTimersByTimeAsync(0);
      expect(early).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** A stream the room opened, fed by the test: events, its end, or a drop. It ends when the room lets it go. */
interface Fed {
  lastEventId: string;
  signal: AbortSignal;
  send(...events: SseEvent[]): void;
  end(): void;
  drop(): void;
  closed: boolean;
}

/** The room's doors, scripted: each `open` takes the next answer — a stream, a refusal or a throw — and an open with
 *  none left waits until the room lets it go. */
function doors(script: Array<"stream" | "throws" | { status: number; code: string }> = []) {
  const opened: Fed[] = [];
  const asked: string[] = [];
  const sleeps: number[] = [];
  // `hold`: the wait between asks lasts until the room lets it go, as a real one of seconds would while the test looks.
  const state = { visible: true, hold: false, read: { ok: true, status: 200, data: { messages: [] as unknown[] } } as Awaited<ReturnType<RoomDoors["read"]>> };
  const wanting: Array<() => void> = [];
  const d: RoomDoors = {
    open: (lastEventId, signal) => {
      asked.push(`open ${lastEventId}`);
      const next = script.shift();
      if (next === "throws") return Promise.reject(new Error("boom"));
      if (next && next !== "stream") return Promise.resolve({ ok: false, status: next.status, error: { code: next.code } });
      if (!next) {
        return new Promise<Opened>((resolve) => {
          const give = () => resolve({ ok: false, status: 0, error: { code: "network" } });
          if (signal.aborted) give();
          else signal.addEventListener("abort", give, { once: true });
          wanting.push(give);
        });
      }
      const queue: Array<SseEvent | "end" | "drop"> = [];
      let wake: (() => void) | null = null;
      const poke = () => { const w = wake; wake = null; w?.(); };
      const fed: Fed = {
        lastEventId, signal, closed: false,
        send: (...events) => { queue.push(...events); poke(); },
        end: () => { queue.push("end"); poke(); },
        drop: () => { queue.push("drop"); poke(); },
      };
      signal.addEventListener("abort", () => { fed.closed = true; poke(); }, { once: true });
      opened.push(fed);
      const events: AsyncIterable<SseEvent> = {
        async *[Symbol.asyncIterator]() {
          try {
            for (;;) {
              while (queue.length === 0 && !fed.closed) await new Promise<void>((r) => (wake = r));
              if (fed.closed) return;
              const x = queue.shift()!;
              if (x === "end") return;
              if (x === "drop") throw new TypeError("network error");
              yield x;
            }
          } finally {
            fed.closed = true;
          }
        },
      };
      return Promise.resolve({ ok: true, events, close: () => { fed.closed = true; poke(); } });
    },
    read: async () => (asked.push("read J3"), state.read),
    markRead: async () => (asked.push("J6"), null),
    visible: () => state.visible,
    sleep: (ms, signal) => {
      sleeps.push(ms);
      if (!state.hold || signal.aborted) return Promise.resolve();
      return new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    },
  };
  return { d, opened, asked, sleeps, state, script };
}

/** Lets the room's promises run. */
async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
}

function room(initial: RoomMessage[], unread: number, h: ReturnType<typeof doors>) {
  const views: RoomView[] = [];
  const r = new LiveRoom(initial, unread, h.d, (v) => views.push(v));
  const last = () => views[views.length - 1] ?? r.view();
  return { r, views, last };
}

describe("the stream: from the newest message the page rendered", () => {
  it("asks J7 from the newest rendered message — a replay, no snapshot — whatever order the page gave them in", async () => {
    const h = doors(["stream"]);
    const { r } = room([msg(3), msg(1), msg(2)], 0, h);
    r.start();
    await settle();
    expect(h.asked).toEqual([`open ${id(3)}`]);
    r.leave();
  });

  it("a room with no message asks for a snapshot, and lays it in", async () => {
    const h = doors(["stream"]);
    const { r, last } = room([], 0, h);
    r.start();
    await settle();
    expect(h.opened[0].lastEventId).toBe("");
    h.opened[0].send(event("snapshot", { thread: { id: "t" }, messages: [wire(1), wire(2, true)] }));
    await settle();
    expect(last().messages.map((m) => m.id)).toEqual([id(1), id(2)]);
    expect(last().messages[1].mine).toBe(true);
    r.leave();
  });

  it("each message joins the window in its place, and the visitor's own is drawn once, whichever copy comes second", async () => {
    const h = doors(["stream"]);
    const { r, last } = room([msg(1), msg(4)], 0, h);
    r.start();
    await settle();
    h.opened[0].send(event("message", wire(3), id(3)));
    await settle();
    expect(last().messages.map((m) => m.id)).toEqual([id(1), id(3), id(4)]);
    r.take([msg(5, true)]); // J5's answer first
    h.opened[0].send(event("message", wire(5, true), id(5))); // then the stream's copy
    await settle();
    expect(last().messages.map((m) => m.id)).toEqual([id(1), id(3), id(4), id(5)]);
    r.leave();
  });

  it("reauth and resync ask again at once, from the last message the stream carried", async () => {
    const h = doors(["stream", "stream", "stream"]);
    const { r } = room([msg(1)], 0, h);
    r.start();
    await settle();
    h.opened[0].send(event("message", wire(2), id(2)), event("reauth", {}));
    await settle();
    expect(h.opened[0].closed).toBe(true);
    expect(h.opened[1].lastEventId).toBe(id(2));
    h.opened[1].send(event("message", wire(3), id(3)), event("resync", {}));
    await settle();
    expect(h.opened[2].lastEventId).toBe(id(3));
    expect(h.sleeps).toEqual([]);
    r.leave();
  });

  it("a snapshot moves the replay point to its newest message", async () => {
    const h = doors(["stream", "stream"]);
    const { r } = room([], 0, h);
    r.start();
    await settle();
    h.opened[0].send(event("snapshot", { messages: [wire(1), wire(7)] }), event("reauth", {}));
    await settle();
    expect(h.opened[1].lastEventId).toBe(id(7));
    r.leave();
  });

  it("an event's id is the replay point; one without an id, its message's", async () => {
    const h = doors(["stream", "stream"]);
    const { r } = room([msg(1)], 0, h);
    r.start();
    await settle();
    h.opened[0].send(event("message", wire(2)), event("reauth", {}));
    await settle();
    expect(h.opened[1].lastEventId).toBe(id(2));
    r.leave();
  });

  it("draws nothing for `read`, an unknown event, or data that is not a message", async () => {
    const h = doors(["stream"]);
    const { r, views } = room([msg(1)], 0, h);
    r.start();
    await settle();
    h.opened[0].send(event("read", { by: "other-account" }), event("unread", { total: 3 }), event("message", "{not json"),
      event("message", { id: id(9) }), event("snapshot", "[]"));
    await settle();
    expect(views.flatMap((v) => v.messages.map((m) => m.id)).filter((x) => x !== id(1))).toEqual([]);
    expect(h.asked).toEqual([`open ${id(1)}`]);
    r.leave();
  });
});

describe("refusals by name, outages told once", () => {
  it("404 ends the room in the app's sentence, and asks nothing more", async () => {
    const h = doors([{ status: 404, code: "not_found" }]);
    const { r, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    expect(last()).toMatchObject({ ended: true, notice: "العنصر غير موجود" });
    expect(h.asked).toEqual([`open ${id(1)}`]);
  });

  it("a sign-in the door could not renew ends the room in its own sentence", async () => {
    const h = doors([{ status: 401, code: "session_revoked" }]);
    const { r, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    expect(last()).toMatchObject({ ended: true, notice: "تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى" });
    expect(h.asked).toHaveLength(1);
  });

  it("a 403 ends the room by its name too", async () => {
    const h = doors([{ status: 403, code: "blocked" }]);
    const { r, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    expect(last()).toMatchObject({ ended: true, notice: "لا يمكن التواصل مع هذا الحساب" });
    expect(h.asked).toHaveLength(1);
  });

  it("any other 5xx is an outage, not an end: a proxy's 502 while the API restarts, a 504, a 503 that is not the API's", async () => {
    const h = doors([
      { status: 502, code: "internal" }, { status: 504, code: "internal" }, { status: 503, code: "internal" }, "stream",
    ]);
    const { r, views, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    expect(h.asked).toHaveLength(4);
    expect(h.sleeps).toEqual([3000, 6000, 12000]);
    expect(views.filter((v) => v.notice === "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت")).toHaveLength(1);
    expect(last()).toMatchObject({ ended: false, notice: null });
    r.leave();
  });

  it("503 not_configured reads J3 once and lays it in, live no more", async () => {
    const h = doors([{ status: 503, code: "not_configured" }]);
    h.state.read = { ok: true, status: 200, data: { messages: [wire(1), wire(2)] } };
    const { r, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    // J3 brought the other party's newest message: it is marked read, as one the stream brought would be.
    expect(h.asked).toEqual([`open ${id(1)}`, "read J3", "J6"]);
    expect(last().messages.map((m) => m.id)).toEqual([id(1), id(2)]);
    expect(last()).toMatchObject({ ended: false, notice: null });
  });

  it("…and a J3 refused then ends the room by its name", async () => {
    const h = doors([{ status: 503, code: "not_configured" }]);
    h.state.read = { ok: false, status: 404, error: { code: "not_found" } };
    const { r, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    expect(last()).toMatchObject({ ended: true, notice: "العنصر غير موجود" });
  });

  it("…but a J3 with no answer, a 5xx or a throw is an outage: told once, and the room stays to send in", async () => {
    const failures: Array<Awaited<ReturnType<RoomDoors["read"]>> | "throws"> = [
      { ok: false, status: 0, error: { code: "network" } },
      { ok: false, status: 502, error: { code: "internal" } },
      "throws",
    ];
    for (const failure of failures) {
      const h = doors([{ status: 503, code: "not_configured" }]);
      if (failure === "throws") h.d.read = () => Promise.reject(new Error("boom"));
      else h.state.read = failure;
      const { r, views, last } = room([msg(1)], 0, h);
      r.start();
      await settle();
      expect(views.filter((v) => v.notice === "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت")).toHaveLength(1);
      expect(last()).toMatchObject({ ended: false, notice: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
      expect(last().messages.map((m) => m.id)).toEqual([id(1)]);
    }
  });

  it("no answer is told once, asked again after 3, 6, 12 s; an open stream takes the sentence away and starts the wait again", async () => {
    const h = doors([{ status: 0, code: "network" }, "throws", { status: 0, code: "network" }, "stream"]);
    const { r, views, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    expect(h.sleeps).toEqual([3000, 6000, 12000]);
    expect(h.asked).toHaveLength(4);
    const told = views.filter((v) => v.notice === "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت");
    expect(told).toHaveLength(1);
    expect(last()).toMatchObject({ notice: null, ended: false });
    h.opened[0].end();
    await settle();
    expect(h.sleeps).toEqual([3000, 6000, 12000, 3000]);
    r.leave();
  });

  it("a stream that drops is told; one the server ends is not, and both are asked again after the wait", async () => {
    const h = doors(["stream", "stream", "stream"]);
    const { r, views, last } = room([msg(1)], 0, h);
    const told = () => views.filter((v) => v.notice === "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت").length;
    r.start();
    await settle();
    h.opened[0].end();
    await settle();
    expect(told()).toBe(0);
    expect(h.sleeps).toEqual([3000]);
    expect(h.asked).toHaveLength(2);
    h.opened[1].drop();
    await settle();
    expect(told()).toBe(1);
    expect(h.sleeps).toEqual([3000, 3000]);
    expect(h.asked).toHaveLength(3);
    // The third stream opened: the sentence went with the outage.
    expect(last().notice).toBeNull();
    r.leave();
  });
});

// The app's room asks J7 again the moment the app comes back (ChatNudge.appBack, dc08df2c): after a while hidden a stream
// can be quietly gone (a laptop that slept), and the room would hear nothing until CHAT_STREAM_IDLE_MS of silence.
describe("back on the tab (`again`): the stream is asked again at once, from its last message", () => {
  const OUTAGE = "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت";

  it("an open stream is let go first, then J7 is asked from the last message it carried: never two, no outage, no wait", async () => {
    const h = doors(["stream", "stream"]);
    const { r, views } = room([msg(1)], 0, h);
    r.start();
    await settle();
    h.opened[0].send(event("message", wire(2), id(2)));
    await settle();
    r.again();
    await settle();
    expect(h.opened[0].closed).toBe(true);
    // (J6 between them: the other party's message, read while the tab is shown.)
    expect(h.asked.filter((a) => a.startsWith("open"))).toEqual([`open ${id(1)}`, `open ${id(2)}`]);
    expect(h.opened[1].closed).toBe(false);
    expect(h.sleeps).toEqual([]);
    expect(views.some((v) => v.notice === OUTAGE)).toBe(false);
    // And the new stream is the room's: what it carries is drawn.
    h.opened[1].send(event("message", wire(3), id(3)));
    await settle();
    expect(r.view().messages.map((m) => m.id)).toEqual([id(1), id(2), id(3)]);
    // The return is spent once: when the new stream drops, it is an outage again, told and waited.
    h.opened[1].drop();
    await settle();
    expect(views.some((v) => v.notice === OUTAGE)).toBe(true);
    expect(h.sleeps).toEqual([3000]);
    r.leave();
  });

  it("while J7 is being asked, that ask is let go and J7 asked once more, nothing told", async () => {
    const h = doors([]);
    const { r, views } = room([msg(1)], 0, h);
    r.start();
    await settle();
    h.script.push("stream");
    r.again();
    await settle();
    expect(h.asked).toEqual([`open ${id(1)}`, `open ${id(1)}`]);
    expect(h.sleeps).toEqual([]);
    expect(views.some((v) => v.notice === OUTAGE)).toBe(false);
    r.leave();
  });

  it("while waiting to ask again after an outage, it asks at once; the open stream then takes the sentence away", async () => {
    const h = doors(["throws", "stream"]);
    h.state.hold = true;
    const { r, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    expect(h.sleeps).toEqual([3000]);
    expect(h.asked).toHaveLength(1);
    expect(last().notice).toBe(OUTAGE);
    r.again();
    await settle();
    expect(h.asked).toEqual([`open ${id(1)}`, `open ${id(1)}`]);
    expect(last().notice).toBeNull();
    r.leave();
  });

  it("nothing is asked again of a room that was left, or ended", async () => {
    const left = doors(["stream", "stream"]);
    const one = room([msg(1)], 0, left);
    one.r.start();
    await settle();
    one.r.leave();
    one.r.again();
    await settle();
    expect(left.asked).toEqual([`open ${id(1)}`]);
    const ended = doors(["stream", "stream"]);
    const two = room([msg(1)], 0, ended);
    two.r.start();
    await settle();
    two.r.end("انتهت");
    two.r.again();
    await settle();
    expect(ended.asked).toEqual([`open ${id(1)}`]);
    expect(two.r.view()).toMatchObject({ ended: true, notice: "انتهت" });
  });
});

describe("letting go", () => {
  it("leaving while the stream is open lets it go, and nothing more is asked", async () => {
    const h = doors(["stream"]);
    const { r } = room([msg(1)], 0, h);
    r.start();
    await settle();
    r.leave();
    await settle();
    expect(h.opened[0].closed).toBe(true);
    expect(h.opened[0].signal.aborted).toBe(true);
    expect(h.asked).toHaveLength(1);
  });

  it("a stream that opens after the room was left is closed at once", async () => {
    let resolve!: (o: Opened) => void;
    const closed = vi.fn();
    const h = doors();
    h.d.open = () => new Promise<Opened>((r) => (resolve = r));
    const { r } = room([msg(1)], 0, h);
    r.start();
    await settle();
    r.leave();
    resolve({ ok: true, events: { async *[Symbol.asyncIterator]() {} }, close: closed });
    await settle();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("end(sentence) ends the room, lets the stream go, and draws the sentence", async () => {
    const h = doors(["stream"]);
    const { r, last } = room([msg(1)], 0, h);
    r.start();
    await settle();
    r.end("لا يمكن التواصل مع هذا الحساب");
    await settle();
    expect(last()).toMatchObject({ ended: true, notice: "لا يمكن التواصل مع هذا الحساب" });
    expect(h.opened[0].closed).toBe(true);
    expect(h.asked).toHaveLength(1);
  });
});

describe("the read mark (J6)", () => {
  const marks = (h: ReturnType<typeof doors>) => h.asked.filter((a) => a === "J6").length;

  it("on opening only when the visitor had unread messages", async () => {
    for (const [unread, want] of [[0, 0], [2, 1]] as const) {
      const h = doors(["stream"]);
      const { r } = room([msg(1)], unread, h);
      r.start();
      await settle();
      expect(marks(h), `unread ${unread}`).toBe(want);
      r.leave();
    }
  });

  it("on each new message from the other party, never on the visitor's own or an older page", async () => {
    const h = doors(["stream"]);
    const { r } = room([msg(2)], 0, h);
    r.start();
    await settle();
    h.opened[0].send(event("message", wire(3), id(3)));
    await settle();
    expect(marks(h)).toBe(1);
    h.opened[0].send(event("message", wire(3), id(3))); // the same one again
    r.take([msg(4, true)]);
    r.take([msg(1)]);
    await settle();
    expect(marks(h)).toBe(1);
    h.opened[0].send(event("message", wire(5), id(5)));
    await settle();
    expect(marks(h)).toBe(2);
    r.leave();
  });

  it("one that arrives while the tab is hidden is marked when it is shown, once", async () => {
    const h = doors(["stream"]);
    h.state.visible = false;
    const { r } = room([msg(1)], 3, h);
    r.start();
    await settle();
    h.opened[0].send(event("message", wire(2), id(2)));
    await settle();
    expect(marks(h)).toBe(0);
    r.seen(); // still hidden
    expect(marks(h)).toBe(0);
    h.state.visible = true;
    r.seen();
    r.seen();
    await settle();
    expect(marks(h)).toBe(1);
    r.leave();
  });

  it("nothing is marked once the room was left", async () => {
    const h = doors(["stream"]);
    h.state.visible = false;
    const { r } = room([msg(1)], 3, h);
    r.start();
    r.leave();
    h.state.visible = true;
    r.seen();
    await settle();
    expect(marks(h)).toBe(0);
  });
});

describe("the conversation's requests (lib/api/chat.ts)", () => {
  const T = id(42);
  let sent: Array<{ url: string; init?: RequestInit }>;
  beforeEach(() => {
    sent = [];
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), init });
      return new Response(JSON.stringify({ messages: [], items: [], nextCursor: null, id: id(43), sentAt: "x" }),
        { status: 200, headers: { "Content-Type": "application/json" } });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("J3 and J4 are GETs past the browser's cache; J5 and J6 POSTs; each to its route", async () => {
    await readChat(T);
    await olderChatMessages(T, id(7));
    await sendChatMessage(T, "مرحبا");
    await markChatRead(T);
    expect(sent.map((s) => `${s.init?.method} ${s.url}`)).toEqual([
      `GET /api/v1/chats/${T}`,
      `GET /api/v1/chats/${T}/messages?before=${id(7)}`,
      `POST /api/v1/chats/${T}/messages`,
      `POST /api/v1/chats/${T}/read`,
    ]);
    expect(sent.map((s) => s.init?.cache)).toEqual(["no-store", "no-store", undefined, undefined]);
    expect(JSON.parse(String(sent[2].init?.body))).toEqual({ text: "مرحبا" });
  });

  it("J5 with a photograph (CHAT-PHOTOS, 0364): the upload id alone, or with the words; the photo read at core's own address", async () => {
    await sendChatPhoto(T, id(5), "");
    await sendChatPhoto(T, id(6), "المطبخ");
    expect(sent.map((s) => `${s.init?.method} ${s.url}`)).toEqual([`POST /api/v1/chats/${T}/messages`, `POST /api/v1/chats/${T}/messages`]);
    // A photo alone omits `text`: J5's `text` is 1–4000 when it is there.
    expect(sent.map((s) => JSON.parse(String(s.init?.body)))).toEqual([{ uploadId: id(5) }, { text: "المطبخ", uploadId: id(6) }]);
    // The address the room draws a photo just sent at is the one J3 and J7 answer for it afterwards.
    expect(chatPhotoPath(T, id(9))).toBe(coreChatPhotoPath(T, id(9)));
  });

  it("the room draws an API photo as an <img> on this origin, never through the image optimizer, and offers the picker", () => {
    const room = readFileSync(join(__dirname, "..", "..", "components/chat/ChatRoomApi.tsx"), "utf8");
    // The optimizer fetches from the server with no visitor, and the photo answers only a party.
    // Only THIS message's own address is drawn raw; anything else, a migrated picture's string included, through the
    // allowlist (REVIEW-CP, finding 1).
    expect(room).toMatch(/if \(url !== chatPhotoPath\(chatId, messageId\)\) \{\s+return <Image src=\{safeImageUrl\(url\)\}/);
    expect(room).not.toContain('startsWith("/api/v1/")');
    expect(room).toContain('<img src={src} alt="صورة مرسلة" loading="lazy" onError={retry}');
    expect(room).toContain("{m.imageUrl && <MessagePhoto url={m.imageUrl} chatId={chatId} messageId={m.id} />}");
    // Words typed while the picture went up are kept (finding 4): the box empties at «إرسال» and a failed send puts the
    // words back only into an empty box (chatPhotoWaits.test.ts runs it); no GIF is offered (finding 6).
    expect(room).toContain("setText((now) => (now.trim() ? now : body));");
    expect(room).toContain('const CHAT_PHOTO_TYPES = "image/jpeg,image/png,image/webp";');
    expect(room).toContain("const up = await uploadChatPhoto({ contentType: photo.contentType, full: photo.full });");
    expect(room).toContain("const r = await sendChatPhoto(chatId, up.data.id, body);");
    expect(room).toMatch(/type="file"\s+accept=\{CHAT_PHOTO_TYPES\}\s+className="sr-only"/);
  });

  it("nothing is sent once the browser no longer holds the sign-in", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const answers = [await readChat(T), await olderChatMessages(T, id(7)), await sendChatMessage(T, "x"), await markChatRead(T)];
    expect(sent).toEqual([]);
    expect(answers.map((a) => (a.ok ? "ok" : a.error.code))).toEqual(Array(4).fill("unauthenticated"));
  });

  it("a stream silent past twice J7's keepalive is let go: the count is read from the API's own", () => {
    const routes = readFileSync(join(__dirname, "..", "..", "..", "..", "backend/api/src/stream-routes.ts"), "utf8");
    const ping = /const PING_MS = ([\d_]+);/.exec(routes);
    expect(ping, "stream-routes.ts names PING_MS").not.toBeNull();
    const pingMs = Number(ping![1].replace(/_/g, ""));
    expect(pingMs).toBeGreaterThan(0);
    expect(CHAT_STREAM_IDLE_MS).toBeGreaterThan(2 * pingMs);
  });

  it("the conversation's stream is let go after CHAT_STREAM_IDLE_MS of silence, and not before", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      vi.stubGlobal("fetch", async () => new Response(new ReadableStream<Uint8Array>(), { status: 200, headers: { "Content-Type": "text/event-stream" } }));
      const opened = await openChatStream(T, "", new AbortController().signal);
      if (!opened.ok) throw new Error("not opened");
      let thrown: unknown = null;
      const reading = (async () => { try { for await (const e of opened.events) void e; } catch (error) { thrown = error; } })();
      await vi.advanceTimersByTimeAsync(CHAT_STREAM_IDLE_MS - 1);
      expect(thrown).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      await reading;
      expect(thrown).toBeInstanceOf(StreamSilent);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the stream is asked from its last event, and with no Last-Event-ID for a snapshot", async () => {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), init });
      return new Response("retry: 3000\n\n", { status: 200, headers: { "Content-Type": "text/event-stream" } });
    });
    const stop = new AbortController();
    const a = await openChatStream(T, id(9), stop.signal);
    const b = await openChatStream(T, "", stop.signal);
    expect(a.ok && b.ok).toBe(true);
    expect(sent.map((s) => s.url)).toEqual([`/api/v1/chats/${T}/stream`, `/api/v1/chats/${T}/stream`]);
    expect(sent[0].init?.headers).toEqual({ Accept: "text/event-stream", "Last-Event-ID": id(9) });
    expect(sent[1].init?.headers).toEqual({ Accept: "text/event-stream" });
    stop.abort();
  });
});

describe("the oldest end (J4's older pages; chat_room_page.dart's ListEndFooter)", () => {
  const ROOT = join(__dirname, "../../../..");
  const roomDart = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/chat_room_page.dart"), "utf8");
  const footDart = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/list_footer.dart"), "utf8");
  const site = readFileSync(join(__dirname, "..", "..", "components/chat/ChatRoomApi.tsx"), "utf8");

  it("an older page that failed is said at the oldest end, in the app's words, with its retry", () => {
    expect(roomDart).toContain(`error: '${OLDER_FAILED}',\n            onRetry: _cubit.loadOlder,`);
    expect(footDart).toMatch(new RegExp(`if \\(onRetry != null\\)\\s+TextButton\\(\\s+onPressed: onRetry,\\s+child: Text\\(\\s+'${OLDER_RETRY}'`));
  });

  it("olderEnd: nothing at the start or in an empty room; «رسائل أقدم»; a wait while a page is out; the failure until one comes", () => {
    const at = (o: Partial<Parameters<typeof olderEnd>[0]>) => olderEnd({ more: true, empty: false, busy: false, failed: false, ...o });
    expect(at({})).toBe("more");
    expect(at({ more: false })).toBe("none");
    expect(at({ more: false, failed: true })).toBe("none");
    expect(at({ empty: true, failed: true })).toBe("none");
    expect(at({ busy: true })).toBe("busy");
    expect(at({ busy: true, failed: true })).toBe("busy");
    expect(at({ failed: true })).toBe("failed");
  });

  it("the room keeps the failure until a page comes, and draws it with «إعادة المحاولة» asking the same page again", () => {
    // The failure is said once in the toast too, as the app's `_say` says the cubit's error (a SnackBar), and the end keeps its line.
    expect(site).toMatch(/if \(!r\.ok\) \{\s+setOlderFailed\(true\);\s+sayFailed\(apiMessage\(r\.error\)\);\s+return;\s+\}\s+setOlderFailed\(false\);/);
    expect(site).toContain('const sayFailed = (sentence: string) => toast(sentence, { tone: "error", duration: STEP_SAID_MS });');
    expect(site).toContain("olderEnd({ more: older, empty: view.messages.length === 0, busy: olderBusy, failed: olderFailed })");
    expect(site).toMatch(/<p className="text-\[13px\] text-red-700">\{OLDER_FAILED\}<\/p>\s+<button type="button" onClick=\{loadOlder\}[^>]*>\s+\{OLDER_RETRY\}/);
  });
});
