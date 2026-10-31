// منصة مقاولون — the browser's door to the API's streams (W-14a): J7, one conversation live
// (`backend/api/src/stream-routes.ts`), read as the app reads it (mobile-app/lib/data/api/sse.dart's parseSse, and
// ApiClient's `events`).
//
// Not the browser's EventSource. An EventSource refused by the server tells its page nothing but "error": not the 404
// of a conversation a block has closed, not the 503 of a server with no stream, not the 401 its token earned — and it
// cannot be asked once more after a refresh, nor be given the Last-Event-ID a fresh one should replay from. So the
// stream is a GET through the door every other request takes (`./client`, `apiRequest`, signed or not at all), whose
// 200 is kept unread and handed back as events, and whose refusal is the API's, by name.
import { apiRequest, type ApiError } from "./client";

/** One server-sent event: its name, its data, and the id it carried ('' for none) — sse.dart's SseEvent. */
export interface SseEvent {
  event: string;
  data: string;
  id: string;
}

/**
 * The events in a stream's text, chunk by chunk, as the EventSource format defines them: a field per line, an event at
 * each blank line, a line beginning with `:` a comment (the keepalive, `: ping`). Several `data:` lines join with a
 * newline; an event with no `event:` field is a `message`; one with no data is dropped, as a browser drops it (the
 * stream's opening `retry: 3000`). A line may end in CR LF, CR or LF — a CR LF split across two chunks is one line end —
 * and a value loses one leading space. `id` is the event's own, as sse.dart keeps it, and one holding a NUL is ignored.
 * An event the stream ended before its blank line is not one.
 *
 * Returns the reader: give it each chunk as it is decoded, and it answers the events that chunk completed.
 */
export function sseParser(): (chunk: string) => SseEvent[] {
  let pending = "";
  // The last chunk ended in a CR: a LF opening the next one is the same line end.
  let afterCR = false;
  let event = "";
  let id = "";
  let data: string[] = [];

  const field = (line: string, out: SseEvent[]) => {
    if (line === "") {
      if (data.length > 0) out.push({ event: event || "message", data: data.join("\n"), id });
      event = "";
      id = "";
      data = [];
      return;
    }
    if (line.startsWith(":")) return;
    const colon = line.indexOf(":");
    const name = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (name === "event") event = value;
    else if (name === "data") data.push(value);
    else if (name === "id") {
      if (!value.includes("\u0000")) id = value;
    }
    // `retry:` and anything unknown: the room keeps its own pace.
  };

  return (chunk) => {
    const out: SseEvent[] = [];
    pending += afterCR && chunk.startsWith("\n") ? chunk.slice(1) : chunk;
    afterCR = false;
    for (;;) {
      const end = /\r\n|\r|\n/.exec(pending);
      if (!end) break;
      field(pending.slice(0, end.index), out);
      pending = pending.slice(end.index + end[0].length);
      if (end[0] === "\r" && pending === "") afterCR = true;
    }
    return out;
  };
}

/** A stream the door opened: its events, and the one way to let it go. */
export interface OpenStream {
  /**
   * The events as they arrive. They END when the server ends the stream — a session, a suspension or a block ended it,
   * the token's `reauth`, or the server went away — and THROW when the connection drops, or, with `idleMs`, when
   * nothing has come for that long; neither says which, and a room asks again to learn it, by name. Breaking out of the
   * loop lets the connection go.
   */
  events: AsyncIterable<SseEvent>;
  /** Lets the connection go at once — a stream with nothing to say sends one byte every twenty-five seconds, and a
   *  room that waited for it to leave would hold the connection that long. The events then end, without throwing. */
  close(): void;
}

export type Opened = ({ ok: true } & OpenStream) | { ok: false; status: number; error: ApiError };

