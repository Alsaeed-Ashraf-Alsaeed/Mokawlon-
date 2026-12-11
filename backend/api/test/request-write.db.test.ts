// منصة مقاولون — D3, D4, D9 and D10 over HTTP, against the database (batch 28).
//
// The fourth write surface of this shape and the least like the others. The tests are written
// to make the DIFFERENCES visible: an edit keeps the project's status, there are two
// galleries rather than one, and a project can be refused for being a duplicate of one the
// same customer posted an hour ago — which no board does.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { createRequest, type RequestDraft } from '../../core/src/request-write.ts';
import { withActor } from '../../core/src/actor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180008';
const STRANGER = '+966552180007';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
let me: { id: string; headers: Record<string, string> };
let city = 0, trades: number[] = [];

const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake',
  async delete(key) { objects.delete(key); },
  async move(from, to) { const o = objects.get(from); if (o) { objects.set(to, o); objects.delete(from); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  async head(key) { return objects.get(key) ?? null; },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

async function clean(): Promise<void> {
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'",
    [[CUSTOMER, STRANGER]]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[CUSTOMER, STRANGER]]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CUSTOMER, STRANGER]]);
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trades = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 6')).rows.map((r) => Number(r.id));
    assert.equal(trades.length, 6, 'the trades catalogue is too small for these cases');
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const id = (await owner.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'عميل', true) RETURNING id`, [CUSTOMER])).rows[0].id as string;
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: CUSTOMER }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: CUSTOMER, code: sent.get(CUSTOMER) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    await first.close();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

async function uploaded(app: ReturnType<typeof buildServer>): Promise<string> {
  const { id } = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'public_image', contentType: 'image/webp', bytes: 64 }, headers: me.headers })).json();
  const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
  objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: me.headers });
  assert.equal(done.statusCode, 200, 'the fixture never completed, so the test would measure nothing');
  return id;
}
const post = (app: ReturnType<typeof buildServer>, payload: object) =>
  app.inject({ method: 'POST', url: '/api/v1/requests', payload, headers: me.headers });
const draft = (over: Record<string, unknown> = {}) => ({
  details: 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس',
  cityId: city, budgetMin: 20000, budgetMax: 60000, isUrgent: false,
  tradeIds: [trades[0]], siteUploadIds: [], inspirationUploadIds: [], ...over,
});
const refusal = (res: { statusCode: number; json(): { error: { code: string; field?: string; reason?: string } } }) =>
  ({ status: res.statusCode, ...res.json().error });

describe('posting a project (D3)', () => {
  test('it is born pending, with its trades and both galleries', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const site = [await uploaded(app), await uploaded(app)];
    const insp = [await uploaded(app)];
    const made = await post(app, draft({
      tradeIds: [trades[0], trades[1]], siteUploadIds: site, inspirationUploadIds: insp }));
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const { id, slug, status } = made.json();
    assert.equal(status, 'pending');
    assert.match(slug, /-[0-9a-z]{6}$/);
    const row = (await owner!.query(
      `SELECT customer_id, status::text AS status, region_id, published_at
         FROM requests WHERE id = $1`, [id])).rows[0];
    assert.equal(row.customer_id, me.id);
    assert.equal(row.status, 'pending');
    assert.ok(row.region_id !== null, 'the region was not derived from the city');
    // NOT PUBLISHED until a moderator opens it — `requests_check4` ties `published_at` to the
    // open/inProgress/completed states, and a pending project has neither.
    assert.equal(row.published_at, null);
    const photos = (await owner!.query(
      `SELECT kind::text AS kind, ordinal FROM request_photos WHERE request_id = $1
        ORDER BY kind, ordinal`, [id])).rows;
    assert.deepEqual(photos.filter((p) => p.kind === 'site').map((p) => p.ordinal), [1, 2]);
    assert.deepEqual(photos.filter((p) => p.kind === 'inspiration').map((p) => p.ordinal), [1]);
    await app.close();
  });

  test('THE DUPLICATE CHECK: the same job twice in a day is refused', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const words = 'ترميم كامل للمطبخ مع تغيير السيراميك والدواليب';
    assert.equal((await post(app, draft({ details: words }))).statusCode, 200);
    // The same words, the same trades, minutes later. Approval fans out to as many as 25
    // contractors' inboxes, so this is refused rather than merely discouraged.
    assert.deepEqual(refusal(await post(app, draft({ details: words }))),
      { status: 409, code: 'duplicate_request', field: 'details' });
    // NEARLY the same words still counts — `similarity > 0.85` over the raw text.
    assert.equal((await post(app, draft({ details: words + ' من فضلك' }))).statusCode, 409);

    // THREE NARROWINGS, each tested, because a duplicate check that is too eager blocks real
    // work. A DIFFERENT TRADE SET is a different project, however similar the words.
    assert.equal((await post(app, draft({ details: words, tradeIds: [trades[2]] }))).statusCode, 200);
    // DIFFERENT WORDS are a different project, with the same trades.
    assert.equal((await post(app, draft({
      details: 'تمديد شبكة كهرباء لملحق خارجي وتركيب لوحة توزيع جديدة' }))).statusCode, 200);
    // AND A WITHDRAWN ONE DOES NOT BLOCK A REPOST. Deleting and trying again always works.
    const fresh = 'تركيب مظلة سيارات من الحديد المجلفن أمام المنزل';
    const { id } = (await post(app, draft({ details: fresh }))).json();
    assert.equal((await post(app, draft({ details: fresh }))).statusCode, 409);
    await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [id]);
    assert.equal((await post(app, draft({ details: fresh }))).statusCode, 200,
      'a withdrawn project still blocks its own repost');
    await app.close();
  });

  test('the catalogue, the budget and the galleries are each refused by name', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const uniq = (s: string) => draft({ details: s });
    assert.deepEqual(refusal(await post(app, { ...uniq('حفر أساسات لمبنى سكني صغير جدا'), projectTypeKey: 'notAType' })),
      { status: 409, code: 'conflict', reason: 'unknown_project_type', field: 'projectTypeKey' });
    assert.deepEqual(refusal(await post(app, { ...uniq('دهان واجهة المنزل بالكامل مرتين'), contractScope: 'notAScope' })),
      { status: 409, code: 'conflict', reason: 'unknown_scope', field: 'contractScope' });
    assert.deepEqual(refusal(await post(app, { ...uniq('تركيب أبواب خشبية داخلية لست غرف'), tradeIds: [32767] })),
      { status: 409, code: 'conflict', reason: 'unknown_trade', field: 'tradeIds' });
    // 0575 (legal issue 19, the owner, 11 Dec 2026: «delete it yes»): «توفير عمالة» and its «عامل» are known, and no longer asked for.
    // Named apart from «unknown»; the old «نظافة ومكافحة حشرات» (split on 20 Nov) with them. Nothing is written for either.
    const { rows: [labourer] } = await owner!.query("SELECT id FROM trades WHERE label = 'عامل' AND retired");
    assert.ok(labourer, 'the seed has not retired «عامل»: this measures nothing'); // CONTROL
    for (const projectTypeKey of ['labourHire', 'cleaningPest']) {
      assert.deepEqual(refusal(await post(app, { ...uniq(`عمال لتحميل مواد البناء في الموقع ${projectTypeKey}`), projectTypeKey })),
        { status: 409, code: 'conflict', reason: 'project_type_retired', field: 'projectTypeKey' }, projectTypeKey);
    }
    assert.deepEqual(refusal(await post(app, { ...uniq('تحميل وتنزيل مواد بناء من الشاحنة'), tradeIds: [Number(labourer.id)] })),
      { status: 409, code: 'conflict', reason: 'trade_retired', field: 'tradeIds' });
    assert.equal(Number((await owner!.query(
      "SELECT count(*) FROM requests WHERE project_type_key IN ('labourHire', 'cleaningPest') AND details LIKE 'عمال لتحميل%'")).rows[0].count), 0);
    // A maximum below a minimum. ZERO MEANS "not said", so 0/50000 is fine and 50000/20000 is not.
    assert.deepEqual(refusal(await post(app, { ...uniq('عزل سطح المنزل ومعالجة تسريبات'), budgetMin: 50000, budgetMax: 20000 })),
      { status: 422, code: 'budget_backwards', field: 'budgetMax' });
    assert.equal((await post(app, { ...uniq('تبليط الحوش بالكامل بالانترلوك'), budgetMin: 0, budgetMax: 50000 })).statusCode, 200);
    // A picture in BOTH galleries — reachable over HTTP, because `uniqueItems` guards each
    // list separately and cannot see across them.
    // The field is the REFERENCE gallery: the site's copy came first, so the second is the repeat.
    const p = await uploaded(app);
    assert.deepEqual(refusal(await post(app, { ...uniq('تركيب مكيفات سبليت في أربع غرف'),
      siteUploadIds: [p], inspirationUploadIds: [p] })),
      { status: 422, code: 'duplicate_photo', field: 'inspirationUploadIds' });
    // Named the way the body named it: the ordered list, when the body sent one.
    // (The draft names both galleries by their uploads; JSON drops the `undefined`s, so this body
    // names them by their lists alone.)
    assert.deepEqual(refusal(await post(app, { ...uniq('تركيب مكيفات سبليت في خمس غرف'),
      siteUploadIds: undefined, inspirationUploadIds: undefined,
      sitePhotos: [{ uploadId: p }], inspirationPhotos: [{ uploadId: p }] })),
      { status: 422, code: 'duplicate_photo', field: 'inspirationPhotos' });
    await app.close();
  });

  test('a refused create leaves NO project', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const before = Number((await owner!.query(
      'SELECT count(*) FROM requests WHERE customer_id = $1', [me.id])).rows[0].count);
    const tradesBefore = Number((await owner!.query('SELECT count(*) FROM request_trades')).rows[0].count);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO uploads (account_id, kind, object_key, public_key, content_type, bytes,
                            completed_at, public_url)
       VALUES ($1, 'public_image', 'incoming/x/req-theirs.webp', 'public/images/req-theirs.webp',
               'image/webp', 64, now(), 'https://files.mokawlon.com/public/images/req-theirs.webp')
       RETURNING id`, [them])).rows[0].id;
    assert.deepEqual(refusal(await post(app, draft({
      details: 'سباكة كاملة لدورتي مياه مع تغيير الخلاطات', siteUploadIds: [theirs] }))),
      { status: 409, code: 'conflict', reason: 'unknown_photo', field: 'siteUploadIds' });
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM requests WHERE customer_id = $1', [me.id])).rows[0].count), before,
      'a refused project was left in the table');
    // The trades are written BEFORE the pictures are checked, so only the rollback keeps them
    // out. Paired with positive evidence that setTrades writes at all.
    assert.equal(Number((await owner!.query('SELECT count(*) FROM request_trades')).rows[0].count),
      tradesBefore, 'the refused create left trade rows behind');
    const good = await post(app, draft({ details: 'تمديد سباكة لمطبخ خارجي وغسيل',
      tradeIds: [trades[0], trades[1]] }));
    assert.equal(good.statusCode, 200);
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM request_trades WHERE request_id = $1', [good.json().id])).rows[0].count),
      2, 'setTrades writes nothing, so the assertion above measured nothing');
    await app.close();
  });

  test('NOT-A-CUSTOMER (owner, 6 Nov; 0369): a contractor\'s account posts no project, refused by name, nothing written', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const mine = async () => Number((await owner!.query('SELECT count(*) FROM requests WHERE customer_id = $1', [me.id])).rows[0].count);
    const before = await mine();
    await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [me.id]);
    try {
      assert.deepEqual(refusal(await post(app, draft({ details: 'ترميم واجهة فيلا مع دهان خارجي كامل' }))),
        { status: 409, code: 'conflict', reason: 'not_a_customer' });
      assert.equal(await mine(), before, 'a contractor\'s refused project was written');
      // THE FLOOR (0369): the same insert, past core's question, as the app role with the caller set, is refused too.
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [me.id]);
        const err = await c.query(
          `INSERT INTO requests (customer_id, slug, details, city_id) VALUES ($1, 'floor-' || gen_random_uuid(), 'تجربة الطبقة', $2)`,
          [me.id, city]).then(() => null, (e: { code?: string; constraint?: string }) => e);
        assert.deepEqual([err?.code, err?.constraint], ['42501', 'not_a_customer'], 'the table took a contractor\'s request');
      } finally { await c.query('ROLLBACK'); c.release(); }
    } finally {
      await owner!.query('DELETE FROM contractor_profiles WHERE account_id = $1', [me.id]);
    }
    // CONTROL: the same account, no longer a contractor's, posts.
    const good = await post(app, draft({ details: 'ترميم واجهة فيلا مع دهان خارجي كامل' }));
    assert.equal(good.statusCode, 200);
    assert.equal(await mine(), before + 1);
    await app.close();
  });
});

