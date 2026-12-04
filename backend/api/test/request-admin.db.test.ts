// منصة مقاولون — D5, D8, D20 and D21 over HTTP, against the database (batch 36, migration 0264).
//
// What the doors DO is proved against them in `backend/db/test/0264_a_project_is_reviewed.test.mjs`.
// This file proves the ROUTES: the elevation guard on the two /admin routes, the queue's order
// and what its card withholds, every named refusal as a named answer, the view counter's three
// callers (signed in, anonymous with a key, anonymous without), and the oracle at the HTTP layer.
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
import { withActor } from '../../core/src/actor.ts';
import { decideRequest, requestQueue } from '../../core/src/request-admin.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180071', CONTRACTOR = '+966552180072', RIVAL = '+966552180073', MODERATOR = '+966552180074';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL, MODERATOR];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who, moderator: Who;
let city = 0, trade = 0;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id', [phone, name, city])).rows[0].id as string;
      if (con) {
        await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
        await owner!.query('INSERT INTO contractor_trades (account_id, trade_id, ordinal) VALUES ($1, $2, 1)', [id, trade]);
      }
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل', false); contractor = await signIn(CONTRACTOR, 'مقاول', true);
    rival = await signIn(RIVAL, 'منافس', true); moderator = await signIn(MODERATOR, 'مشرف', false);
    // A LIVE ELEVATION bound to the moderator's session (H10's fixture): the family is derived
    // by a trigger from the session, so the session is what is named.
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [moderator.id]);
    const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [moderator.id, session]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['بناء ملحق خارجي من غرفتين ودورة مياه', 'تمديد شبكة كهرباء كاملة وتركيب لوحة توزيع', 'ترميم المطبخ مع تغيير السيراميك والدواليب',
  'تركيب مظلة سيارات من الحديد المجلفن', 'عزل مائي لسطح الفيلا ومعالجة تسريبات', 'تشطيب شقة كاملة دهان وأرضيات وأبواب', 'تنسيق حديقة منزلية وزراعة نجيل طبيعي',
  'صيانة مكيفات مركزية وتنظيف المجاري', 'تركيب أبواب خشبية داخلية لخمس غرف', 'دهان واجهة الفيلا الخارجية بالكامل', 'تأسيس سباكة لدورتي مياه ومطبخ',
  'بناء سور خارجي بطول أربعين مترًا', 'تركيب رخام للدرج الداخلي وصالة المدخل', 'حفر بئر ارتوازي وتركيب مضخة غاطسة',
  'تركيب نظام إنذار حريق لمبنى سكني', 'إصلاح تشققات جدران الفناء وإعادة الدهان'];  // 0533: two more, for the decision's cancel
