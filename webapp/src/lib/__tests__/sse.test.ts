// منصة مقاولون — the stream door (W-14a): the EventSource format read chunk by chunk as the API writes it
// (stream-routes.ts), and J7 opened through the door every request takes — its refresh, its refusals by name, and a
// connection let go at once. Against a fetch that answers the refresh and the stream each from its own script.
import { afterEach, describe, it, expect, vi } from "vitest";
import { StreamSilent, openEvents, sseParser, type SseEvent } from "../api/sse";

/** Every event the parser completes when `text` arrives in `chunks`. */
function parsed(chunks: string[]): SseEvent[] {
  const parse = sseParser();
  return chunks.flatMap((c) => parse(c));
}

// The API's own stream, as openStream writes it: `retry`, a snapshot, a keepalive, a message with its id, a read.
const SNAPSHOT = { thread: { id: "t-1" }, messages: [] };
const MESSAGE = { id: "m-2", senderId: "a-2", mine: false, text: "مرحبا", imageUrl: null, sentAt: "2026-10-31T09:00:00.000Z" };
const WIRE = "retry: 3000\n\n"
  + `event: snapshot\ndata: ${JSON.stringify(SNAPSHOT)}\n\n`
  + ": ping\n\n"
  + `id: m-2\nevent: message\ndata: ${JSON.stringify(MESSAGE)}\n\n`
  + `event: read\ndata: ${JSON.stringify({ by: "a-2" })}\n\n`;
const EVENTS: SseEvent[] = [
  { event: "snapshot", data: JSON.stringify(SNAPSHOT), id: "" },
  { event: "message", data: JSON.stringify(MESSAGE), id: "m-2" },
  { event: "read", data: JSON.stringify({ by: "a-2" }), id: "" },
];

describe("the EventSource format, as the API writes it", () => {
  it("the API's stream: retry and the keepalive are no events; snapshot, message (with its id) and read are", () => {
    expect(parsed([WIRE])).toEqual(EVENTS);
  });

  it("the same events whatever the chunks: split at every point, and one character at a time", () => {
    for (let at = 0; at <= WIRE.length; at++) expect(parsed([WIRE.slice(0, at), WIRE.slice(at)]), `split at ${at}`).toEqual(EVENTS);
    expect(parsed([...WIRE])).toEqual(EVENTS);
  });

  it("CR LF and CR end a line as LF does — a CR LF split across two chunks is one line end, not two", () => {
    for (const eol of ["\r\n", "\r"]) {
      const text = WIRE.replaceAll("\n", eol);
      expect(parsed([text]), JSON.stringify(eol)).toEqual(EVENTS);
      for (let at = 0; at <= text.length; at++) expect(parsed([text.slice(0, at), text.slice(at)]), `${JSON.stringify(eol)} at ${at}`).toEqual(EVENTS);
    }
    // A CR closing one chunk, then a blank line in LF: the CR LF is one end, the next LF the event's blank line.
    expect(parsed(["data: a\r", "\n", "\n"])).toEqual([{ event: "message", data: "a", id: "" }]);
    expect(parsed(["data: a\r", "\r\n"])).toEqual([{ event: "message", data: "a", id: "" }]);
  });

  it("data lines join with a newline; no event field is a message; one leading space goes, and only one", () => {
    expect(parsed(["data: one\ndata:two\ndata:  three\ndata\n\n"])).toEqual([{ event: "message", data: "one\ntwo\n three\n", id: "" }]);
  });

  it("an event with no data is dropped; unknown fields are ignored; an id holding a NUL is not one", () => {
    expect(parsed(["event: snapshot\n\n", "retry: 10\nfoo: bar\ndata: x\n\n"])).toEqual([{ event: "message", data: "x", id: "" }]);
    expect(parsed(["id: a\u0000b\ndata: x\n\n"])).toEqual([{ event: "message", data: "x", id: "" }]);
  });

  it("each event carries its own id, as sse.dart keeps it: the next event without one has none", () => {
    expect(parsed(["id: m-1\ndata: a\n\ndata: b\n\n"])).toEqual([
      { event: "message", data: "a", id: "m-1" },
      { event: "message", data: "b", id: "" },
    ]);
  });

  it("an event the stream ended before its blank line is not one", () => {
    expect(parsed(["event: message\ndata: cut"])).toEqual([]);
    expect(parsed(["event: message\ndata: cut\n"])).toEqual([]);
  });
});

