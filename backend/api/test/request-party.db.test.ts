// منصة مقاولون — H5-1b-2 over HTTP: D2 answers a project's parties after it leaves the open board.
//
// The customer and every contractor who quoted — a pending quote, a withdrawn one, the hire — open
// a project that is closed, hired or finished: its state, the description and every answer, and no
// location. Nobody else does — a contractor who never quoted, another customer, a guest get the
// board's one answer, 404. Pending, rejected and withdrawn projects are never a party read. The
// description is still the function's to give. And core's public read — the website's — is
// untouched: it never answers a party's row.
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
import { requestById, resolveRequest, partyRequestById } from '../../core/src/request-detail.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const CUSTOMER = '+966552160047', QUOTER = '+966552160048', LEAVER = '+966552160049', STRANGER = '+966552160050', BROWSER = '+966552160051';
const PHONES = [CUSTOMER, QUOTER, LEAVER, STRANGER, BROWSER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, quoter: Who, leaver: Who, stranger: Who, browser: Who;
let city = 0, trade = 0;
// Each project its own words: D3 refuses a second project from one customer with the same trades
// and near-identical words inside a day.
const CLOSED_DETAILS = 'تركيب مصعد منزلي لثلاثة أدوار مع أعمال الباطون';
const HIRED_DETAILS = 'عزل مائي لسطح الفيلا ومعالجة تسريبات الخزان العلوي';
const PENDING_DETAILS = 'تنسيق حديقة منزلية وزراعة نجيل طبيعي وشبكة ري';
const NOTES = 'البوابة الخلفية مفتوحة بعد العصر';
const SPECS = { accessNotes: NOTES, floors: 2, truckAccess: true };
// A person's pin: never on a project's page, the party's included.
const PIN = 'https://maps.app.goo.gl/PARTY-PIN-SENTINEL';
let closedId = '', closedSlug = '', hiredId = '', pendingId = '';

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query(
    `DELETE FROM rate_limits WHERE scope = 'quote_withdraw' AND key IN (SELECT a.id::text FROM applications a
       JOIN accounts c ON c.id = a.contractor_id WHERE c.phone = ANY($1))`, [PHONES]);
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
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = serve();
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    const post = async (details: string): Promise<string> => {
      const made = await first.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
        payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
      assert.equal(made.statusCode, 200, made.body);
      return made.json().id as string;
    };
    const open = async (id: string): Promise<string> => (await owner!.query(
      `UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now(), location_url = $3,
              project_type_key = 'structure', contract_scope = 'supplyAndInstall', specs = $2::jsonb
        WHERE id = $1 RETURNING slug`, [id, JSON.stringify(SPECS), PIN])).rows[0].slug as string;
    const quote = async (who: Who, id: string) => {
      const res = await first.inject({ method: 'PUT', url: `/api/v1/requests/${id}/applications/me`, headers: who.headers,
        payload: { message: 'عرض سعر', price: 15000 } });
      assert.equal(res.statusCode, 200, res.body);
    };
    try {
      customer = await signIn(CUSTOMER, 'عميل', false);
      browser = await signIn(BROWSER, 'عميل آخر', false);
      quoter = await signIn(QUOTER, 'مقاول قدّم', true);
      leaver = await signIn(LEAVER, 'مقاول سحب', true);
      stranger = await signIn(STRANGER, 'مقاول غريب', true);
      closedId = await post(CLOSED_DETAILS); closedSlug = await open(closedId);
      hiredId = await post(HIRED_DETAILS); await open(hiredId);
      pendingId = await post(PENDING_DETAILS);
      await quote(quoter, closedId); await quote(leaver, closedId); await quote(quoter, hiredId);
      const back = await first.inject({ method: 'DELETE', url: `/api/v1/requests/${closedId}/applications/me`, headers: leaver.headers });
      assert.equal(back.statusCode, 204, back.body);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
const page = (app: Server, address: string, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: `/api/v1/requests/${address}`, headers });
const session = async (who: Who) => (await owner!.query(
  'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;

describe('H5-1b-2: a project off the board is its parties\' to open (D2)', () => {
  test('CLOSED: its customer, a pending quote\'s contractor and a withdrawn quote\'s read it — its state, the description, every answer, and no location — by id and by slug, per caller', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const shut = await app.inject({ method: 'POST', url: `/api/v1/requests/${closedId}/status`, headers: customer.headers, payload: { status: 'closed' } });
      assert.equal(shut.statusCode, 200, shut.body);
      for (const [label, who] of [['the customer', customer], ['a pending quote\'s contractor', quoter], ['a withdrawn quote\'s contractor', leaver]] as const) {
        const res = await page(app, closedId, who.headers);
        assert.equal(res.statusCode, 200, `${label}: ${res.body}`);
        const body = res.json();
        assert.deepEqual([body.id, body.status, body.details], [closedId, 'closed', CLOSED_DETAILS], label);
        assert.deepEqual(body.specs, SPECS, `${label}: the answers`);
        assert.deepEqual(body.trades, [trade], label);
        // THE RAW BODY: no pin, no customer, whatever the schema would have dropped.
        assert.ok(!res.body.includes('PARTY-PIN-SENTINEL'), `${label}: the customer's pin reached the page`);
        assert.ok(!res.body.includes(customer.id), `${label}: the customer's id reached the page`);
        assert.equal(res.headers['cache-control'], 'private, no-cache', `${label}: a party's page is cached for others`);
      }
      const bySlug = await page(app, closedSlug, quoter.headers);
      assert.equal(bySlug.statusCode, 200, bySlug.body);
      assert.equal(bySlug.json().status, 'closed');
    } finally { await app.close(); }
  });

  test('NOBODY ELSE: a contractor who never quoted, another customer and a guest get the board\'s one answer, 404 — and a token that does not verify is still a 401', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [label, headers] of [['a contractor who never quoted', stranger.headers], ['another customer', browser.headers], ['a guest', APP]] as const) {
        const res = await page(app, closedId, headers);
        assert.deepEqual([res.statusCode, res.json().error?.code], [404, 'not_found'], label);
        assert.equal((await page(app, closedSlug, headers)).statusCode, 404, `${label}, by slug`);
      }
      assert.equal((await page(app, closedId, { ...APP, authorization: 'Bearer not.a.token' })).statusCode, 401);
    } finally { await app.close(); }
  });

  test('THE DESCRIPTION IS STILL THE FUNCTION\'S TO GIVE: a party whose contractor profile is gone reads what a stranger reads on the board', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query('DELETE FROM contractor_profiles WHERE account_id = $1', [leaver.id]);
      const res = await page(app, closedId, leaver.headers);
      assert.equal(res.statusCode, 200, 'a party with a quote on the project is still a party');
      const body = res.json();
      assert.equal(body.details, null, 'the description reached somebody `request_details_visible` refuses');
      assert.deepEqual(body.specs, { floors: 2, truckAccess: true }, 'the text answer reached them');
      assert.equal(body.status, 'closed');
    } finally { await app.close(); }
  });

  test('HIRED, THEN FINISHED: the parties read `inProgress`, then `completed`; a contractor who never quoted reads nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const quoteId = (await owner!.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [hiredId, quoter.id])).rows[0].id as string;
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [customer.id]);
      await owner!.query("SELECT application_decide($1, 'approved'::application_status)", [quoteId]);
      await owner!.query('COMMIT');
      for (const who of [customer, quoter]) {
        const res = await page(app, hiredId, who.headers);
        assert.deepEqual([res.statusCode, res.json().status, res.json().details], [200, 'inProgress', HIRED_DETAILS]);
      }
      assert.equal((await page(app, hiredId, stranger.headers)).statusCode, 404);
      // Finished — set as the completion door leaves it; the door itself wants a paid plan.
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [hiredId]);
      await owner!.query('COMMIT');
      const done = await page(app, hiredId, quoter.headers);
      assert.deepEqual([done.statusCode, done.json().status], [200, 'completed']);
    } finally { await app.close(); }
  });

  test('NEVER A PARTY READ: a project still pending, one rejected, one withdrawn — the customer\'s own are D10\'s', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.equal((await page(app, pendingId, customer.headers)).statusCode, 404, 'a pending project');
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [pendingId]);
      await owner!.query('COMMIT');
      assert.equal((await page(app, pendingId, customer.headers)).statusCode, 404, 'a rejected project');
      const gone = await app.inject({ method: 'DELETE', url: `/api/v1/requests/${closedId}`, headers: customer.headers });
      assert.equal(gone.statusCode, 204, gone.body);
      for (const who of [customer, quoter]) assert.equal((await page(app, closedId, who.headers)).statusCode, 404, 'a withdrawn project');
    } finally { await app.close(); }
  });

  test('THE CUSTOMER MUST BE LIVE: a deleted customer\'s project is no party\'s page — the hired contractor\'s included — and it is theirs again when the account is (rev, H5-1b-2)', async (t) => {
    if (needDb(t)) return; const app = serve();
    const live = async (deleted: boolean) => {
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query(`UPDATE accounts SET deleted_at = ${deleted ? 'now()' : 'NULL'} WHERE id = $1`, [customer.id]);
      await owner!.query('COMMIT');
    };
    try {
      await live(true);
      assert.equal((await page(app, hiredId, quoter.headers)).statusCode, 404, 'a gone customer\'s project reached a party');
      await live(false);
      assert.equal((await page(app, hiredId, quoter.headers)).statusCode, 200, 'the control: the same party, the customer live');
    } finally { await live(false); await app.close(); }
  });

  test('CORE\'S PUBLIC READ — THE WEBSITE\'S — IS UNTOUCHED: it answers null for the finished project even as its party, and the party read answers', async (t) => {
    if (needDb(t)) return;
    const actor = { role: 'user' as const, accountId: quoter.id, sessionId: await session(quoter) };
    const got = await withActor(pool!, actor, async (tx) => ({
      page: await requestById(tx, hiredId), address: await resolveRequest(tx, hiredId), party: await partyRequestById(tx, hiredId),
    }));
    assert.equal(got.page, null, 'the website\'s read answered a party\'s row');
    assert.equal(got.address, null);
    assert.equal(got.party?.status, 'completed', 'the control: the party read does answer, as this caller');
  });
});
