// منصة مقاولون — W-8f over HTTP: the sponsored strip (I1) leaves out the ads of a publisher the caller blocked, as the
// app's strip did on Firebase by the publisher's number — which I1 does not send, so the filter is the server's, the
// rule G1 and G2 follow (W-8a). The direction a block does NOT hide, because hiding it would tell a publisher who
// blocked them. A city's strip, whose filter is an OR, keeps a blocked publisher's national advert out too. And, read
// as the caller, the row policy's own and moderator arms admit nothing more than the public set: the view asks every
// liveness column itself.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { withActor } from '../../core/src/actor.ts';
import { adStrip, STRIP_MAX } from '../../core/src/ads.ts';
import { stripPass } from './strip-pass.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: the viewer who blocks, the publisher
// blocked, another publisher, another viewer, and an elevated moderator.
const V = '+966552160360', X = '+966552160361', Y = '+966552160362', W = '+966552160363', M = '+966552160364';
const PHONES = [V, X, Y, W, M];
const CITY = 3;
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; session: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
/** This file's ads: V's own (in the city), the blocked publisher X's (national), Y's (in the city); and two that are
 *  not live — X's withdrawn one and Y's hidden one, as a suspension leaves it. */
const AD: Record<string, string> = {};

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM sponsored_ads WHERE publisher_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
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
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 ORDER BY created_at DESC LIMIT 1', [id])).rows[0].id as string;
      return { id, session, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.v = await signIn(V, 'زائر يحجب');
      who.x = await signIn(X, 'معلن محجوب');
      who.y = await signIn(Y, 'معلن آخر');
      who.w = await signIn(W, 'زائر آخر');
      who.m = await signIn(M, 'مشرف');
      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [who.m.id]);
      await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
        [who.m.id, who.m.session]);
      // Live as the strip reads it: approved, active, unexpired. Since 0372 (AD-STRIP) the strip turns through every
      // live advert an hour's window at a time, so which of these is on it NOW depends on the hour and on every other
      // file's adverts: who sees what is asked of a whole pass (`passAs`), and the route of the hour. Written as the loader writes them (app.role 'etl', as ads.db.test.ts
      // does), since an author's insert is published for review; COMMITTED, since the API reads them on its own pool.
      const ad = async (key: string, by: Who, city: number | null, active = true, shown = true) => {
        await owner!.query('BEGIN');
        try {
          await owner!.query("SELECT set_config('app.role', 'etl', true)");
          AD[key] = (await owner!.query(
            `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority,
                                        status, reviewed_at, is_active, owner_visible, expires_at)
             VALUES ($1, $2, 'إعلان لاختبار الحجب', 'تفاصيل', 'offering', $3, '1000 ريال', 100,
                     'approved', now(), $4, $5, now() + interval '30 days') RETURNING id`,
            [by.id, `strip-blocks-${process.pid}-${key}`, city, active, shown])).rows[0].id as string;
          // The insert takes owner_visible from the account; the state a suspension leaves is set after it, as the
          // W-8d test sets it, on a publisher who can still sign in.
          if (!shown) await owner!.query('UPDATE sponsored_ads SET owner_visible = false WHERE id = $1', [AD[key]]);
          await owner!.query('COMMIT');
        } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      };
      await ad('v', who.v, CITY);
      await ad('x', who.x, null);
      await ad('y', who.y, CITY);
      await ad('xWithdrawn', who.x, CITY, false);
      // As a suspension leaves it: the publisher hidden, the advert otherwise live.
      await ad('yHidden', who.y, CITY, true, false);
      // V blocks X, through M2 as V — `blocks` refuses a block written by anyone else.
      const b = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
/** Which of THIS file's ads the strip turns through for [w] (a guest when null), over one whole pass. */
async function passAs(w: Who | null, city?: number): Promise<string[]> {
  const ids = new Set(await withActor(pool!, w ? { role: 'user', accountId: w.id, sessionId: w.session } : { role: 'anon' },
    (tx) => stripPass(tx, city ? { city } : {})));
  return Object.keys(AD).filter((k) => ids.has(AD[k])).sort();
}
/** What the route answers [headers] this hour, as ids; and core's window for the same caller and hour, read on either
 *  side of it — retried when an hour turned between them, which would compare two different windows. */
async function routeAndCore(app: Server, url: string, headers: Record<string, string>, w: Who | null, city?: number) {
  for (let i = 0; i < 3; i++) {
    const read = () => withActor(pool!, w ? { role: 'user', accountId: w.id, sessionId: w.session } : { role: 'anon' },
      async (tx) => ({ hour: Number((await tx.query(`SELECT floor(extract(epoch FROM now()) / 3600)::bigint AS h`)).rows[0].h),
        ids: (await adStrip(tx, { limit: STRIP_MAX, ...(city ? { city } : {}) })).map((c) => c.id) }));
    const before = await read();
    const res = await app.inject({ method: 'GET', url, headers });
    assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
    const after = await read();
    if (before.hour === after.hour) return { route: (res.json() as { id: string }[]).map((c) => c.id), core: after.ids };
  }
  throw new Error('the hour kept turning');
}
const STRIP = `/api/v1/ads/strip?limit=${STRIP_MAX}`;
const CITY_STRIP = `${STRIP}&city=${CITY}`;

