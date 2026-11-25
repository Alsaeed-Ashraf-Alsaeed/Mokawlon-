// منصة مقاولون — the two streams: J7 `GET /chats/:id/stream`, K3 `GET /notifications/stream`.
// Batch 42, migration 0274 (the read-mark's notify).
//
// Server-sent events over a hijacked reply. Every event a stream writes is re-read INSIDE the
// caller's own transaction at the moment it is written — `withActor` runs `app_session_assert()`
// first (0221), the row comes through RLS and the open-threads view — so a stream is exactly as
// live as a request: a sign-out, a suspension or a block between two events ends it. It ENDS,
// it does not go quiet: a subscriber whose re-check refuses is unsubscribed and its response
// closed, so a token that comes back cannot resume a stream that should have stopped
// (mokawlon-c8's arm for this batch). And it ends at the token's `exp` with `event: reauth`,
// because a stream is the one place an access token would otherwise outlive its fifteen minutes.
//
// AND THE KEEPALIVE IS A RE-CHECK, not only a ping (Elsaid, 2026-09-23, on c8's measurement):
// with the session revoked and no traffic on the topic, a stream was still open 2.5 s later
// and would have stayed so until its next event or `exp` — fifteen minutes at worst, idle and
// leaking nothing, but open. Every 25 s each stream now runs the same guarded check a wake
// runs (the session, and for a thread its openness) and ends the same way; a revoked account
// is off the wire within one keepalive. One short transaction per open stream per 25 s.
//
// Caddy serves `/api/v1/**/stream` with `flush_interval -1` and no encode (the plan's Caddyfile).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { withActor, isSessionEnded, type Actor, type TxPool } from '../../core/src/actor.ts';
import { messageById, messagesAfter, threadIsOpen, threadWithMessages, type Message } from '../../core/src/chat.ts';
import { notificationById, unreadBadge } from '../../core/src/notifications.ts';
import type { Realtime, Wake } from './realtime.ts';
import { fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { MUTED_QUERY, mutedFrom } from './notification-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

export interface StreamDeps extends AuthRouteDeps {
  realtime?: Realtime;
  /** The keepalive's period; 25 s unless a test shortens it. */
  pingMs?: number;
}

const PING_MS = 25_000;
const REPLAY_MAX = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One open stream: the hijacked response, its timers, and the one way it ends. `check` runs on
 * every keepalive and answers whether the stream may go on; it ENDS the stream itself when it
 * may not (it is the route's guarded runner), so the keepalive and a wake share one exit.
 */
function openStream(req: FastifyRequest, reply: FastifyReply, expiresAt: number, onClose: () => void, check: () => Promise<boolean>, pingMs: number) {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'private, no-store',
    'x-accel-buffering': 'no',
    connection: 'keep-alive',
  });
  res.write('retry: 3000\n\n');
  let ended = false;
  const end = () => { if (ended) return; ended = true; clearInterval(ping); clearTimeout(reauth); onClose(); res.end(); };
  const write = (event: string, data: unknown, id?: string) => {
    if (ended) return;
    res.write(`${id ? `id: ${id}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const ping = setInterval(() => {
    if (ended) return;
    check().then((ok) => { if (ended) return; if (ok) res.write(': ping\n\n'); else end(); }).catch(() => end());
  }, pingMs);
  const reauth = setTimeout(() => { write('reauth', {}); end(); }, Math.max(0, expiresAt * 1000 - Date.now()));
  req.raw.on('close', end);
  return { write, end, get ended() { return ended; } };
}

export function registerStreamRoutes(app: FastifyInstance, deps: StreamDeps): void {
  const { signedIn } = guards(deps);
  const UUID_SCHEMA = { type: 'string', pattern: UUID_PATTERN } as const;

  /** A guard that does the work under the actor, and ENDS the stream on a dead session or a refusal. */
  const guarded = (tx: TxPool, actor: Actor, stream: { end(): void }) =>
    async <T>(work: (t: Parameters<Parameters<typeof withActor>[2]>[0]) => Promise<T>): Promise<T | undefined> => {
      try { return await withActor(tx, actor, work); }
      catch (err) { if (isSessionEnded(err)) { stream.end(); return undefined; } stream.end(); throw err; }
    };

  // J7 — one thread, live. `snapshot` on a fresh connect; `Last-Event-ID` (a message id) replays
  // what came after it, at most 200, and a replay that fills the 200 ends with `resync` and the
  // stream, so the reader asks again from its last; then `message`, `read` and `deal` (0520: the conversation's deal
// or its rating moved; no data, the reader reads the strip) as they happen.
  //
  // SUBSCRIBED FIRST, THEN READ (W14-1, rev11's measurement). Read and then subscribed, a message
  // committed between the two was on neither, and once a later one arrived live it sat below every
  // later `Last-Event-ID`, so no reconnect replayed it: a reader asking again every 5–40 ms lost 42,
  // 46 and 39 of 1,500. Now a wake heard during the read waits behind the first write (the chain's
  // first link), and one for a message that write already carried is not written twice. What this
  // cannot close: two senders at once, the later id committed first — the earlier, committing while
  // no stream is open, is below the reader's last id and replayed by nobody.
  app.get('/api/v1/chats/:id/stream', {
    schema: { params: { type: 'object', required: ['id'], properties: { id: UUID_SCHEMA } } },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    if (!deps.realtime) return fail(reply, 503, 'not_configured');
    const { id } = req.params as { id: string };
    const open = await withActor(r.tx, r.actor, (tx) => threadIsOpen(tx, id));
    if (!open) return fail(reply, 404, 'not_found');
    const last = req.headers['last-event-id'];
    const after = typeof last === 'string' && UUID.test(last) ? last : null;

    let unsubscribe = () => {};
    // The keepalive's check: the session (withActor asserts it) and the thread still open.
    let run: ReturnType<typeof guarded>;
    const stream = openStream(req, reply, r.expiresAt, () => unsubscribe(),
      async () => (await run((tx) => threadIsOpen(tx, id))) === true, deps.pingMs ?? PING_MS);
    run = guarded(r.tx, r.actor, stream);

    // Wakes are serialised per stream, so two arriving together cannot interleave their writes.
    let chain: Promise<unknown> = Promise.resolve();
    const carried = new Set<string>();
    unsubscribe = deps.realtime.subscribe(`conv:${id}`, (wake) => {
      chain = chain.then(async () => {
        if (stream.ended) return;
        if (wake.t === 'resync') { stream.write('resync', {}); return; }
        if (wake.t === 'message' && carried.has(wake.id)) return;
        const out = await run(async (tx) => {
          if (!(await threadIsOpen(tx, id))) return null;
          if (wake.t === 'message') return { kind: 'message' as const, m: await messageById(tx, id, wake.id) };
          // 0520: a deal or its rating moved. No row is read: the event carries nothing but the fact, and the open room reads the strip itself
          // (GET /chats/:id/deal), as this caller, so what it draws is what this caller may read at that moment.
          if (wake.t === 'deal') return { kind: 'deal' as const };
          return { kind: 'read' as const, by: (wake as Wake & { t: 'read' }).by };
        });
        if (out === undefined) return;            // the session ended; the stream is closed
        if (out === null) { stream.end(); return; } // closed by a block since the last event
        if (out.kind === 'message') { if (out.m) stream.write('message', out.m, out.m.id); }
        else if (out.kind === 'deal') stream.write('deal', {});
        else stream.write('read', { by: out.by });
      }).catch(() => stream.end());
    });

    // The first write, read only now that the stream hears the topic. It is the chain's first link:
    // a wake can only arrive from the hub's next event, after this line has run.
    type Initial = { replay: Message[] } | { snapshot: Awaited<ReturnType<typeof threadWithMessages>> };
    const first = (async () => {
      const initial = await run(async (tx): Promise<Initial> => after
        ? { replay: await messagesAfter(tx, id, after, REPLAY_MAX) }
        : { snapshot: await threadWithMessages(tx, id) });
      if (!initial) return;
      if ('replay' in initial) {
        for (const m of initial.replay) { carried.add(m.id); stream.write('message', m, m.id); }
        // Full, it says so: what came after its last is not sent, and the reader asks again from there.
        if (initial.replay.length >= REPLAY_MAX) { stream.write('resync', {}); stream.end(); }
      } else if (initial.snapshot) {
        for (const m of initial.snapshot.messages) carried.add(m.id);
        stream.write('snapshot', initial.snapshot);
      } else stream.end();
    })();
    chain = first.catch(() => {});
    await first;
    return reply;
  });

  // K3 — the inbox, live. `unread` immediately, then `notification` + a fresh `unread` per row; every `unread` less
  // the types the reader muted, as K2's (W-8i). A notification of a muted type is still written: K1 is not
  // filtered either, and the app hides the row itself.
  app.get('/api/v1/notifications/stream', { schema: { querystring: MUTED_QUERY } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const muted = mutedFrom(req.query);
    if (!deps.realtime) return fail(reply, 503, 'not_configured');
    let unsubscribe = () => {};
    let run: ReturnType<typeof guarded>;
    const stream = openStream(req, reply, r.expiresAt, () => unsubscribe(),
      async () => (await run(async () => true)) === true, deps.pingMs ?? PING_MS);
    run = guarded(r.tx, r.actor, stream);
    // Subscribed first and the badge read after, as J7 (W14-1's sibling): read first, a row committed
    // before the subscription was in neither the badge nor a wake, and the badge stayed short until
    // the next row.
    let chain: Promise<unknown> = Promise.resolve();
    unsubscribe = deps.realtime.subscribe(`to:${r.actor.accountId}`, (wake) => {
      chain = chain.then(async () => {
        if (stream.ended) return;
        if (wake.t === 'resync') { const u = await run((tx) => unreadBadge(tx, muted)); if (u) stream.write('unread', u); return; }
        if (wake.t !== 'notification') return;
        const out = await run(async (tx) => ({ n: await notificationById(tx, wake.id), unread: await unreadBadge(tx, muted) }));
        if (!out) return;
        if (out.n) stream.write('notification', out.n, out.n.id);
        stream.write('unread', out.unread);
      }).catch(() => stream.end());
    });
    const first = (async () => {
      const u = await run((tx) => unreadBadge(tx, muted));
      if (u) stream.write('unread', u);
    })();
    chain = first.catch(() => {});
    await first;
    return reply;
  });
}