type Answer = [number, unknown] | "throws" | { stream: ReadableStream<Uint8Array>; type?: string };
interface Asked { url: string; init: RequestInit }

/** A fetch whose refreshes take `refreshes` in turn and every other request `requests`, recording what was asked. */
function scripted(requests: Answer[], refreshes: Answer[] = []) {
  const asked: Asked[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    const next = url === "/api/v1/auth/refresh" ? refreshes.shift() : requests.shift();
    if (next === undefined) throw new Error(`nothing scripted for ${url}`);
    if (next === "throws") throw new TypeError("Failed to fetch");
    if (!Array.isArray(next)) {
      return new Response(next.stream, { status: 200, headers: { "Content-Type": next.type ?? "text/event-stream; charset=utf-8" } });
    }
    const [status, body] = next;
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { asked, fetcher };
}

/** A stream the test writes to: `send` text or bytes, `end` it, `drop` it as a lost connection; `cancelled` once let go. */
function wire() {
  const enc = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const state = { cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    start: (c) => { ctl = c; },
    cancel: () => { state.cancelled = true; },
  });
  return {
    stream, state,
    send: (s: string | Uint8Array) => ctl.enqueue(typeof s === "string" ? enc.encode(s) : s),
    end: () => ctl.close(),
    drop: () => ctl.error(new TypeError("network error")),
  };
}

async function all(events: AsyncIterable<SseEvent>): Promise<SseEvent[]> {
  const out: SseEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}

/** Whether `p` settles within `ms`: a read that waits for the next byte does not. */
async function settles(p: Promise<unknown>, ms = 200): Promise<boolean> {
  let done = false;
  void p.then(() => { done = true; }, () => { done = true; });
  await new Promise((r) => setTimeout(r, ms));
  return done;
}

const refused = (code: string, status = 401): Answer => [status, { error: { code } }];
const RENEWED: Answer = [200, { accountId: "a-1" }];
const STREAM = "/api/v1/chats/t-1/stream";
const REFRESH = "/api/v1/auth/refresh";
const headersOf = (a: Asked) => (a.init.headers ?? {}) as Record<string, string>;

