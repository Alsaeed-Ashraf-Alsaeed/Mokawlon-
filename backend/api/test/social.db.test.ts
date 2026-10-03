// منصة مقاولون — V1/V2, L1–L3, M1–M3, N1–N4 over HTTP, against the database (batch 48, 0291).
//
// Every table here is the caller's own under RLS; this file proves the routes keep it so:
// a token is mine and forgotten on sign-out, a saved thing is listed once however often it
// is saved and is gone with the thing, a block lists a name and refuses oneself, a book is
// created-or-replaced whole with its photos in order, twenty is the shelf, and nothing of
// anybody else's is readable or deletable.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { blockedAccounts, savedIds } from '../../core/src/social.ts';
import { myIdeabooks } from '../../core/src/ideabooks.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552180126', CONTRACTOR = '+966552180127', OTHER = '+966552180128';
const PHONES = [ME, CONTRACTOR, OTHER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let me: Who, contractor: Who, other: Who;
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    const signIn = async (phone: string, name: string, isContractor: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (isContractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    me = await signIn(ME, 'أنا', false); contractor = await signIn(CONTRACTOR, 'مقاول ظاهر', true); other = await signIn(OTHER, 'آخر', false);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;

describe('push tokens (V1, V2)', () => {
  test('a token is mine and platformed; re-registering moves it; forgetting is mine only; short is 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const token = 't'.repeat(40);
      const put = (who: Record<string, string>, payload: Record<string, unknown>) => app.inject({ method: 'PUT', url: '/api/v1/push-tokens', headers: who, payload });
      const forget = (who: Record<string, string>, payload: Record<string, unknown>) => app.inject({ method: 'POST', url: '/api/v1/push-tokens/forget', headers: who, payload });
      assert.equal((await put(me.headers, { token, platform: 'android' })).statusCode, 204);
      assert.deepEqual((await owner!.query('SELECT account_id, platform::text AS platform FROM push_tokens WHERE token = $1', [token])).rows[0], { account_id: me.id, platform: 'android' });
      assert.equal((await put(other.headers, { token, platform: 'ios' })).statusCode, 204, 'a device that changes hands');
      assert.deepEqual((await owner!.query('SELECT account_id, platform::text AS platform FROM push_tokens WHERE token = $1', [token])).rows[0], { account_id: other.id, platform: 'ios' });
      assert.equal((await forget(me.headers, { token })).statusCode, 204);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM push_tokens WHERE token = $1', [token])).rows[0].count), 1, 'somebody else forgot my device');
      assert.equal((await forget(other.headers, { token })).statusCode, 204);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM push_tokens WHERE token = $1', [token])).rows[0].count), 0);
      assert.equal((await put(me.headers, { token: 'short', platform: 'web' })).statusCode, 400);
      assert.equal((await put(me.headers, { token, platform: 'blackberry' })).statusCode, 400);
      assert.equal((await put(me.headers, { platform: 'android' })).statusCode, 400, 'a register with no token');
      assert.equal((await put(me.headers, { token, platform: 'android', account: other.id })).statusCode, 400, 'nothing but the token and the platform');
      assert.equal((await forget(me.headers, {})).statusCode, 400, 'a forget with no token');
      assert.equal((await put(APP, { token, platform: 'web' })).statusCode, 401);
      assert.equal((await forget(APP, { token })).statusCode, 401);
    } finally { await app.close(); }
  });

  test('the token is never accepted from a URL: the path-carrying shapes are gone', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const token = 'u'.repeat(40);
      const viaPath = await app.inject({ method: 'PUT', url: `/api/v1/push-tokens/${token}`, headers: me.headers, payload: { platform: 'android' } });
      assert.equal(viaPath.statusCode, 404, 'a register with the token in the path');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/push-tokens/${token}`, headers: me.headers })).statusCode, 404, 'a forget with the token in the path');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM push_tokens WHERE token = $1', [token])).rows[0].count), 0, 'nothing filed from a path');
      assert.deepEqual(viaPath.json(), { error: { code: 'not_found' } }, 'the envelope, not Fastify\'s default body');
      assert.equal(viaPath.body.includes(token), false, 'the refusal does not echo the path');
    } finally { await app.close(); }
  });
});

describe('saved things (L1, L2, L3)', () => {
  test('saved once however often; listed by kind, mine only; gone with the thing; nowhere 404; myself 409', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const saveIt = (who: Who, kind: string, id: string) => app.inject({ method: 'PUT', url: `/api/v1/me/saved/${kind}/${id}`, headers: who.headers, payload: {} });
      const listIt = async (who: Who, kind: string) => (await app.inject({ method: 'GET', url: `/api/v1/me/saved/${kind}`, headers: who.headers })).json().ids as string[];
      assert.equal((await saveIt(me, 'contractor', contractor.id)).statusCode, 204);
      assert.equal((await saveIt(me, 'contractor', contractor.id)).statusCode, 204);
      assert.deepEqual(await listIt(me, 'contractor'), [contractor.id]);
      assert.deepEqual(await listIt(other, 'contractor'), []);
      assert.deepEqual(await listIt(me, 'listing'), []);
      assert.deepEqual(refusal(await saveIt(me, 'contractor', NOWHERE)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await saveIt(me, 'contractor', me.id)), { status: 409, code: 'conflict', reason: 'self' });
      assert.deepEqual(refusal(await saveIt(me, 'listing', NOWHERE)), { status: 404, code: 'not_found' });
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me/saved/goods', headers: me.headers })).statusCode, 400);
      // A request I saved goes with the request.
      const req = (await owner!.query(`INSERT INTO requests (customer_id, slug, details) VALUES ($1, 'طلب-' || gen_random_uuid()::text, 'ترميم واجهة المنزل وصبغها') RETURNING id`, [other.id])).rows[0].id as string;
      assert.equal((await saveIt(me, 'request', req)).statusCode, 204);
      assert.deepEqual(await listIt(me, 'request'), [req]);
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)"); await owner!.query('DELETE FROM requests WHERE id = $1', [req]); await owner!.query('COMMIT');
      assert.deepEqual(await listIt(me, 'request'), []);
      // Unsave, twice, and the core control.
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/saved/contractor/${contractor.id}`, headers: other.headers })).statusCode, 204, 'unsaving what is not mine is not a refusal');
      assert.deepEqual(await listIt(me, 'contractor'), [contractor.id], 'somebody else unsaved my contractor');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/saved/contractor/${contractor.id}`, headers: me.headers })).statusCode, 204);
      assert.deepEqual(await withActor(pool!, { role: 'user', accountId: me.id, sessionId: await session(me) }, (tx) => savedIds(tx, 'contractor')), []);
    } finally { await app.close(); }
  });
});

describe('blocked accounts (M1, M2, M3)', () => {
  test('a block lists the name the directory shows, refuses oneself and nobody, lifts cleanly; mine only', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const blockIt = (who: Who, id: string) => app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${id}`, headers: who.headers, payload: {} });
      const listIt = async (who: Who) => (await app.inject({ method: 'GET', url: '/api/v1/me/blocked', headers: who.headers })).json().items as { id: string; name: string }[];
      assert.equal((await blockIt(me, contractor.id)).statusCode, 204); assert.equal((await blockIt(me, contractor.id)).statusCode, 204);
      assert.equal((await blockIt(me, other.id)).statusCode, 204);
      const mine = await listIt(me);
      assert.deepEqual(mine.map((x) => x.id).sort(), [contractor.id, other.id].sort());
      assert.equal(mine.find((x) => x.id === contractor.id)!.name, 'مقاول ظاهر', 'a visible contractor\'s name is not shown');
      assert.deepEqual(await listIt(other), []);
      assert.deepEqual(refusal(await blockIt(me, me.id)), { status: 409, code: 'conflict', reason: 'self' });
      assert.deepEqual(refusal(await blockIt(me, NOWHERE)), { status: 404, code: 'not_found' });
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${contractor.id}`, headers: other.headers })).statusCode, 204);
      assert.equal((await listIt(me)).length, 2, 'somebody else lifted my block');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${contractor.id}`, headers: me.headers })).statusCode, 204);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${other.id}`, headers: me.headers })).statusCode, 204);
      assert.deepEqual(await withActor(pool!, { role: 'user', accountId: me.id, sessionId: await session(me) }, (tx) => blockedAccounts(tx)), []);
    } finally { await app.close(); }
  });
});

describe('دفاتر الأفكار (N1–N4)', () => {
  test('create-or-replace whole with the photos in order; the shelf holds twenty; a duplicate picture is 409; mine only; drop', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const put = (who: Who, id: string, body: object) => app.inject({ method: 'PUT', url: `/api/v1/me/ideabooks/${id}`, headers: who.headers, payload: body });
      const id = randomUUID();
      const photos = [{ imageUrl: 'https://files.mokawlon.com/public/images/a.webp', title: 'مطبخ', contractorName: 'مقاول ظاهر', contractorId: contractor.id, trades: ['نجارة'] },
                      { imageUrl: 'https://files.mokawlon.com/public/images/b.webp', note: 'للحديقة' }];
      const made = await put(me, id, { title: 'أفكار المطبخ', items: photos });
      assert.equal(made.statusCode, 200, made.body);
      assert.deepEqual(made.json().photos.map((p: { ordinal: number; imageUrl: string; contractorName: string; trades: string[] }) => [p.ordinal, p.imageUrl.slice(-6), p.contractorName, p.trades]),
        [[1, 'a.webp', 'مقاول ظاهر', ['نجارة']], [2, 'b.webp', '', []]]);
      // Replace whole: reversed, one dropped, one added, retitled.
      const again = await put(me, id, { title: 'المطبخ الجديد', items: [photos[1], { imageUrl: 'https://files.mokawlon.com/public/images/c.webp' }] });
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual([again.json().title, again.json().photos.map((p: { imageUrl: string }) => p.imageUrl.slice(-6))], ['المطبخ الجديد', ['b.webp', 'c.webp']]);
      assert.deepEqual(refusal(await put(me, id, { title: 'x', items: [photos[1], photos[1]] })), { status: 409, code: 'conflict', reason: 'duplicate_photo' });
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers })).json().photos.length, 2, 'a refused replace changed the book');
      // Mine only: another reads 404, replaces 404, deletes 404.
      assert.deepEqual(refusal(await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks/${id}`, headers: other.headers })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await put(other, id, { title: 'سرقة', items: [] })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await app.inject({ method: 'DELETE', url: `/api/v1/me/ideabooks/${id}`, headers: other.headers })), { status: 404, code: 'not_found' });
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers })).json().title, 'المطبخ الجديد');
      // The shelf: nineteen more, then the twenty-first is refused.
      for (let i = 0; i < 19; i++) assert.equal((await put(me, randomUUID(), { title: `دفتر ${i}`, items: [] })).statusCode, 200);
      const list = (await app.inject({ method: 'GET', url: '/api/v1/me/ideabooks', headers: me.headers })).json().items as { id: string; photos: number; coverUrl: string | null }[];
      assert.equal(list.length, 20); assert.deepEqual([list.find((b) => b.id === id)!.photos, list.find((b) => b.id === id)!.coverUrl?.slice(-6)], [2, 'b.webp']);
      assert.deepEqual(refusal(await put(me, randomUUID(), { title: 'الواحد والعشرون', items: [] })), { status: 422, code: 'shelf_full', reason: 'twenty' });
      assert.equal((await put(me, id, { title: 'تعديل لا إضافة', items: [] })).statusCode, 200, 'replacing a book counted as a new one');
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/ideabooks/${id}`, headers: me.headers })).statusCode, 204);
      assert.equal((await withActor(pool!, { role: 'user', accountId: me.id, sessionId: await session(me) }, (tx) => myIdeabooks(tx))).length, 19);
      assert.equal((await put(me, id, { title: 'x', items: [{ imageUrl: 'y' }] })).statusCode, 400, 'the schema let a bad url in');
    } finally { await app.close(); }
  });
});
