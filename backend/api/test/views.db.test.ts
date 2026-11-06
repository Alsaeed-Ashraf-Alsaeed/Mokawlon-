// منصة مقاولون — G11/H8/I7, B7 and the canary over HTTP, against the database (batch 49).
//
// A view is counted once per viewer per day and only for something on the board; a hire is
// readable by its two parties with the review entitlement per project; the canary is a
// canary account's write, and nobody else's.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { myHires } from '../../core/src/hires.ts';
import { recordView } from '../../core/src/views.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180129', CONTRACTOR = '+966552180130', PLAIN = '+966552180131';
const PHONES = [CUSTOMER, CONTRACTOR, PLAIN];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, plain: Who;
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM engagements WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const WEB = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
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
    const signIn = async (phone: string, name: string, isContractor: boolean, canary: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, $3) RETURNING id', [phone, name, canary])).rows[0].id as string;
      if (isContractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل', false, true); contractor = await signIn(CONTRACTOR, 'مقاول', true, true); plain = await signIn(PLAIN, 'عادي', false, false);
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

describe('a view is counted (G11, H8, I7)', () => {
  test('once per viewer per day, signed in or not, only for what is on the board', async (t) => {
    if (needDb(t)) return; const app = serve();
    const stamp = Date.now();
    try {
      // One live thing of each kind, and one that is not on the board.
      const ad = (await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, is_active) VALUES ($1, $2, 'إعلان', 'تفاصيل', 'offering', true) RETURNING id`, [contractor.id, `views-ad-${stamp}`])).rows[0].id as string;
      await owner!.query(`UPDATE sponsored_ads SET status = 'approved', reviewed_at = now() WHERE id = $1`, [ad]);
      const pendingAd = (await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, is_active) VALUES ($1, $2, 'إعلان معلق', 'تفاصيل', 'offering', true) RETURNING id`, [contractor.id, `views-ad-pending-${stamp}`])).rows[0].id as string;
      // A property's three-photo floor is checked at COMMIT: the row and its pictures land in one transaction.
      await owner!.query('BEGIN');
      const property = (await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, ad_license_number, ad_license_expiry)
        VALUES ($1, $2, 'فيلا في حي الورود', 'villa', 'sale', 'sale', 300, '7000099999', (now() AT TIME ZONE 'Asia/Riyadh')::date + 200) RETURNING id`, [contractor.id, `views-p-${stamp}`])).rows[0].id as string;
      for (const i of [1, 2, 3]) await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)', [property, i, `https://files.mokawlon.com/public/images/v-${i}.webp`]);
      await owner!.query('COMMIT');
      await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [property]);
      await owner!.query('BEGIN');
      const listing = (await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, quantity) VALUES ($1, $2, 'أسمنت', 'cement', 'sale', 'sale', 25, 100) RETURNING id`, [contractor.id, `views-l-${stamp}`])).rows[0].id as string;
      await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/l-1.webp')`, [listing]);
      await owner!.query('COMMIT');
      await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1`, [listing]);
      const view = (path: string, id: string, headers: Record<string, string>, viewer?: string) => app.inject({ method: 'POST', url: `/api/v1/${path}/${id}/views`, headers, payload: viewer ? { viewer } : {} });
      for (const [path, id, target] of [['ads', ad, 'sponsoredAd'], ['properties', property, 'property'], ['listings', listing, 'listing']] as [string, string, string][]) {
        // The contractor put all three on the board: their own view is not an audience (rev,
        // H5-0b-2c), and it comes first, so no earlier view of theirs can explain the `false`.
        assert.deepEqual((await view(path, id, contractor.headers)).json(), { counted: false }, `${path}: the owner's own view was counted`);
        assert.deepEqual((await view(path, id, WEB, `guest-${stamp}-${path}`)).json(), { counted: true }, `${path}: a guest's first view`);
        assert.deepEqual((await view(path, id, WEB, `guest-${stamp}-${path}`)).json(), { counted: false }, `${path}: the same guest again today`);
        assert.deepEqual((await view(path, id, plain.headers)).json(), { counted: true }, `${path}: a signed-in viewer`);
        assert.deepEqual((await view(path, id, plain.headers)).json(), { counted: false });
        assert.equal((await view(path, id, { ...APP, authorization: 'Bearer nope' })).statusCode, 401);
        assert.equal(Number((await owner!.query('SELECT views FROM content_view_counts WHERE target = $1::notification_target AND content_id = $2', [target, id])).rows[0]?.views ?? 0), 2, `${path}: the count — the owner's view is not one`);
      }
      // VIEW-COUNTS (owner, 6 Nov): the owner reads the count on their own lists and their own one-item reads, and
      // the listing's public page carries it as the property's does. Two each, read from the counter just asserted;
      // the pending advert nobody can view reads 0 (the CONTROL: a field that is always 2 would pass the rest).
      const get = async (url: string, headers: Record<string, string>) => {
        const res = await app.inject({ method: 'GET', url, headers }); assert.equal(res.statusCode, 200, `${url}: ${res.body}`); return res.json();
      };
      const itemOf = (page: { items: { id: string; views: number }[] }, id: string) => page.items.find((i) => i.id === id);
      for (const [path, id] of [['properties', property], ['listings', listing], ['ads', ad]] as [string, string][]) {
        assert.equal(itemOf(await get(`/api/v1/me/${path}`, contractor.headers), id)?.views, 2, `/me/${path}: the count on the owner's list`);
        assert.equal((await get(`/api/v1/me/${path}/${id}`, contractor.headers)).views, 2, `/me/${path}/:id: the count on the owner's own read`);
      }
      assert.equal(itemOf(await get('/api/v1/me/ads', contractor.headers), pendingAd)?.views, 0, 'an advert nobody viewed reads 0');
      assert.equal((await get(`/api/v1/me/ads/${pendingAd}`, contractor.headers)).views, 0);
      assert.equal((await get(`/api/v1/listings/${listing}`, WEB)).views, 2, "the listing's public page carries the count, as a property's does");
      // A project's count is D8's column: one signed-in view, then the customer reads it on D9 and D9's one row.
      const project = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, 'ترميم حمام', 'inProgress', now(), now()) RETURNING id`, [customer.id, `views-r-${stamp}`])).rows[0].id as string;
      assert.deepEqual((await view('requests', project, plain.headers)).json(), { counted: true });
      assert.equal(itemOf(await get('/api/v1/me/requests', customer.headers), project)?.views, 1, "/me/requests: D8's count on the customer's list");
      assert.equal((await get(`/api/v1/me/requests/${project}`, customer.headers)).views, 1);
      assert.deepEqual(refusal(await view('ads', pendingAd, WEB, `guest-${stamp}`)), { status: 404, code: 'not_found' }, 'a pending announcement was counted');
      assert.deepEqual(refusal(await view('properties', NOWHERE, WEB, `guest-${stamp}`)), { status: 404, code: 'not_found' });
      assert.equal(await withActor(pool!, { role: 'anon' }, (tx) => recordView(tx, 'sponsoredAd', pendingAd, 'x')), null);
    } finally {
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      await owner!.query("DELETE FROM content_view_counts WHERE content_id IN (SELECT id FROM sponsored_ads WHERE slug LIKE 'views-ad-%') OR content_id IN (SELECT id FROM properties WHERE slug LIKE 'views-p-%') OR content_id IN (SELECT id FROM listings WHERE slug LIKE 'views-l-%')");
      await owner!.query("DELETE FROM content_views WHERE content_id IN (SELECT id FROM sponsored_ads WHERE slug LIKE 'views-ad-%') OR content_id IN (SELECT id FROM properties WHERE slug LIKE 'views-p-%') OR content_id IN (SELECT id FROM listings WHERE slug LIKE 'views-l-%')");
      await owner!.query("DELETE FROM content_view_counts WHERE content_id IN (SELECT id FROM requests WHERE slug LIKE 'views-r-%' AND slug NOT LIKE 'views-r-lapsed-%')");
      await owner!.query("DELETE FROM content_views WHERE content_id IN (SELECT id FROM requests WHERE slug LIKE 'views-r-%' AND slug NOT LIKE 'views-r-lapsed-%')");
      await owner!.query("DELETE FROM sponsored_ads WHERE slug LIKE 'views-ad-%'"); await owner!.query("DELETE FROM properties WHERE slug LIKE 'views-p-%'"); await owner!.query("DELETE FROM listings WHERE slug LIKE 'views-l-%'");
      await owner!.query("DELETE FROM requests WHERE slug LIKE 'views-r-%' AND slug NOT LIKE 'views-r-lapsed-%'");
      await owner!.query('COMMIT'); await app.close();
    }
  });
});

describe('a browser whose access token lapsed (G11, D8; W-2z)', () => {
  test('the mark without its token is told so and counts nothing; with its token, the account is counted', async (t) => {
    if (needDb(t)) return; const app = serve();
    const stamp = Date.now();
    try {
      await owner!.query('BEGIN');
      const property = (await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, ad_license_number, ad_license_expiry)
        VALUES ($1, $2, 'فيلا في حي النرجس', 'villa', 'sale', 'sale', 300, '7000099999', (now() AT TIME ZONE 'Asia/Riyadh')::date + 200) RETURNING id`, [contractor.id, `views-p-lapsed-${stamp}`])).rows[0].id as string;
      for (const i of [1, 2, 3]) await owner!.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)', [property, i, `https://files.mokawlon.com/public/images/vl-${i}.webp`]);
      await owner!.query('COMMIT');
      await owner!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [property]);
      const project = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, 'ترميم مطبخ', 'inProgress', now(), now()) RETURNING id`, [customer.id, `views-r-lapsed-${stamp}`])).rows[0].id as string;
      const token = plain.headers.authorization.replace(/^Bearer /, '');
      for (const [path, id, target] of [['properties', property, 'property'], ['requests', project, 'request']] as [string, string, string][]) {
        const view = (cookie: string) => app.inject({ method: 'POST', url: `/api/v1/${path}/${id}/views`, headers: { ...WEB, cookie }, payload: {} });
        const counted = async () => (await owner!.query('SELECT viewer_key FROM content_views WHERE target = $1::notification_target AND content_id = $2', [target, id])).rows.map((r) => r.viewer_key);
        assert.deepEqual(refusal(await view('mk_in=1')), { status: 401, code: 'unauthenticated' }, `${path}: the lapsed sign-in was taken for a guest`);
        assert.deepEqual(await counted(), [], `${path}: a refused view was counted`);
        assert.deepEqual((await view(`mk_in=1; mk_at=${token}`)).json(), { counted: true }, `${path}: the browser with its token`);
        assert.deepEqual(await counted(), [plain.id], `${path}: counted as the account its token names`);
      }
    } finally {
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      await owner!.query("DELETE FROM content_view_counts WHERE content_id IN (SELECT id FROM properties WHERE slug LIKE 'views-p-lapsed-%' UNION ALL SELECT id FROM requests WHERE slug LIKE 'views-r-lapsed-%')");
      await owner!.query("DELETE FROM content_views WHERE content_id IN (SELECT id FROM properties WHERE slug LIKE 'views-p-lapsed-%' UNION ALL SELECT id FROM requests WHERE slug LIKE 'views-r-lapsed-%')");
      await owner!.query("DELETE FROM properties WHERE slug LIKE 'views-p-lapsed-%'"); await owner!.query("DELETE FROM requests WHERE slug LIKE 'views-r-lapsed-%'");
      await owner!.query('COMMIT'); await app.close();
    }
  });
});

describe('have we worked together (B7)', () => {
  test('the engagements between us with the review entitlement; nobody else\'s; none is an empty answer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, 'hire-' || gen_random_uuid()::text, 'ترميم واجهة المنزل', 'inProgress', now(), now()) RETURNING id`, [customer.id])).rows[0].id as string;
      const eng = (await owner!.query('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3) RETURNING id', [req, customer.id, contractor.id])).rows[0].id as string;
      const none = (await app.inject({ method: 'GET', url: `/api/v1/me/hires/${NOWHERE}`, headers: customer.headers })).json();
      assert.deepEqual(none, { hired: false, hires: [] });
      const mine = (await app.inject({ method: 'GET', url: `/api/v1/me/hires/${contractor.id}`, headers: customer.headers })).json();
      assert.equal(mine.hired, true); assert.equal(mine.hires.length, 1);
      assert.deepEqual([mine.hires[0].engagementId, mine.hires[0].requestId, mine.hires[0].completedAt, mine.hires[0].reviewId, mine.hires[0].role, typeof mine.hires[0].canReview], [eng, req, null, null, 'customer', 'boolean']);
      // The other side (49 fix, c8): the contractor asking about their customer sees the same
      // engagement from their side, with the entitlement to rate the customer (0272) answered.
      const theirs = (await app.inject({ method: 'GET', url: `/api/v1/me/hires/${customer.id}`, headers: contractor.headers })).json();
      assert.equal(theirs.hired, true, 'the contractor was told they never worked with their customer');
      assert.deepEqual([theirs.hires[0].engagementId, theirs.hires[0].role, typeof theirs.hires[0].canReview], [eng, 'contractor', 'boolean']);
      // Asking about oneself: nothing (no party row has me as my own counterparty). A stranger: nothing.
      assert.deepEqual((await app.inject({ method: 'GET', url: `/api/v1/me/hires/${contractor.id}`, headers: contractor.headers })).json(), { hired: false, hires: [] });
      assert.deepEqual((await app.inject({ method: 'GET', url: `/api/v1/me/hires/${contractor.id}`, headers: plain.headers })).json(), { hired: false, hires: [] });
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/hires/${contractor.id}`, headers: APP })).statusCode, 401);
      assert.equal((await withActor(pool!, { role: 'user', accountId: plain.id, sessionId: await session(plain) }, (tx) => myHires(tx, contractor.id))).hired, false);
    } finally { await app.close(); }
  });

  test('each hire names its PROJECT — the first 200 characters of its description, to both parties — and a project the customer deleted keeps its engagement but not its text', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const long = 'ترميم شامل للواجهة الأمامية مع عزل حراري للأسطح '.repeat(8);
      assert.ok(long.length > 200, 'CONTROL: the description is longer than the cut');
      const req = (await owner!.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, 'hire-' || gen_random_uuid()::text, $2, 'inProgress', now(), now()) RETURNING id`, [customer.id, long])).rows[0].id as string;
      await owner!.query('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)', [req, customer.id, contractor.id]);
      const hireOn = async (who: typeof customer, other: string) => ((await app.inject({ method: 'GET', url: `/api/v1/me/hires/${other}`, headers: who.headers })).json().hires as Array<Record<string, unknown>>).find((h) => h.requestId === req)!;
      const cut = [...long].slice(0, 200).join('');
      assert.deepEqual([(await hireOn(customer, contractor.id)).projectSummary, (await hireOn(contractor, customer.id)).projectSummary], [cut, cut]);
      await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [req]);
      const after = await hireOn(customer, contractor.id);
      assert.deepEqual([after?.requestId, after?.projectSummary], [req, ''], 'the engagement stays; the deleted project\'s text does not');
    } finally { await app.close(); }
  });
});

describe('the canary', () => {
  test('a canary account is answered its id and writes one metered row; an ordinary account is 403', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const ok = await app.inject({ method: 'POST', url: '/api/v1/canary', headers: customer.headers, payload: {} });
      assert.equal(ok.statusCode, 200, ok.body); assert.equal(ok.json().id, customer.id); assert.ok(Date.parse(ok.json().at));
      assert.equal(Number((await owner!.query("SELECT count(*) FROM rate_limits WHERE scope = 'canary' AND key = $1", [customer.id])).rows[0].count), 1, 'the canary wrote nothing');
      assert.deepEqual(refusal(await app.inject({ method: 'POST', url: '/api/v1/canary', headers: plain.headers, payload: {} })), { status: 403, code: 'forbidden', reason: 'not_canary' });
      assert.equal((await app.inject({ method: 'POST', url: '/api/v1/canary', headers: APP, payload: {} })).statusCode, 401);
    } finally { await app.close(); }
  });
});
