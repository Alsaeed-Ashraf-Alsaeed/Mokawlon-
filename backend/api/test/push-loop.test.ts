// منصة مقاولون — the pushes' own clock (owner, 10 Nov: closed-app notifications "like normal ones"; and a new project told to
// every contractor). Without a database: a stand-in queue that answers the worker's own statements.
//
// What this pins is the LOOP — claim again at once while a claim comes back full, the per-recipient cap held across passes,
// rest when drained, survive a failing claim. What one event becomes (the block, the live-recipient rule, the meter, the dead
// device) is push-delivery.db.test.ts's, against the real functions.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startPushLoop } from '../src/worker.ts';
import type { PushMessage, PushSender, PushTarget } from '../src/push-sender.ts';

async function until(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 20_000; i++) {
    if (done()) return;
    await new Promise<void>((r) => setImmediate(r));
  }
  assert.fail(`never: ${what}`);
}

/** `events` pending notices; `recipientOf` says who each is for. Claims are disjoint and leave the queue, as SKIP LOCKED does. */
function queue(events: number, recipientOf: (n: number) => string, opts: { failFirstClaim?: boolean; offerOf?: (n: number) => string | null } = {}) {
  const pending = Array.from({ length: events }, (_, n) => ({ id: `ev-${n}`, aggregate_id: `n-${n}` }));
  const c = { claims: 0, acked: [] as string[], failed: [] as string[] };
  let failedOnce = false;
  const db = {
    async query(sql: string) {
      if (sql.includes('outbox_claim_kinds')) {
        c.claims++;
        if (opts.failFirstClaim && !failedOnce) { failedOnce = true; throw new Error('connection terminated'); }
        const limit = Number(/,\s*(\d+)\)/.exec(sql)![1]);
        return { rows: pending.splice(0, limit).map((e) => ({ ...e, event_type: 'notification.created', created_at: new Date().toISOString(), attempts: 1 })) };
      }
      const job = /push_job\('([^']+)'\)/.exec(sql);
      if (job) {
        const n = Number(job[1]!.slice(2));
        return { rows: [{ recipient: recipientOf(n), actor: null, by_system: true, token: `tok-${n}`, platform: 'android', title: 't', body: 'b', target_type: 'request', target_id: `r-${n}`, opens: null, application_id: opts.offerOf?.(n) ?? null }] };
      }
      if (sql.includes('push_quota_take')) return { rows: [{ ok: true }] };
      const ack = /outbox_ack\('([^']+)'\)/.exec(sql);
      if (ack) { c.acked.push(ack[1]!); return { rows: [] }; }
      const fail = /outbox_fail\('([^']+)'/.exec(sql);
      if (fail) { c.failed.push(fail[1]!); return { rows: [] }; }
      return { rows: [] };
    },
  };
  return { db, c };
}

/** Starts the loop and ALWAYS stops it: a failed assertion must not leave a timer holding the whole process open. */
async function running(db: Parameters<typeof startPushLoop>[0], sender: PushSender, report: (l: string) => void, o: Parameters<typeof startPushLoop>[3], body: () => Promise<void>): Promise<void> {
  const stop = startPushLoop(db, sender, report, o);
  try { await body(); } finally { stop(); }
}

function recorder() {
  const sent: { targets: PushTarget[]; message: PushMessage }[] = [];
  const sender: PushSender = { name: 'fake', async send(targets, message) { sent.push({ targets: [...targets], message }); return targets.map((t) => ({ token: t.token, ok: true as const })); } };
  return { sender, sent };
}

