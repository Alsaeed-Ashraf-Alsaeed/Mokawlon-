// منصة مقاولون — Nafath's binding on a clock of its own (the owner, 19 Nov 2026: «the sheet does not go»). The app's
// Nafath sheet waits on the binding, which ran only in the worker's five-minute round: on the test server the bindings
// of 11:41-11:42 all landed at 11:44:39. startBindLoop claims `nafath.assert` at once, then every few seconds, keeps
// going after a failed claim, and stops when told.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startBindLoop } from '../src/worker.ts';

async function until(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 20_000; i++) {
    if (done()) return;
    await new Promise<void>((r) => setImmediate(r));
  }
  assert.fail(`never: ${what}`);
}

/** A database whose outbox holds nothing: each claim is recorded with the kinds it asked for. */
function emptyOutbox(opts: { failFirst?: boolean } = {}) {
  const claims: string[] = [];
  let failed = false;
  const db = {
    async query(sql: string) {
      if (sql.includes('outbox_claim_kinds')) {
        claims.push(/ARRAY\[([^\]]*)\]/.exec(sql)?.[1] ?? '');
        if (opts.failFirst && !failed) { failed = true; throw new Error('connection terminated'); }
        return { rows: [] };
      }
      throw new Error(`unexpected: ${sql}`);
    },
  };
  return { db, claims };
}

describe('the Nafath binding loop', () => {
  test('claims the binding events at once, and again on its own short clock — not the five-minute round', async () => {
    const { db, claims } = emptyOutbox();
    const stop = startBindLoop(db as never, () => {}, 20);
    try {
      await until(() => claims.length >= 1, 'a first claim at once');
      assert.equal(claims[0], "'nafath.assert'", 'it claims the binding events and nothing else');
      const t0 = Date.now();
      await until(() => claims.length >= 3, 'two more claims');
      assert.ok(Date.now() - t0 < 5_000, 'the claims came on the short clock');
    } finally { stop(); }
  });

  test('a claim that fails does not stop the loop', async () => {
    const { db, claims } = emptyOutbox({ failFirst: true });
    const stop = startBindLoop(db as never, () => {}, 20);
    try {
      await until(() => claims.length >= 2, 'a claim after the failed one');
    } finally { stop(); }
  });

  test('stopped, it claims no more', async () => {
    const { db, claims } = emptyOutbox();
    const stop = startBindLoop(db as never, () => {}, 20);
    try {
      await until(() => claims.length >= 1, 'a first claim');
    } finally { stop(); }
    const at = claims.length;
    await new Promise<void>((r) => setTimeout(r, 120));
    assert.ok(claims.length <= at + 1, `it went on claiming: ${claims.length - at} more`);
  });
});