describe('editing a project, and the customer\'s own (D4, D9, D10)', () => {
  const refuseOwner = (id: string, note = 'اذكر المدينة') => owner!.query(
    "UPDATE requests SET status = 'rejected', review_note = $2, reviewed_at = now() WHERE id = $1", [id, note]);

  test('NOBODY EDITS A PROJECT BUT ONE A MODERATOR REFUSED (0511; API-EDIT-LOCKED): a project that is open, closed by hand or '
    + 'waiting for its first review answers 409 `edit_locked`, and nothing is written, made or told', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const made = async (details: string, set: string) => {
        const { id } = (await post(app, draft({ details }))).json();
        if (set) await owner!.query(`UPDATE requests SET ${set} WHERE id = $1`, [id]);
        return id as string;
      };
      const cases: Array<[string, string]> = [
        ['waiting for its first review', await made('إنشاء مجلس خارجي مع مدخل مستقل للضيوف', '')],
        ['open', await made('تركيب نظام ري آلي لحديقة المنزل الأمامية', "status = 'open', published_at = now(), reviewed_at = now()")],
        ['closed by hand', await made('تغيير نوافذ الشقة بالكامل بنوافذ ألمنيوم', "status = 'closed', published_at = now(), reviewed_at = now()")],
      ];
      for (const [name, id] of cases) {
        const was = (await owner!.query('SELECT details, status::text AS s, updated_at FROM requests WHERE id = $1', [id])).rows[0];
        const total = Number((await owner!.query('SELECT count(*) FROM requests WHERE customer_id = $1', [me.id])).rows[0].count);
        const res = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers,
          payload: draft({ details: 'نص جديد كامل لا علاقة له بالنص الأول إطلاقًا ويطلب عملاً آخر', tradeIds: [trades[3]] }) });
        assert.deepEqual(refusal(res), { status: 409, code: 'conflict', reason: 'edit_locked' }, name);
        assert.deepEqual((await owner!.query('SELECT details, status::text AS s, updated_at FROM requests WHERE id = $1', [id])).rows[0], was, `${name}: written`);
        assert.equal(Number((await owner!.query('SELECT count(*) FROM requests WHERE customer_id = $1', [me.id])).rows[0].count), total, `${name}: a project was made`);
        assert.deepEqual((await owner!.query('SELECT trade_id FROM request_trades WHERE request_id = $1', [id])).rows.map((r) => Number(r.trade_id)), [trades[0]], `${name}: trades written`);
        // The lock is asked BEFORE the form is judged: a locked project answers `edit_locked` even to a body that is wrong in its own right
        // (a trade the catalogue does not know), so a stale form is told the project is locked, not that its field is off.
        const wrong = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers,
          payload: draft({ details: 'نص جديد كامل لا علاقة له بالنص الأول إطلاقًا ويطلب عملاً آخر', tradeIds: [32000] }) });
        assert.deepEqual(refusal(wrong), { status: 409, code: 'conflict', reason: 'edit_locked' }, `${name}: a wrong body was judged before the lock`);
      }
    } finally { await app.close(); }
  });

  test('A REFUSED PROJECT IS REPLACED (0511; API-OLDCALL-D4-REJECTED, API-REPLACE): D4 answers the NEW project\'s id and `pending`, the old '
    + 'one is deleted and answers 404 with `replacedBy`, the list shows the new one alone, and a repeat of the call answers the same id', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const { id } = (await post(app, draft({ details: 'ترميم واجهة فيلا مع دهان خارجي للأسوار' }))).json();
      await refuseOwner(id);
      const body = draft({ details: 'ترميم واجهة فيلا مع دهان خارجي للأسوار في حي النرجس' });
      const saved = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers, payload: body });
      assert.equal(saved.statusCode, 200, JSON.stringify(saved.json()));
      const nu = saved.json().id as string;
      assert.deepEqual([saved.json().status, nu !== id], ['pending', true], 'the answer is not the new pending project');
      const rows = (await owner!.query(
        'SELECT id, status::text AS status, deleted_at IS NOT NULL AS deleted, replaces, review_note, published_at FROM requests WHERE id = ANY($1) ORDER BY deleted_at NULLS LAST', [[id, nu]])).rows;
      assert.deepEqual(rows, [{ id, status: 'rejected', deleted: true, replaces: null, review_note: 'اذكر المدينة', published_at: null },
        { id: nu, status: 'pending', deleted: false, replaces: id, review_note: '', published_at: null }], 'the old one is marked, the new one is a fresh pending project');
      // The old id: 404, and to its customer alone where it went.
      const old = await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: me.headers });
      assert.deepEqual(refusal(old), { status: 404, code: 'not_found', replacedBy: nu });
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/requests/${nu}`, headers: me.headers })).json().status, 'pending');
      const list = (await app.inject({ method: 'GET', url: '/api/v1/me/requests', headers: me.headers })).json().items.map((i: { id: string }) => i.id);
      assert.ok(list.includes(nu) && !list.includes(id), 'the list shows the old project, or not the new one');
      // API-REPLACE-TWICE, sequential: the same id again, and nothing more made.
      const again = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers, payload: body });
      assert.deepEqual([again.statusCode, again.json().id], [200, nu]);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM requests WHERE replaces = $1', [id])).rows[0].count), 1);
      // The new one is `pending`, so nobody edits it (R1): edit_locked.
      assert.deepEqual(refusal(await app.inject({ method: 'PATCH', url: `/api/v1/requests/${nu}`, headers: me.headers, payload: body })),
        { status: 409, code: 'conflict', reason: 'edit_locked' });
    } finally { await app.close(); }
  });

  test('API-REPLACE-TWICE: two calls released together are ONE new project and both answer its id', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const { id } = (await post(app, draft({ details: 'تجديد حمام رئيسي مع تغيير السباكة والبلاط بالكامل' }))).json();
      await refuseOwner(id);
      const call = () => app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers,
        payload: draft({ details: 'تجديد حمام رئيسي مع تغيير السباكة والبلاط بالكامل في الدور الثاني' }) });
      const [a, b] = await Promise.all([call(), call()]);
      assert.deepEqual([a.statusCode, b.statusCode], [200, 200], `${a.body} ${b.body}`);
      assert.equal(a.json().id, b.json().id, 'two calls made two projects');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM requests WHERE replaces = $1', [id])).rows[0].count), 1);
    } finally { await app.close(); }
  });

  test('API-REPLACE-LIMIT: a fifth replacement in an hour is 429 `replace_limit`, and the project stays refused', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'request_replace' AND key = $1", [me.id]);
      const words = ['سباكة', 'كهرباء', 'دهان', 'تكييف', 'عزل'];
      const made: string[] = [];
      for (const w of words) {
        const { id } = (await post(app, draft({ details: `أعمال ${w} كاملة لمبنى تجاري يحتاج تنفيذًا سريعًا ${w.repeat(3)}`, tradeIds: [trades[words.indexOf(w)]] }))).json();
        await refuseOwner(id); made.push(id);
      }
      for (const id of made.slice(0, 4)) {
        const r = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers,
          payload: draft({ details: `${(await owner!.query('SELECT details FROM requests WHERE id = $1', [id])).rows[0].details} مع تعديل`, tradeIds: [trades[made.indexOf(id)]] }) });
        assert.equal(r.statusCode, 200, r.body);
      }
      const fifth = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${made[4]}`, headers: me.headers,
        payload: draft({ details: 'أعمال عزل كاملة لمبنى تجاري يحتاج تنفيذًا سريعًا عزلعزلعزل مع تعديل', tradeIds: [trades[4]] }) });
      assert.deepEqual(refusal(fifth), { status: 429, code: 'replace_limit' });
      assert.equal((await owner!.query('SELECT deleted_at IS NOT NULL AS d FROM requests WHERE id = $1', [made[4]])).rows[0].d, false);
    } finally {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'request_replace' AND key = $1", [me.id]);
      await app.close();
    }
  });

  test('/me/requests shows what no board shows, and ONLY the caller\'s', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, draft({ details: 'تجديد غرفة نوم رئيسية بالكامل' }))).json();
    await owner!.query(
      `UPDATE requests SET status = 'rejected', review_note = 'الوصف غير كافٍ', reviewed_at = now()
        WHERE id = $1`, [id]);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    // Theirs, OPEN, so it is on the public board and the app role may read it — which is why
    // the WHERE in the query is the only layer scoping this route.
    const theirs = (await owner!.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
       VALUES ($1, $2, 'مشروع الغريب', 'open', now(), now()) RETURNING id`,
      [them, `غريب-req-${Date.now()}`])).rows[0].id;

    const mine = (await app.inject({ method: 'GET', url: '/api/v1/me/requests', headers: me.headers })).json();
    const ids = mine.items.map((i: { id: string }) => i.id);
    assert.ok(ids.includes(id), 'the customer cannot see their own project');
    assert.ok(!ids.includes(theirs), 'the list leaked another account\'s project');
    const row = mine.items.find((i: { id: string }) => i.id === id);
    // THE REJECTION NOTE IS THE POINT of this route: it is the only place a customer learns why.
    assert.equal(row.status, 'rejected');
    assert.equal(row.reviewNote, 'الوصف غير كافٍ');

    const filtered = (await app.inject({ method: 'GET', url: '/api/v1/me/requests?status=open',
      headers: me.headers })).json();
    assert.ok(!filtered.items.some((i: { id: string }) => i.id === id), 'the status filter does not filter');

    const one = await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: me.headers });
    assert.equal(one.statusCode, 200);
    assert.equal(one.json().id, id);
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/requests/${theirs}`,
      headers: me.headers })).statusCode, 404, 'a stranger\'s project was readable by id');
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/requests/${theirs}`,
      headers: me.headers, payload: draft({ details: 'استوليت على هذا المشروع' }) })).statusCode, 404);
    await app.close();
  });

  test('one of mine, whole — for the edit form (H4g-1): both galleries with each photograph\'s upload beside its address, sent back unchanged they save unchanged, and a migrated address answers null', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const site = [await uploaded(app), await uploaded(app)];
      const inspiration = [await uploaded(app)];
      const created = await post(app, draft({ details: 'تجديد مطبخ كامل مع تغيير الخزائن والرخام', siteUploadIds: site, inspirationUploadIds: inspiration }));
      assert.equal(created.statusCode, 200, created.body);
      const { id } = created.json();
      const detail = () => app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: me.headers });
      const d = (await detail()).json();
      assert.deepEqual(d.sitePhotos.map((p: { uploadId: string | null }) => p.uploadId), site, 'the site uploads, in order');
      assert.deepEqual(d.inspirationPhotos.map((p: { uploadId: string | null }) => p.uploadId), inspiration);
      assert.ok([...d.sitePhotos, ...d.inspirationPhotos].every((p: { url: string }) => p.url.startsWith('https://files.mokawlon.com/public/images/')));
      // SENT BACK UNCHANGED, THEY SAVE UNCHANGED: D4 takes exactly what this answers. Only a project a moderator refused is edited
      // (0511), and the save is a REPLACEMENT: the NEW project holds the same photographs, by the same uploads.
      await owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [id]);
      const patch = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers,
        payload: draft({ details: d.details, siteUploadIds: d.sitePhotos.map((p: { uploadId: string }) => p.uploadId),
          inspirationUploadIds: d.inspirationPhotos.map((p: { uploadId: string }) => p.uploadId) }) });
      assert.equal(patch.statusCode, 200, patch.body);
      const nu = patch.json().id as string;
      const detailOfNew = () => app.inject({ method: 'GET', url: `/api/v1/me/requests/${nu}`, headers: me.headers });
      const dn = (await detailOfNew()).json();
      assert.deepEqual(dn.sitePhotos.map((p: { uploadId: string | null }) => p.uploadId), site);
      assert.deepEqual(dn.inspirationPhotos.map((p: { uploadId: string | null }) => p.uploadId), inspiration);
      // A photograph the migration carried over as an address has no upload, and says so.
      await owner!.query("INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1, 'site', 3, $2)",
        [nu, 'https://storage.googleapis.com/x/images/old.jpg']);
      assert.deepEqual((await detailOfNew()).json().sitePhotos.map((p: { uploadId: string | null }) => p.uploadId), [...site, null]);
    } finally { await app.close(); }
  });

  // What D4 takes, by name — the read must answer every one of them in the same words (H4g-1b),
  // because D4 REPLACES the row: a form built from a detail missing any of these saves a wipe of it.
  const DRAFT_KEYS = ['details', 'cityId', 'districtId', 'lat', 'lng', 'locationUrl', 'projectTypeKey', 'contractScope',
    'budgetMin', 'budgetMax', 'isUrgent', 'specs', 'tradeIds'] as const;
  const asDraft = (d: Record<string, unknown>) => ({
    ...Object.fromEntries(DRAFT_KEYS.map((k) => [k, d[k]])),
    siteUploadIds: (d.sitePhotos as { uploadId: string }[]).map((p) => p.uploadId),
    inspirationUploadIds: (d.inspirationPhotos as { uploadId: string }[]).map((p) => p.uploadId),
  });

  test('every field D4 takes comes back in the draft\'s own words (H4g-1b) — and sent back as it is, it saves unchanged', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const district = Number((await owner!.query('SELECT id FROM districts WHERE city_id = $1 ORDER BY id LIMIT 1', [city])).rows[0]?.id);
      assert.ok(district, 'the first city has no district, so districtId would be measured as null');
      const site = [await uploaded(app), await uploaded(app)];
      const inspiration = [await uploaded(app)];
      // Every field non-default, so a field the read dropped could not pass as its default.
      const full = {
        details: 'تجديد دورتي مياه بالكامل مع تغيير السباكة والسيراميك', cityId: city, districtId: district,
        lat: 24.7136, lng: 46.6753, locationUrl: 'https://maps.app.goo.gl/x1', projectTypeKey: 'bathroom',
        contractScope: 'supplyAndInstall', budgetMin: 5000, budgetMax: 15000, isUrgent: true,
        specs: { bathroomCount: 2, replumb: true, notAKeyAnybodyDeclared: 'x' },
        tradeIds: [trades[1], trades[0]], siteUploadIds: site, inspirationUploadIds: inspiration,
      };
      const made = await post(app, full);
      assert.equal(made.statusCode, 200, made.body);
      const { id } = made.json();
      const detail = async () => {
        const r = await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: me.headers });
        assert.equal(r.statusCode, 200, r.body);
        return r.json();
      };
      const d = await detail();
      for (const k of DRAFT_KEYS) {
        assert.ok(k in d, `the read does not answer ${k}, which the edit takes`);
        if (k !== 'specs') assert.deepEqual(d[k], full[k], k);
      }
      // The specs as STORED — after the read side's own filter — not as sent: the declared keys
      // kept, the stray one dropped; and the fixture is shown to have exercised the field.
      assert.deepEqual(d.specs, (await owner!.query('SELECT specs FROM requests WHERE id = $1', [id])).rows[0].specs);
      assert.deepEqual(Object.keys(d.specs).sort(), ['bathroomCount', 'replumb'], 'the fixture did not exercise specs');
      assert.deepEqual(asDraft(d).siteUploadIds, site, 'the site uploads, in order');
      assert.deepEqual(asDraft(d).inspirationUploadIds, inspiration);
      // THE ROUND TRIP: what the read answers is a draft D4 accepts as it stands, and saving it
      // changes nothing — the whole detail, photographs included, reads the same afterwards.
      // Only a refused project is edited (0511): the save is a replacement, and the NEW project reads as the old one did, but for what
      // is its own — its address, its slug, its date, its status.
      await owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [id]);
      const back = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers, payload: asDraft(d) });
      assert.equal(back.statusCode, 200, back.body);
      const nu = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${back.json().id}`, headers: me.headers })).json();
      const own = ['id', 'slug', 'status', 'postedAt', 'publishedAt', 'reviewNote', 'views', 'sitePhotos', 'inspirationPhotos'];
      const strip = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).filter(([k]) => !own.includes(k)));
      assert.deepEqual(strip(nu), strip({ ...d, status: 'pending' }), 'a save of exactly what was read changed something');
      assert.deepEqual([nu.sitePhotos.map((p: { uploadId: string }) => p.uploadId), nu.inspirationPhotos.map((p: { uploadId: string }) => p.uploadId)], [site, inspiration]);
    } finally { await app.close(); }
  });

  test('a replacement tells the old project\'s contractor ONCE, by the deletion notice, and ends their offer; an edit of an open project tells '
    + 'nobody (0511, replacing H4g-1c: nobody edits, so there is no edit notice)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const created = await post(app, draft({ details: 'تركيب مكيفات سبليت في ثلاث غرف وصالة كبيرة' }));
      assert.equal(created.statusCode, 200, created.body);
      const { id } = created.json();
      // Opened by the owner: a quote is filed only on an open project (`applications_gate`).
      await owner!.query("UPDATE requests SET status = 'open', published_at = now() WHERE id = $1", [id]);
      // A contractor with a pending quote on it, made by the owner: D13 is another suite's.
      const applicant = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مقاول', true)
         ON CONFLICT (phone) DO UPDATE SET name = excluded.name RETURNING id`, [STRANGER])).rows[0].id as string;
      await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [applicant]);
      await owner!.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000)", [id, applicant]);
      const told = async () => (await owner!.query(
        "SELECT title, actor_id, by_system FROM notifications WHERE account_id = $1 AND type = 'requestUpdate' ORDER BY created_at, id",
        [applicant])).rows;
      assert.deepEqual(await told(), [], 'the quote itself told the applicant something');
      const edit = (over: Record<string, unknown>) =>
        app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers, payload: draft(over) });
      // OPEN: refused, nobody told.
      assert.equal((await edit({ details: 'تركيب مكيفات سبليت في أربع غرف وصالة كبيرة' })).statusCode, 409);
      assert.deepEqual(await told(), [], 'a refused edit told the applicant');
      // A refused replacement tells nobody either — the door is atomic: this one lands in the photograph door, after the new row
      // was written.
      await owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now() WHERE id = $1", [id]);
      const refused = await edit({ siteUploadIds: ['01890a5d-ac96-774b-bcce-b30209a00999'] });
      assert.equal(refused.statusCode, 409, refused.body);
      assert.equal(refused.json().error.reason, 'unknown_photo');
      assert.deepEqual(await told(), [], 'a refused replacement told the applicant');
      assert.equal((await owner!.query('SELECT status::text AS s FROM applications WHERE request_id = $1', [id])).rows[0].s, 'pending',
        'a refused replacement ended the offer');
      // REFUSED then REPLACED: told once, the offer ended, and the notice is the deletion's.
      assert.equal((await edit({ details: 'تركيب مكيفات سبليت في خمس غرف وصالة كبيرة' })).statusCode, 200);
      assert.deepEqual(await told(), [{ title: 'تم حذف الطلب', actor_id: me.id, by_system: false }]);
      assert.equal((await owner!.query('SELECT status::text AS s FROM applications WHERE request_id = $1', [id])).rows[0].s, 'rejected');
      assert.equal((await edit({ details: 'تركيب مكيفات سبليت في خمس غرف وصالة كبيرة' })).statusCode, 200, 'a repeat of the call');
      assert.equal((await told()).length, 1, 'a repeat of the call told the contractor again');
    } finally { await app.close(); }
  });

  test('core is reached directly too, with the real grants behind it', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const sessionId = (await owner!.query(
      `SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL
        ORDER BY created_at DESC LIMIT 1`, [me.id])).rows[0].id as string;
    const out = await withActor(pool!, { role: 'user', accountId: me.id, sessionId },
      (tx) => createRequest(tx, draft({ details: 'تمديد إنارة خارجية حول المنزل والحديقة' }) as RequestDraft));
    assert.equal(out.outcome, 'created');
    await app.close();
  });
});

// ---------------------------------------------------------------------------------------
// E-a — a project is not edited once hired (the owner, 19 Nov 2026, first-hand: «E-a»)

describe('E-a: a project is not edited once hired', () => {
  // Everything an edit could move, read as the owner: the row, its trades, its photos — and what the applicant was told.
  const snapshot = async (id: string, applicant: string) => ({
    row: (await owner!.query(
      `SELECT details, status::text AS status, cancelled_at IS NOT NULL AS cancelled, budget_min, budget_max, is_urgent,
              updated_at
         FROM requests WHERE id = $1`, [id])).rows[0],
    trades: (await owner!.query(
      'SELECT trade_id FROM request_trades WHERE request_id = $1 ORDER BY ordinal', [id])).rows.map((r) => Number(r.trade_id)),
    photos: (await owner!.query(
      'SELECT kind::text AS kind, ordinal, url FROM request_photos WHERE request_id = $1 ORDER BY kind, ordinal', [id])).rows,
    // The edit's own notice (0299/0475, `requestUpdate`), as the H4g-1c test above reads it.
    told: Number((await owner!.query(
      "SELECT count(*) FROM notifications WHERE account_id = $1 AND target_id = $2 AND type = 'requestUpdate'",
      [applicant, id])).rows[0].count),
  });
  // An open project of mine with a site photo, and a contractor with a quote on it: a stake an edit would tell (0299).
  const openWithAQuote = async (app: ReturnType<typeof buildServer>, details: string) => {
    const created = await post(app, draft({ details, siteUploadIds: [await uploaded(app)] }));
    assert.equal(created.statusCode, 200, created.body);
    const { id } = created.json() as { id: string };
    await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [id]);
    const applicant = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مقاول', true)
       ON CONFLICT (phone) DO UPDATE SET name = excluded.name RETURNING id`, [STRANGER])).rows[0].id as string;
    await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [applicant]);
    await owner!.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000)",
      [id, applicant]);
    return { id, applicant };
  };
  // The edit a form opened before the hire would send: every part of it different.
  const changed = async (app: ReturnType<typeof buildServer>) => draft({
    details: 'نص جديد بعد التعاقد يغيّر العمل المطلوب كله', budgetMin: 1000, budgetMax: 2000, isUrgent: true,
    tradeIds: [trades[2], trades[4]], siteUploadIds: [await uploaded(app)] });

  test('AN EDIT AFTER THE HIRE IS REFUSED, AND NOTHING MOVES: in progress, completed and cancelled each answer 409 '
    + 'edit_hired; the details, trades, photos and status stay, and the contractor is told nothing', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const { id, applicant } = await openWithAQuote(app, 'بناء سور خارجي للمنزل مع بوابة حديد');
      await owner!.query('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)',
        [id, me.id, applicant]);
      const states: Array<[string, string]> = [
        ['in progress', "status = 'inProgress', completed_at = NULL, cancelled_at = NULL"],
        ['completed', "status = 'completed', completed_at = now(), cancelled_at = NULL"],
        // 0390: a cancelled project is `closed` with `cancelled_at`.
        ['cancelled', "status = 'closed', completed_at = NULL, cancelled_at = now()"],
      ];
      for (const [name, set] of states) {
        await owner!.query(`UPDATE requests SET ${set} WHERE id = $1`, [id]);
        const before = await snapshot(id, applicant);
        const res = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers,
          payload: await changed(app) });
        assert.equal(res.statusCode, 409, `${name}: ${res.body}`);
        assert.deepEqual(refusal(res), { status: 409, code: 'conflict', reason: 'edit_hired' },
          `${name}: not refused by its own name (or refused naming a field)`);
        assert.deepEqual(await snapshot(id, applicant), before, `${name}: a refused edit moved something`);
      }
      assert.equal((await snapshot(id, applicant)).told, 0, 'the contractor was told of an edit that was refused');
    } finally { await app.close(); }
  });

  test('BEFORE THE HIRE IT IS LOCKED, NOT HIRED (0511): a project closed by hand (no hire, no cancel) is `edit_locked`, not `edit_hired` — each '
    + 'refusal its own sentence — and the contractor with a quote is told nothing', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const { id, applicant } = await openWithAQuote(app, 'تركيب أرضيات خشبية لغرفتين وممر');
      await owner!.query("UPDATE requests SET status = 'closed' WHERE id = $1", [id]);
      const before = await snapshot(id, applicant);
      const res = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: me.headers,
        payload: await changed(app) });
      assert.deepEqual(refusal(res), { status: 409, code: 'conflict', reason: 'edit_locked' });
      assert.deepEqual(await snapshot(id, applicant), before, 'a refused edit moved something');
      assert.equal(before.told, 0);
    } finally { await app.close(); }
  });
});

