// منصة مقاولون — the realtime hub: ONE `LISTEN realtime` connection per process, fanned out
// in memory to whoever is streaming (J7, K3). Batch 42.
//
// The database publishes `{t, conv|to, id}` — ids only, under 8 KB by construction — from
// `message_send` (0273), `trg_notifications_emit` (0160), `conversation_mark_read` (0274) and, as
// `{t:'deal', conv}`, the triggers on a deal and its rating (`deal_chat_wake`, 0520), each delivered
// by Postgres ON COMMIT and never for a rolled-back transaction (0259's pin).
// The hub does not trust a payload for anything but WHICH topic woke: every subscriber
// re-reads the row inside its own actor's transaction, so what reaches a stream is what that
// caller could read at that moment, and nothing else.
//
// WHY ONE CONNECTION AND NOT ONE PER STREAM. A subscriber holding a pool client for the life of
// an SSE response is a pool slot per open phone screen; twenty slots is the whole pool. The
// listener is a dedicated `pg.Client` — LISTEN needs no table privilege, and pgbouncer's
// transaction mode cannot carry it, so it takes `DATABASE_DIRECT_URL` when there is one.
//
// THE CHANNELS `pg.Client` EMITS, each heard: `notification` (the payload), `error` (a lost
// backend — unheard it ends the process, `connection.ts` has the measurement), `end`. A lost
// connection is reopened with a backoff (1 s doubling to 30 s) and every subscriber is told
// `resync`, because events between the loss and the LISTEN are gone: a stream that resyncs
// re-reads its state rather than believing it saw everything.
import pg from 'pg';

export type Wake = { t: 'message'; conv: string; id: string } | { t: 'read'; conv: string; by: string } | { t: 'deal'; conv: string } | { t: 'notification'; to: string; id: string };
export type Subscriber = (wake: Wake | { t: 'resync' }) => void;

export interface Realtime {
  /** Hear wakes for one topic (`conv:<id>` or `to:<accountId>`); returns the unsubscribe. */
  subscribe(topic: string, sub: Subscriber): () => void;
  /** How many streams are open, for `/health` and for the tests. */
  size(): number;
  close(): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The topic a payload wakes, or null for one this hub does not understand (dropped, never trusted). */
export function topicOf(payload: string): { topic: string; wake: Wake } | null {
  let p: Record<string, unknown>;
  try { p = JSON.parse(payload); } catch { return null; }
  if (typeof p !== 'object' || p === null) return null;
  const s = (k: string) => (typeof p[k] === 'string' && UUID.test(p[k] as string) ? (p[k] as string) : null);
  if (p.t === 'message' && s('conv') && s('id')) return { topic: `conv:${s('conv')}`, wake: { t: 'message', conv: s('conv')!, id: s('id')! } };
  if (p.t === 'read' && s('conv') && s('by')) return { topic: `conv:${s('conv')}`, wake: { t: 'read', conv: s('conv')!, by: s('by')! } };
  // 0520: a deal moved (proposed, answered, withdrawn, voided, rated): the conversation it is shown in is told, and the open room reads its strip.
  if (p.t === 'deal' && s('conv')) return { topic: `conv:${s('conv')}`, wake: { t: 'deal', conv: s('conv')! } };
  if (p.t === 'notification' && s('to') && s('id')) return { topic: `to:${s('to')}`, wake: { t: 'notification', to: s('to')!, id: s('id')! } };
  return null;
}

/**
 * Opens the listener. `onFailure(reason)` hears a lost connection (already scrubbed of the
 * URL by the caller's boundary — this file never prints the error). Resolves once the first
 * LISTEN is in place, so a server that starts is one that is hearing.
 */
export async function openRealtime(url: string, onFailure: (reason: string) => void): Promise<Realtime> {
  const subs = new Map<string, Set<Subscriber>>();
  let client: pg.Client | null = null;
  let closed = false;
  let backoff = 1000;

  const broadcast = (topic: string | null, wake: Wake | { t: 'resync' }) => {
    const targets = topic === null ? [...subs.values()] : [subs.get(topic) ?? new Set<Subscriber>()];
    for (const set of targets) for (const sub of set) { try { sub(wake); } catch { /* a subscriber's failure is its own */ } }
  };

  const connect = async (): Promise<void> => {
    const c = new pg.Client({ connectionString: url });
    c.on('notification', (n) => { if (n.channel !== 'realtime' || !n.payload) return; const w = topicOf(n.payload); if (w) broadcast(w.topic, w.wake); });
    const lost = (why: string) => {
      if (client !== c) return; client = null;
      c.end().catch(() => {});
      if (closed) return;
      onFailure(`the realtime listener was lost (${why}); reconnecting`);
      setTimeout(() => { reconnect(); }, backoff);
      backoff = Math.min(backoff * 2, 30_000);
    };
    c.on('error', (e: Error & { code?: string }) => lost(e?.code ?? 'error'));
    c.on('end', () => lost('end'));
    await c.connect();
    await c.query('LISTEN realtime');
    client = c; backoff = 1000;
  };
  const reconnect = async (): Promise<void> => {
    if (closed) return;
    try { await connect(); broadcast(null, { t: 'resync' }); }
    catch (e) { onFailure(`the realtime listener could not reconnect (${(e as { code?: string })?.code ?? 'error'})`); setTimeout(() => { reconnect(); }, backoff); backoff = Math.min(backoff * 2, 30_000); }
  };
  await connect();

  return {
    subscribe(topic, sub) {
      let set = subs.get(topic);
      if (!set) { set = new Set(); subs.set(topic, set); }
      set.add(sub);
      return () => { const s = subs.get(topic); if (!s) return; s.delete(sub); if (s.size === 0) subs.delete(topic); };
    },
    size() { let n = 0; for (const s of subs.values()) n += s.size; return n; },
    async close() { closed = true; const c = client; client = null; subs.clear(); if (c) await c.end().catch(() => {}); },
  };
}
