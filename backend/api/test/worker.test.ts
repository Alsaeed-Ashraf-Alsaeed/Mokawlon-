// منصة مقاولون — the worker's loop without a database (18a).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { runSweeps, startWorker, SWEEPS } from '../src/worker.ts';

describe('the worker loop', () => {
  test('each sweep runs until it answers 0, and one failing does not stop the rest', async () => {
    const answers: Record<string, number[]> = {
      property_licence_sweep: [200, 3, 0], retire_expired_ads: [0], retire_expired_listings: [5, 0],
      suspension_end_sweep: [0], session_expire_due: [0],
    };
    const calls: string[] = [];
    const db = {
      async query(sql: string) {
        const s = SWEEPS.find((x) => x.sql === sql)!;
        calls.push(s.name);
        if (s.name === 'retire_expired_ads') throw Object.assign(new Error('boom +966500000000'), { code: '57014' });
        return { rows: [{ n: answers[s.name].shift() ?? 0 }] };
      },
    };
    const heard: string[] = [];
    const round = await runSweeps(db, (l) => heard.push(l));
    assert.deepEqual(round, {
      property_licence_sweep: 203, retire_expired_ads: { error: '57014' }, retire_expired_listings: 5,
      suspension_end_sweep: 0, session_expire_due: 0,
    });
    assert.equal(calls.filter((c) => c === 'property_licence_sweep').length, 3);
    // The failure is reported by its code and sweep, never by the message's values.
    assert.equal(heard.length, 1);
    assert.match(heard[0], /retire_expired_ads failed \(57014\)/);
    assert.ok(!heard[0].includes('966500000000'));
  });

  test('rounds repeat, never overlap, and stop', async () => {
    let running = 0, overlapped = false, rounds = 0;
    const db = {
      async query() {
        running++; if (running > 1) overlapped = true;
        await new Promise((r) => setTimeout(r, 2));
        running--;
        return { rows: [{ n: 0 }] };
      },
    };
    const wrapped = { async query(sql: string) { if (sql === SWEEPS[0].sql) rounds++; return db.query(); } };
    const stop = startWorker(wrapped, 15, () => {});
    await new Promise((r) => setTimeout(r, 150));
    stop();
    const after = rounds;
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(after >= 2, `only ${after} round(s) in 150 ms at a 15 ms interval`);
    assert.equal(rounds, after, 'a round ran after stop');
    assert.equal(overlapped, false, 'two rounds ran at once');
  });
});
