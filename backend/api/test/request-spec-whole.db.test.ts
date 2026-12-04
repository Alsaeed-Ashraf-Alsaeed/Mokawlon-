// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS E6S — a fraction in a whole-number question of a PROJECT is refused by name, written the way production writes it (D3 and D4
// over HTTP, a customer with a published project that a moderator refused) and read the way each person reads it.
//
// `bathroomCount` is an integer question of the `bathroom` project type, 1 to 100 (the catalogue's own row). What is held:
//   * POST and PATCH answer `400 {error:{code:'spec_not_whole', field:'bathroomCount'}}` for 2.5 and '2.5', and leave NO project, NO
//     trade row and NO replacement; the project an edit would have replaced is untouched and its offer still waiting;
//   * THE NOTICE PROOF IS NOT VACUOUS. A moderator is told of a project by a digest deduped per moderator by title, 15 minutes and UNREAD
//     (0509), and of a replacement (an INSERT with `replaces`, 0507 `v_back`) by a notice that is never deduped; the applicant of the
//     project it replaces is told «تم حذف الطلب». So each refused arm CLEARS the inboxes first and asserts them empty, refuses, and
//     asserts them still empty; and after the refusals a valid write of the same body shows the very notices the refusal would have
//     caused, exactly once each, so «told nobody» is not green because the trigger was asleep;
//   * a whole number is kept (2, '2.0'), an out-of-range fraction (0.5, below the minimum 1) is the silent drop it always was;
//   * EVERY READER shows a fraction already stored: the project page of an OPEN project, the customer's own copy, and the page a STRANGER
//     reads once the project is off the board (`publicOffBoardSpecs`, which a flagged reader would answer with `400 spec_not_whole`).
//
// Every value, key and title is written out here by hand, never read from the constant under test.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180008', APPLICANT = '+966552180007', MODERATOR = '+966552190512';
const PHONES = [CUSTOMER, APPLICANT, MODERATOR];
const DIGEST = 'مشاريع جديدة بانتظار المراجعة';
const BACK = 'مشروع أُعيد إرساله للمراجعة';
const DELETED = 'تم حذف الطلب';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let me: Who, applicant: Who, mod: Who;
let city = 0, trade = 0;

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
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  // A moderator's row is the loader's to delete (the guard on `moderators`); the accounts go with it.
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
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
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query(
        `INSERT INTO accounts (phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id`, [phone, name, city])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(signed.accessToken, `${name} never signed in: ${JSON.stringify(signed)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    };
    me = await signIn(CUSTOMER, 'عميل');
    applicant = await signIn(APPLICANT, 'مقاول');
    mod = await signIn(MODERATOR, 'مشرف');
    await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [applicant.id]);
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod.id]);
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

type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });

// The `bathroom` project type: `bathroomCount` is its integer question (1..100). Every body is a project the form could send.
const draft = (details: string, specs: Record<string, unknown>) => ({
  details, cityId: city, budgetMin: 20000, budgetMax: 60000, isUrgent: false, projectTypeKey: 'bathroom',
  tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [], specs,
});
const post = (app: Server, payload: object) => app.inject({ method: 'POST', url: '/api/v1/requests', payload, headers: me.headers });
const patch = (app: Server, id: string, payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, payload, headers: me.headers });
const wire = (field: string) => ({ error: { code: 'spec_not_whole', field } });
const stored = async (id: string) => (await owner!.query('SELECT specs FROM requests WHERE id = $1', [id])).rows[0].specs;
const projects = async () => Number((await owner!.query('SELECT count(*) AS n FROM requests WHERE customer_id = $1', [me.id])).rows[0].n);
const tradeRows = async () => Number((await owner!.query(
  'SELECT count(*) AS n FROM request_trades WHERE request_id IN (SELECT id FROM requests WHERE customer_id = $1)', [me.id])).rows[0].n);
/** An inbox by title, every type, oldest first: counted as a whole, never filtered to the title under test. */
const told = async (who: Who) => (await owner!.query('SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who.id])).rows.map((r) => r.title as string);
const clear = async (...who: Who[]) => {
  await owner!.query('DELETE FROM notifications WHERE account_id = ANY($1)', [who.map((w) => w.id)]);
  for (const w of who) assert.deepEqual(await told(w), [], 'an inbox was not emptied');
};
/** A project of the customer's that the moderator REFUSED after it was open, holding one waiting offer (the pattern of request-write.db.test.ts). */
async function refusedWithAnOffer(app: Server, details: string): Promise<string> {
  const posted = await post(app, draft(details, { bathroomCount: 2 }));
  assert.equal(posted.statusCode, 200, posted.body);
  const id = posted.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [id]);
  await owner!.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000)", [id, applicant.id]);
  await owner!.query("UPDATE requests SET status = 'rejected', review_note = 'اذكر الحي', reviewed_at = now() WHERE id = $1", [id]);
  return id;
}

describe('a fraction in a whole-number question of a project (goods E6S)', () => {
  test('POST: refused by name, no project, no trade row, no notice; then the same body with a whole number writes, and the moderator is told once', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await clear(mod);
      const [before, tradesBefore] = [await projects(), await tradeRows()];
      for (const bad of [2.5, '2.5']) {
        const res = await post(app, draft('تجديد حمام رئيسي بالكامل وتغيير السباكة والبلاط', { bathroomCount: bad }));
        assert.equal(res.statusCode, 400, `${JSON.stringify(bad)}: ${res.body}`);
        assert.deepEqual(res.json(), wire('bathroomCount'), `${JSON.stringify(bad)}: the wire body`);
      }
      assert.deepEqual([await projects(), await tradeRows()], [before, tradesBefore], 'a refused post left a project or a trade row');
      assert.deepEqual(await told(mod), [], 'a refused post told the moderator');
      // THE POSITIVE CONTROL: the same project with a whole number, so the silence above was the refusal's.
      const ok = await post(app, draft('تجديد حمام رئيسي بالكامل وتغيير السباكة والبلاط', { bathroomCount: 2 }));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual([await projects(), await tradeRows()], [before + 1, tradesBefore + 1]);
      assert.deepEqual(await told(mod), [DIGEST], 'CONTROL: a posted project must tell the moderator exactly once, or «told nobody» above proves nothing');
      assert.deepEqual(await stored(ok.json().id), { bathroomCount: 2 });
    } finally { await app.close(); }
  });

  test('POST: a whole number is kept however it is written, and a fraction below the minimum is dropped, not refused (range first)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const kind = (await owner!.query(
        `SELECT kind, min_value::float8 AS min, max_value::float8 AS max FROM spec_fields WHERE catalogue = 'project' AND owner_key = 'bathroom' AND key = 'bathroomCount'`)).rows;
      assert.deepEqual(kind, [{ kind: 'integer', min: 1, max: 100 }], 'the question the cases below rest on is not the one written out here');
      const whole = await post(app, draft('تركيب خلاط جديد وتغيير سخان المياه في حمام الضيوف', { bathroomCount: '2.0' }));
      assert.equal(whole.statusCode, 200, whole.body);
      assert.deepEqual(await stored(whole.json().id), { bathroomCount: 2 }, '\'2.0\' is a whole number, stored as the number 2');
      const low = await post(app, draft('إصلاح تسريب في حمام الخادمة وإعادة التمديدات', { bathroomCount: 0.5 }));
      assert.equal(low.statusCode, 200, low.body);
      assert.deepEqual(await stored(low.json().id), {}, '0.5 is below the minimum 1: dropped, and neither kept nor refused');
      const edge = await post(app, draft('تغيير بلاط حمام الضيوف بالكامل مع العزل', { bathroomCount: 1.5 }));
      assert.deepEqual([edge.statusCode, edge.json()], [400, wire('bathroomCount')], '1.5 is inside the range, so it is refused');
    } finally { await app.close(); }
  });

  test('PATCH of a refused project that holds an offer: refused by name, the old project and its offer untouched, nobody told; then a whole-number edit replaces it and tells the moderator and the applicant, once each', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await refusedWithAnOffer(app, 'ترميم حمام الضيوف وتغيير الأدوات الصحية والبلاط');
      await clear(mod, applicant);
      const snapshot = async () => (await owner!.query(
        'SELECT details, status::text AS status, specs, deleted_at, updated_at, reviewed_at FROM requests WHERE id = $1', [id])).rows[0];
      const offer = async () => (await owner!.query('SELECT status::text AS s FROM applications WHERE request_id = $1', [id])).rows.map((r) => r.s);
      const was = await snapshot();
      assert.deepEqual([was.status, was.deleted_at, await offer()], ['rejected', null, ['pending']], 'the fixture is not a refused project with a waiting offer');
      const [before, replacements] = [await projects(), Number((await owner!.query('SELECT count(*) AS n FROM requests WHERE replaces = $1', [id])).rows[0].n)];
      for (const bad of [2.5, '2.5']) {
        const res = await patch(app, id, draft('ترميم حمام الضيوف وتغيير الأدوات الصحية والبلاط في حي النرجس', { bathroomCount: bad }));
        assert.equal(res.statusCode, 400, `${JSON.stringify(bad)}: ${res.body}`);
        assert.deepEqual(res.json(), wire('bathroomCount'), `${JSON.stringify(bad)}: the wire body`);
      }
      assert.deepEqual(await snapshot(), was, 'a refused edit changed the old project');
      assert.deepEqual(await offer(), ['pending'], 'a refused edit ended the offer');
      assert.equal(await projects(), before, 'a refused edit made a project');
      assert.equal(Number((await owner!.query('SELECT count(*) AS n FROM requests WHERE replaces = $1', [id])).rows[0].n), replacements, 'a refused edit made a replacement');
      assert.deepEqual(await told(mod), [], 'a refused edit told the moderator');
      assert.deepEqual(await told(applicant), [], 'a refused edit told the applicant');
      // THE POSITIVE CONTROL, on the same project and the same doors: the edit with a whole number is the replacement 0511 makes.
      const ok = await patch(app, id, draft('ترميم حمام الضيوف وتغيير الأدوات الصحية والبلاط في حي النرجس', { bathroomCount: 3 }));
      assert.equal(ok.statusCode, 200, ok.body);
      const nu = ok.json().id as string;
      assert.notEqual(nu, id, 'the edit answered the old project');
      assert.deepEqual(await stored(nu), { bathroomCount: 3 });
      assert.deepEqual(await told(mod), [BACK], 'CONTROL: a replacement must tell the moderator exactly once, or «told nobody» above proves nothing');
      assert.deepEqual(await told(applicant), [DELETED], 'CONTROL: a replacement must tell the applicant exactly once, or «told nobody» above proves nothing');
      assert.deepEqual(await offer(), ['rejected'], 'the replacement left the offer waiting');
    } finally { await app.close(); }
  });

  test('PATCH of a refused project with no offer on it: refused by name and nobody told, then replaced, and only the moderator is told', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const posted = await post(app, draft('إنشاء مجلس خارجي مع مدخل مستقل للضيوف وحمام', { bathroomCount: 1 }));
      assert.equal(posted.statusCode, 200, posted.body);
      const id = posted.json().id as string;
      await owner!.query("UPDATE requests SET status = 'rejected', review_note = 'اذكر الحي', reviewed_at = now() WHERE id = $1", [id]);
      await clear(mod, applicant);
      const was = (await owner!.query('SELECT details, status::text AS status, specs, deleted_at, updated_at FROM requests WHERE id = $1', [id])).rows[0];
      const res = await patch(app, id, draft('إنشاء مجلس خارجي مع مدخل مستقل للضيوف وحمام في حي الياسمين', { bathroomCount: 1.25 }));
      assert.deepEqual([res.statusCode, res.json()], [400, wire('bathroomCount')]);
      assert.deepEqual((await owner!.query('SELECT details, status::text AS status, specs, deleted_at, updated_at FROM requests WHERE id = $1', [id])).rows[0], was);
      assert.equal(Number((await owner!.query('SELECT count(*) AS n FROM requests WHERE replaces = $1', [id])).rows[0].n), 0, 'a refused edit made a replacement');
      assert.deepEqual([await told(mod), await told(applicant)], [[], []], 'a refused edit told somebody');
      const ok = await patch(app, id, draft('إنشاء مجلس خارجي مع مدخل مستقل للضيوف وحمام في حي الياسمين', { bathroomCount: 2 }));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual([await told(mod), await told(applicant)], [[BACK], []], 'CONTROL: a replacement tells the moderator, and nobody else when no offer was on it');
    } finally { await app.close(); }
  });

  test('PATCH of a project a moderator TOOK DOWN (cancelled, hidden) that holds an offer: refused by name and nobody told, then replaced, telling the moderator and the applicant once each', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const posted = await post(app, draft('تركيب نظام تدفئة أرضية في حمام الضيوف', { bathroomCount: 1 }));
      assert.equal(posted.statusCode, 200, posted.body);
      const id = posted.json().id as string;
      await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [id]);
      await owner!.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000)", [id, applicant.id]);
      // A moderator's cancel marks the project closed, cancelled and hidden from ONE clock (0532's CHECK `requests_cancelled_by_moderator`);
      // the offer is left waiting here, which is what a replacement tells the applicant about.
      await owner!.query("UPDATE requests SET status = 'closed', cancelled_at = now(), cancelled_by_moderator_at = now(), deleted_at = now() WHERE id = $1", [id]);
      await clear(mod, applicant);
      const snapshot = async () => (await owner!.query(
        'SELECT details, status::text AS status, specs, deleted_at, cancelled_by_moderator_at, updated_at FROM requests WHERE id = $1', [id])).rows[0];
      const was = await snapshot();
      assert.ok(was.deleted_at !== null && was.cancelled_by_moderator_at !== null, 'the fixture is not a taken-down project');
      const res = await patch(app, id, draft('تركيب نظام تدفئة أرضية في حمام الضيوف مع عزل', { bathroomCount: 1.5 }));
      assert.deepEqual([res.statusCode, res.json()], [400, wire('bathroomCount')]);
      assert.deepEqual(await snapshot(), was, 'a refused edit changed the taken-down project');
      assert.equal(Number((await owner!.query('SELECT count(*) AS n FROM requests WHERE replaces = $1', [id])).rows[0].n), 0, 'a refused edit made a replacement');
      assert.deepEqual((await owner!.query('SELECT status::text AS s FROM applications WHERE request_id = $1', [id])).rows.map((r) => r.s), ['pending'], 'a refused edit ended the offer');
      assert.deepEqual([await told(mod), await told(applicant)], [[], []], 'a refused edit told somebody');
      const ok = await patch(app, id, draft('تركيب نظام تدفئة أرضية في حمام الضيوف مع عزل', { bathroomCount: 2 }));
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual(await told(mod), [BACK], 'CONTROL: a replacement of a taken-down project must tell the moderator exactly once');
      assert.deepEqual(await told(applicant), [DELETED], 'CONTROL: it must tell the waiting applicant exactly once');
    } finally { await app.close(); }
  });

  test('EVERY READER shows a fraction already stored: the page of an open project, the customer\'s own copy, and the page a stranger reads once the project is off the board', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const posted = await post(app, draft('تركيب مغسلة وخلاط ومرآة في حمام الصالة', { bathroomCount: 2 }));
      assert.equal(posted.statusCode, 200, posted.body);
      const { id, slug } = posted.json() as { id: string; slug: string };
      // What an older writer stored (the loader writes `specs` verbatim), on an OPEN project.
      await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now(), specs = $2::jsonb WHERE id = $1", [id, JSON.stringify({ bathroomCount: 2.5 })]);
      assert.deepEqual(await stored(id), { bathroomCount: 2.5 }, 'the fixture did not store the fraction, so the readers below judge nothing');
      const page = await app.inject({ method: 'GET', url: `/api/v1/requests/${slug}`, headers: APP });
      assert.equal(page.statusCode, 200, page.body);
      assert.deepEqual(page.json().specs, { bathroomCount: 2.5 }, 'the project page refused or rewrote a stored fraction');
      const mine = await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: me.headers });
      assert.equal(mine.statusCode, 200, mine.body);
      assert.deepEqual(mine.json().specs, { bathroomCount: 2.5 }, 'the customer\'s own copy refused or rewrote a stored fraction');
      // V8: OFF the board, a stranger (no account at all) reads through `publicOffBoardSpecs`, which a flagged reader would answer with `400 spec_not_whole`.
      await owner!.query("UPDATE requests SET status = 'closed' WHERE id = $1", [id]);
      const off = await app.inject({ method: 'GET', url: `/api/v1/requests/${slug}`, headers: APP });
      assert.equal(off.statusCode, 200, `the off-board page was not served: ${off.body}`);
      assert.equal(off.json().status, 'closed', 'the project is not off the board, so this reader is the same one as above');
      assert.deepEqual(off.json().specs, { bathroomCount: 2.5 }, 'the off-board page refused or rewrote a stored fraction');
    } finally { await app.close(); }
  });
});
