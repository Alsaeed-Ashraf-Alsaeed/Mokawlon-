// منصة مقاولون — W-8i over HTTP: C9, a contact's notice to the contractor (0344). The caller is the actor, the contractor
// is in the path, and nothing else comes from the client; the answer is 204 whatever happened, so it tells the caller
// nothing about the contractor's state or a block; the contractor reads «تواصل جديد» in K1, with no actor and none of
// the caller's phone, and a contractor who blocked the caller sees nothing. The door's own rules are held in
// backend/db/test/0344_a_contact_tells_the_contractor.test.mjs.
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
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: the caller, the contractor, and a
// second caller the contractor blocked.
const V = '+966552160380', K = '+966552160381', B = '+966552160382';
const PHONES = [V, K, B];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    const first = serve();
    // Not test accounts: the door tells only a contractor contractor_directory shows, and it leaves test accounts out.
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, false) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.v = await signIn(V, 'سارة');
      who.k = await signIn(K, 'مؤسسة البناء');
      who.b = await signIn(B, 'متصل محجوب');
      await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who.k.id]);
      const blocked = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.b.id}`, headers: who.k.headers });
      assert.ok(blocked.statusCode < 300, `the block did not land: ${blocked.body}`);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const contact = (app: Server, id: string, headers: Record<string, string>) =>
  app.inject({ method: 'POST', url: `/api/v1/contractors/${id}/contacted`, headers });
const inbox = async (app: Server, w: Who) =>
  ((await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: w.headers })).json().items as Record<string, unknown>[])
    .filter((n) => n.type === 'contactRequest');
const stored = async () => Number((await owner!.query(
  "SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND type = 'contactRequest'", [who.k.id])).rows[0].n);

describe('W-8i: C9, a contact tells the contractor', () => {
  test('signed in: 204, and the contractor reads «تواصل جديد» with the caller\'s name, its own profile, no actor and no phone', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const res = await contact(app, who.k.id, who.v.headers);
      assert.equal(res.statusCode, 204, res.body);
      const items = await inbox(app, who.k);
      assert.equal(items.length, 1);
      const { id: _id, createdAt: _at, ...rest } = items[0];
      assert.deepEqual(rest, { type: 'contactRequest', title: 'تواصل جديد', body: 'سارة فتح تواصلًا معك من خلال ملفك في مقاولون',
        read: false, targetType: 'worker', targetId: who.k.id, applicationId: null });
      const raw = JSON.stringify(items[0]);
      assert.ok(!raw.includes(who.v.id) && !raw.includes(V.slice(4)), 'the caller\'s id or phone reached the contractor');
      // Again the same day: still 204, still one.
      assert.equal((await contact(app, who.k.id, who.v.headers)).statusCode, 204);
      assert.equal(await stored(), 1);
    } finally { await app.close(); }
  });

  test('204 WHATEVER HAPPENED: oneself, nobody\'s id, a customer\'s — nothing written; a guest is 401, a malformed id 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const id of [who.k.id, '01890a5d-ac96-774b-bcce-b30209a00999', who.v.id]) {
        const by = id === who.k.id ? who.k.headers : who.v.headers;
        assert.equal((await contact(app, id, by)).statusCode, 204, id);
      }
      assert.equal(await stored(), 1, 'CONTROL: only the first test\'s notice');
      assert.equal((await contact(app, who.k.id, APP)).statusCode, 401);
      assert.equal((await contact(app, 'not-an-id', who.v.headers)).statusCode, 400);
    } finally { await app.close(); }
  });

  test('a caller the contractor blocked: 204 as for anyone, and the contractor\'s inbox and badge show nothing of it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const before = (await app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers: who.k.headers })).json();
      assert.equal((await contact(app, who.k.id, who.b.headers)).statusCode, 204);
      assert.equal(await stored(), 2, 'CONTROL: the row is written');
      assert.deepEqual((await inbox(app, who.k)).map((n) => n.body), ['سارة فتح تواصلًا معك من خلال ملفك في مقاولون']);
      assert.deepEqual((await app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers: who.k.headers })).json(), before);
    } finally { await app.close(); }
  });
});
