// منصة مقاولون — نفاذ in the app: the number flow's providers, with no network and no database (0483).
// Elm's calls are held to the vendored spec (backend/api/vendor/nafath/nafath-app.openapi.json): the path, the
// headers, the body; every failure is a word, and no failure's text carries the national id or the key.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MfaProviderError, mfaProviderFromEnv, mockMfaProvider, rabetMfaProvider, readMfaRequest } from '../src/nafath-mfa-provider.ts';
import { NAFATH_IDENTITY_STARTS, NAFATH_MFA_STARTS, NAFATH_MOCK_METERS, NAFATH_REAL_METERS, nationalIdLooksValid } from '../../core/src/nafath-mfa.ts';
import { NAFATH_STARTS } from '../../core/src/nafath.ts';
import { idEnding, withCheck } from './nafath-ids.ts';

const ID = withCheck('100000004');
const KEY = 'k3y-never-printed', APP = 'app-id-1';
type Call = { url: string; init: RequestInit };
const fakeFetch = (answer: (c: Call) => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const f = (async (url: string | URL, init: RequestInit = {}) => { const c = { url: String(url), init }; calls.push(c); return answer(c); }) as unknown as typeof fetch;
  return { f, calls };
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const rabet = (f: typeof fetch) => rabetMfaProvider({ base: 'https://elm.example/nafath/', appId: APP, appKey: KEY, service: 'DigitalServiceEnrollmentWithoutBio' }, f);
const problemOf = async (p: Promise<unknown>) => {
  try { await p; } catch (e) {
    assert.ok(e instanceof MfaProviderError, `not a provider error: ${e}`);
    assert.ok(!e.message.includes(ID) && !e.message.includes(KEY), `a failure's text carries a secret: ${e.message}`);
    return e.problem;
  }
  assert.fail('it did not fail');
};

describe('the national id as typed', () => {
  test("Elm's pattern, and the check digit for a national id and an iqama", () => {
    assert.equal(nationalIdLooksValid(ID), true);
    assert.equal(nationalIdLooksValid(withCheck('200000007')), true);
    const wrong = ID.slice(0, 9) + String((Number(ID[9]) + 1) % 10);
    assert.equal(nationalIdLooksValid(wrong), false, 'a wrong check digit passed');
    for (const bad of ['', '123', '0' + ID.slice(1), '7' + ID.slice(1), '8' + ID.slice(1), ID + '1', ID.slice(0, 9), '１' + ID.slice(1), ` ${ID.slice(1)}`]) {
      assert.equal(nationalIdLooksValid(bad), false, `${JSON.stringify(bad)} passed`);
    }
    // The other leading digits Elm admits are Elm's to judge.
    assert.equal(nationalIdLooksValid('3000000001'), true);
  });
});

describe('rabet: Elm\'s "Nafath App" API', () => {
  test('a request goes where the spec says, with the app\'s id and key, and answers {transId, random}', async () => {
    const { f, calls } = fakeFetch(() => json(200, { transId: 'bb0fd95a-baa2-83ce-3f36-4ffc92fd49d0', random: '47' }));
    const out = await rabet(f).request({ requestId: '01890a5d-ac96-774b-bcce-b30209a00999', nationalId: ID });
    assert.deepEqual(out, { transId: 'bb0fd95a-baa2-83ce-3f36-4ffc92fd49d0', random: '47' });
    const u = new URL(calls[0].url);
    assert.equal(u.origin + u.pathname, 'https://elm.example/nafath/api/v1/mfa/request');
    assert.deepEqual(Object.fromEntries(u.searchParams), { local: 'ar', requestId: '01890a5d-ac96-774b-bcce-b30209a00999' });
    assert.equal(calls[0].init.method, 'POST');
    const h = calls[0].init.headers as Record<string, string>;
    assert.equal(h['APP-ID'], APP); assert.equal(h['APP-KEY'], KEY); assert.equal(h.app_id, APP); assert.equal(h.app_key, KEY);
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), { nationalId: ID, service: 'DigitalServiceEnrollmentWithoutBio' });
    // The spec's own paths, so a renamed path here is a failure and not a silence.
    const spec = JSON.parse(readFileSync(new URL('../vendor/nafath/nafath-app.openapi.json', import.meta.url), 'utf8'));
    assert.ok(spec.paths['/api/v1/mfa/request'].post && spec.paths['/api/v1/mfa/request/status'].post);
    assert.deepEqual(spec.components.schemas.MfaRequestModel.required.sort(), ['nationalId', 'service']);
  });

  test('a status call sends the three values and reads the four words', async () => {
    for (const status of ['WAITING', 'REJECTED', 'EXPIRED', 'COMPLETED'] as const) {
      const { f, calls } = fakeFetch(() => json(200, { status }));
      assert.equal(await rabet(f).status({ nationalId: ID, transId: 't-1', random: '47' }), status);
      assert.equal(new URL(calls[0].url).pathname, '/nafath/api/v1/mfa/request/status');
      assert.deepEqual(JSON.parse(String(calls[0].init.body)), { nationalId: ID, transId: 't-1', random: '47' });
    }
    const { f } = fakeFetch(() => json(200, { status: 'DONE' }));
    assert.equal(await problemOf(rabet(f).status({ nationalId: ID, transId: 't', random: '47' })), 'unavailable');
  });

  test('every failure is a word, and none carries the id, the key, or Elm\'s body', async () => {
    const echo = { message: `bad ${ID} ${KEY}` };
    const cases: [Response | Error, string][] = [
      [json(403, echo), 'unavailable'], [json(401, echo), 'unavailable'], [json(429, echo), 'unavailable'],
      [json(500, echo), 'unavailable'], [json(502, echo), 'unavailable'], [json(409, echo), 'pending'],
      [json(400, { message: 'An active request already exists' }), 'pending'], [json(400, echo), 'refused'],
      [json(404, echo), 'refused'], [json(200, { transId: '', random: '47' }), 'unavailable'],
      [json(200, { transId: 'x', random: '7' }), 'unavailable'], [json(200, { transId: 'x'.repeat(101), random: '47' }), 'unavailable'],
      [new Response('not json', { status: 200 }), 'unavailable'], [new TypeError(`fetch failed ${ID}`), 'unavailable'],
    ];
    for (const [answer, word] of cases) {
      const { f } = fakeFetch(() => { if (answer instanceof Error) throw answer; return answer.clone(); });
      assert.equal(await problemOf(rabet(f).request({ requestId: 'r', nationalId: ID })), word, `${answer instanceof Error ? answer.name : answer.status} → ${word}`);
    }
  });

  test('a numeric random is read as its two digits', () => {
    assert.deepEqual(readMfaRequest({ transId: 't', random: 7 }), { transId: 't', random: '07' });
    assert.deepEqual(readMfaRequest({ transId: 't', random: 47 }), { transId: 't', random: '47' });
    assert.equal(readMfaRequest({ transId: 't', random: 147 }), null);
    assert.equal(readMfaRequest(null), null);
  });
});