describe('the push loop', () => {
  test('a backlog is drained in ONE tick, pass after pass, not one batch per interval', async () => {
    const { db, c } = queue(230, (n) => `acct-${n}`);
    const { sender, sent } = recorder();
    const lines: string[] = [];
    await running(db, sender, (l) => lines.push(l), { everyMs: 60_000, lanes: 2, batch: 50 }, async () => {
      await until(() => c.acked.length === 230, 'every event acknowledged');
      assert.equal(sent.length, 230, 'every contractor\'s notice went out');
      assert.equal(new Set(c.acked).size, 230, 'no event acknowledged twice');
      await until(() => lines.length > 0, 'a report');
      assert.match(lines.join('\n'), /worker: pushes .*sent=230/);
    });
  });

  test('the per-recipient cap holds ACROSS passes: ten notices to one person are three buzzes, not three per pass', async () => {
    const { db, c } = queue(10, () => 'acct-the-same');
    const { sender, sent } = recorder();
    await running(db, sender, () => {}, { everyMs: 60_000, lanes: 1, batch: 2 }, async () => {
      await until(() => c.acked.length === 10, 'every event finished');
      assert.equal(sent.length, 3, 'three buzzes in all');
      assert.equal(c.acked.length, 10, 'the other seven acknowledged unsent: the inbox keeps them');
    });
  });

  test('the offer a notice names reaches the sender as `applicationId`, and a notice that names none sends null (0537)', async () => {
    const { db, c } = queue(3, (n) => `acct-${n}`, { offerOf: (n) => (n === 1 ? '0197c2a0-0000-7000-8000-0000000000cc' : null) });
    const { sender, sent } = recorder();
    await running(db, sender, () => {}, { everyMs: 60_000, lanes: 1, batch: 50 }, async () => {
      await until(() => c.acked.length === 3, 'every event finished');
      const byToken = new Map(sent.map((s) => [s.targets[0]!.token, s.message.applicationId]));
      assert.deepEqual([byToken.get('tok-0'), byToken.get('tok-1'), byToken.get('tok-2')], [null, '0197c2a0-0000-7000-8000-0000000000cc', null]);
    });
  });

  test('a drained queue costs one claim per lane and then rests until the next interval', async () => {
    const { db, c } = queue(0, () => 'a');
    const { sender } = recorder();
    await running(db, sender, () => {}, { everyMs: 60_000, lanes: 3, batch: 50 }, async () => {
      await until(() => c.claims >= 3, 'the first pass');
      for (let i = 0; i < 50; i++) await new Promise<void>((r) => setImmediate(r));
      assert.equal(c.claims, 3, 'one pass of three lanes, and no second while it rests');
    });
  });

  test('a claim that fails does not end the loop: the next tick delivers what was waiting', async () => {
    const { db, c } = queue(5, (n) => `acct-${n}`, { failFirstClaim: true });
    const { sender, sent } = recorder();
    await running(db, sender, () => {}, { everyMs: 5, lanes: 1, batch: 50 }, async () => {
      await until(() => c.acked.length === 5, 'the waiting notices delivered after the failed claim');
      assert.equal(sent.length, 5);
    });
  });

  test('stopping WHILE a tick is in flight ends it too: the tick that finishes after the stop schedules nothing more', async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    let claims = 0, holding = false;
    const db = {
      async query(sql: string) {
        if (sql.includes('outbox_claim_kinds')) { claims++; if (!holding) { holding = true; await held; } }
        return { rows: [] as Record<string, unknown>[] };
      },
    };
    const { sender } = recorder();
    const stop = startPushLoop(db, sender, () => {}, { everyMs: 5, lanes: 1, batch: 10 });
    try {
      await until(() => holding, 'the first tick is waiting on its claim');
      stop();      // the timer is not set yet: only the flag can end this loop
      release();   // the tick finishes AFTER the stop
      await new Promise<void>((r) => setTimeout(r, 40));
      const settled = claims;
      await new Promise<void>((r) => setTimeout(r, 80));
      assert.equal(claims, settled, 'a stopped loop claims nothing more, even when its last tick ended after the stop');
    } finally { stop(); release(); }
  });

  test('stopping ends the schedule: no claim is made after the stop function returns', async () => {
    const { db, c } = queue(0, () => 'a');
    const { sender } = recorder();
    const stop = startPushLoop(db, sender, () => {}, { everyMs: 5, lanes: 1, batch: 10 });
    await until(() => c.claims >= 2, 'it was running');
    stop();
    await new Promise<void>((r) => setTimeout(r, 30));
    const after = c.claims;
    await new Promise<void>((r) => setTimeout(r, 60));
    assert.equal(c.claims, after, 'a stopped loop claims nothing more');
  });
});
