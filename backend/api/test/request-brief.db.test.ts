// منصة مقاولون — D1 and D2 over HTTP: a project's description is public (0316, the owner's answer of
// 29 September 2026, reversing H5-0a's gate), and the optional sign-in's doors still hold.
//
// These sign real people in through A1/A2 and read the real routes, on both the app's bearer path and
// the browser's cookie path. Every caller reads the description. What still turns on who is asking is
// the caller's own blocks — a customer the caller blocked is off their board — so that is what the
// doors below observe: a token that does not verify is a 401 (never a guest's answer, never the
// caller's), a cookie from another site reads as a guest, a sign-in that has ended is
// `session_revoked`, and a server with no sign-in answers a token as a guest.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { requestSitemap } from '../../core/src/requests.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const CUSTOMER = '+966552160028', BROWSER = '+966552160029', CONTRACTOR = '+966552160030', LEAVER = '+966552160031';
const PHONES = [CUSTOMER, BROWSER, CONTRACTOR, LEAVER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const other = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; token: string; headers: Record<string, string> };
let customer: Who, browser: Who, contractor: Who, leaver: Who;
let city = 0, trade = 0;
const DETAILS = 'صب سقف الملحق وتسليح الأعمدة مع توريد الحديد';
const NOTES = 'البوابة الخلفية مفتوحة بعد العصر';
// A text answer (SITE, composed for every project), an integer and a boolean beside it.
const SPECS = { accessNotes: NOTES, floors: 2, truckAccess: true };
let projectId = '', projectSlug = '';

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
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = serve();
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, token: d.accessToken, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      customer = await signIn(CUSTOMER, 'عميل', false);
      browser = await signIn(BROWSER, 'عميل آخر', false);
      contractor = await signIn(CONTRACTOR, 'مقاول', true);
      // A second contractor, whose sign-in the test below ends.
      leaver = await signIn(LEAVER, 'مقاول يغادر', true);
      const made = await first.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
        payload: { details: DETAILS, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
      assert.equal(made.statusCode, 200, made.body);
      projectId = made.json().id as string;
      projectSlug = (await owner.query(
        `UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now(),
                project_type_key = 'structure', contract_scope = 'supplyAndInstall', specs = $2::jsonb
          WHERE id = $1 RETURNING slug`, [projectId, JSON.stringify(SPECS)])).rows[0].slug as string;
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
/** The project's card on the board — found by id, so other open projects in the database do not matter. */
async function cardOf(app: Server, headers: Record<string, string>) {
  const res = await app.inject({ method: 'GET', url: `/api/v1/requests?trade=${trade}&limit=50`, headers });
  assert.equal(res.statusCode, 200, res.body);
  const card = (res.json().items as { id: string; details: string | null }[]).find((c) => c.id === projectId);
  assert.ok(card, 'the project is not on the board at all — the reads below would prove nothing');
  return { res, card };
}
async function pageOf(app: Server, headers: Record<string, string>) {
  const res = await app.inject({ method: 'GET', url: `/api/v1/requests/${projectSlug}`, headers });
  assert.equal(res.statusCode, 200, res.body);
  return { res, page: res.json() as { details: string | null; specs: Record<string, unknown>; trades: number[] } };
}

/** Whether the project is on the board as these headers see it — the observable of whose answer it
 *  is, now that the description is everyone's: the caller's own blocks take it off their board. */
async function onBoard(app: Server, headers: Record<string, string>): Promise<boolean> {
  const res = await app.inject({ method: 'GET', url: `/api/v1/requests?trade=${trade}&limit=50`, headers });
  assert.equal(res.statusCode, 200, res.body);
  return (res.json().items as { id: string }[]).some((c) => c.id === projectId);
}
/** The contractor blocks the project's customer for the length of `work` — AS the contractor, since a
 *  block belongs to the person who set it and the database refuses anyone else's, the owner's too. */
async function whileBlocked<T>(work: () => Promise<T>): Promise<T> {
  const asContractor = async (sql: string, params: unknown[]) => {
    const c = await pool!.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [contractor.id]);
      await c.query(sql, params); await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  };
  await asContractor('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [contractor.id, customer.id]);
  try { return await work(); } finally {
    await asContractor('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [contractor.id, customer.id]);
  }
}

describe('OC-2: a project\'s description is public on D1 and D2 (0316)', () => {
  test('EVERY CALLER reads the description and every answer, on the card and the page — a guest, a customer browsing, a contractor and the project\'s own customer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [label, headers] of [['a guest', APP], ['a customer browsing', browser.headers],
                                      ['a contractor', contractor.headers], ['the customer', customer.headers]] as const) {
        assert.equal((await cardOf(app, headers)).card.details, DETAILS, label);
        const { page } = await pageOf(app, headers);
        assert.equal(page.details, DETAILS, label);
        assert.deepEqual(page.specs, SPECS, `${label}: the answers, the free-text one included`);
        assert.deepEqual(page.trades, [trade], label);
      }
    } finally { await app.close(); }
  });

  test('EVERY ANSWER IS PRIVATE TO ITS CALLER: `private, no-cache` and `Vary: Authorization, Cookie`, guest and reader alike', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const headers of [APP, contractor.headers]) {
        for (const res of [(await cardOf(app, headers)).res, (await pageOf(app, headers)).res]) {
          assert.equal(res.headers['cache-control'], 'private, no-cache');
          assert.equal(res.headers.vary, 'Authorization, Cookie');
        }
      }
    } finally { await app.close(); }
  });

  test('A TOKEN THAT DOES NOT VERIFY is 401 with the verifier\'s code — never answered as a guest, never as a reader', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Signed by a key the server does not hold, for the contractor's own account and session.
      const forged = await (await makeSigner('k1', other.privateKey, other.publicKey))
        .sign({ accountId: contractor.id, sessionId: '01890a5d-ac96-774b-bcce-b30209a0ffff' });
      for (const token of [forged.token, 'not.a.token', `${contractor.token}x`]) {
        const headers = { ...APP, authorization: `Bearer ${token}` };
        for (const url of [`/api/v1/requests?trade=${trade}`, `/api/v1/requests/${projectSlug}`]) {
          const res = await app.inject({ method: 'GET', url, headers });
          assert.equal(res.statusCode, 401, `${url}: ${res.body}`);
          assert.deepEqual(res.json(), { error: { code: 'token_invalid' } });
          assert.ok(!res.body.includes(DETAILS));
        }
      }
    } finally { await app.close(); }
  });

  test('THE BROWSER\'S COOKIE: honoured from this site, IGNORED from another — which reads as a guest, not a refusal', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const cookie = { cookie: `mk_at=${contractor.token}` };
      await whileBlocked(async () => {
        assert.equal(await onBoard(app, { ...cookie, 'sec-fetch-site': 'same-origin' }), false,
          'the contractor\'s own cookie, from this site, was not honoured: their block did not apply');
        assert.equal(await onBoard(app, { ...cookie, 'sec-fetch-site': 'cross-site' }), true,
          'a cookie sent from another site was honoured: the contractor\'s block applied');
        assert.equal(await onBoard(app, APP), true, 'the control: a guest\'s board holds the project');
      });
    } finally { await app.close(); }
  });

  test('A SIGN-IN THAT HAS ENDED is `session_revoked`, from both routes, and the description with it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // A contractor's sign-in, ended with its own logout: its token still verifies (15 minutes),
      // and it is `withActor`'s liveness check (0221) that must refuse it.
      const headers = leaver.headers;
      assert.equal((await pageOf(app, headers)).page.details, DETAILS, 'the control: the live sign-in is answered');
      const out = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers, payload: {} });
      assert.equal(out.statusCode, 204, out.body);
      for (const url of [`/api/v1/requests?trade=${trade}`, `/api/v1/requests/${projectSlug}`]) {
        const res = await app.inject({ method: 'GET', url, headers });
        assert.equal(res.statusCode, 401, `${url}: ${res.body}`);
        assert.deepEqual(res.json(), { error: { code: 'session_revoked' } });
      }
    } finally { await app.close(); }
  });

  test('A SERVER WITH NO SIGN-IN CONFIGURED answers a presented token as a guest — a token nobody can check reads as none', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], db: pool! });
    try {
      await whileBlocked(async () => {
        assert.equal(await onBoard(app, contractor.headers), true,
          'a server that cannot check the token honoured it: the contractor\'s block applied');
      });
    } finally { await app.close(); }
  });
});