describe('the mock', () => {
  // The tester ids (owner, 2 Dec 2026): 40000000XX, the last two digits pick the answer. Written out, never built from
  // the provider's prefix, so a changed prefix fails here rather than moving the test with it.
  test('the tester ids pass the form, as every one of the hundred must', () => {
    for (let n = 0; n < 100; n++) assert.equal(nationalIdLooksValid(`40000000${String(n).padStart(2, '0')}`), true, String(n));
  });

  test('its answer is chosen by the last two digits and the time since the request, and it keeps no state', async () => {
    let now = 1_800_000_000_000;
    const m = mockMfaProvider({ now: () => now });
    const ask = async (nationalId: string) => {
      const r = await m.request({ requestId: 'x', nationalId });
      assert.match(r.random, /^\d{2}$/);
      assert.match(r.transId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      return r.transId;
    };
    const ok = '4000000010', okToo = '4000000099', no = '4000000001', late = '4000000002';
    const [t1, t99, t0, t9] = [await ask(ok), await ask(okToo), await ask(no), await ask(late)];
    // A second provider (a restarted API) answers the same: the time is in the transId.
    const again = mockMfaProvider({ now: () => now });
    const status = (id: string, t: string) => again.status({ nationalId: id, transId: t, random: '10' });
    const all = async () => [await status(ok, t1), await status(okToo, t99), await status(no, t0), await status(late, t9)];
    assert.deepEqual(await all(), ['WAITING', 'WAITING', 'WAITING', 'WAITING']);
    now += 4_000;
    assert.deepEqual(await all(), ['WAITING', 'WAITING', 'REJECTED', 'WAITING']);
    now += 4_000;
    assert.deepEqual(await all(), ['COMPLETED', 'COMPLETED', 'REJECTED', 'WAITING']);
    now += 172_000;
    assert.equal(await status(late, t9), 'EXPIRED');
    assert.equal(await again.status({ nationalId: ok, transId: 'zz', random: '10' }), 'EXPIRED', 'a transId it never minted');
    // An id it refuses has no request to answer for, even under a transId it minted.
    assert.equal(await status('4000000000', t1), 'EXPIRED');
  });

  test('03 is Elm down; 00, 04…09 and every id that is not a tester id are refused, before any request exists', async () => {
    const m = mockMfaProvider();
    const problem = async (nationalId: string) => {
      try { await m.request({ requestId: 'x', nationalId }); } catch (e) {
        assert.ok(e instanceof MfaProviderError, String(e));
        assert.ok(nationalId === '' || !e.message.includes(nationalId), `the failure's text carries the id: ${e.message}`);
        return e.problem;
      }
      return 'taken';
    };
    assert.equal(await problem('4000000003'), 'unavailable');
    await assert.rejects(m.status({ nationalId: '4000000003', transId: '00000000-0000-0000-0000-000000000000', random: '10' }),
      (e: unknown) => e instanceof MfaProviderError && e.problem === 'unavailable');
    // The first, a middle and the ninth digit changed; short, long; a real-shaped national id and iqama; the old rule's ids.
    for (const id of ['4000000000', '4000000004', '4000000005', '4000000009', '3000000010', '4100000010', '4000010010',
      '4000000110', '400000010', '40000000100', ID, withCheck('200000007'), idEnding('4'), idEnding('3', 100000100), '']) {
      assert.equal(await problem(id), 'refused', JSON.stringify(id));
    }
    // CONTROL: the same door takes a tester id.
    assert.equal(await problem('4000000010'), 'taken');
  });
});

describe('the mock the server runs answers at once (the owner, 7 Dec 2026: «the test nafath sheets should not apear for test codes»)', () => {
  test('every tester id has its word the moment its request is made, and only that mock says so', async () => {
    const served = mfaProviderFromEnv({ NAFATH_MFA: 'mock', NAFATH_ALLOW_MOCK: '1' }).provider!;
    assert.equal(served.answersAtOnce, true);
    const word = async (nationalId: string) => {
      const r = await served.request({ requestId: 'x', nationalId });
      return served.status({ nationalId, ...r });
    };
    assert.deepEqual([await word('4000000010'), await word('4000000099'), await word('4000000001'), await word('4000000002')],
      ['COMPLETED', 'COMPLETED', 'REJECTED', 'EXPIRED']);
    await assert.rejects(served.request({ requestId: 'x', nationalId: '4000000003' }), (e: unknown) => e instanceof MfaProviderError && e.problem === 'unavailable');
    await assert.rejects(served.request({ requestId: 'x', nationalId: '4000000000' }), (e: unknown) => e instanceof MfaProviderError && e.problem === 'refused');
    // At once is the whole of it: the times a test passes cannot slow it down.
    const pinned = mockMfaProvider({ atOnce: true, completeAfterMs: 60_000, rejectAfterMs: 60_000, expireAfterMs: 60_000 });
    const t = await pinned.request({ requestId: 'x', nationalId: '4000000011' });
    assert.equal(await pinned.status({ nationalId: '4000000011', ...t }), 'COMPLETED');
    // CONTROL: the mock the tests walk the polls with, and real Nafath, carry no such word.
    const slow = mockMfaProvider();
    assert.ok(!('answersAtOnce' in slow));
    const s = await slow.request({ requestId: 'x', nationalId: '4000000010' });
    assert.equal(await slow.status({ nationalId: '4000000010', ...s }), 'WAITING');
    assert.ok(!('answersAtOnce' in rabet(fakeFetch(() => json(200, {})).f)));
  });
});

describe('the environment', () => {
  test('none, a mock only by its opt-in, and rabet only whole and over https', () => {
    assert.equal(mfaProviderFromEnv({}).provider, null);
    assert.equal(mfaProviderFromEnv({ NAFATH_MFA: 'none' }).provider, null);
    for (const v of [undefined, '', '0', 'false', 'no', 'off', 'TRUE ']) {
      const r = mfaProviderFromEnv({ NAFATH_MFA: 'mock', NAFATH_ALLOW_MOCK: v });
      assert.equal(r.provider === null, v !== 'TRUE ', `NAFATH_ALLOW_MOCK=${JSON.stringify(v)}`);
    }
    const mock = mfaProviderFromEnv({ NAFATH_MFA: 'mock', NAFATH_ALLOW_MOCK: '1' });
    assert.equal(mock.provider?.name, 'mock-mfa'); assert.match(mock.notice ?? '', /MOCK/);
    const whole = { NAFATH_MFA: 'rabet', NAFATH_RABET_BASE: 'https://elm.example', NAFATH_RABET_APP_ID: APP, NAFATH_RABET_APP_KEY: KEY, NAFATH_SERVICE: 's' };
    assert.equal(mfaProviderFromEnv(whole).provider?.name, 'rabet');
    for (const k of ['NAFATH_RABET_BASE', 'NAFATH_RABET_APP_ID', 'NAFATH_RABET_APP_KEY', 'NAFATH_SERVICE']) {
      const r = mfaProviderFromEnv({ ...whole, [k]: '' });
      assert.equal(r.provider, null); assert.match(r.reason ?? '', new RegExp(k)); assert.ok(!(r.reason ?? '').includes(KEY));
    }
    assert.equal(mfaProviderFromEnv({ ...whole, NAFATH_RABET_BASE: 'http://elm.example' }).provider, null);
    assert.equal(mfaProviderFromEnv({ NAFATH_MFA: 'oidc' }).provider, null);
  });
});

describe('the tries a request is held to', () => {
  const whole = { NAFATH_MFA: 'rabet', NAFATH_RABET_BASE: 'https://elm.example', NAFATH_RABET_APP_ID: APP, NAFATH_RABET_APP_KEY: KEY, NAFATH_SERVICE: 's' };
  test("real Nafath keeps the owner's meters: 5 an hour and 20 a day per account, 3 an hour and 10 a day per identity", () => {
    assert.deepEqual(NAFATH_REAL_METERS, { account: { perHour: 5, perDay: 20 }, identity: { perHour: 3, perDay: 10 } });
    // The account meter is the redirect flow's own key and ceiling (`rate_limit_take('nafath_start', account)`).
    assert.deepEqual(NAFATH_REAL_METERS.account, NAFATH_STARTS);
  });
  test('the mock carries higher ones, on both meters: 20 and 60 an account, 30 and 200 an identity', () => {
    const mock = mfaProviderFromEnv({ NAFATH_MFA: 'mock', NAFATH_ALLOW_MOCK: '1' }).provider;
    assert.deepEqual(mock?.meters, NAFATH_MOCK_METERS);
    assert.deepEqual(NAFATH_MOCK_METERS, { account: { perHour: 20, perDay: 60 }, identity: { perHour: 30, perDay: 200 } });
    for (const who of ['account', 'identity'] as const) {
      assert.ok(NAFATH_MOCK_METERS[who].perHour > NAFATH_REAL_METERS[who].perHour, `${who} per hour`);
      assert.ok(NAFATH_MOCK_METERS[who].perDay > NAFATH_REAL_METERS[who].perDay, `${who} per day`);
    }
    assert.deepEqual(mockMfaProvider().meters, NAFATH_MOCK_METERS);
  });
  test('no meter can be written to: the constants and every object inside them are frozen, and the mock hands out the one object', () => {
    const all: [string, object][] = [
      ['NAFATH_MFA_STARTS', NAFATH_MFA_STARTS], ['NAFATH_IDENTITY_STARTS', NAFATH_IDENTITY_STARTS],
      ['NAFATH_REAL_METERS', NAFATH_REAL_METERS], ['NAFATH_REAL_METERS.account', NAFATH_REAL_METERS.account], ['NAFATH_REAL_METERS.identity', NAFATH_REAL_METERS.identity],
      ['NAFATH_MOCK_METERS', NAFATH_MOCK_METERS], ['NAFATH_MOCK_METERS.account', NAFATH_MOCK_METERS.account], ['NAFATH_MOCK_METERS.identity', NAFATH_MOCK_METERS.identity],
    ];
    for (const [name, o] of all) assert.ok(Object.isFrozen(o), `${name} can be written to`);
    // A write is refused (a module is strict), and what was there stays.
    assert.throws(() => { (NAFATH_MOCK_METERS.account as { perDay: number }).perDay = 1; }, TypeError);
    assert.throws(() => { (NAFATH_REAL_METERS.identity as { perHour: number }).perHour = 99; }, TypeError);
    assert.equal(NAFATH_MOCK_METERS.account.perDay, 60); assert.equal(NAFATH_REAL_METERS.identity.perHour, 3);
    assert.equal(mockMfaProvider().meters, NAFATH_MOCK_METERS);
  });
  test('the Rabet provider carries none, however it is made; and the mock without its opt-in is no provider at all', () => {
    const provider = mfaProviderFromEnv(whole).provider;
    assert.equal(provider?.name, 'rabet');
    assert.equal(provider?.meters, undefined); assert.ok(!('meters' in provider!));
    assert.equal(rabet(fakeFetch(() => json(200, {})).f).meters, undefined);
    for (const v of [undefined, '', '0', 'false', 'no']) {
      assert.equal(mfaProviderFromEnv({ NAFATH_MFA: 'mock', NAFATH_ALLOW_MOCK: v }).provider, null, `NAFATH_ALLOW_MOCK=${JSON.stringify(v)}`);
    }
    assert.equal(mfaProviderFromEnv({ NAFATH_MFA: 'mock' }).provider, null);
  });
});
