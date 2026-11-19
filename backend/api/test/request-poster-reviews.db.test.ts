// منصة مقاولون — G2's list over HTTP (0391; owner, 9 Nov, items 15 and 17: "a rate and comment"): D2's `posterReviews`,
// the newest three of a project customer's ratings as a customer, and GET /requests/:slugOrId/poster-reviews, the rest a
// page at a time. Never the reviewer, the customer, nor a review's id.
//
// What the door LISTS is proved in `backend/db/test/0391_a_requests_poster_shows_their_reviews.test.mjs`. This file
// proves the ROUTES: the two read the same reviews the same way, page without a gap, 404 where D2 does, and refuse a
// cursor or a limit they did not mean.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { generateKeyPairSync } from 'node:crypto';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { posterReviews } from '../../core/src/request-detail.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt: a customer, two contractors who rated them, an unrated customer.
const CUSTOMER = '+966552183904', A = '+966552183905', B = '+966552183906', UNRATED = '+966552183907';
const PHONES = [CUSTOMER, A, B, UNRATED];
const NAMES = { customer: 'عميل القائمة', a: 'مقاول القائمة الأول', b: 'مقاول القائمة الثاني', unrated: 'عميل بلا تقييم' };
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
let auth: AuthDeps;
const ids: Record<string, string> = {};
const reviewIds: string[] = [];
let rated = '', other = '', unrated = '', gone = '';
async function asEtl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function asApp(who: string, sql: string, params: unknown[] = []): Promise<void> {
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await c.query(sql, params); await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
const clean = () => asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
let n = 0;
const project = async (customer: string): Promise<string> => (await owner!.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'ترميم واجهة منزل من دورين', 'open', now(), now()) RETURNING id`,
  [customer, `g2-list-api-${process.pid}-${++n}`])).rows[0].id as string;
/** A finished hire of `contractor` on a new project of the customer, and the contractor's review of them on it. */
async function rate(contractor: string, stars: number, body: string): Promise<void> {
  const req = await project(ids.customer);
  const q = (await owner!.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await asEtl('SELECT request_complete($1)', [req]);   // an ended hire, as history (0491)
  await asApp(contractor, 'SELECT review_write($1, $2, $3, $4, NULL)', [ids.customer, req, stars, body]);
  reviewIds.push((await owner!.query('SELECT id FROM reviews WHERE rater_id = $1 AND subject_id = $2 ORDER BY written_at DESC LIMIT 1',
    [contractor, ids.customer])).rows[0].id);
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'none', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    const role: Record<string, string> = { customer: 'customer', a: 'contractor', b: 'contractor', unrated: 'customer' };
    const phone: Record<string, string> = { customer: CUSTOMER, a: A, b: B, unrated: UNRATED };
    for (const k of Object.keys(role)) {
      ids[k] = (await owner.query('INSERT INTO accounts (phone, name, is_canary, signed_up_as) VALUES ($1, $2, true, $3) RETURNING id',
        [phone[k], NAMES[k as keyof typeof NAMES], role[k]])).rows[0].id as string;
      if (role[k] === 'contractor') await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
    }
    // Five ratings, newest last: the customer answers the second.
    await rate(ids.a, 4, 'عميل متعاون وواضح');
    await rate(ids.b, 2.5, '');
    await rate(ids.a, 5, 'دفع في الوقت');
    await rate(ids.b, 3, 'تأخر في الرد');
    await rate(ids.a, 4.5, 'أنصح بالعمل معه');
    await asApp(ids.customer, 'SELECT review_reply($1, $2)', [reviewIds[1], 'تأخرت المواد من المورد']);
    rated = await project(ids.customer);
    other = await project(ids.customer);
    unrated = await project(ids.unrated);
    gone = await project(ids.customer);
    await asEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type Item = { rate: number; body: string; reply: string | null; repliedAt: string | null; writtenAt: string; legacy: boolean };
const brief = (items: Item[]) => items.map((r) => `${r.rate} ${r.body}${r.reply ? ` / ${r.reply}` : ''}`);
const NEWEST_FIRST = ['4.5 أنصح بالعمل معه', '3 تأخر في الرد', '5 دفع في الوقت', '2.5  / تأخرت المواد من المورد', '4 عميل متعاون وواضح'];

describe('G2\'s list over HTTP (0391)', () => {
  test('D2 carries the newest three, each a rate and its comment and the customer\'s reply, and a cursor to the rest', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const d2 = await app.inject({ method: 'GET', url: `/api/v1/requests/${rated}`, headers: APP });
      assert.equal(d2.statusCode, 200);
      const { posterReviews, posterRating } = d2.json();
      assert.deepEqual(posterRating, { average: 3.8, count: 5 });
      assert.deepEqual(brief(posterReviews.items), NEWEST_FIRST.slice(0, 3));
      assert.equal(typeof posterReviews.nextCursor, 'string');
      // «عرض المزيد»: the rest, and nothing after.
      const more = await app.inject({ method: 'GET', url: `/api/v1/requests/${rated}/poster-reviews?cursor=${encodeURIComponent(posterReviews.nextCursor)}`, headers: APP });
      assert.equal(more.statusCode, 200);
      assert.deepEqual(brief(more.json().items), NEWEST_FIRST.slice(3));
      assert.equal(more.json().nextCursor, null);
      // The two read one review the same way: D2's jsonb and the page's rows, item for item.
      const first3 = await app.inject({ method: 'GET', url: `/api/v1/requests/${rated}/poster-reviews?limit=3`, headers: APP });
      assert.deepEqual(first3.json().items, posterReviews.items);
      assert.equal(first3.json().nextCursor, posterReviews.nextCursor);
      const answered = posterReviews.items.find((r: Item) => r.reply !== null) ?? more.json().items.find((r: Item) => r.reply !== null);
      assert.match(answered.repliedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
      for (const r of [...posterReviews.items, ...more.json().items]) assert.match(r.writtenAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
      // Every project of the customer lists the same.
      const theirs = await app.inject({ method: 'GET', url: `/api/v1/requests/${other}`, headers: APP });
      assert.deepEqual(theirs.json().posterReviews.items, posterReviews.items);
    } finally { await app.close(); }
  });

  test('a page at a time: one review a page walks the whole list once, in order, and stops', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let i = 0; i < 8; i++) {
        const url: string = `/api/v1/requests/${rated}/poster-reviews?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const res: { statusCode: number; json(): { items: Item[]; nextCursor: string | null } } =
          await app.inject({ method: 'GET', url, headers: APP });
        assert.equal(res.statusCode, 200);
        seen.push(...brief(res.json().items));
        cursor = res.json().nextCursor;
        if (cursor === null) break;
      }
      assert.deepEqual(seen, NEWEST_FIRST);
      const whole = await app.inject({ method: 'GET', url: `/api/v1/requests/${rated}/poster-reviews`, headers: APP });
      assert.deepEqual(brief(whole.json().items), NEWEST_FIRST);
      assert.equal(whole.json().nextCursor, null);
    } finally { await app.close(); }
  });

  test('never the reviewer, the customer, nor a review\'s id: not in D2\'s body nor the page\'s', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const bodies = [
        (await app.inject({ method: 'GET', url: `/api/v1/requests/${rated}`, headers: APP })).body,
        (await app.inject({ method: 'GET', url: `/api/v1/requests/${rated}/poster-reviews`, headers: APP })).body,
      ];
      // The control: the comments are there, so the bodies are the ones that would carry a leak.
      for (const b of bodies) assert.ok(b.includes('تأخر في الرد'));
      const secrets = [ids.a, ids.b, ids.customer, NAMES.a, NAMES.b, NAMES.customer, ...reviewIds];
      for (const b of bodies) assert.deepEqual(secrets.filter((s) => b.includes(s)), []);
      // A cursor is base64url JSON and carries the last review's id: it is the page's key, as every list's is. The
      // items do not, and nothing else does.
      const page = JSON.parse(bodies[1]);
      assert.deepEqual(Object.keys(page.items[0]).sort(), ['body', 'legacy', 'rate', 'repliedAt', 'reply', 'writtenAt']);
    } finally { await app.close(); }
  });

  test('nobody\'s ratings yet: an empty list on D2 and on the page', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const d2 = await app.inject({ method: 'GET', url: `/api/v1/requests/${unrated}`, headers: APP });
      assert.deepEqual(d2.json().posterReviews, { items: [], nextCursor: null });
      const page = await app.inject({ method: 'GET', url: `/api/v1/requests/${unrated}/poster-reviews`, headers: APP });
      assert.equal(page.statusCode, 200);
      assert.deepEqual(page.json(), { items: [], nextCursor: null });
    } finally { await app.close(); }
  });

  test('404 where D2 is 404: a deleted project, and none at all', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      for (const id of [gone, '01890a5d-ac96-774b-bcce-b30209a00391', 'no-such-slug']) {
        const d2 = await app.inject({ method: 'GET', url: `/api/v1/requests/${id}`, headers: APP });
        const page = await app.inject({ method: 'GET', url: `/api/v1/requests/${id}/poster-reviews`, headers: APP });
        assert.deepEqual([d2.statusCode, page.statusCode, page.json().error.code], [404, 404, 'not_found'], id);
      }
    } finally { await app.close(); }
  });

  // The site's «عرض المزيد» calls core's read straight (webapp morePosterReviews), with no route resolving the project
  // first, so the read itself must list nothing D2 would not show: it reads the project through request_shown, as the
  // caller. Here as a guest, the pool with no account, as the site's public reader is (mut21's survivor: the read
  // taken from requests instead passed every route test above, since the route 404s first).
  test('core\'s read, with no route before it, lists nothing for a project D2 would not show', async (t) => {
    if (needDb(t)) return;
    const shown = await posterReviews(pool!, rated, { limit: 50 });
    assert.deepEqual(shown && brief(shown.items as Item[]), NEWEST_FIRST, 'the control: a project D2 shows lists all five');
    assert.equal(await posterReviews(pool!, gone, { limit: 50 }), null, 'a deleted project of the same customer');
    assert.equal(await posterReviews(pool!, '01890a5d-ac96-774b-bcce-b30209a00391', { limit: 50 }), null, 'no project');
  });

  test('400 for a cursor it did not mint or a limit it does not take', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const base = `/api/v1/requests/${rated}/poster-reviews`;
      const at = (q: string) => app.inject({ method: 'GET', url: `${base}?${q}`, headers: APP });
      const bad = [
        'cursor=nonsense',
        `cursor=${encodeCursor('rating', '4.5', reviewIds[0])}`,          // another order's
        `cursor=${encodeCursor('newest', null, reviewIds[0])}`,           // no key
        `cursor=${encodeCursor('newest', '30 February', reviewIds[0])}`,  // not a time
        'limit=0', `limit=51`, 'limit=two', 'sort=rating',
      ];
      const got = [];
      for (const q of bad) {
        const r = await at(q);
        got.push(`${q.slice(0, 12)} ${r.statusCode}${q.startsWith('cursor') ? ` ${r.json().error.code}` : ''}`);
      }
      assert.deepEqual(got, bad.map((q) => `${q.slice(0, 12)} 400${q.startsWith('cursor') ? ' bad_cursor' : ''}`));
      // The control: a cursor it minted is taken.
      const ok = await at(`limit=2`);
      assert.equal((await at(`cursor=${encodeURIComponent(ok.json().nextCursor)}`)).statusCode, 200);
      assert.equal((await at('limit=50')).statusCode, 200);
    } finally { await app.close(); }
  });
});
