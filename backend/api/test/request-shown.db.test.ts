// منصة مقاولون — OC-3 over HTTP (0317): the board's closed tab, and the page of every project a
// visitor may open.
//
// The owner's closed tab (29 September 2026) lists every published project that is no longer open —
// closed by its customer, under way, finished — beside the open board, to everyone. So its page is
// everyone's: what H5-1b-2 gave a project's parties alone after it left the board (its customer and
// every contractor who quoted), D2 now gives anyone, from `request_shown` — its state, the
// description and every answer, and no location. What stays withheld is what the view and the row
// policy withhold: a pending, rejected or withdrawn project is nobody's page, and a deleted
// customer's is nobody's but its own. A closed project still takes no quote. And core's public read
// — the website's — answers as the API does.
//
// OFF THE OPEN BOARD THE FREE TEXT IS THE PARTIES' (the owner, 4 October 2026): the access notes go
// only to the customer and every contractor who quoted, whatever became of the quote — pending,
// withdrawn, rejected or hired. Everyone else reads the bounded answers. While the project is open,
// everyone reads every answer, as 0316 has it.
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
import { requestById, resolveRequest } from '../../core/src/request-detail.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const CUSTOMER = '+966552160047', QUOTER = '+966552160048', LEAVER = '+966552160049', STRANGER = '+966552160050', BROWSER = '+966552160051';
const REJECTED = '+966552160054';
const PHONES = [CUSTOMER, QUOTER, LEAVER, STRANGER, BROWSER, REJECTED];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, quoter: Who, leaver: Who, stranger: Who, browser: Who, rejected: Who;
let city = 0, trade = 0;
// Each project its own words: D3 refuses a second project from one customer with the same trades
// and near-identical words inside a day.
const CLOSED_DETAILS = 'تركيب مصعد منزلي لثلاثة أدوار مع أعمال الباطون';
const HIRED_DETAILS = 'عزل مائي لسطح الفيلا ومعالجة تسريبات الخزان العلوي';
const PENDING_DETAILS = 'تنسيق حديقة منزلية وزراعة نجيل طبيعي وشبكة ري';
const OPEN_DETAILS = 'دهان الواجهة الخارجية لمبنى من دورين بلون فاتح';
const OPEN2_DETAILS = 'تبليط ممر السيارات بالحجر الطبيعي مع تصريف للمطر';
const NOTES = 'البوابة الخلفية مفتوحة بعد العصر';
const SPECS = { accessNotes: NOTES, floors: 2, truckAccess: true };
// What a non-party reads once the project is off the open board: the bounded answers.
const PUBLIC_SPECS = { floors: 2, truckAccess: true };
// A person's pin: never on a project's page, open or closed.
const PIN = 'https://maps.app.goo.gl/PARTY-PIN-SENTINEL';
let closedId = '', closedSlug = '', hiredId = '', pendingId = '', openId = '', open2Id = '';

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
      // A surname the raw bodies are searched for: the first name is the one field of the customer
      // a card or a page carries (0318).
      customer = await signIn(CUSTOMER, 'عميل MARKERSURNAME', false);
      browser = await signIn(BROWSER, 'عميل آخر', false);
      quoter = await signIn(QUOTER, 'مقاول قدّم', true);
      leaver = await signIn(LEAVER, 'مقاول سحب', true);
      stranger = await signIn(STRANGER, 'مقاول غريب', true);
      rejected = await signIn(REJECTED, 'مقاول رُفض عرضه', true);
      closedId = await post(CLOSED_DETAILS); closedSlug = await open(closedId);
      hiredId = await post(HIRED_DETAILS); await open(hiredId);
      pendingId = await post(PENDING_DETAILS);
      openId = await post(OPEN_DETAILS); await open(openId);
      open2Id = await post(OPEN2_DETAILS); await open(open2Id);
      await quote(quoter, closedId); await quote(leaver, closedId); await quote(quoter, hiredId);
      // A rival on the hired project: the hire rejects this quote (application_decide).
      await quote(rejected, hiredId);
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

const board = (app: Server, query: string, headers: Record<string, string>) =>
  app.inject({ method: 'GET', url: `/api/v1/requests?${query}`, headers });
