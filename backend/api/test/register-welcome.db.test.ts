// منصة مقاولون — W-8i over HTTP: an account made by A3 finds the welcome in its inbox (K1) and on its badge (K2), the
// copy by role, as both front ends wrote it on Firebase — and a welcome the door cannot write does not fail the sign-up.
// The door's own rules (once, only in the transaction that made the account, nothing from the ETL) are held in
// backend/db/test/0343_a_new_account_is_welcomed.test.mjs.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { LEGAL, publishLegal, removeAccounts } from './legal-fixture.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
let unpublish: (() => Promise<void>) | null = null;
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: a customer, a contractor, and one
// whose welcome the door cannot write.
const C = '+966552160372', K = '+966552160373', X = '+966552160374', L = '+966552160052';
const PHONES = [C, K, X, L];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await removeAccounts(owner!, PHONES);
}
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
    unpublish = await publishLegal(owner);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) { await clean(); await unpublish?.(); } } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;

/** A1, A2 and A3 for a new number, as the app makes them; the signed-in headers. */
async function register(app: Server, phone: string, name: string, role: 'customer' | 'contractor'): Promise<Record<string, string>> {
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload, headers: APP });
  await post('/api/v1/auth/otp/request', { phone });
  const { signupToken } = (await post('/api/v1/auth/otp/verify', { phone, code: sent.get(phone) })).json();
  assert.ok(signupToken, `${phone} got no signup ticket`);
  const a3 = await post('/api/v1/auth/register', { signupToken, name, role, consents: LEGAL, adult: true });
  assert.equal(a3.statusCode, 200, `the registration was refused: ${a3.body}`);
  return { ...APP, authorization: `Bearer ${a3.json().accessToken}` };
}
const inbox = async (app: Server, headers: Record<string, string>) =>
  (await app.inject({ method: 'GET', url: '/api/v1/notifications', headers })).json().items as Record<string, unknown>[];
const badge = async (app: Server, headers: Record<string, string>) =>
  (await app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers })).json();

describe('W-8i: a new account is welcomed', () => {
  test('a customer and a contractor: the welcome in the inbox, the copy by role, opening nothing, on the badge', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const c = await register(app, C, 'سارة', 'customer');
      const items = await inbox(app, c);
      assert.equal(items.length, 1);
      const { id: _id, createdAt: _at, ...rest } = items[0];
      assert.deepEqual(rest, { type: 'system', title: 'أهلًا بك في مقاولون، سارة',
        body: 'انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم', read: false, targetType: 'account', targetId: null, applicationId: null });
      assert.deepEqual(await badge(app, c), { count: 1, capped: false });
      const k = await register(app, K, 'مؤسسة البناء', 'contractor');
      assert.deepEqual((await inbox(app, k)).map((n) => [n.title, n.body]),
        [['أهلًا بك في مقاولون، مؤسسة البناء', 'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك']]);
    } finally { await app.close(); }
  });

  test('a name of 120 characters, the route\'s most, is welcomed with the name cut at a word, with «…» (0474): its title is under the 120 a title may hold, where before the CHECK refused it and the account began with an empty inbox', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const name = 'مؤسسة عبدالرحمن بن سليمان للمقاولات العامة والترميم والتشطيبات والديكور الداخلي والخارجي وأعمال الكهرباء والسباكة والتكييف والعزل'.slice(0, 120);
      assert.equal([...name].length, 120, 'CONTROL: the name is the route\'s most');
      const l = await register(app, L, name, 'contractor');
      assert.deepEqual((await inbox(app, l)).map((n) => [n.title, n.body]),
        [['أهلًا بك في مقاولون، مؤسسة عبدالرحمن بن سليمان للمقاولات…', 'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك']]);
      assert.deepEqual(await badge(app, l), { count: 1, capped: false });
    } finally { await app.close(); }
  });

  test('A WELCOME THE DOOR CANNOT WRITE DOES NOT FAIL THE SIGN-UP: the account is made and signed in, its inbox empty', async (t) => {
    if (needDb(t)) return; const app = serve();
    const acl = async () => (await owner!.query("SELECT proacl::text FROM pg_proc WHERE proname = 'account_welcome'")).rows[0].proacl;
    const before = await acl();
    // This suite runs one file at a time (test:db's --test-concurrency=1), so withholding the door here reaches no
    // other file's sign-up; the grant is restored below and checked equal.
    await owner!.query('REVOKE EXECUTE ON FUNCTION account_welcome() FROM mokawlon_app');
    try {
      const x = await register(app, X, 'خالد', 'customer');
      assert.deepEqual(await inbox(app, x), []);
      assert.equal((await owner!.query('SELECT count(*)::int AS n FROM accounts WHERE phone = $1', [X])).rows[0].n, 1);
    } finally {
      await owner!.query('GRANT EXECUTE ON FUNCTION account_welcome() TO mokawlon_app');
      await app.close();
    }
    assert.equal(await acl(), before, 'the door\'s grant was not restored as it was');
  });
});
