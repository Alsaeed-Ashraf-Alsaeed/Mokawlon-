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
// Caddy serves `/api/v1/**/stream` with `flush_interval -1` and no encode (the plan's Caddyfile).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { withActor, isSessionEnded, type Actor, type TxPool } from '../../core/src/actor.ts';
import { messageById, messagesAfter, threadIsOpen, threadWithMessages, type Message } from '../../core/src/chat.ts';
import { notificationById, unreadBadge } from '../../core/src/notifications.ts';
import type { Realtime, Wake } from './realtime.ts';
import { fail, guards, type AuthRouteDeps } from './auth-routes.ts';

export interface StreamDeps extends AuthRouteDeps { realtime?: Realtime }

const PING_MS = 25_000;
const REPLAY_MAX = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One open stream: the hijacked response, its timers, and the one way it ends. */
function openStream(req: FastifyRequest, reply: FastifyReply, expiresAt: number, onClose: () => void) {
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
  const ping = setInterval(() => { if (!ended) res.write(': ping\n\n'); }, PING_MS);
  const reauth = setTimeout(() => { write('reauth', {}); end(); }, Math.max(0, expiresAt * 1000 - Date.now()));
  req.raw.on('close', end);
  return { write, end, get ended() { return ended; } };
}

export function registerStreamRoutes(app: FastifyInstance, deps: StreamDeps): void {
  const { signedIn } = guards(deps);
  const UUID_SCHEMA = { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' } as const;

  /** A guard that does the work under the actor, and ENDS the stream on a dead session or a refusal. */
  const guarded = (tx: TxPool, actor: Actor, stream: { end(): void }) =>
    async <T>(work: (t: Parameters<Parameters<typeof withActor>[2]>[0]) => Promise<T>): Promise<T | undefined> => {
      try { return await withActor(tx, actor, work); }
      catch (err) { if (isSessionEnded(err)) { stream.end(); return undefined; } stream.end(); throw err; }
    };

  // J7 — one thread, live. `snapshot` on a fresh connect; `Last-Event-ID` (a message id) replays
  // what came after it, at most 200; then `message` and `read` as they happen.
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
    const stream = openStream(req, reply, r.expiresAt, () => unsubscribe());
    const run = guarded(r.tx, r.actor, stream);
    type Initial = { replay: Message[] } | { snapshot: Awaited<ReturnType<typeof threadWithMessages>> };
    const initial = await run(async (tx): Promise<Initial> => after
      ? { replay: await messagesAfter(tx, id, after, REPLAY_MAX) }
      : { snapshot: await threadWithMessages(tx, id) });
    if (!initial) return reply;
    if ('replay' in initial) for (const m of initial.replay) stream.write('message', m, m.id);
    else if (initial.snapshot) stream.write('snapshot', initial.snapshot);
    else { stream.end(); return reply; }

    // Wakes are serialised per stream, so two arriving together cannot interleave their writes.
    let chain: Promise<unknown> = Promise.resolve();
    unsubscribe = deps.realtime.subscribe(`conv:${id}`, (wake) => {
      chain = chain.then(async () => {
        if (stream.ended) return;
        if (wake.t === 'resync') { stream.write('resync', {}); return; }
        const out = await run(async (tx) => {
          if (!(await threadIsOpen(tx, id))) return null;
          if (wake.t === 'message') return { kind: 'message' as const, m: await messageById(tx, id, wake.id) };
          return { kind: 'read' as const, by: (wake as Wake & { t: 'read' }).by };
        });
        if (out === undefined) return;            // the session ended; the stream is closed
        if (out === null) { stream.end(); return; } // closed by a block since the last event
        if (out.kind === 'message') { if (out.m) stream.write('message', out.m, out.m.id); }
        else stream.write('read', { by: out.by });
      }).catch(() => stream.end());
    });
    return reply;
  });

  // K3 — the inbox, live. `unread` immediately, then `notification` + a fresh `unread` per row.
  app.get('/api/v1/notifications/stream', {}, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    if (!deps.realtime) return fail(reply, 503, 'not_configured');
    let unsubscribe = () => {};
    const stream = openStream(req, reply, r.expiresAt, () => unsubscribe());
    const run = guarded(r.tx, r.actor, stream);
    const first = await run((tx) => unreadBadge(tx));
    if (!first) return reply;
    stream.write('unread', first);
    let chain: Promise<unknown> = Promise.resolve();
    unsubscribe = deps.realtime.subscribe(`to:${r.actor.accountId}`, (wake) => {
      chain = chain.then(async () => {
        if (stream.ended) return;
        if (wake.t === 'resync') { const u = await run((tx) => unreadBadge(tx)); if (u) stream.write('unread', u); return; }
        if (wake.t !== 'notification') return;
        const out = await run(async (tx) => ({ n: await notificationById(tx, wake.id), unread: await unreadBadge(tx) }));
        if (!out) return;
        if (out.n) stream.write('notification', out.n, out.n.id);
        stream.write('unread', out.unread);
      }).catch(() => stream.end());
    });
    return reply;
  });
}
