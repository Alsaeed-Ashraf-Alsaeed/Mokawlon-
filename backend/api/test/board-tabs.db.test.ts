// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B9: THE BOARD FILTERS PER TAB. «مدة الإيجار» on the rent tab (`period`) and «وحدة البيع» on the sale tab with one type (`unit`), so a
// price sort or a price range compares prices of ONE period, or of ONE unit (goods/PLAN.md §7.5). The period is read as the app reads it
// (`Listing.period`, core RENT_PERIODS): the stored time unit, else the old offer key's. One «إيجار شهري» on the shared server is stored per
// unit, and a plain `price_unit = $p` would leave it out of «شهري». Written the way production writes a listing (POST, as a seller), the old
// keys planted by the owner connection as the box holds them, approved by the owner connection, then read through H1 as a visitor. A filter
// off its tab is REFUSED with its name, never dropped. The CONTROL of each filter is the same query without it. Every value is written out
// here, never read from the code under test. Fixtures: the seller's number is declared in backend/etl/fixtures/known-numbers.txt.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170078';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let city = 0;

const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake',
  async delete(key) { objects.delete(key); },
  async move(from, to) { const o = objects.get(from); if (o) { objects.set(to, o); objects.delete(from); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  async head(key) { return objects.get(key) ?? null; },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

async function clean(): Promise<void> {
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'",
    [SELLER]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [SELLER]);
  await owner!.query('DELETE FROM accounts WHERE phone = $1', [SELLER]);
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع', true) RETURNING id`, [SELLER])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: SELLER }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: SELLER, code: sent.get(SELLER) }, headers: APP })).json();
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

type Server = ReturnType<typeof buildServer>;

/** A picture all the way through U1 and U2, which is the only thing a listing that is not `wanted` accepts. */
async function uploaded(app: Server): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}

const post = (app: Server, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/listings', payload, headers: me.headers });
const mine = async (app: Server) => {
  const r = await app.inject({ method: 'GET', url: '/api/v1/me/listings', headers: me.headers });
  assert.equal(r.statusCode, 200, `«عروضي» was not served: ${r.statusCode} ${r.body}`);
  return r.json().items as Record<string, unknown>[];
};

const RENT = { categoryKey: 'excavator', offerType: 'rent' };
const board = async (app: Server, query: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/listings?limit=50&${query}`, headers: APP });
  return r;
};
const ids = async (app: Server, query: string) => {
  const r = await board(app, query);
  assert.equal(r.statusCode, 200, `${query}: ${r.statusCode} ${r.body.slice(0, 200)}`);
  return (r.json().items as { id: string }[]).map((i) => i.id);
};

describe('B9: the board filters per tab', () => {
  test('«مدة الإيجار»: a period keeps the hires of that period, the old keys read as the app reads them; prices compare within it', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made: Record<string, string> = {};
      const hire = async (name: string, priceUnit: string, price: number) => {
        const r = await post(app, { ...RENT, title: `حفارة ${name}`, priceUnit, price, cityId: city, uploadIds: [await uploaded(app)] });
        assert.equal(r.statusCode, 200, `${name}: ${r.body}`);
        made[name] = r.json().id as string;
      };
      await hire('يومية', 'perDay', 500);
      await hire('شهرية', 'perMonth', 9000);
      await hire('شهرية قديمة بالوحدة', 'perMonth', 12000);
      await hire('يومية قديمة', 'perDay', 300);
      await hire('مع مشغل قديمة بلا مدة', 'perDay', 700);
      await hire('بالساعة', 'perHour', 100);
      await hire('أسبوعية قديمة باليوم', 'perDay', 400);
      // As the box holds them: old offer keys, one «إيجار شهري» priced per unit, one «إيجار مع مشغّل» with no unit at all.
      await owner!.query("UPDATE listings SET offer_type = 'monthlyRent', price_unit = 'perUnit' WHERE id = $1", [made['شهرية قديمة بالوحدة']]);
      await owner!.query("UPDATE listings SET offer_type = 'dailyRent' WHERE id = $1", [made['يومية قديمة']]);
      await owner!.query("UPDATE listings SET offer_type = 'withOperator', price_unit = NULL WHERE id = $1", [made['مع مشغل قديمة بلا مدة']]);
      // An old key with a time unit of ANOTHER period: the stored time unit wins, as the app's `Listing.period` reads it (a day, not a week).
      await owner!.query("UPDATE listings SET offer_type = 'weeklyRent' WHERE id = $1", [made['أسبوعية قديمة باليوم']]);
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = ANY($1::uuid[])", [Object.values(made)]);
      const stored = (await owner!.query('SELECT id, offer_type::text AS o, price_unit::text AS u FROM listings WHERE id = ANY($1::uuid[])',
        [Object.values(made)])).rows as { id: string; o: string; u: string | null }[];
      const of = (name: string) => stored.find((r) => r.id === made[name])!;
      assert.deepEqual([of('شهرية قديمة بالوحدة'), of('يومية قديمة'), of('مع مشغل قديمة بلا مدة'), of('أسبوعية قديمة باليوم')].map((r) => [r.o, r.u]),
        [['monthlyRent', 'perUnit'], ['dailyRent', 'perDay'], ['withOperator', null], ['weeklyRent', 'perDay']], 'PRECONDITION: the old rows are as planted');

      const mine = (got: string[]) => got.filter((id) => Object.values(made).includes(id));
      const names = (got: string[]) => mine(got).map((id) => Object.keys(made).find((k) => made[k] === id)).sort();
      assert.equal(mine(await ids(app, 'offerGroup=rent')).length, 7, 'CONTROL: no period, every hire');
      assert.deepEqual(names(await ids(app, 'offerGroup=rent&period=perMonth')), ['شهرية', 'شهرية قديمة بالوحدة'].sort());
      assert.deepEqual(names(await ids(app, 'offerGroup=rent&period=perDay')), ['أسبوعية قديمة باليوم', 'مع مشغل قديمة بلا مدة', 'يومية', 'يومية قديمة'].sort());
      assert.deepEqual(names(await ids(app, 'offerGroup=rent&period=perHour')), ['بالساعة']);
      assert.deepEqual(names(await ids(app, 'offerGroup=rent&period=perWeek')), [], 'an old «إيجار أسبوعي» stored per day is a day');
      // Within one period the price order compares like with like, and the range keeps one period's prices.
      const order = mine(await ids(app, 'offerGroup=rent&period=perDay&sort=priceAsc')).map((id) => Object.keys(made).find((k) => made[k] === id));
      assert.deepEqual(order, ['يومية قديمة', 'أسبوعية قديمة باليوم', 'يومية', 'مع مشغل قديمة بلا مدة']);
      assert.deepEqual(names(await ids(app, 'offerGroup=rent&period=perMonth&priceMax=9500')), ['شهرية']);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  test('«وحدة البيع»: one type\'s unit keeps the goods sold in it', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const sale = async (title: string, unitKey: string, price: number) => {
        const r = await post(app, { title, categoryKey: 'rebar', offerType: 'sale', unitKey, quantity: 100, price, priceUnit: 'perUnit',
          cityId: city, uploadIds: [await uploaded(app)] });
        assert.equal(r.statusCode, 200, `${title}: ${r.body}`);
        return r.json().id as string;
      };
      const ton = await sale('حديد بالطن', 'طن', 2990);
      const piece = await sale('حديد بالقطعة', 'قطعة', 15);
      await owner!.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = ANY($1::uuid[])", [[ton, piece]]);
      const mine = (got: string[]) => got.filter((id) => id === ton || id === piece);
      assert.deepEqual(mine(await ids(app, 'offerGroup=sale&category=rebar')).sort(), [ton, piece].sort(), 'CONTROL: no unit, both');
      assert.deepEqual(mine(await ids(app, `offerGroup=sale&category=rebar&unit=${encodeURIComponent('طن')}`)), [ton]);
      assert.deepEqual(mine(await ids(app, `offerGroup=sale&category=rebar&unit=${encodeURIComponent('قطعة')}&sort=priceAsc`)), [piece]);
    } finally {
      await owner!.query('DELETE FROM listings WHERE owner_id = $1', [me.id]);
      await app.close();
    }
  });

  test('a filter off its tab is REFUSED with its name, never dropped', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const refusals: [string, string, string][] = [
        ['offerGroup=sale&period=perDay', 'period_off_tab', 'period'],
        ['offerGroup=wanted&period=perDay', 'period_off_tab', 'period'],
        ['period=perDay', 'period_off_tab', 'period'],
        ['offerGroup=rent&category=excavator&unit=' + encodeURIComponent('طن'), 'unit_off_tab', 'unit'],
        ['offerGroup=sale&unit=' + encodeURIComponent('طن'), 'unit_off_tab', 'unit'],
        ['offerGroup=sale&categories=rebar&categories=cement&unit=' + encodeURIComponent('طن'), 'unit_off_tab', 'unit'],
      ];
      for (const [query, code, field] of refusals) {
        const r = await board(app, query);
        assert.equal(r.statusCode, 400, `${query}: refused`);
        assert.deepEqual(r.json().error, { code, issues: [field] }, `${query}: named`);
      }
      // CONTROL: each on its own tab is served.
      for (const query of ['offerGroup=rent&period=perDay', 'offerGroup=sale&category=rebar&unit=' + encodeURIComponent('طن')]) {
        assert.equal((await board(app, query)).statusCode, 200, `CONTROL: ${query}`);
      }
      assert.equal((await board(app, 'offerGroup=rent&period=perFortnight')).statusCode, 400, 'a period that is not one of the six');
    } finally { await app.close(); }
  });
});
