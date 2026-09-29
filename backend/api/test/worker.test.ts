// منصة مقاولون — the worker's loop without a database (18a).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { errorClass, runSweeps, startWorker, SWEEPS } from '../src/worker.ts';

describe('the worker loop', () => {
  test('each sweep runs until it answers 0, and one failing does not stop the rest', async () => {
    const answers: Record<string, number[]> = {
      property_licence_sweep: [200, 3, 0], retire_expired_ads: [0], retire_expired_listings: [5, 0],
      suspension_end_sweep: [0], session_expire_due: [0], uploads_let_go: [2, 0],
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
      suspension_end_sweep: 0, session_expire_due: 0, uploads_let_go: 2,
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
    // Until the second round STARTS, or 5 s — the property is that rounds repeat, not that they
    // repeat within a window. A fixed 150 ms failed the pre-push hook at a load average of 127 on
    // 29 September: one round, with nothing wrong but the machine's other work.
    const deadline = Date.now() + 5000;
    while (rounds < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10));
    stop();
    const after = rounds;
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(after >= 2, `only ${after} round(s) in 5 s at a 15 ms interval`);
    assert.equal(rounds, after, 'a round ran after stop');
    assert.equal(overlapped, false, 'two rounds ran at once');
  });

  test('a failure is named by its kind, never its values: a code, a dropped connection, or a class', () => {
    assert.equal(errorClass(Object.assign(new Error('x +966500000000'), { code: '40P01' })), '40P01');
    assert.equal(errorClass(new Error('Connection terminated unexpectedly')), 'connection');
    assert.equal(errorClass(new TypeError('boom')), 'TypeError');
    assert.equal(errorClass(null), 'unknown');
  });

  test('a report that throws does not end the process or the schedule', async () => {
    let rounds = 0;
    const db = { async query(sql: string) { if (sql === SWEEPS[0].sql) rounds++; return { rows: [{ n: 1 }] }; } };
    let answered = 0;
    const db2 = { async query(sql: string) { const r = await db.query(sql); answered++; return answered % 2 ? r : { rows: [{ n: 0 }] }; } };
    const stop = startWorker(db2, 10, () => { throw new Error('the log is gone'); });
    await new Promise((r) => setTimeout(r, 100));
    stop();
    assert.ok(rounds >= 2, `the schedule stopped after a throwing report (${rounds} round)`);
  });
});
