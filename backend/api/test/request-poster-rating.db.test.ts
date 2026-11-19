// منصة مقاولون — G2 over HTTP (0382; the owner, 6 Nov: shown to "Everyone"): a project's page (D2) carries its customer's
// stars as a customer — the average and count of the live reviews contractors wrote of them — to a guest as to anyone,
// and never who the customer is: no id and no phone in the body.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: the customer, and two contractors.
const CUSTOMER = '+966552183713', A = '+966552183714', B = '+966552183715';
const PHONES = [CUSTOMER, A, B];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
let auth: AuthDeps;
const ids: Record<string, string> = {};
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });

async function clean(): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
/** As the app role, as an account: the doors read the caller from the session settings. */
async function as(who: string, sql: string, params: unknown[]): Promise<void> {
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await c.query(sql, params);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
let n = 0;
async function hired(contractor: string): Promise<string> {
  const req = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'تشطيب شقة', 'open', now(), now()) RETURNING id`, [ids.customer, `g2-api-${process.pid}-${++n}`])).rows[0].id as string;
  const q = (await owner!.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`,
    [req, contractor])).rows[0].id as string;
  await as(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  // A hire is rated once it has ended (0389): ended as history (0491: while the contractor can answer, the customer's door
  // finishes nothing).
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('SELECT request_complete($1)', [req]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  return req;
}

before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    for (const [k, phone] of [['customer', CUSTOMER], ['a', A], ['b', B]] as const) {
      ids[k] = (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, `g2 ${k}`])).rows[0].id;
      if (k !== 'customer') await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
    }
  } catch (e) { why = String(e); if (REQUIRED) throw e; }
});
after(async () => { try { if (owner) await clean(); } finally { await pool?.end(); await owner?.end(); } });

const need = (t: { skip: (m: string) => void }) => { if (!pool) { t.skip(why); return true; } return false; };

describe('G2: the customer\'s stars on their project\'s page', () => {
  test('a guest reads them: none, then two reviews averaged; the body names nobody', async (t) => {
    if (need(t)) return;
    const app = serve();
    try {
      const page = async (id: string) => {
        const res = await app.inject({ method: 'GET', url: `/api/v1/requests/${id}`, headers: APP });
        assert.equal(res.statusCode, 200, res.body);
        return res;
      };
      const first = await hired(ids.a);
      assert.deepEqual((await page(first)).json().posterRating, { average: null, count: 0 });
      const second = await hired(ids.b);
      await as(ids.a, 'SELECT review_write($1, $2, $3, $4, NULL)', [ids.customer, first, 4, '']);
      await as(ids.b, 'SELECT review_write($1, $2, $3, $4, NULL)', [ids.customer, second, 5, '']);
      const res = await page(first);
      assert.deepEqual(res.json().posterRating, { average: 4.5, count: 2 });
      // The same pair on the customer's other project — the linkage the owner accepted for the stars — and still no id.
      assert.deepEqual((await page(second)).json().posterRating, { average: 4.5, count: 2 });
      for (const leak of [ids.customer, CUSTOMER, CUSTOMER.slice(4)]) assert.ok(!res.body.includes(leak), 'the page named its customer');
    } finally { await app.close(); }
  });
});