let n = 0;
/** A project as the customer posts it: born pending. */
async function posted(app: Server): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, budgetMax: 45000, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  return made.json().id as string;
}
const opened = async (app: Server): Promise<string> => {
  const id = await posted(app);
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [id]);
  return id;
};
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const decide = (app: Server, who: Who, id: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/admin/requests/${id}/decision`, headers: who.headers, payload: body });
const queue = (app: Server, who: Who, qs = '') => app.inject({ method: 'GET', url: `/api/v1/admin/requests${qs}`, headers: who.headers });
const setStatus = (app: Server, who: Who, id: string, status: string) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${id}/status`, headers: who.headers, payload: { status } });
// `{}` when there is nothing to say: a POST with no body at all is `body must be object`, as
// every route here answers (D6's shape), and the clients send `{}`.
const view = (app: Server, id: string, headers: Record<string, string>, body: object = {}) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${id}/views`, headers, payload: body });
const notices = async (who: string, type: string) =>
  (await owner!.query('SELECT title, body FROM notifications WHERE account_id = $1 AND type = $2 ORDER BY created_at', [who, type])).rows as { title: string; body: string }[];

describe('the review queue (D20)', () => {
  test('elevation is the guard: a customer and a contractor are 403 not_elevated; a moderator reads the pending queue oldest first, without the phone', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const older = await posted(app), newer = await posted(app);
      const rejected = await posted(app);
      await owner!.query("UPDATE requests SET status = 'rejected', reviewed_at = now(), review_note = 'صور غير واضحة' WHERE id = $1", [rejected]);
      const withdrawn = await posted(app);
      await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [withdrawn]);
      // A project sent back for review carries the moderator's last note on its card.
      await owner!.query("UPDATE requests SET review_note = 'صور غير واضحة' WHERE id = $1", [older]);
      for (const who of [customer, contractor])
        assert.deepEqual(refusal(await queue(app, who)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      const r = await queue(app, moderator);
      assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
      const ids = (r.json().items as { id: string }[]).map((x) => x.id);
      assert.ok(ids.indexOf(older) >= 0 && ids.indexOf(older) < ids.indexOf(newer), 'the queue is not oldest first');
      assert.ok(!ids.includes(rejected) && !ids.includes(withdrawn), 'a rejected or withdrawn project is in the pending queue');
      const card = (r.json().items as Record<string, unknown>[]).find((x) => x.id === older)!;
      assert.equal(card.customerId, customer.id); assert.equal(card.customerName, 'عميل'); assert.deepEqual(card.tradeIds, [trade]);
      assert.equal(card.status, 'pending'); assert.equal(card.budgetMax, 45000); assert.equal(card.reviewNote, 'صور غير واضحة');
      // THE CARD CARRIES NO PHONE — asserted on the raw body, not the shaped object.
      assert.doesNotMatch(r.body, /phone|\+9665/i, 'a phone reached the moderator\'s queue');
      // PENDING ONLY in this order (0327): oldest first and unpaged. A status is no tab; the history's tabs
      // («المنشورة», «المرفوضة», «الكل», G5) are admin-history.db.test.ts's.
      for (const s of ['open', 'closed'])
        assert.equal((await queue(app, moderator, `?status=${s}`)).statusCode, 400, `the queue accepted the status ${s}, not a tab`);
      assert.equal((await queue(app, moderator, '?status=pending')).statusCode, 200, 'pending, asked by name, is refused');
    } finally { await app.close(); }
  });
});

describe('core is reached directly too, with the real grants behind it', () => {
  test('the queue and the decision as a customer: the policy shows nothing, the door refuses by name', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await posted(app);
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [customer.id])).rows[0].id as string;
      const asCustomer = { role: 'user' as const, accountId: customer.id, sessionId: session };
      // `requests_board` has no moderator arm for a customer: their own pending project is
      // visible to them, nobody else's is.
      const seen = await withActor(pool!, asCustomer, (tx) => requestQueue(tx, {}));
      assert.ok(seen.every((r) => r.customerId === customer.id), 'a customer read another customer\'s pending project');
      await assert.rejects(() => withActor(pool!, asCustomer, (tx) => decideRequest(tx, id, 'open')),
        (e: { code?: string; constraint?: string }) => e.code === '42501' && e.constraint === 'moderator_elevated');
      assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s, 'pending');
    } finally { await app.close(); }
  });
});

describe('the decision (D21)', () => {
  test('open publishes, tells the customer, and announces to the contractor in the trade and city; the count comes back', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await posted(app);
      assert.deepEqual(refusal(await decide(app, customer, id, { status: 'open' })), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      const r = await decide(app, moderator, id, { status: 'open' });
      assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
      // 0264 told the contractors in the trade and city, and that was two here. Since 0392 EVERY available live
      // contractor is told (owner, 10 Nov), so the count is everyone eligible: the number is read with a plain
      // query written here and not with the door's own, because a count the door is asked for would agree with
      // itself. The two fixtures are among them, and they hold the trade in the city, so they are the best fits.
      const everyone = Number((await owner!.query(
        `SELECT count(*) FROM contractor_profiles cp JOIN accounts a ON a.id = cp.account_id
          WHERE cp.is_available AND a.id <> $1 AND a.deleted_at IS NULL AND account_is_live(a.id)
            AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = a.id AND b.blocked_id = $1) OR (b.blocker_id = $1 AND b.blocked_id = a.id))`,
        [customer.id])).rows[0].count);
      assert.ok(everyone >= 2, 'the two fixture contractors are eligible, so the count cannot be smaller');
      assert.deepEqual(r.json(), { status: 'open', announced: everyone });
      const row = (await owner!.query('SELECT status::text AS status, published_at FROM requests WHERE id = $1', [id])).rows[0];
      assert.equal(row.status, 'open'); assert.ok(row.published_at);
      assert.equal((await notices(customer.id, 'moderation')).at(-1)?.title, 'تم نشر مشروعك');
      const told = await notices(contractor.id, 'matchingProject');
      assert.equal(told.at(-1)?.title, 'مشروع جديد يناسب تخصصك'); assert.match(told.at(-1)!.body, /45,000 ريال/);
      // On the board now, and a second decision announces nobody.
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/requests/${id}` })).statusCode, 200);
      // 0533: refusing a project that was PUBLISHED cancels it (the customer reads the reason, so a note is required), and a cancelled project is not decided
      // again: it is out of the queue (404), the answer a withdrawn one gives.
      assert.deepEqual((await decide(app, moderator, id, { status: 'rejected', note: 'تفاصيل ناقصة' })).json(), { status: 'rejected', announced: 0 });
      assert.deepEqual(refusal(await decide(app, moderator, id, { status: 'open' })), { status: 404, code: 'not_found' });
      assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s, 'closed');
    } finally { await app.close(); }
  });
  test('rejected carries the note the customer reads in D9; the wire refuses pending and a long note; not there is 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await posted(app);
      assert.equal((await decide(app, moderator, id, { status: 'pending' })).statusCode, 400);
      assert.equal((await decide(app, moderator, id, { status: 'rejected', note: 'x'.repeat(501) })).statusCode, 400);
      assert.equal((await decide(app, moderator, id, { status: 'rejected', note: '  نحتاج صورًا أوضح للموقع  ' })).statusCode, 200);
      const mine = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: customer.headers })).json();
      assert.equal(mine.status, 'rejected'); assert.equal(mine.reviewNote, 'نحتاج صورًا أوضح للموقع');
      assert.match((await notices(customer.id, 'moderation')).at(-1)!.body, /نحتاج صورًا أوضح للموقع/);
      assert.deepEqual(refusal(await decide(app, moderator, NOWHERE, { status: 'open' })), { status: 404, code: 'not_found' });
      const withdrawn = await posted(app); await owner!.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [withdrawn]);
      assert.deepEqual(refusal(await decide(app, moderator, withdrawn, { status: 'open' })), { status: 404, code: 'not_found' });
      const hired = await opened(app); await owner!.query("UPDATE requests SET status = 'inProgress' WHERE id = $1", [hired]);
      assert.deepEqual(refusal(await decide(app, moderator, hired, { status: 'open' })), { status: 404, code: 'not_found' }, 'a project past review was decided on');
    } finally { await app.close(); }
  });
});

