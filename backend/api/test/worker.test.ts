// منصة مقاولون — the worker's loop without a database (18a).
import { test, describe, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { errorClass, runSweeps, startWorker, SWEEPS } from '../src/worker.ts';

/** A few turns of the event loop: every fake here answers at once, so queued work runs in them. */
async function turns(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await new Promise<void>((r) => setImmediate(r));
}

/** Until `done`, by turns of the event loop and never by the clock — or fails, saying what. */
async function until(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 10_000; i++) {
    if (done()) return;
    await new Promise<void>((r) => setImmediate(r));
  }
  assert.fail(`never: ${what}`);
}

/**
 * A database for the schedule: every sweep answers 0 at once, so the first sweep is asked once a
 * round — `started` counts ROUNDS, not batches — and a round's last step is the identity claim,
 * which `ended` counts. `hold` keeps the first round open until it resolves; `adsOnce` has the
 * second sweep handle one row a round, so the round has something to report.
 */
function countingDb(opts: { hold?: Promise<void>; adsOnce?: boolean } = {}) {
  const c = { started: 0, ended: 0 };
  let adsAsked = 0;
  const db = {
    async query(sql: string) {
      if (sql === SWEEPS[0].sql) {
        c.started++;
        if (opts.hold && c.started === 1) await opts.hold;
      }
      if (sql.includes("'nafath.assert'")) c.ended++;
      if (opts.adsOnce && sql === SWEEPS[1].sql) return { rows: [{ n: adsAsked++ % 2 === 0 ? 1 : 0 }] };
      return { rows: [{ n: 0 }] };
    },
  };
  return { db, c };
}

/**
 * Runs `body` on node:test's mock clock, recording the delay of every setTimeout made while it
 * runs and counting the clearTimeouts. The recorders wrap the MOCKED functions and are taken off
 * before the test ends, so node's own restore puts the real timers back.
 */
async function heldClock(t: TestContext, body: (clock: { asked: number[]; cleared: number }) => Promise<void>): Promise<void> {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const set = globalThis.setTimeout, clear = globalThis.clearTimeout;
  const clock = { asked: [] as number[], cleared: 0 };
  globalThis.setTimeout = ((fn: () => void, ms?: number) => { clock.asked.push(ms ?? 0); return set(fn, ms); }) as typeof setTimeout;
  globalThis.clearTimeout = ((id?: Parameters<typeof clearTimeout>[0]) => { clock.cleared++; clear(id); }) as typeof clearTimeout;
  try {
    await body(clock);
  } finally {
    globalThis.setTimeout = set;
    globalThis.clearTimeout = clear;
  }
}