describe('W-8f: a publisher the caller blocked is off their sponsored strip', () => {
  test('the strip: not to the blocker; to another caller and to a guest, all three', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await passAs(who.v), ['v', 'y'], "the blocked publisher's ad reached the blocker");
      assert.deepEqual(await passAs(who.w), ['v', 'x', 'y']);
      assert.deepEqual(await passAs(null), ['v', 'x', 'y']);
      // And the route answers each caller exactly core's window of the hour, as that caller.
      for (const [headers, w] of [[who.v.headers, who.v], [who.w.headers, who.w], [APP, null]] as const) {
        const { route, core } = await routeAndCore(app, STRIP, headers, w);
        assert.deepEqual(route, core, 'the route is not the caller\'s window of the hour');
        assert.ok(core.length > 0, 'control: an empty strip compares nothing');
      }
    } finally { await app.close(); }
  });

  test('A CITY\'S STRIP keeps the blocked publisher\'s NATIONAL ad out too — the city is an OR, bracketed after the blocks', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // The control: X's ad is national, and a city's strip serves national ads to everybody else.
      assert.deepEqual(await passAs(who.w, CITY), ['v', 'x', 'y']);
      assert.deepEqual(await passAs(null, CITY), ['v', 'x', 'y']);
      assert.deepEqual(await passAs(who.v, CITY), ['v', 'y'], "the blocked publisher's national ad passed the city's second arm");
      const { route, core } = await routeAndCore(app, CITY_STRIP, who.v.headers, who.v, CITY);
      assert.deepEqual(route, core, 'the city route is not the caller\'s window of the hour');
    } finally { await app.close(); }
  });

  test('ONE DIRECTION: the blocked publisher still sees the blocker\'s ad, so their strip says nothing about who blocked them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await passAs(who.x), ['v', 'x', 'y']);
    } finally { await app.close(); }
  });

  test('each answer is its caller\'s: kept out of shared caches, a guest\'s too; a token that does not verify is a 401, never a guest\'s strip', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const headers of [who.v.headers, APP]) {
        const res = await app.inject({ method: 'GET', url: STRIP, headers });
        assert.deepEqual([res.statusCode, res.headers['cache-control'], res.headers.vary], [200, 'private, no-cache', 'Authorization, Cookie']);
      }
      const bad = await app.inject({ method: 'GET', url: STRIP, headers: { ...APP, authorization: 'Bearer not-a-token' } });
      assert.equal(bad.statusCode, 401, bad.body);
    } finally { await app.close(); }
  });

  test('READ AS THE CALLER, the row policy admits nothing more than the view: a withdrawn ad stays off its publisher\'s strip, a hidden one off an elevated moderator\'s', async (t) => {
    if (needDb(t)) return;
    const asCaller = (w: Who) => withActor(pool!, { role: 'user', accountId: w.id, sessionId: w.session }, async (tx) => ({
      moderator: (await tx.query('SELECT app_is_moderator() AS m')).rows[0].m as boolean,
      // The control: what the row policy admits this caller to on the base table, past the view's liveness — the board
      // arm admits an approved ad of a live publisher whatever its other columns, the own arm the caller's, and the
      // moderator arm every one.
      admitted: (await tx.query('SELECT id FROM sponsored_ads WHERE id = ANY($1)', [[AD.xWithdrawn, AD.yHidden]])).rows.map((r) => String(r.id)),
      strip: new Set(await stripPass(tx)),
    }));
    const x = await asCaller(who.x);
    assert.ok(x.admitted.includes(AD.xWithdrawn), 'control: the row policy does not admit the publisher to their withdrawn ad, so this proves nothing');
    assert.ok(!x.strip.has(AD.xWithdrawn), "a withdrawn ad reached its publisher's strip");
    const m = await asCaller(who.m);
    assert.equal(m.moderator, true, 'control: the moderator is not elevated, so this proves nothing');
    assert.deepEqual(m.admitted.sort(), [AD.xWithdrawn, AD.yHidden].sort(), 'control: the row policy does not admit the moderator to both');
    assert.ok(!m.strip.has(AD.yHidden) && !m.strip.has(AD.xWithdrawn), "a hidden ad reached an elevated moderator's strip");
    assert.ok(m.strip.has(AD.v) && m.strip.has(AD.x) && m.strip.has(AD.y), 'the live ads are on the moderator\'s strip');
  });

  test('unblocked, the ad is back on the blocker\'s strip', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const u = await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      assert.ok(u.statusCode < 300, `${u.statusCode} ${u.body}`);
      assert.deepEqual(await passAs(who.v), ['v', 'x', 'y']);
    } finally {
      await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      await app.close();
    }
  });
});