/** Our projects on a tab, in the board's order, with their states — other files' rows filtered out. */
const ours = (items: Array<{ id: string; status: string }>) => {
  const mine = new Set([closedId, hiredId, pendingId, openId, open2Id]);
  return items.filter((c) => mine.has(c.id)).map((c) => [c.id, c.status]);
};
const hire = async () => {
  const quoteId = (await owner!.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [hiredId, quoter.id])).rows[0].id as string;
  await owner!.query('BEGIN');
  await owner!.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [customer.id]);
  await owner!.query("SELECT application_decide($1, 'approved'::application_status)", [quoteId]);
  await owner!.query('COMMIT');
};

describe('OC-3: a project off the open board is everyone\'s to open (D2), and the closed tab lists it (D1)', () => {
  test('CLOSED: everyone reads it — its customer, its contractors, a contractor who never quoted, another customer, a guest — its state, the description and the bounded answers; the access notes only its parties; no location; by id and by slug', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // The control: open, a guest reads every answer (0316).
      assert.deepEqual((await page(app, closedId, APP)).json().specs, SPECS, 'open, a guest does not read every answer');
      const shut = await app.inject({ method: 'POST', url: `/api/v1/requests/${closedId}/status`, headers: customer.headers, payload: { status: 'closed' } });
      assert.equal(shut.statusCode, 200, shut.body);
      for (const [label, headers, party] of [['the customer', customer.headers, true], ['a pending quote\'s contractor', quoter.headers, true],
        ['a withdrawn quote\'s contractor', leaver.headers, true], ['a contractor who never quoted', stranger.headers, false],
        ['another customer', browser.headers, false], ['a guest', APP, false]] as const) {
        const res = await page(app, closedId, headers);
        assert.equal(res.statusCode, 200, `${label}: ${res.body}`);
        const body = res.json();
        assert.deepEqual([body.id, body.status, body.details], [closedId, 'closed', CLOSED_DETAILS], label);
        assert.deepEqual(body.specs, party ? SPECS : PUBLIC_SPECS, `${label}: the answers`);
        assert.equal(res.body.includes(NOTES), party, `${label}: the access notes, in the raw body`);
        assert.deepEqual(body.trades, [trade], label);
        // THE RAW BODY: no pin, no customer, whatever the schema would have dropped.
        assert.ok(!res.body.includes('PARTY-PIN-SENTINEL'), `${label}: the customer's pin reached the page`);
        assert.ok(!res.body.includes(customer.id), `${label}: the customer's id reached the page`);
        assert.equal((await page(app, closedSlug, headers)).json().status, 'closed', `${label}, by slug`);
      }
      assert.equal((await page(app, closedId, { ...APP, authorization: 'Bearer not.a.token' })).statusCode, 401, 'a token that does not verify is still a 401');
    } finally { await app.close(); }
  });

  test('THE CLOSED TAB lists every published project that is no longer open, newest first, each with its state; the open board lists none of them; neither lists a pending one', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await hire();
      const closedTab = await board(app, 'status=closed&limit=50', APP);
      assert.equal(closedTab.statusCode, 200, closedTab.body);
      // The hire came after the close, but the tab sorts by publication: the hired project was
      // published after the closed one, so it is first.
      assert.deepEqual(ours(closedTab.json().items), [[hiredId, 'inProgress'], [closedId, 'closed']]);
      for (const query of ['limit=50', 'status=open&limit=50']) {
        const openBoard = await board(app, query, APP);
        assert.deepEqual(ours(openBoard.json().items), [[open2Id, 'open'], [openId, 'open']], `${query}: the open board`);
      }
      assert.ok(!closedTab.body.includes(customer.id), 'the closed tab published the customer');
      const asked = await board(app, 'status=inProgress', APP);
      assert.deepEqual([asked.statusCode, asked.json().error?.code], [400, 'validation_failed'], 'a tab is not a state: inProgress is refused, not ignored');
    } finally { await app.close(); }
  });

  test('A CURSOR BELONGS TO ITS TAB: one minted on either is refused on the other, and pages its own', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [mine, other, second] of [['status=closed', 'status=open', closedId], ['status=open', 'status=closed', openId]] as const) {
        // Our two rows on each tab are the newest there unless another file's are newer: page
        // until ours are seen, then use the cursor that sits between them.
        let cursor: string | null = null; let seen = 0;
        for (let i = 0; i < 50 && seen < 1; i += 1) {
          const res = await board(app, `${mine}&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, APP);
          const item = res.json().items[0];
          cursor = res.json().nextCursor;
          if ([hiredId, closedId, open2Id, openId].includes(item?.id)) seen += 1;
        }
        assert.ok(cursor, `${mine}: no cursor after the first of ours`);
        const refused = await board(app, `${other}&cursor=${encodeURIComponent(cursor!)}`, APP);
        assert.deepEqual([refused.statusCode, refused.json().error?.code], [400, 'bad_cursor'], `a ${mine} cursor on ${other}`);
        const next = await board(app, `${mine}&limit=1&cursor=${encodeURIComponent(cursor!)}`, APP);
        assert.equal(next.json().items[0]?.id, second, `${mine}: its own cursor pages on`);
      }
    } finally { await app.close(); }
  });

  test('HIRED, THEN FINISHED: everyone reads `inProgress`, then `completed` — the access notes only the customer, the hire and the rival whose quote the hire rejected', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const rivalQuote = (await owner!.query('SELECT status::text AS s FROM applications WHERE request_id = $1 AND contractor_id = $2', [hiredId, rejected.id])).rows[0].s;
      assert.equal(rivalQuote, 'rejected', 'the CONTROL: the hire rejected the rival\'s quote');
      for (const [label, headers, party] of [['the customer', customer.headers, true], ['the hire', quoter.headers, true],
        ['a rejected quote\'s contractor', rejected.headers, true], ['a contractor who never quoted', stranger.headers, false],
        ['a guest', APP, false]] as const) {
        assert.deepEqual((await page(app, hiredId, headers)).json().specs, party ? SPECS : PUBLIC_SPECS, `${label}: the answers, hired`);
      }
      for (const headers of [customer.headers, quoter.headers, stranger.headers, APP]) {
        const res = await page(app, hiredId, headers);
        assert.deepEqual([res.statusCode, res.json().status, res.json().details], [200, 'inProgress', HIRED_DETAILS]);
      }
      // Finished — set as the completion door leaves it; the door itself wants a paid plan.
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [hiredId]);
      await owner!.query('COMMIT');
      for (const headers of [quoter.headers, APP]) {
        const done = await page(app, hiredId, headers);
        assert.deepEqual([done.statusCode, done.json().status], [200, 'completed']);
      }
      assert.deepEqual(ours((await board(app, 'status=closed&limit=50', APP)).json().items)[0], [hiredId, 'completed'], 'the closed tab shows it finished');
    } finally { await app.close(); }
  });

  test('A CLOSED PROJECT STILL TAKES NO QUOTE, and its page view counts (D13, D8)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const quote = await app.inject({ method: 'PUT', url: `/api/v1/requests/${closedId}/applications/me`, headers: stranger.headers,
        payload: { message: 'عرض متأخر', price: 9000 } });
      assert.deepEqual([quote.statusCode, quote.json().error?.code, quote.json().error?.reason], [409, 'conflict', 'not_open']);
      const viewed = await app.inject({ method: 'POST', url: `/api/v1/requests/${closedId}/views`, headers: APP, payload: { viewer: 'oc3-closed-tab-viewer' } });
      assert.deepEqual([viewed.statusCode, viewed.json().counted], [200, true], viewed.body);
    } finally { await app.close(); }
  });

  test('NEVER SHOWN: a project still pending, one rejected, one withdrawn — to anyone, its customer included (theirs are D10\'s); not on either tab', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const headers of [customer.headers, APP]) assert.equal((await page(app, pendingId, headers)).statusCode, 404, 'a pending project');
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [pendingId]);
      await owner!.query('COMMIT');
      for (const headers of [customer.headers, APP]) assert.equal((await page(app, pendingId, headers)).statusCode, 404, 'a rejected project');
      for (const query of ['status=closed&limit=50', 'status=open&limit=50']) {
        assert.ok(!(await board(app, query, APP)).json().items.some((c: { id: string }) => c.id === pendingId), `${query}: a rejected project is listed`);
      }
      const gone = await app.inject({ method: 'DELETE', url: `/api/v1/requests/${closedId}`, headers: customer.headers });
      assert.equal(gone.statusCode, 204, gone.body);
      for (const headers of [customer.headers, quoter.headers, APP]) assert.equal((await page(app, closedId, headers)).statusCode, 404, 'a withdrawn project');
      assert.ok(!(await board(app, 'status=closed&limit=50', APP)).json().items.some((c: { id: string }) => c.id === closedId), 'a withdrawn project is on the closed tab');
    } finally { await app.close(); }
  });

  test('THE CUSTOMER MUST BE LIVE: a deleted customer\'s project is nobody\'s page and on no tab — the hired contractor\'s and a guest\'s view included — and back when the account is (rev, H5-1b-2)', async (t) => {
    if (needDb(t)) return; const app = serve();
    const live = async (deleted: boolean) => {
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.role', 'etl', true)");
      await owner!.query(`UPDATE accounts SET deleted_at = ${deleted ? 'now()' : 'NULL'} WHERE id = $1`, [customer.id]);
      await owner!.query('COMMIT');
    };
    try {
      await live(true);
      for (const headers of [quoter.headers, APP]) assert.equal((await page(app, hiredId, headers)).statusCode, 404, 'a gone customer\'s project reached a reader');
      assert.ok(!(await board(app, 'status=closed&limit=50', APP)).json().items.some((c: { id: string }) => c.id === hiredId), 'a gone customer\'s project is on the closed tab');
      await live(false);
      assert.equal((await page(app, hiredId, APP)).statusCode, 200, 'the control: the same page, the customer live');
    } finally { await live(false); await app.close(); }
  });

  test('THE POSTER\'S FIRST NAME (0318) is on every card and page, open or closed, for anyone — and the surname, the photo and the id nowhere', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const [label, res] of [
        ['the open board', await board(app, 'limit=50', APP)],
        ['the closed tab', await board(app, 'status=closed&limit=50', APP)],
        ['an open page', await page(app, openId, APP)],
        ['a finished page', await page(app, hiredId, APP)],
      ] as const) {
        assert.equal(res.statusCode, 200, `${label}: ${res.body}`);
        const body = res.json();
        const ours = 'items' in body ? body.items.filter((c: { id: string }) => [openId, hiredId].includes(c.id)) : [body];
        assert.ok(ours.length > 0, `${label}: none of ours was there to read`);
        for (const c of ours) assert.equal(c.posterFirstName, 'عميل', `${label}: the first name`);
        for (const gone of ['MARKERSURNAME', customer.id, 'customerImageUrl', 'customerName']) {
          assert.ok(!res.body.includes(gone), `${label}: ${gone} reached the raw body`);
        }
      }
    } finally { await app.close(); }
  });

  test('CORE\'S PUBLIC READ — THE WEBSITE\'S — answers the finished project as the API does: as a guest, and as anyone', async (t) => {
    if (needDb(t)) return;
    const guest = { page: await requestById(pool!, hiredId), address: await resolveRequest(pool!, hiredId) };
    assert.equal(guest.page?.status, 'completed', 'the website\'s read does not show a finished project');
    assert.deepEqual(guest.page?.specs, PUBLIC_SPECS, 'the website\'s read gives a finished project\'s access notes to a guest');
    assert.equal(guest.address?.id, hiredId);
    const actor = { role: 'user' as const, accountId: stranger.id, sessionId: await session(stranger) };
    const asStranger = await withActor(pool!, actor, async (tx) => requestById(tx, hiredId));
    assert.equal(asStranger?.status, 'completed', 'a signed-in stranger is shown less than a guest');
    assert.deepEqual(asStranger?.specs, PUBLIC_SPECS, 'a signed-in stranger reads the access notes');
    const asCustomer = await withActor(pool!, { role: 'user' as const, accountId: customer.id, sessionId: await session(customer) },
      async (tx) => requestById(tx, hiredId));
    assert.deepEqual(asCustomer?.specs, SPECS, 'the customer does not read their own access notes');
  });
});