describe("J7 through the door (openEvents)", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const signedIn = () => vi.stubGlobal("document", { cookie: "mk_in=1" });

  it("a 200 event stream is its events, the bytes decoded across chunks; GET, same-origin, never from the cache", async () => {
    signedIn();
    const w = wire();
    const f = scripted([{ stream: w.stream }]);
    const opened = await openEvents("/chats/t-1/stream", {}, f.fetcher);
    if (!opened.ok) throw new Error(JSON.stringify(opened));
    const reading = all(opened.events);
    // Split inside a two-byte Arabic letter: the decoder holds the half until the rest arrives.
    const bytes = new TextEncoder().encode(WIRE);
    const inLetter = new TextEncoder().encode(WIRE.slice(0, WIRE.indexOf("مرحبا"))).length + 1;
    w.send(bytes.slice(0, inLetter));
    w.send(bytes.slice(inLetter));
    w.end();
    expect(await reading).toEqual(EVENTS);
    expect(f.asked).toHaveLength(1);
    expect(f.asked[0].url).toBe(STREAM);
    expect(f.asked[0].init.method).toBe("GET");
    expect(f.asked[0].init.credentials).toBe("same-origin");
    expect(f.asked[0].init.cache).toBe("no-store");
    expect(headersOf(f.asked[0])).toEqual({ Accept: "text/event-stream" });
  });

  it("with lastEventId, the stream asks the API to replay after it (Last-Event-ID)", async () => {
    signedIn();
    const w = wire();
    const f = scripted([{ stream: w.stream }]);
    const opened = await openEvents("/chats/t-1/stream", { lastEventId: "m-9" }, f.fetcher);
    expect(opened.ok).toBe(true);
    expect(headersOf(f.asked[0])).toEqual({ Accept: "text/event-stream", "Last-Event-ID": "m-9" });
  });

  it("a refusal is the API's, by name: 404 a closed conversation, 503 no stream, 403 — never a stream", async () => {
    signedIn();
    for (const [status, code] of [[404, "not_found"], [503, "not_configured"], [403, "forbidden"]] as const) {
      const f = scripted([refused(code, status)]);
      expect(await openEvents("/chats/t-1/stream", {}, f.fetcher), code).toEqual({ ok: false, status, error: { code } });
      expect(f.asked.map((a) => a.url)).toEqual([STREAM]);
    }
  });

  it("nothing answered is `network`; a 200 that is not an event stream is `internal`", async () => {
    signedIn();
    expect(await openEvents("/chats/t-1/stream", {}, scripted(["throws"]).fetcher)).toEqual({ ok: false, status: 0, error: { code: "network" } });
    expect(await openEvents("/chats/t-1/stream", {}, scripted([[200, { thread: {} }]]).fetcher))
      .toEqual({ ok: false, status: 200, error: { code: "internal" } });
    const html = wire();
    html.send("<html></html>");
    html.end();
    expect(await openEvents("/chats/t-1/stream", {}, scripted([{ stream: html.stream, type: "text/html" }]).fetcher))
      .toEqual({ ok: false, status: 200, error: { code: "internal" } });
  });

  it("a token the API refused: one refresh, the stream asked once more with the same headers, and its events", async () => {
    signedIn();
    const w = wire();
    const f = scripted([refused("token_expired"), { stream: w.stream }], [RENEWED]);
    const opened = await openEvents("/chats/t-1/stream", { lastEventId: "m-9" }, f.fetcher);
    if (!opened.ok) throw new Error(JSON.stringify(opened));
    expect(f.asked.map((a) => a.url)).toEqual([STREAM, REFRESH, STREAM]);
    expect(headersOf(f.asked[2])).toEqual({ Accept: "text/event-stream", "Last-Event-ID": "m-9" });
    // The refresh is the door's own: none of this stream's headers, and not its signal (the door's lock bounds it).
    expect(headersOf(f.asked[1])).not.toHaveProperty("Last-Event-ID");
    expect(f.asked[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(f.asked[1].init.signal).not.toBe(f.asked[0].init.signal);
    expect(f.asked[2].init.signal).toBe(f.asked[0].init.signal);
    w.send(`event: snapshot\ndata: {}\n\n`);
    w.end();
    expect(await all(opened.events)).toEqual([{ event: "snapshot", data: "{}", id: "" }]);
  });

  it("a refresh the API refused is the answer: never asked again as a guest (signed or not at all)", async () => {
    signedIn();
    const f = scripted([refused("session_revoked"), { stream: wire().stream }], [refused("session_revoked")]);
    expect(await openEvents("/chats/t-1/stream", {}, f.fetcher)).toEqual({ ok: false, status: 401, error: { code: "session_revoked" } });
    expect(f.asked.map((a) => a.url)).toEqual([STREAM, REFRESH]);
  });

  it("with no sign-in mark in the browser, nothing is sent", async () => {
    vi.stubGlobal("document", { cookie: "" });
    const f = scripted([{ stream: wire().stream }]);
    expect(await openEvents("/chats/t-1/stream", {}, f.fetcher)).toEqual({ ok: false, status: 401, error: { code: "unauthenticated" } });
    expect(f.asked).toEqual([]);
  });

  it("the server ending the stream ends the events; a dropped connection throws", async () => {
    signedIn();
    const ended = wire();
    const a = await openEvents("/chats/t-1/stream", {}, scripted([{ stream: ended.stream }]).fetcher);
    if (!a.ok) throw new Error("not opened");
    ended.send("data: one\n\n");
    ended.end();
    expect(await all(a.events)).toEqual([{ event: "message", data: "one", id: "" }]);

    const dropped = wire();
    const b = await openEvents("/chats/t-1/stream", {}, scripted([{ stream: dropped.stream }]).fetcher);
    if (!b.ok) throw new Error("not opened");
    const reading = all(b.events);
    dropped.send("data: one\n\n");
    dropped.drop();
    await expect(reading).rejects.toThrow("network error");
  });

  it("close() lets a quiet stream go at once: the events end without throwing, and the body is cancelled", async () => {
    signedIn();
    const w = wire();
    const opened = await openEvents("/chats/t-1/stream", {}, scripted([{ stream: w.stream }]).fetcher);
    if (!opened.ok) throw new Error("not opened");
    const got: SseEvent[] = [];
    const reading = (async () => { for await (const e of opened.events) got.push(e); })();
    w.send("data: one\n\n");
    expect(await settles(reading)).toBe(false); // waiting on the next byte
    opened.close();
    expect(await settles(reading)).toBe(true);
    await reading;
    expect(got).toEqual([{ event: "message", data: "one", id: "" }]);
    expect(w.state.cancelled).toBe(true);
  });

  it("the caller's signal lets it go the same way; one already aborted is never read", async () => {
    signedIn();
    const w = wire();
    const stop = new AbortController();
    const opened = await openEvents("/chats/t-1/stream", { signal: stop.signal }, scripted([{ stream: w.stream }]).fetcher);
    if (!opened.ok) throw new Error("not opened");
    const reading = all(opened.events);
    stop.abort();
    expect(await reading).toEqual([]);
    expect(w.state.cancelled).toBe(true);
    // The stream's request carries the signal, so a fetch still waiting for its answer is let go too.
    const f = scripted([{ stream: wire().stream }]);
    await openEvents("/chats/t-1/stream", { signal: AbortSignal.abort() }, f.fetcher);
    expect(f.asked[0].init.signal?.aborted).toBe(true);
  });

  it("with idleMs, a stream that sends nothing that long is let go and its events throw, as a dropped one's do", async () => {
    signedIn();
    const w = wire();
    const opened = await openEvents("/chats/t-1/stream", { idleMs: 60 }, scripted([{ stream: w.stream }]).fetcher);
    if (!opened.ok) throw new Error("not opened");
    const reading = all(opened.events);
    await expect(reading).rejects.toBeInstanceOf(StreamSilent);
    expect(w.state.cancelled).toBe(true);
  });

  it("…every byte starts the count again, the keepalive's comment among them, and a stream that talks is never let go", async () => {
    signedIn();
    const w = wire();
    const opened = await openEvents("/chats/t-1/stream", { idleMs: 90 }, scripted([{ stream: w.stream }]).fetcher);
    if (!opened.ok) throw new Error("not opened");
    const reading = all(opened.events);
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 40));
      w.send(i === 3 ? "data: one\n\n" : ": ping\n\n");
    }
    // 240 ms in, past the count twice over, and still read.
    expect(await settles(reading, 40)).toBe(false);
    w.end();
    expect(await reading).toEqual([{ event: "message", data: "one", id: "" }]);
    expect(w.state.cancelled).toBe(false);
  });

  it("breaking out of the loop lets the connection go", async () => {
    signedIn();
    const w = wire();
    const opened = await openEvents("/chats/t-1/stream", {}, scripted([{ stream: w.stream }]).fetcher);
    if (!opened.ok) throw new Error("not opened");
    w.send("data: one\n\ndata: two\n\n");
    for await (const e of opened.events) { expect(e.data).toBe("one"); break; }
    expect(w.state.cancelled).toBe(true);
  });
});