/**
 * GETs the stream at `/api/v1${path}` through the door (`apiRequest`), signed or not at all: a stream is only ever a
 * signed-in visitor's, so a token the API refused is refreshed once and the stream asked once more, and a refresh it
 * refused is the answer — never a guest's request, which could only be refused again (`Asked.signedOnly`). With
 * `lastEventId`, the API replays what came after that message (J7's `Last-Event-ID`, at most 200, and a full replay
 * ends with `resync`), and sends no snapshot.
 *
 * A refusal is the API's, by name: J7's 404 for a conversation that is not the visitor's or that a block has closed,
 * 503 `not_configured` for a server with no stream; `network` when nothing answered (or `signal` let it go first), and
 * `internal` for a 200 that is not an event stream. The refresh is asked as the door asks it, without this stream's
 * headers or its signal: other requests may be waiting on that same refresh, and letting the stream go must not end it.
 *
 * With `idleMs`, a stream that sends no byte for that long is let go and its events throw, as a dropped one's do: a
 * connection that died without closing — a laptop asleep, a network that changed under it — says nothing at all, and
 * a room reading it would wait for ever. J7's keepalive is a byte every twenty-five seconds, so silence past twice that
 * is a connection gone.
 */
export async function openEvents(
  path: string,
  opts: { lastEventId?: string; signal?: AbortSignal; idleMs?: number } = {},
  fetcher: typeof fetch = fetch,
): Promise<Opened> {
  const url = `/api/v1${path}`;
  const stop = new AbortController();
  if (opts.signal?.aborted) stop.abort();
  else opts.signal?.addEventListener("abort", () => stop.abort(), { once: true });

  // The stream's body, kept unread from its own answer; the door is handed an empty one in its place.
  const held: { body: ReadableStream<Uint8Array> | null } = { body: null };
  const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== url) return fetcher(input, init);
    held.body = null;
    const res = await fetcher(input, {
      ...init,
      cache: "no-store",
      signal: stop.signal,
      headers: { Accept: "text/event-stream", ...(opts.lastEventId ? { "Last-Event-ID": opts.lastEventId } : {}) },
    });
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    if (res.status !== 200 || !res.body || !type.startsWith("text/event-stream")) return res;
    held.body = res.body;
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  const r = await apiRequest<unknown>("GET", path, undefined, send, { signedOnly: true });
  if (!r.ok) return r;
  const body = held.body;
  if (!body) return { ok: false, status: r.status, error: { code: "internal" } };
  return { ok: true, events: eventsOf(body, stop.signal, opts.idleMs), close: () => stop.abort() };
}

/** The events of `body`, until it ends, drops, stays silent for `idleMs` or `stopped` lets it go. */
async function* eventsOf(body: ReadableStream<Uint8Array>, stopped: AbortSignal, idleMs?: number): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  // Cancelling the reader answers a read it is waiting on at once, as done: the next byte is not waited for.
  const cancel = () => void reader.cancel().catch(() => {});
  if (stopped.aborted) cancel();
  else stopped.addEventListener("abort", cancel, { once: true });
  // Silence: every chunk read starts the count again, the keepalive's comment among them.
  let silent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watch = () => {
    if (idleMs === undefined) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      silent = true;
      cancel();
    }, idleMs);
  };
  const decoder = new TextDecoder();
  const parse = sseParser();
  try {
    watch();
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (stopped.aborted) return;
        throw silent ? new StreamSilent(idleMs!) : error;
      }
      if (stopped.aborted) return;
      if (silent) throw new StreamSilent(idleMs!);
      if (chunk.done) break;
      watch();
      yield* parse(decoder.decode(chunk.value, { stream: true }));
    }
    yield* parse(decoder.decode());
  } finally {
    clearTimeout(timer);
    stopped.removeEventListener("abort", cancel);
    cancel();
  }
}

/** What a stream's events throw when it said nothing for `idleMs`. */
export class StreamSilent extends Error {
  constructor(idleMs: number) {
    super(`the stream sent nothing for ${idleMs} ms`);
    this.name = "StreamSilent";
  }
}