describe('the decision on a PUBLISHED project is a cancel (D21, 0533, MC-S2)', () => {
  test('without a note it is a 422 `note_required` on `note` and nothing is cancelled (an empty, a blank and a missing note alike); with one the customer reads a project cancelled by a moderator, her list keeps it read-only and she may replace it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await opened(app);
      // the HOUSE trim (every Unicode white space), not btrim's spaces alone (the review, LOW-1): tabs, new lines and no-break spaces say nothing either
      for (const body of [{ status: 'rejected' }, { status: 'rejected', note: '' }, { status: 'rejected', note: '   ' }, { status: 'rejected', note: null },
        { status: 'rejected', note: '\t\t\t' }, { status: 'rejected', note: '\n\n\n' }, { status: 'rejected', note: '\u00a0\u00a0\u00a0' }]) {
        assert.deepEqual(refusal(await decide(app, moderator, id, body)), { status: 422, code: 'note_required', field: 'note' }, JSON.stringify(body));
      }
      const still = (await owner!.query('SELECT status::text AS s, deleted_at, cancelled_by_moderator_at AS m FROM requests WHERE id = $1', [id])).rows[0];
      assert.deepEqual([still.s, still.deleted_at, still.m], ['open', null, null], 'a refusal with no note cancelled the project');
      // CONTROL: a project that was never published may still be refused without a note (the first refusal is as it was).
      const fresh = await posted(app);
      assert.equal((await decide(app, moderator, fresh, { status: 'rejected' })).statusCode, 200);
      // The cancel, with its reason.
      assert.deepEqual((await decide(app, moderator, id, { status: 'rejected', note: 'الصور غير واضحة' })).json(), { status: 'rejected', announced: 0 });
      const mine = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: customer.headers })).json();
      assert.deepEqual([mine.status, mine.cancelledByModerator, mine.takenDown, mine.replaceable], ['closed', true, true, true], JSON.stringify(mine));
      assert.equal((await notices(customer.id, 'moderation')).at(-1)?.title, 'تم إلغاء مشروعك بقرار من المشرف');
    } finally { await app.close(); }
  });
});

