// منصة مقاولون — D12, D13 and D14 over HTTP, against the database (batch 30).
//
// The contractor's side of a project, and the first write surface in this migration with TWO
// signed-in people in one test: a customer who posts and a contractor who quotes. That is
// what makes it worth its own file — every refusal here is about WHICH of them is asking.
//
// The three things these tests are built to hold, because each has already been got wrong
// somewhere in this repository:
//
//   * A REFILE KEEPS THE VISIT AND THE NEGOTIATION. They belong to both parties. Firebase
//     expressed this as `scrubRefilePayload`, a denylist of fields to strip; core expresses
//     it as the column list it writes, so a field is kept by being absent. The test sets a
//     visit and a negotiation, re-files, and asserts they survived — because a denylist and
//     a column list are indistinguishable until something is added to the table.
//   * NOT MINE AND NOT THERE ARE ONE ANSWER. A 404 that means "no quote of yours" and a 404
//     that means "no such project" have to be the same 404, or the route can be walked to
//     learn which project ids are real.
//   * AN APPROVED QUOTE IS NOT REWRITTEN. The customer hired on those terms.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { readFile } from 'node:fs/promises';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { fileQuote, withdrawQuote, myQuote } from '../../core/src/application-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180014';
const CONTRACTOR = '+966552180015';
const RIVAL = '+966552180016';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL];

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who;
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
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'",
    [PHONES]);
  // The withdrawal budget (0307) is keyed by the QUOTE, which leaves with its contractor below.
  await owner!.query(
    `DELETE FROM rate_limits WHERE scope = 'quote_withdraw' AND key IN (SELECT a.id::text FROM applications a
       JOIN accounts c ON c.id = a.contractor_id WHERE c.phone = ANY($1))`, [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  // As the loader: 0489's agreed-price case holds negotiation rounds, which are append-only (batch 34).
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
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
    const signIn = async (phone: string, name: string, isContractor: boolean): Promise<Who> => {
      const id = (await owner!.query(
        'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
        [phone, name])).rows[0].id as string;
      if (isContractor) {
        await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      }
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const done = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify',
        payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(done.accessToken, `${name} never signed in: ${JSON.stringify(done)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${done.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل', false);
    contractor = await signIn(CONTRACTOR, 'مقاول', true);
    rival = await signIn(RIVAL, 'منافس', true);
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

// EACH PROJECT NEEDS ITS OWN WORDS. D3 refuses a second project from the same customer with
// the same trades and `similarity > 0.85` inside 24 hours, so a numbered template — which is
// what the first draft of this file used — is refused from the second test onwards. The
// numbers differ and the words do not, and similarity is over the words.
const JOBS = [
  'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس',
  'تمديد شبكة كهرباء كاملة وتركيب لوحة توزيع جديدة',
  'ترميم المطبخ مع تغيير السيراميك والدواليب',
  'تركيب مظلة سيارات من الحديد المجلفن أمام المنزل',
  'عزل مائي لسطح الفيلا ومعالجة تسريبات الخزان العلوي',
  'تشطيب شقة كاملة دهان وأرضيات وأبواب خشبية',
  'تنسيق حديقة منزلية وزراعة نجيل طبيعي وشبكة ري',
  'صيانة مكيفات مركزية وتنظيف مجاري التكييف',
  'هدم جدار داخلي وتوسعة صالة المجلس',
  'تركيب مصعد منزلي لثلاثة أدوار مع أعمال الباطون',
  'سباكة كاملة لدورتي مياه وتغيير المواسير القديمة',
  'واجهة حجر طبيعي للمنزل مع إضاءة خارجية',
  // Three more for 0306's cases: a contractor's own project, and a customer refused on two.
  'بناء غرفة حارس عند مدخل الاستراحة مع دورة مياه صغيرة',
  'تركيب ألواح عزل حراري لسقف المستودع الخلفي',
  'صبغ الأسوار الخارجية وإصلاح تشققات اللياسة',
  // Three more for 0307's: the customer told of a new quote, of a refused save, and of withdrawals.
  'تبليط ممرات الحديقة ببلاط متداخل وتركيب بردورات',
  'تركيب نظام كاميرات مراقبة وإنذار للفيلا',
  'إنشاء مسبح خارجي صغير مع غرفة مضخات',
  // One more for H5-1b-3a's validity bound.
  'تركيب واجهات زجاجية للمحل التجاري مع باب أوتوماتيكي',
  // One more for 0485: a quote another was picked over stays closed.
  'ترميم دورات مياه الدور الأرضي وتغيير التمديدات الصحية',
  // Two more: a withdrawn quote and a refused one stay closed (0510; they held 0489's re-offer after a withdrawal), and an agreed
  // price that stands (0489).
  'تركيب مظلات قماشية للجلسة الخارجية مع إنارة',
  'تكسية درج المنزل بالرخام وتركيب درابزين',
];
let n = 0;
/** A project the moderator has opened, which is the only state a quote may be filed against. */
async function openProject(app: Server, owner_: Who = customer): Promise<string> {
  const details = JOBS[n++];
  assert.ok(details, 'the file has more projects than JOBS has distinct descriptions');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: owner_.headers,
    payload: { details,
               cityId: city, isUrgent: false, tradeIds: [trade],
               siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const { id } = made.json();
  // Opened the way D21 opens it. Done here rather than through the admin route because this
  // file is about the contractor's side and a moderator fixture would be a second subject.
  await owner!.query(
    `UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1`, [id]);
  return id as string;
}
/** An open project a CONTRACTOR's account holds. Since 0369 (NOT-A-CUSTOMER) no contractor posts one through
 *  the API, but the loader brings over the ones Firebase let them post, so the state is still real: posted by the
 *  customer, then handed over by the owner connection, the way a loaded row arrives with its poster already set. */
async function contractorsProject(app: Server, holder: Who): Promise<string> {
  const id = await openProject(app);
  const moved = await owner!.query('UPDATE requests SET customer_id = $2 WHERE id = $1', [id, holder.id]);
  assert.equal(moved.rowCount, 1, 'the project was not handed over');
  return id;
}
const quote = (app: Server, who: Who, requestId: string, body: object = {}) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${requestId}/applications/me`,
               headers: who.headers, payload: { message: 'عرض سعر', price: 15000, ...body } });
const mine = (app: Server, who: Who, requestId: string) =>
  app.inject({ method: 'GET', url: `/api/v1/requests/${requestId}/applications/me`, headers: who.headers });
const withdraw = (app: Server, who: Who, requestId: string) =>
  app.inject({ method: 'DELETE', url: `/api/v1/requests/${requestId}/applications/me`, headers: who.headers });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) =>
  ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

/** Approve through the existing door, as the customer. D16 has no route yet (batch 30 built
 *  D12–D14 deliberately ahead of it), so the fixture calls the door the route will call. */
async function approve(applicationId: string): Promise<void> {
  await decide(applicationId, 'approved');
}
/** The customer's decision on a quote, through the door D16's route calls, as the customer. */
async function decide(applicationId: string, status: 'approved' | 'rejected' | 'pending'): Promise<void> {
  await owner!.query('BEGIN');
  await owner!.query("SELECT set_config('app.role', 'user', true)");
  await owner!.query("SELECT set_config('app.account_id', $1, true)", [customer.id]);
  await owner!.query('SELECT application_decide($1, $2::application_status)', [applicationId, status]);
  await owner!.query('COMMIT');
}

describe('filing a quote (D13)', () => {
  test('the first one is new, and the count is the trigger\'s', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    const res = await quote(app, contractor, id, { message: 'أنفذ العمل خلال شهر', price: 42000, durationDays: 30 });
    assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
    const { isNew, status } = res.json();
    assert.equal(isNew, true);
    assert.equal(status, 'pending', 'a client that sent `approved` would be deciding its own quote');

    const row = (await owner!.query(
      `SELECT a.contractor_id, a.price, a.status::text AS status, r.applications_count
         FROM applications a JOIN requests r ON r.id = a.request_id WHERE a.request_id = $1`,
      [id])).rows[0];
    assert.equal(row.contractor_id, contractor.id);
    assert.equal(Number(row.price), 42000);
    // `trg_applications_count` maintains this. Core must not compute it — two writers of one
    // maintained counter is how they come to disagree.
    assert.equal(Number(row.applications_count), 1);
    await app.close();
  });

  test('THE CUSTOMER IS TOLD of a new quote, with its price — and not of a re-file (0307)', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    const told = async () => (await owner!.query(
      `SELECT title, body, actor_id FROM notifications
        WHERE account_id = $1 AND target_id = $2 AND type = 'serviceRequested'`, [customer.id, id])).rows;
    assert.equal((await quote(app, contractor, id, { price: 42000 })).json().isNew, true);
    assert.deepEqual(await told(), [{ title: 'عرض جديد على طلبك', body: 'مقاول قدّم عرضًا بـ 42,000 ريال على طلبك', actor_id: contractor.id }]);
    // A re-file — a typo fixed, a price changed — is the same quote: no second «عرض جديد».
    assert.equal((await quote(app, contractor, id, { price: 39000 })).json().isNew, false);
    assert.equal((await told()).length, 1, 'a re-file was announced as a new quote');
    await app.close();
  });

  test('A RE-FILE TELLS THE CUSTOMER the quote changed (NOTIFY-ALL B1, 0376): once a quarter hour, the contractor named, the project its target', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    const changed = async () => (await owner!.query(
      `SELECT title, body, actor_id, target_type FROM notifications
        WHERE account_id = $1 AND target_id = $2 AND type = 'applicationUpdate' AND title = 'تم تحديث عرض سعر على مشروعك'`, [customer.id, id])).rows;
    await quote(app, contractor, id, { price: 42000 });
    assert.deepEqual(await changed(), [], 'a new quote was announced as a change');
    // 0501 (the owner, 20 Nov 2026: the offer sheet; the plan's §1.4b-12, §14.7): the words carry the price, and a save that
    // MOVES the price is told every time; the quarter hour holds only saves that leave it as it was.
    await quote(app, contractor, id, { price: 39000 });
    assert.deepEqual(await changed(), [{ title: 'تم تحديث عرض سعر على مشروعك', body: 'حدّث مقاول عرضه: 39,000 ريال', actor_id: contractor.id, target_type: 'request' }]);
    await quote(app, contractor, id, { price: 39000, message: 'تصحيح خطأ إملائي' });
    assert.equal((await changed()).length, 1, 'two saves of one price inside a quarter hour told twice');
    await quote(app, contractor, id, { price: 38000 });
    assert.equal((await changed()).length, 2, 'a moved price waited for the quarter hour');
    await owner!.query("UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = $1 AND target_id = $2", [customer.id, id]);
    await quote(app, contractor, id, { price: 38000, message: 'تصحيح آخر' });
    assert.equal((await changed()).length, 3, 'a save a quarter hour later told nobody');
    // A save the milestones refuse is rolled back with its notice.
    const dup = [{ stageKey: 'a', title: 'أ' }, { stageKey: 'a', title: 'ب' }];
    assert.notEqual((await quote(app, contractor, id, { price: 36000, proposedStages: dup })).statusCode, 200);
    assert.equal((await changed()).length, 3, 'a refused save told the customer');
    await app.close();
  });

  test('A QUOTE VALID FOR UP TO TEN YEARS FILES — the column\'s, Firebase\'s and both forms\' bound — and a day more is refused by the schema (H5-1b-3a)', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    assert.deepEqual(refusal(await quote(app, contractor, id, { validDays: 3651 })).status, 400, 'a validity past the column\'s bound reached the database');
    const res = await quote(app, contractor, id, { validDays: 3650 });
    assert.equal(res.statusCode, 200, res.body);
    assert.equal((await mine(app, contractor, id)).json().validDays, 3650, 'a migrated quote\'s validity was refused on its re-file');
    await app.close();
  });

  test('a save the milestones refuse tells nobody — the notice is inside the save (0307)', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    // One key twice passes `uniqueItems` (the objects differ) and is refused by the door (0303).
    const res = await quote(app, contractor, id, { proposedStages: [
      { stageKey: 'demo', title: 'الهدم' }, { stageKey: 'demo', title: 'الهدم والترحيل' }] });
    assert.deepEqual(refusal(res), { status: 422, code: 'duplicate_stage', field: 'proposedStages' });
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM notifications WHERE account_id = $1 AND target_id = $2', [customer.id, id])).rows[0].count), 0,
      'a refused save told the customer of a quote that does not exist');
    // The control: the same contractor's save that stands IS told.
    assert.equal((await quote(app, contractor, id)).statusCode, 200);
    assert.equal(Number((await owner!.query(
      'SELECT count(*) FROM notifications WHERE account_id = $1 AND target_id = $2', [customer.id, id])).rows[0].count), 1);
    await app.close();
  });

  test('THE REFILE KEEPS THE VISIT AND THE NEGOTIATION', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    assert.equal((await quote(app, contractor, id, { price: 10000 })).statusCode, 200);
    const appId = (await owner!.query(
      'SELECT id FROM applications WHERE request_id = $1', [id])).rows[0].id;
    // A visit both parties agreed to, and a negotiation under way.
    const when = '2026-12-01T09:00:00.000Z';
    await owner!.query(
      `UPDATE applications SET visit_at = $2, visit_status = 'confirmed',
              visit_proposed_by = $3, negotiation = 'countered' WHERE id = $1`,
      [appId, when, customer.id]);

    // 0501 (the plan's §1.4b-11): while a counter waits for an answer the price is the talk's, so a re-file that moves it is
    // refused by name; the rest of the offer stays editable, and that re-file is the one this test is about.
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 12500, message: 'سعر محدّث' })),
      { status: 409, code: 'conflict', reason: 'round_open', field: 'price' });
    const again = await quote(app, contractor, id, { price: 10000, message: 'سعر محدّث' });
    assert.equal(again.statusCode, 200, JSON.stringify(again.json()));
    assert.equal(again.json().isNew, false, 'a re-file made a second quote');
    assert.equal(again.json().id, appId, 'the re-file did not land on the same row');

    const after_ = (await owner!.query(
      `SELECT price, message, visit_at, visit_status::text AS visit_status,
              visit_proposed_by, negotiation::text AS negotiation, status::text AS status
         FROM applications WHERE id = $1`, [appId])).rows[0];
    assert.equal(Number(after_.price), 10000, 'the price moved while a round waits');
    assert.equal(after_.message, 'سعر محدّث');
    // THE POINT OF THIS TEST. A contractor correcting a price must not cancel a visit the
    // customer accepted, and must not erase a negotiation the two of them are inside.
    assert.equal(new Date(after_.visit_at as string).toISOString(), when, 'the re-file cancelled the visit');
    assert.equal(after_.visit_status, 'confirmed');
    assert.equal(after_.visit_proposed_by, customer.id);
    assert.equal(after_.negotiation, 'countered', 'the re-file erased the negotiation');
    assert.equal(after_.status, 'pending');

    // CONTROL: the fixture really did set all four, so "they survived" is not "they were
    // never there". Without this the assertions above pass over a row of defaults.
    assert.notEqual(after_.negotiation, 'none');
    await app.close();
  });

  // 0510 (the owner, 23 Nov 2026, first-hand: a withdrawing contractor «will not be able to apply again for this»): one quote per
  // contractor per project, so «apply again» is this row filed again, and it is refused by name, whatever the project's state.
  test('A WITHDRAWN QUOTE STAYS CLOSED (0510): its re-file is 409 quote_withdrawn, and nothing moves', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    assert.equal((await quote(app, contractor, id, { price: 15000 })).statusCode, 200);
    assert.equal((await withdraw(app, contractor, id)).statusCode, 204);
    const row = async () => (await owner!.query(
      `SELECT status::text AS status, decided_at IS NULL AS undecided, withdrawn_at IS NOT NULL AS withdrawn, price
         FROM applications WHERE request_id = $1`, [id])).rows[0];
    const before = await row();
    assert.deepEqual([before.status, before.withdrawn], ['withdrawn', true], 'the fixture: the quote was not withdrawn');
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 9000 })),
      { status: 409, code: 'conflict', reason: 'quote_withdrawn' });
    // AND NOTHING MOVED: still withdrawn, its moment kept, the price as it was.
    const after = await row();
    assert.deepEqual([after.status, after.undecided, after.withdrawn, Number(after.price)], ['withdrawn', true, true, 15000]);
    // The customer was told of the withdrawal and of nothing since.
    const told = (await owner!.query(
      'SELECT title FROM notifications WHERE account_id = $1 AND target_id = $2 ORDER BY created_at', [customer.id, id])).rows
      .map((r) => r.title as string);
    assert.deepEqual(told, ['عرض جديد على طلبك', 'تم سحب أحد العروض']);
    await app.close();
  });

  // 0510 (the owner, 23 Nov 2026, first-hand: «if the offer is refused the contractor can't edit it anymore and send other
  // offers»): a quote the customer refused on its own is closed for good, and its own reason is answered before the project's —
  // here a hire of another quote has taken the project off the market, which would otherwise say `not_open`.
  test('A REFUSED QUOTE STAYS CLOSED (0510): 409 quote_refused, before not_open, and the refusal\'s notice says so', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    assert.equal((await quote(app, contractor, id, { price: 42000 })).statusCode, 200);
    assert.equal((await quote(app, rival, id, { price: 50000 })).statusCode, 200);
    const ids = (await owner!.query(
      'SELECT contractor_id::text AS who, id FROM applications WHERE request_id = $1', [id])).rows;
    const mineId = ids.find((r) => r.who === contractor.id)!.id;
    const rivals = ids.find((r) => r.who === rival.id)!.id;
    await decide(mineId, 'rejected');
    // The contractor is told, in the words that say the quote is closed.
    const inbox = (await owner!.query(
      `SELECT body FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'لم يتم قبول عرضك'`,
      [contractor.id, id])).rows.map((r) => r.body as string);
    assert.equal(inbox.length, 1, `the refusal told the contractor ${inbox.length} times`);
    assert.match(inbox[0], /عن عرضك على هذا الطلب، وأُغلق العرض، فلا يمكن تعديله أو إرسال عرض آخر على هذا الطلب$/);
    // Refused while the project is open.
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 38000 })),
      { status: 409, code: 'conflict', reason: 'quote_refused' });
    // And after a hire of another took the project off the market: the quote's own reason, not the project's.
    await approve(rivals);
    assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s, 'inProgress');
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 38000 })),
      { status: 409, code: 'conflict', reason: 'quote_refused' });
    // AND NOTHING MOVED, and the customer heard of no re-file.
    const after = (await owner!.query(
      'SELECT status::text AS s, lost_to_hire_at IS NULL AS own, price FROM applications WHERE id = $1', [mineId])).rows[0];
    assert.deepEqual([after.s, after.own, Number(after.price)], ['rejected', true, 42000]);
    assert.deepEqual((await owner!.query(
      `SELECT 1 FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'تم تحديث عرض سعر على مشروعك'`,
      [customer.id, id])).rows, [], 'a refused re-file told the customer of an update');
    await app.close();
  });

  // 0489 (the owner, 18 Nov 2026: «till one agrees»): the price the two agreed in the talk stands; the rest may be edited.
  test('an agreed quote re-filed at another price is 409 already_agreed; at the same price it saves', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    assert.equal((await quote(app, contractor, id, { price: 50000 })).statusCode, 200);
    const appId = (await owner!.query('SELECT id FROM applications WHERE request_id = $1', [id])).rows[0].id as string;
    const talk = async (who: Who, body: object) => app.inject({ method: 'POST', url: `/api/v1/requests/${id}/applications/${appId}/rounds`, headers: who.headers, payload: body });
    assert.equal((await talk(customer, { kind: 'counter', price: 45000, note: 'ميزانيتي ٤٥ ألف' })).statusCode, 200);
    assert.equal((await talk(contractor, { kind: 'accepted' })).json().negotiation, 'agreed');
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 47000 })), { status: 409, code: 'conflict', reason: 'already_agreed' });
    const row = async () => (await owner!.query('SELECT price, message, negotiation::text AS n FROM applications WHERE id = $1', [appId])).rows[0];
    assert.equal(Number((await row()).price), 45000, 'a refused edit moved the agreed price');
    const same = await quote(app, contractor, id, { price: 45000, message: 'عرض بعد الاتفاق' });
    assert.equal(same.statusCode, 200, JSON.stringify(same.json()));
    const r = await row();
    assert.deepEqual([Number(r.price), r.message, r.n], [45000, 'عرض بعد الاتفاق', 'agreed']);
    // And milestones that no longer add up to the agreed price are refused with it; ones that do are saved (0489).
    const stages = (a: number, b: number) => ({ price: 45000, proposedStages: [
      { stageKey: 'م١', title: 'الأساسات', amount: a }, { stageKey: 'م٢', title: 'التشطيب', amount: b }] });
    assert.deepEqual(refusal(await quote(app, contractor, id, stages(30000, 20000))),
      { status: 409, code: 'conflict', reason: 'stages_mismatch', field: 'proposedStages' });
    assert.equal((await quote(app, contractor, id, stages(25000, 20000))).statusCode, 200);
    assert.deepEqual((await owner!.query('SELECT amount FROM proposed_stages WHERE application_id = $1 ORDER BY ordinal', [appId]))
      .rows.map((x) => Number(x.amount)), [25000, 20000]);
    await app.close();
  });

  test('an APPROVED quote is not rewritten, and not taken back', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    assert.equal((await quote(app, contractor, id, { price: 30000 })).statusCode, 200);
    const appId = (await owner!.query('SELECT id FROM applications WHERE request_id = $1', [id])).rows[0].id;
    await approve(appId);
    assert.equal((await owner!.query(
      'SELECT status::text AS s FROM applications WHERE id = $1', [appId])).rows[0].s, 'approved',
      'the fixture never approved anything, so both refusals below would be about something else');

    // The customer hired on these terms and an engagement exists.
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 1 })),
      { status: 409, code: 'conflict', reason: 'already_approved' });
    assert.deepEqual(refusal(await withdraw(app, contractor, id)),
      { status: 409, code: 'conflict', reason: 'not_undecided' });
    // AND THE PRICE DID NOT MOVE — the refusal is the point, not the status code.
    assert.equal(Number((await owner!.query(
      'SELECT price FROM applications WHERE id = $1', [appId])).rows[0].price), 30000);
    await app.close();
  });

  test('A QUOTE ANOTHER WAS PICKED OVER STAYS CLOSED (0485): refused while the hire stands and after an un-hire, its terms kept', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    assert.equal((await quote(app, contractor, id, { price: 12000 })).statusCode, 200);
    assert.equal((await quote(app, rival, id, { price: 20000 })).statusCode, 200);
    const ids = (await owner!.query(
      'SELECT contractor_id::text AS who, id FROM applications WHERE request_id = $1', [id])).rows;
    const rivals = ids.find((r) => r.who === rival.id)!.id;
    const mineId = ids.find((r) => r.who === contractor.id)!.id;
    await approve(rivals);
    const marked = async () => (await owner!.query(
      'SELECT status::text AS s, lost_to_hire_at IS NOT NULL AS lost, price FROM applications WHERE id = $1', [mineId])).rows[0];
    assert.deepEqual({ ...(await marked()), price: Number((await marked()).price) }, { s: 'rejected', lost: true, price: 12000 },
      'the fixture: the hire did not turn this quote out, so the refusals below would be about something else');

    // The quote's own reason while the hire stands (the project is inProgress, which would say `not_open`).
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 1 })),
      { status: 409, code: 'conflict', reason: 'not_picked' });
    // An un-hire puts the project back to open: still closed.
    await owner!.query('BEGIN');
    await owner!.query("SELECT set_config('app.role', 'user', true)");
    await owner!.query("SELECT set_config('app.account_id', $1, true)", [customer.id]);
    await owner!.query("SELECT application_decide($1, 'pending'::application_status)", [rivals]);
    await owner!.query('COMMIT');
    assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s, 'open');
    assert.deepEqual(refusal(await quote(app, contractor, id, { price: 1 })),
      { status: 409, code: 'conflict', reason: 'not_picked' });
    // AND NOTHING MOVED: the status, the mark and the price are as the hire left them.
    const after = await marked();
    assert.deepEqual([after.s, after.lost, Number(after.price)], ['rejected', true, 12000]);
    await app.close();
  });

  test('a contractor cannot quote on a project they posted', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    // A contractor's account may hold a project (one Firebase let it post, loaded as it was); quoting on it is the
    // own-project refusal. (Before 0306 this was the customer's case; a customer is now refused first, as not a
    // contractor — below.)
    const id = await contractorsProject(app, contractor);
    assert.deepEqual(refusal(await quote(app, contractor, id)),
      { status: 409, code: 'conflict', reason: 'own_project' });
    assert.equal(Number((await owner!.query(
      'SELECT count(*) AS c FROM applications WHERE request_id = $1', [id])).rows[0].c), 0);
    await app.close();
  });

  test('a customer — no contractor profile — cannot quote at all, on their own project or anyone\'s (rev, H5-0a F2)', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    for (const id of [await openProject(app), await contractorsProject(app, rival)]) {
      assert.deepEqual(refusal(await quote(app, customer, id)),
        { status: 409, code: 'conflict', reason: 'not_a_contractor' });
      assert.equal(Number((await owner!.query(
        'SELECT count(*) AS c FROM applications WHERE request_id = $1 AND contractor_id = $2', [id, customer.id])).rows[0].c), 0);
    }
    await app.close();
  });

  test('a project that is not open takes no quotes', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    await owner!.query(`UPDATE requests SET status = 'closed' WHERE id = $1`, [id]);
    assert.deepEqual(refusal(await quote(app, contractor, id)),
      { status: 409, code: 'conflict', reason: 'not_open' });
    await app.close();
  });
});