describe('rev\'s H5-0a doors, and what stands of them after 0316', () => {
  test('F1: THE ADDRESS IS THE TRADE AND THE PLACE, never the brief\'s words — on the card, the page and the sitemap a crawler reads', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Minted at D3 in `before`: the brief begins «صب سقف الملحق …».
      for (const word of ['صب', 'سقف', 'الملحق']) assert.ok(!projectSlug.split('-').includes(word), `the address carries «${word}»: ${projectSlug}`);
      const { rows: [n] } = await owner!.query(
        `SELECT (SELECT label FROM trades WHERE id = $1) AS trade, (SELECT name_ar FROM cities WHERE id = $2) AS city`, [trade, city]);
      const first = (w: string) => w.replace(/[\u064B-\u0652\u0640]/g, '').split(/[^\u0621-\u064AA-Za-z0-9]+/).filter(Boolean)[0];
      assert.ok(projectSlug.startsWith(`${first(n.trade)}-`), `the address does not lead with the trade: ${projectSlug}`);
      assert.ok(projectSlug.includes(first(n.city)), `the address does not carry the city: ${projectSlug}`);
      // The same address everywhere a visitor or a crawler meets it.
      const card = (await app.inject({ method: 'GET', url: `/api/v1/requests?trade=${trade}&limit=50`, headers: APP })).json()
        .items.find((c: { id: string }) => c.id === projectId);
      assert.equal(card.slug, projectSlug);
      const map = await requestSitemap({ query: async (sql: string, params?: readonly unknown[]) => ({ rows: (await pool!.query(sql, params as unknown[])).rows }) });
      const entry = map.find((e) => e.slug === projectSlug);
      assert.ok(entry, 'the project is not in the sitemap — the check below would prove nothing');
      assert.ok(!entry.slug.includes('سقف'));
    } finally { await app.close(); }
  });

  test('F2: A QUOTE IS A CONTRACTOR\'S — D13 refuses a signed-in customer by name, and files nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const res = await app.inject({ method: 'PUT', url: `/api/v1/requests/${projectId}/applications/me`,
        headers: browser.headers, payload: { message: 'عرض من عميل', price: 1000 } });
      assert.equal(res.statusCode, 409, res.body);
      assert.deepEqual(res.json(), { error: { code: 'conflict', reason: 'not_a_contractor' } });
      const offers = await app.inject({ method: 'GET', url: '/api/v1/me/offers', headers: browser.headers });
      assert.equal(offers.statusCode, 200, offers.body);
      assert.equal(offers.json().items.length, 0, 'a refused quote was filed anyway');
    } finally { await app.close(); }
  });

  test('«عروضي» carries the project\'s description to the quote\'s author, with or without a contractor profile — it no longer asks who is reading (0316)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const filed = await app.inject({ method: 'PUT', url: `/api/v1/requests/${projectId}/applications/me`,
        headers: contractor.headers, payload: { message: 'عرضي', price: 25000 } });
      assert.equal(filed.statusCode, 200, filed.body);
      const offerOf = async () => (await app.inject({ method: 'GET', url: '/api/v1/me/offers', headers: contractor.headers }))
        .json().items.find((o: { requestId: string }) => o.requestId === projectId);
      assert.equal((await offerOf()).request.details, DETAILS.slice(0, 200));
      await owner!.query('DELETE FROM contractor_profiles WHERE account_id = $1', [contractor.id]);
      try {
        const o = await offerOf();
        assert.ok(o, 'the offer is not listed at all — the check below would prove nothing');
        assert.equal(o.request.details, DETAILS.slice(0, 200), 'the description asked who was reading again');
      } finally {
        await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor.id]);
      }
    } finally { await app.close(); }
  });

  test('F2: A RE-FILE by a quote\'s author whose contractor profile is gone is refused too — by core, the trigger never sees an UPDATE (rev, H5-0a)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // The contractor's quote from the test above stands; its terms as filed.
      const before = (await owner!.query('SELECT message FROM applications WHERE request_id = $1 AND contractor_id = $2',
        [projectId, contractor.id])).rows[0];
      assert.ok(before, 'no quote of the contractor\'s stands — the re-file below would be a first filing');
      await owner!.query('DELETE FROM contractor_profiles WHERE account_id = $1', [contractor.id]);
      try {
        const res = await app.inject({ method: 'PUT', url: `/api/v1/requests/${projectId}/applications/me`,
          headers: contractor.headers, payload: { message: 'عرض معدل بعد حذف الملف', price: 1 } });
        assert.equal(res.statusCode, 409, res.body);
        assert.deepEqual(res.json(), { error: { code: 'conflict', reason: 'not_a_contractor' } });
        const after = (await owner!.query('SELECT message FROM applications WHERE request_id = $1 AND contractor_id = $2',
          [projectId, contractor.id])).rows[0];
        assert.equal(after.message, before.message, 'the refused re-file rewrote the quote');
      } finally {
        await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor.id]);
      }
    } finally { await app.close(); }
  });
});
