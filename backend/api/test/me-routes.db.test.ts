// منصة مقاولون — B1-B3 over HTTP, against the database, as the app role (14).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const BUILDER = '+966552170038';
const CUSTOMER = '+966552170039';
const ALL = [BUILDER, CUSTOMER];
// From the reference seed: two cities of region 1, and region 1's own row.
const CITY = 14, OTHER_CITY = 15, REGION_ROW = 1;

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let trades: number[] = [];

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1'", [ALL]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [ALL]);
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 4), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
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
    trades = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 3')).rows.map((r) => Number(r.id));
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { if (owner && pool) await clean(); await pool?.end(); await owner?.end(); });

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const server = () => buildServer({ probes: [], keys: [], auth, tx: pool! });

/** An existing account, signed in as the app: its id and the headers that carry its token. */
async function signIn(app: ReturnType<typeof server>, phone: string, contractor: boolean) {
  const id = (await owner!.query(
    // A CANARY, which the directory leaves out: the test files run at once, and a contractor
    // committed here mid-walk moved contractors.db's newest page under it (14, measured).
    `INSERT INTO accounts (phone, name, slug, signed_up_as, is_canary) VALUES ($1, 'قبل', $2, $3::party_role, true) RETURNING id`,
    [phone, `me-${phone.slice(-4)}-x7k2m9`, contractor ? 'contractor' : 'customer'])).rows[0].id as string;
  if (contractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
  const me = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
  assert.equal(me.accountId, id);
  return { id, headers: { ...APP, authorization: `Bearer ${me.accessToken}` } };
}

describe('the account\'s own row over HTTP (14)', () => {
  test('a contractor reads itself, changes itself, and names its trades — and nothing else is reachable', async (t) => {
    if (needDb(t)) return;
    const app = server();
    assert.deepEqual((await app.inject({ method: 'GET', url: '/api/v1/me', headers: APP })).json(), { error: { code: 'unauthenticated' } });
    const b = await signIn(app, BUILDER, true);
    const get = async () => app.inject({ method: 'GET', url: '/api/v1/me', headers: b.headers });
    const patch = (payload: object) => app.inject({ method: 'PATCH', url: '/api/v1/me', payload, headers: b.headers });

    const first = await get();
    assert.equal(first.statusCode, 200);
    const me = first.json();
    assert.equal(me.id, b.id);
    assert.equal(me.phone, BUILDER, 'the caller does not see its own phone');
    assert.equal(me.role, 'contractor');
    assert.deepEqual(me.contractor.trades, []);
    // Email is never in the view, set or not.
    await owner!.query(`UPDATE accounts SET email = 'x@example.com' WHERE id = $1`, [b.id]);
    assert.ok(!(await get()).body.includes('example.com'), 'the email is in /me');

    const changed = await patch({
      name: '  مؤسسة الإنشاء  ', cityId: CITY, aboutMe: 'نبني', locale: 'en',
      contractor: { isAvailable: false, contactPhone: '0552170038', website: 'https://example.com/work', teamSize: 12, minProjectValue: 10, maxProjectValue: 20 },
    });
    assert.equal(changed.statusCode, 200);
    const v = changed.json();
    assert.equal(v.name, 'مؤسسة الإنشاء', 'the name was not trimmed');
    assert.deepEqual(v.city, { id: CITY, name: 'الدرعية' });
    assert.equal(v.regionId, 1, 'the region was not taken from the city');
    assert.equal(v.locale, 'en');
    assert.equal(v.contractor.contactPhone, '+966552170038', 'the phone was not kept as the database keys phones');
    assert.equal(v.contractor.isAvailable, false);
    assert.equal(v.contractor.teamSize, 12);
    // The slug was not touched by a name change: the address stays the address.
    assert.equal(v.slug, me.slug);

    // A refusal writes NOTHING, even the valid half of the same patch.
    for (const [bad, field] of [
      [{ name: 'لا يُحفظ', contractor: { website: 'javascript:alert(1)' } }, 'website'],
      [{ name: 'لا يُحفظ', contractor: { website: 'https://user:pw@example.com' } }, 'website'],
      [{ name: 'لا يُحفظ', contractor: { whatsappPhone: 'not a phone' } }, 'whatsappPhone'],
      [{ name: 'لا يُحفظ', cityId: REGION_ROW }, 'cityId'],
      [{ name: 'لا يُحفظ', cityId: 32000 }, 'cityId'],
      [{ name: '   ' }, 'name'],
      [{ contractor: { minProjectValue: 30, maxProjectValue: 20 } }, 'maxProjectValue'],
    ] as [object, string][]) {
      const r = await patch(bad);
      assert.deepEqual([r.statusCode, r.json()], [400, { error: { code: 'invalid', field } }], JSON.stringify(bad));
    }
    assert.equal((await get()).json().name, 'مؤسسة الإنشاء', 'a refused patch saved its valid half');
    // What the schema accepts never comes back a 500 (mokawlon-a0, 14): team_size is a
    // smallint; a max below the STORED min, sent alone; null availability, which the
    // schema would have coerced to false.
    assert.equal((await patch({ contractor: { teamSize: 40000 } })).statusCode, 400);
    assert.equal((await patch({ contractor: { teamSize: 32767 } })).statusCode, 200);
    assert.equal((await patch({ contractor: { maxProjectValue: 5 } })).json().error?.field, 'maxProjectValue');
    const nul = await patch({ contractor: { isAvailable: null } });
    assert.deepEqual([nul.statusCode, nul.json()], [400, { error: { code: 'invalid', field: 'isAvailable' } }]);
    assert.equal((await get()).json().contractor.isAvailable, false, 'availability changed');
    // Fields this route does not write are refused, not dropped.
    for (const bad of [{ slug: 'x' }, { phone: '+966500000000' }, { imageUrl: 'https://e.com/a.png' }, { verificationStatus: 'verified' },
      { id: '01890a5d-ac96-774b-bcce-b30209a00001' }, {}, { contractor: { ratingAvg: 5 } }, { contractor: {} }]) {
      assert.equal((await patch(bad)).statusCode, 400, JSON.stringify(bad));
    }

    // B3: in order, the first leads; replaced whole; an unknown trade keeps the old list.
    const put = (tradeIds: unknown) => app.inject({ method: 'PUT', url: '/api/v1/me/services', payload: { tradeIds }, headers: b.headers });
    const two = await put([trades[1], trades[0]]);
    assert.equal(two.statusCode, 200);
    assert.deepEqual(two.json().contractor.trades.map((x: { id: number; primary: boolean }) => [x.id, x.primary]),
      [[trades[1], true], [trades[0], false]]);
    assert.deepEqual((await put([trades[2]])).json().contractor.trades.map((x: { id: number }) => x.id), [trades[2]]);
    assert.deepEqual((await put([trades[0], 9999])).json(), { error: { code: 'invalid', field: 'tradeIds' } });
    assert.deepEqual((await get()).json().contractor.trades.map((x: { id: number }) => x.id), [trades[2]], 'a refused list replaced the old one');
    for (const bad of [[trades[0], trades[0]], Array.from({ length: 21 }, (_, i) => i + 1), ['x'], [0], [1.5]]) {
      assert.equal((await put(bad)).statusCode, 400, JSON.stringify(bad));
    }
    assert.equal((await put([])).json().contractor.trades.length, 0, 'an empty list does not clear');
    // The directory reads the same rows.
    await put([trades[0]]);
    const listed = (await owner!.query('SELECT count(*)::int AS n FROM contractor_trades WHERE account_id = $1', [b.id])).rows[0].n;
    assert.equal(listed, 1);
    await app.close();
  });

  test('a customer: no contractor half to read or write, and one account never reaches another', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const c = await signIn(app, CUSTOMER, false);
    const me = (await app.inject({ method: 'GET', url: '/api/v1/me', headers: c.headers })).json();
    assert.equal(me.role, 'customer');
    assert.equal(me.contractor, null);
    const r = await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { name: 'لا يُحفظ', contractor: { isAvailable: true } }, headers: c.headers });
    assert.deepEqual([r.statusCode, r.json()], [409, { error: { code: 'conflict', reason: 'not_a_contractor' } }]);
    assert.equal((await owner!.query('SELECT name FROM accounts WHERE id = $1', [c.id])).rows[0].name, 'قبل', 'the refused patch saved its name');
    const s = await app.inject({ method: 'PUT', url: '/api/v1/me/services', payload: { tradeIds: [trades[0]] }, headers: c.headers });
    assert.deepEqual([s.statusCode, s.json()], [409, { error: { code: 'conflict', reason: 'not_a_contractor' } }]);
    // The customer renames itself; the contractor from the test above is untouched.
    const builder = (await owner!.query('SELECT name FROM accounts WHERE phone = $1', [BUILDER])).rows[0].name;
    assert.equal((await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { name: 'عميل', cityId: OTHER_CITY }, headers: c.headers })).statusCode, 200);
    assert.equal((await owner!.query('SELECT name FROM accounts WHERE phone = $1', [BUILDER])).rows[0].name, builder);
    // A browser from another site is refused before anything is read.
    const cross = await app.inject({ method: 'GET', url: '/api/v1/me', headers: { 'sec-fetch-site': 'cross-site' } });
    assert.equal(cross.statusCode, 403);
    await app.close();
  });
});