describe('reading and taking back your own quote (D12, D14)', () => {
  test('D12 returns the caller\'s own, with the fields the screen shows', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    await quote(app, contractor, id, { price: 22000, durationDays: 14, validDays: 30,
      materials: 'included', vat: 'included', vatRate: 15, costLabour: 12000, costMaterials: 10000 });
    const res = await mine(app, contractor, id);
    assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
    const q = res.json();
    assert.equal(q.requestId, id);
    assert.equal(q.price, 22000);
    assert.equal(q.durationDays, 14);
    assert.equal(q.vatRate, 15);
    assert.equal(q.costLabour, 12000);
    assert.equal(q.status, 'pending');
    assert.equal(q.visitStatus, 'none');
    // The response schema SERIALISES: a field it does not declare is dropped by
    // `fast-json-stringify` whatever core returned, so the test reads the body, not the row.
    assert.ok(typeof q.filedAt === 'string' && !Number.isNaN(Date.parse(q.filedAt)));
    assert.equal(q.decidedAt, null);
    assert.equal(q.materials, 'included');
    assert.equal(q.vat, 'included');
    await app.close();
  });

  test('withdrawing is once, and only while undecided', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    await quote(app, contractor, id);
    assert.equal((await withdraw(app, contractor, id)).statusCode, 204);
    assert.equal((await owner!.query(
      'SELECT status::text AS s FROM applications WHERE request_id = $1', [id])).rows[0].s, 'withdrawn');
    // Twice is refused by name rather than silently answering 204 again.
    assert.deepEqual(refusal(await withdraw(app, contractor, id)),
      { status: 409, code: 'conflict', reason: 'not_undecided' });
    await app.close();
  });

  // 0307's notice on every withdrawal. Its budget (four an hour) bounded a withdraw-and-re-file cycle, which 0510 ended: a
  // withdrawn quote is never filed again, so one quote is withdrawn once, and the budget is the database suite's to prove.
  test('THE CUSTOMER IS TOLD of the withdrawal, once; the quote is not filed again to be withdrawn again (0307, 0510)', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    const taken = async () => (await owner!.query(
      `SELECT body FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'تم سحب أحد العروض'`,
      [customer.id, id])).rows;
    await quote(app, contractor, id);
    assert.equal((await withdraw(app, contractor, id)).statusCode, 204);
    assert.deepEqual((await taken()).map((r) => r.body), ['سحب مقاول عرضه على طلبك']);
    assert.deepEqual(refusal(await quote(app, contractor, id)), { status: 409, code: 'conflict', reason: 'quote_withdrawn' });
    assert.deepEqual(refusal(await withdraw(app, contractor, id)), { status: 409, code: 'conflict', reason: 'not_undecided' });
    assert.equal((await taken()).length, 1, 'a refused withdrawal told the customer');
    assert.equal((await owner!.query('SELECT status::text AS s FROM applications WHERE request_id = $1', [id])).rows[0].s,
      'withdrawn');
    await app.close();
  });

  test('THE ORACLE: not yours, no quote, and no such project are ONE answer', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    await quote(app, contractor, id, { price: 77000 });

    // CONTROL FIRST: the quote exists and belongs to somebody. Without this, "every arm
    // answered 404" is also what four empty tables produce.
    assert.equal((await mine(app, contractor, id)).statusCode, 200);

    for (const [what, res] of [
      ['a rival contractor reading a project they never quoted on', await mine(app, rival, id)],
      ['a rival withdrawing a quote that is not theirs', await withdraw(app, rival, id)],
      ['the customer reading the quotes route on their own project', await mine(app, customer, id)],
      ['anyone reading a project id that does not exist', await mine(app, rival, NOWHERE)],
      ['anyone withdrawing on a project id that does not exist', await withdraw(app, rival, NOWHERE)],
    ] as const) {
      assert.deepEqual(refusal(res), { status: 404, code: 'not_found' },
        `${what} got a distinguishable answer, so the route can be walked for real ids`);
    }

    // AND NOTHING MOVED. An answer that is identical but destructive is not a collapse.
    const row = (await owner!.query(
      'SELECT status::text AS s, price FROM applications WHERE request_id = $1', [id])).rows[0];
    assert.equal(row.s, 'pending');
    assert.equal(Number(row.price), 77000);
    await app.close();
  });

  test('none of the three answers a stranger who is not signed in', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    for (const [method, expected] of [['GET', 401], ['PUT', 401], ['DELETE', 401]] as const) {
      const res = await app.inject({ method, url: `/api/v1/requests/${id}/applications/me`,
        headers: APP, payload: method === 'PUT' ? { message: 'x', price: 1 } : undefined });
      assert.equal(res.statusCode, expected, `${method} answered an anonymous caller`);
    }
    await app.close();
  });
});

