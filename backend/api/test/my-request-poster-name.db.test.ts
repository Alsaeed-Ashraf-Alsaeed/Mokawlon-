// منصة مقاولون — W8-3 (pathwalk, walk 8, 9 Dec 2026): «طلباتي»'s reads, D9 and D10, carry the customer's first name as the boards and D2 show it.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The customer's own project page headed its poster row with the trades, because D9 and D10 carried no name (the API
// withholds the bearer's own customer fields). A contractor's page of the same project says the first name 0318 stores on
// the row. So D9 and D10 now carry that stored column, `posterFirstName`: the same value D2 gives anyone else, and not
// the account's full name. Asserted over HTTP as the customer, before and after a rename made through PATCH /api/v1/me,
// the door the app renames by: the stored column follows the rename (0318's trigger), so the reads follow it too.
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
// Accounts the way the loader writes them: a legacy tag tells them apart, never a phone.
const TAG = 'w83-api-';
const FULL = 'سارة عبدالله القحطاني';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let app: ReturnType<typeof buildServer> | null = null;
const who: Record<string, { id: string; headers: Record<string, string> }> = {};
const P: Record<string, string> = {};

async function etl<R>(work: () => Promise<R>): Promise<R> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); const out = await work(); await owner!.query('COMMIT'); return out; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE $1)", [`${TAG}%`]);
  await etl(() => owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]));
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null, sender: { name: 'capture', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    const cityId = (await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
    const tradeId = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id;
    await etl(async () => {
      // C: the customer, whose full name is not its first name. K: a contractor, who reads C's project on D2.
      for (const [k, name] of [['C', FULL], ['K', 'حساب K']] as const) {
        const id = (await owner!.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, name])).rows[0].id as string;
        const sid = (await owner!.query(
          `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
          [id, Buffer.from(TAG + k)])).rows[0].id as string;
        const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
        who[k] = { id, headers: { ...APP, authorization: `Bearer ${token}` } };
      }
      await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who.K!.id]);
      // An open project (D2 shows it to K) and a pending one (no board shows it; D9 and D10 still do).
      for (const [k, status, details] of [
        ['open', 'open', 'بناء ملحق خارجي من غرفتين ودورة مياه مع تمديدات الكهرباء والسباكة'],
        ['pending', 'pending', 'ترميم واجهة فيلا مع دهان خارجي للأسوار وتركيب مظلة للمدخل الرئيسي'],
      ] as const) {
        const shown = status === 'open';
        P[k] = (await owner!.query(
          `INSERT INTO requests (customer_id, slug, details, status, city_id, posted_at, published_at, reviewed_at)
           VALUES ($1, $2, $3, $4::request_status, $5, now(), ${shown ? 'now()' : 'NULL'}, ${shown ? 'now()' : 'NULL'}) RETURNING id`,
          [who.C!.id, `${TAG}${process.pid}-${k}`, details, status, cityId])).rows[0].id as string;
        await owner!.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1)', [P[k], tradeId]);
      }
    });
    app = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await app?.close(); await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const get = async (k: string, url: string) => {
  const res = await app!.inject({ method: 'GET', url, headers: who[k]!.headers });
  assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
  return res.json() as Record<string, any>;
};

/** What each read says the poster is called: D9's rows, D10 for each project, and D2 (as K) for the open one. */
async function names(): Promise<{ d9: Record<string, unknown>; d10: Record<string, unknown>; d2: unknown }> {
  const list = await get('C', '/api/v1/me/requests?limit=50');
  const d9: Record<string, unknown> = {};
  for (const [k, id] of Object.entries(P)) {
    const row = list.items.find((x: any) => x.id === id);
    assert.ok(row, `D9 lists the ${k} project`);
    d9[k] = row.posterFirstName;
  }
  const d10: Record<string, unknown> = {};
  for (const [k, id] of Object.entries(P)) d10[k] = (await get('C', `/api/v1/me/requests/${id}`)).posterFirstName;
  const d2 = (await get('K', `/api/v1/requests/${P.open}`)).posterFirstName;
  return { d9, d10, d2 };
}

describe('W8-3: D9 and D10 name the customer as D2 names them to everyone else', () => {
  test('every row of «طلباتي», the pending one included, carries the stored first name; D2 gives K the same; never the full name', async (t) => {
    if (needDb(t)) return;
    // CONTROLS: the stored column is the first name, and the account's name is not, so a read that echoed the name would be caught.
    const stored = (await owner!.query('SELECT DISTINCT poster_first_name AS f FROM requests WHERE customer_id = $1', [who.C!.id])).rows.map((r) => r.f);
    assert.deepEqual(stored, ['سارة']);
    assert.notEqual(FULL, 'سارة');
    const { d9, d10, d2 } = await names();
    assert.deepEqual(d9, { open: 'سارة', pending: 'سارة' }, 'D9');
    assert.deepEqual(d10, { open: 'سارة', pending: 'سارة' }, 'D10');
    assert.equal(d2, 'سارة', 'D2, what a contractor reads: the same name');
  });

  test('a rename through PATCH /api/v1/me reaches D9 and D10 at once, as it reaches D2', async (t) => {
    if (needDb(t)) return;
    const res = await app!.inject({ method: 'PATCH', url: '/api/v1/me', headers: who.C!.headers, payload: { name: 'نورة محمد' } });
    assert.equal(res.statusCode, 200, res.body);
    const { d9, d10, d2 } = await names();
    assert.deepEqual(d9, { open: 'نورة', pending: 'نورة' }, 'D9');
    assert.deepEqual(d10, { open: 'نورة', pending: 'نورة' }, 'D10');
    assert.equal(d2, 'نورة', 'D2');
  });
});