// ---------------------------------------------------------------------------------------
// D6/D7 — the customer ends their project (batch 29)

describe('finishing and withdrawing a project (D6, D7)', () => {
  test('finishing answers ONE thing for not-yours and not-there', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'غريب', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    const theirs = (await owner!.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
       VALUES ($1, $2, 'مشروع الغريب قيد التنفيذ', 'inProgress', now(), now()) RETURNING id`,
      [them, `غريب-fin-${Date.now()}`])).rows[0].id;
    const finish = (id: string) => app.inject({ method: 'POST',
      url: `/api/v1/requests/${id}/complete`, payload: {}, headers: me.headers });

    // BEFORE 0256 the first was 403 and the second 404 — a stranger could walk uuids and
    // learn which ones are projects. Both are 404 now.
    assert.equal((await finish(theirs)).statusCode, 404);
    assert.equal((await finish('01890a5d-ac96-774b-bcce-b30209a00999')).statusCode, 404);
    assert.equal((await owner!.query('SELECT status FROM requests WHERE id = $1', [theirs])).rows[0].status,
      'inProgress', 'a stranger finished somebody else\'s project');
    await app.close();
  });

  test('a project not in progress is its own answer, and one in progress finishes', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const { id } = (await post(app, draft({ details: 'تجديد واجهة المحل التجاري بالكامل' }))).json();
    // Still `pending`: a refusal the customer can act on, not a generic conflict.
    const early = await app.inject({ method: 'POST', url: `/api/v1/requests/${id}/complete`,
      payload: {}, headers: me.headers });
    assert.equal(early.statusCode, 409);
    assert.equal(early.json().error.reason, 'not_in_progress');

    // In progress, with a hire, and no payment plan — the lump-sum case.
    await owner!.query(
      `UPDATE requests SET status = 'inProgress', published_at = now(), reviewed_at = now()
        WHERE id = $1`, [id]);
    await owner!.query('DELETE FROM accounts WHERE phone = $1', [STRANGER]);
    const them = (await owner!.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مقاول', true) RETURNING id`,
      [STRANGER])).rows[0].id;
    await owner!.query(
      'INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)',
      [id, me.id, them]);
    // 0491: while the contractor can answer, D6 finishes nothing: 409 close_by_both, its own reason, and nothing written. The
    // project closes when both agree, in the hire's chat.
    const live = await app.inject({ method: 'POST', url: `/api/v1/requests/${id}/complete`,
      payload: { title: 'تجديد واجهة محل' }, headers: me.headers });
    assert.equal(live.statusCode, 409, live.body);
    assert.equal(live.json().error.reason, 'close_by_both');
    assert.equal((await owner!.query('SELECT status FROM requests WHERE id = $1', [id])).rows[0].status, 'inProgress');
    // It finishes alone once the contractor can no longer answer: suspended here.
    await owner!.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [them]);
    const done = await app.inject({ method: 'POST', url: `/api/v1/requests/${id}/complete`,
      payload: { title: 'تجديد واجهة محل' }, headers: me.headers });
    assert.equal(done.statusCode, 200, JSON.stringify(done.json()));
    assert.deepEqual(done.json(), { status: 'completed' });
    const row = (await owner!.query(
      'SELECT status, completed_at FROM requests WHERE id = $1', [id])).rows[0];
    assert.equal(row.status, 'completed');
    assert.ok(row.completed_at);
    // The engagement closes with it — a hire that is still open on a finished project is the
    // state reviews and the contractor's public count are built from.
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM engagements WHERE request_id = $1 AND completed_at IS NOT NULL',
      [id])).rows[0].count), 1);
    await app.close();
  });

  test('THE SET IS CLOSED: every raise the door makes, core has a name for', async (t) => {
    if (needDb(t)) return;
    // `completeRequest` ends `default: throw err`, which is a 500. So its switch is a claim
    // about a SET — these three are ALL the refusals the door can produce (four until 0544 took the payment plan's two,
    // and added none) — and a comment
    // cannot check that. `mokawlon-a0` measured it by hand auditing batch 29; it is a test
    // now, because a reading is true when it is made and a test is true when it is run.
    //
    // The two sides are read from DIFFERENT PLACES on purpose: the names the door raises come
    // from `pg_proc`, the names core handles from the source file. A test reading both from
    // one place would agree with itself.
    const STRIP = "regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g')";
    const { rows } = await owner!.query(
      `SELECT DISTINCT (regexp_match(line, 'CONSTRAINT = ''([a-z_]+)'''))[1] AS name
         FROM pg_proc, regexp_split_to_table(${STRIP}, chr(10)) AS line
        WHERE proname = 'request_complete' AND line LIKE '%CONSTRAINT = %'`);
    const raised = rows.map((r) => String(r.name)).sort();

    const src = await readFile(new URL('../../core/src/request-write.ts', import.meta.url), 'utf8');
    const body = src.slice(src.indexOf('export async function completeRequest'));
    const handled = [...body.slice(0, body.indexOf('default:'))
      .matchAll(/case '([a-z_]+)':/g)].map((m) => m[1]).sort();

    // CONTROLS FIRST, both sides: an empty set compares equal to an empty set, and this would
    // then pass over nothing at all.
    assert.ok(raised.length >= 3, `the door raises ${raised.length} named refusals; the query is wrong`);
    assert.ok(handled.length >= 3, `core handles ${handled.length} names; the parse is wrong`);
    // And the set itself, read from the door: the plan's two are gone (0544; the owner, 27 Nov 2026).
    assert.deepEqual(raised, ['request_close_by_both', 'request_in_progress', 'request_is_yours']);
    assert.deepEqual(raised, handled,
      'the door and core disagree about the set of refusals: a name the door raises and core '
      + 'does not handle reaches `default: throw` and becomes a 500 nobody can act on');

    // AND NO RAISE IS UNNAMED. Four raises, three names — `request_is_yours` appears twice,
    // which IS the collapse that closed the oracle, so those two counts differ on purpose.
    const { rows: [c] } = await owner!.query(
      `SELECT count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises,
              count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(${STRIP}, chr(10)) AS line
        WHERE proname = 'request_complete'`);
    assert.equal(Number(c.raises), Number(c.named),
      `${Number(c.raises) - Number(c.named)} raise(s) carry no CONSTRAINT, so they reach `
      + 'default: throw and become a 500');
  });

  test('withdrawing is final, lets both galleries go, and a stranger gets 404', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const site = [await uploaded(app)];
    const insp = [await uploaded(app)];
    const { id } = (await post(app, draft({ details: 'تركيب نظام ري بالتنقيط للحديقة',
      siteUploadIds: site, inspirationUploadIds: insp }))).json();
    const gone = await app.inject({ method: 'DELETE', url: `/api/v1/requests/${id}`,
      headers: me.headers });
    assert.equal(gone.statusCode, 204);
    assert.ok((await owner!.query('SELECT deleted_at FROM requests WHERE id = $1', [id])).rows[0].deleted_at);
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL',
      [[...site, ...insp]])).rows[0].count), 2, 'a withdrawn project\'s pictures are kept for ever');
    // Twice over is a 404, and a withdrawn project is no longer editable or listable.
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${id}`,
      headers: me.headers })).statusCode, 404);
    assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`,
      headers: me.headers })).statusCode, 404);
    assert.equal((await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`,
      headers: me.headers, payload: draft({ details: 'تعديل مشروع مسحوب من اللوحة' }) })).statusCode, 404);
    await app.close();
  });

  test('withdrawing tells the applicant with a stake, once; completing tells the hire — by the doors, in the same transaction (H4h-2)', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      // A contractor, made by the owner: quoting (D13) and hiring (D16) are other suites'.
      const them = (await owner!.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مقاول', true)
         ON CONFLICT (phone) DO UPDATE SET name = excluded.name RETURNING id`, [STRANGER])).rows[0].id as string;
      await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [them]);
      const told = async (title: string, target: string | null) => Number((await owner!.query(
        `SELECT count(*) AS n FROM notifications
          WHERE account_id = $1 AND type = 'requestUpdate' AND title = $2 AND target_id IS NOT DISTINCT FROM $3::uuid`,
        [them, title, target])).rows[0].n);

      // D7 — a published project with a pending quote on it.
      const posted = await post(app, draft({ details: 'ترميم سور المنزل الخارجي وإعادة دهانه بالكامل' }));
      assert.equal(posted.statusCode, 200, posted.body);
      const gone = posted.json().id as string;
      await owner!.query("UPDATE requests SET status = 'open', published_at = now() WHERE id = $1", [gone]);
      await owner!.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000)", [gone, them]);
      const before = await told('تم حذف الطلب', null);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${gone}`, headers: me.headers })).statusCode, 204);
      assert.equal(await told('تم حذف الطلب', null), before + 1, 'the applicant was not told the project was taken down');
      // Twice over is still a 404 — and it tells nobody a second time.
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${gone}`, headers: me.headers })).statusCode, 404);
      assert.equal(await told('تم حذف الطلب', null), before + 1, 'a second DELETE told the applicant again');

      // D6 — in progress with that contractor as the hire, and no payment plan: the lump-sum case.
      const second = await post(app, draft({ details: 'تركيب مظلات سيارات في الفناء الأمامي للمنزل' }));
      assert.equal(second.statusCode, 200, second.body);
      const done = second.json().id as string;
      await owner!.query("UPDATE requests SET status = 'inProgress', published_at = now(), reviewed_at = now() WHERE id = $1", [done]);
      await owner!.query('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)', [done, me.id, them]);
      assert.equal(await told('تم إنجاز المشروع', done), 0);
      // 0491: the customer finishes alone only once the contractor can no longer answer (suspended here); a suspended account
      // is still written its notice (0464 leaves out the deleted only).
      await owner!.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [them]);
      const finished = await app.inject({ method: 'POST', url: `/api/v1/requests/${done}/complete`, payload: {}, headers: me.headers });
      assert.equal(finished.statusCode, 200, finished.body);
      assert.equal(await told('تم إنجاز المشروع', done), 1, 'the hire was not told the project was finished');
    } finally { await app.close(); }
  });
  test('a project\'s flips have a budget (0301): four in the hour answer 200, the fifth is a 429 by its own name and changes nothing', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    try {
      const posted = await post(app, draft({ details: 'تبليط مدخل الفيلا والممر الجانبي بالكامل' }));
      assert.equal(posted.statusCode, 200, posted.body);
      const id = posted.json().id as string;
      await owner!.query("UPDATE requests SET status = 'open', published_at = now() WHERE id = $1", [id]);
      const flip = (status: 'open' | 'closed') =>
        app.inject({ method: 'POST', url: `/api/v1/requests/${id}/status`, payload: { status }, headers: me.headers });
      for (const s of ['closed', 'open', 'closed', 'open'] as const) {
        const r = await flip(s);
        assert.deepEqual([r.statusCode, r.json().status], [200, s], r.body);
      }
      const fifth = await flip('closed');
      assert.deepEqual([fifth.statusCode, fifth.json().error.code], [429, 'toggle_limit'], fifth.body);
      assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s, 'open',
        'a refused flip changed the project');
    } finally {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'request_flip'");
      await app.close();
    }
  });
});

