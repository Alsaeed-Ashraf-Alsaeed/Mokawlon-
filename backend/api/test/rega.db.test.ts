// منصة مقاولون — «تحقق الآن» over HTTP (0484; the owner, 18 Nov 2026, first-hand): each answer REGA can give, said by
// name and told to the person; REGA's silence blocks; the meter; FAL once per account; and an advert hidden for FAL that
// its owner's switch cannot bring back. The provider is the mock's rules (rega-provider.ts) or a stand-in that throws.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { mockRegaProvider, RegaUnavailableError, type RegaProvider } from '../src/rega-provider.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { falOf, recordRegaCheck, takeRegaCheck, REGA_CHECKS } from '../../core/src/rega.ts';
import { withActor } from '../../core/src/actor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = '+966552180504';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [PHONE]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [PHONE]);
  await owner!.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
}
const meters = () => owner!.query(
  "DELETE FROM rate_limits WHERE scope IN ('rega_ad_check', 'rega_fal_check') AND key = $1", [me.id]);

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'وسيط', true) RETURNING id`, [PHONE])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: PHONE }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: PHONE, code: sent.get(PHONE) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}
const server = (rega: RegaProvider | null = mockRegaProvider()) =>
  buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, rega });
const ad = (app: ReturnType<typeof buildServer>, payload: object, headers = me.headers) =>
  app.inject({ method: 'POST', url: '/api/v1/rega/ad-licence/check', payload, headers });
/** An advert written straight in, as the loader would, with the three photographs the floor asks for. */
async function fixture(sql: string, params: unknown[]): Promise<string> {
  await owner!.query('BEGIN');
  try {
    const id = (await owner!.query(sql, params)).rows[0].id as string;
    for (const i of [1, 2, 3]) {
      await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [id, i, `https://files.mokawlon.com/public/images/rega-${id}-${i}.webp`]);
    }
    await owner!.query('COMMIT');
    return id;
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const notices = async () => (await owner!.query(
  'SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at DESC, id DESC', [me.id])).rows.map((r) => r.title);

