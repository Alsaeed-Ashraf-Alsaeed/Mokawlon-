// منصة مقاولون — H5-0b-1 over HTTP: the projects board filters the app needs, on the real schema.
//
// Two things the Firebase board did on the phone, which the API has to do instead because it sends
// the phone no customer: «تناسب خدماتي» (any of the contractor's trades, OR a project with none —
// the back catalogue's uncategorised jobs match everyone), and hiding the projects of a customer
// the viewer BLOCKED. And the direction a block does NOT hide, because hiding it would tell a
// contractor who blocked them.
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
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const C1 = '+966552160032', C2 = '+966552160033', K = '+966552160034', K2 = '+966552160035';
const PHONES = [C1, C2, K, K2];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
/** Three trades nobody else's fixture uses, read from the catalogue's top so they are real ids. */
let A = 0, B = 0, C = 0, city = 0;
const P: Record<string, string> = {};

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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    [A, B, C] = (await owner.query('SELECT id FROM trades ORDER BY id DESC LIMIT 3')).rows.map((r) => Number(r.id));
    const first = serve();
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.c1 = await signIn(C1, 'عميل أول', false);
      who.c2 = await signIn(C2, 'عميل ثان', false);
      who.k = await signIn(K, 'مقاول', true);
      who.k2 = await signIn(K2, 'مقاول آخر', true);
      // Written as the owner, published, with exactly the trades named — the board's rows.
      const make = async (key: string, customer: string, trades: number[]) => {
        const id = (await owner!.query(
          `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, reviewed_at)
           VALUES ($1, $2, 'مشروع لاختبار عوامل التصفية', 'open', $3, now(), now()) RETURNING id`,
          [customer, `board-filter-${process.pid}-${key}`, city])).rows[0].id as string;
        for (const [i, t] of trades.entries()) {
          await owner!.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, $3)', [id, t, i + 1]);
        }
        P[key] = id;
      };
      await make('a', who.c1.id, [A]);
      await make('b', who.c1.id, [B, C]);
      await make('none', who.c1.id, []);
      // Services named on Firebase, none of them a trade: the loader marks it (0310).
      await make('unknown', who.c1.id, []);
      await owner!.query('UPDATE requests SET services_unmapped = true WHERE id = $1', [P.unknown]);
      await make('c', who.c1.id, [C]);
      await make('blocked', who.c2.id, [A]);
      // The contractor blocks the second customer; the second customer blocks the OTHER contractor.
      // Through M2, as each blocker — `blocks` refuses a block written by anyone else.
      for (const [by, whom] of [[who.k, who.c2], [who.c2, who.k2]] as const) {
        const b = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${whom.id}`, headers: by.headers });
        assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
      }
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
/** Which of THIS file's projects the board shows for [qs], as whoever [headers] say. */
async function seen(app: Server, qs: string, headers: Record<string, string>): Promise<string[]> {
  const res = await app.inject({ method: 'GET', url: `/api/v1/requests?limit=50&${qs}`, headers });
  assert.equal(res.statusCode, 200, `${qs}: ${res.body}`);
  const ids = new Set((res.json().items as { id: string }[]).map((c) => c.id));
  return Object.keys(P).filter((k) => ids.has(P[k])).sort();
}

describe('H5-0b-1: the projects board filters the app needs', () => {
  test('«تناسب خدماتي»: ANY of the contractor\'s trades, OR a project with none — and nothing in another trade', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // `b` is in B and C, so it matches through B; `c` is only C; `none` has no trade at all.
      assert.deepEqual(await seen(app, `trades=${A}&trades=${B}`, who.k2.headers), ['a', 'b', 'blocked', 'none']);
      // One trade in the list is still a list: the uncategorised come with it.
      assert.deepEqual(await seen(app, `trades=${C}`, who.k2.headers), ['b', 'c', 'none']);
    } finally { await app.close(); }
  });

  test('A PROJECT WHOSE EVERY SERVICE WAS UNKNOWN is not an uncategorised one: off every «تناسب خدماتي», on the unfiltered board — and back to "none at all" once its customer edits it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // The control beside it: `none`, which named no services, still matches every list.
      assert.deepEqual(await seen(app, `trades=${A}`, who.k2.headers), ['a', 'blocked', 'none']);
      assert.deepEqual(await seen(app, `trades=${C}`, who.k2.headers), ['b', 'c', 'none']);
      assert.ok((await seen(app, '', who.k2.headers)).includes('unknown'), 'the unfiltered board lost it');
      // D4 replaces the trades wholesale: after an edit the project names exactly what its customer
      // chose here — none — and follows this platform's rule.
      const saved = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${P.unknown}`, headers: who.c1.headers,
        payload: { details: 'مشروع لاختبار عوامل التصفية بعد التعديل', cityId: city, tradeIds: [], siteUploadIds: [], inspirationUploadIds: [] } });
      assert.equal(saved.statusCode, 200, saved.body);
      assert.equal((await owner!.query('SELECT services_unmapped AS v FROM requests WHERE id = $1', [P.unknown])).rows[0].v, false);
      assert.deepEqual(await seen(app, `trades=${A}`, who.k2.headers), ['a', 'blocked', 'none', 'unknown']);
    } finally {
      await owner!.query('UPDATE requests SET services_unmapped = true WHERE id = $1', [P.unknown]);
      await app.close();
    }
  });

  test('`trade` stays EXACT: a project with no trade is not a plumbing job', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await seen(app, `trade=${A}`, APP), ['a', 'blocked']);
      assert.deepEqual(await seen(app, `trade=${C}`, APP), ['b', 'c']);
    } finally { await app.close(); }
  });

  test('A CUSTOMER THE VIEWER BLOCKED is off the viewer\'s board — and only theirs', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await seen(app, `trade=${A}`, who.k.headers), ['a'], 'the blocked customer\'s project reached the blocker');
      assert.deepEqual(await seen(app, `trades=${A}`, who.k.headers), ['a', 'none']);
      assert.ok(!(await seen(app, '', who.k.headers)).includes('blocked'), 'the unfiltered board carried it');
      // A visitor, and a contractor who blocked nobody, see it.
      assert.ok((await seen(app, '', APP)).includes('blocked'));
      assert.ok((await seen(app, '', who.c1.headers)).includes('blocked'));
    } finally { await app.close(); }
  });

  test('ONE DIRECTION: being blocked BY a customer hides nothing — the board must not tell a contractor who blocked them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // The second customer blocked k2. Their project stays on k2's board exactly as on a visitor's.
      assert.deepEqual(await seen(app, `trade=${A}`, who.k2.headers), await seen(app, `trade=${A}`, APP));
      assert.ok((await seen(app, '', who.k2.headers)).includes('blocked'));
    } finally { await app.close(); }
  });

  test('`trade` and `trades` together are refused, not guessed between', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const res = await app.inject({ method: 'GET', url: `/api/v1/requests?trade=${A}&trades=${B}`, headers: who.k.headers });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error.code, 'validation_failed');
    } finally { await app.close(); }
  });
});
