// منصة مقاولون — G5: the four moderator queues' history tabs over HTTP (?status=published|rejected|all, ?cursor=,
// {items, nextCursor}), as the elevated moderator; pending unchanged and answering nextCursor null. That each tab is read
// through an index naming it is admin-lists.db.test.ts's.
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
// Declared in backend/etl/fixtures/known-numbers.txt.
const MOD = '+966552183696', POSTER = '+966552183697';
const TAG = 'g5-history-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let me = { id: '', headers: {} as Record<string, string> }, poster = '';

async function etl(work: () => Promise<void>): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [MOD]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [MOD]);
  await etl(async () => { await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[MOD, POSTER]]); });
}
// Each table: two of each moderation status, a minute apart, so the order and the pages are measurable. The newest
// changed is the last written: «الكل» runs rejected, approved, pending, rejected, approved, pending from the top.
const AT = (i: number) => `'2099-03-01T00:00:00+03:00'::timestamptz + make_interval(mins => ${i})`;
const STATES = ['pending', 'approved', 'rejected', 'pending', 'approved', 'rejected'];
async function fixture(): Promise<void> {
  await etl(async () => {
    for (const [i, s] of STATES.entries()) {
      // A decided row carries when it was reviewed (listings_check6 and its siblings).
      const reviewed = s === 'pending' ? 'NULL' : AT(i);
      await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, posted_at, updated_at, reviewed_at)
        VALUES ($1, $2, $3, 'cement', 'wantedBuy', 'wanted', $4::moderation_status, ${AT(i)}, ${AT(i)}, ${reviewed})`, [poster, `${TAG}l-${i}`, `${TAG}${s}-${i}`, s]);
      await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, posted_at, updated_at, reviewed_at)
        VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', $4::moderation_status, ${AT(i)}, ${AT(i)}, ${reviewed})`, [poster, `${TAG}p-${i}`, `${TAG}${s}-${i}`, s]);
      await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, status, posted_at, updated_at, reviewed_at)
        VALUES ($1, $2, $3, $4::moderation_status, ${AT(i)}, ${AT(i)}, ${reviewed})`, [poster, `${TAG}a-${i}`, `${TAG}${s}-${i}`, s]);
      const rs = s === 'approved' ? 'open' : s;
      await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at, updated_at, reviewed_at)
        VALUES ($1, $2, $3, $4::request_status, ${AT(i)}, CASE WHEN $4 = 'open' THEN ${AT(i)} END, ${AT(i)}, ${reviewed})`, [poster, `${TAG}r-${i}`, `${TAG}${rs}-${i}`, rs]);
    }
    // A closed project: in «الكل», in no other tab.
    await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at, updated_at)
      VALUES ($1, $2, $3, 'closed', ${AT(10)}, ${AT(10)}, ${AT(10)})`, [poster, `${TAG}r-closed`, `${TAG}closed-10`]);
    await owner!.query(`UPDATE requests SET reviewed_at = ${AT(10)} WHERE slug = $1`, [`${TAG}r-closed`]);
    // A deleted row in each, the newest of all, rejected: in no tab.
    await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, posted_at, updated_at, reviewed_at, deleted_at)
      VALUES ($1, $2, $3, 'cement', 'wantedBuy', 'wanted', 'rejected', ${AT(20)}, ${AT(20)}, ${AT(20)}, ${AT(20)})`, [poster, `${TAG}l-gone`, `${TAG}gone-20`]);
    await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, posted_at, updated_at, reviewed_at, deleted_at)
      VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', 'rejected', ${AT(20)}, ${AT(20)}, ${AT(20)}, ${AT(20)})`, [poster, `${TAG}p-gone`, `${TAG}gone-20`]);
    await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, status, posted_at, updated_at, reviewed_at, deleted_at)
      VALUES ($1, $2, $3, 'rejected', ${AT(20)}, ${AT(20)}, ${AT(20)}, ${AT(20)})`, [poster, `${TAG}a-gone`, `${TAG}gone-20`]);
    await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, posted_at, updated_at, reviewed_at, deleted_at)
      VALUES ($1, $2, $3, 'rejected', ${AT(20)}, ${AT(20)}, ${AT(20)}, ${AT(20)})`, [poster, `${TAG}r-gone`, `${TAG}gone-20`]);
  });
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    const id = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف', true) RETURNING id", [MOD])).rows[0].id as string;
    poster = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'معلن', true) RETURNING id", [POSTER])).rows[0].id as string;
    const first = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: MOD }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: MOD, code: sent.get(MOD) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    await first.close();
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
    await fixture();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const elevate = async () => {
  const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [me.id])).rows[0].id;
  await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [me.id, session]);
};
type Page = { items: Array<{ id: string; status: string; title?: string; details?: string }>; nextCursor: string | null };
const QUEUES = [
  { url: '/api/v1/admin/listings', published: 'approved', label: (i: Page['items'][number]) => i.title },
  { url: '/api/v1/admin/properties', published: 'approved', label: (i: Page['items'][number]) => i.title },
  { url: '/api/v1/admin/ads', published: 'approved', label: (i: Page['items'][number]) => i.title },
  { url: '/api/v1/admin/requests', published: 'open', label: (i: Page['items'][number]) => i.details },
] as const;
/** Every page of a tab, followed by its cursors, as the fixture's labels in order. */
async function walk(app: ReturnType<typeof buildServer>, url: string, q: string, label: (i: Page['items'][number]) => string | undefined): Promise<string[]> {
  const out: string[] = [];
  let cursor: string | null = null;
  for (let n = 0; n < 20; n++) {
    const res: { statusCode: number; body: string; json(): unknown } = await app.inject({ method: 'GET', url: `${url}?${q}&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, headers: me.headers });
    assert.equal(res.statusCode, 200, `${url}?${q}: ${res.body}`);
    const page = res.json() as Page;
    out.push(...page.items.map(label).filter((s): s is string => typeof s === 'string' && s.startsWith(TAG)));
    if (page.nextCursor === null) return out;
    cursor = page.nextCursor;
  }
  throw new Error('the pages did not end');
}

describe('G5 the queues\' history tabs', () => {
  test('each tab, newest changed first, paged to its end; «الكل» holds every status, a closed project too', async (t) => {
    if (needDb(t)) return;
    await elevate();
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    try {
      for (const q of QUEUES) {
        const p = q.published;
        const s = (st: string) => (st === 'approved' ? p : st);
        assert.deepEqual(await walk(app, q.url, 'status=published', q.label), [`${TAG}${p}-4`, `${TAG}${p}-1`], `${q.url} published`);
        assert.deepEqual(await walk(app, q.url, 'status=rejected', q.label), [`${TAG}rejected-5`, `${TAG}rejected-2`], `${q.url} rejected`);
        const all = [...STATES.keys()].reverse().map((i) => `${TAG}${s(STATES[i])}-${i}`);
        assert.deepEqual(await walk(app, q.url, 'status=all', q.label), q.url.endsWith('requests') ? [`${TAG}closed-10`, ...all] : all, `${q.url} all`);
      }
    } finally { await app.close(); }
  });

  test('pending keeps its queue — oldest first, unpaged — and answers nextCursor null; a cursor there, a cursor from another tab or a forged one is 400 bad_cursor', async (t) => {
    if (needDb(t)) return;
    await elevate();
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    try {
      for (const q of QUEUES) {
        for (const url of [q.url, `${q.url}?status=pending`]) {
          const res = await app.inject({ method: 'GET', url, headers: me.headers });
          const page = res.json() as Page;
          assert.equal(res.statusCode, 200, url);
          assert.equal(page.nextCursor, null, `${url} answered a cursor`);
          const mine = page.items.map(q.label).filter((s) => s?.startsWith(TAG));
          assert.deepEqual(mine, [`${TAG}pending-0`, `${TAG}pending-3`], `${url}: oldest first`);
        }
        const first = (await app.inject({ method: 'GET', url: `${q.url}?status=rejected&limit=1`, headers: me.headers })).json() as Page;
        assert.ok(first.nextCursor, 'CONTROL: the rejected tab has a second page');
        for (const bad of [`status=pending&cursor=${encodeURIComponent(first.nextCursor!)}`, `cursor=${encodeURIComponent(first.nextCursor!)}`,
          `status=all&cursor=${encodeURIComponent(first.nextCursor!)}`, 'status=rejected&cursor=not-a-cursor']) {
          const res = await app.inject({ method: 'GET', url: `${q.url}?${bad}`, headers: me.headers });
          assert.equal(res.statusCode, 400, `${q.url}?${bad}`);
          assert.equal(res.json().error?.code ?? res.json().code, 'bad_cursor', `${q.url}?${bad}: ${res.body}`);
        }
        for (const s of ['approved', 'open', 'closed']) {
          assert.equal((await app.inject({ method: 'GET', url: `${q.url}?status=${s}`, headers: me.headers })).statusCode, 400, `${q.url} accepted the status ${s}, not a tab`);
        }
      }
    } finally { await app.close(); }
  });

  test('a moderator without the step-up reads no tab', async (t) => {
    if (needDb(t)) return;
    await owner!.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL', [me.id]);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    try {
      for (const q of QUEUES) for (const s of ['published', 'rejected', 'all']) {
        assert.equal((await app.inject({ method: 'GET', url: `${q.url}?status=${s}`, headers: me.headers })).statusCode, 403, `${q.url}?status=${s}`);
      }
    } finally { await app.close(); }
  });
});