describe('«تحقق الآن» on the ad licence', () => {
  test('each of REGA\'s answers by name, recorded and told; a valid one has REGA\'s end date and a check id', async (t) => {
    if (needDb(t)) return;
    const app = server();
    await meters();
    const want: [string, string][] = [
      // The tester numbers (owner, 2 Dec 2026), and two that are not: the old rule's valid one, and a short one.
      ['7000000010', 'valid'], ['7000000000', 'not_found'], ['7000000001', 'expired'],
      ['7000000004', 'city_mismatch'], ['7000000005', 'type_mismatch'], ['7000000002', 'valid'],
      ['7300000011', 'not_found'], ['123', 'not_found'],
    ];
    for (const [number, status] of want) {
      const res = await ad(app, { number, propertyType: 'villa', cityId: null });
      assert.equal(res.statusCode, 200, res.body);
      const body = res.json();
      assert.equal(body.status, status, number);
      assert.match(body.checkId, /^[0-9a-f-]{36}$/);
      assert.equal(body.expiresOn === null, status !== 'valid', `${number}: the end date is a valid licence's only`);
      assert.equal(res.headers['cache-control'], 'private, no-store');
    }
    const kept = (await owner!.query(
      "SELECT outcome FROM rega_checks WHERE account_id = $1 AND kind = 'ad' ORDER BY id DESC LIMIT $2", [me.id, want.length])).rows;
    assert.deepEqual(kept.map((r) => r.outcome).reverse(), want.map(([, s]) => s));
    const told = await notices();
    assert.equal(told[0], 'لم يتم التحقق من ترخيص الإعلان');
    assert.ok(told.slice(0, want.length).includes('تم التحقق من ترخيص الإعلان'));
    await app.close();
  });

  test('a valid licence already on another advertisement says in_use', async (t) => {
    if (needDb(t)) return;
    const app = server();
    await meters();
    const other = await fixture(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, ad_license_number,
                               ad_license_expiry, is_active)
       VALUES ($1, $2, 'فيلا قديمة', 'villa', 'sale', 'sale', 300, '7000000022', (now() AT TIME ZONE 'Asia/Riyadh')::date + 90, false)
       RETURNING id`, [me.id, `rega-${process.pid}-${Date.now()}`]);
    assert.equal((await ad(app, { number: '7000000022', propertyType: 'villa' })).json().status, 'in_use');
    // CONTROL: that advertisement itself, being edited, is not «in use» by itself.
    assert.equal((await ad(app, { number: '7000000022', propertyType: 'villa', propertyId: other })).json().status, 'valid');
    await app.close();
  });

  test('REGA down is 503 and recorded as unavailable; no REGA at all is 503 not_configured; signed out is 401', async (t) => {
    if (needDb(t)) return;
    await meters();
    const down: RegaProvider = {
      name: 'rega',
      async adLicence() { throw new RegaUnavailableError('REGA was not reached'); },
      async fal() { throw new RegaUnavailableError('REGA was not reached'); },
    };
    const app = server(down);
    const res = await ad(app, { number: '7300000031', propertyType: 'villa' });
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.json().error, { code: 'provider_unavailable', reason: 'rega' });
    const last = (await owner!.query(
      "SELECT outcome FROM rega_checks WHERE account_id = $1 ORDER BY id DESC LIMIT 1", [me.id])).rows[0];
    assert.equal(last.outcome, 'unavailable');
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/rega/fal/check', payload: { number: '1100000002' }, headers: me.headers })).statusCode, 503);
    await app.close();
    const none = server(null);
    assert.deepEqual((await ad(none, { number: '7300000031', propertyType: 'villa' })).json().error, { code: 'not_configured', reason: 'rega' });
    assert.equal((await ad(none, { number: '7300000031', propertyType: 'villa' }, APP)).statusCode, 401);
    await none.close();
  });

  test('the mock\'s 03 is REGA down through the routes: 503, recorded as unavailable, for both kinds', async (t) => {
    if (needDb(t)) return;
    const app = server();
    await meters();
    const res = await ad(app, { number: '7000000003', propertyType: 'villa' });
    assert.equal(res.statusCode, 503, res.body);
    assert.deepEqual(res.json().error, { code: 'provider_unavailable', reason: 'rega' });
    const fal = await app.inject({ method: 'POST', url: '/api/v1/rega/fal/check', payload: { number: '8000000003' }, headers: me.headers });
    assert.equal(fal.statusCode, 503, fal.body);
    const last = (await owner!.query(
      'SELECT kind, outcome FROM rega_checks WHERE account_id = $1 ORDER BY id DESC LIMIT 2', [me.id])).rows;
    assert.deepEqual(last, [{ kind: 'fal', outcome: 'unavailable' }, { kind: 'ad', outcome: 'unavailable' }]);
    await app.close();
  });

  test(`the meter: ${REGA_CHECKS.perHour} an hour per kind, then 429 with a retry-after`, async (t) => {
    if (needDb(t)) return;
    const app = server();
    await meters();
    for (let i = 0; i < REGA_CHECKS.perHour; i++) {
      assert.equal((await ad(app, { number: '7000000041', propertyType: 'villa' })).statusCode, 200, `press ${i + 1}`);
    }
    const spent = await ad(app, { number: '7000000041', propertyType: 'villa' });
    assert.equal(spent.statusCode, 429);
    assert.equal(spent.json().error.code, 'too_many_attempts');
    assert.equal(spent.headers['retry-after'], '3600');
    // The other kind has its own meter.
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/rega/fal/check', payload: { number: '1100000000' }, headers: me.headers })).statusCode, 200);
    await meters();
    await app.close();
  });
});

describe('«تحقق الآن» on FAL, once per account', () => {
  test('refused, then verified: the account holds it, GET /rega/fal reads it, and the badge question agrees', async (t) => {
    if (needDb(t)) return;
    const app = server();
    await meters();
    const fal = (number: string) => app.inject({ method: 'POST', url: '/api/v1/rega/fal/check', payload: { number }, headers: me.headers });
    const no = (await fal('8000000000')).json();
    assert.deepEqual([no.status, no.expiresOn, no.fal.current], ['not_found', null, false]);
    assert.equal((await fal('8000000001')).json().status, 'expired');
    const yes = (await fal('8000000010')).json();
    assert.equal(yes.status, 'verified');
    assert.match(yes.expiresOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(yes.fal, { number: '8000000010', current: true, expiresOn: yes.expiresOn, lapsed: false });
    const read = await app.inject({ method: 'GET', url: '/api/v1/rega/fal', headers: me.headers });
    assert.deepEqual(read.json(), yes.fal);
    assert.equal((await notices())[0], 'تم التحقق من رخصة فال');
    // Core reached directly too, with the real grants behind it.
    const sessionId = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [me.id])).rows[0].id;
    const actor = { role: 'user' as const, accountId: me.id, sessionId };
    assert.deepEqual(await withActor(pool!, actor, (tx) => falOf(tx)), yes.fal);
    assert.equal(await withActor(pool!, actor, (tx) => takeRegaCheck(tx, 'ad')), true);
    assert.match(await withActor(pool!, actor, (tx) => recordRegaCheck(tx, { kind: 'ad', number: '7300000051', propertyType: 'villa', outcome: 'not_found' })),
      /^[0-9a-f-]{36}$/);
    await app.close();
  });

  test('a broker advert hidden for FAL: its owner\'s switch answers fal_hidden, by name', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const id = await fixture(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, advertiser_role,
                               ad_license_number, ad_license_expiry, fal_license_number, is_active, fal_hidden_at)
       VALUES ($1, $2, 'فيلا مخفية', 'villa', 'sale', 'sale', 300, 'broker', '7300000062',
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 90, '1100000002', false, NULL) RETURNING id`,
      [me.id, `rega-hidden-${process.pid}-${Date.now()}`]);
    await owner!.query('UPDATE properties SET fal_hidden_at = now() WHERE id = $1', [id]);
    const res = await app.inject({ method: 'PATCH', url: `/api/v1/properties/${id}/flags`, payload: { isActive: true }, headers: me.headers });
    assert.equal(res.statusCode, 422, res.body);
    assert.deepEqual(res.json().error, { code: 'fal_hidden' });
    await app.close();
  });
});