/** A region's own entry that has districts, with one of them: «الرياض» and its 112 are the first in the seeds. */
async function regionEntryWithADistrict(): Promise<{ id: number; region: number; district: number }> {
  const { rows: [r] } = await owner!.query(
    `SELECT c.id, c.region_id, (SELECT d.id FROM districts d WHERE d.city_id = c.id ORDER BY d.id LIMIT 1) AS district
       FROM cities c WHERE c.is_region AND EXISTS (SELECT 1 FROM districts d WHERE d.city_id = c.id) ORDER BY c.id LIMIT 1`);
  assert.ok(r?.district, 'the seeds hold no region entry with districts, so this measures nothing'); // CONTROL
  return { id: Number(r.id), region: Number(r.region_id), district: Number(r.district) };
}

describe("a region's own entry is a city (the owner, 22 October 2026)", () => {
  // Both apps' pickers offer each region's entry as its seat city, the old data holds it, and districts hang
  // off it (254 of 612). Every write refused it until 0334; now it is a place like any other city.
  test('posted in one, with one of its districts, the place is that entry, its region and the district', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const seat = await regionEntryWithADistrict();
    const made = await post(app, draft({ cityId: seat.id, districtId: seat.district }));
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const row = (await owner!.query('SELECT city_id, region_id, district_id FROM requests WHERE id = $1', [made.json().id])).rows[0];
    assert.deepEqual([Number(row.city_id), Number(row.region_id), Number(row.district_id)], [seat.id, seat.region, seat.district]);
    await app.close();
  });
});
