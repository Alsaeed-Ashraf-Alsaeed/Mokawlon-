// منصة مقاولون — W-8i over HTTP: the badge (K2) leaves out the types the reader muted on their device, as the app's
// badge counts after its own channel switches (NotificationsCubit._applyUnread). The list (K1) does not take them: the
// app hides those rows itself. A name outside `notification_type` is a 400 by the schema, never the database's 22P02.
// And core's list of the types is the enum, read from the database that defines it.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { NOTIFICATION_TYPES } from '../../core/src/notifications.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const A = '+966552160371';
const PHONES = [A];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let a: Who;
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
    const id = (await owner.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [A, 'أحمد'])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: A }, headers: APP });
    const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: A, code: sent.get(A) }, headers: APP })).json();
    assert.ok(d.accessToken, `never signed in: ${JSON.stringify(d)}`);
    a = { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    await first.close();
    for (const type of ['system', 'system', 'newRating', 'contactRequest']) {
      await owner.query("INSERT INTO notifications (account_id, type, title, body) VALUES ($1, $2, 'عنوان', 'نص')", [id, type]);
    }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const get = (app: Server, url: string) => app.inject({ method: 'GET', url, headers: a.headers });

describe('W-8i: the badge leaves out the types the reader muted', () => {
  test('K2 counts what is not muted; nothing muted, or an empty value, counts every type', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const count = async (qs: string) => (await get(app, `/api/v1/notifications/unread${qs}`)).json();
      assert.deepEqual(await count(''), { count: 4, capped: false });
      assert.deepEqual(await count('?muted='), { count: 4, capped: false });
      assert.deepEqual(await count('?muted=system'), { count: 2, capped: false });
      assert.deepEqual(await count('?muted=system,newRating'), { count: 1, capped: false });
      assert.deepEqual(await count('?muted=system,system,newRating'), { count: 1, capped: false }, 'a name twice');
      assert.deepEqual(await count(`?muted=${NOTIFICATION_TYPES.join(',')}`), { count: 0, capped: false }, 'every type');
    } finally { await app.close(); }
  });

  test('a name outside the enum, a malformed list, or another key is a 400 that echoes nothing sent', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const qs of ['?muted=notAType', '?muted=system,', '?muted=,system', '?muted=system, newRating', '?muted=SYSTEM', '?mute=system']) {
        const res = await get(app, `/api/v1/notifications/unread${qs}`);
        assert.equal(res.statusCode, 400, `${qs}: ${res.body}`);
        assert.equal(res.json().error.code, 'validation_failed', qs);
        assert.ok(!/notAType|SYSTEM|mute=/.test(res.body), `${qs}: the body echoes what was sent: ${res.body}`);
      }
    } finally { await app.close(); }
  });

  test('THE LIST IS NOT FILTERED: K1 does not take `muted`, and shows every row', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.equal((await get(app, '/api/v1/notifications?muted=system')).statusCode, 400, 'K1 took a muted list');
      const items = (await get(app, '/api/v1/notifications')).json().items as { type: string }[];
      assert.deepEqual(items.map((n) => n.type).sort(), ['contactRequest', 'newRating', 'system', 'system']);
    } finally { await app.close(); }
  });

  test('core\'s list of the types is the database\'s enum, in its order', async (t) => {
    if (needDb(t)) return;
    const { rows } = await owner!.query("SELECT enum_range(NULL::notification_type)::text[] AS t");
    assert.deepEqual([...NOTIFICATION_TYPES], rows[0].t);
  });
});
