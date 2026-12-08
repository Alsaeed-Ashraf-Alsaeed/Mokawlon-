// منصة مقاولون — the REGA mock's rules and the environment's choice (0484). No database, no REGA.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { ASKER, mockRegaProvider, regaProviderFromEnv, RegaUnavailableError } from '../src/rega-provider.ts';

// 2026-11-18T12:00Z: Riyadh's 15:00 the same day, so a year on is 2027-11-18, ten days on 2026-11-28, a day on 2026-11-19.
const NOW = Date.UTC(2026, 10, 18, 12);
const mock = mockRegaProvider(() => NOW);

// The tester numbers (owner, 2 Dec 2026): a fixed prefix per kind, the last two digits pick the answer, and a number
// changed anywhere else is not found. Written out digit by digit, never built from the provider's own prefix, so a
// changed prefix fails here rather than moving the test with it.
const unavailable = async (p: Promise<unknown>) => {
  try { await p; } catch (e) { assert.ok(e instanceof RegaUnavailableError, String(e)); return true; }
  return false;
};
// Not one of the tester numbers: the first, a middle and the ninth digit changed, too short, too long, not digits,
// Arabic-Indic digits, padded, and a real-looking licence. Each is the not-found of BOTH kinds.
// 0559 (legal issue 7): every valid answer names its holder: the asker, except 06, someone else's, and 07, a company's (the
// owner, 8 Dec 2026: a company's licence is accepted for now). Written out, never the provider's own constant, so a holder
// that drifts towards somebody's ID fails here.
const ELSE = { id: '0000000006' };
const COMPANY = { establishment: '0000000007' };
const STRANGERS = ['1000000010', '7000100010', '7000000110', '7100000010', '8000100010', '8000000110', '700000010',
  '70000000101', '80000000101', '70000000a1', '٧٠٠٠٠٠٠٠١٠', ' 7000000010', '7000000010 ', '7100000001', '1100000002', ''];

describe('the mock answers only the tester numbers', () => {
  test('the ad licence 70000000XX: 10…99 valid for a year, 01 expired, 02 until tomorrow, 03 REGA down, 04 the city, 05 the type, 06 someone else\'s, 07 a company\'s, the rest not found', async () => {
    const at = (number: string) => mock.adLicence({ number, propertyType: 'villa', cityId: 1 });
    for (const n of ['7000000010', '7000000011', '7000000042', '7000000099']) {
      assert.deepEqual(await at(n), { answer: 'valid', expiresOn: '2027-11-18', holder: ASKER }, n);
    }
    assert.deepEqual(await at('7000000001'), { answer: 'expired', expiresOn: null });
    assert.deepEqual(await at('7000000002'), { answer: 'valid', expiresOn: '2026-11-19', holder: ASKER });
    assert.equal(await unavailable(at('7000000003')), true, '03 is REGA down');
    assert.deepEqual(await at('7000000004'), { answer: 'city_mismatch', expiresOn: null });
    assert.deepEqual(await at('7000000005'), { answer: 'type_mismatch', expiresOn: null });
    assert.deepEqual(await at('7000000006'), { answer: 'valid', expiresOn: '2027-11-18', holder: ELSE });
    assert.deepEqual(await at('7000000007'), { answer: 'valid', expiresOn: '2027-11-18', holder: COMPANY });
    for (const n of ['7000000000', '7000000008', '7000000009', '8000000010', '8000000006', ...STRANGERS]) {
      assert.deepEqual(await at(n), { answer: 'not_found', expiresOn: null }, JSON.stringify(n));
    }
  });
  test('FAL 80000000XX: 10…99 valid for a year, 01 expired, 02 valid for ten days, 03 REGA down, 06 someone else\'s, 07 a company\'s, the rest not found', async () => {
    const fal = (number: string) => mock.fal({ number });
    for (const n of ['8000000010', '8000000057', '8000000099']) {
      assert.deepEqual(await fal(n), { answer: 'valid', expiresOn: '2027-11-18', holder: ASKER }, n);
    }
    assert.deepEqual(await fal('8000000001'), { answer: 'expired', expiresOn: null });
    assert.deepEqual(await fal('8000000002'), { answer: 'valid', expiresOn: '2026-11-28', holder: ASKER });
    assert.equal(await unavailable(fal('8000000003')), true, '03 is REGA down');
    assert.deepEqual(await fal('8000000006'), { answer: 'valid', expiresOn: '2027-11-18', holder: ELSE });
    assert.deepEqual(await fal('8000000007'), { answer: 'valid', expiresOn: '2027-11-18', holder: COMPANY });
    for (const n of ['8000000000', '8000000004', '8000000005', '8000000008', '8000000009', '7000000010', '7000000006', ...STRANGERS]) {
      assert.deepEqual(await fal(n), { answer: 'not_found', expiresOn: null }, JSON.stringify(n));
    }
  });
  test('Riyadh\'s date, not the server\'s: 22:00Z is already tomorrow in Riyadh', async () => {
    const late = mockRegaProvider(() => Date.UTC(2026, 10, 18, 22));
    assert.deepEqual(await late.fal({ number: '8000000002' }), { answer: 'valid', expiresOn: '2026-11-29', holder: ASKER });
    assert.deepEqual(await late.adLicence({ number: '7000000002', propertyType: 'villa', cityId: null }), { answer: 'valid', expiresOn: '2026-11-20', holder: ASKER });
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