describe('the worker loop', () => {
  test('each sweep runs until it answers 0, and one failing does not stop the rest', async () => {
    const answers: Record<string, number[]> = {
      property_licence_sweep: [200, 3, 0], fal_expiry_sweep: [2, 0], property_licence_remind_sweep: [0],
      retire_expired_ads: [0], retire_expired_listings: [5, 0],
      ended_runs_tell_owners: [4, 0], rating_reminders_sweep: [6, 0], suspension_end_sweep: [0], session_expire_due: [0], nafath_mfa_expire_sweep: [1, 0], uploads_let_go: [2, 0],
      view_digest_sweep: [200, 7, 0], complaints_undecided_alert: [1, 0], reports_undecided_alert: [2, 0], verifications_undecided_alert: [4, 0], owner_alerts_sweep: [3, 0],
      conversation_opened_sweep: [200, 9, 0],
      // The privacy sweeps (0540, 0541, 0543): each runs until it answers 0, and each is its own sweep, so one failing stops no other.
      otp_requests_prune: [500, 4, 0], signup_tickets_prune: [0], rate_limits_prune: [500, 500, 1, 0], session_traces_clear: [500, 2, 0],
      moderator_elevation_ips_clear: [0], nafath_transaction_ips_clear: [1, 0], complaint_intake_ips_clear: [3, 0], content_views_prune: [500, 500, 12, 0],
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
      property_licence_sweep: 203, fal_expiry_sweep: 2, property_licence_remind_sweep: 0,
      retire_expired_ads: { error: '57014' }, retire_expired_listings: 5,
      ended_runs_tell_owners: 4, rating_reminders_sweep: 6, suspension_end_sweep: 0, session_expire_due: 0, nafath_mfa_expire_sweep: 1, uploads_let_go: 2,
      view_digest_sweep: 207, complaints_undecided_alert: 1, reports_undecided_alert: 2, verifications_undecided_alert: 4, owner_alerts_sweep: 3,
      conversation_opened_sweep: 209,
      otp_requests_prune: 504, signup_tickets_prune: 0, rate_limits_prune: 1001, session_traces_clear: 502,
      moderator_elevation_ips_clear: 0, nafath_transaction_ips_clear: 1, complaint_intake_ips_clear: 3, content_views_prune: 1012,
    });
    assert.equal(calls.filter((c) => c === 'property_licence_sweep').length, 3);
    assert.equal(calls.filter((c) => c === 'conversation_opened_sweep').length, 3, 'the opened-chat sweep did not run to 0');
    // The failure is reported by its code and sweep, never by the message's values.
    assert.equal(heard.length, 1);
    assert.match(heard[0], /retire_expired_ads failed \(57014\)/);
    assert.ok(!heard[0].includes('966500000000'));
  });

  test('the eight privacy sweeps are scheduled, each calling its own function with a batch of 500 (0540, 0541, 0543)', () => {
    const NAMES = ['otp_requests_prune', 'signup_tickets_prune', 'rate_limits_prune', 'session_traces_clear',
      'moderator_elevation_ips_clear', 'nafath_transaction_ips_clear', 'complaint_intake_ips_clear', 'content_views_prune'];
    for (const name of NAMES) {
      const sweep = SWEEPS.find((s) => s.name === name);
      assert.ok(sweep, `${name} is not scheduled: a sweep nothing calls never runs`);
      // The function it calls is the sweep's own name, with a batch of 500: the database clamps to 500 whatever is asked, so a bigger number here would only be a lie.
      assert.equal(sweep.sql, `SELECT ${name}(500) AS n`);
    }
    assert.equal(new Set(SWEEPS.map((s) => s.name)).size, SWEEPS.length, 'a sweep is named twice');
    assert.equal(new Set(SWEEPS.map((s) => s.sql)).size, SWEEPS.length, 'two sweeps run one statement');
  });

  test('the owner\'s alerts run last, right after the sweep that raises one of them, so a stuck case is told in the same round (0431)', () => {
    assert.deepEqual(SWEEPS.slice(-4).map((s) => s.name), ['complaints_undecided_alert', 'reports_undecided_alert', 'verifications_undecided_alert', 'owner_alerts_sweep']);
  });

  test('a failure is named by its kind, never its values: a code, a dropped connection, or a class', () => {
    assert.equal(errorClass(Object.assign(new Error('x +966500000000'), { code: '40P01' })), '40P01');
    assert.equal(errorClass(new Error('Connection terminated unexpectedly')), 'connection');
    assert.equal(errorClass(new TypeError('boom')), 'TypeError');
    assert.equal(errorClass(null), 'unknown');
  });

  // THE SCHEDULE, on the clock production runs: node:test's mock timers stand in for setTimeout
  // and clearTimeout, and `heldClock` records the delay of every setTimeout the worker makes and
  // counts its clearTimeouts. So each assertion below is about what a round ASKS for, not about
  // how busy the machine is (rev, H6-2 HARNESS): a fixed 150 ms window failed the pre-push hook
  // at a load average of 127, and a 5 s one let a round asked for 100 times too late pass.
  test('the next round is asked for exactly one interval out, once the last one ENDS — never while it runs', async (t) => {
    await heldClock(t, async (clock) => {
      let release!: () => void;
      const { db, c } = countingDb({ hold: new Promise<void>((r) => { release = r; }) });
      const stop = startWorker(db, 15, () => {});
      await until(() => c.started === 1, 'the first round started');
      t.mock.timers.tick(1_000);
      await turns(20);
      assert.deepEqual(clock.asked, [], 'the next round was asked for while this one was still running');
      assert.equal(c.started, 1, 'a second round started while the first was still running');
      release();
      await until(() => c.ended === 1, 'the first round ended');
      await turns(5);
      assert.deepEqual(clock.asked, [15], 'the next round, one interval out, asked for when the round ended');
      t.mock.timers.tick(14);
      await turns(20);
      assert.equal(c.started, 1, 'the next round came before one interval had passed since the last one ended');
      t.mock.timers.tick(1);
      await until(() => c.ended === 2, 'the second round, at exactly the interval');
      await turns(5);
      t.mock.timers.tick(15);
      await until(() => c.ended === 3, 'and a third: rounds repeat');
      await turns(5);
      assert.deepEqual(clock.asked, [15, 15, 15]);
      assert.equal(c.started, 3, 'CONTROL: a round is one ask of the first sweep, which answers 0 — rounds, not batches');
      stop();
      assert.equal(clock.cleared, 1, 'stop clears the round asked for');
    });
  });

  test('a round given no sender of its own says nothing about pushes and leaves their queue to the push loop (phone, 12 Nov 2026)', async (t) => {
    await heldClock(t, async () => {
      const asked: string[] = [];
      const db = {
        async query(sql: string) { asked.push(sql); return { rows: sql.includes('outbox_claim_kinds') ? [] : [{ n: 0 }] }; },
      };
      const lines: string[] = [];
      const stop = startWorker(db, 15, (l) => lines.push(l));
      await until(() => asked.some((q) => q.includes("ARRAY['nafath.assert']")), "the round reached its last step, the identity claim");
      stop();
      assert.deepEqual(lines.filter((l) => /push/i.test(l)), [], 'the round spoke of pushes it does not send (main hands the round no sender: startPushLoop sends)');
      assert.equal(asked.filter((q) => q.includes("'notification.created'")).length, 0, 'the round claimed the push loop\'s queue');
    });
  });

  test('no round after stop: stopped mid-round, nothing is asked for when that round ends; stopped between rounds, the round asked for is cleared and never runs', async (t) => {
    await heldClock(t, async (clock) => {
      let release!: () => void;
      const held = countingDb({ hold: new Promise<void>((r) => { release = r; }) });
      const stopMidRound = startWorker(held.db, 15, () => {});
      await until(() => held.c.started === 1, 'the round started');
      stopMidRound();
      release();
      await until(() => held.c.ended === 1, 'the round in flight finished its work');
      await turns(5);
      assert.deepEqual(clock.asked, [], 'a round was asked for after a stop made mid-round');
      t.mock.timers.tick(10_000);
      await turns(20);
      assert.equal(held.c.started, 1, 'a round ran after a stop made mid-round');

      const idle = countingDb();
      const stopBetween = startWorker(idle.db, 15, () => {});
      await until(() => idle.c.ended === 1, 'the round ended');
      await turns(5);
      assert.deepEqual(clock.asked, [15], 'CONTROL: the idle worker asked for its next round');
      stopBetween();
      assert.equal(clock.cleared, 1, 'the round asked for was not cleared');
      t.mock.timers.tick(10_000);
      await turns(20);
      assert.equal(idle.c.started, 1, 'a round ran after a stop made between rounds');
    });
  });

  test('a report that throws does not end the process or the schedule — counted in rounds', async (t) => {
    await heldClock(t, async (clock) => {
      const { db, c } = countingDb({ adsOnce: true });
      let reports = 0;
      const stop = startWorker(db, 10, () => { reports++; throw new Error('the log is gone'); });
      await until(() => reports === 1, "the first round's report threw");
      await turns(5);
      assert.deepEqual(clock.asked, [10], 'the next round was still asked for');
      t.mock.timers.tick(10);
      await until(() => c.started === 2, 'a second round, after a report that threw');
      await until(() => reports === 2, "the second round's report threw too");
      stop();
      assert.equal(c.started, 2, 'CONTROL: two rounds, counted as rounds');
    });
  });
});
