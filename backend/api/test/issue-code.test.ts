// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// `issueCode` (me-routes.ts) with no database: a tester number's issue is run again with its fixed code and nothing is
// to be sent; any other number keeps its one issue and its fresh code; a number that moves between the two is refused.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { issueCode, NumberMoved } from '../src/me-routes.ts';

const FIXED = new Map([['+966552195001', '246810']]);
const fixedFor = (phone: string) => FIXED.get(phone);
type Out = { outcome: 'sent'; phone: string } | { outcome: 'cooldown' };
/** An issue that picks the numbers in `picks`, one per run, and records each run's code and whether it was kept. */
function fake(picks: (string | null)[]) {
  const runs: { code: string; kept: boolean }[] = [];
  const issue = async (code: string, picked: (phone: string) => void): Promise<Out> => {
    const phone = picks[runs.length];
    const run = { code, kept: false }; runs.push(run);
    if (phone === null) { run.kept = true; return { outcome: 'cooldown' }; }
    picked(phone); // throws to roll the run back
    run.kept = true;
    return { outcome: 'sent', phone };
  };
  return { issue, runs };
}

describe('issueCode', () => {
  test('another number: one run, kept, and its fresh code is the one to send', async () => {
    const f = fake(['+966552195003']);
    const r = await issueCode(fixedFor, f.issue);
    assert.equal(f.runs.length, 1);
    assert.equal(f.runs[0].kept, true);
    assert.match(r.send ?? '', /^\d{6}$/);
    assert.equal(r.send, f.runs[0].code);
  });
  test('a tester number: the first run is rolled back, the second is kept with the fixed code, nothing to send', async () => {
    const f = fake(['+966552195001', '+966552195001']);
    const r = await issueCode(fixedFor, f.issue);
    assert.deepEqual(f.runs.map((x) => x.kept), [false, true]);
    assert.equal(f.runs[1].code, '246810');
    assert.equal(r.send, null);
    assert.deepEqual(r.out, { outcome: 'sent', phone: '+966552195001' });
  });
  test('the number moves between the two runs: NumberMoved, and the second run is not kept', async () => {
    for (const second of ['+966552195003', '+966552195002']) {
      const f = fake(['+966552195001', second]);
      await assert.rejects(issueCode(fixedFor, f.issue), (e: unknown) => e instanceof NumberMoved);
      assert.deepEqual(f.runs.map((x) => x.kept), [false, false], second);
    }
  });
  test('an answer that sent nothing is passed through with the fresh code untouched', async () => {
    const f = fake([null]);
    const r = await issueCode(fixedFor, f.issue);
    assert.deepEqual(r.out, { outcome: 'cooldown' });
    assert.equal(f.runs.length, 1);
  });
});