describe('the customer\'s open/close (D5)', () => {
  test('close and reopen, the applicant told each time; the same state is a no-op; a stranger is 404; a pending project is 409', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await opened(app);
      const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${id}/applications/me`, headers: contractor.headers, payload: { message: 'عرض', price: 9000 } });
      assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
      const before = (await notices(contractor.id, 'requestUpdate')).length;
      assert.deepEqual(refusal(await setStatus(app, rival, id, 'closed')), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await setStatus(app, customer, NOWHERE, 'closed')), { status: 404, code: 'not_found' });
      assert.deepEqual((await setStatus(app, customer, id, 'closed')).json(), { status: 'closed' });
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/me/requests/${id}`, headers: customer.headers })).json().status, 'closed');
      assert.deepEqual((await setStatus(app, customer, id, 'closed')).json(), { status: 'closed' });
      assert.deepEqual((await setStatus(app, customer, id, 'open')).json(), { status: 'open' });
      const told = (await notices(contractor.id, 'requestUpdate')).slice(before);
      assert.deepEqual(told.map((x) => x.title), ['تم إغلاق الطلب', 'تم إعادة فتح الطلب'], 'one notice per change, none for the no-op');
      assert.equal((await setStatus(app, customer, id, 'inProgress')).statusCode, 400, 'inProgress is the decision\'s');
      const pending = await posted(app);
      assert.deepEqual(refusal(await setStatus(app, customer, pending, 'closed')), { status: 409, code: 'conflict', reason: 'not_toggleable' });
    } finally { await app.close(); }
  });
});

describe('a view (D8)', () => {
  test('signed in counts once a day; anonymous counts once per key and not at all without one; a bad token is 401; off the board is 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = await opened(app);
      // The project's own customer first, so nothing but the owner rule can answer `false`: no
      // view of theirs has been counted today for a dedup to find (rev, H5-0b-2c).
      assert.deepEqual((await view(app, id, customer.headers)).json(), { counted: false }, 'the project\'s own customer was counted as its audience');
      assert.deepEqual((await view(app, id, contractor.headers)).json(), { counted: true });
      assert.deepEqual((await view(app, id, contractor.headers)).json(), { counted: false });
      assert.deepEqual((await view(app, id, APP, { viewer: 'browser-abcdef123' })).json(), { counted: true });
      assert.deepEqual((await view(app, id, APP, { viewer: 'browser-abcdef123' })).json(), { counted: false });
      assert.deepEqual((await view(app, id, APP, { viewer: 'browser-abcdef124' })).json(), { counted: true });
      assert.deepEqual((await view(app, id, APP)).json(), { counted: false }, 'an anonymous view with no key was counted');
      assert.equal((await view(app, id, APP, { viewer: 'short' })).statusCode, 400);
      assert.equal((await view(app, id, { ...APP, authorization: 'Bearer not.a.token' })).statusCode, 401);
      const views = Number((await owner!.query("SELECT views FROM content_view_counts WHERE target = 'request' AND content_id = $1", [id])).rows[0]?.views ?? 0);
      assert.equal(views, 3, 'the counter disagrees with the three views that counted — the owner\'s is not one');
      assert.deepEqual(refusal(await view(app, await posted(app), contractor.headers)), { status: 404, code: 'not_found' }, 'a pending project took a view');
      assert.deepEqual(refusal(await view(app, NOWHERE, APP, { viewer: 'browser-abcdef125' })), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });
});
