// منصة مقاولون — who is charged for a contractor's old address, and what a refusal becomes (legal issue 31e, 0582).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Without a database: the key a caller is charged under, and the mapping of the database's refusal to the error the
// routes turn into 429. `legacy-address.db.test.ts` drives the same doors against the real meter.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { callerKey, resolveLegacyWorker, LegacyAddressLimited } from '../../core/src/legacy-address.ts';
import { type Queryer } from '../../core/src/contractors.ts';

describe('callerKey: one caller, one meter', () => {
  test('an IPv4 address is itself, and the same address written inside IPv6 is the same caller', () => {
    assert.equal(callerKey('203.0.113.7'), '203.0.113.7');
    assert.equal(callerKey('::ffff:203.0.113.7'), '203.0.113.7');
    assert.equal(callerKey('::FFFF:203.0.113.7'), '203.0.113.7');
  });

  test('an IPv6 address is its /64, however it is written', () => {
    const k = '2001:db8:1:2::/64';
    for (const a of ['2001:db8:1:2:3:4:5:6', '2001:0db8:0001:0002::1', '2001:DB8:1:2:ffff:ffff:ffff:ffff',
      '2001:db8:1:2::203.0.113.7', '2001:db8:1:2::9%en0']) {
      assert.equal(callerKey(a), k, a);
    }
    assert.equal(callerKey('2001:db8::1'), '2001:db8:0:0::/64');
    assert.equal(callerKey('::1'), '0:0:0:0::/64');
    assert.notEqual(callerKey('2001:db8:1:3::1'), k, 'the next /64 is another caller');
  });

  test('a caller that names nobody shares one meter, and is never free', () => {
    for (const none of [undefined, null, '', '   ']) assert.equal(callerKey(none), 'unnamed', String(none));
  });

  test('anything else is charged as written, cut to the length the database keeps', () => {
    assert.equal(callerKey('test-key'), 'test-key');
    assert.equal(callerKey('x'.repeat(300)).length, 80);
  });
});

describe('resolveLegacyWorker', () => {
  const answering = (rows: Record<string, unknown>[], seen: unknown[][] = []): Queryer => ({
    query: async (_sql, params = []) => { seen.push([...params]); return { rows }; },
  });

  test('asks the metered door with the address and the caller key, and answers the id or null', async () => {
    const seen: unknown[][] = [];
    assert.equal(await resolveLegacyWorker(answering([{ id: 'abc' }], seen), 'old', '::ffff:203.0.113.7'), 'abc');
    assert.deepEqual(seen, [['old', '203.0.113.7']]);
    assert.equal(await resolveLegacyWorker(answering([{ id: null }]), 'old', null), null);
    assert.equal(await resolveLegacyWorker(answering([]), 'old', null), null);
  });

  test("the database's refusal becomes LegacyAddressLimited; any other failure stays itself", async () => {
    const failing = (err: object): Queryer => ({ query: async () => { throw err; } });
    await assert.rejects(resolveLegacyWorker(failing({ code: 'P0001', constraint: 'rate_limited' }), 'old', null),
      (e: unknown) => e instanceof LegacyAddressLimited);
    const other = Object.assign(new Error('boom'), { code: '57014' });
    await assert.rejects(resolveLegacyWorker(failing(other), 'old', null), (e: unknown) => e === other);
    const nothing = Object.assign(new Error('a different constraint'), { constraint: 'something_else' });
    await assert.rejects(resolveLegacyWorker(failing(nothing), 'old', null), (e: unknown) => e === nothing);
  });
});