describe('the shape core writes is the shape the table has', () => {
  // WHAT THIS EXISTS FOR. The first draft of `application-write.ts` was wrong about SEVEN of
  // the eleven columns it writes: `materials` and `vat` are enums and it sent `''`; the five
  // numerics are NOT NULL DEFAULT 0 and it sent `null`. `tsc` cannot see any of it — the SQL
  // is a string — so every one of them reached the database as a 22P02 or a 23502, which the
  // API maps to nothing and returns as a 500.
  test('AN EMPTY DRAFT FILES, and lands on every column default', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    // Not one field sent. This is the whole class in one call: a column core omits must have
    // a default, and a column core sends must take the value core sends.
    const res = await app.inject({ method: 'PUT', url: `/api/v1/requests/${id}/applications/me`,
      headers: contractor.headers, payload: {} });
    assert.equal(res.statusCode, 200, JSON.stringify(res.json()));

    const row = (await owner!.query(
      `SELECT message, price, duration_days, valid_days, materials::text AS materials,
              vat::text AS vat, vat_rate, cost_labour, cost_materials, cost_equipment,
              cost_other, status::text AS status, negotiation::text AS negotiation,
              visit_status::text AS visit_status
         FROM applications WHERE request_id = $1`, [id])).rows[0];
    assert.deepEqual({ ...row, price: Number(row.price), vat_rate: Number(row.vat_rate),
      cost_labour: Number(row.cost_labour), cost_materials: Number(row.cost_materials),
      cost_equipment: Number(row.cost_equipment), cost_other: Number(row.cost_other) }, {
      message: '', price: 0, duration_days: 0, valid_days: 0,
      // `unspecified` is a third answer, not a missing one — the contractor has not said
      // whether materials are included, which is not the same as saying they are not.
      materials: 'unspecified', vat: 'unspecified', vat_rate: 0,
      cost_labour: 0, cost_materials: 0, cost_equipment: 0, cost_other: 0,
      status: 'pending', negotiation: 'none', visit_status: 'none',
    });

    // AND D12 READS IT BACK AS NUMBERS. `pg` returns numeric(12,2) as a string, so a column
    // passed straight through would serialise as "0.00" and a client comparing it to 0 would
    // be comparing a string.
    const q = (await mine(app, contractor, id)).json();
    for (const k of ['price', 'vatRate', 'costLabour', 'costMaterials', 'costEquipment',
                     'costOther', 'durationDays', 'validDays']) {
      assert.equal(typeof q[k], 'number', `${k} came back as ${typeof q[k]}`);
    }
    await app.close();
  });

  test('the enum labels core names are the enum labels the database has', async (t) => {
    if (needDb(t)) return;
    // THE TWO SIDES COME FROM DIFFERENT PLACES ON PURPOSE: the labels from `pg_enum`, the
    // unions from the TypeScript source read off disk. A test that took both from the schema
    // would agree with itself, and the union is what the route's `enum:` list and every
    // client type are written from.
    const src = await readFile(new URL('../../core/src/application-write.ts', import.meta.url), 'utf8');
    // THE THREE LIFECYCLE ENUMS JOINED IN BATCH 34's FIXES (`mokawlon-c8`): with only the two
    // above pinned, adding a label to `application_status` reddened ONLY the Dart pin, whose
    // message says to add it to the Dart enum — after which the suite is green and the route's
    // `enum:` still refuses the label.
    // THE PIN READS THE ARRAY WHERE ONE EXISTS, because the routes read the array (`mokawlon-c8`:
    // a label put in the database AND the type, with the array left alone, kept this green while
    // every route refused it). The types are `typeof ARRAY[number]`, so the two cannot disagree.
    for (const [type, alias, array] of [['quote_materials', 'QuoteMaterials', null], ['quote_vat', 'QuoteVat', null],
                                 ['application_status', 'ApplicationStatus', 'APPLICATION_STATUSES'],
                                 ['negotiation_status', 'NegotiationStatus', 'NEGOTIATION_STATUSES'],
                                 ['visit_status', 'VisitStatus', 'VISIT_STATUSES']] as const) {
      const declared = array
        ? new RegExp(`export const ${array} = \\[([^\\]]+)\\] as const;`).exec(src)
        : new RegExp(`export type ${alias} =([^;]+);`).exec(src);
      assert.ok(declared, `${array ?? alias} is not declared in core, so this test guards nothing`);
      const named = [...declared[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
      const real = (await owner!.query(
        'SELECT enumlabel FROM pg_enum WHERE enumtypid = $1::regtype ORDER BY enumlabel',
        [type])).rows.map((r) => r.enumlabel as string);
      assert.ok(real.length >= 2, `${type} has ${real.length} labels; the query is wrong`);
      assert.deepEqual(named, real,
        `${alias} and ${type} disagree. A label added in a migration and not here is a value `
        + 'the route\'s `enum:` list refuses, so the screen cannot send it.');
    }
  });
});

describe('the same three, called as the website calls them', () => {
  // THE WEBSITE DOES NOT GO OVER HTTP. `backend/core` is imported in-process by the Next
  // server, so every function the API serves has a second caller with no route, no schema and
  // no response serialiser in front of it. Everything above this point is measured through
  // Fastify, which means a defect the SCHEMA hides — a field core returns that the response
  // schema drops, a body the route refuses before core is reached — is invisible there and
  // live on the website.
  test('core answers the same, and the response schema is what differs', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    const id = await openProject(app);
    // The session is real: `withActor` refuses a signed-in actor that does not name one
    // (0221), and the website's own actor comes from the same table.
    const sessionId = (await owner!.query(
      'SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      [contractor.id])).rows[0]?.id as string;
    assert.ok(sessionId, 'the contractor has no live session, so this would test the refusal');
    const actor = { role: 'user' as const, accountId: contractor.id, sessionId };

    const filed = await withActor(pool!, actor, (tx) => fileQuote(tx, id, { price: 8000, vat: 'excluded' }));
    assert.equal(filed.outcome, 'filed');

    const read = await withActor(pool!, actor, (tx) => myQuote(tx, id));
    assert.ok(read, 'core returned nothing for a quote it had just filed');
    assert.equal(read.price, 8000);
    assert.equal(read.vat, 'excluded');

    // THE DIVERGENCE, ASSERTED RATHER THAN ASSUMED: core's object and the HTTP body carry
    // the same keys. If a field is ever added to `MyQuote` and not to `MY_QUOTE`,
    // `fast-json-stringify` drops it from the API and the website keeps it — the two clients
    // then show different screens, which is the failure this repository has already had
    // between the app and the site.
    const overHttp = (await mine(app, contractor, id)).json();
    // TYPES, NOT JUST KEYS, and the difference is the whole point (`mokawlon-a0`, who
    // measured it). Key-set equality is satisfied by a field that is PRESENT AND WRONG, and
    // that is exactly the class this seam produces: `fast-json-stringify` coerces silently
    // and never throws, so core handing it `price: null` is published as `0` and an object
    // is published as `"[object Object]"`. The API then serves a confidently wrong value
    // while the website, reading core with no serialiser in front, serves the right one —
    // two clients, one quote, different numbers, nothing red anywhere.
    const shape = (o: Record<string, unknown>) => Object.fromEntries(
      Object.entries(o).map(([k, v]) => [k, v === null ? 'null' : typeof v]));
    assert.deepEqual(shape(overHttp), shape(read as unknown as Record<string, unknown>),
      'the response schema and core\'s row shape disagree in the NAME or the TYPE of a '
      + 'field, so the website and the API publish different values for the same quote');
    // A floor under it: a comparison of two empty objects is also `deepEqual`.
    assert.ok(Object.keys(overHttp).length >= 15,
      `only ${Object.keys(overHttp).length} fields came back; the comparison above is `
      + 'passing over almost nothing');

    const gone = await withActor(pool!, actor, (tx) => withdrawQuote(tx, id));
    assert.deepEqual(gone, { outcome: 'withdrawn' });
    assert.equal((await owner!.query(
      'SELECT status::text AS s FROM applications WHERE request_id = $1', [id])).rows[0].s, 'withdrawn');
    await app.close();
  });
});
