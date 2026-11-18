// منصة مقاولون — the REGA mock's rules and the environment's choice (0484). No database, no REGA.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mockRegaProvider, regaProviderFromEnv } from '../src/rega-provider.ts';

// 2026-11-18T12:00Z: Riyadh's 15:00 the same day, so a year on is 2027-11-18 and ten days on 2026-11-28.
const NOW = Date.UTC(2026, 10, 18, 12);
const mock = mockRegaProvider(() => NOW);

describe('the mock answers by the number', () => {
  test('the ad licence: 0 not found, 9 expired, 8 the city, 7 the type, anything else valid for a year; not ten digits is not found', async () => {
    const at = async (number: string) => mock.adLicence({ number, propertyType: 'villa', cityId: 1 });
    assert.deepEqual(await at('7100000001'), { answer: 'valid', expiresOn: '2027-11-18' });
    assert.deepEqual(await at('7100000000'), { answer: 'not_found', expiresOn: null });
    assert.deepEqual(await at('7100000009'), { answer: 'expired', expiresOn: null });
    assert.deepEqual(await at('7100000008'), { answer: 'city_mismatch', expiresOn: null });
    assert.deepEqual(await at('7100000007'), { answer: 'type_mismatch', expiresOn: null });
    for (const n of ['710000000', '71000000011', '71000000a1', '']) {
      assert.deepEqual(await at(n), { answer: 'not_found', expiresOn: null }, JSON.stringify(n));
    }
  });
  test('FAL: 0 not found, 9 expired, 1 valid for ten days, anything else valid for a year', async () => {
    assert.deepEqual(await mock.fal({ number: '1100000000' }), { answer: 'not_found', expiresOn: null });
    assert.deepEqual(await mock.fal({ number: '1100000009' }), { answer: 'expired', expiresOn: null });
    assert.deepEqual(await mock.fal({ number: '1100000001' }), { answer: 'valid', expiresOn: '2026-11-28' });
    assert.deepEqual(await mock.fal({ number: '1100000002' }), { answer: 'valid', expiresOn: '2027-11-18' });
    assert.deepEqual(await mock.fal({ number: '11' }), { answer: 'not_found', expiresOn: null });
  });
  test('Riyadh\'s date, not the server\'s: 22:00Z is already tomorrow in Riyadh', async () => {
    const late = mockRegaProvider(() => Date.UTC(2026, 10, 18, 22));
    assert.deepEqual(await late.fal({ number: '1100000001' }), { answer: 'valid', expiresOn: '2026-11-29' });
  });
});

describe('REGA_PROVIDER', () => {
  test('none, unset, unknown and the real client not written yet: no provider, with a reason', () => {
    for (const env of [{}, { REGA_PROVIDER: 'none' }, { REGA_PROVIDER: 'rega' }, { REGA_PROVIDER: 'elm' }]) {
      const out = regaProviderFromEnv(env);
      assert.equal(out.provider, null, JSON.stringify(env));
      assert.ok(out.reason && out.reason.length > 10);
    }
  });
  test('the mock only with REGA_ALLOW_MOCK 1, true or yes, and then with a notice', () => {
    for (const allow of [undefined, '', '0', 'no', 'false']) {
      assert.equal(regaProviderFromEnv({ REGA_PROVIDER: 'mock', REGA_ALLOW_MOCK: allow }).provider, null, String(allow));
    }
    for (const allow of ['1', 'true', 'YES', ' yes ']) {
      const out = regaProviderFromEnv({ REGA_PROVIDER: 'mock', REGA_ALLOW_MOCK: allow });
      assert.equal(out.provider?.name, 'mock-rega', allow);
      assert.match(out.notice ?? '', /MOCK/);
    }
  });
});
